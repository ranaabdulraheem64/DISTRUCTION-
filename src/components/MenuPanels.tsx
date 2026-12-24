import {
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  Play,
  RotateCcw,
  ShoppingBag,
  Trophy,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  MISSIONS,
  MODE_INFO,
  UPGRADE_LABELS,
  WEAPON_LIST,
  WEAPON_MAP,
  computeWeaponStats,
  getUpgradeCost,
  xpForNextLevel,
} from '../game/catalog';
import type {
  EvaluationResult,
  GameMode,
  MissionDef,
  SaveData,
  UpgradeStat,
  WeaponId,
} from '../game/types';
import { StarIcon, WeaponIcon } from './Icons';

const MODES: GameMode[] = ['campaign', 'free', 'time', 'survival', 'sandbox'];
const UPGRADE_STATS: UpgradeStat[] = ['power', 'range', 'accuracy', 'reload'];

export function MissionsPanel({
  save,
  selectedMode,
  onSelectMode,
  onSelectMission,
  onBack,
  onOpenShop,
}: {
  save: SaveData;
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onSelectMission: (mission: MissionDef) => void;
  onBack: () => void;
  onOpenShop: () => void;
}) {
  const highestCompleted = MISSIONS.reduce(
    (max, m, idx) => (save.missionProgress[m.id]?.completed ? Math.max(max, idx + 1) : max),
    0
  );

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col p-4 sm:p-8 overflow-y-auto panel-scroll"
      style={{ backgroundColor: 'rgba(16, 18, 22, 0.94)' }}
    >
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to title"
              className="flex items-center justify-center w-10 h-10 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-wide text-[#f4f1ea]">
                Mission Dispatch
              </h1>
              <p className="text-xs sm:text-sm text-[#f4f1ea]/65">
                {MODE_INFO[selectedMode].summary}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono-num text-[#f59e0b] font-semibold text-base">
              ${save.coins.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={onOpenShop}
              className="flex items-center gap-1.5 h-10 px-4 rounded-md border border-[#f59e0b]/50 text-[#f59e0b] hover:bg-[#f59e0b]/15 text-xs font-semibold cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              Weapon Shop
            </button>
          </div>
        </div>

        {/* Mode Segmented Bar */}
        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          {MODES.map((m) => {
            const active = selectedMode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onSelectMode(m)}
                className={`h-9 px-4 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#f59e0b] text-[#15171b]'
                    : 'bg-white/6 text-[#f4f1ea]/80 hover:bg-white/12'
                }`}
              >
                {MODE_INFO[m].name}
              </button>
            );
          })}
        </div>

        {/* Mission Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {MISSIONS.map((m, idx) => {
            const prog = save.missionProgress[m.id];
            const locked =
              selectedMode === 'campaign' && idx > highestCompleted && idx > 0;
            return (
              <button
                key={m.id}
                type="button"
                disabled={locked}
                onClick={() => onSelectMission(m)}
                className={`group flex flex-col justify-between text-left p-4 rounded-lg border transition-colors ${
                  locked
                    ? 'border-white/8 bg-white/4 opacity-55 cursor-not-allowed'
                    : 'border-white/15 bg-[#20232a] hover:border-[#f59e0b] cursor-pointer'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#f4f1ea]/55 mb-2">
                    <span className="font-mono-num">
                      0{m.index} · {m.difficulty}
                    </span>
                    {locked ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3].map((s) => (
                          <StarIcon key={s} filled={(prog?.bestStars ?? 0) >= s} className="w-3.5 h-3.5" />
                        ))}
                      </div>
                    )}
                  </div>
                  <h2 className="font-display font-bold text-xl text-[#f4f1ea] leading-tight">
                    {m.title}
                  </h2>
                  <p className="text-xs text-[#f4f1ea]/55 mt-0.5">{m.location}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-white/8 flex flex-col gap-1 text-xs">
                  <div className="flex justify-between text-[#f4f1ea]/80">
                    <span>Target</span>
                    <span className="font-mono-num font-semibold">{m.targetPercent}%</span>
                  </div>
                  <div className="flex justify-between text-[#f4f1ea]/80">
                    <span>Budget</span>
                    <span className="font-mono-num">
                      {selectedMode === 'free' || selectedMode === 'sandbox'
                        ? 'Unlimited'
                        : `$${m.budget.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#f59e0b]">
                    <span>Reward</span>
                    <span className="font-mono-num font-semibold">
                      {selectedMode === 'sandbox'
                        ? 'Practice'
                        : `$${Math.round(
                            m.rewardCoins * (selectedMode === 'time' ? 1.5 : 1)
                          ).toLocaleString()}`}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function LoadoutPanel({
  save,
  mission,
  mode,
  selectedWeapon,
  onSelectWeapon,
  onLaunch,
  onBack,
  onOpenShop,
}: {
  save: SaveData;
  mission: MissionDef;
  mode: GameMode;
  selectedWeapon: WeaponId;
  onSelectWeapon: (id: WeaponId) => void;
  onLaunch: () => void;
  onBack: () => void;
  onOpenShop: () => void;
}) {
  const usableWeapons =
    mode === 'sandbox' ? WEAPON_LIST.map((w) => w.id) : save.unlockedWeapons;

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col p-4 sm:p-8 overflow-y-auto panel-scroll"
      style={{ backgroundColor: 'rgba(16, 18, 22, 0.94)' }}
    >
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to missions"
              className="flex items-center justify-center w-10 h-10 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <p className="text-xs font-semibold text-[#f59e0b] uppercase tracking-wider">
                {MODE_INFO[mode].name} · Mission 0{mission.index}
              </p>
              <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#f4f1ea]">
                {mission.title}
              </h1>
            </div>
          </div>
          <span className="font-mono-num text-[#f59e0b] font-semibold">
            ${save.coins.toLocaleString()}
          </span>
        </div>

        {/* Mission Briefing Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg border border-white/12 bg-[#20232a]">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#f4f1ea]/55">Target</p>
            <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums">
              {mission.targetPercent}%
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#f4f1ea]/55">Budget</p>
            <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums">
              {mode === 'free' || mode === 'sandbox'
                ? '∞'
                : `$${mission.budget.toLocaleString()}`}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#f4f1ea]/55">Time Limit</p>
            <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums">
              {mode === 'free' || mode === 'sandbox' || !mission.timeLimit
                ? 'None'
                : `${
                    mode === 'time'
                      ? Math.max(45, Math.round(mission.timeLimit * 0.62))
                      : mission.timeLimit
                  }s`}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#f4f1ea]/55">Bonus Goal</p>
            <p className="text-xs font-semibold text-[#f59e0b] mt-1 leading-snug">
              {mission.bonusObjectiveLabel}
            </p>
          </div>
        </div>

        {/* Starting Equipment Selector */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display font-bold text-xl text-[#f4f1ea]">
              Select Primary Equipment
            </h2>
            <button
              type="button"
              onClick={onOpenShop}
              className="text-xs font-semibold text-[#f59e0b] hover:underline cursor-pointer"
            >
              Buy & Upgrade Gear →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {WEAPON_LIST.filter((w) => usableWeapons.includes(w.id)).map((w) => {
              const active = selectedWeapon === w.id;
              const stats = computeWeaponStats(w.id, save.weaponUpgrades[w.id]);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWeapon(w.id)}
                  className={`flex flex-col items-center text-center p-3 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#f59e0b] bg-[#f59e0b]/18 text-[#f4f1ea]'
                      : 'border-white/12 bg-[#20232a] hover:border-white/30 text-[#f4f1ea]/85'
                  }`}
                >
                  <WeaponIcon id={w.id} className="w-7 h-7 mb-1.5" />
                  <span className="text-xs font-bold leading-tight">{w.name}</span>
                  <span className="text-[11px] font-mono-num text-[#f59e0b] mt-1">
                    DMG {stats.damage}
                  </span>
                  <span className="text-[10px] font-mono-num text-[#f4f1ea]/55">
                    {mode === 'free' || mode === 'sandbox' ? 'FREE' : `$${stats.shotCost}/shot`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            data-start="true"
            onClick={onLaunch}
            className="flex items-center gap-2 h-12 px-8 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#15171b] font-display font-extrabold text-xl tracking-wider uppercase cursor-pointer"
          >
            <Play className="w-5 h-5 fill-current" />
            Begin Contract
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShopPanel({
  save,
  onUnlock,
  onUpgrade,
  onBack,
}: {
  save: SaveData;
  onUnlock: (id: WeaponId) => void;
  onUpgrade: (id: WeaponId, stat: UpgradeStat) => void;
  onBack: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col p-4 sm:p-8 overflow-y-auto panel-scroll"
      style={{ backgroundColor: 'rgba(16, 18, 22, 0.95)' }}
    >
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex items-center justify-center w-10 h-10 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#f4f1ea]">
                Armory & Upgrades
              </h1>
              <p className="text-xs sm:text-sm text-[#f4f1ea]/65">
                Unlock heavy demolition gear and upgrade power, blast radius, accuracy, and reload.
              </p>
            </div>
          </div>
          <div className="px-4 py-2 rounded-md border border-[#f59e0b]/35 bg-[#20232a] font-mono-num text-[#f59e0b] font-semibold">
            ${save.coins.toLocaleString()}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {WEAPON_LIST.map((w) => {
            const unlocked = save.unlockedWeapons.includes(w.id);
            const up = save.weaponUpgrades[w.id];
            const stats = computeWeaponStats(w.id, up);
            const canUnlock = save.coins >= w.unlockCost;
            return (
              <div
                key={w.id}
                className="flex flex-col gap-3 p-4 rounded-lg border border-white/12 bg-[#20232a]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center justify-center w-12 h-12 rounded-md bg-white/8 text-[#f59e0b]">
                      <WeaponIcon id={w.id} className="w-7 h-7" />
                    </div>
                    <div>
                      <h2 className="font-display font-bold text-xl text-[#f4f1ea] leading-tight">
                        {w.name}
                      </h2>
                      <p className="text-xs text-[#f4f1ea]/60">{w.description}</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#f4f1ea]/75 font-mono-num border-y border-white/8 py-2">
                  <span>DMG {stats.damage}</span>
                  <span>RAD {stats.blastRadius}m</span>
                  <span>CD {stats.cooldown}s</span>
                  <span>${stats.shotCost}/shot</span>
                </div>

                {unlocked ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {UPGRADE_STATS.map((stat) => {
                      const lvl = up?.[stat] ?? 0;
                      const cost = getUpgradeCost(w.id, stat, lvl);
                      const maxed = lvl >= 5;
                      const affordable = save.coins >= cost && !maxed;
                      return (
                        <button
                          key={stat}
                          type="button"
                          disabled={!affordable}
                          onClick={() => onUpgrade(w.id, stat)}
                          className={`flex flex-col items-start p-2 rounded border text-left transition-colors ${
                            maxed
                              ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#f4f1ea]/80'
                              : affordable
                                ? 'border-white/15 hover:border-[#f59e0b] bg-white/6 text-[#f4f1ea] cursor-pointer'
                                : 'border-white/8 bg-white/4 text-[#f4f1ea]/40 cursor-not-allowed'
                          }`}
                        >
                          <span className="text-[11px] font-semibold">
                            {UPGRADE_LABELS[stat].label}
                          </span>
                          <div className="flex gap-0.5 my-1">
                            {[0, 1, 2, 3, 4].map((i) => (
                              <span
                                key={i}
                                className={`w-2.5 h-1 rounded-xs ${
                                  i < lvl ? 'bg-[#f59e0b]' : 'bg-white/15'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-mono-num text-[#f59e0b]">
                            {maxed ? 'MAX' : `$${cost.toLocaleString()}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!canUnlock}
                    onClick={() => onUnlock(w.id)}
                    className={`h-10 rounded-md font-semibold text-xs flex items-center justify-center gap-2 transition-colors ${
                      canUnlock
                        ? 'bg-[#f59e0b] hover:bg-[#fbbf24] text-[#15171b] cursor-pointer'
                        : 'bg-white/8 text-[#f4f1ea]/40 cursor-not-allowed'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Unlock for ${w.unlockCost.toLocaleString()}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function StatsPanel({
  save,
  onClaimDaily,
  onToggleSetting,
  onResetSave,
  onBack,
}: {
  save: SaveData;
  onClaimDaily: (id: string) => void;
  onToggleSetting: (key: 'muted' | 'musicEnabled' | 'autoSlowMo') => void;
  onResetSave: () => void;
  onBack: () => void;
}) {
  const xpReq = xpForNextLevel(save.level);
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col p-4 sm:p-8 overflow-y-auto panel-scroll"
      style={{ backgroundColor: 'rgba(16, 18, 22, 0.95)' }}
    >
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex items-center justify-center w-10 h-10 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#f4f1ea]">
                Records, Daily & Settings
              </h1>
              <p className="text-xs text-[#f4f1ea]/65">
                Level {save.level} · {save.xp} / {xpReq} XP · ${save.coins.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        {/* Career Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Blocks Destroyed', save.stats.totalDestroyedBlocks.toLocaleString()],
            ['Contracts Clear', save.stats.totalMissionsCompleted.toLocaleString()],
            ['Barrels Ignited', save.stats.totalBarrelsDetonated.toLocaleString()],
            ['Highest Chain', `${save.stats.highestCombo}x`],
          ].map(([label, val]) => (
            <div key={label} className="p-3.5 rounded-lg border border-white/12 bg-[#20232a]">
              <p className="text-[11px] uppercase tracking-wider text-[#f4f1ea]/55">{label}</p>
              <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums mt-0.5">
                {val}
              </p>
            </div>
          ))}
        </div>

        {/* Daily Missions */}
        <div>
          <h2 className="font-display font-bold text-xl text-[#f4f1ea] mb-2">Daily Contracts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {save.dailyMissions.map((dm) => {
              const ready = dm.progress >= dm.target && !dm.claimed;
              return (
                <div
                  key={dm.id}
                  className="p-3.5 rounded-lg border border-white/12 bg-[#20232a] flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#f4f1ea]">{dm.title}</p>
                    <p className="text-xs font-mono-num text-[#f4f1ea]/60 mt-0.5">
                      {dm.progress} / {dm.target}
                    </p>
                    <div className="mt-2 h-1.5 rounded bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#f59e0b]"
                        style={{ width: `${Math.min(100, (dm.progress / dm.target) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={() => onClaimDaily(dm.id)}
                    className={`h-8 rounded text-xs font-semibold ${
                      dm.claimed
                        ? 'bg-[#22c55e]/20 text-[#22c55e]'
                        : ready
                          ? 'bg-[#f59e0b] text-[#15171b] hover:bg-[#fbbf24] cursor-pointer'
                          : 'bg-white/6 text-[#f4f1ea]/45'
                    }`}
                  >
                    {dm.claimed ? 'Claimed' : ready ? `Claim $${dm.rewardCoins}` : `$${dm.rewardCoins}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Achievements */}
        <div>
          <h2 className="font-display font-bold text-xl text-[#f4f1ea] mb-2">Achievements</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ACHIEVEMENTS.map((a) => {
              const done = save.unlockedAchievements.includes(a.id);
              return (
                <div
                  key={a.id}
                  className={`flex items-center justify-between p-3 rounded-lg border ${
                    done ? 'border-[#f59e0b]/40 bg-[#f59e0b]/10' : 'border-white/10 bg-[#20232a]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Trophy
                      className={`w-4 h-4 shrink-0 ${done ? 'text-[#f59e0b]' : 'text-white/25'}`}
                    />
                    <div>
                      <p className="text-sm font-semibold text-[#f4f1ea]">{a.title}</p>
                      <p className="text-xs text-[#f4f1ea]/55">{a.description}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono-num text-[#f59e0b] shrink-0">
                    {done ? <Check className="w-4 h-4 text-[#22c55e]" /> : `$${a.rewardCoins}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Settings */}
        <div className="p-4 rounded-lg border border-white/12 bg-[#20232a] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-3">
            {(
              [
                ['muted', 'Mute Audio'],
                ['musicEnabled', 'Ambient Music'],
                ['autoSlowMo', 'Auto Slow-Mo'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onToggleSetting(key)}
                className={`h-9 px-3.5 rounded border text-xs font-semibold cursor-pointer ${
                  save.settings[key]
                    ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#f4f1ea]'
                    : 'border-white/15 bg-white/5 text-[#f4f1ea]/70'
                }`}
              >
                {label}: {save.settings[key] ? 'On' : 'Off'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onResetSave}
            className="text-xs text-[#f87171] hover:underline cursor-pointer"
          >
            Reset Save Progress
          </button>
        </div>
      </div>
    </div>
  );
}

export function PauseModal({
  onResume,
  onRestart,
  onMissions,
  onTitle,
}: {
  onResume: () => void;
  onRestart: () => void;
  onMissions: () => void;
  onTitle: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.72)' }}
    >
      <div className="w-full max-w-sm p-6 rounded-lg border border-white/15 bg-[#1f2229] flex flex-col gap-3">
        <h2 className="font-display font-extrabold text-3xl text-[#f4f1ea] text-center">Paused</h2>
        <button
          type="button"
          onClick={onResume}
          className="h-11 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#15171b] font-display font-bold text-lg tracking-wider uppercase cursor-pointer"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="h-10 rounded-md border border-white/15 hover:border-white/35 text-[#f4f1ea] text-sm font-semibold cursor-pointer"
        >
          Restart Mission
        </button>
        <button
          type="button"
          onClick={onMissions}
          className="h-10 rounded-md border border-white/15 hover:border-white/35 text-[#f4f1ea] text-sm font-semibold cursor-pointer"
        >
          Mission Select
        </button>
        <button
          type="button"
          onClick={onTitle}
          className="h-10 rounded-md text-[#f4f1ea]/70 hover:text-[#f4f1ea] text-sm font-medium cursor-pointer"
        >
          Return to Title
        </button>
      </div>
    </div>
  );
}

export function ResultModal({
  mission,
  result,
  hasNextMission,
  onNext,
  onReplay,
  onShop,
  onMissions,
}: {
  mission: MissionDef;
  result: EvaluationResult;
  hasNextMission: boolean;
  onNext: () => void;
  onReplay: () => void;
  onShop: () => void;
  onMissions: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.78)' }}
    >
      <div className="w-full max-w-md p-6 rounded-lg border border-white/15 bg-[#1f2229] flex flex-col gap-5">
        <div className="text-center">
          <p
            className={`text-xs font-bold uppercase tracking-widest ${
              result.victory ? 'text-[#22c55e]' : 'text-[#f87171]'
            }`}
          >
            {result.victory ? 'Contract Complete' : 'Contract Failed'}
          </p>
          <h2 className="font-display font-extrabold text-4xl text-[#f4f1ea] mt-0.5">
            {mission.title}
          </h2>
          {result.failReason && (
            <p className="text-xs text-[#f4f1ea]/65 mt-1">{result.failReason}</p>
          )}
          <div className="flex items-center justify-center gap-2 mt-3">
            {[1, 2, 3].map((s) => (
              <StarIcon key={s} filled={result.stars >= s} className="w-8 h-8" />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center border-y border-white/10 py-3.5">
          <div>
            <p className="text-[11px] uppercase text-[#f4f1ea]/55">Destroyed</p>
            <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums">
              {result.destructionPct}%
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-[#f4f1ea]/55">Time</p>
            <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums">
              {Math.round(result.elapsedSec)}s
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-[#f4f1ea]/55">Spent</p>
            <p className="font-display font-bold text-2xl text-[#f4f1ea] tabular-nums">
              ${result.spent.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 text-xs">
          <div className="flex justify-between text-[#f4f1ea]/80">
            <span>Contract Payout</span>
            <span className="font-mono-num">${result.baseCoins.toLocaleString()}</span>
          </div>
          {result.efficiencyBonusCoins > 0 && (
            <div className="flex justify-between text-[#f4f1ea]/80">
              <span>Budget Efficiency Bonus</span>
              <span className="font-mono-num">+${result.efficiencyBonusCoins.toLocaleString()}</span>
            </div>
          )}
          {result.objectiveBonusCoins > 0 && (
            <div className="flex justify-between text-[#22c55e]">
              <span>Bonus Objective ({mission.bonusObjectiveLabel})</span>
              <span className="font-mono-num">+${result.objectiveBonusCoins.toLocaleString()}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 mt-1 border-t border-white/10 text-sm font-bold text-[#f59e0b]">
            <span>Total Earned</span>
            <span className="font-mono-num">+${result.totalCoins.toLocaleString()}</span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {result.victory && hasNextMission ? (
            <button
              type="button"
              data-start="true"
              onClick={onNext}
              className="flex items-center justify-center gap-2 h-11 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#15171b] font-display font-bold text-lg tracking-wider uppercase cursor-pointer"
            >
              Next Mission
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onReplay}
              className="flex items-center justify-center gap-2 h-11 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#15171b] font-display font-bold text-lg tracking-wider uppercase cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {result.victory ? 'Play Again' : 'Try Again'}
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onShop}
              className="h-10 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] text-xs font-semibold cursor-pointer"
            >
              Armory & Upgrades
            </button>
            <button
              type="button"
              onClick={onMissions}
              className="h-10 rounded-md border border-white/15 hover:border-white/35 text-[#f4f1ea] text-xs font-semibold cursor-pointer"
            >
              All Missions
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function getWeaponRoleLabel(id: WeaponId): string {
  return WEAPON_MAP[id].role;
}
