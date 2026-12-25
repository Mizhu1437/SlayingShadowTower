import { World } from '../core/world';
import { formatDuration } from '../core/runStats';
import { CHAPTERS } from '../render/chapter';
import { sfx } from './audio';

const names = { normal: '普通波', elite: '精英波', midboss: '道中 BOSS', boss: '关底 BOSS', shop: '塔中小市' };
const numerals = '一二三四';
const marks = {
  midboss: '<path d="M12 2 21 12 12 22 3 12Z M7 12h10 M12 7v10"/>',
  boss: '<path d="M3 7 8 12 12 3 16 12 21 7 19 18H5Z M6 21H18"/>',
  shop: '<path d="M3 10 6 4H18L21 10Q18 14 15 10Q12 14 9 10Q6 14 3 10 M5 12V20H19V12 M10 20V15H14V20"/>',
};

export function showRoute(route: World['route']) {
  document.getElementById('wave-marks')!.innerHTML = route.map((kind, i) => {
    if (kind === 'normal' || kind === 'elite') return '';
    const label = `${i+1} · ${names[kind]}`;
    return `<svg role="img" aria-label="${label}" style="left:${(i+1)*100/route.length}%"
      viewBox="0 0 24 24"><title>${label}</title>${marks[kind]}</svg>`;
  }).join('');
}

type Phase = 'chapter' | 'wave' | 'battle' | 'clear' | 'summary' | 'market';
/** 只推进演出时钟。幕题与结算独占画面，波次题字与战斗同步。 */
export class StageFlow {
  private root = document.createElement('div');
  private phase: Phase = 'battle';
  private time = 0;
  private route?: World['route'];
  private wave = -1;
  private waveStart = 0;
  private start = { score: 0, graze: 0, elapsed: 0 };
  private next?: () => void;

  constructor(private world: World) {
    this.root.id = 'interlude';
    document.body.append(this.root);
  }
  get inClear() { return this.phase === 'clear' || this.phase === 'summary'; }
  get trading() { return this.phase === 'market'; }
  get interactive() {
    return (this.phase === 'battle' || this.phase === 'wave') && this.world.phase === 'playing'
      && this.route === this.world.route;
  }
  get drift() {
    if (this.phase === 'market') return 0;
    return this.phase === 'wave' && this.world.phase === 'shop' ? (1 - Math.min(1, this.time)) ** 2 : 1;
  }
  private set(phase: Phase, html = '') {
    this.root.style.removeProperty('--wave-time');
    this.phase = phase;
    this.time = 0;
    this.root.className = phase;
    this.root.dataset.stage = String(this.world.currentAct + 1);
    this.root.innerHTML = html;
    this.root.hidden = !html;
  }
  begin() {
    const w = this.world, ch = CHAPTERS[w.currentAct]!;
    this.wave = -1;
    this.route = w.route;
    this.start = { score: w.score, graze: w.graze, elapsed: w.elapsedSeconds };
    this.next = undefined;
    this.set('chapter', `<div class="act-title"><span>第${numerals[w.currentAct]}幕　·　${ch.place}</span>
      <h1>${ch.name}</h1><em>${ch.en}</em></div>`);
    sfx.arrival();
  }
  private announce() {
    const w = this.world;
    this.route = w.route;
    this.wave = w.routeWave;
    this.waveStart = w.elapsedSeconds;
    const kind = w.route[this.wave - 1]!;
    this.set('wave', `<div class="wave-title">
      <span>第${numerals[w.currentAct]}幕　·　${CHAPTERS[w.currentAct]!.name}</span>
      <i>WAVE　${String(this.wave).padStart(2,'0')}</i>
      <b>${names[kind]}</b></div>
      ${kind === 'shop' ? '<img class="merchant-arrival" src="./art/enemy/enemy_chiyi.png" alt="商人登场">' : ''}`);
    sfx.arrival(kind === 'midboss' || kind === 'boss');
  }
  finish(next: () => void) {
    this.next = next;
    this.set('clear', '<div class="clear-type">Stage Clear</div>');
    sfx.clear();
  }
  advance() {
    if (this.phase !== 'summary' || !this.next) return;
    const go = this.next;
    this.next = undefined;
    this.set('battle');
    sfx.confirm();
    go();
  }
  tick(dt: number) {
    const w = this.world;
    this.time += Math.min(.5, dt);
    if (this.phase === 'summary') return;
    if (this.phase === 'clear') {
      if (this.time < 1.65) return;
      const ch = CHAPTERS[w.currentAct]!;
      this.set('summary', `<div class="act-title">
        <span>第${numerals[w.currentAct]}幕　·　${ch.name}</span>
        <h1>本幕结算</h1><section>
          <div>得分<b>${(w.score-this.start.score).toLocaleString('en-US')}</b></div>
          <div>擦弹<b>${w.graze-this.start.graze}</b></div>
          <div>用时<b>${formatDuration(w.elapsedSeconds-this.start.elapsed)}</b></div>
        </section><small>其中擦弹得分　${((w.graze - this.start.graze) * World.GRAZE_POINTS).toLocaleString('en-US')}</small>
        <p><kbd>Z</kbd>　${w.phase === 'cleared' ? '查看总成绩' : '进入下一幕'}</p></div>`);
      return;
    }
    if (w.phase !== 'playing' && w.phase !== 'shop') return;
    if (this.phase === 'chapter' && this.route === w.route && this.time < 2.1) return;
    if (this.route !== w.route || this.wave !== w.routeWave) this.announce();
    const market = w.phase === 'shop';
    if (this.phase !== 'wave') return;
    if (market) {
      if (this.time >= 1.65) this.set('market');
      return;
    }
    // 用战斗时钟驱动题字，暂停或帧率降低时仍与敌人的进场同步。
    const elapsed = w.elapsedSeconds - this.waveStart;
    if (elapsed >= 1) this.set('battle');
    else this.root.style.setProperty('--wave-time', `-${elapsed}s`);
  }
}
