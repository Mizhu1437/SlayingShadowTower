"""把生成的侧边装饰处理成 HUD 状态区背景：裁掉右下角水印 + 缩放。"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "vibe_images" / "hud-side-panel-clean_1797316928200_60f80420.png"
OUT = ROOT / "public" / "art" / "ui" / "hud_side.png"

im = Image.open(SRC).convert("RGB")
w, h = im.size

# 水印落在右下角；裁掉底部 48px 即可，右侧的金色描边要保留
im = im.crop((0, 0, w, h - 48))

# 竖向装饰带：宽度窄一些，高度拉满
target_w, target_h = 320, 880
im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)

OUT.parent.mkdir(parents=True, exist_ok=True)
im.save(OUT)
print(f"已输出 {OUT.name}  {im.size[0]}x{im.size[1]}")
