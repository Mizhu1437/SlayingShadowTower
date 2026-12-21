"""从本地原始TTF生成游戏字库。来源、许可与命令见public/fonts/README.md。"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/fonts"


def build(source, name, chars, weight=None):
    font = TTFont(source)
    options = subset.Options()
    options.name_IDs += [13, 14]
    selection = subset.Subsetter(options)
    selection.populate(text=chars)
    selection.subset(font)
    if weight:
        instantiateVariableFont(font, {"wght": weight}, inplace=True)
    names = font["name"]
    for item in names.names:
        if item.nameID in (1, 3, 4, 6, 16):
            item.string = name.encode(item.getEncoding())
        if item.nameID in (2, 17):
            item.string = "Regular".encode(item.getEncoding())
    font.flavor = "woff"
    font.save(OUT / (name + ".woff"))
    print(name, len(font.getBestCmap()), "glyphs")


if __name__ == "__main__":
    originals = Path(sys.argv[1])
    paths = [ROOT / "index.html", *(ROOT / "src").rglob("*.ts")]
    # 排除注释，保留模板字符串里的字和运行时的数字、标点。
    text = "".join(re.sub(r"/\*.*?\*/|//[^\n]*", "", f.read_text(encoding="utf8"), flags=re.S) for f in paths)
    chars = "".join(sorted(set(text + "焚寿符") | set(map(chr, range(32, 127)))))
    build(originals / "mashanzheng.ttf", "TowerBrush", chars)
    build(originals / "notoserifsc.ttf", "TowerSerif", chars, 540)
