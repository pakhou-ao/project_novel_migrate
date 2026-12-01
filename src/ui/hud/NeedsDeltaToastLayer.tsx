import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { GameState } from '../../core/types.ts';

interface DeltaChipSpec {
  key: string;
  label: string;
  deltaText: string;
  positive: boolean;
}

/**
 * Floating Cash Economy Delta Feedback Layer:
 * - Physiological needs adding is now rendered directly in real-time on `MoodBuffBar`'s 4 circles.
 * - Keeps crisp ¥ cash changes near top-right below `TopBrightHud`.
 */
export function NeedsDeltaToastLayer({ state }: { state: GameState }): ReactElement | null {
  const prevCashRef = useRef<number>(state.economy.cash);
  const [chips, setChips] = useState<DeltaChipSpec[]>([]);
  const seqRef = useRef<number>(0);

  useEffect(() => {
    const prevCash = prevCashRef.current;
    prevCashRef.current = state.economy.cash;
    const cashDiff = Math.round(state.economy.cash - prevCash);
    if (cashDiff === 0) return undefined;

    seqRef.current += 1;
    setChips([
      {
        key: `${seqRef.current}_cash`,
        label: '¥',
        deltaText: cashDiff > 0 ? `+${cashDiff.toLocaleString('en-US')}` : cashDiff.toLocaleString('en-US'),
        positive: cashDiff > 0,
      },
    ]);
    const tid = window.setTimeout(() => setChips([]), 1700);
    return () => window.clearTimeout(tid);
  }, [state.economy.cash]);

  if (chips.length === 0) return null;

  return (
    <div className="absolute top-[52px] right-3 z-50 flex items-center justify-end gap-1.5 pointer-events-none">
      {chips.map((c, idx) => (
        <div
          key={c.key}
          style={{
            animationDelay: `${idx * 55}ms`,
            backgroundColor: c.positive ? 'rgba(240, 250, 246, 0.96)' : 'rgba(254, 244, 245, 0.96)',
            borderColor: c.positive ? 'rgba(74, 147, 121, 0.36)' : 'rgba(208, 92, 102, 0.36)',
            color: c.positive ? '#2B6E56' : '#B54552',
            backdropFilter: 'blur(12px)',
          }}
          className="nagi-delta-float px-2.5 py-1 rounded-full border shadow-md flex items-center gap-1 text-[11px] font-bold whitespace-nowrap"
        >
          <span>{c.label}</span>
          <span className="tabular-nums">{c.deltaText}</span>
        </div>
      ))}
    </div>
  );
}
