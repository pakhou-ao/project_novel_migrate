import { useEffect, useState, type ReactElement } from 'react';
import { decomposeWorldMinutes } from '../../core/clock.ts';
import type { GameState, RegistryBundle } from '../../core/types.ts';
import { DEBUG_PLACEHOLDER_SLOTS } from '../assets/assetResolver.ts';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

export interface TimeHintSpec {
  id: string;
  kind: 'appointment' | 'venue_open' | 'late_night' | 'notice';
  timeBadge: string;
  title: string;
  subtitle: string;
  avatarUrl?: string;
  targetVenueId?: string;
  targetZoneId?: string;
}

const KIND_THEME: Record<
  TimeHintSpec['kind'],
  { bg: string; border: string; badgeBg: string; badgeInk: string; crestGrad: [string, string] }
> = {
  appointment: {
    bg: 'linear-gradient(135deg, rgba(255,253,249,0.95) 0%, rgba(251,242,227,0.94) 100%)',
    border: 'rgba(184, 144, 102, 0.34)',
    badgeBg: 'rgba(184, 144, 102, 0.16)',
    badgeInk: '#7D5524',
    crestGrad: ['#E5BA73', '#B88442'],
  },
  venue_open: {
    bg: 'linear-gradient(135deg, rgba(244,251,248,0.95) 0%, rgba(227,244,236,0.94) 100%)',
    border: 'rgba(66, 152, 120, 0.30)',
    badgeBg: 'rgba(66, 152, 120, 0.15)',
    badgeInk: '#2B6E54',
    crestGrad: ['#5AC49E', '#358E6F'],
  },
  late_night: {
    bg: 'linear-gradient(135deg, rgba(243,246,251,0.95) 0%, rgba(230,236,246,0.94) 100%)',
    border: 'rgba(84, 110, 150, 0.28)',
    badgeBg: 'rgba(84, 110, 150, 0.14)',
    badgeInk: '#384D6B',
    crestGrad: ['#7B99C4', '#4B6A94'],
  },
  notice: {
    bg: 'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(238,245,247,0.94) 100%)',
    border: 'rgba(69, 104, 114, 0.24)',
    badgeBg: 'rgba(69, 104, 114, 0.12)',
    badgeInk: 'var(--nagi-accent)',
    crestGrad: ['#5EB2C6', '#3A7D91'],
  },
};

function HintCrestSvg({
  kind,
  grad,
  size = 34,
}: {
  kind: TimeHintSpec['kind'];
  grad: [string, string];
  size?: number;
}): ReactElement {
  const gradId = `nagi-hint-crest-${kind}`;
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={grad[0]} />
          <stop offset="100%" stopColor={grad[1]} />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="11" fill={`url(#${gradId})`} />
      {kind === 'late_night' ? (
        <path
          d="M22.5 21.5a7 7 0 0 1-8-10 7 7 0 1 0 8 10Z"
          fill="#FFFFFF"
        />
      ) : kind === 'venue_open' ? (
        <>
          <path d="M9.5 21.5c2.4-2.2 4.6-2.2 7 0s4.6 2.2 7 0c1-.9 2-1.4 3-1.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M13.5 15c0-1.5 1-2.5 1-4M18 14c0-1.5 1-2.5 1-4M22.5 15c0-1.5 1-2.5 1-4" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="18" cy="18" r="8.5" fill="#FFFFFF" />
          <path d="M18 13.5V18l3.2 2" stroke={grad[1]} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/**
 * Crisp Doorway-Enter + Target-Arrow Vector Sign (`EnterTargetLogoSvg`)
 * indicating one-tap auto-navigation (select venue on map or move camera to target zone).
 */
export function EnterTargetLogoSvg({ size = 18 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M13 4.5h4.5A2.5 2.5 0 0 1 20 7v10a2.5 2.5 0 0 1-2.5 2.5H13"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4 12h10.5m0 0-3.5-3.5M14.5 12 11 15.5"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="17.2" cy="12" r="1.4" fill="#FFE694" />
    </svg>
  );
}

/**
 * Derive a contextual ambient time hint from current schedule, opening hours, and sleep rhythm.
 */
export function deriveAmbientTimeHint(
  state: GameState,
  registries: RegistryBundle
): TimeHintSpec | null {
  const cal = registries.gameplay.calendarAndTime;
  const slots = DEBUG_PLACEHOLDER_SLOTS;

  // 1. Scheduled appointment within [-15m, +60m]
  const upcomingAppt = state.appointments.find(
    (a) =>
      a.status === 'scheduled' &&
      a.startWorldMin >= state.worldMinutes - 15 &&
      a.startWorldMin <= state.worldMinutes + 60
  );
  if (upcomingAppt) {
    const startSnap = decomposeWorldMinutes(upcomingAppt.startWorldMin, state.seed, cal);
    const guest = slots[0];
    return {
      id: `appt-${upcomingAppt.appointmentId}`,
      kind: 'appointment',
      timeBadge: startSnap.timeHHMM,
      title: `${guest.displayName} 預約將至`,
      subtitle: '',
      avatarUrl: guest.tachiUrl,
      targetVenueId: 'spa_hq',
      targetZoneId: 'spa_hq_main',
    };
  }

  // 2. Afternoon 14:00-14:30 bathhouse opening window
  if (state.clock.minuteOfDay >= 840 && state.clock.minuteOfDay <= 870) {
    return {
      id: `sento-open-${state.clock.dateKey}`,
      kind: 'venue_open',
      timeBadge: '14:00',
      title: '錢湯開放',
      subtitle: '',
      targetVenueId: 'canal_sento',
      targetZoneId: 'canal_sento_bath',
    };
  }

  // 3. Late-night curfew / rest rhythm (>= 23:00 or < 05:00)
  if (state.clock.hour >= 23 || state.clock.hour < 5) {
    return {
      id: `late-night-${state.clock.dateKey}-${state.clock.hour}`,
      kind: 'late_night',
      timeBadge: state.clock.timeHHMM,
      title: '深夜休養',
      subtitle: '',
      targetVenueId: 'ginza_boss_loft',
      targetZoneId: 'ginza_boss_loft__sleep_bath_pier',
    };
  }

  // 4. Morning opening inquiry nudge (first day pending message)
  const pendingMsg = state.phoneInbox.find((m) => m.status === 'pending');
  if (pendingMsg && pendingMsg.proposedStartMin) {
    const snap = decomposeWorldMinutes(pendingMsg.proposedStartMin, state.seed, cal);
    return {
      id: `inbox-${pendingMsg.messageId}`,
      kind: 'appointment',
      timeBadge: snap.timeHHMM,
      title: '預約待機',
      subtitle: '',
      avatarUrl: slots[0].tachiUrl,
      targetVenueId: 'spa_hq',
      targetZoneId: 'spa_hq_lobby',
    };
  }

  return null;
}

/**
 * Translate raw engine action failure reasons into non-blocking contextual hint specs.
 */
export function translateEngineReasonToHint(
  reason: string,
  state: GameState
): TimeHintSpec {
  const lower = reason.toLowerCase();

  if (lower.includes('appointment') || lower.includes('booked client') || lower.includes('spa_hq')) {
    return {
      id: `reason-${Date.now()}`,
      kind: 'appointment',
      timeBadge: state.clock.timeHHMM,
      title: '預約將至',
      subtitle: '',
      targetVenueId: 'spa_hq',
      targetZoneId: 'spa_hq_lobby',
    };
  }

  if (lower.includes('closed')) {
    return {
      id: `reason-${Date.now()}`,
      kind: 'notice',
      timeBadge: state.clock.timeHHMM,
      title: '尚未營業',
      subtitle: '',
      targetVenueId: state.location.venueId,
    };
  }

  if (lower.includes('curfew') || lower.includes('taxi')) {
    return {
      id: `reason-${Date.now()}`,
      kind: 'late_night',
      timeBadge: state.clock.timeHHMM,
      title: '深夜休養',
      subtitle: '',
      targetVenueId: 'ginza_boss_loft',
      targetZoneId: 'ginza_boss_loft__sleep_bath_pier',
    };
  }

  return {
    id: `reason-${Date.now()}`,
    kind: 'notice',
    timeBadge: state.clock.timeHHMM,
    title: '行程提示',
    subtitle: '',
  };
}

/**
 * Non-Blocking Atmospheric Time Hint Banner (`Rule 17`).
 * Floats gently beneath TopBrightHud without blocking input; provides one-tap Enter/Locate sign logo.
 */
export function TimeHintBanner({
  hint,
  onAutoLocate,
  onDismiss,
}: {
  hint: TimeHintSpec;
  onAutoLocate: (hint: TimeHintSpec) => void;
  onDismiss: () => void;
}): ReactElement {
  const theme = KIND_THEME[hint.kind];

  return (
    <div
      className="mx-3.5 rounded-[20px] px-3 py-2.5 border shadow-lg flex items-center justify-between gap-2.5 pointer-events-auto transition-all duration-200"
      style={{
        background: theme.bg,
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        borderColor: theme.border,
      }}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {hint.avatarUrl ? (
          <img
            src={hint.avatarUrl}
            alt={hint.title}
            className="w-9 h-9 rounded-xl object-cover object-top border border-white shadow-xs shrink-0"
          />
        ) : (
          <HintCrestSvg kind={hint.kind} grad={theme.crestGrad} size={34} />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0"
              style={{ backgroundColor: theme.badgeBg, color: theme.badgeInk }}
            >
              {hint.timeBadge}
            </span>
            <span className="text-[13px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
              {hint.title}
            </span>
          </div>
          <div className="text-[11px] font-medium truncate mt-0.5" style={{ color: 'var(--nagi-ink-secondary)' }}>
            {hint.subtitle}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {hint.targetVenueId && (
          <button
            type="button"
            onClick={() => onAutoLocate(hint)}
            title="進入並自動定位目標"
            aria-label="進入並自動定位目標"
            className="w-8 h-8 rounded-xl flex items-center justify-center shadow-sm cursor-pointer transition active:scale-95 hover:brightness-105"
            style={{
              background: 'linear-gradient(135deg, #4AA3B8 0%, #2D788E 100%)',
            }}
          >
            <EnterTargetLogoSvg size={18} />
          </button>
        )}

        <button
          type="button"
          onClick={onDismiss}
          aria-label="關閉提示"
          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-slate-900/6 cursor-pointer transition"
          style={{ color: 'var(--nagi-ink-muted)' }}
        >
          <CloseIcon size={13} />
        </button>
      </div>
    </div>
  );
}

/**
 * Ephemeral Mini-Phone Peek Pill (`A1`): pops above the bottom-left MiniPhoneDockButton
 * on new reminders and auto-collapses smoothly after 3.5s without obstructing the viewport.
 */
export function MiniPhonePeekBubble({
  hint,
  onAction,
  onDismiss,
}: {
  hint: TimeHintSpec | null;
  onAction: (hint: TimeHintSpec) => void;
  onDismiss: (id: string) => void;
}): ReactElement | null {
  const [visible, setVisible] = useState<boolean>(false);
  const [renderedHint, setRenderedHint] = useState<TimeHintSpec | null>(hint);

  useEffect(() => {
    if (!hint) {
      setVisible(false);
      return;
    }
    setRenderedHint(hint);
    setVisible(true);
    const tid = window.setTimeout(() => {
      setVisible(false);
      onDismiss(hint.id);
    }, 3500);
    return () => window.clearTimeout(tid);
  }, [hint?.id, onDismiss]);

  if (!renderedHint && !hint) return null;
  const displayHint = hint ?? renderedHint;
  if (!displayHint) return null;
  const theme = KIND_THEME[displayHint.kind];

  return (
    <div
      className={`origin-bottom-left transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible
          ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 scale-75 translate-y-2 pointer-events-none'
      }`}
      role="status"
      aria-live="polite"
    >
      <div
        className="h-10 max-w-[218px] pl-1.5 pr-1.5 rounded-full border-2 border-white flex items-center gap-1.5"
        style={{
          backgroundColor: 'rgba(255, 253, 249, 0.95)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          boxShadow: '0 10px 24px rgba(43, 58, 66, 0.16), 0 0 0 1px rgba(43, 58, 66, 0.06)',
        }}
      >
        {displayHint.avatarUrl ? (
          <img
            src={displayHint.avatarUrl}
            alt={displayHint.title}
            className="w-7 h-7 rounded-full object-cover object-top border border-white shrink-0"
          />
        ) : (
          <HintCrestSvg kind={displayHint.kind} grad={theme.crestGrad} size={28} />
        )}

        <div className="flex items-center gap-1 min-w-0 pr-0.5">
          <span
            className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0"
            style={{ backgroundColor: theme.badgeBg, color: theme.badgeInk }}
          >
            {displayHint.timeBadge}
          </span>
          <span
            className="text-[11.5px] font-extrabold truncate"
            style={{ color: 'var(--nagi-ink)' }}
          >
            {displayHint.title}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onAction(displayHint)}
          aria-label="查看"
          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105 active:scale-95"
          style={{
            background: 'linear-gradient(135deg, #74CFAF 0%, #56B494 100%)',
            boxShadow: '0 3px 8px rgba(86, 180, 148, 0.30)',
          }}
        >
          <EnterTargetLogoSvg size={14} />
        </button>
      </div>
    </div>
  );
}
