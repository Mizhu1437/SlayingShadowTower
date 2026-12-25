import { describe, it, expect } from 'vitest';
import { World } from '../../src/core/world';

function bullet(w: World, dx: number) {
  return w.enemyBullets.spawn(w.player.x + dx, w.player.y, 0, 0, 3, 6);
}

describe('擦弹', () => {
  it('同一发弹只计一次，复用池槽后可再次计分，重开归零', () => {
    const w = new World();
    const id = bullet(w, 12);
    for (let i = 0; i < 5; i++) w.step();
    expect([w.graze, w.score]).toEqual([1, 50]);
    w.enemyBullets.kill(id);
    expect(bullet(w, 12)).toBe(id);
    w.step();
    expect([w.buildRunStats('gaveup').graze, w.score]).toEqual([2, 100]);
    w.reset();
    expect([w.graze, w.score]).toEqual([0, 0]);
  });
  it('正中判定、远离判定和无敌状态不计分', () => {
    const w = new World();
    bullet(w, 23);
    w.step();
    w.player.invuln = .5;
    bullet(w, 14);
    w.step();
    w.player.invuln = 0;
    w.enemyBullets.clear();
    bullet(w, 1);
    w.step();
    expect(w.playerHitThisStep).toBe(true);
    expect([w.graze, w.score]).toEqual([0, 0]);
  });
});

describe('小市', () => {
  it('初始各3，可补至9，满额不扣钱', () => {
    const w = new World();
    expect([w.player.lives, w.spell.cards]).toEqual([3, 3]);
    w.debugSetLives(99);
    w.debugSetSpells(99);
    expect([w.player.lives, w.spell.cards]).toEqual([9, 9]);
    w.debugJumpToShop(0);
    w.coins = 1000;
    expect(w.buyShopItem(6).reason).toBe('life_full');
    expect(w.buyShopItem(7).reason).toBe('spell_full');
    expect(w.coins).toBe(1000);
    w.debugSetLives(8);
    w.debugSetSpells(8);
    expect(w.buyShopItem(6).ok && w.buyShopItem(7).ok).toBe(true);
    expect([w.player.lives, w.spell.cards]).toEqual([9, 9]);
  });
  it.each([0,1,2,3])('幕序号%d的独立无时限商店', act => {
    const w = new World();
    expect(w.debugJumpToShop(act)).toBe(true);
    expect(w.routeWave).toBe(act === 3 ? 3 : 13);
    expect(w.route[w.routeWave-1]).toBe('shop');
    const t = w.elapsedSeconds;
    for (let i = 0; i < 300; i++) w.step();
    expect([w.elapsedSeconds, w.phase, w.aliveEnemyCount]).toEqual([t, 'shop', 0]);
    expect(w.leaveShopAndAdvance()).toBe(true);
    expect(w.routeWave).toBe(act === 3 ? 4 : 1);
    if (act === 3) expect(w.waves.currentWaveDef?.kind).toBe('boss');
  });
});
