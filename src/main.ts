/**
 * 主程序：输入采集、渲染、HUD 与流程控制。
 *
 * 游戏逻辑全部在 World 内，这里只做三件事：
 *   1. 把键盘输入翻译成操作
 *   2. 每帧推进逻辑并渲染
 *   3. 同步 HUD 与弹窗
 */

import { Application } from 'pixi.js';
import { World, FIELD_W, FIELD_H } from './core/world';
import { FixedStep } from './core/loop';
import { Input } from './render/input';
import { GameRenderer } from './render/gameRenderer';
import { FrameStage } from './render/frameStage';
import { computeLayout } from './ui/layout';
import { HandUI } from './ui/handUI';
import { ShopUI } from './ui/shopUI';
import { DevConsole } from './ui/devConsole';
import { PileViewer } from './ui/pileViewer';
import { DeckOverlay } from './ui/deckOverlay';
import { PassiveSlotsUI } from './ui/passiveSlotsUI';
import { MenuUI, type MenuPick } from './ui/menuUI';
import { PauseUI, type PauseAction } from './ui/pauseUI';
import { BossBanners, type BossSideInfo } from './ui/bossBanners';
import { menuCursor, type MenuItem } from './ui/menuCursor';
import { sfx } from './ui/audio';

/** 模块开始执行的时刻。加载画面最短显示时间要用它算。 */
const BOOT_AT = performance.now();

/**
 * 画面缩放（自适应全屏）。
 *
 * "对标标准全屏"：canvas 铺满整个窗口，
 * 战场按比例缩放后居中，两侧由背景延伸填满。
 *
 * 这样无论窗口多大，信息面板都贴在**屏幕左右边缘**，
 * 而不是像之前那样挤在战场两侧的一小块区域里。
 */

/** 战场逻辑宽度 */

/** 计算让战场刚好放进窗口的缩放倍数 */

async function main() {
  const L = computeLayout();

  const app = new Application();
  await app.init({
    // 铺满整个窗口
    width: L.vw,
    height: L.vh,
    background: '#05060c',
    antialias: false,
    preference: 'webgl',
    resizeTo: window,
  });

  const stageEl = document.getElementById('stage')!;
  stageEl.appendChild(app.canvas);

  // HUD 元素搬进 #stage。
  //
  // 为什么必须搬：canvas 在 #stage 里，而 #stage 是 position:relative
  // 会形成层叠上下文。留在 body 上的元素即使 z-index 更高，
  // 也可能被 canvas 盖住（field-timer 就踩过这个坑：DOM 存在、
  // 计算样式可见，但画面上看不到）。
  for (const id of ['hud-top', 'hud-stage']) {
    const el = document.getElementById(id);
    if (el) stageEl.appendChild(el);
  }

  const world = new World({ seed: 20261026 });
  const input = new Input();
  input.attach();

  const frame = new FrameStage();
  app.stage.addChild(frame.root);
  // 外框整体缩放，战场就在 frame.fieldHost 里
  frame.root.scale.set(L.scale);

  // 战场位置由 computeLayout 统一给出（按视口比例，不用固定像素）
  frame.root.position.set(L.fieldX, L.fieldY);

  /**
   * 按战场矩形摆放 DOM 元素。
   *
   * 竖直方向（自上而下）：
   *   战场
   *   灵力 / 符卡     ← 手牌区正上方
   *   手牌卡片
   *   手牌数量 / 状态
   *   牌堆按钮        ← 贴窗口底
   *
   * 全部用 fixed + 计算出的坐标，窗口缩放时重新算一次。
   */
  function syncLayout(): void {
    const v = computeLayout();
    const fBottom = v.fieldY + v.fieldH;

    // 灵力/符卡：紧贴战场底边
    const bl = document.getElementById('bottom-left');
    if (bl) {
      bl.style.top = `${fBottom + Math.round(6 * v.uiScale)}px`;
      bl.style.transformOrigin = 'top center';
      bl.style.fontSize = `${12 * v.uiScale}px`;
    }

    // 手牌区：灵力下方
    const hand = document.getElementById('hand-area');
    if (hand) {
      hand.style.top = `${fBottom + Math.round(46 * v.uiScale)}px`;
      hand.style.width = `${v.handW}px`;
    }

    // 手牌卡片整体缩放，跟随 uiScale
    document.documentElement.style.setProperty('--ui-scale', String(v.uiScale));

    // 外框中间的占位必须和真实战场等宽，两侧装饰栏才能对齐战场边缘
    const gap = document.querySelector<HTMLElement>('.bf-gap');
    if (gap) gap.style.width = `${v.fieldW}px`;

    /*
     * 两个牌堆按钮：贴在战斗框**左右两侧的外面**，与手牌同一水平带。
     *
     * 为什么不放在战斗框宽度内：手牌区占了中间 600px，
     * 按钮放在框内两侧仍会压到最左/最右的卡片。
     * 移到框外，左手边放弃牌堆、右手边放抽牌堆，互不干扰。
     */
    const bar = document.getElementById('pile-bar');
    if (bar) {
      const handTop = document.getElementById('hand-area')?.getBoundingClientRect().top;
      const rowY = handTop
        ? handTop
        : fBottom + Math.round(46 * v.uiScale);
      bar.style.left = '0';
      bar.style.width = '100vw';
      bar.style.top = `${Math.round(rowY + 40 * v.uiScale)}px`;
      bar.style.bottom = 'auto';
      bar.style.justifyContent = 'space-between';
      // 左右内边距等于"最外黑区"的宽度，按钮就落进装饰栏里
      const edgeW = Math.round(v.fieldX * 0.38);
      bar.style.paddingLeft = `${edgeW + Math.round(10 * v.uiScale)}px`;
      bar.style.paddingRight = `${edgeW + Math.round(10 * v.uiScale)}px`;
      bar.style.boxSizing = 'border-box';
    }

    // 卡组按钮：贴手牌数右侧
    const deckBtn = document.getElementById('deck-btn');
    if (deckBtn) {
      const handEl = document.getElementById('hand-area');
      const hr = handEl?.getBoundingClientRect();
      if (hr) {
        deckBtn.style.left = `${Math.round(hr.right + 10 * v.uiScale)}px`;
        deckBtn.style.top = `${Math.round(hr.top + 2 * v.uiScale)}px`;
      }
    }

    /*
     * 被动符卡区：放到左装饰栏里。
     *
     * 原来贴屏幕最左，那里现在是最外侧的立绘区 ——
     * Boss 战时立绘正好从那儿升起，两者会叠在一起。
     * 移到战场左侧的装饰栏后，既不挡立绘，也离手牌更近。
     */
    const ps = document.getElementById('passive-slots');
    if (ps) {
      const barEl = document.getElementById('pile-bar');
      const barTop = barEl?.getBoundingClientRect().top;
      const btnH = 34 * v.uiScale;
      const topY = barTop ? barTop - btnH - 12 * v.uiScale : v.vh - 120;
      ps.style.top = `${Math.round(topY - 100 * v.uiScale)}px`;

      // 左装饰栏的中心位置（战场左缘再往里收一些）
      const panelW = v.fieldX * 0.38;
      ps.style.left = `${Math.round(v.fieldX - panelW + (panelW - 168) / 2)}px`;
    }

    // 状态栏：贴在战场右缘外，垂直居中偏上
    const status = document.getElementById('top-status');
    if (status) {
      const gap = Math.round(28 * v.uiScale);
      status.style.left = `${v.fieldX + v.fieldW + gap}px`;
      status.style.right = 'auto';
      status.style.top = `${Math.round(v.fieldY + v.fieldH * 0.28)}px`;
    }
  }
  syncLayout();
  window.addEventListener('resize', syncLayout);

  const renderer = new GameRenderer(app, 1);
  frame.fieldHost.addChild(renderer.root);
  // 四幕背景需要先从 public/art 加载纹理
  await renderer.initBackdrop();
  await renderer.loadPlayerSprite();
  await renderer.loadFairySprite();
  renderer.initFieldTimer();
  // 两侧延伸铺满窗口剩余空间
  const farTex = renderer.backdropFarTexture;
  // 视口剩余宽度 / 2，再除以缩放 = 单侧逻辑宽度
  const sideLogical = (L.vw - L.fieldW) / 2 / L.scale;
  /*
   * 两侧不再拉伸战斗背景。
   *
   * 原来是从 far 纹理切 24px 边缘横向拉满，结果两侧和战场
   * 共用同一张图 —— 战斗区在滚动、两侧跟着一起滚，看起来
   * 像同一块布被扯开。现在两侧改由 DOM 的 #battle-frame 承担：
   * 固定不变的装饰底纹 + 最外黑区，与战场明确分开。
   */
  void farTex;
  void sideLogical;
  frame.buildFieldBorder();
  const loop = new FixedStep();
  const handUI = new HandUI(document.getElementById('hand-area')!);

  const shopUI = new ShopUI(document.body, {
    onBuy: (index) => {
      const r = world.buyShopItem(index);
      if (!r.ok) {
        // 钱不够或已售出，给个短暂提示
        shopHint = r.reason === 'no_money' ? '蜃銭不足' : '无法购买';
        shopHintTimer = 1.6;
      }
    },
    onRemoveCard: (cardId) => {
      world.completeRemoveCard(cardId);
    },
    onLeave: () => {
      leaveShop();
    },
  });

  // 牌堆查看（右下角三个按钮）
  const pileViewer = new PileViewer(document.body);
  const deckOverlay = new DeckOverlay(document.body);
  const passiveUI = new PassiveSlotsUI(document.body);

  /*
   * 游戏循环：主菜单 → 对局 → 结算 → 回主菜单。
   *
   * 难度在开局时定下并贯穿整局 —— 它决定弹幕密度、掉落与价格，
   * 中途切换等于换了个游戏。
   */
  let gameStarted = false;

  /**
   * 开始一局：应用「难度 + 机体」的选择，重置世界，进入 playing。
   *
   * 顺序很重要：先换机体再重置 ——
   * setCharacter 会重建自机与初始卡组，必须发生在 reset 之前，
   * 否则 reset 会把刚建好的机体覆盖掉。
   */
  function startRun(pick: MenuPick): void {
    /*
     * 经黑场进入对局。
     *
     * 菜单画面直接跳成战场会有"啪"一下的突兀感；
     * 淡到黑再淡回来，中间那一瞬间正好用来生成关卡。
     */
    fadeThrough(() => {
      world.setDifficulty(pick.difficulty);
      world.setCharacter(pick.characterId);
      world.reset();
      world.flow.startGame();

      // 关卡生成放在这里而不是启动时 ——
      // 菜单阶段不该在后台生成关卡，否则玩家看到的难度
      // 与实际关卡（可能已按旧难度生成）会对不上。
      if (!world.startAct(0)) {
        console.error('关卡生成失败：', world.lastStageError);
      }

      gameStarted = true;
      resumeRamp = RAMP_SEC;   // 进场也有一次由慢到常

      // 状态区左上角的难度名
      const diffEl = document.getElementById('ts-diff');
      if (diffEl) diffEl.textContent = world.difficulty.name.toUpperCase();
    }, 260);
  }

  /** 结束一局：生成结算数据并展示 */
  function endRun(outcome: 'cleared' | 'gaveup'): void {
    gameStarted = false;
    world.flow.onCleared();
    const stats = world.buildRunStats(outcome);

    /*
     * 经过一次黑场再显示结算。
     *
     * 战斗画面直接换成结算面板会有"啪一下跳过去"的廉价感。
     * 220ms 的黑场给眼睛一个换场缓冲，也是东方正作里进结算的常见处理。
     *
     * 注意 stats 必须在淡出**之前**算好 —— 淡出期间世界状态已经终止，
     * 放到回调里再算会拿到被 onCleared 影响过的数据。
     */
    fadeThrough(() => menuUI.showResult(stats));
  }

  /*
   * 黑场过渡层。
   *
   * 只做一件事：淡到全黑 → 执行回调 → 再淡回来。
   * 回调期间界面已经换成新的，所以看起来就是"黑一下，换了个画面"。
   */
  const fadeEl = document.createElement('div');
  fadeEl.id = 'fade';
  document.body.appendChild(fadeEl);

  function fadeThrough(mid: () => void, hold = 220): void {
    fadeEl.classList.add('on');
    window.setTimeout(() => {
      mid();
      // 等一帧，确保新界面已经挂到 DOM 上再撤黑，
      // 否则会出现"黑还没退，旧画面还在"的闪帧
      requestAnimationFrame(() => fadeEl.classList.remove('on'));
    }, hold);
  }

  /*
   * Boss 战两侧立绘。
   *
   * 只有关底 BOSS 波才出现；普通波、道中波都不显示。
   * 第二幕 BOSS 尚未定稿、第四幕没有独立角色，这两幕右侧留空。
   */
  const bossBanners = new BossBanners(document.body);

  const BOSS_SIDES: Record<number, BossSideInfo> = {
    1: { img: './art/enemy/enemy_chiyi.png', cn: '天弓千亦', en: 'Tenkyuu Chimata' },
    3: { img: './art/enemy/enemy_beizi.png', cn: '渡里贝子', en: 'Watari Beizi' },
  };

  // 标题 → 难度 → 机体 → 对局，三步分屏由 MenuUI 内部管理
  const menuUI = new MenuUI(document.body, (pick) => startRun(pick));

  /*
   * 暂停界面。
   *
   * 暂停期间必须真的冻结逻辑 —— 用一个 marked 变量挡住主循环，
   * 而不是只盖一层 DOM。否则玩家暂停后回来发现被打掉了残机。
   */
  let paused = false;

  /*
   * 恢复斜坡。
   *
   * 「结束暂停」和「进入对局」都不该是瞬间满速 ——
   * 从静止直接跳到正常速度，玩家第一秒基本做不出反应，
   * 容易一回来就中弹。这里用 450ms 把逻辑推进从 25% 拉到 100%。
   */
  const RAMP_SEC = 0.45;
  let resumeRamp = 0;

  /** 上一帧的自机残机，用于侦测中弹 */
  let lastLives = 3;

  const pauseUI = new PauseUI(document.body, (action: PauseAction) => {
    switch (action) {
      case 'resume':
        paused = false;
        pauseUI.close();
        resumeRamp = RAMP_SEC;   // 淡亮 + 加速
        break;
      case 'restart':
        paused = false;
        pauseUI.close();
        startRun({ difficulty: menuUI.currentPick.difficulty, characterId: menuUI.currentPick.characterId });
        break;
      case 'title':
        paused = false;
        pauseUI.close();
        gameStarted = false;
        world.flow.toMenu();
        menuUI.show('title');
        break;
      case 'manual':
        // 手册在菜单里，暂停时先回标题再打开，避免两套界面叠在一起
        break;
      case 'options':
        break;
    }
  });

  /** 打开暂停 */
  function openPause(): void {
    if (!gameStarted || paused) return;
    paused = true;
    sfx.cancel();          // 暂停用"取消"音，和 X 键的手感一致
    pauseUI.open();
  }

  // 启动时回到标题画面。World 默认是 playing（纯逻辑层的默认值），
  // 这里显式切到 menu，避免开局就在后台跑逻辑。
  world.flow.toMenu();
  menuUI.show('title');

  /*
   * 收起加载画面。
   *
   * 前面的 await（背景纹理、自机贴图、字体）才是真正的耗时部分，
   * 走到这里说明该加载的都加载完了。
   *
   * 加一个最短显示时间：本地热重载时资源几乎瞬间就绪，
   * 不设下限的话黑屏会一闪而过，看起来像是闪了一下故障。
   */
  {
    const loadingEl = document.getElementById('loading');
    if (loadingEl) {
      const MIN_MS = 700;
      const wait = Math.max(0, MIN_MS - (performance.now() - BOOT_AT));
      window.setTimeout(() => loadingEl.classList.add('hidden'), wait);
    }
  }

  // 这些 UI 模块会把元素动态插进 body，必须等它们创建完再定位一次，
  // 否则 syncLayout 找不到 #pile-bar 等节点（早期就是因此漏掉了按钮定位）。
  syncLayout();

  // 卡组按钮（在手牌数右侧）也能打开卡组总览
  /*
   * 卡组按钮只作为**键位提示**，不再可点击。
   * 对应的键盘入口是 Tab（在 input/preventDefault 里已放行）。
   */

  // 开发者控制台：按 ~ 打开
  let consoleOpen = false;
  const devConsole = new DevConsole(document.body, world, (open) => {
    consoleOpen = open;
  });

  window.addEventListener('keydown', (e) => {
    // 反引号键：不同键盘布局的 key 值可能是 ` 或 ~
    if (e.key === '`' || e.key === '~' || e.code === 'Backquote') {
      // 不能因为焦点在输入框里就跳过：
      // 控制台打开时焦点总在它自己的输入框上，那样就永远关不掉。
      // 只排除"其他"输入框（将来可能加搜索框之类）。
      const el = e.target as HTMLElement | null;
      const isConsoleInput = el?.id === 'dc-input';
      const inOtherInput = (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA')
        && !isConsoleInput;
      if (inOtherInput) return;
      e.preventDefault();
      devConsole.toggle();
    }
  });

  let shopHint = '';
  let shopHintTimer = 0;

  /** 离开商店并进入下一幕；最后一幕则结算 */
  function leaveShop(): void {
    const advanced = world.leaveShopAndAdvance();
    if (!advanced && world.phase === 'cleared') {
      syncOverlay();
    }
  }

  // ---------- HUD ----------
  const hudKills = document.getElementById('kills')!;
  const hudScore = document.getElementById('score')!;
  const hudCoins = document.getElementById('coins')!;
  const hudLivesRow = document.getElementById('lives-row')!;
  const hudFps = document.getElementById('fps')!;
  const hudSpellRow = document.getElementById('spell-row')!;

  /**
   * 残机：东方正作式的星形，每台一个。
   * 不用"图标 + 数字"，因为一眼扫过就知道还剩几条命，
   * 比读数字快得多 —— 这是弹幕游戏里生死攸关的信息。
   */
  /** 心形（残机）—— 用 SVG 画，曲线才圆润 */
  const HEART_SVG =
    '<svg viewBox="0 0 24 22" aria-hidden="true">' +
    '<path d="M12 21S2 14.4 2 8.2C2 4.8 4.7 2 8 2c1.6 0 3.1.7 4 1.9C12.9 2.7 14.4 2 16 2c3.3 0 6 2.8 6 6.2C22 14.4 12 21 12 21z"/>' +
    '</svg>';

  let lastLivesSig = '';
  function renderLives(lives: number): void {
    // 星数 = 残机数 - 1。
    //
    // 为什么：残机 0 时你还在场上打（那是最后一条命），
    // 所以 3 残机只该显示 2 颗星 —— 星星表示"还能死几次"。
    // 这和东方正作一致：★ 是备用的命，不是当前这条。
    const stars = Math.max(0, lives - 1);
    const sig = String(stars);
    if (sig === lastLivesSig) return;
    lastLivesSig = sig;

    hudLivesRow.innerHTML = '';
    for (let i = 0; i < stars; i++) {
      const d = document.createElement('div');
      d.className = 'life-heart';
      // 用心形 SVG 而不是 CSS polygon：
      // 心形的曲线用多边形逼近会有明显折角，小尺寸下尤其难看。
      d.innerHTML = HEART_SVG;
      hudLivesRow.appendChild(d);
    }
  }

  /**
   * 符卡：竖长符札形，已用掉的变暗但仍占位。
   * 同样不用数字 —— 符卡是稀缺资源，需要一眼看清还剩几张。
   */
  let lastSpellSig = '';
  function renderSpellSlots(cards: number): void {
    // 只画剩余的符卡，不保留空槽。
    //
    // 为什么：符卡在游戏过程中可以补充（买道具、被动效果），
    // 留空槽会让人以为"这些位置以后还能填"，但实际数量是浮动的。
    // 直接删掉用尽的，数量就是数量。
    const sig = String(cards);
    if (sig === lastSpellSig) return;
    lastSpellSig = sig;

    hudSpellRow.innerHTML = '';
    for (let i = 0; i < cards; i++) {
      const d = document.createElement('div');
      d.className = 'spell-tag';
      // 符札的上下尖角由 CSS 的 clip-path 切出来（见 index.html）
      hudSpellRow.appendChild(d);
    }
  }
  /**
   * 灵力（能量）：用 energy_full/empty 素材排成一行菱形。
   * 素材本身就是参考图里那种「灵力」图标，直接复用。
   */
  let lastEnergySig = '';
  function renderEnergy(value: number, cap: number): void {
    const sig = `${value}/${cap}`;
    if (sig === lastEnergySig) return;
    lastEnergySig = sig;

    hudEnergyPips.innerHTML = '';
    for (let i = 0; i < cap; i++) {
      const img = document.createElement('img');
      img.src = i < value
        ? './art/ui/energy_full.png'
        : './art/ui/energy_empty.png';
      img.alt = '';
      hudEnergyPips.appendChild(img);
    }
  }

  const hudWave = document.getElementById('wave')!;
  const hudWaveBar = document.getElementById('wave-bar')!;
  const blStatus = document.getElementById('bl-status')!;
  let lastBlStatus = '';
  /** 上一次播放警告音时的整秒数，避免同一秒重复响 */
  let lastWarnSecond = -1;

  /**
   * 倒计时警告音。
   *
   * 用 WebAudio 现场合成，不依赖音频素材：
   * 一个短促的方波「嘀」，音量压得很低（0.06），
   * 只作为节奏提示，不该盖过玩家注意力。
   */
  let audioCtx: AudioContext | null = null;
  function playWarningBeep(): void {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext
          || (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext)();
      }
      const ctx = audioCtx;
      if (ctx.state === 'suspended') void ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 880;

      // 极短包络，避免爆音
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    } catch {
      // 音频不可用（浏览器策略/无设备）时静默跳过，不影响游戏
    }
  }
  const hudActName = document.getElementById('act-name')!;
  const hudActBanner = document.getElementById('act-banner-img') as HTMLImageElement;
  const hudEnergyPips = document.getElementById('energy-pips')!;

  /** 四幕场景名（用于幕次横幅） */
  const ACT_SCENES = [
    '妖怪之山 · 流言',
    '塔内 · 影像',
    '塔内 · 伪真',
    '塔顶 · 剥落',
  ];

  // ---------- 续关 / 结算面板 ----------
  const overlay = document.getElementById('overlay')!;
  const overlayTitle = document.getElementById('overlay-title')!;
  const overlayStats = document.getElementById('overlay-stats')!;
  /*
   * 死亡面板：与暂停界面同一套键盘操作（↑↓ 选择 / Z 确定 / X 取消）。
   *
   * 原来只认 Enter 和 Esc，和别处不一致 —— 玩家在暂停里习惯了
   * Z/X，到了续关界面却要换手，这是没必要的认知负担。
   */
  const ovRows = [
    ...overlay.querySelectorAll<HTMLElement>('.ov-row'),
  ];

  let overlayShown = false;

  /**
   * 死亡面板：只负责"续关 / 放弃"。
   *
   * 结束对局的成绩展示改由 MenuUI 的结算界面承担 ——
   * 那个界面有评分等级、分项明细、再来一局/回主菜单，
   * 比这里塞两行文字完整得多。
   */
  function syncOverlay(): void {
    const shouldShow = world.phase === 'dead';

    if (shouldShow && !overlayShown) {
      overlayShown = true;
      overlay.classList.remove('hidden');

      const items: MenuItem[] = ovRows.map((row) => ({
        el: row,
        onConfirm: () => {
          if (row.dataset.action === 'continue') doContinue();
          else doGiveUp();
        },
      }));
      menuCursor.bind(items, { onCancel: () => doGiveUp() });

      overlayTitle.textContent = '残机耗尽';
      overlayStats.innerHTML =
        `得分 <b>${world.score}</b>　击破 <b>${world.kills}</b>` +
        `<br>是否续关？`;
    } else if (!shouldShow && overlayShown) {
      overlayShown = false;
      overlay.classList.add('hidden');
      menuCursor.unbind();
    }
  }

  /*
   * 死亡面板的操作。
   *
   * 全部走键盘（Enter 续关 / Esc 放弃），不再挂 click ——
   * 项目已改为纯键盘操作，留着鼠标入口会让两套输入状态不同步。
   */
  function doContinue(): void {
    if (world.phase !== 'dead') return;
    world.doContinue();
    syncOverlay();
  }

  function doGiveUp(): void {
    if (world.phase !== 'dead') return;
    world.giveUp();          // dead → cleared
    overlayShown = false;
    overlay.classList.add('hidden');
    endRun('gaveup');        // 弹出结算界面
    syncOverlay();
  }

  window.addEventListener('keydown', (e) => {
    sfx.unlock();
    // 暂停打开时，按键全部交给 MenuCursor 处理
    if (paused) return;

    // 游戏中按 Esc 打开暂停
    if (gameStarted && world.phase === 'playing' && e.key === 'Escape') {
      openPause();
      e.preventDefault();
      return;
    }

    if (world.phase === 'shop') {
      // 商店里 Enter 直接离开（删卡待选时先进效删卡，不离开）
      if (e.key === 'Enter' && !world.pendingRemoveCard) {
        leaveShop();
        e.preventDefault();
      }
    }
    // dead 阶段的按键由 MenuCursor 处理（Z 续关 / X 放弃）
  });

  let fpsAcc = 0;
  let fpsFrames = 0;
  let lastT = performance.now();

  // ---------- 主循环 ----------
  app.ticker.add(() => {
    const now = performance.now();
    const realDt = (now - lastT) / 1000;
    lastT = now;

    fpsAcc += realDt;
    fpsFrames++;
    if (fpsAcc >= 0.4) {
      hudFps.textContent = (fpsFrames / fpsAcc).toFixed(0);
      fpsAcc = 0;
      fpsFrames = 0;
    }

    // 控制台打开时冻结游戏输入，避免打字时自机乱跑
    if (consoleOpen) {
      world.input = { dx: 0, dy: 0, focus: false };
      input.clearPressed();
      renderer.render(world, realDt);

    /*
     * 战斗特效触发。
     *
     * 渲染层只读 World，但"刚刚发生了什么"需要一个上帧对比 ——
     * 所以放在这里：main 本来就是事件的观察者。
     *
     * 击破爆散不在这里：它在 renderEnemies 里用敌人自己的
     * dead 标记触发，那里能拿到精确的坐标。
     */
    {
      // 自机中弹：残机减少
      if (world.player.lives < lastLives) {
        renderer.fx.playerHit();
      }
      lastLives = world.player.lives;

      // 符卡清屏：本步刚放出去
      if (world.bombFlashThisStep) {
        renderer.fx.shockwave(
          world.player.x,
          world.player.y,
          0x9fe3ff,
          FIELD_W,
          FIELD_H,
        );
      }
    }
      handUI.render(world.deck);
      syncOverlay();
      return;
    }

    // 输入 → 逻辑
    world.input = input.toInput();
    // pressBomb() 本身返回"是否真的放出去了"，不用自己比对状态
    if (input.consume('x') && world.pressBomb()) sfx.spell();
    if (input.consume('c')) world.deck.cycleSelection();
    if (input.consume('z')) {
      const before = world.deck.pile.handSize;
      world.playSelectedCard();
      // 只有真的打出去了才响 —— 能量不足时不该有"使用成功"的反馈
      if (world.deck.pile.handSize !== before) sfx.card();
    }

    // 牌堆查看：E 抽牌堆 / Q 弃牌堆 / Tab 卡组总览
    if (input.consume('e')) {
      pileViewer.setAnchor('right');
      pileViewer.toggle('draw', world.deck.pile);
    }
    if (input.consume('q')) {
      pileViewer.setAnchor('left');
      pileViewer.toggle('discard', world.deck.pile);
    }
    if (input.consume('tab')) {
      deckOverlay.toggle(
        world.deck.pile.allCards(),
        world.deck.passiveSlots,
        world.deck.passives.length,
      );
    }

    input.clearPressed();

    // 固定步推进。卡组总览打开时暂停 —— 那是玩家做长期规划的时刻，
    // 需要完整注意力，不能边躲弹边看牌组。
    if (!deckOverlay.isOpen && gameStarted && !paused) {
      // 恢复斜坡：把喂给固定步长的 dt 压小，逻辑推进自然变慢
      let scale = 1;
      if (resumeRamp > 0) {
        resumeRamp = Math.max(0, resumeRamp - realDt);
        const t = 1 - resumeRamp / RAMP_SEC;   // 0 → 1
        scale = 0.25 + 0.75 * t;
      }
      loop.advance(realDt * scale, () => {
        world.step();
      });
    } else {
      lastT = performance.now();   // 避免关闭后一次性补很多帧
    }

    /*
     * 菜单层挡住舞台时跳过渲染。
     *
     * #stage 此时 opacity 为 0，画了也看不见，但每帧仍要提交
     * 几十次 draw call。菜单停留期间白白烧 GPU，笔记本上风扇会响。
     */
    const sceneVisible = menuUI.currentScreen === 'none';

    if (sceneVisible) {
      renderer.updateBackdrop(realDt);
      renderer.setAct(world.currentAct);
      renderer.render(world, realDt);
    }

    /*
     * 关底 BOSS 波才显示两侧立绘。
     *
     * currentWaveDef 在波次切换的瞬间可能为 null，
     * 用可选链兜住，避免切波时闪一下。
     */
    {
      const kind = world.waves.currentWaveDef?.kind;
      const isBoss = gameStarted && !paused && kind === 'boss';
      const selfInfo: BossSideInfo = {
        img: './art/chara/chara_mokou.png',
        cn: '藤原妹红',
        en: 'Fujiwara no Mokou',
      };
      const enemy = BOSS_SIDES[world.currentAct + 1]
        ?? { img: null, cn: '', en: '' };
      bossBanners.update(isBoss, selfInfo, enemy);
    }

    handUI.render(world.deck);
    pileViewer.syncCounts(world.deck.pile);
    {
      const all = document.getElementById('pv-count-all');
      const total = world.deck.pile.totalCards;
      if (all && all.textContent !== String(total)) all.textContent = String(total);
    }

    // 灵力右侧的状态提示（满能量 / 过载停顿 / 下一点能量）
    {
      const e = world.deck.energy;
      let txt = '';
      let warn = false;
      if (world.deck.paused) {
        txt = `过载 · 停顿 ${world.deck.pauseLeft.toFixed(1)}s`;
        warn = true;
      } else if (e.full) {
        txt = '能量已满';
      } else {
        const remain = (1 - e.progress) * e.interval;
        txt = `下一点 ${remain.toFixed(1)}s`;
      }
      if (txt !== lastBlStatus) {
        lastBlStatus = txt;
        blStatus.textContent = txt;
        blStatus.classList.toggle('warn', warn);
      } else {
        blStatus.classList.toggle('warn', warn);
      }
    }
    passiveUI.render(world.deck.passives, world.deck.passiveSlots);

    // HUD
    hudKills.textContent = String(world.kills);
    hudScore.textContent = String(world.score);
    hudCoins.textContent = String(world.coins);
    renderLives(world.player.lives);
    renderSpellSlots(world.spell.cards);
    renderEnergy(world.deck.energy.value, world.deck.energy.cap);

    const wv = world.waves;
    const actNames = ['一', '二', '三', '四'];
    const actName = actNames[world.currentAct] ?? String(world.currentAct + 1);

    // 幕次横幅：换文案 + 换横幅图（四幕配色不同）
    const bannerText = `第${actName}幕　${ACT_SCENES[world.currentAct] ?? ''}`;
    if (hudActName.textContent !== bannerText) {
      hudActName.textContent = bannerText;
      const idx = Math.min(4, world.currentAct + 1);
      hudActBanner.src = `./art/ui/act_banner_${idx}.png`;
    }

    hudWave.textContent =
      wv.phase === 'running' ? `WAVE ${wv.currentWave} / ${wv.totalWaves}`
        : wv.phase === 'done' ? 'WAVE 完成'
          : wv.isPausedMidway ? 'WAVE 整备' : 'WAVE —';

    /*
     * 波次进度条：**当前波次 / 总波次**，只用这两个整数算。
     *
     * 需求明确：它表示"打到第几波了"，不是本波倒计时。
     * 所以不掺入任何时间成分 —— 早期版本混进了
     * (1 - 本波剩余/本波时长)，导致每进一波进度条跳回 0，
     * 且提前杀光敌人时与 WAVE 数字脱节。
     *
     * 现在：第 1 波时 1/12 ≈ 8.3%，第 12 波时 100%。
     */
    if (wv.phase === 'running') {
      const total = Math.max(1, wv.totalWaves);
      const cur = Math.max(0, Math.min(wv.currentWave, total));
      const pct = (cur / total) * 100;
      hudWaveBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    } else {
      hudWaveBar.style.width = wv.phase === 'done' ? '100%' : '0%';
    }

    /*
     * 战斗框内倒计时：只在两种情况下出现
     *   1. 道中/精英波，剩余 ≤ 10 秒（即将超时清场）
     *   2. BOSS / 道中 BOSS 波，全程显示
     *
     * 精确到 1 秒（向上取整），≤10 秒时变红并每秒响一声警告。
     * 常规波次不显示 —— 平时的战斗节奏不该被倒计时干扰。
     */
    const waveDef = wv.currentWaveDef;
    const isBossWave = waveDef?.kind === 'boss' || waveDef?.kind === 'midboss';
    const remainSec = wv.waveRemainSeconds;

    if (wv.phase === 'running' && waveDef) {
      const showTimer = isBossWave || remainSec <= 10;
      if (showTimer) {
        const sec = Math.max(0, Math.ceil(remainSec));
        const warn = remainSec <= 10;
        renderer.setFieldTimer(sec, warn);

        // 每秒一声警告（只在 ≤10 秒时）
        if (warn && sec !== lastWarnSecond) {
          lastWarnSecond = sec;
          playWarningBeep();
        }
      } else {
        renderer.setFieldTimer(null, false);
        lastWarnSecond = -1;
      }
    } else {
      renderer.setFieldTimer(null, false);
      lastWarnSecond = -1;
    }

    // ── 幕间商店 ──
    // 一幕打完后自动进入商店（只触发一次：enterShop 内部会拒绝重复进入）
    if (world.phase === 'playing' && world.actCleared) {
      world.enterShop();
    }

    /*
     * 通关检测：World 在最后一幕打完后会把 phase 置为 cleared。
     * 这里负责弹出结算界面 —— 逻辑层不碰 UI，
     * 由外层观察状态变化来驱动，避免 core 依赖 DOM。
     */
    if (world.phase === 'cleared' && gameStarted) {
      endRun('cleared');
    }

    if (shopHintTimer > 0) {
      shopHintTimer -= realDt;
      if (shopHintTimer <= 0) shopHint = '';
    }

    if (world.phase === 'shop') {
      shopUI.show(
        world.shop,
        world.coins,
        world.deck.pile.allCards(),
        world.pendingRemoveCard,
      );
      if (shopHint) {
        const hintEl = document.getElementById('shop-hint');
        if (hintEl) {
          hintEl.textContent = shopHint;
          hintEl.classList.add('warn');
        }
      }
    } else if (shopUI.isVisible) {
      shopUI.hide();
    }

    syncOverlay();
  });

  (window as unknown as { __world: World }).__world = world;
  // 调试：暴露特效层，便于手动验证爆散/冲击波的效果
  (window as unknown as { __fx: unknown }).__fx = renderer.fx;
  (window as unknown as { __pixiApp: unknown }).__pixiApp = app;
  (window as unknown as { __frame: unknown }).__frame = frame;
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML =
    `<pre style="color:#f66;padding:20px;font:13px monospace">启动失败：\n${String(err)}</pre>`;
});
