import { describe, expect, it } from 'vitest';
import { World } from '../../src/core/world';
import { CHARACTERS } from '../../src/core/character';
import { existsSync } from 'node:fs';
import { validateCard } from '../../src/core/cards/def';
import { cardArt } from '../../src/ui/cardArt';
import { ALL_CARDS, getCard } from '../../src/core/cards/library';
import { DIFFICULTY_ORDER } from '../../src/core/difficulty';
import { generateStage } from '../../src/core/stage/generator';
import { ENEMY_POOL } from '../../src/core/stage/enemies';
import { ACT_STRUCTURE_1_TO_3, ACT_STRUCTURE_4 } from '../../src/core/stage/types';
import { SpatialGrid } from '../../src/core/danmaku/spatialGrid';

function play(w: World, id: string) {
  w.deck.pile.reset([getCard(id)!]);
  w.deck.selected = 0;
  expect(w.playSelectedCard()).toBe(true);
}
function step(w: World, n: number) {
  for (let i = 0; i < n; i++) w.step();
}
const dummy = { hp: 5000, radius: 16, score: 0, coin: 0 };

describe('整局推进与隔离', () => {
  it.each(DIFFICULTY_ORDER)('%s 不手动进店，四幕超时推进至结算', (level) => {
    const w = new World({ seed: 20261026 });
    w.setDifficulty(level);
    w.startAct(0);
    w.debug.set('invincible', true);
    const visits: number[] = [];
    for (let i = 0; i < 80000 && w.phase !== 'cleared'; i++) {
      w.step();
      if (w.phase === 'shop') {
        visits.push(w.currentAct);
        expect(w.shopAfterMidway).toBe(w.currentAct === 3);
        expect(w.leaveShopAndAdvance()).toBe(true);
        expect(w.buyShopItem(0).ok).toBe(false);
      }
    }
    expect(visits).toEqual([0, 1, 2, 3]);
    expect(w.actsCleared).toBe(4);
    expect(w.phase).toBe('cleared');
  });

  it('击破道中后结清掉落，决战结束不再进店', () => {
    const w = new World();
    w.debugJumpToWave(3, 2);
    w.step();
    w.pressBomb();
    step(w, 2);
    expect(w.phase).toBe('shop');
    expect(w.coins).toBe(120);
    w.leaveShopAndAdvance();
    expect(w.waves.currentWave).toBe(3);
    w.step();
    play(w, 'a_meteor');
    w.enemies.find(e => !e.dead)!.damage(1550);
    w.step();
    expect(w.phase).toBe('cleared');
  });

  it('同种子重开清掉符卡、倍率、调试状态并复现敌人落点', () => {
    const w = new World();
    w.startAct(0);
    step(w, 60);
    const y = w.enemies[0]!.targetY;
    w.deck.addPassive(getCard('p_heavy')!);
    w.refreshFromPassives();
    w.pressBomb();
    w.debug.set('invincible', true);
    w.reset();
    w.startAct(0);
    step(w, 60);
    expect(w.enemies[0]!.targetY).toBe(y);
    expect(w.debug.anyActive).toBe(false);
    expect(w.spell.cards).toBe(3);
    expect(w.spell.phase).toBe('idle');
    expect(w.cardPower.damageMul).toBe(1);
  });

  it('100种种子 × 四幕的敌人符合波次类别', () => {
    for (let seed = 0; seed < 100; seed++) {
      for (let i = 0; i < 4; i++) {
        const structure = { actId: String(i), ...(i === 3 ? ACT_STRUCTURE_4 : ACT_STRUCTURE_1_TO_3) };
        const r = generateStage({ masterSeed: seed, actIndex: i, pool: ENEMY_POOL, structure });
        expect(r.errors).toEqual([]);
        for (const wave of r.stage.waves) {
          const patterns = { normal: /^(grunt|fan|ring)$/, elite: /^elite_/, midboss: /^midboss_/, boss: /^boss_/ };
          expect(wave.spawns.every(s => patterns[wave.kind].test(s.typeId))).toBe(true);
        }
      }
    }
  });
});

describe('弹幕与卡牌回归', () => {
  it.each([256, 257, 2000, 4096])('最后一颗敌弹触碰判定点，数量 %i', (n) => {
    const w = new World();
    for (let i = 1; i < n; i++) w.enemyBullets.spawn(10, 10, 0, 0, 4, 10);
    w.enemyBullets.spawn(w.player.x, w.player.y, 0, 0, 4, 10);
    w.step();
    expect(w.playerHitThisStep).toBe(true);
  });

  it('网格显式拒绝截断', () => {
    const g = new SpatialGrid(100, 100, 32, 1);
    const p = new Float32Array(2);
    const state = new Uint8Array([1, 1]);
    expect(() => g.rebuild(p, p, state, 2)).toThrow(RangeError);
    g.rebuild(p, p, state, 1);
    expect(() => g.queryNeighbors(0, 0, new Int32Array(0))).toThrow(RangeError);
  });

  it('持续命中超过池容量后仍可发射', () => {
    const w = new World();
    w.spawnEnemy(dummy, w.player.x, w.player.y - 13);
    w.step();
    for (let i = 0; i < 1100; i++) {
      w.cardShots.firePierce(w.player, 1, 1, 60, 0, 3);
      w.step();
    }
    expect(w.enemies[0]!.hp).toBe(3900);
    expect(w.cardShots.shots.aliveCount).toBe(0);
  });

  it('凤凰仅对穿过的敌人结算一次直伤和状态', () => {
    const w = new World();
    w.spawnEnemy(dummy, w.player.x, 200);
    w.spawnEnemy(dummy, 20, 200);
    w.step();
    play(w, 'houyokutenshou');
    expect(w.enemies[0]!.status.isWeak).toBe(false);
    step(w, 40);
    expect(w.enemies[0]!.status.isWeak).toBe(true);
    expect(w.enemies[0]!.hp).toBeGreaterThan(4400);
    expect(w.enemies[0]!.hp).toBeLessThan(4600);
    expect(w.enemies[1]!.hp).toBe(5000);
  });

  it('减速到期后恢复，续命增加残机', () => {
    const w = new World();
    w.enemyBullets.spawn(10, 10, 60, 0, 4, 5);
    play(w, 'a_slow');
    step(w, 180);
    expect(w.enemyBullets.x[0]).toBeCloseTo(100);
    step(w, 60);
    expect(w.enemyBullets.x[0]).toBeCloseTo(160);
    w.deck.energy.refill();
    play(w, 'a_mend');
    expect(w.player.lives).toBe(4);
  });

  it('连续发射按时间与角度推进', () => {
    const w = new World();
    w.spawnEnemy({ ...dummy, fireInterval: 1, emitter: {
      count: 1, speed: 60, spread: 0, radius: 4, angle: 0, life: 3,
      nested: { repeat: 2, interval: 0.1, stepDeg: 90 },
    } }, 100, 100);
    step(w, 44);
    expect(w.enemyBullets.aliveCount).toBe(3);
    expect(w.enemyBullets.vy[1]).toBeCloseTo(60);
    expect(w.enemyBullets.vx[2]).toBeCloseTo(-60);
  });

  it.each(CHARACTERS)('$name 切换后速度、被动和伤害生效', c => {
    const w = new World();
    w.setCharacter(c.id);
    w.reset();
    w.deck.addPassive(getCard('p_heavy')!);
    w.refreshFromPassives();
    w.input.dx = 1;
    const x = w.player.x;
    w.spawnEnemy(dummy, 10, 10);
    play(w, 'hougeki_0');
    w.step();
    expect(w.player.x - x).toBeCloseTo(c.player.speedHigh / 60);
    expect(w.cardShots.shots.damage[0]).toBe(Math.round(25 * 1.6 * c.damageMul));
    play(w, 'a_lastword');
    expect(w.enemies[0]!.hp).toBe(5000 - Math.round(30 * 1.6 * c.damageMul));
  });
});

it('卡池定义合法，所有卡面有有效资源入口', () => {
  expect(new Set(ALL_CARDS.map(c => c.id)).size).toBe(ALL_CARDS.length);
  for (const c of ALL_CARDS) {
    expect(validateCard(c)).toEqual([]);
    const art = cardArt(c.id);
    if (art.startsWith('data:')) expect(decodeURIComponent(art)).toContain('<svg');
    else expect(existsSync('public/' + art)).toBe(true);
  }
});

it('Normal 固定种子，按正常受击与续关规则运行至结算', () => {
  const w = new World({ seed: 20261026 });
  w.setDifficulty('normal');
  w.startAct(0);
  let purchases = 0;
  for (let frame = 0; frame < 72000 && w.phase !== 'cleared'; frame++) {
    if (w.phase === 'dead') expect(w.doContinue()).toBe(true);
    if (w.phase === 'shop') {
      if (w.buyShopItem(3).ok) purchases++;
      expect(w.leaveShopAndAdvance()).toBe(true);
    }
    if (frame % 60 === 0 && !w.playSelectedCard()) w.deck.cycleSelection();
    w.step();
  }
  expect(w.debug.anyActive).toBe(false);
  expect(w.kills).toBeGreaterThan(0);
  expect(w.flow.continueCount).toBeGreaterThan(0);
  expect(purchases).toBeGreaterThan(0);
  expect(w.buildRunStats('cleared').actReached).toBe(4);
  expect(w.phase).toBe('cleared');
});

it('已满符卡的服务拒绝扣钱，留待下次交易', () => {
  const w = new World();
  w.debugJumpToShop(0);
  w.coins = 500;
  w.debugSetSpells(9);
  expect(w.buyShopItem(7)).toEqual({ ok: false, reason: 'spell_full' });
  expect(w.shop.state.items[7]!.sold).toBe(false);
  expect(w.coins).toBe(500);
});
