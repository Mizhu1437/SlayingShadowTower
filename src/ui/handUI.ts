import { keyLabel } from './preferences';
import { cardText } from './currency';
import { cardArt } from './cardArt';
/**
 * 手牌 UI（DOM 实现）。
 *
 * 为什么不画在 canvas 里：
 *   手牌需要文字、描边、选中态、悬停——用 DOM 做又快又清晰，
 *   而且不占用 PixiJS 的绘制预算。
 *
 * 位置：屏幕底部，紧贴场地边缘下方，绝不遮挡弹幕区。
 */

import type { World } from '../core/world';
import { resolveEffects } from '../core/cards/effects';

export class HandUI {
  private readonly root: HTMLElement;
  private readonly cardEls: HTMLElement[] = [];
  /** 牌扇右侧的手牌数与上限 */
  private readonly countEl: HTMLElement;
  private lastCountSig = '';

  /** 缓存上一次渲染的状态，避免每帧重建 DOM */
  private lastSig = '';
  private lastSelected = -1;

  constructor(private readonly host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hand-root';

    this.countEl = host.querySelector('#hand-size')!;
    host.appendChild(this.root);
  }

  reset(): void {
    this.root.replaceChildren();
    this.cardEls.length = 0;
    this.lastSig = '';
    this.lastSelected = -1;
    this.previewSig = '';
  }

  /** 先摘出打出的那一张。连续两张同名卡也能保留正确的动画位置。 */
  play(index: number): void {
    const [el] = this.cardEls.splice(index, 1);
    if (!el) return;
    this.lastSig = '';
    el.classList.remove('selected');
    el.classList.add('leaving');
    const anim = el.animate([
      { opacity: 1 }, { opacity: 0, translate: '0 32%', scale: '.72', filter: 'brightness(2)' },
    ], { duration: 180, easing: 'ease-out', fill: 'forwards' });
    anim.onfinish = () => el.remove();
  }

  deny(): void {
    this.cardEls[this.lastSelected]?.animate([
      { translate: '0' }, { translate: '-5px' }, { translate: '4px' }, { translate: '0' },
    ], { duration: 180 });
  }

  private previewSig = '';
  private readonly detail = document.getElementById('card-detail')!;

  render(world: World): void {
    const deck = world.deck;
    const hand = deck.pile.hand;

    // 手牌变化签名：只含 id 序列
    const sig = hand.map((c) => c.id).join(',') + '/' + world.cardPower.energyDiscount;
    const key = [sig, deck.selected, world.player.lives, world.cardPower.damageMul,
      deck.energy.value, world.character.id].join('|');
    if (this.previewSig !== key) {
      this.previewSig = key;
      const card = deck.selectedCard;
      const ops = resolveEffects(card?.effects ?? [], world.player.lives, 1);
      const damage = ops.find(op => 'damage' in op || op.op === 'damage_all');
      let line = '';
      if (damage && ('damage' in damage || damage.op === 'damage_all')) {
        const base = 'damage' in damage ? damage.damage : damage.value;
        const actual = resolveEffects([damage], world.player.lives, world.cardPower.damageMul)[0]!;
        const value = 'damage' in actual ? actual.damage : actual.op === 'damage_all' ? actual.value : base;
        line = `<div class="equation">${'damage' in damage ? '单发' : '每个目标'}　${base} × ${Number(world.cardPower.damageMul.toFixed(4))} = <b>${value}</b></div>`;
      }
      const cost = world.cardCost(card?.energy ?? 0);
      this.detail.innerHTML = card
        ? `<small>消耗 ${cost} 点灵力</small><h3>${escapeHtml(card.name)}</h3>
           <p>${cardText(card.text)}</p>${line}
           <div class="key-hint"><kbd>${keyLabel("c")}</kbd>切牌　${deck.energy.canPay(cost) ? `<kbd>${keyLabel("z")}</kbd>出牌` : '灵力不足'}</div>`
        : `<small>等待抽牌</small><p><kbd>${keyLabel("x")}</kbd>符卡</p>`;
    }

    if (sig !== this.lastSig) {
      this.syncCards(hand.map(c => ({ ...c, energy: world.cardCost(c.energy ?? 0) })));
      this.lastSig = sig;
      this.lastSelected = -1;
    }

    if (deck.selected !== this.lastSelected) {
      this.cardEls.forEach((el, i) => {
        const offset = i - (hand.length - 1) / 2;
        const selected = i === deck.selected;
        const side = Math.sign(i - deck.selected);
        el.classList.toggle('selected', selected);
        el.style.setProperty('--offset', String(offset * .75 + side * .28));
        el.style.setProperty('--angle', `${offset * 6.5}deg`);
        el.style.setProperty('--dip', `${offset ** 2 * 1.6}%`);
        el.style.zIndex = String(selected ? 10 : i + 1);
      });
      this.lastSelected = deck.selected;
    }

    // 手牌数 / 上限
    const cnt = `${deck.pile.handSize} / ${deck.pile.cfg.upper}`;
    if (cnt !== this.lastCountSig) {
      this.lastCountSig = cnt;
      // 相邻牌横向错开0.75张，留出边牌散开、旋转和描边的宽度。
      const span = Math.max(0, hand.length - 1) * .375 + (hand.length > 1 ? 1.06 : .74);
      this.host.style.setProperty('--fan-span', String(span));
      document.getElementById('bottom-left')!.style.setProperty('--fan-span', String(span));
      this.countEl.textContent = `手牌 ${cnt}`;
    }
  }

  private syncCards(hand: { id: string; name: string; type: string; energy?: number; text?: string }[]): void {
    const pool = this.cardEls.splice(0);
    for (const c of hand) {
      const idx = pool.findIndex(el => el.dataset.id === c.id);
      if (idx >= 0) {
        const [el] = pool.splice(idx, 1);
        el.querySelector('.card-cost')!.textContent = String(c.energy ?? 0);
        this.cardEls.push(el);
        continue;
      }
      const el = document.createElement('div');
      el.className = 'card';
      el.dataset.id = c.id;
      if (c.type === 'passive') el.classList.add('passive');

      const cost = c.type === 'active' ? (c.energy ?? 0) : -1;

      const artSrc = cardArt(c.id);
      // 扇面宽度有限，长名只展示主标题，左栏保留完整名称与效果。
      const shortName = c.name.split(' ')[0].replace(/「([^」]+)$/, '「$1」');

      el.innerHTML = `
        <div class="card-art">
          <img src="${artSrc}" alt="" loading="lazy"
               onerror="this.style.display='none'" />
          <div class="card-cost">${cost >= 0 ? cost : '被'}</div>
        </div>
        <div class="card-name">${escapeHtml(shortName)}</div>
        <div class="card-text">${cardText(c.text)}</div>
      `;

      this.root.appendChild(el);
      this.cardEls.push(el);
    }
    for (const el of pool) el.remove();
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
