import { prefs, savePrefs } from './preferences';
import { Rng } from '../core/rng';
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
  private get muted() { return prefs.muted; }
  private music: GainNode | null = null;
  private nextBeat = 0;
  private beat = 0;
  private silent = false;

  constructor() {
    window.addEventListener('tower-options', () => this.mix());
    document.addEventListener('visibilitychange', () => this.mix());
  }

  private mix() {
    if (!this.ctx || !this.master || !this.music) return;
    const off = document.hidden || this.silent;
    this.master.gain.setTargetAtTime(off || prefs.muted ? 0 : .003 * prefs.sound, this.ctx.currentTime, .025);
    this.music.gain.setTargetAtTime(off ? 0 : .0019 * prefs.music, this.ctx.currentTime, .08);
  }
  silence(value: boolean) { this.silent = value; this.mix(); }

  // 以音频时钟提前排好下一拍，避免浏览器渲染卡顿拉长音符。
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.music || document.hidden || this.silent || !prefs.music) return;
    const motif = [0, 7, 14, 19, 16, 14, 7, 9, 0, 7, 12, 16, 14, 9, 7, 2];
    const roots = [0, -3, -5, -7, 0, -3, -8, -7];
    this.nextBeat = Math.max(this.nextBeat, ctx.currentTime + .02);
    while (this.nextBeat < ctx.currentTime + .46) {
      const b = this.beat++;
      const root = roots[Math.floor(b / 8) % roots.length]!;
      const bell = (pitch: number, strength: number, dur: number) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        const at = this.nextBeat;
        osc.frequency.value = 146.83 * 2 ** (pitch / 12);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(strength, at + .027);
        gain.gain.exponentialRampToValueAtTime(.0001, at + dur);
        osc.connect(gain).connect(this.music!);
        osc.start(at); osc.stop(at + dur);
      };
      if (b % 8 === 0) { bell(root - 12, .48, 4); bell(root + 7, .21, 3.7); }
      if (b % 8 !== 7) bell(root + motif[b % 16]! + 12, b % 2 ? .15 : .33, 1.75);
      this.nextBeat += .36;
    }
  }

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
      this.music = this.ctx.createGain();
      this.music.gain.value = this.master.gain.value = 0;
      this.music.connect(this.ctx.destination);
      this.mix();
      this.schedule();
      window.setInterval(() => this.schedule(), 175);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(v: boolean): void {
    prefs.muted = v;
    savePrefs();
  }
  private lastGraze = -1;
  graze() {
    if (!this.ctx || this.ctx.currentTime - this.lastGraze < .075) return;
    this.lastGraze = this.ctx.currentTime;
    this.rustle(7100, .09, .32);
    this.tone(1900, .08, 'sine', 2750, .08);
  }
  arrival(boss = false) {
    this.tone(boss ? 110 : 440, .5, 'triangle', undefined, .18);
    this.tone(boss ? 165 : 660, .55, 'sine', undefined, .15, .095);
  }
  clear() {
    [440, 660, 880, 988, 1320].forEach((hz,i) => this.tone(hz, 1, 'sine', undefined, .24, i*.12));
  }
  recover() { this.tone(680, .27, 'sine', 1020, .13); }

  private tone(
    freq: number,
    dur: number,
    wave: Wave = 'sine',
    toFreq?: number,
    vol = 1,
    delay = 0,
  ): void {
    if (!this.ctx || !this.master || this.muted) return;

    const now = this.ctx.currentTime + delay;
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

  toggleMute(): void {
    this.setMuted(!this.muted);
    this.move();
  }
  private noise?: AudioBuffer;
  private rustle(hz: number, length: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      const rng = new Rng(73);
      for (let i = 0; i < data.length; i++) data[i] = rng.next() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    filter.frequency.setValueAtTime(hz, t);
    filter.frequency.exponentialRampToValueAtTime(hz * 0.28, t + length);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + length);
  }

  move(): void { this.rustle(4700, 0.08, 0.32); }
  turnPage(): void {
    this.rustle(3800, .105, .44);
    this.tone(622, .07, 'sine', 740, .10);
  }
  draw(): void {
    this.rustle(3200, .19, .46);
    this.tone(740, .24, 'sine', undefined, .13);
    this.tone(1109, .28, 'sine', undefined, .08, .065);
  }
  overload(): void {
    this.rustle(1600, .31, .64);
    this.tone(311, .24, 'triangle', 247, .28);
    this.tone(185, .35, 'sine', 123, .27, .095);
  }
  confirm(): void { this.tone(820, 0.10, 'sine', 420, 0.35); }
  cancel(): void { this.rustle(1200, 0.16, 0.6); }
  denied(): void { this.tone(155, 0.12, 'triangle', 75, 0.5); }
  card(): void { this.rustle(5800, 0.23, 0.95); this.tone(300, 0.12, 'triangle', 120, 0.42); }
  spell(): void { this.rustle(2900, 0.65, 1.05); this.tone(160, 0.48, 'sine', 45, 0.66); }
  kill(): void { this.rustle(1700, 0.16, 0.74); }
  hit(): void { this.rustle(800, 0.36, 1.2); this.tone(235, 0.22, 'triangle', 52, 0.6); }
  purchase(): void { this.tone(2300, 0.18, 'sine', 1800, 0.23); }
  warning(): void { this.tone(880, 0.09, 'triangle', 760, 0.22); }

  private lastPickup = -Infinity;
  pickup(): void {
    if (!this.ctx || this.ctx.currentTime - this.lastPickup < 0.09) return;
    this.lastPickup = this.ctx.currentTime;
    this.tone(1640, 0.075, 'sine', 2150, 0.11);
  }
}

export const sfx = new Sfx();
