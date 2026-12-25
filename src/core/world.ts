/**
 * 游戏世界（World）
 *
 * 这是 pure logic 的顶层容器：所有游戏状态都在这里，不依赖任何渲染。
 * 渲染层只读它，UI 层只调它的方法。
 *
 * 固定逻辑步：所有 step* 方法都用 LOGIC_DT，不用真实帧时间。
 */

import { Player, type InputState } from './player';
import { DebugState } from './debug';
import { CardShots } from './shot/cardShots';
import { BURN_CONFIG } from './status';
import { Shop } from './shop/shop';
import { Enemy, type EnemyConfig } from './enemy';
import type { EmitterSpec } from './danmaku/emitter';
import type { RunStats } from './runStats';
import {
  DEFAULT_DIFFICULTY,
  getDifficulty,
  type DifficultyDef,
  type DifficultyId,
} from './difficulty';
import { BulletField } from './danmaku/bulletField';
import { Rng, derive } from './rng';
import { LOGIC_DT } from './loop';
import { GameFlow, type GamePhase } from './flow';
import { SpellSystem } from './spell/spellSystem';
import { Deck, type CardPower } from './cards/deck';
import type { CardDef } from './cards/def';
import { createStarterDeck } from './cards/library';
import {
  DEFAULT_CHARACTER,
  getCharacter,
  type CharacterDef,
} from './character';
import { executeEffects, resolveEffects, type EffectContext } from './cards/effects';
import { originOf, FAREWELL_GIFT } from './stage/origin';
import { WaveRunner } from './stage/waveRunner';
import { generateStage } from './stage/generator';
import { ENEMY_POOL } from './stage/enemies';
import { ACT_STRUCTURE_1_TO_3, ACT_STRUCTURE_4 } from './stage/types';

/** 场地尺寸。逻辑坐标与渲染坐标 1:1，缩放交给渲染层 */
export const FIELD_W = 384;
export const FIELD_H = 448;

export interface WorldConfig {
  seed: number;
  /** 机体 id，省略则用默认机体 */
  characterId?: string;
}

/**
 * MISS 惩罚参数（用户 2026-10-31 定稿）。
 *
 * 经济设计的核心：损失 40%，但爆出的一半可以捡回（= 总额 20%）。
 *   - 不捡：实际损失 40%，痛
 *   - 冲回去捡：实际损失 20%，但有迎着弹幕的风险
 * 这让"捡钱"本身成为一个风险决策。
 */
export const MISS_CONFIG = {
  /** 损失蜃銭的比例 */
  coinLossRatio: 0.4,
  /** 爆出的蜃銭占损失量的比例 */
  coinDropRatio: 0.5,
  /** MISS 后的无敌时间（秒） */
  invulnTime: 3.0,
  /** 重置位置周围清空敌人的半径（避免落地即死） */
  spawnClearRadius: 200,
  /** 单次最多爆出几个金币物件 */
  maxCoinDrops: 12,
  /** 金币物件的存活时间（秒） */
  coinDropLife: 8,
  /**
   * 自机吸引金币的半径。
   *
   * 90 太大：自机在场地上半部活动时，几乎半屏的钱都会被吸过来，
   * 玩家感受不到"要去接"这个动作，拾取退化成自动收。
   * 取 42 —— 约自机本体（半径 9）的 4.7 倍，
   * 需要主动靠近才能吃到，但不要求像素级对齐。
   */
  coinAttractRadius: 42,
  /**
   * 吸引速度（像素/秒）。
   *
   * 必须显著快于自机移动速度（高速 300），否则自机跑得比金币快，
   * 会一路拖着金币走 —— 视觉上就是"钱拖尾"。
   * 取 900 = 3 倍高速，金币总能追上自机。
   */
  coinAttractSpeed: 900,
  /**
   * 自动收点：自机进入距版顶这个比例以内时，全屏金币都被吸引。
   *
   * 对应东方正作的「上收点」—— 冲到上方可以一口气收完所有掉落物。
   * 它给了玩家一个"冒险上冲"的理由，也让清场后能快速结算。
   */
  autoCollectTopRatio: 0.25,
  /** 拾取判定半径 */
  coinPickRadius: 14,
  /** 刚爆出后多久才可拾取（秒），让金币先散开 */
  coinPickupDelay: 0.6,
  /**
   * 下落速度（像素/秒）。
   *
   * 匀速下落，不受重力影响 —— 这是经典 STG 掉落物的处理方式：
   * 玩家能凭肉眼预判每个物品什么时候会掉出屏幕，
   * 从而决定"先捡哪个、哪个放弃"。
   *
   * 若加重力，物品会越掉越快，落点难以预判，
   * 反而让"捡钱"变成碰运气。
   */
  coinFallSpeed: 70,
/** 说明：兑换物无横向速度，纯竖直匀速下落 */
} as const;

/** 掉落的蜃銭 */
export interface CoinDrop {
  x: number;
  y: number;
  amount: number;
  vx: number;
  vy: number;
  /** 剩余存活时间 */
  life: number;
  collected: boolean;
  /**
   * 刚爆出时的拾取冷却（秒）。
   *
   * 为什么需要：MISS 时自机重置点可能离撞弹点不远，
   * 若掉落物一生成就能捡，钱会在玩家看清之前被吸走 ——
   * 玩家只会感到"钱莫名其妙少了"，而看不到"爆出了一堆钱"。
   * 给 0.6 秒让金币先散开，之后才允许拾取。
   */
  pickupDelay: number;
}

interface SpawnRequest {
  cfg: EnemyConfig;
  x: number;
  y: number;
  /** 进场后悬停的 y 坐标（可选） */
  targetY?: number;
}

export class World {
  player: Player;
  /** 卡牌驱动的自机子弹（穿透弹 + 持续射击窗口） */
  readonly cardShots: CardShots;
  readonly enemyBullets: BulletField;
  readonly enemies: Enemy[] = [];
  rng: Rng;

  /** 自机是否处于低速等状态，供渲染层读 */
  input: InputState = { dx: 0, dy: 0, focus: false };

  /** 当前机体 */
  character: CharacterDef = DEFAULT_CHARACTER;

  /** 得分与金钱 */
  score = 0;
  graze = 0;
  static readonly GRAZE_POINTS = 50;

  // 商店有独立波号，无时限。生成器仍按战斗波计算种子。
  route: (import('./stage/types').WaveKind | 'shop')[] = [];
  get routeWave(): number {
    const shop = this.route.indexOf('shop') + 1;
    if (this.phase === 'shop') return shop;
    if (this.actCleared) return this.route.length;
    const n = this.waves.currentWave;
    return n + (shop > 0 && n >= shop ? 1 : 0);
  }
  coins = 0;
  /** 单局只发一次。用独立金额记录，便于商店展示赠礼来源。 */
  private receivedGift = false;
  shopGift = 0;

  /** 已击破的敌人数 */
  kills = 0;

  /** 当前帧是否发生自机被击中（供 UI 播特效） */
  playerHitThisStep = false;

  /** 当前帧是否释放了符卡（供 UI 播白闪） */
  bombFlashThisStep = false;

  /** 游戏阶段状态机（含死亡暂停与续关） */
  readonly flow: GameFlow = new GameFlow(null);

  /** 符卡系统（X 键 Bomb + 决死） */
  readonly spell: SpellSystem = new SpellSystem(3);

  /** 是否处于 BOSS 符卡战（决死时间翻倍） */
  inBossSpell = false;

  /** 卡组（牌堆 + 能量 + 被动卡结算） */
  deck: Deck;

  /** 敌弹减速剩余时间与倍率（由卡牌效果设置） */
  private bulletSlowLeft = 0;
  private bulletSlowFactor = 1;

  /** 最近一次出牌的效果日志（供 UI 显示） */
  lastEffectLog: { op: string; detail: string }[] = [];

  /** 波次运行器（P3） */
  readonly waves: WaveRunner = new WaveRunner(2);

  /** 幕间商店 */
  readonly shop: Shop = new Shop();

  /** 开发者调试开关（无敌 / 锁能量 / 锁金钱） */
  readonly debug: DebugState = new DebugState();

  /** 已通过的幕数 */
  actsCleared = 0;

  /** 本次运行使用的种子（供复现） */
  seed: number;

  private pendingSpawns: SpawnRequest[] = [];
  private elapsed = 0;

  constructor(cfg: WorldConfig = { seed: 1 }) {
    this.seed = cfg.seed;
    this.rng = new Rng(cfg.seed);
    this.character = getCharacter(cfg.characterId ?? DEFAULT_CHARACTER.id);
    this.player = new Player(FIELD_W / 2, FIELD_H * 0.82, this.character.player);
    this.cardShots = new CardShots(1024);
    this.enemyBullets = new BulletField(4096);
    this.deck = this.createDeck();
    this.refreshFromPassives();
  }

  private createDeck(): Deck {
    const cards = this.character.deck;
    return new Deck(new Rng(derive(this.seed, 'cards')),
      cards.length ? cards.map(c => ({ ...c })) : createStarterDeck());
  }

  /**
   * 换机体并重建自机与初始卡组。
   *
   * 只能在开局前调用 —— 中途换机会让已经买的卡与
   * 当前卡组失去一致性，那属于另一个功能（换装/变身）。
   */
  setCharacter(id: string): void {
    this.character = getCharacter(id);
    this.player = new Player(FIELD_W / 2, FIELD_H * 0.82, this.character.player);
    this.deck = this.createDeck();
    this.refreshFromPassives();
  }

  get bounds() {
    return {
      left: 8,
      top: 8,
      right: FIELD_W - 8,
      bottom: FIELD_H - 8,
    };
  }

  /**
   * 重新结算被动卡 → 更新卡牌威力与符卡参数。
   *
   * 【设计变更】自动射击已移除，被动卡不再修改射击参数，
   * 而是修改卡牌威力（见 Deck.resolveCardPower）。
   */
  refreshFromPassives(): void {
    this.cardPower = this.deck.resolveCardPower();
    this.cardPower.damageMul *= this.character.damageMul;
    this.spell.def = this.deck.resolveSpell();
  }

  /** 当前卡牌威力（被动卡结算结果） */
  cardPower: CardPower = { damageMul: 1, energyDiscount: 0 };

  /** 最近一次出牌的伤害倍率（供 UI 显示"这一击被强化了多少"） */
  lastCardDamageMul = 1;

  /**
   * 排队生成一个敌人（下一逻辑步生效，避免在遍历中改数组）。
   *
   * @param targetY 进场后悬停的 y 坐标。省略时由 Enemy 自动推算
   *                （出生点在场上时用它自己，在场外时取场地上部）
   */
  spawnEnemy(cfg: EnemyConfig, x: number, y: number, targetY?: number): void {
    this.pendingSpawns.push({ cfg, x, y, targetY });
  }

  // ─────────────────────────────────────────────
  // 关卡流程（P3）
  // ─────────────────────────────────────────────

  /**
   * 启动一幕：生成波次并开始推进。
   * 生成失败（校验不通过）时返回 false，调用方应提示玩家。
   */
  startAct(actIndex: number): boolean {
    const structure = actIndex === 3
      ? { actId: 'act4', ...ACT_STRUCTURE_4 }
      : { actId: `act${actIndex + 1}`, ...ACT_STRUCTURE_1_TO_3 };

    const result = generateStage({
      masterSeed: this.seed,
      actIndex,
      pool: ENEMY_POOL,
      structure,
      // 经济下限：至少够买一张低价卡（约 40）
      minCoin: 40,
    });

    if (result.errors.length > 0) {
      this.lastStageError = result.errors.join('；');
      return false;
    }

    this.lastStageError = '';
    this.currentAct = actIndex;

    // 每幕开局：满能量、重洗牌堆
    this.deck.resetForNewAct();

    // 第四幕的商店插在道中BOSS 之后、关底BOSS 之前（DESIGN 4.1）
    // 结构：1 精英 + 道中BOSS + 关底BOSS → 索引 0/1/2，道中BOSS 是第 1 波
    const midwayPause = actIndex === 3 ? 1 : -1;

    this.route = result.stage.waves.map(w => w.kind);
    this.route.splice(midwayPause < 0 ? this.route.length : midwayPause + 1, 0, 'shop');
    this.waves.start(result.stage, {
      spawn: (typeId: string, nx: number, ny: number) => {
        const cfg = ENEMY_POOL[typeId];
        if (!cfg) return;

        // 归一化坐标 → 像素坐标
        const px = nx * FIELD_W;
        const py = ny * FIELD_H;

        // 进场后的悬停位置：落在场地上部 15%–40% 区间，
        // 让不同波次的敌人停在不同的高度，视觉上更有层次。
        const isBoss = typeId.startsWith('boss');
        const isMid = typeId.startsWith('midboss');
        const restY = isBoss || isMid
          ? FIELD_H * 0.18
          : FIELD_H * (0.15 + this.rng.next() * 0.22);

        const origin = originOf(actIndex, this.waves.currentWaveDef!.kind);
        this.spawnEnemy({ ...cfg, origin, entrySpeed: isBoss || isMid ? 900 : 112 }, px, py, restY);
      },
      aliveCount: () => this.aliveEnemyCount,
    }, midwayPause);

    return true;
  }

  /** 最近一次 startAct 的失败原因 */
  lastStageError = '';

  /**
   * 推进敌人状态：燃烧伤害与点燃传播。
   *
   * 点燃规则（按用户设计）：
   *   燃烧中的敌人会点燃附近的、尚未燃烧的敌人，
   *   使对方获得**与燃烧源等长**的燃烧时间。
   */
  private stepEnemyStatus(): void {
    const burningSources: { x: number; y: number; remain: number }[] = [];

    for (const e of this.enemies) {
      if (!e.targetable) continue;

      const burnDmg = e.status.step(LOGIC_DT, e.maxHp);
      if (burnDmg > 0) {
        if (e.damage(burnDmg)) {
          this.onEnemyKilled(e);
        }
      }

      // 记录需要传播的燃烧源
      if (e.status.pendingSpread) {
        e.status.pendingSpread = false;
        burningSources.push({
          x: e.x, y: e.y, remain: e.status.remain('burn'),
        });
      }
    }

    // 点燃传播
    if (burningSources.length === 0) return;

    const r2 = BURN_CONFIG.spreadRadius * BURN_CONFIG.spreadRadius;
    for (const src of burningSources) {
      for (const e of this.enemies) {
        if (!e.targetable) continue;
        if (e.status.isBurning) continue;   // 已燃烧的不重复点燃
        const dx = e.x - src.x;
        const dy = e.y - src.y;
        if (dx * dx + dy * dy <= r2) {
          e.status.apply('burn', src.remain);
        }
      }
    }
  }

  /**
   * 调试用：跳到指定幕的指定波。
   *
   * @param actIndex 幕编号（0 起）
   * @param waveNumber 第几波（1 起）。传 0 表示跳到该幕开头。
   *
   * 实现方式：先正常启动该幕，然后快速把前面的波次推完
   * （不生成敌人、不计分），只保留目标波。
   * 这样不用给 WaveRunner 加"瞬移"这种只为调试存在的接口。
   */
  debugJumpToWave(actIndex: number, waveNumber: number): boolean {
    if (actIndex < 0 || actIndex >= World.TOTAL_ACTS) return false;

    // 清掉当前状态，避免旧敌人/弹幕残留
    this.enemies.length = 0;
    this.pendingSpawns.length = 0;
    this.enemyBullets.clear();
    this.coinDrops.length = 0;

    this.flow.phase = 'playing';
    if (!this.startAct(actIndex)) return false;

    const target = Math.max(1, Math.min(waveNumber, this.waves.totalWaves));

    /*
     * 直接设置波次索引，而不是用 step(超大 dt) 循环推进。
     *
     * 原来的写法借 step 的副作用来跳过前面的波次，实测跳到最后一波时
     * 会推过头 —— 波次直接变成 done，调用方拿到的是一个已经结束的关卡。
     * debugSetWave 没有这个歧义：波次内容、生成游标、计时全部归零，
     * 下一次 step 就是这一波的第一帧。
     */
    if (!this.waves.debugSetWave(target - 1)) return false;

    this.enemies.length = 0;
    this.pendingSpawns.length = 0;
    this.enemyBullets.clear();
    this.coinDrops.length = 0;
    return true;
  }

  /**
   * 调试用：跳到商店。
   *
   * @param actIndex 在第几幕的商店（0 起）
   */
  debugJumpToShop(actIndex: number): boolean {
    if (actIndex < 0 || actIndex >= World.TOTAL_ACTS) return false;

    this.enemies.length = 0;
    this.pendingSpawns.length = 0;
    this.enemyBullets.clear();

    this.flow.phase = 'playing';
    if (!this.startAct(actIndex)) return false;

    this.cardShots.clear();
    this.coinDrops.length = 0;
    this.pendingRemoveCard = false;
    if (actIndex === 3) {
      this.waves.debugSetWave(1);
      this.waves.step(9999);
    } else this.debugClearAct();
    this.enemies.length = this.pendingSpawns.length = 0;
    return this.enterShop();
  }

  /** 调试用：设置金币 */
  debugSetCoins(n: number): void {
    this.coins = Math.max(0, Math.floor(n));
  }

  /** 调试用：设置残机 */
  debugSetLives(n: number): void {
    this.player.lives = Math.min(this.player.livesLimit, Math.max(1, Math.floor(n)));
    this.player.dead = false;
  }

  /** 调试用：设置符卡数量 */
  debugSetSpells(n: number): void {
    this.spell.cards = Math.max(0, Math.min(this.spell.cardsLimit, Math.floor(n)));
  }

  /** 调试用：补充能量 */
  debugFillEnergy(): void {
    this.deck.energy.refill();
  }

  /** 调试用：立即抽满手牌 */
  debugFillHand(): void {
    const U = this.deck.pile.cfg.upper;
    let guard = 0;
    while (this.deck.pile.handSize < U && guard++ < 20) {
      const r = this.deck.drawNow(1);
      if (r.drawn === 0 && !r.overloaded) break;
    }
  }

  /**
   * 调试用：抽指定张数的牌。
   *
   * 走的是正式的 drawNow，所以会正常触发过载规则
   * （满手时抽牌会弃全部重抽）。这是有意为之：
   * 用控制台测过载时行为必须与真实一致。
   */
  debugDraw(n: number): { drawn: number; overloaded: boolean } {
    const count = Math.max(1, Math.floor(n));
    const r = this.deck.drawNow(count);
    return { drawn: r.drawn, overloaded: r.overloaded };
  }

  /**
   * 调试用：弃掉指定位置的牌。
   *
   * @param index 手牌索引（0 起）。省略时弃第 0 张。
   *
   * 弃牌 = 从手牌移除并进入弃牌堆，与打出卡牌的归处一致，
   * 所以复用 pile.playAt —— 它本来就是"移出手牌 + 进弃牌堆"。
   */
  debugDiscard(index = 0): CardDef | null {
    const hand = this.deck.pile.hand;
    if (hand.length === 0) return null;
    const i = Math.max(0, Math.min(index, hand.length - 1));
    const card = this.deck.pile.playAt(i);
    this.deck.clampSelection();
    return card;
  }

  /** 调试用：弃掉整手牌 */
  debugDiscardAll(): number {
    const n = this.deck.pile.handSize;
    let guard = 0;
    while (this.deck.pile.handSize > 0 && guard++ < 20) {
      this.deck.pile.playAt(0);
    }
    this.deck.clampSelection();
    return n;
  }

  /**
   * 调试用：跳到指定幕的指定波。
   */

  /** 当前幕编号（0 起） */
  currentAct = 0;

  /** 本幕是否已经打完所有波次 */
  get actCleared(): boolean {
    return this.waves.phase === 'done';
  }

  /**
   * 调试/测试用：立即结束本幕所有波次。
   *
   * 供自动化测试跳过实际战斗（玩家在测试里不操作会中弹身亡），
   * 也供开发者快速验证幕间流程。生产环境不暴露给玩家。
   */
  debugClearAct(): void {
    let guard = 0;
    while (this.waves.phase !== 'done' && guard++ < 100) {
      if (this.waves.isPausedMidway) {
        // 中途商店点直接跳过（测试用）
        this.waves.resume();
        continue;
      }
      if (this.waves.phase === 'running') {
        this.waves.step(9999);
      } else {
        break;
      }
    }
  }

  // ─────────────────────────────────────────────
  // 幕间流程与商店
  // ─────────────────────────────────────────────

  /** 总幕数 */
  static readonly TOTAL_ACTS = 4;

  /** 本局已用时长（秒），供结算面板显示 */
  get elapsedSeconds(): number {
    return this.elapsed;
  }

  /**
   * 生成本局结算数据快照。
   *
   * @param outcome 结局：真打通还是放弃
   */
  buildRunStats(outcome: 'cleared' | 'gaveup'): RunStats {
    return {
      outcome,
      characterName: this.character.name,
      seed: this.seed,
      difficulty: this.difficulty,
      score: this.score,
      graze: this.graze,
      kills: this.kills,
      coins: this.coins,
      // currentAct 从 0 起，展示用 1 起；打完最后一幕时 actsCleared 已是总数
      actReached: Math.min(
        World.TOTAL_ACTS,
        Math.max(this.currentAct + 1, this.actsCleared),
      ),
      totalActs: World.TOTAL_ACTS,
      elapsedSeconds: this.elapsed,
      continues: this.flow.continueCount,
      deckSize: this.deck.pile.totalCards + this.deck.passives.length,
      passiveCount: this.deck.passives.length,
    };
  }

  /**
   * 本幕打完后进入商店。
   * 返回是否成功进入（已经在商店或未打完时返回 false）。
   */
  enterShop(): boolean {
    // 允许两种情况：整幕打完，或第四幕在道中BOSS 后中途暂停
    const midway = this.waves.isPausedMidway;
    if (!this.actCleared && !midway) return false;
    if (!this.flow.enterShop()) return false;

    this.shopGift = 0;
    this.shopAfterMidway = midway;

    if (!midway) this.actsCleared = this.currentAct + 1;
    this.shop.roll(
      this.seed,
      this.currentAct,
      this.shop.state.visitCount,
      this.shopPriceMul,
    );
    return true;
  }

  /**
   * 离开商店，进入下一幕。
   * 已是最后一幕时返回 false（应当走通关流程）。
   */
  leaveShopAndAdvance(): boolean {
    if (this.pendingRemoveCard || !this.flow.leaveShop()) return false;

    // 第四幕的中途商店：恢复波次，继续打关底BOSS
    if (this.shopAfterMidway) {
      this.shopAfterMidway = false;
      this.waves.resume();
      return true;
    }

    const next = this.currentAct + 1;
    if (next >= World.TOTAL_ACTS) {
      this.flow.phase = 'cleared';
      return false;
    }

    this.startAct(next);
    return true;
  }

  /**
   * 购买商店里的第 index 件商品。
   * 成功时扣除蜃銭并生效。
   */
  buyShopItem(index: number): { ok: boolean; reason?: string } {
    if (!this.flow.inShop || this.pendingRemoveCard) return { ok: false, reason: 'not_available' };
    const item = this.shop.state.items[index];
    if (!item) return { ok: false, reason: 'no_item' };

    // 买单张被动卡前先检查槽位，满了直接拒绝（不扣钱）
    if (item.kind === 'card' && item.card?.type === 'passive'
      && this.deck.passivesFull) {
      return { ok: false, reason: 'passive_slots_full' };
    }

    if (item.kind === 'heal_life' && this.player.lives >= this.player.livesLimit) {
      return { ok: false, reason: 'life_full' };
    }
    if (item.kind === 'restore_spell' && this.spell.cards >= this.spell.cardsLimit) {
      return { ok: false, reason: 'spell_full' };
    }
    const r = this.shop.buy(index, this.coins);
    if (!r.ok) return { ok: false, reason: r.reason };

    this.coins -= r.cost;

    switch (item.kind) {
      case 'card':
        if (item.card) {
          if (item.card.type === 'passive') {
            // 双保险：万一并发导致槽位在中途变满，退回钱
            if (!this.deck.addPassive({ ...item.card })) {
              this.coins += r.cost;
              return { ok: false, reason: 'passive_slots_full' };
            }
            this.refreshFromPassives();
          } else {
            this.deck.pile.addCard({ ...item.card });
          }
        }
        break;
      case 'heal_life':
        this.player.lives++;
        break;
      case 'restore_spell':
        this.spell.cards = Math.min(this.spell.cardsLimit, this.spell.cards + 1);
        break;
      case 'remove_card':
        // 实际删卡由 UI 引导玩家选一张，这里只扣钱并标记
        this.pendingRemoveCard = true;
        break;
    }

    return { ok: true };
  }

  /**
   * 完成删卡：把指定卡从牌组移除。
   * 只有 pendingRemoveCard 为真时才有效。
   */
  completeRemoveCard(cardId: string): boolean {
    if (!this.flow.inShop || !this.pendingRemoveCard) return false;
    const ok = this.deck.pile.removeCardById(cardId);
    if (ok) {
      this.pendingRemoveCard = false;
      this.deck.clampSelection();
    }
    return ok;
  }

  /** 是否正在等待玩家选择要删除的卡 */
  pendingRemoveCard = false;

  /** 难度定义（决定弹幕密度、掉落与价格三条轴） */
  difficulty: DifficultyDef = getDifficulty(DEFAULT_DIFFICULTY);

  /** 难度导致的价格倍率（供商店读取） */
  get shopPriceMul(): number {
    return this.difficulty.priceMul;
  }

  /** 设置难度。只影响之后生成的敌人与之后的掉落，不改已存在的东西 */
  setDifficulty(id: DifficultyId | string): void {
    this.difficulty = getDifficulty(String(id));
  }

  /** 本次商店是否是第四幕的中途商店（道中BOSS 后） */
  shopAfterMidway = false;

  cardCost(baseCost: number): number {
    return Math.max(0, Math.round((baseCost - this.cardPower.energyDiscount) * 10) / 10);
  }

  // ─────────────────────────────────────────────
  // 卡牌效果
  // ─────────────────────────────────────────────

  /**
   * Z 键：打出选中的主动卡。返回是否成功。
   *
   * 能量在这里统一扣除（需要套用被动卡优惠），Deck.playSelected 不再扣费。
   */
  playSelectedCard(): boolean {
    if (this.flow.paused) return false;

    const card = this.deck.selectedCard;
    if (!card || card.type !== 'active') return false;

    // 被动卡提供能量优惠
    const baseCost = card.energy ?? 0;
    const cost = this.cardCost(baseCost);
    if (!this.deck.energy.canPay(cost)) return false;

    // 先从手牌移除，成功后才扣能量（避免"扣了费却没出牌"）
    const played = this.deck.playSelected();
    if (!played) return false;

    // 调试开关：锁能量时不扣费（但卡照常打出）
    if (!this.debug.lockEnergy) {
      this.deck.energy.pay(cost);
    }

    this.lastEffectLog = [];
    if (played.effects) {
      const boosted = resolveEffects(played.effects, this.player.lives, this.cardPower.damageMul);
      const ctx = this.buildEffectContext();
      executeEffects(boosted, ctx, this.lastEffectLog);
      this.lastCardDamageMul = this.cardPower.damageMul;
    }
    return true;
  }

  private buildEffectContext(): EffectContext {
    const self = this;
    return {
      damageAll: (v: number) => {
        let kills = 0;
        for (const e of self.enemies) {
          if (!e.targetable) continue;
          if (e.damage(v)) {
            self.onEnemyKilled(e);
            kills++;
          }
        }
        return kills;
      },
      clearBullets: (radius: number) => {
        if (radius >= 9999) {
          const n = self.enemyBullets.aliveCount;
          self.enemyBullets.clear();
          return n;
        }
        const before = self.enemyBullets.aliveCount;
        self.clearNearbyBullets(self.player.x, self.player.y, radius);
        return before - self.enemyBullets.aliveCount;
      },
      healLife: (n) => { self.player.lives = Math.min(self.player.livesLimit, self.player.lives + n); },
      gainEnergy: (v: number) => self.deck.energy.gain(v),
      gainCoin: (v: number) => { self.coins += v; return v; },
      restoreSpell: (v: number) => {
        const before = self.spell.cards;
        self.spell.cards = Math.min(self.spell.cardsLimit, self.spell.cards + v);
        return self.spell.cards - before;
      },
      drawCards: (n: number) => self.deck.drawNow(n).drawn,
      grantInvuln: (s: number) => {
        self.player.invuln = Math.max(self.player.invuln, s);
      },
      slowBullets: (s: number, f: number) => {
        self.bulletSlowLeft = Math.max(self.bulletSlowLeft, s);
        self.bulletSlowFactor = Math.min(self.bulletSlowFactor, f);
      },
      firePierce: (count, damage, speed, pierce, radius, kind, onHit) =>
        self.cardShots.firePierce(
          self.player, count, damage, speed, pierce, radius, kind, onHit,
        ),
      startBurst: (duration, interval, count, damage, speed, pierce) =>
        self.cardShots.startBurst(duration, interval, count, damage, speed, pierce),
      applyStatus: (status, seconds) => {
        let n = 0;
        for (const e of self.enemies) {
          if (!e.targetable) continue;
          e.status.apply(status, seconds);
          n++;
        }
        return n;
      },
      get currentLives() {
        return self.player.lives;
      },
    };
  }

  /** 推进一个固定逻辑步 */
  step(): void {
    this.playerHitThisStep = false;
    this.bombFlashThisStep = false;

    // 死亡或结束后不再推进任何游戏逻辑
    if (this.flow.paused) return;

    this.elapsed += LOGIC_DT;

    // 卡组推进（能量回复、自动抽牌、过载停顿）
    this.deck.step(LOGIC_DT);

    // 波次推进（P3）：按时间轴生成敌人、判断本波是否结束
    if (this.waves.step(LOGIC_DT)) {
      this.enemyBullets.clear();
      if (this.waves.waveTimedOut) this.clearFieldOnTimeout();
    }

    // MISS 保护期（禁止放符卡）计时
    if (this.missProtectLeft > 0) {
      this.missProtectLeft = Math.max(0, this.missProtectLeft - LOGIC_DT);
    }

    // 推进符卡与决死计时
    const deathbombResult = this.spell.step(LOGIC_DT);
    const req = this.spell.consumeRequests();

    // 炸弹释放瞬间：清屏 + 对敌伤害 + 无敌
    if (req.clear) {
      this.enemyBullets.clear();
      this.player.invuln = Math.max(this.player.invuln, this.spell.def.invulnTime);
      if (req.damage > 0) {
        for (const e of this.enemies) {
          if (!e.targetable) continue;
          if (e.damage(req.damage)) {
            this.onEnemyKilled(e);
          }
        }
      }
      this.bombFlashThisStep = true;
    }

    // 决死窗口耗尽 → MISS
    if (deathbombResult === 'miss') {
      this.resolveMiss();
    }

    // 1. 生成排队中的敌人
    if (this.pendingSpawns.length) {
      for (const s of this.pendingSpawns) {
        this.enemies.push(new Enemy(this.applyDifficulty(s.cfg), s.x, s.y, s.targetY));
      }
      this.pendingSpawns.length = 0;
    }

    // 2. 自机移动（决死期间冻结）
    if (this.spell.phase !== 'deathbomb') {
      this.player.step(this.input, this.bounds);
    }

    // 3. 【已移除】自动射击
    //
    // 设计决定：抛弃传统 STG 的常驻射击，**所有输出只能通过卡牌实现**。
    // 这与「淘汰 P 点、火力成长完全由符片决定」是同一套思路：
    // 让玩家唯一的手部动作是「在正确时机做出正确的选择」。
    //
    // 影响：被动卡不再修改自动射击，而是修改**主动卡的效果**（见 Deck.resolveCardPower）。

    // 4. 自机子弹推进（卡牌驱动的穿透弹与持续射击）
    this.cardShots.step(this.player);
    this.cardShots.shots.integrate(LOGIC_DT);

    // 5. 敌人移动与开火（符卡冻结时暂停开火）
    for (const e of this.enemies) {
      e.step(LOGIC_DT, this.spell.frozen ? null : this.enemyBullets);
    }

    // 5.5 敌人状态推进（燃烧伤害 + 点燃传播）
    this.stepEnemyStatus();

    // 6. 自机子弹 vs 敌人
    this.resolveShotHits();

    // 最后一击可能来自本帧的持续伤害或卡牌弹，须在碰撞判定前消弹。
    if (this.enemyBullets.aliveCount && this.waves.allDefeated) this.enemyBullets.clear();

    // 7. 敌弹推进
    this.enemyBullets.integrate(LOGIC_DT * this.bulletSlowFactor);

    // 8. 敌弹 vs 自机
    this.resolvePlayerHits();
    if (this.bulletSlowLeft > 0) {
      this.bulletSlowLeft = Math.max(0, this.bulletSlowLeft - LOGIC_DT);
      if (this.bulletSlowLeft < 1e-9) this.bulletSlowFactor = 1;
    }

    // 8.5 蜃銭掉落物：飘动、吸引、拾取
    this.stepCoinDrops();

    // 9. 清理已消散的敌人
    this.cleanupEnemies();
    this.advanceAfterWave();
  }

  /** 所有入口共用同一条推进路径，第四幕只在决战前开店。 */
  private advanceAfterWave(): void {
    if (this.phase !== 'playing' || (!this.actCleared && !this.waves.isPausedMidway)) return;
    // 最后一击产生的掉落仍在拾取延迟中，切场时统一结清。
    for (const coin of this.coinDrops) if (!coin.collected) this.coins += coin.amount;
    this.coinDrops.length = 0;
    this.enemyBullets.clear();
    this.cardShots.clear();
    if (this.actCleared && this.currentAct === World.TOTAL_ACTS - 1) {
      this.actsCleared = World.TOTAL_ACTS;
      this.flow.onCleared();
    } else if (this.enterShop() && this.currentAct === 2 && !this.receivedGift) {
      // 战后告别，包括双方僵持到时限。直接调试进店不会伪造这次相遇。
      this.receivedGift = true;
      this.shopGift = Math.max(1, Math.round(FAREWELL_GIFT * this.difficulty.coinDropMul));
      this.coins += this.shopGift;
    }
  }

  /** 自机子弹打敌人 */
  private resolveShotHits(): void {
    const s = this.cardShots.shots.field;
    if (s.aliveCount === 0) return;

    const limit = s.scanLimit;
    for (let i = 0; i < limit; i++) {
      if (s.state[i] !== 1) continue;

      const sx = s.x[i]!;
      const sy = s.y[i]!;

      for (const e of this.enemies) {
        if (!e.targetable) continue;

        const dx = sx - e.x;
        const dy = sy - e.y;
        const rr = e.radius + s.radius[i]!;
        if (dx * dx + dy * dy > rr * rr) continue;

        if (!this.cardShots.registerHit(i, e)) continue;
        if (e.damage(this.cardShots.shots.damage[i]!)) {
          this.onEnemyKilled(e);
        }

        // 穿透：还有剩余次数就继续飞，否则消失
        if (!this.cardShots.consumePierce(i)) {
          s.kill(i);
          break;
        }
        // 还能穿透时，继续对下一个敌人判定（不 break）
      }
    }
  }

  /** 敌弹 vs 自机：只判定圆心距离，判定半径极小 */
  private resolvePlayerHits(): void {
    // 符卡生效期间自机必定无敌。
    //
    // 为什么要在守卫里额外判一次 spell.phase：
    //   中弹判定原本只看 player.invuln，而符卡的无敌期是
    //   SpellSystem 的 active 状态 —— 两个独立状态源。
    //   如果它们不同步（例如代码里手动改 invuln，或将来某个卡牌效果），
    //   就会出现"通过守卫 -> enterDeathbomb 因 active 而拒绝 ->
    //   兜底条件也不成立"的漏洞，中弹被静默吞掉。
    //   这道守卫让两者含义一致：符卡生效 = 打不到。
    if (this.spell.phase === 'active') return;
    // 调试开关：无敌时完全不进入中弹判定
    if (this.debug.invincible) return;
    if (!this.player.vulnerable) return;

    const px = this.player.x;
    const py = this.player.y;
    const pr = this.player.cfg.hitRadius;

    // 每帧只查一个自机。顺序扫描无需建网格，也不受邻域缓冲区容量限制。
    for (let j = 0; j < this.enemyBullets.scanLimit; j++) {
      if (this.enemyBullets.state[j] !== 1) continue;

      const dx = px - this.enemyBullets.x[j]!;
      const dy = py - this.enemyBullets.y[j]!;
      const rr = pr + this.enemyBullets.radius[j]!;
      const d2 = dx * dx + dy * dy;
      if (d2 > rr * rr) {
        if (this.spell.phase === 'idle' && d2 <= (rr + 12) ** 2 && !this.enemyBullets.grazed[j]) {
          this.enemyBullets.grazed[j] = 1;
          this.graze++;
          this.score += World.GRAZE_POINTS;
        }
      } else {
        // 不立即扣命——先进入决死窗口，给玩家按 X 的机会
        this.playerHitThisStep = true;
        this.clearNearbyBullets(px, py, 72);
        const win = this.spell.enterDeathbomb(this.inBossSpell);
        // 若符卡系统不在 idle（已在决死或无敌中），说明这次不该再触发
        if (win === 0 && this.spell.phase === 'idle') {
          // 兜底：直接扣命
          this.applyMiss();
        }
        break;
      }
    }
  }

  /**
   * 决死窗口走完仍未按 X → 真正的 MISS。
   */
  private resolveMiss(): void {
    this.applyMiss();
  }

  /** 扣残机、重置符卡、检查是否进入死亡流程 */
  /**
   * MISS 处理（撞弹且决死失败）。
   *
   * 用户 2026-10-31 明确的完整规则：
   *   1. 自机重置到初始位置
   *   2. 损失 40% 蜃銭
   *   3. 在撞弹位置爆出「损失量的一半」蜃銭（类比原作的 P 点爆出）
   *   4. 获得一段时间的无敌
   *   5. 失去一张残机、符卡重置（正作规则）
   *
   * 关于第 2、3 条的经济设计：
   *   损失 40%，但可以在原地捡回其中一半（= 总额的 20%），
   *   所以"立刻冲回去捡"能把实际损失从 40% 压到 20%。
   *   这让 MISS 同时惩罚操作失误与奖励风险决策 —— 捡钱要迎着弹幕冲。
   */
  private applyMiss(): void {
    // 记录撞弹位置（重置前）
    const hitX = this.player.x;
    const hitY = this.player.y;

    const took = this.player.hit();
    if (!took) return;

    // ── 1. 损失 40% 蜃銭，并在撞弹处爆出一半 ──
    //
    // 调试开关 lockCoins 打开时跳过整段：既不扣钱也不爆钱，
    // 这样调试时不会在地图上留下一堆无意义的掉落物。
    if (!this.debug.lockCoins) {
      const lost = Math.floor(this.coins * MISS_CONFIG.coinLossRatio);
      if (lost > 0) {
        this.coins -= lost;
        const dropped = Math.floor(lost * MISS_CONFIG.coinDropRatio);
        if (dropped > 0) {
          this.spawnCoinDrop(hitX, hitY, dropped);
        }
      }
    }

    // ── 2. 自机重置到初始位置 ──
    this.player.x = FIELD_W / 2;
    this.player.y = FIELD_H * 0.82;

    // ── 3. 一段时间无敌 ──
    this.player.invuln = Math.max(this.player.invuln, MISS_CONFIG.invulnTime);
    // 同一段时间内禁止放符卡（防止"撞一下白嫖一次符卡"）
    this.missProtectLeft = Math.max(this.missProtectLeft, MISS_CONFIG.invulnTime);

    // ── 4. 正作规则：失去残机时符卡重置为初始数量 ──
    this.spell.onPlayerMiss();

    // ── 5. 清掉出生点附近的敌人，避免落地即死 ──
    this.clearNearbyEnemies(this.player.x, this.player.y, MISS_CONFIG.spawnClearRadius);

    // 残机耗尽 → 暂停游戏，等待玩家选择是否续关
    if (this.player.dead) this.flow.onPlayerDead();
  }

  /**
   * 统一的击杀结算。
   *
   * 为什么抽成一个方法：之前四个地方（燃烧、卡牌、符卡、子弹）
   * 各自写了「加分 + 加钱 + 计数」三行，容易漏改。
   * 现在钱不再是直接加数字，而是爆成掉落物 —— 只改一处就够。
   */
  private onEnemyKilled(e: Enemy): void {
    this.score += e.score;
    this.kills++;
    // 蜃銭不再是直接加进数字，而是在敌人位置爆出来让玩家去捡
    if (e.coin > 0) {
      // 掉落受难度影响：高难度钱更少，每次购买都要取舍
      this.spawnCoinDrop(e.x, e.y, Math.max(1, Math.round(e.coin * this.difficulty.coinDropMul)));
    }
  }

  /**
   * 按当前难度调整敌人配置，返回新的配置对象（不改原模板）。
   *
   * 只调三条轴里的「弹幕密度」：
   *   开火间隔 × mul（>1 更慢）
   *   每次弹数 × mul
   *   弹速     × mul
   *
   * 血量、体型、得分、掉落都不动 —— 血量变化会让"打了多久"
   * 随难度漂移，反而模糊了难度到底难在哪。
   *
   * 注意：必须深拷贝 emitter（含 nested），否则会改到
   * ENEMY_POOL 里的共享模板，导致难度被反复叠加。
   */
  private applyDifficulty(cfg: EnemyConfig): EnemyConfig {
    const d = this.difficulty;
    const scaleEmitter = (e: EmitterSpec): EmitterSpec => ({
      ...e,
      count: Math.max(1, Math.round(e.count * d.bulletCountMul)),
      speed: e.speed * d.bulletSpeedMul,
      nested: e.nested
        ? {
            ...e.nested,
            repeat: Math.max(1, Math.round(e.nested.repeat * d.bulletCountMul)),
          }
        : undefined,
    });

    const out: EnemyConfig = {
      ...cfg,
      fireInterval: cfg.fireInterval !== undefined
        ? cfg.fireInterval * d.fireIntervalMul
        : undefined,
      emitter: cfg.emitter ? scaleEmitter(cfg.emitter) : undefined,
    };

    if (cfg.phases) {
      out.phases = cfg.phases.map((p) => ({
        ...p,
        fireInterval: p.fireInterval * d.fireIntervalMul,
        emitter: scaleEmitter(p.emitter),
      }));
    }

    return out;
  }

  /**
   * 在指定位置生成一堆可拾取的蜃銭。
   *
   * 用「一簇多个小金币」而不是单个大金币：
   * 撒开的形状让玩家能看清哪里掉了钱，视觉上更像原作爆出的 P 点。
   */
  private spawnCoinDrop(x: number, y: number, totalAmount: number): void {
    if (totalAmount <= 0) return;

    // 面额 → 物件数：小钱 1-2 个，大钱散成一簇
    const n = Math.min(
      MISS_CONFIG.maxCoinDrops,
      Math.max(1, Math.round(totalAmount / 6)),
    );
    const per = Math.floor(totalAmount / n);

    for (let i = 0; i < n; i++) {
      // 以撞弹点为中心的圆形散开
      const angle = (Math.PI * 2 * i) / n + this.rng.next() * 0.6;
      const dist = 8 + this.rng.next() * 26;
      this.coinDrops.push({
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        amount: per + (i < totalAmount % n ? 1 : 0),
        // 纯竖直下落：无竖直初速度，也无横向速度。
        // 位置上的散开由下面的 x 偏移决定，不靠速度实现。
        vx: 0,
        vy: 0,
        life: MISS_CONFIG.coinDropLife,
        collected: false,
        pickupDelay: MISS_CONFIG.coinPickupDelay,
      });
    }
  }

  /**
   * 波次倒计时结束时的清场。
   *
   * 清空场上所有敌人与敌弹，但**不给分、不掉钱** ——
   * 这是"超时收场"而不是"击杀"，玩家没有付出相应代价，
   * 因此也不该拿到奖励。否则故意拖到超时反而更划算。
   */
  private clearFieldOnTimeout(): void {
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.dead = true;
      e.fadeOut = 0.15;
    }
    this.pendingSpawns.length = 0;
  }

  /** 清掉半径内的敌人（MISS 复活保护） */
  private clearNearbyEnemies(x: number, y: number, radius: number): void {
    const r2 = radius * radius;
    for (const e of this.enemies) {
      if (!e.targetable) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      if (dx * dx + dy * dy <= r2) {
        // 只清场，不给分不给钱（避免玩家故意自杀刷分）
        e.dead = true;
        e.fadeOut = 0.2;
      }
    }
  }

  /** 场上的蜃銭掉落物 */
  readonly coinDrops: CoinDrop[] = [];

  /**
   * 推进掉落物。
   *
   * 规则（经典 STG 做法）：
   *   - 匀速下落，不受重力、不加速
   *   - 落出场地底部即消失
   *   - 自机靠近时被吸引过来，接触即拾取
   *
   * 为什么不用重力：加重力后物体越落越快，落点难以预判，
   * 玩家没法规划"先捡哪个"。匀速下落才能让每一次取舍都是清晰决策。
   */
  private stepCoinDrops(): void {
    for (let i = this.coinDrops.length - 1; i >= 0; i--) {
      const c = this.coinDrops[i]!;
      if (c.collected) {
        this.coinDrops.splice(i, 1);
        continue;
      }

      // ── 纯竖直匀速下落 ──
      // 横向位置完全不变：金币落下后只沿 y 轴移动。
      // 如果保留横向速度，金币会斜着飘 —— 那既不是经典 STG 的手感，
      // 也让玩家难以预判落点。散开效果改由生成时的 x 偏移实现。
      c.y += MISS_CONFIG.coinFallSpeed * LOGIC_DT;

      // ── 落出底部即消失 ──
      if (c.y > FIELD_H + 10) {
        this.coinDrops.splice(i, 1);
        continue;
      }

      // 刚爆出时不可拾取，让金币先散开
      if (c.pickupDelay > 0) {
        c.pickupDelay -= LOGIC_DT;
        continue;
      }

      // ── 吸引与拾取 ──
      const dx = this.player.x - c.x;
      const dy = this.player.y - c.y;
      const d2 = dx * dx + dy * dy;

      // 自动收点：自机冲到场地上部时，全屏金币都被吸过来
      // （对应正作的「上收点」）
      const autoCollecting = this.player.y < FIELD_H * MISS_CONFIG.autoCollectTopRatio;

      const attract = MISS_CONFIG.coinAttractRadius;
      if (autoCollecting || d2 < attract * attract) {
        const d = Math.sqrt(d2) || 1;

        // 距离越近吸得越快（指数逼近），避免"匀速追不上"
        // 在极近距离时不会因速度过大而越过目标点
        const speed = autoCollecting
          ? MISS_CONFIG.coinAttractSpeed * 1.6   // 上收点时更快
          : MISS_CONFIG.coinAttractSpeed;
        const pull = Math.min(speed * LOGIC_DT, d);

        c.x += (dx / d) * pull;
        c.y += (dy / d) * pull;
      }

      // ── 拾取判定 ──
      if (d2 < MISS_CONFIG.coinPickRadius * MISS_CONFIG.coinPickRadius) {
        this.coins += c.amount;
        c.collected = true;
        this.coinDrops.splice(i, 1);
      }
    }
  }

  /**
   * 玩家按 X（由输入层调用）。
   * 若在决死窗口中则救场，否则正常释放。
   * 返回是否成功消耗了一张符卡。
   */
  pressBomb(): boolean {
    if (this.flow.paused) return false;

    // 撞弹重置后的保护性无敌期内不能放符卡。
    //
    // 为什么要有这条：MISS 后给的 3 秒无敌是"喘息时间"，
    // 用来重新站位、观察弹幕。如果这期间还能放符卡，
    // 玩家会形成"先撞一下再白嫖无敌放卡"的劣化玩法 ——
    // 用掉一条命换一次免费符卡，比正常攒能量更划算。
    //
    // 用独立标记区分"MISS 无敌"与"符卡自身无敌"：
    // 后者（spell.phase === 'active'）期间本来就该能继续操作。
    if (this.missProtectLeft > 0) return false;

    if (this.spell.phase === 'deathbomb') {
      if (this.spell.tryBombDuringDeathbomb()) {
        // 决死成功：不进 MISS，无敌已由 SpellSystem 给出
        this.player.invuln = Math.max(this.player.invuln, this.spell.def.invulnTime);
        return true;
      }
      return false;
    }

    return this.spell.tryCast();
  }

  /**
   * 撞弹重置后的保护期剩余秒数。
   *
   * 与 player.invuln 分开维护，因为两者含义不同：
   *   player.invuln  —— 免伤（可能来自符卡、卡牌效果、MISS）
   *   missProtectLeft —— "刚死过"的保护期，额外禁止放符卡
   */
  missProtectLeft = 0;

  private clearNearbyBullets(x: number, y: number, radius: number): void {
    const r2 = radius * radius;
    const f = this.enemyBullets;
    const limit = f.scanLimit;
    for (let i = 0; i < limit; i++) {
      if (f.state[i] !== 1) continue;
      const dx = f.x[i]! - x;
      const dy = f.y[i]! - y;
      if (dx * dx + dy * dy <= r2) f.kill(i);
    }
  }

  private cleanupEnemies(): void {
    let w = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.dead && e.fadeOut <= 0) continue;
      this.enemies[w++] = e;
    }
    this.enemies.length = w;
  }

  /** 供测试与调试：当前存活敌人数 */
  get aliveEnemyCount(): number {
    let n = 0;
    for (const e of this.enemies) if (!e.dead) n++;

    /*
     * 还在待生成队列里的一起算"活着"。
     *
     * 为什么：波次运行器在同一帧里先 spawn、再判断"是否全灭"。
     * 而 spawn 只是把敌人放进 pendingSpawns，真正进入 enemies
     * 要等下一帧开头的"生成排队中的敌人"。
     *
     * 于是存在一个致命的一帧空窗：
     *   boss 波第一帧生成 → 进了队列 → 此时 enemies 还是空的
     *   → aliveCount 返回 0 → 被判定为"全灭" → 直接推进到下一波
     *
     * 表现就是 BOSS 波刚开头就自己结束了，玩家根本打不到 BOSS。
     */
    return n + this.pendingSpawns.length;
  }

  /**
   * 续关：清屏、满血复活，得分与金钱保留。
   * 返回是否续关成功（阶段不对或已达上限时返回 false）。
   */
  doContinue(): boolean {
    if (!this.flow.doContinue()) return false;

    // 清掉场上所有敌弹，避免刚复活就被打
    this.enemyBullets.clear();
    this.cardShots.clear();

    // 清掉排队中还没生成的敌人，以及自机周围 200px 内的敌人
    this.pendingSpawns.length = 0;

    const px = FIELD_W / 2;
    const py = FIELD_H * 0.82;
    let w = 0;
    for (const e of this.enemies) {
      const dx = e.x - px;
      const dy = e.y - py;
      if (dx * dx + dy * dy > 200 * 200) this.enemies[w++] = e;
    }
    this.enemies.length = w;

    // 复活：满残机、回中央、给足无敌
    this.player.reset(px, py);
    this.player.invuln = 3.0;

    return true;
  }

  /** 放弃续关，进入结算 */
  giveUp(): void {
    this.flow.giveUp();
  }

  /** 当前阶段 */
  get phase(): GamePhase {
    return this.flow.phase;
  }

  /**
   * 重置为一局全新的游戏。
   *
   * 关键：**必须重建卡组**，不能只清空计数。
   * 否则上一局在商店买到的卡、装上的被动会带到新一局，
   * 玩家点"再来一局"却发现卡组已经被上一局污染了。
   */
  reset(seed = this.seed, characterId = this.character.id): void {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.waves.reset();
    this.shop.reset();
    this.spell.reset();
    this.debug.reset();
    this.missProtectLeft = this.bulletSlowLeft = 0;
    this.bulletSlowFactor = this.lastCardDamageMul = 1;
    this.shopAfterMidway = this.pendingRemoveCard = this.inBossSpell = false;
    this.playerHitThisStep = this.bombFlashThisStep = false;
    this.lastEffectLog = [];
    this.lastStageError = '';
    this.input = { dx: 0, dy: 0, focus: false };
    this.setCharacter(characterId);
    this.cardShots.clear();
    this.enemyBullets.clear();
    this.coinDrops.length = 0;
    this.enemies.length = 0;
    this.pendingSpawns.length = 0;
    this.score = 0;
    this.graze = 0;
    this.route = [];
    this.coins = 0;
    this.receivedGift = false;
    this.shopGift = 0;
    this.kills = 0;
    this.elapsed = 0;
    this.actsCleared = 0;
    this.currentAct = 0;

    this.flow.reset();
  }
}
