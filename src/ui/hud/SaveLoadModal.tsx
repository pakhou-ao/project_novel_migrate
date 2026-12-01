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
import { BrightButton, GlassPanel } from '../primitives/GlassPrimitives.tsx';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

export function SaveLoadModal({
  state,
  registries,
  onLoadState,
  onPushToast,
  onClose,
}: {
  state: GameState;
  registries: RegistryBundle;
  onLoadState: (nextState: GameState) => void;
  onPushToast: (msg: string) => void;
  onClose: () => void;
}): ReactElement {
  const [slots, setSlots] = useState<SaveSlotSummary[]>(() => listSaveSlots());

  const refresh = () => setSlots(listSaveSlots());

  const resolveVenueName = (vid?: string): string => {
    if (!vid) return '';
    return registries.venues.venues.find((v) => v.id === vid)?.name ?? vid;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-xs">
      <GlassPanel strong className="w-full max-w-[368px] rounded-[26px] p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-900/8 pb-2.5">
          <span className="text-[15px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
            存檔與讀檔
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(serializeSaveEnvelope(state));
                onPushToast('已複製存檔 JSON');
              }}
              className="px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition"
              style={{ backgroundColor: 'rgba(24,34,50,0.06)', color: 'var(--nagi-ink-secondary)' }}
            >
              匯出 JSON
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉"
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-slate-900/6 cursor-pointer"
              style={{ color: 'var(--nagi-ink-muted)' }}
            >
              <CloseIcon size={15} />
            </button>
          </div>
        </div>

        <div className="space-y-2 max-h-[60vh] overflow-y-auto nagi-scroll">
          {slots.map((slot) => (
            <div
              key={slot.slotId}
              className="rounded-2xl p-3 border flex items-center justify-between gap-2"
              style={{
                backgroundColor: slot.empty ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.88)',
                borderColor: 'rgba(69,104,114,0.16)',
              }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                    {slot.label}
                  </span>
                  {!slot.empty && (
                    <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--nagi-accent)' }}>
                      {slot.dateKey} {slot.timeHHMM}
                    </span>
                  )}
                </div>
                {slot.empty ? (
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--nagi-ink-muted)' }}>
                    空白欄位
                  </div>
                ) : (
                  <div className="text-[11px] mt-0.5 truncate tabular-nums" style={{ color: 'var(--nagi-ink-secondary)' }}>
                    {resolveVenueName(slot.venueId)} · ¥{(slot.cash ?? 0).toLocaleString('en-US')}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {slot.slotId !== 'auto' && (
                  <BrightButton
                    variant="soft"
                    className="px-2.5 py-1 text-[11px]"
                    onClick={() => {
                      saveToSlot(slot.slotId as SaveSlotId, state);
                      refresh();
                      onPushToast(`已存入 ${slot.label}`);
                    }}
                  >
                    存檔
                  </BrightButton>
                )}
                <BrightButton
                  variant="primary"
                  className="px-2.5 py-1 text-[11px]"
                  disabled={slot.empty}
                  onClick={() => {
                    const loaded = loadFromSlot(slot.slotId);
                    if (loaded) {
                      onLoadState(loaded.state);
                      onPushToast(`已讀取 ${slot.label}`);
                      onClose();
                    }
                  }}
                >
                  讀取
                </BrightButton>
                {!slot.empty && (
                  <button
                    type="button"
                    aria-label="刪除存檔"
                    onClick={() => {
                      deleteSaveSlot(slot.slotId);
                      refresh();
                    }}
                    className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-rose-500/10 cursor-pointer"
                    style={{ color: 'var(--nagi-ink-muted)' }}
                  >
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </GlassPanel>
    </div>
  );
}
