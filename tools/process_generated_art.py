from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "vibe_images"
OUT = ROOT / "public" / "art"

# 自机像素绘改由 tools/build_player_sprite.py 单独处理（源图是品红底，
# 需要另一套抠图规则），这里不再重复处理，避免旧源图覆盖成品。
SPRITES: dict[str, tuple[str, int]] = {}

# (源文件, 目标尺寸, 横向偏移, 是否镜像)
#
# 对话画面的站位是固定的：**自机在左、敌人在右**。
# 因此朝向也是固定的：
#   自机 —— 必须朝右，望向画面中央（敌人那边）
#   敌人 —— 必须朝左，望向画面中央（自机那边）
#
# 源图朝哪边，就用这个开关扳回来。判断以作者的肉眼为准。
# 2026-12-15 换低多面体卡通稿后复核：
#   妹红（叉腰不耐烦）：脸朝右 → 不翻
#   千亦：脸朝左 → 不翻
#   贝子：脸朝左 → 不翻
PORTRAITS = {
    "chara/chara_mokou.png": (
        "mokou-lowpoly-cartoon-clean-hand-on-hip-impatient_1797303249829_8faad265.png",
        (600, 900), 0, False,
    ),
    "enemy/enemy_chiyi.png": (
        "tenkyuu-chimata-cartoon-v3_1797303456715_33efe8a3.png",
        (700, 1000), 0, False,
    ),
    "enemy/enemy_beizi.png": (
        "watari-beizi-cartoon-portrait-v3_1797303617586_ecb400d3.png",
        (700, 1000), 0, False,
    ),
}


def white_background_alpha(im: Image.Image, soft: bool) -> Image.Image:
    rgba = np.asarray(im.convert("RGBA")).copy()
    rgb = rgba[..., :3].astype(np.int16)
    minimum = rgb.min(axis=2)
    maximum = rgb.max(axis=2)
    threshold = 245 if soft else 222
    spread = 24 if soft else 42
    candidate = (minimum > threshold) & ((maximum - minimum) < spread)
    seeds = np.zeros(candidate.shape, dtype=bool)
    seeds[0, :] = candidate[0, :]
    seeds[-1, :] = candidate[-1, :]
    seeds[:, 0] = candidate[:, 0]
    seeds[:, -1] = candidate[:, -1]
    background = ndimage.binary_propagation(seeds, mask=candidate)
    alpha = np.where(background, 0, 255).astype(np.uint8)
    if soft:
        edge = ndimage.binary_dilation(background, iterations=1) & ~background
        softness = np.clip((255 - minimum) * 255 / 45, 0, 255).astype(np.uint8)
        alpha[edge] = np.minimum(alpha[edge], softness[edge])
    rgba[..., 3] = alpha
    return Image.fromarray(rgba, "RGBA")


def crop_alpha(im: Image.Image, threshold: int = 8) -> Image.Image:
    """按最大的一块不透明区域裁切。

    直接取 alpha 的 bbox 会被零星近白噪点带偏：千亦那张白底里残留了
    十来个 244~249 的像素，bbox 从 781×977 被拉到 1230×1024，
    人物缩进画布后只剩一半大小。按主连通域裁切不受这些噪点影响。
    """
    solid = np.asarray(im.getchannel("A")) > threshold
    lab, n = ndimage.label(solid)
    if n == 0:
        raise ValueError("No foreground found")
    sizes = ndimage.sum(solid, lab, index=np.arange(1, n + 1))
    main = int(np.argmax(sizes)) + 1
    ys, xs = np.where(lab == main)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def process_sprite(source: Path, target: int) -> Image.Image:
    im = Image.open(source).convert("RGBA")
    w, h = im.size
    clear = Image.new("RGBA", im.size, (255, 255, 255, 255))
    mask = Image.new("L", im.size, 0)
    mask_arr = np.asarray(mask).copy()
    mask_arr[int(h * 0.89):, int(w * 0.84):] = 255
    im = Image.composite(clear, im, Image.fromarray(mask_arr, "L"))
    im = crop_alpha(white_background_alpha(im, soft=False), 128)
    base = target // 2
    im.thumbnail((base - 2, base - 2), Image.Resampling.NEAREST)
    canvas = Image.new("RGBA", (base, base), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((base - im.width) // 2, (base - im.height) // 2))
    alpha = canvas.getchannel("A")
    quantized = canvas.convert("RGB").quantize(colors=15, method=Image.Quantize.MEDIANCUT).convert("RGBA")
    quantized.putalpha(alpha.point(lambda a: 255 if a >= 128 else 0))
    return quantized.resize((target, target), Image.Resampling.NEAREST)


def process_portrait(source: Path, size: tuple[int, int], x_shift: int,
                     flip: bool = False) -> Image.Image:
    im = crop_alpha(white_background_alpha(Image.open(source), soft=True))
    # 镜像放在裁切之后：alpha bbox 已经定好，翻过来尺寸不变。
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    im.thumbnail((size[0] - 24, size[1] - 24), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", size, (0, 0, 0, 0))
    x = (size[0] - im.width) // 2 + x_shift
    y = size[1] - im.height - 12
    canvas.alpha_composite(im, (x, y))
    return canvas


def process_title() -> Image.Image:
    im = Image.open(SOURCE / "title_bg_dark_tower_v2_1797316673720_c47363a4.png").convert("RGB")
    w, _ = im.size
    cropped = im.crop((0, 0, w, 960))
    target_ratio = 16 / 9
    crop_w = round(cropped.height * target_ratio)
    left = (cropped.width - crop_w) // 2
    cropped = cropped.crop((left, 0, left + crop_w, cropped.height))
    return cropped.resize((1920, 1080), Image.Resampling.LANCZOS)


def make_preview(images: dict[str, Image.Image]) -> None:
    tile = 192
    preview = Image.new("RGB", (tile * 4, tile * 2), (10, 12, 26))
    for index, (name, im) in enumerate(images.items()):
        enlarged = im.resize((160, 160), Image.Resampling.NEAREST)
        x = (index % 4) * tile + 16
        y = (index // 4) * tile + 16
        preview.paste(enlarged, (x, y), enlarged)
    preview.save(ROOT / "docs" / "art" / "_pixel_preview.png")


def main() -> None:
    for folder in ("pixel", "chara", "enemy", "ui"):
        (OUT / folder).mkdir(parents=True, exist_ok=True)
    processed = {}
    # 源图可能被作者移除（例如敌人像素绘改为自行处理）。
    # 缺源就跳过，保留 public/art 里已有的成品，不报错中断。
    for name, (filename, target) in SPRITES.items():
        source = SOURCE / filename
        if not source.exists():
            print(f"[skip] 缺少源图：{filename}")
            continue
        im = process_sprite(source, target)
        im.save(OUT / "pixel" / f"{name}.png")
        processed[name] = im
    for relative, (filename, size, shift, flip) in PORTRAITS.items():
        source = SOURCE / filename
        if not source.exists():
            print(f"[skip] 缺少源图：{filename}")
            continue
        process_portrait(source, size, shift, flip).save(OUT / relative)
    title_source = SOURCE / "title_bg_dark_tower_v2_1797316673720_c47363a4.png"
    if title_source.exists():
        process_title().save(OUT / "ui" / "title_bg.png")
    if processed:
        make_preview(processed)


if __name__ == "__main__":
    main()
