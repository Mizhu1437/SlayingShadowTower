/**
 * 暂停界面。
 *
 * 排版参考东方同人作品的暂停菜单：战斗画面压暗模糊，
 * 左上角一块扇形标题牌，下面是垂直的黑色横带菜单。
 *
 * 交互纯键盘：↑↓ 选择，Z 确定，X / Esc 返回游戏。
 */

import { menuCursor, type MenuItem } from './menuCursor';

export type PauseAction =
  | 'resume'
  | 'restart'
  | 'title';

export class PauseUI {
  private root: HTMLElement;
  private opened = false;

  constructor(
    host: HTMLElement,
    private readonly onAction: (a: PauseAction) => void,
  ) {
    this.root = document.createElement('div');
    this.root.id = 'pause-screen';
    this.root.className = 'hidden';
    this.root.innerHTML = `
      <div class="p-blur"></div>
      <div class="p-panel">
        <div class="p-fan"><span>游戏暂停</span></div>
        <div class="p-menu" id="p-menu"></div>
        <div class="p-help">C 切牌　Z 出牌　X 符卡　M 音效<br>Tab 卡组　Q / E 弃牌堆与抽牌堆<br><span id="p-seed"></span></div>
      </div>
    `;
    host.appendChild(this.root);

    const menu: Array<[string, PauseAction]> = [
      ['继续游戏', 'resume'],
      ['重新开始', 'restart'],
      ['返回标题', 'title'],

    ];

    const box = this.root.querySelector('#p-menu')!;
    const items: MenuItem[] = [];

    for (const [label, action] of menu) {
      const row = document.createElement('div');
      row.className = 'p-row';
      row.innerHTML = `<span class="p-mark">▶</span><span>${label}</span>`;
      box.appendChild(row);
      items.push({
        el: row,
        onConfirm: () => this.onAction(action),
      });
    }

    this.items = items;
  }

  private items: MenuItem[] = [];

  get isOpen(): boolean {
    return this.opened;
  }

  open(seed: number): void {
    this.root.querySelector('#p-seed')!.textContent = `种子  ${seed}　·　重新开始沿用本局种子`;
    if (this.opened) return;
    this.opened = true;
    this.root.classList.remove('hidden');
    menuCursor.bind(this.items, {
      onCancel: () => this.onAction('resume'),
    });
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.root.classList.add('hidden');
    menuCursor.unbind();
  }
}
