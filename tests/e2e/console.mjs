// 用真实键盘验证构建产物，无需访问开发版World。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { readFile } from 'node:fs/promises';

const html = await readFile('dist/index.html', 'utf8');
const base = html.includes('/SlayingShadowTower/assets/') ? '/SlayingShadowTower/' : '/';
const server = await preview({ base, preview: { host: '127.0.0.1', open: false } });
let browser;
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on('pageerror', e => { errors.push(e.message); console.error(e); });
  p.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  p.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const press = k => p.keyboard.press(k);
  const input = p.locator('#dc-input');
  const cmd = async text => {
    await input.fill(text);
    await press('Enter');
    assert.equal(await p.locator('.dc-line').last().evaluate(el => el.classList.contains('dc-error')), false);
  };
  const snap = async name => {
    if (!process.argv.includes('--shots')) return;
    await p.waitForTimeout(430);
    await p.screenshot({ path: 'test-results/' + name + '.png' });
  };
  await p.goto(server.resolvedUrls.local[0] + '?seed=20261026');
  await p.waitForSelector('#loading.hidden', { state: 'attached' });
  assert.equal(await p.evaluate(() => '__world' in window || '__pixiApp' in window), false);
  assert.equal(await p.evaluate(async () => {
    await document.fonts.ready;
    return ['TowerBrush','TowerSerif'].every(f => [...document.fonts].some(font => font.family === f && font.status === 'loaded'));
  }), true);
  await press('Backquote');
  assert.equal(await input.isVisible(), false);
  await press('ArrowDown');
  await press('ArrowDown');
  await press('z');
  await snap('manual');
  await press('x');
  await press('z');
  await snap('difficulty');
  await press('z');
  await press('z');
  await p.waitForSelector('#hand-area .card.selected');
  // 手牌在标题画面下方也会渲染。等新局确实完成初始化，避免在过场按键。
  await p.waitForFunction(() => document.querySelector('#run-seed').textContent.includes('20261026') &&
    !document.querySelector('#fade.on'));
  await p.waitForSelector('#interlude.battle', {state:'attached'});
  await press('Backquote');
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await cmd('god on');
  await cmd('coins 125');
  await cmd('draw 1');
  await cmd('deck');
  assert.match(await p.locator('.dc-line').last().textContent(), /手牌 4/);
  await press('ArrowUp');
  assert.equal(await input.inputValue(), 'deck');
  await press('ArrowDown');
  assert.equal(await input.inputValue(), '');
  await snap('console');
  await press('Escape');
  await p.waitForFunction(() => document.querySelector('#coins').textContent === '125');
  assert.equal(await p.locator('#pause-screen.hidden').count(), 1);
  await press('Tab');
  await p.waitForSelector('#deck-overlay:not(.hidden)');
  await snap('deck');
  await press('Escape');
  await press('Shift+Backquote');
  await cmd('wave 2 1');
  await press('Backquote');
  await p.waitForFunction(() => document.documentElement.dataset.act === '2');
  await p.keyboard.press('Backquote');
  await cmd('shop 2');
  await press('Escape');
  await p.waitForSelector('.shop-item.focused');
  await press('ArrowRight');
  await p.waitForFunction(() => document.querySelector('.shop-detail h3').textContent ===
    document.querySelector('.shop-item.focused .si-name').textContent);
  await press('Backquote');
  await cmd('coins 0');
  await press('Backquote');
  await p.waitForFunction(() => document.querySelector('#shop-coins').textContent === '0');
  await press('z');
  await p.waitForSelector('.shop-hint.warn');
  await snap('shop-warning');
  await press('x');
  await p.waitForSelector('#interlude.summary');
  await p.waitForTimeout(400);
  await press('z');
  await p.waitForFunction(() => document.documentElement.dataset.act === '3');
  assert.deepEqual(errors, []);
  console.log('OK', base, '字体 / 发布版控制台 / 历史 / 抽牌 / 跳幕 / 商店 / 未暴露调试对象');
} finally {
  await browser?.close();
  await server.close();
}
