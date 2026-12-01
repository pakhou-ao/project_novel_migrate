import {
  useEffect,
  useState,
  type ReactElement,
} from 'react';
import type { ItemCatalogDef } from '../../core/types.ts';
import { getConciseItemTitle, getItemPlaceholderUrl } from '../assets/assetResolver.ts';
import { BrightButton } from './GlassPrimitives.tsx';
import { CheckIcon, ChevronLeftIcon, EmptyTraySvg } from './VectorIcons.tsx';

export interface ItemStudioTheme {
  backdropGradient: string;
  spotlightRgba: string;
  accentHex: string;
  softTagBg: string;
  softTagInk: string;
}

export const ITEM_STUDIO_THEMES: Record<ItemCatalogDef['category'], ItemStudioTheme> = {
  food: {
    backdropGradient: 'linear-gradient(155deg, rgba(242, 250, 246, 0.94) 0%, rgba(220, 241, 232, 0.88) 100%)',
    spotlightRgba: 'rgba(74, 147, 121, 0.16)',
    accentHex: '#4A9379',
    softTagBg: 'rgba(74, 147, 121, 0.12)',
    softTagInk: '#2F6E57',
  },
  gift: {
    backdropGradient: 'linear-gradient(155deg, rgba(253, 249, 241, 0.94) 0%, rgba(247, 235, 214, 0.88) 100%)',
    spotlightRgba: 'rgba(184, 144, 102, 0.18)',
    accentHex: '#B89066',
    softTagBg: 'rgba(184, 144, 102, 0.14)',
    softTagInk: '#7C572B',
  },
  prep: {
    backdropGradient: 'linear-gradient(155deg, rgba(242, 248, 250, 0.94) 0%, rgba(220, 236, 241, 0.88) 100%)',
    spotlightRgba: 'rgba(69, 104, 114, 0.17)',
    accentHex: '#456872',
    softTagBg: 'rgba(69, 104, 114, 0.12)',
    softTagInk: '#35545D',
  },
  implement: {
    backdropGradient: 'linear-gradient(155deg, rgba(252, 244, 246, 0.94) 0%, rgba(244, 224, 229, 0.88) 100%)',
    spotlightRgba: 'rgba(192, 108, 126, 0.17)',
    accentHex: '#C06C7E',
    softTagBg: 'rgba(192, 108, 126, 0.13)',
    softTagInk: '#8A4152',
  },
  key: {
    backdropGradient: 'linear-gradient(155deg, rgba(244, 247, 249, 0.94) 0%, rgba(226, 233, 238, 0.88) 100%)',
    spotlightRgba: 'rgba(82, 104, 117, 0.15)',
    accentHex: '#526875',
    softTagBg: 'rgba(82, 104, 117, 0.12)',
    softTagInk: '#3D505C',
  },
};

export function summarizeItemEffects(it: ItemCatalogDef): string[] {
  const chips: string[] = [];
  const e = it.effects;
  if (!e) return ['店鋪契據'];
  if (e.energyGain) chips.push(`體力 +${e.energyGain}`);
  if (e.satietyGain) chips.push(`飽足 +${e.satietyGain}`);
  if (e.hygieneGain) chips.push(`整潔 +${e.hygieneGain}`);
  if (e.tensionDelta) chips.push(`躁動 ${e.tensionDelta}`);
  if (e.affinityGain) chips.push(`好感 +${e.affinityGain}`);
  if (e.grantsOil) chips.push('潤滑');
  if (e.grantsEdge) chips.push('寸止');
  if (e.turnBonus) chips.push(`回合 +${e.turnBonus}`);
  if (e.tipBonus) chips.push(`小費 +¥${e.tipBonus}`);
  return chips.slice(0, 3);
}

/**
 * Tactile 3D Frosted-Acrylic Studio Pod (`Interactive3DItemPod`):
 * - Click-only selection with autonomous `.nagi-item-levitate` animation (zero mouse-tilt or hover switch).
 */
export function Interactive3DItemPod({
  item,
  badgeText,
  selected = false,
  armed = false,
  dimmed = false,
  size = 'md',
  onClick,
}: {
  item: ItemCatalogDef;
  badgeText?: string;
  selected?: boolean;
  armed?: boolean;
  dimmed?: boolean;
  size?: 'sm' | 'md';
  onClick: () => void;
  onHoverFocus?: () => void;
}): ReactElement {
  const theme = ITEM_STUDIO_THEMES[item.category];
  const title = getConciseItemTitle(item.id, item.label);
  const isHighlighted = selected || armed;
  const sizeClass =
    size === 'sm'
      ? 'w-[66px] h-[72px] shrink-0 rounded-[16px]'
      : 'w-full aspect-square rounded-[20px]';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      className={`relative ${sizeClass} border-0 bg-transparent p-0 cursor-pointer select-none transition-opacity active:scale-95 ${
        dimmed ? 'opacity-45' : 'opacity-100'
      }`}
    >
      <div
        className="relative w-full h-full flex items-center justify-center overflow-hidden"
        style={{
          borderRadius: size === 'sm' ? 16 : 20,
          background: isHighlighted
            ? theme.backdropGradient
            : 'linear-gradient(160deg, rgba(255,255,255,0.86) 0%, rgba(244,248,250,0.74) 100%)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          border: isHighlighted
            ? `1.5px solid ${theme.accentHex}`
            : '1px solid rgba(255, 255, 255, 0.94)',
          boxShadow: isHighlighted
            ? `0 12px 24px ${theme.spotlightRgba}, inset 0 1px 0 rgba(255,255,255,0.95)`
            : '0 6px 14px rgba(24, 34, 50, 0.08), inset 0 1px 0 rgba(255,255,255,0.88)',
        }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center transition-transform duration-200 ease-out"
          style={{
            transform: `scale(${isHighlighted ? 1.04 : 1})`,
          }}
        >
        {/* Clean Static Corner Sheen */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: isHighlighted ? 0.55 : 0.28,
            background:
              'linear-gradient(132deg, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.12) 48%, rgba(255,255,255,0) 76%)',
          }}
        />

        {/* Soft Flat Contact Oval Shadow */}
        <div
          aria-hidden="true"
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full pointer-events-none"
          style={{
            width: size === 'sm' ? 34 : 48,
            height: size === 'sm' ? 7 : 9,
            backgroundColor: isHighlighted ? 'rgba(24,34,50,0.12)' : 'rgba(24,34,50,0.08)',
          }}
        />

        {/* Floating 3D Studio Item Object (Autonomous Animation) */}
        <div
          className="relative z-10 flex items-center justify-center pointer-events-none nagi-item-levitate"
          style={{
            width: size === 'sm' ? '76%' : '80%',
            height: size === 'sm' ? '76%' : '80%',
          }}
        >
          <img
            src={getItemPlaceholderUrl(item.id)}
            alt={title}
            draggable={false}
            className="w-full h-full object-contain"
            style={{
              filter: 'drop-shadow(0 8px 12px rgba(24, 34, 50, 0.16))',
            }}
          />
        </div>

        {/* Armed / Equipped Corner Check Pill */}
        {armed && (
          <span
            className="absolute top-1.5 right-1.5 z-20 w-4 h-4 rounded-full flex items-center justify-center text-white shadow-xs"
            style={{ backgroundColor: theme.accentHex }}
          >
            <CheckIcon size={10} />
          </span>
        )}

        {/* Corner Quantity / Stock Counter */}
        {badgeText && (
          <span
            className="absolute bottom-1 right-1.5 z-20 text-[10px] font-bold leading-none tabular-nums"
            style={{ color: isHighlighted ? theme.accentHex : 'var(--nagi-ink-muted)' }}
          >
            {badgeText}
          </span>
        )}
        </div>
      </div>
    </button>
  );
}

/**
 * inZOI-Style Autonomous 3D Turntable Showcase (`InzoiItemTurntableStage`):
 * - Plays smooth autonomous levitation & orbit plinth animations without cursor-tracking tilt.
 */
export function InzoiItemTurntableStage({
  item,
  metaBadge,
  priceAmount,
  primaryActionLabel,
  primaryActionDisabled = false,
  onPrimaryAction,
  onPrev,
  onNext,
  compact = false,
  frameless = false,
}: {
  item: ItemCatalogDef;
  metaBadge?: string;
  priceAmount?: number;
  primaryActionLabel?: string;
  primaryActionDisabled?: boolean;
  onPrimaryAction?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  compact?: boolean;
  frameless?: boolean;
}): ReactElement {
  const theme = ITEM_STUDIO_THEMES[item.category];
  const title = getConciseItemTitle(item.id, item.label);
  const effects = summarizeItemEffects(item);

  return (
    <div
      className={frameless ? 'relative overflow-hidden' : 'relative rounded-[24px] overflow-hidden border shadow-sm'}
      style={
        frameless
          ? undefined
          : {
              background: theme.backdropGradient,
              borderColor: 'rgba(255, 255, 255, 0.96)',
              boxShadow: `0 14px 30px ${theme.spotlightRgba}, inset 0 1px 0 rgba(255,255,255,0.95)`,
            }
      }
    >
      {/* Autonomous 3D Turntable Showcase Area */}
      <div
        className={`relative w-full ${compact ? 'h-[144px]' : 'h-[168px]'} flex items-center justify-center overflow-hidden select-none`}
      >
        {/* Top-Right Studio Meta Badge (`×2` or `2/2`) */}
        {metaBadge && (
          <span
            className="absolute top-2.5 right-3 z-20 px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums border"
            style={{
              backgroundColor: 'rgba(255,255,255,0.88)',
              borderColor: 'rgba(255,255,255,0.98)',
              color: theme.accentHex,
            }}
          >
            {metaBadge}
          </span>
        )}

        {/* Left / Right Studio Cycling Chevrons */}
        {onPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            aria-label="上一個道具"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full flex items-center justify-center border shadow-xs cursor-pointer transition hover:bg-white active:scale-90"
            style={{
              backgroundColor: 'rgba(255,255,255,0.78)',
              borderColor: 'rgba(255,255,255,0.96)',
              color: 'var(--nagi-ink-secondary)',
            }}
          >
            <ChevronLeftIcon size={15} />
          </button>
        )}
        {onNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            aria-label="下一個道具"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full flex items-center justify-center border shadow-xs cursor-pointer transition hover:bg-white active:scale-90"
            style={{
              backgroundColor: 'rgba(255,255,255,0.78)',
              borderColor: 'rgba(255,255,255,0.96)',
              color: 'var(--nagi-ink-secondary)',
            }}
          >
            <ChevronLeftIcon size={15} className="rotate-180" />
          </button>
        )}

        {/* Soft Linear Studio Sky Wash (Zero Radial Gradient) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0) 75%)',
          }}
        />

        {/* Isometric Rotating Studio Turntable Plinth */}
        <div className="relative flex flex-col items-center justify-center">
          {/* Floating Hero 3D Item Render */}
          <div
            className="relative z-10 nagi-item-levitate pointer-events-none"
            style={{
              width: compact ? 92 : 108,
              height: compact ? 92 : 108,
            }}
          >
            <img
              src={getItemPlaceholderUrl(item.id)}
              alt={title}
              draggable={false}
              className="w-full h-full object-contain"
              style={{
                filter: 'drop-shadow(0 16px 20px rgba(24, 34, 50, 0.22))',
              }}
            />
          </div>

          {/* Concentric Architectural Studio Turntable Plinth SVG */}
          <svg
            width="176"
            height="46"
            viewBox="0 0 176 46"
            fill="none"
            aria-hidden="true"
            className="-mt-4 pointer-events-none"
          >
            <ellipse cx="88" cy="24" rx="74" ry="15" fill="rgba(255,255,255,0.68)" stroke="rgba(255,255,255,0.95)" strokeWidth="1.2" />
            <g transform="translate(88, 24) scale(1, 0.22)">
              <circle
                cx="0"
                cy="0"
                r="62"
                stroke={theme.accentHex}
                strokeWidth="3.2"
                strokeOpacity="0.42"
                strokeDasharray="10 8"
                className="nagi-ring-orbit"
              />
            </g>
            <ellipse cx="88" cy="24" rx="36" ry="7.5" fill={theme.spotlightRgba} />
          </svg>
        </div>
      </div>

      {/* Bottom Frosted Studio Spec & Single Action Bar */}
      <div
        className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2.5"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.84)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          borderColor: 'rgba(255, 255, 255, 0.94)',
        }}
      >
        <div className="min-w-0">
          <div className="text-[14px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
            {title}
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            {effects.map((chip) => (
              <span
                key={chip}
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                style={{ backgroundColor: theme.softTagBg, color: theme.softTagInk }}
              >
                {chip}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {typeof priceAmount === 'number' && (
            <span
              className="text-[12px] font-bold tabular-nums"
              style={{ color: theme.accentHex }}
            >
              ¥{priceAmount.toLocaleString('en-US')}
            </span>
          )}
          {primaryActionLabel && onPrimaryAction && (
            <BrightButton
              variant="primary"
              disabled={primaryActionDisabled}
              className="px-3.5 py-1.5 text-[12px]"
              onClick={onPrimaryAction}
            >
              {primaryActionLabel}
            </BrightButton>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Compact inZOI Quick-Pick Strip (`InzoiQuickItemStrip`):
 * - Used in compact overlays (Chibi Gift Picker, Treatment Bed Prep Oils, Session Implements).
 * - Displays horizontal row of `Interactive3DItemPod` (size="sm") + 1 focused micro-spec bar below.
 */
export function InzoiQuickItemStrip({
  items,
  getCountBadge,
  armedIds = [],
  actionLabel,
  emptyLabel = '無道具',
  onSelectOrToggle,
}: {
  items: readonly ItemCatalogDef[];
  getCountBadge?: (item: ItemCatalogDef) => string;
  armedIds?: readonly string[];
  actionLabel?: string;
  emptyLabel?: string;
  onSelectOrToggle: (item: ItemCatalogDef) => void;
}): ReactElement {
  const [focusedId, setFocusedId] = useState<string | null>(items[0]?.id ?? null);

  useEffect(() => {
    if (items.length === 0) {
      setFocusedId(null);
      return;
    }
    if (!focusedId || !items.some((i) => i.id === focusedId)) {
      setFocusedId(items[0].id);
    }
  }, [focusedId, items]);

  if (items.length === 0) {
    return (
      <div
        className="py-2.5 flex items-center justify-center gap-1.5 text-[11px]"
        style={{ color: 'var(--nagi-ink-muted)' }}
      >
        <EmptyTraySvg size={22} />
        <span>{emptyLabel}</span>
      </div>
    );
  }

  const focusedItem = items.find((i) => i.id === focusedId) ?? items[0];
  const focusedTheme = ITEM_STUDIO_THEMES[focusedItem.category];
  const focusedTitle = getConciseItemTitle(focusedItem.id, focusedItem.label);
  const focusedEffect = summarizeItemEffects(focusedItem)[0] ?? '';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 overflow-x-auto nagi-scroll py-0.5 px-0.5">
        {items.map((it) => {
          const isArmed = armedIds.includes(it.id);
          const isSelected = focusedItem.id === it.id;
          return (
            <Interactive3DItemPod
              key={it.id}
              item={it}
              size="sm"
              selected={isSelected}
              armed={isArmed}
              badgeText={getCountBadge?.(it)}
              onClick={() => {
                setFocusedId(it.id);
                if (!actionLabel) {
                  onSelectOrToggle(it);
                }
              }}
            />
          );
        })}
      </div>

      {/* Focused Micro Spec Bar */}
      <div
        className="rounded-xl px-2.5 py-1.5 border flex items-center justify-between gap-2"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.78)',
          borderColor: 'rgba(69, 104, 114, 0.14)',
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11.5px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
            {focusedTitle}
          </span>
          {focusedEffect && (
            <span
              className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold shrink-0"
              style={{ backgroundColor: focusedTheme.softTagBg, color: focusedTheme.softTagInk }}
            >
              {focusedEffect}
            </span>
          )}
        </div>

        {actionLabel ? (
          <BrightButton
            variant="primary"
            className="px-2.5 py-0.5 text-[11px] shrink-0"
            onClick={() => onSelectOrToggle(focusedItem)}
          >
            {actionLabel}
          </BrightButton>
        ) : (
          <span
            className="text-[10px] font-bold shrink-0"
            style={{
              color: armedIds.includes(focusedItem.id)
                ? focusedTheme.accentHex
                : 'var(--nagi-ink-muted)',
            }}
          >
            {armedIds.includes(focusedItem.id) ? '已選用' : '點選'}
          </span>
        )}
      </div>
    </div>
  );
}
