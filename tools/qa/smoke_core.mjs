import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadWorkspaceConfig } from "../lib/config.mjs";
import { writeReceipt } from "../lib/receipt.mjs";

const cfg = loadWorkspaceConfig();
const coreModuleUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/index.ts")).href;
const {
  createInitialGameState,
  dispatchGameAction,
  isNpcAvailableForWindow,
  decomposeWorldMinutes,
} = await import(coreModuleUrl);

function loadRegistryBundle() {
  const regDir = cfg.resolvedPaths.registry;
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(regDir, name), "utf8"));
  return {
    appearance: readJson("appearance.json"),
    tags: readJson("tags.json"),
    characters: readJson("characters.json"),
    venues: readJson("venues.json"),
    gameplay: readJson("gameplay-config.json"),
  };
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags[a.slice(2)] = argv[++i];
      } else {
        flags[a.slice(2)] = true;
      }
    }
  }
  return flags;
}

function buildAnonymizedNpcMap(registries) {
  const map = new Map();
  let t1 = 1;
  let t2 = 1;
  for (const n of registries.characters.npcs) {
    if (n.npcType === "romanceable") {
      map.set(n.id, `T1_${String(t1++).padStart(2, "0")}`);
    } else if (n.npcType === "supporting") {
      map.set(n.id, `T2_${String(t2++).padStart(2, "0")}`);
    }
  }
  return map;
}

function step(state, action, registries) {
  return dispatchGameAction(state, action, registries);
}

function runMultiDayPlaythrough(days, seed, registries, runAssertions = false) {
  let state = createInitialGameState(registries, seed);
  const anonMap = buildAnonymizedNpcMap(registries);
  const traceRows = [];

  let verifiedRoomSwitch0Min = false;
  let verifiedSameDistrict15Min = false;
  let verifiedCrossDistrictTransit = false;
  let verifiedTrainCurfewAndTaxi = false;
  let verifiedVenueClosingHours = false;
  let verifiedShowerAndHygiene = false;
  let verifiedExhaustionNonLethal = false;
  let verifiedAppointmentGuard = false;
  let verifiedLateNight23Booking = false;
  let verifiedPrematureBoundaryAbort = false;

  const calCfg = registries.gameplay.calendarAndTime;

  // Invariant 1: Real Calendar Start (Apr 01 Mon 08:00, no AP fields)
  if (runAssertions) {
    assert.equal(state.worldMinutes, 480);
    assert.equal(state.clock.dateKey, "Apr 01");
    assert.equal(state.clock.weekdayShort, "Mon");
    assert.equal(state.clock.timeHHMM, "08:00");
    assert.equal(state.clock.skyIcon, "sun");
    assert.equal(state.openingPhase, "bedroom_only");
    assert.equal("ap" in state, false);
    assert.equal(step(state, { type: "MOVE_VENUE", targetVenueId: "spa_hq" }, registries).ok, false);
  }

  // Settle loft bedroom + inspect HQ (+30m -> 08:30)
  let r = step(state, { type: "SETTLE_LOFT_AND_INSPECT_HQ" }, registries);
  assert.equal(r.ok, true);
  state = r.state;

  // Invariant 2: Same-building room switch = 0 minutes (`T05`)
  const minBeforeZone = state.worldMinutes;
  r = step(state, { type: "MOVE_ZONE", targetZoneId: "ginza_boss_loft__sleep_bath_pier" }, registries);
  assert.equal(r.ok, true);
  state = r.state;
  if (state.worldMinutes === minBeforeZone) verifiedRoomSwitch0Min = true;

  // Same-district walk to spa_hq (`15m`: 08:30 -> 08:45)
  const minBeforeWalk = state.worldMinutes;
  r = step(state, { type: "MOVE_VENUE", targetVenueId: "spa_hq" }, registries);
  assert.equal(r.ok, true);
  state = r.state;
  if (state.worldMinutes - minBeforeWalk === 15) verifiedSameDistrict15Min = true;

  // Unlock basic massage treatment room
  r = step(state, { type: "PURCHASE_ROOM_UPGRADE", upgradeId: "room_basic_massage" }, registries);
  assert.equal(r.ok, true);
  state = r.state;

  // Test Venue Opening Hours (`T13`): ginza_lounge is closed at 08:45 (`social_night`: 18:00-03:00)
  const closedTry = step(state, { type: "MOVE_VENUE", targetVenueId: "ginza_lounge" }, registries);
  if (!closedTry.ok && closedTry.reason?.includes("closed")) {
    verifiedVenueClosingHours = true;
  }

  // Test Cross-District Transit (`Z06` -> `Z04` shibuya_gym after 10:00 open)
  state = step(state, { type: "PRACTICE_TECHNIQUE" }, registries).state; // 08:45 -> 09:45
  const minBeforeTrain = state.worldMinutes;
  const crossTry = step(state, { type: "MOVE_VENUE", targetVenueId: "shibuya_gym" }, registries);
  if (crossTry.ok) {
    state = crossTry.state;
    if (state.worldMinutes - minBeforeTrain >= 30) verifiedCrossDistrictTransit = true;
  }

  // Return to spa_hq for rest of Day 1
  const backHq = step(state, { type: "MOVE_VENUE", targetVenueId: "spa_hq" }, registries);
  if (backHq.ok) state = backHq.state;

  // Invariant 6: Schedule back-to-back sessions on Apr 02 (Day 2) so Appt1 departing lingers in spa_hq_lobby while Appt2 arrives (`T09`)
  const t1Npcs = Object.values(state.npcs).filter((n) => n.npcType === "romanceable");
  const t2Npcs = Object.values(state.npcs).filter((n) => n.npcType === "supporting");

  // Schedule 10:00-11:00 (Type 2) followed immediately by 11:00-12:30 (Type 1) on Apr 02 (worldMinutes = 1440 + 600 = 2040)
  const day2_1000 = 1440 + 10 * 60;
  const day2_1100 = 1440 + 11 * 60;
  const firstT2 = t2Npcs[0];
  const firstT1 = t1Npcs.find((n) => isNpcAvailableForWindow(n.npcId, day2_1100, 90, state.seed, state.appointments, registries.characters, registries.venues, registries.gameplay, decomposeWorldMinutes)) ?? t1Npcs[0];
  if (firstT2) {
    const p1 = step(state, { type: "PROPOSE_APPOINTMENT", npcId: firstT2.npcId, startWorldMin: day2_1000, familyId: "massage_therapy" }, registries);
    if (p1.ok) state = p1.state;
  }
  if (firstT1) {
    const p2 = step(state, { type: "PROPOSE_APPOINTMENT", npcId: firstT1.npcId, startWorldMin: day2_1100, familyId: "massage_therapy" }, registries);
    if (p2.ok) state = p2.state;
  }

  // Also test 24h salon booking at 23:00 on Apr 04 (`T11`)
  const day4_2300 = 3 * 1440 + 23 * 60;
  const nightT1 = t1Npcs[2];
  if (nightT1) {
    const pn = step(state, { type: "PROPOSE_APPOINTMENT", npcId: nightT1.npcId, startWorldMin: day4_2300, familyId: "massage_therapy" }, registries);
    if (pn.ok) {
      state = pn.state;
      verifiedLateNight23Booking = true;
    }
  }

  const basicActions = registries.gameplay.sessionMechanics.actions.filter(
    (a) => a.familyId === "massage_therapy" && a.tier === "basic"
  );
  const intimateActions = registries.gameplay.sessionMechanics.actions.filter(
    (a) => a.familyId === "massage_therapy" && a.tier === "intimate"
  );

  let testedCurfewYet = false;
  let testedExhaustionYet = false;
  let testedGuardYet = false;

  let guardIter = 0;
  while (state.clock.dayNumber <= days && guardIter < days * 32) {
    guardIter++;

    if (state.needs.pendingExhaustionPopup) {
      verifiedExhaustionNonLethal = true;
      state = step(state, { type: "DISMISS_EXHAUSTION_POPUP" }, registries).state;
    }

    // Invariant 3 & 5: On Apr 04 early morning (`00:00..03:45`), test 00:00-05:00 curfew + taxi + 04:30 exhaustion passout (`T06`, `T07`)
    if (state.clock.dayNumber === 4 && !testedCurfewYet && state.clock.hour >= 0 && state.clock.hour < 4) {
      const curV = registries.venues.venues.find((v) => v.id === state.location.venueId);
      const crossTarget = registries.venues.venues.find(
        (v) =>
          v.districtId !== curV?.districtId &&
          state.unlockedVenues.includes(v.id) &&
          (v.category === "outdoor" || v.category === "underground")
      );
      if (crossTarget) {
        const curfewTrain = step(state, { type: "MOVE_VENUE", targetVenueId: crossTarget.id, useTaxi: false }, registries);
        assert.equal(curfewTrain.ok, false);
        if (state.economy.cash >= calCfg.transitAndTaxi.taxiNightFare) {
          const taxiRes = step(state, { type: "MOVE_VENUE", targetVenueId: crossTarget.id, useTaxi: true }, registries);
          if (taxiRes.ok) {
            state = taxiRes.state;
            verifiedTrainCurfewAndTaxi = true;
          }
        }
      }
      testedCurfewYet = true;
      // Wait past 04:30 to verify non-lethal exhaustion pass-out when energy drops <= 25
      state.needs.energy = 18;
      while (state.clock.hour < 5) {
        const w = step(state, { type: "WAIT_MINUTES", minutes: 30 }, registries);
        if (!w.ok) break;
        state = w.state;
      }
      if (state.needs.pendingExhaustionPopup) {
        verifiedExhaustionNonLethal = true;
        state = step(state, { type: "DISMISS_EXHAUSTION_POPUP" }, registries).state;
      }
      testedExhaustionYet = true;
      // Return to loft and catch up sleep + shower
      if (state.location.venueId !== "ginza_boss_loft") {
        const homeRes = step(state, { type: "MOVE_VENUE", targetVenueId: "ginza_boss_loft" }, registries);
        if (homeRes.ok) state = homeRes.state;
      }
      if (state.location.venueId === "ginza_boss_loft") {
        state = step(state, { type: "SLEEP_AT_VENUE", lodgingType: "free_home" }, registries).state;
        continue;
      }
    }

    // Handle unread phone booking inbox (`T14`) without interrupting active flow
    const pendingMsgs = state.phoneInbox.filter((m) => m.kind === "booking_request" && m.status === "pending");
    for (const msg of pendingMsgs) {
      const acc = step(state, { type: "ACCEPT_PHONE_BOOKING", messageId: msg.messageId }, registries);
      if (acc.ok) {
        state = acc.state;
        traceRows.push({
          date: state.clock.dateKey,
          time: state.clock.timeHHMM,
          event: "PHONE_BOOKING_ACCEPTED",
          clientAnon: anonMap.get(msg.npcId) ?? "ANON",
        });
      } else {
        state = step(state, { type: "DECLINE_PHONE_BOOKING", messageId: msg.messageId }, registries).state;
      }
    }

    // Check due or imminent scheduled appointments
    const nextAppt = state.appointments
      .filter((a) => a.status === "scheduled" && a.endWorldMin > state.worldMinutes)
      .sort((a, b) => a.startWorldMin - b.startWorldMin)[0];

    if (nextAppt && nextAppt.startWorldMin <= state.worldMinutes + 15) {
      // Test Appointment Guard (`T10`) once when away or before session
      if (!testedGuardYet && state.location.venueId !== "spa_hq") {
        const gRes = step(state, { type: "WAIT_MINUTES", minutes: 45 }, registries);
        if (!gRes.ok && gRes.guardCode === "APPOINTMENT_WAITING_GUARD") {
          verifiedAppointmentGuard = true;
          testedGuardYet = true;
        }
      }

      if (state.location.venueId !== "spa_hq" || state.worldMinutes < nextAppt.startWorldMin) {
        const ret = step(
          state,
          { type: "RETURN_TO_SALON_FOR_APPOINTMENT", appointmentId: nextAppt.appointmentId },
          registries
        );
        if (ret.ok) state = ret.state;
      }

      const startRes = step(
        state,
        { type: "START_APPOINTMENT_SESSION", appointmentId: nextAppt.appointmentId },
        registries
      );
      if (startRes.ok) {
        state = startRes.state;
        if (state.activeSession?.npcType === "supporting") {
          state = step(state, { type: "FINISH_VIGNETTE_SESSION", tipChoice: "attentive" }, registries).state;
        } else {
          // Verify premature intimate rejection once (`S10`)
          if (!verifiedPrematureBoundaryAbort && intimateActions.length > 0 && state.activeSession?.defense > 0) {
            const ab = step(
              state,
              { type: "PLAY_SESSION_ACTION", actionId: intimateActions[0].id },
              registries
            );
            if (ab.ok) {
              state = ab.state;
              verifiedPrematureBoundaryAbort = state.eventLog.some(
                (e) => e.code === "SESSION_ABORTED_BOUNDARY_VIOLATION"
              );
            }
          }
          while (state.activeSession && !state.activeSession.finished) {
            const ses = state.activeSession;
            let chosen = basicActions[ses.turn % basicActions.length];
            if (ses.defense === 0 && intimateActions.length > 0 && ses.turn >= 4) {
              const safeInt = intimateActions.find((a) => !a.tags.includes("posterior") && !a.tags.includes("penetration"));
              if (safeInt && ses.arousal + 2 < ses.enduranceCap) chosen = safeInt;
            }
            const tr = step(state, { type: "PLAY_SESSION_ACTION", actionId: chosen.id }, registries);
            assert.equal(tr.ok, true);
            state = tr.state;
          }
        }
        traceRows.push({
          date: state.clock.dateKey,
          time: state.clock.timeHHMM,
          event: "SESSION_COMPLETED",
          clientAnon: anonMap.get(nextAppt.npcId) ?? "ANON",
          cash: state.economy.cash,
          hygiene: state.needs.hygiene,
        });
        continue;
      }
    }

    // Hygiene maintenance (`T08`): Shower at loft/spa_hq if hygiene drops below 65
    if (state.needs.hygiene < 65 && (state.location.venueId === "ginza_boss_loft" || state.location.venueId === "spa_hq")) {
      const sh = step(state, { type: "SHOWER_AT_LOFT" }, registries);
      if (sh.ok) {
        state = sh.state;
        if (state.needs.hygiene === 100) verifiedShowerAndHygiene = true;
        continue;
      }
    }

    // Eat meal when satiety < 45
    if (state.needs.satiety < 45 && state.economy.cash >= calCfg.hospitalityCosts.hqMeal) {
      const eat = step(state, { type: "EAT_MEAL", mealType: "hqMeal" }, registries);
      if (eat.ok) {
        state = eat.state;
        continue;
      }
    }

    // Social roam in open starter district venues during daytime if safe before next booking
    const safeMinutesLeft = nextAppt ? nextAppt.startWorldMin - state.worldMinutes : 999;
    if (safeMinutesLeft >= 90 && state.clock.hour >= 10 && state.clock.hour <= 20) {
      const z06Npc = Object.entries(state.npcPresence).find(([, p]) => p.venueId === "roastery_cafe" || p.venueId === "ginza_salon_bar");
      if (z06Npc) {
        const [targetNpcId, pres] = z06Npc;
        const mv = step(state, { type: "MOVE_VENUE", targetVenueId: pres.venueId }, registries);
        if (mv.ok) {
          state = mv.state;
          const ch = step(
            state,
            { type: "CHAT_WITH_NPC", npcId: targetNpcId, depth: "quick", tone: "warm" },
            registries
          );
          if (ch.ok) {
            state = ch.state;
            continue;
          }
        }
      }
    }

    // Proactively book appointments when schedule has few upcoming slots
    const upcomingSched = state.appointments.filter((a) => a.status === "scheduled" && a.startWorldMin > state.worldMinutes);
    if (upcomingSched.length < 2 && state.clock.hour >= 9 && state.clock.hour <= 19) {
      const targetNpc = t1Npcs[(state.clock.dayNumber + upcomingSched.length) % t1Npcs.length];
      const baseStart = (state.clock.elapsedDays + 1) * 1440 + 19 * 60;
      const pr = step(
        state,
        { type: "PROPOSE_APPOINTMENT", npcId: targetNpc.npcId, startWorldMin: baseStart, familyId: "massage_therapy" },
        registries
      );
      if (pr.ok) state = pr.state;
    }

    // Debt partial payment every 10 days if cash reserve > 80k
    if (state.clock.dayNumber % 10 === 0 && state.economy.cash > 80000) {
      const pay = step(state, { type: "PAY_DEBT", amount: 50000 }, registries);
      if (pay.ok) state = pay.state;
    }

    // Sleep cleanly at night (skip night 3 once to verify curfew + exhaustion)
    const skipSleepTonight = state.clock.dayNumber === 3 && !testedExhaustionYet;
    if (!skipSleepTonight && (state.clock.hour >= 22 || state.clock.hour < 5 || state.needs.energy < 28)) {
      if (state.location.venueId !== "ginza_boss_loft") {
        const goHome = step(state, { type: "MOVE_VENUE", targetVenueId: "ginza_boss_loft", useTaxi: state.clock.hour < 5 }, registries);
        if (goHome.ok) state = goHome.state;
      }
      if (state.location.venueId === "ginza_boss_loft") {
        const slp = step(state, { type: "SLEEP_AT_VENUE", lodgingType: "free_home" }, registries);
        if (slp.ok) {
          state = slp.state;
          continue;
        }
      }
    }

    // Otherwise jump neatly toward next appointment or unwind 60m
    if (nextAppt && nextAppt.startWorldMin - state.worldMinutes > 60 && state.location.venueId === "spa_hq") {
      const pr = step(state, { type: "PRACTICE_TECHNIQUE" }, registries);
      if (pr.ok) {
        state = pr.state;
        continue;
      }
    }

    const waitStep = step(state, { type: "WAIT_MINUTES", minutes: 60 }, registries);
    if (waitStep.ok) {
      state = waitStep.state;
    } else if (waitStep.guardCode === "APPOINTMENT_WAITING_GUARD" && waitStep.appointmentId) {
      verifiedAppointmentGuard = true;
      testedGuardYet = true;
      state = step(
        state,
        { type: "RETURN_TO_SALON_FOR_APPOINTMENT", appointmentId: waitStep.appointmentId },
        registries
      ).state;
    } else {
      state = step(state, { type: "WAIT_MINUTES", minutes: 15 }, registries).state;
    }
  }

  if (runAssertions) {
    assert(verifiedRoomSwitch0Min, "Expected 0-minute same-building zone switch");
    assert(verifiedSameDistrict15Min, "Expected 15-minute same-district walk");
    assert(verifiedCrossDistrictTransit, "Expected real cross-district transit duration");
    assert(verifiedTrainCurfewAndTaxi, "Expected 00:00-05:00 train curfew rejection + taxi success");
    assert(verifiedVenueClosingHours, "Expected venue opening hours enforcement");
    assert(verifiedShowerAndHygiene, "Expected hygiene restoration via shower");
    assert(verifiedExhaustionNonLethal, "Expected non-lethal 04:30 exhaustion recovery popup");
    assert(verifiedAppointmentGuard, "Expected Appointment Waiting Guard trigger");
    assert(verifiedLateNight23Booking, "Expected 24h salon booking at 23:00");
    assert(verifiedPrematureBoundaryAbort, "Expected premature boundary violation abort");
    assert.equal(Object.keys(state.npcPresence).length, 29, "All 29 named NPCs must appear in npcPresence");
    assert(state.metrics.entranceCrossingsTriggered >= 1, "Expected reverse-time spa_hq_lobby entrance crossing trigger");
    assert(state.metrics.bookedSessionsCompleted >= 5, `Expected >=5 sessions, got ${state.metrics.bookedSessionsCompleted}`);
    assert(state.metrics.totalSliderMicroShifts >= 40, `Expected >=40 hidden slider micro-shifts, got ${state.metrics.totalSliderMicroShifts}`);
    assert(state.economy.assessmentsCompleted >= 1, "Expected Apr 30 real calendar Month-End debt assessment");
    assert(state.economy.remainingDebt > 10_000_000, "180+ day debt principal must remain > ¥10M after 35 days");
  }

  const finalHash = createHash("sha256").update(JSON.stringify(state)).digest("hex");
  return { state, traceRows, finalHash };
}

function main() {
  const flags = parseFlags(process.argv.slice(2));
  const registries = loadRegistryBundle();

  if (flags["self-test"]) {
    const t0 = performance.now();
    const runA = runMultiDayPlaythrough(35, 20261129, registries, true);
    const runB = runMultiDayPlaythrough(35, 20261129, registries, false);
    assert.equal(runA.finalHash, runB.finalHash, "Deterministic replay SHA-256 mismatch!");
    const elapsedMs = Math.round(performance.now() - t0);

    const summary = {
      endDate: `${runA.state.clock.dateKey} (${runA.state.clock.weekdayShort}) ${runA.state.clock.timeHHMM}`,
      elapsedMs,
      deterministicHash: runA.finalHash.slice(0, 16),
      cash: runA.state.economy.cash,
      remainingDebt: runA.state.economy.remainingDebt,
      assessmentsCompleted: runA.state.economy.assessmentsCompleted,
      bookedSessionsCompleted: runA.state.metrics.bookedSessionsCompleted,
      entranceCrossingsTriggered: runA.state.metrics.entranceCrossingsTriggered,
      appointmentGuardsTriggered: runA.state.metrics.appointmentGuardsTriggered,
      totalSliderMicroShifts: runA.state.metrics.totalSliderMicroShifts,
      unreadPhoneCount: runA.state.unreadPhoneCount,
      needsSnapshot: {
        energy: runA.state.needs.energy,
        satiety: runA.state.needs.satiety,
        hygiene: runA.state.needs.hygiene,
        tension: runA.state.needs.tension,
      },
    };
    console.log(`[qa-smoke --self-test] PASS`, JSON.stringify(summary));
    return;
  }

  const days = Math.max(1, Number.parseInt(String(flags.days ?? "35"), 10));
  const seed = Number.parseInt(String(flags.seed ?? "20261129"), 10);
  const res = runMultiDayPlaythrough(days, seed, registries, false);

  const outDir = path.join(cfg.resolvedPaths.logs, "qa_smoke");
  fs.mkdirSync(outDir, { recursive: true });
  const summaryPath = path.join(outDir, "smoke_summary.json");
  const tracePath = path.join(outDir, "smoke_trace.ndjson");

  const summaryDoc = {
    seed,
    daysSimulated: days,
    finalClock: res.state.clock,
    deterministicHash: res.finalHash,
    openingPhase: res.state.openingPhase,
    economy: res.state.economy,
    needs: res.state.needs,
    metrics: res.state.metrics,
    completedQuests: res.state.completedQuests,
  };
  fs.writeFileSync(summaryPath, JSON.stringify(summaryDoc, null, 2) + "\n", "utf8");
  fs.writeFileSync(
    tracePath,
    res.traceRows.map((row) => JSON.stringify(row)).join("\n") + (res.traceRows.length ? "\n" : ""),
    "utf8"
  );

  writeReceipt({
    outDir,
    jobId: `qa-smoke-15m-d${days}-s${seed}`,
    toolId: "qa-smoke",
    entryPath: path.resolve(cfg.rootDir, "tools/qa/smoke_core.mjs"),
    inputs: [
      path.join(cfg.resolvedPaths.registry, "gameplay-config.json"),
      path.join(cfg.resolvedPaths.registry, "venues.json"),
      path.join(cfg.resolvedPaths.registry, "characters.json"),
    ],
    outputs: [summaryPath, tracePath],
    metrics: {
      days,
      seed,
      endDateKey: res.state.clock.dateKey,
      bookedSessionsCompleted: res.state.metrics.bookedSessionsCompleted,
      entranceCrossingsTriggered: res.state.metrics.entranceCrossingsTriggered,
      totalSliderMicroShifts: res.state.metrics.totalSliderMicroShifts,
      remainingDebt: res.state.economy.remainingDebt,
    },
  });

  console.log(JSON.stringify({ summaryPath, tracePath, endDate: res.state.clock.dateKey, hash: res.finalHash.slice(0, 16) }));
}

main();
