import { Rng } from '../core/rng';
/**
 * 粒子与闪光特效。
 *
 * 之前击杀、命中、符卡都没有任何视觉反馈 —— 敌人是凭空消失的，
 * 子弹撞上去没有任何变化。这是"AI 味"最重的地方：
 * 逻辑都对，但画面像一张静态截图。
 *
 * 这里的所有特效都是纯表现层，不影响任何判定。
 *
 * 实现上刻意不用 PixiJS 的 ParticleContainer：
 *   粒子数量不多（上限 400），Graphics 池足够，
 *   而且 Graphics 能画任意形状（星形、环、碎片），ParticleContainer 只能贴图。
 */

import { Container, Graphics } from 'pixi.js';
import { FIELD_W, FIELD_H } from '../core/world';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 剩余寿命（秒） */
  life: number;
  /** 总寿命，用于算淡出比例 */
  maxLife: number;
  size: number;
  color: number;
  /** 形状：dot 圆点 / shard 碎片 / ring 扩散环 */
  kind: 'dot' | 'shard' | 'ring' | 'paper';
  /** 阻力：越大减速越快 */
  drag: number;
  /** 旋转（仅 shard） */
  rot: number;
  vrot: number;
}

const MAX_PARTICLES = 400;

export class Effects {
  readonly root: Container;
  private readonly rng = new Rng(119);
  private gfx: Graphics;
  reset(): void {
    this.particles.length = 0;
    this.flash = 0;
    this.gfx.clear();
    this.flashGfx.clear();
  }
  private particles: Particle[] = [];

  /** 全屏闪白/闪色的强度，0..1，每帧衰减 */
  private flash = 0;
  private flashColor = 0xffffff;
  private flashGfx: Graphics;

  constructor() {
    this.root = new Container();
    this.gfx = new Graphics();
    this.flashGfx = new Graphics();
    this.root.addChild(this.gfx, this.flashGfx);
  }

  /**
   * 击破爆散。
   *
   * 用和敌人配色一致的碎片往外炸开，再配一圈扩散环 ——
   * 玩家能立刻把"这块东西炸了"和"这个敌人没了"联系起来。
   */
  burst(x: number, y: number, color: number, radius: number): void {
    const n = Math.min(22, 8 + Math.round(radius * 0.6));
    for (let i = 0; i < n; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const sp = 60 + this.rng.next() * 190;
      this.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: 0.35 + this.rng.next() * 0.4,
        maxLife: 0.75,
        size: 1.6 + this.rng.next() * 2.6,
        color,
        kind: i % 3 === 0 ? 'paper' : 'dot',
        drag: 3.2,
        rot: this.rng.next() * 6.28,
        vrot: (this.rng.next() - 0.5) * 14,
      });
    }
    // 扩散环
    this.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.34,
      maxLife: 0.34,
      size: radius,
      color,
      kind: 'ring',
      drag: 0,
      rot: 0,
      vrot: 0,
    });
  }

  /** 命中火花：小而快，只表示"打到了" */
  hit(x: number, y: number, color: number): void {
    for (let i = 0; i < 3; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const sp = 40 + this.rng.next() * 90;
      this.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.16 + this.rng.next() * 0.12,
        maxLife: 0.28,
        size: 1.1 + this.rng.next() * 1.2,
        color,
        kind: 'dot',
        drag: 5,
        rot: 0,
        vrot: 0,
      });
    }
  }

  /**
   * 符卡清屏：一圈巨大的冲击波 + 满屏碎弹。
   *
   * 这是整个游戏里最强的一次反馈，必须有分量。
   */
  shockwave(x: number, y: number, color: number, fieldW: number, fieldH: number): void {
    this.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.6,
      maxLife: 0.6,
      size: 14,
      color,
      kind: 'ring',
      drag: 0,
      rot: 0,
      vrot: 0,
    });
    this.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.42,
      maxLife: 0.42,
      size: 8,
      color: 0xffffff,
      kind: 'ring',
      drag: 0,
      rot: 0,
      vrot: 0,
    });

    for (let i = 0; i < 70; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const sp = 120 + this.rng.next() * 320;
      this.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.5 + this.rng.next() * 0.5,
        maxLife: 1.0,
        size: 1.5 + this.rng.next() * 2.4,
        color: i % 4 === 0 ? 0xffffff : color,
        kind: 'shard',
        drag: 2.2,
        rot: this.rng.next() * 6.28,
        vrot: (this.rng.next() - 0.5) * 16,
      });
    }

    // 限制在战场范围内
    void fieldW;
    void fieldH;
    /*
     * 闪屏只做"一下"，不能把战场盖住。
     *
     * 原来 0.55 叠在上层的 bombFlash(0.85) 上，
     * 整个战场被冲成一片灰蓝，那一瞬间完全看不见弹幕 ——
     * 符卡本来就是保命操作，这时候更需要看清场上局势。
     */
    this.flash = 0.3;
    this.flashColor = color;
  }

  /** 自机中弹：红色闪屏 */
  playerHit(): void {
    this.flash = 0.4;
    this.flashColor = 0xff3b5c;
  }

  /** 拾取蜃銭：一颗小星往上飘 */
  coinPick(x: number, y: number): void {
    this.push({
      x,
      y,
      vx: (this.rng.next() - 0.5) * 20,
      vy: -70 - this.rng.next() * 40,
      life: 0.4,
      maxLife: 0.4,
      size: 2.2,
      color: 0xffd479,
      kind: 'dot',
      drag: 1.5,
      rot: 0,
      vrot: 0,
    });
  }

  graze(x: number, y: number): void {
    // 火花从判定点外侧向外飞，不遮住紧接着的敌弹。
    for (const sign of [-1, 1]) {
      this.push({ x: x + sign * 9, y: y + 2, vx: sign * 65, vy: -52,
        life: .14, maxLife: .14, color: 0xffeda3, size: 1.5, kind: 'dot',
        drag: .96, rot: 0, vrot: 0 });
    }
  }

  private push(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      // 满了就顶掉最老的：新的反馈比旧的尾巴重要
      this.particles.shift();
    }
    this.particles.push(p);
  }

  /** 每帧推进 */
  update(dt: number): void {
    const g = this.gfx;
    g.clear();

    let i = 0;
    while (i < this.particles.length) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.life / p.maxLife;   // 1 → 0
      const alpha = t * t;            // 平方淡出，尾巴更短促

      if (p.kind === 'ring') {
        /*
         * 环向外扩张，越大越淡。
         *
         * 扩散距离按初始半径缩放：击破的小环只涨几十像素，
         * 符卡清屏的大环要能推到半个战场 —— 否则"清屏"看起来
         * 只是身边炸了一下，没有扫过全场的气势。
         */
        const grow = (1 - t) * Math.max(46, p.size * 11);
        g.circle(p.x, p.y, p.size + grow)
          .stroke({ width: 1.5 + 2.5 * t, color: p.color, alpha: alpha * 0.85 });
      } else if (p.kind === 'paper') {
        // 薄纸翻转后收成一线，先于可拾取的掉落消散。
        const h = p.size * (1 + t), w = h * .64 * Math.cos(p.rot * 2);
        const a = Math.cos(p.rot), b = Math.sin(p.rot);
        const dx = w * a, dy = w * b, hx = -h * b, hy = h * a;
        g.moveTo(p.x - dx - hx, p.y - dy - hy)
          .lineTo(p.x + dx - hx, p.y + dy - hy)
          .lineTo(p.x + dx + hx, p.y + dy + hy)
          .lineTo(p.x - dx + hx, p.y - dy + hy).closePath()
          .fill({ color: 0xfff1dc, alpha: alpha * .8 });
      } else if (p.kind === 'shard') {
        // 碎片：拉长的菱形，带旋转
        const len = p.size * (1.4 + t * 1.6);
        const w = p.size * 0.7;
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        g.moveTo(p.x + c * len, p.y + s * len)
          .lineTo(p.x - s * w, p.y + c * w)
          .lineTo(p.x - c * len, p.y - s * len)
          .lineTo(p.x + s * w, p.y - c * w)
          .closePath()
          .fill({ color: p.color, alpha });
      } else {
        g.circle(p.x, p.y, p.size * (0.4 + 0.6 * t))
          .fill({ color: p.color, alpha });
      }

      // 物理：减速 + 位移
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      i++;
    }

    // 闪屏衰减
    this.flashGfx.clear();
    if (this.flash > 0.01) {
      this.flashGfx
        .rect(0, 0, FIELD_W, FIELD_H)
        .fill({ color: this.flashColor, alpha: this.flash });
      this.flash = Math.max(0, this.flash - dt * 2.6);
    }
  }

  get count(): number {
    return this.particles.length;
  }
}
