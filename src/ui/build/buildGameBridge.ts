import type { SkyIcon } from '../../core/types.ts';
import type {
  PlacedPropInstance,
  VenueDoorwaySpec,
  VenueNavGraph,
  VenueRoomNavSpec,
} from '../scene/bakedVenueManifest.ts';
import type { ResolvedFurnitureHotspot } from '../scene/roomFurnitureHotspots.ts';
import {
  resolveVenueGridBounds,
  type BuildGridBounds,
  type BuildVenueTier,
} from './buildModeCoreTypes.ts';
import {
  cellKey,
  resolveSpriteMeta,
  type DetectedRoomRegion,
  type SimsBuildState,
  type TimeOfDayPreset,
} from './buildModeTypes.ts';

export type { BuildGridBounds, BuildVenueTier };

export function resolveVenueBuildGridBounds(
  venueId = 'ginza_boss_loft',
  tierOverride?: BuildVenueTier
): BuildGridBounds {
  return resolveVenueGridBounds(venueId, tierOverride);
}

const ESSENTIAL_CATALOGS_BY_VENUE: Readonly<Record<string, ReadonlySet<string>>> = {
  ginza_boss_loft: new Set([
    'f003_hinoki_cold_plunge_barrel',
    'f107_cashmere_throw_lounge_daybed',
  ]),
  spa_hq: new Set([
    'f107_cashmere_throw_lounge_daybed',
    'f003_hinoki_cold_plunge_barrel',
  ]),
  canal_sento: new Set([
    'f003_hinoki_cold_plunge_barrel',
    'f054_hinoki_cypress_steam_bench',
  ]),
};

export function isCatalogEssentialForVenue(venueId: string, catalogId: string): boolean {
  const set = ESSENTIAL_CATALOGS_BY_VENUE[venueId] ?? ESSENTIAL_CATALOGS_BY_VENUE.ginza_boss_loft;
  return set.has(catalogId);
}

export function propagateEssentialLocks(
  state: SimsBuildState,
  venueId = state.venueId ?? 'ginza_boss_loft'
): SimsBuildState {
  const bounds = state.bounds ?? resolveVenueGridBounds(venueId, state.gridTier);
  const lockedCatalogSeen = new Set<string>();
  let changed = state.venueId !== venueId || !state.bounds;

  const nextProps = state.props.map((p) => {
    if (p.lockedEssential === true) {
      lockedCatalogSeen.add(p.catalogId);
      return p;
    }
    if (p.lockedEssential === false) {
      return p;
    }
    const isSeeded = p.instanceId.startsWith('starter_') || p.instanceId.startsWith('loft_');
    if (isSeeded && isCatalogEssentialForVenue(venueId, p.catalogId) && !lockedCatalogSeen.has(p.catalogId)) {
      lockedCatalogSeen.add(p.catalogId);
      changed = true;
      return { ...p, lockedEssential: true };
    }
    return p;
  });

  if (!changed) return state;
  return {
    ...state,
    venueId,
    gridTier: bounds.tier,
    bounds,
    props: nextProps,
  };
}

const CAM_RIGHT: readonly [number, number, number] = [0.70710677, 0.0, -0.70710677];
const CAM_UP: readonly [number, number, number] = [-0.38864663, 0.8354087, -0.38864663];

export function worldXZToIsoUv(
  wx: number,
  wz: number,
  orthoHeightUnits = 24.0,
  aspectRatio = 1.25,
  lookY = 1.2
): [number, number] {
  const rx = wx;
  const ry = -lookY;
  const rz = wz;
  const vx = CAM_RIGHT[0] * rx + CAM_RIGHT[2] * rz;
  const vy = CAM_UP[0] * rx + CAM_UP[1] * ry + CAM_UP[2] * rz;
  const halfH = orthoHeightUnits * 0.5;
  const halfW = halfH * aspectRatio;
  return [0.5 + vx / (2.0 * halfW), 0.5 - vy / (2.0 * halfH)];
}

export function skyToBuildTimePreset(sky: SkyIcon, hour: number): TimeOfDayPreset {
  if (sky === 'moon' || hour >= 20 || hour < 5) return 'night';
  if (sky === 'sunset' || (hour >= 16 && hour < 20)) return 'sunset';
  if (hour >= 11 && hour < 15) return 'noon';
  return 'morning';
}

export function buildStateToVenueNav(
  state: SimsBuildState,
  rooms: ReadonlyArray<DetectedRoomRegion>,
  cellToRoom: Map<string, DetectedRoomRegion>,
  venueId = state.venueId ?? 'ginza_boss_loft'
): VenueNavGraph {
  const navRooms: Record<string, VenueRoomNavSpec> = {};
  const zoneIdForRoom = (r: DetectedRoomRegion) =>
    r.index === 0 ? venueId : `${venueId}__room_${r.index + 1}`;

  for (const r of rooms) {
    const zid = zoneIdForRoom(r);
    navRooms[zid] = {
      roomId: zid,
      floorY: 0.0,
      rects: r.cells.map(([gx, gz]) => [gx, gz, gx + 1, gz + 1] as const),
    };
  }

  const wallBoxes: Array<readonly [number, number, number, number]> = [];
  const doorwaysById = new Map<string, typeof state.walls[string][]>();

  for (const w of Object.values(state.walls)) {
    if (w.kind === 'door') {
      const key = w.openingId ?? w.id;
      const list = doorwaysById.get(key) ?? [];
      list.push(w);
      doorwaysById.set(key, list);
      continue;
    }
    if (w.axis === 'x') {
      wallBoxes.push([w.c - 0.12, w.s, w.c + 0.12, w.s + 1.0]);
    } else {
      wallBoxes.push([w.s, w.c - 0.12, w.s + 1.0, w.c + 0.12]);
    }
  }

  const doorways: VenueDoorwaySpec[] = [];
  for (const segs of doorwaysById.values()) {
    const first = segs[0];
    const s0 = Math.min(...segs.map((g) => g.s));
    const s1 = Math.max(...segs.map((g) => g.s)) + 1;
    const negRoom =
      first.axis === 'x'
        ? cellToRoom.get(cellKey(first.c - 1, s0))
        : cellToRoom.get(cellKey(s0, first.c - 1));
    const posRoom =
      first.axis === 'x'
        ? cellToRoom.get(cellKey(first.c, s0))
        : cellToRoom.get(cellKey(s0, first.c));
    if (!negRoom || !posRoom || negRoom.id === posRoom.id) continue;
    const zA = zoneIdForRoom(negRoom);
    const zB = zoneIdForRoom(posRoom);
    const mid = 0.5 * (s0 + s1);
    const walkBox: readonly [number, number, number, number] =
      first.axis === 'x'
        ? [first.c - 0.65, s0 + 0.15, first.c + 0.65, s1 - 0.15]
        : [s0 + 0.15, first.c - 0.65, s1 - 0.15, first.c + 0.65];

    const spec: VenueDoorwaySpec = {
      fromZoneId: zA,
      toZoneId: zB,
      axis: first.axis,
      thresholdC: first.c,
      d0: s0 + 0.1,
      d1: s1 - 0.1,
      cx: first.axis === 'x' ? first.c : mid,
      cz: first.axis === 'x' ? mid : first.c,
      walkBox,
    };
    doorways.push(spec);
    doorways.push({ ...spec, fromZoneId: zB, toZoneId: zA });
  }

  return {
    rooms: navRooms,
    wallBoxes,
    doorways,
    sunkenPools: [],
  };
}

export function buildStateToGamePlacedProps(
  state: SimsBuildState,
  cellToRoom: Map<string, DetectedRoomRegion>,
  orthoHeightUnits = 24.0,
  aspectRatio = 1.25,
  venueId = state.venueId ?? 'ginza_boss_loft'
): PlacedPropInstance[] {
  const out: PlacedPropInstance[] = [];
  for (const p of state.props) {
    const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
    if (!meta) continue;
    const rm = cellToRoom.get(cellKey(Math.floor(p.wx), Math.floor(p.wz)));
    const zoneId = !rm || rm.index === 0 ? venueId : `${venueId}__room_${rm.index + 1}`;
    const hx = meta.sizeX_m * 0.44;
    const hz = meta.sizeZ_m * 0.44;
    const isSurfaceStacked = Boolean(p.hostPropId) || p.floorY > 0.01;
    out.push({
      instanceId: p.instanceId,
      venueId,
      spriteKey: meta.spriteKey,
      catalogId: p.catalogId,
      label: meta.labelZh,
      roomId: zoneId,
      roomZoneId: zoneId,
      uv: worldXZToIsoUv(p.wx, p.wz, orthoHeightUnits, aspectRatio),
      floorY: p.floorY,
      shadowRadiusM: Math.max(meta.sizeX_m, meta.sizeZ_m) * 0.35,
      worldPosXZ: [p.wx, p.wz],
      worldBoxXZ: [p.wx - hx, p.wz - hz, p.wx + hx, p.wz + hz],
      blocksWalk: !isSurfaceStacked,
      isLamp: meta.isLamp,
      isActiveRoom: true,
    });
  }
  return out;
}

export function buildStateToGameHotspots(
  state: SimsBuildState,
  baseHotspots: ReadonlyArray<ResolvedFurnitureHotspot>,
  orthoHeightUnits = 24.0,
  aspectRatio = 1.25,
  venueId = state.venueId ?? 'ginza_boss_loft'
): ResolvedFurnitureHotspot[] {
  const findActionTemplate = (...ids: string[]) => {
    for (const id of ids) {
      const hit = baseHotspots.find((h) => h.id === id);
      if (hit) return hit;
    }
    return undefined;
  };
  const out: ResolvedFurnitureHotspot[] = [];

  for (const p of state.props) {
    let tpl: ResolvedFurnitureHotspot | undefined;
    if (p.catalogId === 'f095_chesterfield_tufted_sofa_3seat') {
      tpl = findActionTemplate('loft_sofa', 'hq_rest_bed', 'sento_tatami');
    } else if (p.catalogId === 'f107_cashmere_throw_lounge_daybed') {
      tpl = findActionTemplate('loft_bed', 'hq_treat_bed', 'hq_rest_bed');
    } else if (p.catalogId === 'f003_hinoki_cold_plunge_barrel') {
      tpl = findActionTemplate('loft_bath', 'hq_vip_bath', 'sento_main_bath');
    } else if (p.catalogId === 'f054_hinoki_cypress_steam_bench') {
      tpl = findActionTemplate('loft_bar', 'hq_tea_nook', 'sento_sauna', 'loft_sofa');
    }
    if (!tpl) continue;

    out.push({
      ...tpl,
      id: `${tpl.id}__${p.instanceId}`,
      zoneId: tpl.zoneId || venueId,
      lockedEssential: Boolean(p.lockedEssential || tpl.lockedEssential),
      uv: worldXZToIsoUv(p.wx, p.wz, orthoHeightUnits, aspectRatio),
    });
  }

  // Locate exterior doorway on the perimeter for exit to city map
  const doorTpl = findActionTemplate('loft_door', 'hq_front_door', 'sento_door') ??
    baseHotspots.find((h) => h.iconKind === 'door_exit');
  if (doorTpl) {
    const extDoors = new Map<string, Array<(typeof state.walls)[string]>>();
    for (const w of Object.values(state.walls)) {
      if (w.kind !== 'door') continue;
      const negIn =
        w.axis === 'x'
          ? state.floorCells.has(cellKey(w.c - 1, w.s))
          : state.floorCells.has(cellKey(w.s, w.c - 1));
      const posIn =
        w.axis === 'x'
          ? state.floorCells.has(cellKey(w.c, w.s))
          : state.floorCells.has(cellKey(w.s, w.c));
      if (negIn !== posIn) {
        const key = w.openingId ?? w.id;
        const arr = extDoors.get(key) ?? [];
        arr.push(w);
        extDoors.set(key, arr);
      }
    }

    let doorWx = -7.0;
    let doorWz = 3.0;
    const firstExt = extDoors.values().next().value;
    if (firstExt && firstExt.length > 0) {
      const f0 = firstExt[0];
      const sMin = Math.min(...firstExt.map((d) => d.s));
      const sMax = Math.max(...firstExt.map((d) => d.s)) + 1;
      const mid = 0.5 * (sMin + sMax);
      doorWx = f0.axis === 'x' ? f0.c : mid;
      doorWz = f0.axis === 'x' ? mid : f0.c;
    } else if (state.floorCells.size > 0) {
      // Fallback: pick southwesternmost floor edge so the player is never trapped
      let bestScore = -Infinity;
      for (const ck of state.floorCells) {
        const [gx, gz] = ck.split(',').map(Number);
        const score = gz - gx;
        if (score > bestScore) {
          bestScore = score;
          doorWx = gx + 0.5;
          doorWz = gz + 0.5;
        }
      }
    }

    out.push({
      ...doorTpl,
      zoneId: doorTpl.zoneId || venueId,
      lockedEssential: true,
      uv: worldXZToIsoUv(doorWx, doorWz, orthoHeightUnits, aspectRatio),
    });
  }

  return out;
}

/**
 * Resolves a safe walkable floor tile center inside the custom loft layout
 * so the protagonist chibi never spawns trapped inside a remodeled wall or furniture piece.
 */
export function resolveSafeLoftSpawnXZ(
  state: SimsBuildState,
  preferredXZ: readonly [number, number] = [-1.5, 0.5]
): [number, number] {
  const propBoxes = state.props
    .map((p) => {
      if (p.hostPropId || p.floorY > 0.01) return null;
      const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
      if (!meta) return null;
      return {
        x0: p.wx - meta.sizeX_m * 0.5 - 0.25,
        x1: p.wx + meta.sizeX_m * 0.5 + 0.25,
        z0: p.wz - meta.sizeZ_m * 0.5 - 0.25,
        z1: p.wz + meta.sizeZ_m * 0.5 + 0.25,
      };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  let bestClear: [number, number] | null = null;
  let bestClearDist = Infinity;
  let bestAny: [number, number] = [preferredXZ[0], preferredXZ[1]];
  let bestAnyDist = Infinity;

  for (const ck of state.floorCells) {
    const [gx, gz] = ck.split(',').map(Number);
    const cx = gx + 0.5;
    const cz = gz + 0.5;
    const dist = Math.hypot(cx - preferredXZ[0], cz - preferredXZ[1]);
    if (dist < bestAnyDist) {
      bestAnyDist = dist;
      bestAny = [cx, cz];
    }
    const nearBackWall = Array.from(state.floorCells).some((other) => {
      const [ox, oz] = other.split(',').map(Number);
      return (ox === gx - 1 && oz === gz && !state.floorCells.has(`${gx - 1},${gz}`)) ||
        (oz === gz - 1 && ox === gx && !state.floorCells.has(`${gx},${gz - 1}`));
    });
    const backWallPenalty =
      (!state.floorCells.has(`${gx - 1},${gz}`) || !state.floorCells.has(`${gx},${gz - 1}`) || nearBackWall)
        ? 0.48
        : 0;
    const blocked = propBoxes.some((b) => cx >= b.x0 && cx <= b.x1 && cz >= b.z0 && cz <= b.z1);
    if (!blocked && dist + backWallPenalty < bestClearDist) {
      bestClearDist = dist + backWallPenalty;
      bestClear = [cx, cz];
    }
  }

  return bestClear ?? bestAny;
}
