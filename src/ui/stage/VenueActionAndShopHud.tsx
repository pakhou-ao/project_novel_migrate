import { useEffect, useState, type ReactElement } from 'react';
import type { GameAction, GameState, ItemCatalogDef, RegistryBundle } from '../../core/types.ts';
import { GlassPanel } from '../primitives/GlassPrimitives.tsx';
import {
  Interactive3DItemPod,
  InzoiItemTurntableStage,
} from '../primitives/StudioItemShowcase.tsx';
import { CloseIcon, EmptyTraySvg } from '../primitives/VectorIcons.tsx';

export interface VenueNpcTrigger {
  npcId: string;
  displayName: string;
  slotKey: 'ph_slot_1' | 'ph_slot_2' | 'ph_slot_3';
  tachiUrl: string;
  activityLabel: string;
}

export function fmtNpcActivityLabel(act: string): string {
  switch (act) {
    case 'salon_arriving':
      return '大廳等候';
    case 'salon_departing':
      return '準備離開';
    case 'dining':
      return '用餐中';
    case 'leisure':
      return '店內歇息';
    default:
      return '在場';
  }
}

/**
 * Controlled inZOI-Style Boutique Showroom Modal triggered from room shop/shelf furniture.
 * Displays a compact 3D turntable showcase at the top and a 3-column Interactive3DItemPod grid below.
 */
export function VenueActionAndShopHud({
  state,
  registries,
  open,
  onClose,
  onDispatch,
}: {
  state: GameState;
  registries: RegistryBundle;
  open: boolean;
  onClose: () => void;
  onDispatch: (action: GameAction) => void;
}): ReactElement | null {
  const venueId = state.location.venueId;
  const currentVenue =
    registries.venues.venues.find((v) => v.id === venueId) ?? registries.venues.venues[0];
  const shopItems: ItemCatalogDef[] = registries.gameplay.items.catalog.filter(
    (it) => it.price > 0 && it.shopVenues.includes(venueId)
  );

  const [selectedShopItemId, setSelectedShopItemId] = useState<string | null>(
    shopItems[0]?.id ?? null
  );

  useEffect(() => {
    if (!open) return;
    if (shopItems.length === 0) {
      setSelectedShopItemId(null);
      return;
    }
    if (!selectedShopItemId || !shopItems.some((it) => it.id === selectedShopItemId)) {
      setSelectedShopItemId(shopItems[0].id);
    }
  }, [open, venueId, shopItems, selectedShopItemId]);

  if (!open) return null;

  const focusedIdx = Math.max(
    0,
    shopItems.findIndex((it) => it.id === selectedShopItemId)
  );
  const focusedItem = shopItems[focusedIdx] ?? null;

  const cycleFocused = (dir: -1 | 1) => {
    if (shopItems.length <= 1) return;
    const nextIdx = (focusedIdx + dir + shopItems.length) % shopItems.length;
    setSelectedShopItemId(shopItems[nextIdx].id);
  };

  const focusedBought = focusedItem ? state.shopDailyPurchases[focusedItem.id] ?? 0 : 0;
  const focusedStockLeft = focusedItem ? Math.max(0, focusedItem.dailyStock - focusedBought) : 0;
  const focusedCanAfford = focusedItem ? state.economy.cash >= focusedItem.price : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-xs pointer-events-auto"
      onClick={onClose}
    >
      <div className="w-full max-w-[376px]" onClick={(e) => e.stopPropagation()}>
        <GlassPanel strong className="w-full rounded-[28px] p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-900/8 pb-2.5">
            <div>
              <div className="text-[15px] font-bold" style={{ color: 'var(--nagi-ink)' }}>
                {currentVenue.name} · 選品櫃檯
              </div>
              <div className="text-[11px] tabular-nums" style={{ color: 'var(--nagi-ink-muted)' }}>
                持有現金 ¥{state.economy.cash.toLocaleString('en-US')}
              </div>
            </div>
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

          {!focusedItem ? (
            <div
              className="py-10 flex flex-col items-center gap-2 text-[12px]"
              style={{ color: 'var(--nagi-ink-muted)' }}
            >
              <EmptyTraySvg size={38} />
              <span>無商品</span>
            </div>
          ) : (
            <>
              <InzoiItemTurntableStage
                compact
                item={focusedItem}
                metaBadge={`${focusedStockLeft}/${focusedItem.dailyStock}`}
                priceAmount={focusedItem.price}
                primaryActionLabel="購買"
                primaryActionDisabled={focusedStockLeft === 0 || !focusedCanAfford}
                onPrimaryAction={() => onDispatch({ type: 'BUY_ITEM', itemId: focusedItem.id })}
                onPrev={shopItems.length > 1 ? () => cycleFocused(-1) : undefined}
                onNext={shopItems.length > 1 ? () => cycleFocused(1) : undefined}
              />

              <div className="max-h-[30vh] overflow-y-auto nagi-scroll pt-1 pb-1 pr-0.5">
                <div className="grid grid-cols-3 gap-2.5">
                  {shopItems.map((it) => {
                    const bought = state.shopDailyPurchases[it.id] ?? 0;
                    const stockLeft = Math.max(0, it.dailyStock - bought);
                    return (
                      <Interactive3DItemPod
                        key={it.id}
                        item={it}
                        selected={focusedItem.id === it.id}
                        dimmed={stockLeft === 0}
                        badgeText={`${stockLeft}/${it.dailyStock}`}
                        onHoverFocus={() => setSelectedShopItemId(it.id)}
                        onClick={() => setSelectedShopItemId(it.id)}
                      />
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
