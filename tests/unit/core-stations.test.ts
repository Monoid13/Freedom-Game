import { describe, expect, test } from 'vitest';
import { newStation, STATIONS, step } from '../../src/core/index.ts';
import { STATION_DATA } from '../../src/core/stations.ts';
import { measure } from '../../tools/measure.ts';
import { sameWeight } from '../../tools/stations.ts';
import { STATION_IDEAS } from '../../tools/ideas.ts';

const at = (id: string): number => STATIONS.findIndex((s) => s.id === id);

describe('the Stations', () => {
  test('24 of them, named, each with an id that lasts and an idea', () => {
    expect(STATIONS).toHaveLength(24);
    expect(new Set(STATIONS.map((s) => s.title)).size).toBe(24);
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(24);
    expect(Object.keys(STATION_IDEAS).sort()).toEqual(STATIONS.map((s) => s.id).sort());
    for (const s of STATIONS) { expect(s.id).toMatch(/^[a-z]+(-[a-z]+)*$/); expect(s.epigraph).not.toBe(''); expect(s.goal).not.toBe(''); expect(STATION_IDEAS[s.id]!.length).toBeGreaterThan(0); }
    expect(() => newStation(24)).toThrow(RangeError);
  });
  test('they stand in the order of measured difficulty', () => {
    const weights = STATION_DATA.map((s) => s.weight);
    expect(weights).toEqual([...weights].sort((a, b) => a - b));
  });
  test.each([0, 1, 2, 3, 4, 5])('station %i, being quick to measure, is measured again', (i) => {
    const found = measure(newStation(i).state), kept = STATION_DATA[i]!;
    expect(found.par).toBe(kept.par);
    expect(sameWeight(found.difficulty, kept.weight), `${kept.id}: ${found.difficulty} is kept as ${kept.weight}`).toBe(true);
  });
  test('nothing gathers, no oil burns, and no earlier state is touched', () => {
    let s = newStation(at('the-long-slide')).state;
    const before = JSON.stringify(s), first = s;
    for (let i = 0; i < 80; i++) s = step(s, { type: 'wait' }).state;
    expect(s).toMatchObject({ phase: 'play', player: { oil: first.player.oil, hp: 1 }, floor: { gatherings: 0 } });
    expect(s.enemies).toHaveLength(1);
    expect(JSON.stringify(first)).toBe(before);
  });
  test('a mistake costs the station: one heart, then dead', () => {
    let s = step(newStation(at('turn-your-back')).state, { type: 'shutter' }).state;
    for (let i = 0; i < 20 && s.phase === 'play'; i++) s = step(s, { type: 'wait' }).state;
    expect(s.phase).toBe('dead');
  });
});
