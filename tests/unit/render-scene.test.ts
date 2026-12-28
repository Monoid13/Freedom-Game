import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EnemyKind, GameEvent, GameState } from '../../src/core/index';
import { GATHER_BITE, lampDir, newRun } from '../../src/core/index';
import { collect } from '../../src/audio/sfx';
import type { Plan } from '../../src/render/art/atlas';
import { Curtain, type GL, program } from '../../src/render/gl';
import { seedOf } from '../../src/render/noise';
import { Rest } from '../../src/render/pace';
import { Scene } from '../../src/render/scene';
import { REACH } from '../../src/render/easing';
import { heatOf, IMPACT } from '../../src/render/timeline';
import { Sheet } from '../../src/render/sheet';

const painted = vi.hoisted(() => [] as string[]);
vi.mock('../../src/render/art/atlas', () => ({
  planSheet: (scale: number): Plan => ({
    scale, w: 64, h: 64,
    slots: new Map(['a', 'b', 'c', 'd'].map((key) => [key, { cell: { key }, x: 0, y: 0, px: 8, frame: { key } }])) as unknown as Plan['slots'],
  }),
  paintCell: (slot: { cell: { key: string } }) => { painted.push(slot.cell.key); return { albedo: { width: 8, height: 8 }, emissive: null }; },
}));

/** Answers every call and counts it. */
function fakeGl(answers: Record<string, unknown> = {}): { gl: GL; calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const gl = new Proxy({}, { get: (_, name: string) => (/^[A-Z]/.test(name) ? name : () => { calls[name] = (calls[name] ?? 0) + 1; return name in answers ? answers[name] : {}; }) });
  return { gl: gl as GL, calls };
}

afterEach(() => { vi.restoreAllMocks(); painted.length = 0; });

describe('sprite sheet', () => {
  it('makes the smaller levels once for all the sprites nobody foresaw', () => {
    const { gl, calls } = fakeGl();
    const sheet = new Sheet(gl, 1);
    for (const k of ['a', 'b', 'c']) sheet.frame(k);
    sheet.settle();
    sheet.settle();
    expect(calls.generateMipmap).toBe(2);
  });

  it('makes them for a sprite painted ahead but not finished', () => {
    const { gl, calls } = fakeGl();
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => t++);
    const sheet = new Sheet(gl, 1);
    sheet.idle(2);
    expect(painted.length).toBeGreaterThan(0);
    expect(sheet.complete).toBe(false);
    expect(calls.generateMipmap ?? 0).toBe(0);
    sheet.frame(painted[0]!);
    sheet.settle();
    expect(calls.generateMipmap).toBe(2);
  });
});

describe('shader programs', () => {
  it('say when the driver is still at work, and are ready where it cannot tell', () => {
    const at = (answers: Record<string, unknown>): boolean => program(fakeGl({ isContextLost: false, ...answers }).gl, '', '').ready();
    const getExtension = { COMPLETION_STATUS_KHR: 37297 };
    expect(at({ getExtension, getProgramParameter: false })).toBe(false);
    expect(at({ getExtension, getProgramParameter: true })).toBe(true);
    expect(at({ getExtension: null, getProgramParameter: false })).toBe(true);
  });

  it('refuse to look up uniforms before they are finished', () => {
    const { gl } = fakeGl({ getProgramParameter: 1, getActiveUniform: { name: 'uL0[0]' }, isContextLost: false });
    const p = program(gl, '', '');
    expect(() => p.u('uL0')).toThrow(/before the program was finished/);
    p.finish();
    expect(p.u('uL0')).not.toBeNull();
    expect(p.u('uOther')).toBeNull();
  });
});

const run = (): GameState => structuredClone(newRun({ seed: 'scene', lantern: 'hooded' }).state);
const foe = (id: number, kind: EnemyKind, x: number, y: number): GameState['enemies'][number] => ({ id, kind, x, y, hp: 3, maxHp: 3, dir: 1, data: {}, windup: null });
const death = (id: number, kind: EnemyKind, x: number, y: number): GameEvent => ({ type: 'enemyDeath', id, kind, at: { x, y }, cause: 'strike' });

describe('mourning', () => {
  const pair = (a: EnemyKind, b: EnemyKind): GameState => { const s = run(); s.enemies = [foe(1, a, 2, 2), foe(2, b, 6, 5)]; return s; };
  const without = (s: GameState, id: number): GameState => ({ ...s, enemies: s.enemies.filter((e) => e.id !== id) });

  it('is for the twin alone, in the picture and in the sound', () => {
    for (const [a, b, mourns] of [['saintA', 'saintB', true], ['saintB', 'saintA', true], ['drownedSun', 'sexton', false], ['husk', 'saintA', false]] as const) {
      const before = pair(a, b);
      const after = without(before, 1);
      const scene = new Scene(50);
      scene.reset(before);
      scene.apply(after, [death(1, a, 2, 2)]);
      for (let i = 0; i < 30; i++) scene.update(16);
      expect(scene.shows.some((w) => w.what === 'mourn'), `${a} ${b}`).toBe(mourns);
      expect(collect([death(1, a, 2, 2)], after).some((h) => h.id === 'mourn'), `${a} ${b}`).toBe(mourns);
    }
  });

  it('keeps the place its light comes from, and ends with the mourner', () => {
    const before = pair('saintA', 'saintB');
    const after = without(before, 1);
    const scene = new Scene(50);
    scene.reset(before);
    scene.apply(after, [death(1, 'saintA', 2, 2)]);
    for (let i = 0; i < 30; i++) scene.update(16);
    expect(scene.shows.find((w) => w.what === 'mourn')!.from).toEqual({ x: 2, y: 2 });
    scene.apply(without(after, 2), [death(2, 'saintB', 6, 5)]);
    for (let i = 0; i < 30; i++) scene.update(16);
    expect(scene.shows.map((w) => w.what)).not.toContain('mourn');
  });
});

describe('scene', () => {
  it('sprays from a flare by itself, however often it is drawn', () => {
    const s = run();
    s.enemies = [];
    s.floor.braziers = [];
    s.floor.lights = [{ id: 1, x: 3, y: 3, kind: 'flare', radius: 2, ttl: 4 }];
    const scene = new Scene(50);
    scene.reset(s);
    const emit = vi.spyOn(scene.fx, 'emit');
    for (let i = 0; i < 60; i++) scene.update(16);
    const sparks = emit.mock.calls.filter(([x, y]) => Math.hypot(x - 3.7, y - 3.52) < 0.01);
    expect(sparks.length).toBeGreaterThan(5);
    expect(sparks.length).toBeLessThan(10);
  });

  it('shows the same forecast again after a new start', () => {
    const s = run();
    const scene = new Scene(50);
    const lit = s.floor.tiles.map(() => true);
    const marked = (): boolean => { scene.update(16); return scene.mask.some((v, i) => i % 4 === 2 && v > 0); };
    scene.reset(s);
    scene.predict(lit);
    expect(marked()).toBe(true);
    scene.reset(s);
    expect(marked()).toBe(false);
    scene.predict(lit);
    expect(marked()).toBe(true);
  });

  it('leaves stone alone once it is stone', () => {
    const s = run();
    s.enemies = [foe(1, 'husk', 4, 4)];
    s.floor.lights = [{ id: 9, x: 4, y: 4, kind: 'candle', radius: 1, ttl: null }];
    const scene = new Scene(50);
    scene.reset(s);
    const seen = new Set<number>();
    for (let i = 0; i < 20; i++) { scene.update(16); seen.add(scene.actors.get(1)!.stone); }
    expect([...seen]).toEqual([1]);
  });

  it('has the bearer leaning in and the blade drawn when a blow lands, however long a frame takes', () => {
    for (const frame of [4, 16.7, 33.3]) {
      const before = run();
      const { x, y } = before.player;
      before.enemies = [foe(1, 'brute', x + 1, y)];
      const after = structuredClone(before);
      after.enemies[0]!.hp = 2;
      const scene = new Scene(50);
      scene.reset(before);
      scene.update(16);
      const at = { x: x + 1, y };
      const begun = scene.now;
      scene.apply(after, [{ type: 'strike', target: 1, at }, { type: 'enemyHurt', id: 1, hp: 2, at }]);
      const foeNow = scene.actors.get(1)!;
      while (foeNow.hitAt < begun) scene.update(frame);
      expect(scene.lungeOf(scene.player.lungeAt, IMPACT / REACH), `${frame} ms`).toBeGreaterThan(0.95);
      expect(scene.now - scene.slashAt, `${frame} ms`).toBeGreaterThan(40);
      expect(scene.now - scene.slashAt, `${frame} ms`).toBeLessThan(100);
      // The picture stops for the blow, sound does not: a moment later both are at the same place.
      let real = scene.now - begun;
      while (real < 300) { scene.update(frame); real += frame; }
      expect(Math.abs(scene.now - begun - real), `${frame} ms`).toBeLessThan(1);
    }
  });

  it('gives every part of the descent its own seed', () => {
    expect(new Set(['cloister', 'cistern', 'undersun'].map(seedOf)).size).toBe(3);
  });
});

describe('what only some rule sets know', () => {
  it('tells of shades and of stone that wakes', () => {
    const s = run();
    s.enemies = [foe(1, 'husk', 4, 4)];
    for (const [name, sound] of [['shadeLeft', 'omen'], ['shade', 'omen'], ['shadeBurnt', 'dissolve'], ['woken', 'crack']] as const) {
      const scene = new Scene(50);
      scene.reset(s);
      const emit = vi.spyOn(scene.fx, 'emit');
      const ev: GameEvent = { type: 'enemySpecial', id: 1, name, at: { x: 4, y: 4 } };
      scene.apply(s, [ev]);
      for (let i = 0; i < 30; i++) scene.update(16);
      expect(emit.mock.calls.some(([x, y]) => Math.hypot(x - 4.5, y - 4.5) < 1), name).toBe(true);
      expect(collect([ev], s).map((h) => h.id), name).toEqual([sound]);
    }
  });

  it('gives the late floors voices of their own', () => {
    const s = run();
    const ids = (events: GameEvent[], lampWas?: number): string[] => collect(events, s, -1, lampWas).map((h) => h.id);
    s.enemies = [foe(1, 'monstrance' as EnemyKind, 2, 2), foe(2, 'husk', 5, 5)];
    expect(ids([{ type: 'enemyFrozen', id: 1 }])).toEqual(['shine']);
    expect(ids([{ type: 'enemyFrozen', id: 2 }])).toEqual(['freeze']);

    const at = { x: 4, y: 4 };
    const lit: GameEvent = { type: 'lightAdded', at, radius: 1 };
    expect(ids([lit])).toEqual(['flare']);
    s.floor.lights = [{ id: 7, ...at, kind: 'candle', radius: 1, ttl: 8 }];
    expect(ids([lit])).toEqual(['candle']);
    expect(ids([death(3, 'husk', 4, 4), lit])).toEqual(['dissolve', 'pyre']);
    expect(ids([death(3, 'husk', 1, 1), lit])).toEqual(['dissolve', 'candle']);

    expect(ids([{ type: 'playerHeal', amount: 1, hp: 3 }])).toEqual(['heal']);
    expect(ids([{ type: 'ash', delta: -4 }, { type: 'playerHeal', amount: 1, hp: 3 }])).toEqual(['mend']);
  });

  it('lets the turning lamp be heard only when it turns', () => {
    const s = run();
    const heard = (lampWas: number, events: GameEvent[] = []): boolean => collect(events, s, -1, lampWas).some((h) => h.id === 'lamp');
    expect(heard(0)).toBe(false);
    s.floor.lamp = { x: 5, y: 5 };
    const now = lampDir(s.floor);
    expect(heard(now)).toBe(false);
    expect(heard(-1)).toBe(false);
    expect(heard((now + 3) % 4)).toBe(true);
    expect(heard((now + 3) % 4, [{ type: 'floorEnter', index: 5, stratum: 'cistern', boss: false }])).toBe(false);
  });

  it('gives the reliquary and the mirror a step of their own', () => {
    const s = run();
    s.enemies = [foe(1, 'monstrance' as EnemyKind, 2, 2), foe(2, 'echo' as EnemyKind, 5, 5)];
    const moves: GameEvent[] = s.enemies.map((e) => ({ type: 'enemyMove', id: e.id, from: { x: e.x, y: e.y }, to: { x: e.x + 1, y: e.y } }));
    expect(collect(moves, s).map((h) => h.id).sort()).toEqual(['chest', 'glass']);
  });
});

describe('the curtain', () => {
  const at = (status: string): { gl: GL; canvas: HTMLCanvasElement; curtain: Curtain } => {
    const { gl } = fakeGl({ getSyncParameter: status });
    const canvas = { style: { visibility: '' } } as HTMLCanvasElement;
    return { gl, canvas, curtain: new Curtain(gl, canvas) };
  };

  it('hides the canvas until the driver has finished the first picture', () => {
    const { canvas, curtain } = at('SIGNALED');
    expect(curtain.ready()).toBe(true);
    expect(canvas.style.visibility).toBe('hidden');
    curtain.drawn();
    expect(canvas.style.visibility).toBe('hidden');
    expect(curtain.ready()).toBe(true);
    expect(canvas.style.visibility).toBe('');
  });

  it('asks for no second picture before that, but does not keep a script waiting that cannot let time pass', async () => {
    const { canvas, curtain } = at('UNSIGNALED');
    curtain.drawn();
    expect(curtain.ready()).toBe(false);
    await Promise.resolve();
    expect(curtain.ready()).toBe(false);
    expect(canvas.style.visibility).toBe('hidden');
    expect(curtain.ready()).toBe(true);
    expect(canvas.style.visibility).toBe('');
  });

  it('asks again when the picture was lost while it was being made', () => {
    const { gl, calls } = fakeGl({ getSyncParameter: 'SIGNALED' });
    const canvas = { style: { visibility: '' } } as HTMLCanvasElement;
    const curtain = new Curtain(gl, canvas);
    curtain.drawn();
    curtain.restored();
    expect(curtain.ready()).toBe(true);
    expect(calls.getSyncParameter, 'the old context is asked nothing').toBeUndefined();
    expect(canvas.style.visibility).toBe('hidden');
    curtain.drawn();
    curtain.ready();
    expect(canvas.style.visibility).toBe('');
  });
});

describe('the last turns before the Gathering', () => {
  it('are counted aloud, once each and one stroke more every time', () => {
    const s = run();
    s.enemies = [];
    const strokes = (gatherIn: number, wasIn?: number): number => { s.floor.gatherIn = gatherIn; return collect([], s, wasIn).find((h) => h.id === 'near')?.count ?? 0; };
    expect([strokes(4, 5), strokes(3, 4), strokes(2, 3), strokes(1, 2)]).toEqual([0, 1, 2, 3]);
    expect(strokes(2, 2), 'no turn has passed').toBe(0);
    expect(strokes(3), 'a run just loaded').toBe(0);
    expect(strokes(30, 1), 'it has come').toBe(0);
  });
});

describe('rest', () => {
  const drawn = (rest: Rest, frames: number, gap: number, still = true): number => { let n = 0; for (let i = 0; i < frames; i++) if (!rest.skip(gap, still)) n++; return n; };

  it('draws a settled scene once a second, but first two pictures more than needed', () => {
    // Whatever the pace of the frames, even one so slow that a single gap covers the whole settling.
    for (const gap of [16, 100, 330, 6000]) {
      const rest = new Rest();
      const needed = Math.ceil(6000 / gap) - 1;
      const first = (): void => {
        expect(drawn(rest, needed + 2, gap), `${gap} ms`).toBe(needed + 2);
        const minute = Math.round(60_000 / gap);
        expect(drawn(rest, minute, gap), `${gap} ms, at rest`).toBeLessThanOrEqual(60);
        expect(drawn(rest, minute, gap), `${gap} ms, at rest`).toBeGreaterThanOrEqual(Math.min(minute, 45));
      };
      first();
      rest.stir();
      first();
    }
  });

  it('never leaves a picture out while something moves by itself', () => {
    expect(drawn(new Rest(), 3000, 16, false)).toBe(3000);
  });
});

describe('the turning lamp', () => {
  it('swings its beam to where the rules have it, the short way round', () => {
    const { state } = newRun({ seed: 'lamp', lantern: 'hooded' });
    const scene = new Scene(50);
    const at = (turn: number): void => scene.reset({ ...state, floor: { ...state.floor, turn, lamp: { x: 5, y: 4 } } });
    scene.reset(state);
    scene.update(16);
    expect(scene.lamp).toBeNull();
    for (let turn = 0; turn < 10; turn++) {
      at(turn);
      let far = 0;
      for (let i = 0; i < 90; i++) { const was = scene.lamp?.angle; scene.update(16); if (was !== undefined) far += Math.abs(scene.lamp!.angle - was); }
      const { angle } = scene.lamp!;
      const dir = lampDir({ ...state.floor, turn });
      expect(Math.cos(angle)).toBeCloseTo([0, 1, 0, -1][dir]!, 2);
      expect(Math.sin(angle)).toBeCloseTo([-1, 0, 1, 0][dir]!, 2);
      expect(far).toBeLessThan(1.6);
    }
  });
});

describe('heat', () => {
  it('rises with each toll on the last floors only, and is full when tolls wake stone', () => {
    const at = (index: number, gatherings: number, boss = false): number => heatOf({ index, gatherings, boss });
    expect([at(8, 20), at(9, 0), at(12, 20, true)]).toEqual([0, 0, 0]);
    for (let n = 1; n <= GATHER_BITE; n++) expect(at(11, n)).toBeGreaterThan(at(11, n - 1));
    expect(at(9, GATHER_BITE)).toBe(1);
    expect(at(9, GATHER_BITE + 9)).toBe(1);
  });
});
