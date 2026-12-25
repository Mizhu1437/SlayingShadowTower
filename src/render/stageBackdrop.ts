import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { FIELD_W as W, FIELD_H as H } from '../core/world';
import { Rng } from '../core/rng';
import { relic, sceneryRow } from './scenery';

const SPEED = [.225, .21, .16, .265];
const HORIZON = [278, 254, 216, 165];
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** 亮度随幕递增。自机附近始终保留冷色阴影，避免浅色弹幕和天空融合。 */
function shade(act: number) {
  const g = new Graphics();
  const top = [.42, .04, .11, .05][act];
  const bottom = [.79, .40, .53, .54][act];
  for (let y = 0; y < H; y += 4) {
    const f = clamp((y - 28) / 310);
    // 拱顶透进的冷光留在上半场，到自机附近淡出。
    if (act === 1) g.rect(0, y, W, 4).fill({ color: 0x9deafa, alpha: .17 * (1 - f) });
    g.rect(0, y, W, 4).fill({ color: 0x10112c, alpha: top + (bottom - top) * f * (2 - f) });
  }
  return g;
}

function makeLane(act: number) {
  const lane = new Container();
  lane.sortableChildren = true;
  const rows = Array.from({ length: 12 }, (_, i) => lane.addChild(sceneryRow(act, i)));
  return { lane, rows };
}

/** 根据波次推进环境变化。透视运动只读表现时钟，不消耗关卡随机序列。 */
export class StageBackdrop {
  readonly root = new Container({ label: 'backdrop' });
  private readonly far = new Sprite();
  private readonly vision = new Sprite({ label: 'vision' });
  private readonly textures: Texture[] = [];
  private readonly lanes = [makeLane(0), makeLane(1)];
  private readonly shades = SPEED.map((_, act) => shade(act));
  private readonly ripples = new Container();
  private readonly debris = new Container({ label: 'relics' });
  private readonly dust = new Container();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private currentAct = -1;
  private time = 0;
  private progress = 0;

  async preload(): Promise<void> {
    await Promise.all(['title','act1','act2','act3','act4'].map(async (name, i) => {
      const path = `${import.meta.env.BASE_URL}art/mirage/${name}.webp`;
      this.textures[i] = await Assets.load<Texture>(path);
    }));
  }

  build(): void {
    this.root.addChild(this.far, this.vision);
    const rng = new Rng(1624);
    for (let i = 0; i < 75; i++) {
      const glint = this.ripples.addChild(new Sprite(Texture.WHITE));
      glint.anchor.set(.5);
      glint.width = rng.range(3, 26);
      glint.height = rng.range(.4, 1.2);
      glint.tint = 0xffe0b6;
    }
    this.root.addChild(this.ripples);
    for (const { lane } of this.lanes) this.root.addChild(lane);
    for (let i = 0; i < 32; i++) this.debris.addChild(relic(i));
    for (let i = 0; i < 58; i++) {
      const star = this.dust.addChild(new Sprite(Texture.WHITE));
      star.anchor.set(.5);
      star.width = rng.range(.4, 1.25);
      star.height = star.width * rng.range(1.1, 3);
      star.alpha = rng.range(.14, .54);
    }
    this.root.addChild(this.debris, this.dust, ...this.shades);
    const clip = this.root.addChild(new Graphics().rect(0, 0, W, H).fill(0xffffff));
    this.root.mask = clip;
    this.update(0, 0, 1, 12);
  }

  reset(): void {
    this.currentAct = -1;
    this.time = 0;
  }

  update(act: number, dt: number, wave: number, total: number): void {
    const target = clamp((wave - 1) / Math.max(1, total - 1));
    const still = this.reduced.matches;
    if (act !== this.currentAct) {
      this.far.texture = this.textures[act === 0 ? 0 : act + 1];
      this.far.anchor.set(act === 0 ? .714 : .5, act === 0 ? .61 : .5);
      this.vision.texture = this.textures[act === 0 ? 1 : 3];
      this.vision.anchor.set(.5, act === 0 ? .78 : .5);
      this.vision.visible = act < 2;
      this.ripples.visible = act === 0;
      this.lanes.forEach(({ lane }, i) => { lane.visible = i === act; });
      this.shades.forEach((g, i) => { g.visible = i === act; });
      this.currentAct = act;
      this.time = 0;
      this.progress = target;
    } else if (!dt) return;
    if (!still) this.time += dt;
    if (wave) this.progress += (target - this.progress) * (still ? 1 : 1 - Math.exp(-dt * 1.6));
    const p = this.progress, t = this.time;
    const x = W / 2 + (act === 1 ? 0 : 6 * Math.sin(t * .18));
    const zoom = 1.055 + .15 * p + .035 * (1 - Math.cos(t * .095));
    const photo = this.far;
    const cover = Math.max(W / photo.texture.width, H / photo.texture.height);
    photo.scale.set(cover * zoom);
    // 回廊门与前景灯列共用中轴，镜头沿纵深推进。
    if (act === 1) photo.anchor.set(.5, .55);
    photo.position.set(x, act < 2 ? HORIZON[act] : H / 2 + (act === 3 ? 26 : 12) * Math.sin(t * .073));

    const travel = t * SPEED[act];
    if (act === 0) {
      // 湖上所见与标题同一座塔，第七波起靠近入口，只看见塔脚石梯。
      const gate = clamp((p - .48) * 2.4);
      this.vision.alpha = gate;
      this.vision.scale.set(W / this.vision.texture.width * (1.55 + gate * .38));
      this.vision.position.set(x, 290);
      this.ripples.children.forEach((glint, i) => {
        const z = .44 + (i * .783 + 3 - travel % 3) % 3;
        glint.position.set(x + Math.sin(i * 47) * (i % 3 ? 49 : 121) / z, 280 + 71 / z);
        glint.alpha = (.24 + .12 * Math.sin(2 * t + i)) * clamp(3.44 - z);
      });
    } else if (act === 1) {
      // 先出现散页，随后从石墙里透出上一层的天空和倒悬街区。
      this.vision.alpha = .7 * clamp((p - .36) / .64);
      this.vision.scale.set(W / this.vision.texture.width * 1.32);
      this.vision.position.set(W - x, H / 2 - 24 * Math.cos(t * .12));
    }
    if (act < 2) this.moveLane(act, travel, p);
    this.moveRelics(act, p, travel);
    this.dust.children.forEach((star, i) => {
      const speed = 14 + i % 6 * 9;
      star.position.set((i * 137) % W + 7 * Math.sin(t * .6 + i), (i * 71 + t * speed) % (H + 12) - 6);
    });
  }

  private moveLane(act: number, travel: number, progress: number) {
    const { rows } = this.lanes[act];
    const peel = act === 1 ? clamp((progress - .35) * 1.54) : 0;
    rows.forEach((row, i) => {
      const z = .4 + ((i + .5) * 5 / rows.length + 5 - travel % 5) % 5;
      const offset = act === 0 ? 66 : 90;
      row.position.set(W / 2, HORIZON[act] + (offset + peel * 52 * Math.sin(i * 7)) / z);
      row.rotation = peel * .29 * Math.sin(this.time * .39 + i * 9);
      row.scale.set((act ? 1 : 1.23) / z);
      row.zIndex = -z;
      row.alpha = clamp(Math.min((z - .4) * 4, (4.9 - z) / 3.8)) * (act ? .61 : .72);
    });
  }

  private moveRelics(act: number, progress: number, travel: number) {
    // 近景从两侧飞过，中心保留给敌人与自机。三幕少数物体逆向漂移。
    const density = [0, clamp((progress - .18) * 1.2) * 11, 15 + 5 * progress, 21 + 11 * progress][act];
    this.debris.visible = density > 0;
    if (!this.debris.visible) return;
    this.debris.children.forEach((node, i) => {
      node.visible = i < density;
      if (!node.visible) return;
      const side = i % 2 ? -1 : 1;
      const path = act === 2 && i % 3 === 0 ? -travel : travel;
      const u = ((act * .26 + i * .618 + path * (.16 + i % 4 * .021)) % 1 + 1) % 1;
      const z = 1 / (1.6 - u * 1.16);
      const x = W / 2 + side * ((120 + i % 5 * 16) * z + 10 * Math.sin(this.time * .6 + i));
      const y = HORIZON[act] + (i * 119 % 296 - 148) * z + 18 * Math.cos(this.time * .54 + i);
      node.position.set(x, y);
      node.rotation = Math.sin(this.time * .4 + i * 17) * .64 + (i % 6 === 2 ? .5 : 0);
      node.scale.set(z * (.38 + (i % 3) * .16));
      node.alpha = clamp(Math.min(u, 1 - u) * 6) * clamp(density - i) * .84;
    });
  }
}
