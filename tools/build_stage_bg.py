"""
把 qoderclicn 生成的 1024×1536 背景处理成游戏可用的 384×768 无缝背景。

三步：
  1. 居中裁 768×1536（去掉左右，顺带裁掉右下角的"AI生成"水印）
  2. 缩放到 384×768
  3. 纵向无缝：把上下边缘往一个中间色收敛，消除循环拼接时的接缝

为什么用"向中间色收敛"而不是直接硬拼：
背景是 TilingSprite 上下循环滚动的，首尾行色差大会看到一条明显的横线。
把两侧边缘压向同一个颜色，接缝就消失了；代价只是边缘几十像素变平 ——
而那里本来就是雾/夜空，压平反而更自然。
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "vibe_images"
OUT = ROOT / "public" / "art" / "stages"

# 源图 → 输出名
JOBS = {
    "act1_far": "lowpoly_pagoda_night_bg_final_1797316160600_8a0d7cc5.png",
    "act2_far": "tower_interior_bg_v7_1797316371006_567975f4.png",
    "act3_far": "tower_deep_layer_bg_v2_1797316440779_799823d5.png",
    "act4_far": "tower_dawn_lowpoly_bg_v4_1797316573040_08cbf69c.png",
}

W, H = 384, 768
BAND = 96          # 边缘收敛的宽度（像素）
STRENGTH = 0.92    # 边缘处的收敛强度

# 每幕的整体亮度系数。
#
# 第四幕的生成结果是最亮的（浮空城 + 落日），弹幕在它上面几乎看不清。
# 其余三幕本来就压得够暗，系数保持 1。
BRIGHTNESS = {
    "act1_far": 1.00,
    "act2_far": 1.00,
    "act3_far": 1.00,
    "act4_far": 0.78,
}


def to_seamless(im: Image.Image) -> Image.Image:
    """把上下边缘往中间色收敛，使纵向循环无明显接缝。"""
    a = np.asarray(im.convert("RGB")).astype(np.float32)

    top_row = a[:8].mean(axis=(0, 1))
    bot_row = a[-8:].mean(axis=(0, 1))
    mid = (top_row + bot_row) / 2.0

    h = a.shape[0]
    # 顶部：alpha 从 STRENGTH 线性衰减到 0
    for y in range(BAND):
        t = y / (BAND - 1)
        alpha = STRENGTH * (1.0 - t) ** 1.6
        a[y] = a[y] * (1 - alpha) + mid * alpha

    # 底部：对称
    for y in range(BAND):
        idx = h - 1 - y
        t = y / (BAND - 1)
        alpha = STRENGTH * (1.0 - t) ** 1.6
        a[idx] = a[idx] * (1 - alpha) + mid * alpha

    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB")


def darken_bottom(im: Image.Image, floor: float = 0.45) -> Image.Image:
    """
    把画面下半部逐渐压暗。

    这是整个项目的既有原则（见 stage_acts.py 的设计说明）：
    明亮只能放在上部/远处，战斗区始终压暗，否则弹幕读不出来。
    生成式素材不会有这个概念，必须事后补上。

    floor = 最低亮度比例（画面最底端保留多少）。
    """
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    h = a.shape[0]
    start = 0.45

    ramp = np.ones(h, dtype=np.float32)
    for y in range(h):
        t = y / (h - 1)
        if t > start:
            k = (t - start) / (1.0 - start)
            ramp[y] = 1.0 - k * (1.0 - floor)

    a = a * ramp[:, None, None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB")


def process(name: str, src: Path) -> Image.Image:
    im = Image.open(src).convert("RGB")
    w, h = im.size

    # 1. 居中裁成 1:2（宽度减半，高度不变）
    target_w = h // 2
    left = (w - target_w) // 2
    im = im.crop((left, 0, left + target_w, h))

    # 2. 缩放到目标尺寸
    im = im.resize((W, H), Image.Resampling.LANCZOS)

    # 2b. 按幕调亮度
    mul = BRIGHTNESS.get(name, 1.0)
    if mul != 1.0:
        a = np.asarray(im).astype(np.float32) * mul
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB")

    # 3. 压暗战斗区（弹幕可读性）
    im = darken_bottom(im)

    # 4. 无缝
    return to_seamless(im)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    done = 0
    for name, filename in JOBS.items():
        src = SRC / filename
        if not src.exists():
            print(f"[skip] 缺少源图：{filename}")
            continue
        out = process(name, src)
        out.save(OUT / f"{name}.png")
        print(f"[ok] {name}.png  {out.size[0]}x{out.size[1]}")
        done += 1
    print(f"\n完成 {done}/{len(JOBS)}")
    return 0 if done == len(JOBS) else 1


if __name__ == "__main__":
    sys.exit(main())