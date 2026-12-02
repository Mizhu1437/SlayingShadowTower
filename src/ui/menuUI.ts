/**
 * 游戏外流程界面：标题 → 难度 → 机体 → 对局 → 结算。
 *
 * 排版参考东方同人作品《东方幕华祭》：
 *   标题用书法大字压在上方，菜单是居中的垂直黑色横带；
 *   难度是横向轮播，当前难度居中放大、两侧露出相邻项；
 *   机体是左立绘 + 右属性表。
 *
 * 交互**全部走键盘**（↑↓←→ / Z / X），不响应鼠标。
 * 原因见 menuCursor.ts 的注释：这是东方正作的传统操作方式，
 * 而且把焦点统一到一个游标里，比每个界面各写一套键盘逻辑可靠得多。
 */

import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  type DifficultyId,
} from '../core/difficulty';
import { CHARACTERS, type CharacterDef } from '../core/character';
import { ACTIVE_POOL, PASSIVE_POOL } from '../core/cards/library';
import type { RunStats } from '../core/runStats';
import { formatDuration, gradeOf } from '../core/runStats';
import { menuCursor, type MenuItem } from './menuCursor';

type Screen =
  | 'title'
  | 'difficulty'
  | 'character'
  | 'library'
  | 'manual'
  | 'options'
  | 'result'
  | 'none';

export interface MenuPick {
  difficulty: DifficultyId;
  characterId: string;
}

export class MenuUI {
  private root: HTMLElement;
  private screen: Screen = 'none';

  private difficulty: DifficultyId = 'normal';
  private characterId: string = CHARACTERS[0]!.id;

  private titleEl: HTMLElement;
  private diffEl: HTMLElement;
  private charEl: HTMLElement;
  private libEl: HTMLElement;
  private manualEl: HTMLElement;
  private optsEl: HTMLElement;
  private resultEl: HTMLElement;

  /** 各界面绑定时要做的事（打开界面时调用） */
  private menuBindings = new Map<Screen, () => void>();

  constructor(
    host: HTMLElement,
    private readonly onStart: (pick: MenuPick) => void,
  ) {
    this.root = document.createElement('div');
    this.root.id = 'menu-root';
    this.root.className = 'hidden';
    host.appendChild(this.root);

    this.titleEl = this.buildTitle();
    this.diffEl = this.buildDifficulty();
    this.charEl = this.buildCharacter();
    this.libEl = this.buildLibrary();
    this.manualEl = this.buildManual();
    this.optsEl = this.buildOptions();
    this.resultEl = this.buildResult();

    this.root.append(
      this.titleEl, this.diffEl, this.charEl,
      this.libEl, this.manualEl, this.optsEl, this.resultEl,
    );

    // 鼠标在菜单里不参与交互，直接隐藏指针，避免误导
    this.root.style.cursor = 'none';
  }

  // ─────────────────────────────────────────────
  // ① 标题
  // ─────────────────────────────────────────────
  private buildTitle(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-title';

    // 菜单用英文，与东方正作的标题界面一致
    const menu: Array<[string, string, () => void]> = [
      ['Start', '开始游戏', () => this.show('difficulty')],
      ['Codex', '百科大全', () => this.show('library')],
      ['Manual', '手册', () => this.show('manual')],
      ['Option', '选项', () => this.show('options')],
      ['Quit', '退出', () => this.show('title')],
    ];

    el.innerHTML = `
      <div class="t-wrap">
        <div class="t-logo">
          <div class="t-main">東方戮影塔</div>
          <div class="t-en">〜 Formless Barrage 〜</div>
        </div>
        <div class="t-menu" id="t-menu"></div>
      </div>
    `;

    const box = el.querySelector('#t-menu')!;
    const items: MenuItem[] = [];

    for (const [en, cn, action] of menu) {
      const row = document.createElement('div');
      row.className = 'm-row';
      // 英文主标签 + 右侧小号中文，既保持正作观感又不丢可读性
      row.innerHTML =
        `<span class="m-mark">▶</span>` +
        `<span class="m-label">${en}</span>` +
        `<span class="m-sub">${cn}</span>`;
      box.appendChild(row);
      items.push({ el: row, onConfirm: action });
    }

    // 绑定放在 show() 里做，避免和别的界面抢焦点
    this.menuBindings.set('title', () =>
      menuCursor.bind(items, { onCancel: () => {} }),
    );
    return el;
  }

  // ─────────────────────────────────────────────
  // ② 难度（横向轮播）
  // ─────────────────────────────────────────────
  private buildDifficulty(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-diff';
    el.innerHTML = `
      <div class="d-head"><span class="d-title">难 度 选 择</span></div>
      <div class="d-stage">
        <div class="d-arrow d-prev">◀</div>
        <div class="d-center">
          <div class="d-name" id="d-name">NORMAL</div>
          <div class="d-cn" id="d-cn"></div>
          <div class="d-desc" id="d-desc"></div>
          <div class="d-mods" id="d-mods"></div>
        </div>
        <div class="d-arrow d-next">▶</div>
      </div>
      <div class="d-foot" id="d-foot"></div>
    `;

    /*
     * 切换难度。
     *
     * 旧的先向左/右滑出（150ms），再换文本、从另一侧滑入（210ms）。
     * 直接改文本会像瞬移，没有"轮播"的连续感。
     * 动画期间锁住输入，避免连按导致两段动画叠在一起。
     */
    let sliding = false;

    const step = (dir: -1 | 1) => {
      if (sliding) return;
      sliding = true;

      const center = el.querySelector<HTMLElement>('.d-center')!;
      const outCls = dir > 0 ? 'slide-out-left' : 'slide-out-right';
      const inCls = dir > 0 ? 'slide-in-right' : 'slide-in-left';

      center.classList.add(outCls);

      window.setTimeout(() => {
        const i = DIFFICULTY_ORDER.indexOf(this.difficulty);
        const n = DIFFICULTY_ORDER.length;
        this.difficulty = DIFFICULTY_ORDER[(i + dir + n) % n]!;
        this.syncDifficulty();

        center.classList.remove(outCls);
        center.classList.add(inCls);

        window.setTimeout(() => {
          center.classList.remove(inCls);
          sliding = false;
        }, 220);
      }, 150);
    };

    this.menuBindings.set('difficulty', () => {
      const items: MenuItem[] = [{
        el: el.querySelector<HTMLElement>('.d-center')!,
        onConfirm: () => this.show('character'),
        onAdjust: step,
      }];
      menuCursor.bind(items, {
        onCancel: () => this.show('title'),
        // ←→ 走 onAdjust，这里不需要别的
      });
    });

    return el;
  }

  /** 刷新难度界面的显示 */
  private syncDifficulty(): void {
    const d = DIFFICULTIES[this.difficulty];
    const idx = DIFFICULTY_ORDER.indexOf(this.difficulty);

    this.diffEl.querySelector('#d-name')!.textContent = d.name.toUpperCase();
    this.diffEl.querySelector('#d-cn')!.textContent = d.desc;
    this.diffEl.querySelector('#d-desc')!.textContent = '';

    // 不再显示倍率明细 —— 难度对玩家只该是"感觉"，不是一张参数表
    this.diffEl.querySelector('#d-mods')!.innerHTML = '';

    // 左右相邻项的名字，做出"轮播"的感觉
    const n = DIFFICULTY_ORDER.length;
    const prev = DIFFICULTIES[DIFFICULTY_ORDER[(idx - 1 + n) % n]!].name;
    const next = DIFFICULTIES[DIFFICULTY_ORDER[(idx + 1) % n]!].name;
    const arrows = this.diffEl.querySelectorAll('.d-arrow');
    arrows[0]!.textContent = `◀ ${prev}`;
    arrows[1]!.textContent = `${next} ▶`;

    const tips: Record<DifficultyId, string> = {
      easy: '适合没接触过 STG 的玩家',
      normal: '非常标准的体验',
      hard: '颇具挑战的尝试',
      lunatic: '基米精神搞里头',
    };
    this.diffEl.querySelector('#d-foot')!.textContent = `—— ${tips[this.difficulty]} ——`;
  }

  // ─────────────────────────────────────────────
  // ③ 机体
  // ─────────────────────────────────────────────
  private buildCharacter(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-char';
    el.innerHTML = `
      <div class="c-head"><span class="c-title">少 女 选 择</span></div>
      <div class="c-body">
        <div class="c-side">
          <div class="c-box">
            <div class="c-box-title">机体效果</div>
            <div class="c-box-body" id="c-slots"></div>
          </div>
          <div class="c-box">
            <div class="c-box-title">特殊符卡</div>
            <div class="c-box-body" id="c-spell"></div>
          </div>
        </div>
        <div class="c-portrait" id="c-portrait"></div>
        <div class="c-info" id="c-info"></div>
      </div>
      <div class="c-foot" id="c-foot"></div>
    `;

    this.menuBindings.set('character', () => {
      menuCursor.bind(
        [{
          el: el.querySelector<HTMLElement>('.c-portrait')!,
          onConfirm: () => {
            this.show('none');
            this.onStart({ difficulty: this.difficulty, characterId: this.characterId });
          },
        }],
        { onCancel: () => this.show('difficulty') },
      );
    });

    return el;
  }

  /** 渲染机体信息 */
  private renderCharacter(): void {
    const c: CharacterDef =
      CHARACTERS.find((x) => x.id === this.characterId) ?? CHARACTERS[0]!;

    // 左侧：初始卡组缩略
    const slots = this.charEl.querySelector('#c-slots')!;
    slots.innerHTML = c.deck.slice(0, 6).map((card) => `
      <div class="c-slot" title="${card.name}">
        <img src="./art/cards/${card.id.replace(/_\d+$/, '')}.png"
             alt="${card.name}" onerror="this.style.display='none'" />
      </div>
    `).join('');

    // 左侧：特殊符卡
    const spell = this.charEl.querySelector('#c-spell')!;
    spell.innerHTML = `
      <img class="c-spell-img" src="./art/cards/houyokutenshou.png"
           alt="不死「火鸟 -凤翼天翔-」" onerror="this.style.display='none'" />
    `;

    // 中间：立绘 + 名字
    this.charEl.querySelector('#c-portrait')!.innerHTML = `
      <img src="./art/chara/chara_mokou.png" alt="${c.name}"
           onerror="this.style.display='none'" />
      <div class="c-name">
        <div class="c-name-cn">${c.name}</div>
        <div class="c-name-title">${c.title}</div>
        <div class="c-name-en">${c.nameEn}</div>
      </div>
    `;

    // 右侧：属性表
    const stats: Array<[string, string]> = [
      ['移动速度', `${c.player.speedHigh} / ${c.player.speedLow}`],
      ['初始卡组', `${c.deck.length} 张`],
      ['残机', String(c.player.lives)],
      ['判定半径', `${c.player.hitRadius}`],
      ['受击无敌', `${c.player.invulnTime} 秒`],
    ];
    this.charEl.querySelector('#c-info')!.innerHTML = `
      <div class="c-bio">${c.bio.replace(/\n/g, '<br>')}</div>
      <div class="c-stats">
        ${stats.map(([k, v]) => `<div class="c-stat"><span class="c-k">${k}</span><span class="c-v">${v}</span></div>`).join('')}
      </div>
      <div class="c-shot">${c.shotTypes.map((s) => `<div><b>${s.name}</b> ${s.desc}</div>`).join('')}</div>
    `;

    this.charEl.querySelector('#c-foot')!.innerHTML =
      `<span class="c-pick">难度 <b>${DIFFICULTIES[this.difficulty].name}</b></span>` +
      `<span class="c-key">Z 开始　X 返回</span>`;
  }

  // ─────────────────────────────────────────────
  // ④ 百科大全（卡牌一览）
  // ─────────────────────────────────────────────
  private buildLibrary(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-lib';
    el.innerHTML = `
      <div class="l-head"><span class="l-title">百 科 大 全</span></div>
      <div class="l-body">
        <div class="l-list" id="l-list"></div>
        <div class="l-detail" id="l-detail"></div>
      </div>
      <div class="l-foot">↑↓ 浏览　X 返回</div>
    `;

    const cards = [...ACTIVE_POOL, ...PASSIVE_POOL];

    this.menuBindings.set('library', () => {
      const list = el.querySelector('#l-list')!;
      list.innerHTML = '';
      const items: MenuItem[] = [];

      for (const c of cards) {
        const row = document.createElement('div');
        row.className = 'l-item';
        row.innerHTML = `
          <span class="card-art sm" data-name="${c.name}">
            <img src="./art/cards/${c.id.replace(/_\d+$/, '')}.png" alt=""
                 onerror="this.parentNode.classList.add('missing')" />
          </span>
          <div class="l-item-text">
            <div class="l-item-name">${c.name}</div>
            <div class="l-item-meta">${c.type === 'active' ? `${c.energy} 费` : '被动'}　${c.price} 蜃銭</div>
          </div>
        `;
        list.appendChild(row);
        items.push({ el: row, onConfirm: () => {} });
      }

      const show = (i: number) => {
        const c = cards[i];
        if (!c) return;
        el.querySelector('#l-detail')!.innerHTML = `
          <div class="l-d-big">
            <span class="card-art" data-name="${c.name}">
              <img src="./art/cards/${c.id.replace(/_\d+$/, '')}.png" alt=""
                   onerror="this.parentNode.classList.add('missing')" />
            </span>
          </div>
          <div class="l-d-name">${c.name}</div>
          <div class="l-d-text">${c.text}</div>
          <div class="l-d-tags">${(c.tags ?? []).map((t) => `<span>${t}</span>`).join('')}</div>
        `;
      };

      menuCursor.bind(items, {
        onCancel: () => this.show('title'),
        onChange: show,
      });
      show(0);
    });

    return el;
  }

  // ─────────────────────────────────────────────
  // ⑤ 手册
  // ─────────────────────────────────────────────
  private buildManual(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-manual';
    el.innerHTML = `
      <div class="m-head"><span>手　册</span></div>
      <div class="m-body">
        <div class="m-sec">
          <div class="m-sec-title">操作</div>
          <div class="m-keys">
            <div><kbd>方向键</kbd> 移动</div>
            <div><kbd>Shift</kbd> 低速 / 显示判定点</div>
            <div><kbd>Z</kbd> 打出选中的卡</div>
            <div><kbd>X</kbd> 释放符卡（清屏）</div>
            <div><kbd>A</kbd> / <kbd>S</kbd> 切换选中的卡</div>
            <div><kbd>E</kbd> / <kbd>Q</kbd> 查看抽牌堆 / 弃牌堆</div>
            <div><kbd>Tab</kbd> 卡组总览</div>
            <div><kbd>Esc</kbd> 暂停</div>
          </div>
        </div>
        <div class="m-sec">
          <div class="m-sec-title">规则</div>
          <div class="m-rules">
            自机没有自动射击，全部伤害来自卡牌。<br>
            手牌上限 6 张，每 5 秒抽 1 张；手牌溢出时暂停抽牌。<br>
            能量上限 3，每 5 秒回复 1 点。<br>
            中弹后先进入决死窗口，按 X 可消耗符卡救场。<br>
            残机耗尽可续关，但成绩会记入续关次数。
          </div>
        </div>
      </div>
      <div class="m-foot">X 返回</div>
    `;

    this.menuBindings.set('manual', () => {
      menuCursor.bind([{ el: el.querySelector<HTMLElement>('.m-body')! }], {
        onCancel: () => this.show('title'),
      });
    });

    return el;
  }

  // ─────────────────────────────────────────────
  // ⑥ 选项
  // ─────────────────────────────────────────────
  private buildOptions(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-opts';
    el.innerHTML = `
      <div class="o-head"><span>选　项</span></div>
      <div class="o-body">
        <div class="o-row focused"><span class="o-k">显示判定点</span><span class="o-v">按住 Shift 时</span></div>
        <div class="o-row"><span class="o-k">鼠标指针</span><span class="o-v">已隐藏（纯键盘操作）</span></div>
        <div class="o-row"><span class="o-k">画面比例</span><span class="o-v">16 : 9</span></div>
        <div class="o-note">更多选项（音量、按键重映射）待接入音频系统后再补。</div>
      </div>
      <div class="o-foot">X 返回</div>
    `;

    this.menuBindings.set('options', () => {
      menuCursor.bind([{ el: el.querySelector<HTMLElement>('.o-body')! }], {
        onCancel: () => this.show('title'),
      });
    });

    return el;
  }

  // ─────────────────────────────────────────────
  // ⑦ 结算
  // ─────────────────────────────────────────────
  private buildResult(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'sc sc-result';
    el.innerHTML = `
      <div class="r-wrap">
        <div class="r-head"><span>对 局 结 算</span></div>
        <div class="r-panel">
          <div class="r-grade" id="r-grade">A</div>
          <div class="r-label" id="r-label">通关</div>
          <div class="r-score-row">
            <span class="r-score-label">得分</span>
            <span class="r-score" id="r-score">0</span>
          </div>
          <div class="r-grid" id="r-grid"></div>
        </div>
        <div class="r-actions" id="r-actions">
          <div class="m-row" data-a="again">
            <span class="m-mark">▶</span><span class="m-label">再来一局</span>
          </div>
          <div class="m-row" data-a="title">
            <span class="m-mark">▶</span><span class="m-label">返回标题</span>
          </div>
        </div>
      </div>
    `;

    this.menuBindings.set('result', () => {
      const btns = [...el.querySelectorAll<HTMLElement>('.r-actions .m-row')];
      const items: MenuItem[] = btns.map((b) => ({
        el: b,
        onConfirm: () => {
          if (b.dataset.a === 'again') {
            this.show('none');
            this.onStart({ difficulty: this.difficulty, characterId: this.characterId });
          } else {
            this.show('title');
          }
        },
      }));
      menuCursor.bind(items, { onCancel: () => this.show('title') });
    });

    return el;
  }

  // ─────────────────────────────────────────────
  // 画面切换
  // ─────────────────────────────────────────────
  show(screen: Screen): void {
    this.screen = screen;
    menuCursor.unbind();

    /*
     * 战斗场景（canvas + 全部 HUD）统一放在 #stage 里。
     *
     * 菜单画面打开时必须把它藏掉 ——
     * 菜单层的背景带透明度，不藏的话会看见底下的战场、
     * 手牌、状态栏，像是两层画面叠在一起。
     *
     * 用 opacity 而不是 display:none：切换瞬间要能淡入淡出，
     * display 会让过渡直接断掉。
     */
    const stage = document.getElementById('stage');
    if (stage) stage.classList.toggle('hidden', screen !== 'none');

    if (screen === 'none') {
      this.root.classList.add('hidden');
      return;
    }

    this.root.classList.remove('hidden');

    const map: Record<Exclude<Screen, 'none'>, HTMLElement> = {
      title: this.titleEl,
      difficulty: this.diffEl,
      character: this.charEl,
      library: this.libEl,
      manual: this.manualEl,
      options: this.optsEl,
      result: this.resultEl,
    };

    for (const [k, node] of Object.entries(map)) {
      node.classList.toggle('hidden', k !== screen);
    }

    if (screen === 'difficulty') this.syncDifficulty();
    if (screen === 'character') this.renderCharacter();

    this.menuBindings.get(screen)?.();
  }

  showResult(stats: RunStats): void {
    this.show('result');

    const g = gradeOf(stats);
    const gradeEl = this.resultEl.querySelector('#r-grade')!;
    gradeEl.textContent = g.letter;
    gradeEl.className = `r-grade grade-${g.letter}`;
    this.resultEl.querySelector('#r-label')!.textContent = g.label;
    this.resultEl.querySelector('#r-score')!.textContent =
      stats.score.toLocaleString('en-US');

    const rows: Array<[string, string]> = [
      ['难度', stats.difficulty.name],
      ['到达', `第 ${stats.actReached} / ${stats.totalActs} 幕`],
      ['用时', formatDuration(stats.elapsedSeconds)],
      ['击破', String(stats.kills)],
      ['蜃銭', String(stats.coins)],
      ['卡组', `${stats.deckSize} 张（被动 ${stats.passiveCount}）`],
      ['续关', stats.continues > 0 ? `${stats.continues} 次` : '无'],
      ['结局', stats.outcome === 'cleared' ? '通关' : '放弃'],
    ];

    this.resultEl.querySelector('#r-grid')!.innerHTML = rows
      .map(([k, v]) => `<div class="r-item"><span class="r-k">${k}</span><span class="r-v">${v}</span></div>`)
      .join('');
  }

  get currentScreen(): Screen {
    return this.screen;
  }

  get currentPick(): MenuPick {
    return { difficulty: this.difficulty, characterId: this.characterId };
  }
}
