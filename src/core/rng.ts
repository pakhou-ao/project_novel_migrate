/**
 * Deterministic 32-bit FNV-1a hash + Mulberry32 PRNG for reproducible
 * timetables, social dice checks, and headless QA smoke playthroughs.
 */

export interface DeterministicRng {
  nextFloat(): number;
  nextInt(minIncl: number, maxIncl: number): number;
  pick<T>(items: readonly T[]): T;
  state(): number;
}

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createRng(initialState: number): DeterministicRng {
  let s = initialState >>> 0;
  if (s === 0) s = 0x9e3779b9;

  const nextFloat = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    nextFloat,
    nextInt(minIncl: number, maxIncl: number): number {
      const lo = Math.ceil(minIncl);
      const hi = Math.floor(maxIncl);
      if (hi <= lo) return lo;
      return lo + Math.floor(nextFloat() * (hi - lo + 1));
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new Error('Cannot pick from an empty array.');
      }
      return items[Math.floor(nextFloat() * items.length)];
    },
    state(): number {
      return s >>> 0;
    },
  };
}
