/**
 * Boss 战两侧的立绘装饰。
 *
 * 排版参考东方同人作品：战场左右各立一位，左侧自机、右侧敌机，
 * 下面挂名字。只在**关底 BOSS 波**出现，普通战斗不显示。
 *
 * 三条让它"融入框架"而不是贴上去的原则：
 *   1. 压暗 + 轻微模糊 + 降饱和 —— 它是背景的一部分，不该抢弹幕的注意力
 *   2. 底部用遮罩淡出，不留一条生硬的裁切线
 *   3. 从屏幕边缘探出半截身子，像站在场外看着战场，而不是贴纸
 */

export interface BossSideInfo {
  /** 立绘路径；null 表示这一侧不显示（例如第二幕 BOSS 未定稿） */
  img: string | null;
  cn: string;
  en: string;
}

export class BossBanners {
  private root: HTMLElement;
  private leftImg: HTMLImageElement;
  private rightImg: HTMLImageElement;
  private leftCn: HTMLElement;
  private leftEn: HTMLElement;
  private rightCn: HTMLElement;
  private rightEn: HTMLElement;
  private showing = false;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.id = 'boss-banners';
    this.root.className = 'hidden';
    this.root.innerHTML = `
      <div class="bb-side bb-left">
        <img class="bb-img" alt="" />
        <div class="bb-name"><span class="bb-cn"></span><span class="bb-en"></span></div>
      </div>
      <div class="bb-side bb-right">
        <img class="bb-img" alt="" />
        <div class="bb-name"><span class="bb-cn"></span><span class="bb-en"></span></div>
      </div>
    `;
    host.appendChild(this.root);

    const q = <T extends HTMLElement>(sel: string): T =>
      this.root.querySelector(sel) as T;

    this.leftImg = q<HTMLImageElement>('.bb-left .bb-img');
    this.rightImg = q<HTMLImageElement>('.bb-right .bb-img');
    this.leftCn = q<HTMLElement>('.bb-left .bb-cn');
    this.leftEn = q<HTMLElement>('.bb-left .bb-en');
    this.rightCn = q<HTMLElement>('.bb-right .bb-cn');
    this.rightEn = q<HTMLElement>('.bb-right .bb-en');
  }

  /**
   * 更新显示状态。
   *
   * 由主循环每帧调用，但只在"该显示 / 该隐藏"真正变化时才动 DOM ——
   * 每帧改 class 会让 CSS 的 opacity 过渡反复重置，看起来像在闪。
   */
  update(active: boolean, self: BossSideInfo, enemy: BossSideInfo): void {
    if (active === this.showing) return;
    this.showing = active;

    if (active) {
      this.setSide(this.leftImg, this.leftCn, this.leftEn, self);
      this.setSide(this.rightImg, this.rightCn, this.rightEn, enemy);
      this.root.classList.remove('hidden');
    } else {
      this.root.classList.add('hidden');
    }
  }

  private setSide(
    img: HTMLImageElement,
    cn: HTMLElement,
    en: HTMLElement,
    info: BossSideInfo,
  ): void {
    const wrap = img.parentElement!;
    if (info.img) {
      img.src = info.img;
      img.style.display = '';
      cn.textContent = info.cn;
      en.textContent = info.en;
      wrap.classList.remove('empty');
    } else {
      // 这一侧没有立绘（BOSS 未定稿），整侧留空而不是留个破图
      img.removeAttribute('src');
      img.style.display = 'none';
      cn.textContent = '';
      en.textContent = '';
      wrap.classList.add('empty');
    }
  }
}
