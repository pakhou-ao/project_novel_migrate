import type { SkyIcon } from '../../core/types.ts';
import type {
  PlacedPropInstance,
  VenueDoorwaySpec,
  VenueNavGraph,
  VenueRoomNavSpec,
} from '../scene/bakedVenueManifest.ts';
import type {
  FurnitureIconKind,
  ResolvedFurnitureHotspot,
} from '../scene/roomFurnitureHotspots.ts';
import {
  BUILD_GRID_TIERS,
  resolvePropProvidedSurface,
  resolveVenueGridBounds,
  type BuildGridBounds,
  type BuildVenueTier,
} from './buildModeCoreTypes.ts';
import {
  FURNITURE_V2_BY_ID,
  isPropImmovable,
  isPropLockedEssential,
  resolvePropInteractionSpec,
  violatesDoorwayClearance,
} from './furnitureV2Contract.ts';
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
    'v2_loft_platform_sleep_bed',
    'v2_ginza_study_desk',
  ]),
  spa_hq: new Set([
    'v2_treatment_bed_hinoki',
    'f107_cashmere_throw_lounge_daybed',
    'f003_hinoki_cold_plunge_barrel',
    'v2_onsen_stone_bath',
    'v2_apothecary_shop_shelf',
  ]),
  canal_sento: new Set([
    'sento_grand_hinoki_bath_xl',
    'sento_roten_canal_rock_bath',
    'sento_mizuburo_cold_plunge',
    'sento_cedar_tiered_sauna_bench',
    'sento_bandai_milk_counter',
    'f003_hinoki_cold_plunge_barrel',
    'v2_onsen_stone_bath',
    'f054_hinoki_cypress_steam_bench',
    'v2_apothecary_shop_shelf',
  ]),
};

export function isCatalogEssentialForVenue(venueId: string, catalogId: string): boolean {
  if (isPropLockedEssential(catalogId)) return true;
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
    if (p.immovable === true || isPropImmovable(p.catalogId)) {
      lockedCatalogSeen.add(p.catalogId);
      if (p.immovable === true && p.lockedEssential === true) {
        return p;
      }
      changed = true;
      return { ...p, immovable: true, lockedEssential: true };
    }
    if (p.lockedEssential === true) {
      lockedCatalogSeen.add(p.catalogId);
      return p;
    }
    if (p.lockedEssential === false) {
      return p;
    }
    if (isCatalogEssentialForVenue(venueId, p.catalogId) && !lockedCatalogSeen.has(p.catalogId)) {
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
    const providedSurf = resolvePropProvidedSurface(p.catalogId, meta.labelZh);
    const isFloorRug = providedSurf?.surfaceKind === 'floor_rug';
    const isElevatedChild =
      (Boolean(p.hostPropId) && p.surfaceKind !== 'floor_rug') || p.floorY > 0.06;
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
      blocksWalk: !isElevatedChild && !isFloorRug,
      isLamp: meta.isLamp,
      isActiveRoom: true,
    });
  }
  return out;
}

const TEMPLATE_IDS_BY_ICON_KIND: Readonly<Record<Exclude<FurnitureIconKind, 'door_exit'>, ReadonlyArray<string>>> = {
  treatment_bed: ['hq_treat_bed', 'hq_vip_bed', 'loft_bed'],
  sleep_bed: ['loft_bed', 'loft_sofa', 'hq_rest_bed', 'sento_tatami'],
  bath: ['loft_bath', 'hq_vip_bath', 'sento_main_bath', 'sento_roten', 'sento_sauna'],
  tea_bar: ['loft_bar', 'hq_tea_nook', 'hq_lobby_bar', 'hq_terrace_tea', 'sento_tatami'],
  shop_shelf: ['hq_aroma_shelf', 'sento_counter'],
  study_desk: ['loft_desk'],
};

const FALLBACK_HOTSPOT_LABEL_BY_KIND: Readonly<Record<FurnitureIconKind, string>> = {
  treatment_bed: '調理床',
  sleep_bed: '休憩臥榻',
  bath: '湯浴設備',
  tea_bar: '迎賓茶吧',
  shop_shelf: '備品展示櫃',
  study_desk: '書桌手札',
  door_exit: '玄關大門',
};

function resolveCatalogHotspotIconKind(catalogId: string): Exclude<FurnitureIconKind, 'door_exit'> | null {
  const v2 = FURNITURE_V2_BY_ID.get(catalogId);
  if (v2?.iconKind && v2.iconKind !== 'door_exit') {
    return v2.iconKind;
  }
  if (catalogId === 'f095_chesterfield_tufted_sofa_3seat') return 'sleep_bed';
  if (catalogId === 'f107_cashmere_throw_lounge_daybed') return 'sleep_bed';
  if (catalogId === 'f003_hinoki_cold_plunge_barrel') return 'bath';
  if (catalogId === 'f054_hinoki_cypress_steam_bench') return 'tea_bar';
  return null;
}

function createSynthesizedHotspotTemplate(
  iconKind: FurnitureIconKind,
  venueId: string,
  customLabel?: string
): ResolvedFurnitureHotspot {
  const label = customLabel || FALLBACK_HOTSPOT_LABEL_BY_KIND[iconKind];
  if (iconKind === 'door_exit') {
    return {
      id: `${venueId}_door_exit`,
      label,
      iconKind: 'door_exit',
      uv: [0.5, 0.5],
      zoneId: venueId,
      lockedEssential: true,
      actions: [
        {
          id: 'open_city_map',
          label: '外出地圖',
          variant: 'primary',
          kind: 'open_map',
        },
      ],
    };
  }
  if (iconKind === 'shop_shelf') {
    return {
      id: `${venueId}_${iconKind}`,
      label,
      iconKind,
      uv: [0.5, 0.5],
      zoneId: venueId,
      lockedEssential: true,
      actions: [
        {
          id: 'open_shop',
          label: '備品採購',
          variant: 'primary',
          kind: 'open_shop',
        },
      ],
    };
  }
  if (iconKind === 'study_desk') {
    return {
      id: `${venueId}_${iconKind}`,
      label,
      iconKind,
      uv: [0.5, 0.5],
      zoneId: venueId,
      lockedEssential: true,
      actions: [
        {
          id: 'open_save',
          label: '手札紀錄',
          variant: 'primary',
          kind: 'open_save',
        },
      ],
    };
  }
  return {
    id: `${venueId}_${iconKind}`,
    label,
    iconKind,
    uv: [0.5, 0.5],
    zoneId: venueId,
    lockedEssential: iconKind === 'treatment_bed' || iconKind === 'bath',
    supportsWakeAlarm: iconKind === 'sleep_bed',
    actions: [
      {
        id: `use_${iconKind}`,
        label: label.slice(0, 4),
        variant: 'primary',
        kind: 'dispatch',
        action: { type: 'WAIT_MINUTES', minutes: 15 },
        durationLabel: '15m',
      },
    ],
  };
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
    const iconKind = resolveCatalogHotspotIconKind(p.catalogId);
    if (!iconKind) continue;

    const v2 = FURNITURE_V2_BY_ID.get(p.catalogId);
    const interactionSpec = resolvePropInteractionSpec(p.catalogId);
    const preferredIds =
      p.catalogId === 'sento_grand_hinoki_bath_xl'
        ? ['sento_main_bath', 'hq_vip_bath', 'loft_bath']
        : p.catalogId === 'sento_roten_canal_rock_bath'
          ? ['sento_roten', 'sento_main_bath', 'hq_vip_bath']
          : p.catalogId === 'sento_mizuburo_cold_plunge'
            ? ['sento_sauna', 'sento_main_bath', 'loft_bath']
            : p.catalogId === 'sento_bandai_milk_counter'
              ? ['sento_counter', 'hq_aroma_shelf']
              : p.catalogId === 'f095_chesterfield_tufted_sofa_3seat'
                ? ['loft_sofa', 'hq_rest_bed', 'sento_tatami']
                : p.catalogId === 'f107_cashmere_throw_lounge_daybed'
                  ? ['loft_bed', 'hq_treat_bed', 'hq_rest_bed']
                  : p.catalogId === 'f054_hinoki_cypress_steam_bench'
                    ? ['loft_bar', 'hq_tea_nook', 'sento_sauna', 'loft_sofa']
                    : TEMPLATE_IDS_BY_ICON_KIND[iconKind];

    const matchedByKind = baseHotspots.find((h) => h.iconKind === iconKind);
    const matchedById = findActionTemplate(...preferredIds);
    const tpl =
      (matchedById && matchedById.iconKind === iconKind ? matchedById : undefined) ??
      matchedByKind ??
      matchedById ??
      createSynthesizedHotspotTemplate(iconKind, venueId, v2?.labelZh);

    const lockedEssential = Boolean(
      p.immovable || p.lockedEssential || isPropLockedEssential(p.catalogId) || tpl.lockedEssential
    );

    if (v2?.tierClass === 'xl_architectural' && interactionSpec.anchorOffsetsXZ.length > 0) {
      const yawRad = (p.yawDeg * Math.PI) / 180;
      const cosY = Math.cos(yawRad);
      const sinY = Math.sin(yawRad);
      interactionSpec.anchorOffsetsXZ.forEach(([ax, az], idx) => {
        const rx = ax * cosY + az * sinY;
        const rz = -ax * sinY + az * cosY;
        out.push({
          ...tpl,
          id: idx === 0 ? `${tpl.id}__${p.instanceId}` : `${tpl.id}__${p.instanceId}__a${idx}`,
          label: v2?.labelZh ?? tpl.label,
          iconKind,
          zoneId: tpl.zoneId || venueId,
          lockedEssential,
          supportsWakeAlarm:
            tpl.supportsWakeAlarm ?? (iconKind === 'sleep_bed' && interactionSpec.requiresChibiAnim),
          uv: worldXZToIsoUv(p.wx + rx, p.wz + rz, orthoHeightUnits, aspectRatio),
        });
      });
    } else {
      out.push({
        ...tpl,
        id: `${tpl.id}__${p.instanceId}`,
        label: v2?.labelZh ?? tpl.label,
        iconKind,
        zoneId: tpl.zoneId || venueId,
        lockedEssential,
        supportsWakeAlarm:
          tpl.supportsWakeAlarm ?? (iconKind === 'sleep_bed' && interactionSpec.requiresChibiAnim),
        uv: worldXZToIsoUv(p.wx, p.wz, orthoHeightUnits, aspectRatio),
      });
    }
  }

  // Locate exterior doorway on the perimeter for exit to city map
  const doorTpl =
    findActionTemplate('loft_door', 'hq_front_door', 'sento_door') ??
    baseHotspots.find((h) => h.iconKind === 'door_exit') ??
    createSynthesizedHotspotTemplate('door_exit', venueId);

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
    iconKind: 'door_exit',
    zoneId: doorTpl.zoneId || venueId,
    lockedEssential: true,
    uv: worldXZToIsoUv(doorWx, doorWz, orthoHeightUnits, aspectRatio),
  });

  return out;
}

/**
 * Resolves a safe walkable floor tile center inside the venue layout
 * so the protagonist chibi never spawns inside a wall, doorway hazard, or solid furniture footprint.
 */
export function resolveSafeLoftSpawnXZ(
  state: SimsBuildState,
  preferredXZ: readonly [number, number] = [-1.5, 0.5]
): [number, number] {
  const bounds =
    state.bounds ??
    (state.venueId || state.gridTier
      ? resolveVenueGridBounds(state.venueId, state.gridTier)
      : BUILD_GRID_TIERS.S);

  const propBoxes = state.props
    .map((p) => {
      const isElevatedChild =
        (Boolean(p.hostPropId) && p.surfaceKind !== 'floor_rug') || p.floorY > 0.06;
      if (isElevatedChild) return null;
      const meta = resolveSpriteMeta(p.catalogId, p.yawDeg);
      if (!meta) return null;
      const providedSurf = resolvePropProvidedSurface(p.catalogId, meta.labelZh);
      if (providedSurf?.surfaceKind === 'floor_rug') return null;
      return {
        x0: p.wx - meta.sizeX_m * 0.5 - 0.25,
        x1: p.wx + meta.sizeX_m * 0.5 + 0.25,
        z0: p.wz - meta.sizeZ_m * 0.5 - 0.25,
        z1: p.wz + meta.sizeZ_m * 0.5 + 0.25,
      };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  const wallBoxes: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
  for (const w of Object.values(state.walls)) {
    if (w.kind === 'door') continue;
    if (w.axis === 'x') {
      wallBoxes.push({ x0: w.c - 0.22, x1: w.c + 0.22, z0: w.s - 0.05, z1: w.s + 1.05 });
    } else {
      wallBoxes.push({ x0: w.s - 0.05, x1: w.s + 1.05, z0: w.c - 0.22, z1: w.c + 0.22 });
    }
  }

  let bestSafe: [number, number] | null = null;
  let bestSafeScore = Infinity;
  let bestPropClear: [number, number] | null = null;
  let bestPropClearScore = Infinity;
  let bestAny: [number, number] = [preferredXZ[0], preferredXZ[1]];
  let bestAnyDist = Infinity;

  for (const ck of state.floorCells) {
    const [gx, gz] = ck.split(',').map(Number);
    if (gx < bounds.minX || gx >= bounds.maxX || gz < bounds.minZ || gz >= bounds.maxZ) {
      continue;
    }
    const cx = gx + 0.5;
    const cz = gz + 0.5;
    const dist = Math.hypot(cx - preferredXZ[0], cz - preferredXZ[1]);
    if (dist < bestAnyDist) {
      bestAnyDist = dist;
      bestAny = [cx, cz];
    }

    const inWall = wallBoxes.some((b) => cx >= b.x0 && cx <= b.x1 && cz >= b.z0 && cz <= b.z1);
    const inProp = propBoxes.some((b) => cx >= b.x0 && cx <= b.x1 && cz >= b.z0 && cz <= b.z1);
    if (inWall || inProp) continue;

    const backWallPenalty =
      !state.floorCells.has(`${gx - 1},${gz}`) || !state.floorCells.has(`${gx},${gz - 1}`)
        ? 0.48
        : 0;
    const score = dist + backWallPenalty;
    if (score < bestPropClearScore) {
      bestPropClearScore = score;
      bestPropClear = [cx, cz];
    }

    const inDoorHazard = violatesDoorwayClearance(state.walls, cx, cz, 0.5, 0.5, 0.9);
    if (!inDoorHazard && score < bestSafeScore) {
      bestSafeScore = score;
      bestSafe = [cx, cz];
    }
  }

  return bestSafe ?? bestPropClear ?? bestAny;
}
