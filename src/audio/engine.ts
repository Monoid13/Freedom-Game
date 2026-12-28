import type { GameEvent, GameState } from '../core/index';
import { lampDir } from '../core/index';
import { heatOf } from '../render/timeline';
import { Piece } from './music';
import { type Hit, SOUNDS, type SoundId, TRIM, collect, wetOf } from './sfx';
import { type Kit, makeKit, makeReverb } from './synth';
import type { GameAudio, MusicScene, UiSound, Volumes } from './types';

/** Seconds of music kept scheduled ahead, enough to ride out a busy frame. */
const AHEAD = 0.6;
const TICK_MS = 150;
/** Seconds between building a sound of a turn and hearing it. */
const LEAD = 0.04;
/** Brings the instruments up to a level where effects sit about 10 dB above them. */
const MUSIC_TRIM = 1.9;

/** The mixer, on any kind of context, so that the bench can render it offline. */
export class Mixer {
  readonly kit: Kit;
  private readonly master: GainNode;
  private readonly music: GainNode;
  private readonly sfx: GainNode;
  private readonly musicWet: GainNode;
  private readonly sfxWet: GainNode;

  constructor(readonly ctx: BaseAudioContext) {
    this.kit = makeKit(ctx);
    this.master = ctx.createGain();
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.musicWet = ctx.createGain();
    this.sfxWet = ctx.createGain();
    const verb = makeReverb(ctx);
    const verbOut = ctx.createGain();
    verbOut.gain.value = 1.15;
    this.musicWet.connect(verb);
    this.sfxWet.connect(verb);
    verb.connect(verbOut).connect(this.master);
    this.music.connect(this.master);
    this.sfx.connect(this.master);
    // Rumble below hearing only eats headroom.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 28;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 5;
    limiter.ratio.value = 18;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    const trim = ctx.createGain();
    trim.gain.value = 0.72; // takes back the compressor's built-in make-up gain
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = softCeiling();
    this.master.connect(hp).connect(limiter).connect(trim).connect(ceiling).connect(ctx.destination);
  }

  setVolumes(v: Volumes, ramp: boolean): void {
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, x: number, trim = 1): void => {
      const g = trim * Math.max(0, Math.min(1, x)) ** 2; // sliders feel even when gain is squared
      if (ramp) p.setTargetAtTime(g, t, 0.03);
      else p.value = g;
    };
    set(this.master.gain, v.master);
    set(this.music.gain, v.music, MUSIC_TRIM);
    set(this.musicWet.gain, v.music, MUSIC_TRIM);
    set(this.sfx.gain, v.sfx);
    set(this.sfxWet.gain, v.sfx);
  }

  piece(scene: MusicScene, at: number, intensity: number, from = 0): Piece { return new Piece(this.kit, this.music, this.musicWet, scene, at, intensity, from); }

  play(id: SoundId, at: number, pan = 0, count = 1): void {
    const { ctx } = this;
    const out = ctx.createGain();
    out.gain.value = 10 ** (TRIM[id] / 20) * Math.min(1.35, 1 + (count - 1) * 0.12);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    out.connect(p).connect(this.sfx);
    const send = ctx.createGain();
    send.gain.value = wetOf(id);
    p.connect(send).connect(this.sfxWet);
    SOUNDS[id](this.kit, out, at, count);
  }
}

/** Straight up to 0.7, then bends so that nothing can pass 0.98. */
export function softCeiling(n = 2049): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
  }
  return c;
}

/** Plays a turn's sounds. One that was held up starts as soon as it can, and none is kept for a page that was put aside. */
const sound = (ctx: AudioContext, mixer: Mixer, h: Hit, from: number): void => {
  if (ctx.state === 'running') mixer.play(h.id, Math.max(from + h.at, ctx.currentTime + 0.003), h.pan, h.count);
};

export function buildAudio(): GameAudio {
  let ctx: AudioContext | null = null;
  let mixer: Mixer | null = null;
  let volumes: Volumes = { master: 0.8, music: 0.7, sfx: 0.85 };
  let wanted: MusicScene | null = null;
  let intensity = 0;
  let heat = 0;
  let piece: Piece | null = null;
  let held = false;
  let failed = false;
  const heard = new Map<MusicScene, number>();
  const lastUi = new Map<UiSound, number>();

  function tick(): void {
    if (ctx && piece && ctx.state === 'running') piece.run(ctx.currentTime + AHEAD, ctx.currentTime);
  }

  function startMusic(): void {
    if (!ctx || !mixer) return;
    const now = ctx.currentTime;
    if (piece && piece.scene === wanted) { piece.setIntensity(intensity, now); return; }
    if (piece) {
      const old = piece;
      old.end(now, wanted === 'boss' ? 0.9 : 3);
      setTimeout(() => old.disconnect(), 12000);
      piece = null;
    }
    if (wanted) {
      // Come back to a piece one section further on, so that a return is not a rerun.
      const visit = heard.get(wanted) ?? 0;
      heard.set(wanted, visit + 1);
      piece = mixer.piece(wanted, now + 0.1, intensity, visit * 8);
      piece.setHeat(heat, now);
    }
    tick();
  }

  /** Notes are written a little ahead. A hidden page writes none, and nothing wakes it. */
  let timer: ReturnType<typeof setInterval> | null = null;
  const beat = (): void => { timer ??= setInterval(tick, TICK_MS); };

  function setup(): boolean {
    if (ctx) return true;
    if (failed || typeof AudioContext === 'undefined') return false;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      mixer = new Mixer(ctx);
      mixer.setVolumes(volumes, false);
    } catch {
      // No sound device or no permission: the game goes on in silence.
      failed = true;
      ctx = null;
      mixer = null;
      return false;
    }
    if (!held) beat();
    startMusic();
    return true;
  }

  /** Turns to the Gathering when events last came. */
  let gatherIn = -1;
  /** Where the lamp of this floor pointed then. */
  let lampAt = -1;

  const wake = (): void => {
    if (ctx && !held) beat();
    if (ctx && !held && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().then(tick, () => undefined);
  };

  return {
    unlock() { held = false; if (setup()) wake(); },
    onEvents(events: GameEvent[], state: GameState) {
      const wasIn = gatherIn;
      const lampWas = lampAt;
      ({ gatherIn } = state.floor);
      lampAt = state.floor.lamp ? lampDir(state.floor) : -1;
      heat = heatOf(state.floor);
      if (ctx) piece?.setHeat(heat, ctx.currentTime);
      if (!ctx || !mixer || ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.012;
      for (const h of collect(events, state, wasIn, lampWas)) {
        // Building a sound costs a slow machine more than a picture does. What comes later is built later, so that the press is answered first.
        if (h.at < LEAD) sound(ctx, mixer, h, t);
        else setTimeout(sound, (h.at - LEAD) * 1000, ctx, mixer, h, t);
      }
    },
    ui(kind) {
      if (!ctx || !mixer || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      if (t - (lastUi.get(kind) ?? -1) < 0.045) return;
      lastUi.set(kind, t);
      mixer.play(`ui_${kind}`, t + 0.005);
    },
    setMusic(scene, level = intensity) {
      intensity = Math.max(0, Math.min(1, level));
      wanted = scene;
      startMusic();
    },
    setVolumes(v) { volumes = { ...v }; mixer?.setVolumes(volumes, true); },
    suspend() {
      held = true;
      if (timer !== null) clearInterval(timer);
      timer = null;
      if (ctx?.state === 'running') void ctx.suspend().catch(() => undefined);
    },
    resume() { held = false; wake(); },
  };
}
