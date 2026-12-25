/**
 * 波次生成器：把「结构模板」+「种子」变成具体的一幕。
 *
 * 核心思想（DESIGN.md 4.7–4.9）：
 *   结构固定（波数与种类不随机）→ 节奏可控
 *   内容随机（敌人组合、位置、延迟）→ 每局不同
 *
 * 生成后必须校验，不通过就换种子重试 —— 不能让玩家遇到死局。
 */

import { originOf } from './origin';
import { derive, Rng } from '../rng';
import type {
  ActStructure,
  EnemyPool,
  EnemySpawn,
  StageDef,
  StageGenResult,
  WaveDef,
  WaveSlot,
} from './types';

/**
 * 一波内敌人全部登场的时长（秒）。
 *
 * 固定值，不随波次倒计时变化：
 * 敌人该在开头几秒内全部进场，剩下的时间才是战斗。
 * 若跟着 duration 缩放，30 秒的波次会让最后一个敌人
 * 在 10 秒后才出现，玩家会误以为卡关。
 */
const SPAWN_WINDOW = 5;

/**
 * BOSS 档位的 id 前缀。
 *
 * `boss*` 与 `midboss*` 是两套档位，只在 `kind` 为 `boss` / `midboss` 的
 * 波次里出现；普通波与精英波不得抽到它们（否则第 5 波精英会刷出一只
 * 1800 血的关底 BOSS）。
 */
const BOSS_PREFIXES = ['boss', 'midboss'] as const;

/** 这个敌人模板 id 是否属于 BOSS 档位 */
function isBossType(id: string): boolean {
  return BOSS_PREFIXES.some((p) => id.startsWith(p));
}

/** 生成参数 */
export interface GenOptions {
  /** 主种子 */
  masterSeed: number;
  /** 幕编号（用于派生该幕专属的子种子） */
  actIndex: number;
  /** 敌池 */
  pool: EnemyPool;
  /** 结构模板 */
  structure: ActStructure;
  /**
   * 本幕最低经济保障：生成的敌人掉落总额应 >= 此值。
   * 0 表示不检查。
   */
  minCoin?: number;
  /** 失败时的最大重试次数 */
  maxRetries?: number;
}

/** 单波生成：为某个槽位产出具体的 spawn 列表 */
function genWave(
  slot: WaveSlot,
  rng: Rng,
  pool: EnemyPool,
  waveIndex: number,
): WaveDef {
  const poolKeys = Object.keys(pool);
  const mobKeys = poolKeys.filter((id) => !isBossType(id));
  const tier = mobKeys.filter((id) => id.startsWith('elite_') === (slot.kind === 'elite'));
  const groundFor = tier.length ? tier : mobKeys.length ? mobKeys : poolKeys;

  // 候选敌人列表（普通波 / 精英波不得抽到 BOSS）
  const candidates = slot.allow && slot.allow.length > 0
    ? slot.allow.filter((id) => pool[id])
    : groundFor;

  // 若允许列表全无效，退回杂兵池
  const usable = candidates.length > 0 ? candidates : groundFor;

  /*
   * BOSS / 道中 BOSS 单独成池，不与杂兵共用候选列表。
   *
   * 以前这里直接取 usable[0]，而结构模板没写 allow 时 usable 等于整个敌池，
   * 敌池的第一个键是 grunt —— 于是四幕的关底 BOSS 全都变成了 12 血杂兵，
   * boss_placeholder（1800 血、三阶段）只在普通波里随机冒出来。
   *
   * 现在按三级解析：
   *   ① 结构模板 allow 里显式声明的
   *   ② 按 id 前缀筛（boss* / midboss*）
   *   ③ 兜底 usable[0]（只应发生在测试用的合成池上，那种池里没有 BOSS）
   */
  if (slot.kind === 'boss' || slot.kind === 'midboss') {
    const declared = (slot.allow ?? []).filter((id) => pool[id]);
    const byPrefix = poolKeys.filter((id) => id.startsWith(slot.kind));
    const typeId = declared[0] ?? byPrefix[0] ?? usable[0]!;

    return {
      id: `wave_${waveIndex}_${slot.kind}`,
      kind: slot.kind,
      // BOSS 只有一个，位置固定居中上方
      spawns: [{ typeId, x: 0.5, y: -0.1, delay: 0 }],
      duration: slot.duration,
      clearOn: 'either',
    };
  }

  // 数量：[countMin, countMax]
  const span = Math.max(0, slot.countMax - slot.countMin);
  const count = slot.countMin + (span > 0 ? rng.int(span + 1) : 0);

  const spawns: EnemySpawn[] = [];
  for (let i = 0; i < count; i++) {
    const typeId = usable[rng.int(usable.length)]!;
    // 横向位置：均匀分布但留出边距
    const x = 0.12 + rng.next() * 0.76;
    // 纵向：从上方场外进场
    const y = -0.08 - rng.next() * 0.06;

    // 错开生成时间，避免所有敌人同时出现。
    //
    // 注意这里用固定的 SPAWN_WINDOW，而不是 slot.duration。
    // 早期用 duration 计算，波次时长从 8 秒改成 30 秒后，
    // 最后一个敌人的延迟被放大到 10 秒以上 ——
    // 玩家杀光场上敌人后要干等十几秒才会冒出下一个，
    // 看起来就是"卡住了"。
    //
    // 生成窗口应当与"这一波持续多久"无关：
    // 敌人该在前几秒内全部登场，之后才是真正的战斗时间。
    const delay = i * (SPAWN_WINDOW / Math.max(1, count)) * 0.7
      + rng.next() * 0.3;

    spawns.push({
      typeId,
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
      delay: i === 0 ? 0 : Math.round(delay * 100) / 100,
    });
  }

  return {
    id: `wave_${waveIndex}_${slot.kind}`,
    kind: slot.kind,
    spawns,
    duration: slot.duration,
    // 所有波次统一用 either（全灭 或 到时）。
    //
    // 早期 BOSS 波用 timeout，理由是"BOSS 战要打满时长"。
    // 但实测发现：BOSS 被秒杀后玩家仍要干等 40 / 120 秒，
    // 看起来就像游戏卡住了。统一成 either 后：
    //   打死了 -> 立刻进下一波
    //   打不动 -> 按时推进，不卡关
    clearOn: 'either',
  };
}

/** 计算一幕的蜃銭总额 */
function calcCoins(stage: StageDef, pool: EnemyPool, act: number): number {
  let total = 0;
  for (const w of stage.waves) {
    // 实体不会产生掉落。离场赠礼也不计入击破可获得的总额。
    if (originOf(act, w.kind) !== 'mirage') continue;
    for (const s of w.spawns) {
      total += pool[s.typeId]?.coin ?? 0;
    }
  }
  return total;
}

/**
 * 生成一幕。
 *
 * 若校验失败会用派生种子重试，最多 maxRetries 次。
 * 全部失败时返回最后一次的结果，并在 errors 中带上原因。
 */
export function generateStage(opts: GenOptions): StageGenResult {
  const {
    masterSeed, actIndex, pool, structure,
    minCoin = 0, maxRetries = 8,
  } = opts;

  let lastResult: StageGenResult | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // 每次重试换一个派生种子：同一幕的「第 n 次尝试」可复现
    const seed = derive(masterSeed, 'stage', actIndex, attempt);
    const rng = new Rng(seed);

    const waves: WaveDef[] = structure.slots.map((slot, i) =>
      genWave(slot, rng, pool, i),
    );

    const stage: StageDef = { actId: `act${actIndex + 1}`, waves };
    const coinTotal = calcCoins(stage, pool, actIndex);

    const errors: string[] = [];

    // 校验 1：经济可达性
    if (minCoin > 0 && coinTotal < minCoin) {
      errors.push(`掉落总额不足：${coinTotal} < ${minCoin}`);
    }

    // 校验 2：波次完整性
    if (waves.length !== structure.slots.length) {
      errors.push(`波次数不符：${waves.length} != ${structure.slots.length}`);
    }

    // 校验 3：每波至少有一个敌人
    for (const w of waves) {
      if (w.spawns.length === 0 || w.spawns.some(s => !pool[s.typeId])) {
        errors.push(`空波次：${w.id}`);
      }
    }

    lastResult = { stage, retries: attempt, coinTotal, errors };

    if (errors.length === 0) {
      return lastResult;
    }
  }

  // 全部重试失败：返回最后结果（errors 非空，由调用方决定如何处理）
  return lastResult!;
}
