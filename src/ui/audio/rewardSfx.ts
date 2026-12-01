import { loadAudioSettings } from '../phone/SettingsStylizedPanel.tsx';

let sharedAudioCtx: AudioContext | null = null;

function getSfxContext(): { ctx: AudioContext; gainScale: number } | null {
  if (typeof window === 'undefined') return null;
  const settings = loadAudioSettings();
  if (!settings.masterEnabled || settings.sfxMuted || settings.sfxPct <= 0) {
    return null;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    const minB = 0;
    const maxB = 1;
    const deadzone = 0.001;
    const rawRatio = settings.sfxPct / 100;
    const gainScale =
      minB >= maxB
        ? minB
        : Math.abs(rawRatio - minB) < deadzone
          ? minB
          : Math.max(minB, Math.min(maxB, rawRatio));
    return {
      ctx: sharedAudioCtx,
      gainScale,
    };
  } catch {
    return null;
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'sine',
  endFreq?: number
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Play warm, crisp coin chime when cash increases.
 */
export function playCashGainSfx(): void {
  const audio = getSfxContext();
  if (!audio) return;
  try {
    const vol = 0.13 * audio.gainScale;
    scheduleTone(audio.ctx, 1046.5, 0, 0.11, vol, 'triangle');
    scheduleTone(audio.ctx, 1318.5, 0.055, 0.12, vol * 0.95, 'triangle');
    scheduleTone(audio.ctx, 1567.98, 0.11, 0.2, vol * 0.9, 'sine');
  } catch {
    // Silently ignore WebAudio playback errors
  }
}

/**
 * Play soft tactile click-chime when cash is spent.
 */
export function playCashSpendSfx(): void {
  const audio = getSfxContext();
  if (!audio) return;
  try {
    const vol = 0.09 * audio.gainScale;
    scheduleTone(audio.ctx, 659.25, 0, 0.08, vol, 'triangle', 523.25);
    scheduleTone(audio.ctx, 493.88, 0.055, 0.11, vol * 0.85, 'sine');
  } catch {
    // Silently ignore WebAudio playback errors
  }
}

/**
 * Play bright celadon harmonic shimmer when a dice check succeeds.
 */
export function playCheckSuccessSfx(): void {
  const audio = getSfxContext();
  if (!audio) return;
  try {
    const vol = 0.11 * audio.gainScale;
    scheduleTone(audio.ctx, 783.99, 0, 0.16, vol, 'sine');
    scheduleTone(audio.ctx, 987.77, 0.05, 0.18, vol * 0.9, 'sine');
    scheduleTone(audio.ctx, 1174.66, 0.1, 0.24, vol * 0.95, 'triangle');
  } catch {
    // Silently ignore WebAudio playback errors
  }
}
