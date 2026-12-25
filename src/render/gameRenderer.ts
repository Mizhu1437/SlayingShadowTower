/**
 * 游戏渲染层。
 *
 * 只读 World 的状态，不做任何游戏逻辑判断。
 * 所有位置都在逻辑坐标系（384×448），由容器统一放大到屏幕。
 */

import { Application, Assets, Container, Graphics, GraphicsContext, Sprite, Text, Texture } from 'pixi.js';
import { StageBackdrop } from './stageBackdrop';
import { Effects } from './effects';
import type { World } from '../core/world';
import { FIELD_W, FIELD_H } from '../core/world';
import { PlayerShots } from '../core/shot/playerShots';

const COLORS = {
  bg: 0x0a0c16,
  shot: 0x9fe3ff,
  shotOrb: 0xffd98a,
  shotTalisman: 0xc79bff,
  fireCore: 0xfff2b0,
  coin: 0xffd479,
  fireMid: 0xffa63d,
  fireEdge: 0xff4d2e,
  enemy: 0xff6b8a,
  enemyFlash: 0xffffff,
  player: 0xff5f7e,
  playerCore: 0xffffff,
  hitbox: 0xff2222,

} as const;

// 三档共用图形数据。分别画暗边、亮色和白心，整颗染色会连白心一起染掉。
function bulletShape(color: number): GraphicsContext {
  return new GraphicsContext()
    .ellipse(0, 0, 3.5, 4.9).fill({ color: 0x09071b, alpha: .83 })
    .ellipse(0, 0, 3, 4.45).fill(color)
    .ellipse(0, 0, 1.45, 2.8).fill(0xfffcff);
}

export class GameRenderer {
  readonly root: Container;

  /** 四幕背景与静止遮罩 */
  private backdrop: StageBackdrop | null = null;
  /** 素材加载前用的纯色底，加载完成后隐藏 */
  private fallbackBg: Graphics | null = null;

  /**
   * 战斗框内的波次倒计时。
   *
   * 为什么画在 canvas 里而不是用 DOM：
   * DOM 版本放在 body 上，会被 canvas 遮挡（层叠上下文问题，
   * 试过调 z-index / 移入 #stage 都不行）；
   * 而 canvas 内的 Text 天然处于场景图最上层，不受此影响。
   */
  private fieldTimerText!: Text;
  private lastTimerSec = -1;
  private readonly shotLayer: Container;
  private readonly enemyLayer: Container;
  private readonly bulletLayer: Container;
  private readonly playerLayer: Container;

  /** 自机子弹：按 kind 分组复用 Graphics */
  private readonly shotGfx: Graphics[] = [];
  private readonly shotNeedleGfx: Graphics[] = [];
  private readonly shotOrbGfx: Graphics[] = [];
  private readonly shotTalismanGfx: Graphics[] = [];
  /** 火鸟：每枚由多个 Graphics 组成的容器 */
  private readonly firebirdGfx: Container[] = [];
  /** 蜃銭掉落物 */
  private readonly coinGfx: Graphics[] = [];
  private readonly COIN_CAP = 64;
  private readonly FIREBIRD_CAP = 32;

  private enemyGfx: Graphics[] = [];
  /** 敌人底部柔光 */
  private enemyGlow: Graphics[] = [];
  /** 敌人贴图 */
  private enemySprite: Sprite[] = [];
  /** 已经炸过的敌人，避免一帧内重复触发爆散 */
  private enemyBurstDone = new WeakSet<object>();
  /** 妖精贴图（加载失败时为 null，敌人回退到几何圆） */
  private fairyTexture: Texture | null = null;

  /** 特效层 */
  private readonly effects = new Effects();
  /** 渲染用时钟（秒），只服务于纯表现动画 */
  private clock = 0;
  private readonly bulletGfx: Graphics[] = [];
  private readonly bullets = [bulletShape(0x53baff), bulletShape(0xffb350), bulletShape(0xfa73af)];

  private playerGfx!: Container;
  private playerHalo!: Graphics;
  /** 自机像素贴图（加载成功后替换掉几何本体） */
  private playerSprite: Sprite | null = null;
  /** 几何兜底本体，贴图就位后隐藏 */
  private playerFallback: Graphics | null = null;
  private hitboxGfx!: Graphics;
  private playerInvulnRing!: Graphics;
  /** 决死窗口的视觉提示（红色脉冲圆环） */
  private deathbombRing!: Graphics;
  /** 炸弹释放时的全屏白闪 */
  private bombFlash!: Graphics;
  private bombFlashAlpha = 0;
  /** 决死时的全屏红罩 */
  private deathbombVeil!: Graphics;

  private readonly SHOT_CAP = 1024;
  private readonly BULLET_CAP = 4096;


  private readonly scale: number;

  constructor(app: Application, scale = 1.6) {
    this.scale = scale;

    this.root = new Container();
    this.root.scale.set(scale);

    // 兜底底色：素材加载完成前先垫一层，避免闪出画布底板色。
    // 加载完成后必须隐藏它 —— 它是最底层，背景图层插在它下面，
    // 如果留着会把背景完全挡住（第一次接入时就是这个原因导致背景看不见）。
    const bg = new Graphics()
      .rect(0, 0, FIELD_W, FIELD_H)
      .fill(COLORS.bg);
    this.root.addChild(bg);
    this.fallbackBg = bg;

    // 场地边框
    const frame = new Graphics()
      .rect(0, 0, FIELD_W, FIELD_H)
      .stroke({ width: 1, color: 0x2a3350, alpha: 0.9 });
    this.root.addChild(frame);

    this.shotLayer = new Container();
    this.enemyLayer = new Container();
    this.bulletLayer = new Container();
    this.playerLayer = new Container();
    this.root.addChild(this.shotLayer, this.enemyLayer, this.bulletLayer, this.playerLayer);

    /*
     * 战斗层裁剪到战场矩形内。
     *
     * 敌人是从战场外飞进来的，弹幕也会飞出去；不加遮罩的话，
     * 画布是全屏的，这些本该看不见的东西会画在战场外面 ——
     * 表现为屏幕边缘突然冒出一个半截的敌人。
     *
     * 只裁实体层，背景（StageBackdrop）和 HUD 不裁，
     * 它们本来就该铺满。
     */
    const fieldMask = new Graphics().rect(0, 0, FIELD_W, FIELD_H).fill(0xffffff);
    this.root.addChild(fieldMask);
    for (const layer of [this.shotLayer, this.enemyLayer, this.bulletLayer, this.playerLayer]) {
      layer.mask = fieldMask;
    }

    /*
     * 特效层压在实体之上、HUD 之下。
     *
     * 粒子必须盖住敌人和弹幕 —— 击破爆散如果被敌人自己挡住，
     * 就失去"这里刚炸开"的意义。
     * 闪屏也在这个层里，跟着一起被战场矩形裁剪。
     */
    this.root.addChild(this.effects.root);
    this.effects.root.mask = fieldMask;

    this.buildShotPool();
    this.buildCoinPool();
    this.buildBulletPool();
    this.buildPlayer();

    app.stage.addChild(this.root);
  }

  private buildShotPool(): void {
    // needle：细长白针
    for (let i = 0; i < this.SHOT_CAP; i++) {
      const g = new Graphics()
        .roundRect(-1.2, -7, 2.4, 14, 1.2)
        .fill(COLORS.shot);
      g.visible = false;
      this.shotNeedleGfx.push(g);
      this.shotLayer.addChild(g);
      this.shotGfx.push(g);
    }
    // orb / talisman 共用一套，先用同一批 needle 占位（数量足够）
    for (let i = 0; i < this.SHOT_CAP; i++) {
      const g = new Graphics().circle(0, 0, 3.2).fill(COLORS.shotOrb);
      g.visible = false;
      this.shotOrbGfx.push(g);
      this.shotLayer.addChild(g);
    }
    for (let i = 0; i < this.SHOT_CAP; i++) {
      const g = new Graphics()
        .rect(-2, -6, 4, 12)
        .fill(COLORS.shotTalisman);
      g.visible = false;
      this.shotTalismanGfx.push(g);
      this.shotLayer.addChild(g);
    }

    // 火鸟：用图形拼成「由炎弹聚成的鸟」
    //
    // 形态说明（从这张参考图只能确认"密集橙色光点聚成一团"，
    // 具体轮廓由这里定义）：中央一个亮核，两侧各三片渐小的翼羽，
    // 后方拖一条逐渐变暗的尾焰。
    for (let i = 0; i < this.FIREBIRD_CAP; i++) {
      const c = new Container();

      // 尾焰（最暗，在最后面）
      for (let t = 0; t < 3; t++) {
        const tail = new Graphics()
          .ellipse(0, 12 + t * 9, 7 - t * 1.6, 12 - t * 2.5)
          .fill({ color: COLORS.fireEdge, alpha: 0.42 - t * 0.11 });
        c.addChild(tail);
      }

      // 双翼：左右各三片，逐渐变小、变暗
      for (let w = 0; w < 3; w++) {
        const len = 26 - w * 7;
        const wid = 9 - w * 2;
        const alpha = 0.75 - w * 0.18;
        const dy = 2 + w * 4;

        const right = new Graphics()
          .poly([0, 0, len, dy - wid, len * 0.75, dy + wid, 0, wid * 0.6])
          .fill({ color: w === 0 ? COLORS.fireMid : COLORS.fireEdge, alpha });
        right.position.set(3, dy);
        c.addChild(right);

        const left = new Graphics()
          .poly([0, 0, -len, dy - wid, -len * 0.75, dy + wid, 0, wid * 0.6])
          .fill({ color: w === 0 ? COLORS.fireMid : COLORS.fireEdge, alpha });
        left.position.set(-3, dy);
        c.addChild(left);
      }

      // 外焰
      const glow = new Graphics()
        .circle(0, 0, 15)
        .fill({ color: COLORS.fireEdge, alpha: 0.55 });
      c.addChild(glow);

      // 亮核
      const core = new Graphics()
        .circle(0, 0, 7)
        .fill({ color: COLORS.fireCore, alpha: 0.95 });
      c.addChild(core);

      c.visible = false;
      this.firebirdGfx.push(c);
      this.shotLayer.addChild(c);
    }
  }

  private buildCoinPool(): void {
    for (let i = 0; i < this.COIN_CAP; i++) {
      const g = new Graphics()
        .circle(0, 0, 5)
        .fill(COLORS.coin).stroke({ width: 1, color: 0x783923 })
        .circle(0, 0, 4).stroke({ width: .85, color: 0xfff6cf })
        .rect(-1.55, -1.55, 3.1, 3.1).fill(0x783923);
      g.visible = false;
      this.coinGfx.push(g);
      this.shotLayer.addChild(g);
    }
  }

  private buildBulletPool(): void {
    for (let i = 0; i < this.BULLET_CAP; i++) {
      const g = new Graphics(this.bullets[0]);
      g.visible = false;
      this.bulletGfx.push(g);
      this.bulletLayer.addChild(g);
    }
  }

  private buildPlayer(): void {
    // 外圈光晕
    // 外圈柔光。半径要大于自机贴图（34px 见方，即半径 17），
    // 否则会被贴图完全盖住，起不到"自机在发光"的作用。
    const halo = new Graphics();
    for (let r = 20; r >= 8; r -= 3) halo.circle(0, 0, r).fill({ color: 0xffffff, alpha: 0.045 });
    this.playerHalo = halo;
    // 本体（实心圆，不带白色核心）
    //
    // 为什么去掉白核心：自机本体原来中心有个半径 2 的白点，
    // 而判定点半径是 2.6，两者几乎一样大。
    // 结果高速状态下玩家会误以为"判定点一直显示着"，
    // 反而失去了"按住 Shift 才能确认判定位置"的信号意义。
    // 判定点必须是低速时唯一出现的那个点。
    const body = new Graphics().circle(0, 0, 5).fill(COLORS.player);
    this.playerFallback = body;

    /*
     * 自机贴图。
     *
     * 尺寸定 34×34 而不是贴图原尺寸 48：
     *   1. 战场逻辑尺寸只有 384×448，48px 的自机会占掉 1/8 高度，太大
     *   2. 34px 在 384 宽的场里约占 1/11，斑马线细节还看得见
     *
     * 纹理是异步加载的，所以这里先放一个空 Sprite 占位，
     * 加载完成后由 loadPlayerSprite() 填进去并隐藏几何本体。
     */
    const spr = new Sprite();
    spr.anchor.set(0.5, 0.5);
    spr.visible = false;
    this.playerSprite = spr;

    this.playerGfx = new Container();
    const pc = this.playerGfx;
    pc.addChild(halo, body, spr);

    // 判定点（低速时显示）
    //
    // 只画一个实心小圆，不画外圈。
    // 外圈会让人以为"圈的边缘才是判定边界"，从而误判自己的位置。
    // 判定点的作用恰恰是告诉玩家"你实际只有这么小一点"，
    // 所以视觉上必须是一个干净的点。
    this.hitboxGfx = new Graphics();
    this.hitboxGfx
      .circle(0, 0, 2.6)
      .fill({ color: 0xffffff, alpha: 1 });
    this.hitboxGfx.visible = false;

    // 无敌闪烁环
    // 半径必须大于自机贴图的视觉半径（约 17），否则会像"腰上套了个圈"
    this.playerInvulnRing = new Graphics()
      .circle(0, 0, 22)
      .stroke({ width: 1.5, color: 0xffd166, alpha: 0.8 });
    this.playerInvulnRing.visible = false;

    // 决死窗口提示：三层同心红环
    this.deathbombRing = new Graphics();
    this.deathbombRing
      .circle(0, 0, 22)
      .stroke({ width: 2, color: 0xff3b5c, alpha: 0.95 })
      .circle(0, 0, 30)
      .stroke({ width: 1.5, color: 0xff3b5c, alpha: 0.55 })
      .circle(0, 0, 40)
      .stroke({ width: 1, color: 0xff3b5c, alpha: 0.28 });
    this.deathbombRing.visible = false;

    // 添加顺序即渲染层级（后加的在上层）。
    //
    // 判定点必须在自机本体**之后**添加，否则会被自机盖住看不见 ——
    // 这正是之前"按住 Shift 却看不到判定点"的原因。
    // 但它又要在无敌环与决死环之下，避免挡住那些提示。
    this.playerLayer.addChild(pc);
    this.playerLayer.addChild(this.hitboxGfx);
    this.playerLayer.addChild(this.playerInvulnRing);
    this.playerLayer.addChild(this.deathbombRing);

    // 全屏白闪（覆盖在最上层，初始透明）
    this.bombFlash = new Graphics()
      .rect(0, 0, FIELD_W, FIELD_H)
      .fill(0xffffff);
    this.bombFlash.alpha = 0;
    this.bombFlash.visible = false;

    // 决死时的全屏红罩（在白闪之下）
    this.deathbombVeil = new Graphics()
      .rect(0, 0, FIELD_W, FIELD_H)
      .fill(0xff1025);
    this.deathbombVeil.alpha = 0;
    this.deathbombVeil.visible = false;

    this.root.addChild(this.deathbombVeil);
    this.root.addChild(this.bombFlash);
  }

  /** 每帧同步一次 */
  /**
   * 初始化四幕背景。必须在 preload 之后调用。
   *
   * 背景层要插在 root 的**最底部**（场地边框之前），
   * 否则会盖住弹幕。用 addChildAt(0) 而不是 addChild。
   */
  async initBackdrop(): Promise<void> {
    const bd = new StageBackdrop();
    await bd.preload();
    bd.build();
    this.root.addChildAt(bd.root, 0);
    // 背景层在最底层，兜底底色必须让位
    if (this.fallbackBg) this.fallbackBg.visible = false;
    this.backdrop = bd;
  }

  /**
   * 加载自机像素贴图。
   *
   * 必须在 PixiJS 的 Application 初始化之后调用（需要 renderer 就绪）。
   * 加载失败不影响游戏 —— 会保留几何圆形本体，只是不好看。
   *
   * 关键：纹理必须设成 **nearest** 采样。
   * 像素画用线性采样会糊成一团，那是贴图看起来"脏"的最常见原因。
   */
  /**
   * 加载妖精贴图。
   *
   * 失败不抛错：敌人会回退成几何圆，游戏照常可玩。
   * 一个纯美术资源不该让整个对局起不来。
   */
  async loadFairySprite(): Promise<void> {
    const base = import.meta.env.BASE_URL ?? '/';
    const url = `${base}art/pixel/pixel_fairy.png`.replace('//', '/');
    try {
      const tex = await Assets.load<Texture>(url);
      tex.source.scaleMode = 'nearest';
      this.fairyTexture = tex;
    } catch (err) {
      console.warn('[enemy] 妖精贴图加载失败，回退几何图形', err);
    }
  }

  async loadPlayerSprite(): Promise<void> {
    if (!this.playerSprite) return;

    const base = import.meta.env.BASE_URL ?? '/';
    const url = `${base}art/pixel/pixel_player.png`.replace('//', '/');

    try {
      const tex = await Assets.load<Texture>(url);
      tex.source.scaleMode = 'nearest';

      const spr = this.playerSprite;
      spr.texture = tex;
      // 48 → 34。战场宽 384，34px 约占 1/11，细节能看清
      spr.scale.set(34 / tex.width);
      spr.visible = true;

      // 贴图就位后隐藏几何本体，避免两个重叠
      if (this.playerFallback) this.playerFallback.visible = false;
    } catch (err) {
      console.warn('[player] 自机贴图加载失败，保留几何本体', err);
    }
  }

  /** 创建战斗框内的倒计时 Text（放在最上层） */
  initFieldTimer(): void {
    this.fieldTimerText = new Text({
      text: '',
      resolution: 2,
      style: {
        fontFamily: 'Consolas, Menlo, monospace',
        fontSize: 23,
        fontWeight: '700',
        fill: 0xffd479,
        stroke: { color: 0x15142a, width: 3 },
        dropShadow: { color: 0x000000, blur: 6, distance: 2, alpha: 0.9 },
      },
    });
    this.fieldTimerText.anchor.set(1, 0);   // 右上角对齐
    // 贴在战场右上角内侧
    this.fieldTimerText.position.set(FIELD_W - 14, 12);
    this.fieldTimerText.visible = false;
    this.root.addChild(this.fieldTimerText);
  }

  /**
   * 更新战斗框内倒计时。
   *
   * @param sec 剩余整秒；null 表示隐藏
   * @param warn 是否进入警告状态（变红）
   */
  setFieldTimer(sec: number | null, warn: boolean): void {
    if (!this.fieldTimerText) return;

    if (sec === null) {
      this.fieldTimerText.visible = false;
      this.lastTimerSec = -1;
      return;
    }

    this.fieldTimerText.visible = true;
    if (sec !== this.lastTimerSec) {
      this.lastTimerSec = sec;
      this.fieldTimerText.text = String(sec);
    }
    this.fieldTimerText.style.fill = warn ? 0xff4d5e : 0xffd479;
    // 警告时轻微放大脉动
    const k = warn ? 1 + 0.06 * Math.sin(this.clock / .16) : 1;
    this.fieldTimerText.scale.set(k);
  }

  render(world: World, dt = 1 / 60): void {
    /*
     * 表现层时钟。
     *
     * 和逻辑时钟分开：敌人浮动、光晕脉动这些只服务观感，
     * 用真实 dt 推进即可，不该被固定步长的累加影响。
     */
    this.clock += dt;
    this.backdrop?.update(world.currentAct, dt, world.waves.currentWave, world.waves.totalWaves);

    this.renderPlayer(world, dt);
    this.renderShots(world);
    this.renderCoinDrops(world);
    this.renderEnemies(world);
    this.renderBullets(world);
    this.renderBombFlash(world, dt);
    this.effects.update(dt);
    this.renderHud(world);
  }

  resetEffects(): void {
    this.effects.reset();
    this.bombFlashAlpha = 0;
    this.bombFlash.visible = false;
    this.clock = 0;
    this.backdrop?.reset();
  }

  get fx(): Effects {
    return this.effects;
  }

  /** 炸弹释放时的全屏白闪 */
  private renderBombFlash(world: World, dt: number): void {
    if (dt && world.bombFlashThisStep) {
      this.bombFlashAlpha = 0.18;
      this.bombFlash.visible = true;
    }
    if (this.bombFlashAlpha > 0) {
      this.bombFlashAlpha = Math.max(0, this.bombFlashAlpha - dt * 1.5);
      this.bombFlash.alpha = this.bombFlashAlpha;
      if (this.bombFlashAlpha === 0) this.bombFlash.visible = false;
    }

    // 决死时的全屏红罩：脉冲闪烁，极短时间内必须抓住玩家的注意。
    // 注意：透明度必须克制——玩家仍要能看清弹幕，否则等于致盲。
    if (world.spell.phase === 'deathbomb') {
      const left = world.spell.deathbombLeftSeconds;
      this.deathbombVeil.visible = true;
      this.deathbombVeil.alpha = 0.05 + 0.055 * Math.abs(Math.sin(left * 55));
    } else if (this.deathbombVeil.visible) {
      this.deathbombVeil.visible = false;
      this.deathbombVeil.alpha = 0;
    }
  }

  private renderPlayer(world: World, dt: number): void {
    const p = world.player;
    const pc = this.playerGfx;
    pc.position.set(p.x, p.y);
    this.playerHalo.tint = world.character.accent;
    this.playerHalo.scale.set((p.focusing ? .72 : 1) + .05 * Math.sin(this.clock * 4));
    this.hitboxGfx.position.set(p.x, p.y);
    this.hitboxGfx.scale.set(p.cfg.hitRadius / 2.6);
    if (this.playerSprite) {
      const tilt = world.input.dx * (p.focusing ? 0.055 : 0.16);
      this.playerSprite.y = Math.sin(this.clock * 3) * (p.focusing ? .2 : 1.1);
      this.playerSprite.rotation += (tilt - this.playerSprite.rotation) * (1 - Math.exp(-12 * dt));
    }
    this.playerInvulnRing.position.set(p.x, p.y);
    this.deathbombRing.position.set(p.x, p.y);

    // 低速时显示判定点
    this.hitboxGfx.visible = p.focusing && !p.dead;

    // 决死窗口：只剩一点时间，必须让玩家看见
    const inDeathbomb = world.spell.phase === 'deathbomb';
    if (inDeathbomb) {
      this.deathbombRing.visible = true;
      // 快速脉冲：越接近结束闪得越快
      const left = world.spell.deathbombLeftSeconds;
      const pulse = 0.55 + 0.45 * Math.sin(left * 90);
      this.deathbombRing.alpha = pulse;
      // 轻微放大，强化"要炸了"的感觉
      const k = 1 + (1 - Math.min(1, left / 0.5)) * 0.35;
      this.deathbombRing.scale.set(k);
    } else {
      this.deathbombRing.visible = false;
      this.deathbombRing.scale.set(1);
    }

    // 无敌时闪烁
    if (p.invuln > 0 && !inDeathbomb) {
      const blink = Math.floor(p.invuln * 12) % 2 === 0;
      pc.alpha = blink ? 0.35 : 1;
      this.playerInvulnRing.visible = true;
      this.playerInvulnRing.alpha = 0.4 + 0.4 * Math.sin(p.invuln * 18);
    } else {
      pc.alpha = p.dead ? 0 : 1;
      this.playerInvulnRing.visible = false;
    }
  }

  /** 蜃銭掉落物 */
  private renderCoinDrops(world: World): void {
    const drops = world.coinDrops;
    const n = Math.min(drops.length, this.coinGfx.length);

    const t = this.clock / 0.26;
    for (let i = 0; i < n; i++) {
      const d = drops[i]!;
      const g = this.coinGfx[i]!;
      g.visible = true;
      g.position.set(d.x, d.y);
      // 呼吸式闪动，提示可以捡
      const pulse = 1 + 0.18 * Math.sin(t + i * 1.3);
      g.scale.set(pulse);
      // 快消失时变淡
      g.alpha = d.life < 2 ? 0.35 + 0.35 * Math.sin(t * 4 + i) : 1;
    }

    for (let i = n; i < this.coinGfx.length; i++) {
      this.coinGfx[i]!.visible = false;
    }
  }

  private renderShots(world: World): void {
    const s = world.cardShots.shots;
    const f = s.field;

    let nNeedle = 0;
    let nOrb = 0;
    let nTalisman = 0;
    let nFirebird = 0;

    const limit = f.scanLimit;
    for (let i = 0; i < limit; i++) {
      if (f.state[i] !== 1) continue;

      const x = f.x[i]!;
      const y = f.y[i]!;
      const kind = s.kind[i];

      if (kind === PlayerShots.KIND_ORB) {
        const g = this.shotOrbGfx[nOrb++];
        if (!g) continue;
        g.visible = true;
        g.position.set(x, y);
      } else if (kind === PlayerShots.KIND_FIREBIRD) {
        const c = this.firebirdGfx[nFirebird++];
        if (!c) continue;
        c.visible = true;
        c.position.set(x, y);
        // 火鸟朝飞行方向（默认向上），带一点呼吸式脉动
        c.rotation = Math.atan2(f.vy[i]!, f.vx[i]!) + Math.PI / 2;
        const pulse = 1 + 0.09 * Math.sin(this.clock / 0.07 + i);
        c.scale.set(pulse);
        c.alpha = 0.92 + 0.08 * Math.sin(this.clock / 0.045 + i * 2);
      } else if (kind === PlayerShots.KIND_TALISMAN) {
        const g = this.shotTalismanGfx[nTalisman++];
        if (!g) continue;
        g.visible = true;
        g.position.set(x, y);
      } else {
        const g = this.shotNeedleGfx[nNeedle++];
        if (!g) continue;
        g.visible = true;
        g.position.set(x, y);
        // 让针头朝向飞行方向
        g.rotation = Math.atan2(f.vy[i]!, f.vx[i]!) + Math.PI / 2;
      }
    }

    for (let i = nNeedle; i < this.shotNeedleGfx.length; i++) {
      this.shotNeedleGfx[i]!.visible = false;
    }
    for (let i = nOrb; i < this.shotOrbGfx.length; i++) {
      this.shotOrbGfx[i]!.visible = false;
    }
    for (let i = nTalisman; i < this.shotTalismanGfx.length; i++) {
      this.shotTalismanGfx[i]!.visible = false;
    }
    for (let i = nFirebird; i < this.firebirdGfx.length; i++) {
      this.firebirdGfx[i]!.visible = false;
    }
  }

  /**
   * 敌人渲染。
   *
   * 从"几何圆 + 椭圆翅膀"换成真正的像素妖精贴图。
   *
   * 为什么：原来的圆在深色背景上像一块会动的污渍，
   * 无论怎么调色都摆脱不了"占位符"感 —— 这是画面里最重的 AI 味来源。
   * 换成贴图后，妖精有脸、有裙摆、有半透明翅膀，一眼能认出是活物。
   *
   * 每只敌人由三部分组成：
   *   glow   底部柔光（衬托，避免贴图直接贴在背景上）
   *   body   主贴图（随体型缩放 + 轻微上下浮动）
   *   hpBar  血条（受伤后才出现）
   */
  private renderEnemies(world: World): void {
    const enemies = world.enemies;

    while (this.enemyGfx.length < enemies.length) {
      const g = new Graphics();
      g.visible = false;
      this.enemyGfx.push(g);
      this.enemyLayer.addChild(g);

      const glow = new Graphics().circle(0, 0, 1).fill({ color: 0xffffff, alpha: 0.1 });
      glow.visible = false;
      this.enemyGlow.push(glow);
      this.enemyLayer.addChild(glow);

      const spr = new Sprite();
      spr.anchor.set(0.5, 0.5);
      spr.visible = false;
      this.enemySprite.push(spr);
      this.enemyLayer.addChild(spr);
    }

    const t = this.clock;

    for (let i = 0; i < this.enemyGfx.length; i++) {
      const g = this.enemyGfx[i]!;
      const glow = this.enemyGlow[i]!;
      const spr = this.enemySprite[i]!;
      const e = enemies[i];

      if (!e) {
        g.visible = false;
        glow.visible = false;
        spr.visible = false;
        continue;
      }

      const r = e.radius;

      // 体型分档：杂兵 / 精英 / 道中 / 关底
      const tier = r <= 14 ? 0 : r <= 23 ? 1 : r <= 31 ? 2 : 3;
      const PALETTE = [
        { glow: 0xb98cf0, tint: 0xffffff },  // 杂兵：本色
        { glow: 0xb47ce8, tint: 0xe8dcff },  // 精英：淡紫
        { glow: 0xffcf6b, tint: 0xffe6b8 },  // 道中：金
        { glow: 0xff8a6b, tint: 0xffc9b8 },  // 关底：赤
      ][tier]!;

      // 击破瞬间向外炸一下
      if (e.dead && e.origin === 'mirage' && !this.enemyBurstDone.has(e)) {
        this.enemyBurstDone.add(e);
        this.effects.burst(e.x, e.y, PALETTE.glow, r);
      }

      // ---------- 底部柔光 ----------
      glow.visible = !e.dead;
      glow.position.set(e.x, e.y);
      glow.clear();
      const pulse = 1 + Math.sin(t * 3.1 + i * 1.7) * 0.06;
      /*
       * 柔光只做"压在贴图后面的底光"，不能比贴图还显眼。
       *
       * 原来两层圆半径 1.55r 和 1.15r，叠出来是一个灰白色的光盘，
       * 像给妖精套了个圈 —— 反而抢过了本体。
       * 现在收到 1.05r，透明度也压到 0.1 上下，只在边缘留一点晕。
       */
      glow.circle(0, 0, r * 1.05 * pulse).fill({ color: PALETTE.glow, alpha: 0.11 });
      if (tier >= 1 && !e.dead) {
        const ring = r * (tier === 1 ? 1.18 : 1.29);
        const color = e.status.isBurning ? 0xff9360 : PALETTE.glow;
        glow.circle(0, 0, ring).stroke({ width: 0.8, color, alpha: 0.62 });
        if (tier >= 2 && e.origin === 'mirage') {
          // 道中与关底的折面翼随相位开合，避开弹幕所在的上层。
          const spread = .88 + .1 * Math.sin(t * 2.7);
          const edge = [0xb6abff, 0x8eeaff, 0xe097ff, 0xffc47a][world.currentAct];
          glow.circle(0, 0, ring - 3).stroke({ color: edge, width: .6, alpha: .5 });
          glow.circle(0, 0, r * .78).fill({ color: 0x18112c, alpha: .74 });
          for (const sign of [-1, 1]) {
            for (let j = 0; j < 3; j++) {
              const x = sign * r, tip = x * (1.34 - .14 * j) * spread;
              const y = r * ((j - 1) * .67 - .15 + .09 * Math.sin(t * 2.7 + j));
              glow.poly([x * .2, 0, tip * .71, y - 5, tip, y - 9, tip * .81, y + 5])
                .fill({ color: edge, alpha: .75 });
              glow.poly([x * .2, 0, tip, y - 9, tip * .81, y + 5])
                .fill({ color, alpha: .68 });
            }
          }
        }
        const petals = tier === 1 ? 4 : 8;
        for (let j = 0; j < petals; j++) {
          const a = t * (0.43 + e.currentPhase * 0.12) + j * Math.PI * 2 / petals;
          const x = Math.cos(a), y = Math.sin(a);
          glow.moveTo(x * (ring + tier * 2), y * (ring + tier * 2))
            .lineTo(x * ring - y * 2, y * ring + x * 2)
            .lineTo(x * (ring - 3), y * (ring - 3))
            .lineTo(x * ring + y * 2, y * ring - x * 2)
            .closePath().fill({ color, alpha: 0.86 });
        }
      }

      // ---------- 本体贴图 ----------
      /*
       * 贴图必须在加载完成后才赋给 Sprite。
       *
       * 池子是在构造函数里建的，那时纹理还没加载完，
       * 如果只在建池时 new Sprite(texture)，拿到的永远是空纹理 ——
       * 表现就是敌人只剩一圈柔光，中间是透明的。
       * 所以每次渲染时检查一次引用是否一致。
       */
      if (this.fairyTexture && spr.texture !== this.fairyTexture) {
        spr.texture = this.fairyTexture;
      }

      spr.visible = true;
      // 上下浮动：只靠位移的敌人在画面上仍然"死"，
      // 加一点正弦起伏就有生命感，成本几乎为零
      const bob = e.y === e.targetY ? Math.sin(t * 2.4 + i * 2.1) * r * 0.05 : 0;
      spr.position.set(e.x, e.y + bob);
      spr.rotation = 0;
      const virtual = e.origin === 'mirage';
      spr.alpha = virtual ? .89 + .07 * Math.sin(t * 3 + i) : 1;
      spr.tint = e.hitFlash > 0 ? 0xffffff : virtual ? 0xcdecff : 0xffe2c4;

      if (this.fairyTexture) {
        // 贴图是 48px 见方的，按敌人半径映射。
        // 2.3 倍：视觉略大于碰撞半径（对玩家更宽容），但不会占满屏幕
        const target = r * (tier >= 2 ? 1.59 : 2.3);
        const k = target / 48;
        spr.scale.set(k);

        if (e.dead) {
          // 消散：放大 + 淡出
          const ft = Math.max(0, e.fadeOut / 0.25);
          spr.alpha = ft;
          if (virtual) {
            spr.scale.set(k * (1 + (1 - ft) * 0.5));
          } else {
            // 保持实体完整。飞跃走斜向抛物线，其他来客缓慢升起。
            const u = 1 - ft;
            if (e.origin === 'leaper') {
              spr.x += 95 * u;
              spr.y -= 230 * u * u;
              spr.rotation = -.4 * u;
            } else spr.y -= 24 * u;
          }
        }
      } else {
        // 贴图没加载成功的兜底：至少还是个小圆，不会凭空消失
        spr.visible = false;
        g.visible = true;
        g.position.set(e.x, e.y);
        g.clear().circle(0, 0, r).fill(PALETTE.glow);
        if (e.dead) g.visible = false;
      }

      // ---------- 血条 ----------
      if (this.fairyTexture) g.clear();
      g.position.set(e.x, e.y);
      if (!e.dead && e.maxHp > 1 && e.hp < e.maxHp) {
        g.visible = true;
        const w = r * 2;
        const ratio = e.hp / e.maxHp;
        g.rect(-r, -r - 8, w, 2.4).fill({ color: 0x1a2135, alpha: 0.9 });
        g.rect(-r, -r - 8, w * ratio, 2.4).fill(0xffd166);
      } else if (this.fairyTexture) {
        g.visible = false;
      }
    }
  }

  private renderBullets(world: World): void {
    const f = world.enemyBullets;
    const limit = f.scanLimit;
    let n = 0;

    for (let i = 0; i < limit; i++) {
      if (f.state[i] !== 1) continue;
      const g = this.bulletGfx[n++];
      if (!g) break;
      g.visible = true;
      g.position.set(f.x[i]!, f.y[i]!);
      g.rotation = Math.atan2(f.vy[i]!, f.vx[i]!) - Math.PI / 2;
      g.scale.set(f.radius[i]! / 3.8);
      const shape = this.bullets[f.radius[i] >= 6 ? 2 : f.radius[i] >= 5 ? 1 : 0];
      if (g.context !== shape) g.context = shape;
    }

    for (let i = n; i < this.bulletGfx.length; i++) {
      this.bulletGfx[i]!.visible = false;
    }
  }

  /**
   * canvas 内的 HUD 文字已全部下放到 DOM。
   *
   * 为什么改：新布局要求右侧图标栏、战场内左上信息条，
   * 这些用 DOM 画更合适（图标贴图、对齐、可访问性都更好），
   * 而 canvas 文字会和它们重叠。这里只保留一个空实现占位，
   * 将来若需要重新在 canvas 内画东西（如幕次横幅）也有地方落。
   */
  private renderHud(_world: World): void {
    void _world;
  }

  /** 画布尺寸（含缩放） */
  get canvasWidth(): number {
    return FIELD_W * this.scale;
  }

  get canvasHeight(): number {
    return FIELD_H * this.scale;
  }
}
