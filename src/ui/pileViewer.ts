import { pileIcon } from './pileIcon';
import { keyLabel } from './preferences';
import { cardArt } from './cardArt';
import { cardText } from './currency';
/** Q查看弃牌堆，E查看抽牌堆。再次按相同的键收起，战斗继续。 */
import type { Pile } from '../core/cards/pile';
import type { CardDef } from '../core/cards/def';

type Tab = 'draw' | 'discard' | 'all';

const TAB_LABEL: Record<Tab, string> = {
  draw: '抽牌堆',
  discard: '弃牌堆',
  all: '卡组',
};

export class PileViewer {
  private root: HTMLElement;
  private listEl: HTMLElement;
  private titleEl: HTMLElement;
  private icons: Record<Tab, HTMLElement>;

  private open = false;
  private tab: Tab = 'draw';
  /** 打开时的数据快照，避免边看边变 */
  private snapshot: CardDef[] = [];
  private counts = { draw: -1, discard: -1, all: -1 };
  /** 上次同步的牌堆 */
  private pileRef: Pile | null = null;
  /** 上次渲染的内容签名，用于判断是否需要重建 */
  private lastSig = '';

  /** 按标签取牌堆内容 */
  private readCards(pile: Pile, tab: Tab): CardDef[] {
    if (tab === 'draw') return [...pile.drawCards];
    if (tab === 'discard') return [...pile.discardCards];
    return [...pile.allCards()];
  }

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'pile-viewer';
    this.root.className = 'pile-viewer hidden';
    this.root.innerHTML = `
      <div class="pv-head">
        <span class="pv-title" id="pv-title">抽牌堆</span>
        <span class="pv-close"></span>
      </div>
      <div class="pv-list" id="pv-list"></div>
    `;
    host.appendChild(this.root);

    this.listEl = this.root.querySelector('#pv-list')!;
    this.titleEl = this.root.querySelector('#pv-title')!;

    // 战场两侧的快捷键提示
    const bar = document.createElement('div');
    bar.id = 'pile-bar';
    const makeIcon = (tab: Tab) => {
      const icon = document.createElement('span');
      icon.className = 'pv-btn';
      icon.dataset.tab = tab;
      if (tab === 'all') icon.id = 'deck-btn';
      icon.title = TAB_LABEL[tab];
      icon.setAttribute('role', 'group');
      icon.setAttribute('aria-label', TAB_LABEL[tab]);
      icon.innerHTML = `${pileIcon(tab)}<kbd></kbd><b id="pv-count-${tab}">0</b>`;
      bar.appendChild(icon);
      return icon;
    };
    this.icons = { discard: makeIcon('discard'), draw: makeIcon('draw'), all: makeIcon('all') };
    host.appendChild(bar);
  }

  /**
   * 每帧调用：只更新图标上的数字，不重建面板。
   *
   * 但面板打开时，牌堆内容会变（抽牌、弃牌、洗回），
   * 必须跟着刷新 —— 否则玩家看到的是打开那一刻的旧快照。
   * 用签名判断内容是否真的变了，避免无谓重建。
   */
  syncCounts(pile: Pile): void {
    this.pileRef = pile;

    // 面板打开时同步内容
    if (this.open) {
      const cards = this.readCards(pile, this.tab);
      const sig = cards.map((c) => c.id).join(',');
      if (sig !== this.lastSig) {
        this.lastSig = sig;
        this.snapshot = cards;
        this.titleEl.textContent = `${TAB_LABEL[this.tab]}（${cards.length} 张）`;
        this.renderList();
      }
    }

    this.syncCount('draw', pile.drawCount);
    this.syncCount('discard', pile.discardCount);
    this.syncCount('all', pile.totalCards);
  }

  private syncCount(tab: Tab, value: number) {
    if (this.counts[tab] === value) return;
    const count = this.icons[tab].querySelector('b')!;
    count.textContent = String(value);
    if (this.counts[tab] >= 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      count.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], 170);
    }
    this.counts[tab] = value;
  }

  get isOpen(): boolean {
    return this.open;
  }

  /**
   * 打开面板并展示指定标签。
   * @param pile 牌堆（用于取数据快照）
   */
  show(tab: Tab, pile?: Pile): void {
    this.open = true;
    this.tab = tab;
    const key = keyLabel(tab === 'draw' ? 'e' : tab === 'discard' ? 'q' : 'tab');
    this.root.querySelector('.pv-close')!.textContent = key + ' 收起';

    const src = pile ?? this.pileRef;
    if (src) {
      this.snapshot = this.readCards(src, tab);
    } else {
      this.snapshot = [];
    }
    // 记录签名，避免下一帧 syncCounts 重复重建
    this.lastSig = this.snapshot.map((c) => c.id).join(',');

    this.titleEl.textContent = `${TAB_LABEL[tab]}（${this.snapshot.length} 张）`;
    this.root.classList.remove('hidden');

    this.renderList();
    this.syncActiveButton();
    this.root.dataset.anchor = tab === 'draw' ? 'right' : 'left';
  }

  hide(): void {
    this.open = false;
    this.root.classList.add('hidden');
    this.syncActiveButton();
  }

  toggle(tab: Tab, pile: Pile): void {
    if (this.open && this.tab === tab) this.hide();
    else this.show(tab, pile);
  }

  private syncActiveButton(): void {
    for (const tab of ['draw', 'discard'] as const) {
      this.icons[tab].classList.toggle('active', this.open && this.tab === tab);
    }
  }

  /** 构建卡牌列表（只在打开/切换标签时调用一次） */
  private renderList(): void {
    this.listEl.innerHTML = '';

    if (this.snapshot.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pv-empty';
      empty.textContent = '（空）';
      this.listEl.appendChild(empty);
      return;
    }

    // 同名卡合并显示，避免一长串重复
    const grouped = new Map<string, { card: CardDef; n: number }>();
    for (const c of this.snapshot) {
      const cur = grouped.get(c.id);
      if (cur) cur.n++;
      else grouped.set(c.id, { card: c, n: 1 });
    }

    for (const { card, n } of grouped.values()) {
      const el = document.createElement('div');
      el.className = `pv-card ${card.type}`;
      el.innerHTML = `
        <img class="pile-art" src="${cardArt(card.id)}" alt="">
        <span class="pv-name">${card.name}${n > 1 ? ` ×${n}` : ''}</span>
        <span class="pv-cost">${card.energy != null ? `灵力 ${card.energy}` : '被动'}</span>
        <span class="pv-desc">${cardText(card.text)}</span>
      `;
      this.listEl.appendChild(el);
    }
  }
}
