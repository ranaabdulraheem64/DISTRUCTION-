import { Play, ShoppingBag, Target, Trophy } from 'lucide-react';
import { RubbleworksLogo } from './Icons';

interface TitleScreenProps {
  coins: number;
  level: number;
  completedCount: number;
  totalMissions: number;
  onQuickPlay: () => void;
  onOpenMissions: () => void;
  onOpenShop: () => void;
  onOpenStats: () => void;
}

export function TitleScreen({
  coins,
  level,
  completedCount,
  totalMissions,
  onQuickPlay,
  onOpenMissions,
  onOpenShop,
  onOpenStats,
}: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-6 sm:p-10">
      {/* Upper scrim for crisp sky contrast without darkening the hero building */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(108deg, rgba(16,18,22,0.72) 0%, rgba(16,18,22,0.28) 44%, rgba(16,18,22,0) 70%)',
        }}
      />

      {/* Top row: minimal player purse */}
      <div className="relative z-10 flex items-start justify-end">
        <div
          className="pointer-events-auto flex items-center gap-4 px-4 py-2 rounded-md border border-[#f59e0b]/30 text-sm"
          style={{ backgroundColor: 'rgba(20, 22, 27, 0.88)' }}
        >
          <span className="font-mono-num text-[#f59e0b] font-semibold">${coins.toLocaleString()}</span>
          <span className="text-[#f4f1ea]/35" aria-hidden="true">·</span>
          <span className="text-[#f4f1ea]/90 tabular-nums">Lv. {level}</span>
          <span className="text-[#f4f1ea]/35" aria-hidden="true">·</span>
          <span className="text-[#f4f1ea]/75 tabular-nums">
            {completedCount}/{totalMissions} Clear
          </span>
        </div>
      </div>

      {/* Calm left-third hero lockup & single clear primary CTA */}
      <div className="relative z-10 max-w-md my-auto">
        <RubbleworksLogo className="w-full max-w-[390px] h-auto mb-6" />

        <div className="pointer-events-auto flex flex-col gap-3 max-w-[300px]">
          <button
            type="button"
            data-start="true"
            onClick={onQuickPlay}
            className="flex items-center justify-center gap-2.5 h-13 px-6 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] active:scale-[0.98] text-[#15171b] font-display font-extrabold text-xl tracking-wider uppercase transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f4f1ea] shadow-lg"
          >
            <Play className="w-5 h-5 fill-current" />
            Start Demolition
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onOpenMissions}
              className="flex items-center justify-center gap-1.5 h-10 px-2 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(20, 22, 27, 0.86)' }}
            >
              <Target className="w-3.5 h-3.5 text-[#f59e0b]" />
              Missions
            </button>
            <button
              type="button"
              onClick={onOpenShop}
              className="flex items-center justify-center gap-1.5 h-10 px-2 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(20, 22, 27, 0.86)' }}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#f59e0b]" />
              Shop
            </button>
            <button
              type="button"
              onClick={onOpenStats}
              className="flex items-center justify-center gap-1.5 h-10 px-2 rounded-md border border-white/15 hover:border-[#f59e0b]/60 text-[#f4f1ea] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(20, 22, 27, 0.86)' }}
            >
              <Trophy className="w-3.5 h-3.5 text-[#f59e0b]" />
              Records
            </button>
          </div>
        </div>
      </div>

      {/* Single flat control hint line in bottom safe margin */}
      <div className="relative z-10 text-center sm:text-left">
        <p className="text-xs sm:text-[13px] font-medium text-[#f4f1ea]/85 hud-text-shadow tracking-wide">
          Drag Orbit · Click Fire · 1–0 Weapons · F Detonate TNT · Q Slow-Mo · C Camera · Esc Pause
        </p>
      </div>
    </div>
  );
}
