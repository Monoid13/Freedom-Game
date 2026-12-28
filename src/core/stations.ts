import type { Action, Dir, Enemy, EnemyKind, Floor, LanternId, StationInfo, ToolSlot, Vec } from './types.ts';
import { layout, makeEnemy, setBraziers } from './gen.ts';

/**
 * The Stations: fixed puzzles. No chance, no Gathering, no oil burnt, one heart unless stated.
 * Drawing: # wall, o pillar, g glass, ^ pit, S you, E stair, b brazier, B lit brazier, G grave, m/M moonbeam (radius 1/2);
 * h husk, l lurcher, f moth, n cantor, r bellringer, e eclipse, s snuffer, w wraith, L/C the saints, D the Sun.
 * A capital H, N, R or W stands in a moonbeam that lights only its own tile.
 * They stand in the order of their measured difficulty. Par is the fewest actions that can do it, proven by exhaustive search in tests/unit/core-stations*.test.ts.
 */
export interface Station {
  /** Records are kept under it: it never changes, even if the station moves or is given another title. */
  id: string; title: string;
  /** One shortest way through, in par actions: NESW step, nesw turn, - wait, * shutter, T0@3,2 a tool and its target. */
  way: string;
  /** Measured difficulty (npm run stations), which is also the order of the stations. */
  weight: number;
  epigraph: string; goal: 'kill' | 'light' | 'stair'; par: number; art: string;
  dir: Dir; open?: boolean; lantern?: LanternId; tools?: ToolSlot[]; hearts?: number;
  /** Hearts left to each keeper that stands here. */
  wounded?: number;
}

const KIND: Record<string, EnemyKind> = {
  h: 'husk', l: 'lurcher', f: 'moth', n: 'cantor', r: 'brute', e: 'eclipse', s: 'snuffer', w: 'wraith', L: 'saintA', C: 'saintB', D: 'drownedSun',
  H: 'husk', N: 'cantor', R: 'brute', W: 'wraith',
};
const isKeeper = /[LCD]/;
const GOALS = { kill: 'Leave nothing standing.', light: 'Light every brazier.', stair: 'Reach the stair.' };

export const STATION_DATA: Station[] = [
  {
    id: 'turn-your-back', title: 'Turn Your Back', way: '* E E', epigraph: 'It will not come while you watch.', goal: 'kill', par: 3, weight: 3.9, dir: 1,
    art: `
      #######
      #..o..#
      #S...h#
      #..o..#
      #######`,
  },
  {
    id: 'the-long-slide', title: 'The Long Slide', way: 'E S E', epigraph: 'Stone goes on until something says no.', goal: 'kill', par: 3, weight: 4.1, dir: 1,
    art: `
      #######
      #S.####
      ##.H.^#
      #######`,
  },
  {
    id: 'what-the-flame-wants', title: 'What the Flame Wants', way: 'N E E S', epigraph: 'It only moves for the light, and only dies without it.', goal: 'kill', par: 4, weight: 4.5, dir: 1,
    art: `
      #######
      #.....#
      #S...f#
      #.....#
      #######`,
  },
  {
    id: 'two-thirsts', title: 'Two Thirsts', way: 'n E E W N E n E', epigraph: 'One flame, two thirsts, and a husk between them.', goal: 'kill', par: 8, weight: 7.2, dir: 1,
    art: `
      #######
      #.....#
      #of...#
      #Shof.#
      #######`,
  },
  {
    id: 'the-narrow-vestry', title: 'The Narrow Vestry', way: 'N N N E E E S W', epigraph: 'Somebody has to go first. Turn, and let them.', goal: 'stair', par: 8, weight: 10.7, dir: 1,
    art: `
      ########
      #...b..#
      #.E.#l##
      #.###..#
      #S#ln.##
      ########`,
  },
  {
    id: 'the-ringer-at-the-door', title: 'The Ringer at the Door', way: 'E E E S S E E', epigraph: 'Let it come out before you go in.', goal: 'stair', par: 7, weight: 11.1, dir: 1,
    art: `
      ########
      #S.....#
      #.##.#r#
      #.....E#
      ########`,
  },
  {
    id: 'the-cell', title: 'The Cell', way: 'E E S S n S N', epigraph: 'The moon keeps this one. Take it out of the moon.', goal: 'kill', par: 7, weight: 11.3, dir: 1,
    art: `
      ########
      #S.....#
      #.#H##.#
      #....n.#
      ########`,
  },
  {
    id: 'rest', title: 'Rest', way: 'E E E N N s E', epigraph: 'Where you leave a stone matters more than that you moved it.', goal: 'kill', par: 7, weight: 12.3, dir: 1,
    art: `
      ########
      #..H...#
      #...n..#
      #o.....#
      #S..H..#
      ########`,
  },
  {
    id: 'let-it-work', title: 'Let It Work', way: 's * E E E E E N E W N', epigraph: 'For once, do not save the fire.', goal: 'kill', par: 11, weight: 12.5, dir: 1,
    art: `
      ########
      #..o.h.#
      #....oB#
      #.so...#
      #S....h#
      ########`,
  },
  {
    id: 'ember-watch', title: 'Ember Watch', way: 'N N S E E E E N N N N W W', epigraph: 'It undoes what you do. Count its steps, then yours.', goal: 'light', par: 13, weight: 13.1, dir: 1,
    art: `
      ########
      #.b....#
      #bho..s#
      #.o....#
      #S...b.#
      ########`,
  },
  {
    id: 'its-own-night', title: 'Its Own Night', way: 'E E N N N e E W S N', epigraph: 'It carries the dark to those the moon would keep.', goal: 'kill', par: 10, weight: 14.4, dir: 1,
    art: `
      ######
      #o..H#
      #...o#
      #e...#
      #SH.o#
      ######`,
  },
  {
    id: 'wide-swing', title: 'Wide Swing', way: 'N N E W S N S * S S', epigraph: 'The Bellringer does not look at what else he hits.', goal: 'kill', par: 10, weight: 15.4, dir: 1,
    art: `
      #######
      #.....#
      #.....#
      #..h..#
      #Srh..#
      #######`,
  },
  {
    id: 'the-changeling', title: 'The Changeling', way: 'N T0@1,3 N E E E n E E N E E S S', epigraph: 'It stands where you must. So stand where it must.', goal: 'stair', par: 14, weight: 16.5, dir: 1, tools: [{ id: 'swap', charges: 1, maxCharges: 1 }],
    art: `
      ########
      ####...#
      #.H..#.#
      #r#.#.E#
      #S.^#..#
      ########`,
  },
  {
    id: 'two-haloes', title: 'Two Haloes', way: 'E E n E W * E E E', epigraph: 'One light, two saints. The farther one is free, and knows it.', goal: 'kill', par: 9, weight: 17.5, dir: 1, wounded: 2,
    art: `
      ########
      #.#....#
      #...#..#
      ###oL..#
      #S..C..#
      ########`,
  },
  {
    id: 'raven-ink', title: 'Raven Ink', way: 'T0@5,2 E N W n W E W * W W W S W W N', epigraph: 'One step through the wall. Leave the way back to someone else.', goal: 'light', par: 16, weight: 18.2, dir: 1, tools: [{ id: 'blink', charges: 1, maxCharges: 1 }],
    art: `
      ########
      #b#....#
      #..r#.b#
      ####.h.#
      #S##.###
      ########`,
  },
  {
    id: 'one-beam-down-two-halls', title: 'One Beam Down Two Halls', way: 'N N E E E E E W W W W N N E E E E', epigraph: 'What bars the way can open it.', goal: 'light', par: 17, weight: 19.9, dir: 1,
    art: `
      ########
      #H...b.#
      #.####.#
      #H....b#
      #S.#.#.#
      ########`,
  },
  {
    id: 'behind-the-choir', title: 'Behind the Choir', way: 'E E N S E E n N N E', epigraph: 'What the beam holds, it also hides behind.', goal: 'kill', par: 10, weight: 20.1, dir: 1,
    art: `
      ########
      #..oH..#
      #.o....#
      #.o....#
      #S..nH.#
      ########`,
  },
  {
    id: 'the-chain', title: 'The Chain', way: 'N E T0@3,3 S E E N E N', epigraph: 'There is a hole between you and it. Good.', goal: 'kill', par: 9, weight: 21.7, dir: 1, tools: [{ id: 'hook', charges: 1, maxCharges: 1 }],
    art: `
      #######
      #..^..#
      #...^h#
      #..^.H#
      #S...^#
      #######`,
  },
  {
    id: 'the-masons-problem', title: 'The Mason\'s Problem', way: 'E E N E N N E S W S W W S W W N N', epigraph: 'Set the first stone with the last one in mind.', goal: 'kill', par: 17, weight: 25.2, dir: 1,
    art: `
      #######
      #h.o.h#
      #.M...#
      #.o...#
      #S..o.#
      #######`,
  },
  {
    id: 'a-cap-for-the-moon', title: 'A Cap for the Moon', way: 'T0@1,3 N N E E N E E S S W W S n N', epigraph: 'Three in moonlight, and one small piece of night.', goal: 'kill', par: 15, weight: 26.7, dir: 1, tools: [{ id: 'snuff', charges: 1, maxCharges: 1 }],
    art: `
      #######
      #..Ho.#
      #oo...#
      #H...H#
      #So...#
      #######`,
  },
  {
    id: 'no-wall-for-the-dead', title: 'No Wall for the Dead', way: 'n N N N E E S E n N W N W e E', epigraph: 'You cannot follow it through the wall. You can send it.', goal: 'kill', par: 15, weight: 28.0, dir: 1,
    art: `
      ########
      #..##..#
      ###.H#.#
      #w..#.H#
      #S#....#
      ########`,
  },
  {
    id: 'the-overreach', title: 'The Overreach', way: 'N N E E E S E N N N W e E', epigraph: 'A blow that finds nobody still has to land somewhere.', goal: 'kill', par: 13, weight: 31.9, dir: 1,
    art: `
      #######
      #.o..H#
      #..o..#
      #hH..o#
      #So...#
      #######`,
  },
  {
    id: 'the-last-lamp', title: 'The Last Lamp', way: 'N E N N W S S S E E E n N E W e E E E N', epigraph: 'Four doors, two stones, and nothing to spare.', goal: 'light', par: 20, weight: 33.8, dir: 1,
    art: `
      ########
      #b..#.##
      ##..##b#
      #..#..H#
      #S.H..##
      ########`,
  },
  {
    id: 'the-quarry', title: 'The Quarry', way: 'E E E E E N E S n N W W W W W s n N', epigraph: 'The dead walk through stone, and so do the pushed.', goal: 'kill', par: 18, weight: 47.5, dir: 1,
    art: `
      ########
      #H..#.H#
      ##.#.#.#
      #.#.#..#
      #S..w..#
      ########`,
  },
];

function readWay(way: string): Action[] {
  return way.split(' ').filter(Boolean).map((w): Action => {
    if (w === '-') return { type: 'wait' };
    if (w === '*') return { type: 'shutter' };
    const tool = /^T(\d)(?:@(\d+),(\d+))?$/.exec(w);
    if (tool) return tool[2] ? { type: 'tool', slot: Number(tool[1]), target: { x: Number(tool[2]), y: Number(tool[3]) } } : { type: 'tool', slot: Number(tool[1]) };
    return 'NESW'.includes(w) ? { type: 'move', dir: 'NESW'.indexOf(w) as Dir } : { type: 'face', dir: 'nesw'.indexOf(w) as Dir };
  });
}

export const STATIONS: StationInfo[] = STATION_DATA.map((s) => ({ id: s.id, title: s.title, epigraph: s.epigraph, goal: GOALS[s.goal], par: s.par, solution: readWay(s.way) }));

export function makeStation(d: Station, index: number): { floor: Floor; enemies: Enemy[]; start: Vec; nextId: number } {
  const rows = d.art.trim().split('\n').map((r) => r.trim()), lit: Vec[] = [];
  // Letters the floor drawing does not know are creatures; b and B are braziers here, not groups.
  const plain = rows.map((r) => r.replace(/B/g, 'b')), made = layout({ name: d.title, rows: plain }, plain, index + 1, () => 'floor');
  const { floor, start, spawns } = made, braziers: Vec[] = [];
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === 'b' || c === 'B') braziers.push({ x, y }); if (c === 'B') lit.push({ x, y }); }));
  setBraziers(floor, braziers);
  for (const b of floor.braziers) b.lit = lit.some((v) => v.x === b.x && v.y === b.y);
  floor.stratum = index < 8 ? 'cloister' : index < 16 ? 'cistern' : 'undersun';
  floor.gatherIn = 99;
  floor.stairsOpen = d.goal === 'stair' && floor.braziers.every((b) => b.lit);
  floor.boss = isKeeper.test(d.art);
  let id = 1;
  for (const l of floor.lights) l.id = id++;
  for (const m of floor.marks) m.id = id++;
  const enemies = spawns.map((v) => {
    const e = makeEnemy(id++, KIND[v.char]!, v.x, v.y, start);
    if (d.wounded && isKeeper.test(v.char)) e.hp = d.wounded;
    if (v.char === 'H' || v.char === 'N' || v.char === 'R' || v.char === 'W') floor.lights.push({ id: 100 + id, kind: 'moon', x: v.x, y: v.y, radius: 0, ttl: null });
    return e;
  });
  return { floor, enemies, start, nextId: 200 };
}
