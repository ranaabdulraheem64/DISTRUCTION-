import { WEAPON_MAP } from './catalog';
import type {
  BlockBlueprint,
  EvaluationResult,
  GameMode,
  MissionDef,
  WeaponId,
} from './types';

export interface BlastHit {
  blockId: number;
  damage: number;
  falloff: number;
  destroyed: boolean;
  isBarrel: boolean;
}

export function calculateBlockDamage(
  block: BlockBlueprint,
  weaponId: WeaponId,
  baseDamage: number,
  blastRadius: number,
  distance: number
): { damage: number; falloff: number } {
  if (distance > blastRadius) {
    return { damage: 0, falloff: 0 };
  }
  const normalized = distance / Math.max(0.01, blastRadius);
  const falloff = Math.max(0.22, 1 - normalized * normalized * 0.78);
  const def = WEAPON_MAP[weaponId];

  let materialMult = 1;
  if (block.material === 'pillar' || block.material === 'concrete' || block.material === 'steel') {
    materialMult = def.pillarBonus;
  } else if (block.material === 'glass') {
    materialMult = 1.9;
  } else if (block.material === 'barrel') {
    materialMult = 2.2;
  } else if (block.material === 'wood') {
    materialMult = 1.25;
  }

  return {
    damage: Math.round(baseDamage * falloff * materialMult),
    falloff,
  };
}

/**
 * Pure structural connectivity solver.
 * Any intact block that no longer has an orthogonal/diagonal-vertical path
 * to a grounded block (y === 0) is returned in the detached ID list.
 */
export function findUnsupportedBlockIds(blocks: BlockBlueprint[]): number[] {
  const byGrid = new Map<string, BlockBlueprint>();
  const intact: BlockBlueprint[] = [];

  for (const blk of blocks) {
    if (!blk.intact) continue;
    intact.push(blk);
    byGrid.set(`${blk.gx},${blk.gy},${blk.gz}`, blk);
  }

  const supported = new Set<number>();
  const queue: BlockBlueprint[] = [];

  for (const blk of intact) {
    if (blk.isGround || blk.gy === 0) {
      supported.add(blk.id);
      queue.push(blk);
    }
  }

  const dirs: ReadonlyArray<readonly [number, number, number]> = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];

  // Structural cantilever support: tracks horizontal distance from a vertical support column
  // so long unsupported overhangs break off realistically instead of floating forever.
  const lateralLoad = new Map<number, number>();
  for (const blk of queue) {
    lateralLoad.set(blk.id, 0);
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const curLoad = lateralLoad.get(cur.id) ?? 0;

    for (const [dx, dy, dz] of dirs) {
      const next = byGrid.get(`${cur.gx + dx},${cur.gy + dy},${cur.gz + dz}`);
      if (!next) continue;

      const isVertical = dy !== 0;
      // Moving upward resets horizontal overhang stress only if the block below is strong
      const nextLoad = isVertical
        ? next.material === 'pillar' || next.material === 'steel'
          ? 0
          : Math.max(0, curLoad - 0.5)
        : curLoad + 1;

      const maxCantilever =
        next.material === 'steel'
          ? 4.5
          : next.material === 'concrete' || next.material === 'pillar'
            ? 3.2
            : 2.2;

      if (nextLoad > maxCantilever) continue;

      const prevLoad = lateralLoad.get(next.id);
      if (prevLoad === undefined || nextLoad < prevLoad) {
        lateralLoad.set(next.id, nextLoad);
        supported.add(next.id);
        queue.push(next);
      }
    }
  }

  const detached: number[] = [];
  for (const blk of intact) {
    if (!supported.has(blk.id)) {
      detached.push(blk.id);
    }
  }
  return detached;
}

export function computeDestructionPercent(totalBlocks: number, destroyedBlocks: number): number {
  if (totalBlocks <= 0) return 0;
  return Math.min(100, Math.round((destroyedBlocks / totalBlocks) * 100));
}

export function checkBonusCondition(
  mission: MissionDef,
  ctx: {
    spent: number;
    elapsedSec: number;
    destructionPct: number;
    barrelsTriggered: number;
    shotsFired: number;
  }
): boolean {
  const cond = mission.bonusCondition;
  switch (cond.type) {
    case 'under_budget_pct':
      return ctx.spent <= mission.budget * (cond.maxPct / 100);
    case 'under_time':
      return ctx.elapsedSec <= cond.maxSec;
    case 'min_destruction':
      return ctx.destructionPct >= cond.pct;
    case 'chain_barrels':
      return ctx.barrelsTriggered >= cond.count;
    case 'max_shots':
      return ctx.shotsFired <= cond.count;
  }
}

export function evaluateMissionResult(params: {
  mission: MissionDef;
  mode: GameMode;
  victory: boolean;
  destructionPct: number;
  elapsedSec: number;
  spent: number;
  shotsFired: number;
  barrelsTriggered: number;
  failReason?: string;
}): EvaluationResult {
  const {
    mission,
    mode,
    victory,
    destructionPct,
    elapsedSec,
    spent,
    shotsFired,
    barrelsTriggered,
    failReason,
  } = params;

  const bonusMet = checkBonusCondition(mission, {
    spent,
    elapsedSec,
    destructionPct,
    barrelsTriggered,
    shotsFired,
  });

  let stars = 0;
  if (victory) {
    stars = 1;
    if (destructionPct >= Math.min(95, mission.targetPercent + 15) || bonusMet) {
      stars = 2;
    }
    if (destructionPct >= Math.min(98, mission.targetPercent + 20) && bonusMet) {
      stars = 3;
    }
  }

  const modeMult = mode === 'time' ? 1.5 : mode === 'free' ? 0.55 : mode === 'sandbox' ? 0 : 1;
  const baseCoins = victory
    ? Math.round(mission.rewardCoins * modeMult)
    : Math.round(mission.rewardCoins * (destructionPct / 100) * 0.25 * modeMult);

  const starBonusCoins = victory ? Math.round((stars - 1) * mission.rewardCoins * 0.22 * modeMult) : 0;
  const unusedRatio = Math.max(0, 1 - spent / Math.max(1, mission.budget));
  const efficiencyBonusCoins =
    victory && mode !== 'free' && mode !== 'sandbox'
      ? Math.round(unusedRatio * mission.rewardCoins * 0.25)
      : 0;
  const objectiveBonusCoins = victory && bonusMet ? Math.round(mission.rewardCoins * 0.3 * modeMult) : 0;
  const totalCoins = baseCoins + starBonusCoins + efficiencyBonusCoins + objectiveBonusCoins;
  const xpEarned =
    mode === 'sandbox'
      ? 0
      : victory
        ? Math.round(mission.rewardXp * (1 + (stars - 1) * 0.2))
        : Math.round(mission.rewardXp * 0.2);

  return {
    victory,
    destructionPct,
    targetPct: mission.targetPercent,
    elapsedSec,
    spent,
    budget: mission.budget,
    shotsFired,
    barrelsTriggered,
    stars,
    bonusMet,
    baseCoins,
    starBonusCoins,
    efficiencyBonusCoins,
    objectiveBonusCoins,
    totalCoins,
    xpEarned,
    failReason,
  };
}
