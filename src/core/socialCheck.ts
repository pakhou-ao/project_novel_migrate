import type { DeterministicRng } from './rng.ts';
import type { GameplayConfigRegistry, ItemCatalogDef, SocialDifficulty } from './types.ts';

export type SocialCheckOutcome = 'crit' | 'success' | 'fail';
export type SocialCheckTier = 'fail' | 'pass' | 'good' | 'excellent';
export type D4DieKind = 'base' | 'bonus_half' | 'bonus_sure' | 'penalty';
export type BoostDieKind = 'bonus_half' | 'bonus_sure';

export interface D4DieSpec {
  kind: D4DieKind;
  faces: [number, number, number, number];
  rolled: number;
}

export interface SocialCheckResult {
  outcome: SocialCheckOutcome;
  tier: SocialCheckTier;
  affinityDelta: number;
  hits: number;
  dice: number[];
  thresholdFace: number;
  totalScore: number;
  maxScore: number;
  thresholds: {
    pass: number;
    good: number;
    excellent: number;
  };
  d4Pool: D4DieSpec[];
}

export function resolveItemBoostDieKind(
  item: Pick<ItemCatalogDef, 'category' | 'price' | 'effects'> | undefined | null
): BoostDieKind | null {
  if (!item) return null;
  if (item.category !== 'food' && item.category !== 'gift' && item.category !== 'prep') {
    return null;
  }
  if (item.price >= 4500 || (item.effects?.checkBonusGain ?? 0) > 0) {
    return 'bonus_sure';
  }
  return 'bonus_half';
}

export function buildD4PreviewPool(
  statRank: number,
  bonus: number,
  difficulty: SocialDifficulty,
  boostDieKind?: BoostDieKind | null,
  elapsedDays = 0,
  socialCfg?: GameplayConfigRegistry['socialCheck']
): {
  baseCount: number;
  specs: Array<Omit<D4DieSpec, 'rolled'>>;
  maxScore: number;
  thresholds: { pass: number; good: number; excellent: number };
  baselinePass: number;
  shiftLeftBoxes: number;
} {
  // Always lock to exactly 2 base D4 crystal dice (0-8 fixed scale; never add extra dice)
  const baseCount = socialCfg?.baseDiceCount ?? 2;
  const specs: Array<Omit<D4DieSpec, 'rolled'>> = [];
  for (let i = 0; i < baseCount; i++) {
    specs.push({ kind: 'base', faces: [1, 2, 3, 4] });
  }

  let dayDelta = elapsedDays >= 21 ? 2 : elapsedDays >= 7 ? 1 : 0;
  if (socialCfg?.dayBaselineSteps && socialCfg.dayBaselineSteps.length > 0) {
    dayDelta = 0;
    for (const step of socialCfg.dayBaselineSteps) {
      if (elapsedDays >= step.minElapsedDays) {
        dayDelta = step.delta;
      }
    }
  }

  const diffOffset = difficulty === 'easy' ? -1 : difficulty === 'hard' ? 1 : 0;
  const itemRelief = boostDieKind === 'bonus_sure' ? 2 : boostDieKind === 'bonus_half' ? 1 : 0;
  const playerRelief = Math.max(0, statRank - 1) + bonus + itemRelief;

  const minPass = socialCfg?.minPassThreshold ?? 3;
  const maxPass = socialCfg?.maxPassThreshold ?? 8;
  const scaleMax = socialCfg?.scaleMax ?? 8;
  const rawBasePass = (socialCfg?.initialBasePass ?? 5) + dayDelta + diffOffset;
  const baselinePass = Math.max(minPass, Math.min(maxPass, rawBasePass));
  const pass = Math.max(minPass, Math.min(maxPass, rawBasePass - playerRelief));
  const good = Math.min(scaleMax, pass + 1);
  const excellent = Math.min(scaleMax, Math.max(7, pass + 2));

  return {
    baseCount,
    specs,
    maxScore: scaleMax,
    thresholds: { pass, good, excellent },
    baselinePass,
    shiftLeftBoxes: Math.max(0, baselinePass - pass),
  };
}

/**
 * Resolve a fixed 2D4 (0-8 scale) check with a single dynamic sliding baseline (`passAt`):
 * - World baseline rises with elapsedDays; protagonist rank, mood, and boost item shift `pass` left.
 * - `pass` is hard-clamped to `<= 8` so rolling 4+4=8 always guarantees at least 1 success box.
 */
export function rollSocialCheck(
  rng: DeterministicRng,
  statRank: number,
  bonus: number,
  difficulty: SocialDifficulty,
  socialCfg: GameplayConfigRegistry['socialCheck'],
  boostDieKind?: BoostDieKind | null,
  elapsedDays = 0
): SocialCheckResult {
  const { specs, maxScore, thresholds } = buildD4PreviewPool(
    statRank,
    bonus,
    difficulty,
    boostDieKind,
    elapsedDays,
    socialCfg
  );
  const d4Pool: D4DieSpec[] = [];
  const dice: number[] = [];
  let rawScore = 0;
  let hits = 0;

  for (const spec of specs) {
    const faceIdx = rng.nextInt(0, 3);
    const rolled = spec.faces[faceIdx] ?? spec.faces[0];
    d4Pool.push({ ...spec, rolled });
    dice.push(rolled);
    rawScore += rolled;
    if (rolled >= 3) {
      hits++;
    }
  }

  const totalScore = Math.max(0, Math.min(maxScore, rawScore));
  let tier: SocialCheckTier;
  let outcome: SocialCheckOutcome;
  if (thresholds.pass < maxScore && totalScore >= thresholds.excellent) {
    tier = 'excellent';
    outcome = 'crit';
  } else if (thresholds.pass < maxScore && totalScore >= thresholds.good) {
    tier = 'good';
    outcome = 'success';
  } else if (totalScore >= thresholds.pass) {
    tier = 'pass';
    outcome = 'success';
  } else {
    tier = 'fail';
    outcome = 'fail';
  }

  return {
    outcome,
    tier,
    affinityDelta: socialCfg.outcomes[outcome],
    hits,
    dice,
    thresholdFace: 3,
    totalScore,
    maxScore,
    thresholds,
    d4Pool,
  };
}

export function grantStatXp(
  stats: Record<string, { rank: number; xp: number }>,
  statId: string,
  xpGain: number,
  socialCfg: GameplayConfigRegistry['socialCheck']
): { rankedUp: boolean; newRank: number } {
  const entry = stats[statId];
  if (!entry || xpGain <= 0) {
    return { rankedUp: false, newRank: entry?.rank ?? 1 };
  }
  if (entry.rank >= socialCfg.maxRank) {
    return { rankedUp: false, newRank: entry.rank };
  }

  entry.xp += xpGain;
  let rankedUp = false;
  while (entry.rank < socialCfg.maxRank) {
    const needed = socialCfg.rankXpThresholds[entry.rank - 1];
    if (needed === undefined || entry.xp < needed) break;
    entry.xp -= needed;
    entry.rank += 1;
    rankedUp = true;
  }
  return { rankedUp, newRank: entry.rank };
}
