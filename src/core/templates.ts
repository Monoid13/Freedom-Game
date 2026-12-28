import type { FloorRule, Stratum } from './types.ts';

/**
 * Hand-drawn floors. # wall, o pillar, g glass, ^ pit, . floor, S start, E stair, B brazier site, G grave,
 * K boss, J second boss, h husk, m moonbeam (radius 1), M moonbeam (radius 2).
 * Letters a-d are groups: every tile of a group becomes the same thing, so a floor varies but keeps its symmetry.
 */
export interface Template { name: string; rows: string[] }
const t = (name: string, art: string): Template => ({ name, rows: art.trim().split('\n').map((row) => row.trim()) });

export const TEMPLATES: Record<Stratum, Template[]> = {
  cloister: [
    t('The Broken Nave', `
      #############
      #S..a.B.a...#
      #...........#
      #.a..b.b..a.#
      #B....c....B#
      #.a..b.b..a.#
      #...........#
      #...a.B.a..E#
      #############`),
    t('Ivy Cloister', `
      ###########
      #S.......B#
      #..a.b.a..#
      #.B.....B.#
      #..b.c.b..#
      #.B.....B.#
      #..a.b.a..#
      #B.......E#
      ###########`),
    t('The Chapter House', `
      ###########
      ##B..E..B##
      #.........#
      #..a...a..#
      #B...c...B#
      #..a...a..#
      #.b.....b.#
      ##...S...##
      ###########`),
    t('Candle Walk', `
      #############
      ##....B....##
      #..a.....a..#
      #....ooo....#
      #S.b..B..b.E#
      #....ooo....#
      #..a.....a..#
      ##....B....##
      #############`),
    t('The Bell Court', `
      ###########
      #S...B...B#
      #.o.a.a.o.#
      #.........#
      #B.a.c.a.B#
      #.........#
      #.o.a.a.o.#
      #B...B...E#
      ###########`),
    t('Two Aisles', `
      #############
      #S....a....B#
      #.o.o...o.o.#
      #.....B.....#
      #b.c.....c.b#
      #.....B.....#
      #.o.o...o.o.#
      #B....a....E#
      #############`),
    t('The Reading Room', `
      ############
      #S...##...B#
      #.a......a.#
      #...B..b...#
      #...b..B...#
      #.a......a.#
      #B...##...E#
      ############`),
    t('The Lady Chapel', `
      ###########
      ###B...B###
      ##.......##
      #S.a.b.a.E#
      #....c....#
      #..a.b.a..#
      ##.......##
      ###B...B###
      ###########`),
    t('The Scriptorium', `
      #############
      #S..b...b..B#
      #.oo.a.a.oo.#
      #...........#
      #B.oo.B.oo.B#
      #...........#
      #.oo.a.a.oo.#
      #B..b...b..E#
      #############`),
    t('The Herb Garden', `
      ###########
      #S..#B....#
      #.a.#..a..#
      #...c...o.#
      #B#.....#B#
      #.o...c...#
      #..a..#.a.#
      #....B#..E#
      ###########`),
    t('The Long Refectory', `
      #############
      #S.a..B..a.B#
      #..#.....#..#
      #..#.ccc.#..#
      #b..........#
      #..#.ccc.#.b#
      #..#.....#..#
      #B.a..B..a.E#
      #############`),
  ],
  cistern: [
    t('The Sluice', `
      #############
      #S....a....B#
      #..^.....^..#
      #.B..b.b..B.#
      #...^^.^^...#
      #.B..b.b..B.#
      #..^.....^..#
      #B....a....E#
      #############`),
    t('Flooded Crypt', `
      ###########
      #B...S...B#
      #.^.a.a.^.#
      #.........#
      #.a.^^^.a.#
      #....B....#
      #.^.b.b.^.#
      #B...E...B#
      ###########`),
    t('The Causeway', `
      #############
      ##B...a...B##
      #...^...^...#
      #..^^...^^..#
      #S....B....E#
      #..^^...^^..#
      #...^...^...#
      ##B...a...B##
      #############`),
    t('Chain Hall', `
      #############
      #S.a.....a.B#
      #...^.B.^...#
      #.b...c...b.#
      #...o...o...#
      #.b...c...b.#
      #...^.B.^...#
      #B.a.....a.E#
      #############`),
    t('The Three Wells', `
      #############
      #B....S....B#
      #..a.....a..#
      #.^^..^..^^.#
      #.^^.b.b.^^.#
      #...........#
      #..a..B..a..#
      #B....E....B#
      #############`),
    t('The Overflow', `
      ############
      #S....a...B#
      #.^^.....o.#
      #.^..B..b..#
      #..b..B..^.#
      #.o.....^^.#
      #B...a....E#
      ############`),
    t('Drowned Stair', `
      ###########
      #S..B..a..#
      #.o.....^.#
      #...a.b...#
      #B.^.c.^.B#
      #...b.a...#
      #.^.....o.#
      #..a..B..E#
      ###########`),
    t('The Weir', `
      #############
      #S...B.B...E#
      #..a.....a..#
      #.....c.....#
      #^^.^^.^^.^^#
      #.....c.....#
      #..a.....a..#
      #B...B.B...B#
      #############`),
    t('The Low Quay', `
      #############
      #S..B..a...B#
      #.....a.....#
      #^^^.^^^.^^^#
      #..b..B..b..#
      #^^^.^^^.^^^#
      #.....a.....#
      #B...a..B..E#
      #############`),
    t('The Undertow', `
      ############
      #S.a...a..B#
      #.^^^.^^^..#
      #.^B....^a.#
      #.a^....B^.#
      #..^^^.^^^.#
      #B..a...a.E#
      ############`),
    t('The Four Cisterns', `
      #############
      #S....B....B#
      #.^^^.a.^^^.#
      #.^^^...^^^.#
      #...b.B.b...#
      #.^^^...^^^.#
      #.^^^.a.^^^.#
      #B....B....E#
      #############`),
  ],
  undersun: [
    t('Ossuary', `
      #############
      #S...a.a...B#
      #.o.......o.#
      #...b.B.b...#
      #.c...^...c.#
      #...b.B.b...#
      #.o.......o.#
      #B...a.a...E#
      #############`),
    t('The Gilded Rib', `
      #############
      #S.a..B..a.B#
      #..^.....^..#
      #.a..o.o..a.#
      #....b.b....#
      #.a..o.o..a.#
      #..^.....^..#
      #B.a..B..a.E#
      #############`),
    t('The Black Transept', `
      #############
      ###B..S..B###
      ##.........##
      #...a.o.a...#
      #B..b...b..B#
      #...a.o.a...#
      ##.........##
      ###B..E..B###
      #############`),
    t('Corona', `
      #############
      #B...a.a...E#
      #...o...o...#
      #.b...^...b.#
      #...^.B.^...#
      #.b...^...b.#
      #...o...o...#
      #S...a.a...B#
      #############`),
    t('Hall of the Swallowed', `
      #############
      #S....B....B#
      #.oo.a.a.oo.#
      #.....c.....#
      #.b.^...^.b.#
      #.....c.....#
      #.oo.a.a.oo.#
      #B....B....E#
      #############`),
    t('The Cracked Dome', `
      ###########
      #S.a.B.a.B#
      #...o.o...#
      #.b.....b.#
      #B..^c^..B#
      #.b.....b.#
      #...o.o...#
      #B.a.B.a.E#
      ###########`),
    t('The Last Choir', `
      #############
      ##..B...B..##
      #..o.a.a.o..#
      #...........#
      #S.b.^B^.b.E#
      #...........#
      #..o.a.a.o..#
      ##..B...B..##
      #############`),
    t('Procession of Bone', `
      #############
      #S.o.a.a.o.B#
      #...........#
      #.b.B.c.B.b.#
      #^....c....^#
      #.b.B.c.B.b.#
      #...........#
      #B.o.a.a.o.E#
      #############`),
    t('The Marrow Gallery', `
      #############
      #S..#..B#..B#
      #.a.#.b.#.a.#
      #...o...o...#
      #B.c..^..c.B#
      #...o...o...#
      #.a.#.b.#.a.#
      #B..#B..#..E#
      #############`),
    t('The Hollow Crown', `
      ###########
      ##B..S..B##
      #..a...a..#
      #.o.b.b.o.#
      #B...^...B#
      #.o.b.b.o.#
      #..a...a..#
      ##B..E..B##
      ###########`),
    t('The Reliquary Vault', `
      #############
      #B.a..S..a.B#
      #.#.#...#.#.#
      #..b..c..b..#
      #.#.#.B.#.#.#
      #..b..c..b..#
      #.#.#...#.#.#
      #B.a..E..a.B#
      #############`),
  ],
};

/**
 * Rare floors with a light of their own; at most one in a descent. T is the pillar of the turning lamp.
 * `on` names the floors one may stand in for.
 */
export const SET_PIECES: { rule: FloorRule; on: number[]; template: Template }[] = [
  { rule: 'lamp', on: [5, 6, 7, 9, 10, 11], template:
    t('The Turning Lamp', `
      #############
      #S....B....B#
      #..a.....a..#
      #.....c.....#
      #B...cTc...B#
      #.....c.....#
      #..a.....a..#
      #B....B....E#
      #############`) },
  { rule: 'tide', on: [6, 7, 10], template:
    t('The Drowned Choir', `
      #############
      ##S..B.B...##
      #..o.....o..#
      #.a...m...a.#
      #B....c....B#
      #.a...m...a.#
      #..o.....o..#
      ##...B.B..E##
      #############`) },
  { rule: 'pyre', on: [3, 5, 6, 7, 9, 10, 11], template:
    t('The Field of Candles', `
      #############
      #S...a.a...B#
      #...........#
      #.B..b.b..B.#
      #.....o.....#
      #.B..b.b..B.#
      #...........#
      #B...a.a...E#
      #############`) },
];

export const BOSS_TEMPLATES: Record<Stratum, Template> = {
  cloister: t('The Sexton\'s Garden', `
    #############
    #G....E....G#
    #...o...o...#
    #.B...K...B.#
    #...........#
    #G..o...o..G#
    #.....B.....#
    #G....S....G#
    #############`),
  cistern: t('The Chapel of the Twins', `
    #############
    ##....E....##
    #..o.....o..#
    #...K...J...#
    #.^..B.B..^.#
    #...........#
    #..o.....o..#
    ##....S....##
    #############`),
  undersun: t('The Drowned Sun', `
    #############
    #G...o.o...G#
    #...........#
    #.o..B.B..o.#
    #.....K.....#
    #.o..B.B..o.#
    #...........#
    #G...oSo...G#
    #############`),
};

/** r bellringer, h husk, n cantor. Each floor is checked by exhaustive search in tests/unit/core-tutorial.test.ts. */
export const TUTORIAL_TEMPLATES: Template[] = [
  t('The Porch', `
    #############
    #######B#####
    #######.E####
    #S........h.#
    #############`),
  t('The Long Passage', `
    ###########
    #S....h..B#
    ####E######
    ###########`),
  t('The Moonlit Door', `
    ##########
    ###.m.B###
    #S.h^...E#
    ###...####
    ##########`),
  t('The Two Penitents', `
    ###########
    ###m#M#####
    #S.h..#####
    ####.h.B###
    ####^#E####
    ###########`),
  t('The First Vigil', `
    ###########
    #B......E.#
    #...o.....#
    #S....o.n.#
    #..h......#
    #....o..hB#
    ###########`),
];
