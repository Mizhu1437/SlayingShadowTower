"""把生成的和风纹样处理成菜单背景：裁掉右下角水印 + 缩放。"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "vibe_images" / "lowpoly-seigaiha-bg-v3_1797316851128_eaa2b047.png"
OUT = ROOT / "public" / "art" / "ui" / "menu_pattern.png"

im = Image.open(SRC).convert("RGB")
w, h = im.size

# 居中裁 960×960：右下角的「AI生成」水印会落在裁切线之外
side = 960
left = (w - side) // 2
top = (h - side) // 2
im = im.crop((left, top, left + side, top + side))

# 放大到 1600 便于 cover 铺满大屏
im = im.resize((1600, 1600), Image.Resampling.LANCZOS)

OUT.parent.mkdir(parents=True, exist_ok=True)
im.save(OUT)
print(f"已输出 {OUT.name}  {im.size[0]}x{im.size[1]}")
