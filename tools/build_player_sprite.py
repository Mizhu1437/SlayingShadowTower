"""
把生图得到自机像素绘处理成 48×48 的透明精灵。

生成结果的问题：
  1. 背景不是透明的，是一块带渐变的紫色或品红
  2. 右下角有"AI生成"水印

处理链路：
  1. 按颜色规则选出像背景的连通块，只保留面积够大的，变透明
     （蓝紫、品红两种底色都支持，不允许跨越人物描边）
  2. 移除面积过小的孤立不透明块 —— 水印、噪点都在这一步清掉
  3. 裁到人物包围盒，按最大边等比放进 48×48
  4. 缩小用 LANCZOS 再量化到少量颜色，保持像素画观感
"""

from __future__ import annotations

import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "vibe_images" / "mokou_back_sprite_clean_1797317027249_aba2d076.png"
OUT = ROOT / "public" / "art" / "pixel" / "pixel_player.png"

TARGET = 48
# flood fill 的相邻容差（允许背景渐变）
STEP_TOL = 42
# 与边缘参考色的最大距离（防止漏进人物内部）
MAX_DIST = 165


def flood_background(rgb: np.ndarray) -> np.ndarray:
    """
    返回布尔掩码：True 表示背景。

    为什么不用纯 flood fill：生成图的紫色背景带渐变和横纹，
    相邻像素色差经常超过容差，flood fill 会在中途断掉，抠不干净
    （实测只抠掉 30%，剩下大片紫底）。

    改成「颜色规则 + 连通性」两步：
      1. 先把所有"像紫色"的像素选出来 —— 背景是明显的蓝紫，
         而人物是银白/赤红/肤色，与紫色的方向完全不同
      2. 再从四边 flood fill，只保留与画面边缘连通的那部分紫色
         （防止人物内部万一有紫色也被抠掉）

    最后再膨胀两像素，吃掉人物边缘那圈紫色抗锯齿。
    """
    from scipy import ndimage

    f = rgb.astype(np.int16)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]

    # 背景色可能是蓝紫，也可能是品红/粉（这次生图给的品红）：
    # 两者共同的判据是「红蓝都显著高于绿」。人物是银白/赤红/肤色，
    # 白发的三个通道接近、红橙发梢的蓝很低、肤色差不够大，都不会被误选。
    purple = (b - g > 48) & (b >= r - 6) & (b > 70)
    magenta = (r - g > 80) & (b - g > 80) & (r > 120) & (b > 90)
    background_color = purple | magenta

    # 保留所有面积足够大的背景色连通块。
    #
    # 一开始只保留"与边缘连通"的洋红，结果两腿之间那块紫底进不去，
    # 缩到 48px 后变成一条紫色竖条。人物身上没有大面积紫色，
    # 所以这里改用面积阈值 —— 既能清掉腿间的底，又不会误伤细节。
    lab, n = ndimage.label(background_color)
    if n == 0:
        return np.zeros(background_color.shape, dtype=bool)

    sizes = ndimage.sum(background_color, lab, index=np.arange(1, n + 1))
    keep = [i + 1 for i, sz in enumerate(sizes) if sz >= 400]
    if not keep:
        return np.zeros(background_color.shape, dtype=bool)

    bg = np.isin(lab, keep)

    # 膨胀 2px 吃掉边缘紫边
    bg = ndimage.binary_dilation(bg, iterations=2)
    return bg


def remove_small_islands(alpha: np.ndarray, min_area: int) -> np.ndarray:
    """把面积过小的不透明连通块整体变透明。"""
    h, w = alpha.shape
    solid = alpha > 40
    seen = np.zeros((h, w), dtype=bool)
    out = alpha.copy()

    for y0 in range(h):
        for x0 in range(w):
            if not solid[y0, x0] or seen[y0, x0]:
                continue
            # BFS 收集这一块
            comp = []
            q = deque([(y0, x0)])
            seen[y0, x0] = True
            while q:
                y, x = q.popleft()
                comp.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) < min_area:
                for y, x in comp:
                    out[y, x] = 0

    return out


def main() -> int:
    if not SRC.exists():
        print(f"缺少源图：{SRC}")
        return 2

    im = Image.open(SRC).convert("RGB")
    rgb = np.asarray(im)

    print("[1/4] flood fill 抠背景 …")
    is_bg = flood_background(rgb)
    print(f"      背景占比 {is_bg.mean() * 100:.1f}%")

    rgba = np.dstack([rgb, np.where(is_bg, 0, 255).astype(np.uint8)])
    alpha = rgba[..., 3]

    print("[2/4] 清理孤立小块 …")
    alpha = remove_small_islands(alpha, min_area=1200)
    rgba[..., 3] = alpha

    out = Image.fromarray(rgba, "RGBA")

    print("[3/4] 裁到人物包围盒 …")
    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    w, h = out.size
    print(f"      人物区域 {w}×{h}")

    print("[4/4] 缩放 …")
    # 等比放进 TARGET×TARGET，留 4% 边距
    pad = int(TARGET * 0.04)
    inner = TARGET - pad * 2
    scale = inner / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    small = out.resize((nw, nh), Image.Resampling.LANCZOS)

    # 量化颜色到像素画级别。
    #
    # 从插画缩小会带出大量抗锯齿过渡色（实测 816 种），
    # 那不是像素画，放进游戏里会糊成一团。压到 32 色以内，
    # 每个色块都是实色，才有像素画的硬边观感。
    a = np.asarray(small).copy()
    a[..., 3] = np.where(a[..., 3] > 110, 255, 0)

    # 先把透明像素的 RGB 拉成白色，避免量化时把紫底混进来
    opaque = a[..., 3] > 0
    a[~opaque, 0:3] = 255

    rgb = Image.fromarray(a[..., 0:3], "RGB")
    q = rgb.quantize(colors=32, method=Image.Quantize.FASTOCTREE).convert("RGB")
    a[..., 0:3] = np.asarray(q)

    # 透明像素恢复成全透明黑，避免某些渲染器出现白边
    a[~opaque] = 0

    canvas = Image.new("RGBA", (TARGET, TARGET), (0, 0, 0, 0))
    canvas.paste(Image.fromarray(a, "RGBA"), ((TARGET - nw) // 2, (TARGET - nh) // 2))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(OUT)
    print(f"[ok] {OUT.name}  {TARGET}×{TARGET}")
    return 0


if __name__ == "__main__":
    sys.exit(main())