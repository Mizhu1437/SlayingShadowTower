/**
 * 波次运行器：按时间轴把 StageDef 变成实际的敌人。
 *
 * 状态机（一个时刻只能处于一个状态，避免"暂停中还在生成敌人"这类漏洞）：
 *   idle → running → (done | failed)
 *
 * 推进条件由 WaveDef.clearOn 决定：
 *   all_dead — 本波敌人在场上全部清空
 *   timeout  — 到时即推进（BOSS 战）
 */

import type { StageDef, WaveDef } from './types';

export type RunnerPhase = 'idle' | 'running' | 'done';

export interface RunnerHooks {
  /** 生成一个敌人（由 World 实现） */
  spawn: (typeId: string, x: number, y: number) => void;
  /** 当前场上还活着几个敌人 */
  aliveCount: () => number;
}

export class WaveRunner {
  phase: RunnerPhase = 'idle';

  constructor(private readonly gapSeconds = 0) {}

  // 只冻结出怪时间轴。波号保留到下一波实际开始，商店和结算各有独立演出。
  private gapLeft = 0;
  get betweenWaves(): boolean { return this.gapLeft > 0; }

  get allDefeated(): boolean {
    const wave = this.currentWaveDef;
    return !!wave && wave.clearOn !== 'timeout' && this.spawnCursor >= wave.spawns.length
      && this.hooks?.aliveCount() === 0;
  }

  private stage: StageDef | null = null;
  private waveIndex = 0;
  private waveTime = 0;
  private spawnCursor = 0;
  /** 本波已生成的敌人数（用于判断 all_dead 是否已开始） */
  private spawnedThisWave = 0;
  private hooks: RunnerHooks | null = null;

  /**
   * 在第 N 波打完后暂停（0 起，-1 表示不暂停）。
   *
   * 用途：第四幕的商店要插在道中 BOSS 之后、关底 BOSS 之前，
   * 而不是整幕结束之后。波次运行器需要在中间停下来。
   */
  private pauseAfterWave = -1;
  /** 是否已停在中间点 */
  private pausedMidway = false;

  /**
   * 本波是否因倒计时结束而收场。
   *
   * 置为 true 时，World 会在推进到下一波之前清空全场敌人
   * （不给分也不掉钱）。这比"把残敌留到下一波"干净得多：
   * 否则敌人会随着波次无限累积，难度失控。
   */
  waveTimedOut = false;

  /** 本波剩余秒数（供 HUD 显示倒计时） */
  get waveRemainSeconds(): number {
    const w = this.currentWaveDef;
    if (!w || this.betweenWaves) return 0;
    return Math.max(0, w.duration - this.waveTime);
  }

  /** 总波数，供 UI 显示进度 */
  get totalWaves(): number {
    return this.stage?.waves.length ?? 0;
  }

  /** 当前波次序号（从 1 开始；未开始时为 0） */
  get currentWave(): number {
    return this.phase === 'running' ? this.waveIndex + 1 : 0;
  }

  /** 当前波次定义 */
  get currentWaveDef(): WaveDef | null {
    if (!this.stage || this.phase !== 'running') return null;
    return this.stage.waves[this.waveIndex] ?? null;
  }

  start(stage: StageDef, hooks: RunnerHooks, pauseAfterWave = -1): void {
    this.gapLeft = 0;
    this.waveTimedOut = false;
    this.pauseAfterWave = pauseAfterWave;
    this.pausedMidway = false;
    this.stage = stage;

    this.hooks = hooks;
    this.waveIndex = 0;
    this.waveTime = 0;
    this.spawnCursor = 0;
    this.spawnedThisWave = 0;
    this.phase = stage.waves.length > 0 ? 'running' : 'done';
  }

  /** 是否停在中间点（等商店） */
  get isPausedMidway(): boolean {
    return this.pausedMidway;
  }

  /** 从中间暂停点恢复 */
  resume(): void {
    if (!this.pausedMidway) return;
    this.pausedMidway = false;
    this.phase = this.stage && this.waveIndex < this.stage.waves.length
      ? 'running'
      : 'done';
  }

  reset(): void {
    this.phase = 'idle';
    this.gapLeft = 0;
    this.waveTimedOut = false;
    this.pauseAfterWave = -1;
    this.pausedMidway = false;
    this.stage = null;
    this.hooks = null;
    this.waveIndex = 0;
    this.waveTime = 0;
    this.spawnCursor = 0;
    this.spawnedThisWave = 0;
  }

  /**
   * 推进一个逻辑步。
   * 返回本步是否结束了一波，供World立即清场。
   */
  step(dt: number): boolean {
    if (this.phase !== 'running' || !this.stage || !this.hooks) return false;

    if (this.betweenWaves) {
      this.gapLeft -= dt;
      if (this.gapLeft > 1e-9) return false;
      dt = Math.max(0, -this.gapLeft);
      this.gapLeft = 0;
      this.nextWave();
    }

    const wave = this.stage.waves[this.waveIndex];
    if (!wave) {
      this.phase = 'done';
      return false;
    }

    this.waveTime += dt;

    // 1. 按延迟生成敌人
    while (
      this.spawnCursor < wave.spawns.length &&
      wave.spawns[this.spawnCursor]!.delay <= this.waveTime
    ) {
      const s = wave.spawns[this.spawnCursor]!;
      this.hooks.spawn(s.typeId, s.x, s.y);
      this.spawnCursor++;
      this.spawnedThisWave++;
    }

    // 2. 判断本波是否结束
    const defeated = this.allDefeated;
    const limit = wave.clearOn === 'all_dead' ? wave.duration * 2 : wave.duration;
    if (!defeated && this.waveTime + 1e-9 < limit) return false;
    this.waveTimedOut = !defeated;
    if (this.waveIndex + 1 < this.stage.waves.length && this.waveIndex !== this.pauseAfterWave) {
      this.gapLeft = this.gapSeconds;
    }
    if (!this.betweenWaves) this.nextWave();
    return true;
  }

  private nextWave(): void {
    if (!this.stage) return;
    this.waveIndex++;
    this.waveTime = 0;
    this.spawnCursor = 0;
    this.spawnedThisWave = 0;

    if (this.waveIndex >= this.stage.waves.length) {
      this.phase = 'done';
    } else if (this.pauseAfterWave >= 0
      && this.waveIndex === this.pauseAfterWave + 1) {
      // 到了中间暂停点：停在 idle，等外部 resume
      this.pausedMidway = true;
      this.phase = 'idle';
    }
  }

  /** 本波已生成敌人数 */
  get waveSpawnedCount(): number {
    return this.spawnedThisWave;
  }

  /**
   * 调试用：直接跳到第 N 波（0 起），不经过前面那些波。
   *
   * 为什么不用 step(超大 dt) 循环推进：
   *   step 的职责是"推进一帧"，用它来跳波是在借副作用。
   *   实测跳到最后一波时会被推过头 —— 波次直接变成 done，
   *   调用方拿到的是一个已经结束的关卡，而不是等待开打的 BOSS 波。
   *
   * 直接改索引没有歧义：波次内容、生成游标、计时全部归零，
   * 下一次 step 就是这一波的第一帧。
   */
  debugSetWave(index: number): boolean {
    if (this.phase !== 'running' || !this.stage) return false;

    const total = this.stage.waves.length;
    if (total === 0) return false;

    this.gapLeft = 0;
    this.waveIndex = Math.max(0, Math.min(index, total - 1));
    this.waveTime = 0;
    this.spawnCursor = 0;
    this.spawnedThisWave = 0;
    this.waveTimedOut = false;
    this.pausedMidway = false;
    return true;
  }
}
