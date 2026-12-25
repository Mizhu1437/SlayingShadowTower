import { Container, Graphics, Text } from 'pixi.js';
import { Rng } from '../core/rng';

// 同一深度的物件只在建场时绘制一次。坐标相对地面中心，向上为负。
function pine(g: Graphics, x: number, y: number, h: number, rng: Rng) {
  const ink = 0x10152c;
  g.rect(x - .7, y - h, 1.4, h + 2).fill(ink);
  // 侧枝下垂，保留枝梢间的缺口，避免近处树林形成连续锯齿。
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 13; j++) {
      const v = j / 15;
      const base = y - h * (1 - v);
      const span = sign * h * (.025 + v * .21) * rng.range(.64, 1.21);
      const tip = base + h * rng.range(.055, .145);
      g.poly([x, base, x + span * .7, tip, x + span, tip + 1,
        x + span * .73, tip + 2, x + span * .81, tip + 4,
        x + span * .42, tip + 1, x + span * .52, tip + 4, x, base + h * .1]).fill(ink);
    }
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

/** 水面近景和石道两边的灯。纵向坐标取地面为零，透视由背景层统一处理。 */
export function sceneryRow(act: number, index: number): Graphics {
  const g = new Graphics();
  const rng = new Rng(9741 * (act + 1) + index);
  for (const side of [-1, 1]) {
    const x = side * (act === 1 ? 122 : rng.range(125, 172));
    if (act === 0) {
      const a = x - side * 10;
      g.poly([a, 0, x + side * 24, -8, x + side * 88, -20, x + side * 92, 4, x, 2]).fill(0x151a30);
      for (let i = 1; i <= 6; i++) pine(g, x + side * i * 11, -i * 2, rng.range(18, 58), rng);
      if (index % 3 === 0) {
        lantern(g, x + side * 8);
        for (let j = 0; j < 6; j++) g.rect(x + side * 8 - rng.range(2, 5), 2 * j, rng.range(6, 12), .8)
          .fill({ color: 0xffbc81, alpha: .59 - j * .08 });
      }
    } else if (act === 1) {
      // 地砖缝与两侧的黄铜灯座。与远景共用一个消失点。
      g.moveTo(0, 0).lineTo(x, 0).stroke({ color: 0xa4c7cc, width: .7, alpha: .52 });
      g.rect(x - 5, -2, 10, 3).fill(0xcca472);
      if (index % 4 === 0) {
        g.poly([x-13, 0, x-8, -7, x-4, -48, x+4, -48, x+8, -7, x+13, 0]).fill(0x19232e);
        g.rect(x-3, -45, 1, 38).fill(0xad8550);
        g.rect(x-9, -48, 18, 3).fill(0xcc9655);
        g.poly([x, -71, x-5, -53, x, -48, x+5, -53]).fill(0xffcd85);
        for (const r of [22, 15, 9]) g.circle(x, -54, r).fill({ color: 0xffbf67, alpha: .12 });
      }
    }
  }
  return g;
}

const headlines = ['明日才有昨日的晴天', '今日特报　山顶失踪', '此页故意留白', '山中已无第二座山'];

/** 外界来物沿画框边缘掠过。每件只构造一次，较小的纸片只画排版线。 */
export function relic(i: number): Container {
  const node = new Container();
  const g = node.addChild(new Graphics());
  const kind = i % 8 === 2 && i !== 10 ? 3 : i % 8;
  const ink = 0x312d43;
  if (kind === 0 || kind === 5) {
    g.rect(-23, -30, 46, 60).fill(0xffedcc);
    g.rect(-20, -17, 40, .8).fill(ink);
    g.rect(-19, -13, 16, 16).fill(0x7a6871);
    g.poly([-19, 3, -13, -9, -10, -4, -7, -8, -3, 3]).fill(0xd5b59d);
    for (let j = 0; j < 13; j++) {
      g.rect(1, -13 + j * 3, 18 - j % 3, .8).fill(0x746577);
      if (j > 6) g.rect(-19, -13 + j * 3, 17, .8).fill(0x635d69);
    }
    const title = node.addChild(new Text({ text: headlines[Math.floor(i / 4) % 4],
      style: { fontFamily: 'serif', fontWeight: 'bold', fontSize: 18, fill: ink } }));
    title.scale.set(38 / title.width);
    title.position.set(-19, -26);
  } else if (kind === 1) {
    // 不带真实地名的打孔车票
    g.rect(-23, -10, 46, 20).fill(0xe6ba9c);
    g.rect(-23, 3, 46, 3).fill(0x844859);
    g.circle(-17, -3, 3).stroke({ width: 1, color: ink });
    for (let j = 0; j < 9; j++) g.rect(-8 + j*3, -7, j%2 + .65, 7).fill(ink);
  } else if (kind === 2) {
    // 没有街道的交通信号灯
    g.rect(-2, 12, 4, 37).fill(ink);
    g.roundRect(-9, -24, 18, 48, 5).fill(ink);
    [0xd55550, 0x9e774e, 0x458782].forEach((c, j) => g.circle(0, j * 14 - 14, 5).fill(c));
  } else if (kind === 3 || kind === 6) {
    // 断墙的切面
    g.poly([-24,-6, 9,-23, 19,-20, 24,4, -7,32, -21,23]).fill(0x28273d);
    g.poly([-24,-6, 9,-23, 19,-20, -11,3]).fill(0xc9b6ae);
    g.poly([-24,-6, -11,3, -7,32, -21,23]).fill(0x776881);
  } else if (kind === 4) {
    g.rect(-13,-14,26,28).fill(0xffefd0);
    g.rect(-11,-12,22,18).fill(0x89a6be);
    g.circle(6,-8,2.8).fill(0xffdda4);
    g.poly([-11,6, -4,-8, 0,-3, 4,-6, 11,6]).fill(ink);
  } else {
    // 棋盘的一角
    g.rect(-15,-15,30,30).fill(0xe1bd8a);
    for (let j=0; j<16; j++) if ((j + Math.floor(j / 4)) % 2)
      g.rect(-15 + j%4 * 7.5, -15 + Math.floor(j/4) * 7.5, 7.5, 7.5).fill(ink);
  }
  return node;
}
