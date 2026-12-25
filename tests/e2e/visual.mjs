// 画面检查用固定种子并直接切幕。完整流程由 current.mjs 验证。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', open: false, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference' });
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const snap = async name => {
    if (process.argv.includes('--shots')) await p.screenshot({ path: `test-results/${name}.png` });
  };
  await p.goto(server.resolvedUrls.local[0] + '?seed=20261026');
  await p.waitForFunction(() => window.__world && document.querySelector('#loading.hidden'));
  for (let i = 0; i < 3; i++) await p.keyboard.press('z');
  await p.waitForFunction(() => window.__world.phase === 'playing');
  await p.evaluate(() => {
    const w = window.__world;
    w.debug.set('invincible', true);
    w.deck.drawNow(3);
    w.deck.selected = 2;
  });
  await p.waitForSelector('#hand-area .card:nth-child(6)');
  await p.waitForSelector('#interlude.chapter');
  await p.waitForTimeout(360);
  await snap('chapter');
  await p.waitForSelector('#interlude.battle', { state: 'attached' });
  const position = () => p.evaluate(() =>
    window.__frame.fieldHost.getChildByLabel('backdrop', true).children[0].scale.x);
  const start = await position();
  await p.waitForFunction(x => window.__frame.fieldHost.getChildByLabel('backdrop', true).children[0].scale.x !== x, start);
  await p.keyboard.press('Tab');
  await p.waitForSelector('#deck-overlay:not(.hidden)');
  const paused = await position();
  await p.waitForTimeout(350);
  assert.equal(await position(), paused);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#deck-overlay.hidden', { state: 'attached' });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  // 仅在尺寸测量期间固定逻辑快照，浏览器渲染、输入和动效仍照常执行。
  // 慢速显卡下多次截图可能超过5秒，满手牌会按规则触发过载。
  await p.evaluate(() => {
    const w = window.__world;
    w.step = () => {};
  });
  const stopped = await position();
  await p.keyboard.press('e');
  await p.waitForSelector('#pile-viewer:not(.hidden)');
  for (const [width, height] of [[1280,720], [1024,768], [1280,1024], [1920,1080], [900,600]]) {
    await p.setViewportSize({ width, height });
    // 等待窗口尺寸应用到Pixi与DOM，再让浏览器完成排版和卡牌过渡。
    await p.waitForFunction(() =>
      Math.abs(document.querySelector('.bf-gap').getBoundingClientRect().left - window.__frame.root.x) <= 1 &&
      Math.abs(window.__frame.root.x * 2 + window.__frame.root.scale.x * 384 - innerWidth) <= 1.5);
    await p.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(document.querySelector('#hand-area').getAnimations({ subtree: true })
        .filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
    });
    const metrics = await p.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const frame = window.__frame.root;
      const x = frame.x, y = frame.y, h = frame.scale.y * 448;
      const cards = [...document.querySelectorAll('#hand-area .card:not(.leaving)')];
      const lifted = box('.card.selected');
      const bounds = cards.map(el => el.getBoundingClientRect());
      const energy = box('#bottom-left'), hand = box('.hand-count');
      const l = Math.min(...bounds.map(b => b.left)) - energy.right;
      const r = hand.left - Math.max(...bounds.map(b => b.right));
      const left = box('[data-tab=discard]');
      const right = box('[data-tab=draw]');
      const all = box('#deck-btn');
      return {
        h, space: lifted.top - (y + h), count: cards.length,
        aligned: Math.abs(box('.bf-gap').left - x) <= 1,
        pile: box('#pile-viewer').left >= innerWidth - x,
        meters: Math.min(l,r) > 0 && Math.max(l,r) < .08*innerHeight &&
          energy.top >= y+h && hand.top >= y+h && box('#energy-track').width >= .1*innerHeight,
        icons: left.right <= energy.left && hand.right <= right.left && right.left >= innerWidth - x &&
          right.right < all.left && box('#pile-viewer').bottom <= right.top && all.right <= innerWidth,
        readable: box('#top-status').left >= innerWidth - x && box('#card-detail').right <= x &&
          box('#card-detail').bottom < box('#bottom-left').top &&
          box('#top-status').bottom < box('#run-seed').top,
        fan: cards.every(el => el.matches('.selected') || el.getBoundingClientRect().top > lifted.top + 10),
        costs: cards.every(el => {
          const b = el.querySelector('.card-cost').getBoundingClientRect();
          const center = b.left + b.width / 2;
          return b.bottom <= innerHeight && (el.matches('.selected') || center < lifted.left || center > lifted.right);
        }),
      };
    });
    console.log(width, height, metrics);
    assert.ok(metrics.h >= .84 * height && metrics.space >= 2 && metrics.count === 6 &&
      metrics.readable && metrics.meters && metrics.icons && metrics.pile && metrics.aligned && metrics.fan && metrics.costs);
    await p.keyboard.press('e');
    await p.waitForSelector('#pile-viewer.hidden', { state: 'attached' });
    await snap('fan-' + (height === 1024 ? '5x4' : width));
    await p.keyboard.press('e');
    await p.waitForSelector('#pile-viewer:not(.hidden)');
  }
  assert.equal(await position(), stopped);
  await p.keyboard.press('q');
  await p.waitForSelector('#pile-viewer[data-anchor="left"]');
  assert.ok(await p.evaluate(() => document.querySelector('#pile-viewer').getBoundingClientRect().right <= window.__frame.root.x));
  await p.keyboard.press('q');
  await p.waitForSelector('#pile-viewer.hidden', { state: 'attached' });
  await p.evaluate(() => { delete window.__world.step; });
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i <= 3; i++) {
    await p.evaluate(act => window.__world.debugJumpToWave(act, 1), i);
    await p.waitForFunction(act => document.documentElement.dataset.act === String(act + 1), i);
    const x = await position();
    await p.waitForFunction(x => window.__frame.fieldHost.getChildByLabel('backdrop', true).children[0].scale.x !== x, x);
    assert.notEqual(await position(), x);
    await p.waitForSelector('#interlude.battle', { state: 'attached' });
    if (i === 1) assert.equal(await p.evaluate(() =>
      window.__frame.fieldHost.getChildByLabel('backdrop', true).children[0].x), 192);
    await snap('stage-' + (i + 1));
    if (i < 2) {
      const alpha = i === 0 ? .98 : .68;
      assert.equal(await p.evaluate(() => window.__frame.fieldHost.getChildByLabel('vision', true).alpha), 0);
      await p.evaluate(act => window.__world.debugJumpToWave(act, 12), i);
      await p.waitForFunction(a => window.__frame.fieldHost.getChildByLabel('vision', true).alpha >= a, alpha);
      await snap(i === 0 ? 'gate' : 'fracture');
    }
  }
  assert.deepEqual(errors, []);
  console.log('OK · 四幕移动 / 暂停 / 减少动态效果 / 五种尺寸 / 满手牌');
} finally {
  await browser?.close();
  await server.close();
}
