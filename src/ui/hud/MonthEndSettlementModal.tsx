import { useId, type ReactElement } from 'react';
import {
  ALPHA_FEEDBACK_FORM_URL,
  buildPlaytestSummaryCode,
} from '../../core/playtestSummaryCode.ts';
import type { GameState } from '../../core/types.ts';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

function SettlementSealSvg({ passed }: { passed: boolean }): ReactElement {
  const uid = useId().replace(/:/g, '');
  const gradId = `settle_seal_${uid}`;
  const from = passed ? '#6CCBB0' : '#EAB875';
  const to = passed ? '#449A7E' : '#C68443';

  return (
    <svg width="34" height="34" viewBox="0 0 64 64" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={gradId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="52" height="52" rx="15" fill={`url(#${gradId})`} />
      <rect x="14" y="14" width="36" height="36" rx="9" fill="#FFFFFF" fillOpacity="0.92" />
      <path d="M22 24h20M22 31h14" stroke={to} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="40" cy="40" r="6" fill={from} />
      <path d="M37.5 40l1.8 1.8 3.4-3.6" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Bright-Glass Month-End Settlement Modal (`[d7_core]`):
 * Displays 4/30 assessment KPIs, desensitized Playtest Summary Code copy, and feedback link.
 */
export function MonthEndSettlementModal({
  state,
  open,
  onClose,
  onPushToast,
}: {
  state: GameState;
  open: boolean;
  onClose: () => void;
  onPushToast: (msg: string) => void;
}): ReactElement | null {
  if (!open) return null;

  const summaryCode = buildPlaytestSummaryCode(state);
  const passed = state.economy.missedAssessmentsCount === 0;
  const kpis: ReadonlyArray<{ label: string; value: string; accent?: string }> = [
    { label: '持有現金', value: `¥${state.economy.cash.toLocaleString('en-US')}` },
    { label: '剩餘債務', value: `¥${Math.round(state.economy.remainingDebt / 10000)}萬` },
    { label: '店鋪星級', value: `${state.salon.starRating}★` },
    { label: '完成接待', value: `${state.metrics.bookedSessionsCompleted} 次` },
    { label: '外場班次', value: `${state.metrics.careerShiftsCompleted} 班` },
    {
      label: '結算考核',
      value: state.economy.assessmentsCompleted === 0 ? '進行中' : passed ? '通過' : '待補強',
      accent: passed ? 'var(--nagi-positive)' : 'var(--nagi-warm)',
    },
  ];

  const handleCopyCode = () => {
    try {
      void navigator.clipboard?.writeText(summaryCode);
    } catch {
      // Ignore clipboard permission restrictions
    }
    onPushToast('已複製測試摘要碼');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="月底帳務結算"
      data-month-end-modal="true"
      onClick={onClose}
      className="absolute inset-0 z-50 p-3 flex items-center justify-center"
      style={{
        backgroundColor: 'rgba(226, 236, 241, 0.62)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="nagi-polaroid-morph w-full max-w-[356px] rounded-[26px] border p-4 space-y-3.5 shadow-2xl"
        style={{
          background: 'linear-gradient(165deg, rgba(255,255,255,0.97) 0%, rgba(244,249,251,0.95) 100%)',
          borderColor: 'rgba(255, 255, 255, 0.98)',
          boxShadow: '0 22px 48px rgba(43, 58, 66, 0.16), 0 0 0 1px rgba(69, 104, 114, 0.12)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <SettlementSealSvg passed={passed} />
            <div className="min-w-0">
              <h2 className="text-[16px] font-extrabold m-0 truncate" style={{ color: 'var(--nagi-ink)' }}>
                月底帳務結算
              </h2>
              <div className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                {state.clock.dateKey} · 第 {state.clock.dayNumber} 日
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-900/6 cursor-pointer shrink-0"
            style={{ color: 'var(--nagi-ink-muted)' }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {kpis.map((item) => (
            <div
              key={item.label}
              className="rounded-2xl px-2.5 py-2 border border-white/95"
              style={{ backgroundColor: 'rgba(244, 248, 250, 0.9)' }}
            >
              <div className="text-[10px] font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
                {item.label}
              </div>
              <div
                className="mt-0.5 text-[13px] font-extrabold tabular-nums truncate"
                style={{ color: item.accent ?? 'var(--nagi-ink)' }}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>

        <div
          className="rounded-2xl p-3 border space-y-2"
          style={{
            backgroundColor: 'rgba(255, 253, 249, 0.92)',
            borderColor: 'rgba(69, 104, 114, 0.14)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
              脫敏測試摘要碼
            </span>
            <span className="text-[10px] font-semibold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
              Alpha v1
            </span>
          </div>

          <div
            data-playtest-code={summaryCode}
            className="px-2.5 py-2 rounded-xl font-mono text-[10.5px] font-bold tracking-tight break-all border border-white"
            style={{
              backgroundColor: 'rgba(235, 242, 246, 0.78)',
              color: 'var(--nagi-ink)',
            }}
          >
            {summaryCode}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              data-copy-playtest-code="true"
              onClick={handleCopyCode}
              className="py-2 rounded-xl text-[12px] font-bold text-white cursor-pointer transition active:scale-95 shadow-xs"
              style={{ backgroundColor: 'var(--nagi-accent)' }}
            >
              複製碼
            </button>
            <a
              href={ALPHA_FEEDBACK_FORM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2 rounded-xl text-[12px] font-bold text-center border transition active:scale-95 no-underline"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.95)',
                borderColor: 'rgba(69, 104, 114, 0.18)',
                color: 'var(--nagi-ink)',
              }}
            >
              回饋表
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
