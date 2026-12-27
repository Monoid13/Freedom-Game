/** Instruments. Each call schedules a self-ending voice; nothing has to be cleaned up afterwards. */
import { hz } from './theory';

export interface Kit { ctx: BaseAudioContext; noise: AudioBuffer }

const nextRandom = (seed: number): number => (Math.imul(seed, 1664525) + 1013904223) | 0;

export function makeKit(ctx: BaseAudioContext): Kit {
  const n = Math.floor(ctx.sampleRate * 2);
  const noise = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noise.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < n; i++) {
    seed = nextRandom(seed);
    d[i] = seed / 2147483648;
  }
  return { ctx, noise };
}

/** A stone nave: early slaps, then a long dark tail. */
export function makeReverb(ctx: BaseAudioContext, seconds = 3.4): ConvolverNode {
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let seed = 99 + c * 7717;
    let lp = 0;
    for (let i = 0; i < n; i++) {
      seed = nextRandom(seed);
      const t = i / sr;
      // The tail darkens as it goes, as air and stone eat the treble.
      const k = 0.42 * Math.exp(-t * 1.1) + 0.05;
      lp += (seed / 2147483648 - lp) * k;
      d[i] = lp * Math.exp(-t * 2.1) * Math.min(1, t / 0.012);
    }
    for (const [ms, g] of [[13, 0.5], [23, -0.38], [37, 0.3], [53, -0.22]] as const) d[Math.floor(((ms + c * 3) / 1000) * sr)]! += g * 0.5;
    const end = Math.floor(sr * 0.05);
    for (let i = 0; i < end; i++) d[n - 1 - i]! *= i / end;
  }
  const node = ctx.createConvolver();
  node.normalize = true;
  node.buffer = buf;
  return node;
}

/** Attack and exponential decay that never clicks: starts and ends at true zero. */
function envelope(g: AudioParam, t: number, peak: number, attack: number, decay: number): number {
  const end = t + attack + decay * 1.25;
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  // Two straight-line-in-dB pieces, then the last whisper to zero.
  g.exponentialRampToValueAtTime(peak * 0.1, t + attack + decay * 0.5);
  g.exponentialRampToValueAtTime(peak * 0.004, t + attack + decay * 1.1);
  g.linearRampToValueAtTime(0, end);
  return end;
}

/** Swell with a held middle, for pads and drones. */
function swell(g: AudioParam, t: number, peak: number, attack: number, hold: number, release: number): number {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  g.setValueAtTime(peak, t + attack + hold);
  g.linearRampToValueAtTime(0, t + attack + hold + release);
  return t + attack + hold + release;
}

export interface ToneOpts {
  type?: OscillatorType; gain: number; attack?: number; decay: number; to?: number; bend?: number; lowpass?: number; detune?: number;
}

export function tone(k: Kit, out: AudioNode, t: number, freq: number, o: ToneOpts): void {
  const osc = k.ctx.createOscillator();
  const g = k.ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(18, o.to), t + (o.bend ?? o.decay));
  if (o.detune) osc.detune.value = o.detune;
  const end = envelope(g.gain, t, o.gain, o.attack ?? 0.004, o.decay);
  if (o.lowpass) {
    const f = k.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lowpass;
    osc.connect(f).connect(g).connect(out);
  } else osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(end + 0.02);
}

export interface HissOpts {
  type?: BiquadFilterType; freq: number; to?: number; q?: number; gain: number; attack?: number; decay: number; rate?: number;
}

export function hiss(k: Kit, out: AudioNode, t: number, o: HissOpts): void {
  const src = k.ctx.createBufferSource();
  src.buffer = k.noise;
  src.loop = true;
  src.playbackRate.value = o.rate ?? 1;
  const f = k.ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.setValueAtTime(o.freq, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + (o.attack ?? 0.004) + o.decay);
  f.Q.value = o.q ?? 1;
  const g = k.ctx.createGain();
  const end = envelope(g.gain, t, o.gain, o.attack ?? 0.004, o.decay);
  src.connect(f).connect(g).connect(out);
  // A different stretch of noise each time, so repeats do not sound stamped.
  src.start(t, (t * 0.618) % 1.7);
  src.stop(end + 0.02);
}

/** Cast bell: hum, prime, tierce, quint, nominal and two upper partials, each with its own life. */
const PARTIALS = [[0.5, 0.42, 1.25], [1, 1, 1], [1.19, 0.5, 0.75], [1.5, 0.26, 0.6], [2, 0.5, 0.5], [2.74, 0.2, 0.3], [4.07, 0.1, 0.16]] as const;

export function bell(k: Kit, out: AudioNode, t: number, freq: number, gain: number, decay: number, partials = 7): void {
  for (let i = 0; i < partials; i++) {
    const [ratio, level, life] = PARTIALS[i]!;
    if (freq * ratio > 9000) continue;
    tone(k, out, t, freq * ratio, { gain: gain * level * 0.42, attack: 0.003 + (ratio < 1 ? 0.03 : 0), decay: decay * life, detune: i % 2 ? 3 : -2 });
  }
}

/** Soft string pad: two detuned saws a voice behind a slow filter. */
export function pad(k: Kit, out: AudioNode, t: number, midi: number, gain: number, len: number): void {
  const { ctx } = k;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 0.4;
  f.frequency.setValueAtTime(320, t);
  f.frequency.linearRampToValueAtTime(860, t + len * 0.55);
  f.frequency.linearRampToValueAtTime(360, t + len + 1.6);
  const g = ctx.createGain();
  const end = swell(g.gain, t, gain, len * 0.42, len * 0.4, 1.9);
  f.connect(g).connect(out);
  for (const det of [-7, 6]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz(midi);
    o.detune.value = det;
    o.connect(f);
    o.start(t);
    o.stop(end + 0.02);
  }
}

/** Wordless voices: a reedy source through three vowel formants, with a late, human vibrato. */
export function choir(k: Kit, out: AudioNode, t: number, midi: number, gain: number, len: number, dark = false): void {
  const { ctx } = k;
  const g = ctx.createGain();
  const end = swell(g.gain, t, gain, Math.min(1.4, len * 0.35), len * 0.45, Math.min(1.5, len));
  const formants = dark ? [[380, 7, 1], [830, 9, 0.4], [2400, 12, 0.07]] as const : [[610, 7, 1], [1060, 9, 0.5], [2650, 12, 0.13]] as const;
  const source = ctx.createGain();
  for (const [freq, q, level] of formants) {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const fg = ctx.createGain();
    fg.gain.value = level * 2.4;
    source.connect(f).connect(fg).connect(g);
  }
  const vib = ctx.createOscillator();
  vib.frequency.value = 4.7 + (midi % 5) * 0.13;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, t);
  depth.gain.linearRampToValueAtTime(9, t + len * 0.6);
  vib.connect(depth);
  for (const det of [-6, 5]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz(midi);
    o.detune.value = det;
    depth.connect(o.detune);
    o.connect(source);
    o.start(t);
    o.stop(end + 0.02);
  }
  vib.start(t);
  vib.stop(end + 0.02);
  g.connect(out);
}

/** Bowed low string: root and fifth, breathing. */
export function drone(k: Kit, out: AudioNode, t: number, midi: number, gain: number, len: number): void {
  const { ctx } = k;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(170, t);
  f.frequency.linearRampToValueAtTime(330, t + len * 0.5);
  f.frequency.linearRampToValueAtTime(180, t + len + 1);
  f.Q.value = 1.1;
  const g = ctx.createGain();
  const end = swell(g.gain, t, gain, len * 0.35, len * 0.5, 1.7);
  f.connect(g).connect(out);
  for (const [n, det, level] of [[midi, -4, 1], [midi, 4, 1], [midi + 7, 1, 0.34]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz(n);
    o.detune.value = det;
    const og = ctx.createGain();
    og.gain.value = level;
    o.connect(og).connect(f);
    o.start(t);
    o.stop(end + 0.02);
  }
}

/** Water drop: a sine that chirps up as the bubble closes. */
export function drop(k: Kit, out: AudioNode, t: number, freq: number, gain: number): void {
  tone(k, out, t, freq * 0.94, { gain, to: freq, bend: 0.03, attack: 0.002, decay: 0.5 });
  tone(k, out, t, freq * 2.01, { gain: gain * 0.22, attack: 0.002, decay: 0.22 });
}

export function thump(k: Kit, out: AudioNode, t: number, freq: number, gain: number, decay = 0.32): void {
  tone(k, out, t, freq * 2.2, { gain, to: freq, bend: 0.07, attack: 0.003, decay });
  hiss(k, out, t, { type: 'lowpass', freq: freq * 9, gain: gain * 0.3, decay: 0.05 });
}

/** Handful of tiny knocks: stone cracking, embers, dirt. */
export function crackle(k: Kit, out: AudioNode, t: number, o: { count: number; span: number; freq: number; gain: number; decay?: number }): void {
  for (let i = 0; i < o.count; i++) {
    const r = Math.abs(Math.sin((i + 1) * 12.9898 + t * 7.13) * 43758.5453) % 1;
    const r2 = (r * 97.31) % 1;
    hiss(k, out, t + (i / o.count) * o.span * (0.6 + 0.4 * r), {
      freq: o.freq * (0.6 + r2 * 0.9), q: 5, gain: o.gain * (0.4 + 0.6 * r) * (1 - (i / o.count) * 0.5), attack: 0.0015, decay: o.decay ?? 0.035,
    });
  }
}
