import { useEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import type { GameState } from '../../core/types.ts';

export interface ChibiEmotionBurst {
  id: number;
  target: 'boss' | 'guest';
  kind: 'hearts' | 'sparkles' | 'bubbles' | 'zzz';
}

interface BossThoughtSpec {
  id: 'sleepy' | 'hungry' | 'tense' | 'appt' | 'fresh' | 'calm';
  accentHex: string;
  whisper: string;
}

function deriveBossThought(state: GameState): BossThoughtSpec {
  const { needs, worldMinutes, appointments } = state;
  if (needs.energy <= 28) {
    return {
      id: 'sleepy',
      accentHex: '#456872',
      whisper: '想小憩一下',
    };
  }
  if (needs.satiety <= 30) {
    return {
      id: 'hungry',
      accentHex: '#B89066',
      whisper: '肚子有點餓了',
    };
  }
  if (needs.tension >= 72) {
    return {
      id: 'tense',
      accentHex: '#C96A73',
      whisper: '沖個澡放鬆一下',
    };
  }
  const hasSoonAppt = appointments.some(
    (a) =>
      a.status === 'scheduled' &&
      a.startWorldMin >= worldMinutes - 15 &&
      a.startWorldMin - worldMinutes <= 60
  );
  if (hasSoonAppt) {
    return {
      id: 'appt',
      accentHex: '#456872',
      whisper: '預約客人快到了',
    };
  }
  if (needs.hygiene >= 75 && needs.energy >= 65) {
    return {
      id: 'fresh',
      accentHex: '#4A9379',
      whisper: '今天狀態不錯 ♪',
    };
  }
  return {
    id: 'calm',
    accentHex: '#B89066',
    whisper: '店裡很安靜',
  };
}

function ThoughtSvgGlyph({ spec }: { spec: BossThoughtSpec }): ReactElement {
  switch (spec.id) {
    case 'sleepy':
      return (
        <g fill={spec.accentHex}>
          <path d="M23 19h7.5l-5.5 7.5H31v2.2h-8.5l5.5-7.5H23V19Zm9.5-3.2h5.2l-3.8 5.2H38v1.6h-5.8l3.8-5.2h-3.5v-1.6Z" />
        </g>
      );
    case 'hungry':
      return (
        <g stroke={spec.accentHex} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M22 22.5h18a8.8 8.8 0 0 1-18 0Z" fill={spec.accentHex} fillOpacity="0.16" />
          <path d="M26.5 16c0-1.4 1.2-2.2 1.2-3.4M31 15.6c0-1.4 1.2-2.2 1.2-3.4M35.5 16c0-1.4 1.2-2.2 1.2-3.4" />
        </g>
      );
    case 'tense':
      return (
        <g stroke={spec.accentHex} strokeWidth="2.1" strokeLinecap="round" fill="none">
          <path
            d="M31 14c-2.6 3.5-4.8 6.4-4.8 9.1a4.8 4.8 0 0 0 9.6 0c0-2.7-2.2-5.6-4.8-9.1Z"
            fill={spec.accentHex}
            fillOpacity="0.18"
          />
          <path d="M23.5 17.5l2.2 1.4M38.5 17.5l-2.2 1.4" />
        </g>
      );
    case 'appt':
      return (
        <g stroke={spec.accentHex} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="31" cy="22" r="7.2" fill={spec.accentHex} fillOpacity="0.13" />
          <path d="M31 18.2V22l2.6 1.6" />
        </g>
      );
    case 'fresh':
      return (
        <g fill={spec.accentHex} stroke={spec.accentHex} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28.5 26.2V16.6l7.8-1.6v9.4" fill="none" />
          <ellipse cx="26.3" cy="26.5" rx="2.7" ry="2.1" />
          <ellipse cx="34.1" cy="24.8" rx="2.7" ry="2.1" />
        </g>
      );
    default:
      return (
        <g fill={spec.accentHex}>
          <path d="m31 13.5 1.8 5.8 5.8 1.8-5.8 1.8L31 28.7l-1.8-5.8-5.8-1.8 5.8-1.8L31 13.5Z" />
        </g>
      );
  }
}

function OrganicThoughtCloudSvg({
  glyph,
  size = 'md',
}: {
  glyph: ReactElement;
  size?: 'md' | 'sm';
}): ReactElement {
  const w = size === 'sm' ? 40 : 48;
  const h = size === 'sm' ? 32 : 39;
  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 64 52"
      fill="none"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 3px 6px rgba(36, 56, 66, 0.09))' }}
    >
      <path
        d="M19 32.5c-5.4 0-9.6-3.7-9.6-8.4 0-3.9 2.8-7.1 6.8-8.1 1-4.8 5.5-8.5 11-8.5 3.8 0 7.2 1.7 9.2 4.4 1.6-.8 3.5-1.3 5.5-1.3 5.8 0 10.6 4.1 11 9.4 3.4 1 5.7 3.9 5.7 7.3 0 4.3-3.7 7.6-8.7 7.6H19Z"
        fill="rgba(255, 255, 255, 0.72)"
        stroke="rgba(69, 104, 114, 0.16)"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      {glyph}
      <circle
        cx="27.5"
        cy="39.5"
        r="3.0"
        fill="rgba(255, 255, 255, 0.72)"
        stroke="rgba(69, 104, 114, 0.14)"
        strokeWidth="1.1"
      />
      <circle
        cx="23.5"
        cy="46.2"
        r="1.8"
        fill="rgba(255, 255, 255, 0.68)"
        stroke="rgba(69, 104, 114, 0.12)"
        strokeWidth="1"
      />
    </svg>
  );
}

function PoppingParticlesSvg({
  kind,
}: {
  kind: ChibiEmotionBurst['kind'];
}): ReactElement {
  const items = [
    { dx: -14, delay: '0ms', scale: 1.0 },
    { dx: 0, delay: '220ms', scale: 1.15 },
    { dx: 14, delay: '440ms', scale: 0.92 },
  ];

  const color =
    kind === 'hearts'
      ? '#D96B84'
      : kind === 'bubbles'
        ? '#4FA8BE'
        : kind === 'zzz'
          ? '#456872'
          : '#B89066';

  return (
    <div className="relative w-10 h-10 pointer-events-none">
      {items.map((pt, i) => (
        <span
          key={i}
          className="nagi-heart-float absolute left-1/2 bottom-0"
          style={{
            marginLeft: pt.dx,
            animationDelay: pt.delay,
            color,
            transform: `scale(${pt.scale})`,
          }}
        >
          {kind === 'hearts' ? (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 20.2s-7.4-4.8-9-9.1A5 5 0 0 1 12 6.4a5 5 0 0 1 9 4.7c-1.6 4.3-9 9.1-9 9.1Z" />
            </svg>
          ) : kind === 'bubbles' ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="7" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="2" />
            </svg>
          ) : kind === 'zzz' ? (
            <span className="text-[10px] font-extrabold">z</span>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 3.5 13.8 9.2 19.5 11 13.8 12.8 12 18.5 10.2 12.8 4.5 11 10.2 9.2 12 3.5Z" />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Fleeting, Low-Intrusiveness Organic Chibi Thought Clouds & Whisper UX:
 * - Briefly appears for ~2.4s on spaced intervals or action bursts, then quietly fades out.
 * - Tapping a visible cloud briefly opens a short inner whisper (~2.2s, zero quotation marks) and fades cleanly.
 */
export function ChibiEmotionBubble({
  state,
  bossPos,
  guestPos,
  hasGuest,
  burst,
  stageW,
  stageH,
  topOffsetPx,
  bossBubbleDomRef,
  guestBubbleDomRef,
}: {
  state: GameState;
  bossPos: { sx: number; sy: number };
  guestPos: { sx: number; sy: number };
  hasGuest: boolean;
  burst: ChibiEmotionBurst | null;
  stageW: number;
  stageH: number;
  topOffsetPx: number;
  bossBubbleDomRef?: RefObject<HTMLDivElement | null>;
  guestBubbleDomRef?: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const [bossCloudActive, setBossCloudActive] = useState<boolean>(false);
  const [guestCloudActive, setGuestCloudActive] = useState<boolean>(false);
  const [bossWhisperOpen, setBossWhisperOpen] = useState<boolean>(false);
  const [guestWhisperOpen, setGuestWhisperOpen] = useState<boolean>(false);
  const [localBurst, setLocalBurst] = useState<ChibiEmotionBurst | null>(null);
  const localSeqRef = useRef<number>(10000);
  const bossHideTimerRef = useRef<number | null>(null);
  const guestHideTimerRef = useRef<number | null>(null);

  const flashBossCloud = (durationMs = 2400) => {
    setBossCloudActive(true);
    if (bossHideTimerRef.current !== null) window.clearTimeout(bossHideTimerRef.current);
    bossHideTimerRef.current = window.setTimeout(() => {
      setBossCloudActive(false);
    }, durationMs);
  };

  const flashGuestCloud = (durationMs = 2400) => {
    setGuestCloudActive(true);
    if (guestHideTimerRef.current !== null) window.clearTimeout(guestHideTimerRef.current);
    guestHideTimerRef.current = window.setTimeout(() => {
      setGuestCloudActive(false);
    }, durationMs);
  };

  // Ambient fleeting Boss cloud: quick intro puff then spaced 11s interval (2.4s visible each)
  useEffect(() => {
    const initialTid = window.setTimeout(() => flashBossCloud(2400), 900);
    const intervalId = window.setInterval(() => flashBossCloud(2400), 11000);
    return () => {
      window.clearTimeout(initialTid);
      window.clearInterval(intervalId);
      if (bossHideTimerRef.current !== null) window.clearTimeout(bossHideTimerRef.current);
    };
  }, []);

  // Ambient fleeting Guest cloud: spaced 15s interval (2.4s visible each) when present
  useEffect(() => {
    if (!hasGuest) {
      setGuestCloudActive(false);
      return undefined;
    }
    const offsetTid = window.setTimeout(() => flashGuestCloud(2400), 4200);
    const intervalId = window.setInterval(() => flashGuestCloud(2400), 15000);
    return () => {
      window.clearTimeout(offsetTid);
      window.clearInterval(intervalId);
      if (guestHideTimerRef.current !== null) window.clearTimeout(guestHideTimerRef.current);
    };
  }, [hasGuest]);

  // Burst immediately flashes target cloud cleanly
  useEffect(() => {
    if (!burst) return;
    if (burst.target === 'boss') flashBossCloud(2300);
    if (burst.target === 'guest') flashGuestCloud(2300);
  }, [burst]);

  useEffect(() => {
    if (!bossWhisperOpen) return undefined;
    const tid = window.setTimeout(() => {
      setBossWhisperOpen(false);
      setBossCloudActive(false);
    }, 2200);
    return () => window.clearTimeout(tid);
  }, [bossWhisperOpen]);

  useEffect(() => {
    if (!guestWhisperOpen) return undefined;
    const tid = window.setTimeout(() => {
      setGuestWhisperOpen(false);
      setGuestCloudActive(false);
    }, 2200);
    return () => window.clearTimeout(tid);
  }, [guestWhisperOpen]);

  const triggerLocalBurst = (target: 'boss' | 'guest', kind: ChibiEmotionBurst['kind']) => {
    localSeqRef.current += 1;
    const nextId = localSeqRef.current;
    setLocalBurst({ id: nextId, target, kind });
    window.setTimeout(() => {
      setLocalBurst((cur) => (cur?.id === nextId ? null : cur));
    }, 1700);
  };

  const bossThought = deriveBossThought(state);
  const activeBurst = burst ?? localBurst;

  const bossVisible =
    bossPos.sx >= 18 &&
    bossPos.sx <= stageW - 18 &&
    bossPos.sy >= topOffsetPx + 62 &&
    bossPos.sy <= stageH - 24;
  const guestVisible =
    hasGuest &&
    guestPos.sx >= 18 &&
    guestPos.sx <= stageW - 18 &&
    guestPos.sy >= topOffsetPx + 62 &&
    guestPos.sy <= stageH - 24;

  const showBossNow = bossCloudActive || bossWhisperOpen || activeBurst?.target === 'boss';
  const showGuestNow = guestCloudActive || guestWhisperOpen || activeBurst?.target === 'guest';

  return (
    <div className="absolute inset-0 z-[24] pointer-events-none overflow-hidden">
      {/* Fleeting Boss Organic Thought Cloud + Short Whisper */}
      <div
        ref={bossBubbleDomRef}
        className={`absolute -translate-x-1/2 -translate-y-full flex flex-col items-center transition-opacity duration-300 ${
          showBossNow && bossVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{ left: bossPos.sx, top: bossPos.sy - 52 }}
      >
        {bossWhisperOpen && (
          <div
            className="nagi-whisper-in mb-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium whitespace-nowrap shadow-xs border"
            style={{
              backgroundColor: 'rgba(244, 248, 250, 0.86)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              borderColor: 'rgba(69, 104, 114, 0.16)',
              color: 'var(--nagi-ink)',
            }}
          >
            {bossThought.whisper}
          </div>
        )}

        {activeBurst?.target === 'boss' && <PoppingParticlesSvg kind={activeBurst.kind} />}

        <button
          type="button"
          tabIndex={showBossNow && bossVisible ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation();
            if (!showBossNow || !bossVisible) return;
            if (bossWhisperOpen) {
              setBossWhisperOpen(false);
              setBossCloudActive(false);
            } else {
              flashBossCloud(2400);
              setBossWhisperOpen(true);
              triggerLocalBurst('boss', 'sparkles');
            }
          }}
          aria-label="角色心聲"
          className={`${showBossNow && bossVisible ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'} nagi-cloud-breathe bg-transparent border-0 p-0 transition-transform hover:scale-110 active:scale-95 focus:outline-none`}
        >
          <OrganicThoughtCloudSvg glyph={<ThoughtSvgGlyph spec={bossThought} />} size="md" />
        </button>
      </div>

      {/* Fleeting Guest Thought Puff + Popping Hearts */}
      {hasGuest && (
        <div
          ref={guestBubbleDomRef}
          className={`absolute -translate-x-1/2 -translate-y-full flex flex-col items-center transition-opacity duration-300 ${
            showGuestNow && guestVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          style={{ left: guestPos.sx + 16, top: guestPos.sy - 58 }}
        >
          {guestWhisperOpen && (
            <div
              className="nagi-whisper-in mb-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium whitespace-nowrap shadow-xs border"
              style={{
                backgroundColor: 'rgba(244, 248, 250, 0.86)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                borderColor: 'rgba(217, 107, 132, 0.24)',
                color: 'var(--nagi-ink)',
              }}
            >
              香氣很舒服
            </div>
          )}

          {activeBurst?.target === 'guest' && <PoppingParticlesSvg kind={activeBurst.kind} />}

          <button
            type="button"
            tabIndex={showGuestNow && guestVisible ? 0 : -1}
            onClick={(e) => {
              e.stopPropagation();
              if (!showGuestNow || !guestVisible) return;
              if (guestWhisperOpen) {
                setGuestWhisperOpen(false);
                setGuestCloudActive(false);
              } else {
                flashGuestCloud(2400);
                setGuestWhisperOpen(true);
                triggerLocalBurst('guest', 'hearts');
              }
            }}
            aria-label="訪客心情"
            className={`${showGuestNow && guestVisible ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'} nagi-cloud-breathe bg-transparent border-0 p-0 opacity-90 hover:opacity-100 transition-transform hover:scale-110 active:scale-95 focus:outline-none`}
            style={{ animationDelay: '1.1s' }}
          >
            <OrganicThoughtCloudSvg
              size="sm"
              glyph={
                <g fill="#4A9379" stroke="#4A9379" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M28.5 26.2V16.6l7.8-1.6v9.4" fill="none" />
                  <ellipse cx="26.3" cy="26.5" rx="2.7" ry="2.1" />
                  <ellipse cx="34.1" cy="24.8" rx="2.7" ry="2.1" />
                </g>
              }
            />
          </button>
        </div>
      )}
    </div>
  );
}
