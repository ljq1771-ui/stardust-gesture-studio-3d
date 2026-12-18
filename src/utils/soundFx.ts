import type { ShapeId } from '../types';

let audioCtx: AudioContext | null = null;
let lastFlightPingMs = 0;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

const SHAPE_CHORDS: Record<ShapeId, number[]> = {
  tree: [523.25, 659.25, 783.99, 1046.5],
  butterfly: [587.33, 739.99, 880.0, 1174.66],
  heart: [493.88, 622.25, 739.99, 987.77],
  nebula: [440.0, 554.37, 659.25, 987.77],
  saturn: [392.0, 587.33, 783.99, 1174.66],
  flower: [523.25, 659.25, 880.0, 1318.51],
  brand: [523.25, 783.99, 1046.5, 1318.51],
};

/**
 * Spatial morph soundscape: shimmering harmonic arpeggio + airy stardust whoosh sweep
 */
export function playMorphChime(shape: ShapeId, muted: boolean) {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = SHAPE_CHORDS[shape];

  // 1. Shimmering harmonic arpeggio
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.055);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.008, now + idx * 0.055 + 0.65);

    gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
    gain.gain.exponentialRampToValueAtTime(0.042, now + idx * 0.055 + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.85);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.055);
    osc.stop(now + idx * 0.055 + 0.9);
  });

  // 2. Soft bandpass-filtered stardust whoosh
  const bufferSize = Math.floor(ctx.sampleRate * 0.45);
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 3.5;
  filter.frequency.setValueAtTime(600, now);
  filter.frequency.exponentialRampToValueAtTime(2800, now + 0.42);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, now);
  nGain.gain.exponentialRampToValueAtTime(0.035, now + 0.14);
  nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(ctx.destination);
  noise.start(now);
}

export function playFlightShimmer(muted: boolean) {
  if (muted) return;
  const nowMs = performance.now();
  if (nowMs - lastFlightPingMs < 480) return;
  lastFlightPingMs = nowMs;

  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const pentatonic = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
  const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.018, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.36);
}

export function playFireworkChime(muted: boolean) {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  [880, 1174.66, 1567.98].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + i * 0.03);
    gain.gain.setValueAtTime(0.0001, now + i * 0.03);
    gain.gain.exponentialRampToValueAtTime(0.032, now + i * 0.03 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.03 + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.03);
    osc.stop(now + i * 0.03 + 0.48);
  });
}
