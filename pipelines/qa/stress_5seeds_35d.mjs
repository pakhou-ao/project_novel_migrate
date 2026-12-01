import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadWorkspaceConfig } from "../../tools/lib/config.mjs";
import { writeReceipt } from "../../tools/lib/receipt.mjs";

const cfg = loadWorkspaceConfig();
const coreUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/index.ts")).href;
const vnUrl = pathToFileURL(path.join(cfg.rootDir, "src/core/vnEngine.ts")).href;

const {
  createInitialGameState,
  dispatchGameAction,
  buildPlaytestSummaryCode,
  verifyPlaytestSummaryCode,
  isVenueOpenAt,
} = await import(coreUrl);
const {
  startVnScript,
  advanceVnLine,
  chooseVnOption,
  rollVnDiceCheck,
  getCurrentVnNode,
} = await import(vnUrl);

function loadAllRegistries() {
  const regDir = cfg.resolvedPaths.registry;
  const readJson = (name) => JSON.parse(fs.readFileSync(path.join(regDir, name), "utf8"));
  return {
    registries: {
      appearance: readJson("appearance.json"),
      tags: readJson("tags.json"),
      characters: readJson("characters.json"),
      venues: readJson("venues.json"),
      gameplay: readJson("gameplay-config.json"),
    },
    vnScripts: readJson("vn-scripts.json"),
  };
}

function validateAllVnBranches(vnScripts, registries) {
  const scripts = Object.values(vnScripts.scripts || {});
  assert(scripts.length >= 1, "vn-scripts.json must contain scripts");

  for (const script of scripts) {
    assert(script.entryNodeId && script.nodes[script.entryNodeId], `VN '${script.id}' missing entryNodeId`);
    for (const node of Object.values(script.nodes)) {
      if (node.kind === "line") {
        assert(script.nodes[node.nextNodeId], `VN '${script.id}.${node.id}' bad nextNodeId '${node.nextNodeId}'`);
      } else if (node.kind === "choice") {
        assert(Array.isArray(node.choices) && node.choices.length >= 1, `VN '${script.id}.${node.id}' empty choices`);
        for (const ch of node.choices) {
          assert(script.nodes[ch.nextNodeId], `VN '${script.id}.${node.id}' bad choice nextNodeId '${ch.nextNodeId}'`);
        }
      } else if (node.kind === "dice_check") {
        assert(script.nodes[node.passNodeId], `VN '${script.id}.${node.id}' bad passNodeId '${node.passNodeId}'`);
        assert(script.nodes[node.failNodeId], `VN '${script.id}.${node.id}' bad failNodeId '${node.failNodeId}'`);
        if (node.critNodeId) {
          assert(script.nodes[node.critNodeId], `VN '${script.id}.${node.id}' bad critNodeId '${node.critNodeId}'`);
        }
      }
    }

    // Dynamic walkthrough from entry to end
    let baseState = createInitialGameState(registries, 20261201);
    const firstNpcId = Object.keys(baseState.npcs)[0] ?? null;
    let vn = startVnScript(script.id, vnScripts, {
      npcId: firstNpcId,
      npcDisplayName: "來客",
      slotKey: "ph_slot_1",
    });
    let hops = 0;
    while (!vn.completed && hops < 24) {
      hops++;
      const cur = getCurrentVnNode(vn, vnScripts);
      assert(cur, `VN '${script.id}' stalled on missing node '${vn.currentNodeId}'`);
      if (cur.kind === "line") {
        vn = advanceVnLine(vn, vnScripts);
      } else if (cur.kind === "choice") {
        const res = chooseVnOption(vn, 0, baseState, registries, vnScripts);
        vn = res.nextVn;
        baseState = res.nextGameState;
      } else if (cur.kind === "dice_check") {
        const res = rollVnDiceCheck(vn, baseState, registries, vnScripts, 77);
        vn = res.nextVn;
        baseState = res.nextGameState;
      } else if (cur.kind === "end") {
        vn = advanceVnLine(vn, vnScripts);
      }
    }
    assert.equal(vn.completed, true, `VN '${script.id}' did not reach end state cleanly`);
  }
  return scripts.length;
}

function validateAlphaMapAndShopCoverage(registries) {
  const alphaVenues = registries.venues.venues.filter((v) => v.alphaActive !== false);
  assert.equal(alphaVenues.length, 22, `Expected exactly 22 alphaActive venues, got ${alphaVenues.length}`);
  const alphaVenueIds = new Set(alphaVenues.map((v) => v.id));

  for (const dist of registries.venues.districts) {
    const count = alphaVenues.filter((v) => v.districtId === dist.id).length;
    assert(count >= 1, `District ${dist.id} has 0 alphaActive venues`);
  }

  const purchasable = registries.gameplay.items.catalog.filter((it) => it.price > 0);
  for (const item of purchasable) {
    const activeShops = (item.shopVenues || []).filter((vid) => alphaVenueIds.has(vid));
    assert(activeShops.length >= 1, `Shop item '${item.id}' has no alphaActive shopVenue`);
  }

  return alphaVenueIds;
}

function runSingleSeed35Days(seed, registries, vnScripts, alphaVenueIds) {
  let state = createInitialGameState(registries, seed);
  const step = (action) => dispatchGameAction(state, action, registries);

  // Day 1 Opening VN -> Settle -> Corridor 0m -> Unlock Basic Massage Room -> Start Agency Tour
  let openVn = startVnScript("vn_opening_loft_awake", vnScripts, { npcId: null });
  openVn = advanceVnLine(openVn, vnScripts);
  const choiceRes = chooseVnOption(openVn, 0, state, registries, vnScripts);
  assert.ok(choiceRes.dispatchedAction, "Opening VN choice must emit SETTLE_LOFT_AND_INSPECT_HQ");
  let r = step(choiceRes.dispatchedAction);
  assert.equal(r.ok, true, `Opening settle failed: ${r.reason}`);
  state = r.state;

  r = step({ type: "SWITCH_HOME_SALON_CORRIDOR" });
  assert.equal(r.ok, true, `Corridor switch failed: ${r.reason}`);
  state = r.state;
  assert.equal(state.location.venueId, "spa_hq");

  r = step({ type: "PURCHASE_ROOM_UPGRADE", upgradeId: "room_basic_massage" });
  assert.equal(r.ok, true, `Room upgrade failed: ${r.reason}`);
  state = r.state;
  assert(
    state.phoneInbox.some((m) => m.kind === "booking_request" && m.status === "pending"),
    `Seed ${seed}: inaugural booking_request must enqueue immediately after first salon room upgrade`
  );

  r = step({ type: "START_AGENCY_INTERVIEW_TOUR" });
  assert.equal(r.ok, true, `Agency tour failed: ${r.reason}`);
  state = r.state;

  const nonAlphaVenue = registries.venues.venues.find((v) => v.alphaActive === false);
  if (nonAlphaVenue) {
    const betaTry = step({ type: "MOVE_VENUE", targetVenueId: nonAlphaVenue.id });
    assert.equal(betaTry.ok, false, `Expected Beta venue '${nonAlphaVenue.id}' travel rejection`);
  }
  for (const vid of state.unlockedVenues) {
    assert(alphaVenueIds.has(vid), `Unlocked venue '${vid}' is not alphaActive`);
  }

  const calCfg = registries.gameplay.calendarAndTime;
  const debtCfg = registries.gameplay.salonOperations.debtAndEquity;
  const basicActions = registries.gameplay.sessionMechanics.actions.filter(
    (a) => a.familyId === "massage_therapy" && a.tier === "basic"
  );
  const intimateActions = registries.gameplay.sessionMechanics.actions.filter(
    (a) => a.familyId === "massage_therapy" && a.tier === "intimate"
  );
  const t1Npcs = Object.values(state.npcs).filter((n) => n.npcType === "romanceable");
  const careers = registries.gameplay.careerModules?.catalog ?? [];
  const studioRooms = registries.gameplay.personalStudio?.rooms ?? [];

  let guardIter = 0;
  while (state.clock.dayNumber <= 35 && guardIter < 35 * 40) {
    guardIter++;

    for (const [npcId, pres] of Object.entries(state.npcPresence)) {
      assert(alphaVenueIds.has(pres.venueId), `Seed ${seed}: NPC '${npcId}' placed in non-Alpha venue '${pres.venueId}'`);
    }

    if (state.needs.pendingExhaustionPopup) {
      state = step({ type: "DISMISS_EXHAUSTION_POPUP" }).state;
    }

    // 1. Process pending inbound booking requests
    const pendingMsgs = state.phoneInbox.filter((m) => m.kind === "booking_request" && m.status === "pending");
    for (const msg of pendingMsgs) {
      const acc = step({ type: "ACCEPT_PHONE_BOOKING", messageId: msg.messageId });
      if (acc.ok) {
        state = acc.state;
      } else {
        state = step({ type: "DECLINE_PHONE_BOOKING", messageId: msg.messageId }).state;
      }
    }

    // 2. Execute due or imminent appointments
    const nextAppt = state.appointments
      .filter((a) => a.status === "scheduled" && a.endWorldMin > state.worldMinutes)
      .sort((a, b) => a.startWorldMin - b.startWorldMin)[0];

    if (nextAppt && nextAppt.startWorldMin <= state.worldMinutes + 15) {
      if (state.location.venueId !== "spa_hq" || state.worldMinutes < nextAppt.startWorldMin) {
        const ret = step({ type: "RETURN_TO_SALON_FOR_APPOINTMENT", appointmentId: nextAppt.appointmentId });
        if (ret.ok) state = ret.state;
      }
      const startRes = step({ type: "START_APPOINTMENT_SESSION", appointmentId: nextAppt.appointmentId });
      if (startRes.ok) {
        state = startRes.state;
        if (state.activeSession?.npcType === "supporting") {
          state = step({ type: "FINISH_VIGNETTE_SESSION", tipChoice: "attentive" }).state;
        } else {
          while (state.activeSession && !state.activeSession.finished) {
            const ses = state.activeSession;
            let chosen = basicActions[ses.turn % basicActions.length];
            if (ses.defense === 0 && intimateActions.length > 0 && ses.turn >= 4) {
              const safeInt = intimateActions.find(
                (a) => !a.tags.includes("posterior") && !a.tags.includes("penetration")
              );
              if (safeInt && ses.arousal + 2 < ses.enduranceCap) chosen = safeInt;
            }
            const tr = step({ type: "PLAY_SESSION_ACTION", actionId: chosen.id });
            assert.equal(tr.ok, true, `PLAY_SESSION_ACTION failed: ${tr.reason}`);
            state = tr.state;
          }
        }
        continue;
      }
    }

    const safeMinutesLeft = nextAppt ? nextAppt.startWorldMin - state.worldMinutes : 999;

    // 3. Accept eligible weekly agency bounties
    const availBounty = state.agency.weeklyBounties.find((b) => {
      if (b.status !== "available") return false;
      const def = registries.gameplay.agencyAndFame?.bountyPool.find((d) => d.id === b.bountyId);
      return def && state.agency.fameTier >= def.minFameTier;
    });
    if (availBounty) {
      const ab = step({ type: "ACCEPT_AGENCY_BOUNTY", bountyId: availBounty.bountyId });
      if (ab.ok) state = ab.state;
    }

    // 4. Pay monthly debt installment before Apr 30 while preserving monthly overhead buffer
    const dueMonth = Math.max(0, debtCfg.minimumAssessmentInstallment - state.economy.paidThisMonth);
    const overheadReserve = state.economy.assessmentsCompleted === 0 ? debtCfg.monthlyFixedOverhead + 10000 : 20000;
    if (dueMonth > 0 && state.economy.cash >= overheadReserve + 50000) {
      const payAmt = Math.min(dueMonth, Math.floor((state.economy.cash - overheadReserve) / 10000) * 10000);
      if (payAmt >= 10000) {
        const payRes = step({ type: "PAY_DEBT", amount: payAmt });
        if (payRes.ok) state = payRes.state;
      }
    }

    // 5. Maintenance: hygiene & satiety
    if (state.needs.hygiene < 55 && (state.location.venueId === "ginza_boss_loft" || state.location.venueId === "spa_hq")) {
      const sh = step({ type: "SHOWER_AT_LOFT" });
      if (sh.ok) {
        state = sh.state;
        continue;
      }
    }
    if (state.needs.satiety < 45 && state.economy.cash >= calCfg.hospitalityCosts.hqMeal) {
      const eat = step({ type: "EAT_MEAL", mealType: "hqMeal" });
      if (eat.ok) {
        state = eat.state;
        continue;
      }
    }

    // 6. Unlock personal studio room if fame & cash allow (keeps safe cash reserve)
    const nextStudioRoom = studioRooms.find(
      (rm) =>
        !state.agency.unlockedStudioRoomIds.includes(rm.id) &&
        state.agency.fameTier >= rm.minFameTier &&
        state.economy.cash >= rm.cost + debtCfg.monthlyFixedOverhead + 50000
    );
    if (nextStudioRoom) {
      const sr = step({ type: "UNLOCK_STUDIO_ROOM", studioRoomId: nextStudioRoom.id });
      if (sr.ok) state = sr.state;
    }

    // 7. Interview for up to 2 modular careers when venues are open
    if (state.agency.hiredCareerIds.length < 2 && safeMinutesLeft >= 120 && state.clock.hour >= 10 && state.clock.hour <= 22) {
      const nextCareer = careers.find((c) => {
        if (state.agency.hiredCareerIds.includes(c.id)) return false;
        const vDef = registries.venues.venues.find((v) => v.id === c.hiringVenueId);
        return (
          vDef &&
          state.unlockedVenues.includes(vDef.id) &&
          isVenueOpenAt(vDef, state.clock.minuteOfDay, calCfg)
        );
      });
      if (nextCareer) {
        const mv = step({ type: "MOVE_VENUE", targetVenueId: nextCareer.hiringVenueId });
        if (mv.ok) {
          state = mv.state;
          const iv = step({ type: "INTERVIEW_FOR_CAREER", careerId: nextCareer.id });
          if (iv.ok) {
            state = iv.state;
            continue;
          }
        }
      }
    }

    // 8. Train physique or shoot agency promo portrait for fame/6-grid progression
    if (
      state.agency.famePoints < 20 &&
      safeMinutesLeft >= 120 &&
      state.economy.cash >= (registries.gameplay.agencyAndFame?.photoshootCost ?? 6000) + 40000 &&
      (state.location.venueId === "ginza_boss_loft" || state.location.venueId === "spa_hq") &&
      !state.physique.portraitShotBodyIds.includes(state.physique.currentBodyId)
    ) {
      const ps = step({ type: "SHOOT_AGENCY_PORTRAIT" });
      if (ps.ok) {
        state = ps.state;
        continue;
      }
    }

    if (
      state.physique.unlockedBodyIds.length < 2 &&
      state.needs.energy >= 45 &&
      safeMinutesLeft >= 135 &&
      state.clock.hour >= 10 &&
      state.clock.hour <= 20
    ) {
      const gymVenue = registries.venues.venues.find((v) => v.id === "shibuya_gym");
      if (gymVenue && state.unlockedVenues.includes("shibuya_gym") && isVenueOpenAt(gymVenue, state.clock.minuteOfDay, calCfg)) {
        const mv = step({ type: "MOVE_VENUE", targetVenueId: "shibuya_gym" });
        if (mv.ok) state = mv.state;
        if (state.location.venueId === "shibuya_gym") {
          const tr = step({ type: "TRAIN_PHYSIQUE", focus: "weights" });
          if (tr.ok) {
            state = tr.state;
            continue;
          }
        }
      }
    }

    // 9. Run career gig shifts (prioritizing accepted bounty's careerId)
    if (
      state.agency.hiredCareerIds.length > 0 &&
      state.needs.energy >= 40 &&
      safeMinutesLeft >= 135 &&
      state.clock.hour >= 10 &&
      state.clock.hour <= 21
    ) {
      const acceptedBountySlot = state.agency.weeklyBounties.find((b) => b.status === "accepted");
      const acceptedDef = acceptedBountySlot
        ? registries.gameplay.agencyAndFame?.bountyPool.find((d) => d.id === acceptedBountySlot.bountyId)
        : undefined;
      const targetCareer =
        (acceptedDef && state.agency.hiredCareerIds.includes(acceptedDef.careerId)
          ? careers.find((c) => c.id === acceptedDef.careerId)
          : undefined) ?? careers.find((c) => state.agency.hiredCareerIds.includes(c.id));

      if (targetCareer) {
        const useStudio = state.agency.unlockedStudioRoomIds.includes(targetCareer.privateStudioRoomId);
        let ready = false;
        if (useStudio) {
          if (state.location.venueId !== "spa_hq" && state.location.venueId !== "ginza_boss_loft") {
            const mv = step({ type: "MOVE_VENUE", targetVenueId: "spa_hq" });
            if (mv.ok) state = mv.state;
          }
          ready = state.location.venueId === "spa_hq" || state.location.venueId === "ginza_boss_loft";
        } else {
          const vDef = registries.venues.venues.find((v) => v.id === targetCareer.hiringVenueId);
          if (vDef && isVenueOpenAt(vDef, state.clock.minuteOfDay, calCfg)) {
            if (state.location.venueId !== vDef.id) {
              const mv = step({ type: "MOVE_VENUE", targetVenueId: vDef.id });
              if (mv.ok) state = mv.state;
            }
            ready = state.location.venueId === vDef.id;
          }
        }

        if (ready) {
          const sg = step({
            type: "START_CAREER_GIG",
            careerId: targetCareer.id,
            mode: useStudio ? "private_studio" : "venue_shift",
          });
          if (sg.ok) {
            state = sg.state;
            while (state.activeGig && !state.activeGig.finished) {
              const g = state.activeGig;
              const basicActs = targetCareer.actions.filter((a) => a.tier === "basic");
              const intActs = targetCareer.actions.filter((a) => a.tier === "intimate");
              let act = basicActs[g.turn % Math.max(1, basicActs.length)] ?? targetCareer.actions[0];
              if (g.defense === 0 && intActs.length > 0 && g.turn >= 2) {
                act = intActs[g.turn % intActs.length];
              }
              const gt = step({ type: "PLAY_CAREER_GIG_TURN", actionId: act.id });
              assert.equal(gt.ok, true, `PLAY_CAREER_GIG_TURN failed: ${gt.reason}`);
              state = gt.state;
            }
            continue;
          }
        }
      }
    }

    // 10. Proactively book salon sessions when schedule has < 2 slots
    const upcomingSched = state.appointments.filter((a) => a.status === "scheduled" && a.startWorldMin > state.worldMinutes);
    if (upcomingSched.length < 2 && state.clock.hour >= 9 && state.clock.hour <= 19) {
      const targetNpc = t1Npcs[(state.clock.dayNumber + upcomingSched.length) % t1Npcs.length];
      const baseStart = (state.clock.elapsedDays + 1) * 1440 + 19 * 60;
      const pr = step({
        type: "PROPOSE_APPOINTMENT",
        npcId: targetNpc.npcId,
        startWorldMin: baseStart,
        familyId: "massage_therapy",
      });
      if (pr.ok) state = pr.state;
    }

    // 11. Sleep at loft overnight or when energy dips low
    if (state.clock.hour >= 22 || state.clock.hour < 5 || state.needs.energy < 28) {
      if (state.location.venueId !== "ginza_boss_loft") {
        const goHome = step({
          type: "MOVE_VENUE",
          targetVenueId: "ginza_boss_loft",
          useTaxi: state.clock.hour < 5,
        });
        if (goHome.ok) state = goHome.state;
      }
      if (state.location.venueId === "ginza_boss_loft") {
        const slp = step({ type: "SLEEP_AT_VENUE", lodgingType: "free_home" });
        if (slp.ok) {
          state = slp.state;
          continue;
        }
      }
    }

    const waitRes = step({ type: "WAIT_MINUTES", minutes: 60 });
    if (waitRes.ok) {
      state = waitRes.state;
    } else if (waitRes.guardCode === "APPOINTMENT_WAITING_GUARD" && waitRes.appointmentId) {
      state = step({
        type: "RETURN_TO_SALON_FOR_APPOINTMENT",
        appointmentId: waitRes.appointmentId,
      }).state;
    } else {
      state = step({ type: "WAIT_MINUTES", minutes: 15 }).state;
    }
  }

  const summaryCode = buildPlaytestSummaryCode(state);
  assert.equal(verifyPlaytestSummaryCode(summaryCode), true, `Seed ${seed}: invalid summary code '${summaryCode}'`);
  assert(state.economy.assessmentsCompleted >= 1, `Seed ${seed}: expected >=1 month-end assessment`);
  assert.equal(state.economy.missedAssessmentsCount, 0, `Seed ${seed}: missed month-end assessment`);
  assert(state.metrics.bookedSessionsCompleted >= 5, `Seed ${seed}: expected >=5 salon sessions, got ${state.metrics.bookedSessionsCompleted}`);
  assert(state.metrics.careerShiftsCompleted >= 4, `Seed ${seed}: expected >=4 career gigs, got ${state.metrics.careerShiftsCompleted}`);
  assert(state.metrics.agencyBountiesCompleted >= 1, `Seed ${seed}: expected >=1 agency bounty, got ${state.metrics.agencyBountiesCompleted}`);
  assert(state.agency.hiredCareerIds.length >= 2, `Seed ${seed}: expected >=2 hired careers, got ${state.agency.hiredCareerIds.length}`);
  assert((state.unlockedAchievements ?? []).length >= 5, `Seed ${seed}: expected >=5 achievements, got ${(state.unlockedAchievements ?? []).length}`);

  const hash = createHash("sha256").update(JSON.stringify(state)).digest("hex");
  return {
    seed,
    endDate: `${state.clock.dateKey} ${state.clock.timeHHMM}`,
    cash: state.economy.cash,
    assessmentsCompleted: state.economy.assessmentsCompleted,
    bookedSessionsCompleted: state.metrics.bookedSessionsCompleted,
    careerShiftsCompleted: state.metrics.careerShiftsCompleted,
    agencyBountiesCompleted: state.metrics.agencyBountiesCompleted,
    hiredCareers: state.agency.hiredCareerIds,
    studioRooms: state.agency.unlockedStudioRoomIds,
    achievementsCount: (state.unlockedAchievements ?? []).length,
    summaryCode,
    hash,
  };
}

function main() {
  const { registries, vnScripts } = loadAllRegistries();
  const t0 = performance.now();
  const alphaVenueIds = validateAlphaMapAndShopCoverage(registries);
  const vnCount = validateAllVnBranches(vnScripts, registries);

  const seeds = [20261201, 20261202, 20261203, 20261204, 20261205];
  const results = seeds.map((s) => runSingleSeed35Days(s, registries, vnScripts, alphaVenueIds));
  const replay = runSingleSeed35Days(seeds[0], registries, vnScripts, alphaVenueIds);
  assert.equal(results[0].hash, replay.hash, "Deterministic 35-day replay hash mismatch!");

  const elapsedMs = Math.round(performance.now() - t0);
  const receiptDir = path.join(cfg.rootDir, "sandbox/qa");
  writeReceipt({
    outDir: receiptDir,
    jobId: "stress-5seeds-35d",
    toolId: "stress-5seeds-35d",
    entryPath: path.resolve(cfg.rootDir, "pipelines/qa/stress_5seeds_35d.mjs"),
    inputs: [
      path.join(cfg.resolvedPaths.registry, "gameplay-config.json"),
      path.join(cfg.resolvedPaths.registry, "vn-scripts.json"),
    ],
    outputs: [],
    metrics: {
      vnScriptsValidated: vnCount,
      seedCount: seeds.length,
      elapsedMs,
      results,
    },
  });

  console.log(
    "[stress-5seeds-35d] PASS",
    JSON.stringify({
      vnScriptsValidated: vnCount,
      seedCount: seeds.length,
      elapsedMs,
      samples: results.map((r) => ({
        seed: r.seed,
        cash: r.cash,
        sessions: r.bookedSessionsCompleted,
        gigs: r.careerShiftsCompleted,
        bounties: r.agencyBountiesCompleted,
        achievements: r.achievementsCount,
        code: r.summaryCode,
      })),
    })
  );
}

main();
