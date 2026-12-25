import { keyLabel, prefs } from './ui/preferences';
import { StageFlow, showRoute } from './ui/stageFlow';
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
import { CHAPTERS } from './render/chapter';
import { GameRenderer } from './render/gameRenderer';
import { FrameStage } from './render/frameStage';
import { computeLayout } from './ui/layout';
import { HandUI } from './ui/handUI';
import { ShopUI } from './ui/shopUI';
import { DevConsole, isConsoleKey } from './ui/devConsole';
import { PileViewer } from './ui/pileViewer';
import { DeckOverlay } from './ui/deckOverlay';
import { PassiveSlotsUI } from './ui/passiveSlotsUI';
import { MenuUI, type MenuPick } from './ui/menuUI';
import { PauseUI, type PauseAction } from './ui/pauseUI';
import { menuCursor, type MenuItem } from './ui/menuCursor';
import { sfx } from './ui/audio';

/** 模块开始执行的时刻。加载画面最短显示时间要用它算。 */
const BOOT_AT = performance.now();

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

  const params = new URLSearchParams(location.search);
  const requested = params.get('seed') ?? '';
  const nextSeed = () => /^\d{1,10}$/.test(requested) && Number(requested) <= 0xffffffff
    ? Number(requested) : crypto.getRandomValues(new Uint32Array(1))[0]!;
  const world = new World({ seed: nextSeed() });
  const stages = new StageFlow(world);
  const input = new Input();
  input.attach();

  const frame = new FrameStage();
  app.stage.addChild(frame.root);
  // Pixi与DOM共用同一个场地矩形，避免从隐藏的面板反推尺寸。
  function syncLayout(): void {
    const v = computeLayout();
    const scale = prefs.height ? prefs.height / v.vh : 1;
    app.renderer.resize(v.vw, v.vh, scale);
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
    frame.root.scale.set(v.scale);
    frame.root.position.set(v.fieldX, v.fieldY);
    const css = document.documentElement.style;
    css.setProperty('--field-x', `${v.fieldX}px`);
    css.setProperty('--field-y', `${v.fieldY}px`);
    css.setProperty('--field-w', `${v.fieldW}px`);
    css.setProperty('--field-h', `${v.fieldH}px`);
    css.setProperty('--ui-scale', String(v.uiScale));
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
  frame.buildFieldBorder();
  const loop = new FixedStep();
  const handUI = new HandUI(document.getElementById('hand-area')!);

  const shopUI = new ShopUI(document.body, {
    onBuy: (index) => {
      const r = world.buyShopItem(index);
      if (!r.ok) {
        // 钱不够或已售出，给个短暂提示
        shopHint = r.reason === 'no_money' ? '余额不足' :
          r.reason === 'life_full' ? '残机已满' :
          r.reason === 'spell_full' ? '符卡已满' :
          r.reason === 'passive_slots_full' ? '符片槽已满' : '无法购买';
        sfx.denied();
        shopHintTimer = 1.6;
      } else {
        shopHint = '';
        shopHintTimer = 0;
        sfx.purchase();
      }
    },
    onRemoveCard: (cardId) => {
      if (world.completeRemoveCard(cardId)) sfx.turnPage();
    },
    onLeave: () => {
      leaveShop();
    },
  });

  // 两侧牌堆和卡组总览
  const pileViewer = new PileViewer(document.body);
  const deckOverlay = new DeckOverlay(document.body);
  const passiveUI = new PassiveSlotsUI(document.body);
  let resolution = prefs.height;
  function applyOptions() {
    input.reset();
    if (resolution !== prefs.height) { resolution = prefs.height; syncLayout(); }
    for (const [sel, key] of [['[data-tab=draw]', 'e'], ['[data-tab=discard]', 'q'],
      ['#deck-btn','tab'],['.deck-close-hint','tab']] as const) {
      const node = document.querySelector(sel + ' kbd');
      if (node) node.textContent = keyLabel(key);
    }
  }
  applyOptions();
  window.addEventListener('tower-options', applyOptions);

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
   */
  function startRun(pick: MenuPick, seed = nextSeed()): void {
    gameStarted = false;
    pileViewer.hide();
    deckOverlay.hide();
    input.reset();
    shopHint = '';
    shopHintTimer = 0;
    /*
     * 经黑场进入对局。
     *
     * 菜单画面直接跳成战场会有"啪"一下的突兀感；
     * 淡到黑再淡回来，中间那一瞬间正好用来生成关卡。
     */
    fadeThrough(() => {
      world.setDifficulty(pick.difficulty);
      world.reset(seed, pick.characterId);
      loop.reset();
      document.documentElement.style.setProperty('--accent', world.character.accent);
      document.getElementById('pilot')!.textContent = world.character.name;
      document.getElementById('run-seed')!.textContent = `种子  ${world.seed}`;
      renderer.resetEffects();
      handUI.reset();

      // 关卡生成放在这里而不是启动时 ——
      // 菜单阶段不该在后台生成关卡，否则玩家看到的难度
      // 与实际关卡（可能已按旧难度生成）会对不上。
      if (!world.startAct(0)) {
        console.error('关卡生成失败：', world.lastStageError);
      }

      stages.begin();
      lastT = performance.now();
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
    pileViewer.hide();

    /*
     * 经过一次黑场再显示结算。
     *
     * 战斗画面直接换成结算面板会有"啪一下跳过去"的廉价感。
     * 220ms 的黑场给眼睛一个换场缓冲，也是东方正作里进结算的常见处理。
     *
     * 注意 stats 必须在淡出**之前**算好 —— 淡出期间世界状态已经终止，
     * 放到回调里再算会拿到被 onCleared 影响过的数据。
     */
    menuCursor.unbind();
    fadeThrough(() => menuUI.showResult(stats), 380);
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
        startRun(menuUI.currentPick, world.seed);
        break;
      case 'title':
        paused = false;
        pauseUI.close();
        gameStarted = false;
        world.flow.toMenu();
        menuUI.show('title');
        break;
    }
  });

  /** 打开暂停 */
  function openPause(): void {
    if (!gameStarted || paused) return;
    paused = true;
    sfx.cancel();          // 暂停用"取消"音，和 X 键的手感一致
    pileViewer.hide();
    pauseUI.open(world.seed);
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

  // 单机游戏保留内置指令。开发版专用的对象引用仍由末尾的DEV分支控制。
  const devConsole = new DevConsole(document.body, world, (open) => {
    input.reset();
    if (open) { pileViewer.hide(); sfx.turnPage(); } else sfx.cancel();
  });
  window.addEventListener('keydown', e => {
    if (stages.inClear || !isConsoleKey(e) || !gameStarted || paused || deckOverlay.isOpen) return;
    if (!devConsole.isOpen && world.phase !== 'playing' && world.phase !== 'shop') return;
    if (world.pendingRemoveCard || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    e.preventDefault();
    if (!e.repeat) devConsole.toggle();
  });

  let shopHint = '';
  let shopHintTimer = 0;

  function leaveShop(): void {
    if (world.pendingRemoveCard) return;
    shopUI.hide(true);
    shopHint = '';
    shopHintTimer = 0;
    input.reset();
    if (world.shopAfterMidway) {
      world.leaveShopAndAdvance();
      resumeRamp = RAMP_SEC;
      return;
    }
    stages.finish(() => {
      if (!world.leaveShopAndAdvance()) return;
      renderer.resetEffects();
      stages.begin();
      input.reset();
      resumeRamp = RAMP_SEC;
    });
  }

  // ---------- HUD ----------
  const hudGraze = document.getElementById('graze')!;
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
    const stars = lives;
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
    hudEnergyPips.dataset.value = String(Number(value.toFixed(1)));
    for (let i = 0; i < cap; i++) {
      const img = document.createElement('img');
      img.style.opacity = value > i && value < i + 1 ? String(value - i) : '1';
      img.src = i < value
        ? './art/ui/energy_full.png'
        : './art/ui/energy_empty.png';
      img.alt = '';
      hudEnergyPips.appendChild(img);
    }
  }

  const hudWave = document.getElementById('wave')!;
  const hudWaveBar = document.getElementById('wave-bar')!;
  const energyTrack = document.getElementById('energy-track')!;
  const energyFill = energyTrack.querySelector('i')!;
  const drawStatus = document.getElementById('draw-status')!;
  let shownRoute: World['route'] | undefined;
  /** 上一次播放警告音时的整秒数，避免同一秒重复响 */
  let lastWarnSecond = -1;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /**
   * 倒计时警告音。
   *
   * 用 WebAudio 现场合成，不依赖音频素材：
   * 一个短促的方波「嘀」，音量压得很低（0.06），
   * 只作为节奏提示，不该盖过玩家注意力。
   */
  const hudActName = document.getElementById('act-name')!;
  const hudActBanner = document.getElementById('act-banner-img') as HTMLImageElement;
  const hudEnergyPips = document.getElementById('energy-pips')!;

  /** 四幕场景名（用于幕次横幅） */
  const ACT_SCENES = CHAPTERS.map(ch => ch.place + ' · ' + ch.name);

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
        `得分 <b>${world.score}</b>　擦弹 <b>${world.graze}</b>` +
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
    if (devConsole.isOpen || e.repeat) return;
    if (e.key.toLowerCase() === 'm') sfx.toggleMute();
    if (paused) return;
    if (gameStarted && stages.inClear) {
      if (e.key.toLowerCase() === 'z' || e.key === 'Enter') stages.advance();
      input.reset();
      return;
    }
    if (deckOverlay.isOpen && e.key === 'Escape') {
      // 同一渲染帧中在总览里按下的Z/X，关窗后不能带入战斗。
      input.clearPressed();
      sfx.cancel();
      deckOverlay.hide();
      return;
    }

    // 游戏中按 Esc 打开暂停
    if (gameStarted && stages.interactive && world.phase === 'playing' && e.key === 'Escape') {
      openPause();
      e.preventDefault();
      return;
    }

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
    if (devConsole.isOpen) {
      world.input = { dx: 0, dy: 0, focus: false };
      input.clearPressed();
      renderer.render(world, 0);

      syncOverlay();
      return;
    }

    const advancing = gameStarted && !paused && !deckOverlay.isOpen;
    if (advancing) stages.tick(realDt);
    const playing = gameStarted && !paused && world.phase === 'playing' && stages.interactive;
    if (playing && input.consume('tab')) {
      pileViewer.hide();
      sfx.turnPage();
      deckOverlay.toggle(
        [...world.deck.pile.allCards(), ...world.deck.passives],
        world.deck.passiveSlots, world.deck.passives.length,
      );
    } else if (playing && !deckOverlay.isOpen) {
      world.input = input.toInput();
      if (input.consume('x')) world.pressBomb() ? sfx.spell() : sfx.denied();
      if (input.consume('c') && world.deck.pile.handSize > 1) {
        world.deck.cycleSelection();
        sfx.turnPage();
      }
      if (input.consume('z')) {
        const playedIndex = world.deck.selected;
        if (world.playSelectedCard()) {
          handUI.play(playedIndex);
          sfx.card();
          renderer.fx.hit(world.player.x, world.player.y - 10, 0xffda92);
        } else {
          sfx.denied();
          handUI.deny();
        }
      }
      if (input.consume('e')) {
        sfx.turnPage();
        pileViewer.toggle('draw', world.deck.pile);
      }
      if (input.consume('q')) {
        sfx.turnPage();
        pileViewer.toggle('discard', world.deck.pile);
      }
    }
    input.clearPressed();

    let sceneDt = 0;
    // 固定步推进。卡组总览打开时暂停 —— 那是玩家做长期规划的时刻，
    // 需要完整注意力，不能边躲弹边看牌组。
    if (!deckOverlay.isOpen && playing) {
      // 恢复斜坡：把喂给固定步长的 dt 压小，逻辑推进自然变慢
      let scale = 1;
      if (resumeRamp > 0) {
        resumeRamp = Math.max(0, resumeRamp - realDt);
        const t = 1 - resumeRamp / RAMP_SEC;   // 0 → 1
        scale = 0.25 + 0.75 * t;
      }
      sceneDt = Math.min(realDt * scale, .1);
      const previousWave = world.routeWave;
      loop.advance(realDt * scale, () => {
        if (world.phase !== 'playing' || !stages.interactive) return;
        const { lives } = world.player;
        const { kills, coins, graze } = world;
        const energy = world.deck.energy.value;
        const { handSize } = world.deck.pile;
        const overloaded = world.deck.paused;
        world.step();
        if (!overloaded && world.deck.paused) sfx.overload();
        else if (world.deck.pile.handSize > handSize) sfx.draw();
        if (world.player.lives < lives) {
          renderer.fx.playerHit();
          sfx.hit();
        }
        if (world.graze > graze) {
          sfx.graze();
          if (!reduced.matches) {
            renderer.fx.graze(world.player.x, world.player.y);
            hudGraze.animate([{color:'#fff7b0', transform:'translateX(4px)'},{}], 180);
          }
        }
        if (world.deck.energy.value > energy) sfx.recover();
        if (world.kills > kills) sfx.kill();
        if (world.coins > coins && !world.flow.paused) {
          renderer.fx.coinPick(world.player.x, world.player.y);
          sfx.pickup();
        }
        if (world.bombFlashThisStep) {
          renderer.fx.shockwave(world.player.x, world.player.y, 0xbce4ff, FIELD_W, FIELD_H);
        }
      });
      // 逻辑步跨过波间等待时，同一绘制帧就显示新波题字。
      if (world.routeWave !== previousWave) stages.tick(0);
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
      if (advancing && !stages.interactive && !stages.inClear)
        sceneDt = Math.min(realDt, .1) * stages.drift;
      renderer.render(world, sceneDt);
    }

    handUI.render(world);
    pileViewer.syncCounts(world.deck.pile);

    // 牌扇左侧显示下一点灵力的进度，右侧显示抽牌或过载停抽时间
    {
      const e = world.deck.energy;
      const d = world.deck;
      const secs = (n: number) => Math.max(.1, n).toFixed(1) + 's';
      energyTrack.setAttribute('aria-valuenow', String(Math.round(e.progress * 100)));
      energyTrack.classList.toggle('full', e.full);
      energyFill.style.transform = `scaleX(${e.progress})`;
      drawStatus.textContent = d.paused ? '停抽　' + secs(d.pauseLeft) : '抽牌　' + secs(d.drawRemaining);
      drawStatus.classList.toggle('warn', d.paused || d.drawRemaining <= 1);
    }
    passiveUI.render(world.deck.passives, world.deck.passiveSlots);

    // HUD
    hudGraze.textContent = String(world.graze);
    hudScore.textContent = world.score.toLocaleString('en-US');
    hudCoins.textContent = String(world.coins);
    renderLives(world.player.lives);
    renderSpellSlots(world.spell.cards);
    renderEnergy(world.deck.energy.value, world.deck.energy.cap);

    const wv = world.waves;
    const actNames = ['一', '二', '三', '四'];
    const actName = actNames[world.currentAct] ?? String(world.currentAct + 1);

    // 幕次横幅：换文案 + 换横幅图（四幕配色不同）
    const bannerText = `第${actName}幕　${ACT_SCENES[world.currentAct] ?? ''}`;
    if (document.documentElement.dataset.act !== String(world.currentAct + 1)) {
      hudActName.textContent = bannerText;
      const idx = Math.min(4, world.currentAct + 1);
      document.documentElement.dataset.act = String(idx);
      hudActBanner.src = `./art/ui/act_banner_${idx}.png`;
    }

    if (shownRoute !== world.route) {
      shownRoute = world.route;
      showRoute(shownRoute);
    }
    const cur = world.routeWave;
    hudWave.textContent = `WAVE ${cur} / ${world.route.length}${world.phase === 'shop' ? '　小市' : ''}`;
    hudWaveBar.style.width = `${cur / Math.max(1, world.route.length) * 100}%`;

    const waveDef = wv.currentWaveDef;
    const isBossWave = waveDef?.kind === 'boss' || waveDef?.kind === 'midboss';
    const remainSec = wv.waveRemainSeconds;

    if (stages.interactive && wv.phase === 'running' && !wv.betweenWaves && waveDef) {
      const showTimer = isBossWave || remainSec <= 10;
      if (showTimer) {
        const sec = Math.max(0, Math.ceil(remainSec));
        const warn = remainSec <= 10;
        renderer.setFieldTimer(sec, warn);

        // 每秒一声警告（只在 ≤10 秒时）
        if (warn && sec !== lastWarnSecond) {
          lastWarnSecond = sec;
          sfx.warning();
        }
      } else {
        renderer.setFieldTimer(null, false);
        lastWarnSecond = -1;
      }
    } else {
      renderer.setFieldTimer(null, false);
      lastWarnSecond = -1;
    }

    if (world.phase !== 'playing' && pileViewer.isOpen) pileViewer.hide();
    if (world.phase === 'cleared' && gameStarted && !stages.inClear) {
      stages.finish(() => endRun('cleared'));
    }

    if (shopHintTimer > 0) {
      shopHintTimer -= realDt;
      if (shopHintTimer <= 0) {
        shopHint = '';
        shopUI.clearHint();
      }
    }

    if (world.phase === 'shop' && stages.trading) {
      shopUI.show(
        world.shop,
        world.coins,
        world.deck.pile.allCards(),
        world.pendingRemoveCard,
        world.shopGift,
        world.currentAct,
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

  if (import.meta.env.DEV) {
    Object.assign(window, { __world: world, __fx: renderer.fx, __pixiApp: app, __frame: frame });
  }
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML =
    `<pre style="color:#f66;padding:20px;font:13px monospace">启动失败：\n${String(err)}</pre>`;
});
