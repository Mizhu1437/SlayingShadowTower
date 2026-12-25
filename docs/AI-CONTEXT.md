# AI 协作上下文（AI-CONTEXT）

> 2026-12-23界面复核　公开的波号见World.routeWave，包含无时限商店。WaveRunner和debugJumpToWave保留战斗索引。控制台已转换成公开波号。2026-12-25起相邻战斗波间隔2秒，由WaveRunner计时，期间World照常推进。幕间与同步报波见[StageFlow](../src/ui/stageFlow.ts)，键位见[preferences](../src/ui/preferences.ts)，小市两侧立绘使用现有资源。第四幕最终战的控制台指令是 `wave 4 4`。

> 2026-12-23　标题与战场读取 `public/art/mirage/`。[幕题](../src/render/chapter.ts)共用中英文地名与标题。[敌人来源](../src/core/stage/origin.ts)同时影响掉落统计、实体退场与击破演出。界面金额使用[统一图标](../src/ui/currency.ts)，完整对话与独立角色美术待接入。

> 2026-12-21更新　战斗背景随渲染时钟推进，位置由[布局](../src/ui/layout.ts)和[战斗样式](../src/ui/battle.css)同步。战斗两侧立绘停用。画面检查使用 `pnpm run test:visual --shots`。

> 2026-12-20更新　下面是旧版接口快照。当前以[进度](../PROGRESS.md)和[测试说明](../tests/README.md)为准。新版自动进店、直接扫描碰撞、机体切换、卡面及调试开关等已变化。旧行号与故障清单不可直接用作当前结论。

> **读者：AI。维护者：AI。** 定位是防幻觉：技术栈锁定、目录边界、禁止事项、关键 API 签名（`PROGRESS.md:1028`）。
> 本文件只写「实现必须遵守的硬事实」。进度看 `PROGRESS.md`，规则推导看 `docs/DESIGN.md`，范围看 `docs/SCOPE.md`，世界观与表达安全看 `docs/WORLD.md`，实测数字看 `docs/VERIFICATION.md`。
> 全部内容来自 2026-12-11 对仓库的实读，行号指当时的工作区文件。查不到的一律进「九、待确认」，不猜。

## 一、这份文件怎么用

| 你要做什么 | 先看 |
| :--- | :--- |
| 改机制数值 | `docs/DESIGN.md`（规则）→ 本文件第五节（签名）→ 第六节（禁止事项） |
| 加卡牌 / 敌人 / 关卡 | 5.4 / 5.3 / 5.6；数据硬编码在 TS，没有 JSON（`PROGRESS.md:44`） |
| 改渲染 / UI | 第三节 |
| 改构建 / CI / 依赖 | 第二节、第四节 |
| 写文档、改 README | 第七节 + `docs/WORLD.md` 十二（表达安全） |
| 报告「做完了」 | 第八节、第九节 |

三条纪律：

1. 本文件与源码冲突时**以源码为准**，并当场修本文件；不要在结论里写「文档说 X」。
2. 引用一律写 `文件:行号`。行号会漂移：`PROGRESS.md` 在 2026-12-11 有未提交改动（`git status` 显示 ` M PROGRESS.md`），引用前用 `grep -n` 复核。
3. 「看起来合理但仓库里查不到」的内容只能进第九节，不能进正文。

## 二、技术栈与版本锁定

| 层 | 声明（`package.json`） | 实际安装（`pnpm-lock.yaml`） |
| :--- | :--- | :--- |
| 语言 | `typescript ^5.7.2`（`:29`） | 5.9.3（`:890`） |
| 构建 | `vite ^6.0.7`（`:30`） | 6.4.5（`:934`） |
| 渲染 | `pixi.js ^8.6.6`（`:22`） | 8.22.0（`:816`） |
| 单测 | `vitest ^2.1.8`（`:31`） | 2.1.9（`:974`） |
| e2e | `playwright ^1.64.1`（`:27`） | 1.64.1（`:824`） |
| 跑 TS 脚本 | `tsx ^4.19.2`（`:28`） | 4.23.15（`:885`） |
| 跨平台环境变量 | `cross-env ^7.0.3`（`:26`） | 7.0.3（`:702`） |
| Node 类型 | `@types/node ^26.6.5`（`:25`） | 26.6.5 |

- **锁定靠 lockfile，不靠 package.json**：`package.json` 写的是 caret 范围，真实版本由 `pnpm-lock.yaml`（`lockfileVersion: '9.0'`，`:1`）决定，CI 用 `pnpm install --frozen-lockfile`（`.github/workflows/deploy-pages.yml:35`）锁死。`PROGRESS.md:17` 写的 TypeScript 5.9 / Vite 6.4 / PixiJS 8.22 / vitest 2.1 / Playwright 1.64 是锁定后的版本。
- lock 里还有一个 `vite@5.4.21`（`pnpm-lock.yaml:903`），是 vitest 的传递依赖，**不是项目版本**，不要照它写文档。
- `package.json` 全文 33 行：没有 `packageManager`、没有 `engines`、没有 eslint / prettier。
- `pnpm-workspace.yaml` 只有 `allowBuilds: esbuild: true`，**没有 `packages:`**，不是 monorepo。
- CI 与本机环境不同：CI 用 pnpm **10**（`deploy-pages.yml:27`）+ Node **22**（`:31`）；本机 2026-12-11 是 Node v24.21.0 / pnpm 12.4.2 / Python 3.13.9（`docs/VERIFICATION.md:5` 记的也是 Node v24.21.0）。
- Python 工具链（`tools/*.py`）用 `numpy` + `Pillow`，`scipy.ndimage` 只有 `tools/build_fairy_sprite.py:11`、`tools/build_player_sprite.py:52` 用到；**没有 `requirements.txt`**，版本不锁。
- 编译严格度（`tsconfig.json`）：`strict`（`:8`）、`noUnusedLocals` / `noUnusedParameters`（`:9-10`）、`noImplicitOverride`（`:11`）、`noFallthroughCasesInSwitch`（`:12`）、`isolatedModules`（`:13`）、`verbatimModuleSyntax`（`:14`，**类型导入必须 `import type`**）、`noEmit`（`:17`）、`types: ['vite/client', 'node']`（`:19`）、`include: ['src', 'tests']`（`:21`）。**没有 `noUncheckedIndexedAccess`**，所以 TypedArray 下标（`this.x[i]!`）全靠手动 `!`，不要「顺手清理」。

## 三、目录边界

```
src/core/     纯逻辑，33 个 .ts
src/render/   Pixi 渲染 + 键盘输入，5 个 .ts
src/ui/       DOM 覆盖层，12 个 .ts
src/main.ts        游戏入口（index.html:2508）
src/perf-main.ts   P0 性能 demo 入口（perf.html:97）
tests/core/    vitest 单测，23 个文件
tests/bench/   tsx 基准（pnpm bench）
tests/e2e/     Playwright 脚本，28 个已跟踪 .mjs
tools/         Python 美术生成与校验
public/art/    运行时素材，52 个文件
docs/          文档 + docs/art（49）+ docs/shots（124）
```

| 边界 | 规则 | 依据 |
| :--- | :--- | :--- |
| `src/core/**` | 不得 import `pixi.js`，不得用 `document` / `window` / `requestAnimationFrame` / `localStorage` / `navigator`。2026-12-11 实测这些符号在 `src/core` 0 命中；唯一例外是 `src/core/bench.ts:108,120` 的 `performance.now()`，而 `bench.ts` 只被 `src/perf-main.ts:14` 引用 | `src/core/world.ts:1-8` |
| `src/ui/**` | 不得 import `pixi.js`（实测 0 命中），只操作 DOM | `src/ui/handUI.ts:89` |
| `src/render/**` | 唯一允许依赖 Pixi 的层：`effects.ts` / `frameStage.ts` / `gameRenderer.ts` / `stageBackdrop.ts`；`input.ts` 只挂 `window` 事件（`:72-78`），不碰 Pixi | — |
| 逻辑坐标 | 场地固定 `FIELD_W = 384`、`FIELD_H = 448`（`src/core/world.ts:45-46`），逻辑与渲染 1:1，缩放交给渲染层 | — |
| 逻辑步 | 所有 `step*` 用 `LOGIC_DT = 1/60`（`src/core/loop.ts:12-13`），不用真实帧时间；单帧最多追 5 步（`:15`，`MAX_STEPS` 是私有常量，未导出） | — |
| 随机源 | 逻辑层只用 `Rng` + `derive`（`src/core/rng.ts:11,51`）；`src/core` 内 `Math.random` 0 命中，只在 `src/render/effects.ts` 出现（如 `:66-67,202`） | `src/core/rng.ts:3-8` |
| 素材路径 | 运行时素材只在 `public/art/`；`docs/art/` 是生成器产物与预览，不被游戏加载 | `tools/cardart.py:15-16` |

## 四、命令清单

`package.json:8-19` 逐字复制：

```bash
pnpm dev            # vite
pnpm build          # tsc --noEmit && vite build
pnpm build:pages    # tsc --noEmit && cross-env GH_PAGES=1 vite build
pnpm preview        # vite preview
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest run
pnpm test:watch     # vitest
pnpm bench          # tsx tests/bench/index.ts
pnpm art            # python tools/cardart.py
pnpm art:stage      # python tools/stage_build.py
pnpm art:ui         # python tools/uiart.py
pnpm art:all        # python tools/cardart.py && python tools/stage_build.py && python tools/uiart.py
```

package.json 之外：

```bash
node tests/e2e/p0-demo.mjs   # 前置：pnpm dev 已在 5173 端口运行（tests/e2e/p0-demo.mjs:7-8）
python tools/check_art.py    # 校验 public/art 规格，退出码 0 / 1
```

| 事实 | 值 | 依据 |
| :--- | :--- | :--- |
| 提交前必跑 | `pnpm typecheck` → `pnpm test` → `git status` | `CONTRIBUTING.md:61-71` |
| CI 流程 | `pnpm install --frozen-lockfile` → `typecheck` → `test` → `build:pages` → 上传 `dist` → 部署 Pages | `.github/workflows/deploy-pages.yml:35,39-40,44,48-50` |
| CI 并发 | `group: pages`，`cancel-in-progress: false` | `.github/workflows/deploy-pages.yml:15-17` |
| e2e 不在 CI | `tests/e2e/*` 既不进 `pnpm test` 也不进 CI | `PROGRESS.md:48` |
| Pages 子路径 | `GH_PAGES=1` → `base = '/SlayingShadowTower/'`，否则 `'/'` | `vite.config.ts:6-10` |
| dev server | 端口 5173，`open: true` | `vite.config.ts:12-13` |
| 生产 sourcemap | 关闭，理由是防止源码被下载还原 | `vite.config.ts:17-22` |
| 构建 target | `es2022` | `vite.config.ts:16` |
| e2e 依赖 | 脚本全部硬编码 `http://localhost:5173/`；Playwright 浏览器**已装**，在 `PLAYWRIGHT_BROWSERS_PATH=D:\cache\ms-playwright`（见第九节） | `tests/e2e/*.mjs` |

## 五、关键 API 签名

只列跨模块实际被调用的公开接口；行号是声明位置。

### 5.1 循环与随机

```ts
// src/core/loop.ts:12-22, 24, 30, 49
export const LOGIC_HZ = 60;
export const LOGIC_DT = 1 / LOGIC_HZ;
export interface StepResult { steps: number; alpha: number }
export class FixedStep {
  advance(realDt: number, onStep: () => void): StepResult;  // realDt 钳到 0.25s，最多 5 步
  reset(): void;
}

// src/core/rng.ts:11-39, 51
export class Rng {                       // mulberry32
  constructor(seed: number);
  next(): number;                        // [0, 1)
  range(min: number, max: number): number;
  int(n: number): number;
  jitter(): number;
}
export function derive(masterSeed: number, ...tags: (string | number)[]): number;
```

### 5.2 子弹、网格、发射器

```ts
// src/core/danmaku/bulletField.ts:12, 20, 59, 84, 115, 123, 143, 153, 184
export const MAX_BULLETS = 4096;
export class BulletField {               // SoA：x y vx vy ax ay radius age life state
  readonly capacity: number;
  aliveCount = 0;
  constructor(capacity: number = MAX_BULLETS);
  spawn(x: number, y: number, vx: number, vy: number, radius: number, life: number,
        ax = 0, ay = 0): number;         // 池满返回 -1
  kill(i: number): void;
  clear(): void;
  cullBounds = { left: -24, top: -24, right: 384 + 24, bottom: 448 + 24 };
  integrate(dt: number): void;           // 循环上界是 highWater，不是 capacity
  get scanLimit(): number;               // = highWater
}

// src/core/danmaku/spatialGrid.ts:13, 30, 71, 105, 134
export class SpatialGrid {
  constructor(readonly width: number, readonly height: number, cellSize: number, capacity: number);
  rebuild(xs: Float32Array, ys: Float32Array, alive: Uint8Array, count: number): void;
  queryNeighbors(x: number, y: number, out: Int32Array): number;  // 3×3 邻格整段拷出，见坑 #11
}
export function naiveGrazeCheck(px, py, palive, pcount, ex, ey, ealive, ecount, radius): number;

// src/core/danmaku/emitter.ts:13, 42, 53, 64, 104
export interface EmitterSpec {
  count: number; angle: number; spread: number; speed: number;
  accel?: number; angular?: number; radius: number; life: number;
  nested?: { interval: number; repeat: number; stepDeg?: number; speedStep?: number };
}
export class Emitter {
  constructor(spec: EmitterSpec);
  reset(): void;
  step(dt: number, x: number, y: number, field: BulletField): number;
  burst(x: number, y: number, field: BulletField, fireScale = 1): number;
}
```

### 5.3 自机、敌人、状态

```ts
// src/core/player.ts:14, 27, 35, 45, 52, 65, 72, 85, 107, 115
export interface PlayerConfig { hitRadius: number; speedHigh: number; speedLow: number; invulnTime: number; lives: number }
export const DEFAULT_PLAYER: PlayerConfig;          // 2.4 / 300 / 130 / 2.0 / 3
export interface InputState { dx: number; dy: number; focus: boolean }
export interface Bounds { left: number; top: number; right: number; bottom: number }
export class Player {
  x = 0; y = 0; focusing = false; invuln = 0; lives = 3; dead = false;
  readonly cfg: PlayerConfig;
  constructor(x: number, y: number, cfg: PlayerConfig = DEFAULT_PLAYER);
  reset(x: number, y: number): void;
  step(input: InputState, bounds: Bounds): void;   // 固定 LOGIC_DT，斜向归一化
  get vulnerable(): boolean;                       // !dead && invuln <= 0
  hit(): boolean;                                  // 扣命并给无敌；无敌或已死返回 false
}

// src/core/enemy.ts:11, 40, 49, 89, 128, 187, 226
export interface EnemyConfig {
  hp: number; radius: number; score: number; coin: number;
  emitter?: EmitterSpec; fireInterval?: number; phases?: EnemyPhase[];
}
export interface EnemyPhase { hpAbove: number; emitter: EmitterSpec; fireInterval: number; pauseSeconds?: number }
export class Enemy {
  x = 0; y = 0; hp = 1; maxHp = 1; radius = 12; score = 0; coin = 0;
  dead = false; fadeOut = 0; hitFlash = 0; phaseJustChanged = false;
  readonly status: EnemyStatus;
  constructor(cfg: EnemyConfig, x: number, y: number, targetY?: number);
  moveTo(x: number, y: number): void;
  step(dt: number, bullets: BulletField | null = null): void;  // bullets = null 表示被冻结，不开火
  damage(amount: number): boolean;                             // true = 这次打死
}

// src/core/status.ts:16, 25, 35, 37, 46, 56, 61, 66, 84
export type StatusKind = 'weak' | 'burn';
export const BURN_CONFIG: { /* spreadRadius 等 */ };
export const WEAK_FIRE_FACTOR = 0.75;
export class EnemyStatus {
  clear(): void;
  apply(kind: StatusKind, seconds: number): void;   // 同类取最长，不叠加
  has(kind: StatusKind): boolean;
  remain(kind: StatusKind): number;
  step(dt = LOGIC_DT, maxHp = 100): number;         // 返回本步燃烧伤害
}
```

### 5.4 卡牌

```ts
// src/core/cards/def.ts:12, 15, 23, 60, 87
export type CardType = 'active' | 'passive';
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare';
export type EffectOp =
  | { op: 'damage_all'; value: number }
  | { op: 'damage_boss'; value: number }
  | { op: 'pierce_shot'; count: number; damage: number; speed: number; pierce: number;
      radius?: number; kind?: 'needle' | 'orb' | 'talisman' | 'firebird' }
  | { op: 'burst_fire'; duration: number; interval: number; count: number;
      damage: number; speed: number; pierce: number }
  | { op: 'clear_bullets'; radius: number }
  | { op: 'gain_energy'; value: number }
  | { op: 'gain_coin'; value: number }
  | { op: 'heal_life'; value: number }
  | { op: 'restore_spell'; value: number }
  | { op: 'draw'; count: number }
  | { op: 'invuln'; seconds: number }
  | { op: 'bullet_slow'; seconds: number; factor: number }
  | { op: 'apply_status'; status: 'weak' | 'burn'; seconds: number }
  | { op: 'if_low_life'; threshold: number; then: EffectOp[]; else?: EffectOp[] };
export interface CardDef {
  id: string; name: string; type: CardType; rarity: Rarity; price: number;
  energy?: number; effects?: EffectOp[]; text?: string;
  modifiers?: ShotModifier[]; spellMods?: SpellModifier[]; tags?: string[];
}
export interface SpellModifier {
  stat: 'clearRadius' | 'invulnTime' | 'damage' | 'freezeTime';
  op: 'add' | 'mul' | 'set'; value: number;
}

// src/core/cards/effects.ts:13, 46, 55
export interface EffectContext {                    // 全部由 World 实现
  damageAll(value: number): number;
  clearBullets(radius: number): number;             // radius >= 9999 视为全屏
  gainEnergy(value: number): void;
  gainCoin(value: number): number;
  restoreSpell(value: number): number;
  drawCards(count: number): number;                 // 可能触发过载
  grantInvuln(seconds: number): void;
  slowBullets(seconds: number, factor: number): void;
  firePierce(count: number, damage: number, speed: number, pierce: number,
             radius: number, kind?: 'needle' | 'orb' | 'talisman' | 'firebird'): number;
  startBurst(duration: number, interval: number, count: number,
             damage: number, speed: number, pierce: number): void;
  applyStatus(status: 'weak' | 'burn', seconds: number): number;
  readonly currentLives: number;
}
export function executeEffects(effects: readonly EffectOp[], ctx: EffectContext,
                               log: EffectLog[] = []): EffectLog[];

// src/core/cards/pile.ts:17, 24, 27, 38, 51, 70, 87, 123, 128, 139, 149, 179, 227, 314
export interface PileConfig { initial: number; upper: number }
export const DEFAULT_PILE: PileConfig = { initial: 3, upper: 6 };   // S = 3，U = 6
export interface DrawResult { drawn: number; overloaded: boolean; pauseMs: number; discarded: CardDef[] }
export class Pile {
  hand: CardDef[];
  overloadCount = 0;                                // 仅统计，不参与任何判断
  readonly cfg: PileConfig;
  constructor(deck: CardDef[], private readonly rng: Rng, cfg: PileConfig = DEFAULT_PILE);
  reshuffleAll(): void;                             // 每幕开始：卡组内容不变
  reset(deck: CardDef[]): void;                     // 整体替换，会丢掉商店买的卡
  drawCards(count: number): DrawResult;
  discardCards(count: number): DrawResult;
  addCard(card: CardDef): void;                     // 进弃牌堆，不进手牌
  removeCardById(cardId: string): boolean;          // 弃牌堆 → 抽牌堆 → 手牌
  allCards(): CardDef[];
  draw(count: number, intervalSec: number): DrawResult;  // 过载：R = min(S + 溢出, U)，停顿 S × T
  playAt(index: number): CardDef | null;
}

// src/core/cards/energy.ts:13, 20, 22, 32, 38, 44, 49, 54, 60, 65, 72, 77
export const ENERGY_CAP = 3;
export const ENERGY_INTERVAL = 5.0;                 // 必须与 DRAW_INTERVAL 一致
export class Energy {
  value = ENERGY_CAP;
  constructor(cap = ENERGY_CAP, interval = ENERGY_INTERVAL);
  reset(): void; refill(): void;
  get full(): boolean; get progress(): number;
  canPay(cost: number): boolean; pay(cost: number): boolean;
  gain(n: number): void; step(dt = LOGIC_DT): void;
}

// src/core/cards/deck.ts:15, 18, 25, 40, 63, 94, 134, 137, 142, 150, 158, 168, 178, 183, 201, 216, 221, 229, 244, 272
export const DRAW_INTERVAL = 5.0;                   // T
export interface CardPower { damageMul: number; energyDiscount: number }
export class Deck {
  readonly pile: Pile; readonly energy: Energy; readonly passives: CardDef[] = [];
  selected = 0;
  passiveSlots = 2;
  constructor(rng: Rng, deck: CardDef[] = createStarterDeck());
  resolveCardPower(): CardPower;                    // 两阶段：先加后乘，与获得顺序无关
  resolveSpell(): SpellCardDef;
  get passivesFull(): boolean; get passiveSlotsLeft(): number;
  addPassive(card: CardDef): boolean;               // 槽满返回 false
  addActiveToDeck(card: CardDef): void;
  cycleSelection(): void; clampSelection(): void;
  get selectedCard(): CardDef | null;
  playSelected(): CardDef | null;
  get paused(): boolean; get pauseLeft(): number;
  drawNow(count: number): DrawResult;
  step(dt: number): void;
  resetForNewAct(): void;
}

// src/core/cards/library.ts:18, 92, 148, 344, 352, 357
export const STARTER_CARDS: CardDef[];              // 8 张：hougeki_0..3 / bougyo_0..2 / houyokutenshou
export const PASSIVE_POOL: CardDef[];               // 5 张
export const ACTIVE_POOL: CardDef[];                // 15 张
export const ALL_CARDS: CardDef[];                  // 28 个条目
export function getCard(id: string): CardDef | undefined;
export function createStarterDeck(): CardDef[];
```

卡池口径：`ALL_CARDS` 长度 28（起始 8 + 被动 5 + 主动 15，起始卡 id 带序号所以互不重复）；按卡面（`id.replace(/_\d+$/, '')`，`src/ui/handUI.ts:88`）计 **23 种**，与 `PROGRESS.md:45`「卡池 23 张」一致。卡面图只有 14 张（`public/art/cards/`），缺的 9 张是 `a_scatter` / `a_lance` / `a_bulwark` / `a_channel` / `a_insight` / `a_mend` / `a_curse` / `a_ember` / `a_lastword`；UI 用 `onerror` 把 `<img>` 隐藏（`src/ui/handUI.ts:93-94`），不会崩。

### 5.5 符卡（Bomb）

```ts
// src/core/spell/spellSystem.ts:17, 22, 43, 63, 80, 95, 100, 105, 130, 136, 147, 154, 164, 169, 174, 179, 187, 199, 219, 243, 272, 277
export const FRAMES_PER_SEC = 60;
export interface SpellCardDef {
  id: string; name: string; clearRadius: number; invulnTime: number; damage: number; freezeTime: number;
}
export const DEFAULT_SPELL: SpellCardDef;           // 9999 / 2.0 / 600 / 0
export const DEATHBOMB = { baseFrames: 8, perCardFrames: 6, maxFrames: 30, noCardFrames: 4 } as const;
export function deathbombFrames(cardCount: number, inBossSpell = false): number;  // 0 张 = 4 帧；BOSS 战 ×2
export function deathbombSeconds(cardCount: number, inBossSpell = false): number;
export type SpellPhase = 'idle' | 'deathbomb' | 'active';
export class SpellSystem {
  cards = 3; readonly initialCards: number; cardsLimit = 3;
  phase: SpellPhase = 'idle';
  clearRequested = false; damageRequested = 0;
  def: SpellCardDef;
  constructor(initialCards = 3, def: SpellCardDef = DEFAULT_SPELL);
  reset(): void;
  onPlayerMiss(): void;                             // 失去残机时符卡数重置
  deathbombWindow(inBossSpell = false): number;
  get hasCard(): boolean; get invulnerable(): boolean; get frozen(): boolean; get invulnLeft(): number;
  enterDeathbomb(inBossSpell = false): number;      // 返回窗口秒数；0 表示不该触发
  tryBombDuringDeathbomb(): boolean;
  tryCast(): boolean;
  step(dt = LOGIC_DT): 'miss' | null;               // 决死窗口耗尽返回 'miss'
  consumeRequests(): { clear: boolean; damage: number };
}
```

### 5.6 关卡生成与波次运行

```ts
// src/core/stage/types.ts:16, 23, 34, 56, 62, 68, 81, 94, 111, 120
export type WaveKind = 'normal' | 'elite' | 'midboss' | 'boss';
export interface EnemySpawn { typeId: string; x: number; y: number; delay: number }  // x/y 归一化 0–1
export interface WaveDef { id: string; kind: WaveKind; spawns: EnemySpawn[]; duration: number;
                           clearOn: 'all_dead' | 'timeout' | 'either' }
export interface StageDef { actId: string; waves: WaveDef[] }
export type EnemyPool = Record<string, EnemyConfig>;
export interface WaveSlot { kind: WaveKind; countMin: number; countMax: number; duration: number; allow?: string[] }
export interface ActStructure { actId: string; slots: WaveSlot[] }
export const ACT_STRUCTURE_1_TO_3: Omit<ActStructure, 'actId'>;   // 12 波：4 普通 → 精英 → 道中 → 2 普通 → 3 精英 → 关底
export const ACT_STRUCTURE_4: Omit<ActStructure, 'actId'>;        // 3 波：精英 → 道中 → 关底
export interface StageGenResult { stage: StageDef; retries: number; coinTotal: number; errors: string[] }

// src/core/stage/generator.ts:33, 143
export interface GenOptions {
  masterSeed: number; actIndex: number; pool: EnemyPool; structure: ActStructure;
  minCoin?: number;          // 默认 0；World.startAct 传 40
  maxRetries?: number;       // 默认 8
}
export function generateStage(opts: GenOptions): StageGenResult;   // 每幕种子 derive(masterSeed,'stage',actIndex,attempt)

// src/core/stage/waveRunner.ts:14, 16, 23, 76, 119, 206
export type RunnerPhase = 'idle' | 'running' | 'done';
export interface RunnerHooks { spawn: (typeId: string, x: number, y: number) => void; aliveCount: () => number }
export class WaveRunner {
  phase: RunnerPhase = 'idle';
  waveTimedOut = false;                        // 置位后 World 在推进前清空全场敌人（不给分、不掉钱）
  get waveRemainSeconds(): number; get totalWaves(): number;
  get currentWave(): number; get currentWaveDef(): WaveDef | null;
  start(stage: StageDef, hooks: RunnerHooks, pauseAfterWave = -1): void;   // 第四幕在道中后暂停给商店
  get isPausedMidway(): boolean; resume(): void; reset(): void;
  step(dt: number): boolean;                   // true = 整幕结束
  debugSetWave(index: number): boolean;
}

// src/core/stage/enemies.ts:12
export const ENEMY_POOL: EnemyPool;   // grunt / fan / ring / elite_spiral / elite_burst / midboss_placeholder / boss_placeholder
```

### 5.7 商店、难度、流程、结算

```ts
// src/core/shop/shop.ts:19, 22, 39, 46, 54, 80, 91, 102, 155, 164, 179, 183, 188, 190
export type ShopItemKind = 'card' | 'remove_card' | 'heal_life' | 'restore_spell';
export interface ShopItem { kind: ShopItemKind; id: string; name: string; price: number; desc: string; card?: CardDef; sold: boolean }
export interface ShopState { items: ShopItem[]; visitCount: number }
export const RARITY_PRICE_MUL: Record<Rarity, number>;          // starter/common 1，uncommon 1.35，rare 1.8
export const FIXED_ITEMS: Record<string, { name: string; price: number; desc: string }>;   // 焚符之仪 75 / 续命之符 100 / 符卡复原 60
export const SHOP_LAYOUT: ShopItemKind[];                      // 固定 8 槽
export class Shop {
  state: ShopState = { items: [], visitCount: 0 };
  roll(masterSeed: number, actIndex: number, visitCount: number, priceMul = 1): void;  // derive(masterSeed,'shop',actIndex,visitCount)
  get available(): ShopItem[]; get soldOut(): boolean;
  buy(index: number, coins: number): BuyResult;               // 失败不改任何状态
  reset(): void;
}
export type BuyFailReason = 'no_item' | 'sold' | 'no_money';
export type BuyResult = { ok: false; reason: BuyFailReason } | { ok: true; cost: number; item: ShopItem };

// src/core/difficulty.ts:18, 20, 51, 95, 99, 102
export type DifficultyId = 'easy' | 'normal' | 'hard' | 'lunatic';
export interface DifficultyDef {
  id: DifficultyId; name: string; desc: string;
  fireIntervalMul: number; bulletCountMul: number; bulletSpeedMul: number;   // 弹幕密度轴
  coinDropMul: number; priceMul: number;                                    // 经济轴
}
export const DIFFICULTIES: Record<DifficultyId, DifficultyDef>;
export const DIFFICULTY_ORDER: DifficultyId[];
export const DEFAULT_DIFFICULTY: DifficultyId = 'normal';
export function getDifficulty(id: string): DifficultyDef;

// src/core/flow.ts:18, 25, 33, 46
export type GamePhase = 'menu' | 'playing' | 'shop' | 'dead' | 'cleared';
export class GameFlow {
  phase: GamePhase = 'playing';                // 默认 playing，纯逻辑测试不经过菜单
  continueCount = 0; readonly maxContinues: number | null;
  constructor(maxContinues: number | null = null);   // null = 不限次
  toMenu(): void; startGame(): void; reset(): void;
  canContinue(): boolean; get paused(): boolean; get inMenu(): boolean; get inShop(): boolean; get isOver(): boolean;
  enterShop(): void; leaveShop(): void;
  onPlayerDead(): void; doContinue(): boolean; giveUp(): void; onCleared(): void;
}

// src/core/runStats.ts:17, 19, 53, 76
export type RunOutcome = 'cleared' | 'gaveup';
export interface RunStats { outcome: RunOutcome; difficulty: DifficultyDef; score: number; kills: number; coins: number;
  actReached: number; totalActs: number; elapsedSeconds: number; continues: number; deckSize: number; passiveCount: number }
export function gradeOf(stats: RunStats): { letter: string; label: string };   // 通关且满进度：≥30000 S / ≥18000 A / 否则 B
export function formatDuration(seconds: number): string;                     // mm:ss
```

### 5.8 World（对外接口）

`src/core/world.ts`，1439 行。渲染层只读它的字段，UI 层只调它的公开方法。`private` 的一律不得从外部碰（`stepEnemyStatus` / `resolveShotHits` / `resolvePlayerHits` / `resolveMiss` / `applyMiss` / `onEnemyKilled` / `applyDifficulty` / `spawnCoinDrop` / `clearFieldOnTimeout` / `clearNearbyEnemies` / `stepCoinDrops` / `buildEffectContext`）。

```ts
// src/core/world.ts:45, 48, 62, 146
export const FIELD_W = 384;
export const FIELD_H = 448;
export interface WorldConfig { seed: number; characterId?: string }
export const MISS_CONFIG: { /* 损失比例、爆出比例、拾取延迟等 */ };
export class World {
  constructor(cfg: WorldConfig = { seed: 1 });

  // 状态字段（渲染层可读）
  player: Player; cardShots: CardShots; enemyBullets: BulletField; enemies: Enemy[];
  rng: Rng; input: InputState; character: CharacterDef;
  score = 0; coins = 0; kills = 0;
  playerHitThisStep = false; bombFlashThisStep = false;      // 每步开头复位，渲染层读后展示
  flow: GameFlow; spell: SpellSystem; inBossSpell = false;
  deck: Deck; lastEffectLog: EffectLog[]; waves: WaveRunner; shop: Shop;
  debug: DebugState; cardPower: CardPower; lastCardDamageMul = 1;
  lastStageError: string | null; pendingRemoveCard = false; shopAfterMidway = false;
  readonly seed: number; actsCleared = 0;

  // 生命周期
  setCharacter(id: string): void;                  // 仅开局前
  refreshFromPassives(): void;                     // 被动卡变化后重算 cardPower 与 spell.def
  startAct(actIndex: number): boolean;             // 失败写 lastStageError 并返回 false
  step(): void;                                    // 一个固定逻辑步
  reset(): void;                                   // 重建 deck 与 flow

  // 战斗
  spawnEnemy(cfg: EnemyConfig, x: number, y: number, targetY?: number): void;   // 进 pendingSpawns，下一步统一生成
  playSelectedCard(): boolean;
  pressBomb(): boolean;                            // MISS 后的保护无敌期内不可放
  doContinue(): boolean; giveUp(): void;

  // 商店
  enterShop(): boolean; leaveShopAndAdvance(): boolean;
  buyShopItem(index: number): { ok: boolean; reason?: string };
  completeRemoveCard(cardId: string): boolean;

  // 读取
  get bounds(); get actCleared(): boolean; get elapsedSeconds(): number;
  get shopPriceMul(): number; get aliveEnemyCount(): number; get phase(): GamePhase;
  buildRunStats(outcome: 'cleared' | 'gaveup'): RunStats;
  setDifficulty(id: DifficultyId | string): void;
  static readonly TOTAL_ACTS = 4;

  // 调试 / e2e 用
  debugJumpToWave(actIndex: number, waveNumber: number): boolean;
  debugJumpToShop(actIndex: number): boolean;
  debugSetCoins(n: number): void; debugSetLives(n: number): void; debugSetSpells(n: number): void;
  debugFillEnergy(): void; debugFillHand(): void;
  debugDraw(n: number): { drawn: number; overloaded: boolean };
  debugDiscard(index = 0): CardDef | null; debugDiscardAll(): number; debugClearAct(): void;
}
```

`step()` 的固定顺序（`src/core/world.ts:829-932`）：复位帧标志 → `flow.paused` 早退 → `deck.step` → `waves.step` → 超时清场 → 计时器 → 符卡 → 生成敌人 → 自机移动（决死期间冻结）→ 卡牌子弹 → 敌人 `step`（冻结时传 `null`）→ 状态 → 自机弹 vs 敌人 → 敌弹积分 → 敌弹 vs 自机 → 蜃銭掉落 → 清理敌人。**第 3 步「自动射击」是空的，只留注释**（`:898-904`）。

### 5.9 调试与 e2e

```ts
// src/core/debug.ts:13, 22, 28
export interface DebugFlags { invincible: boolean; lockEnergy: boolean; lockCoins: boolean }
export const DEFAULT_DEBUG: DebugFlags;
export class DebugState {
  get invincible(): boolean; get lockEnergy(): boolean; get lockCoins(): boolean;
  set(key: keyof DebugFlags, value: boolean): void;
  toggle(key: keyof DebugFlags): boolean;
  reset(): void;
  snapshot(): Record<keyof DebugFlags, boolean>;
  get anyActive(): boolean;
}
```

- [调试控制台](../src/ui/devConsole.ts)在开发和发布构建都提供。战斗和商店可按飘号键打开，暂停、总览、焚符选牌期间禁用。打开时冻结战斗，输入框独占按键。不要用DEV开关包住键盘入口。
- 仅开发版在window挂载 `__world`、`__fx`、`__pixiApp`、`__frame`。发布版使用 `pnpm run test:console` 通过键盘和DOM验证。
- 界面新增汉字时按[字库说明](../public/fonts/README.md)更新本地字体。菜单和战斗样式分别见theme.css和battle.css。
- `src/perf-main.ts` 是独立入口（`perf.html`），按键 `1`–`5` / `g` / `r` / `b` / `e` / `h`（`:230-271`）；**仓库里没有任何文件链接到 `perf.html`**，只能手输 URL。

## 六、已定稿规则与禁止事项

### 6.1 数值定稿（改之前先看这里）

| 项 | 值 | 依据 |
| :--- | :--- | :--- |
| 抽牌间隔 T | 5.0 s，**全难度不变** | `src/core/cards/deck.ts:15`；`docs/DESIGN.md:663,680` |
| 能量上限 / 回复间隔 | 3 / 5.0 s（= T，必须 1:1） | `src/core/cards/energy.ts:13,20`；`docs/DESIGN.md:682` |
| 手牌 | 初始 S = 3，上限 U = 6 | `src/core/cards/pile.ts:24` |
| 过载 | 弃全部 → 重抽 `R = min(S + 溢出, U)` → 停顿 `S × T`（15 s） | `src/core/cards/pile.ts:283,305`；`docs/DESIGN.md:128-130` |
| 符卡 | 初始 3 张；清屏 9999、无敌 2.0 s、对敌伤害 600、冻结 0 | `src/core/spell/spellSystem.ts:43-60` |
| 决死窗口 | `8 + 符卡数 × 6` 帧，上限 30；0 张 = 4 帧；BOSS 战中 ×2 | `src/core/spell/spellSystem.ts:63-80` |
| 符卡重置 | **只在失去残机时**重置为初始 3 张，与能量/手牌的重置规则不同 | `src/core/spell/spellSystem.ts:147`；`PROGRESS.md:666` |
| 自机 | 判定半径 2.4，高速 300 / 低速 130 px/s，受击无敌 2.0 s，残机 3 | `src/core/player.ts:27-33` |
| 波次 | 前三幕 12 波、第四幕 3 波，每波 `duration: 30`；全部 `clearOn: 'either'` | `src/core/stage/types.ts:94-117`；`src/core/stage/generator.ts:122` |
| 关卡校验 | `minCoin = 40`（`World.startAct` 传入），失败重试 `maxRetries = 8` | `src/core/world.ts:293-300`；`src/core/stage/generator.ts:146` |
| 商店 | 固定 8 槽 = 3 主动卡 + 2 被动卡 + 删卡 + 回命 + 回符卡 | `src/core/shop/shop.ts:80-89` |
| 商店价格 | starter/common ×1，uncommon ×1.35，rare ×1.8；再乘难度 `priceMul` | `src/core/shop/shop.ts:46,102-107` |
| 稀有度权重 | starter 0，common 6，uncommon 3，rare 1 | `src/core/shop/shop.ts:205-210` |
| 难度 | 4 档，只动 `fireIntervalMul` / `bulletCountMul` / `bulletSpeedMul` / `coinDropMul` / `priceMul` | `src/core/difficulty.ts:51-92` |
| 评分 | 通关且四幕走完：≥30000 S，≥18000 A，否则 B；未通关按进度给 B/C/D/E | `src/core/runStats.ts:53-73` |

### 6.2 禁止事项

每条给出处。违反任何一条都会破坏已有测试或已定稿文档。

| # | 禁止 | 依据 |
| :-: | :--- | :--- |
| 1 | **手牌规则不得引入任何状态标记**（如「过载后需先打出一张才能再次过载」）。会死锁：玩家不出牌就永远卡在 6 张 | `docs/DESIGN.md:117-126`；`PROGRESS.md:904-908`；`src/core/cards/pile.ts:10-11` |
| 2 | **不得恢复自动射击 / 常驻开火**。输出只能来自卡牌 | `docs/DESIGN.md:34-64`；`PROGRESS.md:446-457`；`src/core/world.ts:898-904`；`README.md:24` |
| 3 | **不得让 T 随难度变化**，不得把 T 改回 3 s | `docs/DESIGN.md:663,680`；`src/core/difficulty.ts:44-49`；`src/core/cards/deck.ts:15` |
| 4 | **Shift 只能切换低速**（并显示判定点），不得承担其他功能 | `docs/DESIGN.md:14`；`src/render/input.ts`（只映射到 `focus`） |
| 5 | **不得使用东方 Project 官方素材，不得使用其他同人作品的世界观或素材**（含《MC大战僵尸2》、《杀戮尖塔》的美术、卡名、专有名词） | `docs/WORLD.md:502-508`；`PROGRESS.md:77,985-988` |
| 6 | **README / LICENSE / 启动画面必须保留**「本作品是东方 Project 的二次创作。」 | `docs/WORLD.md:510-518`；`README.md:5` |
| 7 | 对外措辞只能写「玩法类似《杀戮尖塔》」；**不得**写「东方版」「官方」「授权」「精神续作」，标题与副标题不得出现「杀戮尖塔」「尖塔」 | `docs/WORLD.md:537-568` |
| 8 | **不得擅自扩范围**。范围已冻结，调整必须在 `docs/SCOPE.md` 文末「变更记录」留痕；缺口按 1→5 的顺序裁剪，不跳序 | `docs/SCOPE.md:3-4,157-169,192-196` |
| 9 | 逻辑层不得依赖 DOM / Pixi，不得在逻辑层用 `Math.random()`（只用 `Rng` / `derive`） | `src/core/world.ts:1-8`；`src/core/rng.ts:3-8` |
| 10 | 新卡效果 = 新增一个 `EffectOp` 分支，**不得**写 `if (card.id === 'xxx')` 这类特例 | `src/core/cards/def.ts:3-7`；`src/core/cards/effects.ts:3-6` |
| 11 | 不得在生产构建打开 sourcemap（会泄漏全部源码） | `vite.config.ts:17-22` |
| 12 | 提交前必须 `pnpm typecheck` + `pnpm test` 全绿；一次提交只做一件事；直接在 `main` 上提交；**不得 squash 或改写历史** | `CONTRIBUTING.md:28-35,61-71,75-80,129` |
| 13 | 不得把 `node_modules/`、`dist/`、`.env*`、临时脚本、空文件提交进仓库（曾因空文件产生「净变化」脏提交） | `CONTRIBUTING.md:134-147` |
| 14 | 不得凭「设计意图」写进 README；**实测不成立就不写** | `docs/DESIGN.md:733`；`PROGRESS.md:902`；`docs/VERIFICATION.md:3-4` |
| 15 | 不得把未验证的数字手写进 `docs/VERIFICATION.md` | `docs/VERIFICATION.md:3-4,174` |

## 七、文档同步硬规则

| 改动类型 | 必须同步 |
| :--- | :--- |
| 任何代码 / 素材 / 脚本 / 命令 / 配置 | `PROGRESS.md` 变更日志（最新在最上，`PROGRESS.md:95` 起）+ 顶部「当前状态」表（`:9-23`） |
| 机制数值、规则 | `docs/DESIGN.md` 对应小节；已冻结的 `docs/SCOPE.md` 只在文末留痕，不改结论（`docs/SCOPE.md:3-4`） |
| 测试 / 性能数字 | `docs/VERIFICATION.md` —— 数字必须来自真实运行输出（`:3-4`） |
| 用户可见功能、运行命令 | `README.md` |
| 世界观、角色名、对外措辞 | `docs/WORLD.md`（含十二、表达安全清单） |
| 新增 / 删除文件 | `PROGRESS.md:1017-1036` 的「文档体系」表 |

其他：

- `PROGRESS.md` 是唯一进度真源（`:3`）；文档间冲突时以它 + 源码为准。
- `docs/VERIFICATION.md` 顶部写着「每次改动核心代码后需重跑并更新」（`:4`），但**仓库里没有生成它的脚本**，只能手工重跑 `pnpm bench` / `pnpm test` 后回填。
- 提交前检查表在 `PROGRESS.md:1004-1013`，6 项目前全部未勾选。

## 八、已知坑（改代码前必读）

1. **`docs/DESIGN.md` 标题与正文自相矛盾**：`:661` 写「T 全难度固定为 3 秒」，下一行 `:663` 与 `:680` 都是 5.0s；`:219`、`:354`、`:719` 仍是 3s。代码是 5.0（`deck.ts:15`、`energy.ts:20`）。`src/core/cards/energy.ts:5` 的文件头也还写着 3.0s。
2. **符卡伤害文档写 0，代码是 600**：`docs/DESIGN.md:460` 写「对敌伤害 0（默认）」，`src/core/spell/spellSystem.ts:58` 是 `damage: 600`（`:50-57` 给了取值理由）。
3. ~~**`docs/VERIFICATION.md:116-120` 的测试结果是旧的**~~ **已修（2026-12-11）**：测试数更新为 23 个文件 / 382 个用例，基准数字按当日运行重取，第四节浏览器端验证改为实测结果。**只做原位数字修正，未重写章节。**
4. ~~**`docs/SCOPE.md:148` 的 P1 里程碑仍写「自动射击」**~~ **未修**：`SCOPE.md` 是冻结文档，只在文末「变更记录」留痕，不改结论（见第七节）。
5. ~~**`README.md:26` 写「商店、BOSS 与四幕流程尚未接入」**~~ **已修（2026-12-11）**：状态行已改成真实可玩范围；「环境要求 / 安装 / 运行」里的 Python 与 `src/main.py` 已换成 pnpm。**其余五章仍是课程模板占位**（「（描述目标用户群体）」等），未填。
6. **`heal_life` 是占位**：`src/core/cards/effects.ts:88` 只调 `ctx.restoreSpell(0)`，所以卡 `a_mend`（「恢复 1 点残机」，`src/core/cards/library.ts:289-298`）**不回命**；真正回命只有商店「续命之符」（`src/core/world.ts:679-681`）。日志仍写「恢复 N 残机」（`effects.ts:89`），会误导。
7. **`Pile.removeById` 只在手牌里找**（`src/core/cards/pile.ts:322-329`），且没有任何调用方；删卡走的是 `removeCardById`（`:149`，顺序：弃牌堆 → 抽牌堆 → 手牌）。别用错。
8. **`Pile.addCard` 把牌放进弃牌堆**（`pile.ts:139`，`:132-138` 有理由），不是手牌也不是抽牌堆；买卡进抽牌堆用 `addToDraw`（`:332`）。
9. **过载停顿公式在两处写法不同**：`pile.ts:7` 文件头写 `R × T`，`doOverload` 实现与定稿是 `S × T`（`pile.ts:294-305`、`docs/DESIGN.md:128`）。
10. **`SpatialGrid.queryNeighbors` 不按半径过滤**：`src/core/danmaku/spatialGrid.ts:105` 直接返回 3×3 邻格的全部索引，里面可能混着已死槽位；调用方必须自己再判 `state[j] !== 1` 并算半径（`src/core/world.ts:996-1003`）。
11. **`SpatialGrid.rebuild` 每帧 `new Uint32Array(cellTotal)`**（`spatialGrid.ts:92`），与同文件 `:18-22`「GC 压力不可接受」的论点矛盾。这是性能改动时最值得先看的点。
12. **`BulletField.integrate` 的循环上界是 `highWater`**（`bulletField.ts:155-158`），全部子弹死光才归零（`:180`）；别改成 `capacity`，也别在别处按 `capacity` 遍历。
13. **死代码不要「顺手接回去」**：`Shooter`（`src/core/shot/shooter.ts:13`）零引用；`resolveShot` / `resolveShotWithBreakdown` 只有 `tests/core/player.test.ts` 用；`ShotModifier` 只被 `cards/def.ts:78` 当类型用；`BulletFieldNaive` 只有 `tests/bench/index.ts` 用；`validateCard`（`def.ts:95`）零调用；`ACT_POOLS`（`enemies.ts:163`）零引用。
14. **注释里的「ESLint 会拦」是假的**：`src/core/rng.ts:5` 声称 ESLint 禁止 `Math.random()`，但仓库没有 eslint 配置，`src/render/effects.ts` 有 18 处 `Math.random()`（`:66-67,202` 等）。约束靠自觉与 code review。
15. **`src/core/player.ts:8` 的文件头仍写「自动射击」**，与第 2 条禁止冲突，改动时不要被它带偏。
16. **`docs/VERIFICATION.md:149` 的验收步骤描述的是 `perf.html` 的按键** —— 2026-12-11 已改为用 `tests/e2e/perf-bullets.mjs` 在正式游戏里测，并记录了 `perf.html` 压不出目标弹数的原因。
17. **`stageBackdrop` 只加载 far / near / overlay 三层**（`src/render/stageBackdrop.ts:63-65`，`LAYER_SPEED = [0, 0.75]`），`public/art/stages/act*_mid.png` 没有任何代码加载；`docs/ART-STAGE.md` 第一节却把中景列为标准层。第七节已注明 mid 层停用，第一节未改。
18. **注释里残留的过期数值 —— 2026-12-11 未修，仍待决定**：`energy.ts:5` 写 3.0s（实际 5.0）、`difficulty.ts:6,48-49` 写「三条轴」（轴②未实现、`bulletSpeedMul` 四档都是 1.0）、`bulletField.ts:1-11` 用缓存局部性解释 SoA（实测不支持）、`bulletFieldNaive.ts:1-6` 写「被证明比 SoA 慢」（实测不成立）、`debug.ts:9-10` 说 `import.meta.env.PROD` 门禁（不存在）、`pile.ts:7` 写 `R × T`（应为 `S × T`）、`menuUI.ts:407` 手册写 `A`/`S` 切换手牌（实际是 `C`）。
19. **`tools/__pycache__/` 下 9 个 `.pyc` 被跟踪**，`.gitignore` 没有 `__pycache__` / `*.pyc`（`.gitignore` 全文 54 行）。
20. **换行符不统一**：`git ls-files --eol` 显示 20 个文件以 CRLF 入库、38 个文件工作区是 CRLF 而索引是 LF；`tests/core/p3Features.test.ts` 是 mixed。`.gitattributes`（`* text=auto eol=lf`）目前**未跟踪**，所以提交内容仍是 CRLF，直接改这些文件会制造整文件 diff。
21. **`tools/process_generated_art.py:134` 缺源图就跳过**，保留 `public/art` 旧图且不报错；重跑美术流水线不会自动修好缺失素材。
22. **BOSS 波与杂兵波必须分池（2026-12-14 已修，别改回去）**：`genWave` 里 `boss` / `midboss` 槽位走独立分支，按 ① `slot.allow` → ② id 前缀（`boss*` / `midboss*`）→ ③ 兜底 的顺序解析；普通波与精英波的候选池会排除 `boss*` / `midboss*`。修之前这里直接取候选列表第一项，而没写 `allow` 时候选=全池，导致四幕关底 BOSS 全变成 `grunt`（12 血），`boss_placeholder` 反倒在普通波里乱入。**`stage.test.ts` 只断言「BOSS 波只有 1 个敌人且居中」，不断言类型，所以测试防不住这个回归。**

## 九、待确认

仓库里查不到或互相矛盾、**必须由维护者拍板**的项。AI 不要自行选一个写进代码或文档。

| # | 事项 | 为什么待确认 |
| :-: | :--- | :--- |
| 1 | `docs/DECISIONS.md`、`docs/AI-LOG.md`、`docs/MY-TASKS.md`、`tests/e2e/doc-shots.mjs`、`tests/e2e/perf-bullets.mjs`、`docs/shots/doc-0*.png`、`.gitattributes` 是否提交 | 2026-12-11 存在于工作区但未跟踪（`git status` 为 `??`）。前三份已在 `PROGRESS.md`「文档体系」表里；两个 e2e 脚本与 10 张截图尚未入表。**提交与否由维护者决定** |
| 2 | `.gitattributes` 是否提交、是否执行 `git add --renormalize .` | 未跟踪；提交后会让 20 个 CRLF 入库文件产生一次性全文件 diff。文件头写了操作步骤，**要不要执行由维护者决定** |
| 3 | ~~Playwright 浏览器未安装~~ **已澄清（2026-12-11）**：`PLAYWRIGHT_BROWSERS_PATH=D:\cache\ms-playwright` 下有 Chromium 156.0.8078.4，e2e 脚本能跑（`doc-shots.mjs` 10/10、`perf-bullets.mjs` 全部通过，无控制台错误） | 换机器或换用户后需要重设该环境变量，或 `npx playwright install chromium`；仓库无 `playwright.config.*`，也没有文档写这一步 |
| 4 | ~~`docs/VERIFICATION.md:149` 的验收步骤指 `index.html` 还是 `perf.html`~~ **已解决（2026-12-11）** | VERIFICATION 第四节已改为「用 `tests/e2e/perf-bullets.mjs` 在正式游戏里测」，并记录了 `perf.html` 场地尺寸与 `cullBounds` 不一致、压不出目标弹数的实测证据 |
| 5 | 第 8 节列出的过期表述是否由维护者统一修正 | **2026-12-11 已修（仅文档）**：VERIFICATION 的测试数与基准数字、README 的状态行与运行命令、ART-STAGE 第七节、DIFFERENCES 第五节。**仍待修**：7 处源码注释（`energy.ts:5`、`player.ts:8`、`rng.ts:5`、`debug.ts:9-10`、`bulletField.ts:1-11`、`bulletFieldNaive.ts:1-6`、`pile.ts:7`）、`menuUI.ts:407` 手册按键、`docs/DESIGN.md:219,354,460,661,719`（3s 残留、符卡伤害 0、标题自相矛盾）、`docs/SCOPE.md:100,120,148`（冻结文档，只在文末留痕）、`docs/WORLD.md` 第七/十一节（三幕表述）、`docs/ART-STAGE.md` 第一节（3 张 tile） |
| 6 | `heal_life` 占位（`effects.ts:88`）是保留给后续阶段，还是应当现在就接上真正的回命 | 注释写「P3 接入」，但 `PROGRESS.md` 已到 P4/P5，且 `a_mend` 的卡面文字承诺「恢复 1 点残机」 |
| 7 | Python 依赖版本是否要锁（`numpy` / `Pillow` / `scipy`） | 仓库无 `requirements.txt` / `pyproject.toml`，`README.md:73,80` 还残留着模板里的 `pip install -r requirements.txt` 与 `python src/main.py` |
| 8 | `tools/__pycache__/*.pyc` 是否应取消跟踪并加入 `.gitignore` | 9 个文件已在版本库里；`CONTRIBUTING.md:134-147` 未提及 |
| 9 | `public/art/stages/act*_mid.png` 是预留还是冗余；`docs/art/stages/act1_far.png`、`act4_far.png` 与 `public/art` 同名文件内容不同（哈希不同）是否有意 | 代码不加载 mid 层；两套 far 的差异没有文档说明 |
| 10 | 卡池口径：运行期 28 个条目 / 23 种卡面，而 `docs/SCOPE.md:57` 承诺「总数不超过 20」 | `PROGRESS.md:45` 已记为缺口，但未说明最终以哪个数字对外 |
| 11 | `LICENSE:3` 的版权人仍是占位 `[Your Name]`，异变名称在 `PROGRESS.md:26-35` 仍为空 | `PROGRESS.md` 已列为「待用户提供」，需要用户本人填写 |
| 12 | 「致敬《杀戮尖塔》」声明（`docs/WORLD.md:520-527`）是否要写进 README | `docs/WORLD.md:520` 写「已决定写」，但 `README.md`、`index.html`、`LICENSE` 里都搜不到「杀戮尖塔」或「致敬」 |
