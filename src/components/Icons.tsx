import type { WeaponId } from '../game/types';

export function RubbleworksLogo({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 92"
      className={className}
      role="img"
      aria-label="Rubbleworks"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Emblem mark: fractured steel beam tower */}
      <g transform="translate(2, 8)">
        <rect x="0" y="0" width="72" height="72" rx="8" fill="#181a1f" stroke="#f59e0b" strokeWidth="3" />
        <path d="M16 58 L26 22 L38 14 L42 36 L34 40 L38 58 Z" fill="#f4f1ea" />
        <path d="M44 26 L56 18 L58 58 L44 58 L46 42 Z" fill="#f59e0b" />
        <path d="M12 58 L60 58" stroke="#f59e0b" strokeWidth="4" strokeLinecap="square" />
        <rect x="20" y="64" width="32" height="3" fill="#e85d04" />
      </g>
      {/* Bold condensed display lettering */}
      <text
        x="88"
        y="52"
        fill="#f4f1ea"
        fontFamily="Barlow Condensed, system-ui, sans-serif"
        fontWeight="800"
        fontSize="54"
        letterSpacing="2"
        style={{ paintOrder: 'stroke fill', stroke: '#121418', strokeWidth: 4 }}
      >
        RUBBLEWORKS
      </text>
      <text
        x="90"
        y="74"
        fill="#f59e0b"
        fontFamily="Barlow Condensed, system-ui, sans-serif"
        fontWeight="600"
        fontSize="16"
        letterSpacing="4.5"
        style={{ paintOrder: 'stroke fill', stroke: '#121418', strokeWidth: 2 }}
      >
        3D DEMOLITION SIMULATOR
      </text>
    </svg>
  );
}

export function WeaponIcon({ id, className = 'w-6 h-6' }: { id: WeaponId; className?: string }) {
  switch (id) {
    case 'sticky_bomb':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="13" r="6.5" fill="rgba(239,68,68,0.22)" />
          <path d="M12 6.5V4M9 4h6" />
          <circle cx="12" cy="13" r="2" fill="#ef4444" stroke="none" />
          <path d="M4.5 9.5l2 1.2M19.5 9.5l-2 1.2" />
        </svg>
      );
    case 'tnt':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="8" width="5" height="12" rx="1" fill="rgba(220,38,38,0.28)" />
          <rect x="9.5" y="7" width="5" height="13" rx="1" fill="rgba(220,38,38,0.38)" />
          <rect x="15" y="8" width="5" height="12" rx="1" fill="rgba(220,38,38,0.28)" />
          <path d="M3.5 13h17M12 7c0-2.5 2-3.5 4-3" />
        </svg>
      );
    case 'cannon':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="14" cy="10" r="5" fill="rgba(148,163,184,0.3)" />
          <path d="M5 17l5-4M4 13l3-2M7 20l4-2.5" />
          <circle cx="12.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'grenade':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="12" cy="14" rx="5.5" ry="6.5" fill="rgba(101,163,13,0.25)" />
          <path d="M6.8 12.5h10.4M6.8 16h10.4M12 7.5V4.5M10 4.5h5l2 2.5" />
        </svg>
      );
    case 'rocket':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.5 19.5l3.5-1 10-10a3.5 3.5 0 0 0 2-3.5 3.5 3.5 0 0 0-3.5 2l-10 10-1 3.5Z" fill="rgba(249,115,22,0.28)" />
          <path d="M13 7l4 4M5 14l-2 2M10 19l-2 2" />
        </svg>
      );
    case 'explosive_barrel':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="6" y="4" width="12" height="16" rx="2" fill="rgba(234,88,12,0.3)" />
          <path d="M6 9h12M6 15h12" />
          <path d="M12 10.5l1.6 3h-3.2L12 10.5Z" fill="#fbbf24" stroke="none" />
        </svg>
      );
    case 'demo_charge':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 7h14v10H5z" fill="rgba(234,179,8,0.26)" />
          <path d="M8.5 7V4M15.5 7V4M12 10l2 4h-4l2-4Z" />
          <path d="M5 12h2M17 12h2" />
        </svg>
      );
    case 'wrecking_ball':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v7" strokeDasharray="2 2" />
          <circle cx="12" cy="15" r="6" fill="rgba(100,116,139,0.35)" />
          <path d="M10 9h4" />
        </svg>
      );
    case 'impact_hammer':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="16" height="6" rx="1.5" fill="rgba(245,158,11,0.3)" />
          <path d="M12 12v8M8 20h8M6 4l2 2M18 4l-2 2" />
        </svg>
      );
    case 'missile_system':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 19L12 5l6 14" fill="rgba(251,146,60,0.18)" />
          <path d="M12 3v14M8.5 13.5L12 17l3.5-3.5M4 20h16" />
        </svg>
      );
  }
}

export function StarIcon({ filled, className = 'w-5 h-5' }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className}>
      <path
        d="M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.3l-5.7 3.1 1.1-6.4-4.6-4.5 6.4-.9L12 2.8Z"
        fill={filled ? '#f59e0b' : 'rgba(244,241,234,0.12)'}
        stroke={filled ? '#fcd34d' : 'rgba(244,241,234,0.3)'}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
