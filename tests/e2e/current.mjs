// 开发构建键盘回归。加速部分只推进逻辑步，不手动进店或跳波。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', open: false, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  const press = k => p.keyboard.press(k);
  const wait = f => p.waitForFunction(f, undefined, { timeout: 30000 });
  const snap = async name => {
    if (!process.argv.includes('--shots')) return;
    await p.waitForTimeout(600);
    await p.screenshot({ path: `test-results/${name}.png` });
  };
  await p.goto(server.resolvedUrls.local[0] + '?seed=20261026');
  await wait(() => window.__world && document.querySelector('#loading.hidden'));
  await snap('title');
  await press('ArrowDown');
  await press('z');
  await wait(() => document.querySelectorAll('.l-item img').length === 23 &&
    [...document.querySelectorAll('.l-item img')].every(i => i.complete && i.naturalWidth));
  await snap('codex');
  await press('x');
  await press('z');
  await press('z');
  for (const name of ['藤原妹红', '轻羽型', '流星型', '霜刃型']) {
    assert.equal(await p.textContent('.c-name-cn'), name);
    await press('ArrowRight');
  }
  await press('ArrowLeft');
  await snap('character');
  await press('z');
  // 载入首战时Chromium可能还在初始化图形管线，等新局过场结束再操作。
  await p.waitForFunction(() => window.__world.phase === 'playing' &&
    !document.querySelector('#fade.on'), undefined, { timeout: 30000 });
  assert.equal(await p.evaluate(() => window.__world.character.id), 'type-c');
  await p.waitForSelector('#interlude.battle', { state: 'attached' });
  await press('Escape');
  await p.waitForSelector('#pause-screen:not(.hidden)');
  await snap('pause');
  await press('ArrowDown');
  await press('z');
  await wait(() => document.querySelector('#fade.on'));
  await wait(() => !document.querySelector('#fade.on') && window.__world.phase === 'playing');
  assert.deepEqual(await p.evaluate(() => [window.__world.seed, window.__world.character.id]), [20261026, 'type-c']);
  // 截图等待期间自机停在弹道上。将按键检查与MISS后的禁用窗口隔离。
  await p.evaluate(() => window.__world.debug.set('invincible', true));
  await p.waitForSelector('#interlude.battle', { state: 'attached' });
  // 打开控制台时松开方向键，输入命令不能消耗手牌或符卡，退出也不应漂移。
  await p.keyboard.down('ArrowRight');
  await press('Backquote');
  await p.waitForSelector('#dc-input:focus');
  await p.keyboard.up('ArrowRight');
  const state = () => p.evaluate(() => {
    const w = window.__world;
    return [w.elapsedSeconds, w.player.x, w.spell.cards, w.deck.pile.handSize];
  });
  const frozen = await state();
  await p.keyboard.type('zx');
  await press('Tab');
  await press('ArrowUp');
  await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  assert.deepEqual(await state(), frozen);
  await press('Escape');
  await p.waitForFunction(t => window.__world.elapsedSeconds > t, frozen[0]);
  assert.deepEqual((await state()).slice(1), frozen.slice(1));
  await press('c');
  await wait(() => window.__world.deck.selected === 1);
  await wait(() => window.__world.aliveEnemyCount >= 2);
  await snap('battle');
  await press('Tab');
  await wait(() => document.querySelector('#deck-overlay:not(.hidden)'));
  await p.evaluate(() => {
    for (const key of ['z', 'x', 'Escape']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key }));
    }
  });
  await wait(() => document.querySelector('#deck-overlay.hidden'));
  await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  assert.equal(await p.evaluate(() => window.__world.spell.cards), 3);
  // 截图与按键可能跨过5秒自动抽牌。核对弃牌身份、抽牌堆与手牌合计，
  // 同时确认Tab内按下的Z没有消耗卡牌。
  const piles = () => p.evaluate(() => {
    const { pile, selectedCard } = window.__world.deck;
    return {
      stock: pile.drawCount + pile.handSize,
      discard: pile.discardCards.map(c => c.id),
      selected: selectedCard?.id,
    };
  });
  const before = await piles();
  assert.deepEqual(before.discard, []);
  assert.ok(before.selected);
  await press('z');
  await wait(() => window.__world.deck.pile.discardCount > 0);
  const after = await piles();
  assert.deepEqual(after.discard, [before.selected]);
  assert.equal(after.stock, before.stock - 1);
  await press('x');
  await wait(() => window.__world.spell.cards === 2);
  await p.evaluate(() => {
    window.__world.debugSetCoins(500);
  });
  const advance = () => p.evaluate(() => {
    const w = window.__world;
    for (let i = 0; i < 23000 && w.phase === 'playing'; i++) w.step();
    return [w.phase, w.currentAct, w.waves.isPausedMidway];
  });
  for (let act = 0; act < 4; act++) {
    assert.deepEqual(await advance(), ['shop', act, act === 3]);
    await p.waitForSelector('#shop-overlay:not(.hidden)');
    if (act === 0) {
      assert.equal(await p.locator('.shop-overlay').evaluate(el => getComputedStyle(el).backdropFilter), 'none');
      const fieldState = () => p.evaluate(() => [window.__world.elapsedSeconds,
        window.__frame.fieldHost.getChildByLabel('backdrop', true).children[0].scale.x]);
      const still = await fieldState();
      await p.waitForTimeout(350);
      assert.deepEqual(await fieldState(), still);
      await snap('shop');
      assert.equal(await p.locator('.si-price .coin-mark').count(), 8);
      assert.equal(await p.locator('.shop-gift').isVisible(), false);
      await press('z');
      await p.waitForSelector('.shop-item.sold');
      for (let i = 0; i < 5; i++) await press('ArrowRight');
      await press('Enter');
      await p.waitForSelector('.shop-remove-item.focused');
      await press('z');
      await p.waitForSelector('.shop-remove.hidden', { state: 'attached' });
      assert.equal(await p.evaluate(() => window.__world.deck.pile.totalCards), 8);
    }
    if (act === 2) {
      assert.match(await p.locator('.shop-gift:visible').textContent(), /赠礼.*300/);
      await snap('gift');
    }
    assert.equal(await p.locator('.si-art').count(), 5);
    assert.equal(await p.locator('.guest').count(), 2);
    assert.equal(await p.evaluate(() => window.__world.routeWave), act === 3 ? 3 : 13);
    await press('x');
    if (act < 3) {
      await p.waitForSelector('#interlude.summary');
      await p.waitForTimeout(400);
      if (!act) await snap('summary');
      await press('z');
    }
    await wait(() => window.__world.phase === 'playing' && document.querySelector('#interlude.battle'));
    if (act === 0) {
      const coins = await p.evaluate(() => window.__world.coins);
      await p.keyboard.down('ArrowRight');
      await wait(() => window.__world.player.x > 195);
      await p.keyboard.up('ArrowRight');
      await press('z');
      await wait(() => window.__world.deck.pile.handSize === 2);
      assert.equal(await p.evaluate(() => window.__world.coins), coins);
    }
  }
  await wait(() => window.__world.waves.currentWave === 3 && window.__world.enemyBullets.aliveCount >= 20);
  await snap('final-boss');
  assert.deepEqual(await advance(), ['cleared', 3, false]);
  await p.waitForSelector('#interlude.summary');
  await p.waitForTimeout(400);
  await press('z');
  await p.waitForSelector('.sc-result:not(.hidden)');
  await snap('result');
  assert.equal(await p.locator('.r-epilogue').isVisible(), true);
  assert.equal(await p.locator('.r-item .coin-mark').count(), 1);
  assert.doesNotMatch(await p.locator('body').textContent(), /蜃銭|蜃钱|蜃錢|金币/);
  assert.equal(await p.textContent('#r-label'), '通关');
  await press('z');
  await wait(() => window.__world.phase === 'playing');
  assert.deepEqual(await p.evaluate(() => [window.__world.currentAct, window.__world.debug.anyActive,
    window.__world.spell.cards, window.__world.deck.passives.length]), [0, false, 3, 0]);
  assert.deepEqual(errors, []);
  console.log('OK · 23种卡图 / 四机体选择 / 暂停重开 / 键盘购删 / 四次进店 / 决战结算 / 再来一局');
} finally {
  await browser?.close();
  await server.close();
}
