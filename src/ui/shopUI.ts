import { cardArt } from './cardArt';
/**
 * 商店界面（DOM）。
 *
 * 为什么用 DOM 而不是画在 canvas 上：
 *   商店是"停下来做选择"的界面，不需要每帧重绘，
 *   用 DOM 能直接拿到浏览器的排版、滚动与可访问性支持，
 *   也不必占用 PixiJS 的绘制预算。
 */

import type { Shop, ShopItem } from '../core/shop/shop';
import type { CardDef } from '../core/cards/def';
import { menuCursor, type MenuItem } from './menuCursor';

/** 商店界面需要的回调 */
export interface ShopUICallbacks {
  /** 购买第 index 件商品 */
  onBuy: (index: number) => void;
  /** 玩家完成了删卡选牌 */
  onRemoveCard: (cardId: string) => void;
  /** 离开商店 */
  onLeave: () => void;
}

export class ShopUI {
  private root: HTMLElement;
  private listEl: HTMLElement;
  private coinEl: HTMLElement;
  private hintEl: HTMLElement;
  private removePanel: HTMLElement;
  private removeListEl: HTMLElement;

  private visible = false;
  /** 上一次渲染的签名，避免每帧重建 DOM */
  private lastSig = '';

  constructor(host: HTMLElement, private readonly cb: ShopUICallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'shop-overlay';
    this.root.className = 'shop-overlay hidden';

    this.root.innerHTML = `
      <div class="shop-panel">
        <div class="shop-head">
          <span class="shop-title">蜃景交易</span>
          <span class="shop-coins">蜃銭 <b id="shop-coins">0</b></span>
        </div>
        <div class="shop-hint" id="shop-hint"></div>
        <div class="shop-list" id="shop-list"></div>
        <div class="shop-remove hidden" id="shop-remove">
          <div class="shop-remove-title">选择一张要焚去的符</div>
          <div class="shop-remove-list" id="shop-remove-list"></div>
        </div>
        <div class="shop-foot">
          <span>方向键 选购　 Z / Enter 确认　 X 离开</span>
        </div>
      </div>
    `;

    host.appendChild(this.root);

    this.listEl = this.root.querySelector('#shop-list')!;
    this.coinEl = this.root.querySelector('#shop-coins')!;
    this.hintEl = this.root.querySelector('#shop-hint')!;
    this.removePanel = this.root.querySelector('#shop-remove')!;
    this.removeListEl = this.root.querySelector('#shop-remove-list')!;

    // 离开商店改由键盘游标的 X 处理（见 render 里的 onCancel）

  }

  get isVisible(): boolean {
    return this.visible;
  }

  /** 显示商店 */
  /**
   * 显示商店（每帧调用）。
   *
   * 注意：不能用 force=true 每次重建 DOM。
   * 鼠标点击需要按下与抬起落在同一个元素上，如果每帧都重建，
   * 元素会在两次事件之间被销毁（浏览器报 element was detached），
   * 表现为"按钮完全点不动"。
   *
   * 所以这里传入 force=false，由 render 内部按签名判断是否需要重绘。
   */
  show(shop: Shop, coins: number, allCards: CardDef[], pendingRemove: boolean): void {
    const firstShow = !this.visible;
    this.visible = true;
    this.root.classList.remove('hidden');
    // 首次打开必须强制绘制一次；之后交给签名判断
    this.render(shop, coins, allCards, pendingRemove, firstShow);
  }

  /** 隐藏商店 */
  clearHint(): void {
    this.hintEl.textContent = '';
    this.hintEl.classList.remove('warn');
  }

  hide(): void {
    if (this.visible) menuCursor.unbind();
    this.visible = false;
    this.root.classList.add('hidden');
    this.lastSig = '';
  }

  /** 每帧调用；内部判断是否需要重绘 */
  render(
    shop: Shop,
    coins: number,
    allCards: CardDef[],
    pendingRemove: boolean,
    force = false,
  ): void {
    if (!this.visible) return;

    // 签名：商品售出状态 + 钱 + 待选状态 + 卡组数量
    const sig = shop.state.items.map((i) => (i.sold ? '1' : '0')).join('')
      + `|${coins}|${pendingRemove ? 'R' : ''}|${allCards.length}`;

    if (!force && sig === this.lastSig) return;
    this.lastSig = sig;

    this.coinEl.textContent = String(coins);

    // 提示
    if (pendingRemove) {
      this.hintEl.textContent = '请从下方的牌组中选择一张移除';
      this.hintEl.classList.add('warn');
    } else {
      this.hintEl.textContent = '';
      this.hintEl.classList.remove('warn');
    }

    this.listEl.classList.toggle('hidden', pendingRemove);
    this.root.querySelector('.shop-foot')!.textContent = pendingRemove
      ? '方向键 选牌　 Z / Enter 确认焚符' : '方向键 选购　 Z / Enter 确认　 X 离开';
    // 商品列表
    this.listEl.innerHTML = '';
    for (const item of shop.state.items) {
      this.listEl.appendChild(this.buildItem(item, coins));
    }

    /*
     * 键盘焦点：商店是纯键盘操作，商品用 ↑↓ 选、Z 买、X 离开。
     *
     * 注意这里必须每次重绘后重新 bind —— render 会重建商品 DOM，
     * 旧的 MenuItem 指向的节点已经从文档里摘掉了，
     * 不重新绑会导致焦点高亮消失、Z 键没反应。
     */
    if (!pendingRemove) {
      const nodes = [...this.listEl.children] as HTMLElement[];
      const items: MenuItem[] = nodes.map((el, i) => ({
        el,
        onConfirm: () => {
          if (!el.classList.contains('sold')) this.cb.onBuy(i);
        },
      }));
      menuCursor.bind(items, {
        initial: force ? 0 : menuCursor.currentIndex,
        onCancel: () => this.cb.onLeave(),
      });
    }

    // 删卡面板
    if (pendingRemove) {
      this.removePanel.classList.remove('hidden');
      this.removeListEl.innerHTML = '';
      const counts = new Map<string, { card: CardDef; n: number }>();
      for (const c of allCards) {
        const cur = counts.get(c.id);
        if (cur) cur.n++;
        else counts.set(c.id, { card: c, n: 1 });
      }
      const removeItems: MenuItem[] = [];
      for (const { card, n } of counts.values()) {
        const btn = document.createElement('button');
        btn.className = `shop-remove-item ${card.type}`;
        btn.innerHTML = `
          <span class="sri-name">${card.name}${n > 1 ? ` ×${n}` : ''}</span>
          <span class="sri-cost">${card.energy != null ? `${card.energy} 费` : '被动'}</span>
        `;
        this.removeListEl.appendChild(btn);
        // 键盘游标：Z 确认删除这张
        removeItems.push({ el: btn, onConfirm: () => this.cb.onRemoveCard(card.id) });
      }
      menuCursor.bind(removeItems, { onCancel: () => {} });
    } else {
      this.removePanel.classList.add('hidden');
    }
  }

  private buildItem(item: ShopItem, coins: number): HTMLElement {
    const el = document.createElement('button');
    el.className = 'shop-item';
    if (item.sold) el.classList.add('sold');
    if (!item.sold && coins < item.price) el.classList.add('expensive');

    const kindLabel: Record<string, string> = {
      card: item.card?.type === 'passive' ? '被动符片' : '主动符',
      remove_card: '服务',
      heal_life: '服务',
      restore_spell: '服务',
    };

    // 卡牌要显示两个数字，含义完全不同，必须分清：
    //   耗能 —— 打出这张牌要花多少能量（卡牌属性）
    //   蜃銭 —— 买它要花多少钱（价格）
    // 早期只显示了价格，玩家看不出这张牌费不费能量。
    const energyBadge = item.card?.energy != null
      ? `<div class="si-energy">${item.card.energy} 费</div>`
      : '';

    el.innerHTML = `
      ${item.card ? `<img class="shop-art" src="${cardArt(item.card.id)}" alt="">` : ''}
      <div class="si-kind">${kindLabel[item.kind] ?? ''}</div>
      <div class="si-name">${item.name}</div>
      ${energyBadge}
      <div class="si-desc">${item.desc}</div>
      <div class="si-price">${item.sold ? '已售出' : `${item.price} 蜃銭`}</div>
    `;

    // 点击已移除 —— 购买改由键盘游标统一处理（见 render 末尾的 bind）
    if (item.sold) el.classList.add('sold');
    return el;
  }
}
