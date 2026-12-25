# 测试入口

- `pnpm run test:audio` 用[音频采样脚本](e2e/audio.mjs)分别将音乐和音效静音，检查两条Web Audio总线的信号。
- `pnpm run test:options --shots` 验证标题退出与返回、按键冲突、改键实际出牌、音量与渲染高度保存、全屏接口或受限提示、难度轮播与首尾切换、幕题期间冻结、报波时出怪、回灵进度条和首波清弹后第二波同步报波、九格图标、牌堆图标与暂停退出。
- [encounters.test.ts](core/encounters.test.ts)验证擦弹计分、弹池复用、满额交易、独立小市波号与离店。四幕浏览器脚本额外检查背景停下、不虚化、卡图与立绘数量、逐幕结算与Z确认。

[虚实与奖励](core/origin.test.ts)按四幕分别验证道中、关底的击破掉落，另测赠礼与生成统计。浏览器流程检查第三幕商店的赠礼和货币图标，画面脚本另外采集幕题、塔脚与回廊破裂的画面。

- `pnpm test` 由Vitest执行 `core/*.test.ts`。恢复时23个文件、382例全绿。新增的[回归用例](core/regression.test.ts)覆盖过去单独调用进店接口遗漏的自动转场、对象池、密集碰撞、卡面和机体等边界。
- `pnpm run test:e2e` 运行 [current.mjs](e2e/current.mjs)，使用独立的本地开发服务和无头Chromium。可加 `--shots`。自动化输入与加速条件见[验证报告](../docs/VERIFICATION.md)。
- `pnpm run test:visual --shots` 运行[画面检查](e2e/visual.mjs)，验证四幕远景推进、Tab暂停、减少动态效果、五档横屏尺寸、牌堆图标与灵力条、手牌数、弹窗的位置关系。脚本使用调试无敌、主动补牌与跳波，测量尺寸时临时固定World逻辑。截图输出到 `test-results/`。
- `pnpm run test:console` 运行[发布版键盘检查](e2e/console.mjs)。先执行 `pnpm build` 或 `pnpm build:pages`。脚本从dist/index.html判断根目录或Pages子路径，启动本地预览，用键盘验证字体加载、飘号键、历史、跳幕和商店，可加 `--shots`。开发版另由current.mjs检查输入隔离与计时冻结。
- `pnpm bench` 运行[对照实验](bench/index.ts)。实验同时比较同一场景的命中计数，计时包含建网格。
- 恢复的28个历史浏览器脚本保留为开发记录，未纳入当前验收。部分脚本依赖旧选择器、鼠标、已移除的射击或本地5173端口，还会写入旧截图路径。例如 `gameLoop.mjs` 查找旧菜单，`p3-shop-click.mjs` 依赖旧鼠标操作。请使用上述当前入口。
