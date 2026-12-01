import { useState, type ReactElement } from 'react';
import {
  DEFAULT_VISUAL_PARAMS,
  PALETTE_PRESETS,
  VISUAL_PARAM_META,
  type PalettePresetId,
  type UiVariantParams,
  type VisualShaderParams,
} from '../../design-system/visual-tokens.ts';
import { BrightButton, GlassPanel, HoverInfoBadge } from '../primitives/GlassPrimitives.tsx';
import { CloseIcon } from '../primitives/VectorIcons.tsx';

type VisualSidebarTab = 'palette' | 'surface';

const VISUAL_TABS: ReadonlyArray<{ id: VisualSidebarTab; label: string }> = [
  { id: 'palette', label: '色票' },
  { id: 'surface', label: '質感' },
];

const PALETTE_LIST: ReadonlyArray<{ id: PalettePresetId }> = [
  { id: 'milky_sorbet' },
  { id: 'cream_vanilla' },
  { id: 'macaron_p2' },
];

interface PreferenceRow<K extends keyof UiVariantParams> {
  key: K;
  label: string;
  options: ReadonlyArray<{ value: UiVariantParams[K]; label: string }>;
}

const ACTIVE_PREFERENCE_ROWS: ReadonlyArray<PreferenceRow<'needIconsSet' | 'collectionLayout'>> = [
  {
    key: 'needIconsSet',
    label: '生理環圖示',
    options: [
      { value: 'set_a', label: '閃電水滴' },
      { value: 'set_b', label: '月亮飯糰' },
    ],
  },
  {
    key: 'collectionLayout',
    label: '背包陳列',
    options: [
      { value: 'visual_grid_a', label: '三欄格' },
      { value: 'compact_row_b', label: '雙欄格' },
    ],
  },
];

/**
 * Classified Right Column of Workbench (`UI_STANDARD` Rule 11 single-focus tabs):
 * - Tab 1 (`色票`): 3 Bright-Glass palettes + 2 active display preferences (removed obsolete A/B switches).
 * - Tab 2 (`質感`): Clean visual shader sliders (`VISUAL_PARAM_META`).
 */
export function VisualShaderSidebar({
  params,
  onChange,
  variants,
  onChangeVariants,
  onReset,
  onCopyJson,
  onCollapse,
  embedded = false,
}: {
  params: VisualShaderParams;
  onChange: (next: VisualShaderParams) => void;
  variants: UiVariantParams;
  onChangeVariants: (next: UiVariantParams) => void;
  onReset: () => void;
  onCopyJson: () => void;
  onCollapse?: () => void;
  embedded?: boolean;
}): ReactElement {
  const [activeTab, setActiveTab] = useState<VisualSidebarTab>('palette');

  const bodyContent = (
    <>
      {/* Header: Single Tier-1 Title + Restore + Icon-only Collapse */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <h2 className="text-[15px] font-bold m-0" style={{ color: 'var(--nagi-ink)' }}>
          視覺微調
        </h2>
        <div className="flex items-center gap-1">
          <BrightButton variant="soft" className="px-2.5 py-1 text-[12px]" onClick={onReset}>
            還原
          </BrightButton>
          {onCollapse && !embedded && (
            <BrightButton variant="ghost" onClick={onCollapse} title="收起右欄">
              <CloseIcon size={16} />
            </BrightButton>
          )}
        </div>
      </div>

      {/* 2-Tab Classified Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-900/6 shrink-0">
        {VISUAL_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="py-1.5 rounded-xl text-[12px] font-bold cursor-pointer transition"
              style={{
                backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div className={embedded ? 'space-y-3' : 'flex-1 min-h-0 overflow-y-auto nagi-scroll space-y-3 pr-0.5'}>
        {activeTab === 'palette' ? (
          <>
            <div className="space-y-1.5">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                主題色票
              </div>
              <div className="space-y-1.5">
                {PALETTE_LIST.map(({ id }) => {
                  const p = PALETTE_PRESETS[id];
                  const active = params.paletteId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChange({ ...params, paletteId: id })}
                      className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between border transition cursor-pointer"
                      style={{
                        backgroundColor: active ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.58)',
                        borderColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.08)',
                        boxShadow: active ? '0 3px 10px rgba(15,23,42,0.08)' : undefined,
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center text-white"
                          style={{ backgroundColor: p.accent }}
                        >
                          {p.code}
                        </span>
                        <span className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                          {p.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded-full border border-black/10" style={{ backgroundColor: p.accent }} />
                        <span className="w-3 h-3 rounded-full border border-black/10" style={{ backgroundColor: p.positive }} />
                        <span className="w-3 h-3 rounded-full border border-black/10" style={{ backgroundColor: p.warmAccent }} />
                        <span className="w-3 h-3 rounded-full border border-black/10" style={{ backgroundColor: p.alert }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-2.5 border-t border-slate-900/8">
              <div className="text-[12px] font-bold" style={{ color: 'var(--nagi-ink-secondary)' }}>
                顯示偏好
              </div>
              {ACTIVE_PREFERENCE_ROWS.map((row) => (
                <div key={row.key} className="space-y-1">
                  <span className="text-[12px] font-semibold" style={{ color: 'var(--nagi-ink)' }}>
                    {row.label}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {row.options.map((opt) => {
                      const active = variants[row.key] === opt.value;
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          onClick={() =>
                            onChangeVariants({
                              ...variants,
                              [row.key]: opt.value,
                            })
                          }
                          className="py-1.5 px-2 rounded-xl text-[12px] font-bold cursor-pointer transition"
                          style={{
                            backgroundColor: active ? 'var(--nagi-accent)' : 'rgba(24,34,50,0.06)',
                            color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            {VISUAL_PARAM_META.map((meta) => {
              const val = params[meta.key];
              const isDefault = val === DEFAULT_VISUAL_PARAMS[meta.key];
              return (
                <div key={meta.key} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      <span className="text-[12px] font-semibold" style={{ color: 'var(--nagi-ink)' }}>
                        {meta.label}
                      </span>
                      <HoverInfoBadge tooltip={meta.tooltip} />
                    </div>
                    <span
                      className="text-[12px] font-bold tabular-nums"
                      style={{ color: isDefault ? 'var(--nagi-ink-secondary)' : 'var(--nagi-accent)' }}
                    >
                      {val}
                      {meta.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={meta.min}
                    max={meta.max}
                    step={meta.step}
                    value={val}
                    onChange={(e) =>
                      onChange({
                        ...params,
                        [meta.key]: Number(e.target.value),
                      })
                    }
                    className="w-full cursor-pointer"
                    style={{ accentColor: 'var(--nagi-accent)' }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Export Action */}
      <div className="pt-2 border-t border-slate-900/8 shrink-0">
        <BrightButton variant="primary" className="w-full" onClick={onCopyJson}>
          複製設定
        </BrightButton>
      </div>
    </>
  );

  if (embedded) {
    return <aside className="w-full flex flex-col gap-3">{bodyContent}</aside>;
  }

  return (
    <aside className="w-68 shrink-0 h-full max-h-full flex flex-col overflow-hidden">
      <GlassPanel strong className="p-3.5 h-full flex flex-col gap-3 overflow-hidden">
        {bodyContent}
      </GlassPanel>
    </aside>
  );
}
