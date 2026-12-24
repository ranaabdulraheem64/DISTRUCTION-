import {
  Camera,
  ChevronDown,
  ChevronUp,
  Flame,
  Gauge,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { MISSIONS, WEAPON_LIST, WEAPON_MAP, computeWeaponStats } from '../game/catalog';
import type { BuildingId, HudSnapshot, WeaponId, WeaponUpgrades } from '../game/types';
import { WeaponIcon } from './Icons';

interface PlayingHudProps {
  hud: HudSnapshot;
  availableWeapons: WeaponId[];
  weaponUpgrades: Record<WeaponId, WeaponUpgrades>;
  muted: boolean;
  onSelectWeapon: (id: WeaponId) => void;
  onDetonate: () => void;
  onCycleCamera: () => void;
  onToggleSlowMo: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onFinishEarly: () => void;
  onSandboxBuilding: (buildingId: BuildingId) => void;
  onSandboxGravity: (g: number) => void;
  onSandboxBarrels: () => void;
}

export function PlayingHud({
  hud,
  availableWeapons,
  weaponUpgrades,
  muted,
  onSelectWeapon,
  onDetonate,
  onCycleCamera,
  onToggleSlowMo,
  onToggleMute,
  onPause,
  onRestart,
  onFinishEarly,
  onSandboxBuilding,
  onSandboxGravity,
  onSandboxBarrels,
}: PlayingHudProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const progressRatio = Math.min(100, (hud.destructionPct / Math.max(1, hud.targetPct)) * 100);
  const activeDef = WEAPON_MAP[hud.activeWeapon];
  const isUnlimited = hud.mode === 'free' || hud.mode === 'sandbox';

  const formatTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Destruction Readout Cluster */}
        <div
          className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-md border border-white/15 min-w-[122px] sm:min-w-[216px]"
          style={{ backgroundColor: 'rgba(18, 20, 25, 0.88)' }}
        >
          <div className="flex items-baseline justify-between gap-2 sm:gap-3">
            <span className="font-display font-extrabold text-2xl sm:text-4xl leading-none text-[#f4f1ea] tabular-nums">
              {hud.destructionPct}%
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold text-[#f59e0b] uppercase tracking-wider whitespace-nowrap">
              {hud.mode === 'sandbox' ? 'Sandbox' : `${hud.targetPct}%`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 sm:h-2 rounded-sm bg-white/12 overflow-hidden">
            <div
              className="h-full transition-transform duration-150 origin-left"
              style={{
                width: '100%',
                transform: `scaleX(${progressRatio / 100})`,
                backgroundColor: hud.objectiveMet ? '#22c55e' : '#f59e0b',
              }}
            />
          </div>
          <div className="mt-1 sm:mt-1.5 flex items-center justify-between text-[10px] sm:text-[11px] text-[#f4f1ea]/75 tabular-nums">
            <span>{isUnlimited ? 'Unlimited' : `$${hud.budgetRemaining.toLocaleString()}`}</span>
            {hud.comboCount >= 4 && (
              <span className="text-[#fb923c] font-bold">{hud.comboCount}x</span>
            )}
          </div>
        </div>

        {/* Top-Center: Timer / Wave / Sandbox Swapper */}
        <div className="hidden md:flex flex-col items-center gap-1.5">
          {hud.timeRemaining !== null && (
            <div
              className="px-4 py-1.5 rounded-md border border-white/15 font-mono-num font-semibold text-lg tracking-wider"
              style={{
                backgroundColor: 'rgba(18, 20, 25, 0.88)',
                color: hud.timeRemaining <= 15 ? '#f87171' : '#f4f1ea',
              }}
            >
              {hud.mode === 'survival' ? `W${hud.wave} · ` : ''}
              {formatTime(hud.timeRemaining)}
            </div>
          )}
          {hud.mode === 'sandbox' && (
            <div
              className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-md border border-white/15 text-xs"
              style={{ backgroundColor: 'rgba(18, 20, 25, 0.9)' }}
            >
              <select
                aria-label="Choose building"
                onChange={(e) => onSandboxBuilding(e.target.value as BuildingId)}
                defaultValue="house"
                className="bg-[#272a32] text-[#f4f1ea] px-2 py-1 rounded text-xs border border-white/10 focus:outline-none"
              >
                {MISSIONS.map((m) => (
                  <option key={m.buildingId} value={m.buildingId}>
                    {m.title}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-[#f4f1ea]/80 whitespace-nowrap">
                G {hud.gravityScale.toFixed(1)}x
                <input
                  type="range"
                  min={0.3}
                  max={1.8}
                  step={0.1}
                  value={hud.gravityScale}
                  onChange={(e) => onSandboxGravity(Number(e.target.value))}
                  className="w-16 accent-[#f59e0b]"
                />
              </label>
              <button
                type="button"
                onClick={onSandboxBarrels}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#ea580c] hover:bg-[#f97316] text-white font-semibold cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5" />
                Barrels
              </button>
            </div>
          )}
        </div>

        {/* Top-Right: Utility Icon Buttons */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
          {hud.mode === 'free' && hud.destructionPct >= 10 && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onFinishEarly();
              }}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-md bg-[#f59e0b] text-[#15171b] text-xs font-bold hover:bg-[#fbbf24] cursor-pointer whitespace-nowrap"
            >
              Finish
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Cycle camera angle"
            title="Camera [C]"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="flex items-center justify-center gap-1 w-8 h-8 sm:w-auto sm:h-9 sm:px-2.5 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'rgba(18, 20, 25, 0.88)' }}
          >
            <Camera className="w-4 h-4 text-[#f59e0b]" />
            <span className="hidden sm:inline uppercase">{hud.cameraMode}</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle slow motion"
            title="Slow Motion [Q]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSlowMo();
            }}
            className={`flex items-center justify-center gap-1 w-8 h-8 sm:w-auto sm:h-9 sm:px-2.5 rounded-md border text-xs font-semibold cursor-pointer ${
              hud.slowMo
                ? 'border-[#f59e0b] text-[#f59e0b]'
                : 'border-white/15 text-[#f4f1ea] hover:border-[#f59e0b]/60'
            }`}
            style={{ backgroundColor: 'rgba(18, 20, 25, 0.88)' }}
          >
            <Gauge className="w-4 h-4" />
            <span className="hidden sm:inline tabular-nums">{Math.round(hud.slowMoEnergy * 100)}%</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            style={{ backgroundColor: 'rgba(18, 20, 25, 0.88)' }}
          >
            {muted ? <VolumeX className="w-4 h-4 text-white/60" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart mission"
            title="Restart [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            style={{ backgroundColor: 'rgba(18, 20, 25, 0.88)' }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause game"
            title="Pause [Esc / P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] cursor-pointer"
            style={{ backgroundColor: 'rgba(18, 20, 25, 0.88)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Subtle center crosshair strictly in first-person view */}
      {hud.cameraMode === 'fps' && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div className="w-5 h-5 rounded-full border border-[#f59e0b]/85 flex items-center justify-center">
            <div className="w-1 h-1 rounded-full bg-[#f4f1ea]" />
          </div>
        </div>
      )}

      {/* Bottom Unified Collapsible Weapon Dock */}
      <div className="flex flex-col items-center gap-1.5">
        {hud.activeCharges > 0 && (
          <button
            type="button"
            onClick={onDetonate}
            className="pointer-events-auto flex items-center gap-2 h-10 px-5 rounded-md bg-[#dc2626] hover:bg-[#ef4444] text-white font-display font-bold text-lg tracking-wider uppercase shadow-lg cursor-pointer"
          >
            <Zap className="w-4 h-4 fill-current" />
            Detonate {hud.activeCharges} TNT [F]
          </button>
        )}

        <div className="pointer-events-auto flex flex-col items-center max-w-full">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            aria-label={dockCollapsed ? 'Show weapon dock' : 'Hide weapon dock'}
            className="flex items-center gap-1 px-3 py-0.5 rounded-t-md border border-b-0 border-white/15 text-[11px] font-semibold text-[#f4f1ea]/80 hover:text-[#f59e0b] cursor-pointer"
            style={{ backgroundColor: 'rgba(18, 20, 25, 0.9)' }}
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? activeDef.name : 'Weapons'}
          </button>

          {!dockCollapsed && (
            <div
              className="flex items-center gap-1.5 p-1.5 rounded-md border border-white/15 overflow-x-auto max-w-[96vw] panel-scroll"
              style={{ backgroundColor: 'rgba(18, 20, 25, 0.92)' }}
            >
              {WEAPON_LIST.filter((w) => availableWeapons.includes(w.id)).map((w) => {
                const selected = hud.activeWeapon === w.id;
                const stats = computeWeaponStats(w.id, weaponUpgrades[w.id]);
                const cannotAfford = !isUnlimited && hud.budgetRemaining < stats.shotCost;
                return (
                  <button
                    key={w.id}
                    type="button"
                    tabIndex={-1}
                    aria-label={`${w.name} (${w.role})`}
                    title={`${w.name} · ${w.role}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectWeapon(w.id);
                    }}
                    className={`relative flex flex-col items-center justify-center min-w-[66px] sm:min-w-[74px] h-[58px] px-2 rounded transition-colors cursor-pointer shrink-0 border ${
                      selected
                        ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#f4f1ea]'
                        : cannotAfford
                          ? 'border-white/5 bg-white/5 text-[#f4f1ea]/35'
                          : 'border-white/10 bg-white/5 text-[#f4f1ea]/85 hover:border-white/30'
                    }`}
                  >
                    <span className="absolute top-1 left-1.5 text-[10px] font-mono-num text-[#f4f1ea]/50">
                      {w.keyHint}
                    </span>
                    <WeaponIcon id={w.id} className="w-5 h-5" />
                    <span className="text-[11px] font-semibold leading-tight mt-0.5 truncate max-w-[66px]">
                      {w.shortName}
                    </span>
                    <span className="text-[10px] font-mono-num text-[#f59e0b] leading-none">
                      {isUnlimited ? 'FREE' : `$${stats.shotCost}`}
                    </span>
                    {selected && hud.cooldownRatio > 0.02 && (
                      <span
                        className="absolute bottom-0 left-0 right-0 h-1 bg-[#f59e0b] origin-left rounded-b"
                        style={{ transform: `scaleX(${1 - hud.cooldownRatio})` }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
