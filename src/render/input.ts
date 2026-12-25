import { actionOf } from '../ui/preferences';
/**
 * 输入采集。
 *
 * 硬约束：Shift 只用于低速，绝不承载其他功能。
 * 理由：Shift 是弹幕游戏里最高频的精确移动键，
 * 把任何"切换/选择"类操作绑上去，会导致玩家每次微移都被强制减速。
 */

export interface Keys {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  focus: boolean;
}

export class Input {
  readonly keys: Keys = {
    left: false, right: false, up: false, down: false, focus: false,
  };

  /** 一次性按键（本帧内消费后清零） */
  private pressed = new Set<string>();

  private held = new Set<string>();
  private syncHeld() {
    for (const a of ['left','right','up','down','focus'] as const)
      this.keys[a] = [...this.held].some(k => k === 'arrow' + a || actionOf(k) === a);
  }
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    const action = actionOf(key);
    if (!action && !key.startsWith('arrow')) return;
    e.preventDefault();
    this.held.add(key);
    this.syncHeld();
    if (action && !e.repeat) this.pressed.add(action);
  };
  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.key.toLowerCase());
    this.syncHeld();
  };

  private readonly onBlur = () => {
    this.reset();
  };

  /** 焦点切入输入框时，同样不能保留上一帧的移动方向。 */
  reset(): void {
    this.held.clear();
    this.keys.left = this.keys.right = this.keys.up = this.keys.down = false;
    this.keys.focus = false;
    this.clearPressed();
  }

  attach(target: Window = window): void {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  detach(target: Window = window): void {
    target.removeEventListener('keydown', this.onKeyDown);
    target.removeEventListener('keyup', this.onKeyUp);
    target.removeEventListener('blur', this.onBlur);
  }

  /** 转换为自机输入 */
  toInput(): { dx: number; dy: number; focus: boolean } {
    return {
      dx: (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0),
      dy: (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0),
      focus: this.keys.focus,
    };
  }

  /** 取一次性按键（消费后消失） */
  consume(key: string): boolean {
    const k = key.toLowerCase();
    if (this.pressed.has(k)) {
      this.pressed.delete(k);
      return true;
    }
    return false;
  }

  clearPressed(): void {
    this.pressed.clear();
  }
}
