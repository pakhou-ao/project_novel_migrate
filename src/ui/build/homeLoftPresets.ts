import type { SerializedHomeBuildState } from '../../core/types.ts';
import {
  BUILD_GRID_TIERS,
  cellKey,
  FLOOR_SWATCHES,
  resolveVenueGridBounds,
  WALL_SWATCHES,
  wallId,
  type BuildGridBounds,
  type FloorMatId,
  type PlacedBuildProp,
  type RoomStyleAssignment,
  type SimsBuildState,
  type WallAxis,
  type WallMatId,
  type WallOpeningKind,
  type WallSegmentSpec,
} from './buildModeCoreTypes.ts';

export type HomeLoftPresetId =
  | 'loft_standard'
  | 'loft_studio'
  | 'loft_onsen'
  | 'v2_salon_s'
  | 'v2_lounge_m'
  | 'v2_sento_l';

export const HOME_LOFT_PRESETS: ReadonlyArray<{ id: HomeLoftPresetId; labelZh: string }> = [
  { id: 'v2_salon_s', labelZh: '沙龍旗艦 S' },
  { id: 'v2_lounge_m', labelZh: '銀座酒廊 M' },
  { id: 'v2_sento_l', labelZh: '運河錢湯 L' },
  { id: 'loft_standard', labelZh: '標準閣樓' },
  { id: 'loft_studio', labelZh: '開放套房' },
  { id: 'loft_onsen', labelZh: '雙湯私宅' },
];

const VALID_WALL_MATS = new Set<string>(WALL_SWATCHES.map((s) => s.id));
const VALID_FLOOR_MATS = new Set<string>(FLOOR_SWATCHES.map((s) => s.id));

function addRectFloor(floorCells: Set<string>, x0: number, z0: number, x1: number, z1: number): void {
  for (let x = x0; x < x1; x++) {
    for (let z = z0; z < z1; z++) {
      floorCells.add(cellKey(x, z));
    }
  }
}

function setWallSeg(
  walls: Record<string, WallSegmentSpec>,
  axis: WallAxis,
  c: number,
  s: number,
  kind: WallOpeningKind = 'solid',
  openingId?: string,
  openingPart?: 0 | 1
): void {
  const id = wallId(axis, c, s);
  walls[id] = { id, axis, c, s, kind, openingId, openingPart };
}

function addOuterBoxWalls(
  walls: Record<string, WallSegmentSpec>,
  x0: number,
  z0: number,
  x1: number,
  z1: number
): void {
  for (let x = x0; x < x1; x++) {
    setWallSeg(walls, 'z', z0, x, 'solid');
    setWallSeg(walls, 'z', z1, x, 'solid');
  }
  for (let z = z0; z < z1; z++) {
    setWallSeg(walls, 'x', x0, z, 'solid');
    setWallSeg(walls, 'x', x1, z, 'solid');
  }
}

function addOpeningPair(
  walls: Record<string, WallSegmentSpec>,
  axis: WallAxis,
  c: number,
  sStart: number,
  kind: 'door' | 'window',
  openingId: string
): void {
  setWallSeg(walls, axis, c, sStart, kind, openingId, 0);
  setWallSeg(walls, axis, c, sStart + 1, kind, openingId, 1);
}

function buildWallsFromRooms(
  floorCells: ReadonlySet<string>,
  cellRoomIds: Readonly<Record<string, string>>,
  bounds: BuildGridBounds
): Record<string, WallSegmentSpec> {
  const walls: Record<string, WallSegmentSpec> = {};
  const checkEdge = (axis: WallAxis, c: number, s: number, negKey: string, posKey: string) => {
    const rNeg = floorCells.has(negKey) ? (cellRoomIds[negKey] ?? 'r_def') : null;
    const rPos = floorCells.has(posKey) ? (cellRoomIds[posKey] ?? 'r_def') : null;
    if (rNeg === rPos) return;
    const id = wallId(axis, c, s);
    walls[id] = { id, axis, c, s, kind: 'solid' };
  };
  for (let c = bounds.minX; c <= bounds.maxX; c++) {
    for (let s = bounds.minZ; s < bounds.maxZ; s++) {
      checkEdge('x', c, s, cellKey(c - 1, s), cellKey(c, s));
    }
  }
  for (let c = bounds.minZ; c <= bounds.maxZ; c++) {
    for (let s = bounds.minX; s < bounds.maxX; s++) {
      checkEdge('z', c, s, cellKey(s, c - 1), cellKey(s, c));
    }
  }
  return walls;
}

/**
 * Generates clean starter presets for the protagonist's home loft (`ginza_boss_loft`)
 * plus the 3 Furniture v2 S/M/L showcase venues (`v2_salon_s`, `v2_lounge_m`, `v2_sento_l`).
 * All pre-baked props strictly satisfy `canPlacePropAt` / `resolveSurfacePlacement`.
 */
export function createHomeLoftPresetState(presetId: HomeLoftPresetId = 'loft_standard'): SimsBuildState {
  const floorCells = new Set<string>();
  let walls: Record<string, WallSegmentSpec> = {};
  const cellRoomIds: Record<string, string> = {};
  const assignRoomRect = (x0: number, z0: number, x1: number, z1: number, roomTag: string) => {
    addRectFloor(floorCells, x0, z0, x1, z1);
    for (let x = x0; x < x1; x++) {
      for (let z = z0; z < z1; z++) {
        cellRoomIds[cellKey(x, z)] = roomTag;
      }
    }
  };

  if (presetId === 'v2_salon_s') {
    const bounds = BUILD_GRID_TIERS.S;
    assignRoomRect(-8, -8, 0, 8, 'rm_s_lobby');
    assignRoomRect(0, -8, 8, 0, 'rm_s_treat');
    assignRoomRect(0, 0, 8, 8, 'rm_s_bath');
    walls = buildWallsFromRooms(floorCells, cellRoomIds, bounds);
    addOpeningPair(walls, 'x', -8, 2, 'door', 'door_s_ext');
    addOpeningPair(walls, 'x', 0, -6, 'door', 'door_s_12');
    addOpeningPair(walls, 'x', 0, 3, 'door', 'door_s_13');
    addOpeningPair(walls, 'z', -8, -5, 'window', 'win_s_1');
    addOpeningPair(walls, 'z', -8, 3, 'window', 'win_s_2');
    addOpeningPair(walls, 'x', -8, -4, 'window', 'win_s_3');
    addOpeningPair(walls, 'x', 8, -5, 'window', 'win_s_4');
    addOpeningPair(walls, 'x', 8, 3, 'window', 'win_s_5');

    const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
      '-8,-8': { wallMatId: 'oat_plaster', floorMatId: 'natural_oak' },
      '0,-8': { wallMatId: 'warm_chalk', floorMatId: 'warm_hinoki' },
      '0,0': { wallMatId: 'onsen_stone', floorMatId: 'sento_slate' },
    };
    const roomNamesBySeed: Record<string, string> = {
      '-8,-8': '迎賓茶吧',
      '0,-8': '主調理室',
      '0,0': '冷泉湯間',
    };
    const props: PlacedBuildProp[] = [
      { instanceId: 's_counter', catalogId: 'v2_tea_bar_counter', yawDeg: 0, wx: -4.5, wz: -6.0, floorY: 0 },
      { instanceId: 's_stack_diffuser', catalogId: 'v2_ceramic_aroma_diffuser', yawDeg: 0, wx: -5.2, wz: -6.0, floorY: 0.96, hostPropId: 's_counter', surfaceKind: 'counter_top' },
      { instanceId: 's_shelf', catalogId: 'v2_apothecary_shop_shelf', yawDeg: 0, wx: -4.0, wz: -2.5, floorY: 0, lockedEssential: true },
      { instanceId: 's_stack_moss', catalogId: 'v2_ikebana_moss_planter', yawDeg: 180, wx: -4.0, wz: -2.5, floorY: 1.06, hostPropId: 's_shelf', surfaceKind: 'shelf_tier' },
      { instanceId: 's_rug', catalogId: 'v2_woven_linen_floor_rug', yawDeg: 0, wx: -4.0, wz: 4.5, floorY: 0 },
      { instanceId: 's_stack_lamp', catalogId: 'f243_cantilevered_arc_floor_lamp', yawDeg: 90, wx: -4.0, wz: 4.5, floorY: 0.035, hostPropId: 's_rug', surfaceKind: 'floor_rug' },
      { instanceId: 's_treat', catalogId: 'v2_treatment_bed_hinoki', yawDeg: 0, wx: 3.0, wz: -3.5, floorY: 0, lockedEssential: true },
      { instanceId: 's_stack_tray', catalogId: 'v2_hinoki_towel_tray', yawDeg: 270, wx: 3.0, wz: -4.5, floorY: 0.83, hostPropId: 's_treat', surfaceKind: 'bed_top' },
      { instanceId: 's_desk', catalogId: 'v2_ginza_study_desk', yawDeg: 90, wx: 6.5, wz: -4.0, floorY: 0, lockedEssential: true },
      { instanceId: 's_stack_andon', catalogId: 'v2_washi_andon_table_lamp', yawDeg: 0, wx: 6.5, wz: -4.0, floorY: 0.77, hostPropId: 's_desk', surfaceKind: 'table_top' },
      { instanceId: 's_bath', catalogId: 'f003_hinoki_cold_plunge_barrel', yawDeg: 0, wx: 4.5, wz: 4.5, floorY: 0, lockedEssential: true },
      { instanceId: 's_daybed', catalogId: 'f107_cashmere_throw_lounge_daybed', yawDeg: 0, wx: 4.5, wz: 1.2, floorY: 0 },
    ];
    return {
      venueId: 'spa_hq',
      gridTier: 'S',
      bounds,
      floorCells,
      cellRoomIds,
      roomNamesBySeed,
      walls,
      roomStylesBySeed,
      props,
    };
  }

  if (presetId === 'v2_lounge_m') {
    const bounds = BUILD_GRID_TIERS.M;
    assignRoomRect(-12, -10, 0, 10, 'rm_m_hall');
    assignRoomRect(0, -10, 12, 10, 'rm_m_vip');
    walls = buildWallsFromRooms(floorCells, cellRoomIds, bounds);
    addOpeningPair(walls, 'x', -12, 3, 'door', 'door_m_ext');
    addOpeningPair(walls, 'x', 0, -1, 'door', 'door_m_mid');
    addOpeningPair(walls, 'z', -10, -8, 'window', 'win_m_1');
    addOpeningPair(walls, 'z', -10, 4, 'window', 'win_m_2');
    addOpeningPair(walls, 'x', 12, -4, 'window', 'win_m_3');

    const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
      '-12,-10': { wallMatId: 'oat_plaster', floorMatId: 'natural_oak' },
      '0,-10': { wallMatId: 'hinoki_wainscot', floorMatId: 'walnut_parquet' },
    };
    const roomNamesBySeed: Record<string, string> = {
      '-12,-10': '銀座茶吧廳',
      '0,-10': 'VIP 貴賓室',
    };
    const props: PlacedBuildProp[] = [
      { instanceId: 'm_counter', catalogId: 'v2_tea_bar_counter', yawDeg: 0, wx: -8.0, wz: -7.5, floorY: 0 },
      { instanceId: 'm_stack_diffuser', catalogId: 'v2_ceramic_aroma_diffuser', yawDeg: 0, wx: -8.5, wz: -7.5, floorY: 0.96, hostPropId: 'm_counter', surfaceKind: 'counter_top' },
      { instanceId: 'm_shelf', catalogId: 'v2_apothecary_shop_shelf', yawDeg: 0, wx: -3.5, wz: -7.5, floorY: 0, lockedEssential: true },
      { instanceId: 'm_stack_moss', catalogId: 'v2_ikebana_moss_planter', yawDeg: 0, wx: -3.5, wz: -7.5, floorY: 1.06, hostPropId: 'm_shelf', surfaceKind: 'shelf_tier' },
      { instanceId: 'm_sofa', catalogId: 'f095_chesterfield_tufted_sofa_3seat', yawDeg: 90, wx: -9.5, wz: -1.0, floorY: 0 },
      { instanceId: 'm_rug', catalogId: 'v2_woven_linen_floor_rug', yawDeg: 0, wx: -5.0, wz: 0.5, floorY: 0 },
      { instanceId: 'm_stack_lamp', catalogId: 'f243_cantilevered_arc_floor_lamp', yawDeg: 0, wx: -5.0, wz: 0.5, floorY: 0.035, hostPropId: 'm_rug', surfaceKind: 'floor_rug' },
      { instanceId: 'm_table', catalogId: 'v2_chabudai_low_tea_table', yawDeg: 0, wx: -5.0, wz: 6.0, floorY: 0 },
      { instanceId: 'm_stack_andon', catalogId: 'v2_washi_andon_table_lamp', yawDeg: 90, wx: -5.0, wz: 6.0, floorY: 0.52, hostPropId: 'm_table', surfaceKind: 'table_top' },
      { instanceId: 'm_treat', catalogId: 'v2_treatment_bed_hinoki', yawDeg: 0, wx: 6.0, wz: -5.5, floorY: 0, lockedEssential: true },
      { instanceId: 'm_stack_tray', catalogId: 'v2_hinoki_towel_tray', yawDeg: 0, wx: 6.0, wz: -6.5, floorY: 0.83, hostPropId: 'm_treat', surfaceKind: 'bed_top' },
      { instanceId: 'm_desk', catalogId: 'v2_ginza_study_desk', yawDeg: 180, wx: 9.0, wz: 0.5, floorY: 0, lockedEssential: true },
      { instanceId: 'm_sleep', catalogId: 'v2_loft_platform_sleep_bed', yawDeg: 0, wx: 6.5, wz: 6.0, floorY: 0 },
      { instanceId: 'm_daybed', catalogId: 'f107_cashmere_throw_lounge_daybed', yawDeg: 270, wx: 2.5, wz: 5.5, floorY: 0 },
    ];
    return {
      venueId: 'ginza_lounge',
      gridTier: 'M',
      bounds,
      floorCells,
      cellRoomIds,
      roomNamesBySeed,
      walls,
      roomStylesBySeed,
      props,
    };
  }

  if (presetId === 'v2_sento_l') {
    const bounds = BUILD_GRID_TIERS.L;
    // 4-Zone Non-Box 108 m² Multi-Pool Super-Bathhouse (`canal_sento`); SW [-16..-6] × [6..12] stays open setback
    assignRoomRect(-16, -12, -6, 6, 'rm_l_bandai');   // Zone 1: 番台玄關與牛奶休憩廳
    assignRoomRect(-6, -12, 10, 6, 'rm_l_main_bath'); // Zone 2: 檜木白湯主大浴場
    assignRoomRect(10, -12, 16, 6, 'rm_l_sauna');     // Zone 3: 高溫杉木桑拿與水風呂區
    assignRoomRect(-6, 6, 16, 12, 'rm_l_roten');      // Zone 4: 運河露天青石岩湯庭園

    walls = buildWallsFromRooms(floorCells, cellRoomIds, bounds);
    // Exterior entrance & 3 interior double-doors connecting all 4 zones
    addOpeningPair(walls, 'x', -16, -2, 'door', 'door_l_ext');
    addOpeningPair(walls, 'x', -6, -2, 'door', 'door_l_12');
    addOpeningPair(walls, 'x', 10, -2, 'door', 'door_l_23');
    addOpeningPair(walls, 'z', 6, -3, 'door', 'door_l_24');

    // Zone 1 daylight windows, Zone 2 north high privacy windows, Zone 3 window & Zone 4 panoramic canal windows
    addOpeningPair(walls, 'z', -12, -12, 'window', 'win_l_z1_n');
    addOpeningPair(walls, 'x', -16, 2, 'window', 'win_l_z1_w');
    for (const hx of [-3, -2, 4, 5]) {
      const hid = wallId('z', -12, hx);
      walls[hid] = {
        id: hid,
        axis: 'z',
        c: -12,
        s: hx,
        kind: 'window',
        openingId: `win_l_high_${hx}`,
        openingPart: 0,
        openingSpan: 1,
        openingPresetId: 'win_high_1m',
      };
    }
    addOpeningPair(walls, 'x', 16, -2, 'window', 'win_l_z3_e');
    for (const [oid, sx] of [
      ['win_l_canal_1', 1],
      ['win_l_canal_2', 5],
      ['win_l_canal_3', 9],
    ] as const) {
      addOpeningPair(walls, 'z', 12, sx, 'window', oid);
      walls[wallId('z', 12, sx)].openingPresetId = 'win_tall_2m';
      walls[wallId('z', 12, sx)].openingSpan = 2;
      walls[wallId('z', 12, sx + 1)].openingPresetId = 'win_tall_2m';
      walls[wallId('z', 12, sx + 1)].openingSpan = 2;
    }

    const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
      '-16,-12': { wallMatId: 'hinoki_wainscot', floorMatId: 'warm_hinoki' },
      '-6,-12': { wallMatId: 'onsen_stone', floorMatId: 'sento_slate' },
      '10,-12': { wallMatId: 'hinoki_wainscot', floorMatId: 'sento_slate' },
      '-6,6': { wallMatId: 'sage_mist', floorMatId: 'travertine_warm' },
    };
    const roomNamesBySeed: Record<string, string> = {
      '-16,-12': '番台休憩廳',
      '-6,-12': '檜木大浴場',
      '10,-12': '桑拿水風呂',
      '-6,6': '露天岩湯苑',
    };

    const props: PlacedBuildProp[] = [
      // Zone 1 — 番台玄關與牛奶休憩廳
      { instanceId: 'l_bandai', catalogId: 'sento_bandai_milk_counter', yawDeg: 0, wx: -11.0, wz: -9.5, floorY: 0, lockedEssential: true },
      { instanceId: 'l_milk_crate', catalogId: 'sento_glass_milk_crate_caddy', yawDeg: 0, wx: -11.6, wz: -9.5, floorY: 0.96, hostPropId: 'l_bandai', surfaceKind: 'counter_top' },
      { instanceId: 'l_rug', catalogId: 'v2_woven_linen_floor_rug', yawDeg: 0, wx: -13.0, wz: 3.0, floorY: 0 },
      { instanceId: 'l_chabudai', catalogId: 'v2_chabudai_low_tea_table', yawDeg: 0, wx: -13.0, wz: 3.0, floorY: 0.035, hostPropId: 'l_rug', surfaceKind: 'floor_rug' },
      { instanceId: 'l_andon', catalogId: 'v2_washi_andon_table_lamp', yawDeg: 0, wx: -13.0, wz: 3.0, floorY: 0.555, hostPropId: 'l_chabudai', surfaceKind: 'table_top' },
      { instanceId: 'l_daybed', catalogId: 'f107_cashmere_throw_lounge_daybed', yawDeg: 90, wx: -8.0, wz: 3.0, floorY: 0 },

      // Zone 2 — 檜木白湯主大浴場 (Immovable XL Pool #1: 10×6m = 60 m² + 2× Washing Station Rows)
      { instanceId: 'l_grand_hinoki_xl', catalogId: 'sento_grand_hinoki_bath_xl', yawDeg: 0, wx: 2.0, wz: -2.0, floorY: 0, immovable: true, lockedEssential: true },
      { instanceId: 'l_wash_1', catalogId: 'sento_washing_station_row', yawDeg: 0, wx: -1.5, wz: -10.5, floorY: 0 },
      { instanceId: 'l_oke_1', catalogId: 'sento_hinoki_oke_stool_set', yawDeg: 0, wx: -1.5, wz: -10.5, floorY: 0.78, hostPropId: 'l_wash_1', surfaceKind: 'counter_top' },
      { instanceId: 'l_wash_2', catalogId: 'sento_washing_station_row', yawDeg: 0, wx: 5.5, wz: -10.5, floorY: 0 },
      { instanceId: 'l_oke_2', catalogId: 'sento_hinoki_oke_stool_set', yawDeg: 180, wx: 5.5, wz: -10.5, floorY: 0.78, hostPropId: 'l_wash_2', surfaceKind: 'counter_top' },

      // Zone 3 — 高溫杉木桑拿與水風呂區 (Immovable Sauna Bench + Immovable Pool #3: 4×4m = 16 m²)
      { instanceId: 'l_sauna_bench', catalogId: 'sento_cedar_tiered_sauna_bench', yawDeg: 90, wx: 14.5, wz: -7.5, floorY: 0, immovable: true, lockedEssential: true },
      { instanceId: 'l_mizuburo', catalogId: 'sento_mizuburo_cold_plunge', yawDeg: 0, wx: 13.0, wz: 3.0, floorY: 0, immovable: true, lockedEssential: true },

      // Zone 4 — 運河露天青石岩湯庭園 (Immovable XL Pool #2: 8×4m = 32 m² + East Garden Steam Bench)
      { instanceId: 'l_roten_rock_xl', catalogId: 'sento_roten_canal_rock_bath', yawDeg: 0, wx: 6.0, wz: 9.0, floorY: 0, immovable: true, lockedEssential: true },
      { instanceId: 'l_roten_bench', catalogId: 'f054_hinoki_cypress_steam_bench', yawDeg: 270, wx: 14.0, wz: 9.0, floorY: 0 },
      { instanceId: 'l_roten_tray', catalogId: 'v2_hinoki_towel_tray', yawDeg: 270, wx: 14.0, wz: 8.3, floorY: 0.88, hostPropId: 'l_roten_bench', surfaceKind: 'table_top' },
      { instanceId: 'l_roten_moss', catalogId: 'v2_ikebana_moss_planter', yawDeg: 0, wx: 14.0, wz: 9.7, floorY: 0.88, hostPropId: 'l_roten_bench', surfaceKind: 'table_top' },
    ];

    return {
      venueId: 'canal_sento',
      gridTier: 'L',
      bounds,
      floorCells,
      cellRoomIds,
      roomNamesBySeed,
      walls,
      roomStylesBySeed,
      props,
    };
  }

  addOuterBoxWalls(walls, -7, -5, 7, 5);

  if (presetId === 'loft_studio') {
    assignRoomRect(-7, -5, 1, 5, 'rm_studio_main');
    assignRoomRect(1, -5, 7, 5, 'rm_studio_bath');
    for (let z = -5; z < 5; z++) {
      setWallSeg(walls, 'x', 1, z, 'solid');
    }
    addOpeningPair(walls, 'x', 1, -1, 'door', 'door_studio_bath');
    addOpeningPair(walls, 'x', -7, 2, 'door', 'door_ext_entry');
    addOpeningPair(walls, 'z', -5, -5, 'window', 'win_studio_1');
    addOpeningPair(walls, 'z', -5, -2, 'window', 'win_studio_2');
    addOpeningPair(walls, 'x', 7, -1, 'window', 'win_studio_bath');

    const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
      '-7,-5': { wallMatId: 'oat_plaster', floorMatId: 'natural_oak' },
      '1,-5': { wallMatId: 'onsen_stone', floorMatId: 'sento_slate' },
    };
    const roomNamesBySeed: Record<string, string> = {
      '-7,-5': '開放套房',
      '1,-5': '青石湯屋',
    };
    const props: PlacedBuildProp[] = [
      { instanceId: 'loft_f095', catalogId: 'f095_chesterfield_tufted_sofa_3seat', yawDeg: 0, wx: -3.5, wz: -3.0, floorY: 0 },
      { instanceId: 'loft_f107', catalogId: 'f107_cashmere_throw_lounge_daybed', yawDeg: 270, wx: -5.5, wz: 2.0, floorY: 0 },
      { instanceId: 'loft_f243', catalogId: 'f243_cantilevered_arc_floor_lamp', yawDeg: 90, wx: -0.5, wz: 3.5, floorY: 0 },
      { instanceId: 'loft_f003', catalogId: 'f003_hinoki_cold_plunge_barrel', yawDeg: 0, wx: 4.5, wz: -2.0, floorY: 0 },
      { instanceId: 'loft_f054', catalogId: 'f054_hinoki_cypress_steam_bench', yawDeg: 0, wx: 4.0, wz: 2.5, floorY: 0 },
    ];
    return { floorCells, cellRoomIds, roomNamesBySeed, walls, roomStylesBySeed, props };
  }

  if (presetId === 'loft_onsen') {
    assignRoomRect(-7, -5, 0, 5, 'rm_onsen_lounge');
    assignRoomRect(0, -5, 7, 5, 'rm_onsen_bath');
    for (let z = -5; z < 5; z++) {
      setWallSeg(walls, 'x', 0, z, 'solid');
    }
    addOpeningPair(walls, 'x', 0, 1, 'door', 'door_onsen_bath');
    addOpeningPair(walls, 'x', -7, 2, 'door', 'door_ext_entry');
    addOpeningPair(walls, 'x', -7, -2, 'window', 'win_onsen_lounge');
    addOpeningPair(walls, 'z', -5, 2, 'window', 'win_onsen_bath_n');
    addOpeningPair(walls, 'x', 7, 1, 'window', 'win_onsen_bath_e');

    const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
      '-7,-5': { wallMatId: 'hinoki_wainscot', floorMatId: 'coastal_tatami' },
      '0,-5': { wallMatId: 'sage_mist', floorMatId: 'cream_terrazzo' },
    };
    const roomNamesBySeed: Record<string, string> = {
      '-7,-5': '檜木寢居',
      '0,-5': '雙湯私苑',
    };
    const props: PlacedBuildProp[] = [
      { instanceId: 'loft_f107', catalogId: 'f107_cashmere_throw_lounge_daybed', yawDeg: 0, wx: -3.5, wz: -3.5, floorY: 0 },
      { instanceId: 'loft_f095', catalogId: 'f095_chesterfield_tufted_sofa_3seat', yawDeg: 0, wx: -3.5, wz: 0.0, floorY: 0 },
      { instanceId: 'loft_f243', catalogId: 'f243_cantilevered_arc_floor_lamp', yawDeg: 0, wx: -1.5, wz: 3.5, floorY: 0 },
      { instanceId: 'loft_f003', catalogId: 'f003_hinoki_cold_plunge_barrel', yawDeg: 0, wx: 4.0, wz: -2.0, floorY: 0 },
      { instanceId: 'loft_f054', catalogId: 'f054_hinoki_cypress_steam_bench', yawDeg: 90, wx: 2.0, wz: 2.5, floorY: 0 },
    ];
    return { floorCells, cellRoomIds, roomNamesBySeed, walls, roomStylesBySeed, props };
  }

  // Default: `loft_standard` (`標準閣樓`) — Living Parlor + Private Bedroom + Hinoki Bath Suite
  assignRoomRect(-7, -5, 0, 5, 'rm_std_parlor');
  assignRoomRect(0, -5, 7, 0, 'rm_std_bed');
  assignRoomRect(0, 0, 7, 5, 'rm_std_bath');
  for (let z = -5; z < 5; z++) {
    setWallSeg(walls, 'x', 0, z, 'solid');
  }
  for (let x = 0; x < 7; x++) {
    setWallSeg(walls, 'z', 0, x, 'solid');
  }
  addOpeningPair(walls, 'x', -7, 2, 'door', 'door_ext_entry');
  addOpeningPair(walls, 'x', 0, -3, 'door', 'door_living_bed');
  addOpeningPair(walls, 'x', 0, 1, 'door', 'door_living_bath');
  addOpeningPair(walls, 'z', -5, -5, 'window', 'win_parlor_1');
  addOpeningPair(walls, 'z', -5, -2, 'window', 'win_parlor_2');
  addOpeningPair(walls, 'z', -5, 3, 'window', 'win_bedroom_1');
  addOpeningPair(walls, 'x', 7, 1, 'window', 'win_bath_1');

  const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
    '-7,-5': { wallMatId: 'oat_plaster', floorMatId: 'natural_oak' },
    '0,-5': { wallMatId: 'warm_chalk', floorMatId: 'warm_hinoki' },
    '0,0': { wallMatId: 'onsen_stone', floorMatId: 'sento_slate' },
  };
  const roomNamesBySeed: Record<string, string> = {
    '-7,-5': '起居廳',
    '0,-5': '主臥室',
    '0,0': '湯浴間',
  };
  const props: PlacedBuildProp[] = [
    { instanceId: 'loft_f095', catalogId: 'f095_chesterfield_tufted_sofa_3seat', yawDeg: 0, wx: -3.5, wz: -3.5, floorY: 0 },
    { instanceId: 'loft_f243', catalogId: 'f243_cantilevered_arc_floor_lamp', yawDeg: 90, wx: -1.5, wz: 0.0, floorY: 0 },
    { instanceId: 'loft_f107', catalogId: 'f107_cashmere_throw_lounge_daybed', yawDeg: 0, wx: 3.5, wz: -3.5, floorY: 0 },
    { instanceId: 'loft_f003', catalogId: 'f003_hinoki_cold_plunge_barrel', yawDeg: 0, wx: 4.5, wz: 2.5, floorY: 0 },
    { instanceId: 'loft_f054', catalogId: 'f054_hinoki_cypress_steam_bench', yawDeg: 90, wx: 1.5, wz: 2.5, floorY: 0 },
  ];
  return { floorCells, cellRoomIds, roomNamesBySeed, walls, roomStylesBySeed, props };
}

export function serializeHomeBuildState(state: SimsBuildState, presetId = 'custom'): SerializedHomeBuildState {
  const wallsCopy: SerializedHomeBuildState['walls'] = {};
  for (const [k, w] of Object.entries(state.walls)) {
    wallsCopy[k] = { ...w };
  }
  const stylesCopy: SerializedHomeBuildState['roomStylesBySeed'] = {};
  for (const [k, v] of Object.entries(state.roomStylesBySeed)) {
    stylesCopy[k] = { wallMatId: v.wallMatId, floorMatId: v.floorMatId };
  }
  return {
    version: 1,
    presetId,
    venueId: state.venueId,
    gridTier: state.gridTier ?? state.bounds?.tier,
    floorCells: Array.from(state.floorCells).sort(),
    cellRoomIds: state.cellRoomIds ? { ...state.cellRoomIds } : undefined,
    roomNamesBySeed: state.roomNamesBySeed ? { ...state.roomNamesBySeed } : undefined,
    walls: wallsCopy,
    roomStylesBySeed: stylesCopy,
    props: state.props.map((p) => ({ ...p })),
  };
}

export function deserializeHomeBuildState(raw?: SerializedHomeBuildState | null): SimsBuildState {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.floorCells) || raw.floorCells.length === 0) {
    return createHomeLoftPresetState('loft_standard');
  }
  const walls: Record<string, WallSegmentSpec> = {};
  for (const [k, w] of Object.entries(raw.walls ?? {})) {
    walls[k] = { ...w };
  }
  const roomStylesBySeed: Record<string, RoomStyleAssignment> = {};
  for (const [k, st] of Object.entries(raw.roomStylesBySeed ?? {})) {
    roomStylesBySeed[k] = {
      wallMatId: (VALID_WALL_MATS.has(st.wallMatId) ? st.wallMatId : 'oat_plaster') as WallMatId,
      floorMatId: (VALID_FLOOR_MATS.has(st.floorMatId) ? st.floorMatId : 'natural_oak') as FloorMatId,
    };
  }
  const bounds =
    raw.venueId || raw.gridTier ? resolveVenueGridBounds(raw.venueId, raw.gridTier) : undefined;
  return {
    venueId: raw.venueId,
    gridTier: bounds?.tier ?? raw.gridTier,
    bounds,
    floorCells: new Set(raw.floorCells),
    cellRoomIds: raw.cellRoomIds ? { ...raw.cellRoomIds } : undefined,
    roomNamesBySeed: raw.roomNamesBySeed ? { ...raw.roomNamesBySeed } : undefined,
    walls,
    roomStylesBySeed,
    props: Array.isArray(raw.props) ? raw.props.map((p) => ({ ...p })) : [],
  };
}
