import { evaluateAchievements } from './achievements.ts';
import {
  calculateTravelPlan,
  decomposeWorldMinutes,
  isAlphaActiveVenue,
  isVenueOpenAt,
} from './clock.ts';
import {
  applyCancellationPenalty,
  recalcUnreadPhoneCount,
  runReactiveDirectorTick,
  validateProposedBookingWindow,
} from './director.ts';
import {
  computeCheckModifiersFromNeeds,
  createInitialNeedsState,
  tickNeedsAndMoodlets,
  upsertMoodlet,
} from './needsAndBuffs.ts';
import {
  addAffinityPoints,
  applyPervasiveMicroShift,
  createInitialHiddenSliders,
} from './relationships.ts';
import { createRng, fnv1a32 } from './rng.ts';
import type { DeterministicRng } from './rng.ts';
import {
  acceptAgencyBounty,
  applyPhysiqueDelta,
  createInitialAgencyState,
  createInitialPhysiqueState,
  interviewForCareer,
  playCareerGigTurn,
  setPhysiqueProfile,
  shootAgencyPortrait,
  startAgencyInterviewTour,
  startCareerGig,
  syncWeeklyAgencyBounties,
  trainProtagonistPhysique,
  unlockFamePerk,
  unlockPersonalStudioRoom,
} from './gigEngine.ts';
import {
  appendNpcMemory,
  finishVignetteSession,
  playType1SessionAction,
  startAppointmentSession,
} from './session.ts';
import {
  grantStatXp,
  resolveItemBoostDieKind,
  rollSocialCheck,
  type BoostDieKind,
  type SocialCheckResult,
} from './socialCheck.ts';
import type {
  ActionResult,
  GameAction,
  GameState,
  ModularRoomUpgradeDef,
  NamedNpcEntry,
  NpcRuntimeState,
  RegistryBundle,
  SalonStarRating,
  SalonStarStatus,
  ScaledActionAnimSpec,
  ScheduledAppointment,
  SerializedHomeBuildState,
  VenueDef,
} from './types.ts';
import { computeWorldPresence, isNpcAvailableForWindow } from './worldPresence.ts';
import { createHomeLoftPresetState, serializeHomeBuildState } from '../ui/build/homeLoftPresets.ts';

function getVenue(venues: readonly VenueDef[], venueId: string): VenueDef | undefined {
  return venues.find((v) => v.id === venueId);
}

function getDefaultZoneId(venue: VenueDef): string {
  return (venue.zones.find((z) => z.isDefault) ?? venue.zones[0]).id;
}

export function isHomeSalonCorridorPair(venueA: string, venueB: string): boolean {
  return (
    (venueA === 'ginza_boss_loft' && venueB === 'spa_hq') ||
    (venueA === 'spa_hq' && venueB === 'ginza_boss_loft')
  );
}

/**
 * Pure milestone display calculator for Salon Star Rating (1★..5★).
 * Combines unlocked room upgrades (+28 per treatment room, +14 per fixture)
 * with homeBuild prop variety (+4 per unique catalogId, +1 for 2nd copy, capped at 40).
 * Strictly for display and milestone progression; never gates client bookings.
 */
export function computeSalonStarStatus(
  salon: { unlockedRoomUpgrades: readonly string[] } | null | undefined,
  homeBuild?: Pick<SerializedHomeBuildState, 'props'> | null,
  modularRoomUpgrades?: readonly ModularRoomUpgradeDef[]
): SalonStarStatus {
  const uniqueUpgrades = new Set(salon?.unlockedRoomUpgrades ?? []);
  let upgradeScore = 0;
  for (const upgId of uniqueUpgrades) {
    const def = modularRoomUpgrades?.find((u) => u.id === upgId);
    const isTreatmentRoom = def ? def.category === 'treatment_room' : upgId.startsWith('room_');
    upgradeScore += isTreatmentRoom ? 28 : 14;
  }

  const countsByCatalog = new Map<string, number>();
  for (const prop of homeBuild?.props ?? []) {
    if (!prop?.catalogId) continue;
    countsByCatalog.set(prop.catalogId, (countsByCatalog.get(prop.catalogId) ?? 0) + 1);
  }

  let rawDecorScore = 0;
  for (const count of countsByCatalog.values()) {
    if (count >= 1) rawDecorScore += 4;
    if (count >= 2) rawDecorScore += 1;
  }
  const decorScore = Math.min(40, rawDecorScore);
  const starScore = upgradeScore + decorScore;

  let starRating: SalonStarRating;
  if (starScore >= 90) {
    starRating = 5;
  } else if (starScore >= 75) {
    starRating = 4;
  } else if (starScore >= 50) {
    starRating = 3;
  } else if (starScore >= 25) {
    starRating = 2;
  } else {
    starRating = 1;
  }

  return {
    starRating,
    starScore,
    upgradeScore,
    decorScore,
  };
}

/**
 * 1.5x logarithmic time-passing duration & overnight dawn sweep lighting mapper (`#29`).
 * Non-overnight actions strictly follow `1.4 * (1 + 0.25 * Math.log2(Math.max(15, deltaMinutes) / 30))`
 * (`30m = 1.40s`, `60m = 1.75s`, `120m = 2.10s`, so `120m / 30m === 1.50`) with beats `[0.33, 0.66, 1.0]`.
 * Overnight sleep returns `3.2s` and lighting transition sequence `['night', 'sunset', 'morning']`.
 */
export function computeScaledActionAnimSpec(
  deltaMinutes: number,
  isOvernightSleep = false
): ScaledActionAnimSpec {
  const progressBeats: [number, number, number] = [0.33, 0.66, 1.0];
  if (isOvernightSleep) {
    return {
      seconds: 3.2,
      durationMs: 3200,
      progressBeats,
      lightingSequence: ['night', 'sunset', 'morning'],
      isOvernightSleep: true,
      shouldAnimate: true,
    };
  }

  const clampedMinutes = Math.max(15, deltaMinutes);
  const seconds = 1.4 * (1 + 0.25 * Math.log2(clampedMinutes / 30));
  return {
    seconds,
    durationMs: Math.round(seconds * 1000),
    progressBeats,
    lightingSequence: [],
    isOvernightSleep: false,
    shouldAnimate: deltaMinutes > 0,
  };
}

function getSessionDuration(
  npcType: 'romanceable' | 'supporting',
  gameplay: RegistryBundle['gameplay']
): number {
  return npcType === 'romanceable'
    ? gameplay.calendarAndTime.durationsMinutes.romanceableSession
    : gameplay.calendarAndTime.durationsMinutes.supportingSession;
}

function getMetricValue(state: GameState, metric: string): number {
  switch (metric) {
    case 'loftSettledAndHqInspected':
      return state.metrics.loftSettledAndHqInspected;
    case 'unlockedTreatmentFamiliesCount':
      return state.salon.unlockedTreatmentFamilies.length;
    case 'bookedSessionsCompleted':
      return state.metrics.bookedSessionsCompleted;
    case 'debtTrancheStage':
      return state.economy.debtTrancheStage;
    case 'metNamedCount':
      return Object.values(state.npcs).filter((n) => n.met).length;
    case 'hiredCareersCount':
      return state.agency.hiredCareerIds.length;
    case 'fameTier':
      return state.agency.fameTier;
    case 'agencyBountiesCompleted':
      return state.metrics.agencyBountiesCompleted;
    case 'unlockedStudioRoomsCount':
      return state.agency.unlockedStudioRoomIds.length;
    case 'careerShiftsCompleted':
      return state.metrics.careerShiftsCompleted;
    case 'physiquePortraitsCount':
      return state.metrics.physiquePortraitsCount;
    default:
      return 0;
  }
}

function evaluateQuests(state: GameState, registries: RegistryBundle): void {
  const allQuests = [
    ...registries.gameplay.quests.milestones,
    ...registries.gameplay.quests.sideGoals,
  ];
  for (const q of allQuests) {
    if (state.completedQuests.includes(q.id)) continue;
    const ok = q.requirements.every((req) => getMetricValue(state, req.metric) >= req.min);
    if (!ok) continue;

    state.completedQuests.push(q.id);
    if (q.rewards.cash) state.economy.cash += q.rewards.cash;
    if (q.rewards.reputation) state.economy.reputation += q.rewards.reputation;
    if (q.rewards.statXp) {
      grantStatXp(
        state.protagonistStats,
        q.rewards.statXp.stat,
        q.rewards.statXp.xp,
        registries.gameplay.socialCheck
      );
    }
    state.eventLog.push({
      worldMinutes: state.worldMinutes,
      dateKey: state.clock.dateKey,
      timeHHMM: state.clock.timeHHMM,
      code: 'QUEST_COMPLETED',
      detail: { questId: q.id },
    });
  }
}

/**
 * Core 15-minute pipeline advancing `worldMinutes` in clean 15m steps so
 * every month-end boundary, lobby crossing, fatigue exhaustion, and phone update fires cleanly.
 */
function advanceWorldMinutesPipeline(
  state: GameState,
  deltaMinutes: number,
  isSleeping: boolean,
  rng: DeterministicRng,
  registries: RegistryBundle
): void {
  const step = registries.gameplay.calendarAndTime.stepMinutes;
  const normalizedDelta = Math.max(0, Math.ceil(deltaMinutes / step) * step);
  if (normalizedDelta === 0) return;

  const totalSteps = normalizedDelta / step;
  const needsCfg = registries.gameplay.protagonistNeeds;

  for (let i = 0; i < totalSteps; i++) {
    const prevClock = state.clock;
    state.worldMinutes += step;
    state.clock = decomposeWorldMinutes(
      state.worldMinutes,
      state.seed,
      registries.gameplay.calendarAndTime
    );

    if (state.clock.dateKey !== state.shopPurchaseDayKey) {
      state.shopPurchaseDayKey = state.clock.dateKey;
      state.shopDailyPurchases = {};
    }

    tickNeedsAndMoodlets(state.needs, step, isSleeping, needsCfg, state.worldMinutes);

    state.npcPresence = computeWorldPresence(
      state.worldMinutes,
      state.clock,
      state.appointments,
      registries.characters,
      registries.venues,
      registries.gameplay
    );

    runReactiveDirectorTick(state, prevClock, rng, registries);
    syncWeeklyAgencyBounties(state, registries);

    // Exhaustion check if awake past 04:30 with very low energy (never Game Over)
    if (
      !isSleeping &&
      state.clock.minuteOfDay === needsCfg.exhaustionPassOutMinuteOfDay &&
      state.needs.energy <= needsCfg.energy.lowThreshold
    ) {
      state.needs.pendingExhaustionPopup = true;
      state.needs.energy = Math.min(100, state.needs.energy + 35);
      upsertMoodlet(state.needs, {
        id: 'debuff_exhausted_passout',
        label: '徹夜昏沉',
        grantedAtMin: state.worldMinutes,
        expiresAtMin: state.worldMinutes + 360,
        checkBonusDelta: -1,
      });
      state.eventLog.push({
        worldMinutes: state.worldMinutes,
        dateKey: state.clock.dateKey,
        timeHHMM: state.clock.timeHHMM,
        code: 'EXHAUSTION_PASS_OUT_RECOVERED',
      });
    }
  }
}

/**
 * Appointment Guard (`T10`): Prevents starting non-salon actions that would overrun
 * a scheduled appointment start time; prompts returning cleanly to `spa_hq`.
 */
function checkAppointmentGuard(
  state: GameState,
  actionDurationMinutes: number
): ScheduledAppointment | null {
  if (actionDurationMinutes <= 0) return null;
  const nextEnd = state.worldMinutes + actionDurationMinutes;
  const blocking = state.appointments.find(
    (a) =>
      a.status === 'scheduled' &&
      a.startWorldMin >= state.worldMinutes - 15 &&
      a.startWorldMin < nextEnd
  );
  return blocking ?? null;
}

/**
 * Create an initial GameState anchored on `Apr 01 (Mon) 08:00` (`T01`)
 * strictly driven by `registry/*.json`.
 */
export function createInitialGameState(
  registries: RegistryBundle,
  seed = 20261129
): GameState {
  const cal = registries.gameplay.calendarAndTime;
  const startWorldMinutes = cal.startHour * 60 + cal.startMinute;
  const clock = decomposeWorldMinutes(startWorldMinutes, seed, cal);

  const initialVenueId = cal.initialUnlockedVenues[0] ?? 'ginza_boss_loft';
  const startVenue = getVenue(registries.venues.venues, initialVenueId) ?? registries.venues.venues[0];

  const protagonistStats: Record<string, { rank: number; xp: number }> = {};
  for (const s of registries.gameplay.socialCheck.stats) {
    protagonistStats[s.id] = { rank: s.initialRank, xp: 0 };
  }

  const endurancePool = Object.values(registries.gameplay.sessionMechanics.arousalGauge.enduranceCapByTier);
  const tierIds = registries.gameplay.sessionMechanics.affinityTiers.map((t) => t.id);
  const tagIds = registries.gameplay.sessionMechanics.somaticTags.map((t) => t.id);

  const npcs: Record<string, NpcRuntimeState> = {};
  for (const rawNpc of registries.characters.npcs) {
    if (rawNpc.npcType === 'extra') continue;
    const npc = rawNpc as NamedNpcEntry;
    const { hiddenSliders, sliderShiftCounts } = createInitialHiddenSliders(
      registries.gameplay.relationships
    );
    const somaticSensitivity: Record<string, string> = {};
    for (const tagId of tagIds) {
      const h = fnv1a32(`${npc.id}:${tagId}`);
      somaticSensitivity[tagId] = tierIds[h % tierIds.length] ?? 'normal';
    }
    const endIdx = fnv1a32(`${npc.id}:endurance`) % Math.max(1, endurancePool.length);

    npcs[npc.id] = {
      npcId: npc.id,
      npcType: npc.npcType,
      met: false,
      affinityPoints: 0,
      affinityStage: 0,
      sessionCount: 0,
      lastWarmIntroMin: null,
      giftsGivenDayKey: null,
      giftsCountOnDay: 0,
      hiddenSliders,
      sliderShiftCounts,
      somaticSensitivity,
      enduranceCap: endurancePool[endIdx] ?? 8,
    };
  }

  const rng = createRng(seed);
  const npcPresence = computeWorldPresence(
    startWorldMinutes,
    clock,
    [],
    registries.characters,
    registries.venues,
    registries.gameplay
  );

  const initialHomeBuild = serializeHomeBuildState(
    createHomeLoftPresetState('loft_standard'),
    'loft_standard'
  );
  const initialStarStatus = computeSalonStarStatus(
    { unlockedRoomUpgrades: [] },
    initialHomeBuild,
    registries.gameplay.salonOperations.modularRoomUpgrades
  );

  return {
    seed,
    rngState: rng.state(),
    worldMinutes: startWorldMinutes,
    clock,
    openingPhase: 'bedroom_only',
    location: {
      venueId: startVenue.id,
      zoneId: getDefaultZoneId(startVenue),
    },
    unlockedVenues: [...cal.initialUnlockedVenues],
    needs: createInitialNeedsState(registries.gameplay.protagonistNeeds),
    economy: {
      cash: registries.gameplay.salonOperations.startingCash,
      reputation: 0,
      remainingDebt: registries.gameplay.salonOperations.debtAndEquity.totalPrincipal,
      paidThisMonth: 0,
      debtTrancheStage: 0,
      assessmentsCompleted: 0,
      missedAssessmentsCount: 0,
    },
    salon: {
      unlockedRoomUpgrades: [],
      unlockedTreatmentFamilies: [],
      starRating: initialStarStatus.starRating,
      starScore: initialStarStatus.starScore,
    },
    physique: createInitialPhysiqueState(registries.gameplay),
    agency: createInitialAgencyState(seed, registries.gameplay),
    activeGig: null,
    protagonistStats,
    inventory: { key_spa_deed: 1 },
    shopPurchaseDayKey: clock.dateKey,
    shopDailyPurchases: {},
    npcs,
    npcPresence,
    phoneInbox: [],
    unreadPhoneCount: 0,
    appointments: [],
    activeTriggers: [],
    activeSession: null,
    homeBuild: initialHomeBuild,
    metrics: {
      loftSettledAndHqInspected: 0,
      bookedSessionsCompleted: 0,
      totalSliderMicroShifts: 0,
      creditorWarningsTriggered: 0,
      entranceCrossingsTriggered: 0,
      appointmentGuardsTriggered: 0,
      careerShiftsCompleted: 0,
      agencyBountiesCompleted: 0,
      physiquePortraitsCount: 0,
    },
    completedQuests: [],
    unlockedAchievements: [],
    eventLog: [
      {
        worldMinutes: startWorldMinutes,
        dateKey: clock.dateKey,
        timeHHMM: clock.timeHHMM,
        code: 'OPENING_LOFT_ARRIVAL',
      },
    ],
  };
}

/**
 * Pure deterministic reducer advancing the real-calendar 15-minute GameState.
 */
export function dispatchGameAction(
  prevState: GameState,
  action: GameAction,
  registries: RegistryBundle
): ActionResult {
  const state: GameState = structuredClone(prevState);
  const rng = createRng(state.rngState);
  const cal = registries.gameplay.calendarAndTime;
  const dur = cal.durationsMinutes;
  const needsCfg = registries.gameplay.protagonistNeeds;
  const venues = registries.venues.venues;

  const advanceTime = (mins: number, isSleeping = false): void => {
    advanceWorldMinutesPipeline(state, mins, isSleeping, rng, registries);
  };

  const commit = (
    ok: boolean,
    reason?: string,
    extra?: {
      guardCode?: 'APPOINTMENT_WAITING_GUARD';
      appointmentId?: string;
      socialCheck?: SocialCheckResult;
    }
  ): ActionResult => {
    state.rngState = rng.state();
    if (ok) {
      evaluateQuests(state, registries);
      const newlyUnlocked = evaluateAchievements(state);
      for (const achievementId of newlyUnlocked) {
        state.eventLog.push({
          worldMinutes: state.worldMinutes,
          dateKey: state.clock.dateKey,
          timeHHMM: state.clock.timeHHMM,
          code: 'ACHIEVEMENT_UNLOCKED',
          detail: { achievementId },
        });
      }
      return extra ? { state, ok: true, ...extra } : { state, ok: true };
    }
    return {
      state: prevState,
      ok: false,
      ...(reason !== undefined ? { reason } : {}),
      ...extra,
    };
  };

  // Active session gate
  if (state.activeSession && !state.activeSession.finished) {
    if (action.type === 'PLAY_SESSION_ACTION') {
      const res = playType1SessionAction(
        state,
        action.actionId,
        action.implementItemId,
        rng,
        registries,
        advanceTime
      );
      return res.ok ? commit(true) : commit(false, res.reason);
    }
    if (action.type === 'FINISH_VIGNETTE_SESSION') {
      const res = finishVignetteSession(state, action.tipChoice, rng, registries, advanceTime);
      return res.ok ? commit(true) : commit(false, res.reason);
    }
    return commit(false, 'Finish the active salon session first.');
  }

  // Active career gig gate
  if (state.activeGig && !state.activeGig.finished) {
    if (action.type === 'PLAY_CAREER_GIG_TURN') {
      const res = playCareerGigTurn(
        state,
        action.actionId,
        action.boostItemId,
        rng,
        registries,
        advanceTime
      );
      return res.ok
        ? commit(true, undefined, res.socialCheck ? { socialCheck: res.socialCheck } : undefined)
        : commit(false, res.reason);
    }
    return commit(false, 'Finish the active career gig first.');
  }

  switch (action.type) {
    case 'DISMISS_EXHAUSTION_POPUP': {
      state.needs.pendingExhaustionPopup = false;
      return commit(true);
    }

    case 'SET_ALARM': {
      const aligned = Math.floor(action.alarmMinuteOfDay / 15) * 15;
      if (aligned < 0 || aligned >= 1440) {
        return commit(false, 'Alarm minuteOfDay must be within 00:00..23:45.');
      }
      state.needs.alarmMinuteOfDay = aligned;
      return commit(true);
    }

    case 'SETTLE_LOFT_AND_INSPECT_HQ': {
      if (state.openingPhase !== 'bedroom_only') {
        return commit(false, 'Loft settling and HQ inspection already done.');
      }
      state.openingPhase = 'hq_inspected';
      state.metrics.loftSettledAndHqInspected = 1;
      for (const v of venues) {
        if (isAlphaActiveVenue(v) && (v.accessTier === 'starter' || v.accessTier === 'public')) {
          if (!state.unlockedVenues.includes(v.id)) state.unlockedVenues.push(v.id);
        }
      }
      if (!state.unlockedVenues.includes('spa_hq')) {
        state.unlockedVenues.push('spa_hq');
      }
      advanceTime(30, false);
      state.eventLog.push({
        worldMinutes: state.worldMinutes,
        dateKey: state.clock.dateKey,
        timeHHMM: state.clock.timeHHMM,
        code: 'OPENING_HQ_INSPECTED',
      });
      return commit(true);
    }

    case 'MOVE_ZONE': {
      const curVenue = getVenue(venues, state.location.venueId);
      if (!curVenue) return commit(false, 'Current venue missing.');
      const targetZone = curVenue.zones.find((z) => z.id === action.targetZoneId);
      if (!targetZone) return commit(false, `Zone '${action.targetZoneId}' not in current venue.`);
      state.location.zoneId = targetZone.id;
      advanceTime(dur.sameBuildingRoomSwitch, false);
      return commit(true);
    }

    case 'SWITCH_HOME_SALON_CORRIDOR': {
      if (state.openingPhase === 'bedroom_only') {
        return commit(false, 'Settle your loft bedroom and inspect the salon HQ first.');
      }
      const curId = state.location.venueId;
      if (curId !== 'ginza_boss_loft' && curId !== 'spa_hq') {
        return commit(
          false,
          'Home-salon corridor switch is only available inside ginza_boss_loft or spa_hq.'
        );
      }
      const targetVenueId = curId === 'ginza_boss_loft' ? 'spa_hq' : 'ginza_boss_loft';
      const dstVenue = getVenue(venues, targetVenueId);
      if (!dstVenue) return commit(false, `Unknown venue '${targetVenueId}'.`);
      if (!state.unlockedVenues.includes(dstVenue.id)) {
        state.unlockedVenues.push(dstVenue.id);
      }
      state.location = { venueId: dstVenue.id, zoneId: getDefaultZoneId(dstVenue) };
      return commit(true);
    }

    case 'MOVE_VENUE': {
      if (state.openingPhase === 'bedroom_only') {
        return commit(false, 'Settle your loft bedroom and inspect the salon HQ first.');
      }
      const curVenue = getVenue(venues, state.location.venueId);
      const dstVenue = getVenue(venues, action.targetVenueId);
      if (!curVenue || !dstVenue) return commit(false, `Unknown venue '${action.targetVenueId}'.`);
      if (!isAlphaActiveVenue(dstVenue)) {
        return commit(false, `Venue '${dstVenue.id}' is deferred to Beta.`);
      }
      if (!state.unlockedVenues.includes(dstVenue.id)) {
        return commit(false, `Venue '${dstVenue.id}' is locked.`);
      }
      if (curVenue.id === dstVenue.id) return commit(true);

      const plan = calculateTravelPlan(curVenue, dstVenue, state.clock, Boolean(action.useTaxi), cal);
      if (!plan.available) {
        return commit(false, plan.reason);
      }
      if (plan.fare > 0 && state.economy.cash < plan.fare) {
        return commit(false, `Insufficient cash for taxi fare (¥${plan.fare}).`);
      }

      const guardAppt = dstVenue.id !== 'spa_hq' ? checkAppointmentGuard(state, plan.minutes) : null;
      if (guardAppt) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(
          false,
          `Upcoming salon appointment at ${decomposeWorldMinutes(guardAppt.startWorldMin, state.seed, cal).timeHHMM}; return to spa_hq first.`,
          { guardCode: 'APPOINTMENT_WAITING_GUARD', appointmentId: guardAppt.appointmentId }
        );
      }

      const arrivalMinOfDay = (state.clock.minuteOfDay + plan.minutes) % cal.minutesPerDay;
      if (!isVenueOpenAt(dstVenue, arrivalMinOfDay, cal)) {
        return commit(false, `Venue '${dstVenue.name}' is closed upon arrival.`);
      }

      state.economy.cash -= plan.fare;
      state.location = { venueId: dstVenue.id, zoneId: getDefaultZoneId(dstVenue) };
      advanceTime(plan.minutes, false);
      return commit(true);
    }

    case 'RETURN_TO_SALON_FOR_APPOINTMENT': {
      const appt = state.appointments.find((a) => a.appointmentId === action.appointmentId);
      if (!appt || appt.status !== 'scheduled') {
        return commit(false, 'Scheduled appointment not found.');
      }
      const curVenue = getVenue(venues, state.location.venueId);
      const hqVenue = getVenue(venues, 'spa_hq');
      if (!curVenue || !hqVenue) return commit(false, 'Salon venue missing.');

      const isCorridor = isHomeSalonCorridorPair(curVenue.id, hqVenue.id) || curVenue.id === hqVenue.id;
      let travelPlan: { available: boolean; minutes: number; fare: number; reason?: string } =
        isCorridor
          ? { available: true, minutes: 0, fare: 0 }
          : calculateTravelPlan(curVenue, hqVenue, state.clock, false, cal);
      if (!travelPlan.available && state.economy.cash >= cal.transitAndTaxi.taxiNightFare) {
        travelPlan = calculateTravelPlan(curVenue, hqVenue, state.clock, true, cal);
      }
      if (!travelPlan.available) return commit(false, travelPlan.reason);
      if (travelPlan.fare > 0 && state.economy.cash < travelPlan.fare) {
        return commit(false, 'Insufficient cash for emergency taxi back to salon.');
      }

      state.economy.cash -= travelPlan.fare;
      state.location = { venueId: 'spa_hq', zoneId: getDefaultZoneId(hqVenue) };
      if (travelPlan.minutes > 0) advanceTime(travelPlan.minutes, false);

      // Wait cleanly at lobby if still earlier than appointment start
      if (state.worldMinutes < appt.startWorldMin) {
        const waitMins = Math.min(180, appt.startWorldMin - state.worldMinutes);
        if (waitMins > 0) advanceTime(waitMins, false);
      }
      return commit(true);
    }

    case 'PERFORM_VENUE_FREE_ACTION': {
      const curVenue = getVenue(venues, state.location.venueId);
      if (!curVenue?.freeAction) return commit(false, 'Current venue has no free action.');
      const guard = checkAppointmentGuard(state, 15);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Booked client is waiting at the salon.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const eff = curVenue.freeAction.effect;
      if (eff.includes('xp_tech')) grantStatXp(state.protagonistStats, 'tech', 1, registries.gameplay.socialCheck);
      if (eff.includes('xp_talk')) grantStatXp(state.protagonistStats, 'talk', 1, registries.gameplay.socialCheck);
      if (eff.includes('xp_dom')) grantStatXp(state.protagonistStats, 'dom', 1, registries.gameplay.socialCheck);
      if (eff.includes('recover_focus')) state.needs.tension = Math.max(0, state.needs.tension - 8);
      advanceTime(15, false);
      return commit(true);
    }

    case 'EAT_MEAL': {
      const cost = cal.hospitalityCosts[action.mealType];
      if (cost === undefined) return commit(false, `Unknown meal '${action.mealType}'.`);
      if (state.economy.cash < cost) return commit(false, 'Insufficient cash for meal.');
      const guard = checkAppointmentGuard(state, dur.sitDownMeal);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent; return to salon before dining.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }

      state.economy.cash -= cost;
      advanceTime(dur.sitDownMeal, false);
      state.needs.satiety = Math.min(100, state.needs.satiety + needsCfg.satiety.mealGain);
      const mealFat = registries.gameplay.protagonistPhysique?.mealFatDeltas[action.mealType] ?? 0;
      if (mealFat !== 0) {
        applyPhysiqueDelta(state.physique, 0, mealFat, registries.gameplay);
      }
      upsertMoodlet(state.needs, {
        id: 'buff_well_fed',
        label: '飽足滿足',
        grantedAtMin: state.worldMinutes,
        expiresAtMin: state.worldMinutes + 360,
        checkBonusDelta: 1,
      });
      return commit(true);
    }

    case 'SHOWER_AT_LOFT': {
      if (state.location.venueId !== 'ginza_boss_loft' && state.location.venueId !== 'spa_hq') {
        return commit(false, 'Shower requires loft or salon bathroom access.');
      }
      const guard = checkAppointmentGuard(state, dur.loftShower);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Client arriving now.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      advanceTime(dur.loftShower, false);
      state.needs.hygiene = needsCfg.hygiene.showerSetTo;
      state.needs.tension = Math.max(0, state.needs.tension - needsCfg.tension.showerRelief);
      upsertMoodlet(state.needs, {
        id: 'buff_fresh_clean',
        label: '清爽潔淨',
        grantedAtMin: state.worldMinutes,
        expiresAtMin: state.worldMinutes + 240,
      });
      return commit(true);
    }

    case 'SOAK_AT_SENTO': {
      if (state.location.venueId !== 'canal_sento') {
        return commit(false, 'Move to canal_sento to soak.');
      }
      const guard = checkAppointmentGuard(state, dur.sentoBathSoak);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent; return to salon.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const cost = 600;
      if (state.economy.cash < cost) return commit(false, 'Insufficient cash for bathhouse entry.');
      state.economy.cash -= cost;
      advanceTime(dur.sentoBathSoak, false);
      state.needs.hygiene = needsCfg.hygiene.bathSetTo;
      state.needs.energy = Math.min(100, state.needs.energy + 12);
      state.needs.tension = Math.max(0, state.needs.tension - needsCfg.tension.bathRelief);
      upsertMoodlet(state.needs, {
        id: 'buff_sento_glow',
        label: '錢湯舒暢',
        grantedAtMin: state.worldMinutes,
        expiresAtMin: state.worldMinutes + 360,
        statBonus: { talk: 1 },
      });
      return commit(true);
    }

    case 'SOLO_UNWIND': {
      if (state.location.venueId !== 'ginza_boss_loft') {
        return commit(false, 'Solo private unwind is only available in your loft.');
      }
      const guard = checkAppointmentGuard(state, dur.soloUnwind);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      advanceTime(dur.soloUnwind, false);
      state.needs.tension = Math.max(0, state.needs.tension - needsCfg.tension.soloUnwindRelief);
      state.needs.hygiene = Math.max(0, state.needs.hygiene - 12);
      return commit(true);
    }

    case 'SCROLL_PHONE': {
      const guard = checkAppointmentGuard(state, dur.phoneScroll);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Booked client awaiting.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      advanceTime(dur.phoneScroll, false);
      state.needs.tension = Math.max(0, state.needs.tension - 4);
      return commit(true);
    }

    case 'PRACTICE_TECHNIQUE': {
      if (state.location.venueId !== 'spa_hq' && state.location.venueId !== 'ginza_boss_loft') {
        return commit(false, 'Practice techniques inside spa_hq or your loft.');
      }
      const guard = checkAppointmentGuard(state, dur.selfPractice);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Cannot practice 60m right before a scheduled appointment.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      advanceTime(dur.selfPractice, false);
      state.needs.energy = Math.max(0, state.needs.energy - 8);
      grantStatXp(state.protagonistStats, 'tech', 1, registries.gameplay.socialCheck);
      return commit(true);
    }

    case 'SHORT_NAP': {
      const curVenue = getVenue(venues, state.location.venueId);
      if (!curVenue?.sleepAllowed) return commit(false, 'Cannot nap in a public street venue.');
      const guard = checkAppointmentGuard(state, dur.shortNap);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment starts before nap would finish.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      advanceTime(dur.shortNap, true);
      state.needs.energy = Math.min(100, state.needs.energy + needsCfg.energy.shortNapGain);
      return commit(true);
    }

    case 'WAIT_MINUTES': {
      const step = cal.stepMinutes;
      const mins = Math.max(step, Math.ceil(action.minutes / step) * step);
      const guard = checkAppointmentGuard(state, mins);
      if (guard && state.location.venueId !== 'spa_hq') {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent; return to spa_hq instead of waiting elsewhere.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      advanceTime(mins, false);
      return commit(true);
    }

    case 'SLEEP_AT_VENUE': {
      const curVenue = getVenue(venues, state.location.venueId);
      const lodging = action.lodgingType ?? 'free_home';
      if (lodging === 'free_home') {
        if (!curVenue?.sleepAllowed) {
          return commit(false, 'Need loft/salon bed or paid lodging to sleep overnight.');
        }
      } else {
        const cost = cal.hospitalityCosts[lodging];
        if (state.economy.cash < cost) return commit(false, 'Insufficient cash for lodging.');
        state.economy.cash -= cost;
      }

      // Compute natural wake-up time based on preset alarm vs upcoming appointment lead (`T07`)
      const mOfDay = state.clock.minuteOfDay;
      const alarmMod = state.needs.alarmMinuteOfDay;
      let targetWakeWorldMin: number;
      if (mOfDay >= alarmMod) {
        // Evening/late-night before midnight -> wake at next morning's alarm
        const minsUntilMidnight = cal.minutesPerDay - mOfDay;
        targetWakeWorldMin = state.worldMinutes + minsUntilMidnight + alarmMod;
      } else {
        // After midnight (e.g. 01:30 -> 08:00), or daytime catch-up sleep
        const diffToAlarm = alarmMod - mOfDay;
        targetWakeWorldMin =
          diffToAlarm >= 180
            ? state.worldMinutes + diffToAlarm
            : state.worldMinutes + needsCfg.defaultTargetSleepMinutes;
      }

      // Auto-adjust wake alarm earlier if an upcoming morning appointment needs preAppointmentWakeLeadMinutes
      const nextAppt = state.appointments
        .filter((a) => a.status === 'scheduled' && a.startWorldMin > state.worldMinutes)
        .sort((a, b) => a.startWorldMin - b.startWorldMin)[0];
      if (nextAppt) {
        const apptWake = Math.max(
          state.worldMinutes + 60,
          nextAppt.startWorldMin - needsCfg.preAppointmentWakeLeadMinutes
        );
        if (apptWake < targetWakeWorldMin) {
          targetWakeWorldMin = apptWake;
        }
      }

      const sleepMinutes = Math.max(
        60,
        Math.floor((targetWakeWorldMin - state.worldMinutes) / cal.stepMinutes) * cal.stepMinutes
      );
      advanceTime(sleepMinutes, true);

      if (sleepMinutes < 300) {
        upsertMoodlet(state.needs, {
          id: 'debuff_sleep_deprived',
          label: '睡眠不足',
          grantedAtMin: state.worldMinutes,
          expiresAtMin: state.worldMinutes + 360,
          checkBonusDelta: -1,
        });
      }
      return commit(true);
    }

    case 'PURCHASE_ROOM_UPGRADE': {
      if (state.openingPhase === 'bedroom_only') {
        return commit(false, 'Inspect salon HQ before purchasing room renovations.');
      }
      const upg = registries.gameplay.salonOperations.modularRoomUpgrades.find(
        (u) => u.id === action.upgradeId
      );
      if (!upg) return commit(false, `Unknown room upgrade '${action.upgradeId}'.`);
      if (state.salon.unlockedRoomUpgrades.includes(upg.id)) {
        return commit(false, `Upgrade '${upg.id}' already unlocked.`);
      }
      if (state.economy.cash < upg.cost) return commit(false, `Insufficient cash (need ¥${upg.cost}).`);

      const wasSalonOpen = state.openingPhase === 'salon_open';
      state.economy.cash -= upg.cost;
      state.economy.reputation += upg.repBonus;
      state.salon.unlockedRoomUpgrades.push(upg.id);
      if (
        upg.unlocksTreatmentFamily &&
        !state.salon.unlockedTreatmentFamilies.includes(upg.unlocksTreatmentFamily)
      ) {
        state.salon.unlockedTreatmentFamilies.push(upg.unlocksTreatmentFamily);
        state.openingPhase = 'salon_open';
      }
      if (
        !wasSalonOpen &&
        state.openingPhase === 'salon_open' &&
        !state.phoneInbox.some((m) => m.kind === 'booking_request' && m.status === 'pending') &&
        state.salon.unlockedTreatmentFamilies.length > 0
      ) {
        const namedNpcs = registries.characters.npcs.filter(
          (n): n is NamedNpcEntry => n.npcType === 'romanceable' || n.npcType === 'supporting'
        );
        const caller =
          namedNpcs.find((n) => n.npcType === 'supporting') ?? namedNpcs[0];
        if (caller) {
          const durationMin = getSessionDuration(caller.npcType, registries.gameplay);
          const leadMin = registries.gameplay.bookingAndRoutines.calendarSlotRules.minLeadMinutes;
          const baseAligned = Math.ceil((state.worldMinutes + leadMin) / 30) * 30;
          for (let stepIdx = 0; stepIdx < 96; stepIdx++) {
            const candStart = baseAligned + stepIdx * 30;
            const candClock = decomposeWorldMinutes(candStart, state.seed, cal);
            if (candClock.minuteOfDay < 570 || candClock.minuteOfDay > 1410) continue;
            const playerBusy = state.appointments.some(
              (a) =>
                a.status === 'scheduled' &&
                !(candStart + durationMin <= a.startWorldMin || candStart >= a.endWorldMin)
            );
            if (playerBusy) continue;
            const npcFree = isNpcAvailableForWindow(
              caller.id,
              candStart,
              durationMin,
              state.seed,
              state.appointments,
              registries.characters,
              registries.venues,
              registries.gameplay,
              decomposeWorldMinutes
            );
            if (!npcFree) continue;
            state.phoneInbox.push({
              messageId: `msg_opening_${state.worldMinutes}`,
              kind: 'booking_request',
              npcId: caller.id,
              npcType: caller.npcType,
              unread: true,
              receivedAtMin: state.worldMinutes,
              expiresAtMin:
                state.worldMinutes + registries.gameplay.bookingAndRoutines.phoneReplyWindowMinutes,
              proposedStartMin: candStart,
              durationMin,
              familyId: state.salon.unlockedTreatmentFamilies[0],
              status: 'pending',
            });
            state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
            break;
          }
        }
      }
      const starStatus = computeSalonStarStatus(
        state.salon,
        state.homeBuild,
        registries.gameplay.salonOperations.modularRoomUpgrades
      );
      state.salon.starRating = starStatus.starRating;
      state.salon.starScore = starStatus.starScore;

      state.eventLog.push({
        worldMinutes: state.worldMinutes,
        dateKey: state.clock.dateKey,
        timeHHMM: state.clock.timeHHMM,
        code: 'ROOM_UPGRADE_UNLOCKED',
        detail: {
          upgradeId: upg.id,
          starRating: starStatus.starRating,
          starScore: starStatus.starScore,
        },
      });
      return commit(true);
    }

    case 'BUY_ITEM': {
      const item = registries.gameplay.items.catalog.find((i) => i.id === action.itemId);
      if (!item || item.price <= 0) return commit(false, `Item '${action.itemId}' cannot be bought.`);
      const guard = checkAppointmentGuard(state, dur.quickGreetOrShop);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent; return to salon.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const boughtToday = state.shopDailyPurchases[item.id] ?? 0;
      if (boughtToday >= item.dailyStock) return commit(false, `Daily stock exhausted for '${item.id}'.`);
      if (state.economy.cash < item.price) return commit(false, 'Insufficient cash.');

      state.economy.cash -= item.price;
      state.shopDailyPurchases[item.id] = boughtToday + 1;
      state.inventory[item.id] = (state.inventory[item.id] ?? 0) + 1;
      advanceTime(dur.quickGreetOrShop, false);
      return commit(true);
    }

    case 'USE_CONSUMABLE_ITEM': {
      if ((state.inventory[action.itemId] ?? 0) <= 0) {
        return commit(false, `Item '${action.itemId}' not in inventory.`);
      }
      const item = registries.gameplay.items.catalog.find((i) => i.id === action.itemId);
      if (!item || item.category !== 'food') {
        return commit(false, 'Only food consumables can be used directly outside sessions.');
      }
      state.inventory[action.itemId] -= 1;
      if (item.effects?.energyGain) {
        state.needs.energy = Math.min(100, state.needs.energy + item.effects.energyGain);
      }
      if (item.effects?.satietyGain) {
        state.needs.satiety = Math.min(100, state.needs.satiety + item.effects.satietyGain);
      }
      if (item.effects?.hygieneGain) {
        state.needs.hygiene = Math.min(100, state.needs.hygiene + item.effects.hygieneGain);
      }
      if (item.effects?.tensionDelta) {
        state.needs.tension = Math.max(0, Math.min(100, state.needs.tension + item.effects.tensionDelta));
      }
      if (item.effects?.checkBonusGain) {
        state.needs.prayerLuckUntilMin = state.worldMinutes + 720;
      }
      if (action.itemId === 'food_herbal_tea') {
        applyPhysiqueDelta(state.physique, 0, -1.5, registries.gameplay);
      } else if (action.itemId === 'food_bento_box') {
        applyPhysiqueDelta(state.physique, 0.5, 2.0, registries.gameplay);
      }
      return commit(true);
    }

    case 'CHAT_WITH_NPC': {
      const npc = state.npcs[action.npcId];
      if (!npc) return commit(false, `Unknown NPC '${action.npcId}'.`);
      const pres = state.npcPresence[action.npcId];
      if (!pres || pres.venueId !== state.location.venueId) {
        return commit(false, 'Target NPC is not present at your current venue right now.');
      }

      const chatMins = action.depth === 'coffee' ? dur.coffeeChat : dur.quickGreetOrShop;
      const guard = checkAppointmentGuard(state, chatMins);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Booked client waiting; cannot start long chat right now.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }

      let boostDieKind: BoostDieKind | null = null;
      if (action.boostItemId && (state.inventory[action.boostItemId] ?? 0) > 0) {
        const boostItem = registries.gameplay.items.catalog.find((i) => i.id === action.boostItemId);
        boostDieKind = resolveItemBoostDieKind(boostItem);
        if (boostDieKind) {
          state.inventory[action.boostItemId] = Math.max(
            0,
            (state.inventory[action.boostItemId] ?? 0) - 1
          );
        }
      }

      npc.met = true;
      const statId = action.tone === 'professional' ? 'tech' : action.tone === 'teasing' ? 'dom' : 'talk';
      const statRank = state.protagonistStats[statId]?.rank ?? 1;
      const bonus = computeCheckModifiersFromNeeds(
        state.needs,
        statId,
        state.worldMinutes,
        registries.gameplay
      );

      const check = rollSocialCheck(
        rng,
        statRank,
        bonus,
        action.difficulty ?? 'normal',
        registries.gameplay.socialCheck,
        boostDieKind,
        state.clock.elapsedDays
      );
      addAffinityPoints(npc, check.affinityDelta, registries.gameplay.relationships);
      grantStatXp(state.protagonistStats, statId, action.depth === 'coffee' ? 2 : 1, registries.gameplay.socialCheck);

      const toneDeltas: Record<string, number> =
        action.tone === 'teasing'
          ? { verbalTone: -1, powerLead: 1, teaseTension: 1 }
          : action.tone === 'professional'
            ? { bondNature: -1, trustExposure: 1, exteriorStyle: -1 }
            : { verbalTone: 1, bondNature: 1, trustExposure: 1 };
      const shifted = applyPervasiveMicroShift(
        npc,
        toneDeltas,
        'chat',
        registries.gameplay.relationships
      );
      state.metrics.totalSliderMicroShifts += shifted;

      advanceTime(chatMins, false);
      return commit(true, undefined, { socialCheck: check });
    }

    case 'GIFT_ITEM_TO_NPC': {
      const npc = state.npcs[action.npcId];
      if (!npc) return commit(false, `Unknown NPC '${action.npcId}'.`);
      if (npc.giftsGivenDayKey !== state.clock.dateKey) {
        npc.giftsGivenDayKey = state.clock.dateKey;
        npc.giftsCountOnDay = 0;
      }
      if (npc.giftsCountOnDay >= registries.gameplay.items.dailyGiftLimitPerCharacter) {
        return commit(false, 'Daily gift limit reached for this character.');
      }
      if ((state.inventory[action.itemId] ?? 0) <= 0) return commit(false, 'Gift item not in inventory.');
      const item = registries.gameplay.items.catalog.find((i) => i.id === action.itemId);
      if (!item || item.category !== 'gift') return commit(false, 'Item is not a gift.');

      state.inventory[action.itemId] -= 1;
      npc.met = true;
      npc.giftsCountOnDay += 1;
      addAffinityPoints(npc, item.effects?.affinityGain ?? 1, registries.gameplay.relationships);
      const shifted = applyPervasiveMicroShift(
        npc,
        { bondNature: 1, trustExposure: 1, possessiveness: 1 },
        'chat',
        registries.gameplay.relationships
      );
      state.metrics.totalSliderMicroShifts += shifted;
      return commit(true);
    }

    case 'MARK_PHONE_READ': {
      const msg = state.phoneInbox.find((m) => m.messageId === action.messageId);
      if (!msg) return commit(false, 'Message not found.');
      msg.unread = false;
      state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
      return commit(true);
    }

    case 'ACCEPT_PHONE_BOOKING': {
      const msg = state.phoneInbox.find((m) => m.messageId === action.messageId);
      if (!msg || msg.kind !== 'booking_request' || msg.status !== 'pending' || !msg.npcId || !msg.proposedStartMin || !msg.familyId) {
        return commit(false, 'Pending booking message not found or expired.');
      }
      const npc = state.npcs[msg.npcId];
      if (!npc) return commit(false, 'Caller NPC invalid.');
      const duration = msg.durationMin ?? getSessionDuration(npc.npcType, registries.gameplay);
      if (msg.proposedStartMin <= state.worldMinutes) {
        msg.status = 'expired';
        msg.unread = false;
        state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
        return commit(false, 'Proposed booking time already passed.');
      }

      msg.status = 'accepted';
      msg.unread = false;
      state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
      npc.met = true;

      state.appointments.push({
        appointmentId: `appt_${msg.proposedStartMin}_${msg.npcId}`,
        venueId: 'spa_hq',
        npcId: msg.npcId,
        npcType: npc.npcType,
        startWorldMin: msg.proposedStartMin,
        endWorldMin: msg.proposedStartMin + duration,
        familyId: msg.familyId,
        sourceChannel: 'inbound_phone',
        status: 'scheduled',
      });
      return commit(true);
    }

    case 'COUNTER_PROPOSE_BOOKING': {
      const msg = state.phoneInbox.find((m) => m.messageId === action.messageId);
      if (!msg || msg.kind !== 'booking_request' || msg.status !== 'pending' || !msg.npcId || !msg.familyId) {
        return commit(false, 'Pending booking message not found.');
      }
      const npc = state.npcs[msg.npcId];
      if (!npc) return commit(false, 'Caller NPC invalid.');
      const duration = msg.durationMin ?? getSessionDuration(npc.npcType, registries.gameplay);
      const check = validateProposedBookingWindow(
        state,
        msg.npcId,
        action.newStartWorldMin,
        duration,
        action.jointPartnerNpcId,
        registries
      );
      if (!check.ok) return commit(false, check.reason);

      msg.status = 'countered';
      msg.unread = false;
      state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
      npc.met = true;

      const shifted = applyPervasiveMicroShift(
        npc,
        { powerLead: 1, openness: action.jointPartnerNpcId ? 2 : 0 },
        'chat',
        registries.gameplay.relationships
      );
      state.metrics.totalSliderMicroShifts += shifted;

      state.appointments.push({
        appointmentId: `appt_${action.newStartWorldMin}_${msg.npcId}`,
        venueId: 'spa_hq',
        npcId: msg.npcId,
        npcType: npc.npcType,
        startWorldMin: action.newStartWorldMin,
        endWorldMin: action.newStartWorldMin + duration,
        familyId: msg.familyId,
        sourceChannel: 'counter_proposal',
        jointPartnerNpcId: action.jointPartnerNpcId,
        status: 'scheduled',
      });
      return commit(true);
    }

    case 'DECLINE_PHONE_BOOKING': {
      const msg = state.phoneInbox.find((m) => m.messageId === action.messageId);
      if (!msg || msg.status !== 'pending') return commit(false, 'Pending message not found.');
      msg.status = 'declined';
      msg.unread = false;
      state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
      return commit(true);
    }

    case 'PROPOSE_APPOINTMENT': {
      if (state.salon.unlockedTreatmentFamilies.length === 0) {
        return commit(false, 'Unlock at least one treatment room before booking clients.');
      }
      if (!state.salon.unlockedTreatmentFamilies.includes(action.familyId)) {
        return commit(false, `Treatment family '${action.familyId}' is locked.`);
      }
      const npc = state.npcs[action.npcId];
      if (!npc) return commit(false, `Unknown NPC '${action.npcId}'.`);

      const duration = getSessionDuration(npc.npcType, registries.gameplay);
      const check = validateProposedBookingWindow(
        state,
        action.npcId,
        action.startWorldMin,
        duration,
        action.jointPartnerNpcId,
        registries
      );
      if (!check.ok) return commit(false, check.reason);

      npc.met = true;
      state.appointments.push({
        appointmentId: `appt_${action.startWorldMin}_${action.npcId}`,
        venueId: 'spa_hq',
        npcId: action.npcId,
        npcType: npc.npcType,
        startWorldMin: action.startWorldMin,
        endWorldMin: action.startWorldMin + duration,
        familyId: action.familyId,
        sourceChannel: 'direct_propose',
        jointPartnerNpcId: action.jointPartnerNpcId,
        status: 'scheduled',
      });
      const shifted = applyPervasiveMicroShift(
        npc,
        { exteriorStyle: 1, openness: action.jointPartnerNpcId ? 2 : 0 },
        'chat',
        registries.gameplay.relationships
      );
      state.metrics.totalSliderMicroShifts += shifted;
      return commit(true);
    }

    case 'CANCEL_APPOINTMENT': {
      const appt = state.appointments.find((a) => a.appointmentId === action.appointmentId);
      if (!appt || appt.status !== 'scheduled') {
        return commit(false, 'Scheduled appointment not found.');
      }
      appt.status = 'cancelled';
      applyCancellationPenalty(state, appt.npcId, registries);
      return commit(true);
    }

    case 'START_APPOINTMENT_SESSION': {
      if (state.location.venueId !== 'spa_hq') {
        return commit(false, 'Return to spa_hq before starting a booked salon session.');
      }
      const res = startAppointmentSession(
        state,
        action.appointmentId,
        action.prepItemIds ?? [],
        rng,
        registries
      );
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'PAY_DEBT': {
      const amt = Math.floor(action.amount);
      if (amt <= 0) return commit(false, 'Debt payment must be positive.');
      if (state.economy.cash < amt) return commit(false, 'Insufficient cash to pay debt.');
      const applied = Math.min(amt, state.economy.remainingDebt);
      state.economy.cash -= applied;
      state.economy.remainingDebt -= applied;
      state.economy.paidThisMonth += applied;

      const debtCfg = registries.gameplay.salonOperations.debtAndEquity;
      const totalPaid = debtCfg.totalPrincipal - state.economy.remainingDebt;
      let cumulative = 0;
      let stage = 0;
      for (const tranche of debtCfg.tranches) {
        cumulative += tranche.amount;
        if (totalPaid >= cumulative) stage = tranche.stage;
      }
      state.economy.debtTrancheStage = stage;
      return commit(true);
    }

    case 'SAVE_HOME_BUILD': {
      state.homeBuild = structuredClone(action.homeBuild);
      const starStatus = computeSalonStarStatus(
        state.salon,
        state.homeBuild,
        registries.gameplay.salonOperations.modularRoomUpgrades
      );
      state.salon.starRating = starStatus.starRating;
      state.salon.starScore = starStatus.starScore;
      return commit(true);
    }

    case 'START_AGENCY_INTERVIEW_TOUR': {
      const res = startAgencyInterviewTour(state, registries);
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'INTERVIEW_FOR_CAREER': {
      const guard = checkAppointmentGuard(state, 30);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Booked salon client waiting; return to spa_hq first.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const res = interviewForCareer(
        state,
        action.careerId,
        action.boostItemId,
        rng,
        registries,
        advanceTime
      );
      return res.ok
        ? commit(true, undefined, res.socialCheck ? { socialCheck: res.socialCheck } : undefined)
        : commit(false, res.reason);
    }

    case 'SET_PRIMARY_CAREER': {
      if (!state.agency.hiredCareerIds.includes(action.careerId)) {
        return commit(false, `Not hired for '${action.careerId}'.`);
      }
      state.agency.primaryCareerId = action.careerId;
      return commit(true);
    }

    case 'START_CAREER_GIG': {
      const careerDef = registries.gameplay.careerModules?.catalog.find(
        (c) => c.id === action.careerId
      );
      const estMins = careerDef?.shiftDurationMinutes ?? 60;
      const guard = checkAppointmentGuard(state, estMins);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Scheduled salon appointment conflicts with this shift.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const res = startCareerGig(
        state,
        action.careerId,
        action.mode ?? 'venue_shift',
        action.targetNpcId,
        action.prepItemIds ?? [],
        rng,
        registries
      );
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'PLAY_CAREER_GIG_TURN': {
      return commit(false, 'No active career gig in progress.');
    }

    case 'ACCEPT_AGENCY_BOUNTY': {
      const res = acceptAgencyBounty(state, action.bountyId, registries);
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'SHOOT_AGENCY_PORTRAIT': {
      const shootMins = registries.gameplay.agencyAndFame?.photoshootDurationMinutes ?? 45;
      const guard = checkAppointmentGuard(state, shootMins);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent; cannot start promo photoshoot.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const res = shootAgencyPortrait(state, action.boostItemId, rng, registries, advanceTime);
      return res.ok
        ? commit(true, undefined, res.socialCheck ? { socialCheck: res.socialCheck } : undefined)
        : commit(false, res.reason);
    }

    case 'UNLOCK_FAME_PERK': {
      const res = unlockFamePerk(state, action.perkId, registries);
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'TRAIN_PHYSIQUE': {
      const tDur =
        registries.gameplay.protagonistPhysique?.trainingModes[action.focus]?.durationMinutes ?? 45;
      const guard = checkAppointmentGuard(state, tDur);
      if (guard) {
        state.metrics.appointmentGuardsTriggered += 1;
        return commit(false, 'Appointment imminent; return to salon.', {
          guardCode: 'APPOINTMENT_WAITING_GUARD',
          appointmentId: guard.appointmentId,
        });
      }
      const res = trainProtagonistPhysique(state, action.focus, registries, advanceTime);
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'UNLOCK_STUDIO_ROOM': {
      const res = unlockPersonalStudioRoom(state, action.studioRoomId, registries);
      return res.ok ? commit(true) : commit(false, res.reason);
    }

    case 'APPLY_BODY_CREATOR_PROFILE': {
      setPhysiqueProfile(state.physique, action.musclePct, action.fatPct, registries.gameplay);
      state.eventLog.push({
        worldMinutes: state.worldMinutes,
        dateKey: state.clock.dateKey,
        timeHHMM: state.clock.timeHHMM,
        code: 'BODY_CREATOR_PROFILE_APPLIED',
        detail: {
          muscleMass: state.physique.muscleMass,
          bodyFat: state.physique.bodyFat,
          archetypeId: state.physique.currentArchetypeId,
          bodyId: state.physique.currentBodyId,
        },
      });
      return commit(true);
    }

    case 'TOGGLE_GOD_MODE_BUILD': {
      state.godModeBuild =
        action.enabled !== undefined ? Boolean(action.enabled) : !Boolean(state.godModeBuild);
      return commit(true);
    }

    case 'SAVE_VENUE_BUILD': {
      const cloned = structuredClone(action.buildState);
      state.venueBuilds = {
        ...(state.venueBuilds ?? {}),
        [action.venueId]: cloned,
      };
      if (action.venueId === 'ginza_boss_loft') {
        state.homeBuild = structuredClone(cloned);
      }
      if (action.venueId === 'ginza_boss_loft' || action.venueId === 'spa_hq') {
        const starStatus = computeSalonStarStatus(
          state.salon,
          state.venueBuilds.spa_hq ?? state.homeBuild,
          registries.gameplay.salonOperations.modularRoomUpgrades
        );
        state.salon.starRating = starStatus.starRating;
        state.salon.starScore = starStatus.starScore;
      }
      return commit(true);
    }

    case 'RECORD_FREE_CHAT_SUMMARY': {
      const npc = state.npcs[action.npcId];
      if (!npc) return commit(false, `Unknown NPC '${action.npcId}'.`);
      const turns = Math.max(1, Math.round(action.turns));
      const cleanSummary = action.summary.trim().slice(0, 120);
      if (cleanSummary) {
        npc.met = true;
        appendNpcMemory(
          npc,
          state.worldMinutes,
          state.location.venueId,
          'free_chat',
          `${cleanSummary} (${turns}t)`,
          `${state.clock.dateKey} 自由對話：${cleanSummary}`
        );
      }
      return commit(true);
    }

    default:
      return commit(false, 'Unsupported action.');
  }
}
