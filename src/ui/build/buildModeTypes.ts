import { BUILD_MODE_MANIFEST, BUILD_PROP_URLS, type BuildPropUrls } from './generatedBuildModeAssets.ts';
import {
  BUILD_GRID_TIERS,
  GRID_MIN,
  GRID_MAX,
  GRID_SPAN,
  OPENING_CATALOG,
  WALL_SWATCHES,
  FLOOR_SWATCHES,
  DEFAULT_BUILD_SHADING,
  TIME_PRESET_LIGHTING,
  resolveOpeningPresetItem,
  resolveOpeningMeta,
  resolvePropPlaceableSurfaces,
  resolvePropProvidedSurface,
  resolveSurfacePlacement,
  resolveVenueGridBounds,
  cellKey,
  parseCellKey,
  wallId,
  type BuildGridBounds,
  type BuildVenueTier,
  type BuildToolKind,
  type WallCutawayMode,
  type TimeOfDayPreset,
  type BuildDebugViewMode,
  type WallOpeningKind,
  type WallAxis,
  type OpeningPresetId,
  type OpeningCatalogItem,
  type WallMatId,
  type FloorMatId,
  type MaterialPatternKind,
  type MaterialSwatchMeta,
  type WallSegmentSpec,
  type PlacedBuildProp,
  type RoomStyleAssignment,
  type DetectedRoomRegion,
  type BuildSpriteCatalogEntry,
  type BuildShadingSettings,
  type SimsBuildState,
} from './buildModeCoreTypes.ts';

import {
  FURNITURE_V2_BY_ID,
  isPropImmovable,
  resolvePropInteractionSpec,
  violatesDoorwayClearance,
} from './furnitureV2Contract.ts';

export {
  BUILD_GRID_TIERS,
  GRID_MIN,
  GRID_MAX,
  GRID_SPAN,
  OPENING_CATALOG,
  WALL_SWATCHES,
  FLOOR_SWATCHES,
  DEFAULT_BUILD_SHADING,
  TIME_PRESET_LIGHTING,
  resolveOpeningPresetItem,
  resolveOpeningMeta,
  resolvePropPlaceableSurfaces,
  resolvePropProvidedSurface,
  resolveSurfacePlacement,
  resolveVenueGridBounds,
  cellKey,
  parseCellKey,
  wallId,
};

export type { BuildGridBounds, BuildVenueTier };

export function resolveEffectiveGridBounds(
  state: Pick<SimsBuildState, 'bounds' | 'venueId' | 'gridTier'>,
  override?: BuildGridBounds
): BuildGridBounds {
  if (override) return override;
  if (state.bounds) return state.bounds;
  if (state.venueId || state.gridTier) {
    return resolveVenueGridBounds(state.venueId, state.gridTier);
  }
  return BUILD_GRID_TIERS.S;
}

export type {
  BuildToolKind,
  WallCutawayMode,
  TimeOfDayPreset,
  BuildDebugViewMode,
  WallOpeningKind,
  WallAxis,
  OpeningPresetId,
  OpeningCatalogItem,
  WallMatId,
  FloorMatId,
  MaterialPatternKind,
  MaterialSwatchMeta,
  WallSegmentSpec,
  PlacedBuildProp,
  RoomStyleAssignment,
  DetectedRoomRegion,
  BuildSpriteCatalogEntry,
  BuildShadingSettings,
  SimsBuildState,
};

export interface BuildSpriteManifestMeta {
  spriteKey: string;
  catalogId: string;
  labelZh: string;
  yawDeg: number;
  sizePx: number;
  orthoUnits: number;
  anchorUv: [number, number];
  isLamp: boolean;
  sizeX_m: number;
  sizeZ_m: number;
  lights: ReadonlyArray<ReadonlyArray<number>>;
  proxyVerts: ReadonlyArray<number>;
  proxyIndices: ReadonlyArray<number>;
  proxyTriCount: number;
  urls: BuildPropUrls;
}


export const BUILD_CATALOG: ReadonlyArray<BuildSpriteCatalogEntry> =
  BUILD_MODE_MANIFEST.catalog as ReadonlyArray<BuildSpriteCatalogEntry>;

export const BUILD_SPRITES_BY_KEY: Readonly<Record<string, BuildSpriteManifestMeta>> = (() => {
  const raw = BUILD_MODE_MANIFEST.sprites as unknown as Record<string, Omit<BuildSpriteManifestMeta, 'urls'>>;
  const out: Record<string, BuildSpriteManifestMeta> = {};
  for (const [skey, meta] of Object.entries(raw)) {
    const urls = BUILD_PROP_URLS[skey];
    if (!urls) continue;
    out[skey] = { ...meta, urls };
  }
  return out;
})();

export function resolveSpriteMeta(catalogId: string, yawDeg: number): BuildSpriteManifestMeta | null {
  const entry = BUILD_CATALOG.find((c) => c.catalogId === catalogId);
  if (!entry) return null;
  const yaw = ((Math.round(yawDeg / 90) * 90) % 360 + 360) % 360;
  const skey = `${catalogId}__y${yaw}__${entry.theme}`;
  return BUILD_SPRITES_BY_KEY[skey] ?? null;
}


export function detectRoomsAndMaterials(state: SimsBuildState): {
  rooms: DetectedRoomRegion[];
  cellToRoom: Map<string, DetectedRoomRegion>;
} {
  const gridBounds = resolveEffectiveGridBounds(state);
  const visited = new Set<string>();
  const rawComponents: Array<{ cells: Array<[number, number]>; seedKey: string; minX: number; minZ: number; maxX: number; maxZ: number }> = [];
  const roomIds = state.cellRoomIds;

  const sortedCells = Array.from(state.floorCells)
    .map(parseCellKey)
    .sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]));

  for (const [sx, sz] of sortedCells) {
    const sk = cellKey(sx, sz);
    if (visited.has(sk)) continue;
    const queue: Array<[number, number]> = [[sx, sz]];
    visited.add(sk);
    const cells: Array<[number, number]> = [];
    let minX = sx;
    let minZ = sz;
    let maxX = sx + 1;
    let maxZ = sz + 1;

    while (queue.length > 0) {
      const [cx, cz] = queue.shift()!;
      const curKey = cellKey(cx, cz);
      cells.push([cx, cz]);
      if (cx < minX) minX = cx;
      if (cz < minZ) minZ = cz;
      if (cx + 1 > maxX) maxX = cx + 1;
      if (cz + 1 > maxZ) maxZ = cz + 1;

      const neighbors: Array<[number, number, string]> = [
        [cx - 1, cz, wallId('x', cx, cz)],
        [cx + 1, cz, wallId('x', cx + 1, cz)],
        [cx, cz - 1, wallId('z', cz, cx)],
        [cx, cz + 1, wallId('z', cz + 1, cx)],
      ];
      for (const [nx, nz, wid] of neighbors) {
        if (nx < gridBounds.minX || nx >= gridBounds.maxX || nz < gridBounds.minZ || nz >= gridBounds.maxZ) continue;
        const nk = cellKey(nx, nz);
        if (visited.has(nk) || !state.floorCells.has(nk)) continue;
        if (state.walls[wid]) continue;
        if (roomIds && roomIds[curKey] && roomIds[nk] && roomIds[curKey] !== roomIds[nk]) continue;
        visited.add(nk);
        queue.push([nx, nz]);
      }
    }

    cells.sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]));
    rawComponents.push({
      cells,
      seedKey: cellKey(cells[0][0], cells[0][1]),
      minX,
      minZ,
      maxX,
      maxZ,
    });
  }

  const rooms: DetectedRoomRegion[] = [];
  const cellToRoom = new Map<string, DetectedRoomRegion>();

  rawComponents.forEach((comp, idx) => {
    let assigned: RoomStyleAssignment | undefined = state.roomStylesBySeed[comp.seedKey];
    if (!assigned) {
      for (const [cx, cz] of comp.cells) {
        const hit = state.roomStylesBySeed[cellKey(cx, cz)];
        if (hit) {
          assigned = hit;
          break;
        }
      }
    }
    let customName: string | undefined = state.roomNamesBySeed?.[comp.seedKey];
    if (!customName && state.roomNamesBySeed) {
      for (const [cx, cz] of comp.cells) {
        const nm = state.roomNamesBySeed[cellKey(cx, cz)];
        if (nm) {
          customName = nm;
          break;
        }
      }
    }
    const wallMatId = assigned?.wallMatId ?? (idx % 2 === 0 ? 'oat_plaster' : 'onsen_stone');
    const floorMatId = assigned?.floorMatId ?? (idx % 2 === 0 ? 'natural_oak' : 'sento_slate');
    const cset = new Set(comp.cells.map(([cx, cz]) => cellKey(cx, cz)));

    let hasDoorOnEdge = rawComponents.length <= 1;
    if (!hasDoorOnEdge) {
      for (const [cx, cz] of comp.cells) {
        const edgeIds = [
          wallId('x', cx, cz),
          wallId('x', cx + 1, cz),
          wallId('z', cz, cx),
          wallId('z', cz + 1, cx),
        ];
        if (edgeIds.some((eid) => state.walls[eid]?.kind === 'door')) {
          hasDoorOnEdge = true;
          break;
        }
      }
    }

    const region: DetectedRoomRegion = {
      id: `room_${idx + 1}`,
      seedKey: comp.seedKey,
      index: idx,
      labelZh: customName && customName.trim().length > 0 ? customName.trim() : `房間 ${idx + 1}`,
      customName: customName?.trim() || undefined,
      hasDoorAccess: hasDoorOnEdge,
      cells: comp.cells,
      cellKeys: cset,
      wallMatId,
      floorMatId,
      bounds: [comp.minX, comp.minZ, comp.maxX, comp.maxZ],
    };
    rooms.push(region);
    for (const k of cset) cellToRoom.set(k, region);
  });

  return { rooms, cellToRoom };
}

export function createStarterBuildState(): SimsBuildState {
  const floorCells = new Set<string>();
  const walls: Record<string, WallSegmentSpec> = {};

  const addRectFloor = (x0: number, z0: number, x1: number, z1: number) => {
    for (let x = x0; x < x1; x++) {
      for (let z = z0; z < z1; z++) {
        floorCells.add(cellKey(x, z));
      }
    }
  };
  const setWall = (axis: WallAxis, c: number, s: number, kind: WallOpeningKind = 'solid', openingId?: string, openingPart?: 0 | 1) => {
    const id = wallId(axis, c, s);
    walls[id] = { id, axis, c, s, kind, openingId, openingPart };
  };

  // Room 1 (Living Loft: [-7..1) x [-5..4)) & Room 2 (Bath Suite: [1..7) x [-5..4))
  addRectFloor(-7, -5, 1, 4);
  addRectFloor(1, -5, 7, 4);

  // Outer perimeter walls around [-7..7] x [-5..4]
  for (let x = -7; x < 7; x++) {
    setWall('z', -5, x, 'solid');
    setWall('z', 4, x, 'solid');
  }
  for (let z = -5; z < 4; z++) {
    setWall('x', -7, z, 'solid');
    setWall('x', 7, z, 'solid');
    setWall('x', 1, z, 'solid'); // Partition wall between Loft & Bath
  }

  // Three 2m panoramic windows on back walls casting crisp sunlight strips across furniture
  setWall('z', -5, -5, 'window', 'win_loft_1', 0);
  setWall('z', -5, -4, 'window', 'win_loft_1', 1);
  setWall('z', -5, -2, 'window', 'win_loft_2', 0);
  setWall('z', -5, -1, 'window', 'win_loft_2', 1);
  setWall('x', -7, -2, 'window', 'win_loft_side', 0);
  setWall('x', -7, -1, 'window', 'win_loft_side', 1);
  setWall('z', -5, 3, 'window', 'win_bath_1', 0);
  setWall('z', -5, 4, 'window', 'win_bath_1', 1);

  // One 2m framed interior doorway connecting Living Loft and Bath Suite
  setWall('x', 1, -1, 'door', 'door_loft_bath', 0);
  setWall('x', 1, 0, 'door', 'door_loft_bath', 1);

  const roomStylesBySeed: Record<string, RoomStyleAssignment> = {
    '-7,-5': { wallMatId: 'oat_plaster', floorMatId: 'natural_oak' },
    '1,-5': { wallMatId: 'onsen_stone', floorMatId: 'sento_slate' },
  };

  const props: PlacedBuildProp[] = [
    {
      instanceId: 'starter_f095',
      catalogId: 'f095_chesterfield_tufted_sofa_3seat',
      yawDeg: 0,
      wx: -3.0,
      wz: -2.0,
      floorY: 0.0,
    },
    {
      instanceId: 'starter_f107',
      catalogId: 'f107_cashmere_throw_lounge_daybed',
      yawDeg: 270,
      wx: -5.0,
      wz: 1.5,
      floorY: 0.0,
    },
    {
      instanceId: 'starter_f243',
      catalogId: 'f243_cantilevered_arc_floor_lamp',
      yawDeg: 90,
      wx: -0.5,
      wz: 2.0,
      floorY: 0.0,
    },
    {
      instanceId: 'starter_f003',
      catalogId: 'f003_hinoki_cold_plunge_barrel',
      yawDeg: 0,
      wx: 4.6,
      wz: -2.6,
      floorY: 0.0,
    },
    {
      instanceId: 'starter_f054',
      catalogId: 'f054_hinoki_cypress_steam_bench',
      yawDeg: 90,
      wx: 5.0,
      wz: 1.8,
      floorY: 0.0,
    },
  ];

  return { floorCells, walls, roomStylesBySeed, props };
}

export function canPlacePropAt(
  state: SimsBuildState,
  catalogId: string,
  yawDeg: number,
  wx: number,
  wz: number,
  ignoreInstanceId?: string
): boolean {
  const meta = resolveSpriteMeta(catalogId, yawDeg);
  if (!meta) return false;
  const gridBounds = resolveEffectiveGridBounds(state);
  const hx = meta.sizeX_m * 0.46;
  const hz = meta.sizeZ_m * 0.46;
  const x0 = wx - hx;
  const x1 = wx + hx;
  const z0 = wz - hz;
  const z1 = wz + hz;

  if (
    x0 < gridBounds.minX + 0.05 ||
    x1 > gridBounds.maxX - 0.05 ||
    z0 < gridBounds.minZ + 0.05 ||
    z1 > gridBounds.maxZ - 0.05
  ) {
    return false;
  }

  const existingSelf = ignoreInstanceId
    ? state.props.find((p) => p.instanceId === ignoreInstanceId)
    : undefined;
  const isUntouchedLegacyLoftSeed = Boolean(
    existingSelf &&
      existingSelf.instanceId.startsWith('loft_') &&
      Math.abs(existingSelf.wx - wx) < 1e-3 &&
      Math.abs(existingSelf.wz - wz) < 1e-3 &&
      existingSelf.yawDeg === yawDeg
  );

  // Enforce 1.5m doorway circulation guard for props declaring doorwayClearanceM > 0
  const interactionSpec = resolvePropInteractionSpec(catalogId);
  if (
    !isUntouchedLegacyLoftSeed &&
    interactionSpec.doorwayClearanceM > 0 &&
    violatesDoorwayClearance(
      state.walls,
      wx,
      wz,
      meta.sizeX_m,
      meta.sizeZ_m,
      interactionSpec.doorwayClearanceM
    )
  ) {
    return false;
  }

  // Surface-stacked child props (hostPropId / floorY > 0.01) validate via resolveSurfacePlacement
  if (existingSelf) {
    if (
      existingSelf &&
      (Boolean(existingSelf.hostPropId) || existingSelf.floorY > 0.01) &&
      existingSelf.surfaceKind !== 'floor_rug'
    ) {
      const surfCheck = resolveSurfacePlacement(
        state,
        catalogId,
        yawDeg,
        wx,
        wz,
        resolveSpriteMeta,
        ignoreInstanceId
      );
      if (surfCheck.valid) return true;
    }
  }

  // Must sit completely on existing floor cells
  const gx0 = Math.floor(x0);
  const gx1 = Math.floor(x1);
  const gz0 = Math.floor(z0);
  const gz1 = Math.floor(z1);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      if (!state.floorCells.has(cellKey(gx, gz))) return false;
    }
  }

  // Must not straddle interior wall lines
  for (let cx = gx0 + 1; cx <= gx1; cx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      if (state.walls[wallId('x', cx, gz)]) return false;
    }
  }
  for (let cz = gz0 + 1; cz <= gz1; cz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      if (state.walls[wallId('z', cz, gx)]) return false;
    }
  }

  const candProvided = resolvePropProvidedSurface(catalogId, meta.labelZh);
  const candIsRug = candProvided?.surfaceKind === 'floor_rug';
  const candPlaceable = resolvePropPlaceableSurfaces(
    catalogId,
    meta.labelZh,
    meta.isLamp,
    meta.sizeX_m * 0.5,
    meta.sizeZ_m * 0.5
  );
  const candCanSitOnRug = candPlaceable.includes('floor_rug');

  // Must not overlap existing floor furniture footprints (with floor_rug co-occupancy & elevated child skip)
  for (const other of state.props) {
    if (other.instanceId === ignoreInstanceId) continue;
    const otherIsElevatedChild =
      (Boolean(other.hostPropId) && other.surfaceKind !== 'floor_rug') || other.floorY > 0.06;
    if (otherIsElevatedChild) continue;

    const om = resolveSpriteMeta(other.catalogId, other.yawDeg);
    if (!om) continue;

    const otherProvided = resolvePropProvidedSurface(other.catalogId, om.labelZh);
    const otherIsRug = otherProvided?.surfaceKind === 'floor_rug';
    if (otherIsRug && !candIsRug && candCanSitOnRug) {
      continue;
    }
    if (candIsRug && !otherIsRug) {
      const otherPlaceable = resolvePropPlaceableSurfaces(
        other.catalogId,
        om.labelZh,
        om.isLamp,
        om.sizeX_m * 0.5,
        om.sizeZ_m * 0.5
      );
      if (otherPlaceable.includes('floor_rug')) continue;
    }

    const ox0 = other.wx - om.sizeX_m * 0.44;
    const ox1 = other.wx + om.sizeX_m * 0.44;
    const oz0 = other.wz - om.sizeZ_m * 0.44;
    const oz1 = other.wz + om.sizeZ_m * 0.44;
    if (x0 < ox1 && x1 > ox0 && z0 < oz1 && z1 > oz0) return false;
  }
  return true;
}

/**
 * Flood-fills from outside the build lot (`bounds.minX-1..bounds.maxX`, `bounds.minZ-1..bounds.maxZ`)
 * across non-walled edges; any empty cell unreachable from outside becomes floor.
 */
export function fillEnclosedFloorCells(
  floorCells: ReadonlySet<string>,
  walls: Readonly<Record<string, WallSegmentSpec>>,
  bounds: BuildGridBounds = BUILD_GRID_TIERS.S
): Set<string> {
  const minX = bounds.minX;
  const maxX = bounds.maxX;
  const minZ = bounds.minZ;
  const maxZ = bounds.maxZ;
  const outMinX = minX - 1;
  const outMaxX = maxX;
  const outMinZ = minZ - 1;
  const outMaxZ = maxZ;
  const outside = new Set<string>();
  const queue: Array<[number, number]> = [[outMinX, outMinZ]];
  outside.add(cellKey(outMinX, outMinZ));

  while (queue.length > 0) {
    const [cx, cz] = queue.shift()!;
    const steps: Array<[number, number, string | null]> = [
      [cx - 1, cz, cx >= minX && cx <= maxX && cz >= minZ && cz < maxZ ? wallId('x', cx, cz) : null],
      [cx + 1, cz, cx + 1 >= minX && cx + 1 <= maxX && cz >= minZ && cz < maxZ ? wallId('x', cx + 1, cz) : null],
      [cx, cz - 1, cz >= minZ && cz <= maxZ && cx >= minX && cx < maxX ? wallId('z', cz, cx) : null],
      [cx, cz + 1, cz + 1 >= minZ && cz + 1 <= maxZ && cx >= minX && cx < maxX ? wallId('z', cz + 1, cx) : null],
    ];
    for (const [nx, nz, wid] of steps) {
      if (nx < outMinX || nx > outMaxX || nz < outMinZ || nz > outMaxZ) continue;
      const nk = cellKey(nx, nz);
      if (outside.has(nk)) continue;
      if (wid && walls[wid]) continue;
      outside.add(nk);
      queue.push([nx, nz]);
    }
  }

  const nextCells = new Set(floorCells);
  for (let gx = minX; gx < maxX; gx++) {
    for (let gz = minZ; gz < maxZ; gz++) {
      const ck = cellKey(gx, gz);
      if (!outside.has(ck)) nextCells.add(ck);
    }
  }
  return nextCells;
}

/**
 * Finds the best centered wall span of width `span` (`1m` or `2m`) around `alongCoord` for placing a door or window.
 */
export function resolveCenteredOpeningSpan(
  walls: Readonly<Record<string, WallSegmentSpec>>,
  axis: WallAxis,
  c: number,
  alongCoord: number,
  span: 1 | 2 = 2
): number | null {
  const sFloor = Math.floor(alongCoord);
  if (span === 1) {
    const candidates = [sFloor, sFloor - 1, sFloor + 1];
    for (const s0 of candidates) {
      if (walls[wallId(axis, c, s0)]) return s0;
    }
    return null;
  }
  const sCenter = Math.round(alongCoord - 1.0);
  const candidates = [sCenter, sCenter - 1, sCenter + 1, sFloor, sFloor - 1];
  for (const s0 of candidates) {
    if (walls[wallId(axis, c, s0)] && walls[wallId(axis, c, s0 + 1)]) {
      return s0;
    }
  }
  return null;
}

/**
 * Finds the best centered 2m wall span `[s0, s0 + 1]` around `alongCoord` for placing a door or window.
 */
export function resolveCenteredOpeningPair(
  walls: Readonly<Record<string, WallSegmentSpec>>,
  axis: WallAxis,
  c: number,
  alongCoord: number
): number | null {
  return resolveCenteredOpeningSpan(walls, axis, c, alongCoord, 2);
}

export function ensureCellRoomIds(state: SimsBuildState): Record<string, string> {
  const { rooms } = detectRoomsAndMaterials(state);
  const out: Record<string, string> = {};
  for (const r of rooms) {
    const tag = (state.cellRoomIds && state.cellRoomIds[r.seedKey]) || `rm_${r.seedKey}`;
    for (const ck of r.cellKeys) {
      out[ck] = tag;
    }
  }
  return out;
}

export function syncWallsFromRoomCells(
  floorCells: ReadonlySet<string>,
  cellRoomIds: Readonly<Record<string, string>>,
  prevWalls: Readonly<Record<string, WallSegmentSpec>>,
  prevFloorCells: ReadonlySet<string>,
  bounds: BuildGridBounds = BUILD_GRID_TIERS.S
): Record<string, WallSegmentSpec> {
  const nextWalls: Record<string, WallSegmentSpec> = {};
  let minX = bounds.minX;
  let maxX = bounds.maxX;
  let minZ = bounds.minZ;
  let maxZ = bounds.maxZ;
  for (const ck of floorCells) {
    const [gx, gz] = parseCellKey(ck);
    if (gx < minX) minX = gx;
    if (gx + 1 > maxX) maxX = gx + 1;
    if (gz < minZ) minZ = gz;
    if (gz + 1 > maxZ) maxZ = gz + 1;
  }
  for (const ck of prevFloorCells) {
    const [gx, gz] = parseCellKey(ck);
    if (gx < minX) minX = gx;
    if (gx + 1 > maxX) maxX = gx + 1;
    if (gz < minZ) minZ = gz;
    if (gz + 1 > maxZ) maxZ = gz + 1;
  }

  const checkEdge = (axis: WallAxis, c: number, s: number, negKey: string, posKey: string) => {
    const rNeg = floorCells.has(negKey) ? (cellRoomIds[negKey] ?? 'r_def') : null;
    const rPos = floorCells.has(posKey) ? (cellRoomIds[posKey] ?? 'r_def') : null;
    if (rNeg === rPos) return;
    const id = wallId(axis, c, s);
    const old = prevWalls[id];
    if (old) {
      const wasInterior = prevFloorCells.has(negKey) && prevFloorCells.has(posKey);
      const nowExterior = floorCells.has(negKey) !== floorCells.has(posKey);
      if (old.kind === 'door' && wasInterior && nowExterior) {
        nextWalls[id] = { id, axis, c, s, kind: 'solid', cutawayLocked: old.cutawayLocked };
      } else {
        nextWalls[id] = { ...old };
      }
    } else {
      nextWalls[id] = { id, axis, c, s, kind: 'solid' };
    }
  };

  for (let cx = minX; cx <= maxX; cx++) {
    for (let sz = minZ; sz < maxZ; sz++) {
      checkEdge('x', cx, sz, cellKey(cx - 1, sz), cellKey(cx, sz));
    }
  }
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let sx = minX; sx < maxX; sx++) {
      checkEdge('z', cz, sx, cellKey(sx, cz - 1), cellKey(sx, cz));
    }
  }

  // Seal any orphaned incomplete multi-segment openings after room carve/demolish (keep 1m openings intact)
  const countByOid = new Map<string, number>();
  for (const w of Object.values(nextWalls)) {
    if (w.kind !== 'solid' && w.openingId) {
      countByOid.set(w.openingId, (countByOid.get(w.openingId) ?? 0) + 1);
    }
  }
  for (const [k, w] of Object.entries(nextWalls)) {
    if (w.kind !== 'solid' && w.openingId) {
      const expectedSpan = resolveOpeningMeta(w).span;
      if ((countByOid.get(w.openingId) ?? 0) < expectedSpan) {
        nextWalls[k] = {
          id: w.id,
          axis: w.axis,
          c: w.c,
          s: w.s,
          kind: 'solid',
          cutawayLocked: w.cutawayLocked,
        };
      }
    }
  }

  return nextWalls;
}

/**
 * Option A (`覆蓋分割`): Carves `[x0, z0, x1, z1)` into `floorCells`, assigns a new room ID,
 * and auto-generates sealed perimeter & shared partition walls.
 */
export function commitCarvedRoomRect(
  state: SimsBuildState,
  rect: readonly [number, number, number, number],
  newRoomName?: string
): { nextState: SimsBuildState; newSeedKey: string } {
  const gridBounds = resolveEffectiveGridBounds(state);
  const [rawX0, rawZ0, rawX1, rawZ1] = rect;
  const x0 = Math.max(gridBounds.minX, Math.min(gridBounds.maxX - 1, rawX0));
  const z0 = Math.max(gridBounds.minZ, Math.min(gridBounds.maxZ - 1, rawZ0));
  const x1 = Math.max(x0 + 1, Math.min(gridBounds.maxX, rawX1));
  const z1 = Math.max(z0 + 1, Math.min(gridBounds.maxZ, rawZ1));

  const { rooms: prevRooms, cellToRoom: prevCellToRoom } = detectRoomsAndMaterials(state);
  const nextCells = new Set(state.floorCells);
  const nextCellRoomIds = ensureCellRoomIds(state);
  const newTag = `rm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  for (let gx = x0; gx < x1; gx++) {
    for (let gz = z0; gz < z1; gz++) {
      const ck = cellKey(gx, gz);
      nextCells.add(ck);
      nextCellRoomIds[ck] = newTag;
    }
  }

  const nextWalls = syncWallsFromRoomCells(
    nextCells,
    nextCellRoomIds,
    state.walls,
    state.floorCells,
    gridBounds
  );
  const nextStyles: Record<string, RoomStyleAssignment> = {};
  const nextNames: Record<string, string> = {};

  // Remap surviving styles/names accurately even if a carved room shifted another room's seedKey
  const { rooms: newRooms } = detectRoomsAndMaterials({
    venueId: state.venueId,
    gridTier: state.gridTier,
    bounds: gridBounds,
    floorCells: nextCells,
    cellRoomIds: nextCellRoomIds,
    walls: nextWalls,
    roomStylesBySeed: state.roomStylesBySeed,
    roomNamesBySeed: state.roomNamesBySeed,
    props: state.props,
  });

  const newSeedKey = cellKey(x0, z0);
  for (const nr of newRooms) {
    if (nr.seedKey === newSeedKey) {
      nextStyles[nr.seedKey] = { wallMatId: 'oat_plaster', floorMatId: 'natural_oak' };
      if (newRoomName && newRoomName.trim()) {
        nextNames[nr.seedKey] = newRoomName.trim();
      }
      continue;
    }
    const sampleCell = nr.cells[0];
    const oldRoom = sampleCell ? prevCellToRoom.get(cellKey(sampleCell[0], sampleCell[1])) : undefined;
    const matchedPrev = oldRoom ?? prevRooms.find((pr) => pr.seedKey === nr.seedKey);
    if (matchedPrev) {
      nextStyles[nr.seedKey] = { wallMatId: matchedPrev.wallMatId, floorMatId: matchedPrev.floorMatId };
      if (matchedPrev.customName) nextNames[nr.seedKey] = matchedPrev.customName;
    }
  }

  return {
    newSeedKey,
    nextState: {
      venueId: state.venueId,
      gridTier: state.gridTier,
      bounds: state.bounds,
      floorCells: nextCells,
      cellRoomIds: nextCellRoomIds,
      roomNamesBySeed: nextNames,
      walls: nextWalls,
      roomStylesBySeed: nextStyles,
      props: state.props,
    },
  };
}

/**
 * Demolishes an entire room cleanly: deletes its floor cells and contained furniture while keeping
 * shared boundary walls intact as sealed exterior walls for any neighboring rooms.
 */
export function isPlacedPropImmovable(
  prop: Pick<PlacedBuildProp, 'catalogId' | 'immovable'> | null | undefined
): boolean {
  if (!prop) return false;
  return Boolean(prop.immovable || isPropImmovable(prop.catalogId));
}

export function collectImmovableFootprintCellKeys(state: SimsBuildState): Set<string> {
  const lockedCells = new Set<string>();
  for (const p of state.props) {
    if (!isPlacedPropImmovable(p)) continue;
    const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
    const v2 = FURNITURE_V2_BY_ID.get(p.catalogId);
    const sx = meta ? meta.sizeX_m : v2 ? (p.yawDeg === 90 || p.yawDeg === 270 ? v2.footprintM.sizeZ : v2.footprintM.sizeX) : 2.0;
    const sz = meta ? meta.sizeZ_m : v2 ? (p.yawDeg === 90 || p.yawDeg === 270 ? v2.footprintM.sizeX : v2.footprintM.sizeZ) : 2.0;
    const hx = sx * 0.46;
    const hz = sz * 0.46;
    const gx0 = Math.floor(p.wx - hx);
    const gx1 = Math.floor(p.wx + hx);
    const gz0 = Math.floor(p.wz - hz);
    const gz1 = Math.floor(p.wz + hz);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        lockedCells.add(cellKey(gx, gz));
      }
    }
  }
  return lockedCells;
}

export function roomContainsImmovableProp(
  state: SimsBuildState,
  targetRoom: Pick<DetectedRoomRegion, 'cellKeys'>
): boolean {
  const immovableCells = collectImmovableFootprintCellKeys(state);
  for (const ck of targetRoom.cellKeys) {
    if (immovableCells.has(ck)) return true;
  }
  return false;
}

export function removeFloorCellGuarded(
  state: SimsBuildState,
  targetCellKey: string,
  godModeBuild = false
): SimsBuildState {
  if (!state.floorCells.has(targetCellKey)) return state;
  if (!godModeBuild && collectImmovableFootprintCellKeys(state).has(targetCellKey)) {
    return state;
  }
  const nextCells = new Set(state.floorCells);
  nextCells.delete(targetCellKey);
  return { ...state, floorCells: nextCells };
}

export function demolishWholeRoom(
  state: SimsBuildState,
  targetRoom: DetectedRoomRegion,
  godModeBuild = false
): SimsBuildState {
  if (!godModeBuild && roomContainsImmovableProp(state, targetRoom)) {
    return state;
  }
  const gridBounds = resolveEffectiveGridBounds(state);
  const nextCells = new Set(state.floorCells);
  const nextCellRoomIds = ensureCellRoomIds(state);

  for (const ck of targetRoom.cellKeys) {
    nextCells.delete(ck);
    delete nextCellRoomIds[ck];
  }

  const nextWalls = syncWallsFromRoomCells(
    nextCells,
    nextCellRoomIds,
    state.walls,
    state.floorCells,
    gridBounds
  );
  const nextStyles: Record<string, RoomStyleAssignment> = { ...state.roomStylesBySeed };
  const nextNames: Record<string, string> = { ...(state.roomNamesBySeed ?? {}) };
  delete nextStyles[targetRoom.seedKey];
  delete nextNames[targetRoom.seedKey];

  const nextProps = state.props.filter((p) => {
    const pCell = cellKey(Math.floor(p.wx), Math.floor(p.wz));
    return !targetRoom.cellKeys.has(pCell) && nextCells.has(pCell);
  });

  return {
    venueId: state.venueId,
    gridTier: state.gridTier,
    bounds: state.bounds,
    floorCells: nextCells,
    cellRoomIds: nextCellRoomIds,
    roomNamesBySeed: nextNames,
    walls: nextWalls,
    roomStylesBySeed: nextStyles,
    props: nextProps,
  };
}

// ============================================================================
// S1 Build Cutaway Persistence, Universal `房間 (N)` Label & Dropdown Indexing
// (`[原 #12, #22, #24]` / `UI_STANDARD.md` Rule 16)
// ============================================================================

export const BUILD_CUTAWAY_PREF_STORAGE_KEY = 'nagi_build_cutaway_pref_v1';

export interface BuildCutawayPreference {
  version: 1;
  interiorCutaway: boolean;
  cutawayLocked: boolean;
  wallCutaway: WallCutawayMode;
  lockedWallIds: string[];
}

export const DEFAULT_BUILD_CUTAWAY_PREF: Readonly<BuildCutawayPreference> = {
  version: 1,
  interiorCutaway: false,
  cutawayLocked: false,
  wallCutaway: 'auto',
  lockedWallIds: [],
};

const VALID_WALL_CUTAWAY_MODES: ReadonlySet<string> = new Set<WallCutawayMode>(['down', 'auto', 'up']);

export function serializeBuildCutawayPreference(pref: Partial<BuildCutawayPreference>): string {
  const interiorCutaway = Boolean(pref.interiorCutaway);
  const cutawayLocked = pref.cutawayLocked !== undefined ? Boolean(pref.cutawayLocked) : interiorCutaway;
  const wallCutaway: WallCutawayMode =
    pref.wallCutaway && VALID_WALL_CUTAWAY_MODES.has(pref.wallCutaway) ? pref.wallCutaway : 'auto';
  const lockedWallIds = Array.isArray(pref.lockedWallIds)
    ? Array.from(new Set(pref.lockedWallIds.filter((id): id is string => typeof id === 'string' && id.length > 0))).sort()
    : [];
  const normalized: BuildCutawayPreference = {
    version: 1,
    interiorCutaway,
    cutawayLocked,
    wallCutaway,
    lockedWallIds,
  };
  return JSON.stringify(normalized);
}

export function deserializeBuildCutawayPreference(raw: string | null | undefined): BuildCutawayPreference {
  if (!raw || typeof raw !== 'string') {
    return { ...DEFAULT_BUILD_CUTAWAY_PREF, lockedWallIds: [] };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<BuildCutawayPreference> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_BUILD_CUTAWAY_PREF, lockedWallIds: [] };
    }
    const interiorCutaway = Boolean(parsed.interiorCutaway);
    const cutawayLocked = parsed.cutawayLocked !== undefined ? Boolean(parsed.cutawayLocked) : interiorCutaway;
    const wallCutaway: WallCutawayMode =
      parsed.wallCutaway && VALID_WALL_CUTAWAY_MODES.has(parsed.wallCutaway) ? parsed.wallCutaway : 'auto';
    const lockedWallIds = Array.isArray(parsed.lockedWallIds)
      ? Array.from(new Set(parsed.lockedWallIds.filter((id): id is string => typeof id === 'string' && id.length > 0))).sort()
      : [];
    return {
      version: 1,
      interiorCutaway,
      cutawayLocked,
      wallCutaway,
      lockedWallIds,
    };
  } catch {
    return { ...DEFAULT_BUILD_CUTAWAY_PREF, lockedWallIds: [] };
  }
}

export interface MinimalKeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultBrowserStorage(): MinimalKeyValueStorage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const ls = (globalThis as unknown as { localStorage?: MinimalKeyValueStorage }).localStorage;
      return ls ?? null;
    }
  } catch {
    // Ignore restricted sandbox storage environments
  }
  return null;
}

export function saveBuildCutawayPreferenceToStorage(
  pref: Partial<BuildCutawayPreference>,
  storage: MinimalKeyValueStorage | null = getDefaultBrowserStorage()
): string {
  const json = serializeBuildCutawayPreference(pref);
  try {
    storage?.setItem(BUILD_CUTAWAY_PREF_STORAGE_KEY, json);
  } catch {
    // Ignore quota/security exceptions in headless or private mode
  }
  return json;
}

export function loadBuildCutawayPreferenceFromStorage(
  storage: MinimalKeyValueStorage | null = getDefaultBrowserStorage()
): BuildCutawayPreference {
  try {
    const raw = storage?.getItem(BUILD_CUTAWAY_PREF_STORAGE_KEY) ?? null;
    return deserializeBuildCutawayPreference(raw);
  } catch {
    return { ...DEFAULT_BUILD_CUTAWAY_PREF, lockedWallIds: [] };
  }
}

/**
 * Universal Build Room Count Formatter (`[原 #22]`):
 * Strictly returns `房間 (${rooms.length})` (e.g. `'房間 (0)'`, `'房間 (3)'`),
 * NEVER using an individual room's custom name such as `'客廳 (3)'`.
 */
export function formatBuildRoomCountLabel(rooms: readonly DetectedRoomRegion[]): string {
  const count = Array.isArray(rooms) ? rooms.length : 0;
  return `房間 (${count})`;
}

// 1. Door vs Window Split Dropdown Filter (`door` vs `window`)
export type OpeningDropdownKind = 'door' | 'window';

export interface OpeningDropdownGroupMeta {
  kind: OpeningDropdownKind;
  labelZh: string;
  defaultPresetId: OpeningPresetId;
  presetIds: ReadonlyArray<OpeningPresetId>;
}

export const OPENING_DROPDOWN_GROUPS: ReadonlyArray<OpeningDropdownGroupMeta> = [
  {
    kind: 'door',
    labelZh: '門扇',
    defaultPresetId: 'door_2m',
    presetIds: OPENING_CATALOG.filter((i) => i.kind === 'door').map((i) => i.id),
  },
  {
    kind: 'window',
    labelZh: '採光窗',
    defaultPresetId: 'win_2m',
    presetIds: OPENING_CATALOG.filter((i) => i.kind === 'window').map((i) => i.id),
  },
];

export function filterOpeningCatalogByKind(
  kind: OpeningDropdownKind,
  catalog: ReadonlyArray<OpeningCatalogItem> = OPENING_CATALOG
): OpeningCatalogItem[] {
  return catalog.filter((item) => item.kind === kind);
}

export function groupOpeningCatalogByKind(
  catalog: ReadonlyArray<OpeningCatalogItem> = OPENING_CATALOG
): Readonly<Record<OpeningDropdownKind, OpeningCatalogItem[]>> {
  return {
    door: catalog.filter((item) => item.kind === 'door'),
    window: catalog.filter((item) => item.kind === 'window'),
  };
}

// 2. Six Functional Furniture Categories (`treatment / bath / seating / surface / lighting / botanical`)
export type FurnitureFunctionalCategory =
  | 'treatment'
  | 'bath'
  | 'seating'
  | 'surface'
  | 'lighting'
  | 'botanical';

export interface FurnitureCategoryDropdownMeta {
  id: FurnitureFunctionalCategory;
  labelZh: string;
  shortLabelZh: string;
  descZh: string;
}

export const FURNITURE_CATEGORY_DROPDOWN_OPTIONS: ReadonlyArray<FurnitureCategoryDropdownMeta> = [
  { id: 'treatment', labelZh: '調理設備', shortLabelZh: '調理', descZh: '溫玉熱石床、指壓調理榻與精油推車設備' },
  { id: 'bath', labelZh: '湯浴水療', shortLabelZh: '湯浴', descZh: '檜木冷水桶、蒸氣桑拿長凳、浴池與盥洗台' },
  { id: 'seating', labelZh: '坐臥休憩', shortLabelZh: '坐臥', descZh: '拉釦沙發、貴妃躺椅、臥榻床組與單椅坐墊' },
  { id: 'surface', labelZh: '桌几櫃架', shortLabelZh: '桌櫃', descZh: '圍爐裡茶几、書桌、吧台櫃、屏風與收納層架' },
  { id: 'lighting', labelZh: '光氛燈具', shortLabelZh: '燈具', descZh: '懸臂立燈、和紙行燈、壁燈與暖光氣氛燈飾' },
  { id: 'botanical', labelZh: '植栽造景', shortLabelZh: '植栽', descZh: '松柏盆景、室內竹景、苔石花器與綠意植栽' },
];

const LIGHTING_RE = /(?:lamp|lantern|sconce|pendant|chandelier|light|candle|akari|andon|brazier|spotlight|行燈|立燈|吊燈|壁燈|燈|燭)/i;
const BOTANICAL_RE = /(?:plant|bonsai|bamboo|fern|moss|tree|ikebana|orchid|palm|planter|botanical|floral|herb|ivy|pine|maple|sakura|terrarium|植栽|盆景|盆栽|竹|苔|花藝|綠植)/i;
const BATH_RE = /(?:bath|tub|plunge|barrel|onsen|sento|sauna|steam|shower|basin|vanity|faucet|roten|jacuzzi|hinoki_bucket|towel_warmer|湯池|浴池|冷水桶|蒸氣|桑拿|淋浴|湯桶|風呂)/i;
const TREATMENT_RE = /(?:massage|treatment|shiatsu|acupressure|heated_jade|jade_stone|therapy|physio|stretcher|facial|oil_warmer|aroma_diffuser|trolley|linen_cart|調理|按摩|指壓|熱石|療程|精油推車)/i;
const SEATING_RE = /(?:sofa|couch|daybed|bed|futon|mattress|chair|armchair|stool|bench|ottoman|lounger|recliner|zabuton|cushion|loveseat|chaise|banquette|tatami_mat|沙發|躺椅|臥榻|床|椅|凳|坐墊)/i;

export function classifyBuildFurnitureCategory(
  itemOrId: string | (Pick<BuildSpriteCatalogEntry, 'catalogId'> & Partial<Pick<BuildSpriteCatalogEntry, 'labelZh' | 'isLamp'>>)
): FurnitureFunctionalCategory {
  const catalogId = typeof itemOrId === 'string' ? itemOrId : itemOrId.catalogId;
  const v2Entry = FURNITURE_V2_BY_ID.get(catalogId);
  if (v2Entry) {
    return v2Entry.category;
  }
  if (typeof itemOrId !== 'string' && itemOrId.isLamp) {
    return 'lighting';
  }
  const labelZh = typeof itemOrId === 'string' ? '' : (itemOrId.labelZh ?? '');
  const probe = `${catalogId} ${labelZh}`;

  if (LIGHTING_RE.test(probe)) return 'lighting';
  if (BOTANICAL_RE.test(probe)) return 'botanical';
  if (BATH_RE.test(probe)) return 'bath';
  if (TREATMENT_RE.test(probe)) return 'treatment';
  if (SEATING_RE.test(probe)) return 'seating';
  return 'surface';
}

export function filterBuildCatalogByCategory(
  category: FurnitureFunctionalCategory | 'all',
  catalog: ReadonlyArray<BuildSpriteCatalogEntry> = BUILD_CATALOG
): BuildSpriteCatalogEntry[] {
  if (category === 'all') return [...catalog];
  return catalog.filter((entry) => classifyBuildFurnitureCategory(entry) === category);
}

export function groupBuildCatalogByCategory(
  catalog: ReadonlyArray<BuildSpriteCatalogEntry> = BUILD_CATALOG
): Readonly<Record<FurnitureFunctionalCategory, BuildSpriteCatalogEntry[]>> {
  const grouped: Record<FurnitureFunctionalCategory, BuildSpriteCatalogEntry[]> = {
    treatment: [],
    bath: [],
    seating: [],
    surface: [],
    lighting: [],
    botanical: [],
  };
  for (const entry of catalog) {
    grouped[classifyBuildFurnitureCategory(entry)].push(entry);
  }
  return grouped;
}

// 3. Four-Series Wall & Floor Material Dropdown Descriptors (`[原 #24]`)
export type MaterialDropdownSeriesId =
  | 'mineral_plaster'
  | 'timber_wood'
  | 'onsen_stone'
  | 'botanical_woven';

export interface MaterialDropdownSeriesMeta {
  id: MaterialDropdownSeriesId;
  labelZh: string;
  descZh: string;
  previewHex: string;
  patternKinds: ReadonlyArray<MaterialPatternKind>;
  wallMatIds: ReadonlyArray<WallMatId>;
  floorMatIds: ReadonlyArray<FloorMatId>;
}

export const MATERIAL_DROPDOWN_SERIES: ReadonlyArray<MaterialDropdownSeriesMeta> = [
  {
    id: 'mineral_plaster',
    labelZh: '礦物灰泥',
    descZh: '燕麥灰泥、暖白珪藻壁面與細粒米白水磨石地坪，營造清透漫射日光',
    previewHex: '#E7E0D4',
    patternKinds: ['plaster', 'terrazzo'],
    wallMatIds: ['oat_plaster', 'warm_chalk'],
    floorMatIds: ['cream_terrazzo'],
  },
  {
    id: 'timber_wood',
    labelZh: '溫潤木作',
    descZh: '天然檜木格柵護牆與淺橡木、暖檜木、胡桃及白蠟人字實木拼接地坪',
    previewHex: '#D5BA97',
    patternKinds: ['wainscot', 'wood'],
    wallMatIds: ['hinoki_wainscot'],
    floorMatIds: ['natural_oak', 'warm_hinoki', 'walnut_parquet', 'ash_herringbone'],
  },
  {
    id: 'onsen_stone',
    labelZh: '湯屋岩磚',
    descZh: '防潮溫泉青石、墨陶粉牆搭配防滑錢湯霧磚與暖沙洞石大磚',
    previewHex: '#CBD3D6',
    patternKinds: ['stone', 'slate'],
    wallMatIds: ['onsen_stone', 'charcoal_clay'],
    floorMatIds: ['sento_slate', 'travertine_warm'],
  },
  {
    id: 'botanical_woven',
    labelZh: '和風草織',
    descZh: '鼠尾草綠、海霧淺藍、亞麻暖沙壁色搭配無邊青疊蓆編織地墊',
    previewHex: '#CFDAD3',
    patternKinds: ['plaster', 'tatami'],
    wallMatIds: ['sage_mist', 'mist_blue', 'sand_beige'],
    floorMatIds: ['coastal_tatami'],
  },
];

export function resolveWallMaterialSeries(wallMatId: WallMatId): MaterialDropdownSeriesId {
  const hit = MATERIAL_DROPDOWN_SERIES.find((s) => s.wallMatIds.includes(wallMatId));
  return hit ? hit.id : 'mineral_plaster';
}

export function resolveFloorMaterialSeries(floorMatId: FloorMatId): MaterialDropdownSeriesId {
  const hit = MATERIAL_DROPDOWN_SERIES.find((s) => s.floorMatIds.includes(floorMatId));
  return hit ? hit.id : 'timber_wood';
}

export function filterSwatchesByMaterialSeries(
  seriesId: MaterialDropdownSeriesId | 'all'
): {
  walls: MaterialSwatchMeta<WallMatId>[];
  floors: MaterialSwatchMeta<FloorMatId>[];
} {
  if (seriesId === 'all') {
    return {
      walls: [...WALL_SWATCHES],
      floors: [...FLOOR_SWATCHES],
    };
  }
  const series = MATERIAL_DROPDOWN_SERIES.find((s) => s.id === seriesId);
  if (!series) {
    return { walls: [], floors: [] };
  }
  const wallSet = new Set<WallMatId>(series.wallMatIds);
  const floorSet = new Set<FloorMatId>(series.floorMatIds);
  return {
    walls: WALL_SWATCHES.filter((w) => wallSet.has(w.id)),
    floors: FLOOR_SWATCHES.filter((f) => floorSet.has(f.id)),
  };
}

export type FurnitureGroupTabId =
  | 'all'
  | 'bedding'
  | 'seating'
  | 'surface'
  | 'light_scent'
  | 'bath'
  | 'botanical';

const BEDDING_GROUP_RE = /(?:bed|daybed|futon|mattress|寢榻|臥榻|床)/i;
const SCENT_GROUP_RE = /(?:diffuser|aroma|candle|oil_warmer|香氛|擴香|精油|燭)/i;

export function matchesFurnitureGroup(
  entry: BuildSpriteCatalogEntry,
  group: FurnitureGroupTabId
): boolean {
  if (group === 'all') return true;
  const probe = `${entry.catalogId} ${entry.labelZh}`;
  const cat = classifyBuildFurnitureCategory(entry);
  if (group === 'bedding') return BEDDING_GROUP_RE.test(probe) || cat === 'treatment';
  if (group === 'seating') return cat === 'seating' && !BEDDING_GROUP_RE.test(probe);
  if (group === 'surface') return cat === 'surface';
  if (group === 'light_scent') return cat === 'lighting' || SCENT_GROUP_RE.test(probe);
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
  sento_grand_hinoki_bath_xl: {
    shortLabel: '檜木大湯',
    costLabel: '¥0 · 10×6m',
    descZh: '巨型檜木白湯主大浴池配青石溢水緣與水底暖光，固定結構池體',
  },
  sento_roten_canal_rock_bath: {
    shortLabel: '露天岩湯',
    costLabel: '¥0 · 8×4m',
    descZh: '伊豆青石圓潤巨岩砌築運河景觀露天風呂，固定結構池體',
  },
  sento_mizuburo_cold_plunge: {
    shortLabel: '冰鎮水池',
    costLabel: '¥0 · 4×4m',
    descZh: '桑拿專用花崗板岩配檜木厚緣冰鎮水風呂，固定結構池體',
  },
  sento_cedar_tiered_sauna_bench: {
    shortLabel: '桑拿階座',
    costLabel: '¥0 · 6×2m',
    descZh: '雙層實心香杉高溫桑拿階梯座與發光橄欖石爐組，固定結構座台',
  },
  sento_washing_station_row: {
    shortLabel: '洗身鏡台',
    costLabel: '¥0 · 6×2m',
    descZh: '三連排青石隔牆坐式卡朗洗身鏡台組，檯面可疊放湯桶小物',
  },
  sento_bandai_milk_counter: {
    shortLabel: '番台櫃台',
    costLabel: '¥0 · 4×2m',
    descZh: '傳統錢湯番台接待席結合暖光冷藏冰牛奶展示櫃，檯面可疊放',
  },
  sento_hinoki_oke_stool_set: {
    shortLabel: '湯桶木凳',
    costLabel: '¥0 · 1×1m',
    descZh: '銅箍檜木湯桶與圓角洗身小木凳止滑墊組，可疊放於檯面或地墊',
  },
  sento_glass_milk_crate_caddy: {
    shortLabel: '牛奶木箱',
    costLabel: '¥0 · 1×1m',
    descZh: '復古木箱盛裝三色冰牛奶玻璃瓶，可置於番台櫃台、茶几或層架',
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
