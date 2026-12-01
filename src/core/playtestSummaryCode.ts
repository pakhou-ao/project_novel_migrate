import { fnv1a32 } from './rng.ts';
import type { GameState } from './types.ts';

function readViteFeedbackUrl(): string {
  try {
    const env = (import.meta as { env?: Record<string, unknown> }).env;
    const raw = env?.VITE_ALPHA_FEEDBACK_URL;
    if (typeof raw === 'string' && raw.trim().startsWith('https://')) {
      return raw.trim();
    }
  } catch {
    // Headless Node ESM callers without Vite env fall back to default URL
  }
  return 'https://forms.gle/nagi-alpha-feedback';
}

export const ALPHA_FEEDBACK_FORM_URL = readViteFeedbackUrl();

function computeSummaryCrc4(payload: string): string {
  const hash = fnv1a32(`nagi-alpha-v1:${payload}`) & 0xffff;
  return hash.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Generate a spoiler-free, PII-free playtest summary code for Alpha feedback & balance collection.
 * Format: `NAGI-A1-D{day2}-{star}S-F{fame}-C{cashK}K-P{paidK}K-S{sess2}-G{gig2}-B{bounty2}-{body}-{status}-{crc4}`
 */
export function buildPlaytestSummaryCode(state: GameState): string {
  const day2 = String(Math.max(1, state.clock.dayNumber)).padStart(2, '0');
  const star = String(Math.max(1, Math.min(5, state.salon.starRating)));
  const fame = String(Math.max(1, Math.min(5, state.agency.fameTier)));
  const cashK = String(Math.max(0, Math.round(state.economy.cash / 1000)));
  const paidK = String(Math.max(0, Math.round(state.economy.paidThisMonth / 1000)));
  const sess2 = String(Math.max(0, state.metrics.bookedSessionsCompleted)).padStart(2, '0');
  const gig2 = String(Math.max(0, state.metrics.careerShiftsCompleted)).padStart(2, '0');
  const bounty2 = String(Math.max(0, state.metrics.agencyBountiesCompleted)).padStart(2, '0');
  const bodyClean = (state.physique.currentBodyId || 'B05').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const status =
    state.economy.assessmentsCompleted > 0
      ? state.economy.missedAssessmentsCount === 0
        ? 'OK'
        : `W${state.economy.missedAssessmentsCount}`
      : 'IP';

  const payload = `NAGI-A1-D${day2}-${star}S-F${fame}-C${cashK}K-P${paidK}K-S${sess2}-G${gig2}-B${bounty2}-${bodyClean}-${status}`;
  return `${payload}-${computeSummaryCrc4(payload)}`;
}

/**
 * Verify integrity of a desensitized Alpha playtest summary code.
 */
export function verifyPlaytestSummaryCode(code: string): boolean {
  const trimmed = String(code || '').trim().toUpperCase();
  const lastDash = trimmed.lastIndexOf('-');
  if (lastDash <= 0) return false;
  const payload = trimmed.slice(0, lastDash);
  const crc4 = trimmed.slice(lastDash + 1);
  if (!/^NAGI-A1-D\d{2,3}-\dS-F\d-C\d+K-P\d+K-S\d{2,}-G\d{2,}-B\d{2,}-[A-Z0-9]+-(?:OK|IP|W\d+)$/.test(payload)) {
    return false;
  }
  return crc4 === computeSummaryCrc4(payload);
}
