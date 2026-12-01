import { decomposeWorldMinutes } from './clock.ts';
import { addAffinityPoints, applyPervasiveMicroShift } from './relationships.ts';
import type { DeterministicRng } from './rng.ts';
import { isNpcAvailableForWindow } from './worldPresence.ts';
import type {
  CalendarSnapshot,
  GameState,
  NamedNpcEntry,
  PhoneInboxItem,
  RegistryBundle,
} from './types.ts';

function getSessionDurationForNpc(
  npcType: 'romanceable' | 'supporting',
  gameplay: RegistryBundle['gameplay']
): number {
  return npcType === 'romanceable'
    ? gameplay.calendarAndTime.durationsMinutes.romanceableSession
    : gameplay.calendarAndTime.durationsMinutes.supportingSession;
}

export function recalcUnreadPhoneCount(inbox: readonly PhoneInboxItem[]): number {
  return inbox.filter((m) => m.unread && m.status === 'pending').length;
}

/**
 * Run reactive world director checks on every 15-minute clock boundary:
 *  1. True Calendar Month-End (`isLastDayOfMonth === true` rollover) debt & overhead assessment (`T03`)
 *  2. `spa_hq_lobby` reverse-time entrance crossing detection (`T09`)
 *  3. Annual holiday/calendar non-blocking `!` scene triggers (`T17`)
 *  4. Non-interrupting phone unread booking inbox (`T14` + 24h `T11`)
 */
export function runReactiveDirectorTick(
  state: GameState,
  prevClock: CalendarSnapshot,
  rng: DeterministicRng,
  registries: RegistryBundle
): void {
  const cal = registries.gameplay.calendarAndTime;
  const worldMin = state.worldMinutes;

  // 1. Month-End Debt & Overhead Assessment (`T03: A` — crossing last day of calendar month)
  if (state.clock.elapsedDays > prevClock.elapsedDays && prevClock.isLastDayOfMonth) {
    const debtCfg = registries.gameplay.salonOperations.debtAndEquity;
    let overheadMissed = false;
    if (state.economy.cash >= debtCfg.monthlyFixedOverhead) {
      state.economy.cash -= debtCfg.monthlyFixedOverhead;
    } else {
      state.economy.cash = 0;
      overheadMissed = true;
    }

    const installmentMet = state.economy.paidThisMonth >= debtCfg.minimumAssessmentInstallment;
    state.economy.assessmentsCompleted += 1;

    if (!installmentMet || overheadMissed) {
      state.economy.missedAssessmentsCount += 1;
      state.economy.reputation = Math.max(0, state.economy.reputation - 3);
      state.metrics.creditorWarningsTriggered += 1;
      state.eventLog.push({
        worldMinutes: worldMin,
        dateKey: prevClock.dateKey,
        timeHHMM: '23:59',
        code: 'CREDITOR_MONTH_END_WARNING',
        detail: {
          month: prevClock.monthShort,
          paidThisMonth: state.economy.paidThisMonth,
          requiredInstallment: debtCfg.minimumAssessmentInstallment,
        },
      });
    } else {
      state.eventLog.push({
        worldMinutes: worldMin,
        dateKey: prevClock.dateKey,
        timeHHMM: '23:59',
        code: 'MONTH_END_ASSESSMENT_PASSED',
        detail: { month: prevClock.monthShort, paidThisMonth: state.economy.paidThisMonth },
      });
    }
    state.economy.paidThisMonth = 0;
  }

  // 2. Reverse-Time Lobby Entrance Crossing Detection (`T09`: departing + arriving overlap in `spa_hq_lobby`)
  const lobbyNpcIds = Object.entries(state.npcPresence)
    .filter(
      ([, p]) =>
        p.venueId === 'spa_hq' &&
        (p.activity === 'salon_arriving' || p.activity === 'salon_departing')
    )
    .map(([id]) => id);

  if (lobbyNpcIds.length >= 2) {
    const sortedPair = [...lobbyNpcIds].sort();
    const triggerId = `crossing_${state.clock.dateKey}_${sortedPair.join('_')}`;
    if (!state.activeTriggers.some((t) => t.triggerId === triggerId)) {
      state.activeTriggers.push({
        triggerId,
        kind: 'entrance_crossing',
        venueId: 'spa_hq',
        zoneId: 'spa_hq_lobby',
        npcIds: sortedPair,
        mode: 'exclamation_approach',
        createdAtMin: worldMin,
        expiresAtMin: worldMin + 15,
      });
      state.metrics.entranceCrossingsTriggered += 1;

      for (const npcId of sortedPair) {
        const npc = state.npcs[npcId];
        if (npc && (npc.hiddenSliders.possessiveness ?? 0) >= 35) {
          const shifted = applyPervasiveMicroShift(
            npc,
            { possessiveness: 2, trustExposure: -1 },
            'mingle',
            registries.gameplay.relationships
          );
          state.metrics.totalSliderMicroShifts += shifted;
        }
      }
      state.eventLog.push({
        worldMinutes: worldMin,
        dateKey: state.clock.dateKey,
        timeHHMM: state.clock.timeHHMM,
        code: 'LOBBY_ENTRANCE_CROSSING',
        detail: { count: sortedPair.length },
      });
    }
  }

  // 3. Prune expired triggers & attach annual holiday `!` trigger when appropriate (`T17`)
  state.activeTriggers = state.activeTriggers.filter((t) => t.expiresAtMin > worldMin);
  if (state.clock.holidayId && state.clock.minuteOfDay >= 600 && state.clock.minuteOfDay < 1260) {
    const holId = `hol_${state.clock.dateKey}_${state.clock.holidayId}`;
    if (!state.activeTriggers.some((t) => t.triggerId === holId)) {
      state.activeTriggers.push({
        triggerId: holId,
        kind: 'force_calendar_event',
        venueId: 'spa_hq',
        zoneId: 'spa_hq_lobby',
        npcIds: [],
        mode: 'exclamation_approach',
        createdAtMin: worldMin,
        expiresAtMin: worldMin + 180,
      });
    }
  }

  // 4. Non-Interrupting Phone Inbox (`T14`): expire stale unread calls + queue new 24h client inquiries
  for (const item of state.phoneInbox) {
    if (item.status === 'pending' && worldMin >= item.expiresAtMin) {
      item.status = 'expired';
      item.unread = false;
    }
  }

  // Prune old handled messages beyond last 24 items to keep save state compact
  if (state.phoneInbox.length > 24) {
    state.phoneInbox = state.phoneInbox.slice(-24);
  }

  const pendingCalls = state.phoneInbox.filter((m) => m.kind === 'booking_request' && m.status === 'pending');
  if (
    state.salon.unlockedTreatmentFamilies.length > 0 &&
    pendingCalls.length < 3 &&
    state.clock.minuteOfDay % 60 === 0 &&
    state.clock.hour >= 9 &&
    state.clock.hour <= 22
  ) {
    const namedNpcs = registries.characters.npcs.filter(
      (n): n is NamedNpcEntry => n.npcType === 'romanceable' || n.npcType === 'supporting'
    );
    const metPool = namedNpcs.filter((n) => state.npcs[n.id]?.met);
    const pool = metPool.length >= 2 ? metPool : namedNpcs.slice(0, Math.min(8, namedNpcs.length));
    const activeCallNpcs = new Set(pendingCalls.map((c) => c.npcId));
    const eligible = pool.filter((n) => !activeCallNpcs.has(n.id));

    if (eligible.length > 0 && rng.nextFloat() < (pendingCalls.length === 0 ? 0.65 : 0.28)) {
      const caller = rng.pick(eligible);
      const durationMin = getSessionDurationForNpc(caller.npcType, registries.gameplay);
      const leadMin = registries.gameplay.bookingAndRoutines.calendarSlotRules.minLeadMinutes;

      // Search upcoming :00/:30 windows up to 72 hours ahead (including late-night bookings `T11`)
      const baseAligned = Math.ceil((worldMin + leadMin) / 30) * 30;
      for (let step = 0; step < 96; step++) {
        const candStart = baseAligned + step * 30;
        const candClock = decomposeWorldMinutes(candStart, state.seed, cal);
        // Realistic client preference: 09:30..23:30 start times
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

        const familyId = rng.pick(state.salon.unlockedTreatmentFamilies);
        state.phoneInbox.push({
          messageId: `msg_${worldMin}_${caller.id}`,
          kind: 'booking_request',
          npcId: caller.id,
          npcType: caller.npcType,
          unread: true,
          receivedAtMin: worldMin,
          expiresAtMin: worldMin + registries.gameplay.bookingAndRoutines.phoneReplyWindowMinutes,
          proposedStartMin: candStart,
          durationMin,
          familyId,
          status: 'pending',
        });
        break;
      }
    }
  }

  state.unreadPhoneCount = recalcUnreadPhoneCount(state.phoneInbox);
}

export function validateProposedBookingWindow(
  state: GameState,
  npcId: string,
  startWorldMin: number,
  durationMin: number,
  jointPartnerNpcId: string | undefined,
  registries: RegistryBundle
): { ok: boolean; reason?: string } {
  const rules = registries.gameplay.bookingAndRoutines.calendarSlotRules;
  if (startWorldMin % registries.gameplay.calendarAndTime.stepMinutes !== 0) {
    return { ok: false, reason: 'Booking time must align to 15-minute intervals.' };
  }
  if (startWorldMin - state.worldMinutes < rules.minLeadMinutes) {
    return {
      ok: false,
      reason: `Bookings require at least ${rules.minLeadMinutes} minutes advance notice.`,
    };
  }
  if (startWorldMin - state.worldMinutes > rules.bookingHorizonDaysMax * 1440) {
    return { ok: false, reason: 'Booking date exceeds scheduling horizon.' };
  }

  const endWorldMin = startWorldMin + durationMin;
  const salonBusy = state.appointments.some(
    (a) =>
      a.status === 'scheduled' &&
      !(endWorldMin <= a.startWorldMin || startWorldMin >= a.endWorldMin)
  );
  if (salonBusy) {
    return { ok: false, reason: 'Salon already has an overlapping scheduled appointment.' };
  }

  const primaryFree = isNpcAvailableForWindow(
    npcId,
    startWorldMin,
    durationMin,
    state.seed,
    state.appointments,
    registries.characters,
    registries.venues,
    registries.gameplay,
    decomposeWorldMinutes
  );
  if (!primaryFree) {
    return { ok: false, reason: 'Client personal timetable has a conflict during that window.' };
  }

  if (jointPartnerNpcId) {
    if (jointPartnerNpcId === npcId) {
      return { ok: false, reason: 'Joint partner must be a distinct character.' };
    }
    const p1 = state.npcs[npcId];
    const p2 = state.npcs[jointPartnerNpcId];
    if (!p1 || !p2 || p1.npcType !== 'romanceable' || p2.npcType !== 'romanceable') {
      return { ok: false, reason: 'Joint sessions require two Type 1 characters.' };
    }
    if (
      !isNpcAvailableForWindow(
        jointPartnerNpcId,
        startWorldMin,
        durationMin,
        state.seed,
        state.appointments,
        registries.characters,
        registries.venues,
        registries.gameplay,
        decomposeWorldMinutes
      )
    ) {
      return { ok: false, reason: 'Joint partner timetable is unavailable at that time.' };
    }
    if (
      p1.affinityStage < 2 ||
      p2.affinityStage < 2 ||
      (p1.hiddenSliders.openness ?? 0) < 20 ||
      (p2.hiddenSliders.openness ?? 0) < 20
    ) {
      return { ok: false, reason: 'Joint bookings require deeper trust and openness from both clients.' };
    }
  }

  return { ok: true };
}

export function applyCancellationPenalty(
  state: GameState,
  npcId: string,
  registries: RegistryBundle
): void {
  const pen = registries.gameplay.bookingAndRoutines.calendarSlotRules.cancellationPenalties;
  state.economy.reputation = Math.max(0, state.economy.reputation + pen.reputationDelta);
  const npc = state.npcs[npcId];
  if (npc) {
    addAffinityPoints(npc, pen.affinityDelta, registries.gameplay.relationships);
    const shifted = applyPervasiveMicroShift(
      npc,
      { trustExposure: -4, bondNature: -2 },
      'chat',
      registries.gameplay.relationships
    );
    state.metrics.totalSliderMicroShifts += shifted;
  }
}
