import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/index';
import { BOSS_TEMPLATES, TEMPLATES } from '../../src/core/templates';
import { roomNames, roomOf } from '../../src/render/art/rooms';
import { computeLayout, pickTile, tileRect } from '../../src/render/layout';
import { TURN_MS, endOf, schedule } from '../../src/render/timeline';
import { outBack, thrust, turn } from '../../src/render/easing';

const none = { top: 0, right: 0, bottom: 0, left: 0 };
const v = (x: number, y: number) => ({ x, y });

describe('layout', () => {
  it.each([[1920, 1080, 1], [390, 844, 3], [844, 390, 3], [1366, 768, 1.25]])('keeps every walkable tile on screen at %ix%i', (w, h, dpr) => {
    const insets = { top: 40, right: 10, bottom: 50, left: 10 };
    const l = computeLayout(w, h, dpr, insets, 13, 9, v(6, 4));
    expect(l.scrolls).toBe(false);
    for (const t of [v(1, 1), v(11, 7)]) {
      const r = tileRect(l, t);
      expect(r.x).toBeGreaterThanOrEqual(insets.left - 0.5);
      expect(r.y).toBeGreaterThanOrEqual(insets.top - 0.5);
      expect(r.x + r.size).toBeLessThanOrEqual(w - insets.right + 0.5);
      expect(r.y + r.size).toBeLessThanOrEqual(h - insets.bottom + 0.5);
    }
  });

  it('maps a tile centre back to the same tile', () => {
    const l = computeLayout(1000, 700, 2, none, 11, 9, v(5, 4));
    for (let y = 0; y < 9; y++) for (let x = 0; x < 11; x++) {
      const r = tileRect(l, v(x, y));
      expect(pickTile(l, r.x + r.size / 2, r.y + r.size / 2)).toEqual({ x, y });
    }
    expect(pickTile(l, -50, 10)).toBeNull();
    expect(pickTile(l, 5000, 10)).toBeNull();
  });

  it('trades outer wall for larger tiles on a phone, but not on a desktop', () => {
    expect(computeLayout(390, 844, 3, none, 11, 9, v(5, 4)).tile).toBeGreaterThanOrEqual(41);
    const wide = computeLayout(1366, 768, 1, none, 11, 9, v(5, 4));
    expect(tileRect(wide, v(0, 8)).y + wide.tile * 0.5).toBeLessThanOrEqual(768);
  });

  it('uses whole device pixels per tile', () => {
    const l = computeLayout(1003, 777, 1.5, none, 13, 9, v(5, 4));
    expect(l.tile * 1.5).toBeCloseTo(Math.round(l.tile * 1.5), 6);
  });

  it('follows the focus when the board cannot fit, and stops at the edges', () => {
    const at = (x: number) => computeLayout(200, 200, 2, none, 13, 9, v(x, 4.5));
    expect(at(6).scrolls).toBe(true);
    const mid = tileRect(at(6), v(6, 4));
    expect(Math.abs(mid.x - 100)).toBeLessThan(2);
    const left = at(0.5);
    const right = at(12.5);
    expect(tileRect(left, v(1, 1)).x).toBeLessThan(left.tile);
    expect(tileRect(right, v(11, 1)).x + right.tile).toBeGreaterThan(200 - right.tile);
  });
});

describe('perspective camera', () => {
  it.each([[1366, 768, 1.25], [390, 844, 3], [844, 390, 2], [320, 568, 1]])(
    'keeps aiming inside the projected cell at %ix%i', (w, h, dpr) => {
      const insets = { top: 45, right: 12, bottom: 65, left: 4 };
      const l = computeLayout(w, h, dpr, insets, 13, 9, v(6.5, 4.5), true);
      const back = tileRect(l, v(6, 1)), front = tileRect(l, v(6, 7));
      expect(front.size).toBeGreaterThan(back.size);
      for (let y = 0; y < l.rows; y++) for (let x = 0; x < l.cols; x++) {
        const r = tileRect(l, v(x, y));
        for (const dx of [0.01, 0.5, 0.99]) for (const dy of [0.01, 0.5, 0.99]) {
          const px = r.x + r.size * dx, py = r.y + r.size * dy;
          expect(pickTile(l, px, py)).toEqual({ x, y });
          if (!l.scrolls && x && y && x < l.cols - 1 && y < l.rows - 1) {
            expect(px).toBeGreaterThanOrEqual(insets.left - 0.5);
            expect(px).toBeLessThanOrEqual(w - insets.right + 0.5);
            expect(py).toBeGreaterThanOrEqual(insets.top - 0.5);
            expect(py).toBeLessThanOrEqual(h - insets.bottom + 0.5);
          }
        }
      }
      expect(pickTile(l, w / 2, -1e5)).toBeNull();
      expect(pickTile(l, w / 2, 1e5)).toBeNull();
    },
  );

  it('tracks the four corners when a small screen forces a pan', () => {
    for (const x of [1, 11]) for (const y of [1, 7]) {
      const l = computeLayout(215, 160, 2, none, 13, 9, v(x + 0.5, y + 0.5), true);
      const r = tileRect(l, v(x, y));
      expect(l.scrolls).toBe(true);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.size).toBeLessThanOrEqual(215);
      expect(r.y + r.size).toBeLessThanOrEqual(160);
    }
  });
});

describe('timeline', () => {
  it('lets a long slide finish before its crash, inside the turn', () => {
    for (let n = 1; n <= 11; n++) {
      const cues = schedule([
        { type: 'shove', target: 1, from: v(1, 1), to: v(1 + n, 1), result: 'collide' }, { type: 'enemyHurt', id: 1, hp: 0, at: v(1 + n, 1) },
        { type: 'enemyMove', id: 2, from: v(3, 3), to: v(3, 4) }, { type: 'enemyWindup', id: 2, tiles: [v(3, 5)] },
      ]);
      expect(cues[1]!.at).toBeGreaterThanOrEqual(cues[0]!.at + cues[0]!.dur - 50);
      expect(cues.find((c) => c.ev.type === 'enemyHurt')!.at).toBe(cues[0]!.at + cues[0]!.dur);
      expect(endOf(cues)).toBeLessThanOrEqual(TURN_MS);
    }
  });

  const crowd: GameEvent[] = [
    { type: 'playerMove', from: v(1, 1), to: v(2, 1) },
    { type: 'enemyFreed', id: 1 },
    ...Array.from({ length: 14 }, (_, i): GameEvent[] => [
      { type: 'enemyMove', id: i, from: v(i, 1), to: v(i, 2) },
      { type: 'enemyMove', id: i, from: v(i, 2), to: v(i, 3) },
      { type: 'enemyWindup', id: i, tiles: [v(i, 4)] },
    ]).flat(),
    { type: 'enemyStrike', id: 99, tiles: [v(2, 1)], hit: true },
    { type: 'playerHurt', amount: 1, hp: 2, by: 'husk' },
  ];

  it('waits for the last crash when one deed shoves twice', () => {
    const shove = (id: number, n: number): GameEvent => ({ type: 'shove', target: id, from: v(1, id), to: v(1 + n, id), result: 'collide' });
    const move: GameEvent = { type: 'enemyMove', id: 9, from: v(3, 3), to: v(3, 4) };
    const answer = (events: GameEvent[]) => schedule(events).find((c) => c.ev === move)!.at;
    expect(answer([shove(1, 6), shove(2, 1), move])).toBe(answer([shove(1, 6), move]));
  });

  it('never lasts longer than a turn is allowed to', () => {
    expect(endOf(schedule(crowd))).toBeLessThanOrEqual(TURN_MS);
    expect(schedule([])).toEqual([]);
  });

  it('keeps every event exactly once and sorts by time', () => {
    const cues = schedule(crowd);
    expect(new Set(cues.map((c) => c.ev)).size).toBe(crowd.length);
    for (let i = 1; i < cues.length; i++) expect(cues[i]!.at).toBeGreaterThanOrEqual(cues[i - 1]!.at);
    for (const c of cues) expect(c.dur).toBeGreaterThan(0);
  });

  it('lets a two-step mover finish one step before the next', () => {
    const [a, b] = schedule(crowd).filter((c) => c.ev.type === 'enemyMove' && c.ev.id === 3);
    expect(b!.at).toBeGreaterThanOrEqual(a!.at + a!.dur);
  });

  it('lands consequences after the blow that caused them', () => {
    const cues = schedule([
      { type: 'strike', target: 4, at: v(1, 0) }, { type: 'enemyHurt', id: 4, hp: 0, at: v(1, 0) },
      { type: 'enemyDeath', id: 4, kind: 'husk', at: v(1, 0), cause: 'strike' },
      { type: 'enemyStrike', id: 5, tiles: [v(1, 1)], hit: true }, { type: 'playerHurt', amount: 1, hp: 1, by: 'husk' },
    ]);
    expect(cues.map((c) => c.ev.type)).toEqual(['strike', 'enemyHurt', 'enemyDeath', 'enemyStrike', 'playerHurt']);
    expect(cues[1]!.at).toBeGreaterThan(cues[0]!.at);
    expect(cues[4]!.at).toBeGreaterThan(cues[3]!.at);
  });
});

describe('easing', () => {
  it('turns the short way round', () => {
    expect(turn(Math.PI, -Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(turn(0, (3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2);
  });
  it('starts and ends lunges at rest', () => {
    expect(thrust(0)).toBe(0);
    expect(thrust(1)).toBe(0);
    expect(thrust(0.48)).toBeCloseTo(1);
    expect(thrust(0.2)).toBeLessThan(0);
    expect(outBack(1)).toBeCloseTo(1);
    expect(outBack(0)).toBeCloseTo(0);
  });
});

describe('rooms', () => {
  const strata = Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[];
  it('give every floor of the game a look of its own', () => {
    for (const st of strata) {
      const names = [...TEMPLATES[st], BOSS_TEMPLATES[st]].map((t) => t.name);
      const looks = names.map((name) => { const r = roomOf({ name, stratum: st }); return [r.laying, r.inlay, r.face, r.litter]; });
      for (const n of names) expect(roomNames()).toContain(n);
      for (let i = 0; i < looks.length; i++) for (let k = 0; k < i; k++) {
        // Any two floors of a stratum differ in at least two of paving, inlay, walls and litter.
        expect(looks[i]!.filter((v, q) => v !== looks[k]![q]).length, `${names[i]} and ${names[k]}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('nothing laid on a floor has the colour of danger', () => {
    // Marks of a coming blow are red, at about 8 degrees. A newcomer must not have to tell a carpet from one.
    for (const name of roomNames()) {
      const { cloth, trim } = roomOf({ name, stratum: 'cloister' });
      for (const c of [cloth, trim]) {
        const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255) as [number, number, number];
        const top = Math.max(r, g, b);
        const span = top - Math.min(r, g, b);
        if (span / top < 0.35) continue; // grey and dull brown
        const hue = 60 * (top === r ? ((g - b) / span + 6) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4);
        expect(Math.abs(((hue - 8 + 540) % 360) - 180), `${name} ${c}`).toBeGreaterThan(25);
      }
    }
  });

  it('are all about as bright', () => {
    for (const name of roomNames()) {
      const { air } = roomOf({ name, stratum: 'cloister' });
      expect(air[0] * 0.3 + air[1] * 0.55 + air[2] * 0.15).toBeGreaterThan(0.92);
      expect(air[0] * 0.3 + air[1] * 0.55 + air[2] * 0.15).toBeLessThan(1.12);
    }
  });
});
