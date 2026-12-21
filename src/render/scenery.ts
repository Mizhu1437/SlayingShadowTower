import { Graphics } from 'pixi.js';
import { Rng } from '../core/rng';

// 同一深度的物件只在建场时绘制一次。坐标相对地面中心，向上为负。
const palettes = [
  [0x191933, 0x373969, 0x6766a3, 0xffbb78],
  [0x0c1735, 0x233967, 0x4f81ad, 0x8ee7ff],
  [0x1f1334, 0x462667, 0x996cc4, 0xd6a7f8],
  [0x21172e, 0x573246, 0xaf6261, 0xffad58],
];

function pine(g: Graphics, x: number, y: number, h: number) {
  for (let i = 1; i <= 3; i++) {
    const w = h * (.075 + i * .052);
    const top = y - h + i * h * .21;
    const base = top + h * .44;
    g.poly([x, top, x - w, base, x + w, base - 4]).fill(0x12132c);
    g.poly([x, top, x - w, base, x - w * .34, base - 5]).fill(0x30315a);
  }
}

function lantern(g: Graphics, x: number) {
  g.rect(x - 2, -35, 4, 36).fill(0x1a1730);
  g.rect(x - 6, -43, 12, 12).fill(0x382944);
  g.rect(x - 4, -41, 8, 8).fill(0xffac62);
  g.rect(x - 1.4, -41, 2.8, 8).fill(0xffe895);
  g.poly([x - 11, -42, x, -50, x + 11, -42]).fill(0x17152a);
  for (const r of [20, 12, 7]) g.circle(x, -37, r).fill({ color: 0xff9551, alpha: .09 });
}

function shard(g: Graphics, x: number, y: number, w: number, h: number) {
  const lean = Math.sin(x) * w;
  g.poly([x - w, y, x + lean, y - h, x + w, y, x - lean * .5, y + h * .64]).fill(0x402368);
  g.poly([x - w, y, x + lean, y - h, x, y + 3]).fill(0x8651bc);
  g.poly([x - w, y, x, y + 3, x - lean * .5, y + h * .64]).fill(0x603e93);
  g.poly([x, y + 3, x + lean, y - h, x + w, y]).fill(0x624194);
  g.moveTo(x - w, y).lineTo(x + lean, y - h).lineTo(x, y + 3)
    .stroke({ width: .9, color: 0xe1b4ff, alpha: .7 });
}

export function sceneryRow(act: number, index: number): Graphics {
  const g = new Graphics();
  const rng = new Rng(9741 * (act + 1) + index);
  const [shadow, face, rim, light] = palettes[act];
  if (act === 1) {
    // 镜廊的横向石板与嵌线。立柱之间的间隔在投影后自然缩短。
    g.rect(-106, -1, 212, 2).fill({ color: rim, alpha: .36 });
    g.poly([-16, 0, 0, -4, 16, 0, 0, 4]).stroke({ color: rim, width: 1, alpha: .45 });
  } else {
    // 水面、碎镜或霞光的窄切面
    for (let i = 0; i < 9; i++) {
      const x = rng.range(-110, 110), y = rng.range(-6, 7);
      const w = rng.range(6, act === 2 ? 16 : 38);
      g.poly([x - w, y, x + w, y - 1, x + w * .24, y + rng.range(1, 4)])
        .fill({ color: i % 3 ? rim : light, alpha: rng.range(.09, .31) });
    }
  }

  for (const side of [-1, 1]) {
    const x = side * (act === 1 ? 109 : rng.range(96, 155));
    const h = rng.range(55, 119);
    if (act === 1) {
      // 尖拱随立柱一同掠过，避免远处的柱顶出现一排截平的断面。
      g.poly([x - 16, -300, x, -364, x + 16, -300, x + 16, 0, x - 16, 0]).fill(shadow);
      g.poly([x - 16, -300, x, -364, x, -300]).fill(face);
      g.poly([x, -175, x * .76, -224, 0, -286, x * .74, -240, x, -206]).fill(face);
      g.moveTo(x, -175).lineTo(x * .76, -224).lineTo(0, -286)
        .stroke({ color: rim, width: 1.5 });
      g.rect(x - 6, -300, 12, 300).fill(face);
      g.rect(x - side * 14, -300, 2, 300).fill(rim);
      for (const y of [-170, -44, -16, -6]) {
        g.rect(x - 20, y, 40, 8).fill(face);
        g.rect(x - 20, y, 40, 1.5).fill(rim);
      }
      shardBlue(g, x, light);
    } else if (act === 2) {
      shard(g, x, -h, rng.range(12, 29), h * .76);
      shard(g, x + side * 33, -h * .84, 9, 29);
      shard(g, x - side * 28, rng.range(-182, -12), 5, 15);
    } else {
      // 两岸错落的山石。朝向航道的一侧接光。
      const a = x - side * 26, b = x + side * 110;
      g.poly([a, 0, x, -h * .34, b, -h * .51, b, 55, x, 24]).fill(shadow);
      g.poly([a, 0, x, -h * .34, b, -h * .51, x + side * 9, -6]).fill(face);
      g.poly([a, 0, x, -h * .34, x + side * 14, -h * .36]).fill(rim);
      if (act === 0) {
        for (let i = 1; i <= 4; i++) pine(g, x + side * i * 13, -i * 6, rng.range(31, 95));
        if (index % 3 === 0) {
          lantern(g, x - side * 15);
          for (let j = 0; j < 5; j++) {
            const width = rng.range(5, 15);
            g.rect(a - side * j * 2 - width / 2, 2 * j, width, 1)
              .fill({ color: light, alpha: .42 - j * .07 });
          }
        }
      } else {
        const top = -h * 1.74;
        g.poly([x - 19, -6, x - 15, top + 60, x, top, x + 15, top + 60, x + 19, -6]).fill(shadow);
        g.poly([x, top, x + 15, top + 60, x, top + 46]).fill(face);
        g.poly([x, top + 51, x - 2, top + 85, x + 2, top + 85]).fill(light);
        g.rect(x - 19, top + 91, 38, 2).fill(rim);
      }
    }
  }
  return g;
}

function shardBlue(g: Graphics, x: number, color: number) {
  g.poly([x - 7, -96, x, -127, x + 7, -96, x, -65]).fill(color);
  g.poly([x, -127, x + 7, -96, x, -65]).fill(0x497ac1);
}
