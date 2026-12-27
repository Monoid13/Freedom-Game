import { describe, expect, test } from 'vitest';
import { newStation, STATIONS, step } from '../../src/core/index.ts';
import { STATION_IDEAS } from '../../tools/ideas.ts';

describe('the Stations', () => {
  test('24 of them, named, in rising order of par', () => {
    expect(STATIONS).toHaveLength(24);
    expect(STATION_IDEAS).toHaveLength(24);
    expect(new Set(STATIONS.map((s) => s.title)).size).toBe(24);
    for (const s of STATIONS) { expect(s.epigraph).not.toBe(''); expect(s.goal).not.toBe(''); }
    const pars = STATIONS.map((s) => s.par);
    expect(pars).toEqual([...pars].sort((a, b) => a - b));
    expect(() => newStation(24)).toThrow(RangeError);
  });
  test('nothing gathers, no oil burns, and no earlier state is touched', () => {
    let s = newStation(0).state;
    const before = JSON.stringify(s), first = s;
    for (let i = 0; i < 80; i++) s = step(s, { type: 'wait' }).state;
    expect(s).toMatchObject({ phase: 'play', player: { oil: first.player.oil, hp: 1 }, floor: { gatherings: 0 } });
    expect(s.enemies).toHaveLength(1);
    expect(JSON.stringify(first)).toBe(before);
  });
  test('a mistake costs the station: one heart, then dead', () => {
    let s = step(newStation(1).state, { type: 'shutter' }).state;
    for (let i = 0; i < 20 && s.phase === 'play'; i++) s = step(s, { type: 'wait' }).state;
    expect(s.phase).toBe('dead');
  });
});
