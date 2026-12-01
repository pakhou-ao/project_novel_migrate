import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import {
  ACHIEVEMENT_CATALOG,
  type AchievementBadgeTheme,
  type AchievementDef,
  type AchievementIconKind,
} from '../../core/achievements.ts';
import type { GameState } from '../../core/types.ts';
import { playCheckSuccessSfx } from '../audio/rewardSfx.ts';

const THEME_PALETTE: Record<
  AchievementBadgeTheme,
  { from: string; to: string; ink: string; border: string; soft: string }
> = {
  mint: {
    from: '#72CFAF',
    to: '#4A9E82',
    ink: '#216A52',
    border: 'rgba(74, 158, 130, 0.34)',
    soft: '#EBF8F3',
  },
  teal: {
    from: '#68BFCF',
    to: '#458399',
    ink: '#245B6E',
    border: 'rgba(69, 131, 153, 0.34)',
    soft: '#EAF6FA',
  },
  amber: {
    from: '#F1C27A',
    to: '#C88948',
    ink: '#7C4E1D',
    border: 'rgba(200, 137, 72, 0.34)',
    soft: '#FDF5E9',
  },
  coral: {
    from: '#F09D96',
    to: '#CC6A74',
    ink: '#853942',
    border: 'rgba(204, 106, 116, 0.34)',
    soft: '#FDF0F1',
  },
  gold: {
    from: '#F6D782',
    to: '#D0993A',
    ink: '#7A5616',
    border: 'rgba(208, 153, 58, 0.38)',
    soft: '#FEF9EA',
  },
};

export function AchievementPennantBadgeSvg({
  theme,
  iconKind,
  unlocked = true,
  size = 36,
}: {
  theme: AchievementBadgeTheme;
  iconKind: AchievementIconKind;
  unlocked?: boolean;
  size?: number;
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  const gradId = `ach_pen_${uid}`;
  const pal = THEME_PALETTE[theme];
  const from = unlocked ? pal.from : '#D6DFE4';
  const to = unlocked ? pal.to : '#B8C4CC';

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={gradId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <path
        d="M14 8h36a4 4 0 0 1 4 4v36l-22 10L10 48V12a4 4 0 0 1 4-4Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M17 12h30v33l-15 7-15-7V12Z"
        fill="#FFFFFF"
        fillOpacity="0.2"
      />
      <rect x="18" y="13" width="28" height="3" rx="1.5" fill="#FFFFFF" fillOpacity="0.55" />
      <circle cx="32" cy="30" r="12" fill="#FFFFFF" fillOpacity="0.92" />
      {iconKind === 'corridor' && (
        <>
          <rect x="25" y="23" width="6" height="14" rx="1.5" fill={to} />
          <rect x="33" y="23" width="6" height="14" rx="1.5" fill={from} />
          <path d="M29 30h6" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {iconKind === 'suite' && (
        <>
          <rect x="23" y="28" width="18" height="7" rx="2" fill={to} />
          <rect x="25" y="24" width="6" height="4" rx="1.5" fill={from} />
          <path d="M24 35v3M40 35v3" stroke={to} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {iconKind === 'session' && (
        <>
          <path d="M32 21l3 6 6.5.9-4.7 4.6 1.1 6.5L32 36l-5.9 3 1.1-6.5-4.7-4.6L29 27l3-6Z" fill={to} />
          <circle cx="32" cy="30" r="3" fill="#FFFFFF" />
        </>
      )}
      {iconKind === 'career' && (
        <>
          <rect x="24" y="25" width="16" height="11" rx="2.5" fill={to} />
          <path d="M29 25v-2.5a1.5 1.5 0 0 1 1.5-1.5h3a1.5 1.5 0 0 1 1.5 1.5V25" stroke={to} strokeWidth="2" />
          <rect x="24" y="29" width="16" height="2" fill="#FFFFFF" fillOpacity="0.7" />
        </>
      )}
      {iconKind === 'star' && (
        <>
          <path d="M32 20l3.2 6.5 7.1 1-5.1 5 1.2 7.1-6.4-3.4-6.4 3.4 1.2-7.1-5.1-5 7.1-1L32 20Z" fill={to} />
          <circle cx="32" cy="30" r="2.6" fill="#FFFFFF" />
        </>
      )}
      {iconKind === 'bounty' && (
        <>
          <circle cx="32" cy="30" r="8" stroke={to} strokeWidth="2.4" />
          <circle cx="32" cy="30" r="3.5" fill={to} />
          <path d="M32 20v3M32 37v3M22 30h3M39 30h3" stroke={to} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {iconKind === 'physique' && (
        <>
          <rect x="22" y="28.5" width="20" height="3" rx="1.5" fill={to} />
          <rect x="24" y="24" width="3.5" height="12" rx="1.2" fill={from} />
          <rect x="36.5" y="24" width="3.5" height="12" rx="1.2" fill={from} />
        </>
      )}
      {iconKind === 'ledger' && (
        <>
          <rect x="25" y="22" width="14" height="16" rx="2" fill={to} />
          <path d="M28.5 29.5l2.5 2.5 4.8-5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/**
 * Minimal Bright-Glass Achievement Banner (`UI_STANDARD.md` Rule 20):
 * Non-blocking frosted capsule sliding in near the top HUD when a new milestone unlocks.
 */
export function AchievementBannerToast({
  state,
  previewAchievementId = null,
}: {
  state: GameState;
  previewAchievementId?: string | null;
}): ReactElement | null {
  const seenIdsRef = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<AchievementDef[]>([]);
  const [active, setActive] = useState<AchievementDef | null>(null);

  useEffect(() => {
    const unlocked = state.unlockedAchievements ?? [];
    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(unlocked);
      return;
    }
    const fresh: AchievementDef[] = [];
    for (const id of unlocked) {
      if (seenIdsRef.current.has(id)) continue;
      seenIdsRef.current.add(id);
      const found = ACHIEVEMENT_CATALOG.find((a) => a.id === id);
      if (found) fresh.push(found);
    }
    if (fresh.length > 0) {
      setQueue((prev) => [...prev, ...fresh]);
    }
  }, [state.unlockedAchievements]);

  useEffect(() => {
    if (!previewAchievementId) return;
    const found = ACHIEVEMENT_CATALOG.find((a) => a.id === previewAchievementId);
    if (found) {
      setQueue((prev) => [...prev, found]);
    }
  }, [previewAchievementId]);

  useEffect(() => {
    if (active || queue.length === 0) return;
    const [next, ...rest] = queue;
    setActive(next);
    setQueue(rest);
    playCheckSuccessSfx();
  }, [active, queue]);

  useEffect(() => {
    if (!active) return undefined;
    const tid = window.setTimeout(() => {
      setActive(null);
    }, 2800);
    return () => window.clearTimeout(tid);
  }, [active]);

  if (!active) return null;
  const pal = THEME_PALETTE[active.badgeTheme];

  return (
    <div
      data-achievement-banner={active.id}
      className="absolute top-[54px] left-1/2 -translate-x-1/2 z-50 pointer-events-none"
    >
      <div
        className="nagi-dropdown-pop pl-2 pr-3.5 py-1.5 rounded-full border flex items-center gap-2 shadow-lg whitespace-nowrap"
        style={{
          backgroundColor: 'rgba(255, 253, 249, 0.94)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderColor: pal.border,
          boxShadow: '0 10px 26px rgba(43, 58, 66, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
        }}
      >
        <AchievementPennantBadgeSvg theme={active.badgeTheme} iconKind={active.iconKind} size={28} />
        <span
          className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide"
          style={{ backgroundColor: pal.soft, color: pal.ink }}
        >
          ★ 錦旗
        </span>
        <span className="text-[12.5px] font-extrabold" style={{ color: 'var(--nagi-ink)' }}>
          {active.title}
        </span>
      </div>
    </div>
  );
}
