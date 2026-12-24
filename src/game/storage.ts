import {
  ACHIEVEMENTS,
  DEFAULT_UNLOCKED_WEAPONS,
  WEAPON_LIST,
  WEAPON_MAP,
  createDailyMissions,
  getTodayKey,
  getUpgradeCost,
  xpForNextLevel,
} from './catalog';
import type {
  EvaluationResult,
  GameSettings,
  SaveData,
  UpgradeStat,
  WeaponId,
  WeaponUpgrades,
} from './types';

const STORAGE_KEY = 'rubbleworks_save_v1';

function createDefaultUpgrades(): Record<WeaponId, WeaponUpgrades> {
  const map = {} as Record<WeaponId, WeaponUpgrades>;
  for (const w of WEAPON_LIST) {
    map[w.id] = { power: 0, range: 0, accuracy: 0, reload: 0 };
  }
  return map;
}

export function createInitialSave(): SaveData {
  return {
    version: 1,
    coins: 900,
    xp: 0,
    level: 1,
    unlockedWeapons: [...DEFAULT_UNLOCKED_WEAPONS],
    weaponUpgrades: createDefaultUpgrades(),
    missionProgress: {},
    unlockedAchievements: [],
    dailyMissions: createDailyMissions(),
    dailyDateKey: getTodayKey(),
    stats: {
      totalDestroyedBlocks: 0,
      totalExplosions: 0,
      totalBarrelsDetonated: 0,
      totalMissionsCompleted: 0,
      totalCoinsEarned: 900,
      totalShotsFired: 0,
      highestCombo: 0,
      survivalBestWave: 0,
      totalTimePlayedSec: 0,
    },
    settings: {
      muted: false,
      musicEnabled: true,
      autoSlowMo: true,
      quality: 'high',
      sensitivity: 1.0,
    },
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = createInitialSave();
    const today = getTodayKey();
    return {
      ...base,
      ...parsed,
      weaponUpgrades: { ...base.weaponUpgrades, ...(parsed.weaponUpgrades ?? {}) },
      missionProgress: parsed.missionProgress ?? {},
      unlockedWeapons:
        parsed.unlockedWeapons && parsed.unlockedWeapons.length > 0
          ? parsed.unlockedWeapons
          : base.unlockedWeapons,
      unlockedAchievements: parsed.unlockedAchievements ?? [],
      dailyMissions:
        parsed.dailyDateKey === today && parsed.dailyMissions?.length
          ? parsed.dailyMissions
          : createDailyMissions(),
      dailyDateKey: today,
      stats: { ...base.stats, ...(parsed.stats ?? {}) },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return createInitialSave();
  }
}

export function persistSaveData(save: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota failures
  }
}

export function unlockWeapon(save: SaveData, weaponId: WeaponId): { save: SaveData; ok: boolean } {
  if (save.unlockedWeapons.includes(weaponId)) {
    return { save, ok: false };
  }
  const cost = WEAPON_MAP[weaponId].unlockCost;
  if (save.coins < cost) {
    return { save, ok: false };
  }
  const next: SaveData = {
    ...save,
    coins: save.coins - cost,
    unlockedWeapons: [...save.unlockedWeapons, weaponId],
  };
  return { save: checkAchievements(next), ok: true };
}

export function purchaseUpgrade(
  save: SaveData,
  weaponId: WeaponId,
  stat: UpgradeStat
): { save: SaveData; ok: boolean } {
  if (!save.unlockedWeapons.includes(weaponId)) {
    return { save, ok: false };
  }
  const cur = save.weaponUpgrades[weaponId]?.[stat] ?? 0;
  if (cur >= 5) return { save, ok: false };
  const cost = getUpgradeCost(weaponId, stat, cur);
  if (save.coins < cost) return { save, ok: false };
  const next: SaveData = {
    ...save,
    coins: save.coins - cost,
    weaponUpgrades: {
      ...save.weaponUpgrades,
      [weaponId]: {
        ...save.weaponUpgrades[weaponId],
        [stat]: cur + 1,
      },
    },
  };
  return { save: next, ok: true };
}

export function applyEvaluationToSave(
  save: SaveData,
  missionId: string,
  result: EvaluationResult,
  destroyedBlocks: number,
  maxCombo: number,
  survivalWave: number
): SaveData {
  let nextXp = save.xp + result.xpEarned;
  let nextLevel = save.level;
  while (nextXp >= xpForNextLevel(nextLevel)) {
    nextXp -= xpForNextLevel(nextLevel);
    nextLevel += 1;
  }

  const prevProg = save.missionProgress[missionId];
  const nextProg = result.victory
    ? {
        completed: true,
        bestStars: Math.max(prevProg?.bestStars ?? 0, result.stars),
        bestDestruction: Math.max(prevProg?.bestDestruction ?? 0, result.destructionPct),
        bestTimeSec:
          prevProg?.bestTimeSec != null
            ? Math.min(prevProg.bestTimeSec, result.elapsedSec)
            : result.elapsedSec,
        bestSpend:
          prevProg?.bestSpend != null ? Math.min(prevProg.bestSpend, result.spent) : result.spent,
      }
    : prevProg ?? {
        completed: false,
        bestStars: 0,
        bestDestruction: result.destructionPct,
        bestTimeSec: null,
        bestSpend: null,
      };

  const dailyMissions = save.dailyMissions.map((dm) => {
    if (dm.claimed) return dm;
    let inc = 0;
    if (dm.metric === 'blocks') inc = destroyedBlocks;
    if (dm.metric === 'missions' && result.victory) inc = 1;
    if (dm.metric === 'barrels') inc = result.barrelsTriggered;
    if (dm.metric === 'stars' && result.victory) inc = result.stars;
    return {
      ...dm,
      progress: Math.min(dm.target, dm.progress + inc),
    };
  });

  const next: SaveData = {
    ...save,
    coins: save.coins + result.totalCoins,
    xp: nextXp,
    level: nextLevel,
    missionProgress: {
      ...save.missionProgress,
      [missionId]: nextProg,
    },
    dailyMissions,
    stats: {
      totalDestroyedBlocks: save.stats.totalDestroyedBlocks + destroyedBlocks,
      totalExplosions: save.stats.totalExplosions + result.shotsFired,
      totalBarrelsDetonated: save.stats.totalBarrelsDetonated + result.barrelsTriggered,
      totalMissionsCompleted: save.stats.totalMissionsCompleted + (result.victory ? 1 : 0),
      totalCoinsEarned: save.stats.totalCoinsEarned + result.totalCoins,
      totalShotsFired: save.stats.totalShotsFired + result.shotsFired,
      highestCombo: Math.max(save.stats.highestCombo, maxCombo),
      survivalBestWave: Math.max(save.stats.survivalBestWave, survivalWave),
      totalTimePlayedSec: save.stats.totalTimePlayedSec + Math.round(result.elapsedSec),
    },
  };

  return checkAchievements(next);
}

export function checkAchievements(save: SaveData): SaveData {
  const unlocked = new Set(save.unlockedAchievements);
  let bonusCoins = 0;
  const completedCount = Object.values(save.missionProgress).filter((p) => p.completed).length;
  const hasThreeStars = Object.values(save.missionProgress).some((p) => p.bestStars >= 3);

  const checks: Record<string, boolean> = {
    first_dust: completedCount >= 1,
    wreck_150: save.stats.totalDestroyedBlocks >= 150,
    wreck_600: save.stats.totalDestroyedBlocks >= 600,
    chain_master: save.stats.totalBarrelsDetonated >= 10,
    three_star: hasThreeStars,
    arsenal_5: save.unlockedWeapons.length >= 5,
    campaign_4: completedCount >= 4,
    citadel_fall: Boolean(save.missionProgress.m8_citadel?.completed),
  };

  for (const ach of ACHIEVEMENTS) {
    if (!unlocked.has(ach.id) && checks[ach.id]) {
      unlocked.add(ach.id);
      bonusCoins += ach.rewardCoins;
    }
  }

  if (bonusCoins === 0 && unlocked.size === save.unlockedAchievements.length) {
    return save;
  }

  return {
    ...save,
    coins: save.coins + bonusCoins,
    unlockedAchievements: Array.from(unlocked),
  };
}

export function claimDailyMission(save: SaveData, dailyId: string): SaveData {
  let reward = 0;
  const nextDaily = save.dailyMissions.map((dm) => {
    if (dm.id === dailyId && !dm.claimed && dm.progress >= dm.target) {
      reward = dm.rewardCoins;
      return { ...dm, claimed: true };
    }
    return dm;
  });
  if (reward === 0) return save;
  return {
    ...save,
    coins: save.coins + reward,
    dailyMissions: nextDaily,
    stats: {
      ...save.stats,
      totalCoinsEarned: save.stats.totalCoinsEarned + reward,
    },
  };
}

export function updateSettings(save: SaveData, patch: Partial<GameSettings>): SaveData {
  return {
    ...save,
    settings: { ...save.settings, ...patch },
  };
}
