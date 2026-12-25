# 湖上与塔中

2026-12-23。作者提出幻想乡边界出现蜃景，越靠近塔顶，外界信息越强。第一稿的层叠屋檐容易让人把塔看成古建筑。作者指出后，塔身改成悬浮黑岩，窄拱窗、断梯和暖色灯火贯穿内外。湖上的夜与水下的昼是同一个地方的两种时间。结局再提湖中倒影。

## 实装

| 文件 | 来源 | 构图和用途 |
| --- | --- | --- |
| [title.webp](../public/art/mirage/title.webp) | OpenAI ImageGen生成后再编辑 | 左侧放题字，右侧的月与尖塔也用作一幕出发点 |
| [act1.webp](../public/art/mirage/act1.webp) | Qoder ImageGen | 过半后切到塔脚，前景保留水纹与岸边树木 |
| [act2.webp](../public/art/mirage/act2.webp) | Qoder ImageGen | 青石回廊，随波次逐步透出下一幕的天空 |
| [act3.webp](../public/art/mirage/act3.webp) | Qoder ImageGen | 拱门断裂，住宅和轨道倒悬，钟盘改变尺度 |
| [act4.webp](../public/art/mirage/act4.webp) | Qoder ImageGen | 象牙色天光、崩散的螺旋梯与城影 |

生成图经FFmpeg转为WebP。构图以成品为准，第三幕实际尺寸为768×1024。原图不含人物或游戏界面。货币与光环装饰由代码绘制，见[方孔图标](../public/art/ornaments/coin.svg)与[珠光环纹](../public/art/ornaments/nacre.svg)。

[背景渲染](../src/render/stageBackdrop.ts)按波次控制场景变化，按时间移动近景。两侧的[前景物件](../src/render/scenery.ts)沿透视方向移动，保留中央的判定区域。[幕题](../src/ui/stageFlow.ts)以全屏展示，波号和属性在出怪时叠加显示，战斗与背景移动照常推进。系统启用减少动态效果时保留题字与波次切换，停用连续移动。

## 标题的两轮提示词

第一轮确立湖、昼夜与留白。该稿的塔已弃用。

```text
Use case: stylized-concept. Original 16:9 wide hand-painted panoramic key art, background only for a Japanese fantasy bullet-hell game's main menu. A breathtaking and impossible landscape, not a screenshot. Nothing written anywhere. At the right third (x=72%, not centred) a single needle-like black Japanese tower with many tiered tiny upturned tiled eaves, scarlet lacquer and warm golden lights in its windows, impossibly tall and tapering to a sharp spire. Complete tip visible. It is SUSPENDED IN THIN AIR well above a lake, no land below the tower, base dissolving in long pearlescent bands of mist, a few pieces of architecture falling away. An enormous luminous pale buttercream full moon behind the upper spire, an iridescent mother-of-pearl halo and countless tiny stars. Layered indigo alpine silhouettes, thin silver waterfalls, vermilion autumn maple leaves and a small, dark torii on the far RIGHT shore only. Water horizon exactly 61% down the picture. The dreamlike twist: the reflection in the lake directly below is a sunlit UPSIDE-DOWN tower reflected in pale golden DAYTIME clouds, warm peach sunlight and bright ivory sky broken into thin horizontal water ripples. A subtle few fluttering paper talismans high at the right. A striking juxtaposition of starry night above with daytime below. The whole LEFT 46 percent forms a quiet shadowed space of inky ultramarine sky and dark pine silhouettes with no points of interest or light sources so a menu can be placed later. Full bleed image with beautiful negative space, asymmetric Japanese art print composition, high-end 2D anime background painting, stylized clean-edged facets of color, intricate calligraphic shapes, ethereal layers of lilac and ultramarine night fog, glowing amber accents. No figures, no lettering, no logos, no interface, no frames, no tech, no lens flare, no photorealism.
```

第二轮以第一轮的图为输入，同时重绘塔身与倒影。

```text
Edit this panoramic 16:9 fantasy title background. KEEP THE LANDSCAPE exactly: the beautiful dark quiet left half, stars, moon, waterfalls, shore, red maples, the inky shadows above and warm daylit inverted reflection below. Replace the ENTIRE pagoda and its inverted reflection with a completely different original floating spire. Remove absolutely every pagoda roof, every eave and tiled floor. New silhouette: an impossibly tall continuous tapering black blade of basalt suspended above the lake, jagged, elegantly needle-thin, dramatically asymmetric, long sharp tip piercing the moon disc. No roofs. Architecture grows seamlessly out of the stone, with a thin broken spiral stair winding up its face, tiny punched-in arched windows glowing amber, a few delicate gothic buttresses and a group of floating black stone splinters nearby. Ancient, uncanny and monumental. Have the bottom of the spire break up and hover in ribbons of pearlescent mist. Repeat the same NEW spire upside down in the golden lake reflection. Retain exact atmospheric Japanese anime fantasy illustration style everywhere. No text or UI.
```

## 四幕的生成提示词

同批次标题候选未采用。以下为共用风格与四张入选图的场景描述。

统一采用精致的手绘幻想游戏背景插画，清晰的硬边色块平涂、低多边形岩石和柔润的光晕、细腻插画笔触、层叠云海、极具纵深和空气透视，神秘古老，画面铺满。统一建筑设计语言为黑曜岩、玄武岩石砖、拱窗、残缺的螺旋阶梯、黄铜、细金色灯火。严禁中式、日式、亚洲古典建筑、宝塔、寺庙、飞檐和瓦屋顶，禁止科幻元素、人物、文字、UI。

### 山间浮塔

needle-lake，竖版2:3。同一个黑色尖塔在宁静的深蓝夜晚的湖面之上，仰视，构图这次居中。画面主体是单一的巨大异世界黑色尖峰，巨大无朋的一整根黑色玄武岩刺笔直通天，如一把墨黑利剑从云层中拔地而起，其高度为自身最宽处的八倍以上，底部悬在雾中。极端尖锐的倾斜锋刃塔尖，剪影不对称，粗糙岩石与细小尖拱窗一体生长，金色光点洒落，残破的窄石阶缠绕岩柱形成螺旋，周围零星悬浮断石。从上到下连续收束，无任何屋顶，严禁分层楼阁式结构。塔尖背后巨大月轮，银河，山林、层层绵延的山脉、杉木剪影、高瀑、倒影。最下部三分之一画面为幽深清澈蓝色水面，视觉中心留白。

### 回廊无尽

needle-hall，竖版2:3，塔内，中央透视对称，古老异世界高塔内宽阔石砌的回廊，青蓝的微光穿过雕刻着螺旋花纹的巨大石拱门与高高的石柱，地面为青黑砖石与黄铜嵌线，两侧灯盏，远处石阶盘绕延伸到雾中，大气，深青色调。

### 万象错位

竖画幅2:3，场景 overflow-dream。异界高塔的石砌上层回廊在黎明破碎，瓦解为开放的超现实天空。天空从青蓝绿松石到浅紫和灰粉晨霞，飘着云海，柔润珍珠光晕。上方遥远的天空漂浮一个从现代城市倒悬入侵而来的街区，有电线杆，住宅窗口，断成两截的铁轨伸向虚空。右侧中部有一只巨大的倾斜罗马数字机械钟表嵌在浮石岛屿里，左侧破碎的粗大青黑色石砖拱门和向上卷曲的阶梯，飞散的纸页，暗金色灯盏。中心贯穿上下的留白，雾气弥漫。保留小镇的日常感与世界倒错的诡异感。

### 信息之海

needle-peak，竖版2:3，在破碎的黑色玄武岩尖塔塔顶，仰望极明亮的象牙白天空、巨大的珍珠母贝色光晕与金色阳光，古石拱与没有尽头的螺旋石阶逐渐崩解，远近错落的碎裂石阶、拱窗、倒悬的山与外界城市，空中纸片卷向天光，断裂铁轨和报纸，超现实的离奇错觉。象牙金、珍珠白与淡紫蓝，中央留白，绝美的日出云海，大气磅礴。
