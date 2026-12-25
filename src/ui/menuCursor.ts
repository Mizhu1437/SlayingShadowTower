/**
 * 键盘焦点系统。
 *
 * 为什么需要统一的一个东西：
 *   改造前全项目有 17 处 addEventListener('click')，散在 6 个文件里。
 *   如果每个界面各自监听键盘，就会变成十几套方向键判断逻辑，
 *   将来改一次键位要改十几处，而且很容易漏掉某个界面导致"键盘失灵"。
 *
 * 这里的做法：全局只有一个游标。
 *   界面打开时 bind() 一组可选项，关闭时 unbind()。
 *   游标自己处理 ↑↓←→ / Z / X，界面只提供"有哪些项"和"确定时做什么"。
 *
 * 键位沿用东方正作的传统：
 *   ↑↓      移动
 *   ←→      横向切换（难度、机体配置）
 *   Z       确定
 *   X       取消 / 返回
 */

import { sfx } from './audio';

export interface MenuItem {
  /** 对应的 DOM 元素，游标会给它加/去 .focused */
  el: HTMLElement;
  /** 确认时执行 */
  onConfirm?: () => void;
  /** 左右切换时执行（可选）。只有支持横向切换的界面需要 */
  onAdjust?: (dir: -1 | 1) => void;
}

export interface BindOptions {
  /** 首项索引 */
  initial?: number;
  /** Esc 是否等同 X */
  cancelOnEsc?: boolean;
  /** 取消时的回调 */
  onCancel?: () => void;
  /** 选项变化时的回调（用于刷新详情面板） */
  onChange?: (index: number) => void;
}

export class MenuCursor {
  private items: MenuItem[] = [];
  private index = 0;
  private opts: BindOptions = {};
  private active = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    // 浏览器要求音频上下文由用户手势启动，第一次按键就是最好的时机
    sfx.unlock();
    if (!this.active || e.target instanceof HTMLInputElement) return;
    if (e.repeat && ['z', 'x', 'enter', 'escape'].includes(e.key.toLowerCase())) {
      e.stopImmediatePropagation();
      return;
    }

    const k = e.key;
    let handled = true;

    switch (k) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        this.move(-1);
        break;

      case 'ArrowDown':
      case 's':
      case 'S':
        this.move(1);
        break;

      case 'ArrowLeft':
      case 'a':
      case 'A':
        this.adjust(-1);
        break;

      case 'ArrowRight':
      case 'd':
      case 'D':
        this.adjust(1);
        break;

      case 'z':
      case 'Z':
      case 'Enter':
        sfx.confirm();
        this.items[this.index]?.onConfirm?.();
        break;

      case 'x':
      case 'X':
        sfx.cancel();
        this.opts.onCancel?.();
        break;

      case 'Escape':
        if (this.opts.cancelOnEsc !== false) {
          sfx.cancel();
          this.opts.onCancel?.();
        } else {
          handled = false;
        }
        break;

      default:
        handled = false;
    }

    if (handled) {
      e.preventDefault();
      // 阻止冒泡，避免同一次按键又被战斗输入层处理一遍
      e.stopImmediatePropagation();
    }
  };

  constructor() {
    // 用捕获阶段：菜单激活时优先于游戏输入拿到按键
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  /** 绑定一组可选项 */
  bind(items: MenuItem[], opts: BindOptions = {}): void {
    this.items = items;
    this.opts = opts;
    this.index = Math.min(Math.max(0, opts.initial ?? 0), Math.max(0, items.length - 1));
    this.active = items.length > 0;
    this.render();
  }

  /** 解绑（界面关闭时调用） */
  unbind(): void {
    this.active = false;
    this.items = [];
    this.opts = {};
  }

  /** 更新全部项的 .focused 状态 */
  private render(): void {
    for (let i = 0; i < this.items.length; i++) {
      const el = this.items[i]!.el;
      const on = i === this.index;
      el.classList.toggle('focused', on);
      if (on) {
        el.setAttribute('aria-selected', 'true');
        // 列表可能超出可视区域（百科大全有 20 多张卡）。
        // block:'nearest' 只在真的看不到时才滚动，不会每次都把列表拽回顶部。
        el.scrollIntoView({ block: 'nearest' });
      } else {
        el.removeAttribute('aria-selected');
      }
    }
  }

  private move(delta: number): void {
    if (this.items.length === 0) return;
    const n = this.items.length;
    this.index = (this.index + delta + n) % n;
    sfx.move();
    this.render();
    this.opts.onChange?.(this.index);
  }

  /**
   * 横向切换。
   *
   * 如果当前项有 onAdjust，交给它处理（例如难度项自己切左右）；
   * 否则把整个列表当成横向排列来移动。
   * 这样同一个游标既能服务垂直菜单，也能服务难度轮播。
   */
  private adjust(dir: -1 | 1): void {
    const cur = this.items[this.index];
    if (cur?.onAdjust) {
      sfx.move();
      cur.onAdjust(dir);
      return;
    }
    this.move(dir);
  }

  /** 销毁全局监听（页面卸载时可选调用） */
  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.unbind();
  }

  get currentIndex(): number {
    return this.index;
  }
}

/** 全局唯一游标 */
export const menuCursor = new MenuCursor();
