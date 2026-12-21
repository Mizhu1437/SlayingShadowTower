# 游戏内字库

两份WOFF均从Google Fonts的开源字体裁剪而来，保留各自的SIL Open Font License 1.1及原版权声明。题字和正文分别使用不同的家族名。运行时从游戏同源目录加载，无需访问字体服务。

| 文件 | 原字体 | 处理 | 许可 |
| --- | --- | --- | --- |
| TowerBrush.woff | [Ma Shan Zheng](https://github.com/google/fonts/tree/main/ofl/mashanzheng) | 保留界面所用字符，重命名 | [OFL](mashanzheng-OFL.txt) |
| TowerSerif.woff | [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc) | 固定字重540，裁剪字符并重命名 | [OFL](notoserifsc-OFL.txt) |

## 新增界面文字时

构建和运行直接使用现有字库。新增汉字时，缺字会使用系统字体。要重建子集，可在仓库根目录准备以下两个原文件，完整字库无需提交。

- [MaShanZheng-Regular.ttf](https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/MaShanZheng-Regular.ttf) 保存为 `test-results/type/mashanzheng.ttf`，本次源文件SHA256为 `6D2546BB189C732A8CA29AF9E22457B152387D158AA459E4AC2CE1E51788B7FB`。
- [NotoSerifSC可变字体](https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf) 保存为 `test-results/type/notoserifsc.ttf`，本次源文件SHA256为 `050080D9255A86808F2945BFFAC582B31EF32BC36411CE29563B4961670C66F9`。

```sh
python -m pip install fonttools
python -B tools/subset_fonts.py test-results/type
pnpm build
pnpm run test:console
```

脚本扫描index.html和src下的TypeScript源码。CSS生成的文字、外部数据和动态拼接的字符需要另行核对。标题里的“東”为独立的[矢量题字](../art/ornaments/east.svg)。
