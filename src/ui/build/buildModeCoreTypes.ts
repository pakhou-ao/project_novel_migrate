/**
 * Pure headless build-mode primitives & material swatches (zero Vite/JSON asset imports)
 * so Node.js v24 native ESM (`qa-smoke`, `qa-engine`) can import `src/core/engine.ts` cleanly.
 */

export const GRID_MIN = -8;
export const GRID_MAX = 8;
export const GRID_SPAN = GRID_MAX - GRID_MIN; // 16 x 16 cells of 1.0m each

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

export interface BuildSpriteCatalogEntry {
  catalogId: string;
  labelZh: string;
  theme: string;
  fw: number;
  fd: number;
  isLamp: boolean;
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
