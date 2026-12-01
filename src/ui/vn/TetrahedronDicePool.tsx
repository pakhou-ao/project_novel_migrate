import { useId, type ReactElement } from 'react';
import type { D4DieKind } from '../../core/socialCheck.ts';

export type DicePoolPhase = 'ready' | 'rolling' | 'done';

export interface D4PoolSlot {
  kind: D4DieKind;
  faces: [number, number, number, number];
  displayValue: number;
}

export interface TetrahedronDicePoolProps {
  slots: D4PoolSlot[];
  baseCount: number;
  visibleCount: number;
  lockedCount: number;
  phase: DicePoolPhase;
  thresholds: { pass: number; good: number; excellent: number };
  maxScore: number;
  onDiceClick?: () => void;
}

function getKindBadge(kind: D4DieKind): string | null {
  if (kind === 'bonus_half') return '0/1';
  if (kind === 'bonus_sure') return '必+1';
  if (kind === 'penalty') return '-1/0';
  return null;
}

/**
 * Faceted Bright-Glass D4 tetrahedron pyramid die with 3D perspective tumble,
 * modifier spawn pop-in, squash impact, and floating +N stack burst.
 */
function TetrahedronDie({
  slot,
  index,
  isBonusDie,
  isLocked,
  phase,
}: {
  slot: D4PoolSlot;
  index: number;
  isBonusDie: boolean;
  isLocked: boolean;
  phase: DicePoolPhase;
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  const isReady = phase === 'ready';
  const isRolling = phase === 'rolling';
  const val = slot.displayValue;
  const isPositiveLock = isLocked && val > 0;
  const isCritFace =
    isLocked && ((slot.kind === 'base' && val >= 4) || (slot.kind !== 'base' && val > 0));

  const tone =
    slot.kind === 'penalty'
      ? 'penalty'
      : isReady
        ? isBonusDie
          ? 'amber'
          : 'teal'
        : !isLocked
          ? isBonusDie
            ? 'amber'
            : 'teal'
          : val <= 0
            ? 'miss'
            : isCritFace
              ? 'amber'
              : 'teal';

  const animClass = isReady
    ? isBonusDie
      ? 'nagi-d8-bonus-spawn'
      : 'nagi-d8-idle-float'
    : !isLocked
      ? 'nagi-d8-roll-3d'
      : val > 0
        ? 'nagi-d8-impact-hit'
        : 'nagi-d8-impact-miss';

  const leftFacet =
    tone === 'amber'
      ? '#FFF7E6'
      : tone === 'penalty'
        ? '#FFF1F1'
        : tone === 'miss'
          ? '#F6F9FB'
          : '#ECFBFD';

  const rightFacet =
    tone === 'amber'
      ? '#FAD89C'
      : tone === 'penalty'
        ? '#F4C2C2'
        : tone === 'miss'
          ? '#E5ECF1'
          : '#8EDAE0';

  const bottomGradId = `d4-bot-${uid}`;
  const bottomStart =
    tone === 'amber'
      ? '#F2BA6D'
      : tone === 'penalty'
        ? '#E29898'
        : tone === 'miss'
          ? '#D4DEE6'
          : '#67C5C8';
  const bottomEnd =
    tone === 'amber'
      ? '#DF9651'
      : tone === 'penalty'
        ? '#C97070'
        : tone === 'miss'
          ? '#C2CED8'
          : '#4899AE';

  const numColor =
    tone === 'amber'
      ? '#6B360B'
      : tone === 'penalty'
        ? '#7D2828'
        : tone === 'miss'
          ? '#6E7F8D'
          : '#194957';

  const badge = getKindBadge(slot.kind);

  return (
    <div
      className="relative flex flex-col items-center justify-center w-14 select-none"
      style={{ perspective: '380px' }}
    >
      {/* Expanding Impact Ripple */}
      {isPositiveLock && (
        <span
          className="nagi-d8-ripple pointer-events-none absolute top-1.5 w-11 h-11 rounded-full border-2"
          style={{
            borderColor: tone === 'amber' ? '#DF9651' : '#4899AE',
            backgroundColor:
              tone === 'amber' ? 'rgba(245, 195, 126, 0.24)' : 'rgba(103, 197, 200, 0.22)',
          }}
        />
      )}

      {/* Floating +X Stack-Up Burst on Lock */}
      {isLocked && val !== 0 && (
        <span
          className="nagi-d4-stack-pop pointer-events-none absolute -top-2 z-20 px-1.5 py-0.5 rounded-full text-[10px] font-black border border-white shadow-sm tabular-nums"
          style={{
            backgroundColor: val > 0 ? (tone === 'amber' ? '#DF9651' : '#4899AE') : '#D16A6A',
            color: '#FFFFFF',
          }}
        >
          {val > 0 ? `+${val}` : val}
        </span>
      )}

      {/* 3-Facet D4 Tetrahedron SVG */}
      <div
        className={`relative z-10 w-13 h-13 flex items-center justify-center ${animClass}`}
        style={
          !isLocked && isRolling
            ? { animationDelay: `${index * 42}ms` }
            : isReady && !isBonusDie
              ? { animationDelay: `${index * 150}ms` }
              : undefined
        }
      >
        <svg
          viewBox="0 0 64 60"
          className="w-full h-full overflow-visible"
          style={{
            filter: isPositiveLock
              ? tone === 'amber'
                ? 'drop-shadow(0 6px 12px rgba(223, 150, 81, 0.44))'
                : 'drop-shadow(0 6px 12px rgba(72, 153, 174, 0.38))'
              : 'drop-shadow(0 5px 9px rgba(24, 42, 56, 0.18))',
          }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={bottomGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={bottomStart} />
              <stop offset="100%" stopColor={bottomEnd} />
            </linearGradient>
          </defs>

          {/* Outer White Die-Cut Contour */}
          <polygon
            points="32,4 60,53 4,53"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.5"
            strokeLinejoin="round"
          />

          {/* 3 Pyramid Facets meeting at internal apex (32, 35) */}
          <polygon points="32,5 32,35 5,52" fill={leftFacet} />
          <polygon points="32,5 59,52 32,35" fill={rightFacet} />
          <polygon points="5,52 32,35 59,52" fill={`url(#${bottomGradId})`} />

          {/* Crisp Internal Pyramid Ridge Hairlines */}
          <line x1="32" y1="5" x2="32" y2="35" stroke="rgba(255,255,255,0.9)" strokeWidth="1.25" />
          <line x1="5" y1="52" x2="32" y2="35" stroke="rgba(255,255,255,0.75)" strokeWidth="1.1" />
          <line x1="59" y1="52" x2="32" y2="35" stroke="rgba(255,255,255,0.65)" strokeWidth="1.1" />
        </svg>

        {/* Face Value Centered Near Pyramid Core */}
        <span
          className="absolute inset-0 pt-2.5 flex items-center justify-center text-[17px] font-black tabular-nums pointer-events-none"
          style={{
            color: numColor,
            textShadow: '0 1px 0 rgba(255,255,255,0.85)',
          }}
        >
          {isReady && slot.kind === 'bonus_half' ? '?' : val}
        </span>

        {/* Modifier Die Type Micro-Badge */}
        {badge && (
          <span
            className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full text-[8.5px] font-black border border-white shadow-sm leading-none"
            style={{
              backgroundColor: slot.kind === 'penalty' ? '#D16A6A' : '#DF9651',
              color: '#FFFFFF',
            }}
          >
            {badge}
          </span>
        )}
      </div>

      {/* Dynamic Ground Shadow */}
      <div
        className={`mt-1 h-1.5 w-8 rounded-full transition-all duration-200 ${
          !isLocked && isRolling ? 'nagi-d8-shadow-pulse' : ''
        }`}
        style={{
          backgroundColor: 'rgba(28, 48, 62, 0.22)',
          filter: 'blur(2px)',
          opacity: isLocked ? (val > 0 ? 0.25 : 0.14) : undefined,
        }}
      />
    </div>
  );
}

export function TetrahedronDicePool({
  slots,
  baseCount,
  visibleCount,
  lockedCount,
  phase,
  thresholds,
  maxScore,
  onDiceClick,
}: TetrahedronDicePoolProps): ReactElement {
  const shown = slots.slice(0, visibleCount);
  const clickable = phase === 'ready' || phase === 'done';

  // Live stacked score across locked dice
  const stackedScore = Math.max(
    0,
    slots.slice(0, phase === 'ready' ? 0 : lockedCount).reduce((sum, s) => sum + s.displayValue, 0)
  );
  const barMax = Math.max(maxScore, thresholds.excellent + 2, stackedScore);
  const fillPct = Math.min(100, (stackedScore / barMax) * 100);

  const passPct = (thresholds.pass / barMax) * 100;
  const goodPct = (thresholds.good / barMax) * 100;
  const excPct = (thresholds.excellent / barMax) * 100;

  const activeTier =
    phase === 'ready' || lockedCount === 0
      ? 'idle'
      : stackedScore >= thresholds.excellent
        ? 'excellent'
        : stackedScore >= thresholds.good
          ? 'good'
          : stackedScore >= thresholds.pass
            ? 'pass'
            : 'fail';

  const barGradient =
    activeTier === 'excellent'
      ? 'linear-gradient(90deg, #67C5C8 0%, #3EB489 50%, #DF9651 100%)'
      : activeTier === 'good'
        ? 'linear-gradient(90deg, #67C5C8 0%, #3EB489 100%)'
        : activeTier === 'pass'
          ? 'linear-gradient(90deg, #88D4DC 0%, #4899AE 100%)'
          : 'linear-gradient(90deg, #B9C7D2 0%, #8EA5B4 100%)';

  return (
    <div className="space-y-2.5">
      {/* Interactive D4 Tray */}
      <button
        type="button"
        onClick={clickable ? onDiceClick : undefined}
        disabled={!clickable}
        className={`w-full py-2.5 px-2 rounded-2xl border border-white/85 flex flex-wrap items-center justify-center gap-2 transition-transform ${
          clickable
            ? 'cursor-pointer hover:scale-[1.015] active:scale-[0.985]'
            : 'cursor-default'
        }`}
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.45)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.85)',
        }}
        aria-label={
          phase === 'ready'
            ? '點擊 D4 骰池擲出'
            : phase === 'done'
              ? '點擊繼續對話'
              : '擲骰堆疊結算中'
        }
      >
        {shown.map((slot, idx) => {
          const isLocked = phase !== 'ready' && idx < lockedCount;
          return (
            <TetrahedronDie
              key={idx}
              slot={slot}
              index={idx}
              isBonusDie={idx >= baseCount}
              isLocked={isLocked}
              phase={phase}
            />
          );
        })}
      </button>

      {/* Bottom Stacking Range Bar: Fail | Pass | Good | Excellent */}
      <div className="px-1 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-extrabold">
          <span
            className="px-1.5 py-0.5 rounded-full transition-transform duration-200"
            style={{
              backgroundColor: activeTier === 'fail' ? 'rgba(209, 106, 106, 0.16)' : 'transparent',
              color: activeTier === 'fail' ? '#B94A4A' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'fail' ? 'scale(1.06)' : 'scale(1)',
            }}
          >
            Fail
          </span>
          <span
            className="px-1.5 py-0.5 rounded-full transition-transform duration-200"
            style={{
              backgroundColor: activeTier === 'pass' ? 'rgba(72, 153, 174, 0.18)' : 'transparent',
              color: activeTier === 'pass' ? '#2F7487' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'pass' ? 'scale(1.08)' : 'scale(1)',
            }}
          >
            Pass {thresholds.pass}+
          </span>
          <span
            className="px-1.5 py-0.5 rounded-full transition-transform duration-200"
            style={{
              backgroundColor: activeTier === 'good' ? 'rgba(62, 180, 137, 0.18)' : 'transparent',
              color: activeTier === 'good' ? '#257B5A' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'good' ? 'scale(1.08)' : 'scale(1)',
            }}
          >
            Good {thresholds.good}+
          </span>
          <span
            className="px-1.5 py-0.5 rounded-full transition-transform duration-200"
            style={{
              backgroundColor:
                activeTier === 'excellent' ? 'rgba(223, 150, 81, 0.22)' : 'transparent',
              color: activeTier === 'excellent' ? '#9A5414' : 'var(--nagi-ink-soft)',
              transform: activeTier === 'excellent' ? 'scale(1.1)' : 'scale(1)',
            }}
          >
            Excellent {thresholds.excellent}+
          </span>
        </div>

        {/* Segmented Progress Track */}
        <div
          className="relative h-3.5 rounded-full overflow-hidden border border-white/95 shadow-inner"
          style={{ backgroundColor: 'rgba(226, 234, 240, 0.72)' }}
        >
          {/* Subtle Zone Tints Behind Track */}
          <div
            className="absolute inset-y-0 left-0"
            style={{ width: `${passPct}%`, backgroundColor: 'rgba(180, 194, 204, 0.22)' }}
          />
          <div
            className="absolute inset-y-0"
            style={{
              left: `${passPct}%`,
              width: `${goodPct - passPct}%`,
              backgroundColor: 'rgba(103, 197, 200, 0.16)',
            }}
          />
          <div
            className="absolute inset-y-0"
            style={{
              left: `${goodPct}%`,
              width: `${excPct - goodPct}%`,
              backgroundColor: 'rgba(62, 180, 137, 0.16)',
            }}
          />
          <div
            className="absolute inset-y-0 right-0"
            style={{ left: `${excPct}%`, backgroundColor: 'rgba(245, 195, 126, 0.22)' }}
          />

          {/* Animated Stacking Fill */}
          <div
            className="relative h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              width: `${fillPct}%`,
              background: barGradient,
              boxShadow: '0 0 10px rgba(72, 153, 174, 0.32)',
            }}
          />

          {/* Threshold Divider Ticks */}
          {[passPct, goodPct, excPct].map((pct, i) => (
            <div
              key={i}
              className="absolute inset-y-0 w-[1.5px] bg-white/90"
              style={{ left: `${pct}%` }}
            />
          ))}
        </div>

        {/* Live Stacked Score Readout */}
        <div className="flex items-center justify-end gap-1.5 text-[11px] font-extrabold tabular-nums">
          <span style={{ color: 'var(--nagi-ink-soft)' }}>累計點數</span>
          <span
            className="px-2 py-0.5 rounded-full border border-white shadow-sm"
            style={{
              backgroundColor:
                activeTier === 'excellent'
                  ? '#DF9651'
                  : activeTier === 'good'
                    ? '#3EB489'
                    : activeTier === 'pass'
                      ? '#4899AE'
                      : 'rgba(255,255,255,0.88)',
              color:
                activeTier === 'idle' || activeTier === 'fail' ? 'var(--nagi-ink)' : '#FFFFFF',
            }}
          >
            {stackedScore}
          </span>
        </div>
      </div>
    </div>
  );
}
