import type { MusicScene } from './types';
import { type Kit, bell, choir, drone, drop, hiss, pad, thump, tone } from './synth';
import { type Bar, type LayerId, SCORES, STEPS, type Score, hz, layerLevel, planBar, sectionOf } from './theory';

const LAYERS: readonly LayerId[] = ['drone', 'pad', 'choir', 'bell', 'drop', 'pulse', 'drum', 'gong'];
const SEND: Record<LayerId, number> = { bell: 0.75, choir: 0.75, drop: 0.75, drone: 0.18, drum: 0.18, pad: 0.42, pulse: 0.42, gong: 0.42 };

/** What full heat brings: this much more speed, and at least this intensity. */
const QUICKER = 0.18;
const HOT = 0.85;

/** One playing piece. Asked from time to time to schedule what is due; keeps no timers of its own. */
export class Piece {
  private readonly bus: GainNode;
  private readonly wetBus: GainNode;
  private readonly layers = new Map<LayerId, GainNode>();
  private readonly score: Score;
  private bar = 0;
  private step = 0;
  private nextAt: number;
  private plan: Bar | null = null;
  private seed = 7;
  private ended = false;
  private heat = 0;

  constructor(private readonly kit: Kit, dry: AudioNode, wet: AudioNode, readonly scene: MusicScene, start: number, private intensity: number, from = 0) {
    this.bar = from;
    const { ctx } = kit;
    this.score = SCORES[scene];
    this.bus = ctx.createGain();
    this.wetBus = ctx.createGain();
    for (const g of [this.bus, this.wetBus]) {
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(10 ** (this.score.level / 20), start + (scene === 'boss' ? 0.4 : 1.2));
    }
    this.bus.connect(dry);
    this.wetBus.connect(wet);
    for (const id of LAYERS) {
      if (!this.score.layers[id]) continue;
      const g = ctx.createGain();
      g.gain.value = layerLevel(this.score, id, intensity);
      g.connect(this.bus);
      const send = ctx.createGain();
      send.gain.value = SEND[id];
      g.connect(send).connect(this.wetBus);
      this.layers.set(id, g);
    }
    this.nextAt = start + 0.05;
  }

  setIntensity(v: number, now: number): void {
    this.intensity = v;
    this.level(now);
  }

  /** The bell of the last floors, 0..1: the piece quickens, its low bell comes round more often, and it is never calm again. */
  setHeat(v: number, now: number): void {
    if (v === this.heat || this.scene !== 'undersun') return;
    this.heat = v;
    this.level(now);
  }

  private level(now: number): void {
    const v = Math.max(this.intensity, HOT * this.heat);
    for (const [id, g] of this.layers) g.gain.setTargetAtTime(layerLevel(this.score, id, v), now, 0.9);
  }

  /** Fade and stop. Call disconnect once the tails have rung out. */
  end(now: number, seconds: number): void {
    if (this.ended) return;
    this.ended = true;
    for (const g of [this.bus, this.wetBus]) {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, seconds / 4);
    }
  }

  disconnect(): void {
    this.bus.disconnect();
    this.wetBus.disconnect();
  }

  private readonly random = (): number => {
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  };

  /** Schedule every step that starts before `until`. */
  run(until: number, now: number): void {
    if (this.ended) return;
    const eighth = 30 / (this.score.bpm * (1 + QUICKER * this.heat));
    // After a long sleep pick up from now instead of rushing through the bars that were missed.
    if (this.nextAt < now) this.nextAt = now + 0.05;
    while (this.nextAt < until) {
      if (this.step === 0 || !this.plan) this.plan = planBar(this.score, this.bar, this.plan?.chord ?? null, this.random);
      this.play(this.plan, this.step, this.nextAt, eighth);
      this.nextAt += eighth;
      this.step++;
      if (this.step === STEPS) { this.step = 0; this.bar++; }
    }
  }

  private play(bar: Bar, step: number, t: number, eighth: number): void {
    const { kit, scene } = this;
    const len = eighth * STEPS;
    const { texture } = sectionOf(this.score, this.bar);
    const at = (id: LayerId): GainNode | undefined => (texture[id] === 0 ? undefined : this.layers.get(id));
    const dress = (id: LayerId): number => texture[id] ?? 1;
    if (step === 0) {
      const d = at('drone');
      if (d) drone(kit, d, t, bar.bass, 0.085 * dress('drone'), len);
      const p = at('pad');
      if (p) for (const n of bar.chord) pad(kit, p, t, n, 0.04 * dress('pad'), len);
      const c = at('choir');
      // Voices answer every other bar, so that silence stays part of the piece.
      if (c && (scene === 'boss' || this.bar % 2 === 1)) {
        const dark = scene === 'undersun';
        for (const n of bar.chord) choir(kit, c, t + 0.05, n - (dark ? 12 : 0), 0.12 * dress('choir'), len * 0.9, dark);
      }
      const g = at('gong');
      if (g && this.bar % (this.heat < 0.3 ? 4 : this.heat < 0.8 ? 2 : 1) === 0) { bell(kit, g, t, hz(bar.bass) * 1.02, 0.26, 6); hiss(kit, g, t, { freq: 240, q: 0.7, gain: 0.05, attack: 0.02, decay: 2 }); }
    }
    const b = at('bell');
    const dr = at('drop');
    for (const n of bar.melody) {
      if (n.step !== step) continue;
      const late = this.random() * 0.02;
      if (b) bell(kit, b, t + late, hz(n.midi), 0.12 * n.velocity * dress('bell'), scene === 'boss' ? 1.4 : 3.4, 5);
      if (dr) {
        drop(kit, dr, t + late, hz(n.midi + 12), 0.1 * n.velocity * dress('drop'));
        // Its echo off the far wall.
        drop(kit, dr, t + late + eighth * 1.5, hz(n.midi + 12), 0.042 * n.velocity * dress('drop'));
      }
    }
    const boss = scene === 'boss';
    const pu = at('pulse');
    if (pu) {
      // Bass and chord tones only; -1 rests, 1 and 2 pick the chord's middle and upper voice.
      const v = (boss ? [0, 2, 0, 1, 0, 2, 1, 2] : [0, -1, 2, -1, 0, -1, 2, 1])[step]!;
      if (v >= 0) tone(kit, pu, t, hz(v === 0 ? bar.bass + 12 : bar.chord[v]! - 12), { type: 'triangle', gain: (step % 4 === 0 ? 0.21 : 0.14) * dress('pulse'), attack: 0.008, decay: eighth * 1.1, lowpass: 900 });
    }
    const dm = at('drum');
    if (dm) {
      const v = (boss ? [1, 0, 0.35, 0.55, 0.85, 0, 0.45, 0.6] : [1, 0, 0, 0.4, 0, 0, 0.5, 0])[step]!;
      if (v) thump(kit, dm, t, step === 0 ? 52 : 64, 0.44 * v * dress('drum'), 0.42);
    }
  }
}
