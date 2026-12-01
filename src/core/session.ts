import { addAffinityPoints, applyPervasiveMicroShift } from './relationships.ts';
import type { DeterministicRng } from './rng.ts';
import { grantStatXp } from './socialCheck.ts';
import type {
  ActiveSessionState,
  ActionResult,
  GameState,
  NpcRuntimeState,
  RegistryBundle,
  ScheduledAppointment,
} from './types.ts';

export function appendNpcMemory(
  npc: NpcRuntimeState,
  worldMin: number,
  venueId: string,
  kind: string,
  note: string,
  digestLine?: string
): void {
  const cleanNote = note.trim().slice(0, 140);
  if (!cleanNote) return;
  const mem = npc.memory ?? { rawLedger: [], playerDigest: [] };
  mem.rawLedger.push({ worldMin, venueId, kind, note: cleanNote });
  if (mem.rawLedger.length > 24) {
    mem.rawLedger.splice(0, mem.rawLedger.length - 24);
  }
  const digestText = (digestLine ?? cleanNote).trim().slice(0, 80);
  if (digestText) {
    mem.playerDigest = [...mem.playerDigest.filter((d) => d !== digestText), digestText].slice(-6);
  }
  npc.memory = mem;
}

function getTierDelta(tierId: string, registries: RegistryBundle): number {
  const tier = registries.gameplay.sessionMechanics.affinityTiers.find((t) => t.id === tierId);
  return tier?.delta ?? 0;
}

function getZoneTags(registries: RegistryBundle): string[] {
  return registries.gameplay.sessionMechanics.somaticTags
    .filter((t) => t.group === 'body_zone')
    .map((t) => t.id);
}

/**
 * Begin a scheduled salon appointment session at `spa_hq` (`worldMinutes`-aligned).
 */
export function startAppointmentSession(
  state: GameState,
  appointmentId: string,
  prepItemIds: string[],
  rng: DeterministicRng,
  registries: RegistryBundle
): ActionResult {
  if (state.activeSession && !state.activeSession.finished) {
    return { state, ok: false, reason: 'Finish the current active session first.' };
  }
  const appt = state.appointments.find((a) => a.appointmentId === appointmentId);
  if (!appt || appt.status !== 'scheduled') {
    return { state, ok: false, reason: 'Scheduled appointment not found.' };
  }
  // Allow starting when clock is at startWorldMin or up to 15m early if already in salon
  if (state.worldMinutes < appt.startWorldMin - 15 || state.worldMinutes >= appt.endWorldMin) {
    return {
      state,
      ok: false,
      reason: `Appointment '${appt.appointmentId}' is not currently within its arrival window.`,
    };
  }
  if (!state.salon.unlockedTreatmentFamilies.includes(appt.familyId)) {
    return { state, ok: false, reason: `Required treatment room for '${appt.familyId}' is locked.` };
  }

  const maxPrep = registries.gameplay.items.maxSessionPrepSlots;
  const chosenPrep = prepItemIds.slice(0, maxPrep);
  let extraDefenseRelax = 0;
  let grantsOil = false;
  let turnBonus = 0;

  for (const pid of chosenPrep) {
    if ((state.inventory[pid] ?? 0) <= 0) {
      return { state, ok: false, reason: `Prep item '${pid}' not in inventory.` };
    }
    const itemDef = registries.gameplay.items.catalog.find((it) => it.id === pid);
    if (!itemDef || itemDef.category !== 'prep') {
      return { state, ok: false, reason: `Item '${pid}' is not a valid session prep item.` };
    }
    state.inventory[pid] = Math.max(0, (state.inventory[pid] ?? 0) - 1);
    extraDefenseRelax += itemDef.effects?.defenseRelaxBonus ?? 0;
    if (itemDef.effects?.grantsOil) grantsOil = true;
    turnBonus += itemDef.effects?.turnBonus ?? 0;
  }

  const hasAudioFixture = state.salon.unlockedRoomUpgrades.includes('fixture_bass_audio');
  const npcState = state.npcs[appt.npcId];
  const initialDefense = Math.max(0, 3 - (hasAudioFixture ? 1 : 0) - extraDefenseRelax);

  const expectations = registries.gameplay.sessionMechanics.secretExpectationPool;
  const chosenExp = rng.pick(expectations);
  const zonePool = getZoneTags(registries);
  const cravedZone = zonePool.length > 0 ? rng.pick(zonePool) : 'back_waist';
  const endurance = npcState?.enduranceCap ?? 8;

  const active: ActiveSessionState = {
    appointmentId: appt.appointmentId,
    npcId: appt.npcId,
    npcType: appt.npcType,
    familyId: appt.familyId,
    turn: 0,
    maxTurns: registries.gameplay.sessionMechanics.maxTurns + turnBonus,
    defense: appt.npcType === 'supporting' ? 0 : initialDefense,
    arousal: 0,
    enduranceCap: endurance,
    sweetSpotCenter: Math.max(2, endurance - 2),
    hasOil: grantsOil,
    hasEdge: false,
    prepItemIds: chosenPrep,
    secretExpectationId: chosenExp.id,
    releasedCount: 0,
    deepReliefDone: initialDefense === 0,
    cravedZoneTag: cravedZone,
    abortedByBoundary: false,
    lastReactionCue:
      appt.npcType === 'supporting' ? 'vignette_arrived_quiet' : 'breathing_measured_guarded',
    finished: false,
  };

  state.activeSession = active;
  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'SESSION_STARTED',
    detail: { familyId: appt.familyId, npcType: appt.npcType },
  });
  return { state, ok: true };
}

/**
 * Resolve lightweight Type 2 supporting client vignette (`S12: B`) and return
 * the exact session minutes (`60m`) + physiology shifts to advance the world clock.
 */
export function finishVignetteSession(
  state: GameState,
  tipChoice: 'attentive' | 'standard',
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): ActionResult {
  const session = state.activeSession;
  if (!session || session.finished || session.npcType !== 'supporting') {
    return { state, ok: false, reason: 'No active supporting vignette session.' };
  }

  const [minPay, maxPay] = registries.gameplay.salonOperations.baseSessionPayoutRange;
  const basePay = rng.nextInt(minPay, maxPay);
  const tip = tipChoice === 'attentive' ? 2000 : 800;

  state.economy.cash += basePay + tip;
  state.economy.reputation += 1;
  state.metrics.bookedSessionsCompleted += 1;

  const npc = state.npcs[session.npcId];
  if (npc) {
    npc.sessionCount += 1;
    addAffinityPoints(npc, 1, registries.gameplay.relationships);
    const shifted = applyPervasiveMicroShift(
      npc,
      { bondNature: 1, verbalTone: tipChoice === 'attentive' ? 2 : 1 },
      'session',
      registries.gameplay.relationships
    );
    state.metrics.totalSliderMicroShifts += shifted;
    appendNpcMemory(
      npc,
      state.worldMinutes,
      state.location.venueId,
      'session_vignette',
      `${session.familyId}:${tipChoice}`,
      `${state.clock.dateKey} 完成調理（${tipChoice === 'attentive' ? '細心照料' : '標準節奏'}）`
    );
  }

  const appt = state.appointments.find((a) => a.appointmentId === session.appointmentId);
  if (appt) appt.status = 'completed';

  grantStatXp(state.protagonistStats, 'tech', 1, registries.gameplay.socialCheck);
  session.finished = true;
  state.activeSession = null;

  const needsCfg = registries.gameplay.protagonistNeeds;
  state.needs.energy = Math.max(0, state.needs.energy - needsCfg.energy.supportingSessionCost);
  state.needs.hygiene = Math.max(0, state.needs.hygiene - Math.round(needsCfg.hygiene.sessionSweatCost * 0.5));

  const sessionMins = registries.gameplay.calendarAndTime.durationsMinutes.supportingSession;
  const targetRemaining = appt ? Math.max(sessionMins, appt.endWorldMin - state.worldMinutes) : sessionMins;
  advanceTimeFn(targetRemaining, false);

  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'VIGNETTE_SESSION_COMPLETED',
    detail: { payout: basePay + tip },
    payoutBreakdown: {
      basePay,
      sweetBandBonus: 0,
      extraBonus: 0,
      tipBonus: tip,
    },
  });
  return { state, ok: true };
}

function finalizeType1Session(
  state: GameState,
  session: ActiveSessionState,
  appt: ScheduledAppointment,
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): void {
  const npc = state.npcs[session.npcId];
  const [minPay, maxPay] = registries.gameplay.salonOperations.baseSessionPayoutRange;
  const basePay = rng.nextInt(minPay, maxPay);

  let prepTipBonus = 0;
  for (const pid of session.prepItemIds) {
    const itemDef = registries.gameplay.items.catalog.find((i) => i.id === pid);
    prepTipBonus += itemDef?.effects?.tipBonus ?? 0;
  }

  let secretMet = false;
  switch (session.secretExpectationId) {
    case 'edge_without_release':
      secretMet = session.releasedCount === 0 && session.arousal >= Math.max(2, session.enduranceCap - 3);
      break;
    case 'avoid_early_release':
      secretMet = session.releasedCount <= 1;
      break;
    case 'deep_relief_before_tease':
      secretMet = session.deepReliefDone && session.defense === 0;
      break;
    case 'craves_specific_zone':
      secretMet = session.arousal >= 3;
      break;
    default:
      secretMet = session.defense === 0;
      break;
  }

  const inSweetBand =
    Math.abs(session.arousal - session.sweetSpotCenter) <=
    Math.ceil(registries.gameplay.sessionMechanics.arousalGauge.dynamicSweetBandWidth / 2);
  const extraBonus = secretMet ? 4500 : 1500;
  const sweetBandBonus = inSweetBand ? 2500 : 500;
  const satisfactionTip = extraBonus + sweetBandBonus + prepTipBonus;
  const totalCash = basePay + satisfactionTip;

  state.economy.cash += totalCash;
  state.economy.reputation += secretMet ? 2 : 1;
  state.metrics.bookedSessionsCompleted += 1;

  if (npc) {
    npc.sessionCount += 1;
    addAffinityPoints(npc, secretMet ? 3 : 2, registries.gameplay.relationships);

    const domRule = registries.gameplay.sessionMechanics.domesticationRule;
    if (npc.sessionCount % domRule.sessionsPerStep === 0) {
      const tiers = registries.gameplay.sessionMechanics.affinityTiers.map((t) => t.id);
      const capIdx = tiers.indexOf(domRule.maxAutoTier);
      for (const tagKey of Object.keys(npc.somaticSensitivity)) {
        const curIdx = tiers.indexOf(npc.somaticSensitivity[tagKey]);
        if (curIdx >= 0 && curIdx < capIdx) {
          npc.somaticSensitivity[tagKey] = tiers[curIdx + 1];
          break;
        }
      }
    }

    const shifted = applyPervasiveMicroShift(
      npc,
      {
        touchIntensity: session.hasEdge ? 2 : 1,
        teaseTension: session.secretExpectationId === 'edge_without_release' ? 2 : 1,
        trustExposure: secretMet ? 2 : 1,
      },
      'session',
      registries.gameplay.relationships
    );
    state.metrics.totalSliderMicroShifts += shifted;
    appendNpcMemory(
      npc,
      state.worldMinutes,
      state.location.venueId,
      'session_type1',
      `${session.familyId}:${secretMet ? 'expectation_met' : 'standard'}`,
      `${state.clock.dateKey} 療程（${secretMet ? '契合期待' : '溫和放鬆'}）`
    );
  }

  grantStatXp(state.protagonistStats, 'tech', 2, registries.gameplay.socialCheck);
  appt.status = 'completed';
  session.finished = true;
  state.activeSession = null;

  // Apply real session energy / sweat / sensual tension costs (`T08`) & advance 90m to session end
  const needsCfg = registries.gameplay.protagonistNeeds;
  state.needs.energy = Math.max(0, state.needs.energy - needsCfg.energy.romanceableSessionCost);
  state.needs.hygiene = Math.max(0, state.needs.hygiene - needsCfg.hygiene.sessionSweatCost);
  state.needs.tension = Math.min(100, state.needs.tension + needsCfg.tension.intimateSessionGain);

  const sessionMins = registries.gameplay.calendarAndTime.durationsMinutes.romanceableSession;
  const targetRemaining = Math.max(sessionMins, appt.endWorldMin - state.worldMinutes);
  advanceTimeFn(targetRemaining, false);

  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'TYPE1_SESSION_COMPLETED',
    detail: { payout: totalCash, secretMet, releasedCount: session.releasedCount },
    payoutBreakdown: {
      basePay,
      sweetBandBonus,
      extraBonus,
      tipBonus: prepTipBonus,
    },
  });
}

/**
 * Play one interactive turn inside a Type 1 salon session (`S09`, `S10`).
 */
export function playType1SessionAction(
  state: GameState,
  actionId: string,
  implementItemId: string | undefined,
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): ActionResult {
  const session = state.activeSession;
  if (!session || session.finished || session.npcType !== 'romanceable') {
    return { state, ok: false, reason: 'No active Type 1 investigative session.' };
  }

  const appt = state.appointments.find((a) => a.appointmentId === session.appointmentId);
  const action = registries.gameplay.sessionMechanics.actions.find((a) => a.id === actionId);
  if (!appt || !action) {
    return { state, ok: false, reason: `Unknown session action '${actionId}'.` };
  }
  if (!state.salon.unlockedTreatmentFamilies.includes(action.familyId)) {
    return { state, ok: false, reason: `Treatment family '${action.familyId}' is locked.` };
  }

  const npc = state.npcs[session.npcId];
  const npcDef = registries.characters.npcs.find((n) => n.id === session.npcId);
  const npcOri = npcDef?.tags?.ori ?? 'gay';

  // S10: Premature boundary crossing -> abort cleanly with 30m elapsed + penalties
  const crossesDefense = action.tier === 'intimate' && session.defense > 0;
  const crossesOrientationBoundary =
    (action.tags.includes('posterior') || action.tags.includes('penetration')) &&
    npcOri === 'straight' &&
    (npc?.hiddenSliders.trustExposure ?? 0) < 70;

  if (crossesDefense || crossesOrientationBoundary) {
    session.abortedByBoundary = true;
    session.finished = true;
    session.lastReactionCue = 'sharp_recoil_abrupt_exit';
    appt.status = 'completed';
    state.activeSession = null;
    state.economy.reputation = Math.max(0, state.economy.reputation - 2);
    if (npc) {
      addAffinityPoints(npc, -3, registries.gameplay.relationships);
      const shifted = applyPervasiveMicroShift(
        npc,
        { trustExposure: -12, bondNature: -8, powerLead: -4 },
        'session',
        registries.gameplay.relationships
      );
      state.metrics.totalSliderMicroShifts += shifted;
    }
    advanceTimeFn(30, false);
    state.eventLog.push({
      worldMinutes: state.worldMinutes,
      dateKey: state.clock.dateKey,
      timeHHMM: state.clock.timeHHMM,
      code: 'SESSION_ABORTED_BOUNDARY_VIOLATION',
    });
    return { state, ok: true };
  }

  session.turn += 1;

  let tagBonus = 0;
  let hitCravedZone = false;
  for (const tag of action.tags) {
    const tierId = npc?.somaticSensitivity[tag] ?? 'normal';
    tagBonus += getTierDelta(tierId, registries);
    if (tag === session.cravedZoneTag) hitCravedZone = true;
  }

  if (implementItemId) {
    if ((state.inventory[implementItemId] ?? 0) <= 0) {
      return { state, ok: false, reason: `Implement '${implementItemId}' not owned.` };
    }
    const implDef = registries.gameplay.items.catalog.find((i) => i.id === implementItemId);
    if (!implDef || implDef.category !== 'implement') {
      return { state, ok: false, reason: `Item '${implementItemId}' is not a salon implement.` };
    }
    const boostSet = new Set(implDef.effects?.boostTags ?? []);
    if (action.tags.some((t) => boostSet.has(t))) tagBonus += 1;
    if (implDef.effects?.grantsEdge) session.hasEdge = true;
  }

  const oilWarmerBonus =
    session.hasOil &&
    action.effects.consumesOil &&
    state.salon.unlockedRoomUpgrades.includes('fixture_oil_warmer')
      ? 1
      : 0;
  const comboOil =
    session.hasOil && action.effects.consumesOil
      ? registries.gameplay.sessionMechanics.comboBonuses.oil + oilWarmerBonus
      : 0;
  const comboEdge =
    session.hasEdge && action.effects.consumesEdge
      ? registries.gameplay.sessionMechanics.comboBonuses.edge
      : 0;

  if (action.effects.consumesOil) session.hasOil = false;
  if (action.effects.consumesEdge) session.hasEdge = false;
  if (action.effects.grantsOil) session.hasOil = true;
  if (action.effects.grantsEdge) session.hasEdge = true;

  const prevDefense = session.defense;
  session.defense = Math.max(0, session.defense - action.effects.defenseRelax);
  if (prevDefense > 0 && session.defense === 0 && action.tier === 'basic') {
    session.deepReliefDone = true;
  }

  const rawArousalDelta = action.effects.arousalDelta + tagBonus + comboOil + comboEdge;
  const { scaleMin, scaleMax } = registries.gameplay.sessionMechanics.arousalGauge;
  session.arousal = Math.max(scaleMin, Math.min(scaleMax, session.arousal + rawArousalDelta));

  if (
    registries.gameplay.sessionMechanics.arousalGauge.releaseOnExceedingClientEnduranceCap &&
    session.arousal >= session.enduranceCap
  ) {
    session.releasedCount += 1;
    session.arousal = Math.min(2, scaleMax);
    session.lastReactionCue = 'sharp_exhale_involuntary_release';
  } else if (hitCravedZone) {
    session.lastReactionCue = 'subtle_shoulder_drop_hitch_in_breath';
  } else if (session.arousal >= session.enduranceCap - 2) {
    session.lastReactionCue = 'muscles_taut_pulse_quickening';
  } else {
    session.lastReactionCue = session.defense === 0 ? 'posture_yielding_relaxed' : 'steady_guarded_sigh';
  }

  if (npc) {
    const shifted = applyPervasiveMicroShift(
      npc,
      {
        touchIntensity: action.tags.includes('deep_knead') ? 1 : -1,
        teaseTension: action.tags.includes('edging') ? 2 : 0,
      },
      'chat',
      registries.gameplay.relationships
    );
    state.metrics.totalSliderMicroShifts += shifted;
  }

  if (session.turn >= session.maxTurns) {
    finalizeType1Session(state, session, appt, rng, registries, advanceTimeFn);
  }

  return { state, ok: true };
}
