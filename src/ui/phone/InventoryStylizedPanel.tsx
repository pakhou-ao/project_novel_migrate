import { useState, type ReactElement } from 'react';
import type { GameAction, GameState, ItemCatalogDef, RegistryBundle } from '../../core/types.ts';
import { getConciseItemTitle, getItemPlaceholderUrl } from '../assets/assetResolver.ts';
import {
  ITEM_STUDIO_THEMES,
  InzoiItemTurntableStage,
} from '../primitives/StudioItemShowcase.tsx';
import { CheckIcon, CloseIcon, EmptyTraySvg } from '../primitives/VectorIcons.tsx';

type InventoryCategoryFilter = 'all' | 'food' | 'gift' | 'prep' | 'key';

const DROPDOWN_CATEGORIES: ReadonlyArray<{ id: InventoryCategoryFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'food', label: '食物' },
  { id: 'gift', label: '禮品' },
  { id: 'prep', label: '備品' },
  { id: 'key', label: '契據' },
];

function matchesCategory(it: ItemCatalogDef, filter: InventoryCategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'prep') return it.category === 'prep' || it.category === 'implement';
  return it.category === filter;
}

/**
 * Grid-First Frosted Studio `背包` (Inventory) Panel (`UI_STANDARD` Rules 1-16):
 * - Initializes `selectedItemId` to `null` (grid-first, Rule 11).
 * - Displays ONLY owned items (`qty > 0`), with item PNG occupying `88%` of each transparent tile.
 * - Selecting an item opens a single-layer flush bottom sheet (`rounded-t-2xl border-t bg-white/95 backdrop-blur-md p-3.5`)
 *   housing `InzoiItemTurntableStage` (tapping backdrop or close closes the sheet).
 */
export function InventoryStylizedPanel({
  state,
  registries,
  layoutVariant,
  onDispatch,
}: {
  state: GameState;
  registries: RegistryBundle;
  layoutVariant: 'visual_grid_a' | 'compact_row_b';
  onDispatch: (action: GameAction) => void;
}): ReactElement {
  const [filter, setFilter] = useState<InventoryCategoryFilter>('all');
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const catalog = registries.gameplay.items.catalog;
  const ownedCatalog = catalog.filter((it) => (state.inventory[it.id] ?? 0) > 0);
  const visibleItems = ownedCatalog.filter((it) => matchesCategory(it, filter));

  const selectedIdx = selectedItemId
    ? visibleItems.findIndex((it) => it.id === selectedItemId)
    : -1;
  const selectedItem = selectedIdx >= 0 ? visibleItems[selectedIdx] : null;

  const cycleFocused = (dir: -1 | 1) => {
    if (visibleItems.length <= 1 || selectedIdx < 0) return;
    const nextIdx = (selectedIdx + dir + visibleItems.length) % visibleItems.length;
    setSelectedItemId(visibleItems[nextIdx].id);
  };

  const activeCategoryLabel =
    DROPDOWN_CATEGORIES.find((c) => c.id === filter)?.label ?? '全部';
  const dropdownArrow = dropdownOpen ? '▴' : '▾';

  return (
    <div className="relative h-full overflow-hidden flex flex-col px-3.5 pt-2 pb-3 gap-2.5">
      {/* Rule 16: Compact Frosted Category Dropdown */}
      <div className="relative flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setDropdownOpen((v) => !v)}
          className="px-3 py-1.5 rounded-full text-[12px] font-bold inline-flex items-center gap-1.5 border shadow-xs cursor-pointer transition"
          style={{
            backgroundColor: 'rgba(255,255,255,0.88)',
            borderColor: 'rgba(255,255,255,0.96)',
            color: 'var(--nagi-ink)',
          }}
        >
          <span>{activeCategoryLabel}</span>
          <span className="text-[11px] opacity-60 tabular-nums">({visibleItems.length})</span>
          <span className="text-[10px] opacity-70">{dropdownArrow}</span>
        </button>

        {dropdownOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setDropdownOpen(false)}
              aria-hidden="true"
            />
            <div
              className="nagi-dropdown-pop absolute left-0 top-10 z-40 w-40 rounded-2xl p-1.5 border shadow-lg space-y-0.5"
              style={{
                backgroundColor: 'rgba(255,255,255,0.96)',
                backdropFilter: 'blur(16px)',
                borderColor: 'rgba(69,104,114,0.16)',
              }}
            >
              {DROPDOWN_CATEGORIES.map((cat) => {
                const active = filter === cat.id;
                const count = ownedCatalog.filter((it) => matchesCategory(it, cat.id)).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setFilter(cat.id);
                      setSelectedItemId(null);
                      setDropdownOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-bold flex items-center justify-between cursor-pointer transition hover:bg-slate-900/5"
                    style={{
                      backgroundColor: active ? 'var(--nagi-accent-soft)' : 'transparent',
                      color: active ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                    }}
                  >
                    <span>{cat.label}</span>
                    <span className="flex items-center gap-1 text-[11px] tabular-nums opacity-70">
                      <span>{count}</span>
                      {active && <CheckIcon size={12} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {visibleItems.length === 0 ? (
        <div
          className="flex-1 rounded-[24px] flex flex-col items-center justify-center gap-2 border border-dashed"
          style={{
            borderColor: 'rgba(69,104,114,0.18)',
            backgroundColor: 'rgba(255,255,255,0.5)',
            color: 'var(--nagi-ink-muted)',
          }}
        >
          <EmptyTraySvg size={42} />
          <span className="text-[12px] font-bold">無道具</span>
        </div>
      ) : (
        <div
          key={`inv_deck_${filter}`}
          className="nagi-tab-content-glide flex-1 min-h-0 overflow-y-auto nagi-scroll pt-1 pb-2 pr-0.5"
        >
          <div
            className={`grid ${
              layoutVariant === 'compact_row_b' ? 'grid-cols-2 gap-3' : 'grid-cols-3 gap-2.5'
            }`}
          >
            {visibleItems.map((it) => {
              const qty = state.inventory[it.id] ?? 0;
              const isSel = selectedItem?.id === it.id;
              const theme = ITEM_STUDIO_THEMES[it.category];
              const title = getConciseItemTitle(it.id, it.label);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setSelectedItemId(isSel ? null : it.id)}
                  aria-label={title}
                  className="relative w-full aspect-square rounded-[20px] border flex items-center justify-center cursor-pointer select-none transition active:scale-95"
                  style={{
                    backgroundColor: isSel ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.34)',
                    borderColor: isSel ? theme.accentHex : 'rgba(255,255,255,0.78)',
                    boxShadow: isSel
                      ? `0 8px 18px ${theme.spotlightRgba}`
                      : '0 2px 8px rgba(24,34,50,0.04)',
                  }}
                >
                  <img
                    src={getItemPlaceholderUrl(it.id)}
                    alt={title}
                    draggable={false}
                    className="w-[88%] h-[88%] object-contain pointer-events-none"
                    style={{
                      filter: 'drop-shadow(0 6px 10px rgba(24, 34, 50, 0.14))',
                    }}
                  />
                  <span
                    className="absolute bottom-1 right-1.5 text-[10px] font-bold leading-none tabular-nums"
                    style={{ color: isSel ? theme.accentHex : 'var(--nagi-ink-muted)' }}
                  >
                    ×{qty}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Single-Layer Flush Bottom Sheet inside Phone Container */}
      {selectedItem && (
        <>
          <div
            className="absolute inset-0 z-20"
            style={{ backgroundColor: 'rgba(24, 34, 50, 0.14)' }}
            onClick={() => setSelectedItemId(null)}
            aria-hidden="true"
          />
          <div
            className="absolute inset-x-0 bottom-0 z-30 rounded-t-2xl border-t bg-white/95 backdrop-blur-md p-3.5 shadow-[0_-10px_28px_rgba(24,34,50,0.12)]"
            style={{ borderColor: 'rgba(69,104,114,0.16)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedItemId(null)}
              aria-label="關閉"
              className="absolute top-2.5 left-2.5 z-30 w-7 h-7 rounded-full flex items-center justify-center border cursor-pointer transition hover:bg-white active:scale-90"
              style={{
                backgroundColor: 'rgba(255,255,255,0.88)',
                borderColor: 'rgba(69,104,114,0.16)',
                color: 'var(--nagi-ink-secondary)',
              }}
            >
              <CloseIcon size={13} />
            </button>
            <InzoiItemTurntableStage
              compact
              frameless
              item={selectedItem}
              metaBadge={`×${state.inventory[selectedItem.id] ?? 0}`}
              primaryActionLabel={selectedItem.category === 'food' ? '使用' : undefined}
              primaryActionDisabled={(state.inventory[selectedItem.id] ?? 0) <= 0}
              onPrimaryAction={
                selectedItem.category === 'food'
                  ? () => onDispatch({ type: 'USE_CONSUMABLE_ITEM', itemId: selectedItem.id })
                  : undefined
              }
              onPrev={visibleItems.length > 1 ? () => cycleFocused(-1) : undefined}
              onNext={visibleItems.length > 1 ? () => cycleFocused(1) : undefined}
            />
          </div>
        </>
      )}
    </div>
  );
}
