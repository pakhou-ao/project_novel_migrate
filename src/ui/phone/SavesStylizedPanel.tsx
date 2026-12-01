import { useState, type ReactElement } from 'react';
import {
  deleteSaveSlot,
  listSaveSlots,
  loadFromSlot,
  saveToSlot,
  serializeSaveEnvelope,
  type SaveSlotId,
  type SaveSlotSummary,
} from '../../core/saveManager.ts';
import type { GameState, RegistryBundle } from '../../core/types.ts';
import { getConciseVenueAlias } from '../assets/assetResolver.ts';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

const SLOT_THEMES: Readonly<
  Record<
    SaveSlotId,
    {
      bgFrom: string;
      bgTo: string;
      accent: string;
      accentTo: string;
      ink: string;
      strip: string;
    }
  >
> = {
  auto: {
    bgFrom: '#E7F5FA',
    bgTo: '#F9FDFF',
    accent: '#6BC4E2',
    accentTo: '#479BB8',
    ink: '#296E86',
    strip: '#B8E5F2',
  },
  slot_1: {
    bgFrom: '#E9F8F1',
    bgTo: '#FAFEFC',
    accent: '#6CD0B0',
    accentTo: '#45A989',
    ink: '#29795F',
    strip: '#BCECD9',
  },
  slot_2: {
    bgFrom: '#FFF3E4',
    bgTo: '#FFFDF8',
    accent: '#F2B272',
    accentTo: '#D98E48',
    ink: '#985E24',
    strip: '#FAD8B2',
  },
  slot_3: {
    bgFrom: '#F1EFFC',
    bgTo: '#FCF9FF',
    accent: '#A996E6',
    accentTo: '#816EC4',
    ink: '#5B499B',
    strip: '#D6CBF7',
  },
};

function PastelMemoryCardArt({
  slotId,
  hasData,
}: {
  slotId: SaveSlotId;
  hasData: boolean;
}): ReactElement {
  const theme = SLOT_THEMES[slotId];
  return (
    <svg
      viewBox="0 0 320 104"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
    >
      <defs>
        <linearGradient id={`save-card-grad-${slotId}`} x1="0" y1="0" x2="320" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={theme.bgFrom} />
          <stop offset="100%" stopColor={theme.bgTo} />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="320" height="104" fill={`url(#save-card-grad-${slotId})`} />
      <circle cx="278" cy="22" r="36" fill={theme.strip} fillOpacity={hasData ? 0.38 : 0.24} />
      <circle cx="242" cy="84" r="24" fill="#FFFFFF" fillOpacity="0.62" />
      <rect x="0" y="0" width="8" height="104" fill={theme.accent} fillOpacity={hasData ? 0.88 : 0.38} />
      {hasData && (
        <path
          d="M210 18h28M218 28h20"
          stroke={theme.accent}
          strokeOpacity="0.32"
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

/**
 * Pastel Crafted-Ticket Save/Load Phone App (`存檔`).
 * Zero dark placeholder photos: renders 4 crisp pastel geometric memory cards (`auto` + `slot_1..3`).
 */
export function SavesStylizedPanel({
  state,
  registries,
  onLoadState,
  onPushToast,
}: {
  state: GameState;
  registries: RegistryBundle;
  onLoadState?: (nextState: GameState) => void;
  onPushToast?: (msg: string) => void;
}): ReactElement {
  const [slots, setSlots] = useState<SaveSlotSummary[]>(() => listSaveSlots());

  const refresh = () => setSlots(listSaveSlots());

  const resolveVenueLabel = (vid?: string): string => {
    if (!vid) return '';
    const v = registries.venues.venues.find((x) => x.id === vid);
    return getConciseVenueAlias(vid, v?.name ?? vid);
  };

  return (
    <div className="h-full overflow-y-auto nagi-scroll px-3.5 pt-1 pb-5 space-y-2.5">
      {/* Compact Header Row */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
          {state.clock.dateKey} {state.clock.timeHHMM}
        </span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(serializeSaveEnvelope(state));
            onPushToast?.('已複製存檔 JSON');
          }}
          className="px-2.5 py-1 rounded-full text-[11px] font-bold border border-white cursor-pointer transition hover:scale-[1.03] active:scale-95"
          style={{
            backgroundColor: 'rgba(255, 253, 249, 0.92)',
            color: 'var(--nagi-accent)',
            boxShadow: '0 2px 8px rgba(43, 58, 66, 0.08)',
          }}
        >
          匯出
        </button>
      </div>

      {/* 4 Clean Pastel Memory Cards */}
      <div className="space-y-2.5">
        {slots.map((slot) => {
          const isAuto = slot.slotId === 'auto';
          const shortLabel = isAuto ? '自動' : slot.label;
          const theme = SLOT_THEMES[slot.slotId];

          if (slot.empty) {
            return (
              <div
                key={slot.slotId}
                className="relative h-[86px] rounded-[20px] overflow-hidden border border-white flex items-center justify-between pl-4 pr-3"
                style={{
                  boxShadow: '0 6px 16px rgba(43, 58, 66, 0.06)',
                }}
              >
                <PastelMemoryCardArt slotId={slot.slotId} hasData={false} />
                <div className="relative z-10 flex items-center gap-2.5">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.92)',
                      color: theme.ink,
                    }}
                  >
                    {shortLabel}
                  </span>
                  <span className="text-[12px] font-semibold" style={{ color: 'var(--nagi-ink-muted)' }}>
                    空白
                  </span>
                </div>

                {!isAuto && (
                  <button
                    type="button"
                    onClick={() => {
                      saveToSlot(slot.slotId as SaveSlotId, state);
                      refresh();
                      onPushToast?.(`已存入 ${slot.label}`);
                    }}
                    className="relative z-10 h-8 px-3.5 rounded-full text-[12px] font-extrabold text-white cursor-pointer transition hover:brightness-105 active:scale-95"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accent} 0%, ${theme.accentTo} 100%)`,
                      boxShadow: '0 4px 12px rgba(43, 58, 66, 0.14)',
                    }}
                  >
                    存入
                  </button>
                )}
              </div>
            );
          }

          return (
            <div
              key={slot.slotId}
              className="relative h-[96px] rounded-[20px] overflow-hidden border border-white flex flex-col justify-between pl-4 pr-3 py-2.5"
              style={{
                boxShadow: '0 8px 18px rgba(43, 58, 66, 0.08)',
              }}
            >
              <PastelMemoryCardArt slotId={slot.slotId} hasData />

              {/* Top Meta Row */}
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.94)',
                      color: theme.ink,
                    }}
                  >
                    {shortLabel}
                  </span>
                  <span
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: 'var(--nagi-ink-secondary)' }}
                  >
                    {slot.dateKey} {slot.timeHHMM}
                  </span>
                </div>

                {!isAuto && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteSaveSlot(slot.slotId);
                      refresh();
                      onPushToast?.(`已清除 ${slot.label}`);
                    }}
                    aria-label="刪除存檔"
                    className="w-6 h-6 rounded-full flex items-center justify-center bg-white/80 hover:bg-white cursor-pointer transition"
                    style={{ color: 'var(--nagi-ink-muted)' }}
                  >
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>

              {/* Bottom Venue + Cash + Actions */}
              <div className="relative z-10 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                    {resolveVenueLabel(slot.venueId)}
                  </div>
                  <div className="text-[11px] font-bold tabular-nums" style={{ color: theme.ink }}>
                    ¥{(slot.cash ?? 0).toLocaleString('en-US')}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isAuto && (
                    <button
                      type="button"
                      onClick={() => {
                        saveToSlot(slot.slotId as SaveSlotId, state);
                        refresh();
                        onPushToast?.(`已存入 ${slot.label}`);
                      }}
                      className="h-7 px-2.5 rounded-full text-[11px] font-bold bg-white/90 hover:bg-white cursor-pointer transition"
                      style={{ color: 'var(--nagi-ink)' }}
                    >
                      覆寫
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const loaded = loadFromSlot(slot.slotId);
                      if (loaded) {
                        onLoadState?.(loaded.state);
                        onPushToast?.(`已讀取 ${slot.label}`);
                      }
                    }}
                    className="h-7 px-3.5 rounded-full text-[11px] font-extrabold text-white cursor-pointer transition hover:brightness-105 active:scale-95"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accent} 0%, ${theme.accentTo} 100%)`,
                      boxShadow: '0 4px 10px rgba(43, 58, 66, 0.14)',
                    }}
                  >
                    讀取
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
