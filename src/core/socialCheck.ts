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
  boostDieKind?: BoostDieKind | null
): {
  baseCount: number;
  specs: Array<Omit<D4DieSpec, 'rolled'>>;
  maxScore: number;
  thresholds: { pass: number; good: number; excellent: number };
} {
  // Preset 2 base D4 dice; skill rank above 1 + moodlet bonus contribute modifier dice
  const baseCount = 2;
  const specs: Array<Omit<D4DieSpec, 'rolled'>> = [];

  for (let i = 0; i < baseCount; i++) {
    specs.push({ kind: 'base', faces: [1, 2, 3, 4] });
  }

  const totalBonus = Math.max(0, statRank - 1) + bonus;
  if (totalBonus > 0) {
    for (let i = 0; i < totalBonus; i++) {
      // Alternate between (0-1) and (1) modifier dice
      if (i % 2 === 0) {
        specs.push({ kind: 'bonus_half', faces: [0, 0, 1, 1] });
      } else {
        specs.push({ kind: 'bonus_sure', faces: [1, 1, 1, 1] });
      }
    }
  } else if (totalBonus < 0) {
    const penCount = Math.min(2, Math.abs(totalBonus));
    for (let i = 0; i < penCount; i++) {
      specs.push({ kind: 'penalty', faces: [-1, -1, 0, 0] });
    }
  }

  if (boostDieKind === 'bonus_sure') {
    specs.push({ kind: 'bonus_sure', faces: [1, 1, 1, 1] });
  } else if (boostDieKind === 'bonus_half') {
    specs.push({ kind: 'bonus_half', faces: [0, 0, 1, 1] });
  }

  const diffOffset = difficulty === 'easy' ? -1 : difficulty === 'hard' ? 1 : 0;
  const pass = Math.max(3, 4 + diffOffset);
  const good = Math.max(pass + 2, 6 + diffOffset);
  const excellent = Math.max(good + 2, 8 + diffOffset);
  const maxScore = specs.reduce((sum, s) => sum + Math.max(...s.faces), 0);

  return {
    baseCount,
    specs,
    maxScore: Math.max(maxScore, excellent + 1),
    thresholds: { pass, good, excellent },
  };
}

/**
 * Resolve a D4 + Modifier-Dice social check with 4-tier range evaluation:
 * Fail | Pass | Good | Excellent (mapped cleanly to fail / success / crit).
 */
export function rollSocialCheck(
  rng: DeterministicRng,
  statRank: number,
  bonus: number,
  difficulty: SocialDifficulty,
  socialCfg: GameplayConfigRegistry['socialCheck'],
  boostDieKind?: BoostDieKind | null
): SocialCheckResult {
  const { specs, maxScore, thresholds } = buildD4PreviewPool(
    statRank,
    bonus,
    difficulty,
    boostDieKind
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
    if ((spec.kind === 'base' && rolled >= 3) || (spec.kind !== 'base' && rolled > 0)) {
      hits++;
    }
  }

  const totalScore = Math.max(0, rawScore);
  let tier: SocialCheckTier;
  let outcome: SocialCheckOutcome;
  if (totalScore >= thresholds.excellent) {
    tier = 'excellent';
    outcome = 'crit';
  } else if (totalScore >= thresholds.good) {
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
    maxScore: Math.max(maxScore, totalScore),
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
