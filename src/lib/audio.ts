/**
 * Gentle Web Audio API chime and 100% offline ambient soundscape generator
 * (Brown noise, Pink noise, Soft rain — zero external audio files, off by default).
 * Fails silently when AudioContext is blocked or unsupported.
 */

export type AmbientSoundType = 'off' | 'brown' | 'pink' | 'rain';

let audioCtx: AudioContext | null = null;

interface ActiveAmbient {
  kind: Exclude<AmbientSoundType, 'off'>;
  source: AudioBufferSourceNode;
  gain: GainNode;
  lfo?: OscillatorNode;
  lfoGain?: GainNode;
}

let activeAmbient: ActiveAmbient | null = null;
const bufferCache = new Map<Exclude<AmbientSoundType, 'off'>, AudioBuffer>();

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

export function playGentleChime(kind: 'checkin' | 'complete' | 'endingSoon' = 'complete'): void {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes =
      kind === 'complete' ? [523.25, 659.25] : kind === 'endingSoon' ? [392] : [440];
    const peakGain = kind === 'endingSoon' ? 0.035 : 0.06;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.0001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + i * 0.16 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.95);
    });
  } catch {
    // Non-critical sensory cue — ignore cleanly.
  }
}

function buildNoiseBuffer(
  ctx: AudioContext,
  kind: Exclude<AmbientSoundType, 'off'>,
): AudioBuffer {
  const cached = bufferCache.get(kind);
  if (cached && cached.sampleRate === ctx.sampleRate) return cached;

  const durationSeconds = 4;
  const length = ctx.sampleRate * durationSeconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  if (kind === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
  } else {
    // Paul Kellet's pink noise filter (smooth -3dB/octave roll-off for Pink & Rain)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.11));
    }
  }

  // Seamless loop crossfade over the final 0.15s so the 4s loop has zero click.
  const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.15), Math.floor(length / 4));
  for (let i = 0; i < fadeSamples; i += 1) {
    const t = i / fadeSamples;
    const endIdx = length - fadeSamples + i;
    data[endIdx] = data[endIdx] * (1 - t) + data[i] * t;
  }

  bufferCache.set(kind, buffer);
  return buffer;
}

function gainLevelFor(kind: Exclude<AmbientSoundType, 'off'>, volume: number): number {
  const clamped = Math.max(0.05, Math.min(1, volume));
  const baseScale = kind === 'brown' ? 0.24 : kind === 'pink' ? 0.17 : 0.20;
  return clamped * baseScale;
}

export function stopAmbientSound(fadeSeconds = 0.35): void {
  const current = activeAmbient;
  activeAmbient = null;
  if (!current) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const fade = Math.max(0.02, fadeSeconds);
    current.gain.gain.cancelScheduledValues(now);
    current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
    current.gain.gain.exponentialRampToValueAtTime(0.0001, now + fade);
    const stopAt = now + fade + 0.05;
    current.source.stop(stopAt);
    current.lfo?.stop(stopAt);
  } catch {
    // Ignore already-stopped audio nodes.
  }
}

export function startAmbientSound(
  kind: AmbientSoundType,
  volume = 0.45,
): void {
  if (kind === 'off') {
    stopAmbientSound(0.35);
    return;
  }
  try {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    stopAmbientSound(0.2);

    const buffer = buildNoiseBuffer(ctx, kind);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    if (kind === 'brown') {
      filter.type = 'lowpass';
      filter.frequency.value = 380;
      filter.Q.value = 0.7;
    } else if (kind === 'pink') {
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      filter.Q.value = 0.5;
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.65;
    }

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const targetGain = gainLevelFor(kind, volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(targetGain, now + 0.45);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    let lfo: OscillatorNode | undefined;
    let lfoGain: GainNode | undefined;
    if (kind === 'rain') {
      // Slow breathing rain swell modulation (0.16 Hz)
      lfo = ctx.createOscillator();
      lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.16;
      lfoGain.gain.value = targetGain * 0.18;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start(now);
    }

    source.start(now);
    activeAmbient = { kind, source, gain, lfo, lfoGain };
  } catch {
    // Gracefully ignore when browser audio is unavailable.
  }
}

export function setAmbientSoundVolume(volume: number): void {
  const current = activeAmbient;
  if (!current) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const target = gainLevelFor(current.kind, volume);
    current.gain.gain.cancelScheduledValues(now);
    current.gain.gain.setTargetAtTime(target, now, 0.08);
    if (current.lfoGain) {
      current.lfoGain.gain.setTargetAtTime(target * 0.18, now, 0.08);
    }
  } catch {
    // Ignore audio context errors.
  }
}
