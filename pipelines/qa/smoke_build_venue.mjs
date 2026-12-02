#!/usr/bin/env node
/**
 * Comprehensive Headless Venue Building & Furniture v2 Smoke Test.
 *
 * Usage:
 *   node pipelines/qa/smoke_build_venue.mjs --self-test
 *
 * Verifies deterministically (zero browser/Playwright required):
 * 1. 3-Tier venue construction from scratch: Tier S (16x16m), Tier M (24x20m), Tier L (32x24m non-box).
 * 2. All 25 Furniture v2 props x 4 yaws = 100 sprite triads in BUILD_MODE_MANIFEST with exact orthoUnits
 *    (14.4 for xl_architectural, 6.4 for large, 4.8 for small), sizePx (768/640/480), shadow proxies, & tier filtering.
 * 3. All 5 placeableSurfaces stacking (counter_top, table_top, shelf_tier, bed_top, floor_rug) + sibling/invalid rejection.
 * 4. 1.5m doorway circulation guard (violatesDoorwayClearance & canPlacePropAt).
 * 5. Pilot Venue #3B `v2_sento_l` (`canal_sento`): 4 connected navigable rooms, 108 m² >= 80 m² water-basin footprint,
 *    100% prop/surface placement validity, multi-anchor `bath` hotspots + `shop_shelf` + `door_exit`.
 * 6. `immovable: true` enforcement: `propagateEssentialLocks` stamps `immovable: true` & `lockedEssential: true`,
 *    and `demolishWholeRoom` / `removeFloorCellGuarded` refuse to erase floor cells beneath `sento_grand_hinoki_bath_xl`
 *    when `!godModeBuild`.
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
const generatedAssets = await importRepo("src/ui/build/generatedBuildModeAssets.ts");
const buildTypes = await importRepo("src/ui/build/buildModeTypes.ts");
const meshGen = await importRepo("src/ui/build/buildMeshGenerator.ts");
const gameBridge = await importRepo("src/ui/build/buildGameBridge.ts");
const loftPresets = await importRepo("src/ui/build/homeLoftPresets.ts");
const coreEngine = await importRepo("src/core/engine.ts");
const hotspotsMod = await importRepo("src/ui/scene/roomFurnitureHotspots.ts");

const {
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
  isPropImmovable,
  isPropLockedEssential,
  violatesDoorwayClearance,
} = v2Contract;

const { BUILD_MODE_MANIFEST } = generatedAssets;

const {
  BUILD_CATALOG,
  SHORT_PROP_META,
  canPlacePropAt,
  collectImmovableFootprintCellKeys,
  commitCarvedRoomRect,
  demolishWholeRoom,
  detectRoomsAndMaterials,
  ensureCellRoomIds,
  fillEnclosedFloorCells,
  filterCatalogForVenueTier,
  formatBuildRoomCountLabel,
  isPlacedPropImmovable,
  matchesFurnitureGroup,
  removeFloorCellGuarded,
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

function countReachableNavZones(navGraph, startZoneId) {
  const visited = new Set([startZoneId]);
  const queue = [startZoneId];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const dw of navGraph.doorways) {
      if (dw.fromZoneId === cur && !visited.has(dw.toZoneId)) {
        visited.add(dw.toZoneId);
        queue.push(dw.toZoneId);
      }
    }
  }
  return visited;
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
  tierS = commitCarvedRoomRect(tierS, [-8, -8, 0, 8]).nextState;
  tierS = commitCarvedRoomRect(tierS, [0, -8, 8, 0]).nextState;
  tierS = commitCarvedRoomRect(tierS, [0, 0, 8, 8]).nextState;

  const filledS = fillEnclosedFloorCells(tierS.floorCells, tierS.walls, boundsHq);
  assert.equal(filledS.size, 256);

  let wallsS = addTwoMeterOpening(tierS.walls, "x", 0, -5, "door", "door_s_12", "door_2m");
  wallsS = addTwoMeterOpening(wallsS, "x", 0, 3, "door", "door_s_13", "door_2m");
  wallsS = addTwoMeterOpening(wallsS, "x", -8, -1, "door", "door_s_ext", "door_2m");
  wallsS = addTwoMeterOpening(wallsS, "z", -8, -5, "window", "win_s_north", "win_2m");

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
  tierL = commitCarvedRoomRect(tierL, [-16, -12, -4, 4]).nextState;
  tierL = commitCarvedRoomRect(tierL, [-4, -12, 16, 6]).nextState;
  tierL = commitCarvedRoomRect(tierL, [2, 6, 16, 12]).nextState;

  let wallsL = addTwoMeterOpening(tierL.walls, "x", -4, -3, "door", "door_l_12", "door_2m");
  wallsL = addTwoMeterOpening(wallsL, "z", 6, 7, "door", "door_l_23", "door_2m");
  wallsL = addTwoMeterOpening(wallsL, "x", -16, 0, "door", "door_l_ext", "door_2m");
  wallsL = addTwoMeterOpening(wallsL, "z", -12, 6, "window", "win_l_north", "win_2m");
  tierL = { ...tierL, walls: wallsL };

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
  // 2. All 25 Furniture v2 Props x 4 Yaws = 100 Sprites & Ortho/Proxy/Tier Checks
  // =========================================================================
  assert.equal(FURNITURE_V2_CATALOG.length, 25);
  assert.equal(BUILD_CATALOG.length, 25);
  assert.equal(Object.keys(BUILD_MODE_MANIFEST.sprites).length, 100);

  const yaws = [0, 90, 180, 270];
  let verifiedSpriteCount = 0;
  for (const item of FURNITURE_V2_CATALOG) {
    assert.ok(SHORT_PROP_META[item.catalogId], `Missing SHORT_PROP_META entry for ${item.catalogId}`);
    const shortMeta = resolveShortPropMeta(item.catalogId);
    assert.ok(shortMeta.shortLabel.length > 0 && shortMeta.shortLabel.length <= 4);

    if (item.immovable) {
      assert.equal(item.lockedEssential, true, `Immovable item ${item.catalogId} must set lockedEssential=true`);
    }

    // Verify functional group matching covers every item in at least 1 non-'all' tab
    const nonAllGroups = ["bedding", "seating", "surface", "light_scent", "bath", "botanical"];
    assert.equal(
      nonAllGroups.some((g) => matchesFurnitureGroup(item, g)),
      true,
      `Expected ${item.catalogId} to match at least one furniture group tab`
    );

    const resolvedProv = resolvePropProvidedSurface(item.catalogId, item.labelZh);
    if (item.provideSurface) {
      assert.deepEqual(resolvedProv, item.provideSurface);
    } else {
      assert.equal(resolvedProv, null);
    }
    assert.deepEqual(resolvePropPlaceableSurfaces(item.catalogId, item.labelZh, item.isLamp, item.fw, item.fd), item.placeableSurfaces);

    const expectedOrtho =
      item.tierClass === "xl_architectural" ? 14.4 : item.tierClass === "large" ? 6.4 : 4.8;
    const expectedSizePx =
      item.tierClass === "xl_architectural" ? 768 : item.tierClass === "large" ? 640 : 480;
    const maxProxyTris = item.tierClass === "xl_architectural" ? 380 : 340;

    for (const yaw of yaws) {
      const meta = resolveSpriteMeta(item.catalogId, yaw);
      assert.ok(meta, `Missing sprite metadata for ${item.catalogId} at yaw=${yaw}`);
      assert.ok(BUILD_MODE_MANIFEST.sprites[meta.spriteKey], `Missing ${meta.spriteKey} in BUILD_MODE_MANIFEST.sprites`);
      assert.equal(meta.orthoUnits, expectedOrtho, `Unexpected orthoUnits on ${meta.spriteKey}`);
      assert.equal(meta.sizePx, expectedSizePx, `Unexpected sizePx on ${meta.spriteKey}`);
      assert.ok(
        meta.urls.colorUrl.endsWith("?v=2") && meta.urls.nhUrl.endsWith("?v=2") && meta.urls.auxUrl.endsWith("?v=2"),
        `Expected ?v=2 URL suffix on ${meta.spriteKey}`
      );
      assert.ok(
        meta.proxyIndices.length === meta.proxyTriCount * 3 && meta.proxyTriCount > 0 && meta.proxyTriCount <= maxProxyTris,
        `Invalid shadow proxy on ${meta.spriteKey} (tris=${meta.proxyTriCount}, max=${maxProxyTris})`
      );
      verifiedSpriteCount += 1;
    }
  }
  assert.equal(verifiedSpriteCount, 100);

  // Verify venueTiers filtering across all 25 items
  const catTierSNormal = filterCatalogForVenueTier(BUILD_CATALOG, "S", "all", false);
  const catTierMNormal = filterCatalogForVenueTier(BUILD_CATALOG, "M", "all", false);
  const catTierLNormal = filterCatalogForVenueTier(BUILD_CATALOG, "L", "all", false);
  const catTierSGod = filterCatalogForVenueTier(BUILD_CATALOG, "S", "all", true);
  assert.equal(catTierSNormal.length, 14);
  assert.equal(catTierMNormal.length, 22);
  assert.equal(catTierLNormal.length, 23);
  assert.equal(catTierSGod.length, 25);

  // =========================================================================
  // 3 & 4. Place Props Across Tier S / M / L + Test 5 Surfaces + 1.5m Doorway Guard
  // =========================================================================
  assert.equal(DOORWAY_CLEARANCE_M, 1.5);
  assert.equal(violatesDoorwayClearance(tierS.walls, -1.0, -4.0, 2.0, 4.0, DOORWAY_CLEARANCE_M), true);
  assert.equal(canPlacePropAt(tierS, "v2_tea_bar_counter", 90, -1.0, -4.0), false);
  assert.equal(violatesDoorwayClearance(tierS.walls, -3.5, -4.0, 2.0, 4.0, DOORWAY_CLEARANCE_M), false);
  assert.equal(canPlacePropAt(tierS, "v2_tea_bar_counter", 90, -3.5, -4.0), true);

  tierS = placeFloorFixtureOrFail(tierS, "s_counter", "v2_tea_bar_counter", 0, -4.5, -6.0);
  tierS = placeFloorFixtureOrFail(tierS, "s_bed", "v2_loft_platform_sleep_bed", 0, 4.5, -5.0);
  tierS = placeFloorFixtureOrFail(tierS, "s_rug", "v2_woven_linen_floor_rug", 0, -4.5, 4.5);
  tierS = placeFloorFixtureOrFail(tierS, "s_treat", "v2_treatment_bed_hinoki", 0, 6.5, 2.5);
  tierS = placeFloorFixtureOrFail(tierS, "s_shelf", "v2_apothecary_shop_shelf", 0, 3.5, 6.8);
  tierS = placeFloorFixtureOrFail(tierS, "s_desk", "v2_ginza_study_desk", 180, 4.5, -1.5);

  tierM = placeFloorFixtureOrFail(tierM, "m_sofa", "f095_chesterfield_tufted_sofa_3seat", 90, -10.5, -5.0);
  tierM = placeFloorFixtureOrFail(tierM, "m_daybed", "f107_cashmere_throw_lounge_daybed", 0, 9.5, -8.5);
  tierM = placeFloorFixtureOrFail(tierM, "m_table", "v2_chabudai_low_tea_table", 0, 9.5, 7.5);

  tierL = placeFloorFixtureOrFail(tierL, "l_barrel", "f003_hinoki_cold_plunge_barrel", 0, -13.5, -9.5);
  tierL = placeFloorFixtureOrFail(tierL, "l_stone_bath", "v2_onsen_stone_bath", 270, 12.5, -9.0);
  tierL = placeFloorFixtureOrFail(tierL, "l_steam_bench", "f054_hinoki_cypress_steam_bench", 0, 12.5, 9.0);

  tierS = placeFloorFixtureOrFail(tierS, "s_bath", "f003_hinoki_cold_plunge_barrel", 90, -3.5, 0.0);

  // Suite 3: Stack valid child props onto ALL 5 PlaceableSurfaceKinds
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

  const dupSibling = resolveSurfacePlacement(
    tierS,
    "v2_washi_andon_table_lamp",
    0,
    -5.2,
    -6.0,
    resolveSpriteMeta
  );
  assert.equal(dupSibling.valid, false, "Overlapping sibling on same host counter_top must be rejected");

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
  assert.equal(canPlacePropAt(tierM, "v2_washi_andon_table_lamp", 90, 9.5, 7.5, "m_stack_lamp"), true);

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

  // =========================================================================
  // 5. Pilot Venue #3B (`v2_sento_l` / `canal_sento`) & `immovable: true` Guards
  // =========================================================================
  const rawSentoPreset = loftPresets.createHomeLoftPresetState("v2_sento_l");
  assert.equal(rawSentoPreset.venueId, "canal_sento");
  assert.equal(rawSentoPreset.gridTier, "L");

  // Verify non-box layout: SW corner [-16..-6] x [6..12] remains open unbuilt exterior setback
  const filledSento = fillEnclosedFloorCells(rawSentoPreset.floorCells, rawSentoPreset.walls, boundsL);
  assert.equal(filledSento.size, 708);
  assert.equal(filledSento.has(cellKey(-12, 9)), false, "SW setback [-16..-6]x[6..12] must remain unbuilt");

  const detSento = detectRoomsAndMaterials(rawSentoPreset);
  assert.equal(detSento.rooms.length, 4, "v2_sento_l must detect 4 architectural zones");
  assert.equal(formatBuildRoomCountLabel(detSento.rooms), "房間 (4)");
  assert.equal(detSento.rooms.every((r) => r.hasDoorAccess), true, "All 4 zones in v2_sento_l must have door access");

  // Verify VenueNavGraph doorways connect all 4 zones
  const sentoNav = buildStateToVenueNav(rawSentoPreset, detSento.rooms, detSento.cellToRoom, "canal_sento");
  assert.equal(Object.keys(sentoNav.rooms).length, 4);
  assert.equal(sentoNav.doorways.length, 6, "Expected 3 bidirectional interior double-doors (6 directed edges)");
  const reachableSentoZones = countReachableNavZones(sentoNav, "canal_sento");
  assert.equal(reachableSentoZones.size, 4, "VenueNavGraph doorways must reach all 4 zones of canal_sento");

  // Verify combined water-basin footprint = 60 + 32 + 16 = 108 m² >= 80 m²
  const waterPoolIds = new Set([
    "sento_grand_hinoki_bath_xl",
    "sento_roten_canal_rock_bath",
    "sento_mizuburo_cold_plunge",
  ]);
  let totalWaterBasinAreaM2 = 0;
  for (const p of rawSentoPreset.props) {
    if (!waterPoolIds.has(p.catalogId)) continue;
    const v2 = FURNITURE_V2_BY_ID.get(p.catalogId);
    assert.ok(v2, `Expected V2 entry for ${p.catalogId}`);
    totalWaterBasinAreaM2 += v2.footprintM.sizeX * v2.footprintM.sizeZ;
  }
  assert.equal(totalWaterBasinAreaM2, 108, `Expected 108 m² total water-basin footprint, got ${totalWaterBasinAreaM2}`);
  assert.ok(totalWaterBasinAreaM2 >= 80);

  // Confirm all 25 distinct catalogIds are placed across tierS, tierM, tierL, and v2_sento_l
  const placedIds = new Set(
    [...tierS.props, ...tierM.props, ...tierL.props, ...rawSentoPreset.props].map((p) => p.catalogId)
  );
  assert.equal(
    placedIds.size,
    25,
    `Expected all 25 Furniture v2 catalogIds to be placed across venues, got ${placedIds.size}`
  );

  // Verify immovable contract & propagateEssentialLocks stamping
  for (const immId of [
    "sento_grand_hinoki_bath_xl",
    "sento_roten_canal_rock_bath",
    "sento_mizuburo_cold_plunge",
    "sento_cedar_tiered_sauna_bench",
  ]) {
    assert.equal(isPropImmovable(immId), true, `Expected ${immId} to be immovable`);
    assert.equal(isPropLockedEssential(immId), true, `Expected ${immId} to be lockedEssential`);
  }
  assert.equal(isPropImmovable("sento_washing_station_row"), false);
  assert.equal(isPropImmovable("sento_bandai_milk_counter"), false);

  // Strip immovable/lockedEssential flags and verify propagateEssentialLocks stamps them back
  const strippedSento = {
    ...rawSentoPreset,
    props: rawSentoPreset.props.map((p) => ({
      ...p,
      immovable: undefined,
      lockedEssential: undefined,
    })),
  };
  const restampedSento = propagateEssentialLocks(strippedSento, "canal_sento");
  const grandBathProp = restampedSento.props.find((p) => p.catalogId === "sento_grand_hinoki_bath_xl");
  assert.ok(grandBathProp, "Expected sento_grand_hinoki_bath_xl in v2_sento_l");
  assert.equal(grandBathProp.immovable, true);
  assert.equal(grandBathProp.lockedEssential, true);
  assert.equal(isPlacedPropImmovable(grandBathProp), true);

  const bandaiProp = restampedSento.props.find((p) => p.catalogId === "sento_bandai_milk_counter");
  assert.ok(bandaiProp);
  assert.equal(bandaiProp.lockedEssential, true);
  assert.equal(Boolean(bandaiProp.immovable), false);

  // Verify demolishWholeRoom & removeFloorCellGuarded refuse to erase floor cells beneath sento_grand_hinoki_bath_xl when !godModeBuild
  const mainBathRoom = detSento.rooms.find((r) => r.cellKeys.has(cellKey(2, -2)));
  assert.ok(mainBathRoom, "Expected Zone 2 main bath room containing (2, -2)");
  const grandBathFootprintCells = collectImmovableFootprintCellKeys({
    ...restampedSento,
    props: [grandBathProp],
  });
  assert.ok(grandBathFootprintCells.size >= 50, "Expected XL 10x6m pool footprint to cover >= 50 cells");

  const afterBlockedRoomDemolish = demolishWholeRoom(restampedSento, mainBathRoom, false);
  for (const ck of grandBathFootprintCells) {
    assert.equal(
      afterBlockedRoomDemolish.floorCells.has(ck),
      true,
      `demolishWholeRoom (!godModeBuild) must NOT erase floor cell ${ck} beneath sento_grand_hinoki_bath_xl`
    );
  }
  const afterBlockedCellRemove = removeFloorCellGuarded(restampedSento, cellKey(2, -2), false);
  assert.equal(afterBlockedCellRemove.floorCells.has(cellKey(2, -2)), true);

  // Verify godModeBuild=true explicitly overrides the structural demolish guard
  const afterGodModeDemolish = demolishWholeRoom(restampedSento, mainBathRoom, true);
  assert.equal(afterGodModeDemolish.floorCells.has(cellKey(2, -2)), false);

  // =========================================================================
  // 6. Hotspots (spa_hq 6+1 kinds & canal_sento multi-anchor bath + shop_shelf + door_exit), Safe Spawn & Stars
  // =========================================================================
  const lockedS = propagateEssentialLocks(tierS, "spa_hq");
  const lockedL = propagateEssentialLocks(tierL, "canal_sento");

  for (const reqEssential of [
    "v2_treatment_bed_hinoki",
    "f003_hinoki_cold_plunge_barrel",
    "v2_onsen_stone_bath",
    "v2_apothecary_shop_shelf",
    "v2_ginza_study_desk",
    "sento_grand_hinoki_bath_xl",
    "sento_roten_canal_rock_bath",
    "sento_mizuburo_cold_plunge",
    "sento_cedar_tiered_sauna_bench",
    "sento_bandai_milk_counter",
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

  // VenueNavGraph across Tier S, M, L
  for (const [st, det, expectedRooms, expectedInteriorDoors] of [
    [lockedS, detS, 3, 2],
    [tierM, detM, 2, 1],
    [lockedL, detL, 3, 2],
    [restampedSento, detSento, 4, 3],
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

  const registries = loadRegistries();
  const initGame = createInitialGameState(registries, 20261201);

  // spa_hq 6+1 hotspot iconKinds check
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
  for (const rk of ["treatment_bed", "bath", "tea_bar", "shop_shelf", "study_desk", "sleep_bed", "door_exit"]) {
    assert.equal(hotspotKinds.has(rk), true, `Missing hotspot iconKind '${rk}' in spa_hq buildStateToGameHotspots`);
  }

  // canal_sento multi-anchor bath + shop_shelf + door_exit hotspots check
  const sentoVenueDef = registries.venues.venues.find((v) => v.id === "canal_sento");
  assert.ok(sentoVenueDef, "Expected canal_sento in registries.venues");
  const sentoBaseHotspots = resolveVenueFurnitureHotspots(
    { ...initGame, location: { ...initGame.location, venueId: "canal_sento", zoneId: "canal_sento_bath" } },
    sentoVenueDef,
    sentoVenueDef.zones[0],
    { props: [] },
    registries
  );
  const sentoHotspots = buildStateToGameHotspots(restampedSento, sentoBaseHotspots, 24.0, 1.25, "canal_sento");
  const sentoBathHotspots = sentoHotspots.filter((h) => h.iconKind === "bath");
  // 6 anchors (sento_grand_hinoki_bath_xl) + 4 anchors (sento_roten_canal_rock_bath) + 1 (sento_mizuburo_cold_plunge) = 11
  assert.equal(sentoBathHotspots.length, 11, `Expected 11 multi-anchor bath hotspots in v2_sento_l, got ${sentoBathHotspots.length}`);
  assert.equal(sentoHotspots.some((h) => h.iconKind === "shop_shelf"), true, "Expected shop_shelf hotspot in v2_sento_l");
  assert.equal(sentoHotspots.some((h) => h.iconKind === "door_exit"), true, "Expected door_exit hotspot in v2_sento_l");
  for (const h of sentoHotspots) {
    assert.ok(Number.isFinite(h.uv[0]) && Number.isFinite(h.uv[1]), `Invalid UV on sento hotspot ${h.id}`);
  }

  // Safe Spawn XZ across S, M, L, and v2_sento_l (even when preferredXZ sits dead-center inside XL 10x6m pool!)
  for (const [st, det, pref] of [
    [lockedS, detS, [-4.5, -6.0]],
    [tierM, detM, [-10.5, -5.0]],
    [lockedL, detL, [-13.5, -9.5]],
    [restampedSento, detSento, [2.0, -2.0]],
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

  // Verify createStarterBuildState & all 3 v2_salon_s / v2_lounge_m / v2_sento_l presets
  const starterState = buildTypes.createStarterBuildState();
  for (const sp of starterState.props) {
    assert.equal(canPlacePropAt(starterState, sp.catalogId, sp.yawDeg, sp.wx, sp.wz, sp.instanceId), true);
  }
  for (const pid of ["v2_salon_s", "v2_lounge_m", "v2_sento_l"]) {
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

  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  return {
    status: "PASS",
    suite: "smoke_build_venue",
    elapsedMs,
    tiersVerified: {
      S: { venueId: "spa_hq", span: "16x16m", rooms: detS.rooms.length, roomLabel: formatBuildRoomCountLabel(detS.rooms), cells: filledS.size },
      M: { venueId: "ginza_lounge", span: "24x20m", rooms: detM.rooms.length, roomLabel: formatBuildRoomCountLabel(detM.rooms), cells: filledM.size },
      L: { venueId: "canal_sento", span: "32x24m", rooms: detSento.rooms.length, roomLabel: formatBuildRoomCountLabel(detSento.rooms), cells: filledSento.size, waterBasinM2: totalWaterBasinAreaM2 },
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
    canalSentoPilot: {
      rooms: detSento.rooms.length,
      reachableZones: reachableSentoZones.size,
      waterBasinAreaM2: totalWaterBasinAreaM2,
      multiAnchorBathHotspots: sentoBathHotspots.length,
      immovableDemolishBlocked: true,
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
