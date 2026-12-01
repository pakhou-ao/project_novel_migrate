import { useState, type ReactElement } from 'react';
import type { GameAction, GameState, ItemCatalogDef, RegistryBundle } from '../../core/types.ts';
import {
  Interactive3DItemPod,
  InzoiItemTurntableStage,
} from '../primitives/StudioItemShowcase.tsx';
import { CheckIcon, EmptyTraySvg } from '../primitives/VectorIcons.tsx';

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
 * inZOI-Style Frosted Studio `背包` (Inventory) Panel (`UI_STANDARD` Rules 1-16):
 * - Displays ONLY owned items (`qty > 0`).
 * - Top `InzoiItemTurntableStage` renders an interactive 3D turntable plinth with `< / >` cycling
 *   and single-source spec/action bar.
 * - Below: scrollable grid of pointer-tracking `Interactive3DItemPod`s (zero box-in-box clutter).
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

  const focusedIdx = Math.max(
    0,
    visibleItems.findIndex((it) => it.id === selectedItemId)
  );
  const focusedItem = visibleItems[focusedIdx] ?? null;

  const cycleFocused = (dir: -1 | 1) => {
    if (visibleItems.length <= 1) return;
    const nextIdx = (focusedIdx + dir + visibleItems.length) % visibleItems.length;
    setSelectedItemId(visibleItems[nextIdx].id);
  };

  const activeCategoryLabel =
    DROPDOWN_CATEGORIES.find((c) => c.id === filter)?.label ?? '全部';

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
          <span className="text-[10px] opacity-70">{dropdownOpen ? '▴' : '▾'}</span>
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

      {visibleItems.length === 0 || !focusedItem ? (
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
        <>
          {/* Hero inZOI 3D Turntable Showcase Stage */}
          <div className="shrink-0">
            <InzoiItemTurntableStage
              item={focusedItem}
              metaBadge={`×${state.inventory[focusedItem.id] ?? 0}`}
              primaryActionLabel={focusedItem.category === 'food' ? '使用' : undefined}
              primaryActionDisabled={(state.inventory[focusedItem.id] ?? 0) <= 0}
              onPrimaryAction={
                focusedItem.category === 'food'
                  ? () => onDispatch({ type: 'USE_CONSUMABLE_ITEM', itemId: focusedItem.id })
                  : undefined
              }
              onPrev={visibleItems.length > 1 ? () => cycleFocused(-1) : undefined}
              onNext={visibleItems.length > 1 ? () => cycleFocused(1) : undefined}
            />
          </div>

          {/* Scrollable Interactive 3D Pod Deck */}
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
                const isSel = focusedItem.id === it.id;
                return (
                  <Interactive3DItemPod
                    key={it.id}
                    item={it}
                    selected={isSel}
                    badgeText={`×${qty}`}
                    onClick={() => setSelectedItemId(it.id)}
                  />
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
