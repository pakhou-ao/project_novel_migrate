import { getVenueOpeningWindow, isAlphaActiveVenue, isVenueOpenAt } from './clock.ts';
import { fnv1a32 } from './rng.ts';
import type {
  CalendarSnapshot,
  CharactersRegistry,
  GameplayConfigRegistry,
  NamedNpcEntry,
  NpcActivity,
  NpcPresenceEntry,
  ScheduledAppointment,
  VenueDef,
  VenuesRegistry,
} from './types.ts';

function defaultZoneId(venue: VenueDef): string {
  return (venue.zones.find((z) => z.isDefault) ?? venue.zones[0]).id;
}

function getLobbyZoneId(venue: VenueDef | undefined): string {
  if (!venue) return 'spa_hq_lobby';
  return (
    venue.zones.find((z) => z.id.includes('lobby'))?.id ??
    defaultZoneId(venue)
  );
}

function getTreatmentZoneId(venue: VenueDef | undefined): string {
  if (!venue) return 'spa_hq_main';
  return (
    venue.zones.find((z) => z.id === 'spa_hq_main')?.id ??
    defaultZoneId(venue)
  );
}

interface WorldVenuePools {
  venueMap: Map<string, VenueDef>;
  allVenueMap: Map<string, VenueDef>;
  alphaByDistrict: Map<string, VenueDef[]>;
  diningPool: VenueDef[];
  indoorLeisurePool: VenueDef[];
  outdoorLeisurePool: VenueDef[];
}

function buildVenuePools(venuesReg: VenuesRegistry): WorldVenuePools {
  const venueMap = new Map<string, VenueDef>();
  const allVenueMap = new Map<string, VenueDef>();
  const alphaByDistrict = new Map<string, VenueDef[]>();
  const diningPool: VenueDef[] = [];
  const indoorLeisurePool: VenueDef[] = [];
  const outdoorLeisurePool: VenueDef[] = [];

  for (const v of venuesReg.venues) {
    allVenueMap.set(v.id, v);
    if (!isAlphaActiveVenue(v)) continue;
    venueMap.set(v.id, v);
    if (v.id === 'spa_hq' || v.id === 'ginza_boss_loft') continue;
    if (v.accessTier !== 'starter' && v.accessTier !== 'public') continue;

    const dList = alphaByDistrict.get(v.districtId) ?? [];
    dList.push(v);
    alphaByDistrict.set(v.districtId, dList);

    if (/cafe|yakiniku|yokocho|sento|lounge/i.test(v.id)) {
      diningPool.push(v);
    }
    if (v.isOutdoor) {
      outdoorLeisurePool.push(v);
    } else if (v.category === 'social' || v.category === 'workplace') {
      indoorLeisurePool.push(v);
    }
  }

  return { venueMap, allVenueMap, alphaByDistrict, diningPool, indoorLeisurePool, outdoorLeisurePool };
}

function resolveRoutineLocation(
  npc: NamedNpcEntry,
  clock: CalendarSnapshot,
  pools: WorldVenuePools,
  calCfg: GameplayConfigRegistry['calendarAndTime'],
  bookingCfg: GameplayConfigRegistry['bookingAndRoutines']
): NpcPresenceEntry {
  const hDay = fnv1a32(`${npc.id}:day:${clock.elapsedDays}`);
  const jitterArr = bookingCfg.scheduleJitterMinutes;
  const jitter = jitterArr.length > 0 ? jitterArr[hDay % jitterArr.length] : 0;

  const directPrimary = npc.profile?.primaryVenue ? pools.venueMap.get(npc.profile.primaryVenue) : undefined;
  const rawPrimary = npc.profile?.primaryVenue ? pools.allVenueMap.get(npc.profile.primaryVenue) : undefined;
  const distCandidates = rawPrimary ? pools.alphaByDistrict.get(rawPrimary.districtId) : undefined;
  const fallbackPool =
    distCandidates && distCandidates.length > 0 ? distCandidates : pools.indoorLeisurePool;
  const primaryVenue =
    directPrimary ??
    fallbackPool[fnv1a32(`${npc.id}:alphaPrimary`) % Math.max(1, fallbackPool.length)] ??
    Array.from(pools.venueMap.values())[0];

  const m = clock.minuteOfDay;
  const lunchStart = 12 * 60 + jitter;
  const lunchEnd = 13 * 60 + 15 + jitter;
  const dinnerStart = 18 * 60 + 30 + jitter;
  const dinnerEnd = 20 * 60 + jitter;
  const workStart = 9 * 60 + jitter;
  const workEnd = 18 * 60 + jitter;

  const isBadWeather = clock.weather === 'rain' || clock.weather === 'snow';
  const pickFromOpen = (list: readonly VenueDef[], salt: string): VenueDef => {
    const open = list.filter((v) => isVenueOpenAt(v, m, calCfg));
    const source = open.length > 0 ? open : pools.indoorLeisurePool.filter((v) => isVenueOpenAt(v, m, calCfg));
    const finalPool = source.length > 0 ? source : [primaryVenue];
    const hPick = fnv1a32(`${npc.id}:${clock.elapsedDays}:${salt}`);
    return finalPool[hPick % finalPool.length];
  };

  let chosenVenue = primaryVenue;
  let activity: NpcActivity = 'home_rest';

  if (m >= lunchStart && m < lunchEnd) {
    chosenVenue = pickFromOpen(pools.diningPool, 'lunch');
    activity = 'dining';
  } else if (m >= dinnerStart && m < dinnerEnd) {
    chosenVenue = pickFromOpen(pools.diningPool, 'dinner');
    activity = 'dining';
  } else if (m >= workStart - 15 && m < workStart && !clock.isWeekend) {
    chosenVenue = primaryVenue;
    activity = 'commuting';
  } else if (!clock.isWeekend && m >= workStart && m < workEnd) {
    chosenVenue = isVenueOpenAt(primaryVenue, m, calCfg) ? primaryVenue : pickFromOpen(pools.indoorLeisurePool, 'altwork');
    activity = 'work';
  } else if (m >= workStart && m < 23 * 60 + jitter) {
    // Weekend daytime or evening leisure across open venues (respecting rain shelter)
    const wantOutdoor = !isBadWeather && (hDay >>> 3) % 3 === 0 && pools.outdoorLeisurePool.length > 0;
    const pool = wantOutdoor ? pools.outdoorLeisurePool : pools.indoorLeisurePool;
    chosenVenue = pickFromOpen(pool, `leisure:${Math.floor(m / 180)}`);
    activity = 'leisure';
  } else {
    chosenVenue = primaryVenue;
    activity = 'home_rest';
  }

  const zoneHash = fnv1a32(`${npc.id}:${clock.elapsedDays}:${Math.floor(m / 60)}:zone`);
  const zIdx = chosenVenue.zones.length > 0 ? zoneHash % chosenVenue.zones.length : 0;
  return {
    venueId: chosenVenue.id,
    zoneId: chosenVenue.zones[zIdx]?.id ?? defaultZoneId(chosenVenue),
    activity,
  };
}

/**
 * Single physical location truth for ALL 29 named NPCs at exact `worldMinutes`:
 *   Priority 1: `spa_hq_lobby` / `spa_hq_main` arrival/session/departure windows (+/- 15m)
 *   Priority 2: Daily personal weekday/weekend/weather/dining routine with +/-15m jitter & pool randomness
 */
export function computeWorldPresence(
  worldMinutes: number,
  clock: CalendarSnapshot,
  appointments: readonly ScheduledAppointment[],
  charactersReg: CharactersRegistry,
  venuesReg: VenuesRegistry,
  gameplay: GameplayConfigRegistry
): Record<string, NpcPresenceEntry> {
  const pools = buildVenuePools(venuesReg);
  const dur = gameplay.calendarAndTime.durationsMinutes;
  const hqVenue = pools.venueMap.get('spa_hq');
  const lobbyZone = getLobbyZoneId(hqVenue);
  const mainZone = getTreatmentZoneId(hqVenue);

  const presence: Record<string, NpcPresenceEntry> = {};

  for (const raw of charactersReg.npcs) {
    if (raw.npcType === 'extra') continue;
    const npc = raw as NamedNpcEntry;

    // Priority 1: Booked appointment physical window (`start - 15m` .. `end + 15m`)
    const activeAppt = appointments.find(
      (a) =>
        a.status !== 'cancelled' &&
        (a.npcId === npc.id || a.jointPartnerNpcId === npc.id) &&
        worldMinutes >= a.startWorldMin - dur.clientLobbyEarlyArrival &&
        worldMinutes < a.endWorldMin + dur.clientLobbyPostLinger
    );

    if (activeAppt) {
      if (worldMinutes < activeAppt.startWorldMin) {
        presence[npc.id] = {
          venueId: activeAppt.venueId,
          zoneId: lobbyZone,
          activity: 'salon_arriving',
        };
      } else if (worldMinutes < activeAppt.endWorldMin) {
        presence[npc.id] = {
          venueId: activeAppt.venueId,
          zoneId: mainZone,
          activity: 'salon_in_session',
        };
      } else {
        presence[npc.id] = {
          venueId: activeAppt.venueId,
          zoneId: lobbyZone,
          activity: 'salon_departing',
        };
      }
      continue;
    }

    // Priority 2: Realistic daily routine with weather & +/-15m jitter
    presence[npc.id] = resolveRoutineLocation(
      npc,
      clock,
      pools,
      gameplay.calendarAndTime,
      gameplay.bookingAndRoutines
    );
  }

  return presence;
}

/**
 * Validate whether an NPC is free across `[startMin - 15, startMin + durationMin + 15]`
 * considering existing scheduled appointments and weekday work hours.
 */
export function isNpcAvailableForWindow(
  npcId: string,
  startMin: number,
  durationMin: number,
  seed: number,
  appointments: readonly ScheduledAppointment[],
  charactersReg: CharactersRegistry,
  venuesReg: VenuesRegistry,
  gameplay: GameplayConfigRegistry,
  decomposeFn: (m: number, s: number, cal: GameplayConfigRegistry['calendarAndTime']) => CalendarSnapshot
): boolean {
  const endMin = startMin + durationMin;

  // Check hard conflict against already scheduled appointments for this NPC
  const hasConflict = appointments.some(
    (a) =>
      a.status === 'scheduled' &&
      (a.npcId === npcId || a.jointPartnerNpcId === npcId) &&
      !(endMin <= a.startWorldMin || startMin >= a.endWorldMin)
  );
  if (hasConflict) return false;

  const npc = charactersReg.npcs.find((n) => n.id === npcId);
  if (!npc || npc.npcType === 'extra') return false;

  const midClock = decomposeFn(startMin + Math.floor(durationMin / 2), seed, gameplay.calendarAndTime);
  const pools = buildVenuePools(venuesReg);
  const primaryVenue = npc.profile?.primaryVenue ? pools.allVenueMap.get(npc.profile.primaryVenue) : undefined;

  // Characters anchored to a daytime workplace keep weekday 10:00-17:00 generally busy;
  // evening/night/weekend and flexible characters remain free for diverse 24h bookings (`T11`)
  if (!midClock.isWeekend && midClock.minuteOfDay >= 600 && midClock.minuteOfDay < 1020) {
    if (primaryVenue && getVenueOpeningWindow(primaryVenue, gameplay.calendarAndTime)[1] <= 1260) {
      const flexHash = fnv1a32(`${npcId}:flex:${midClock.elapsedDays}`);
      return flexHash % 4 === 0;
    }
  }
  return true;
}
