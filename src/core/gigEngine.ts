import { isAlphaActiveVenue } from './clock.ts';
import { computeCheckModifiersFromNeeds } from './needsAndBuffs.ts';
import { addAffinityPoints, applyPervasiveMicroShift } from './relationships.ts';
import { fnv1a32, type DeterministicRng } from './rng.ts';
import { appendNpcMemory } from './session.ts';
import {
  grantStatXp,
  resolveItemBoostDieKind,
  rollSocialCheck,
  type BoostDieKind,
  type SocialCheckResult,
} from './socialCheck.ts';
import type {
  ActionResult,
  ActiveAgencyBounty,
  ActiveGigState,
  CareerModuleDef,
  GameState,
  GameplayConfigRegistry,
  PhysiqueArchetypeDef,
  PhysiqueFatBand,
  PhysiqueFocusMode,
  PhysiqueMuscleBand,
  ProtagonistAgencyState,
  ProtagonistPhysiqueState,
  RegistryBundle,
  SalonStarRating,
} from './types.ts';

function clampPct(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val * 100) / 100));
}

export function resolvePhysiqueArchetype(
  muscleMass: number,
  bodyFat: number,
  gameplay: GameplayConfigRegistry
): PhysiqueArchetypeDef {
  const cfg = gameplay.protagonistPhysique;
  const fallback: PhysiqueArchetypeDef = {
    id: 'phys_athletic_std',
    muscleBand: 'mid',
    fatBand: 'lean',
    bodyId: 'B_05',
    label: '精實教練',
  };
  if (!cfg || cfg.archetypes.length === 0) return fallback;

  const muscleBand: PhysiqueMuscleBand =
    muscleMass >= cfg.muscleThresholds.high
      ? 'high'
      : muscleMass >= cfg.muscleThresholds.mid
        ? 'mid'
        : 'low';
  const fatBand: PhysiqueFatBand = bodyFat >= cfg.fatThresholdThick ? 'thick' : 'lean';

  return (
    cfg.archetypes.find((a) => a.muscleBand === muscleBand && a.fatBand === fatBand) ??
    cfg.archetypes[0] ??
    fallback
  );
}

export function createInitialPhysiqueState(
  gameplay: GameplayConfigRegistry
): ProtagonistPhysiqueState {
  const cfg = gameplay.protagonistPhysique;
  const muscleMass = cfg?.initialMuscleMass ?? 48;
  const bodyFat = cfg?.initialBodyFat ?? 28;
  const arch = resolvePhysiqueArchetype(muscleMass, bodyFat, gameplay);
  return {
    muscleMass,
    bodyFat,
    currentArchetypeId: arch.id,
    currentBodyId: arch.bodyId,
    unlockedBodyIds: [arch.bodyId],
    portraitShotBodyIds: [],
  };
}

export function applyPhysiqueDelta(
  physique: ProtagonistPhysiqueState,
  muscleDelta: number,
  fatDelta: number,
  gameplay: GameplayConfigRegistry
): void {
  if (muscleDelta === 0 && fatDelta === 0) return;
  physique.muscleMass = clampPct(physique.muscleMass + muscleDelta);
  physique.bodyFat = clampPct(physique.bodyFat + fatDelta);
  const arch = resolvePhysiqueArchetype(physique.muscleMass, physique.bodyFat, gameplay);
  physique.currentArchetypeId = arch.id;
  physique.currentBodyId = arch.bodyId;
  if (!physique.unlockedBodyIds.includes(arch.bodyId)) {
    physique.unlockedBodyIds.push(arch.bodyId);
  }
}

export function setPhysiqueProfile(
  physique: ProtagonistPhysiqueState,
  musclePct: number,
  fatPct: number,
  gameplay: GameplayConfigRegistry
): void {
  physique.muscleMass = clampPct(musclePct);
  physique.bodyFat = clampPct(fatPct);
  const arch = resolvePhysiqueArchetype(physique.muscleMass, physique.bodyFat, gameplay);
  physique.currentArchetypeId = arch.id;
  physique.currentBodyId = arch.bodyId;
  if (!physique.unlockedBodyIds.includes(arch.bodyId)) {
    physique.unlockedBodyIds.push(arch.bodyId);
  }
}

export function computeAgencyFameTier(
  famePoints: number,
  gameplay: GameplayConfigRegistry
): SalonStarRating {
  const tiers = gameplay.agencyAndFame?.fameTiers ?? [];
  let resolved: SalonStarRating = 1;
  for (const t of tiers) {
    if (famePoints >= t.minPoints && t.tier >= resolved) {
      resolved = t.tier;
    }
  }
  return resolved;
}

function buildWeeklyBountiesForWeek(
  seed: number,
  weekIndex: number,
  fameTier: SalonStarRating,
  gameplay: GameplayConfigRegistry
): ActiveAgencyBounty[] {
  const agencyCfg = gameplay.agencyAndFame;
  if (!agencyCfg || agencyCfg.bountyPool.length === 0) return [];

  const eligible = agencyCfg.bountyPool.filter((b) => b.minFameTier <= fameTier);
  const sourcePool = eligible.length > 0 ? eligible : agencyCfg.bountyPool;
  const targetCount = Math.min(agencyCfg.weeklyBountySlots, sourcePool.length);

  const scored = sourcePool
    .map((b) => ({
      id: b.id,
      hash: fnv1a32(`${seed}:agency_week_${weekIndex}:${b.id}`),
    }))
    .sort((a, b) => a.hash - b.hash);

  return scored.slice(0, targetCount).map((entry) => ({
    bountyId: entry.id,
    weekIndex,
    status: 'available',
  }));
}

export function createInitialAgencyState(
  seed: number,
  gameplay: GameplayConfigRegistry
): ProtagonistAgencyState {
  return {
    tourStarted: false,
    primaryCareerId: null,
    hiredCareerIds: [],
    famePoints: 0,
    fameTier: 1,
    unlockedPerkIds: [],
    unlockedStudioRoomIds: [],
    activeBountyWeek: 0,
    weeklyBounties: buildWeeklyBountiesForWeek(seed, 0, 1, gameplay),
  };
}

/**
 * Pure hash-based weekly bounty rotation (consumes zero calls on `state.rngState`).
 */
export function syncWeeklyAgencyBounties(
  state: GameState,
  registries: RegistryBundle
): void {
  const weekIndex = Math.floor(state.clock.elapsedDays / 7);
  if (weekIndex === state.agency.activeBountyWeek) return;
  state.agency.activeBountyWeek = weekIndex;
  state.agency.weeklyBounties = buildWeeklyBountiesForWeek(
    state.seed,
    weekIndex,
    state.agency.fameTier,
    registries.gameplay
  );
}

function findCareerDef(
  careerId: string,
  gameplay: GameplayConfigRegistry
): CareerModuleDef | undefined {
  return gameplay.careerModules?.catalog.find((c) => c.id === careerId);
}

export function startAgencyInterviewTour(
  state: GameState,
  registries: RegistryBundle
): ActionResult {
  if (state.openingPhase === 'bedroom_only') {
    return { state, ok: false, reason: 'Settle your loft bedroom first before starting the agency tour.' };
  }
  state.agency.tourStarted = true;
  const unlockTargets = registries.gameplay.careerModules?.starterInterviewUnlockedVenues ?? [];
  for (const vid of unlockTargets) {
    if (!state.unlockedVenues.includes(vid)) {
      state.unlockedVenues.push(vid);
    }
  }
  const hubId = registries.gameplay.agencyAndFame?.hubVenueId;
  if (hubId && !state.unlockedVenues.includes(hubId)) {
    state.unlockedVenues.push(hubId);
  }
  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'AGENCY_INTERVIEW_TOUR_STARTED',
  });
  return { state, ok: true };
}

export function interviewForCareer(
  state: GameState,
  careerId: string,
  boostItemId: string | undefined,
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): ActionResult {
  const career = findCareerDef(careerId, registries.gameplay);
  if (!career) {
    return { state, ok: false, reason: `Unknown career module '${careerId}'.` };
  }
  if (state.agency.hiredCareerIds.includes(career.id)) {
    return { state, ok: false, reason: `Already hired for '${career.id}'.` };
  }
  if (
    !registries.gameplay.careerModules?.allowConcurrentJobs &&
    state.agency.hiredCareerIds.length > 0
  ) {
    return { state, ok: false, reason: 'Concurrent career contracts are disabled.' };
  }
  if (state.location.venueId !== career.hiringVenueId) {
    return {
      state,
      ok: false,
      reason: `Visit '${career.hiringVenueId}' in person to interview for '${career.label}'.`,
    };
  }

  let boostDieKind: BoostDieKind | null = null;
  if (boostItemId && (state.inventory[boostItemId] ?? 0) > 0) {
    const itemDef = registries.gameplay.items.catalog.find((it) => it.id === boostItemId);
    boostDieKind = resolveItemBoostDieKind(itemDef);
    if (boostDieKind) {
      state.inventory[boostItemId] = Math.max(0, (state.inventory[boostItemId] ?? 0) - 1);
    }
  }

  const statRank = state.protagonistStats[career.primaryStat]?.rank ?? 1;
  const bonus = computeCheckModifiersFromNeeds(
    state.needs,
    career.primaryStat,
    state.worldMinutes,
    registries.gameplay
  );
  const check = rollSocialCheck(
    rng,
    statRank,
    bonus + 1,
    career.interviewDifficulty,
    registries.gameplay.socialCheck,
    boostDieKind,
    state.clock.elapsedDays
  );

  advanceTimeFn(30, false);
  grantStatXp(state.protagonistStats, career.primaryStat, 1, registries.gameplay.socialCheck);

  // First career interview or passing check grants the contract cleanly; failed secondary interview invites retry
  const autoPassFirst = state.agency.hiredCareerIds.length === 0;
  if (check.outcome === 'fail' && !autoPassFirst) {
    state.eventLog.push({
      worldMinutes: state.worldMinutes,
      dateKey: state.clock.dateKey,
      timeHHMM: state.clock.timeHHMM,
      code: 'CAREER_INTERVIEW_RETRY_NEEDED',
      detail: { careerId: career.id },
    });
    return { state, ok: true, socialCheck: check };
  }

  state.agency.tourStarted = true;
  state.agency.hiredCareerIds.push(career.id);
  if (!state.agency.primaryCareerId) {
    state.agency.primaryCareerId = career.id;
  }
  state.agency.famePoints += check.outcome === 'crit' ? 5 : 3;
  state.agency.fameTier = computeAgencyFameTier(state.agency.famePoints, registries.gameplay);

  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'CAREER_CONTRACT_SIGNED',
    detail: { careerId: career.id, fameTier: state.agency.fameTier },
  });

  return { state, ok: true, socialCheck: check };
}

export function startCareerGig(
  state: GameState,
  careerId: string,
  mode: 'venue_shift' | 'private_studio',
  targetNpcId: string | undefined,
  prepItemIds: string[],
  rng: DeterministicRng,
  registries: RegistryBundle
): ActionResult {
  if (state.activeGig && !state.activeGig.finished) {
    return { state, ok: false, reason: 'Finish the current active career gig first.' };
  }
  const career = findCareerDef(careerId, registries.gameplay);
  if (!career) {
    return { state, ok: false, reason: `Unknown career module '${careerId}'.` };
  }
  if (!state.agency.hiredCareerIds.includes(career.id)) {
    return { state, ok: false, reason: `Not yet hired for '${career.label}'.` };
  }

  const studioHosts = registries.gameplay.personalStudio?.hostVenueIds ?? [
    'ginza_boss_loft',
    'spa_hq',
  ];
  if (mode === 'private_studio') {
    if (!state.agency.unlockedStudioRoomIds.includes(career.privateStudioRoomId)) {
      return {
        state,
        ok: false,
        reason: `Unlock private studio room '${career.privateStudioRoomId}' first.`,
      };
    }
    if (!studioHosts.includes(state.location.venueId)) {
      return {
        state,
        ok: false,
        reason: 'Return to your personal studio venue before starting a private studio gig.',
      };
    }
  } else if (state.location.venueId !== career.hiringVenueId) {
    return {
      state,
      ok: false,
      reason: `Move to '${career.hiringVenueId}' before starting a '${career.label}' shift.`,
    };
  }

  const maxPrep = registries.gameplay.items.maxSessionPrepSlots;
  const chosenPrep = prepItemIds.slice(0, maxPrep);
  let prepDefenseRelax = 0;
  let turnBonus = 0;
  let initialCombo = false;

  for (const pid of chosenPrep) {
    if ((state.inventory[pid] ?? 0) <= 0) {
      return { state, ok: false, reason: `Prep item '${pid}' not in inventory.` };
    }
    const itemDef = registries.gameplay.items.catalog.find((it) => it.id === pid);
    if (!itemDef || (itemDef.category !== 'prep' && itemDef.category !== 'food')) {
      return { state, ok: false, reason: `Item '${pid}' cannot be used as gig prep.` };
    }
    state.inventory[pid] = Math.max(0, (state.inventory[pid] ?? 0) - 1);
    prepDefenseRelax += itemDef.effects?.defenseRelaxBonus ?? 0;
    turnBonus += itemDef.effects?.turnBonus ?? 0;
    if (itemDef.effects?.grantsOil) initialCombo = true;
  }

  // Match an NPC present at the venue (or specified regular client in private studio)
  let resolvedNpcId: string | null = null;
  let resolvedNpcType: 'romanceable' | 'supporting' | 'extra' = 'extra';

  if (targetNpcId && state.npcs[targetNpcId]) {
    const targetNpc = state.npcs[targetNpcId];
    if (mode === 'private_studio' && !targetNpc.met) {
      return { state, ok: false, reason: 'Meet this client before inviting them to your private studio.' };
    }
    resolvedNpcId = targetNpcId;
    resolvedNpcType = targetNpc.npcType;
  } else {
    const presentIds = Object.entries(state.npcPresence)
      .filter(([, p]) => p.venueId === state.location.venueId)
      .map(([id]) => id);
    if (presentIds.length > 0) {
      const pickedId = rng.pick(presentIds);
      const npcState = state.npcs[pickedId];
      if (npcState) {
        resolvedNpcId = pickedId;
        resolvedNpcType = npcState.npcType;
      }
    }
  }

  const perkDefenseMinus = state.agency.unlockedPerkIds.includes('perk_velvet_aura') ? 1 : 0;
  const initialDefense = Math.max(0, 3 - prepDefenseRelax - perkDefenseMinus);
  const endurance = resolvedNpcId ? (state.npcs[resolvedNpcId]?.enduranceCap ?? 8) : 8;

  // Check active accepted bounty match
  const acceptedBounty = state.agency.weeklyBounties.find((b) => {
    if (b.status !== 'accepted') return false;
    const def = registries.gameplay.agencyAndFame?.bountyPool.find((d) => d.id === b.bountyId);
    return def?.careerId === career.id;
  });
  const bountyDef = acceptedBounty
    ? registries.gameplay.agencyAndFame?.bountyPool.find((d) => d.id === acceptedBounty.bountyId)
    : undefined;

  const curBodyId = state.physique.currentBodyId;
  const matchedPhysique = bountyDef
    ? bountyDef.preferredBodyIds.includes(curBodyId)
    : career.preferredBodyIds.includes(curBodyId);

  const gig: ActiveGigState = {
    careerId: career.id,
    mode,
    venueId: state.location.venueId,
    npcId: resolvedNpcId,
    npcType: resolvedNpcType,
    turn: 0,
    maxTurns: career.maxTurns + turnBonus,
    defense: initialDefense,
    arousal: 0,
    enduranceCap: endurance,
    sweetSpotCenter: Math.max(2, endurance - 2),
    hasCombo: initialCombo,
    prepItemIds: chosenPrep,
    matchedPhysique,
    matchedBountyId: acceptedBounty?.bountyId ?? null,
    releasedCount: 0,
    lastReactionCue: matchedPhysique ? 'eyes_drawn_to_physique' : 'guarded_initial_stance',
    finished: false,
  };

  state.activeGig = gig;
  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'CAREER_GIG_STARTED',
    detail: { careerId: career.id, mode, bodyId: curBodyId },
  });
  return { state, ok: true };
}

function finalizeCareerGig(
  state: GameState,
  gig: ActiveGigState,
  career: CareerModuleDef,
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): void {
  const [minPay, maxPay] = career.basePayoutRange;
  const rawBase = rng.nextInt(minPay, maxPay);
  const shareRatio = gig.mode === 'private_studio' ? career.studioShareRatio : career.venueShareRatio;

  const inSweetBand = Math.abs(gig.arousal - gig.sweetSpotCenter) <= 1 || gig.releasedCount > 0;
  const baseSharePay = Math.round(rawBase * shareRatio);
  const sweetRaw = inSweetBand ? 2800 : 600;
  let tip = (gig.defense === 0 ? 3200 : 900) + sweetRaw;
  if (gig.matchedPhysique) {
    tip = Math.round(tip * 1.3);
  }
  if (state.agency.unlockedPerkIds.includes('perk_tip_magnet')) {
    tip = Math.round(tip * 1.25);
  }

  let totalTakeHome = baseSharePay + tip;
  if (gig.mode === 'private_studio' && state.agency.unlockedPerkIds.includes('perk_studio_crown')) {
    totalTakeHome = Math.round(totalTakeHome * 1.3);
  }
  const studioCrownExtra = totalTakeHome - (baseSharePay + tip);

  let fameGain = gig.defense === 0 && inSweetBand ? 4 : 2;
  if (gig.matchedPhysique) fameGain += 1;

  // Resolve matching Agency VIP Bounty if accepted
  let bountyCash = 0;
  if (gig.matchedBountyId) {
    const activeBounty = state.agency.weeklyBounties.find(
      (b) => b.bountyId === gig.matchedBountyId && b.status === 'accepted'
    );
    const bDef = registries.gameplay.agencyAndFame?.bountyPool.find(
      (d) => d.id === gig.matchedBountyId
    );
    if (activeBounty && bDef && gig.defense === 0) {
      activeBounty.status = 'completed';
      const bodyMatchMult = bDef.preferredBodyIds.includes(state.physique.currentBodyId) ? 1.25 : 1.0;
      bountyCash = Math.round(bDef.rewardCash * bodyMatchMult);
      totalTakeHome += bountyCash;
      fameGain += bDef.rewardFame;
      state.metrics.agencyBountiesCompleted += 1;
      state.eventLog.push({
        worldMinutes: state.worldMinutes,
        dateKey: state.clock.dateKey,
        timeHHMM: state.clock.timeHHMM,
        code: 'AGENCY_BOUNTY_COMPLETED',
        detail: { bountyId: bDef.id, matchedPhysique: bodyMatchMult > 1 },
      });
    }
  }

  state.economy.cash += totalTakeHome;
  state.economy.reputation += gig.mode === 'private_studio' ? 2 : 1;
  state.agency.famePoints += fameGain;
  state.agency.fameTier = computeAgencyFameTier(state.agency.famePoints, registries.gameplay);
  state.metrics.careerShiftsCompleted += 1;

  if (gig.npcId && state.npcs[gig.npcId]) {
    const npc = state.npcs[gig.npcId];
    npc.met = true;
    npc.sessionCount += 1;
    addAffinityPoints(npc, gig.mode === 'private_studio' ? 3 : 2, registries.gameplay.relationships);
    const shifted = applyPervasiveMicroShift(
      npc,
      {
        powerLead: career.primaryStat === 'dom' ? 2 : 0,
        teaseTension: career.id === 'gogo_dancer' ? 2 : 1,
        trustExposure: gig.mode === 'private_studio' ? 2 : 1,
      },
      'session',
      registries.gameplay.relationships
    );
    state.metrics.totalSliderMicroShifts += shifted;
    appendNpcMemory(
      npc,
      state.worldMinutes,
      gig.venueId,
      'career_gig',
      `${career.id}:${gig.mode}`,
      `${state.clock.dateKey} 兼職現場互動（${career.shortLabel}）`
    );
  }

  grantStatXp(state.protagonistStats, career.primaryStat, 2, registries.gameplay.socialCheck);
  grantStatXp(state.protagonistStats, career.secondaryStat, 1, registries.gameplay.socialCheck);

  applyPhysiqueDelta(
    state.physique,
    career.physiqueDelta.muscleDelta,
    career.physiqueDelta.fatDelta,
    registries.gameplay
  );

  const staminaSave = state.agency.unlockedPerkIds.includes('perk_iron_stamina') ? 0.75 : 1.0;
  const energySpent = Math.round(career.energyCost * staminaSave);
  state.needs.energy = Math.max(0, state.needs.energy - energySpent);
  state.needs.hygiene = Math.max(0, state.needs.hygiene - career.hygieneCost);
  state.needs.tension = Math.max(0, Math.min(100, state.needs.tension + career.tensionDelta));

  gig.finished = true;
  state.activeGig = null;

  advanceTimeFn(career.shiftDurationMinutes, false);
  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'CAREER_GIG_COMPLETED',
    detail: {
      careerId: career.id,
      mode: gig.mode,
      payout: totalTakeHome,
      fameTier: state.agency.fameTier,
      bodyId: state.physique.currentBodyId,
    },
    payoutBreakdown: {
      basePay: baseSharePay,
      sweetBandBonus: sweetRaw,
      extraBonus: bountyCash + studioCrownExtra,
      tipBonus: Math.max(0, tip - sweetRaw),
    },
  });
}

export function playCareerGigTurn(
  state: GameState,
  actionId: string,
  boostItemId: string | undefined,
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): ActionResult {
  const gig = state.activeGig;
  if (!gig || gig.finished) {
    return { state, ok: false, reason: 'No active career gig in progress.' };
  }
  const career = findCareerDef(gig.careerId, registries.gameplay);
  const act = career?.actions.find((a) => a.id === actionId);
  if (!career || !act) {
    return { state, ok: false, reason: `Unknown gig action '${actionId}'.` };
  }

  if (act.tier === 'intimate' && gig.defense > 0) {
    gig.turn += 1;
    gig.arousal = Math.max(0, gig.arousal - 1);
    gig.lastReactionCue = 'guarded_step_back_too_soon';
    if (gig.turn >= gig.maxTurns) {
      finalizeCareerGig(state, gig, career, rng, registries, advanceTimeFn);
    }
    return { state, ok: true };
  }

  let checkResult: SocialCheckResult | undefined;
  let checkBonusArousal = 0;

  if (act.triggersDiceCheck) {
    let boostDieKind: BoostDieKind | null = null;
    if (boostItemId && (state.inventory[boostItemId] ?? 0) > 0) {
      const itemDef = registries.gameplay.items.catalog.find((it) => it.id === boostItemId);
      boostDieKind = resolveItemBoostDieKind(itemDef);
      if (boostDieKind) {
        state.inventory[boostItemId] = Math.max(0, (state.inventory[boostItemId] ?? 0) - 1);
      }
    }
    const statRank = state.protagonistStats[act.stat]?.rank ?? 1;
    const needMod = computeCheckModifiersFromNeeds(
      state.needs,
      act.stat,
      state.worldMinutes,
      registries.gameplay
    );
    checkResult = rollSocialCheck(
      rng,
      statRank,
      needMod + (gig.matchedPhysique ? 1 : 0),
      'normal',
      registries.gameplay.socialCheck,
      boostDieKind,
      state.clock.elapsedDays
    );
    checkBonusArousal =
      checkResult.outcome === 'crit' ? 2 : checkResult.outcome === 'success' ? 1 : -1;
  }

  gig.turn += 1;
  gig.defense = Math.max(0, gig.defense - act.defenseRelax);

  const comboDelta = gig.hasCombo && act.consumesCombo ? 2 : 0;
  if (act.consumesCombo) gig.hasCombo = false;
  if (act.grantsCombo) gig.hasCombo = true;

  const physiqueBonus = gig.matchedPhysique && act.tier === 'intimate' ? 1 : 0;
  const nextArousal = gig.arousal + act.arousalDelta + comboDelta + checkBonusArousal + physiqueBonus;
  gig.arousal = Math.max(0, Math.min(10, nextArousal));

  if (gig.arousal >= gig.enduranceCap) {
    gig.releasedCount += 1;
    gig.arousal = 2;
    gig.lastReactionCue = 'breathless_peak_surrender';
  } else if (gig.defense === 0 && gig.arousal >= gig.sweetSpotCenter) {
    gig.lastReactionCue = 'flushed_locked_in_rhythm';
  } else {
    gig.lastReactionCue = 'tension_rising_focused';
  }

  if (gig.turn >= gig.maxTurns) {
    finalizeCareerGig(state, gig, career, rng, registries, advanceTimeFn);
  }

  return checkResult ? { state, ok: true, socialCheck: checkResult } : { state, ok: true };
}

export function acceptAgencyBounty(
  state: GameState,
  bountyId: string,
  registries: RegistryBundle
): ActionResult {
  const bDef = registries.gameplay.agencyAndFame?.bountyPool.find((b) => b.id === bountyId);
  if (!bDef) {
    return { state, ok: false, reason: `Unknown agency bounty '${bountyId}'.` };
  }
  if (state.agency.fameTier < bDef.minFameTier) {
    return { state, ok: false, reason: `Requires Fame ${bDef.minFameTier}★ to accept this VIP bounty.` };
  }
  const slot = state.agency.weeklyBounties.find((b) => b.bountyId === bountyId);
  if (!slot) {
    return { state, ok: false, reason: 'Bounty is not on this week’s active agency board.' };
  }
  if (slot.status !== 'available') {
    return { state, ok: false, reason: `Bounty is already '${slot.status}'.` };
  }
  slot.status = 'accepted';
  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'AGENCY_BOUNTY_ACCEPTED',
    detail: { bountyId },
  });
  return { state, ok: true };
}

export function shootAgencyPortrait(
  state: GameState,
  boostItemId: string | undefined,
  rng: DeterministicRng,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): ActionResult {
  const agencyCfg = registries.gameplay.agencyAndFame;
  if (!agencyCfg) {
    return { state, ok: false, reason: 'Agency system unavailable.' };
  }
  const allowedVenues = [
    agencyCfg.hubVenueId,
    ...(registries.gameplay.personalStudio?.hostVenueIds ?? ['ginza_boss_loft']),
  ];
  if (!allowedVenues.includes(state.location.venueId)) {
    return {
      state,
      ok: false,
      reason: `Visit '${agencyCfg.hubVenueId}' or your studio to shoot an agency promo portrait.`,
    };
  }
  if (state.economy.cash < agencyCfg.photoshootCost) {
    return {
      state,
      ok: false,
      reason: `Insufficient cash for promo shoot (¥${agencyCfg.photoshootCost}).`,
    };
  }

  let boostDieKind: BoostDieKind | null = null;
  if (boostItemId && (state.inventory[boostItemId] ?? 0) > 0) {
    const itemDef = registries.gameplay.items.catalog.find((it) => it.id === boostItemId);
    boostDieKind = resolveItemBoostDieKind(itemDef);
    if (boostDieKind) {
      state.inventory[boostItemId] = Math.max(0, (state.inventory[boostItemId] ?? 0) - 1);
    }
  }

  state.economy.cash -= agencyCfg.photoshootCost;
  const domRank = state.protagonistStats.dom?.rank ?? 1;
  const check = rollSocialCheck(
    rng,
    domRank,
    0,
    'normal',
    registries.gameplay.socialCheck,
    boostDieKind,
    state.clock.elapsedDays
  );

  const curBody = state.physique.currentBodyId;
  const isNewBodyShot = !state.physique.portraitShotBodyIds.includes(curBody);
  if (isNewBodyShot) {
    state.physique.portraitShotBodyIds.push(curBody);
    state.metrics.physiquePortraitsCount = state.physique.portraitShotBodyIds.length;
  }

  const fameGain =
    agencyCfg.photoshootFameGain +
    (isNewBodyShot ? 4 : 0) +
    (check.outcome === 'crit' ? 3 : check.outcome === 'success' ? 1 : 0);
  state.agency.famePoints += fameGain;
  state.agency.fameTier = computeAgencyFameTier(state.agency.famePoints, registries.gameplay);
  state.economy.reputation += 1;

  advanceTimeFn(agencyCfg.photoshootDurationMinutes, false);
  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'AGENCY_PORTRAIT_SHOT',
    detail: { bodyId: curBody, isNewBodyShot, fameTier: state.agency.fameTier },
  });
  return { state, ok: true, socialCheck: check };
}

export function unlockFamePerk(
  state: GameState,
  perkId: string,
  registries: RegistryBundle
): ActionResult {
  const perk = registries.gameplay.agencyAndFame?.famePerks.find((p) => p.id === perkId);
  if (!perk) {
    return { state, ok: false, reason: `Unknown fame perk '${perkId}'.` };
  }
  if (state.agency.unlockedPerkIds.includes(perk.id)) {
    return { state, ok: false, reason: `Perk '${perk.id}' already unlocked.` };
  }
  if (state.agency.fameTier < perk.minFameTier) {
    return { state, ok: false, reason: `Requires Fame ${perk.minFameTier}★ to unlock '${perk.label}'.` };
  }
  state.agency.unlockedPerkIds.push(perk.id);

  if (perk.effect === 'unlock_gated_club_network') {
    for (const v of registries.venues.venues) {
      if (isAlphaActiveVenue(v) && v.accessTier === 'gated' && !state.unlockedVenues.includes(v.id)) {
        state.unlockedVenues.push(v.id);
      }
    }
  }

  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'FAME_PERK_UNLOCKED',
    detail: { perkId: perk.id },
  });
  return { state, ok: true };
}

export function trainProtagonistPhysique(
  state: GameState,
  focus: PhysiqueFocusMode,
  registries: RegistryBundle,
  advanceTimeFn: (minutes: number, isSleeping: boolean) => void
): ActionResult {
  const modeCfg = registries.gameplay.protagonistPhysique?.trainingModes[focus];
  if (!modeCfg) {
    return { state, ok: false, reason: `Unknown training focus '${focus}'.` };
  }
  const hasPrivatePt = state.agency.unlockedStudioRoomIds.includes('studio_room_pt');
  const validVenues = ['shibuya_gym', 'shibuya_fight_cage'];
  if (hasPrivatePt) {
    validVenues.push('ginza_boss_loft', 'spa_hq');
  }
  if (!validVenues.includes(state.location.venueId)) {
    return {
      state,
      ok: false,
      reason: 'Move to shibuya_gym (or unlock your private PT studio room) to train physique.',
    };
  }
  if (state.needs.energy < modeCfg.energyCost) {
    return { state, ok: false, reason: 'Too exhausted to complete physique training.' };
  }

  advanceTimeFn(modeCfg.durationMinutes, false);
  state.needs.energy = Math.max(0, state.needs.energy - modeCfg.energyCost);
  state.needs.hygiene = Math.max(0, state.needs.hygiene - modeCfg.hygieneCost);
  applyPhysiqueDelta(state.physique, modeCfg.muscleDelta, modeCfg.fatDelta, registries.gameplay);

  if (modeCfg.statXp) {
    grantStatXp(
      state.protagonistStats,
      modeCfg.statXp.stat,
      modeCfg.statXp.xp,
      registries.gameplay.socialCheck
    );
  }

  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'PHYSIQUE_TRAINED',
    detail: {
      focus,
      muscleMass: state.physique.muscleMass,
      bodyFat: state.physique.bodyFat,
      bodyId: state.physique.currentBodyId,
    },
  });
  return { state, ok: true };
}

export function unlockPersonalStudioRoom(
  state: GameState,
  studioRoomId: string,
  registries: RegistryBundle
): ActionResult {
  const roomDef = registries.gameplay.personalStudio?.rooms.find((r) => r.id === studioRoomId);
  if (!roomDef) {
    return { state, ok: false, reason: `Unknown personal studio room '${studioRoomId}'.` };
  }
  if (state.agency.unlockedStudioRoomIds.includes(roomDef.id)) {
    return { state, ok: false, reason: `Studio room '${roomDef.id}' already unlocked.` };
  }
  if (state.agency.fameTier < roomDef.minFameTier) {
    return {
      state,
      ok: false,
      reason: `Requires Agency Fame ${roomDef.minFameTier}★ to build '${roomDef.label}'.`,
    };
  }
  if (state.economy.cash < roomDef.cost) {
    return { state, ok: false, reason: `Insufficient cash (need ¥${roomDef.cost}).` };
  }

  state.economy.cash -= roomDef.cost;
  state.economy.reputation += roomDef.repBonus;
  state.agency.unlockedStudioRoomIds.push(roomDef.id);
  if (!state.unlockedVenues.includes('spa_hq')) {
    state.unlockedVenues.push('spa_hq');
  }
  if (!state.agency.hiredCareerIds.includes(roomDef.linkedCareerId)) {
    state.agency.hiredCareerIds.push(roomDef.linkedCareerId);
  }

  state.eventLog.push({
    worldMinutes: state.worldMinutes,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    code: 'PERSONAL_STUDIO_ROOM_UNLOCKED',
    detail: { studioRoomId: roomDef.id, linkedCareerId: roomDef.linkedCareerId },
  });
  return { state, ok: true };
}
