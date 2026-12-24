export type GameScreen =
  | 'title'
  | 'missions'
  | 'loadout'
  | 'shop'
  | 'stats'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'gameover';

export type GameMode = 'campaign' | 'free' | 'time' | 'survival' | 'sandbox';

export type CameraMode = 'orbit' | 'fps' | 'hero';

export type WeaponId =
  | 'sticky_bomb'
  | 'tnt'
  | 'cannon'
  | 'rocket'
  | 'grenade'
  | 'demo_charge'
  | 'wrecking_ball'
  | 'missile_system'
  | 'explosive_barrel'
  | 'impact_hammer';

export type UpgradeStat = 'power' | 'range' | 'accuracy' | 'reload';

export type MaterialKind =
  | 'concrete'
  | 'pillar'
  | 'brick'
  | 'wood'
  | 'glass'
  | 'steel'
  | 'roof'
  | 'barrel';

export type BuildingId =
  | 'house'
  | 'duplex'
  | 'factory'
  | 'mall'
  | 'skyscraper'
  | 'bridge'
  | 'towers'
  | 'citadel';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  role: string;
  description: string;
  keyHint: string;
  unlockCost: number;
  shotCost: number;
  damage: number;
  blastRadius: number;
  impulse: number;
  range: number;
  cooldown: number;
  accuracy: number; // 0..1
  pillarBonus: number; // multiplier against pillar/concrete
  fuseSeconds?: number;
  delivery:
    | 'attach'
    | 'remote_block'
    | 'ballistic'
    | 'rocket'
    | 'grenade'
    | 'shaped'
    | 'wrecking_ball'
    | 'missile_salvo'
    | 'barrel'
    | 'instant_ram';
  accent: string;
}

export interface WeaponUpgrades {
  power: number; // 0..5
  range: number;
  accuracy: number;
  reload: number;
}

export interface ComputedWeaponStats {
  damage: number;
  blastRadius: number;
  impulse: number;
  range: number;
  cooldown: number;
  accuracy: number;
  shotCost: number;
}

export interface MissionDef {
  id: string;
  index: number;
  title: string;
  location: string;
  buildingId: BuildingId;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Expert' | 'Boss';
  targetPercent: number;
  budget: number;
  timeLimit: number | null; // seconds or null for untimed
  allowedWeapons?: WeaponId[];
  bonusObjectiveLabel: string;
  bonusCondition:
    | { type: 'under_budget_pct'; maxPct: number }
    | { type: 'under_time'; maxSec: number }
    | { type: 'min_destruction'; pct: number }
    | { type: 'chain_barrels'; count: number }
    | { type: 'max_shots'; count: number };
  rewardCoins: number;
  rewardXp: number;
  cameraDistance: number;
  cameraHeight: number;
  skyPreset: 'day' | 'golden' | 'dusk' | 'overcast';
}

export interface BlockBlueprint {
  id: number;
  gx: number;
  gy: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  material: MaterialKind;
  maxHp: number;
  hp: number;
  mass: number;
  color: number;
  isGround: boolean;
  isStructural: boolean;
  intact: boolean;
  collapsed: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
}

export interface DailyMissionDef {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
  metric: 'missions' | 'blocks' | 'barrels' | 'stars';
}

export interface PlayerStats {
  totalDestroyedBlocks: number;
  totalExplosions: number;
  totalBarrelsDetonated: number;
  totalMissionsCompleted: number;
  totalCoinsEarned: number;
  totalShotsFired: number;
  highestCombo: number;
  survivalBestWave: number;
  totalTimePlayedSec: number;
}

export interface MissionProgress {
  completed: boolean;
  bestStars: number;
  bestDestruction: number;
  bestTimeSec: number | null;
  bestSpend: number | null;
}

export interface GameSettings {
  muted: boolean;
  musicEnabled: boolean;
  autoSlowMo: boolean;
  quality: 'high' | 'balanced';
  sensitivity: number;
}

export interface SaveData {
  version: number;
  coins: number;
  xp: number;
  level: number;
  unlockedWeapons: WeaponId[];
  weaponUpgrades: Record<WeaponId, WeaponUpgrades>;
  missionProgress: Record<string, MissionProgress>;
  unlockedAchievements: string[];
  dailyMissions: DailyMissionDef[];
  dailyDateKey: string;
  stats: PlayerStats;
  settings: GameSettings;
}

export interface HudSnapshot {
  destructionPct: number;
  targetPct: number;
  remainingBlocks: number;
  totalBlocks: number;
  budgetRemaining: number;
  budgetTotal: number;
  spent: number;
  elapsedSec: number;
  timeRemaining: number | null;
  shotsFired: number;
  barrelsTriggered: number;
  activeCharges: number;
  activeWeapon: WeaponId;
  cooldownRatio: number; // 0 ready, 1 cooling
  slowMo: boolean;
  slowMoEnergy: number; // 0..1
  cameraMode: CameraMode;
  comboCount: number;
  wave: number;
  mode: GameMode;
  missionId: string;
  missionTitle: string;
  gravityScale: number;
  targetHitLabel: string;
  objectiveMet: boolean;
  bonusMet: boolean;
}

export interface EvaluationResult {
  victory: boolean;
  destructionPct: number;
  targetPct: number;
  elapsedSec: number;
  spent: number;
  budget: number;
  shotsFired: number;
  barrelsTriggered: number;
  stars: number;
  bonusMet: boolean;
  baseCoins: number;
  starBonusCoins: number;
  efficiencyBonusCoins: number;
  objectiveBonusCoins: number;
  totalCoins: number;
  xpEarned: number;
  failReason?: string;
}
