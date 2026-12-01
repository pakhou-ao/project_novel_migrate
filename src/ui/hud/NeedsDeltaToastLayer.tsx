import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { EventLogEntry, GameState } from '../../core/types.ts';
import { playCashGainSfx, playCashSpendSfx } from '../audio/rewardSfx.ts';

interface DeltaChipSpec {
  key: string;
  label: string;
  deltaText: string;
  positive: boolean;
}

function findMatchingPayoutBreakdown(
  eventLog: readonly EventLogEntry[],
  worldMinutes: number
): EventLogEntry['payoutBreakdown'] | undefined {
  for (let i = eventLog.length - 1; i >= Math.max(0, eventLog.length - 5); i -= 1) {
    const entry = eventLog[i];
    if (entry?.payoutBreakdown && Math.abs(entry.worldMinutes - worldMinutes) <= 15) {
      return entry.payoutBreakdown;
    }
  }
  return undefined;
}

/**
 * Floating Cash Economy Delta Feedback Layer:
 * - Physiological needs adding is rendered directly in real-time on `MoodBuffBar`'s orbs.
 * - Shows crisp ¥ cash changes (with itemized `鐘點` / `甜蜜帶` / `懸賞・小費` chips on session/gig payout)
 *   and triggers WebAudio reward/spend SFX.
 */
export function NeedsDeltaToastLayer({
  state,
  hasScheduleSubrow = false,
}: {
  state: GameState;
  hasScheduleSubrow?: boolean;
}): ReactElement | null {
  const prevCashRef = useRef<number>(state.economy.cash);
  const [chips, setChips] = useState<DeltaChipSpec[]>([]);
  const seqRef = useRef<number>(0);

  useEffect(() => {
    const prevCash = prevCashRef.current;
    prevCashRef.current = state.economy.cash;
    const cashDiff = Math.round(state.economy.cash - prevCash);
    if (cashDiff === 0) return undefined;

    seqRef.current += 1;
    const seq = seqRef.current;

    if (cashDiff > 0) {
      playCashGainSfx();
      const breakdown = findMatchingPayoutBreakdown(state.eventLog, state.worldMinutes);
      if (breakdown) {
        const nextChips: DeltaChipSpec[] = [];
        if (breakdown.basePay > 0) {
          nextChips.push({
            key: `${seq}_base`,
            label: '鐘點',
            deltaText: `+¥${breakdown.basePay.toLocaleString('en-US')}`,
            positive: true,
          });
        }
        if (breakdown.sweetBandBonus > 0) {
          nextChips.push({
            key: `${seq}_sweet`,
            label: '甜蜜帶',
            deltaText: `+¥${breakdown.sweetBandBonus.toLocaleString('en-US')}`,
            positive: true,
          });
        }
        const extraAndTip = breakdown.extraBonus + breakdown.tipBonus;
        if (extraAndTip > 0) {
          nextChips.push({
            key: `${seq}_tip`,
            label: '懸賞・小費',
            deltaText: `+¥${extraAndTip.toLocaleString('en-US')}`,
            positive: true,
          });
        }
        if (nextChips.length > 0) {
          setChips(nextChips);
          const tid = window.setTimeout(() => setChips([]), 2200);
          return () => window.clearTimeout(tid);
        }
      }
    } else {
      playCashSpendSfx();
    }

    setChips([
      {
        key: `${seq}_cash`,
        label: '¥',
        deltaText: cashDiff > 0 ? `+${cashDiff.toLocaleString('en-US')}` : cashDiff.toLocaleString('en-US'),
        positive: cashDiff > 0,
      },
    ]);
    const tid = window.setTimeout(() => setChips([]), 1700);
    return () => window.clearTimeout(tid);
  }, [state.economy.cash, state.eventLog, state.worldMinutes]);

  if (chips.length === 0) return null;

  return (
    <div
      className={`absolute ${
        hasScheduleSubrow ? 'top-[86px]' : 'top-[52px]'
      } right-3 z-50 flex flex-wrap items-center justify-end gap-1.5 pointer-events-none max-w-[340px]`}
    >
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
