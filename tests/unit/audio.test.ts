import { describe, expect, it } from 'vitest';
import type { Enemy, EnemyKind, GameEvent } from '../../src/core/index';
import { newRun } from '../../src/core/index';
import type { MusicScene } from '../../src/audio/index';
import { MAX_HITS, collect } from '../../src/audio/sfx';
import { BOSS } from '../../src/render/timeline';
import { softCeiling } from '../../src/audio/engine';
import { SCORES, STEPS, layerLevel, planBar } from '../../src/audio/theory';

const scenes = Object.keys(SCORES) as MusicScene[];
const random = (): (() => number) => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const bars = (scene: MusicScene, n = 64) => {
  const r = random();
  let last: number[] | null = null;
  return Array.from({ length: n }, (_, i) => { const b = planBar(SCORES[scene], i, last, r); last = b.chord; return b; });
};

describe.each(scenes)('music for %s', (scene) => {
  const score = SCORES[scene];
  const pcs = new Set(score.mode.map((s) => (score.root + s) % 12));

  it('stays in its mode and in range', () => {
    for (const b of bars(scene)) {
      for (const n of [...b.chord, b.bass, ...b.melody.map((m) => m.midi)]) expect(pcs.has(n % 12)).toBe(true);
      expect(b.bass).toBeGreaterThanOrEqual(33);
      expect(b.bass).toBeLessThanOrEqual(45);
      for (const m of b.melody) {
        expect(m.midi).toBeGreaterThanOrEqual(56);
        expect(m.midi).toBeLessThanOrEqual(96);
        expect(m.step).toBeLessThan(STEPS);
      }
    }
  });

  it('puts chord tones on every downbeat', () => {
    for (const b of bars(scene)) {
      const chord = new Set(b.chord.map((n) => n % 12));
      for (const m of b.melody) if (m.step === 0) expect(chord.has(m.midi % 12)).toBe(true);
    }
  });

  it('moves the pads by step, not by leap', () => {
    const list = bars(scene);
    for (let i = 1; i < list.length; i++) {
      list[i]!.chord.forEach((n, k) => expect(Math.abs(n - list[i - 1]!.chord[k]!)).toBeLessThanOrEqual(7));
    }
  });

  it('has a form: whole sections, rests, and no two bars worn out', () => {
    for (const part of score.form) { expect(part.chords).toHaveLength(8); expect(part.song).toHaveLength(4); }
    const list = bars(scene, score.form.length * 8);
    const cells = Array.from({ length: list.length / 2 }, (_, i) => JSON.stringify([list[i * 2]!, list[i * 2 + 1]!].map((b) => b.melody.map((m) => [m.step, m.midi]))));
    const sung = cells.filter((c) => c !== '[[],[]]');
    for (const c of sung) expect(sung.filter((x) => x === c).length).toBeLessThanOrEqual(2);
    for (let i = 1; i < cells.length; i++) if (cells[i] !== '[[],[]]') expect(cells[i]).not.toBe(cells[i - 1]);
  });

  it('lets no held note rub against its chord', () => {
    const list = bars(scene);
    for (const [i, b] of list.entries()) for (const [k, m] of b.melody.entries()) {
      const next = b.melody[k + 1]?.step ?? STEPS + (list[i + 1]?.melody[0]?.step ?? STEPS);
      if (next - m.step < 3) continue;
      for (const n of b.chord) expect([1, 11]).not.toContain(Math.abs(n - m.midi) % 12);
    }
  });

  it('does not come round again within a minute and a half', () => {
    for (const [scene, s] of Object.entries(SCORES)) expect((s.form.length * 8 * STEPS * 30) / s.bpm, scene).toBeGreaterThan(90);
  });

  it('only gains layers as intensity rises', () => {
    for (const id of Object.keys(score.layers) as (keyof typeof score.layers)[]) {
      expect(layerLevel(score, id, 1)).toBeGreaterThan(0);
      expect(layerLevel(score, id, 1)).toBeGreaterThanOrEqual(layerLevel(score, id, 0.4));
      expect(layerLevel(score, id, 0.4)).toBeGreaterThanOrEqual(layerLevel(score, id, 0));
    }
  });
});

describe('effects', () => {
  const state = newRun({ seed: 'audio', lantern: 'hooded' }).state;
  const at = { x: 3, y: 3 };

  it('merges simultaneous copies of a sound', () => {
    const events: GameEvent[] = [1, 2, 3].map((id) => ({ type: 'enemyFreed', id }));
    const hits = collect(events, state);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.count).toBe(3);
  });

  it('caps a busy turn and keeps what matters', () => {
    const events: GameEvent[] = [
      { type: 'playerMove', from: at, to: { x: 4, y: 3 } }, { type: 'shove', target: 1, from: at, to: at, result: 'collide' },
      { type: 'brazier', id: 1, lit: true, at }, { type: 'stairsOpen', at }, { type: 'pickup', kind: 'oil', at }, { type: 'pickup', kind: 'heart', at },
      { type: 'relicTrigger', id: 'x' }, { type: 'enemyFrozen', id: 1 }, { type: 'enemyFreed', id: 2 }, { type: 'enemyMove', id: 2, from: at, to: at },
      { type: 'enemyWindup', id: 2, tiles: [at] }, { type: 'enemyStrike', id: 3, tiles: [at], hit: true }, { type: 'playerHurt', amount: 1, hp: 1, by: 'husk' },
      { type: 'gathering' }, { type: 'ash', delta: 1 }, { type: 'oil', delta: 3 },
    ];
    const hits = collect(events, state);
    expect(hits.length).toBeLessThanOrEqual(MAX_HITS);
    expect(hits.map((h) => h.id)).toContain('hurt');
    expect(hits.map((h) => h.id)).not.toContain('scuttle');
    for (const h of hits) { expect(h.at).toBeGreaterThanOrEqual(0); expect(Math.abs(h.pan)).toBeLessThanOrEqual(0.6); }
  });
});

describe('ceiling', () => {
  it('is monotonic, transparent when quiet and never reaches full scale', () => {
    const c = softCeiling();
    for (let i = 1; i < c.length; i++) expect(c[i]!).toBeGreaterThanOrEqual(c[i - 1]!);
    expect(Math.max(...c)).toBeLessThan(0.98);
    expect(c[1024]).toBe(0);
    expect(c[1024 + 512]).toBeCloseTo(0.5, 5);
  });
});

describe('slides', () => {
  const state = newRun({ seed: 'slide', lantern: 'hooded' }).state;
  it('grind along and crash where they stop', () => {
    const shove = (x: number, result: 'moved' | 'collide' | 'blocked' | 'pit'): GameEvent => ({ type: 'shove', target: 1, from: { x: 2, y: 2 }, to: { x, y: 2 }, result });
    const ids = (e: GameEvent): string[] => collect([e], state).map((h) => h.id);
    expect(ids(shove(8, 'collide'))).toEqual(['grind', 'crash']);
    expect(ids(shove(2, 'collide'))).toEqual(['crash']);
    expect(ids(shove(5, 'moved'))).toEqual(['grind', 'bump']);
    expect(ids(shove(5, 'pit'))).toEqual(['grind']);
    expect(ids(shove(2, 'blocked'))).toEqual(['bump']);
    const [a, b] = collect([shove(8, 'collide')], state);
    expect(b!.at).toBeGreaterThan(a!.at + 0.15);
  });
});

describe('bosses', () => {
  const state = newRun({ seed: 'boss', lantern: 'hooded' }).state;
  const at = { x: 3, y: 3 };
  const foe = (id: number, kind: EnemyKind): Enemy => ({ id, kind, x: 3, y: 3, hp: 5, maxHp: 5, dir: 2, windup: null, data: {} });
  const ids = (events: GameEvent[], enemies: Enemy[]): string[] => collect(events, { ...state, enemies }).map((h) => h.id);
  const enter: GameEvent = { type: 'floorEnter', index: 4, stratum: 'cloister', boss: true };

  it('each arrive with their own sound, in time with the picture', () => {
    for (const [kind, id] of [['sexton', 'sextonRise'], ['saintA', 'saintsDescend'], ['drownedSun', 'sunRise']] as const) {
      const hits = collect([enter], { ...state, enemies: [foe(1, kind)] });
      expect(hits.find((h) => h.id === id)?.at).toBeCloseTo(BOSS.enterAfter / 1000, 5);
    }
    expect(ids([{ ...enter, boss: false }], [foe(1, 'husk')])).toEqual(['enter']);
  });

  it('are mourned only while a twin is left', () => {
    const death: GameEvent = { type: 'enemyDeath', id: 1, kind: 'saintA', at, cause: 'strike' };
    expect(ids([death], [foe(2, 'saintB')])).toEqual(['saintDeath', 'mourn']);
    expect(ids([death], [])).toEqual(['saintDeath']);
  });
});
