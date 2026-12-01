import type { GameplayConfigRegistry, NpcRuntimeState } from './types.ts';

/**
 * Initialize all hidden relationship sliders from gameplay-config.json defaults.
 * Sliders remain strictly invisible in player UI (`sliderVisibility === "hidden"`).
 */
export function createInitialHiddenSliders(relCfg: GameplayConfigRegistry['relationships']): {
  hiddenSliders: Record<string, number>;
  sliderShiftCounts: Record<string, number>;
} {
  const hiddenSliders: Record<string, number> = {};
  const sliderShiftCounts: Record<string, number> = {};
  for (const s of relCfg.sliders) {
    hiddenSliders[s.id] = s.default;
    sliderShiftCounts[s.id] = 0;
  }
  return { hiddenSliders, sliderShiftCounts };
}

/**
 * Apply subtle pervasive micro-shifts across hidden relationship sliders.
 * Returns count of sliders whose values changed so telemetry can audit wiring.
 */
export function applyPervasiveMicroShift(
  npc: NpcRuntimeState,
  rawDeltas: Record<string, number>,
  interactionType: string,
  relCfg: GameplayConfigRegistry['relationships']
): number {
  if (!relCfg.pervasiveMicroShift.enabled) return 0;
  const weight = relCfg.interactionWeights[interactionType] ?? 1.0;
  const decayThreshold = relCfg.impactCaps.repeatDecayAfter;

  let changedCount = 0;
  for (const sliderDef of relCfg.sliders) {
    const raw = rawDeltas[sliderDef.id];
    if (!raw) continue;

    const prevValue = npc.hiddenSliders[sliderDef.id] ?? sliderDef.default;
    const seenCount = npc.sliderShiftCounts[sliderDef.id] ?? 0;
    const decayFactor = seenCount > decayThreshold ? 0.5 : 1.0;
    const scaled = Math.round(raw * weight * decayFactor);
    const step = scaled === 0 ? Math.sign(raw) : scaled;

    const isUnidirectional = sliderDef.min >= 0;
    const maxCap = isUnidirectional
      ? Math.min(sliderDef.max, relCfg.impactCaps.unidirectionalExtremeCap)
      : Math.min(sliderDef.max, relCfg.impactCaps.bidirectionalExtremeCap);
    const minCap = isUnidirectional
      ? sliderDef.min
      : Math.max(sliderDef.min, -relCfg.impactCaps.bidirectionalExtremeCap);

    const nextValue = Math.max(minCap, Math.min(maxCap, prevValue + step));
    npc.hiddenSliders[sliderDef.id] = nextValue;
    npc.sliderShiftCounts[sliderDef.id] = seenCount + 1;
    if (nextValue !== prevValue) changedCount++;
  }
  return changedCount;
}

export function addAffinityPoints(
  npc: NpcRuntimeState,
  delta: number,
  relCfg: GameplayConfigRegistry['relationships']
): void {
  npc.affinityPoints = Math.max(-20, npc.affinityPoints + delta);
  const rawStage = Math.floor(Math.max(0, npc.affinityPoints) / relCfg.stages.pointsPerStage);
  npc.affinityStage = Math.min(relCfg.stages.maxStage, rawStage);
}
