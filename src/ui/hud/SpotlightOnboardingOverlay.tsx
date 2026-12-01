import { useEffect, useId, useLayoutEffect, useState, type ReactElement } from 'react';
import type { GameState } from '../../core/types.ts';
import type { PhoneAppTab } from '../phone/BrightPhoneOs.tsx';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

interface SpotlightRect {
  x: number;
  y: number;
  w: number;
  h: number;
  rx: number;
}

interface OnboardingTargetSpec {
  stepIndex: 1 | 2 | 3 | 4;
  shortLabel: string;
  selector: string;
}

function resolveOnboardingTarget(
  state: GameState,
  phoneOpen: boolean,
  phoneApp: PhoneAppTab,
  doc: Document | null
): OnboardingTargetSpec | null {
  const hasRoomOrCareer =
    state.salon.unlockedRoomUpgrades.length > 0 || state.agency.hiredCareerIds.length > 0;
  const hasScheduledOrDone =
    state.appointments.some((a) => a.status === 'scheduled') ||
    state.metrics.bookedSessionsCompleted > 0;

  // Step 1: Home-Salon Corridor Switch
  if (
    state.openingPhase === 'bedroom_only' ||
    (state.location.venueId !== 'spa_hq' && !hasRoomOrCareer)
  ) {
    return {
      stepIndex: 1,
      shortLabel: '連廊巡店',
      selector: '[data-onboarding-target="corridor-switch"]',
    };
  }

  // Step 2: Unlock First Treatment Room via Phone Salon App
  if (!hasRoomOrCareer) {
    if (!phoneOpen) {
      return {
        stepIndex: 2,
        shortLabel: '開啟手機',
        selector: '[data-onboarding-target="mini-phone-dock"]',
      };
    }
    if (phoneApp === 'home') {
      return {
        stepIndex: 2,
        shortLabel: '開設包廂',
        selector: '[data-onboarding-target="phone-app-salon"]',
      };
    }
    if (phoneApp !== 'salon') {
      return {
        stepIndex: 2,
        shortLabel: '回桌面',
        selector: '[data-onboarding-target="phone-nav-back"]',
      };
    }
    if (doc?.querySelector('[data-onboarding-target="salon-upgrade-confirm"]')) {
      return {
        stepIndex: 2,
        shortLabel: '確認整修',
        selector: '[data-onboarding-target="salon-upgrade-confirm"]',
      };
    }
    return {
      stepIndex: 2,
      shortLabel: '選調理室',
      selector: '[data-onboarding-target="salon-room-basic"]',
    };
  }

  // Step 3: Accept Inaugural Booking Request in Messages
  if (!hasScheduledOrDone) {
    if (!phoneOpen) {
      return {
        stepIndex: 3,
        shortLabel: '開啟手機',
        selector: '[data-onboarding-target="mini-phone-dock"]',
      };
    }
    if (phoneApp === 'home') {
      return {
        stepIndex: 3,
        shortLabel: '查看訊息',
        selector: '[data-onboarding-target="phone-app-messages"]',
      };
    }
    if (phoneApp !== 'messages') {
      return {
        stepIndex: 3,
        shortLabel: '回桌面',
        selector: '[data-onboarding-target="phone-nav-back"]',
      };
    }
    if (doc?.querySelector('[data-onboarding-target="msg-accept-booking"]')) {
      return {
        stepIndex: 3,
        shortLabel: '確認接單',
        selector: '[data-onboarding-target="msg-accept-booking"]',
      };
    }
    if (doc?.querySelector('[data-onboarding-target="msg-skip-typing"]')) {
      return {
        stepIndex: 3,
        shortLabel: '點此顯字',
        selector: '[data-onboarding-target="msg-skip-typing"]',
      };
    }
    return {
      stepIndex: 3,
      shortLabel: '開啟對話',
      selector: '[data-onboarding-target="msg-thread-0"]',
    };
  }

  // Step 4: Fast-Forward / Return to Salon / Start First Interactive Session
  if (!state.activeSession && state.metrics.bookedSessionsCompleted === 0) {
    if (phoneOpen) {
      return {
        stepIndex: 4,
        shortLabel: '收起手機',
        selector: '[data-onboarding-target="phone-close-btn"]',
      };
    }
    if (doc?.querySelector('[data-onboarding-target="popover-start-session"]')) {
      return {
        stepIndex: 4,
        shortLabel: '開始調理',
        selector: '[data-onboarding-target="popover-start-session"]',
      };
    }
    if (doc?.querySelector('[data-onboarding-target="hud-fast-forward"]')) {
      return {
        stepIndex: 4,
        shortLabel: '快轉迎客',
        selector: '[data-onboarding-target="hud-fast-forward"]',
      };
    }
    if (doc?.querySelector('[data-onboarding-target="hud-return-salon"]')) {
      return {
        stepIndex: 4,
        shortLabel: '回店接待',
        selector: '[data-onboarding-target="hud-return-salon"]',
      };
    }
    if (state.location.venueId !== 'spa_hq') {
      return {
        stepIndex: 4,
        shortLabel: '前往本店',
        selector: '[data-onboarding-target="corridor-switch"]',
      };
    }
    return {
      stepIndex: 4,
      shortLabel: '點擊床位',
      selector: '[data-onboarding-target="hotspot-treatment-bed"]',
    };
  }

  return null;
}

/**
 * Four-Step Zero-Text Spotlight Onboarding (`UI_STANDARD.md` Rule 20):
 * Pure SVG cutout + pulsing ring + compact `N/4` badge; `pointer-events-none` across mask so clicks
 * always land directly on real controls underneath with zero deadlock risk.
 */
export function SpotlightOnboardingOverlay({
  active,
  containerRef,
  state,
  phoneOpen,
  phoneApp,
  onSkip,
  onComplete,
}: {
  active: boolean;
  containerRef: { current: HTMLElement | null };
  state: GameState;
  phoneOpen: boolean;
  phoneApp: PhoneAppTab;
  onSkip: () => void;
  onComplete: () => void;
}): ReactElement | null {
  const uid = useId().replace(/:/g, '');
  const maskId = `nagi_spot_${uid}`;
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 390, h: 844 });
  const [spotRect, setSpotRect] = useState<SpotlightRect | null>(null);
  const [currentSpec, setCurrentSpec] = useState<OnboardingTargetSpec | null>(null);

  useEffect(() => {
    if (!active) return;
    if (state.metrics.bookedSessionsCompleted >= 1 || state.activeSession) {
      onComplete();
    }
  }, [active, state.metrics.bookedSessionsCompleted, state.activeSession, onComplete]);

  useLayoutEffect(() => {
    if (!active) {
      setSpotRect(null);
      setCurrentSpec(null);
      return undefined;
    }

    const measure = () => {
      const root = containerRef.current;
      if (!root) return;
      const rootRect = root.getBoundingClientRect();
      if (rootRect.width <= 0 || rootRect.height <= 0) return;

      setBoxSize({ w: Math.round(rootRect.width), h: Math.round(rootRect.height) });
      const spec = resolveOnboardingTarget(state, phoneOpen, phoneApp, document);
      setCurrentSpec(spec);

      if (!spec) {
        setSpotRect(null);
        return;
      }

      const targetEl = root.querySelector(spec.selector) ?? document.querySelector(spec.selector);
      if (!targetEl) {
        setSpotRect(null);
        return;
      }
      const tr = targetEl.getBoundingClientRect();
      if (tr.width <= 0 || tr.height <= 0) {
        setSpotRect(null);
        return;
      }

      const pad = 7;
      const x = Math.max(4, tr.left - rootRect.left - pad);
      const y = Math.max(4, tr.top - rootRect.top - pad);
      const w = Math.min(rootRect.width - x - 4, tr.width + pad * 2);
      const h = Math.min(rootRect.height - y - 4, tr.height + pad * 2);
      const rx = Math.min(20, Math.max(12, Math.min(w, h) * 0.35));
      setSpotRect({ x, y, w, h, rx });
    };

    measure();
    const t1 = window.setTimeout(measure, 120);
    const t2 = window.setTimeout(measure, 340);
    const iv = window.setInterval(measure, 420);
    window.addEventListener('resize', measure);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(iv);
      window.removeEventListener('resize', measure);
    };
  }, [active, containerRef, state, phoneOpen, phoneApp]);

  if (!active || !currentSpec || !spotRect) return null;

  const badgeWidth = 112;
  const badgeLeft = Math.max(10, Math.min(boxSize.w - badgeWidth - 10, spotRect.x + spotRect.w * 0.5 - badgeWidth * 0.5));
  const placeBelow = spotRect.y + spotRect.h + 44 < boxSize.h - 14;
  const badgeTop = placeBelow ? spotRect.y + spotRect.h + 10 : Math.max(10, spotRect.y - 36);

  return (
    <div
      data-onboarding-step={currentSpec.stepIndex}
      data-onboarding-selector={currentSpec.selector}
      className="absolute inset-0 z-45 pointer-events-none select-none overflow-hidden"
    >
      {/* Bright-Glass Soft Mist Spotlight Mask (`pointer-events-none` so clicks always pass through) */}
      <svg
        width={boxSize.w}
        height={boxSize.h}
        viewBox={`0 0 ${boxSize.w} ${boxSize.h}`}
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={boxSize.w} height={boxSize.h} fill="#FFFFFF" />
            <rect
              x={spotRect.x}
              y={spotRect.y}
              width={spotRect.w}
              height={spotRect.h}
              rx={spotRect.rx}
              fill="#000000"
            />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={boxSize.w}
          height={boxSize.h}
          fill="rgba(222, 234, 240, 0.54)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Pulsing Luminous Focus Ring */}
      <div
        className="absolute pointer-events-none animate-pulse"
        style={{
          left: spotRect.x,
          top: spotRect.y,
          width: spotRect.w,
          height: spotRect.h,
          borderRadius: spotRect.rx,
          border: '2.5px solid #4A9379',
          boxShadow: '0 0 0 4px rgba(108, 208, 176, 0.30), 0 8px 22px rgba(47, 116, 135, 0.20)',
        }}
      />

      {/* Compact Icon + Step Counter Pill (`<= 4` CJK chars, Zero Hint Prose) */}
      <div
        className="absolute pointer-events-none h-7 pl-1.5 pr-2.5 rounded-full border flex items-center gap-1.5 shadow-md whitespace-nowrap"
        style={{
          left: badgeLeft,
          top: badgeTop,
          backgroundColor: 'rgba(255, 253, 249, 0.96)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          borderColor: 'rgba(74, 147, 121, 0.38)',
          color: 'var(--nagi-ink)',
        }}
      >
        <span
          className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold text-white tabular-nums"
          style={{ backgroundColor: '#4A9379' }}
        >
          {currentSpec.stepIndex}/4
        </span>
        <span className="text-[11.5px] font-extrabold">{currentSpec.shortLabel}</span>
      </div>

      {/* Tiny Skip Button (`×`) in bottom-center */}
      <button
        type="button"
        onClick={onSkip}
        aria-label="略過引導"
        data-onboarding-skip="true"
        className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full border flex items-center justify-center shadow-sm cursor-pointer transition hover:scale-105 active:scale-95"
        style={{
          backgroundColor: 'rgba(255, 253, 249, 0.88)',
          borderColor: 'rgba(69, 104, 114, 0.18)',
          color: 'var(--nagi-ink-muted)',
        }}
      >
        <CloseIcon size={13} />
      </button>
    </div>
  );
}
