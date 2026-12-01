import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import {
  resolveSurfacePlacement,
  resolveVenueGridBounds,
  type BuildGridBounds,
  type BuildVenueTier,
} from './buildModeCoreTypes.ts';
import { FURNITURE_V2_BY_ID } from './furnitureV2Contract.ts';
import { propagateEssentialLocks } from './buildGameBridge.ts';
import {
  BUILD_CATALOG,
  canPlacePropAt,
  cellKey,
  classifyBuildFurnitureCategory,
  commitCarvedRoomRect,
  demolishWholeRoom,
  FLOOR_SWATCHES,
  formatBuildRoomCountLabel,
  GRID_MAX,
  OPENING_CATALOG,
  resolveCenteredOpeningSpan,
  resolveOpeningMeta,
  resolveOpeningPresetItem,
  resolveSpriteMeta,
  WALL_SWATCHES,
  wallId,
  type BuildShadingSettings,
  type BuildSpriteCatalogEntry,
  type BuildToolKind,
  type DetectedRoomRegion,
  type FloorMatId,
  type MaterialPatternKind,
  type OpeningPresetId,
  type PlacedBuildProp,
  type SimsBuildState,
  type WallCutawayMode,
  type WallMatId,
  type WallSegmentSpec,
} from './buildModeTypes.ts';
import {
  CancelCloseIcon,
  ChairPropIcon,
  CloneIcon,
  ConfirmCheckIcon,
  EditPencilIcon,
  HomePresetGridIcon,
  LockGuardIcon,
  MoveDragIcon,
  OpeningDoorWindowIcon,
  PaintRollerIcon,
  RedoStepIcon,
  ResetArcIcon,
  RoomRectIcon,
  RotateCwIcon,
  SwapOpeningIcon,
  TrashRemoveIcon,
  UndoStepIcon,
  WallAutoIcon,
  WallDownIcon,
  WallPartitionIcon,
  WallUpIcon,
} from './buildModeIcons.tsx';
import {
  createHomeLoftPresetState,
  HOME_LOFT_PRESETS,
  type HomeLoftPresetId,
} from './homeLoftPresets.ts';
import {
  pickBuildCursor,
  type BuildCameraState,
  type BuildOverlayCursor,
  type WallDragSegment,
} from './WebglSimsBuildCanvas.tsx';

export type MobileBuildTab = 'select' | 'room' | 'opening' | 'material' | 'furniture';
export type FurnitureGroupTabId =
  | 'all'
  | 'bedding'
  | 'seating'
  | 'surface'
  | 'light_scent'
  | 'bath'
  | 'botanical';

const MAIN_TABS: ReadonlyArray<{ id: Exclude<MobileBuildTab, 'select'>; labelZh: string }> = [
  { id: 'room', labelZh: '房間' },
  { id: 'opening', labelZh: '門窗' },
  { id: 'material', labelZh: '材質' },
  { id: 'furniture', labelZh: '家具' },
];

const FURNITURE_GROUP_TABS: ReadonlyArray<{ id: FurnitureGroupTabId; labelZh: string }> = [
  { id: 'all', labelZh: '全部' },
  { id: 'bedding', labelZh: '寢具' },
  { id: 'seating', labelZh: '座椅' },
  { id: 'surface', labelZh: '桌櫃' },
  { id: 'light_scent', labelZh: '燈香' },
  { id: 'bath', labelZh: '衛浴' },
  { id: 'botanical', labelZh: '綠植' },
];

const BEDDING_RE = /(?:bed|daybed|futon|mattress|寢榻|臥榻|床)/i;
const SCENT_RE = /(?:diffuser|aroma|candle|oil_warmer|香氛|擴香|精油|燭)/i;

function matchesFurnitureGroup(
  entry: BuildSpriteCatalogEntry,
  group: FurnitureGroupTabId
): boolean {
  if (group === 'all') return true;
  const probe = `${entry.catalogId} ${entry.labelZh}`;
  const cat = classifyBuildFurnitureCategory(entry);
  if (group === 'bedding') return BEDDING_RE.test(probe) || cat === 'treatment';
  if (group === 'seating') return cat === 'seating' && !BEDDING_RE.test(probe);
  if (group === 'surface') return cat === 'surface';
  if (group === 'light_scent') return cat === 'lighting' || SCENT_RE.test(probe);
  if (group === 'bath') return cat === 'bath';
  return cat === 'botanical';
}

export const SHORT_PROP_META: Readonly<
  Record<string, { shortLabel: string; costLabel: string; descZh: string }>
> = {
  v2_treatment_bed_hinoki: {
    shortLabel: '溫玉調理',
    costLabel: '¥0 · 2×4m',
    descZh: '檜木框架搭配溫玉軟墊與頭枕，供沙龍指壓與精油調理',
  },
  f003_hinoki_cold_plunge_barrel: {
    shortLabel: '檜木浴桶',
    costLabel: '¥0 · 4×4m',
    descZh: '雙人冷泉檜木泡湯桶，可舒緩身心、恢復清潔',
  },
  v2_onsen_stone_bath: {
    shortLabel: '黑石湯池',
    costLabel: '¥0 · 4×4m',
    descZh: '打磨玄武青石湯池配檜木枕與銅嘴，適合大型湯屋浸泡',
  },
  v2_tea_bar_counter: {
    shortLabel: '茶吧櫃台',
    costLabel: '¥0 · 4×2m',
    descZh: '實心檜木格柵配洞石檯面，頂層可疊放擴香與茶具小物',
  },
  v2_apothecary_shop_shelf: {
    shortLabel: '備品展櫃',
    costLabel: '¥0 · 4×2m',
    descZh: '胡桃木實背三層香氛陳列櫃，支援備品採購與層架疊放',
  },
  v2_ginza_study_desk: {
    shortLabel: '實木書桌',
    costLabel: '¥0 · 4×2m',
    descZh: '銀座胡桃與淺橡實木書桌椅組，支援手札紀錄與桌面擺設',
  },
  v2_loft_platform_sleep_bed: {
    shortLabel: '和風寢榻',
    costLabel: '¥0 · 4×4m',
    descZh: '低台檜木雙人平台床配鼠尾草羽絨被，提供夜間安心就寢',
  },
  f095_chesterfield_tufted_sofa_3seat: {
    shortLabel: '拉釦沙發',
    costLabel: '¥0 · 6×2m',
    descZh: '柔軟亞麻三座長沙發，提供居家小憩與就寢互動',
  },
  f107_cashmere_throw_lounge_daybed: {
    shortLabel: '貴妃寢榻',
    costLabel: '¥0 · 4×2m',
    descZh: '羊絨披毯單人寢榻，支援夜間安心就寢恢復體力',
  },
  f054_hinoki_cypress_steam_bench: {
    shortLabel: '蒸氣長凳',
    costLabel: '¥0 · 4×2m',
    descZh: '雙層檜木蒸氣長凳，搭配湯屋打造沉靜休憩角',
  },
  v2_chabudai_low_tea_table: {
    shortLabel: '圓角茶几',
    costLabel: '¥0 · 3×3m',
    descZh: '淺橡木矮茶几，可置於亞麻地毯上並承載行燈或托盤',
  },
  f243_cantilevered_arc_floor_lamp: {
    shortLabel: '弧形立燈',
    costLabel: '¥0 · 2×2m',
    descZh: '夜間自動亮起暖黃光暈，為室內柔和補光照明',
  },
  v2_washi_andon_table_lamp: {
    shortLabel: '桌上行燈',
    costLabel: '¥0 · 1×1m',
    descZh: '和紙木座柔和暖光小燈，可疊放於櫃台、茶几或層架',
  },
  v2_ceramic_aroma_diffuser: {
    shortLabel: '白瓷擴香',
    costLabel: '¥0 · 1×1m',
    descZh: '霧面白瓷靜音擴香儀，可擺放於桌面與櫃台營造香氣氛圍',
  },
  v2_hinoki_towel_tray: {
    shortLabel: '毛巾托盤',
    costLabel: '¥0 · 1×1m',
    descZh: '檜木托盤盛裝雙色毛巾與青瓷精油瓶，可置於床鋪或桌面',
  },
  v2_ikebana_moss_planter: {
    shortLabel: '苔玉盆栽',
    costLabel: '¥0 · 1×1m',
    descZh: '青瓷淺缽搭配飽滿京都苔玉與溪石，為桌櫃增添自然綠意',
  },
  v2_woven_linen_floor_rug: {
    shortLabel: '亞麻地毯',
    costLabel: '¥0 · 4×3m',
    descZh: '鼠尾草滾邊編織地墊，不阻擋行走且可承載矮几與立燈',
  },
};

export function resolveShortPropMeta(catalogId: string): {
  shortLabel: string;
  costLabel: string;
  descZh: string;
} {
  const direct = SHORT_PROP_META[catalogId];
  if (direct) return direct;
  const v2 = FURNITURE_V2_BY_ID.get(catalogId);
  if (v2) {
    return {
      shortLabel: v2.labelZh.slice(0, 4),
      costLabel: `¥0 · ${v2.footprintM.sizeX}×${v2.footprintM.sizeZ}m`,
      descZh: `${v2.labelZh}，支援場館自由佈置與空間互動`,
    };
  }
  return {
    shortLabel: '家具物件',
    costLabel: '¥0 · 2×2m',
    descZh: '可自由擺放於私宅地板上的生活家具',
  };
}

export function filterCatalogForVenueTier(
  catalog: ReadonlyArray<BuildSpriteCatalogEntry>,
  tier: BuildVenueTier,
  group: FurnitureGroupTabId = 'all',
  godModeBuild = false
): BuildSpriteCatalogEntry[] {
  return catalog.filter((entry) => {
    if (!matchesFurnitureGroup(entry, group)) return false;
    if (!godModeBuild) {
      const tiers = FURNITURE_V2_BY_ID.get(entry.catalogId)?.venueTiers ?? entry.venueTiers;
      if (tiers && tiers.length > 0 && !tiers.includes(tier)) {
        return false;
      }
    }
    return true;
  });
}

const QUICK_ROOM_NAMES: ReadonlyArray<string> = ['起居廳', '主臥室', '湯浴間', '書房', '玄關'];

const CUTAWAY_OPTIONS: ReadonlyArray<{ id: WallCutawayMode; labelZh: string }> = [
  { id: 'down', labelZh: '全降' },
  { id: 'auto', labelZh: '自動' },
  { id: 'up', labelZh: '全升' },
];

function cloneBuildState(st: SimsBuildState): SimsBuildState {
  const walls: Record<string, WallSegmentSpec> = {};
  for (const [k, v] of Object.entries(st.walls)) walls[k] = { ...v };
  return {
    venueId: st.venueId,
    gridTier: st.gridTier,
    bounds: st.bounds,
    floorCells: new Set(st.floorCells),
    cellRoomIds: st.cellRoomIds ? { ...st.cellRoomIds } : undefined,
    roomNamesBySeed: st.roomNamesBySeed ? { ...st.roomNamesBySeed } : undefined,
    walls,
    roomStylesBySeed: { ...st.roomStylesBySeed },
    props: st.props.map((p) => ({ ...p })),
  };
}

function clampRectMin2x2(
  box: readonly [number, number, number, number],
  bounds?: BuildGridBounds
): [number, number, number, number] {
  const maxX = bounds ? bounds.maxX : GRID_MAX;
  const maxZ = bounds ? bounds.maxZ : GRID_MAX;
  let [x0, z0, x1, z1] = box;
  if (x1 - x0 < 2) {
    if (x0 + 2 <= maxX) x1 = x0 + 2;
    else x0 = x1 - 2;
  }
  if (z1 - z0 < 2) {
    if (z0 + 2 <= maxZ) z1 = z0 + 2;
    else z0 = z1 - 2;
  }
  return [x0, z0, x1, z1];
}

function clampOverlayPx(val: number, minB: number, maxB: number, deadzone = 0.001): number {
  if (minB >= maxB) return (minB + maxB) * 0.5;
  if (Math.abs(val - minB) < deadzone) return minB;
  if (Math.abs(val - maxB) < deadzone) return maxB;
  return Math.min(maxB, Math.max(minB, val));
}

function canPlaceOrStackProp(
  state: SimsBuildState,
  catalogId: string,
  yawDeg: 0 | 90 | 180 | 270,
  wx: number,
  wz: number,
  ignoreInstanceId?: string
): {
  valid: boolean;
  floorY: number;
  hostPropId?: string;
  surfaceKind?: PlacedBuildProp['surfaceKind'];
} {
  const surf = resolveSurfacePlacement(
    state,
    catalogId,
    yawDeg,
    wx,
    wz,
    resolveSpriteMeta,
    ignoreInstanceId
  );
  if (surf.valid) {
    return {
      valid: true,
      floorY: surf.floorY,
      hostPropId: surf.hostPropId,
      surfaceKind: surf.surfaceKind,
    };
  }
  if (canPlacePropAt(state, catalogId, yawDeg, wx, wz, ignoreInstanceId)) {
    return { valid: true, floorY: 0.0 };
  }
  return { valid: false, floorY: 0.0 };
}

function SwatchTextureSquareSvg({
  hex,
  accentHex,
  patternKind,
}: {
  hex: string;
  accentHex?: string;
  patternKind: MaterialPatternKind;
}): ReactElement {
  return (
    <svg viewBox="0 0 40 40" className="w-full h-full block rounded-[9px]" aria-hidden="true">
      <rect x="0" y="0" width="40" height="40" fill={hex} />
      {patternKind === 'wood' && (
        <g stroke="rgba(43,58,66,0.16)" strokeWidth="1.2">
          <line x1="0" y1="8" x2="40" y2="8" />
          <line x1="0" y1="16" x2="40" y2="16" />
          <line x1="0" y1="24" x2="40" y2="24" />
          <line x1="0" y1="32" x2="40" y2="32" />
          <line x1="14" y1="0" x2="14" y2="8" />
          <line x1="27" y1="8" x2="27" y2="16" />
          <line x1="10" y1="16" x2="10" y2="24" />
          <line x1="24" y1="24" x2="24" y2="32" />
        </g>
      )}
      {patternKind === 'slate' && (
        <g stroke="rgba(255,255,255,0.28)" strokeWidth="1.1" fill="none">
          <line x1="0" y1="20" x2="40" y2="20" />
          <line x1="20" y1="0" x2="20" y2="20" />
          <line x1="10" y1="20" x2="10" y2="40" />
          <line x1="30" y1="20" x2="30" y2="40" />
        </g>
      )}
      {patternKind === 'stone' && (
        <g stroke="rgba(255,255,255,0.24)" strokeWidth="1" fill="none">
          <rect x="3" y="4" width="16" height="14" rx="1.5" />
          <rect x="21" y="4" width="16" height="14" rx="1.5" />
          <rect x="3" y="21" width="21" height="15" rx="1.5" />
          <rect x="26" y="21" width="11" height="15" rx="1.5" />
        </g>
      )}
      {patternKind === 'terrazzo' && (
        <g>
          <circle cx="9" cy="11" r="2.1" fill="#B9A690" fillOpacity="0.65" />
          <circle cx="26" cy="9" r="1.6" fill="#7D98A1" fillOpacity="0.55" />
          <circle cx="19" cy="21" r="2.4" fill="#C79E7B" fillOpacity="0.55" />
          <circle cx="31" cy="26" r="2.0" fill="#8C978B" fillOpacity="0.6" />
          <circle cx="11" cy="30" r="1.7" fill="#9E9489" fillOpacity="0.6" />
        </g>
      )}
      {patternKind === 'tatami' && (
        <g stroke="rgba(54,70,58,0.18)" strokeWidth="1">
          <line x1="0" y1="6" x2="40" y2="6" />
          <line x1="0" y1="12" x2="40" y2="12" />
          <line x1="0" y1="18" x2="40" y2="18" />
          <line x1="0" y1="24" x2="40" y2="24" />
          <line x1="0" y1="30" x2="40" y2="30" />
          <rect x="0" y="34" width="40" height="6" fill="rgba(54,70,58,0.24)" stroke="none" />
        </g>
      )}
      {patternKind === 'wainscot' && (
        <g>
          <rect x="0" y="21" width="40" height="19" fill={accentHex ?? '#CFAF86'} />
          <line x1="0" y1="21" x2="40" y2="21" stroke="rgba(90,68,42,0.35)" strokeWidth="1.4" />
          <g stroke="rgba(90,68,42,0.22)" strokeWidth="1.1">
            <line x1="8" y1="22" x2="8" y2="40" />
            <line x1="16" y1="22" x2="16" y2="40" />
            <line x1="24" y1="22" x2="24" y2="40" />
            <line x1="32" y1="22" x2="32" y2="40" />
          </g>
        </g>
      )}
      {patternKind === 'plaster' && (
        <path
          d="M6 10h8M22 15h10M9 26h12M25 32h7"
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

function OpeningPresetThumbSvg({ presetId }: { presetId: OpeningPresetId }): ReactElement {
  const isDoor = presetId === 'door_1m' || presetId === 'door_2m';
  const isTwoWide = presetId === 'door_2m' || presetId === 'win_2m' || presetId === 'win_tall_2m';
  const x0 = isTwoWide ? 7 : 14;
  const w = isTwoWide ? 30 : 16;

  if (isDoor) {
    return (
      <svg viewBox="0 0 44 44" className="w-full h-full rounded-[9px]" aria-hidden="true">
        <rect width="44" height="44" rx="7" fill="#F6F3ED" />
        <rect x="2" y="34" width="40" height="8" rx="2" fill="#E3D2BA" />
        <rect x={x0} y="8" width={w} height="28" rx="1.6" fill="#B5916B" stroke="#7A5D41" strokeWidth="1.3" />
        <rect x={x0 + 2} y="10" width={w - 4} height="25.5" rx="1" fill="#FBF8F3" />
        {isTwoWide && <line x1="22" y1="10" x2="22" y2="35.5" stroke="#B5916B" strokeWidth="1.2" />}
        <circle cx={x0 + w - 4.2} cy="23.5" r="1.2" fill="#8C6D4F" />
        {isTwoWide && <circle cx={x0 + 4.2} cy="23.5" r="1.2" fill="#8C6D4F" />}
      </svg>
    );
  }

  const yTop = presetId === 'win_tall_2m' ? 7 : presetId === 'win_high_1m' ? 8 : 10;
  const h = presetId === 'win_tall_2m' ? 28 : presetId === 'win_high_1m' ? 12 : 20;

  return (
    <svg viewBox="0 0 44 44" className="w-full h-full rounded-[9px]" aria-hidden="true">
      <rect width="44" height="44" rx="7" fill="#F5F3EE" />
      <rect x="2" y="35" width="40" height="7" rx="2" fill="#E6DAC8" />
      <rect x={x0} y={yTop} width={w} height={h} rx="1.6" fill="#A98561" stroke="#7A5D41" strokeWidth="1.25" />
      <rect x={x0 + 2} y={yTop + 2} width={w - 4} height={h - 4} rx="1" fill="#D5E9F0" />
      <path
        d={`M${x0 + 3} ${yTop + h - 3} L${x0 + w - 4} ${yTop + 3}`}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {isTwoWide && <line x1="22" y1={yTop + 1.5} x2="22" y2={yTop + h - 1.5} stroke="#A98561" strokeWidth="1.35" />}
    </svg>
  );
}

export function WallPreviewTogglePill({
  settings,
  onChangeSettings,
  compact = false,
}: {
  settings: Pick<BuildShadingSettings, 'wallCutaway' | 'interiorCutaway'>;
  onChangeSettings: (patch: Partial<BuildShadingSettings>) => void;
  compact?: boolean;
}): ReactElement {
  const currentCutawayOption = CUTAWAY_OPTIONS.find((c) => c.id === settings.wallCutaway) ?? CUTAWAY_OPTIONS[1];
  const effectiveInteriorCutaway = settings.wallCutaway === 'auto' && settings.interiorCutaway;

  const handleCycleWallCutaway = () => {
    const idx = CUTAWAY_OPTIONS.findIndex((c) => c.id === settings.wallCutaway);
    const nextOpt = CUTAWAY_OPTIONS[(idx >= 0 ? idx + 1 : 0) % CUTAWAY_OPTIONS.length];
    onChangeSettings({ wallCutaway: nextOpt.id });
  };

  const handleToggleInteriorCutaway = () => {
    if (effectiveInteriorCutaway) {
      onChangeSettings({ interiorCutaway: false });
    } else {
      onChangeSettings({ wallCutaway: 'auto', interiorCutaway: true });
    }
  };

  const btnSize = compact ? 'w-6 h-6' : 'w-7 h-7';
  const pillH = compact ? 'h-7 px-0.5' : 'h-9 px-1';

  return (
    <div
      data-build-wall-preview-pill="true"
      onPointerDown={(e) => e.stopPropagation()}
      className={`${pillH} rounded-full border flex items-center gap-0.5 pointer-events-auto`}
      style={{
        backgroundColor: 'var(--nagi-glass-strong-bg)',
        backdropFilter: 'blur(var(--nagi-glass-blur))',
        WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
        borderColor: 'var(--nagi-glass-border)',
        boxShadow: 'var(--nagi-glass-shadow)',
      }}
    >
      <button
        type="button"
        data-build-wall-cycle="true"
        data-wall-mode={settings.wallCutaway}
        aria-label={`牆體視角：${currentCutawayOption.labelZh}`}
        onClick={handleCycleWallCutaway}
        className={`${btnSize} rounded-full flex flex-col items-center justify-center gap-[1.5px] cursor-pointer transition active:scale-95 hover:bg-slate-900/6`}
        style={{ color: 'var(--nagi-ink)' }}
      >
        {settings.wallCutaway === 'down' ? (
          <WallDownIcon size={compact ? 12 : 13} />
        ) : settings.wallCutaway === 'up' ? (
          <WallUpIcon size={compact ? 12 : 13} />
        ) : (
          <WallAutoIcon size={compact ? 12 : 13} />
        )}
        <span className="flex items-center gap-[2px]" aria-hidden="true">
          {CUTAWAY_OPTIONS.map((opt, idx) => {
            const activeIdx = CUTAWAY_OPTIONS.findIndex((c) => c.id === settings.wallCutaway);
            const lit = idx <= (activeIdx >= 0 ? activeIdx : 1);
            return (
              <span
                key={opt.id}
                className="w-[3px] h-[3px] rounded-full transition-colors"
                style={{
                  backgroundColor: lit ? 'var(--nagi-positive)' : 'rgba(15,23,42,0.18)',
                }}
              />
            );
          })}
        </span>
      </button>
      <span className="w-[1px] h-3.5 bg-slate-900/10 shrink-0" />
      <button
        type="button"
        data-build-interior-cutaway="true"
        data-interior-active={effectiveInteriorCutaway ? 'true' : 'false'}
        aria-label={`隔間剖面：${effectiveInteriorCutaway ? '開' : '關'}`}
        onClick={handleToggleInteriorCutaway}
        className={`${btnSize} rounded-full flex items-center justify-center cursor-pointer transition active:scale-95 ${
          effectiveInteriorCutaway ? '' : 'hover:bg-slate-900/6'
        }`}
        style={{
          backgroundColor: effectiveInteriorCutaway ? 'var(--nagi-positive)' : 'transparent',
          color: effectiveInteriorCutaway ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
        }}
      >
        <WallPartitionIcon size={compact ? 12.5 : 14} />
      </button>
    </div>
  );
}

export interface HomeBuildController {
  activeTab: MobileBuildTab;
  setActiveTab: (tab: MobileBuildTab) => void;
  activeTool: BuildToolKind;
  furnitureGroup: FurnitureGroupTabId;
  setFurnitureGroup: (g: FurnitureGroupTabId) => void;
  filteredCatalog: ReadonlyArray<BuildSpriteCatalogEntry>;
  venueGridBounds: BuildGridBounds;
  buildWalls: Readonly<Record<string, WallSegmentSpec>>;
  openingKind: 'door' | 'window';
  setOpeningKind: (kind: 'door' | 'window') => void;
  selectedOpeningPresetId: OpeningPresetId;
  setSelectedOpeningPresetId: (id: OpeningPresetId) => void;
  materialTarget: 'wall' | 'floor';
  setMaterialTarget: (t: 'wall' | 'floor') => void;
  paintWallMat: WallMatId;
  setPaintWallMat: (m: WallMatId) => void;
  paintFloorMat: FloorMatId;
  setPaintFloorMat: (m: FloorMatId) => void;
  selectedCatalogId: string;
  selectedYawDeg: 0 | 90 | 180 | 270;
  selectedPropId: string | null;
  selectedProp: PlacedBuildProp | null;
  isSelectedPropValid: boolean;
  deleteGuardShakeNonce: number;
  selectedOpeningId: string | null;
  selectedOpeningMeta: {
    openingId: string;
    kind: 'door' | 'window';
    presetId: OpeningPresetId;
    span: 1 | 2;
    canToggleSpan: boolean;
    wx: number;
    wy: number;
    wz: number;
  } | null;
  selectedRoomId: string | null;
  selectedRoom: DetectedRoomRegion | null;
  pendingRoomBox: readonly [number, number, number, number] | null;
  rooms: ReadonlyArray<DetectedRoomRegion>;
  isMovingSelected: boolean;
  isGizmoDragging: boolean;
  hoverCursor: BuildOverlayCursor | null;
  roomDragBox: readonly [number, number, number, number] | null;
  wallDragLines: ReadonlyArray<WallDragSegment>;
  canUndo: boolean;
  canRedo: boolean;
  isDirty: boolean;
  handleUndo: () => void;
  handleRedo: () => void;
  handleResetToEntry: () => void;
  handleDiscardChanges: () => void;
  resetHistory: () => void;
  applyPreset: (presetId: HomeLoftPresetId) => void;
  handleSelectCatalogItem: (catalogId: string) => void;
  handleRotateAction: () => void;
  handleToggleMoveMode: () => void;
  handleCloneSelectedProp: () => void;
  handleConfirmProp: () => void;
  handleDeleteSelectedProp: () => void;
  handleCancelProp: () => void;
  beginGizmoMove: (propId: string) => void;
  moveGizmoTo: (cursor: BuildOverlayCursor | null) => void;
  endGizmoMove: () => void;
  handleToggleOpeningKind: () => void;
  handleToggleOpeningSpan: () => void;
  handleDeleteSelectedOpening: () => void;
  handleConfirmOpening: () => void;
  handleConfirmRoomBox: () => void;
  handleCancelRoomBox: () => void;
  handleSelectRoom: (roomId: string) => void;
  handleRenameRoom: (seedKey: string, nextName: string) => void;
  handleDemolishSelectedRoom: () => void;
  handleApplyMaterialToRoom: (roomSeedKey?: string) => void;
  handleConfirmRoom: () => void;
  prepareCleanStateForExit: () => SimsBuildState;
  handlePointerDown: (cursor: BuildOverlayCursor, button: number, shiftKey: boolean) => boolean | void;
  handlePointerMove: (cursor: BuildOverlayCursor | null) => void;
  handlePointerUp: (cursor?: BuildOverlayCursor | null, button?: number) => void;
}

export function useHomeBuildController({
  buildState,
  rooms,
  cellToRoom,
  onUpdateBuildState,
  onChangePresetId,
  venueId = 'ginza_boss_loft',
  godModeBuild = false,
}: {
  buildState: SimsBuildState;
  rooms: ReadonlyArray<DetectedRoomRegion>;
  cellToRoom: Map<string, DetectedRoomRegion>;
  onUpdateBuildState: (updater: (prev: SimsBuildState) => SimsBuildState) => void;
  onChangePresetId?: (id: string) => void;
  venueId?: string;
  godModeBuild?: boolean;
}): HomeBuildController {
  const [activeTab, setActiveTabState] = useState<MobileBuildTab>('select');
  const [activeTool, setActiveToolState] = useState<BuildToolKind>('select');
  const [furnitureGroup, setFurnitureGroup] = useState<FurnitureGroupTabId>('all');
  const [selectedOpeningPresetId, setSelectedOpeningPresetId] = useState<OpeningPresetId>('door_1m');
  const openingKind = resolveOpeningPresetItem(selectedOpeningPresetId).kind;
  const setOpeningKind = useCallback((kind: 'door' | 'window') => {
    setSelectedOpeningPresetId(kind === 'door' ? 'door_2m' : 'win_2m');
  }, []);
  const [materialTarget, setMaterialTarget] = useState<'wall' | 'floor'>('wall');
  const [paintWallMat, setPaintWallMat] = useState<WallMatId>('oat_plaster');
  const [paintFloorMat, setPaintFloorMat] = useState<FloorMatId>('natural_oak');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>(BUILD_CATALOG[0]?.catalogId ?? '');
  const [selectedYawDeg, setSelectedYawDeg] = useState<0 | 90 | 180 | 270>(0);

  const [selectedPropId, setSelectedPropId] = useState<string | null>(null);
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [pendingRoomBox, setPendingRoomBox] = useState<readonly [number, number, number, number] | null>(null);

  const [isMovingSelected, setIsMovingSelected] = useState<boolean>(false);
  const [isGizmoDragging, setIsGizmoDragging] = useState<boolean>(false);
  const [deleteGuardShakeNonce, setDeleteGuardShakeNonce] = useState<number>(0);
  const [hoverCursor, setHoverCursor] = useState<BuildOverlayCursor | null>(null);
  const [roomDragBox, setRoomDragBox] = useState<readonly [number, number, number, number] | null>(null);

  const [undoStack, setUndoStack] = useState<SimsBuildState[]>([]);
  const [redoStack, setRedoStack] = useState<SimsBuildState[]>([]);
  const [isDirtyFlag, setIsDirtyFlag] = useState<boolean>(false);
  const propSeqRef = useRef<number>(30);
  const entrySnapshotRef = useRef<SimsBuildState | null>(null);
  const activeTabRef = useRef<MobileBuildTab>(activeTab);
  activeTabRef.current = activeTab;

  const effectiveVenueId = buildState.venueId ?? venueId;
  const venueGridBounds = useMemo(
    () => buildState.bounds ?? resolveVenueGridBounds(effectiveVenueId, buildState.gridTier),
    [buildState.bounds, buildState.gridTier, effectiveVenueId]
  );

  const filteredCatalog = useMemo(
    () =>
      filterCatalogForVenueTier(
        BUILD_CATALOG,
        venueGridBounds.tier,
        furnitureGroup,
        godModeBuild
      ),
    [furnitureGroup, godModeBuild, venueGridBounds.tier]
  );

  // Seed essential locks once on initial build state if not yet tagged
  useEffect(() => {
    const locked = propagateEssentialLocks(buildState, effectiveVenueId);
    if (!entrySnapshotRef.current) {
      entrySnapshotRef.current = cloneBuildState(locked);
    }
    if (locked !== buildState) {
      onUpdateBuildState(() => locked);
    }
  }, [buildState, effectiveVenueId, onUpdateBuildState]);
  const pendingSnapshotRef = useRef<{
    instanceId: string;
    isNew: boolean;
    wx: number;
    wz: number;
    floorY: number;
    hostPropId?: string;
    surfaceKind?: PlacedBuildProp['surfaceKind'];
    yawDeg: 0 | 90 | 180 | 270;
  } | null>(null);

  const tapCandidateRef = useRef<{
    kind: 'prop';
    propId: string;
  } | null>(null);

  const gizmoDragRef = useRef<{
    active: boolean;
    propId: string;
    preDragState: SimsBuildState;
  } | null>(null);

  const dragStartRef = useRef<{
    kind: 'room' | 'move_prop' | null;
    gx: number;
    gz: number;
    propId?: string;
    preDragState?: SimsBuildState;
  }>({ kind: null, gx: 0, gz: 0 });

  const buildStateRef = useRef(buildState);
  buildStateRef.current = buildState;

  const selectedProp = useMemo(
    () => buildState.props.find((p) => p.instanceId === selectedPropId) ?? null,
    [buildState.props, selectedPropId]
  );

  const isSelectedPropValid = useMemo(() => {
    if (!selectedProp) return true;
    return canPlaceOrStackProp(
      buildState,
      selectedProp.catalogId,
      selectedProp.yawDeg,
      selectedProp.wx,
      selectedProp.wz,
      selectedProp.instanceId
    ).valid;
  }, [buildState, selectedProp]);

  const revertInvalidPendingProp = useCallback(
    (source: SimsBuildState = buildStateRef.current): SimsBuildState => {
      const snap = pendingSnapshotRef.current;
      if (!selectedPropId || !snap || snap.instanceId !== selectedPropId) return source;
      const cur = source.props.find((p) => p.instanceId === selectedPropId);
      if (!cur) return source;
      const ok = canPlaceOrStackProp(
        source,
        cur.catalogId,
        cur.yawDeg,
        cur.wx,
        cur.wz,
        cur.instanceId
      ).valid;
      if (ok) return source;
      if (snap.isNew) {
        return { ...source, props: source.props.filter((p) => p.instanceId !== snap.instanceId) };
      }
      return {
        ...source,
        props: source.props.map((p) =>
          p.instanceId === snap.instanceId
            ? {
                ...p,
                wx: snap.wx,
                wz: snap.wz,
                floorY: snap.floorY,
                hostPropId: snap.hostPropId,
                surfaceKind: snap.surfaceKind,
                yawDeg: snap.yawDeg,
              }
            : p
        ),
      };
    },
    [selectedPropId]
  );

  const commitOrRevertPendingBeforeSwitch = useCallback(() => {
    if (selectedPropId && !isSelectedPropValid) {
      onUpdateBuildState((prev) => revertInvalidPendingProp(prev));
    }
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setSelectedPropId(null);
  }, [isSelectedPropValid, onUpdateBuildState, revertInvalidPendingProp, selectedPropId]);

  const pushUndoSnapshot = useCallback((snap: SimsBuildState = buildStateRef.current) => {
    setUndoStack((prev) => [...prev.slice(-24), cloneBuildState(snap)]);
    setRedoStack([]);
    setIsDirtyFlag(true);
  }, []);

  const resetHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
    setIsDirtyFlag(false);
    entrySnapshotRef.current = cloneBuildState(propagateEssentialLocks(buildStateRef.current, effectiveVenueId));
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setPendingRoomBox(null);
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    pendingSnapshotRef.current = null;
    setActiveTabState('select');
    setActiveToolState('select');
  }, [effectiveVenueId]);

  const handleResetToEntry = useCallback(() => {
    const base = entrySnapshotRef.current
      ? cloneBuildState(entrySnapshotRef.current)
      : propagateEssentialLocks(createHomeLoftPresetState('loft_standard'), effectiveVenueId);
    pushUndoSnapshot();
    onUpdateBuildState(() => base);
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setPendingRoomBox(null);
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    pendingSnapshotRef.current = null;
    setActiveTabState('select');
    setActiveToolState('select');
  }, [effectiveVenueId, onUpdateBuildState, pushUndoSnapshot]);

  const handleDiscardChanges = useCallback(() => {
    const base = entrySnapshotRef.current
      ? cloneBuildState(entrySnapshotRef.current)
      : propagateEssentialLocks(buildStateRef.current, effectiveVenueId);
    onUpdateBuildState(() => base);
    setUndoStack([]);
    setRedoStack([]);
    setIsDirtyFlag(false);
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setPendingRoomBox(null);
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    pendingSnapshotRef.current = null;
    setActiveTabState('select');
    setActiveToolState('select');
  }, [effectiveVenueId, onUpdateBuildState]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), cloneBuildState(buildStateRef.current)]);
      onUpdateBuildState(() => cloneBuildState(target));
      setSelectedPropId(null);
      setSelectedOpeningId(null);
      setSelectedRoomId(null);
      setPendingRoomBox(null);
      setIsMovingSelected(false);
      setIsGizmoDragging(false);
      pendingSnapshotRef.current = null;
      return prev.slice(0, -1);
    });
  }, [onUpdateBuildState]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), cloneBuildState(buildStateRef.current)]);
      onUpdateBuildState(() => cloneBuildState(target));
      setSelectedPropId(null);
      setSelectedOpeningId(null);
      setSelectedRoomId(null);
      setPendingRoomBox(null);
      setIsMovingSelected(false);
      setIsGizmoDragging(false);
      pendingSnapshotRef.current = null;
      return prev.slice(0, -1);
    });
  }, [onUpdateBuildState]);

  const setActiveTab = useCallback(
    (tab: MobileBuildTab) => {
      commitOrRevertPendingBeforeSwitch();
      setSelectedOpeningId(null);
      setPendingRoomBox(null);
      if (tab !== 'select' && activeTabRef.current === tab) {
        setActiveTabState('select');
        setActiveToolState('select');
        return;
      }
      setActiveTabState(tab);
      if (tab === 'select') {
        setActiveToolState('select');
      } else if (tab === 'room') {
        setSelectedRoomId(null);
        setActiveToolState('draw_room');
      } else if (tab === 'opening') {
        setSelectedRoomId(null);
        setActiveToolState('opening');
      } else if (tab === 'material') {
        setActiveToolState('room_paint');
      } else if (tab === 'furniture') {
        setSelectedRoomId(null);
        setActiveToolState('place_prop');
      }
    },
    [commitOrRevertPendingBeforeSwitch]
  );

  const selectedOpeningMeta = useMemo(() => {
    if (!selectedOpeningId) return null;
    const segs = Object.values(buildState.walls).filter(
      (w) => w.kind !== 'solid' && (w.openingId === selectedOpeningId || w.id === selectedOpeningId)
    );
    if (segs.length === 0) return null;
    const f0 = segs[0];
    const resolved = resolveOpeningMeta(f0);
    const s0 = Math.min(...segs.map((w) => w.s));
    const s1 = Math.max(...segs.map((w) => w.s)) + 1;
    const mid = 0.5 * (s0 + s1);
    const span: 1 | 2 = segs.length >= 2 || resolved.span === 2 ? 2 : 1;
    const canExpand =
      span === 1 &&
      (buildState.walls[wallId(f0.axis, f0.c, f0.s + 1)]?.kind === 'solid' ||
        buildState.walls[wallId(f0.axis, f0.c, f0.s - 1)]?.kind === 'solid');
    return {
      openingId: selectedOpeningId,
      kind: f0.kind as 'door' | 'window',
      presetId: resolved.id,
      span,
      canToggleSpan: span === 2 ? segs.length >= 2 : canExpand,
      wx: f0.axis === 'x' ? f0.c : mid,
      wy: resolved.topY,
      wz: f0.axis === 'x' ? mid : f0.c,
    };
  }, [buildState.walls, selectedOpeningId]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId]
  );

  const hitTestProp = useCallback(
    (wx: number, wz: number): PlacedBuildProp | null => {
      for (let i = buildState.props.length - 1; i >= 0; i--) {
        const p = buildState.props[i];
        const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
        if (!meta) continue;
        const hx = Math.max(0.7, meta.sizeX_m * 0.5);
        const hz = Math.max(0.7, meta.sizeZ_m * 0.5);
        if (Math.abs(wx - p.wx) <= hx && Math.abs(wz - p.wz) <= hz) {
          return p;
        }
      }
      return null;
    },
    [buildState.props]
  );

  const applyPreset = useCallback(
    (presetId: HomeLoftPresetId) => {
      pushUndoSnapshot();
      const next = propagateEssentialLocks(createHomeLoftPresetState(presetId), effectiveVenueId);
      onUpdateBuildState(() => next);
      onChangePresetId?.(presetId);
      setSelectedPropId(null);
      setSelectedOpeningId(null);
      setSelectedRoomId(null);
      setPendingRoomBox(null);
      setIsMovingSelected(false);
      setIsGizmoDragging(false);
      pendingSnapshotRef.current = null;
    },
    [effectiveVenueId, onChangePresetId, onUpdateBuildState, pushUndoSnapshot]
  );

  const handleSelectCatalogItem = useCallback((catalogId: string) => {
    setSelectedCatalogId(catalogId);
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    setActiveTabState('furniture');
    setActiveToolState('place_prop');
  }, []);

  // Requirement 3: ALWAYS allow rotation `+90°` even if invalid midway (lets user double-tap to 180°!)
  const handleRotateAction = useCallback(() => {
    if (activeTool === 'select' && selectedProp) {
      const nextYaw = (((selectedProp.yawDeg + 90) % 360) as 0 | 90 | 180 | 270);
      if (isSelectedPropValid) {
        pushUndoSnapshot();
      }
      onUpdateBuildState((prev) => ({
        ...prev,
        props: prev.props.map((p) =>
          p.instanceId === selectedProp.instanceId ? { ...p, yawDeg: nextYaw } : p
        ),
      }));
    } else {
      setSelectedYawDeg((y) => (((y + 90) % 360) as 0 | 90 | 180 | 270));
    }
  }, [activeTool, isSelectedPropValid, onUpdateBuildState, pushUndoSnapshot, selectedProp]);

  const handleToggleMoveMode = useCallback(() => {
    if (!selectedPropId) return;
    setIsMovingSelected((v) => !v);
  }, [selectedPropId]);

  const handleConfirmProp = useCallback(() => {
    if (!isSelectedPropValid) return;
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    setSelectedPropId(null);
  }, [isSelectedPropValid]);

  const handleDeleteSelectedProp = useCallback(() => {
    if (!selectedPropId) return;
    const target = buildStateRef.current.props.find((p) => p.instanceId === selectedPropId);
    if (target?.lockedEssential) {
      setDeleteGuardShakeNonce((n) => n + 1);
      return;
    }
    pushUndoSnapshot();
    onUpdateBuildState((prev) => ({
      ...prev,
      props: prev.props
        .filter((p) => p.instanceId !== selectedPropId)
        .map((p) =>
          p.hostPropId === selectedPropId
            ? { ...p, hostPropId: undefined, surfaceKind: undefined, floorY: 0.0 }
            : p
        ),
    }));
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    setSelectedPropId(null);
  }, [onUpdateBuildState, pushUndoSnapshot, selectedPropId]);

  const handleCloneSelectedProp = useCallback(() => {
    if (!selectedProp) return;
    const st = buildStateRef.current;
    const meta = resolveSpriteMeta(selectedProp.catalogId, selectedProp.yawDeg);
    const step = 0.5;
    const maxRing = 7;
    let foundSpot: {
      wx: number;
      wz: number;
      floorY: number;
      hostPropId?: string;
      surfaceKind?: PlacedBuildProp['surfaceKind'];
    } | null = null;

    const minDelta = meta ? Math.max(0.5, Math.ceil(Math.min(meta.sizeX_m, meta.sizeZ_m) * 2) * 0.5) : 1.0;
    for (let ring = 1; ring <= maxRing && !foundSpot; ring += 1) {
      const d = Math.max(minDelta, ring * step);
      const candidates: Array<[number, number]> = [
        [selectedProp.wx + d, selectedProp.wz],
        [selectedProp.wx - d, selectedProp.wz],
        [selectedProp.wx, selectedProp.wz + d],
        [selectedProp.wx, selectedProp.wz - d],
        [selectedProp.wx + d, selectedProp.wz + d],
        [selectedProp.wx - d, selectedProp.wz + d],
        [selectedProp.wx + d, selectedProp.wz - d],
        [selectedProp.wx - d, selectedProp.wz - d],
      ];
      for (const [cx, cz] of candidates) {
        const snx = Math.round(cx * 2) * 0.5;
        const snz = Math.round(cz * 2) * 0.5;
        const res = canPlaceOrStackProp(st, selectedProp.catalogId, selectedProp.yawDeg, snx, snz);
        if (res.valid) {
          foundSpot = {
            wx: snx,
            wz: snz,
            floorY: res.floorY,
            hostPropId: res.hostPropId,
            surfaceKind: res.surfaceKind,
          };
          break;
        }
      }
    }

    if (foundSpot) {
      pushUndoSnapshot();
      propSeqRef.current += 1;
      const newId = `prop_${Date.now().toString(36)}_${propSeqRef.current}`;
      const nextProp: PlacedBuildProp = {
        instanceId: newId,
        catalogId: selectedProp.catalogId,
        yawDeg: selectedProp.yawDeg,
        wx: foundSpot.wx,
        wz: foundSpot.wz,
        floorY: foundSpot.floorY,
        hostPropId: foundSpot.hostPropId,
        surfaceKind: foundSpot.surfaceKind,
        lockedEssential: false,
      };
      onUpdateBuildState((prev) => ({
        ...prev,
        props: [...prev.props, nextProp],
      }));
      pendingSnapshotRef.current = {
        instanceId: newId,
        isNew: true,
        wx: nextProp.wx,
        wz: nextProp.wz,
        floorY: nextProp.floorY,
        hostPropId: nextProp.hostPropId,
        surfaceKind: nextProp.surfaceKind,
        yawDeg: nextProp.yawDeg,
      };
      setSelectedPropId(newId);
      setIsMovingSelected(false);
      setIsGizmoDragging(false);
      onChangePresetId?.('custom');
      return;
    }

    // Fallback: enter continuous place_prop mode with cloned catalogId & yawDeg
    setSelectedCatalogId(selectedProp.catalogId);
    setSelectedYawDeg(selectedProp.yawDeg);
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    setActiveTabState('furniture');
    setActiveToolState('place_prop');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedProp]);

  const handleCancelProp = useCallback(() => {
    const snap = pendingSnapshotRef.current;
    if (snap && snap.instanceId === selectedPropId) {
      if (snap.isNew) {
        onUpdateBuildState((prev) => ({
          ...prev,
          props: prev.props.filter((p) => p.instanceId !== snap.instanceId),
        }));
      } else {
        onUpdateBuildState((prev) => ({
          ...prev,
          props: prev.props.map((p) =>
            p.instanceId === snap.instanceId
              ? {
                  ...p,
                  wx: snap.wx,
                  wz: snap.wz,
                  floorY: snap.floorY,
                  hostPropId: snap.hostPropId,
                  surfaceKind: snap.surfaceKind,
                  yawDeg: snap.yawDeg,
                }
              : p
          ),
        }));
      }
    }
    pendingSnapshotRef.current = null;
    setIsMovingSelected(false);
    setIsGizmoDragging(false);
    setSelectedPropId(null);
  }, [onUpdateBuildState, selectedPropId]);

  const movePropWithStackTo = useCallback(
    (propId: string, snx: number, snz: number) => {
      onUpdateBuildState((prev) => {
        const target = prev.props.find((p) => p.instanceId === propId);
        if (!target) return prev;
        const placed = canPlaceOrStackProp(prev, target.catalogId, target.yawDeg, snx, snz, target.instanceId);
        if (!placed.valid) return prev;
        const dx = snx - target.wx;
        const dz = snz - target.wz;
        if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4 && Math.abs(target.floorY - placed.floorY) < 1e-4) {
          return prev;
        }
        return {
          ...prev,
          props: prev.props.map((p) => {
            if (p.instanceId === propId) {
              return {
                ...p,
                wx: snx,
                wz: snz,
                floorY: placed.floorY,
                hostPropId: placed.hostPropId,
                surfaceKind: placed.surfaceKind,
              };
            }
            if (p.hostPropId === propId) {
              return {
                ...p,
                wx: p.wx + dx,
                wz: p.wz + dz,
                floorY: Number((p.floorY + (placed.floorY - target.floorY)).toFixed(3)),
              };
            }
            return p;
          }),
        };
      });
    },
    [onUpdateBuildState]
  );

  const beginGizmoMove = useCallback((propId: string) => {
    const target = buildStateRef.current.props.find((p) => p.instanceId === propId);
    if (!target) return;
    if (pendingSnapshotRef.current?.instanceId !== propId) {
      pendingSnapshotRef.current = {
        instanceId: target.instanceId,
        isNew: false,
        wx: target.wx,
        wz: target.wz,
        floorY: target.floorY,
        hostPropId: target.hostPropId,
        surfaceKind: target.surfaceKind,
        yawDeg: target.yawDeg,
      };
    }
    gizmoDragRef.current = {
      active: true,
      propId,
      preDragState: cloneBuildState(buildStateRef.current),
    };
    setIsGizmoDragging(true);
    setIsMovingSelected(false);
  }, []);

  const moveGizmoTo = useCallback(
    (cursor: BuildOverlayCursor | null) => {
      if (!cursor || !gizmoDragRef.current?.active) return;
      const snx = Math.round(cursor.wx * 2) * 0.5;
      const snz = Math.round(cursor.wz * 2) * 0.5;
      movePropWithStackTo(gizmoDragRef.current.propId, snx, snz);
    },
    [movePropWithStackTo]
  );

  const endGizmoMove = useCallback(() => {
    const gd = gizmoDragRef.current;
    if (gd?.active) {
      const before = gd.preDragState.props.find((p) => p.instanceId === gd.propId);
      const after = buildStateRef.current.props.find((p) => p.instanceId === gd.propId);
      if (before && after && (Math.abs(before.wx - after.wx) > 1e-3 || Math.abs(before.wz - after.wz) > 1e-3)) {
        pushUndoSnapshot(gd.preDragState);
      }
    }
    gizmoDragRef.current = null;
    setIsGizmoDragging(false);
  }, [pushUndoSnapshot]);

  // Requirement 2: Toggle kind, resize 1m<->2m span & Delete for selected Door/Window
  const handleToggleOpeningKind = useCallback(() => {
    if (!selectedOpeningId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => {
      const nextWalls = { ...prev.walls };
      for (const [k, w] of Object.entries(nextWalls)) {
        if (w.kind !== 'solid' && (w.openingId === selectedOpeningId || w.id === selectedOpeningId)) {
          const nextKind = w.kind === 'door' ? 'window' : 'door';
          const span = resolveOpeningMeta(w).span;
          const nextPreset: OpeningPresetId =
            nextKind === 'door' ? (span === 1 ? 'door_1m' : 'door_2m') : span === 1 ? 'win_1m' : 'win_2m';
          nextWalls[k] = { ...w, kind: nextKind, openingPresetId: nextPreset, openingSpan: span };
        }
      }
      return { ...prev, walls: nextWalls };
    });
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedOpeningId]);

  const handleToggleOpeningSpan = useCallback(() => {
    if (!selectedOpeningId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => {
      const nextWalls = { ...prev.walls };
      const segs = Object.values(nextWalls)
        .filter((w) => w.kind !== 'solid' && (w.openingId === selectedOpeningId || w.id === selectedOpeningId))
        .sort((a, b) => a.s - b.s);
      if (segs.length === 0) return prev;
      const base = segs[0];
      const opKind = base.kind as 'door' | 'window';
      if (segs.length >= 2) {
        const shrinkPreset: OpeningPresetId = opKind === 'door' ? 'door_1m' : 'win_1m';
        nextWalls[base.id] = {
          ...base,
          openingId: selectedOpeningId,
          openingPart: 0,
          openingSpan: 1,
          openingPresetId: shrinkPreset,
        };
        for (let i = 1; i < segs.length; i++) {
          const rem = segs[i];
          nextWalls[rem.id] = { id: rem.id, axis: rem.axis, c: rem.c, s: rem.s, kind: 'solid' };
        }
        return { ...prev, walls: nextWalls };
      }

      const rightSeg = nextWalls[wallId(base.axis, base.c, base.s + 1)];
      const leftSeg = nextWalls[wallId(base.axis, base.c, base.s - 1)];
      const partner = rightSeg?.kind === 'solid' ? rightSeg : leftSeg?.kind === 'solid' ? leftSeg : null;
      if (!partner) return prev;
      const firstSeg = partner.s < base.s ? partner : base;
      const secondSeg = partner.s < base.s ? base : partner;
      const expandPreset: OpeningPresetId = opKind === 'door' ? 'door_2m' : 'win_2m';
      nextWalls[firstSeg.id] = {
        ...firstSeg,
        kind: opKind,
        openingId: selectedOpeningId,
        openingPart: 0,
        openingSpan: 2,
        openingPresetId: expandPreset,
      };
      nextWalls[secondSeg.id] = {
        ...secondSeg,
        kind: opKind,
        openingId: selectedOpeningId,
        openingPart: 1,
        openingSpan: 2,
        openingPresetId: expandPreset,
      };
      return { ...prev, walls: nextWalls };
    });
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedOpeningId]);

  const handleDeleteSelectedOpening = useCallback(() => {
    if (!selectedOpeningId) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => {
      const nextWalls = { ...prev.walls };
      for (const [k, w] of Object.entries(nextWalls)) {
        if (w.openingId === selectedOpeningId || w.id === selectedOpeningId) {
          nextWalls[k] = { id: w.id, axis: w.axis, c: w.c, s: w.s, kind: 'solid' };
        }
      }
      return { ...prev, walls: nextWalls };
    });
    setSelectedOpeningId(null);
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, selectedOpeningId]);

  const handleConfirmOpening = useCallback(() => {
    setSelectedOpeningId(null);
  }, []);

  // Requirement 4: Room preview confirm/cancel & whole-room demolish
  const handleConfirmRoomBox = useCallback(() => {
    if (!pendingRoomBox) return;
    pushUndoSnapshot();
    const { nextState } = commitCarvedRoomRect(
      {
        ...buildStateRef.current,
        venueId: effectiveVenueId,
        gridTier: venueGridBounds.tier,
        bounds: venueGridBounds,
      },
      pendingRoomBox
    );
    onUpdateBuildState(() => nextState);
    onChangePresetId?.('custom');
    setPendingRoomBox(null);
    setActiveTabState('select');
    setActiveToolState('select');
  }, [effectiveVenueId, onChangePresetId, onUpdateBuildState, pendingRoomBox, pushUndoSnapshot, venueGridBounds]);

  const handleCancelRoomBox = useCallback(() => {
    setPendingRoomBox(null);
  }, []);

  const handleSelectRoom = useCallback(
    (roomId: string) => {
      commitOrRevertPendingBeforeSwitch();
      setSelectedOpeningId(null);
      setPendingRoomBox(null);
      setSelectedRoomId(roomId);
      setActiveTabState('select');
      setActiveToolState('select');
    },
    [commitOrRevertPendingBeforeSwitch]
  );

  const handleRenameRoom = useCallback(
    (seedKey: string, nextName: string) => {
      const clean = nextName.trim().slice(0, 8);
      if (!clean) return;
      pushUndoSnapshot();
      onUpdateBuildState((prev) => ({
        ...prev,
        roomNamesBySeed: {
          ...(prev.roomNamesBySeed ?? {}),
          [seedKey]: clean,
        },
      }));
    },
    [onUpdateBuildState, pushUndoSnapshot]
  );

  const handleDemolishSelectedRoom = useCallback(() => {
    if (!selectedRoom || rooms.length <= 1) return;
    pushUndoSnapshot();
    onUpdateBuildState((prev) => demolishWholeRoom(prev, selectedRoom));
    setSelectedRoomId(null);
    onChangePresetId?.('custom');
  }, [onChangePresetId, onUpdateBuildState, pushUndoSnapshot, rooms.length, selectedRoom]);

  const handleApplyMaterialToRoom = useCallback(
    (roomSeedKey?: string) => {
      const target =
        (roomSeedKey ? rooms.find((r) => r.seedKey === roomSeedKey) : null) ??
        selectedRoom ??
        rooms[0];
      if (!target) return;
      pushUndoSnapshot();
      onUpdateBuildState((prev) => ({
        ...prev,
        roomStylesBySeed: {
          ...prev.roomStylesBySeed,
          [target.seedKey]: {
            wallMatId: materialTarget === 'wall' ? paintWallMat : target.wallMatId,
            floorMatId: materialTarget === 'floor' ? paintFloorMat : target.floorMatId,
          },
        },
      }));
      onChangePresetId?.('custom');
    },
    [materialTarget, onChangePresetId, onUpdateBuildState, paintFloorMat, paintWallMat, pushUndoSnapshot, rooms, selectedRoom]
  );

  const handleConfirmRoom = useCallback(() => {
    setSelectedRoomId(null);
  }, []);

  const prepareCleanStateForExit = useCallback((): SimsBuildState => {
    const cleaned = revertInvalidPendingProp(buildStateRef.current);
    if (cleaned !== buildStateRef.current) {
      onUpdateBuildState(() => cleaned);
    }
    pendingSnapshotRef.current = null;
    setSelectedPropId(null);
    setSelectedOpeningId(null);
    setSelectedRoomId(null);
    setPendingRoomBox(null);
    setIsMovingSelected(false);
    return cleaned;
  }, [onUpdateBuildState, revertInvalidPendingProp]);

  const handlePointerDown = useCallback(
    (cursor: BuildOverlayCursor, button: number, _shiftKey: boolean): boolean | void => {
      if (button !== 0) return;

      if (activeTool === 'select') {
        tapCandidateRef.current = null;
        // Explicit move mode (`move_prop` toggled via toolbar button): allow drag/tap placement
        if (isMovingSelected && selectedPropId) {
          dragStartRef.current = {
            kind: 'move_prop',
            gx: cursor.gx,
            gz: cursor.gz,
            propId: selectedPropId,
            preDragState: cloneBuildState(buildState),
          };
          const snx = Math.round(cursor.wx * 2) * 0.5;
          const snz = Math.round(cursor.wz * 2) * 0.5;
          movePropWithStackTo(selectedPropId, snx, snz);
          return true;
        }
        // Tier 1: Furniture Prop — DO NOT start move_prop on pointerdown!
        // Return `false` so WebglSimsBuildCanvas pans on >6px drag and selects on <=6px tap.
        const hitProp = hitTestProp(cursor.wx, cursor.wz);
        if (hitProp) {
          tapCandidateRef.current = { kind: 'prop', propId: hitProp.instanceId };
          return false;
        }

        // Tier 2: Selectable Door or Window on wall
        if (cursor.wallHit) {
          const wh = cursor.wallHit;
          const wSeg = buildState.walls[wallId(wh.axis, wh.c, wh.s)];
          if (wSeg && wSeg.kind !== 'solid') {
            commitOrRevertPendingBeforeSwitch();
            setSelectedRoomId(null);
            setSelectedOpeningId(wSeg.openingId ?? wSeg.id);
            return true;
          }
        }

        // Tier 3: Whole Room Selection on floor click
        const rm = cellToRoom.get(cellKey(cursor.gx, cursor.gz));
        if (rm) {
          commitOrRevertPendingBeforeSwitch();
          setSelectedOpeningId(null);
          setSelectedRoomId((prev) => (prev === rm.id ? null : rm.id));
          return false; // still allows 1-finger drag pan on floor when dragging >= 6px
        }

        commitOrRevertPendingBeforeSwitch();
        setSelectedOpeningId(null);
        setSelectedRoomId(null);
        return false;
      }

      if (activeTool === 'place_prop') {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        const placement = canPlaceOrStackProp(buildState, selectedCatalogId, selectedYawDeg, snx, snz);
        if (placement.valid) {
          pushUndoSnapshot();
          propSeqRef.current += 1;
          const id = `prop_${Date.now().toString(36)}_${propSeqRef.current}`;
          onUpdateBuildState((prev) => ({
            ...prev,
            props: [
              ...prev.props,
              {
                instanceId: id,
                catalogId: selectedCatalogId,
                yawDeg: selectedYawDeg,
                wx: snx,
                wz: snz,
                floorY: placement.floorY,
                hostPropId: placement.hostPropId,
                surfaceKind: placement.surfaceKind,
                lockedEssential: false,
              },
            ],
          }));
          pendingSnapshotRef.current = {
            instanceId: id,
            isNew: true,
            wx: snx,
            wz: snz,
            floorY: placement.floorY,
            hostPropId: placement.hostPropId,
            surfaceKind: placement.surfaceKind,
            yawDeg: selectedYawDeg,
          };
          setIsMovingSelected(false);
          setSelectedPropId(id);
          setSelectedOpeningId(null);
          setSelectedRoomId(null);
          setActiveTabState('select');
          setActiveToolState('select');
          onChangePresetId?.('custom');
        }
        return true;
      }

      if (activeTool === 'draw_room') {
        setPendingRoomBox(null);
        const roomDeadzone = 0.001;
        const gx = clampOverlayPx(cursor.gx, venueGridBounds.minX, venueGridBounds.maxX - 1, roomDeadzone);
        const gz = clampOverlayPx(cursor.gz, venueGridBounds.minZ, venueGridBounds.maxZ - 1, roomDeadzone);
        dragStartRef.current = { kind: 'room', gx, gz, preDragState: cloneBuildState(buildState) };
        setRoomDragBox([gx, gz, gx + 1, gz + 1]);
        return true;
      }

      if (activeTool === 'opening') {
        const hit = cursor.wallHit;
        if (!hit) return true;
        const opItem = resolveOpeningPresetItem(selectedOpeningPresetId);
        const s0 = resolveCenteredOpeningSpan(buildState.walls, hit.axis, hit.c, hit.along, opItem.span);
        if (s0 === null) return true;
        pushUndoSnapshot();
        onUpdateBuildState((prev) => {
          const spanStart = resolveCenteredOpeningSpan(prev.walls, hit.axis, hit.c, hit.along, opItem.span);
          if (spanStart === null) return prev;
          const nextWalls = { ...prev.walls };
          const w0 = nextWalls[wallId(hit.axis, hit.c, spanStart)];
          if (!w0) return prev;
          const oid = `${opItem.id}_${Date.now()}`;
          if (opItem.span === 1) {
            nextWalls[w0.id] = {
              ...w0,
              kind: opItem.kind,
              openingId: oid,
              openingPart: 0,
              openingSpan: 1,
              openingPresetId: opItem.id,
            };
            return { ...prev, walls: nextWalls };
          }
          const w1 = nextWalls[wallId(hit.axis, hit.c, spanStart + 1)];
          if (!w1) return prev;
          nextWalls[w0.id] = {
            ...w0,
            kind: opItem.kind,
            openingId: oid,
            openingPart: 0,
            openingSpan: 2,
            openingPresetId: opItem.id,
          };
          nextWalls[w1.id] = {
            ...w1,
            kind: opItem.kind,
            openingId: oid,
            openingPart: 1,
            openingSpan: 2,
            openingPresetId: opItem.id,
          };
          return { ...prev, walls: nextWalls };
        });
        onChangePresetId?.('custom');
        return true;
      }

      if (activeTool === 'room_paint') {
        const rm = cellToRoom.get(cellKey(cursor.gx, cursor.gz));
        if (rm) {
          setSelectedRoomId(rm.id);
          handleApplyMaterialToRoom(rm.seedKey);
        }
        return true;
      }
    },
    [
      activeTool,
      buildState,
      cellToRoom,
      commitOrRevertPendingBeforeSwitch,
      handleApplyMaterialToRoom,
      hitTestProp,
      isMovingSelected,
      movePropWithStackTo,
      onChangePresetId,
      onUpdateBuildState,
      pushUndoSnapshot,
      selectedCatalogId,
      selectedOpeningPresetId,
      selectedPropId,
      selectedYawDeg,
      venueGridBounds,
    ]
  );

  const handlePointerMove = useCallback(
    (cursor: BuildOverlayCursor | null) => {
      setHoverCursor(cursor);
      if (!cursor) return;
      if (activeTool === 'select' && isMovingSelected && selectedPropId) {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        movePropWithStackTo(selectedPropId, snx, snz);
        return;
      }

      const d = dragStartRef.current;
      if (d.kind === 'room') {
        const roomDeadzone = 0.001;
        const gx = clampOverlayPx(cursor.gx, venueGridBounds.minX, venueGridBounds.maxX - 1, roomDeadzone);
        const gz = clampOverlayPx(cursor.gz, venueGridBounds.minZ, venueGridBounds.maxZ - 1, roomDeadzone);
        setRoomDragBox([Math.min(d.gx, gx), Math.min(d.gz, gz), Math.max(d.gx, gx) + 1, Math.max(d.gz, gz) + 1]);
      } else if (d.kind === 'move_prop' && d.propId) {
        const snx = Math.round(cursor.wx * 2) * 0.5;
        const snz = Math.round(cursor.wz * 2) * 0.5;
        movePropWithStackTo(d.propId, snx, snz);
      }
    },
    [activeTool, isMovingSelected, movePropWithStackTo, selectedPropId, venueGridBounds]
  );

  const handlePointerUp = useCallback(
    (cursor?: BuildOverlayCursor | null) => {
      const tap = tapCandidateRef.current;
      tapCandidateRef.current = null;
      const d = dragStartRef.current;
      if (d.kind === 'room' && roomDragBox) {
        setPendingRoomBox(clampRectMin2x2(roomDragBox, venueGridBounds));
      } else if (d.kind === 'move_prop' && d.propId && d.preDragState) {
        const before = d.preDragState.props.find((p) => p.instanceId === d.propId);
        const after = buildStateRef.current.props.find((p) => p.instanceId === d.propId);
        if (before && after && (Math.abs(before.wx - after.wx) > 1e-3 || Math.abs(before.wz - after.wz) > 1e-3)) {
          pushUndoSnapshot(d.preDragState);
        }
        if (isMovingSelected) {
          setIsMovingSelected(false);
        }
      } else if (tap?.kind === 'prop' && cursor !== null) {
        const hitProp = buildStateRef.current.props.find((p) => p.instanceId === tap.propId);
        if (hitProp) {
          if (selectedPropId && selectedPropId !== hitProp.instanceId && !isSelectedPropValid) {
            onUpdateBuildState((prev) => revertInvalidPendingProp(prev));
          }
          setSelectedOpeningId(null);
          setSelectedRoomId(null);
          if (pendingSnapshotRef.current?.instanceId !== hitProp.instanceId) {
            pendingSnapshotRef.current = {
              instanceId: hitProp.instanceId,
              isNew: false,
              wx: hitProp.wx,
              wz: hitProp.wz,
              floorY: hitProp.floorY,
              hostPropId: hitProp.hostPropId,
              surfaceKind: hitProp.surfaceKind,
              yawDeg: hitProp.yawDeg,
            };
          }
          setSelectedPropId(hitProp.instanceId);
          setIsMovingSelected(false);
        }
      }
      dragStartRef.current = { kind: null, gx: 0, gz: 0 };
      setRoomDragBox(null);
    },
    [
      isMovingSelected,
      isSelectedPropValid,
      onUpdateBuildState,
      pushUndoSnapshot,
      revertInvalidPendingProp,
      roomDragBox,
      selectedPropId,
      venueGridBounds,
    ]
  );

  return {
    activeTab,
    setActiveTab,
    activeTool,
    furnitureGroup,
    setFurnitureGroup,
    filteredCatalog,
    venueGridBounds,
    buildWalls: buildState.walls,
    openingKind,
    setOpeningKind,
    selectedOpeningPresetId,
    setSelectedOpeningPresetId,
    materialTarget,
    setMaterialTarget,
    paintWallMat,
    setPaintWallMat,
    paintFloorMat,
    setPaintFloorMat,
    selectedCatalogId,
    selectedYawDeg,
    selectedPropId,
    selectedProp,
    isSelectedPropValid,
    deleteGuardShakeNonce,
    selectedOpeningId,
    selectedOpeningMeta,
    selectedRoomId,
    selectedRoom,
    pendingRoomBox,
    rooms,
    isMovingSelected,
    isGizmoDragging,
    hoverCursor,
    roomDragBox,
    wallDragLines: [],
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    isDirty: isDirtyFlag || undoStack.length > 0,
    handleUndo,
    handleRedo,
    handleResetToEntry,
    handleDiscardChanges,
    resetHistory,
    applyPreset,
    handleSelectCatalogItem,
    handleRotateAction,
    handleToggleMoveMode,
    handleCloneSelectedProp,
    handleConfirmProp,
    handleDeleteSelectedProp,
    handleCancelProp,
    beginGizmoMove,
    moveGizmoTo,
    endGizmoMove,
    handleToggleOpeningKind,
    handleToggleOpeningSpan,
    handleDeleteSelectedOpening,
    handleConfirmOpening,
    handleConfirmRoomBox,
    handleCancelRoomBox,
    handleSelectRoom,
    handleRenameRoom,
    handleDemolishSelectedRoom,
    handleApplyMaterialToRoom,
    handleConfirmRoom,
    prepareCleanStateForExit,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}

function projectWorldToOverlayPx(
  wx: number,
  wy: number,
  wz: number,
  camera: BuildCameraState,
  stageSize: { w: number; h: number },
  topOffsetPx: number,
  lookY: number,
  bottomReservePx = 138
): { left: number; top: number } {
  const rx = wx - camera.panX;
  const ry = wy - lookY;
  const rz = wz - camera.panZ;
  const vx = 0.70710677 * rx - 0.70710677 * rz;
  const vy = -0.38864663 * rx + 0.8354087 * ry - 0.38864663 * rz;
  const aspect = Math.max(0.25, stageSize.w / Math.max(1, stageSize.h));
  const sxPx = stageSize.w * 0.5 + (vx / (camera.orthoHalfH * aspect)) * stageSize.w * 0.5;
  const syPx = stageSize.h * 0.5 - (vy / camera.orthoHalfH) * stageSize.h * 0.5;
  const overlayDeadzone = 0.001;
  return {
    left: clampOverlayPx(sxPx, 108, stageSize.w - 108, overlayDeadzone),
    top: clampOverlayPx(syPx, topOffsetPx + 58, stageSize.h - bottomReservePx, overlayDeadzone),
  };
}

export function InGameHomeBuildOverlay({
  ctrl,
  presetId,
  settings,
  onChangeSettings,
  camera,
  stageSize,
  topOffsetPx,
  lookY = 1.2,
  onExitBuildMode,
  onDiscardAndExit,
}: {
  ctrl: HomeBuildController;
  presetId: string;
  settings: BuildShadingSettings;
  onChangeSettings: (patch: Partial<BuildShadingSettings>) => void;
  camera: BuildCameraState;
  stageSize: { w: number; h: number };
  topOffsetPx: number;
  lookY?: number;
  onExitBuildMode: () => void;
  onDiscardAndExit?: () => void;
}): ReactElement {
  const [openPopover, setOpenPopover] = useState<'rooms' | 'presets' | 'discard' | null>(null);
  const [editingRoomSeed, setEditingRoomSeed] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [deleteShakeActive, setDeleteShakeActive] = useState<boolean>(false);
  const overlayRootRef = useRef<HTMLDivElement | null>(null);
  const gizmoRafRef = useRef<number>(0);
  const latestGizmoPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (ctrl.deleteGuardShakeNonce <= 0) return;
    setDeleteShakeActive(true);
    const tid = window.setTimeout(() => setDeleteShakeActive(false), 360);
    return () => window.clearTimeout(tid);
  }, [ctrl.deleteGuardShakeNonce]);

  const bottomReservePx =
    ctrl.activeTab === 'furniture'
      ? 282
      : ctrl.activeTab === 'material' || ctrl.activeTab === 'opening'
        ? 214
        : 138;

  const gizmoPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedProp) return null;
    return projectWorldToOverlayPx(
      ctrl.selectedProp.wx,
      ctrl.selectedProp.floorY + 0.15,
      ctrl.selectedProp.wz,
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedProp, lookY, stageSize, topOffsetPx]);

  const propPopoverPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedProp) return null;
    const raw = projectWorldToOverlayPx(
      ctrl.selectedProp.wx,
      ctrl.selectedProp.floorY + 1.55,
      ctrl.selectedProp.wz,
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
    const halfToolbarW = 136;
    const clampedLeft = clampOverlayPx(
      raw.left,
      halfToolbarW,
      Math.max(halfToolbarW, stageSize.w - halfToolbarW),
      0.5
    );
    if (gizmoPos) {
      // Top HUD has Row 1 (topOffsetPx..+36) and Row 2 (topOffsetPx+42..+70); toolbar is ~42px tall anchored at bottom (`-100%`)
      const minTopAbove = topOffsetPx + 120;
      const aboveGizmoTop = gizmoPos.top - 30;
      if (aboveGizmoTop >= minTopAbove) {
        return {
          left: clampedLeft,
          top: clampOverlayPx(raw.top, minTopAbove, aboveGizmoTop, 0.5),
          flipBelow: false,
        };
      }
      // Flip cleanly below the 44px gizmo so it never touches Top HUD Row 1/2
      const maxBelowTop = Math.max(topOffsetPx + 84, stageSize.h - bottomReservePx - 52);
      return {
        left: clampedLeft,
        top: clampOverlayPx(gizmoPos.top + 30, topOffsetPx + 84, maxBelowTop, 0.5),
        flipBelow: true,
      };
    }
    return {
      left: clampedLeft,
      top: clampOverlayPx(raw.top, topOffsetPx + 120, Math.max(topOffsetPx + 120, stageSize.h - bottomReservePx - 12), 0.5),
      flipBelow: false,
    };
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedProp, gizmoPos, lookY, stageSize, topOffsetPx]);

  const handleGizmoPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ctrl.selectedProp) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic test pointer capture failures
    }
    ctrl.beginGizmoMove(ctrl.selectedProp.instanceId);
  };

  const handleGizmoPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ctrl.isGizmoDragging) return;
    e.stopPropagation();
    latestGizmoPtRef.current = { x: e.clientX, y: e.clientY };
    if (gizmoRafRef.current) return;
    gizmoRafRef.current = window.requestAnimationFrame(() => {
      gizmoRafRef.current = 0;
      const pt = latestGizmoPtRef.current;
      const root = overlayRootRef.current;
      if (!pt || !root) return;
      const rect = root.getBoundingClientRect();
      const cur = pickBuildCursor(
        pt.x - rect.left,
        pt.y - rect.top,
        rect.width,
        rect.height,
        camera,
        {
          floorCells: new Set<string>(),
          bounds: ctrl.venueGridBounds,
          walls: ctrl.buildWalls,
          roomStylesBySeed: {},
          props: [],
        },
        settings,
        lookY
      );
      ctrl.moveGizmoTo(cur);
    });
  };

  const handleGizmoPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
    ctrl.endGizmoMove();
  };

  const catalogRows = useMemo(() => {
    const rows: BuildSpriteCatalogEntry[][] = [];
    for (let i = 0; i < ctrl.filteredCatalog.length; i += 3) {
      rows.push(ctrl.filteredCatalog.slice(i, i + 3));
    }
    return rows;
  }, [ctrl.filteredCatalog]);

  const openingPopoverPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedOpeningMeta || ctrl.selectedProp) return null;
    return projectWorldToOverlayPx(
      ctrl.selectedOpeningMeta.wx,
      ctrl.selectedOpeningMeta.wy,
      ctrl.selectedOpeningMeta.wz,
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedOpeningMeta, ctrl.selectedProp, lookY, stageSize, topOffsetPx]);

  const roomPopoverPos = useMemo(() => {
    if (ctrl.activeTool !== 'select' || !ctrl.selectedRoom || ctrl.selectedProp || ctrl.selectedOpeningMeta) return null;
    const [x0, z0, x1, z1] = ctrl.selectedRoom.bounds;
    return projectWorldToOverlayPx(
      0.5 * (x0 + x1),
      0.7,
      0.5 * (z0 + z1),
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.activeTool, ctrl.selectedOpeningMeta, ctrl.selectedProp, ctrl.selectedRoom, lookY, stageSize, topOffsetPx]);

  const pendingRoomPos = useMemo(() => {
    if (!ctrl.pendingRoomBox) return null;
    const [x0, z0, x1, z1] = ctrl.pendingRoomBox;
    return projectWorldToOverlayPx(
      0.5 * (x0 + x1),
      1.6,
      0.5 * (z0 + z1),
      camera,
      stageSize,
      topOffsetPx,
      lookY,
      bottomReservePx
    );
  }, [bottomReservePx, camera, ctrl.pendingRoomBox, lookY, stageSize, topOffsetPx]);

  const allRoomsConnected = ctrl.rooms.every((r) => r.hasDoorAccess);
  const roomCountLabel = formatBuildRoomCountLabel(ctrl.rooms);

  const activeWallSwatch = WALL_SWATCHES.find((s) => s.id === ctrl.paintWallMat) ?? WALL_SWATCHES[0];
  const activeFloorSwatch = FLOOR_SWATCHES.find((s) => s.id === ctrl.paintFloorMat) ?? FLOOR_SWATCHES[0];
  const activeSwatch = ctrl.materialTarget === 'wall' ? activeWallSwatch : activeFloorSwatch;
  const materialTargetRoom = ctrl.selectedRoom ?? ctrl.rooms[0] ?? null;
  const applyMaterialBtnLabel = `套用至${materialTargetRoom?.labelZh.slice(0, 3) ?? '房間'}`;
  const interiorCutawayBadge = settings.wallCutaway === 'auto' && settings.interiorCutaway ? '開' : '關';

  const activeCatalogMeta = resolveShortPropMeta(ctrl.selectedCatalogId);
  const activeOpeningMeta = resolveOpeningPresetItem(ctrl.selectedOpeningPresetId);

  const effectiveInteriorCutaway = settings.wallCutaway === 'auto' && settings.interiorCutaway;

  const handleToggleInteriorCutaway = () => {
    if (effectiveInteriorCutaway) {
      onChangeSettings({ interiorCutaway: false });
    } else {
      onChangeSettings({ wallCutaway: 'auto', interiorCutaway: true });
    }
  };

  const handleDiscardExit = () => {
    setOpenPopover(null);
    ctrl.handleDiscardChanges();
    if (onDiscardAndExit) {
      onDiscardAndExit();
    } else {
      onExitBuildMode();
    }
  };

  const handleCommitExit = () => {
    setOpenPopover(null);
    ctrl.prepareCleanStateForExit();
    onExitBuildMode();
  };

  return (
    <div ref={overlayRootRef} className="pointer-events-none absolute inset-0 z-30 select-none">
      {openPopover && (
        <div
          className="pointer-events-auto fixed inset-0 z-20"
          onClick={() => {
            setOpenPopover(null);
            setEditingRoomSeed(null);
          }}
          aria-hidden="true"
        />
      )}

      {/* Top HUD (`原 #25`): Left (Pure × Discard) | Center (Undo / Redo / Reset SVG Pill) | Right (✓ 完成) */}
      <div
        className="absolute left-3 right-3 z-40 flex items-center justify-between gap-2 pointer-events-none"
        style={{ top: topOffsetPx }}
      >
        <div className="relative pointer-events-auto">
          <button
            type="button"
            data-build-discard="true"
            aria-label="放棄修改"
            onClick={() => {
              if (ctrl.isDirty) {
                setOpenPopover((p) => (p === 'discard' ? null : 'discard'));
              } else {
                handleDiscardExit();
              }
            }}
            className="w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer transition active:scale-95"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
              color: 'var(--nagi-ink)',
            }}
          >
            <CancelCloseIcon size={16} />
          </button>

          {openPopover === 'discard' && (
            <div
              data-discard-confirm-popover="true"
              className="nagi-dropdown-pop absolute left-0 top-11 z-50 w-44 rounded-2xl p-2.5 border space-y-2"
              style={{
                backgroundColor: 'var(--nagi-glass-strong-bg)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                borderColor: 'var(--nagi-glass-border)',
                boxShadow: 'var(--nagi-glass-shadow)',
                transformOrigin: 'top left',
              }}
            >
              <div className="text-[12px] font-extrabold px-0.5" style={{ color: 'var(--nagi-ink)' }}>
                放棄?
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-discard-cancel="true"
                  onClick={() => setOpenPopover(null)}
                  className="h-8 rounded-xl text-[11.5px] font-bold cursor-pointer bg-slate-900/6 hover:bg-slate-900/10"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  取消
                </button>
                <button
                  type="button"
                  data-discard-confirm="true"
                  onClick={handleDiscardExit}
                  className="h-8 rounded-xl text-[11.5px] font-extrabold text-white cursor-pointer active:scale-95"
                  style={{ backgroundColor: 'var(--nagi-alert)' }}
                >
                  放棄
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className="pointer-events-auto h-9 px-1 rounded-full border flex items-center gap-0.5"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          <button
            type="button"
            data-build-undo="true"
            aria-label="復原"
            disabled={!ctrl.canUndo}
            onClick={ctrl.handleUndo}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition disabled:opacity-35 hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <UndoStepIcon size={14} />
          </button>
          <button
            type="button"
            data-build-redo="true"
            aria-label="重做"
            disabled={!ctrl.canRedo}
            onClick={ctrl.handleRedo}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition disabled:opacity-35 hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink)' }}
          >
            <RedoStepIcon size={14} />
          </button>
          <span className="w-[1px] h-4 bg-slate-900/10" />
          <button
            type="button"
            data-build-reset="true"
            aria-label="重置"
            onClick={ctrl.handleResetToEntry}
            className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
            style={{ color: 'var(--nagi-ink-secondary)' }}
          >
            <ResetArcIcon size={14} />
          </button>
        </div>

        <button
          type="button"
          data-build-exit="true"
          onClick={handleCommitExit}
          className="pointer-events-auto h-9 px-3 rounded-full border flex items-center gap-1 text-[12px] font-extrabold cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
            borderColor: 'var(--nagi-positive)',
            boxShadow: 'var(--nagi-glass-shadow)',
            color: 'var(--nagi-positive)',
          }}
        >
          <ConfirmCheckIcon size={14} />
          <span>完成</span>
        </button>
      </div>

      {/* Compact Secondary Context Row: Rooms (`房間 (N)`), Cutaway Cycle, Presets */}
      <div
        className="absolute right-3 z-40 flex items-center justify-end gap-1.5 pointer-events-none"
        style={{ top: topOffsetPx + 42 }}
      >
        <div className="relative pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            data-build-popover="rooms"
            onClick={() => {
              setEditingRoomSeed(null);
              setOpenPopover((p) => (p === 'rooms' ? null : 'rooms'));
            }}
            className="h-7 px-2.5 rounded-full border flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition active:scale-95"
            style={{
              backgroundColor: openPopover === 'rooms' ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
              color: openPopover === 'rooms' ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: allRoomsConnected ? '#52B495' : '#EEAD6B' }}
            />
            <span className="tabular-nums">{roomCountLabel}</span>
          </button>

          <WallPreviewTogglePill settings={settings} onChangeSettings={onChangeSettings} compact />

          <button
            type="button"
            data-build-popover="presets"
            aria-label="戶型與視角"
            onClick={() => {
              setEditingRoomSeed(null);
              setOpenPopover((p) => (p === 'presets' ? null : 'presets'));
            }}
            className="w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition active:scale-95"
            style={{
              backgroundColor: openPopover === 'presets' ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
              color: openPopover === 'presets' ? '#FFFFFF' : 'var(--nagi-ink)',
            }}
          >
            <HomePresetGridIcon size={13} />
          </button>

          {/* Popover 1: Valid Room List + Rename with 1-Tap Chips */}
          {openPopover === 'rooms' && (
            <div
              data-rooms-popover="true"
              className="nagi-dropdown-pop absolute right-0 top-10 z-40 w-60 rounded-2xl p-2 border space-y-1.5"
              style={{
                backgroundColor: 'var(--nagi-glass-strong-bg)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                borderColor: 'var(--nagi-glass-border)',
                boxShadow: 'var(--nagi-glass-shadow)',
                transformOrigin: 'top right',
              }}
            >
              <div className="px-1 flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                <span>有效房間 ({ctrl.rooms.length})</span>
                <span>{allRoomsConnected ? '連通正常' : '尚缺房門'}</span>
              </div>

              <div className="space-y-1 max-h-48 overflow-y-auto nagi-scroll">
                {ctrl.rooms.map((rm) => {
                  const selected = ctrl.selectedRoomId === rm.id;
                  const editing = editingRoomSeed === rm.seedKey;
                  return (
                    <div
                      key={rm.seedKey}
                      className="rounded-xl p-1.5 border transition"
                      style={{
                        backgroundColor: selected ? 'var(--nagi-card-selected)' : 'rgba(255,255,255,0.7)',
                        borderColor: selected ? 'var(--nagi-accent-border)' : 'var(--nagi-glass-hairline)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          data-room-list-item={rm.id}
                          onClick={() => {
                            ctrl.handleSelectRoom(rm.id);
                            setOpenPopover(null);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: rm.hasDoorAccess ? '#52B495' : '#EEAD6B' }}
                          />
                          <span className="text-[12px] font-bold truncate" style={{ color: 'var(--nagi-ink)' }}>
                            {rm.labelZh}
                          </span>
                          {!rm.hasDoorAccess && (
                            <span className="text-[10px] font-bold shrink-0" style={{ color: 'var(--nagi-warm)' }}>
                              缺門
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          data-rename-room={rm.id}
                          aria-label="改名"
                          onClick={() => {
                            setEditingRoomSeed(editing ? null : rm.seedKey);
                            setRenameDraft(rm.labelZh);
                          }}
                          className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:bg-slate-900/6 shrink-0"
                          style={{ color: editing ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)' }}
                        >
                          <EditPencilIcon size={12} />
                        </button>
                      </div>

                      {editing && (
                        <div className="mt-1.5 pt-1.5 border-t border-slate-900/8 space-y-1.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              data-room-name-input="true"
                              maxLength={8}
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  ctrl.handleRenameRoom(rm.seedKey, renameDraft);
                                  setEditingRoomSeed(null);
                                }
                              }}
                              className="flex-1 min-w-0 h-7 px-2 rounded-lg text-[11.5px] font-bold border bg-white outline-none"
                              style={{
                                borderColor: 'var(--nagi-accent-border)',
                                color: 'var(--nagi-ink)',
                              }}
                            />
                            <button
                              type="button"
                              data-room-name-save="true"
                              aria-label="儲存名稱"
                              onClick={() => {
                                ctrl.handleRenameRoom(rm.seedKey, renameDraft);
                                setEditingRoomSeed(null);
                              }}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-white cursor-pointer shrink-0"
                              style={{ backgroundColor: 'var(--nagi-positive)' }}
                            >
                              <ConfirmCheckIcon size={13} />
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {QUICK_ROOM_NAMES.map((presetNm) => (
                              <button
                                key={presetNm}
                                type="button"
                                onClick={() => {
                                  ctrl.handleRenameRoom(rm.seedKey, presetNm);
                                  setEditingRoomSeed(null);
                                }}
                                className="px-1.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer bg-slate-900/5 hover:bg-slate-900/10"
                                style={{ color: 'var(--nagi-ink-secondary)' }}
                              >
                                {presetNm}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Popover 2: Presets + Wall Cutaway Settings */}
          {openPopover === 'presets' && (
            <div
              className="nagi-dropdown-pop absolute right-0 top-10 z-40 w-44 rounded-2xl p-2 border space-y-2"
              style={{
                backgroundColor: 'var(--nagi-glass-strong-bg)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)',
                borderColor: 'var(--nagi-glass-border)',
                boxShadow: 'var(--nagi-glass-shadow)',
                transformOrigin: 'top right',
              }}
            >
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-slate-900/6">
                {CUTAWAY_OPTIONS.map((c) => {
                  const active = settings.wallCutaway === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-cutaway={c.id}
                      onClick={() => onChangeSettings({ wallCutaway: c.id })}
                      className="py-1 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-0.5 cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--nagi-positive)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                      }}
                    >
                      {c.id === 'down' ? (
                        <WallDownIcon size={11} />
                      ) : c.id === 'up' ? (
                        <WallUpIcon size={11} />
                      ) : (
                        <WallAutoIcon size={11} />
                      )}
                      <span>{c.labelZh}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleToggleInteriorCutaway}
                className="w-full px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center justify-between cursor-pointer"
                style={{
                  backgroundColor: effectiveInteriorCutaway ? 'var(--nagi-accent-soft)' : 'rgba(15,23,42,0.04)',
                  color: effectiveInteriorCutaway ? 'var(--nagi-accent)' : 'var(--nagi-ink-secondary)',
                }}
              >
                <span className="flex items-center gap-1">
                  <WallPartitionIcon size={12} />
                  <span>剖面</span>
                </span>
                <span>{interiorCutawayBadge}</span>
              </button>

              <div className="h-[1px] bg-slate-900/8" />

              <div className="space-y-1">
                {HOME_LOFT_PRESETS.map((pr) => {
                  const active = presetId === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      data-preset-id={pr.id}
                      onClick={() => {
                        ctrl.applyPreset(pr.id);
                        setOpenPopover(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl text-[11.5px] font-bold flex items-center justify-between cursor-pointer transition"
                      style={{
                        backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--nagi-ink)',
                      }}
                    >
                      <span>{pr.labelZh}</span>
                      {active && <ConfirmCheckIcon size={12} />}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-preset-reset="true"
                  onClick={() => {
                    ctrl.applyPreset('loft_standard');
                    setOpenPopover(null);
                  }}
                  className="w-full px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer hover:bg-slate-900/5"
                  style={{ color: 'var(--nagi-ink-secondary)' }}
                >
                  <ResetArcIcon size={12} />
                  <span>重置預設</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Floating 4-Way Cross-Arrow Move Gizmo Handle Centered Over Selected Prop */}
      {ctrl.activeTool === 'select' && ctrl.selectedProp && gizmoPos && (
        <div
          className="pointer-events-none absolute z-30"
          style={{
            left: gizmoPos.left,
            top: gizmoPos.top,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <div
            data-move-gizmo={ctrl.selectedProp.instanceId}
            role="slider"
            aria-label="拖曳移動"
            aria-valuenow={Math.round(ctrl.selectedProp.wx * 10)}
            tabIndex={0}
            onPointerDown={handleGizmoPointerDown}
            onPointerMove={handleGizmoPointerMove}
            onPointerUp={handleGizmoPointerUp}
            onPointerCancel={handleGizmoPointerUp}
            className="pointer-events-auto touch-none w-11 h-11 rounded-full border flex items-center justify-center cursor-grab active:cursor-grabbing transition-transform active:scale-105"
            style={{
              backgroundColor: ctrl.isGizmoDragging ? 'var(--nagi-accent)' : 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              borderColor: ctrl.isGizmoDragging ? '#FFFFFF' : 'var(--nagi-accent)',
              boxShadow: '0 4px 16px rgba(15,23,42,0.18)',
              color: ctrl.isGizmoDragging ? '#FFFFFF' : 'var(--nagi-accent)',
            }}
          >
            <MoveDragIcon size={20} />
          </div>
        </div>
      )}

      {/* Requirement 1 & 3: Toolbar-Style Floating Confirmation Pill Above Selected Prop */}
      {ctrl.selectedProp && propPopoverPos && (
        <div
          data-prop-popover={ctrl.selectedProp.instanceId}
          className="pointer-events-none absolute z-30 transition-transform"
          style={{
            left: propPopoverPos.left,
            top: propPopoverPos.top,
            transform: deleteShakeActive
              ? propPopoverPos.flipBelow
                ? 'translate(-50%, 0) translateX(-4px)'
                : 'translate(-50%, -100%) translateX(-4px)'
              : propPopoverPos.flipBelow
                ? 'translate(-50%, 0)'
                : 'translate(-50%, -100%)',
          }}
        >
          <div
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <button
              type="button"
              data-action="rotate-prop"
              aria-label="旋轉"
              onClick={ctrl.handleRotateAction}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-ink)' }}
            >
              <RotateCwIcon size={15} />
            </button>
            <button
              type="button"
              data-action="move-prop"
              aria-label="移動"
              onClick={ctrl.handleToggleMoveMode}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition"
              style={{
                backgroundColor: ctrl.isMovingSelected ? 'var(--nagi-accent)' : 'transparent',
                color: ctrl.isMovingSelected ? '#FFFFFF' : 'var(--nagi-ink)',
              }}
            >
              <MoveDragIcon size={15} />
            </button>
            <button
              type="button"
              data-action="clone-prop"
              onClick={ctrl.handleCloneSelectedProp}
              className="h-8 px-2 rounded-full flex items-center gap-1 text-[11px] font-bold cursor-pointer transition hover:bg-slate-900/6 whitespace-nowrap shrink-0"
              style={{ color: 'var(--nagi-ink)' }}
            >
              <CloneIcon size={14} />
              <span>複製</span>
            </button>
            <button
              type="button"
              data-action="delete-prop"
              aria-label={ctrl.selectedProp.lockedEssential ? '核心不可移除' : '移除'}
              onClick={ctrl.handleDeleteSelectedProp}
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6 ${
                ctrl.selectedProp.lockedEssential ? 'opacity-45' : ''
              }`}
              style={{
                color: ctrl.selectedProp.lockedEssential ? 'var(--nagi-ink-muted)' : 'var(--nagi-alert)',
              }}
            >
              {ctrl.selectedProp.lockedEssential ? (
                <LockGuardIcon size={14} />
              ) : (
                <TrashRemoveIcon size={15} />
              )}
            </button>
            <span className="w-[1px] h-4 bg-slate-900/12 mx-0.5 shrink-0" />
            <button
              type="button"
              data-action="cancel-prop"
              aria-label="取消"
              onClick={ctrl.handleCancelProp}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-ink-secondary)' }}
            >
              <CancelCloseIcon size={14} />
            </button>
            <button
              type="button"
              data-action="confirm-prop"
              disabled={!ctrl.isSelectedPropValid}
              onClick={ctrl.handleConfirmProp}
              className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 disabled:opacity-35 disabled:saturate-50 whitespace-nowrap shrink-0"
              style={{
                backgroundColor: ctrl.isSelectedPropValid ? 'var(--nagi-positive)' : 'var(--nagi-alert)',
              }}
            >
              <ConfirmCheckIcon size={13} />
              <span>確認</span>
            </button>
          </div>
        </div>
      )}

      {/* Requirement 2: Selectable Door / Window Confirmation Toolbar */}
      {ctrl.selectedOpeningMeta && openingPopoverPos && (
        <div
          data-opening-popover={ctrl.selectedOpeningMeta.openingId}
          className="pointer-events-none absolute z-30"
          style={{
            left: openingPopoverPos.left,
            top: openingPopoverPos.top,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <button
              type="button"
              data-action="toggle-opening-kind"
              onClick={ctrl.handleToggleOpeningKind}
              className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-bold cursor-pointer transition hover:bg-slate-900/6 whitespace-nowrap shrink-0"
              style={{ color: 'var(--nagi-ink)' }}
            >
              <SwapOpeningIcon size={13} />
              <span>{ctrl.selectedOpeningMeta.kind === 'door' ? '轉窗' : '轉門'}</span>
            </button>
            <button
              type="button"
              data-action="toggle-opening-span"
              disabled={!ctrl.selectedOpeningMeta.canToggleSpan}
              onClick={ctrl.handleToggleOpeningSpan}
              className="h-8 px-2 rounded-full flex items-center gap-0.5 text-[11px] font-bold cursor-pointer transition hover:bg-slate-900/6 disabled:opacity-35 disabled:saturate-50 whitespace-nowrap shrink-0"
              style={{ color: 'var(--nagi-accent)' }}
            >
              <span>{ctrl.selectedOpeningMeta.span === 2 ? '縮1格' : '擴2格'}</span>
            </button>
            <button
              type="button"
              data-action="delete-opening"
              aria-label="移除門窗"
              onClick={ctrl.handleDeleteSelectedOpening}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-alert)' }}
            >
              <TrashRemoveIcon size={15} />
            </button>
            <span className="w-[1px] h-4 bg-slate-900/12 mx-0.5 shrink-0" />
            <button
              type="button"
              data-action="confirm-opening"
              onClick={ctrl.handleConfirmOpening}
              className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--nagi-positive)' }}
            >
              <ConfirmCheckIcon size={13} />
              <span>確認</span>
            </button>
          </div>
        </div>
      )}

      {/* Requirement 4: Selected Room Toolbar (Material | Rename | Whole-Room Demolish | Confirm) */}
      {ctrl.selectedRoom && roomPopoverPos && (
        <div
          data-room-popover={ctrl.selectedRoom.id}
          className="pointer-events-none absolute z-30"
          style={{
            left: roomPopoverPos.left,
            top: roomPopoverPos.top,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <span className="pl-2 pr-1 text-[11px] font-extrabold whitespace-nowrap" style={{ color: 'var(--nagi-ink)' }}>
              {ctrl.selectedRoom.labelZh}
            </span>
            <button
              type="button"
              data-action="room-open-material"
              aria-label="換材質"
              onClick={() => ctrl.setActiveTab('material')}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-accent)' }}
            >
              <PaintRollerIcon size={14} />
            </button>
            <button
              type="button"
              data-action="room-rename"
              aria-label="房間改名"
              onClick={() => {
                setOpenPopover('rooms');
                setEditingRoomSeed(ctrl.selectedRoom!.seedKey);
                setRenameDraft(ctrl.selectedRoom!.labelZh);
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-ink)' }}
            >
              <EditPencilIcon size={14} />
            </button>
            <button
              type="button"
              data-action="demolish-room"
              aria-label="拆除整間房"
              disabled={ctrl.rooms.length <= 1}
              onClick={ctrl.handleDemolishSelectedRoom}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition disabled:opacity-30 hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-alert)' }}
            >
              <TrashRemoveIcon size={15} />
            </button>
            <span className="w-[1px] h-4 bg-slate-900/12 mx-0.5 shrink-0" />
            <button
              type="button"
              data-action="confirm-room"
              onClick={ctrl.handleConfirmRoom}
              className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--nagi-positive)' }}
            >
              <ConfirmCheckIcon size={13} />
              <span>確認</span>
            </button>
          </div>
        </div>
      )}

      {/* Requirement 1 & 4: Pending Room Carve Preview Confirmation Toolbar */}
      {ctrl.pendingRoomBox && pendingRoomPos && (
        <div
          data-pending-room-popover="true"
          className="pointer-events-none absolute z-30"
          style={{
            left: pendingRoomPos.left,
            top: pendingRoomPos.top,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-full border whitespace-nowrap"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <span className="pl-2 pr-1 text-[11.5px] font-extrabold tabular-nums whitespace-nowrap" style={{ color: 'var(--nagi-ink)' }}>
              {ctrl.pendingRoomBox[2] - ctrl.pendingRoomBox[0]}×{ctrl.pendingRoomBox[3] - ctrl.pendingRoomBox[1]}m
            </span>
            <button
              type="button"
              data-action="cancel-room-box"
              aria-label="取消新增房間"
              onClick={ctrl.handleCancelRoomBox}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition hover:bg-slate-900/6"
              style={{ color: 'var(--nagi-ink-secondary)' }}
            >
              <CancelCloseIcon size={14} />
            </button>
            <button
              type="button"
              data-action="confirm-room-box"
              onClick={ctrl.handleConfirmRoomBox}
              className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-extrabold text-white cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--nagi-positive)' }}
            >
              <ConfirmCheckIcon size={13} />
              <span>建立</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom 2-Tier Progressive Single-Focus Build Dock (`選取 | 房間 | 門窗 | 材質 | 家具`) */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-30 flex flex-col gap-2">
        {/* Sims-Style Pure-Image Square Opening Variants (1m/2m Doors & Windows) + Fixed Right HUD */}
        {ctrl.activeTab === 'opening' && (
          <div
            data-build-substrip="opening"
            className="pointer-events-auto h-[132px] rounded-2xl p-2 border flex items-stretch gap-2.5"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5 overflow-y-auto nagi-scroll pr-0.5 content-start">
              {OPENING_CATALOG.map((item) => {
                const isActive = ctrl.selectedOpeningPresetId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.shortLabel}
                    data-opening-preset={item.id}
                    data-opening-kind={item.kind}
                    onClick={() => ctrl.setSelectedOpeningPresetId(item.id)}
                    className="aspect-square rounded-[11px] p-[2px] border cursor-pointer transition flex items-center justify-center hover:scale-[1.03]"
                    style={{
                      backgroundColor: isActive ? 'var(--nagi-card-selected)' : '#FFFFFF',
                      borderColor: isActive ? 'var(--nagi-positive)' : 'var(--nagi-glass-hairline)',
                      boxShadow: isActive ? '0 0 0 1.5px var(--nagi-positive)' : undefined,
                    }}
                  >
                    <OpeningPresetThumbSvg presetId={item.id} />
                  </button>
                );
              })}
            </div>

            <div
              data-opening-hud="true"
              className="w-[136px] shrink-0 pl-2.5 border-l border-slate-900/8 flex flex-col justify-between py-0.5"
            >
              <div className="space-y-1">
                <div className="text-[12px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                  {activeOpeningMeta.shortLabel}
                </div>
                <div className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-positive)' }}>
                  {activeOpeningMeta.costLabel}
                </div>
                <p className="text-[10px] font-medium leading-[1.35] line-clamp-3" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {activeOpeningMeta.descZh}
                </p>
              </div>
              <div
                className="h-6 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--nagi-accent-soft)',
                  color: 'var(--nagi-accent)',
                }}
              >
                點牆面置入 · {activeOpeningMeta.span}格寬
              </div>
            </div>
          </div>
        )}

        {/* Sims-Style Pure-Image Square Texture Grid + Fixed Right Cost/Description HUD */}
        {ctrl.activeTab === 'material' && (
          <div
            data-build-substrip="material"
            className="pointer-events-auto h-[138px] rounded-2xl p-2 border flex items-stretch gap-2.5"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center p-0.5 rounded-xl bg-slate-900/6">
                  {(['wall', 'floor'] as const).map((target) => {
                    const on = ctrl.materialTarget === target;
                    return (
                      <button
                        key={target}
                        type="button"
                        data-material-target={target}
                        onClick={() => ctrl.setMaterialTarget(target)}
                        className="px-2.5 py-0.5 rounded-lg text-[10.5px] font-bold cursor-pointer transition"
                        style={{
                          backgroundColor: on ? '#FFFFFF' : 'transparent',
                          color: on ? 'var(--nagi-ink)' : 'var(--nagi-ink-secondary)',
                        }}
                      >
                        {target === 'wall' ? '牆面' : '地板'}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[10px] font-bold truncate" style={{ color: 'var(--nagi-ink-muted)' }}>
                  {materialTargetRoom?.labelZh ?? '點地板套用'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 overflow-y-auto nagi-scroll pr-0.5 flex-1">
                {ctrl.materialTarget === 'wall'
                  ? WALL_SWATCHES.map((sw) => {
                      const active = ctrl.paintWallMat === sw.id;
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          aria-label={sw.labelZh}
                          data-wall-swatch={sw.id}
                          onClick={() => ctrl.setPaintWallMat(sw.id)}
                          className="relative aspect-square rounded-[11px] p-[2px] border cursor-pointer transition hover:scale-[1.03]"
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderColor: active ? 'var(--nagi-accent)' : 'var(--nagi-glass-hairline)',
                            boxShadow: active ? '0 0 0 1.5px var(--nagi-accent)' : undefined,
                          }}
                        >
                          <SwatchTextureSquareSvg hex={sw.hex} accentHex={sw.accentHex} patternKind={sw.patternKind} />
                        </button>
                      );
                    })
                  : FLOOR_SWATCHES.map((sw) => {
                      const active = ctrl.paintFloorMat === sw.id;
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          aria-label={sw.labelZh}
                          data-floor-swatch={sw.id}
                          onClick={() => ctrl.setPaintFloorMat(sw.id)}
                          className="relative aspect-square rounded-[11px] p-[2px] border cursor-pointer transition hover:scale-[1.03]"
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderColor: active ? 'var(--nagi-positive)' : 'var(--nagi-glass-hairline)',
                            boxShadow: active ? '0 0 0 1.5px var(--nagi-positive)' : undefined,
                          }}
                        >
                          <SwatchTextureSquareSvg hex={sw.hex} accentHex={sw.accentHex} patternKind={sw.patternKind} />
                        </button>
                      );
                    })}
              </div>
            </div>

            <div
              data-material-hud="true"
              className="w-[132px] shrink-0 pl-2.5 border-l border-slate-900/8 flex flex-col justify-between py-0.5"
            >
              <div className="space-y-1">
                <div className="text-[12px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                  {activeSwatch.labelZh}
                </div>
                <div className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-positive)' }}>
                  {activeSwatch.costLabel}
                </div>
                <p className="text-[10px] font-medium leading-[1.35] line-clamp-3" style={{ color: 'var(--nagi-ink-secondary)' }}>
                  {activeSwatch.descZh}
                </p>
              </div>
              <button
                type="button"
                data-action="apply-material-room"
                disabled={!materialTargetRoom}
                onClick={() => ctrl.handleApplyMaterialToRoom()}
                className="h-7 px-2 rounded-xl text-[11px] font-extrabold text-white cursor-pointer transition active:scale-95 disabled:opacity-40"
                style={{ backgroundColor: ctrl.materialTarget === 'wall' ? 'var(--nagi-accent)' : 'var(--nagi-positive)' }}
              >
                {applyMaterialBtnLabel}
              </button>
            </div>
          </div>
        )}

        {/* Matching Sims-Style 2-Row Integer-Snap Furniture Catalog + Functional Group Filter Pills (`原 #25, #26`) */}
        {ctrl.activeTab === 'furniture' && (
          <div
            data-build-substrip="furniture"
            className="pointer-events-auto rounded-2xl p-2 border flex flex-col gap-1.5"
            style={{
              backgroundColor: 'var(--nagi-glass-strong-bg)',
              backdropFilter: 'blur(var(--nagi-glass-blur))',
              WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
              borderColor: 'var(--nagi-glass-border)',
              boxShadow: 'var(--nagi-glass-shadow)',
            }}
          >
            {/* 7 Functional Furniture Category Pills (`全部 / 寢具 / 座椅 / 桌櫃 / 燈香 / 衛浴 / 綠植`) */}
            <div className="flex items-center gap-1 overflow-x-auto nagi-scroll pb-0.5">
              {FURNITURE_GROUP_TABS.map((grp) => {
                const on = ctrl.furnitureGroup === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    data-furniture-group={grp.id}
                    onClick={() => ctrl.setFurnitureGroup(grp.id)}
                    className="h-6 px-2.5 rounded-full text-[10.5px] font-bold cursor-pointer transition shrink-0 whitespace-nowrap"
                    style={{
                      backgroundColor: on ? 'var(--nagi-accent)' : 'rgba(15,23,42,0.06)',
                      color: on ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                    }}
                  >
                    {grp.labelZh}
                  </button>
                );
              })}
            </div>

            <div className="flex items-stretch gap-2.5">
              {/* Locked `2 * 64px + 8px gap + 16px py-2 = 152px` integer viewport with `snap-y snap-mandatory` */}
              <div
                data-furniture-grid-viewport="true"
                className="flex-1 min-w-0 h-[152px] py-2 overflow-y-auto snap-y snap-mandatory nagi-scroll pr-0.5 flex flex-col gap-2"
              >
                {catalogRows.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[11px] font-bold" style={{ color: 'var(--nagi-ink-muted)' }}>
                    此分類暫無家具
                  </div>
                ) : (
                  catalogRows.map((row, rowIdx) => (
                    <div key={rowIdx} className="grid grid-cols-3 gap-2 snap-start shrink-0">
                      {row.map((item) => {
                        const yawShow = ctrl.selectedCatalogId === item.catalogId ? ctrl.selectedYawDeg : 0;
                        const thumbMeta = resolveSpriteMeta(item.catalogId, yawShow);
                        const isActive = ctrl.selectedCatalogId === item.catalogId;
                        const shortLabel = resolveShortPropMeta(item.catalogId).shortLabel;
                        return (
                          <button
                            key={item.catalogId}
                            type="button"
                            aria-label={shortLabel}
                            data-catalog-id={item.catalogId}
                            onClick={() => ctrl.handleSelectCatalogItem(item.catalogId)}
                            className="h-[64px] rounded-[11px] p-1 border cursor-pointer transition flex items-center justify-center"
                            style={{
                              backgroundColor: isActive ? 'var(--nagi-card-selected)' : '#FFFFFF',
                              borderColor: isActive ? 'var(--nagi-accent)' : 'var(--nagi-glass-hairline)',
                              boxShadow: isActive ? '0 0 0 1.5px var(--nagi-accent)' : undefined,
                            }}
                          >
                            {thumbMeta && (
                              <img
                                src={thumbMeta.urls.colorUrl}
                                alt={shortLabel}
                                className="w-full h-full object-contain rounded-lg"
                                style={{ backgroundColor: 'var(--nagi-card-subtle)' }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              <div
                data-furniture-hud="true"
                className="w-[126px] shrink-0 pl-2.5 border-l border-slate-900/8 flex flex-col justify-between py-1"
              >
                <div className="space-y-1">
                  <div className="text-[12px] font-extrabold truncate" style={{ color: 'var(--nagi-ink)' }}>
                    {activeCatalogMeta.shortLabel}
                  </div>
                  <div className="text-[10.5px] font-extrabold tabular-nums" style={{ color: 'var(--nagi-positive)' }}>
                    {activeCatalogMeta.costLabel}
                  </div>
                  <p className="text-[10px] font-medium leading-[1.35] line-clamp-3" style={{ color: 'var(--nagi-ink-secondary)' }}>
                    {activeCatalogMeta.descZh}
                  </p>
                </div>
                <button
                  type="button"
                  data-action="rotate-preview-prop"
                  onClick={ctrl.handleRotateAction}
                  className="h-7 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer text-white transition active:scale-95"
                  style={{ backgroundColor: 'var(--nagi-accent)' }}
                >
                  <RotateCwIcon size={12} />
                  <span>朝向 {ctrl.selectedYawDeg}°</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Permanent 4-Category Capsule Dock (Clicking active tab closes drawer back to default `select` pan mode) */}
        <div
          data-build-main-dock="true"
          className="pointer-events-auto h-11 rounded-[22px] p-1 border grid grid-cols-4 gap-1"
          style={{
            backgroundColor: 'var(--nagi-glass-strong-bg)',
            backdropFilter: 'blur(var(--nagi-glass-blur))',
            WebkitBackdropFilter: 'blur(var(--nagi-glass-blur))',
            borderColor: 'var(--nagi-glass-border)',
            boxShadow: 'var(--nagi-glass-shadow)',
          }}
        >
          {MAIN_TABS.map((t) => {
            const active = ctrl.activeTab === t.id;
            const icon =
              t.id === 'room' ? (
                <RoomRectIcon size={13} />
              ) : t.id === 'opening' ? (
                <OpeningDoorWindowIcon size={13} />
              ) : t.id === 'material' ? (
                <PaintRollerIcon size={13} />
              ) : (
                <ChairPropIcon size={13} />
              );
            return (
              <button
                key={t.id}
                type="button"
                data-build-tab={t.id}
                onClick={() => ctrl.setActiveTab(t.id)}
                className="h-full rounded-[17px] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--nagi-accent)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--nagi-ink-secondary)',
                }}
              >
                {icon}
                <span>{t.labelZh}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
