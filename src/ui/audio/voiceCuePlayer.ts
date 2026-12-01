import { loadAudioSettings } from '../phone/SettingsStylizedPanel.tsx';

let voiceAudioCtx: AudioContext | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeGainNode: GainNode | null = null;
let activeOscillators: OscillatorNode[] = [];
let cueSequence = 0;

function getVoiceAudioConfig(): { volume: number } | null {
  if (typeof window === 'undefined') return null;
  const settings = loadAudioSettings();
  if (!settings.masterEnabled || !settings.voiceEnabled || settings.voicePct <= 0) {
    return null;
  }
  const minB = 0;
  const maxB = 1;
  const deadzone = 0.001;
  const rawVol = settings.voicePct / 100;
  const volume =
    minB >= maxB
      ? minB
      : Math.abs(rawVol - minB) < deadzone
        ? minB
        : Math.max(minB, Math.min(maxB, rawVol));
  return { volume };
}

function getVoiceWebAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!voiceAudioCtx) {
      voiceAudioCtx = new Ctor();
    }
    if (voiceAudioCtx.state === 'suspended') {
      void voiceAudioCtx.resume().catch(() => {});
    }
    return voiceAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Cleanly fade out and stop any currently playing voice cue or harmonic greeting chime.
 */
export function stopVoiceCue(): void {
  cueSequence += 1;
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.src = '';
    } catch {
      // Ignore cleanup errors
    }
    activeHtmlAudio = null;
  }
  if (activeGainNode && voiceAudioCtx) {
    try {
      const now = voiceAudioCtx.currentTime;
      activeGainNode.gain.cancelScheduledValues(now);
      activeGainNode.gain.setValueAtTime(Math.max(0.0001, activeGainNode.gain.value), now);
      activeGainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    } catch {
      // Ignore fade errors
    }
  }
  for (const osc of activeOscillators) {
    try {
      osc.stop(voiceAudioCtx ? voiceAudioCtx.currentTime + 0.07 : 0);
    } catch {
      // Ignore stop errors
    }
  }
  activeOscillators = [];
  activeGainNode = null;
}

function resolveEmotionSemitones(emotion?: string): [number, number] {
  const key = (emotion ?? '').toLowerCase();
  if (key.includes('warm') || key.includes('happy') || key.includes('smile')) return [0, 4];
  if (key.includes('teas') || key.includes('flirt') || key.includes('playful')) return [2, 7];
  if (key.includes('shy') || key.includes('soft') || key.includes('sad')) return [-2, 3];
  return [0, 5];
}

function playSoftHarmonicChime(
  volume: number,
  emotion?: string,
  pitchShiftSemitones = 0
): void {
  const ctx = getVoiceWebAudioContext();
  if (!ctx) return;
  try {
    const [s1, s2] = resolveEmotionSemitones(emotion);
    const baseHz = 440 * Math.pow(2, pitchShiftSemitones / 12);
    const f1 = baseHz * Math.pow(2, s1 / 12);
    const f2 = baseHz * Math.pow(2, s2 / 12);

    const now = ctx.currentTime;
    const master = ctx.createGain();
    const peak = 0.065 * volume;
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(peak, now + 0.025);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    master.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(f1, now);
    osc1.connect(master);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(f2, now + 0.055);
    osc2.connect(master);

    osc1.start(now);
    osc2.start(now + 0.055);
    osc1.stop(now + 0.36);
    osc2.stop(now + 0.36);

    activeGainNode = master;
    activeOscillators = [osc1, osc2];
  } catch {
    // Ignore audio context errors
  }
}

/**
 * Play a VN voice cue (`/audio/voice/<clipId>.opus`) with automatic fallback to a gentle
 * WebAudio harmonic greeting chime when the batch audio asset is not yet generated.
 */
export function playVoiceCue(clipId?: string, emotion?: string): void {
  const cfg = getVoiceAudioConfig();
  stopVoiceCue();
  if (!cfg) return;

  const seq = cueSequence;
  if (!clipId || typeof Audio === 'undefined') {
    playSoftHarmonicChime(cfg.volume, emotion);
    return;
  }

  let fallbackTriggered = false;
  const triggerFallback = () => {
    if (fallbackTriggered || seq !== cueSequence) return;
    fallbackTriggered = true;
    activeHtmlAudio = null;
    playSoftHarmonicChime(cfg.volume, emotion);
  };

  try {
    const audio = new Audio(`/audio/voice/${encodeURIComponent(clipId)}.opus`);
    audio.volume = cfg.volume;
    activeHtmlAudio = audio;
    audio.addEventListener('error', triggerFallback, { once: true });
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(triggerFallback);
    }
  } catch {
    triggerFallback();
  }
}

/**
 * Play a subtle character-pitched harmonic greeting chime when tapping a Chibi character.
 */
export function playChibiGreeting(npcId: string, emotion?: string): void {
  const cfg = getVoiceAudioConfig();
  stopVoiceCue();
  if (!cfg) return;

  let hash = 0;
  for (let i = 0; i < npcId.length; i += 1) {
    hash = (hash * 31 + npcId.charCodeAt(i)) | 0;
  }
  const semitoneOffset = ((Math.abs(hash) % 7) - 3);
  playSoftHarmonicChime(cfg.volume, emotion, semitoneOffset);
}
