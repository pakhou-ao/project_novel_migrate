import type { GameState } from './types.ts';

export type SaveSlotId = 'auto' | 'slot_1' | 'slot_2' | 'slot_3';

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  label: string;
  empty: boolean;
  savedAtISO?: string;
  dateKey?: string;
  timeHHMM?: string;
  venueId?: string;
  cash?: number;
  dayNumber?: number;
}

export interface SaveEnvelopeV1 {
  schemaVersion: 1;
  savedAtISO: string;
  summary: {
    dateKey: string;
    timeHHMM: string;
    venueId: string;
    cash: number;
    dayNumber: number;
  };
  state: GameState;
}

const STORAGE_PREFIX = 'project_nagi_save_v1_';

export const SAVE_SLOT_DEFS: ReadonlyArray<{ id: SaveSlotId; label: string }> = [
  { id: 'auto', label: '自動存檔' },
  { id: 'slot_1', label: '檔案 1' },
  { id: 'slot_2', label: '檔案 2' },
  { id: 'slot_3', label: '檔案 3' },
];

export function serializeSaveEnvelope(state: GameState, savedAtISO = new Date().toISOString()): string {
  const env: SaveEnvelopeV1 = {
    schemaVersion: 1,
    savedAtISO,
    summary: {
      dateKey: state.clock.dateKey,
      timeHHMM: state.clock.timeHHMM,
      venueId: state.location.venueId,
      cash: state.economy.cash,
      dayNumber: state.clock.dayNumber,
    },
    state,
  };
  return JSON.stringify(env);
}

export function deserializeSaveEnvelope(rawJson: string): SaveEnvelopeV1 | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<SaveEnvelopeV1>;
    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      !parsed.state ||
      typeof parsed.state.worldMinutes !== 'number' ||
      !parsed.state.location ||
      !parsed.state.economy ||
      !parsed.state.needs
    ) {
      return null;
    }
    const env = parsed as SaveEnvelopeV1;
    if (!Array.isArray(env.state.unlockedAchievements)) {
      env.state.unlockedAchievements = [];
    }
    return env;
  } catch {
    return null;
  }
}

export function saveToSlot(slotId: SaveSlotId, state: GameState): SaveSlotSummary | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  const iso = new Date().toISOString();
  const raw = serializeSaveEnvelope(state, iso);
  window.localStorage.setItem(`${STORAGE_PREFIX}${slotId}`, raw);
  const label = SAVE_SLOT_DEFS.find((s) => s.id === slotId)?.label ?? slotId;
  return {
    slotId,
    label,
    empty: false,
    savedAtISO: iso,
    dateKey: state.clock.dateKey,
    timeHHMM: state.clock.timeHHMM,
    venueId: state.location.venueId,
    cash: state.economy.cash,
    dayNumber: state.clock.dayNumber,
  };
}

export function loadFromSlot(slotId: SaveSlotId): SaveEnvelopeV1 | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${slotId}`);
  if (!raw) return null;
  return deserializeSaveEnvelope(raw);
}

export function deleteSaveSlot(slotId: SaveSlotId): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(`${STORAGE_PREFIX}${slotId}`);
}

export function listSaveSlots(): SaveSlotSummary[] {
  return SAVE_SLOT_DEFS.map((def) => {
    const env = loadFromSlot(def.id);
    if (!env) {
      return { slotId: def.id, label: def.label, empty: true };
    }
    return {
      slotId: def.id,
      label: def.label,
      empty: false,
      savedAtISO: env.savedAtISO,
      dateKey: env.summary.dateKey,
      timeHHMM: env.summary.timeHHMM,
      venueId: env.summary.venueId,
      cash: env.summary.cash,
      dayNumber: env.summary.dayNumber,
    };
  });
}
