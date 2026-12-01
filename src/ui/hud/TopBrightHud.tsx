import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { deriveSkyIcon } from '../../core/clock.ts';
import type { GameAction, GameState } from '../../core/types.ts';
import { DEBUG_PLACEHOLDER_SLOTS } from '../assets/assetResolver.ts';
import { SkyPhaseSvg, WeatherSvg } from '../primitives/VectorIcons.tsx';

const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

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

function formatMinOfDayHHMM(worldMin: number): string {
  const m = ((Math.floor(worldMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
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
 * Left: Enlarged Weather-Clock sky pill (`HH:MM` prominent, supports live time-lapse `displayWorldMinutes`).
 * Right: Luminous creamy cash capsule (`rAF` rolling number + warm gold pulse) & Upcoming Schedule Capsule.
 */
export function TopBrightHud({
  state,
  needIconsSet: _needIconsSet = 'set_a',
  onOpenHealthApp: _onOpenHealthApp,
  displayWorldMinutes,
  onDispatch,
  onFastForward,
  suppressFloatingSchedule = false,
}: {
  state: GameState;
  needIconsSet?: 'set_a' | 'set_b';
  onOpenHealthApp?: () => void;
  displayWorldMinutes?: number;
  onDispatch?: (action: GameAction) => void;
  onFastForward?: (minutes: number) => void;
  suppressFloatingSchedule?: boolean;
}): ReactElement {
  const { clock, economy } = state;
  const uid = useId().replace(/:/g, '');
  const skyGradId = `top_sky_${uid}`;

  const effectiveMinutes =
    displayWorldMinutes !== undefined && Number.isFinite(displayWorldMinutes)
      ? Math.floor(displayWorldMinutes)
      : state.worldMinutes;
  const isTimelapseClock = effectiveMinutes !== state.worldMinutes;
  const effMinuteOfDay = ((effectiveMinutes % 1440) + 1440) % 1440;
  const effHour = Math.floor(effMinuteOfDay / 60);
  const displayTimeHHMM = isTimelapseClock ? formatMinOfDayHHMM(effectiveMinutes) : clock.timeHHMM;
  const displaySkyIcon = isTimelapseClock ? deriveSkyIcon(effHour) : clock.skyIcon;
  const dayDelta = Math.floor(effectiveMinutes / 1440) - Math.floor(state.worldMinutes / 1440);
  const displayWeekday =
    dayDelta === 0
      ? clock.weekdayShort
      : (WEEKDAYS_EN[(((clock.weekdayIndex + dayDelta) % 7) + 7) % 7] ?? clock.weekdayShort);

  const skyTheme = resolveSkyTheme(displaySkyIcon);

  // Rolling cash ticker + warm gold gain pulse
  const [displayCash, setDisplayCash] = useState<number>(economy.cash);
  const [cashPulse, setCashPulse] = useState<boolean>(false);
  const cashCurrentRef = useRef<number>(economy.cash);
  const prevTargetCashRef = useRef<number>(economy.cash);
  cashCurrentRef.current = displayCash;

  useEffect(() => {
    const prevTarget = prevTargetCashRef.current;
    const target = economy.cash;
    prevTargetCashRef.current = target;
    if (target === cashCurrentRef.current) return undefined;

    const from = cashCurrentRef.current;
    const isGain = target > prevTarget;
    if (isGain) {
      setCashPulse(true);
    }

    let rafId = 0;
    const startMs = performance.now();
    const durationMs = 420;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayCash(Math.round(from + (target - from) * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplayCash(target);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    const pulseTid = isGain ? window.setTimeout(() => setCashPulse(false), 900) : null;
    return () => {
      window.cancelAnimationFrame(rafId);
      if (pulseTid !== null) window.clearTimeout(pulseTid);
    };
  }, [economy.cash]);

  // Upcoming or active scheduled appointment capsule
  const [cancelConfirmApptId, setCancelConfirmApptId] = useState<string | null>(null);
  const upcomingAppt =
    state.appointments
      .filter((a) => a.status === 'scheduled' && a.endWorldMin > state.worldMinutes)
      .sort((a, b) => a.startWorldMin - b.startWorldMin)[0] ?? null;

  useEffect(() => {
    if (!upcomingAppt || cancelConfirmApptId !== upcomingAppt.appointmentId) {
      setCancelConfirmApptId(null);
    }
  }, [upcomingAppt, cancelConfirmApptId]);

  const npcKeys = Object.keys(state.npcs);
  const guestDisplayName = (() => {
    if (!upcomingAppt) return '來客';
    const keyIdx = npcKeys.indexOf(upcomingAppt.npcId);
    const slotIdx =
      upcomingAppt.sourceChannel === 'inbound_phone' || keyIdx <= 0
        ? 0
        : keyIdx % DEBUG_PLACEHOLDER_SLOTS.length;
    return DEBUG_PLACEHOLDER_SLOTS[slotIdx]?.displayName ?? '來客';
  })();

  const inArrivalWindow = Boolean(
    upcomingAppt &&
      state.worldMinutes >= upcomingAppt.startWorldMin - 15 &&
      state.worldMinutes < upcomingAppt.endWorldMin
  );
  const canFastForward = Boolean(
    upcomingAppt &&
      state.worldMinutes < upcomingAppt.startWorldMin - 15 &&
      (onFastForward || onDispatch)
  );
  const fastForwardMins = upcomingAppt
    ? Math.max(15, Math.floor((upcomingAppt.startWorldMin - 15 - state.worldMinutes) / 15) * 15)
    : 0;
  const showReturnToSalon = Boolean(
    upcomingAppt && inArrivalWindow && state.location.venueId !== 'spa_hq' && onDispatch
  );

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
          {displayTimeHHMM}
        </span>
        <span className="relative z-10 w-[1px] h-3.5 bg-white/45 shrink-0" />
        <span
          className="relative z-10 text-[11.5px] font-semibold text-white/95 whitespace-nowrap truncate"
          style={{ textShadow: '0 1px 2px rgba(24, 52, 66, 0.16)' }}
        >
          {clock.dateKey} {displayWeekday}
        </span>
        <span className="relative z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white/75 shrink-0">
          <SkyPhaseSvg kind={displaySkyIcon} size={13} />
          <WeatherSvg kind={clock.weather} size={13} />
        </span>
      </div>

      {/* Luminous P2+ Cash Capsule with Yen Coin + Rolling Ticker */}
      <div
        className={`h-10 pl-1.5 pr-3.5 rounded-[18px] border flex items-center gap-2 shrink-0 transition-all duration-300 ${
          cashPulse ? 'scale-[1.03]' : ''
        }`}
        style={{
          backgroundColor: cashPulse ? 'rgba(255, 249, 232, 0.96)' : 'rgba(255, 253, 249, 0.86)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderColor: cashPulse ? 'rgba(230, 161, 92, 0.72)' : 'rgba(255, 255, 255, 0.96)',
          boxShadow: cashPulse
            ? '0 0 0 3px rgba(245, 195, 126, 0.34), 0 8px 18px rgba(184, 130, 58, 0.20)'
            : '0 5px 14px rgba(43, 58, 66, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
        }}
      >
        <YenCoinIconSvg />
        <span
          className="text-[13.5px] font-extrabold tabular-nums whitespace-nowrap"
          style={{ color: cashPulse ? '#9A5B1A' : 'var(--nagi-ink)' }}
        >
          ¥{displayCash.toLocaleString('en-US')}
        </span>
      </div>

      {/* Top-Right Upcoming Schedule Capsule (Floating right below Cash Capsule) */}
      {!suppressFloatingSchedule && upcomingAppt && (
        <div className="absolute top-[52px] right-3 z-40 flex flex-col items-end gap-1.5 pointer-events-auto">
          <div
            data-top-banner-clearance="true"
            className="h-7 pl-2.5 pr-1.5 rounded-full border flex items-center gap-1.5 shadow-sm"
            style={{
              backgroundColor: inArrivalWindow
                ? 'rgba(240, 251, 247, 0.94)'
                : 'rgba(255, 253, 249, 0.88)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              borderColor: inArrivalWindow
                ? 'rgba(74, 147, 121, 0.42)'
                : 'rgba(255, 255, 255, 0.94)',
              color: 'var(--nagi-ink)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor: inArrivalWindow ? 'var(--nagi-positive)' : 'var(--nagi-warm)',
              }}
            />
            <span className="text-[11px] font-extrabold tabular-nums whitespace-nowrap">
              {formatMinOfDayHHMM(upcomingAppt.startWorldMin)}
            </span>
            <span
              className="text-[11px] font-bold whitespace-nowrap truncate max-w-[74px]"
              style={{ color: 'var(--nagi-ink-secondary)' }}
            >
              {guestDisplayName} · 本店
            </span>

            {showReturnToSalon && (
              <button
                type="button"
                data-onboarding-target="hud-return-salon"
                onClick={() =>
                  onDispatch?.({
                    type: 'RETURN_TO_SALON_FOR_APPOINTMENT',
                    appointmentId: upcomingAppt.appointmentId,
                  })
                }
                className="h-5 px-2 rounded-full text-[10px] font-extrabold text-white cursor-pointer transition hover:brightness-105 active:scale-95 whitespace-nowrap"
                style={{
                  background: 'linear-gradient(135deg, #6CD0B0 0%, #449E80 100%)',
                }}
              >
                前往？
              </button>
            )}

            {canFastForward && (
              <button
                type="button"
                aria-label="快轉候客"
                title="快轉至預約前"
                data-onboarding-target="hud-fast-forward"
                onClick={() => {
                  if (onFastForward) {
                    onFastForward(fastForwardMins);
                  } else {
                    onDispatch?.({ type: 'WAIT_MINUTES', minutes: fastForwardMins });
                  }
                }}
                className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black cursor-pointer transition hover:bg-slate-900/8 active:scale-95"
                style={{ color: 'var(--nagi-accent)' }}
              >
                »
              </button>
            )}

            {onDispatch && (
              <button
                type="button"
                aria-label="取消預約"
                onClick={() =>
                  setCancelConfirmApptId((cur) =>
                    cur === upcomingAppt.appointmentId ? null : upcomingAppt.appointmentId
                  )
                }
                className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold cursor-pointer transition hover:bg-rose-500/12 active:scale-95"
                style={{ color: 'var(--nagi-ink-muted)' }}
              >
                ×
              </button>
            )}
          </div>

          {cancelConfirmApptId === upcomingAppt.appointmentId && onDispatch && (
            <div
              className="nagi-dropdown-pop relative z-50 w-[214px] rounded-2xl p-2.5 border shadow-lg space-y-2"
              style={{
                backgroundColor: 'rgba(255, 253, 249, 0.96)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                borderColor: 'rgba(208, 92, 102, 0.34)',
              }}
            >
              <div className="text-[11px] font-bold leading-snug" style={{ color: '#A34852' }}>
                取消將損失聲望與好感
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setCancelConfirmApptId(null)}
                  className="h-6 px-2.5 rounded-full text-[11px] font-bold cursor-pointer transition hover:bg-slate-900/6"
                  style={{
                    backgroundColor: 'rgba(24, 34, 50, 0.06)',
                    color: 'var(--nagi-ink-secondary)',
                  }}
                >
                  保留
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDispatch({
                      type: 'CANCEL_APPOINTMENT',
                      appointmentId: upcomingAppt.appointmentId,
                    });
                    setCancelConfirmApptId(null);
                  }}
                  className="h-6 px-2.5 rounded-full text-[11px] font-extrabold text-white cursor-pointer transition hover:brightness-105 active:scale-95"
                  style={{
                    background: 'linear-gradient(135deg, #EB8A95 0%, #D05C66 100%)',
                  }}
                >
                  確定取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
