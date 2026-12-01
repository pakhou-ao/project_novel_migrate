import { fnv1a32 } from './rng.ts';
import type {
  CalendarSnapshot,
  GameplayConfigRegistry,
  SeasonId,
  SkyIcon,
  VenueDef,
  WeatherKind,
} from './types.ts';

const WEEKDAY_SHORTS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getOrderedMonthCycle(
  months: GameplayConfigRegistry['calendarAndTime']['months'],
  startMonth: number
): GameplayConfigRegistry['calendarAndTime']['months'] {
  const sorted = [...months].sort((a, b) => a.month - b.month);
  const startIdx = sorted.findIndex((m) => m.month === startMonth);
  if (startIdx <= 0) return sorted;
  return [...sorted.slice(startIdx), ...sorted.slice(0, startIdx)];
}

export function deriveSkyIcon(hour: number): SkyIcon {
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 17) return 'sun';
  if (hour >= 17 && hour < 19) return 'sunset';
  return 'moon';
}

export function deriveDailyWeather(
  elapsedDays: number,
  season: SeasonId,
  seed: number,
  weightsMap: GameplayConfigRegistry['calendarAndTime']['weatherWeightsBySeason']
): WeatherKind {
  const weights = weightsMap[season];
  const entries: Array<[WeatherKind, number]> = [
    ['clear', weights.clear],
    ['cloudy', weights.cloudy],
    ['rain', weights.rain],
    ['snow', weights.snow],
  ];
  const total = entries.reduce((acc, [, w]) => acc + Math.max(0, w), 0);
  if (total <= 0) return 'clear';

  let roll = fnv1a32(`weather:${seed}:${elapsedDays}`) % total;
  for (const [kind, w] of entries) {
    const val = Math.max(0, w);
    if (roll < val) return kind;
    roll -= val;
  }
  return 'clear';
}

/**
 * Derive exact calendar date, weekday, season, weather, holiday, and HUD visual sky icon
 * purely from monotonic `worldMinutes` (`0 === Apr 01 Mon 00:00`).
 */
export function decomposeWorldMinutes(
  worldMinutes: number,
  seed: number,
  calCfg: GameplayConfigRegistry['calendarAndTime']
): CalendarSnapshot {
  const minutesPerDay = calCfg.minutesPerDay;
  const elapsedDays = Math.floor(Math.max(0, worldMinutes) / minutesPerDay);
  const minuteOfDay = ((worldMinutes % minutesPerDay) + minutesPerDay) % minutesPerDay;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;

  const cycle = getOrderedMonthCycle(calCfg.months, calCfg.startMonth);
  const totalYearDays = cycle.reduce((acc, m) => acc + m.days, 0);
  const offsetFromStart = elapsedDays + (calCfg.startDay - 1);
  const yearIndex = Math.floor(offsetFromStart / totalYearDays);
  let dayInYear = offsetFromStart % totalYearDays;

  let monthMeta = cycle[0];
  let dayOfMonth = 1;
  for (const m of cycle) {
    if (dayInYear < m.days) {
      monthMeta = m;
      dayOfMonth = dayInYear + 1;
      break;
    }
    dayInYear -= m.days;
  }

  const weekdayIndex = (calCfg.startWeekdayIndex + elapsedDays) % 7;
  const weekdayShort = WEEKDAY_SHORTS[weekdayIndex] ?? 'Mon';
  const dateKey = `${monthMeta.short} ${pad2(dayOfMonth)}`;
  const timeHHMM = `${pad2(hour)}:${pad2(minute)}`;
  const holiday = calCfg.annualCalendarEvents.find(
    (ev) => ev.month === monthMeta.month && ev.day === dayOfMonth
  );

  return {
    worldMinutes,
    yearIndex,
    elapsedDays,
    dayNumber: elapsedDays + 1,
    month: monthMeta.month,
    monthShort: monthMeta.short,
    dayOfMonth,
    dateKey,
    weekdayIndex,
    weekdayShort,
    isWeekend: weekdayIndex >= 5,
    isLastDayOfMonth: dayOfMonth === monthMeta.days,
    minuteOfDay,
    hour,
    minute,
    timeHHMM,
    season: monthMeta.season,
    skyIcon: deriveSkyIcon(hour),
    weather: deriveDailyWeather(elapsedDays, monthMeta.season, seed, calCfg.weatherWeightsBySeason),
    holidayId: holiday ? holiday.id : null,
  };
}

export function isAlphaActiveVenue(venue: Pick<VenueDef, 'alphaActive'>): boolean {
  return venue.alphaActive !== false;
}

export function getVenueOpeningWindow(
  venue: VenueDef,
  calCfg: GameplayConfigRegistry['calendarAndTime']
): [number, number] {
  if (venue.id === 'spa_hq' || venue.id === 'ginza_boss_loft' || venue.sleepAllowed) {
    return calCfg.venueHoursByCategory.flagship ?? [0, 1440];
  }
  if (venue.id === 'canal_sento') {
    return [840, 60]; // 14:00 -> 01:00
  }
  if (venue.category === 'living' || venue.category === 'outdoor') {
    return calCfg.venueHoursByCategory[venue.category] ?? [0, 1440];
  }
  if (venue.category === 'underground') {
    return calCfg.venueHoursByCategory.underground ?? [1080, 240];
  }
  if (venue.category === 'workplace') {
    return calCfg.venueHoursByCategory.workplace ?? [540, 1260];
  }
  const nightMarker = /lounge|bar|yokocho|club|fetish|video_booth/i.test(venue.id);
  if (nightMarker) {
    return calCfg.venueHoursByCategory.social_night ?? [1080, 180];
  }
  return calCfg.venueHoursByCategory.social_day ?? [600, 1320];
}

export function isVenueOpenAt(
  venue: VenueDef,
  minuteOfDay: number,
  calCfg: GameplayConfigRegistry['calendarAndTime']
): boolean {
  const [openMin, closeMin] = getVenueOpeningWindow(venue, calCfg);
  if (openMin === 0 && closeMin === 1440) return true;
  if (closeMin > openMin) {
    return minuteOfDay >= openMin && minuteOfDay < closeMin;
  }
  // Overnight wrap (e.g. 18:00 -> 03:00)
  return minuteOfDay >= openMin || minuteOfDay < closeMin;
}

export interface TravelPlan {
  available: boolean;
  minutes: number;
  fare: number;
  usedTaxi: boolean;
  reason?: string;
}

function parseDistrictNum(districtId: string): number {
  const m = /(\d+)/.exec(districtId);
  return m ? Number.parseInt(m[1], 10) : 6;
}

function isRushHourMinute(
  clock: CalendarSnapshot,
  transitCfg: GameplayConfigRegistry['calendarAndTime']['transitAndTaxi']
): boolean {
  if (clock.isWeekend) return false;
  return transitCfg.weekdayRushHours.some(
    ([lo, hi]) => clock.minuteOfDay >= lo && clock.minuteOfDay < hi
  );
}

/**
 * Compute real travel minutes and fares between venues with rush-hour slowdown
 * and the 00:00–05:00 train curfew (`T06`).
 */
export function calculateTravelPlan(
  fromVenue: VenueDef,
  toVenue: VenueDef,
  clock: CalendarSnapshot,
  useTaxi: boolean,
  calCfg: GameplayConfigRegistry['calendarAndTime']
): TravelPlan {
  if (fromVenue.id === toVenue.id) {
    return { available: true, minutes: 0, fare: 0, usedTaxi: false };
  }

  const dur = calCfg.durationsMinutes;
  const transit = calCfg.transitAndTaxi;

  if (fromVenue.districtId === toVenue.districtId) {
    return {
      available: true,
      minutes: dur.sameDistrictWalk,
      fare: useTaxi ? transit.taxiDayFare : 0,
      usedTaxi: useTaxi,
    };
  }

  const d1 = parseDistrictNum(fromVenue.districtId);
  const d2 = parseDistrictNum(toVenue.districtId);
  const isFar = Math.abs(d1 - d2) > 2 || d1 === 9 || d2 === 9;

  if (useTaxi) {
    const isNightFare = clock.minuteOfDay < 300 || clock.minuteOfDay >= 1320;
    return {
      available: true,
      minutes: isFar ? dur.taxiFarDistrict : dur.taxiSameOrAdjacent,
      fare: isNightFare ? transit.taxiNightFare : transit.taxiDayFare,
      usedTaxi: true,
    };
  }

  // Public rail curfew check (00:00..04:59)
  if (
    clock.minuteOfDay >= transit.trainCurfewStartMinute &&
    clock.minuteOfDay < transit.trainCurfewEndMinute
  ) {
    return {
      available: false,
      minutes: 0,
      fare: 0,
      usedTaxi: false,
      reason: 'Last train has stopped (00:00–05:00 train curfew); take a taxi or stay in this district.',
    };
  }

  const base = isFar ? dur.farDistrictTransit : dur.adjacentDistrictTransit;
  const rushPenalty = isRushHourMinute(clock, transit) ? dur.rushHourTransitPenalty : 0;
  return {
    available: true,
    minutes: base + rushPenalty,
    fare: 0,
    usedTaxi: false,
  };
}
