import type { Dir, Enemy, EnemyKind, Floor, LanternId, StationInfo, ToolSlot, Vec } from './types.ts';
import { layout, makeEnemy, setBraziers } from './gen.ts';

/**
 * The Stations: fixed puzzles. No chance, no Gathering, no oil burnt, one heart unless stated.
 * Drawing: # wall, o pillar, g glass, ^ pit, S you, E stair, b brazier, B lit brazier, G grave, m/M moonbeam (radius 1/2);
 * h husk, l lurcher, f moth, n cantor, r bellringer, e eclipse, s snuffer, w wraith, L/C the saints, D the Sun.
 * A capital H, N, R or W stands in a moonbeam that lights only its own tile.
 * Par is the fewest actions that can do it, proven by exhaustive search in tests/unit/core-stations*.test.ts.
 */
export interface Station {
  title: string; epigraph: string; goal: 'kill' | 'light' | 'stair'; par: number; art: string;
  dir: Dir; open?: boolean; lantern?: LanternId; tools?: ToolSlot[]; hearts?: number;
}

const KIND: Record<string, EnemyKind> = {
  h: 'husk', l: 'lurcher', f: 'moth', n: 'cantor', r: 'brute', e: 'eclipse', s: 'snuffer', w: 'wraith', L: 'saintA', C: 'saintB', D: 'drownedSun',
  H: 'husk', N: 'cantor', R: 'brute', W: 'wraith',
};
const GOALS = { kill: 'Leave nothing standing.', light: 'Light every brazier.', stair: 'Reach the stair.' };

export const STATION_DATA: Station[] = [
  {
    title: 'The Long Slide', epigraph: 'Stone goes on until something says no.', goal: 'kill', par: 3, dir: 1,
    art: `
      #######
      #S.####
      ##.H.^#
      #######`,
  },
  {
    title: 'Turn Your Back', epigraph: 'It will not come while you watch.', goal: 'kill', par: 3, dir: 1,
    art: `
      #######
      #..o..#
      #S...h#
      #..o..#
      #######`,
  },
  {
    title: 'What the Flame Wants', epigraph: 'It only moves for the light, and only dies without it.', goal: 'kill', par: 4, dir: 1,
    art: `
      #######
      #.....#
      #S...f#
      #.....#
      #######`,
  },
  {
    title: 'The Cell', epigraph: 'The moon keeps this one. Take it out of the moon.', goal: 'kill', par: 7, dir: 1,
    art: `
      ########
      #S.....#
      #.#H##.#
      #....n.#
      ########`,
  },
  {
    title: 'The Ringer at the Door', epigraph: 'Let it come out before you go in.', goal: 'stair', par: 7, dir: 1,
    art: `
      ########
      #S.....#
      #.##.#r#
      #.....E#
      ########`,
  },
  {
    title: 'Rest', epigraph: 'Where you leave a stone matters more than that you moved it.', goal: 'kill', par: 7, dir: 1,
    art: `
      ########
      #..H...#
      #...n..#
      #o.....#
      #S..H..#
      ########`,
  },
  {
    title: 'Two Thirsts', epigraph: 'One flame, two thirsts, and a husk between them.', goal: 'kill', par: 8, dir: 1,
    art: `
      #######
      #.....#
      #of...#
      #Shof.#
      #######`,
  },
  {
    title: 'The Narrow Vestry', epigraph: 'Somebody has to go first. Turn, and let them.', goal: 'stair', par: 8, dir: 1,
    art: `
      ########
      #...b..#
      #.E.#l##
      #.###..#
      #S#ln.##
      ########`,
  },
  {
    title: 'Wide Swing', epigraph: 'The Bellringer does not look at what else he hits.', goal: 'kill', par: 9, dir: 1,
    art: `
      #######
      #.....#
      #.....#
      #..h..#
      #Srh..#
      #######`,
  },
  {
    title: 'The Chain', epigraph: 'There is a hole between you and it. Good.', goal: 'kill', par: 9, dir: 1, tools: [{ id: 'hook', charges: 1, maxCharges: 1 }],
    art: `
      #######
      #..^..#
      #...^h#
      #..^.H#
      #S...^#
      #######`,
  },
  {
    title: 'Its Own Night', epigraph: 'It carries the dark to those the moon would keep.', goal: 'kill', par: 10, dir: 1,
    art: `
      #######
      #....H#
      #.....#
      #e....#
      #SH...#
      #######`,
  },
  {
    title: 'Behind the Choir', epigraph: 'What the beam holds, it also hides behind.', goal: 'kill', par: 10, dir: 1,
    art: `
      ########
      #..oH..#
      #.o....#
      #.o....#
      #S..nH.#
      ########`,
  },
  {
    title: 'Let It Work', epigraph: 'For once, do not save the fire.', goal: 'kill', par: 11, dir: 1,
    art: `
      ########
      #....h.#
      #....oB#
      #.so...#
      #S....h#
      ########`,
  },
  {
    title: 'Ember Watch', epigraph: 'It undoes what you do. Count its steps, then yours.', goal: 'light', par: 13, dir: 1,
    art: `
      ########
      #.b....#
      #bho..s#
      #.o....#
      #S...b.#
      ########`,
  },
  {
    title: 'No Wall for the Dead', epigraph: 'You cannot follow it through the wall. You can send it.', goal: 'kill', par: 14, dir: 1,
    art: `
      ########
      #..##..#
      ###.H#.#
      #w..#.H#
      #S#....#
      ########`,
  },
  {
    title: 'Three and a Moon', epigraph: 'Two will break each other. The third needs a shadow.', goal: 'kill', par: 14, dir: 1,
    art: `
      #######
      #...ho#
      #.....#
      #...M.#
      #Sh...#
      #######`,
  },
  {
    title: 'A Cap for the Moon', epigraph: 'Three in moonlight, and one small piece of night.', goal: 'kill', par: 15, dir: 1, tools: [{ id: 'snuff', charges: 1, maxCharges: 1 }],
    art: `
      #######
      #..Ho.#
      #oo...#
      #H...H#
      #So...#
      #######`,
  },
  {
    title: 'The Changeling', epigraph: 'It stands where you must. So stand where it must.', goal: 'stair', par: 16, dir: 1, tools: [{ id: 'swap', charges: 1, maxCharges: 1 }],
    art: `
      ########
      ####...#
      #.H..#.#
      #r#.#.E#
      #S.^#..#
      ########`,
  },
  {
    title: 'One Beam Down Two Halls', epigraph: 'What bars the way can open it.', goal: 'light', par: 17, dir: 1,
    art: `
      ########
      #H...b.#
      #.####.#
      #H....b#
      #S.#.#.#
      ########`,
  },
  {
    title: 'The Mason\'s Problem', epigraph: 'Set the first stone with the last one in mind.', goal: 'kill', par: 18, dir: 1,
    art: `
      #######
      #h.o.h#
      #.M...#
      #.o...#
      #S..o.#
      #######`,
  },
  {
    title: 'Stepping Stones', epigraph: 'A pit takes only what reaches it. Build the stop first.', goal: 'kill', par: 18, dir: 1,
    art: `
      ########
      #......#
      #..Hoo.#
      #..^H..#
      #So.H..#
      ########`,
  },
  {
    title: 'Raven Ink', epigraph: 'One step through the wall. Leave the way back to someone else.', goal: 'light', par: 18, dir: 1, tools: [{ id: 'blink', charges: 1, maxCharges: 1 }],
    art: `
      ########
      #b#....#
      #..r#.b#
      ####.h.#
      #S##.###
      ########`,
  },
  {
    title: 'The Quarry', epigraph: 'The dead walk through stone, and so do the pushed.', goal: 'kill', par: 20, dir: 1,
    art: `
      ########
      #H..#.H#
      ##.#.#.#
      #.#.#..#
      #S..w..#
      ########`,
  },
  {
    title: 'The Last Lamp', epigraph: 'Four doors, two stones, and nothing to spare.', goal: 'light', par: 21, dir: 1,
    art: `
      ########
      #b..#.##
      ##..##b#
      #..#..H#
      #S.H..##
      ########`,
  },
];

export const STATIONS: StationInfo[] = STATION_DATA.map((s) => ({ title: s.title, epigraph: s.epigraph, goal: GOALS[s.goal], par: s.par }));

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
  floor.boss = /[LCD]/.test(d.art);
  let id = 1;
  for (const l of floor.lights) l.id = id++;
  for (const m of floor.marks) m.id = id++;
  const enemies = spawns.map((v) => {
    const e = makeEnemy(id++, KIND[v.char]!, v.x, v.y, start);
    if (v.char === 'H' || v.char === 'N' || v.char === 'R' || v.char === 'W') floor.lights.push({ id: 100 + id, kind: 'moon', x: v.x, y: v.y, radius: 0, ttl: null });
    return e;
  });
  return { floor, enemies, start, nextId: 200 };
}
