import manifestJson from '../../../sandbox/scene_stylization_handoff/smoke_assets/baked_venues_manifest.json';
import {
  BAKED_ZONE_URLS,
  EXTERIOR_URLS,
  PROP_SPRITE_URLS,
} from './generatedBakedUrls.ts';
import type { LabSceneSourceId } from './scene-stylization.ts';

export interface PropSpriteMeta {
  spriteKey: string;
  catalogId: string;
  yawDeg: number;
  sizePx: number;
  orthoUnits: number;
  anchorUv: [number, number];
  isEmissive: boolean;
  colorUrl: string;
  nhUrl: string;
}

export interface VenueRoomNavSpec {
  roomId: string;
  floorY: number;
  rects: ReadonlyArray<readonly [number, number, number, number]>;
}

export interface VenueDoorwaySpec {
  fromZoneId: string;
  toZoneId: string;
  axis: 'x' | 'z';
  thresholdC: number;
  d0: number;
  d1: number;
  cx: number;
  cz: number;
  walkBox: readonly [number, number, number, number];
}

export interface VenueNavGraph {
  rooms: Readonly<Record<string, VenueRoomNavSpec>>;
  wallBoxes: ReadonlyArray<readonly [number, number, number, number]>;
  doorways: ReadonlyArray<VenueDoorwaySpec>;
  sunkenPools: ReadonlyArray<readonly [number, number, number, number]>;
}

export interface PlacedPropInstance {
  instanceId: string;
  venueId: string;
  spriteKey: string;
  catalogId: string;
  label: string;
  roomId: string;
  roomZoneId: string;
  uv: [number, number];
  floorY: number;
  shadowRadiusM: number;
  worldPosXZ?: [number, number];
  worldBoxXZ?: [number, number, number, number];
  blocksWalk?: boolean;
  isLamp: boolean;
  isActiveRoom: boolean;
}

export interface SiblingBoxUv {
  minUv: [number, number];
  maxUv: [number, number];
}

export interface ResolvedZoneRenderBundle {
  zoneId: string;
  venueId: string;
  title: string;
  layerMode: 'dual_baked' | 'single_cal';
  hasBakedNhz: boolean;
  exteriorUrl: string | null;
  colorUrl: string;
  nhzUrl: string | null;
  depthUrl: string | null;
  rawOccFallbackUrl: string | null;
  aspectRatio: number;
  orthoHeightUnits: number;
  buildingScaleRatio: number;
  floorY: number;
  gridCenterUv: [number, number];
  gridLookY: number;
  activeCenterUv: [number, number];
  activeRadiusUv: [number, number];
  roomZoom: number;
  bossUv: [number, number];
  guestUv: [number, number];
  lanternUv: [number, number];
  bedUv: [number, number];
  tableUv: [number, number];
  placedProps: PlacedPropInstance[];
  propSpritesByKey: Readonly<Record<string, PropSpriteMeta>>;
  siblingCenters: Readonly<Record<string, [number, number]>>;
  siblingBoxes: Readonly<Record<string, SiblingBoxUv>>;
  venueNav: VenueNavGraph | null;
}

interface RawManifestZone {
  zoneId: string;
  venueId: string;
  title: string;
  floorY: number;
  aspectRatio: number;
  orthoHeightUnits: number;
  buildingOrthoHeightUnits: number;
  buildingScaleRatio: number;
  activeCenterUv: [number, number];
  activeRadiusUv: [number, number];
  roomZoom: number;
  bossUv: [number, number];
  guestUv: [number, number];
  siblingCenters?: Record<string, [number, number]>;
  siblingBoxes?: Record<string, SiblingBoxUv>;
}

interface RawManifestPropSprite {
  spriteKey: string;
  catalogId: string;
  yawDeg: number;
  sizePx: number;
  orthoUnits: number;
  anchorUv: [number, number];
  isEmissive: boolean;
}

interface RawManifestPlacedProp {
  instanceId: string;
  venueId: string;
  spriteKey: string;
  catalogId: string;
  label: string;
  roomId: string;
  roomZoneId: string;
  uv: [number, number];
  floorY: number;
  shadowRadiusM: number;
  worldPosXZ?: [number, number];
  worldBoxXZ?: [number, number, number, number];
  blocksWalk?: boolean;
  isLamp: boolean;
}

export const CALIBRATION_CROSSROAD_URLS = {
  colorUrl: new URL(
    '../../../sandbox/scene_stylization_handoff/smoke_assets/smoke_crossroad_color.webp',
    import.meta.url
  ).href,
  nhzUrl: new URL(
    '../../../sandbox/scene_stylization_handoff/smoke_assets/smoke_crossroad_nhz.png',
    import.meta.url
  ).href,
  occUrl: new URL(
    '../../../sandbox/scene_stylization_handoff/smoke_assets/smoke_crossroad_occ.png',
    import.meta.url
  ).href,
} as const;

const MANIFEST_BY_ZONE_ID = new Map<string, RawManifestZone>(
  (manifestJson.zones as unknown as RawManifestZone[]).map((z) => [z.zoneId, z])
);

const PROP_SPRITES_META: Readonly<Record<string, PropSpriteMeta>> = (() => {
  const out: Record<string, PropSpriteMeta> = {};
  const raw = manifestJson.propSprites as unknown as Record<string, RawManifestPropSprite>;
  for (const [skey, meta] of Object.entries(raw)) {
    const urls = PROP_SPRITE_URLS[skey];
    if (!urls) continue;
    out[skey] = {
      ...meta,
      colorUrl: urls.colorUrl,
      nhUrl: urls.nhUrl,
    };
  }
  return out;
})();

const PLACED_PROPS_BY_VENUE = new Map<string, RawManifestPlacedProp[]>();
for (const pp of manifestJson.placedProps as unknown as RawManifestPlacedProp[]) {
  const list = PLACED_PROPS_BY_VENUE.get(pp.venueId) ?? [];
  list.push(pp);
  PLACED_PROPS_BY_VENUE.set(pp.venueId, list);
}

const VENUE_NAV_BY_ID: Readonly<Record<string, VenueNavGraph>> =
  ((manifestJson as unknown as { venueNav?: Record<string, VenueNavGraph> }).venueNav ?? {});

const T_CAM_MIN = Number(manifestJson.tCamMin ?? 56.0);
const T_CAM_MAX = Number(manifestJson.tCamMax ?? 100.0);
const CAM_POS_Y = Number((manifestJson.camPos as number[] | undefined)?.[1] ?? 44.0);
const ISO_UP_Y = 0.8354087;
const ISO_FWD_Y = -0.54962933;

/** Clamps `val` to `[minB, maxB]` with a deadzone guard against inverted or collapsed bounds. */
export function clampWithDeadzone(
  val: number,
  minB: number,
  maxB: number,
  deadzone = 0.0005
): number {
  if (minB >= maxB - deadzone) return minB;
  return Math.max(minB, Math.min(maxB, val));
}

/** Computes normalized camera depth [0..0.98] matching zone_<id>_depth.webp for exact back-to-front sorting. */
export function computeFloorCamDepthNorm(
  footV: number,
  floorY: number,
  orthoHeightUnits: number
): number {
  const cy = (0.5 - footV) * orthoHeightUnits;
  const tCam = (floorY - CAM_POS_Y - cy * ISO_UP_Y) / ISO_FWD_Y;
  const norm = (tCam - T_CAM_MIN) / Math.max(1.0, T_CAM_MAX - T_CAM_MIN);
  return clampWithDeadzone(norm, 0.0, 0.98);
}

const CALIBRATION_PROPS: readonly PlacedPropInstance[] = [
  {
    instanceId: 'cal_bed',
    venueId: 'smoke_clean_crossroad',
    spriteKey: 'f001_heated_jade_stone_table__y0',
    catalogId: 'f001_heated_jade_stone_table',
    label: '溫玉熱石調理床',
    roomId: 'main',
    roomZoneId: 'smoke_clean_crossroad',
    uv: [0.6061, 0.5629],
    floorY: 0.0,
    shadowRadiusM: 1.05,
    isLamp: false,
    isActiveRoom: true,
  },
  {
    instanceId: 'cal_lantern',
    venueId: 'smoke_clean_crossroad',
    spriteKey: 'f451_paper_akari_noguchi_lantern__y0',
    catalogId: 'f451_paper_akari_noguchi_lantern',
    label: '和紙行燈',
    roomId: 'main',
    roomZoneId: 'smoke_clean_crossroad',
    uv: [0.4753, 0.5282],
    floorY: 0.0,
    shadowRadiusM: 0.48,
    isLamp: true,
    isActiveRoom: true,
  },
  {
    instanceId: 'cal_table',
    venueId: 'smoke_clean_crossroad',
    spriteKey: 'f242_irori_charcoal_kettle_table__y0',
    catalogId: 'f242_irori_charcoal_kettle_table',
    label: '圍爐裡茶几',
    roomId: 'main',
    roomZoneId: 'smoke_clean_crossroad',
    uv: [0.5619, 0.5235],
    floorY: 0.0,
    shadowRadiusM: 0.62,
    isLamp: false,
    isActiveRoom: true,
  },
];

export function resolveZoneRenderBundle(
  zoneId: string,
  venueName: string,
  zoneLabel: string,
  sourceOverride: LabSceneSourceId = 'current_game_zone',
  fallbackBgUrl: string | null = null,
  fallbackOccUrl: string | null = null
): ResolvedZoneRenderBundle {
  if (sourceOverride === 'smoke_clean_crossroad') {
    return {
      zoneId: 'smoke_clean_crossroad',
      venueId: 'smoke_clean_crossroad',
      title: '校準 2D 十字路 (1:1 公尺)',
      layerMode: 'single_cal',
      hasBakedNhz: true,
      exteriorUrl: null,
      colorUrl: CALIBRATION_CROSSROAD_URLS.colorUrl,
      nhzUrl: CALIBRATION_CROSSROAD_URLS.nhzUrl,
      depthUrl: null,
      rawOccFallbackUrl: CALIBRATION_CROSSROAD_URLS.occUrl,
      aspectRatio: 1.0,
      orthoHeightUnits: 20.0,
      buildingScaleRatio: 1.0,
      floorY: 0.0,
      gridCenterUv: [0.5, 0.52],
      gridLookY: 1.0,
      activeCenterUv: [0.52, 0.53],
      activeRadiusUv: [0.23, 0.2],
      roomZoom: 1.55,
      bossUv: [0.4258, 0.5118],
      guestUv: [0.4859, 0.5792],
      lanternUv: [0.4753, 0.5282],
      bedUv: [0.6061, 0.5629],
      tableUv: [0.5619, 0.5235],
      placedProps: [...CALIBRATION_PROPS],
      propSpritesByKey: PROP_SPRITES_META,
      siblingCenters: {},
      siblingBoxes: {},
      venueNav: null,
    };
  }

  const urls = BAKED_ZONE_URLS[zoneId];
  const meta = MANIFEST_BY_ZONE_ID.get(zoneId);
  if (urls && meta) {
    const rawProps = PLACED_PROPS_BY_VENUE.get(meta.venueId) ?? [];
    const placedProps: PlacedPropInstance[] = rawProps.map((p) => ({
      ...p,
      isActiveRoom: p.roomZoneId === zoneId,
    }));
    const activeLamp = placedProps.find((p) => p.isActiveRoom && p.isLamp);
    const anyLamp = activeLamp ?? placedProps.find((p) => p.isLamp);
    const activeBed = placedProps.find(
      (p) =>
        p.isActiveRoom &&
        /bed|futon|bath|tub|massage|couch|sofa|lounger|bench/i.test(p.catalogId)
    );
    const activeTable = placedProps.find(
      (p) =>
        p.isActiveRoom &&
        /table|desk|counter|bar|kettle|shelf/i.test(p.catalogId)
    );

    return {
      zoneId,
      venueId: meta.venueId,
      title: `${venueName} · ${zoneLabel}`,
      layerMode: 'dual_baked',
      hasBakedNhz: true,
      exteriorUrl: urls.exteriorUrl ?? EXTERIOR_URLS[meta.venueId] ?? null,
      colorUrl: urls.colorUrl,
      nhzUrl: urls.nhzUrl,
      depthUrl: urls.depthUrl,
      rawOccFallbackUrl: null,
      aspectRatio: meta.aspectRatio,
      orthoHeightUnits: meta.orthoHeightUnits,
      buildingScaleRatio: meta.buildingScaleRatio,
      floorY: meta.floorY,
      gridCenterUv: [0.5, 0.5],
      gridLookY: 1.2,
      activeCenterUv: meta.activeCenterUv,
      activeRadiusUv: meta.activeRadiusUv,
      roomZoom: meta.roomZoom,
      bossUv: meta.bossUv,
      guestUv: meta.guestUv,
      lanternUv: anyLamp ? anyLamp.uv : meta.activeCenterUv,
      bedUv: activeBed ? activeBed.uv : meta.guestUv,
      tableUv: activeTable ? activeTable.uv : meta.bossUv,
      placedProps,
      propSpritesByKey: PROP_SPRITES_META,
      siblingCenters: meta.siblingCenters ?? {},
      siblingBoxes: meta.siblingBoxes ?? {},
      venueNav: VENUE_NAV_BY_ID[meta.venueId] ?? null,
    };
  }

  return {
    zoneId,
    venueId: 'fallback',
    title: `${venueName} · ${zoneLabel}`,
    layerMode: 'single_cal',
    hasBakedNhz: false,
    exteriorUrl: null,
    colorUrl: fallbackBgUrl ?? CALIBRATION_CROSSROAD_URLS.colorUrl,
    nhzUrl: null,
    depthUrl: null,
    rawOccFallbackUrl: fallbackOccUrl,
    aspectRatio: 1.25,
    orthoHeightUnits: 38.4,
    buildingScaleRatio: 1.0,
    floorY: 0.0,
    gridCenterUv: [0.5, 0.5],
    gridLookY: 1.2,
    activeCenterUv: [0.5, 0.46],
    activeRadiusUv: [0.21, 0.2],
    roomZoom: 1.6,
    bossUv: [0.45, 0.49],
    guestUv: [0.52, 0.45],
    lanternUv: [0.48, 0.46],
    bedUv: [0.54, 0.45],
    tableUv: [0.51, 0.49],
    placedProps: [],
    propSpritesByKey: PROP_SPRITES_META,
    siblingCenters: {},
    siblingBoxes: {},
    venueNav: null,
  };
}

export function computeWorldBoxDims(
  stageW: number,
  stageH: number,
  aspectRatio: number
): { w: number; h: number } {
  const containerAr = stageW / Math.max(1, stageH);
  if (containerAr > aspectRatio) {
    const w = stageW;
    return { w, h: w / aspectRatio };
  }
  const h = stageH;
  return { w: h * aspectRatio, h };
}

export function computeCenteredPanPx(
  targetUv: readonly [number, number],
  worldDims: { w: number; h: number },
  zoom: number
): { x: number; y: number } {
  return {
    x: -((targetUv[0] - 0.5) * worldDims.w * zoom),
    y: -((targetUv[1] - 0.5) * worldDims.h * zoom),
  };
}

export type RoomPaletteThemeId = 'oat_hinoki' | 'sage_atelier' | 'onsen_stone';

export interface BakedFurnitureCatalogEntry {
  spriteKey: string;
  catalogId: string;
  codeLabel: string;
  yawDeg: number;
  theme: RoomPaletteThemeId;
  sizePx: number;
  orthoUnits: number;
  anchorUv: [number, number];
  isEmissive: boolean;
  colorUrl: string;
  nhUrl: string;
  dimensionsMeters: [number, number] | null;
  placementCount: number;
}

export interface BakedRoomGalleryEntry {
  zoneId: string;
  venueId: string;
  venueName: string;
  zoneLabel: string;
  theme: RoomPaletteThemeId;
  propCount: number;
  bundle: ResolvedZoneRenderBundle;
}

function parseThemeFromSpriteKey(skey: string): RoomPaletteThemeId {
  if (skey.endsWith('__sage_atelier')) return 'sage_atelier';
  if (skey.endsWith('__onsen_stone')) return 'onsen_stone';
  return 'oat_hinoki';
}

function inferThemeForRoom(roomId: string): RoomPaletteThemeId {
  if (
    roomId === 'loft_living' ||
    roomId === 'suite_hall' ||
    roomId === 'tea_lobby' ||
    roomId === 'bandai_lounge'
  ) {
    return 'oat_hinoki';
  }
  if (
    roomId === 'vinyl_study' ||
    roomId === 'entry_corridor' ||
    roomId === 'aroma_vault' ||
    roomId === 'genkan'
  ) {
    return 'sage_atelier';
  }
  return 'onsen_stone';
}

function extractCatalogCodeLabel(catalogId: string): string {
  const m = /^f(\d{3})/i.exec(catalogId);
  return m ? `F${m[1]}` : catalogId.slice(0, 6).toUpperCase();
}

/** Returns all baked `#32A` furniture sprites (with real 3D dimensions from placedProps). */
export function listBakedFurnitureCatalog(): BakedFurnitureCatalogEntry[] {
  const allPlacements = manifestJson.placedProps as unknown as RawManifestPlacedProp[];
  const bySprite = new Map<string, RawManifestPlacedProp[]>();
  const byCatalog = new Map<string, RawManifestPlacedProp>();
  for (const pp of allPlacements) {
    const arr = bySprite.get(pp.spriteKey) ?? [];
    arr.push(pp);
    bySprite.set(pp.spriteKey, arr);
    if (!byCatalog.has(pp.catalogId)) {
      byCatalog.set(pp.catalogId, pp);
    }
  }

  const out: BakedFurnitureCatalogEntry[] = [];
  for (const meta of Object.values(PROP_SPRITES_META)) {
    const matches = bySprite.get(meta.spriteKey) ?? [];
    const sample = matches[0] ?? byCatalog.get(meta.catalogId) ?? null;
    let dims: [number, number] | null = null;
    if (sample?.worldBoxXZ) {
      const [bx0, bz0, bx1, bz1] = sample.worldBoxXZ;
      dims = [
        Math.round(Math.max(0.1, bx1 - bx0) * 100) / 100,
        Math.round(Math.max(0.1, bz1 - bz0) * 100) / 100,
      ];
    }
    out.push({
      spriteKey: meta.spriteKey,
      catalogId: meta.catalogId,
      codeLabel: extractCatalogCodeLabel(meta.catalogId),
      yawDeg: meta.yawDeg,
      theme: parseThemeFromSpriteKey(meta.spriteKey),
      sizePx: meta.sizePx,
      orthoUnits: meta.orthoUnits,
      anchorUv: meta.anchorUv,
      isEmissive: meta.isEmissive,
      colorUrl: meta.colorUrl,
      nhUrl: meta.nhUrl,
      dimensionsMeters: dims,
      placementCount: matches.length,
    });
  }

  out.sort((a, b) => {
    if (a.catalogId !== b.catalogId) return a.catalogId.localeCompare(b.catalogId);
    if (a.theme !== b.theme) return a.theme.localeCompare(b.theme);
    return a.yawDeg - b.yawDeg;
  });
  return out;
}

/** Returns all 14 baked venue rooms ordered cleanly for the independent Rooms gallery tab. */
export function listBakedRoomGallery(venuesReg: {
  venues: ReadonlyArray<{
    id: string;
    name: string;
    zones: ReadonlyArray<{ id: string; label: string }>;
  }>;
}): BakedRoomGalleryEntry[] {
  const venueById = new Map(venuesReg.venues.map((v) => [v.id, v]));
  const rawZones = manifestJson.zones as unknown as RawManifestZone[];
  const out: BakedRoomGalleryEntry[] = [];

  for (const rz of rawZones) {
    const vDef = venueById.get(rz.venueId);
    const zDef = vDef?.zones.find((z) => z.id === rz.zoneId);
    const venueName = vDef?.name ?? rz.venueId;
    const zoneLabel = zDef?.label ?? rz.title;
    const bundle = resolveZoneRenderBundle(rz.zoneId, venueName, zoneLabel, 'current_game_zone');
    const navRoom = bundle.venueNav?.rooms[rz.zoneId];
    const theme = inferThemeForRoom(navRoom?.roomId ?? rz.zoneId);
    const propCount = bundle.placedProps.filter((p) => p.isActiveRoom).length;

    out.push({
      zoneId: rz.zoneId,
      venueId: rz.venueId,
      venueName,
      zoneLabel,
      theme,
      propCount,
      bundle,
    });
  }

  return out;
}
