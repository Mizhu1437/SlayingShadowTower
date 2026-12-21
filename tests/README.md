# 测试入口

- `pnpm test` 由Vitest执行 `core/*.test.ts`。恢复时23个文件、382例全绿。新增的[回归用例](core/regression.test.ts)覆盖过去单独调用进店接口遗漏的自动转场、对象池、密集碰撞、卡面和机体等边界。
- `pnpm run test:e2e` 运行 [current.mjs](e2e/current.mjs)，使用独立的本地开发服务和无头Chromium。可加 `--shots`。自动化输入与加速条件见[验证报告](../docs/VERIFICATION.md)。
- `pnpm run test:visual --shots` 运行[画面检查](e2e/visual.mjs)，验证四幕远景推进、Tab暂停、减少动态效果、四档横屏尺寸与两侧牌堆边界。脚本使用调试无敌、主动补牌与跳波，测量尺寸时临时固定World逻辑。截图输出到 `test-results/`。
- `pnpm run test:console` 运行[发布版键盘检查](e2e/console.mjs)。先执行 `pnpm build` 或 `pnpm build:pages`。脚本从dist/index.html判断根目录或Pages子路径，启动本地预览，用键盘验证字体加载、飘号键、历史、跳幕和商店，可加 `--shots`。开发版另由current.mjs检查输入隔离与计时冻结。
- `pnpm bench` 运行[对照实验](bench/index.ts)。实验同时比较同一场景的命中计数，计时包含建网格。
- 恢复的28个历史浏览器脚本保留为开发记录，未纳入当前验收。部分脚本依赖旧选择器、鼠标、已移除的射击或本地5173端口，还会写入旧截图路径。例如 `gameLoop.mjs` 查找旧菜单，`p3-shop-click.mjs` 依赖旧鼠标操作。请使用上述当前入口。
