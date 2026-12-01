import type { GameState } from './types.ts';

export type AchievementBadgeTheme = 'mint' | 'teal' | 'amber' | 'coral' | 'gold';

export type AchievementIconKind =
  | 'corridor'
  | 'suite'
  | 'session'
  | 'career'
  | 'star'
  | 'bounty'
  | 'physique'
  | 'ledger';

export interface AchievementDef {
  id: string;
  title: string;
  badgeTheme: AchievementBadgeTheme;
  iconKind: AchievementIconKind;
  metricText: (state: GameState) => string;
  isUnlocked: (state: GameState) => boolean;
}

export const ACHIEVEMENT_CATALOG: ReadonlyArray<AchievementDef> = [
  {
    id: 'ach_corridor_open',
    title: '前店後宅',
    badgeTheme: 'mint',
    iconKind: 'corridor',
    metricText: (s) => (s.metrics.loftSettledAndHqInspected >= 1 ? '1/1' : '0/1'),
    isUnlocked: (s) =>
      s.openingPhase !== 'bedroom_only' || s.metrics.loftSettledAndHqInspected >= 1,
  },
  {
    id: 'ach_first_suite',
    title: '首間包廂',
    badgeTheme: 'teal',
    iconKind: 'suite',
    metricText: (s) => `${Math.min(1, s.salon.unlockedRoomUpgrades.length)}/1`,
    isUnlocked: (s) => s.salon.unlockedRoomUpgrades.length >= 1,
  },
  {
    id: 'ach_first_session',
    title: '初陣接單',
    badgeTheme: 'amber',
    iconKind: 'session',
    metricText: (s) => `${Math.min(1, s.metrics.bookedSessionsCompleted)}/1`,
    isUnlocked: (s) => s.metrics.bookedSessionsCompleted >= 1,
  },
  {
    id: 'ach_career_debut',
    title: '都會兼差',
    badgeTheme: 'teal',
    iconKind: 'career',
    metricText: (s) => `${Math.min(1, s.agency.hiredCareerIds.length)}/1`,
    isUnlocked: (s) =>
      s.agency.hiredCareerIds.length >= 1 || s.metrics.careerShiftsCompleted >= 1,
  },
  {
    id: 'ach_salon_3star',
    title: '三星名店',
    badgeTheme: 'gold',
    iconKind: 'star',
    metricText: (s) => `${Math.min(3, s.salon.starRating)}/3★`,
    isUnlocked: (s) => s.salon.starRating >= 3,
  },
  {
    id: 'ach_bounty_hunter',
    title: '懸賞達人',
    badgeTheme: 'coral',
    iconKind: 'bounty',
    metricText: (s) => `${Math.min(1, s.metrics.agencyBountiesCompleted)}/1`,
    isUnlocked: (s) => s.metrics.agencyBountiesCompleted >= 1,
  },
  {
    id: 'ach_physique_sculpt',
    title: '體態塑形',
    badgeTheme: 'mint',
    iconKind: 'physique',
    metricText: (s) => `${Math.min(2, s.physique.unlockedBodyIds.length)}/2`,
    isUnlocked: (s) =>
      s.physique.unlockedBodyIds.length >= 2 || s.metrics.physiquePortraitsCount >= 1,
  },
  {
    id: 'ach_month_clear',
    title: '首月過關',
    badgeTheme: 'gold',
    iconKind: 'ledger',
    metricText: (s) => `${Math.min(1, s.economy.assessmentsCompleted)}/1`,
    isUnlocked: (s) =>
      s.economy.assessmentsCompleted >= 1 && s.economy.missedAssessmentsCount === 0,
  },
];

/**
 * Evaluate all achievements against the current GameState and append any newly
 * unlocked IDs into `state.unlockedAchievements`. Returns newly unlocked IDs.
 */
export function evaluateAchievements(state: GameState): string[] {
  if (!Array.isArray(state.unlockedAchievements)) {
    state.unlockedAchievements = [];
  }
  const owned = new Set(state.unlockedAchievements);
  const newlyUnlocked: string[] = [];

  for (const def of ACHIEVEMENT_CATALOG) {
    if (owned.has(def.id)) continue;
    if (def.isUnlocked(state)) {
      owned.add(def.id);
      state.unlockedAchievements.push(def.id);
      newlyUnlocked.push(def.id);
    }
  }
  return newlyUnlocked;
}
