"""把生成的妖精图抠成透明底像素贴图。

背景是纯品红，用颜色规则 + 面积阈值抠掉。
翅膀是半透明的浅蓝，边缘有一圈品红描边，
所以抠完要再做一次边缘清理。
"""

from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "vibe_images" / "fairy-enemy-sprite-v2_1797317134494_1992db7d.png"
OUT = ROOT / "public" / "art" / "pixel" / "pixel_fairy.png"

# 品红背景的特征：R 和 B 都很高，G 很低
TARGET = 48
MAX_COLORS = 48


im = Image.open(SRC).convert("RGBA")
rgb = np.asarray(im)[..., :3].astype(np.int16)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]

# 1. 颜色规则抠背景
magenta = (r > 170) & (b > 170) & (g < 110) & (r - g > 90) & (b - g > 90)

lab, n = ndimage.label(magenta)
if n == 0:
    print("WARN 没找到品红背景")
    bg = np.zeros(magenta.shape, dtype=bool)
else:
    sizes = ndimage.sum(magenta, lab, index=np.arange(1, n + 1))
    keep = [i + 1 for i, sz in enumerate(sizes) if sz >= 800]
    bg = np.isin(lab, keep) if keep else np.zeros(magenta.shape, dtype=bool)
    bg = ndimage.binary_dilation(bg, iterations=2)

alpha = np.where(bg, 0, 255).astype(np.uint8)

# 2. 清理孤立小块（含右下角水印）
clean = np.where(alpha > 40, 1, 0).astype(np.uint8)
lab2, n2 = ndimage.label(clean)
if n2 > 0:
    sizes2 = ndimage.sum(clean, lab2, index=np.arange(1, n2 + 1))
    main = int(np.argmax(sizes2)) + 1
    keep2 = [i + 1 for i, sz in enumerate(sizes2) if sz >= 2500]
    if main not in keep2:
        keep2.append(main)
    alpha = np.where(np.isin(lab2, keep2), alpha, 0).astype(np.uint8)

# 3. 裁到包围盒
ys, xs = np.nonzero(alpha)
if len(ys) == 0:
    raise SystemExit("抠完什么都没有")
y0, y1 = ys.min(), ys.max() + 1
x0, x1 = xs.min(), xs.max() + 1

a = np.dstack([rgb.astype(np.uint8), alpha])[y0:y1, x0:x1]
print(f"bbox {x1 - x0}x{y1 - y0}")

# 4. 缩放 + 量化
body = Image.fromarray(a, "RGBA")
pad = 2
inner = TARGET - pad * 2
scale = inner / max(body.size)
nw = max(1, round(body.size[0] * scale))
nh = max(1, round(body.size[1] * scale))
small = body.resize((nw, nh), Image.Resampling.LANCZOS)

arr = np.asarray(small).copy()
arr[..., 3] = np.where(arr[..., 3] > 96, 255, 0)
opaque = arr[..., 3] > 0
arr[~opaque, 0:3] = 255
q = Image.fromarray(arr[..., 0:3], "RGB").quantize(
    colors=MAX_COLORS, method=Image.Quantize.FASTOCTREE
).convert("RGB")
arr[..., 0:3] = np.asarray(q)
arr[~opaque] = 0

canvas = Image.new("RGBA", (TARGET, TARGET), (0, 0, 0, 0))
canvas.paste(
    Image.fromarray(arr, "RGBA"),
    ((TARGET - nw) // 2, (TARGET - nh) // 2),
)

OUT.parent.mkdir(parents=True, exist_ok=True)
canvas.save(OUT)
print(f"ok {OUT.name} {TARGET}x{TARGET} colors={len(set(map(tuple, np.asarray(canvas).reshape(-1, 4))))}")
