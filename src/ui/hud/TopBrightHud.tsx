import { useId, type ReactElement } from 'react';
import type { GameState } from '../../core/types.ts';
import { SkyPhaseSvg, WeatherSvg } from '../primitives/VectorIcons.tsx';

function resolveSkyTheme(skyIcon: GameState['clock']['skyIcon']): {
  from: string;
  to: string;
  orbFill: string;
  isNight: boolean;
} {
  if (skyIcon === 'moon') {
    return { from: '#7F91BD', to: '#B0BDDD', orbFill: '#FFF4C8', isNight: true };
  }
  if (skyIcon === 'sunset') {
    return { from: '#E8A389', to: '#F7CEAE', orbFill: '#FFE39A', isNight: false };
  }
  return { from: '#64BDD8', to: '#A6DFEF', orbFill: '#FFE88A', isNight: false };
}

/**
 * Unmistakable P2+ Apricot-Gold Yen Coin Icon (`26x26`, crisp double-barred ¥ glyph).
 */
function YenCoinIconSvg(): ReactElement {
  const uid = useId().replace(/:/g, '');
  const gradId = `yen_coin_${uid}`;

  return (
    <svg width="26" height="26" viewBox="0 0 32 32" fill="none" className="shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8D28F" />
          <stop offset="100%" stopColor="#E6A15C" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14.5" fill={`url(#${gradId})`} stroke="#FFFFFF" strokeWidth="1.6" />
      <circle cx="16" cy="16" r="11" fill="#FFF8E8" />
      <path
        d="M11.6 10.2 16 16.2l4.4-6M16 16.2v6.6M11.6 17.6h8.8M12 20.4h8"
        stroke="#C97C32"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Persistent top HUD shared across all screens (`P2+` Milky-Pastel Phone-OS style).
 * Left: Enlarged Weather-Clock sky pill (`HH:MM` prominent).
 * Right: Luminous creamy cash capsule with unmistakable Yen coin (`¥`) icon.
 */
export function TopBrightHud({
  state,
  needIconsSet: _needIconsSet = 'set_a',
  onOpenHealthApp: _onOpenHealthApp,
}: {
  state: GameState;
  needIconsSet?: 'set_a' | 'set_b';
  onOpenHealthApp?: () => void;
}): ReactElement {
  const { clock, economy } = state;
  const uid = useId().replace(/:/g, '');
  const skyGradId = `top_sky_${uid}`;
  const skyTheme = resolveSkyTheme(clock.skyIcon);

  return (
    <header className="relative z-40 px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2 pointer-events-auto">
      {/* Enlarged Phone-OS Weather-Clock Pill */}
      <div
        className="relative h-10 pl-3.5 pr-3 rounded-[18px] overflow-hidden flex items-center gap-2 text-white border min-w-0 shrink"
        style={{
          background: `linear-gradient(135deg, ${skyTheme.from} 0%, ${skyTheme.to} 100%)`,
          borderColor: 'rgba(255, 255, 255, 0.72)',
          boxShadow: '0 6px 16px rgba(43, 58, 66, 0.11), inset 0 1px 0 rgba(255, 255, 255, 0.5)',
        }}
      >
        <svg viewBox="0 0 190 44" preserveAspectRatio="none" fill="none" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <defs>
            <linearGradient id={skyGradId} x1="0" y1="0" x2="190" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={skyTheme.from} />
              <stop offset="100%" stopColor={skyTheme.to} />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="190" height="44" fill={`url(#${skyGradId})`} />
          {skyTheme.isNight ? (
            <>
              <circle cx="152" cy="11" r="2.2" fill="#FFFFFF" fillOpacity="0.65" />
              <circle cx="170" cy="16" r="1.5" fill="#FFFFFF" fillOpacity="0.5" />
              <path d="M161 7a6.5 6.5 0 1 0 7.5 8.5 5.2 5.2 0 0 1-7.5-8.5Z" fill={skyTheme.orbFill} />
            </>
          ) : (
            <>
              <circle cx="164" cy="12" r="14" fill="#FFFFFF" fillOpacity="0.2" />
              <circle cx="164" cy="12" r="8" fill={skyTheme.orbFill} />
            </>
          )}
          <path d="M98 44c8-11 22-15 38-10 8-7 22-7 32 0 7-2 15 2 22 10H98Z" fill="#FFFFFF" fillOpacity="0.3" />
        </svg>

        <span
          className="relative z-10 text-[17.5px] font-extrabold tracking-tight tabular-nums leading-none whitespace-nowrap"
          style={{ textShadow: '0 1px 2px rgba(24, 52, 66, 0.22)' }}
        >
          {clock.timeHHMM}
        </span>
        <span className="relative z-10 w-[1px] h-3.5 bg-white/45 shrink-0" />
        <span
          className="relative z-10 text-[11.5px] font-semibold text-white/95 whitespace-nowrap truncate"
          style={{ textShadow: '0 1px 2px rgba(24, 52, 66, 0.16)' }}
        >
          {clock.dateKey} {clock.weekdayShort}
        </span>
        <span className="relative z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white/75 shrink-0">
          <SkyPhaseSvg kind={clock.skyIcon} size={13} />
          <WeatherSvg kind={clock.weather} size={13} />
        </span>
      </div>

      {/* Luminous P2+ Cash Capsule with Yen Coin */}
      <div
        className="h-10 pl-1.5 pr-3.5 rounded-[18px] border flex items-center gap-2 shrink-0"
        style={{
          backgroundColor: 'rgba(255, 253, 249, 0.86)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderColor: 'rgba(255, 255, 255, 0.96)',
          boxShadow: '0 5px 14px rgba(43, 58, 66, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
        }}
      >
        <YenCoinIconSvg />
        <span className="text-[13.5px] font-extrabold tabular-nums whitespace-nowrap" style={{ color: 'var(--nagi-ink)' }}>
          ¥{economy.cash.toLocaleString('en-US')}
        </span>
      </div>
    </header>
  );
}
