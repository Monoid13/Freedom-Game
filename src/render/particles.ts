import { FX } from './shaders';
import type { QuadBatch } from './gl';

export interface Spray {
  mode?: number;
  count: number;
  /** Seconds. */
  life: number;
  size: number;
  speed: number;
  /** Main direction in radians on the floor; spread of 2π is all round. */
  angle?: number;
  spread?: number;
  /** Upward speed and gravity, tiles per second. */
  lift?: number;
  gravity?: number;
  drag?: number;
  color: readonly [number, number, number];
  alpha?: number;
  /** Start scattered within this radius. */
  jitter?: number;
  z?: number;
  grow?: number;
}

const N = 16; // x y z vx vy vz life max size r g b a mode rot spin
const EXTRA = 3; // gravity drag grow

/** Fixed pool: spawning never allocates, and the oldest are recycled first. */
export class Particles {
  private readonly p: Float32Array;
  private readonly q: Float32Array;
  private cursor = 0;
  /** Scales every spray, for low quality and reduced motion. */
  density = 1;

  constructor(readonly capacity: number) {
    this.p = new Float32Array(capacity * N);
    this.q = new Float32Array(capacity * EXTRA);
  }

  clear(): void { this.p.fill(0); }

  emit(x: number, y: number, s: Spray): void {
    const { p, q } = this;
    const want = s.count * this.density;
    const count = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const c = this.cursor;
      this.cursor = (c + 1) % this.capacity;
      const i = c * N;
      const a = (s.angle ?? 0) + (Math.random() - 0.5) * (s.spread ?? Math.PI * 2);
      const v = s.speed * (0.35 + Math.random() * 0.75);
      const ja = Math.random() * 6.283;
      const jr = Math.sqrt(Math.random()) * (s.jitter ?? 0);
      p[i] = x + Math.cos(ja) * jr;
      p[i + 1] = y + Math.sin(ja) * jr;
      p[i + 2] = s.z ?? 0;
      p[i + 3] = Math.cos(a) * v;
      p[i + 4] = Math.sin(a) * v * 0.8;
      p[i + 5] = (s.lift ?? 0) * (0.5 + Math.random() * 0.8);
      p[i + 6] = p[i + 7] = s.life * (0.6 + Math.random() * 0.6);
      p[i + 8] = s.size * (0.6 + Math.random() * 0.8);
      p[i + 9] = s.color[0];
      p[i + 10] = s.color[1];
      p[i + 11] = s.color[2];
      p[i + 12] = s.alpha ?? 1;
      p[i + 13] = s.mode ?? (s.grow ? FX.smoke : FX.dot);
      p[i + 14] = Math.random() * 6.283;
      p[i + 15] = (Math.random() - 0.5) * 9;
      const j = c * EXTRA;
      q[j] = s.gravity ?? 0;
      q[j + 1] = s.drag ?? 2;
      q[j + 2] = s.grow ?? 0;
    }
  }

  update(dt: number): void {
    const { p, q } = this;
    for (let c = 0, i = 0, j = 0; c < this.capacity; c++, i += N, j += EXTRA) {
      if (p[i + 6]! <= 0) continue;
      p[i + 6]! -= dt;
      const k = Math.max(0, 1 - q[j + 1]! * dt);
      p[i + 3]! *= k;
      p[i + 4]! *= k;
      p[i + 5]! -= q[j]! * dt;
      p[i]! += p[i + 3]! * dt;
      p[i + 1]! += p[i + 4]! * dt;
      p[i + 2]! += p[i + 5]! * dt;
      if (p[i + 2]! < 0) { // settle, with one dull bounce
        p[i + 2] = 0;
        p[i + 5]! *= -0.25;
        p[i + 3]! *= 0.5;
        p[i + 4]! *= 0.5;
        p[i + 15]! *= 0.4;
      }
      p[i + 8]! += q[j + 2]! * dt;
      p[i + 14]! += p[i + 15]! * dt;
    }
  }

  draw(b: QuadBatch): void {
    const { p } = this;
    const d = b.data;
    for (let c = 0, i = 0; c < this.capacity; c++, i += N) {
      const life = p[i + 6]!;
      if (life <= 0) continue;
      const o = b.next();
      if (o < 0) return;
      const t = life / p[i + 7]!;
      const fade = Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 12 + 0.25);
      const s = p[i + 8]!;
      const mode = p[i + 13]!;
      d[o] = p[i]!;
      d[o + 1] = p[i + 1]! - p[i + 2]!;
      d[o + 2] = s;
      d[o + 3] = mode === FX.chip ? s * 0.8 : mode === FX.leaf ? s * 0.6 : s;
      d[o + 4] = p[i + 9]!;
      d[o + 5] = p[i + 10]!;
      d[o + 6] = p[i + 11]!;
      d[o + 7] = p[i + 12]! * fade;
      d[o + 8] = mode;
      d[o + 9] = p[i + 14]!;
      d[o + 10] = 0;
      d[o + 11] = 0;
    }
  }
}

