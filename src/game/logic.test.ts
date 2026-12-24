import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStructure } from './buildings';
import {
  MISSIONS,
  computeWeaponStats,
  getUpgradeCost,
} from './catalog';
import {
  calculateBlockDamage,
  computeDestructionPercent,
  evaluateMissionResult,
  findUnsupportedBlockIds,
} from './physics';
import {
  applyEvaluationToSave,
  claimDailyMission,
  createInitialSave,
  purchaseUpgrade,
  unlockWeapon,
} from './storage';
import type { BuildingId } from './types';

test('all 8 building blueprints are non-empty, grounded, and start structurally connected', () => {
  const ids: BuildingId[] = [
    'house',
    'duplex',
    'factory',
    'mall',
    'skyscraper',
    'bridge',
    'towers',
    'citadel',
  ];
  for (const id of ids) {
    const blocks = buildStructure(id);
    assert.ok(blocks.length >= 40, `${id} should have rich block count`);
    const groundCount = blocks.filter((b) => b.isGround).length;
    assert.ok(groundCount >= 4, `${id} should have grounded supports`);
    const detached = findUnsupportedBlockIds(blocks);
    // Allow at most 1-2 decorative antenna tips/barrels to not be flagged unexpectedly
    assert.ok(
      detached.length === 0,
      `${id} started with ${detached.length} unsupported blocks`
    );
  }
});

test('destroying all ground blocks detaches entire upper structure', () => {
  const blocks = buildStructure('house');
  for (const b of blocks) {
    if (b.isGround) b.intact = false;
  }
  const detached = findUnsupportedBlockIds(blocks);
  const remainingUpper = blocks.filter((b) => b.intact).length;
  assert.equal(detached.length, remainingUpper);
});

test('blast damage respects distance falloff and demo charge pillar bonus', () => {
  const pillar = buildStructure('skyscraper').find((b) => b.material === 'pillar')!;
  const brick = buildStructure('house').find((b) => b.material === 'brick')!;

  const near = calculateBlockDamage(brick, 'rocket', 200, 6, 0.5);
  const far = calculateBlockDamage(brick, 'rocket', 200, 6, 5.5);
  const out = calculateBlockDamage(brick, 'rocket', 200, 6, 7.0);
  assert.ok(near.damage > far.damage, 'near blast should deal more damage');
  assert.equal(out.damage, 0, 'outside radius should deal zero damage');

  const shapedOnPillar = calculateBlockDamage(pillar, 'demo_charge', 200, 6, 1.0);
  const grenadeOnPillar = calculateBlockDamage(pillar, 'grenade', 200, 6, 1.0);
  assert.ok(
    shapedOnPillar.damage > grenadeOnPillar.damage * 1.8,
    'demo charge should outperform grenade against pillars'
  );
});

test('mission evaluation awards 3 stars when destruction and bonus objectives are met', () => {
  const mission = MISSIONS[0];
  const res = evaluateMissionResult({
    mission,
    mode: 'campaign',
    victory: true,
    destructionPct: 92,
    elapsedSec: 24,
    spent: 900,
    shotsFired: 5,
    barrelsTriggered: 2,
  });
  assert.equal(res.victory, true);
  assert.equal(res.bonusMet, true);
  assert.equal(res.stars, 3);
  assert.ok(res.totalCoins > res.baseCoins);
  assert.equal(computeDestructionPercent(100, 55), 55);
});

test('weapon unlock, upgrade scaling, evaluation persistence, and daily rewards work cleanly', () => {
  let save = createInitialSave();
  assert.equal(unlockWeapon(save, 'missile_system').ok, false, 'too expensive initially');

  save = { ...save, coins: 1200 };
  const unlocked = unlockWeapon(save, 'grenade');
  assert.equal(unlocked.ok, true);
  assert.ok(unlocked.save.unlockedWeapons.includes('grenade'));

  const upCost = getUpgradeCost('cannon', 'power', 0);
  assert.ok(upCost > 0);
  const baseCannon = computeWeaponStats('cannon', unlocked.save.weaponUpgrades.cannon);
  const upgraded = purchaseUpgrade(unlocked.save, 'cannon', 'power');
  assert.equal(upgraded.ok, true);
  const nextCannon = computeWeaponStats('cannon', upgraded.save.weaponUpgrades.cannon);
  assert.ok(nextCannon.damage > baseCannon.damage);

  const evalRes = evaluateMissionResult({
    mission: MISSIONS[0],
    mode: 'campaign',
    victory: true,
    destructionPct: 88,
    elapsedSec: 22,
    spent: 800,
    shotsFired: 4,
    barrelsTriggered: 6,
  });
  const afterMission = applyEvaluationToSave(upgraded.save, MISSIONS[0].id, evalRes, 130, 12, 0);
  assert.equal(afterMission.missionProgress[MISSIONS[0].id].completed, true);
  assert.ok(afterMission.unlockedAchievements.includes('first_dust'));

  const barrelDaily = afterMission.dailyMissions.find((d) => d.id === 'daily_barrels')!;
  assert.equal(barrelDaily.progress, barrelDaily.target);
  const coinsBefore = afterMission.coins;
  const claimed = claimDailyMission(afterMission, 'daily_barrels');
  assert.equal(claimed.coins, coinsBefore + barrelDaily.rewardCoins);
});
