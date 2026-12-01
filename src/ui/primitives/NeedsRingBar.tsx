import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ProtagonistNeedsState } from '../../core/types.ts';
import { GlassPanel } from './GlassPrimitives.tsx';
import { CloseIcon, NeedGlyphSvg } from './VectorIcons.tsx';

interface NeedRingSpec {
  id: 'energy' | 'satiety' | 'hygiene' | 'tension';
  label: string;
  value: number;
  cssVar: string;
  alert: boolean;
  stateTag: string;
  hintText: string;
}

function formatAlarmHHMM(minOfDay: number): string {
  const hh = String(Math.floor(minOfDay / 60)).padStart(2, '0');
  const mm = String(minOfDay % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function describeNeed(id: NeedRingSpec['id'], value: number): { stateTag: string; hintText: string } {
  switch (id) {
    case 'energy':
      if (value <= 25) return { stateTag: '疲憊', hintText: '需回房休息' };
      if (value <= 55) return { stateTag: '微倦', hintText: '可短暫小憩' };
      return { stateTag: '充沛', hintText: '活動力佳' };
    case 'satiety':
      if (value <= 25) return { stateTag: '飢餓', hintText: '建議進食補充' };
      if (value <= 55) return { stateTag: '微餓', hintText: '可備點心茶飲' };
      return { stateTag: '舒適', hintText: '能量穩定' };
    case 'hygiene':
      if (value <= 35) return { stateTag: '需清潔', hintText: '≤35 接待受限' };
      if (value <= 65) return { stateTag: '普通', hintText: '可至錢湯整潔' };
      return { stateTag: '清爽', hintText: '儀容整潔' };
    case 'tension':
      if (value >= 75) return { stateTag: '躁動高', hintText: '≥75 容易分心' };
      if (value >= 45) return { stateTag: '微緊繃', hintText: '適合散步調適' };
      return { stateTag: '平穩', hintText: '專注冷靜' };
  }
}

function SingleMiniRing({
  spec,
  iconSet,
  darkSurface = false,
}: {
  spec: NeedRingSpec;
  iconSet: 'set_a' | 'set_b';
  darkSurface?: boolean;
}): ReactElement {
  const prevValRef = useRef<number>(spec.value);
  const [snapAnim, setSnapAnim] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const diff = spec.value - prevValRef.current;
    prevValRef.current = spec.value;
    if (Math.abs(diff) >= 2) {
      const dir = spec.id === 'tension' ? (diff < 0 ? 'up' : 'down') : diff > 0 ? 'up' : 'down';
      setSnapAnim(dir);
      const tid = window.setTimeout(() => setSnapAnim(null), 450);
      return () => window.clearTimeout(tid);
    }
    return undefined;
  }, [spec.id, spec.value]);

  const r = 8.5;
  const circ = 2 * Math.PI * r;
  const deadzone = 1e-4;
  const minBound = 0;
  const maxBound = 100;
  const clampedVal = minBound >= maxBound - deadzone ? minBound : Math.max(minBound, Math.min(maxBound, spec.value));
  const pct = clampedVal / 100;
  const dashOffset = circ * (1 - pct);

  return (
    <div
      className={`relative ${darkSurface ? 'w-[22px] h-[22px]' : 'w-[20px] h-[20px]'} flex items-center justify-center rounded-full ${
        snapAnim ? 'nagi-need-snap' : ''
      } ${spec.alert ? 'ring-2 ring-rose-400/75 animate-pulse' : ''}`}
      style={
        snapAnim
          ? { boxShadow: `0 0 0 3px ${snapAnim === 'up' ? 'rgba(34,176,125,0.42)' : 'rgba(235,87,105,0.42)'}` }
          : undefined
      }
      title={spec.label}
      aria-label={spec.label}
    >
      <svg
        width={darkSurface ? '22' : '20'}
        height={darkSurface ? '22' : '20'}
        viewBox="0 0 22 22"
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="11"
          cy="11"
          r={r}
          fill="none"
          stroke={darkSurface ? 'rgba(255,255,255,0.22)' : 'rgba(24,34,50,0.11)'}
          strokeWidth="2.1"
        />
        <circle
          cx="11"
          cy="11"
          r={r}
          fill="none"
          stroke={spec.cssVar}
          strokeWidth="2.3"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
        style={{ color: spec.cssVar }}
      >
        <NeedGlyphSvg id={spec.id} iconSet={iconSet} size={10} />
      </span>
    </div>
  );
}

/**
 * Pure SVG 4-ring physiology meter (`energy / satiety / hygiene / tension`).
 * Fixed `h-9` (`36px`) capsule height matching left/right TopBrightHud capsules (`Rule 16`).
 */
export function NeedsRingBar({
  needs,
  iconSet = 'set_a',
  placement = 'top',
  onOpenHealthApp,
}: {
  needs: ProtagonistNeedsState;
  iconSet?: 'set_a' | 'set_b';
  placement?: 'top' | 'bottom-right';
  onOpenHealthApp?: () => void;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const isBottomRight = placement === 'bottom-right';

  const specs: NeedRingSpec[] = [
    {
      id: 'energy',
      label: '體力',
      value: needs.energy,
      cssVar: 'var(--nagi-need-energy)',
      alert: needs.energy <= 25,
      ...describeNeed('energy', needs.energy),
    },
    {
      id: 'satiety',
      label: '飽足',
      value: needs.satiety,
      cssVar: 'var(--nagi-need-satiety)',
      alert: needs.satiety <= 25,
      ...describeNeed('satiety', needs.satiety),
    },
    {
      id: 'hygiene',
      label: '整潔',
      value: needs.hygiene,
      cssVar: 'var(--nagi-need-hygiene)',
      alert: needs.hygiene <= 35,
      ...describeNeed('hygiene', needs.hygiene),
    },
    {
      id: 'tension',
      label: '躁動',
      value: needs.tension,
      cssVar: 'var(--nagi-need-tension)',
      alert: needs.tension >= 75,
      ...describeNeed('tension', needs.tension),
    },
  ];

  const hasAlert = specs.some((s) => s.alert);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={
          isBottomRight
            ? 'h-9 px-2.5 flex items-center gap-1.5 rounded-[12px] cursor-pointer transition active:scale-95 shrink-0 border shadow-md'
            : 'h-8 px-1.5 flex items-center gap-0.5 rounded-full cursor-pointer transition active:scale-95 shrink-0'
        }
        style={
          isBottomRight
            ? {
                backgroundColor: 'rgba(255, 253, 249, 0.78)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                borderColor: 'rgba(255, 255, 255, 0.92)',
              }
            : {
                backgroundColor: 'var(--nagi-glass-bg)',
                backdropFilter: 'blur(var(--nagi-glass-blur))',
                WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
                border: '1px solid var(--nagi-glass-border)',
                boxShadow: 'var(--nagi-glass-shadow)',
              }
        }
        aria-label="身體狀態"
      >
        {specs.map((s) => (
          <SingleMiniRing key={s.id} spec={s} iconSet={iconSet} darkSurface={false} />
        ))}
      </button>

      {expanded && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setExpanded(false)}
            aria-hidden="true"
          />
          <GlassPanel
            strong
            className={`nagi-pop-in absolute z-50 w-64 rounded-2xl p-3.5 space-y-2.5 shadow-xl ${
              isBottomRight ? 'bottom-11 right-0' : 'left-1/2 -translate-x-1/2 top-11'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-900/8">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                  身體狀態
                </span>
                {hasAlert && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={{
                      backgroundColor: 'rgba(208, 92, 102, 0.14)',
                      color: 'var(--nagi-alert)',
                    }}
                  >
                    需休養
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                  🌅 {formatAlarmHHMM(needs.alarmMinuteOfDay)}
                </span>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="關閉"
                  className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-slate-900/6 cursor-pointer"
                  style={{ color: 'var(--nagi-ink-muted)' }}
                >
                  <CloseIcon size={13} />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {specs.map((s) => (
                <div key={s.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-4 h-4 flex items-center justify-center shrink-0" style={{ color: s.cssVar }}>
                        <NeedGlyphSvg id={s.id} iconSet={iconSet} size={13} />
                      </span>
                      <span className="font-medium" style={{ color: 'var(--nagi-ink-secondary)' }}>
                        {s.label}
                      </span>
                      {s.alert && (
                        <span
                          className="px-1.5 py-0.2 rounded text-[10px] font-bold"
                          style={{
                            backgroundColor: 'rgba(208, 92, 102, 0.12)',
                            color: 'var(--nagi-alert)',
                          }}
                        >
                          {s.stateTag}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold tabular-nums shrink-0" style={{ color: 'var(--nagi-ink-muted)' }}>
                      {Math.round(s.value)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-900/8 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${(() => {
                          const deadzone = 1e-4;
                          const minBound = 3;
                          const maxBound = 100;
                          return minBound >= maxBound - deadzone ? minBound : Math.max(minBound, Math.min(maxBound, s.value));
                        })()}%`,
                        backgroundColor: s.cssVar,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {(needs.activeMoodlets.length > 0 || onOpenHealthApp) && (
              <div className="pt-2 border-t border-slate-900/8 flex items-center justify-between gap-2">
                {needs.activeMoodlets.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {needs.activeMoodlets.map((m) => (
                      <span
                        key={m.id}
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ backgroundColor: 'var(--nagi-card-gold)', color: '#7D5524' }}
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span />
                )}

                {onOpenHealthApp && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded(false);
                      onOpenHealthApp();
                    }}
                    className="text-[11px] font-bold shrink-0 cursor-pointer hover:underline"
                    style={{ color: 'var(--nagi-accent)' }}
                  >
                    詳細健康 →
                  </button>
                )}
              </div>
            )}
          </GlassPanel>
        </>
      )}
    </div>
  );
}
