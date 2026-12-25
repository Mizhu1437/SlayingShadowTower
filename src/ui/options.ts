import { menuCursor } from './menuCursor';
import { sfx } from './audio';
import { actions, actionNames, allowed, defaults, keyLabel, prefs, savePrefs, sizes, type Action } from './preferences';

export class Options {
  readonly el = document.createElement('div');
  private editing = false;
  private capturing = false;
  private note = '';
  constructor(private readonly back: () => void) {
    this.el.className = 'sc sc-opts';
    document.addEventListener('fullscreenchange', () => {
      if (this.el.querySelector('[data-full]')) this.updateDisplay();
    });
  }

  open(index = 0) {
    const labels = this.editing ? [...actions.map(k => actionNames[k]), '恢复默认按键']
      : ['按键绑定', '音效音量', '音乐音量', '渲染分辨率', '全屏显示'];
    this.el.innerHTML = `<div class="option-sheet">
      <header>${this.editing ? '按键绑定' : '游戏选项'}</header>
      <div class="option-rows ${this.editing ? 'binding' : ''}">
      ${labels.map((label,i) => `<div class="option-line"><span>${label}</span><strong ${!this.editing && i===4 ? 'data-full' : ''}></strong></div>`).join('')}
      </div><p class="option-note" role="status"></p>
      <footer>↑↓ 选择　 ${this.editing ? 'Z 改键' : '←→ 调节　 Z 确认'}　 X 返回</footer></div>`;
    this.updateDisplay();
    const rows = [...this.el.querySelectorAll<HTMLElement>('.option-line')];
    const items = rows.map((el,i) => ({
      el,
      onAdjust: !this.editing && i > 0 ? (dir: -1 | 1) => this.change(i, dir) : undefined,
      onConfirm: () => {
        if (!this.editing) {
          if (i === 0) { this.editing = true; this.note = ''; this.open(); }
          else this.change(i, 1);
        } else if (i === actions.length) {
          prefs.keys = { ...defaults };
          savePrefs();
          this.note = '已恢复默认按键';
          this.updateDisplay();
        } else this.capture(actions[i]!, i);
      },
    }));
    menuCursor.bind(items, { initial: index, onCancel: () => {
      this.note = '';
      if (this.editing) { this.editing = false; this.open(); } else this.back();
    } });
  }

  updateDisplay() {
    const height = prefs.height;
    const meter = (v: number) => `<i style="--value:${v}%"></i>${v}%`;
    const values = this.editing ? [...actions.map(keyLabel), '↺'] :
      ['设置　›', prefs.muted ? '已静音 · M' : meter(prefs.sound), meter(prefs.music),
        height ? `${Math.round(height * innerWidth / innerHeight)} × ${height}` : '跟随窗口',
        document.fullscreenElement ? '开启' : '关闭'];
    this.el.querySelectorAll('strong').forEach((node,i) => node.innerHTML = values[i]!);
    this.el.querySelector('.option-note')!.textContent = this.note ||
      (this.editing ? '战斗按键可变更，方向键与菜单操作始终保留。' : 'M 切换音效　·　设置自动保存在此浏览器');
  }

  private change(i: number, dir: number) {
    this.note = '';
    if (i === 4) {
      const job = document.fullscreenElement ? document.exitFullscreen?.() :
        document.documentElement.requestFullscreen?.();
      const fail = () => { this.note = '当前浏览器限制全屏，可尝试 F11'; this.updateDisplay(); };
      if (job) void job.catch(fail); else fail();
      return;
    }
    if (i === 3) prefs.height = sizes[(sizes.indexOf(prefs.height) + dir + sizes.length) % sizes.length]!;
    else {
      const k = i === 1 ? 'sound' : 'music';
      prefs[k] = Math.max(0, Math.min(100, prefs[k] + dir * 5));
      if (i === 1) prefs.muted = false;
    }
    savePrefs();
    this.updateDisplay();
    sfx.turnPage();
  }

  private capture(action: Action, index: number) {
    if (this.capturing) return;
    this.capturing = true;
    menuCursor.unbind();
    this.note = '请按下新按键　·　Esc 取消';
    this.updateDisplay();
    const accept = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      const duplicate = actions.find(a => a !== action && prefs.keys[a] === k);
      if (k === 'escape') this.note = '';
      else if (!allowed(k) || duplicate || e.ctrlKey || e.altKey || e.metaKey) {
        this.note = duplicate ? `已用于「${actionNames[duplicate]}」，请换一个键` : '系统保留键，请换一个键';
        this.updateDisplay();
        sfx.denied();
        return;
      } else {
        prefs.keys[action] = k;
        savePrefs();
        this.note = `${actionNames[action]}　·　${keyLabel(action)}`;
        sfx.confirm();
      }
      this.capturing = false;
      window.removeEventListener('keydown', accept, true);
      this.open(index);
    };
    window.addEventListener('keydown', accept, true);
  }
}
