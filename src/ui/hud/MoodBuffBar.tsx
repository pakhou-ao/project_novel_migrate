import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import type { GameAction, GameState } from '../../core/types.ts';
import { ClockSlotIcon, NeedGlyphSvg } from '../primitives/VectorIcons.tsx';

const WAKE_ALARM_PRESETS = [
  { min: 390, label: '06:30' },
  { min: 420, label: '07:00' },
  { min: 450, label: '07:30' },
  { min: 480, label: '08:00' },
  { min: 540, label: '09:00' },
] as const;

function formatAlarmHHMM(minOfDay: number): string {
  const safe = ((Math.round(minOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function clampWithDeadzone(val: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return minB;
  if (Math.abs(val - minB) < deadzone) return minB;
  if (Math.abs(val - maxB) < deadzone) return maxB;
  return Math.max(minB, Math.min(maxB, val));
}

export type ProtagonistMoodId = 'happy' | 'focused' | 'calm' | 'tired' | 'exhausted' | 'tense';

export interface DerivedBuffItem {
  id: string;
  label: string;
  effectText: string;
  tone: 'positive' | 'warm' | 'alert' | 'neutral';
  remainingMin?: number;
  maxMin?: number;
}

export interface ProtagonistMoodSummary {
  id: ProtagonistMoodId;
  label: string;
  accentHex: string;
  softBg: string;
  buffs: DerivedBuffItem[];
}

const MOOD_GRADIENTS: Readonly<
  Record<ProtagonistMoodId, { readonly from: string; readonly to: string; readonly facet: string }>
> = {
  happy: { from: '#84D9BC', to: '#62C0A0', facet: '#CFF6E9' },
  focused: { from: '#7FD0E2', to: '#58B4CA', facet: '#D2F3FA' },
  calm: { from: '#F9D697', to: '#EBAC69', facet: '#FFF1D4' },
  tired: { from: '#A3B8C8', to: '#8299AC', facet: '#E0EAF1' },
  exhausted: { from: '#F7A9B3', to: '#E6808E', facet: '#FFDCE1' },
  tense: { from: '#F8A3AC', to: '#E47885', facet: '#FFD9DD' },
};

const TONE_GRADIENTS: Readonly<
  Record<DerivedBuffItem['tone'], { readonly from: string; readonly to: string }>
> = {
  positive: { from: '#84D9BC', to: '#62C0A0' },
  warm: { from: '#F9D697', to: '#EBAC69' },
  alert: { from: '#F7A9B3', to: '#E6808E' },
  neutral: { from: '#7FD0E2', to: '#58B4CA' },
};

export function computeProtagonistMood(state: GameState): ProtagonistMoodSummary {
  const { needs, worldMinutes } = state;
  const buffs: DerivedBuffItem[] = [];

  for (const m of needs.activeMoodlets) {
    if (m.expiresAtMin > worldMinutes) {
      buffs.push({
        id: m.id,
        label: m.label.slice(0, 6),
        effectText: m.checkBonusDelta
          ? `檢定 ${m.checkBonusDelta > 0 ? `+${m.checkBonusDelta}` : m.checkBonusDelta}`
          : '心情加護',
        tone: 'warm',
        remainingMin: Math.max(15, m.expiresAtMin - worldMinutes),
        maxMin: Math.max(60, m.expiresAtMin - m.grantedAtMin),
      });
    }
  }

  if (needs.prayerLuckUntilMin !== null && needs.prayerLuckUntilMin > worldMinutes) {
    buffs.push({
      id: 'prayer_luck',
      label: '神社吉兆',
      effectText: '社交運勢 +',
      tone: 'warm',
      remainingMin: Math.max(15, needs.prayerLuckUntilMin - worldMinutes),
      maxMin: 360,
    });
  }

  if (needs.energy >= 70 && needs.satiety >= 70 && needs.hygiene >= 70) {
    buffs.push({ id: 'buf_vital_harmony', label: '身心舒暢', effectText: '狀態穩定', tone: 'positive' });
  } else {
    if (needs.energy <= 25) {
      buffs.push({ id: 'buf_low_en', label: '體力透支', effectText: '檢定不利', tone: 'alert' });
    }
    if (needs.satiety <= 25) {
      buffs.push({ id: 'buf_hungry', label: '空腹微餓', effectText: '宜進食', tone: 'warm' });
    }
    if (needs.hygiene <= 35) {
      buffs.push({ id: 'buf_dirty', label: '亟需清潔', effectText: '接待受限', tone: 'alert' });
    }
  }

  if (needs.tension >= 75) {
    buffs.push({ id: 'buf_tense', label: '情緒緊繃', effectText: '須舒緩', tone: 'alert' });
  }

  if (needs.energy <= 20) {
    return { id: 'exhausted', label: '疲憊', accentHex: '#A34D58', softBg: 'rgba(201, 112, 123, 0.16)', buffs };
  }
  if (needs.tension >= 75) {
    return { id: 'tense', label: '焦躁', accentHex: '#AC4954', softBg: 'rgba(212, 109, 119, 0.16)', buffs };
  }
  if (needs.energy <= 40 || needs.satiety <= 25) {
    return { id: 'tired', label: '微倦', accentHex: '#52677A', softBg: 'rgba(115, 137, 156, 0.16)', buffs };
  }
  if (needs.energy >= 70 && needs.satiety >= 60 && needs.hygiene >= 65 && needs.tension <= 45) {
    return { id: 'happy', label: '愉悅', accentHex: '#328168', softBg: 'rgba(78, 178, 145, 0.16)', buffs };
  }
  if (needs.tension >= 30 && needs.tension <= 60 && needs.energy >= 50) {
    return { id: 'focused', label: '專注', accentHex: '#396372', softBg: 'rgba(86, 139, 154, 0.16)', buffs };
  }
  return { id: 'calm', label: '平靜', accentHex: '#AB7C48', softBg: 'rgba(209, 162, 109, 0.16)', buffs };
}

function PhoneMoodFaceIconSvg({
  moodId,
  inkHex,
  size = 28,
}: {
  moodId: ProtagonistMoodId;
  inkHex: string;
  size?: number;
}): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-hidden="true">
      <rect x="1.5" y="1.5" width="29" height="29" rx="10" fill="#FFFFFF" />
      {moodId === 'happy' && (
        <>
          <circle cx="11.5" cy="13.8" r="1.7" fill={inkHex} />
          <circle cx="20.5" cy="13.8" r="1.7" fill={inkHex} />
          <path d="M11.3 19.2c1.7 2.2 7.7 2.2 9.4 0" stroke={inkHex} strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="8.6" cy="17.2" r="1.7" fill="#FFC2C9" />
          <circle cx="23.4" cy="17.2" r="1.7" fill="#FFC2C9" />
        </>
      )}
      {moodId === 'focused' && (
        <>
          <circle cx="11.5" cy="14.2" r="1.7" fill={inkHex} />
          <circle cx="20.5" cy="14.2" r="1.7" fill={inkHex} />
          <path d="M11.8 20h8.4" stroke={inkHex} strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {moodId === 'calm' && (
        <>
          <circle cx="11.5" cy="14" r="1.6" fill={inkHex} />
          <circle cx="20.5" cy="14" r="1.6" fill={inkHex} />
          <path d="M12.2 19.5c1.5 1.3 6.1 1.3 7.6 0" stroke={inkHex} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="8.6" cy="17.4" r="1.4" fill="#FFD3B6" />
          <circle cx="23.4" cy="17.4" r="1.4" fill="#FFD3B6" />
        </>
      )}
      {moodId === 'tired' && (
        <>
          <path d="M9.6 14.5h3.8M18.6 14.5h3.8" stroke={inkHex} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M12.6 20.4h6.8" stroke={inkHex} strokeWidth="2.1" strokeLinecap="round" />
        </>
      )}
      {(moodId === 'exhausted' || moodId === 'tense') && (
        <>
          <path d="m10 12.6 3.2 2.2M22 12.6l-3.2 2.2" stroke={inkHex} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M11.5 21.2c1.8-1.8 7.2-1.8 9 0" stroke={inkHex} strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/**
 * Sims-Style Rectangular SVG Mood Plaque (`Flat + Clean Gradient`, sharp edges, zero white button).
 */
type NeedId = 'energy' | 'satiety' | 'hygiene' | 'tension';

interface NeedGaugeSpec {
  id: NeedId;
  label: string;
  value: number;
  previewValue?: number | null;
  ringHex: string;
  liquidHex: string;
  glyphHex: string;
  alert: boolean;
}

function ChevronBurstPillSvg({
  positive,
  tier,
  colorHex,
}: {
  positive: boolean;
  tier: 1 | 2 | 3;
  colorHex: string;
}): ReactElement {
  const arrowPoints = positive ? '3,6.5 6.5,2.5 10,6.5' : '3,2.5 6.5,6.5 10,2.5';
  const rows = tier === 3 ? [0, 4.5, 9] : tier === 2 ? [0, 4.8] : [0];
  const h = tier === 3 ? 20 : tier === 2 ? 15 : 10;

  return (
    <span
      className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-full border"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        borderColor: colorHex,
        boxShadow: '0 4px 10px rgba(20, 34, 46, 0.22)',
      }}
    >
      <svg width="11" height={h} viewBox={`0 0 13 ${h + 2}`} fill="none" aria-hidden="true">
        {rows.map((dy, i) => (
          <polyline
            key={i}
            points={arrowPoints}
            transform={`translate(0, ${dy})`}
            stroke={colorHex}
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
    </span>
  );
}

function VitalityOrbGauge({
  spec,
  iconSet,
}: {
  spec: NeedGaugeSpec;
  iconSet: 'set_a' | 'set_b';
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  const clipId = `orb_clip_${uid}`;
  const targetRef = useRef<number>(spec.value);
  const displayValRef = useRef<number>(spec.value);
  const [displayVal, setDisplayVal] = useState<number>(spec.value);
  const [flashStartVal, setFlashStartVal] = useState<number | null>(null);
  const [activeBurst, setActiveBurst] = useState<{
    nonce: number;
    positive: boolean;
    tier: 1 | 2 | 3;
  } | null>(null);

  displayValRef.current = displayVal;

  useEffect(() => {
    const diff = spec.value - targetRef.current;
    if (Math.abs(diff) < 1) {
      targetRef.current = spec.value;
      return undefined;
    }
    const fromVal = displayValRef.current;
    const toVal = spec.value;
    targetRef.current = toVal;

    const positive = spec.id === 'tension' ? diff < 0 : diff > 0;
    const absD = Math.abs(diff);
    const tier: 1 | 2 | 3 = absD >= 35 ? 3 : absD >= 15 ? 2 : 1;

    setFlashStartVal(fromVal);
    setActiveBurst({ nonce: Date.now() + Math.random(), positive, tier });

    let rafId = 0;
    const startMs = performance.now();
    const holdMs = 120;
    const animMs = 800;

    const step = (now: number) => {
      const elapsed = now - startMs;
      if (elapsed <= holdMs) {
        rafId = window.requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, (elapsed - holdMs) / animMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextVal = fromVal + (toVal - fromVal) * eased;
      setDisplayVal(nextVal);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setDisplayVal(toVal);
      }
    };
    rafId = window.requestAnimationFrame(step);

    const endFlashTid = window.setTimeout(() => setFlashStartVal(null), holdMs + animMs + 40);
    const endBurstTid = window.setTimeout(() => setActiveBurst(null), 1250);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(endFlashTid);
      window.clearTimeout(endBurstTid);
    };
  }, [spec.id, spec.value]);

  const r = 15.4;
  const circ = 2 * Math.PI * r;
  const displayPct = clampWithDeadzone(displayVal, 0, 100) / 100;
  const dashOffset = circ * (1 - displayPct);

  // Inner circle radius 13.0 -> top y=6, bottom y=32 (span=26)
  const liquidTopY = 32 - 26 * displayPct;

  // Highlight gain wedge during real-time fill
  let flashArcOffset = 0;
  let flashArcLen = 0;
  if (flashStartVal !== null) {
    const loPct = clampWithDeadzone(Math.min(flashStartVal, displayVal), 0, 100) / 100;
    const hiPct = clampWithDeadzone(Math.max(flashStartVal, displayVal), 0, 100) / 100;
    if (hiPct - loPct > 0.005) {
      flashArcOffset = -circ * loPct;
      flashArcLen = circ * (hiPct - loPct);
    }
  }

  // Pulsing live preview arc when hovering/opening a furniture action card
  const hasPreview =
    spec.previewValue !== undefined &&
    spec.previewValue !== null &&
    Math.abs(spec.previewValue - spec.value) >= 1;
  let previewArcOffset = 0;
  let previewArcLen = 0;
  let previewPositive = true;
  if (hasPreview && spec.previewValue !== null && spec.previewValue !== undefined) {
    const pvDiff = spec.previewValue - spec.value;
    previewPositive = spec.id === 'tension' ? pvDiff < 0 : pvDiff > 0;
    const pLo = clampWithDeadzone(Math.min(displayVal, spec.previewValue), 0, 100) / 100;
    const pHi = clampWithDeadzone(Math.max(displayVal, spec.previewValue), 0, 100) / 100;
    previewArcOffset = -circ * pLo;
    previewArcLen = Math.max(0, circ * (pHi - pLo));
  }

  const burstDirectionUp = activeBurst ? (spec.id === 'tension' ? false : activeBurst.positive) : true;
  const burstColor = activeBurst?.positive ? '#1D8A68' : '#D05362';

  return (
    <div
      title={spec.label}
      aria-label={spec.label}
      className={`relative w-[38px] h-[38px] flex items-center justify-center rounded-full transition-transform duration-200 ${
        activeBurst ? 'nagi-orb-gain-pop' : hasPreview ? 'scale-[1.06]' : ''
      } ${spec.alert ? 'ring-2 ring-rose-400/90 animate-pulse' : ''}`}
      style={{
        boxShadow: activeBurst
          ? `0 0 0 2.5px ${burstColor}55, 0 4px 10px ${spec.ringHex}40`
          : hasPreview
            ? `0 0 0 2px ${previewPositive ? spec.ringHex : '#E0606D'}66`
            : '0 2px 5px rgba(24, 40, 52, 0.12)',
      }}
    >
      {/* Completion Ripple */}
      {activeBurst && (
        <span
          key={`rip_${activeBurst.nonce}`}
          aria-hidden="true"
          className="nagi-orb-ripple absolute inset-0 rounded-full border-2 pointer-events-none"
          style={{ borderColor: burstColor }}
        />
      )}

      {/* Floating Non-Numeric Chevron Add Indicator */}
      {activeBurst && (
        <div
          key={`chv_${activeBurst.nonce}`}
          aria-hidden="true"
          className="nagi-orb-chevron-rise absolute -top-5 left-1/2 pointer-events-none z-30"
        >
          <ChevronBurstPillSvg
            positive={burstDirectionUp}
            tier={activeBurst.tier}
            colorHex={burstColor}
          />
        </div>
      )}

      <svg width="38" height="38" viewBox="0 0 38 38" className="absolute inset-0" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <circle cx="19" cy="19" r="13.0" />
          </clipPath>
        </defs>

        {/* Crisp Porcelain Orb Base */}
        <circle cx="19" cy="19" r="15.4" fill="#FFFFFF" />

        {/* Inner Rising Tinted Liquid Fill */}
        <g clipPath={`url(#${clipId})`}>
          <rect
            x="5"
            y={liquidTopY}
            width="28"
            height={Math.max(0, 34 - liquidTopY)}
            fill={spec.liquidHex}
          />
          {displayPct > 0.03 && displayPct < 0.98 && (
            <line
              x1="5"
              x2="33"
              y1={liquidTopY}
              y2={liquidTopY}
              stroke="#FFFFFF"
              strokeWidth="1.4"
              strokeOpacity="0.9"
            />
          )}
        </g>

        {/* Deep Recessed Outer Progress Track */}
        <circle
          cx="19"
          cy="19"
          r={r}
          fill="none"
          stroke="rgba(30, 48, 60, 0.18)"
          strokeWidth="3.8"
        />

        {/* Rotated Ring Arcs */}
        <g transform="rotate(-90 19 19)">
          {/* Live Preview Pulsing Arc */}
          {hasPreview && previewArcLen > 0.5 && (
            <circle
              cx="19"
              cy="19"
              r={r}
              fill="none"
              stroke={previewPositive ? spec.ringHex : '#E0606D'}
              strokeWidth="4.4"
              strokeDasharray={`${previewArcLen} ${circ}`}
              strokeDashoffset={previewArcOffset}
              strokeLinecap="round"
              className="nagi-orb-preview-pulse"
            />
          )}

          {/* Main Progress Arc */}
          <circle
            cx="19"
            cy="19"
            r={r}
            fill="none"
            stroke={spec.ringHex}
            strokeWidth="3.8"
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />

          {/* Active Adding Glow Sweep Segment */}
          {flashArcLen > 0.5 && (
            <circle
              cx="19"
              cy="19"
              r={r}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.72"
              strokeWidth="2.6"
              strokeDasharray={`${flashArcLen} ${circ}`}
              strokeDashoffset={flashArcOffset}
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>

      {/* Center Micro Glyph with Crisp White Halo */}
      <span
        className="relative z-10 flex items-center justify-center"
        style={{
          color: spec.glyphHex,
          filter: 'drop-shadow(0 0 1.6px rgba(255, 255, 255, 0.96)) drop-shadow(0 1px 0 rgba(255, 255, 255, 0.9))',
        }}
      >
        <NeedGlyphSvg id={spec.id} iconSet={iconSet} size={15} />
      </span>
    </div>
  );
}

function MoodletTileIconPaths({ buffId }: { buffId: string }): ReactElement {
  if (buffId.includes('energy') || buffId.includes('low_en')) {
    return <path d="M15.2 7.5 10.5 14h3.2l-1.1 5 4.9-6.5h-3.2l.9-5Z" fill="#FFFFFF" />;
  }
  if (buffId.includes('fed') || buffId.includes('hungry') || buffId.includes('well_fed')) {
    return (
      <g stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" fill="none">
        <path d="M8.5 13.5h11a5.5 5.5 0 0 1-11 0Z" fill="#FFFFFF" fillOpacity="0.24" />
        <path d="M11.5 9.5v-1.2M14 9v-1.5M16.5 9.5v-1.2" />
      </g>
    );
  }
  if (buffId.includes('clean') || buffId.includes('dirty') || buffId.includes('fresh')) {
    return (
      <path
        d="M14 7.5c-2.3 3-4.2 5.4-4.2 7.6a4.2 4.2 0 0 0 8.4 0c0-2.2-1.9-4.6-4.2-7.6Z"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
    );
  }
  if (buffId.includes('tense')) {
    return (
      <g stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" fill="none">
        <path d="M14 8v5.5" />
        <circle cx="14" cy="16.8" r="1.1" fill="#FFFFFF" stroke="none" />
      </g>
    );
  }
  return (
    <path
      d="m14 7.2 1.6 4.4 4.4 1.6-4.4 1.6L14 19.2l-1.6-4.4-4.4-1.6 4.4-1.6L14 7.2Z"
      fill="#FFFFFF"
    />
  );
}

/**
 * Compact Sims-Style Square Moodlet Tile (`28x28`).
 */
function SimsMoodletSquareSvg({ buff, size = 28 }: { buff: DerivedBuffItem; size?: number }): ReactElement {
  const uid = useId().replace(/:/g, '');
  const gradId = `mlet_${uid}`;
  const grad = TONE_GRADIENTS[buff.tone];
  const progress =
    buff.remainingMin && buff.maxMin
      ? clampWithDeadzone(buff.remainingMin / buff.maxMin, 0.18, 1)
      : null;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 4px 8px rgba(43, 58, 66, 0.14))' }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={grad.from} />
          <stop offset="100%" stopColor={grad.to} />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="27" height="27" rx="8" fill={`url(#${gradId})`} />
      <polygon points="1,8 8,1 20,1 1,20" fill="#FFFFFF" fillOpacity="0.16" />
      <rect
        x="1.5"
        y="1.5"
        width="25"
        height="25"
        rx="7"
        stroke="#FFFFFF"
        strokeOpacity="0.30"
        strokeWidth="0.9"
      />
      <MoodletTileIconPaths buffId={buff.id} />
      {progress !== null && (
        <g>
          <rect x="5" y="22.8" width="18" height="2" rx="1" fill="#FFFFFF" fillOpacity="0.24" />
          <rect x="5" y="22.8" width={18 * progress} height="2" rx="1" fill="#FFFFFF" fillOpacity="0.9" />
        </g>
      )}
    </svg>
  );
}

/**
 * 2-Level P2+ Milky-Pastel Single-Emotion Sticker & Expandable 3-Orb Status Bar (`bottom-right` HUD).
 * Level 1: Compact single emotion icon sticker.
 * Level 2: Smoothly expands to 3 positive fast-draining pastel orbs + compact buff square tiles.
 */
export function MoodBuffBar({
  state,
  iconSet = 'set_a',
  onDispatch,
}: {
  state: GameState;
  iconSet?: 'set_a' | 'set_b';
  onDispatch?: (action: GameAction) => void;
}): ReactElement {
  const [open, setOpen] = useState<boolean>(false);
  const [alarmOpen, setAlarmOpen] = useState<boolean>(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const summary = computeProtagonistMood(state);
  const moodPal = MOOD_GRADIENTS[summary.id];
  const { needs } = state;

  useEffect(() => {
    if (!open) return;
    const onPointerDownCapture = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    return () => window.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
  }, [open]);

  const gauges: NeedGaugeSpec[] = [
    {
      id: 'energy',
      label: '體力',
      value: needs.energy,
      ringHex: '#6BC4E2',
      liquidHex: '#DDF4FC',
      glyphHex: '#2E85A3',
      alert: needs.energy <= 25,
    },
    {
      id: 'satiety',
      label: '飽足',
      value: needs.satiety,
      ringHex: '#F2B272',
      liquidHex: '#FFF0DC',
      glyphHex: '#B86E28',
      alert: needs.satiety <= 25,
    },
    {
      id: 'hygiene',
      label: '整潔',
      value: needs.hygiene,
      ringHex: '#6CD0B0',
      liquidHex: '#DCF9EE',
      glyphHex: '#2D8A6B',
      alert: needs.hygiene <= 35,
    },
  ];

  const isExpanded = open;
  const hasNeedAlert = gauges.some((g) => g.alert);
  const buffCount = summary.buffs.length;

  return (
    <div ref={rootRef} className="relative flex flex-col items-end">
      {/* Single Seamless Morphing Container (`#9`): 46x46 Mood Sticker <-> Expanded 3-Orb Panel */}
      <div
        role={!isExpanded ? 'button' : undefined}
        tabIndex={!isExpanded ? 0 : undefined}
        aria-label={`心情：${summary.label}`}
        aria-expanded={isExpanded}
        onClick={() => {
          if (!isExpanded) setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!isExpanded && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`relative origin-bottom-right overflow-hidden border-2 transition-[width,border-radius,padding,background,box-shadow,transform] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isExpanded
            ? 'w-[178px] rounded-[22px] p-2.5'
            : 'w-[46px] h-[46px] rounded-[16px] p-0 cursor-pointer hover:-translate-y-0.5 active:scale-95'
        }`}
        style={{
          background: isExpanded
            ? 'rgba(255, 253, 249, 0.96)'
            : `linear-gradient(135deg, ${moodPal.from} 0%, ${moodPal.to} 100%)`,
          backdropFilter: isExpanded ? 'blur(18px)' : undefined,
          WebkitBackdropFilter: isExpanded ? 'blur(18px)' : undefined,
          borderColor: 'rgba(255, 255, 255, 0.98)',
          boxShadow: isExpanded
            ? '0 16px 34px rgba(43, 58, 66, 0.16), 0 0 0 1px rgba(43, 58, 66, 0.06)'
            : '0 8px 20px rgba(43, 58, 66, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
        }}
      >
        {!isExpanded ? (
          <div className="w-full h-full flex items-center justify-center relative">
            <PhoneMoodFaceIconSvg moodId={summary.id} inkHex={moodPal.to} size={28} />
          </div>
        ) : (
          <div className="nagi-tab-content-glide" style={{ ['--nagi-tab-dir' as string]: '0px' }}>
            {/* Top Row: Shared Mood Badge Button to Collapse Seamlessly */}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="收合心情狀態"
              className="w-full flex items-center justify-between gap-1.5 pb-2 border-b border-slate-900/6 cursor-pointer group"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-[26px] h-[26px] rounded-[9px] flex items-center justify-center shrink-0 border border-white shadow-xs"
                  style={{ background: `linear-gradient(135deg, ${moodPal.from} 0%, ${moodPal.to} 100%)` }}
                >
                  <PhoneMoodFaceIconSvg moodId={summary.id} inkHex={moodPal.to} size={18} />
                </span>
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] font-extrabold truncate"
                  style={{ backgroundColor: summary.softBg, color: summary.accentHex }}
                >
                  {summary.label}
                </span>
              </span>
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center group-hover:bg-slate-900/6 transition"
                style={{ color: 'var(--nagi-ink-muted)' }}
              >
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </button>

            {/* 3 Pastel Physiological Orbs (Energy / Satiety / Hygiene — full is good) */}
            <div className="py-2 grid grid-cols-3 gap-2 justify-items-center">
              {gauges.map((g) => (
                <VitalityOrbGauge key={g.id} spec={g} iconSet={iconSet} />
              ))}
            </div>

            {/* Consolidated Wake-Up Alarm Preset Selector */}
            <div className="pt-1.5 pb-1 border-t border-slate-900/6 space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                  <ClockSlotIcon size={11} />
                  <span>起床鬧鐘</span>
                </span>
                {onDispatch ? (
                  <button
                    type="button"
                    onClick={() => setAlarmOpen((v) => !v)}
                    className="h-5 px-2 rounded-full text-[10.5px] font-extrabold tabular-nums border cursor-pointer transition hover:brightness-95"
                    style={{
                      backgroundColor: alarmOpen ? 'var(--nagi-card-gold)' : 'rgba(255,255,255,0.9)',
                      borderColor: alarmOpen ? 'rgba(184,144,102,0.45)' : 'rgba(69,104,114,0.16)',
                      color: alarmOpen ? '#7D5524' : 'var(--nagi-ink)',
                    }}
                  >
                    {formatAlarmHHMM(needs.alarmMinuteOfDay)}
                  </button>
                ) : (
                  <span className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-ink)' }}>
                    {formatAlarmHHMM(needs.alarmMinuteOfDay)}
                  </span>
                )}
              </div>

              {alarmOpen && onDispatch && (
                <div className="flex flex-wrap gap-1">
                  {WAKE_ALARM_PRESETS.map((p) => {
                    const active = needs.alarmMinuteOfDay === p.min;
                    return (
                      <button
                        key={p.min}
                        type="button"
                        onClick={() => {
                          onDispatch({ type: 'SET_ALARM', alarmMinuteOfDay: p.min });
                          setAlarmOpen(false);
                        }}
                        className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums border cursor-pointer transition"
                        style={{
                          backgroundColor: active ? 'var(--nagi-warm)' : 'rgba(24,34,50,0.05)',
                          borderColor: active ? 'var(--nagi-warm)' : 'transparent',
                          color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                        }}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compact Active Buff Tiles */}
            {buffCount > 0 && (
              <div className="pt-2 border-t border-slate-900/6 flex flex-wrap gap-1.5">
                {summary.buffs.slice(0, 4).map((b) => (
                  <div
                    key={b.id}
                    className="pl-0.5 pr-1.5 py-0.5 rounded-full border flex items-center gap-1"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.85)',
                      borderColor: 'rgba(102, 123, 134, 0.12)',
                    }}
                  >
                    <SimsMoodletSquareSvg buff={b} size={20} />
                    <span className="text-[10px] font-bold whitespace-nowrap" style={{ color: 'var(--nagi-ink-secondary)' }}>
                      {b.label.slice(0, 4)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsed Badges Anchored Outside Overflow Box */}
      {!isExpanded && buffCount > 0 && (
        <span
          className="pointer-events-none absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold flex items-center justify-center tabular-nums border border-white shadow-sm"
          style={{
            backgroundColor: '#FFFFFF',
            color: summary.accentHex,
          }}
        >
          +{buffCount}
        </span>
      )}

      {!isExpanded && hasNeedAlert && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 rounded-full border border-white animate-pulse"
          style={{ backgroundColor: '#EE7E8B' }}
        />
      )}
    </div>
  );
}
