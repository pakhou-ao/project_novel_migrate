import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadWorkspaceConfig } from "../lib/config.mjs";
import { writeReceipt } from "../lib/receipt.mjs";

const cfg = loadWorkspaceConfig();
const coreUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/index.ts")).href;
const saveUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/saveManager.ts")).href;
const vnUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/vnEngine.ts")).href;
const furnitureUrl = pathToFileURL(path.join(cfg.rootDir, "src/ui/scene/roomFurnitureHotspots.ts")).href;

const { createInitialGameState, dispatchGameAction, decomposeWorldMinutes } = await import(coreUrl);
const { serializeSaveEnvelope, deserializeSaveEnvelope } = await import(saveUrl);
const { startVnScript, advanceVnLine, chooseVnOption, rollVnDiceCheck, getCurrentVnNode } =
  await import(vnUrl);
const { resolveVenueFurnitureHotspots } = await import(furnitureUrl);

function loadAllRegistries() {
  const regDir = cfg.resolvedPaths.registry;
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(regDir, name), "utf8"));
  return {
    appearance: readJson("appearance.json"),
    tags: readJson("tags.json"),
    characters: readJson("characters.json"),
    venues: readJson("venues.json"),
    gameplay: readJson("gameplay-config.json"),
    mapLayout: readJson("map-layout.json"),
    vnScripts: readJson("vn-scripts.json"),
  };
}

function runSelfDebug() {
  const bundle = loadAllRegistries();
  const registries = {
    appearance: bundle.appearance,
    tags: bundle.tags,
    characters: bundle.characters,
    venues: bundle.venues,
    gameplay: bundle.gameplay,
  };

  // 1. Validate Map Layout Registry Integrity (`Z01..Z10` + all 54 venues + L2 crop bounds)
  assert.equal(bundle.mapLayout.districts.length, 10, "Expected 10 city districts");
  assert.equal(
    Object.keys(bundle.mapLayout.venues).length,
    registries.venues.venues.length,
    "Map layout must cover all 54 venues"
  );
  for (const dist of bundle.mapLayout.districts) {
    assert(dist.svgPathD.length > 20, `District ${dist.id} missing svgPathD`);
    assert.equal(dist.l2RectPct.length, 4, `District ${dist.id} missing l2RectPct`);
    const [rx, ry, rw, rh] = dist.l2RectPct;
    assert(
      Number.isFinite(rx) &&
        Number.isFinite(ry) &&
        rw > 5 &&
        rh > 5 &&
        rx >= -30 &&
        ry >= -30 &&
        rx + rw <= 140 &&
        ry + rh <= 140,
      `Invalid l2RectPct for ${dist.id}`
    );
    assert(typeof dist.focusZoomRel === "number" && dist.focusZoomRel >= 1.5, `Invalid focusZoomRel for ${dist.id}`);
    for (const vid of dist.venueIds) {
      assert(bundle.mapLayout.venues[vid], `Missing venue anchor for ${vid}`);
    }
  }

  // 2. Validate Spoiler-Free VN Scripts Registry
  const t1Ids = new Set(
    registries.characters.npcs.filter((n) => n.npcType === "romanceable").map((n) => n.id.toLowerCase())
  );
  const vnRawStr = JSON.stringify(bundle.vnScripts).toLowerCase();
  for (const forbidden of t1Ids) {
    assert(!vnRawStr.includes(forbidden), `VN script leaked Type-1 ID: ${forbidden}`);
  }

  // 3. Playable Phase-1 Loop: Init -> VN Opening Settle -> Room Upgrade -> Cross-District Unlock & Daily Shop
  let state = createInitialGameState(registries, 20261129);
  assert.equal(state.openingPhase, "bedroom_only");

  // Run opening VN script through choice -> dispatch SETTLE_LOFT_AND_INSPECT_HQ
  let vn = startVnScript("vn_opening_loft_awake", bundle.vnScripts, { npcId: null });
  vn = advanceVnLine(vn, bundle.vnScripts);
  assert.equal(getCurrentVnNode(vn, bundle.vnScripts)?.kind, "choice");
  const openChoiceRes = chooseVnOption(vn, 0, state, registries, bundle.vnScripts);
  assert.ok(openChoiceRes.dispatchedAction, "Opening choice must emit SETTLE_LOFT_AND_INSPECT_HQ");
  let actionRes = dispatchGameAction(openChoiceRes.nextGameState, openChoiceRes.dispatchedAction, registries);
  assert.equal(actionRes.ok, true, "Opening settle should succeed");
  state = actionRes.state;
  assert.equal(state.openingPhase, "hq_inspected");

  // Unlock basic massage room + hinoki bath + sensory suite so all interactive session tiers work
  for (const upg of ["room_basic_massage", "room_hinoki_bath", "room_sensory_suite"]) {
    // Seed enough test cash if needed
    state.economy.cash = Math.max(state.economy.cash, 1000000);
    const upgRes = dispatchGameAction(state, { type: "PURCHASE_ROOM_UPGRADE", upgradeId: upg }, registries);
    assert.equal(upgRes.ok, true, `Upgrade ${upg} failed: ${upgRes.reason}`);
    state = upgRes.state;
  }
  assert.equal(state.openingPhase, "salon_open");

  // Buy bergamot oil & velvet cuff from city shops (daily stock check)
  const buyOil = dispatchGameAction(state, { type: "BUY_ITEM", itemId: "prep_bergamot_oil" }, registries);
  assert.equal(buyOil.ok, true, "Buying prep_bergamot_oil failed");
  state = buyOil.state;
  const buyCuff = dispatchGameAction(state, { type: "BUY_ITEM", itemId: "impl_velvet_cuff" }, registries);
  assert.equal(buyCuff.ok, true, "Buying impl_velvet_cuff failed");
  state = buyCuff.state;
  assert.equal(state.inventory.prep_bergamot_oil, 1);

  // 4. Playable Phase-2 Loop: VN D8 Dice Check & Micro-Slider Shift
  const firstNpcId = Object.keys(state.npcs)[0];
  const shiftsBefore = state.metrics.totalSliderMicroShifts;
  let overlapVn = startVnScript("vn_lobby_overlap_crossing", bundle.vnScripts, {
    npcId: firstNpcId,
    npcDisplayName: "晴",
    slotKey: "ph_slot_1",
  });
  overlapVn = advanceVnLine(overlapVn, bundle.vnScripts);
  assert.equal(getCurrentVnNode(overlapVn, bundle.vnScripts)?.kind, "dice_check");
  const diceRes = rollVnDiceCheck(overlapVn, state, registries, bundle.vnScripts, 42);
  assert.ok(diceRes.result.dice.length >= 1, "D8 dice check must roll at least 1 die");
  state = diceRes.nextGameState;
  assert.ok(
    state.metrics.totalSliderMicroShifts > shiftsBefore,
    "VN dice outcome must record pervasive micro-shifts"
  );

  // 5. Playable Phase-3 Loop: Schedule Appointment -> Wait to Window -> Interactive Body-CG Session Actions
  const t1Npc = Object.values(state.npcs).find((n) => n.npcType === "romanceable");
  assert.ok(t1Npc, "Type-1 NPC missing in registry");
  let booked = false;
  let lastBookReason = "";
  for (let offsetMin = 60; offsetMin <= 72 * 60; offsetMin += 30) {
    const candidateStart = state.worldMinutes + offsetMin;
    const propRes = dispatchGameAction(
      state,
      {
        type: "PROPOSE_APPOINTMENT",
        npcId: t1Npc.npcId,
        startWorldMin: candidateStart,
        familyId: "massage_therapy",
      },
      registries
    );
    if (propRes.ok) {
      state = propRes.state;
      booked = true;
      break;
    }
    lastBookReason = propRes.reason ?? "";
  }
  assert.equal(booked, true, `PROPOSE_APPOINTMENT failed across 72h scan: ${lastBookReason}`);

  const appt = state.appointments[state.appointments.length - 1];
  // Move to spa_hq and align clock directly to arrival window
  const moveHq = dispatchGameAction(state, { type: "MOVE_VENUE", targetVenueId: "spa_hq" }, registries);
  if (moveHq.ok) state = moveHq.state;
  state.location = { venueId: "spa_hq", zoneId: "spa_hq_main" };
  state.worldMinutes = appt.startWorldMin;
  state.clock = decomposeWorldMinutes(state.worldMinutes, state.seed, registries.gameplay.calendarAndTime);

  const startSess = dispatchGameAction(
    state,
    { type: "START_APPOINTMENT_SESSION", appointmentId: appt.appointmentId, prepItemIds: ["prep_bergamot_oil"] },
    registries
  );
  assert.equal(startSess.ok, true, `START_APPOINTMENT_SESSION failed: ${startSess.reason}`);
  state = startSess.state;
  assert.ok(state.activeSession, "ActiveSession must initialize");

  // Play body-zone actions through completion: relax defense first (`back_waist`, `neck_shoulder`, `ear_nape`), then intimate hand_edging / oiled_slow_hand
  const seq = [
    { actionId: "warm_oil_back" },
    { actionId: "neck_acupressure" },
    { actionId: "ear_caress" },
    { actionId: "hand_edging", implementItemId: "impl_velvet_cuff" },
    { actionId: "oiled_slow_hand" },
    { actionId: "glute_knead" },
    { actionId: "inner_thigh_oil" },
    { actionId: "close_measure" },
  ];
  for (let i = 0; i < seq.length && state.activeSession; i++) {
    const playRes = dispatchGameAction(
      state,
      { type: "PLAY_SESSION_ACTION", actionId: seq[i].actionId, implementItemId: seq[i].implementItemId },
      registries
    );
    assert.equal(playRes.ok, true, `PLAY_SESSION_ACTION '${seq[i].actionId}' failed: ${playRes.reason}`);
    state = playRes.state;
  }
  assert.equal(state.activeSession, null, "Session should conclude after maxTurns");
  assert.equal(state.metrics.bookedSessionsCompleted, 1, "Completed session counter should increment");

  // 6b. Validate Diegetic Room Furniture Hotspots Coverage across all 54 venues
  const stubBundle = {
    tableUv: [0.51, 0.49],
    bedUv: [0.54, 0.45],
  };
  for (const vDef of registries.venues.venues) {
    const zDef = vDef.zones[0];
    const hotspots = resolveVenueFurnitureHotspots(
      { ...state, location: { venueId: vDef.id, zoneId: zDef.id } },
      vDef,
      zDef,
      stubBundle,
      registries
    );
    assert(hotspots.length >= 2, `Venue ${vDef.id} should resolve at least 2 furniture hotspots`);
    for (const hs of hotspots) {
      assert(hs.uv[0] > 0 && hs.uv[0] < 1 && hs.uv[1] > 0 && hs.uv[1] < 1, `Invalid UV on ${hs.id}`);
      assert(hs.actions.length >= 1, `Hotspot ${hs.id} has no actions`);
      for (const act of hs.actions) {
        assert(act.label.length <= 4, `Rule 4 violated on ${hs.id}.${act.id}: '${act.label}'`);
      }
    }
  }

  // 6. Save / Load Serialization Round-Trip Check
  const saveJson = serializeSaveEnvelope(state, "2026-11-29T23:00:00.000Z");
  const restored = deserializeSaveEnvelope(saveJson);
  assert.ok(restored, "Save envelope must deserialize");
  assert.equal(restored.summary.dateKey, state.clock.dateKey);
  assert.equal(restored.state.metrics.bookedSessionsCompleted, 1);

  const receiptDir = path.join(cfg.resolvedPaths.logs, "qa_engine");
  writeReceipt({
    outDir: receiptDir,
    jobId: "qa-engine-self-test",
    toolId: "qa-engine",
    entryPath: path.resolve(cfg.rootDir, "tools/qa/debug_playable_engine.mjs"),
    inputs: [
      path.join(cfg.resolvedPaths.registry, "map-layout.json"),
      path.join(cfg.resolvedPaths.registry, "vn-scripts.json"),
      path.join(cfg.resolvedPaths.registry, "gameplay-config.json"),
    ],
    outputs: [],
    metrics: {
      districtsValidated: bundle.mapLayout.districts.length,
      venuesMapped: Object.keys(bundle.mapLayout.venues).length,
      diceRolled: diceRes.result.dice,
      bookedSessionsCompleted: restored.state.metrics.bookedSessionsCompleted,
      cashAfterSession: restored.state.economy.cash,
    },
  });

  console.log(
    "[qa-engine --self-test] PASS",
    JSON.stringify({
      districts: bundle.mapLayout.districts.length,
      venues: Object.keys(bundle.mapLayout.venues).length,
      diceOutcome: diceRes.result.outcome,
      sessionsCompleted: state.metrics.bookedSessionsCompleted,
      totalSliderMicroShifts: state.metrics.totalSliderMicroShifts,
      cash: state.economy.cash,
    })
  );
}

runSelfDebug();
