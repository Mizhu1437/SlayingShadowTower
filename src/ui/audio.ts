/**
 * 音效。
 *
 * 全部用 Web Audio 实时合成，不依赖任何音频文件 ——
 * 这样不用为每个事件准备素材，也不会增加加载体积。
 *
 * 浏览器要求音频上下文必须由用户手势启动，
 * 所以第一次按键/点击时才真正创建（见 unlock()）。
 */

type Wave = OscillatorType;

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

  /** 必须由真实用户手势调用一次 */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;

      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;   // 总体音量压得比较低，避免刺耳
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(v: boolean): void {
    this.muted = v;
    if (this.master) this.master.gain.value = v ? 0 : 0.22;
  }

  /**
   * 一个音。
   *
   * @param freq    起始频率
   * @param dur     时长（秒）
   * @param wave    波形
   * @param toFreq  结束频率（做滑音，省略则保持）
   * @param vol     音量
   */
  private tone(
    freq: number,
    dur: number,
    wave: Wave = 'sine',
    toFreq?: number,
    vol = 1,
  ): void {
    if (!this.ctx || !this.master || this.muted) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    if (toFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, toFreq), now + dur);
    }

    // 快起慢落，避免爆音
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /** 光标移动：极短的一下，只是"触到了"的反馈 */
  move(): void {
    this.tone(1180, 0.05, 'square', 1420, 0.16);
  }

  /** 确定：上行的两声，明确"进去了" */
  confirm(): void {
    this.tone(760, 0.07, 'triangle', 900, 0.4);
    window.setTimeout(() => this.tone(1140, 0.11, 'triangle', 1200, 0.33), 55);
  }

  /** 取消：下行的两声 */
  cancel(): void {
    this.tone(680, 0.07, 'triangle', 560, 0.32);
    window.setTimeout(() => this.tone(430, 0.12, 'triangle', 360, 0.28), 50);
  }

  /** 打出卡牌：偏低的一声闷响 + 一点砂砾感 */
  card(): void {
    this.tone(330, 0.12, 'triangle', 220, 0.42);
    this.tone(1600, 0.05, 'square', 900, 0.10);
  }

  /** 释放符卡：低频铺底 + 高频扫上去，要有"清屏"的分量 */
  spell(): void {
    this.tone(90, 0.55, 'sine', 55, 0.55);
    this.tone(520, 0.42, 'sawtooth', 1500, 0.22);
    window.setTimeout(() => this.tone(1500, 0.3, 'triangle', 700, 0.18), 90);
  }

  /** 子弹发射：很轻的一下，密集时会连成沙沙声，所以音量压到最低 */
  shot(): void {
    this.tone(1800, 0.035, 'square', 2400, 0.07);
  }

  /** 敌人被击破 */
  kill(): void {
    this.tone(520, 0.16, 'sawtooth', 130, 0.24);
  }
}

export const sfx = new Sfx();
