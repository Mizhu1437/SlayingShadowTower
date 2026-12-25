import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', open: false, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1707, height: 889 } });
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  const press = async (...keys) => { for (const k of keys) await p.keyboard.press(k); };
  const snap = async name => {
    if (!process.argv.includes('--shots')) return;
    await p.waitForTimeout(520);
    await p.screenshot({ path: `test-results/${name}.png` });
  };
  const ready = () => p.waitForSelector('#loading.hidden', {state:'attached'});
  await p.goto(server.resolvedUrls.local[0] + '?seed=20261026');
  await ready();
  await press('ArrowUp','z');
  await p.waitForSelector('.sc-exit:not(.hidden)');
  await press('z','ArrowUp','ArrowUp','z');
  await p.waitForSelector('.option-line.focused');
  await snap('options');
  await press('z');
  await snap('keys');
  for (let i=0; i<5; i++) await press('ArrowDown');
  await press('z','x');
  assert.match(await p.locator('.option-note').textContent(), /已用于/);
  await press('j','x','ArrowDown','ArrowLeft','ArrowDown','ArrowRight','ArrowDown','ArrowRight');
  await p.waitForFunction(() => document.querySelector('#stage canvas').height === 720);
  await press('ArrowDown','z');
  await p.waitForFunction(() => document.fullscreenElement || document.querySelector('.option-note').textContent.includes('限制'));
  if (await p.evaluate(() => !!document.fullscreenElement)) {
    console.log('Fullscreen API entered');
    await press('z');
    await p.waitForFunction(() => !document.fullscreenElement);
  }
  await p.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await ready();
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('tower.options.1')));
  assert.deepEqual([saved.sound, saved.music, saved.height, saved.keys.z], [65,40,720,'j']);
  await press('z','ArrowLeft');
  const selected = () => p.locator('.d-stage .d-name').textContent();
  assert.equal(await selected(), 'EASY');
  assert.deepEqual(await p.locator('.d-arrow').allTextContents(), ['Lunatic','Normal']);
  await snap('easy');
  await press('ArrowLeft');
  assert.equal(await selected(), 'LUNATIC');
  await snap('lunatic');
  await press('ArrowLeft');
  assert.equal(await selected(), 'HARD');
  await press('ArrowRight','ArrowRight');
  assert.equal(await selected(), 'EASY');
  await press('z','z');
  await p.waitForSelector('#interlude.chapter');
  assert.equal(await p.evaluate(() => window.__world.elapsedSeconds),0);
  const firstWave = await p.waitForFunction(() => {
    const w = window.__world;
    const title = document.querySelector('#interlude.wave .wave-title');
    return w.elapsedSeconds > .32 && w.aliveEnemyCount > 0 && title &&
      Number(getComputedStyle(title).opacity) > .7 && title.textContent;
  });
  assert.match(await firstWave.jsonValue(), /第一幕.*01.*普通波/s);
  if (process.argv.includes('--shots')) await p.screenshot({ path: 'test-results/wave.png' });
  await p.waitForSelector('#interlude.battle',{state:'attached'});
  await p.evaluate(() => {
    window.__world.debugSetLives(9);
    window.__world.debugSetSpells(9);
  });
  await press('z');
  await p.waitForTimeout(180);
  assert.equal(await p.evaluate(() => window.__world.deck.pile.handSize),3);
  await press('j');
  await p.waitForFunction(() => window.__world.deck.pile.handSize === 2);
  assert.equal(await p.locator('#spell-row > div').count(),9);
  assert.equal(await p.locator('#lives-row > div').count(),9);
  assert.equal(await p.locator('#wave-marks svg').count(),3);
  assert.match(await p.locator('#card-detail').textContent(), /J/);
  assert.equal(await p.locator('#pile-bar svg').count(), 3);
  assert.deepEqual(await p.locator('#pile-bar kbd').allTextContents(), ['Q','E','Tab']);
  assert.doesNotMatch(await p.locator('#pile-bar').innerText(), /弃牌堆|抽牌堆|卡组/);
  await p.waitForFunction(() => {
    const pct = Number(document.querySelector('#energy-track').getAttribute('aria-valuenow'));
    return pct > 5 && pct < 100 &&
      Math.abs(pct - window.__world.deck.energy.progress * 100) <= 1;
  });
  await snap('stock');
  await press('e');
  await p.waitForSelector('.pile-art');
  await snap('pile');
  await press('e','Escape');
  await p.waitForSelector('#pause-screen:not(.hidden)');
  await press('Escape');
  await p.waitForSelector('#pause-screen.hidden',{state:'attached'});
  // 在首波出怪完毕后清掉测试目标，观察真实波间时间轴及第二波第一帧。
  await p.waitForFunction(() => window.__world.elapsedSeconds >= 5);
  await p.evaluate(() => {
    const w = window.__world;
    for (const e of w.enemies) e.dead = true;
    w.enemyBullets.spawn(20, 80, 0, 0, 4, 5);
  });
  await p.waitForFunction(() => window.__world.waves.betweenWaves);
  const gap = await p.evaluate(() => {
    const w = window.__world;
    return [w.routeWave, w.enemyBullets.aliveCount, w.elapsedSeconds];
  });
  assert.deepEqual(gap.slice(0, 2), [1, 0]);
  await p.waitForFunction(() => window.__world.routeWave === 2);
  const second = await p.evaluate(() => {
    const w = window.__world;
    return [w.elapsedSeconds, w.aliveEnemyCount, document.querySelector('.wave-title')?.textContent];
  });
  assert.ok(second[0] - gap[2] >= 1.8 && second[1] > 0);
  assert.match(second[2], /第一幕.*02.*普通波/s);
  assert.deepEqual(errors, []);
  console.log('OK · 退出与返回 / 音量 / 改键与冲突 / 渲染尺寸 / 全屏或受限提示 / 刷新保留 / 报波同步战斗 / 回灵进度 / 九格 / 牌堆 / 暂停');
} finally {
  await browser?.close();
  await server.close();
}
