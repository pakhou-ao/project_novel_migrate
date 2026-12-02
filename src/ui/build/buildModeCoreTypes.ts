/**
 * Pure headless build-mode primitives & material swatches (zero Vite/JSON asset imports)
 * so Node.js v24 native ESM (`qa-smoke`, `qa-engine`) can import `src/core/engine.ts` cleanly.
 */

export const GRID_MIN = -8;
export const GRID_MAX = 8;
export const GRID_SPAN = GRID_MAX - GRID_MIN; // 16 x 16 cells of 1.0m each

export type BuildVenueTier = 'S' | 'M' | 'L';

export interface BuildGridBounds {
  tier: BuildVenueTier;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  spanX: number;
  spanZ: number;
}

export const BUILD_GRID_TIERS: Readonly<Record<BuildVenueTier, BuildGridBounds>> = {
  S: { tier: 'S', minX: -8, maxX: 8, minZ: -8, maxZ: 8, spanX: 16, spanZ: 16 },
  M: { tier: 'M', minX: -12, maxX: 12, minZ: -10, maxZ: 10, spanX: 24, spanZ: 20 },
  L: { tier: 'L', minX: -16, maxX: 16, minZ: -12, maxZ: 12, spanX: 32, spanZ: 24 },
};

export function resolveVenueGridBounds(
  venueId = 'ginza_boss_loft',
  tierOverride?: BuildVenueTier
): BuildGridBounds {
  if (tierOverride) return BUILD_GRID_TIERS[tierOverride];
  const vid = venueId.toLowerCase();
  if (vid === 'ginza_boss_loft' || vid === 'spa_hq') {
    return BUILD_GRID_TIERS.S;
  }
  if (
    vid === 'canal_sento' ||
    vid === 'roppongi_pool_club' ||
    vid === 'bay_yacht_club' ||
    vid === 'ueno_cruising_bath' ||
    vid === 'bay_abandoned_warehouse_cruise' ||
    /(?:sento|pool_club|yacht_club|warehouse|penthouse)/.test(vid)
  ) {
    return BUILD_GRID_TIERS.L;
  }
  if (
    vid === 'ginza_lounge' ||
    vid === 'roastery_cafe' ||
    vid === 'canal_gallery' ||
    vid === 'shibuya_gym' ||
    vid === 'akasaka_love_hotel' ||
    vid === 'ikebukuro_capsule_sauna' ||
    vid === 'canal_rex_kitchen' ||
    vid === 'shibuya_fight_cage' ||
    /(?:lounge|cafe|gallery|gym|hotel|sauna|kitchen|cage|salon|tailor|boutique)/.test(vid)
  ) {
    return BUILD_GRID_TIERS.M;
  }
  return BUILD_GRID_TIERS.S;
}

export type PlaceableSurfaceKind =
  | 'counter_top'
  | 'table_top'
  | 'shelf_tier'
  | 'bed_top'
  | 'floor_rug';

export interface PropSurfaceSpec {
  surfaceKind: PlaceableSurfaceKind;
  heightY: number;
  marginM?: number;
}

export type BuildToolKind =
  | 'select'
  | 'place_prop'
  | 'draw_room'
  | 'draw_wall'
  | 'opening'
  | 'demolish'
  | 'room_paint';

export type WallCutawayMode = 'down' | 'auto' | 'up';
export type TimeOfDayPreset = 'morning' | 'noon' | 'sunset' | 'night';
export type BuildDebugViewMode = 'final' | 'normals' | 'shadow' | 'sdf_rim';
export type WallOpeningKind = 'solid' | 'door' | 'window';
export type WallAxis = 'x' | 'z';
export type OpeningPresetId =
  | 'door_1m'
  | 'door_2m'
  | 'win_1m'
  | 'win_2m'
  | 'win_high_1m'
  | 'win_tall_2m';

export interface OpeningCatalogItem {
  id: OpeningPresetId;
  kind: 'door' | 'window';
  span: 1 | 2;
  sillY: number;
  topY: number;
  shortLabel: string;
  costLabel: string;
  descZh: string;
}

export const OPENING_CATALOG: ReadonlyArray<OpeningCatalogItem> = [
  {
    id: 'door_1m',
    kind: 'door',
    span: 1,
    sillY: 0.0,
    topY: 2.35,
    shortLabel: '單開木門',
    costLabel: '¥0 · 1格寬',
    descZh: '精巧單格木框通路門，適合小隔間與緊湊牆面',
  },
  {
    id: 'door_2m',
    kind: 'door',
    span: 2,
    sillY: 0.0,
    topY: 2.35,
    shortLabel: '雙開通門',
    costLabel: '¥0 · 2格寬',
    descZh: '兩格寬闊通廊拱門，保持主起居區明亮動線',
  },
  {
    id: 'win_1m',
    kind: 'window',
    span: 1,
    sillY: 0.85,
    topY: 2.42,
    shortLabel: '單格採光窗',
    costLabel: '¥0 · 1格寬',
    descZh: '單格比例原木框窗，完美貼合窄幅外牆',
  },
  {
    id: 'win_2m',
    kind: 'window',
    span: 2,
    sillY: 0.85,
    topY: 2.42,
    shortLabel: '全景雙窗',
    costLabel: '¥0 · 2格寬',
    descZh: '標準兩格全景日光窗，投射清晰窗格斜影',
  },
  {
    id: 'win_high_1m',
    kind: 'window',
    span: 1,
    sillY: 1.56,
    topY: 2.42,
    shortLabel: '隱私高氣窗',
    costLabel: '¥0 · 1格高窗',
    descZh: '高窗台單格透氣天窗，兼顧湯屋與床頭隱私',
  },
  {
    id: 'win_tall_2m',
    kind: 'window',
    span: 2,
    sillY: 0.24,
    topY: 2.58,
    shortLabel: '落地景觀窗',
    costLabel: '¥0 · 2格落地',
    descZh: '低窗台通透落地大窗，放大閣樓日光視野',
  },
];

export type WallMatId =
  | 'oat_plaster'
  | 'warm_chalk'
  | 'sage_mist'
  | 'hinoki_wainscot'
  | 'onsen_stone'
  | 'mist_blue'
  | 'sand_beige'
  | 'charcoal_clay';

export type FloorMatId =
  | 'natural_oak'
  | 'warm_hinoki'
  | 'sento_slate'
  | 'cream_terrazzo'
  | 'coastal_tatami'
  | 'walnut_parquet'
  | 'travertine_warm'
  | 'ash_herringbone';

export type MaterialPatternKind =
  | 'plaster'
  | 'wainscot'
  | 'stone'
  | 'wood'
  | 'slate'
  | 'terrazzo'
  | 'tatami';

export interface MaterialSwatchMeta<T extends string> {
  id: T;
  labelZh: string;
  hex: string;
  accentHex?: string;
  patternKind: MaterialPatternKind;
  costLabel: string;
  descZh: string;
}

export const WALL_SWATCHES: ReadonlyArray<MaterialSwatchMeta<WallMatId>> = [
  { id: 'oat_plaster', labelZh: '燕麥灰泥', hex: '#E7E0D4', patternKind: 'plaster', costLabel: '¥0 · 免費', descZh: '溫潤霧面燕麥灰泥，柔和漫射採光' },
  { id: 'warm_chalk', labelZh: '暖白珪藻', hex: '#F1EEE8', patternKind: 'plaster', costLabel: '¥0 · 免費', descZh: '輕透白珪藻塗層，襯托日光通透感' },
  { id: 'sage_mist', labelZh: '鼠尾灰綠', hex: '#CFDAD3', patternKind: 'plaster', costLabel: '¥0 · 免費', descZh: '低飽和鼠尾草礦物漆，沉靜舒緩眼神' },
  { id: 'hinoki_wainscot', labelZh: '檜木護牆', hex: '#ECE6DB', accentHex: '#CFAF86', patternKind: 'wainscot', costLabel: '¥0 · 免費', descZh: '下段天然檜木格柵護牆，溫馨靜謐' },
  { id: 'onsen_stone', labelZh: '溫泉青石', hex: '#CBD3D6', patternKind: 'stone', costLabel: '¥0 · 免費', descZh: '微冷灰藍火山石磚，防潮耐濕專用意' },
  { id: 'mist_blue', labelZh: '海霧淺藍', hex: '#D3E3EA', patternKind: 'plaster', costLabel: '¥0 · 免費', descZh: '東京灣晴空淺灰藍，清新明亮氣息' },
  { id: 'sand_beige', labelZh: '亞麻暖沙', hex: '#E6D6C1', patternKind: 'plaster', costLabel: '¥0 · 免費', descZh: '柔和織紋暖沙壁漆，貼合日式起居' },
  { id: 'charcoal_clay', labelZh: '墨陶粉牆', hex: '#7D8489', patternKind: 'stone', costLabel: '¥0 · 免費', descZh: '低調炭灰陶土質感，適合靜謐角落' },
];

export const FLOOR_SWATCHES: ReadonlyArray<MaterialSwatchMeta<FloorMatId>> = [
  { id: 'natural_oak', labelZh: '淺橡木紋', hex: '#D5BA97', patternKind: 'wood', costLabel: '¥0 · 免費', descZh: '寬幅自然淺橡木實木拼接地板' },
  { id: 'warm_hinoki', labelZh: '暖檜木拼', hex: '#DEC6A4', patternKind: 'wood', costLabel: '¥0 · 免費', descZh: '淡香檜木細條拼板，赤足踩踏溫潤' },
  { id: 'sento_slate', labelZh: '錢湯霧磚', hex: '#9AA6AC', patternKind: 'slate', costLabel: '¥0 · 免費', descZh: '防滑霧面青灰板岩磚，湯屋專用地坪' },
  { id: 'cream_terrazzo', labelZh: '米白磨石', hex: '#E5DFD5', patternKind: 'terrazzo', costLabel: '¥0 · 免費', descZh: '細粒礦石鑲嵌米白水磨石地坪' },
  { id: 'coastal_tatami', labelZh: '海霧亞麻', hex: '#C8CEB4', patternKind: 'tatami', costLabel: '¥0 · 免費', descZh: '無邊青疊蓆編織地墊，和室放鬆首選' },
  { id: 'walnut_parquet', labelZh: '胡桃拼木', hex: '#B48F6C', patternKind: 'wood', costLabel: '¥0 · 免費', descZh: '深韻胡桃木直紋拼花，沉穩高級調性' },
  { id: 'travertine_warm', labelZh: '米黃洞石', hex: '#DDD1BF', patternKind: 'slate', costLabel: '¥0 · 免費', descZh: '天然多孔暖沙洞石大磚，細膩岩石肌理' },
  { id: 'ash_herringbone', labelZh: '白蠟人字', hex: '#C6B7A2', patternKind: 'wood', costLabel: '¥0 · 免費', descZh: '輕灰白蠟木人字拼木，幾何光影層次' },
];

export interface WallSegmentSpec {
  id: string;
  axis: WallAxis;
  c: number; // x if axis==='x', z if axis==='z'
  s: number; // start coordinate along z (if axis==='x') or x (if axis==='z'), length 1.0m
  kind: WallOpeningKind;
  openingId?: string;
  openingPart?: 0 | 1;
  openingSpan?: 1 | 2;
  openingPresetId?: string;
  cutawayLocked?: boolean;
}

export function resolveOpeningPresetItem(presetId?: string): OpeningCatalogItem {
  const found = OPENING_CATALOG.find((item) => item.id === presetId);
  return found ?? OPENING_CATALOG[1];
}

export function resolveOpeningMeta(w: WallSegmentSpec): OpeningCatalogItem {
  if (w.openingPresetId) {
    const matched = OPENING_CATALOG.find((item) => item.id === w.openingPresetId);
    if (matched && matched.kind === w.kind) return matched;
  }
  const span: 1 | 2 = w.openingSpan === 1 ? 1 : w.openingSpan === 2 ? 2 : w.openingPart === 1 ? 2 : w.openingId ? 2 : 1;
  if (w.kind === 'door') {
    return OPENING_CATALOG.find((i) => i.id === (span === 1 ? 'door_1m' : 'door_2m'))!;
  }
  return OPENING_CATALOG.find((i) => i.id === (span === 1 ? 'win_1m' : 'win_2m'))!;
}

export interface PlacedBuildProp {
  instanceId: string;
  catalogId: string;
  yawDeg: 0 | 90 | 180 | 270;
  wx: number;
  wz: number;
  floorY: number;
  hostPropId?: string;
  surfaceKind?: PlaceableSurfaceKind;
  lockedEssential?: boolean;
  immovable?: boolean;
}

export interface RoomStyleAssignment {
  wallMatId: WallMatId;
  floorMatId: FloorMatId;
}

export interface DetectedRoomRegion {
  id: string;
  seedKey: string;
  index: number;
  labelZh: string;
  customName?: string;
  hasDoorAccess: boolean;
  cells: ReadonlyArray<readonly [number, number]>;
  cellKeys: ReadonlySet<string>;
  wallMatId: WallMatId;
  floorMatId: FloorMatId;
  bounds: readonly [number, number, number, number];
}

export interface PropInteractionSpec {
  requiresChibiAnim: boolean;
  poseKind:
    | 'none'
    | 'stand_interact'
    | 'sit_lounge'
    | 'sit_soak'
    | 'lie_supine'
    | 'lie_prone_treatment';
  anchorOffsetsXZ: ReadonlyArray<readonly [number, number]>;
  facingYawOffsetDeg: number;
  doorwayClearanceM: number;
}

export const DOORWAY_CLEARANCE_M = 1.5;

export interface BuildSpriteCatalogEntry {
  catalogId: string;
  labelZh: string;
  theme: string;
  fw: number;
  fd: number;
  isLamp: boolean;
  lockedEssential?: boolean;
  immovable?: boolean;
  iconKind?: string | null;
  venueTiers?: ReadonlyArray<BuildVenueTier>;
  provideSurface?: PropSurfaceSpec;
  placeableSurfaces?: ReadonlyArray<PlaceableSurfaceKind>;
  interactionSpec?: PropInteractionSpec;
}

const SURFACE_COUNTER_RE = /(?:counter|bar|vanity|reception|sink|desk|茶吧|櫃台|吧台|書桌)/i;
const SURFACE_TABLE_RE = /(?:table|bench|console|chabudai|tea_nook|cart|trolley|tea_table|coffee|茶几|長凳|桌|推車)/i;
const SURFACE_SHELF_RE = /(?:shelf|bookcase|rack|cabinet|vault|備品櫃|書架|層架|儲物櫃)/i;
const SURFACE_BED_RE = /(?:bed|daybed|sofa|couch|futon|mattress|寢榻|沙發|床|臥榻)/i;
const SURFACE_RUG_RE = /(?:rug|carpet|tatami_mat|地毯|地墊|榻榻米)/i;
const SMALL_DECOR_RE = /(?:table_lamp|desk_lamp|akari|andon|lantern|candle|vase|diffuser|aroma|mug|cup|towel|tray|bonsai|clock|book|oil_warmer|小燈|檯燈|行燈|燭|花瓶|香氛|擴香|杯|毛巾|托盤|小盆栽|精油)/i;

export interface PropSurfaceContractOverride {
  readonly provideSurface: PropSurfaceSpec | null;
  readonly placeableSurfaces: ReadonlyArray<PlaceableSurfaceKind>;
}

/**
 * Exact Furniture v2 surface rules (kept headless-safe in core types so
 * `furnitureV2Contract.ts` never creates a circular module import).
 */
export const FURNITURE_V2_SURFACE_OVERRIDES: Readonly<Record<string, PropSurfaceContractOverride>> = {
  v2_treatment_bed_hinoki: {
    provideSurface: { surfaceKind: 'bed_top', heightY: 0.83, marginM: 0.1 },
    placeableSurfaces: [],
  },
  f003_hinoki_cold_plunge_barrel: {
    provideSurface: null,
    placeableSurfaces: [],
  },
  v2_onsen_stone_bath: {
    provideSurface: null,
    placeableSurfaces: [],
  },
  v2_tea_bar_counter: {
    provideSurface: { surfaceKind: 'counter_top', heightY: 0.96, marginM: 0.08 },
    placeableSurfaces: [],
  },
  v2_apothecary_shop_shelf: {
    provideSurface: { surfaceKind: 'shelf_tier', heightY: 1.06, marginM: 0.08 },
    placeableSurfaces: [],
  },
  v2_ginza_study_desk: {
    provideSurface: { surfaceKind: 'table_top', heightY: 0.8, marginM: 0.08 },
    placeableSurfaces: [],
  },
  v2_loft_platform_sleep_bed: {
    provideSurface: { surfaceKind: 'bed_top', heightY: 0.58, marginM: 0.12 },
    placeableSurfaces: [],
  },
  f095_chesterfield_tufted_sofa_3seat: {
    provideSurface: { surfaceKind: 'bed_top', heightY: 0.57, marginM: 0.12 },
    placeableSurfaces: [],
  },
  f107_cashmere_throw_lounge_daybed: {
    provideSurface: { surfaceKind: 'bed_top', heightY: 0.54, marginM: 0.1 },
    placeableSurfaces: [],
  },
  f054_hinoki_cypress_steam_bench: {
    provideSurface: { surfaceKind: 'table_top', heightY: 0.88, marginM: 0.08 },
    placeableSurfaces: [],
  },
  v2_chabudai_low_tea_table: {
    provideSurface: { surfaceKind: 'table_top', heightY: 0.52, marginM: 0.08 },
    placeableSurfaces: ['floor_rug'],
  },
  f243_cantilevered_arc_floor_lamp: {
    provideSurface: null,
    placeableSurfaces: ['floor_rug'],
  },
  v2_washi_andon_table_lamp: {
    provideSurface: null,
    placeableSurfaces: ['counter_top', 'table_top', 'shelf_tier', 'floor_rug'],
  },
  v2_ceramic_aroma_diffuser: {
    provideSurface: null,
    placeableSurfaces: ['counter_top', 'table_top', 'shelf_tier'],
  },
  v2_hinoki_towel_tray: {
    provideSurface: null,
    placeableSurfaces: ['counter_top', 'table_top', 'shelf_tier', 'bed_top'],
  },
  v2_ikebana_moss_planter: {
    provideSurface: null,
    placeableSurfaces: ['counter_top', 'table_top', 'shelf_tier', 'floor_rug'],
  },
  v2_woven_linen_floor_rug: {
    provideSurface: { surfaceKind: 'floor_rug', heightY: 0.035, marginM: 0.05 },
    placeableSurfaces: [],
  },
  pool_infinity_lap_xl: { provideSurface: null, placeableSurfaces: [] },
  pool_hydro_spa_basin: { provideSurface: null, placeableSurfaces: [] },
  pool_sunken_wet_bar: { provideSurface: { surfaceKind: 'counter_top', heightY: 1.02, marginM: 0.08 }, placeableSurfaces: [] },
  pool_teak_cabana_daybed: { provideSurface: { surfaceKind: 'bed_top', heightY: 0.56, marginM: 0.1 }, placeableSurfaces: [] },
  pool_towel_valet_locker: { provideSurface: { surfaceKind: 'shelf_tier', heightY: 1.08, marginM: 0.08 }, placeableSurfaces: [] },
  pool_citrus_pitcher_tray: { provideSurface: null, placeableSurfaces: ['counter_top', 'table_top', 'bed_top'] },
  pool_terrace_lantern_bollard: { provideSurface: null, placeableSurfaces: ['counter_top', 'table_top', 'floor_rug'] },
  gym_olympic_power_rack: { provideSurface: null, placeableSurfaces: [] },
  gym_turf_sled_lane: { provideSurface: { surfaceKind: 'floor_rug', heightY: 0.045, marginM: 0.06 }, placeableSurfaces: [] },
  gym_protein_shake_counter: { provideSurface: { surfaceKind: 'counter_top', heightY: 1.0, marginM: 0.08 }, placeableSurfaces: [] },
  gym_dumbbell_mirror_rack: { provideSurface: { surfaceKind: 'shelf_tier', heightY: 1.05, marginM: 0.08 }, placeableSurfaces: [] },
  gym_recovery_cryo_pod: { provideSurface: null, placeableSurfaces: [] },
  gym_adjustable_bench: { provideSurface: { surfaceKind: 'bed_top', heightY: 0.52, marginM: 0.08 }, placeableSurfaces: [] },
  gym_kettlebell_chalk_stand: { provideSurface: null, placeableSurfaces: ['floor_rug', 'shelf_tier', 'counter_top'] },
};

export function resolvePropProvidedSurface(
  catalogId: string,
  labelZh = '',
  overrideMap: Readonly<Record<string, PropSurfaceContractOverride>> = FURNITURE_V2_SURFACE_OVERRIDES
): PropSurfaceSpec | null {
  const exact = overrideMap[catalogId];
  if (exact !== undefined) return exact.provideSurface;
  const probe = `${catalogId} ${labelZh}`;
  if (SURFACE_COUNTER_RE.test(probe)) return { surfaceKind: 'counter_top', heightY: 0.9, marginM: 0.08 };
  if (SURFACE_SHELF_RE.test(probe)) return { surfaceKind: 'shelf_tier', heightY: 1.02, marginM: 0.08 };
  if (SURFACE_TABLE_RE.test(probe)) return { surfaceKind: 'table_top', heightY: 0.56, marginM: 0.08 };
  if (SURFACE_BED_RE.test(probe)) return { surfaceKind: 'bed_top', heightY: 0.46, marginM: 0.1 };
  if (SURFACE_RUG_RE.test(probe)) return { surfaceKind: 'floor_rug', heightY: 0.02, marginM: 0.05 };
  return null;
}

export function resolvePropPlaceableSurfaces(
  catalogId: string,
  labelZh = '',
  isLamp = false,
  fw = 2,
  fd = 2,
  overrideMap: Readonly<Record<string, PropSurfaceContractOverride>> = FURNITURE_V2_SURFACE_OVERRIDES
): ReadonlyArray<PlaceableSurfaceKind> {
  const exact = overrideMap[catalogId];
  if (exact !== undefined) return exact.placeableSurfaces;
  const probe = `${catalogId} ${labelZh}`;
  const isCompactFootprint = fw <= 2 && fd <= 2;
  if (SMALL_DECOR_RE.test(probe)) {
    return ['counter_top', 'table_top', 'shelf_tier', 'bed_top', 'floor_rug'];
  }
  if (isLamp && isCompactFootprint) {
    return ['counter_top', 'table_top', 'shelf_tier', 'floor_rug'];
  }
  if (isCompactFootprint && !SURFACE_BED_RE.test(probe) && !SURFACE_COUNTER_RE.test(probe) && !SURFACE_RUG_RE.test(probe)) {
    return ['floor_rug'];
  }
  return [];
}

export interface SurfacePlacementResolution {
  valid: boolean;
  floorY: number;
  hostPropId?: string;
  surfaceKind?: PlaceableSurfaceKind;
}

export function resolveSurfacePlacement(
  state: SimsBuildState,
  catalogId: string,
  yawDeg: number,
  wx: number,
  wz: number,
  getMeta: (cid: string, yaw: number) => { sizeX_m: number; sizeZ_m: number; labelZh?: string; isLamp?: boolean } | null,
  ignoreInstanceId?: string,
  placeableSurfacesOverride?: ReadonlyArray<PlaceableSurfaceKind>
): SurfacePlacementResolution {
  const meta = getMeta(catalogId, yawDeg);
  if (!meta) return { valid: false, floorY: 0.0 };

  const allowed =
    placeableSurfacesOverride ??
    resolvePropPlaceableSurfaces(
      catalogId,
      meta.labelZh ?? '',
      Boolean(meta.isLamp),
      Math.round(meta.sizeX_m),
      Math.round(meta.sizeZ_m)
    );
  if (allowed.length === 0) return { valid: false, floorY: 0.0 };
  const allowedSet = new Set<PlaceableSurfaceKind>(allowed);

  const hx = meta.sizeX_m * 0.36;
  const hz = meta.sizeZ_m * 0.36;
  const x0 = wx - hx;
  const x1 = wx + hx;
  const z0 = wz - hz;
  const z1 = wz + hz;

  // Prefer the topmost matching host surface whose footprint contains (wx, wz)
  let bestHost: { prop: PlacedBuildProp; surface: PropSurfaceSpec } | null = null;
  for (const host of state.props) {
    if (ignoreInstanceId !== undefined && host.instanceId === ignoreInstanceId) continue;
    if (ignoreInstanceId !== undefined && host.hostPropId === ignoreInstanceId) continue;
    const hMeta = getMeta(host.catalogId, host.yawDeg);
    if (!hMeta) continue;
    const spec = resolvePropProvidedSurface(host.catalogId, hMeta.labelZh ?? '');
    if (!spec || !allowedSet.has(spec.surfaceKind)) continue;
    const margin = spec.marginM ?? 0.06;
    const hhx = Math.max(0.2, hMeta.sizeX_m * 0.5 - margin);
    const hhz = Math.max(0.2, hMeta.sizeZ_m * 0.5 - margin);
    if (x0 >= host.wx - hhx && x1 <= host.wx + hhx && z0 >= host.wz - hhz && z1 <= host.wz + hhz) {
      if (!bestHost || host.floorY + spec.heightY > bestHost.prop.floorY + bestHost.surface.heightY) {
        bestHost = { prop: host, surface: spec };
      }
    }
  }

  if (!bestHost) return { valid: false, floorY: 0.0 };

  // Ensure no overlap with sibling items already stacked on the same host prop
  for (const sib of state.props) {
    if (ignoreInstanceId !== undefined && sib.instanceId === ignoreInstanceId) continue;
    if (sib.hostPropId !== bestHost.prop.instanceId) continue;
    const sMeta = getMeta(sib.catalogId, sib.yawDeg);
    if (!sMeta) continue;
    const sx0 = sib.wx - sMeta.sizeX_m * 0.35;
    const sx1 = sib.wx + sMeta.sizeX_m * 0.35;
    const sz0 = sib.wz - sMeta.sizeZ_m * 0.35;
    const sz1 = sib.wz + sMeta.sizeZ_m * 0.35;
    if (x0 < sx1 && x1 > sx0 && z0 < sz1 && z1 > sz0) {
      return { valid: false, floorY: 0.0 };
    }
  }

  return {
    valid: true,
    floorY: Number((bestHost.prop.floorY + bestHost.surface.heightY).toFixed(3)),
    hostPropId: bestHost.prop.instanceId,
    surfaceKind: bestHost.surface.surfaceKind,
  };
}

export interface BuildShadingSettings {
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  shadowStrengthPct: number;
  rimMult: number;
  lampIntensityPct: number;
  castCutawayFullShadow: boolean;
  interiorCutaway: boolean;
  cutawayLocked?: boolean;
  wallCutaway: WallCutawayMode;
  timePreset: TimeOfDayPreset;
  debugView: BuildDebugViewMode;
}

export interface SimsBuildState {
  venueId?: string;
  gridTier?: BuildVenueTier;
  bounds?: BuildGridBounds;
  floorCells: ReadonlySet<string>;
  cellRoomIds?: Readonly<Record<string, string>>;
  roomNamesBySeed?: Readonly<Record<string, string>>;
  walls: Readonly<Record<string, WallSegmentSpec>>;
  roomStylesBySeed: Readonly<Record<string, RoomStyleAssignment>>;
  props: ReadonlyArray<PlacedBuildProp>;
}

export const DEFAULT_BUILD_SHADING: BuildShadingSettings = {
  sunAzimuthDeg: -34,
  sunElevationDeg: 48,
  shadowStrengthPct: 78,
  rimMult: 1.5,
  lampIntensityPct: 110,
  castCutawayFullShadow: false,
  interiorCutaway: false,
  cutawayLocked: false,
  wallCutaway: 'auto',
  timePreset: 'morning',
  debugView: 'final',
};

export const TIME_PRESET_LIGHTING: Readonly<
  Record<
    TimeOfDayPreset,
    {
      labelZh: string;
      sunAzimuthDeg: number;
      sunElevationDeg: number;
      sunRgb: [number, number, number];
      ambientRgb: [number, number, number];
      bgRgb: [number, number, number];
      nightFactor: number;
    }
  >
> = {
  morning: {
    labelZh: '晨光',
    sunAzimuthDeg: -34,
    sunElevationDeg: 48,
    sunRgb: [1.0, 0.96, 0.89],
    ambientRgb: [0.56, 0.62, 0.68],
    bgRgb: [228, 236, 240],
    nightFactor: 0.0,
  },
  noon: {
    labelZh: '正午',
    sunAzimuthDeg: -14,
    sunElevationDeg: 64,
    sunRgb: [1.0, 0.99, 0.96],
    ambientRgb: [0.62, 0.66, 0.70],
    bgRgb: [236, 242, 244],
    nightFactor: 0.0,
  },
  sunset: {
    labelZh: '夕照',
    sunAzimuthDeg: -68,
    sunElevationDeg: 28,
    sunRgb: [1.0, 0.76, 0.54],
    ambientRgb: [0.44, 0.45, 0.56],
    bgRgb: [222, 218, 224],
    nightFactor: 0.35,
  },
  night: {
    labelZh: '夜間',
    sunAzimuthDeg: -42,
    sunElevationDeg: 38,
    sunRgb: [0.42, 0.54, 0.72],
    ambientRgb: [0.22, 0.27, 0.36],
    bgRgb: [58, 70, 84],
    nightFactor: 0.92,
  },
};

export function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function parseCellKey(k: string): [number, number] {
  const [a, b] = k.split(',');
  return [Number(a), Number(b)];
}

export function wallId(axis: WallAxis, c: number, s: number): string {
  return `${axis}:${c}:${s}`;
}
