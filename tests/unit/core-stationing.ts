import { describe, expect, test } from 'vitest';
import { newStation, STATIONS, step, threatenedTiles } from '../../src/core/index.ts';
import { explore } from '../../tools/solve.ts';
import { IDEAS, STATION_IDEAS } from '../../tools/ideas.ts';

/** Proofs for one share of the stations; the shares run in parallel. */
export function prove(share: number, of: number): void {
  STATIONS.forEach((info, i) => {
    if (i % of !== share) return;
    describe(`${i + 1}. ${info.title}`, () => {
      const start = newStation(i).state;
      test('par is exact', () => {
        const g = explore(start, undefined, 400_000, true);
        expect(g.solutionLength).toBe(info.par);
        let s = start;
        for (const a of g.solution) s = step(s, a).state;
        expect(s).toMatchObject({ phase: 'won', stats: { turns: info.par } });
      }, 60_000);
      test('its solution solves it in par actions', () => {
        let s = start;
        expect(info.solution).toHaveLength(info.par);
        for (const a of info.solution) {
          expect(s.phase).toBe('play');
          const r = step(s, a);
          expect(r.ok).toBe(true);
          s = r.state;
        }
        expect(s.phase).toBe('won');
      });
      test('starts quietly', () => {
        expect(start).toMatchObject({ phase: 'play', station: i, tutorial: false });
        expect(threatenedTiles(start)).toEqual([]);
        expect(JSON.parse(JSON.stringify(start))).toEqual(start);
      });
      for (const idea of STATION_IDEAS[info.id]!) {
        test(`cannot be finished without: ${idea}`, () => {
          const g = explore(start, (s, r) => !IDEAS[idea](s, r), 400_000, true);
          expect(g).toMatchObject({ solutionLength: null, complete: true });
        }, 60_000);
      }
    });
  });
}
