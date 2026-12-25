import { describe, expect, it } from 'vitest';
import { World } from '../../src/core/world';
import { generateStage } from '../../src/core/stage/generator';
import { ACT_STRUCTURE_1_TO_3 } from '../../src/core/stage/types';
import { ENEMY_POOL } from '../../src/core/stage/enemies';

function meet(w: World, act: number, wave: number) {
  expect(w.debugJumpToWave(act, wave)).toBe(true);
  w.debug.set('invincible', true);
  w.step();
  return w.enemies.find(e => !e.dead)!;
}

describe('塔内的实体与幻形', () => {
  it.each([
    [0, 6, 'mirage', 120], [0, 12, 'visitor', 0],
    [1, 6, 'mirage', 120], [1, 12, 'mirage', 300],
    [2, 6, 'leaper', 0], [2, 12, 'visitor', 0],
    [3, 2, 'mirage', 120], [3, 3, 'visitor', 0],
  ] as const)('第%d幕（从0起）第%d波的击破掉落', (act, wave, origin, drop) => {
    const w = new World();
    const enemy = meet(w, act, wave);
    expect(enemy.origin).toBe(origin);
    enemy.damage(enemy.hp - 1);
    expect(w.pressBomb()).toBe(true);
    w.step();
    expect(enemy.dead).toBe(true);
    expect(w.kills).toBe(1);
    expect(w.coinDrops.reduce((n, c) => n + c.amount, 0)).toBe(drop);
    if (act === 2 && wave === 12) {
      w.step();
      expect(w.phase).toBe('shop');
      expect([w.coins, w.shopGift]).toEqual([300, 300]);
    }
  });

  it('告别时限到也赠送，直接进店、反复跳波均不能重复领取，重开后可领取', () => {
    const w = new World();
    w.setDifficulty('hard');
    expect(w.debugJumpToShop(2)).toBe(true);
    expect(w.coins).toBe(0);
    const visit = () => {
      meet(w, 2, 12);
      for (let i = 0; i < 1900 && w.phase === 'playing'; i++) w.step();
      expect(w.phase).toBe('shop');
      expect(w.kills).toBe(0);
    };
    visit();
    expect([w.coins, w.shopGift]).toEqual([225, 225]);
    visit();
    expect([w.coins, w.shopGift]).toEqual([225, 0]);
    w.reset();
    w.setDifficulty('hard');
    visit();
    expect(w.coins).toBe(225);
  });

  it('关卡经济校验只计算幻形的基础掉落额，赠礼另计', () => {
    for (const actIndex of [0, 1, 2]) {
      const r = generateStage({ masterSeed: 1234, actIndex, pool: ENEMY_POOL,
        structure: { ...ACT_STRUCTURE_1_TO_3, actId: 'test' } });
      const total = r.stage.waves.flatMap(w => w.spawns)
        .reduce((sum, e) => sum + ENEMY_POOL[e.typeId].coin, 0);
      expect(total - r.coinTotal).toBe([300, 0, 420][actIndex]);
    }
  });
});
