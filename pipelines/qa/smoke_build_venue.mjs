#!/usr/bin/env node
/**
 * Comprehensive Headless Venue Building & Furniture v2 Smoke Test.
 *
 * Usage:
 *   node pipelines/qa/smoke_build_venue.mjs --self-test
 *
 * Verifies deterministically (zero browser/Playwright required):
 * 1. 3-Tier venue construction from scratch: Tier S (16x16m), Tier M (24x20m), Tier L (32x24m non-box).
 * 2. All 17 Furniture v2 props x 4 yaws (68 sprite triads + shadow proxies) & venueTier catalog filtering.
 * 3. All 5 placeableSurfaces stacking (counter_top, table_top, shelf_tier, bed_top, floor_rug) + sibling/invalid rejection.
 * 4. 1.5m doorway circulation guard (violatesDoorwayClearance & canPlacePropAt).
 * 5. lockedEssential protection, VenueNavGraph bidirectional doorways, all 6+1 hotspot iconKinds, safe spawn XZ, and Salon Star progression.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

// Register a lightweight ESM loader so `.json` imports without `with { type: "json" }`
// (e.g. generatedBuildModeAssets.ts) load cleanly on Node 24 native TypeScript stripping.
const loaderSource = `
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const raw = fs.readFileSync(fileURLToPath(url), "utf8");
    return {
      format: "module",
      shortCircuit: true,
      source: "export default " + raw + ";\\n",
    };
  }
  return nextLoad(url, context);
}
`;

Module.register(`data:text/javascript,${encodeURIComponent(loaderSource)}`, pathToFileURL(REPO_ROOT + "/"));

const importRepo = (relPath) => import(pathToFileURL(path.join(REPO_ROOT, relPath)).href);

const coreTypes = await importRepo("src/ui/build/buildModeCoreTypes.ts");
const v2Contract = await importRepo("src/ui/build/furnitureV2Contract.ts");
const buildTypes = await importRepo("src/ui/build/buildModeTypes.ts");
const meshGen = await importRepo("src/ui/build/buildMeshGenerator.ts");
const gameBridge = await importRepo("src/ui/build/buildGameBridge.ts");
const loftPresets = await importRepo("src/ui/build/homeLoftPresets.ts");
const coreEngine = await importRepo("src/core/engine.ts");
const hotspotsMod = await importRepo("src/ui/scene/roomFurnitureHotspots.ts");

const {
  BUILD_GRID_TIERS,
  DOORWAY_CLEARANCE_M,
  cellKey,
  resolvePropPlaceableSurfaces,
  resolvePropProvidedSurface,
  resolveSurfacePlacement,
  resolveVenueGridBounds,
  wallId,
} = coreTypes;

const {
  FURNITURE_V2_BY_ID,
  FURNITURE_V2_CATALOG,
  isPropLockedEssential,
  resolvePropInteractionSpec,
  violatesDoorwayClearance,
} = v2Contract;

const {
  BUILD_CATALOG,
  SHORT_PROP_META,
  canPlacePropAt,
  commitCarvedRoomRect,
  detectRoomsAndMaterials,
  ensureCellRoomIds,
  fillEnclosedFloorCells,
  filterCatalogForVenueTier,
  formatBuildRoomCountLabel,
  resolveShortPropMeta,
  resolveSpriteMeta,
  syncWallsFromRoomCells,
} = buildTypes;

const { WALL_CUT_H, buildArchitectureGeometry } = meshGen;

const {
  buildStateToGameHotspots,
  buildStateToGamePlacedProps,
  buildStateToVenueNav,
  isCatalogEssentialForVenue,
  propagateEssentialLocks,
  resolveSafeLoftSpawnXZ,
} = gameBridge;

const { computeSalonStarStatus, createInitialGameState } = coreEngine;
const { resolveVenueFurnitureHotspots } = hotspotsMod;

function loadRegistries() {
  const regDir = path.join(REPO_ROOT, "registry");
  const readJson = (fn) => JSON.parse(fs.readFileSync(path.join(regDir, fn), "utf8"));
  return {
    appearance: readJson("appearance.json"),
    tags: readJson("tags.json"),
    characters: readJson("characters.json"),
    venues: readJson("venues.json"),
    gameplay: readJson("gameplay-config.json"),
  };
}

function addTwoMeterOpening(walls, axis, c, s0, kind, openingId, presetId) {
  const id0 = wallId(axis, c, s0);
  const id1 = wallId(axis, c, s0 + 1);
  assert.ok(walls[id0], `Expected solid wall segment ${id0} before placing ${openingId}`);
  assert.ok(walls[id1], `Expected solid wall segment ${id1} before placing ${openingId}`);
  return {
    ...walls,
    [id0]: {
      ...walls[id0],
      kind,
      openingId,
      openingPart: 0,
      openingSpan: 2,
      openingPresetId: presetId,
    },
    [id1]: {
      ...walls[id1],
      kind,
      openingId,
      openingPart: 1,
      openingSpan: 2,
      openingPresetId: presetId,
    },
  };
}

function placeFloorFixtureOrFail(state, instanceId, catalogId, yawDeg, wx, wz) {
  const ok = canPlacePropAt(state, catalogId, yawDeg, wx, wz);
  assert.equal(
    ok,
    true,
    `Expected floor placement of '${catalogId}' (yaw=${yawDeg}) at (${wx}, ${wz}) in ${state.venueId} (${state.gridTier}) to succeed`
  );
  return {
    ...state,
    props: [
      ...state.props,
      {
        instanceId,
        catalogId,
        yawDeg,
        wx,
        wz,
        floorY: 0.0,
      },
    ],
  };
}

function stackChildPropOrFail(state, instanceId, catalogId, yawDeg, wx, wz, expectedSurfaceKind) {
  const res = resolveSurfacePlacement(state, catalogId, yawDeg, wx, wz, resolveSpriteMeta);
  assert.equal(
    res.valid,
    true,
    `Expected surface stacking of '${catalogId}' at (${wx}, ${wz}) onto '${expectedSurfaceKind}' to succeed`
  );
  assert.equal(res.surfaceKind, expectedSurfaceKind);
  assert.ok(res.floorY > 0, `Expected stacked floorY > 0, got ${res.floorY}`);
  assert.ok(res.hostPropId, "Expected non-empty hostPropId on stacked child prop");
  return {
    nextState: {
      ...state,
      props: [
        ...state.props,
        {
          instanceId,
          catalogId,
          yawDeg,
          wx,
          wz,
          floorY: res.floorY,
          hostPropId: res.hostPropId,
          surfaceKind: res.surfaceKind,
        },
      ],
    },
    resolution: res,
  };
}

function runSmokeBuildVenue() {
  const t0 = performance.now();

  // =========================================================================
  // 1. 3-Tier Venue Construction From Scratch (Tier S, Tier M, Tier L)
  // =========================================================================

  // --- Tier S: ginza_boss_loft / spa_hq (16x16m, [-8, 8) x [-8, 8)) ---
  const boundsLoft = resolveVenueGridBounds("ginza_boss_loft");
  const boundsHq = resolveVenueGridBounds("spa_hq");
  assert.equal(boundsLoft.tier, "S");
  assert.equal(boundsHq.tier, "S");
  assert.deepEqual([boundsHq.minX, boundsHq.maxX, boundsHq.minZ, boundsHq.maxZ, boundsHq.spanX, boundsHq.spanZ], [-8, 8, -8, 8, 16, 16]);
  assert.equal(WALL_CUT_H, 0.42);

  let tierS = {
    venueId: "spa_hq",
    gridTier: "S",
    bounds: boundsHq,
    floorCells: new Set(),
    walls: {},
    roomStylesBySeed: {},
    props: [],
  };
  // Carve 3 rooms covering [-8, 8) x [-8, 8)
  tierS = commitCarvedRoomRect(tierS, [-8, -8, 0, 8]).nextState;
  tierS = commitCarvedRoomRect(tierS, [0, -8, 8, 0]).nextState;
  tierS = commitCarvedRoomRect(tierS, [0, 0, 8, 8]).nextState;

  // Verify fillEnclosedFloorCells keeps exact 16x16 = 256 cells
  const filledS = fillEnclosedFloorCells(tierS.floorCells, tierS.walls, boundsHq);
  assert.equal(filledS.size, 256);

  // Add 2m interior doors connecting Room 1 <-> Room 2, Room 1 <-> Room 3, exterior front door, and 2m windows
  let wallsS = addTwoMeterOpening(tierS.walls, "x", 0, -5, "door", "door_s_12", "door_2m");
  wallsS = addTwoMeterOpening(wallsS, "x", 0, 3, "door", "door_s_13", "door_2m");
  wallsS = addTwoMeterOpening(wallsS, "x", -8, -1, "door", "door_s_ext", "door_2m");
  wallsS = addTwoMeterOpening(wallsS, "z", -8, -5, "window", "win_s_north", "win_2m");

  // Lock cutaway height (0.42m) on partition wall segment x:0:-2 and verify syncWallsFromRoomCells preserves cutawayLocked
  const cutLockWallId = wallId("x", 0, -2);
  wallsS[cutLockWallId] = { ...wallsS[cutLockWallId], cutawayLocked: true };
  tierS = { ...tierS, walls: wallsS };
  const resyncedWallsS = syncWallsFromRoomCells(
    tierS.floorCells,
    ensureCellRoomIds(tierS),
    tierS.walls,
    tierS.floorCells,
    boundsHq
  );
  assert.equal(resyncedWallsS[cutLockWallId]?.cutawayLocked, true);
  tierS = { ...tierS, walls: resyncedWallsS };

  const detS = detectRoomsAndMaterials(tierS);
  assert.equal(detS.rooms.length, 3);
  assert.equal(formatBuildRoomCountLabel(detS.rooms), "房間 (3)");
  assert.deepEqual(
    detS.rooms.map((r) => r.labelZh),
    ["房間 1", "房間 2", "房間 3"]
  );
  assert.equal(detS.rooms.every((r) => r.hasDoorAccess), true);

  // Verify 3D cutaway mesh builds cleanly with cutawayLocked=true (0.42m wall cap)
  const archBufS = buildArchitectureGeometry(tierS, detS.cellToRoom, {
    ...coreTypes.DEFAULT_BUILD_SHADING,
    wallCutaway: "down",
    interiorCutaway: true,
  });
  assert.ok(archBufS.visibleVertCount > 100);

  // --- Tier M: ginza_lounge (24x20m, [-12, 12) x [-10, 10)) ---
  const boundsM = resolveVenueGridBounds("ginza_lounge");
  assert.equal(boundsM.tier, "M");
  assert.deepEqual([boundsM.minX, boundsM.maxX, boundsM.minZ, boundsM.maxZ, boundsM.spanX, boundsM.spanZ], [-12, 12, -10, 10, 24, 20]);

  let tierM = {
    venueId: "ginza_lounge",
    gridTier: "M",
    bounds: boundsM,
    floorCells: new Set(),
    walls: {},
    roomStylesBySeed: {},
    props: [],
  };
  tierM = commitCarvedRoomRect(tierM, [-12, -10, 0, 10]).nextState;
  tierM = commitCarvedRoomRect(tierM, [0, -10, 12, 10]).nextState;
  let wallsM = addTwoMeterOpening(tierM.walls, "x", 0, -1, "door", "door_m_mid", "door_2m");
  wallsM = addTwoMeterOpening(wallsM, "z", 10, -6, "door", "door_m_ext", "door_2m");
  wallsM = addTwoMeterOpening(wallsM, "z", -10, 4, "window", "win_m_north", "win_2m");
  tierM = { ...tierM, walls: wallsM };

  const filledM = fillEnclosedFloorCells(tierM.floorCells, tierM.walls, boundsM);
  assert.equal(filledM.size, 24 * 20);
  const detM = detectRoomsAndMaterials(tierM);
  assert.equal(detM.rooms.length, 2);
  assert.equal(formatBuildRoomCountLabel(detM.rooms), "房間 (2)");
  // Reject beyond [-12, 12)
  assert.equal(canPlacePropAt(tierM, "v2_ginza_study_desk", 0, -12.5, -8.5), false);

  // --- Tier L: canal_sento (32x24m, [-16, 16) x [-12, 12), non-box stepped layout) ---
  const boundsL = resolveVenueGridBounds("canal_sento");
  assert.equal(boundsL.tier, "L");
  assert.deepEqual([boundsL.minX, boundsL.maxX, boundsL.minZ, boundsL.maxZ, boundsL.spanX, boundsL.spanZ], [-16, 16, -12, 12, 32, 24]);

  let tierL = {
    venueId: "canal_sento",
    gridTier: "L",
    bounds: boundsL,
    floorCells: new Set(),
    walls: {},
    roomStylesBySeed: {},
    props: [],
  };
  // Non-box L/stepped layout leaving southwest garden [-16..-4, 4..12) & [-4..2, 6..12) open outside
  tierL = commitCarvedRoomRect(tierL, [-16, -12, -4, 4]).nextState;  // Zone 1: Genkan & Locker (12x16 = 192 cells)
  tierL = commitCarvedRoomRect(tierL, [-4, -12, 16, 6]).nextState;   // Zone 2: Main Bath Hall (20x18 = 360 cells)
  tierL = commitCarvedRoomRect(tierL, [2, 6, 16, 12]).nextState;     // Zone 3: Roten Deck (14x6 = 84 cells)

  let wallsL = addTwoMeterOpening(tierL.walls, "x", -4, -3, "door", "door_l_12", "door_2m");
  wallsL = addTwoMeterOpening(wallsL, "z", 6, 7, "door", "door_l_23", "door_2m");
  wallsL = addTwoMeterOpening(wallsL, "x", -16, 0, "door", "door_l_ext", "door_2m");
  wallsL = addTwoMeterOpening(wallsL, "z", -12, 6, "window", "win_l_north", "win_2m");
  tierL = { ...tierL, walls: wallsL };

  // Verify outer perimeter walls exist at x=-16, x=16, z=-12, z=12 and non-box garden stays un-enclosed
  assert.ok(tierL.walls[wallId("x", -16, -10)], "Expected west outer wall at x=-16");
  assert.ok(tierL.walls[wallId("x", 16, 8)], "Expected east outer wall at x=16, z=8");
  assert.ok(tierL.walls[wallId("z", -12, -14)], "Expected north outer wall at z=-12, x=-14");
  assert.ok(tierL.walls[wallId("z", 12, 10)], "Expected south roten outer wall at z=12, x=10");
  const filledL = fillEnclosedFloorCells(tierL.floorCells, tierL.walls, boundsL);
  assert.equal(filledL.size, 192 + 360 + 84);
  assert.equal(filledL.has(cellKey(-12, 9)), false, "Open exterior garden void must remain outside");

  const detL = detectRoomsAndMaterials(tierL);
  assert.equal(detL.rooms.length, 3);
  assert.equal(formatBuildRoomCountLabel(detL.rooms), "房間 (3)");

  // =========================================================================
  // 2. All 17 Furniture v2 Props x 4 Yaws (68 Sprites) & Catalog Tier Filtering
  // =========================================================================
  assert.equal(FURNITURE_V2_CATALOG.length, 31);
  assert.equal(BUILD_CATALOG.length, 31);

  const yaws = [0, 90, 180, 270];
  let verifiedSpriteCount = 0;
  for (const item of FURNITURE_V2_CATALOG) {
    assert.ok(SHORT_PROP_META[item.catalogId], `Missing SHORT_PROP_META entry for ${item.catalogId}`);
    const shortMeta = resolveShortPropMeta(item.catalogId);
    assert.ok(shortMeta.shortLabel.length > 0 && shortMeta.shortLabel.length <= 4);

    // Exact surface precedence check in buildModeCoreTypes
    const resolvedProv = resolvePropProvidedSurface(item.catalogId, item.labelZh);
    if (item.provideSurface) {
      assert.deepEqual(resolvedProv, item.provideSurface);
    } else {
      assert.equal(resolvedProv, null);
    }
    assert.deepEqual(resolvePropPlaceableSurfaces(item.catalogId, item.labelZh, item.isLamp, item.fw, item.fd), item.placeableSurfaces);

    for (const yaw of yaws) {
      const meta = resolveSpriteMeta(item.catalogId, yaw);
      assert.ok(meta, `Missing sprite metadata for ${item.catalogId} at yaw=${yaw}`);
      assert.ok(meta.urls.colorUrl && meta.urls.nhUrl && meta.urls.auxUrl, `Missing sprite URLs for ${meta.spriteKey}`);
      assert.ok(meta.proxyIndices.length > 0 && meta.proxyTriCount > 0, `Empty shadow proxy for ${meta.spriteKey}`);
      verifiedSpriteCount += 1;
    }
  }
  assert.equal(verifiedSpriteCount, 124);

  // Verify venueTiers filtering when !godModeBuild vs godModeBuild=true
  const catTierSNormal = filterCatalogForVenueTier(BUILD_CATALOG, "S", "all", false);
  const catTierMNormal = filterCatalogForVenueTier(BUILD_CATALOG, "M", "all", false);
  const catTierLNormal = filterCatalogForVenueTier(BUILD_CATALOG, "L", "all", false);
  const catTierSGod = filterCatalogForVenueTier(BUILD_CATALOG, "S", "all", true);
  assert.equal(catTierSNormal.length, 12);
  assert.equal(catTierMNormal.length, 23);
  assert.equal(catTierLNormal.length, 29);
  assert.equal(catTierSGod.length, 31);

  // =========================================================================
  // 3 & 4. Place All 17 Props Across Tier S / M / L + Test 5 Surfaces + 1.5m Doorway Guard
  // =========================================================================

  // Suite 4 first on Tier S before filling rooms: test 1.5m doorway circulation guard around door_s_12 (x=0, z in [-5, -3])
  assert.equal(DOORWAY_CLEARANCE_M, 1.5);
  // Placing v2_tea_bar_counter (sizeX=4m, sizeZ=2m at yaw=90 => sizeX=2m, sizeZ=4m -> x in [-2.0, 0.0]) at (-1.0, -4.0) intrudes into [-1.5, +1.5] x [-5, -3]
  assert.equal(violatesDoorwayClearance(tierS.walls, -1.0, -4.0, 2.0, 4.0, DOORWAY_CLEARANCE_M), true);
  assert.equal(canPlacePropAt(tierS, "v2_tea_bar_counter", 90, -1.0, -4.0), false);
  // Moving clear to wx = -3.5 (x in [-4.5, -2.5], strictly outside [-1.5, +1.5]) MUST succeed!
  assert.equal(violatesDoorwayClearance(tierS.walls, -3.5, -4.0, 2.0, 4.0, DOORWAY_CLEARANCE_M), false);
  assert.equal(canPlacePropAt(tierS, "v2_tea_bar_counter", 90, -3.5, -4.0), true);

  // Place Tier S floor fixtures (covering counter_top, bed_top, floor_rug, treatment_bed, shop_shelf, study_desk)
  tierS = placeFloorFixtureOrFail(tierS, "s_counter", "v2_tea_bar_counter", 0, -4.5, -6.0);
  tierS = placeFloorFixtureOrFail(tierS, "s_bed", "v2_loft_platform_sleep_bed", 0, 4.5, -5.0);
  tierS = placeFloorFixtureOrFail(tierS, "s_rug", "v2_woven_linen_floor_rug", 0, -4.5, 4.5);
  tierS = placeFloorFixtureOrFail(tierS, "s_treat", "v2_treatment_bed_hinoki", 0, 6.5, 2.5);
  tierS = placeFloorFixtureOrFail(tierS, "s_shelf", "v2_apothecary_shop_shelf", 0, 3.5, 6.8);
  tierS = placeFloorFixtureOrFail(tierS, "s_desk", "v2_ginza_study_desk", 180, 4.5, -1.5);

  // Place outer-coordinate Tier M fixtures strictly outside [-8, 8) (e.g. wx=-9.5, wz=-8.0 and wx=9.0, wz=7.5)
  tierM = placeFloorFixtureOrFail(tierM, "m_sofa", "f095_chesterfield_tufted_sofa_3seat", 90, -10.5, -5.0);
  tierM = placeFloorFixtureOrFail(tierM, "m_daybed", "f107_cashmere_throw_lounge_daybed", 0, 9.5, -8.5);
  tierM = placeFloorFixtureOrFail(tierM, "m_table", "v2_chabudai_low_tea_table", 0, 9.5, 7.5);

  // Place outer-coordinate Tier L fixtures strictly outside Tier M/S bounds (wx=-13.5, wz=-9.5 and wx=12.5, wz=9.0)
  tierL = placeFloorFixtureOrFail(tierL, "l_barrel", "f003_hinoki_cold_plunge_barrel", 0, -13.5, -9.5);
  tierL = placeFloorFixtureOrFail(tierL, "l_stone_bath", "v2_onsen_stone_bath", 270, 12.5, -9.0);
  tierL = placeFloorFixtureOrFail(tierL, "l_steam_bench", "f054_hinoki_cypress_steam_bench", 0, 12.5, 9.0);

  // Also place bath in Tier S Room 2 so Tier S alone exercises all 6 hotspot iconKinds + door_exit!
  tierS = placeFloorFixtureOrFail(tierS, "s_bath", "f003_hinoki_cold_plunge_barrel", 90, -3.5, 0.0);

  // Suite 3: Stack valid child props onto ALL 5 PlaceableSurfaceKinds!
  // (1) counter_top: v2_ceramic_aroma_diffuser -> v2_tea_bar_counter (-4.5, -6.0)
  const stackCounter = stackChildPropOrFail(
    tierS,
    "s_stack_diffuser",
    "v2_ceramic_aroma_diffuser",
    0,
    -5.2,
    -6.0,
    "counter_top"
  );
  tierS = stackCounter.nextState;
  assert.equal(stackCounter.resolution.hostPropId, "s_counter");
  assert.equal(stackCounter.resolution.floorY, 0.96);

  // Verify overlapping sibling at exact same spot (-5.2, -6.0) on s_counter is REJECTED
  const dupSibling = resolveSurfacePlacement(
    tierS,
    "v2_washi_andon_table_lamp",
    0,
    -5.2,
    -6.0,
    resolveSpriteMeta
  );
  assert.equal(dupSibling.valid, false, "Overlapping sibling on same host counter_top must be rejected");

  // Verify invalid surface combo (large bath on counter_top, or aroma diffuser on bed_top) is REJECTED
  const bathOnCounter = resolveSurfacePlacement(
    tierS,
    "v2_onsen_stone_bath",
    0,
    -4.5,
    -6.0,
    resolveSpriteMeta
  );
  assert.equal(bathOnCounter.valid, false, "Large stone bath must be rejected on counter_top");
  assert.equal(canPlacePropAt(tierS, "v2_onsen_stone_bath", 0, -4.5, -6.0), false);

  const diffuserOnBed = resolveSurfacePlacement(
    tierS,
    "v2_ceramic_aroma_diffuser",
    0,
    4.5,
    -5.0,
    resolveSpriteMeta
  );
  assert.equal(diffuserOnBed.valid, false, "Diffuser without bed_top permission must be rejected on bed_top");

  // (2) table_top: v2_washi_andon_table_lamp -> v2_chabudai_low_tea_table in Tier M (9.5, 7.5)
  const stackTable = stackChildPropOrFail(
    tierM,
    "m_stack_lamp",
    "v2_washi_andon_table_lamp",
    90,
    9.5,
    7.5,
    "table_top"
  );
  tierM = stackTable.nextState;
  assert.equal(stackTable.resolution.hostPropId, "m_table");
  assert.equal(stackTable.resolution.floorY, 0.52);
  // Confirm surface-stacked child also passes canPlacePropAt when validated with its own ignoreInstanceId
  assert.equal(canPlacePropAt(tierM, "v2_washi_andon_table_lamp", 90, 9.5, 7.5, "m_stack_lamp"), true);

  // (3) shelf_tier: v2_ikebana_moss_planter -> v2_apothecary_shop_shelf in Tier S (3.0, 6.5)
  const stackShelf = stackChildPropOrFail(
    tierS,
    "s_stack_moss",
    "v2_ikebana_moss_planter",
    180,
    3.5,
    6.8,
    "shelf_tier"
  );
  tierS = stackShelf.nextState;
  assert.equal(stackShelf.resolution.hostPropId, "s_shelf");
  assert.equal(stackShelf.resolution.floorY, 1.06);

  // (4) bed_top: v2_hinoki_towel_tray -> v2_loft_platform_sleep_bed in Tier S (4.5, -5.0)
  const stackBed = stackChildPropOrFail(
    tierS,
    "s_stack_tray",
    "v2_hinoki_towel_tray",
    270,
    4.5,
    -5.0,
    "bed_top"
  );
  tierS = stackBed.nextState;
  assert.equal(stackBed.resolution.hostPropId, "s_bed");
  assert.equal(stackBed.resolution.floorY, 0.58);

  // (5) floor_rug: f243_cantilevered_arc_floor_lamp -> v2_woven_linen_floor_rug in Tier S (-4.5, 4.5)
  // Verify BOTH canPlacePropAt co-occupancy AND resolveSurfacePlacement stacking on floor_rug!
  assert.equal(canPlacePropAt(tierS, "f243_cantilevered_arc_floor_lamp", 90, -4.5, 4.5), true);
  const stackRug = stackChildPropOrFail(
    tierS,
    "s_stack_arc_lamp",
    "f243_cantilevered_arc_floor_lamp",
    90,
    -4.5,
    4.5,
    "floor_rug"
  );
  tierS = stackRug.nextState;
  assert.equal(stackRug.resolution.hostPropId, "s_rug");
  assert.equal(stackRug.resolution.floorY, 0.035);

  // Confirm all 17 distinct catalogIds have been placed across tierS, tierM, and tierL!
  const placedIds = new Set(
    [...tierS.props, ...tierM.props, ...tierL.props].map((p) => p.catalogId)
  );
  assert.equal(
    placedIds.size,
    17,
    `Expected all 17 Furniture v2 catalogIds to be placed across venues, got ${placedIds.size}`
  );

  // =========================================================================
  // 5. lockedEssential, VenueNavGraph, Hotspots (6+1 kinds), Safe Spawn, & Salon Stars
  // =========================================================================
  const lockedS = propagateEssentialLocks(tierS, "spa_hq");
  const lockedL = propagateEssentialLocks(tierL, "canal_sento");

  for (const reqEssential of [
    "v2_treatment_bed_hinoki",
    "f003_hinoki_cold_plunge_barrel",
    "v2_onsen_stone_bath",
    "v2_apothecary_shop_shelf",
    "v2_ginza_study_desk",
  ]) {
    assert.equal(isPropLockedEssential(reqEssential), true);
  }
  assert.equal(isCatalogEssentialForVenue("ginza_boss_loft", "v2_loft_platform_sleep_bed"), true);
  assert.equal(isCatalogEssentialForVenue("canal_sento", "f054_hinoki_cypress_steam_bench"), true);

  assert.equal(lockedS.props.find((p) => p.instanceId === "s_treat")?.lockedEssential, true);
  assert.equal(lockedS.props.find((p) => p.instanceId === "s_shelf")?.lockedEssential, true);
  assert.equal(lockedS.props.find((p) => p.instanceId === "s_desk")?.lockedEssential, true);
  assert.equal(lockedS.props.find((p) => p.instanceId === "s_bath")?.lockedEssential, true);
  assert.ok(!lockedS.props.find((p) => p.instanceId === "s_rug")?.lockedEssential);
  assert.equal(lockedL.props.find((p) => p.instanceId === "l_barrel")?.lockedEssential, true);
  assert.equal(lockedL.props.find((p) => p.instanceId === "l_stone_bath")?.lockedEssential, true);
  assert.equal(lockedL.props.find((p) => p.instanceId === "l_steam_bench")?.lockedEssential, true);

  // VenueNavGraph across Tier S, M, L: connected rooms + bidirectional doorways + valid walkBox
  for (const [st, det, expectedRooms, expectedInteriorDoors] of [
    [lockedS, detS, 3, 2],
    [tierM, detM, 2, 1],
    [lockedL, detL, 3, 2],
  ]) {
    const nav = buildStateToVenueNav(st, det.rooms, det.cellToRoom, st.venueId);
    assert.equal(Object.keys(nav.rooms).length, expectedRooms);
    assert.equal(nav.doorways.length, expectedInteriorDoors * 2);
    for (const dw of nav.doorways) {
      assert.ok(dw.walkBox[0] < dw.walkBox[2] && dw.walkBox[1] < dw.walkBox[3], "Invalid doorway walkBox");
      const reverse = nav.doorways.find(
        (other) => other.fromZoneId === dw.toZoneId && other.toZoneId === dw.fromZoneId
      );
      assert.ok(reverse, `Missing bidirectional reverse doorway for ${dw.fromZoneId} -> ${dw.toZoneId}`);
    }
  }

  // Hotspots: verify all 6 furniture iconKinds + door_exit (7 total) with real registries
  const registries = loadRegistries();
  const initGame = createInitialGameState(registries, 20261201);
  const spaVenueDef = registries.venues.venues.find((v) => v.id === "spa_hq");
  assert.ok(spaVenueDef, "Expected spa_hq in registries.venues");
  const baseHotspots = resolveVenueFurnitureHotspots(
    { ...initGame, location: { ...initGame.location, venueId: "spa_hq", zoneId: "spa_hq_main" } },
    spaVenueDef,
    spaVenueDef.zones[0],
    { props: [] },
    registries
  );
  const gameHotspots = buildStateToGameHotspots(lockedS, baseHotspots, 24.0, 1.25, "spa_hq");
  const hotspotKinds = new Set(gameHotspots.map((h) => h.iconKind));
  const requiredKinds = [
    "treatment_bed",
    "bath",
    "tea_bar",
    "shop_shelf",
    "study_desk",
    "sleep_bed",
    "door_exit",
  ];
  for (const rk of requiredKinds) {
    assert.equal(hotspotKinds.has(rk), true, `Missing hotspot iconKind '${rk}' in buildStateToGameHotspots output`);
  }
  for (const h of gameHotspots) {
    assert.ok(Number.isFinite(h.uv[0]) && Number.isFinite(h.uv[1]), `Invalid UV on hotspot ${h.id}`);
  }
  assert.equal(
    gameHotspots.find((h) => h.iconKind === "treatment_bed")?.lockedEssential,
    true
  );

  // Safe Spawn XZ: verify walkable floor cell center clear of all solid blocksWalk prop boxes across S, M, L
  for (const [st, det, pref] of [
    [lockedS, detS, [-4.5, -6.0]], // Intentionally pass counter center to force safe relocation!
    [tierM, detM, [-10.5, -5.0]],  // Intentionally pass outer Tier M sofa center!
    [lockedL, detL, [-13.5, -9.5]], // Intentionally pass outer Tier L plunge barrel center!
  ]) {
    const [sx, sz] = resolveSafeLoftSpawnXZ(st, pref);
    assert.equal(
      st.floorCells.has(cellKey(Math.floor(sx), Math.floor(sz))),
      true,
      `Spawn (${sx}, ${sz}) in ${st.venueId} must sit on a valid floor cell`
    );
    const gameProps = buildStateToGamePlacedProps(st, det.cellToRoom, 24.0, 1.25, st.venueId);
    for (const gp of gameProps) {
      if (!gp.blocksWalk) continue;
      const [bx0, bz0, bx1, bz1] = gp.worldBoxXZ;
      const inside = sx >= bx0 && sx <= bx1 && sz >= bz0 && sz <= bz1;
      assert.equal(
        inside,
        false,
        `Spawn (${sx}, ${sz}) collided with solid prop ${gp.instanceId} (${gp.catalogId})`
      );
    }
  }

  // Salon Star Status progression (1★ -> 5★)
  const starBase = computeSalonStarStatus({ unlockedRoomUpgrades: [] }, { props: [] });
  assert.equal(starBase.starRating, 1);
  assert.equal(starBase.starScore, 0);

  const combinedProps = [...lockedS.props, ...tierM.props, ...lockedL.props];
  const starWithDecor = computeSalonStarStatus(
    { unlockedRoomUpgrades: [] },
    { props: combinedProps }
  );
  assert.equal(starWithDecor.decorScore, 40);
  assert.equal(starWithDecor.starRating, 2);

  const starTier3 = computeSalonStarStatus(
    { unlockedRoomUpgrades: ["room_vip_hinoki"] },
    { props: combinedProps }
  );
  assert.equal(starTier3.starRating, 3);

  const starTier4 = computeSalonStarStatus(
    { unlockedRoomUpgrades: ["room_vip_hinoki", "fixture_aroma"] },
    { props: combinedProps }
  );
  assert.equal(starTier4.starRating, 4);

  const starTier5 = computeSalonStarStatus(
    { unlockedRoomUpgrades: ["room_vip_hinoki", "room_stone_bath", "fixture_aroma"] },
    { props: combinedProps }
  );
  assert.equal(starTier5.starRating, 5);
  assert.ok(starTier5.starScore >= 90);

  // Verify createStarterBuildState & the 3 live v2_salon_s / v2_lounge_m / v2_sento_l presets
  const starterState = buildTypes.createStarterBuildState();
  for (const sp of starterState.props) {
    assert.equal(canPlacePropAt(starterState, sp.catalogId, sp.yawDeg, sp.wx, sp.wz, sp.instanceId), true);
  }
  for (const pid of ["v2_salon_s", "v2_lounge_m", "v2_sento_l", "v2_pool_club_l", "v2_gym_m"]) {
    const pst = loftPresets.createHomeLoftPresetState(pid);
    const pdet = detectRoomsAndMaterials(pst);
    assert.ok(pdet.rooms.length >= 2, `Preset ${pid} expected >= 2 rooms`);
    const parch = buildArchitectureGeometry(pst, pdet.cellToRoom, coreTypes.DEFAULT_BUILD_SHADING);
    assert.ok(parch.visibleVertCount > 100, `Preset ${pid} expected valid 3D mesh`);
    for (const p of pst.props) {
      if (p.hostPropId) {
        const sres = resolveSurfacePlacement(pst, p.catalogId, p.yawDeg, p.wx, p.wz, resolveSpriteMeta, p.instanceId);
        assert.equal(sres.valid, true, `Preset ${pid} stacked prop '${p.instanceId}' failed surface placement`);
        assert.equal(sres.hostPropId, p.hostPropId, `Preset ${pid} stacked prop '${p.instanceId}' host mismatch`);
      } else {
        assert.equal(
          canPlacePropAt(pst, p.catalogId, p.yawDeg, p.wx, p.wz, p.instanceId),
          true,
          `Preset ${pid} floor prop '${p.instanceId}' (${p.catalogId}) failed canPlacePropAt`
        );
      }
    }
  }


  // Verify multi-archetype expansion: roppongi_pool_club (v2_pool_club_l) & shibuya_gym (v2_gym_m)
  const poolState = gameBridge.propagateEssentialLocks(
    loftPresets.createHomeLoftPresetState("v2_pool_club_l"),
    "roppongi_pool_club"
  );
  const poolDet = detectRoomsAndMaterials(poolState);
  assert.equal(poolDet.rooms.length, 4, "v2_pool_club_l must have 4 rooms");
  assert.ok(poolState.floorCells.size < 32 * 24, "v2_pool_club_l must be non-box (setback sky-terrace)");
  const poolNav = gameBridge.buildStateToVenueNav(poolState, poolDet.rooms, poolDet.cellToRoom, "roppongi_pool_club");
  assert.equal(Object.keys(poolNav.rooms).length, 4);
  assert.ok(poolNav.doorways.length >= 6, "v2_pool_club_l must have >= 6 bidirectional doorway edges connecting all 4 zones");
  for (const dw of poolNav.doorways) {
    assert.ok(dw.fromZoneId && dw.toZoneId, "v2_pool_club_l doorway must have fromZoneId and toZoneId");
    assert.ok(poolNav.doorways.some((rev) => rev.fromZoneId === dw.toZoneId && rev.toZoneId === dw.fromZoneId), "v2_pool_club_l doorway must be bidirectional");
  }
  const poolWaterAreaM2 = poolState.props
    .filter((p) => p.catalogId === "pool_infinity_lap_xl" || p.catalogId === "pool_hydro_spa_basin")
    .reduce((acc, p) => {
      const m = resolveSpriteMeta(p.catalogId, p.yawDeg);
      return acc + (m ? m.sizeX_m * m.sizeZ_m : 0);
    }, 0);
  assert.ok(poolWaterAreaM2 >= 96, `roppongi_pool_club water ratio expected >= 96 m2, got ${poolWaterAreaM2}`);
  const lapSpec = v2Contract.resolvePropInteractionSpec("pool_infinity_lap_xl");
  const spaSpec = v2Contract.resolvePropInteractionSpec("pool_hydro_spa_basin");
  assert.equal(lapSpec.poseKind, "sit_soak");
  assert.equal(lapSpec.anchorOffsetsXZ.length, 6);
  assert.equal(spaSpec.anchorOffsetsXZ.length, 4);
  const poolHotspots = gameBridge.buildStateToGameHotspots(poolState, [], 24.0, 1.25, "roppongi_pool_club");
  assert.ok(poolHotspots.some((h) => h.iconKind === "bath" && h.zoneId === "pool_deck"));
  assert.ok(poolHotspots.some((h) => h.iconKind === "tea_bar" && h.zoneId === "pool_deck"));
  const poolDeckRoom = poolDet.rooms.find((r) => buildTypes.roomContainsImmovableProp(poolState, r));
  assert.ok(poolDeckRoom, "Expected room containing immovable pool fixture");
  const blockedPoolDemo = buildTypes.demolishWholeRoom(poolState, poolDeckRoom, false);
  assert.equal(blockedPoolDemo.floorCells.size, poolState.floorCells.size, "demolishWholeRoom must block immovable room");
  const godPoolDemo = buildTypes.demolishWholeRoom(poolState, poolDeckRoom, true);
  assert.ok(godPoolDemo.floorCells.size < poolState.floorCells.size, "godModeBuild must allow demolishWholeRoom");

  const gymState = gameBridge.propagateEssentialLocks(
    loftPresets.createHomeLoftPresetState("v2_gym_m"),
    "shibuya_gym"
  );
  const gymDet = detectRoomsAndMaterials(gymState);
  assert.equal(gymDet.rooms.length, 3, "v2_gym_m must have 3 rooms");
  assert.ok(gymState.floorCells.size < 24 * 20, "v2_gym_m must be non-box (entry setback)");
  const gymNav = gameBridge.buildStateToVenueNav(gymState, gymDet.rooms, gymDet.cellToRoom, "shibuya_gym");
  assert.equal(Object.keys(gymNav.rooms).length, 3);
  assert.ok(gymNav.doorways.length >= 2, "v2_gym_m must have >= 2 doorways connecting all 3 zones");
  const gymRack = gymState.props.find((p) => p.catalogId === "gym_olympic_power_rack");
  assert.equal(gymRack?.immovable, true, "gym_olympic_power_rack must be immovable");
  const gymWeightsRoom = gymDet.rooms.find((r) => buildTypes.roomContainsImmovableProp(gymState, r));
  assert.ok(gymWeightsRoom, "Expected room containing immovable gym rig");
  const blockedGymDemo = buildTypes.demolishWholeRoom(gymState, gymWeightsRoom, false);
  assert.equal(blockedGymDemo.floorCells.size, gymState.floorCells.size, "demolishWholeRoom must block immovable gym room");

  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  return {
    status: "PASS",
    suite: "smoke_build_venue",
    elapsedMs,
    tiersVerified: {
      S: { venueId: "spa_hq", span: "16x16m", rooms: detS.rooms.length, roomLabel: formatBuildRoomCountLabel(detS.rooms), cells: filledS.size },
      M: { venueId: "ginza_lounge", span: "24x20m", rooms: detM.rooms.length, roomLabel: formatBuildRoomCountLabel(detM.rooms), cells: filledM.size },
      L: { venueId: "canal_sento", span: "32x24m", rooms: detL.rooms.length, roomLabel: formatBuildRoomCountLabel(detL.rooms), cells: filledL.size },
    },
    furnitureV2: {
      catalogCount: FURNITURE_V2_CATALOG.length,
      spritesVerified: verifiedSpriteCount,
      distinctPropsPlaced: placedIds.size,
      tierFilteredCounts: {
        S: catTierSNormal.length,
        M: catTierMNormal.length,
        L: catTierLNormal.length,
        godModeAll: catTierSGod.length,
      },
    },
    surfacesStacked: ["counter_top", "table_top", "shelf_tier", "bed_top", "floor_rug"],
    doorwayClearanceM: DOORWAY_CLEARANCE_M,
    hotspotKindsVerified: Array.from(hotspotKinds).sort(),
    starProgression: [
      starBase.starRating,
      starWithDecor.starRating,
      starTier3.starRating,
      starTier4.starRating,
      starTier5.starRating,
    ],
  };
}

const isSelfTest = process.argv.includes("--self-test") || process.argv.length <= 2;
if (isSelfTest) {
  const summary = runSmokeBuildVenue();
  console.log(JSON.stringify(summary, null, 2));
}
