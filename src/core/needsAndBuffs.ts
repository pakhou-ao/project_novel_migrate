import type {
  GameplayConfigRegistry,
  MoodletState,
  ProtagonistNeedsState,
} from './types.ts';

function clampBar(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number(val.toFixed(2))));
}

export function createInitialNeedsState(
  needsCfg: GameplayConfigRegistry['protagonistNeeds']
): ProtagonistNeedsState {
  return {
    energy: needsCfg.energy.initial,
    satiety: needsCfg.satiety.initial,
    hygiene: needsCfg.hygiene.initial,
    tension: needsCfg.tension.initial,
    alarmMinuteOfDay: needsCfg.defaultAlarmMinuteOfDay,
    pendingExhaustionPopup: false,
    prayerLuckUntilMin: null,
    activeMoodlets: [],
  };
}

/**
 * Advance Sims-style physiology across a single 15m tick (or clean multiple of 15m)
 * and expire any timed moodlets whose `expiresAtMin <= newWorldMinutes`.
 */
export function tickNeedsAndMoodlets(
  needs: ProtagonistNeedsState,
  elapsedMinutes: number,
  isSleeping: boolean,
  needsCfg: GameplayConfigRegistry['protagonistNeeds'],
  newWorldMinutes: number
): void {
  const steps = elapsedMinutes / 15;
  if (steps > 0) {
    if (isSleeping) {
      const hours = elapsedMinutes / 60;
      needs.energy = clampBar(
        needs.energy + hours * needsCfg.energy.sleepRecoveryPer60m,
        needsCfg.energy.min,
        needsCfg.energy.max
      );
      needs.satiety = clampBar(
        needs.satiety - steps * needsCfg.satiety.decayPer15m * 0.35,
        needsCfg.satiety.min,
        needsCfg.satiety.max
      );
      needs.hygiene = clampBar(
        needs.hygiene - steps * needsCfg.hygiene.decayPer15m * 0.25,
        needsCfg.hygiene.min,
        needsCfg.hygiene.max
      );
      needs.tension = clampBar(
        needs.tension - hours * 2.0,
        needsCfg.tension.min,
        needsCfg.tension.max
      );
    } else {
      needs.energy = clampBar(
        needs.energy - steps * needsCfg.energy.decayPer15m,
        needsCfg.energy.min,
        needsCfg.energy.max
      );
      needs.satiety = clampBar(
        needs.satiety - steps * needsCfg.satiety.decayPer15m,
        needsCfg.satiety.min,
        needsCfg.satiety.max
      );
      needs.hygiene = clampBar(
        needs.hygiene - steps * needsCfg.hygiene.decayPer15m,
        needsCfg.hygiene.min,
        needsCfg.hygiene.max
      );
      needs.tension = clampBar(
        needs.tension + steps * needsCfg.tension.gainPer15m,
        needsCfg.tension.min,
        needsCfg.tension.max
      );
    }
  }

  needs.activeMoodlets = needs.activeMoodlets.filter((m) => m.expiresAtMin > newWorldMinutes);
  if (needs.prayerLuckUntilMin !== null && needs.prayerLuckUntilMin <= newWorldMinutes) {
    needs.prayerLuckUntilMin = null;
  }
}

export function upsertMoodlet(needs: ProtagonistNeedsState, moodlet: MoodletState): void {
  const idx = needs.activeMoodlets.findIndex((m) => m.id === moodlet.id);
  if (idx >= 0) {
    needs.activeMoodlets[idx] = moodlet;
  } else {
    needs.activeMoodlets.push(moodlet);
  }
}

export function computeCheckModifiersFromNeeds(
  needs: ProtagonistNeedsState,
  statId: 'tech' | 'talk' | 'dom',
  worldMinutes: number,
  gameplay: GameplayConfigRegistry
): number {
  const needsCfg = gameplay.protagonistNeeds;
  let bonus = 0;

  for (const m of needs.activeMoodlets) {
    if (m.expiresAtMin <= worldMinutes) continue;
    bonus += m.checkBonusDelta ?? 0;
    if (m.statBonus?.[statId]) bonus += m.statBonus[statId] ?? 0;
  }

  if (needs.prayerLuckUntilMin !== null && needs.prayerLuckUntilMin > worldMinutes) {
    bonus += gameplay.socialCheck.bonusCaps.prayerLuck > 0 ? 1 : 0;
  }

  if (needs.satiety < needsCfg.satiety.lowThreshold) bonus -= 1;
  if (needs.hygiene < needsCfg.hygiene.lowThreshold) bonus -= 1;

  const [focLo, focHi] = needsCfg.tension.focusedRange;
  if (statId === 'dom' && needs.tension >= focLo && needs.tension <= focHi) {
    bonus += 1;
  }

  return bonus;
}
