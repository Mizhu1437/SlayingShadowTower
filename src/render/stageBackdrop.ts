import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { FIELD_W as W, FIELD_H as H } from '../core/world';
import { Rng } from '../core/rng';
import { sceneryRow } from './scenery';

const ROWS = 14;
const DEPTH = 5.6;
const HORIZON = 215;
const SPEED = [.235, .185, .205, .26];
const SKY = [0xaca3ff, 0x8ecaff, 0xca8fff, 0xffad6e];
const WATER = [0x292958, 0x152955, 0x281745, 0x472337];

function makeScene(act: number) {
  const root = new Container();
  const sky = new Graphics();
  if (act === 0) {
    // 同心薄光与水面反光呼应，亮度由最上层静止遮罩统一限制。
    for (let r = 92; r >= 21; r -= 4) {
      sky.circle(156, 85, r).fill({ color: 0xab97ff, alpha: .023 });
    }
    sky.circle(156, 85, 23).fill(0xa198d6);
    sky.circle(156, 85, 30).stroke({ color: 0xdbc9ff, alpha: .36, width: .6 });
    sky.poly([114, 92, 155, 89, 207, 95, 137, 97]).fill(0x675da1);
    sky.poly([105, 99, 166, 96, 183, 100]).fill(0x534687);
  }
  const floor = new Graphics();
  // 水面从雾中浮出，越接近镜头越暗。镜廊两侧的线指向同一个消失点。
  for (let i = 0; i < 40; i++) {
    const y = HORIZON + i * 6;
    floor.rect(0, y, W, 6).fill({ color: WATER[act], alpha: Math.min(.92, i / 18) });
  }
  if (act === 1) {
    for (const x of [-98, -88, -39, 39, 88, 98]) {
      floor.poly([W / 2, HORIZON, W / 2 + x * 2, H, W / 2 + x * 2 + 3, H])
        .fill({ color: SKY[act], alpha: .28 });
    }
  }
  root.addChild(sky, floor);
  const reflection = new Container();
  if (act !== 1) {
    const rng = new Rng(1717);
    for (let i = 0; i < 84; i++) {
      const glint = new Sprite(Texture.WHITE);
      glint.anchor.set(.5);
      glint.tint = SKY[act];
      glint.width = rng.range(2, 25);
      glint.height = rng.range(.35, 1.35);
      reflection.addChild(glint);
    }
    root.addChild(reflection);
  }
  const lane = new Container();
  lane.sortableChildren = true;
  const rows = Array.from({ length: ROWS }, (_, i) => lane.addChild(sceneryRow(act, i)));
  root.addChild(lane);
  // 远处的建筑融入薄雾，近处保持深色剪影。
  const fog = new Graphics();
  for (let i = 0; i < 38; i++) {
    fog.rect(0, HORIZON - 45 + i * 4, W, 4)
      .fill({ color: SKY[act], alpha: .14 * Math.exp(-(((i - 18) / 8) ** 2)) });
  }
  root.addChild(fog);
  return { root, sky, rows, reflection };
}

/** 单幅远景不平铺。中景按深度投影，近处的行在视野外回收，远处在雾中淡入。 */
export class StageBackdrop {
  readonly root = new Container({ label: 'backdrop' });
  private readonly far = new Sprite();
  private readonly veil = new Sprite();
  private readonly cache: { far: Texture; overlay: Texture }[] = [];
  private readonly scenes = SPEED.map((_, act) => makeScene(act));
  private readonly dust = new Container();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private currentAct = -1;
  private time = 0;

  async preload(): Promise<void> {
    await Promise.all(SPEED.map(async (_, i) => {
      const path = `${import.meta.env.BASE_URL}art/stages/act${i + 1}_`;
      const [far, overlay] = await Promise.all(['far', 'overlay'].map(
        layer => Assets.load<Texture>(`${path}${layer}.png`),
      ));
      this.cache[i] = { far, overlay };
    }));
  }

  build(): void {
    this.far.anchor.set(.5);
    this.root.addChild(this.far);
    for (const scene of this.scenes) {
      scene.root.visible = false;
      this.root.addChild(scene.root);
    }
    const rng = new Rng(1624);
    for (let i = 0; i < 62; i++) {
      const star = new Sprite(Texture.WHITE);
      star.anchor.set(.5);
      star.width = rng.range(.4, 1.25);
      star.height = star.width * rng.range(1.1, 3);
      star.alpha = rng.range(.14, .54);
      this.dust.addChild(star);
    }
    this.root.addChild(this.dust, this.veil);
    const clip = new Graphics().rect(0, 0, W, H).fill(0xffffff);
    this.root.addChild(clip);
    this.root.mask = clip;
    this.update(0, 0);
  }

  reset(): void {
    this.currentAct = -1;
    this.time = 0;
  }

  update(act: number, dt: number): void {
    if (act !== this.currentAct) {
      const { far, overlay } = this.cache[act];
      this.far.texture = far;
      this.veil.texture = overlay;
      this.veil.alpha = act === 1 ? 1 : .84;
      this.dust.tint = SKY[act];
      this.scenes.forEach((scene, i) => { scene.root.visible = i === act; });
      this.currentAct = act;
      this.time = 0;
    } else if (dt === 0) return;

    this.time += this.reduced.matches ? 0 : dt;
    const t = this.time;
    const approach = 1 - Math.exp(-t / 65);
    this.far.scale.set(1.06 + approach * .17);
    this.far.position.set(W / 2 + 6 * Math.sin(t * .09), 184 - approach * 24);

    const { sky, rows, reflection } = this.scenes[act];
    sky.x = 2 * Math.sin(t * .09);
    const travel = t * SPEED[act];
    reflection.children.forEach((glint, i) => {
      const depth = .45 + (i * .783 + 3 - travel % 3) % 3;
      const offset = Math.sin(i * 47) * (i % 3 ? 17 : 104);
      glint.position.set((act === 0 ? 156 : W / 2) + offset / depth, HORIZON + 117 / depth);
      glint.alpha = Math.min(.18, (3.45 - depth) * .14) * (.65 + .35 * Math.sin(t * 2 + i));
    });
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const z = .4 + ((i + .5) * DEPTH / ROWS + DEPTH - travel % DEPTH) % DEPTH;
      row.visible = z < 4.9;
      if (!row.visible) continue;
      const drift = act === 2 ? 9 * Math.sin(t * .64 + i * 7) : 0;
      row.position.set(W / 2, HORIZON + (117 + drift) / z);
      row.scale.set(1 / z);
      row.zIndex = -z;
      row.alpha = Math.max(0, Math.min(1, (z - .4) / .18, (4.9 - z) / 3.8));
    }
    this.dust.children.forEach((star, i) => {
      const speed = 14 + i % 6 * 9;
      star.position.set((i * 137) % W + 7 * Math.sin(t * .6 + i),
        (i * 71 + t * speed) % (H + 12) - 6);
    });
  }
}
