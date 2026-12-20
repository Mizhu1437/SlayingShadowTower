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
  /** 手牌 N / 上限，贴在手牌区上方 */
  private readonly countEl: HTMLElement;
  private lastCountSig = '';

  /** 缓存上一次渲染的状态，避免每帧重建 DOM */
  private lastSig = '';
  private lastSelected = -1;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hand-root';

    // 能量与符卡已移到左下角（灵力 / 符卡图标排），
    // 手牌区不再重复显示能量条。

    // 手牌数量 / 上限，贴在手牌区正上方
    this.countEl = document.createElement('div');
    this.countEl.className = 'hand-count';
    host.appendChild(this.countEl);

    host.appendChild(this.root);

  }

  /** 每帧调用；内部会判断是否需要重建 DOM */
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
        ? `<small>当前选牌　/　${cost} 灵力</small><h3>${escapeHtml(card.name)}</h3>
           <p>${escapeHtml(card.text ?? '')}</p>${line}
           <div class="key-hint">C 切牌　 Z ${deck.energy.canPay(cost) ? '出牌' : '灵力不足'}</div>`
        : '<small>等待抽牌</small><p>移动躲避弹幕，X 可释放符卡。</p>';
    }

    // 重建 DOM 时，选中态会随之丢失，所以必须把 lastSelected 一起失效，
    // 否则下一次循环会误判"选中没变"而不重新上色。
    if (sig !== this.lastSig) {
      this.rebuild(hand.map(c => ({ ...c, energy: world.cardCost(c.energy ?? 0) })));
      this.lastSig = sig;
      this.lastSelected = -1;   // ← 关键：强制下一段重新应用选中态
    }

    // 应用选中态（重建后必然执行一次）
    if (deck.selected !== this.lastSelected) {
      for (let i = 0; i < this.cardEls.length; i++) {
        this.cardEls[i]!.classList.toggle('selected', i === deck.selected);
      }
      this.lastSelected = deck.selected;
    }

    // 手牌数 / 上限
    const cnt = `${deck.pile.handSize} / ${deck.pile.cfg.upper}`;
    if (cnt !== this.lastCountSig) {
      this.lastCountSig = cnt;
      this.countEl.textContent = `手牌 ${cnt}`;
    }
    // 能量与牌堆信息现在分别由「灵力」行与两个牌堆按钮承担，
    // 手牌区下方那行旧提示已删除，避免与它们重复。
  }

  private rebuild(hand: { id: string; name: string; type: string; energy?: number; text?: string }[]): void {
    this.root.innerHTML = '';
    this.cardEls.length = 0;

    for (let i = 0; i < hand.length; i++) {
      const c = hand[i]!;
      const el = document.createElement('div');
      el.className = 'card';
      el.dataset.id = c.id;
      if (c.type === 'passive') el.classList.add('passive');

      const cost = c.type === 'active' ? (c.energy ?? 0) : -1;

      const artSrc = cardArt(c.id);

      el.innerHTML = `
        <div class="card-art">
          <img src="${artSrc}" alt="" loading="lazy"
               onerror="this.style.display='none'" />
          <div class="card-cost">${cost >= 0 ? cost : '被'}</div>
        </div>
        <div class="card-name">${escapeHtml(c.name)}</div>
        <div class="card-text">${escapeHtml(c.text ?? '')}</div>
      `;

      this.root.appendChild(el);
      this.cardEls.push(el);
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
