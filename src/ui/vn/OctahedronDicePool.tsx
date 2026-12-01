import { useId, type ReactElement } from 'react';

export type DicePoolPhase = 'ready' | 'rolling' | 'done';

export interface OctahedronDicePoolProps {
  /** Face values to render (8 or '?' placeholder in ready state, cycling 1..8 while rolling, real faces when locked). */
  faces: Array<number | string>;
  /** Threshold face needed for a hit (e.g. 7 on D8). */
  thresholdFace: number;
  /** Number of base dice before moodlet/stat modifier. */
  baseCount: number;
  /** Number of dice currently visible (ramps from baseCount -> faces.length during modifier intro). */
  visibleCount: number;
  /** How many dice from index 0..lockedCount-1 have locked into their final face. */
  lockedCount: number;
  /** Current stage of the dice pool interaction. */
  phase: DicePoolPhase;
  /** Clicking the dice pool triggers roll (in 'ready') or confirm/continue (in 'done'). */
  onDiceClick?: () => void;
}

/**
 * Faceted Bright-Glass D8 octahedron die with 3D perspective tumble,
 * modifier spawn pop-in, squash-and-stretch impact, and hit ripple burst.
 */
function OctahedronDie({
  value,
  index,
  isBonusDie,
  isLocked,
  isHit,
  phase,
}: {
  value: number | string;
  index: number;
  isBonusDie: boolean;
  isLocked: boolean;
  isHit: boolean;
  phase: DicePoolPhase;
}): ReactElement {
  const uid = useId().replace(/:/g, '');
  const numericVal = typeof value === 'number' ? value : 0;
  const isMax = isLocked && isHit && numericVal >= 8;
  const isRolling = phase === 'rolling';
  const isReady = phase === 'ready';

  const tone = isReady
    ? isBonusDie
      ? 'bonus-ready'
      : 'ready'
    : !isLocked
      ? 'rolling'
      : isMax
        ? 'crit'
        : isHit
          ? 'hit'
          : 'miss';

  const animClass = isReady
    ? isBonusDie
      ? 'nagi-d8-bonus-spawn'
      : 'nagi-d8-idle-float'
    : !isLocked
      ? 'nagi-d8-roll-3d'
      : isHit
        ? 'nagi-d8-impact-hit'
        : 'nagi-d8-impact-miss';

  const topLeftFill =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#FFF7E6'
      : tone === 'hit'
        ? '#ECFBFD'
        : tone === 'rolling' || tone === 'ready'
          ? '#FFFFFF'
          : '#F9FBFD';

  const topRightFill =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#FAD89C'
      : tone === 'hit'
        ? '#9EE2E6'
        : tone === 'rolling' || tone === 'ready'
          ? '#DDF2F5'
          : '#E8EEF2';

  const bottomLeftFill =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#F2BA6D'
      : tone === 'hit'
        ? '#67C5C8'
        : tone === 'rolling' || tone === 'ready'
          ? '#CBE8ED'
          : '#DCE4EA';

  const bottomRightFill =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#DF9651'
      : tone === 'hit'
        ? '#4899AE'
        : tone === 'rolling' || tone === 'ready'
          ? '#B2DBE3'
          : '#CDD7DF';

  const centerGradId = `d8-core-${uid}`;
  const centerStart =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#FFE7BC'
      : tone === 'hit'
        ? '#BEEFF2'
        : tone === 'rolling' || tone === 'ready'
          ? '#F6FCFD'
          : '#F1F5F8';
  const centerEnd =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#EAA45B'
      : tone === 'hit'
        ? '#53ABC0'
        : tone === 'rolling' || tone === 'ready'
          ? '#D6EEF2'
          : '#DCE5EC';

  const numColor =
    tone === 'crit' || tone === 'bonus-ready'
      ? '#6B360B'
      : tone === 'hit'
        ? '#FFFFFF'
        : tone === 'rolling' || tone === 'ready'
          ? '#2F7487'
          : '#6E7F8D';

  const rippleBorderColor = tone === 'crit' ? '#DF9651' : '#4899AE';

  return (
    <div
      className="relative flex flex-col items-center justify-center w-14 select-none"
      style={{ perspective: '380px' }}
    >
      {/* Expanding Hit Ripple Ring */}
      {isLocked && isHit && (
        <span
          className="nagi-d8-ripple pointer-events-none absolute top-1 w-12 h-12 rounded-full border-2"
          style={{
            borderColor: rippleBorderColor,
            backgroundColor:
              tone === 'crit' ? 'rgba(245, 195, 126, 0.24)' : 'rgba(103, 197, 200, 0.22)',
          }}
        />
      )}

      {/* Faceted SVG Octahedron */}
      <div
        className={`relative z-10 w-13 h-15 flex items-center justify-center ${animClass}`}
        style={
          !isLocked && isRolling
            ? { animationDelay: `${index * 45}ms` }
            : isReady && !isBonusDie
              ? { animationDelay: `${index * 160}ms` }
              : undefined
        }
      >
        <svg
          viewBox="0 0 64 74"
          className="w-full h-full overflow-visible"
          style={{
            filter:
              isLocked && isHit
                ? tone === 'crit'
                  ? 'drop-shadow(0 6px 14px rgba(223, 150, 81, 0.45))'
                  : 'drop-shadow(0 6px 14px rgba(72, 153, 174, 0.38))'
                : isReady && isBonusDie
                  ? 'drop-shadow(0 5px 12px rgba(223, 150, 81, 0.36))'
                  : 'drop-shadow(0 5px 10px rgba(24, 42, 56, 0.18))',
          }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={centerGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={centerStart} />
              <stop offset="100%" stopColor={centerEnd} />
            </linearGradient>
          </defs>

          {/* Outer White Die-Cut Contour */}
          <polygon
            points="32,3 60,37 32,71 4,37"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.5"
            strokeLinejoin="round"
          />

          {/* 4 Outer Triangular Facets */}
          <polygon points="32,4 32,16 14,37 5,37" fill={topLeftFill} />
          <polygon points="32,4 59,37 50,37 32,16" fill={topRightFill} />
          <polygon points="5,37 14,37 32,58 32,70" fill={bottomLeftFill} />
          <polygon points="59,37 32,70 32,58 50,37" fill={bottomRightFill} />

          {/* Center Kite Face */}
          <polygon
            points="32,15 51,37 32,59 13,37"
            fill={`url(#${centerGradId})`}
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />

          {/* Crisp Internal Facet Hairlines */}
          <line x1="32" y1="4" x2="32" y2="15" stroke="rgba(255,255,255,0.85)" strokeWidth="1" />
          <line x1="5" y1="37" x2="13" y2="37" stroke="rgba(255,255,255,0.7)" strokeWidth="1" />
          <line x1="59" y1="37" x2="51" y2="37" stroke="rgba(255,255,255,0.52)" strokeWidth="1" />
          <line x1="32" y1="59" x2="32" y2="70" stroke="rgba(255,255,255,0.48)" strokeWidth="1" />
        </svg>

        {/* Tabular Face Value */}
        <span
          className="absolute inset-0 flex items-center justify-center text-[18px] font-black tabular-nums tracking-tight pointer-events-none"
          style={{
            color: numColor,
            textShadow:
              tone === 'hit'
                ? '0 1px 2px rgba(24, 68, 82, 0.35)'
                : '0 1px 0 rgba(255,255,255,0.75)',
          }}
        >
          {value}
        </span>

        {/* Small "+1" Modifier Tag on Newly Spawned Bonus Dice Before Rolling */}
        {isReady && isBonusDie && (
          <span
            className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full text-[9px] font-black border border-white shadow-sm"
            style={{
              backgroundColor: '#DF9651',
              color: '#FFFFFF',
            }}
          >
            +1
          </span>
        )}
      </div>

      {/* Dynamic Ground Shadow (blur isolated on child so transform never shares filter) */}
      <div
        className={`mt-1 h-1.5 w-8 transition-all duration-200 ${
          !isLocked && isRolling ? 'nagi-d8-shadow-pulse' : ''
        }`}
        style={{
          opacity: isLocked ? (isHit ? 0.26 : 0.14) : undefined,
          transform: isLocked ? (isHit ? 'scaleX(1.08)' : 'scaleX(0.86)') : undefined,
        }}
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            backgroundColor: 'rgba(28, 48, 62, 0.22)',
            filter: 'blur(2px)',
          }}
        />
      </div>
    </div>
  );
}

export function OctahedronDicePool({
  faces,
  thresholdFace,
  baseCount,
  visibleCount,
  lockedCount,
  phase,
  onDiceClick,
}: OctahedronDicePoolProps): ReactElement {
  const shown = faces.slice(0, visibleCount);
  const clickable = phase === 'ready' || phase === 'done';

  return (
    <button
      type="button"
      onClick={clickable ? onDiceClick : undefined}
      disabled={!clickable}
      className={`w-full py-2.5 px-2 rounded-2xl border border-white/80 flex flex-wrap items-center justify-center gap-2 transition-transform ${
        clickable
          ? 'cursor-pointer hover:scale-[1.015] active:scale-[0.985]'
          : 'cursor-default'
      }`}
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.42)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.85)',
      }}
      aria-label={
        phase === 'ready'
          ? '點擊骰子進行檢定'
          : phase === 'done'
            ? '點擊繼續對話'
            : '擲骰檢定中'
      }
    >
      {shown.map((val, idx) => {
        const isLocked = phase !== 'ready' && idx < lockedCount;
        const isHit = isLocked && typeof val === 'number' && val >= thresholdFace;
        return (
          <OctahedronDie
            key={idx}
            value={val}
            index={idx}
            isBonusDie={idx >= baseCount}
            isLocked={isLocked}
            isHit={isHit}
            phase={phase}
          />
        );
      })}
    </button>
  );
}
