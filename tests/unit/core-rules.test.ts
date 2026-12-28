import { describe, expect, test } from 'vitest';
import { computeLight, creatureStates, isInverted, lampDir, legalActions, newRun, previewAction, step, threatenedTiles, type EnemyKind, type GameState } from '../../src/core/index';
import { sees } from '../../src/core/light';
import { makeFloor } from '../../src/core/gen';
import { CALLED, CRUMBLE, FLASK_OIL, GATHER_BITE, GATHER_DOOM, GATHER_SPARK, HP, KILL_OIL, SHADE_TOLL } from '../../src/core/config';
import { E, face, has, move, N, play, S, scene, shutter, W, wait, who } from './core-scene';

const lit = (s: GameState): string => {
  const l = computeLight(s).lit, w = s.floor.width;
  return Array.from({ length: s.floor.height }, (_, y) => Array.from({ length: w }, (_, x) => (l[y * w + x] ? '*' : '.')).join('')).join('\n');
};
const drawn = (art: string): string => art.trim().split('\n').map((r) => r.trim()).join('\n');

describe('light', () => {
  const open = `
    ###########
    #.........#
    #.........#
    #.........#
    #....@....#
    #.........#
    #.........#
    #.........#
    ###########`;
  test('the hooded lantern throws a quarter circle ahead', () => {
    expect(lit(scene(open, { dir: E }))).toBe(drawn(`
      ...........
      ........*..
      .......***.
      ......****.
      .....*****.
      ......****.
      .......***.
      ........*..
      ...........`));
  });
  test('bullseye, votive and janus have their own shapes', () => {
    expect(lit(scene(open, { dir: E, lantern: 'bullseye' })).split('\n')[4]).toBe('.....******');
    expect(lit(scene(open, { lantern: 'votive' }))).toBe(drawn(`
      ...........
      ...........
      ....***....
      ...*****...
      ...*****...
      ...*****...
      ....***....
      ...........
      ...........`));
    const janus = lit(scene(open, { dir: E, lantern: 'janus' })).split('\n');
    expect(janus[4]).toBe('..*******..');
    expect(janus[3]![5]).toBe('.');
  });
  test('a body shades what stands behind it, and only that', () => {
    const s = scene(`
      #########
      #.......#
      #@h.....#
      #.......#
      #########`);
    expect(lit(s).split('\n')[2]).toBe('.**......');
    expect(lit(s).split('\n')[1]).toBe('..**.....');
  });
  test('moths cast no shadow; glass, pits and braziers let light through; walls and pillars do not', () => {
    expect(lit(scene('#######\n#@m...#\n#######')).split('\n')[1]).toBe('.*****.');
    expect(lit(scene('#######\n#@g^..#\n#######')).split('\n')[1]).toBe('.*****.');
    expect(lit(scene('#######\n#@o...#\n#######')).split('\n')[1]).toBe('.**....');
  });
  test('light does not slip between two walls that touch at a corner', () => {
    const s = scene('#####\n#@#.#\n##..#\n#####');
    expect(computeLight(s).lit[2 * 5 + 2]).toBe(false);
  });
  test('sight is symmetric on every generated floor', () => {
    for (let k = 0; k < 12; k++) {
      const s = newRun({ seed: `sym${k}`, lantern: 'hooded' }).state, w = s.floor.width, h = s.floor.height;
      for (let a = 0; a < w * h; a += 3) for (let b = a + 1; b < w * h; b += 2) {
        const [ax, ay, bx, by] = [a % w, Math.floor(a / w), b % w, Math.floor(b / w)];
        expect(sees(s, ax, ay, bx, by, true)).toBe(sees(s, bx, by, ax, ay, true));
      }
    }
  });
  test('an eclipse swallows lantern and brazier light, but not a flare', () => {
    const s = scene('#########\n#@..e..B#\n#########');
    expect(lit(s).split('\n')[1]).toBe('.*.....**');
    s.floor.lights.push({ id: 99, kind: 'flare', x: 4, y: 1, radius: 1, ttl: 3 });
    expect(computeLight(s).lit[9 + 4]).toBe(true);
  });
  test('no light with the shutter closed; an empty lantern still lights the tile you face', () => {
    expect(computeLight(scene(open, { open: false })).lit.some(Boolean)).toBe(false);
    const s = scene('#####\n#...#\n#.@.#\n#...#\n#####', { oil: 0, dir: N });
    expect(lit(s)).toBe(drawn('.....\n..*..\n..*..\n.....\n.....'));
    expect(lit({ ...s, player: { ...s.player, shutterOpen: false } })).not.toContain('*');
  });
});

describe('the one rule', () => {
  test('lit creatures are held and blade-proof; walking into them shoves', () => {
    const { s, ev } = play(scene('#######\n#@h...#\n#######'), move(E));
    expect(who(s, 'husk')).toMatchObject({ x: 5, hp: 1 });
    expect(s.player.x).toBe(1);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'shove', result: 'moved' }));
  });
  test('dark creatures die to the blade and pay oil and ash', () => {
    const { s } = play(scene('#####\n#...#\n#h@.#\n#####', { dir: E, oil: 20 }), move(W));
    expect(s.enemies).toHaveLength(0);
    expect(s.player).toMatchObject({ ash: 1, oil: 20 + KILL_OIL - 1, dir: W });
  });
  test('stone or flesh is decided by the light before the action', () => {
    // Facing away: the husk is dark now, although striking it turns the lantern on it.
    const p = previewAction(scene('#####\n#...#\n#r@.#\n#####', { dir: E }), move(W));
    expect(p).toMatchObject({ verb: 'strike', ok: true });
    expect(p.frozen).toHaveLength(1);
  });
  test('the snapshot decides who acts, not the light creatures make by moving', () => {
    // The husk in front leaves nothing: the far one is shaded by it and walks, though the front one is held.
    const s = scene('#########\n#@.h.h..#\n#.......#\n#########'), [a, b] = s.enemies;
    const p = previewAction(s, wait);
    expect(p.frozen).toEqual([a!.id]);
    expect(p.freed).toEqual([b!.id]);
  });
  test('a blow is wound up for one turn and lands on fixed tiles', () => {
    const start = scene('#####\n#...#\n#h@.#\n#...#\n#####', { dir: E });
    const one = play(start, wait);
    expect(threatenedTiles(one.s)).toEqual([{ x: 2, y: 2 }]);
    expect(one.s.player.hp).toBe(5);
    expect(play(one.s, wait).s.player.hp).toBe(4);
    expect(play(one.s, move(N)).s.player.hp).toBe(5);
  });
  test('light holds a wind-up without losing it', () => {
    const one = play(scene('#####\n#...#\n#h@.#\n#...#\n#####', { dir: E }), wait, face(W)).s;
    expect(who(one, 'husk')!.windup).not.toBeNull();
    expect(play(one, wait).s.player.hp).toBe(5);
    expect(play(one, face(E)).s.player.hp).toBe(4);
  });
  test('what reaches your side winds up in the same action, and still warns a turn ahead', () => {
    for (const [c, damage] of [['h', 1], ['l', 1], ['r', 1], ['w', 2]] as const) {
      const one = play(scene(`######\n#@.${c}.#\n######`, { open: false }), wait).s;
      expect(one.player.hp).toBe(5);
      expect(threatenedTiles(one)).toContainEqual({ x: 1, y: 1 });
      expect(play(one, wait).s.player.hp).toBe(5 - damage);
    }
  });
  test('a closed lantern calls the Gathering twice as fast, except the Votive', () => {
    const art = '####\n#@.#\n####';
    expect(play(scene(art), wait).s.floor.gatherIn).toBe(499);
    expect(play(scene(art, { open: false }), wait).s.floor.gatherIn).toBe(498);
    expect(play(scene(art, { oil: 0 }), wait).s.floor.gatherIn).toBe(499);
    expect(play(scene(art, { open: false, lantern: 'votive' }), wait).s.floor.gatherIn).toBe(499);
  });
  test('a blow that meets nobody carries the creature into the tile', () => {
    const s = play(scene('#######\n#..@h.#\n#######', { open: false }), wait).s, r = play(s, move(W)).s;
    expect(who(r, 'husk')!.x).toBe(3);
  });
  test('a lurcher reaches past you, a Bellringer rests after its swing, and nobody marks a wall', () => {
    expect(who(play(scene('########\n#...@l.#\n########', { open: false }), wait).s, 'lurcher')!.windup!.tiles).toEqual([{ x: 4, y: 1 }, { x: 3, y: 1 }]);
    let s = play(scene('#######\n#..@r.#\n#######', { open: false, hp: 9 }), wait).s;
    expect(who(s, 'brute')!.windup!.tiles).toEqual([{ x: 3, y: 1 }]);
    s = play(s, wait).s;
    expect(play(s, wait).s.enemies[0]!.windup).toBeNull();
    expect(play(s, wait, wait).s.enemies[0]!.windup).not.toBeNull();
  });
  test('a lit moth with its back to a wall changes places with you, and so never walls you in', () => {
    const s = scene('######\n#o#m##\n##B@o#\n######', { dir: N });
    const { s: t } = play(s, move(N));
    expect(t.player).toMatchObject({ x: 3, y: 1 });
    expect(who(t, 'moth')).toMatchObject({ x: 3, y: 2 });
  });
  test('a moth asleep in a doorway changes places with whoever wants through', () => {
    const s = play(scene('########\n#@..mh.#\n########', { open: false }), wait).s;
    expect([who(s, 'husk')!.x, who(s, 'moth')!.x]).toEqual([4, 5]);
  });
  test('a blow also lands on other flesh in its tiles', () => {
    const s = scene('#######\n#.....#\n#.rh..#\n#..@..#\n#######', { dir: S });
    who(s, 'brute')!.windup = { tiles: [{ x: 3, y: 2 }], damage: 2 };
    expect(play(s, wait).ev).toContainEqual(expect.objectContaining({ type: 'enemyDeath', kind: 'husk', cause: 'other' }));
  });
});

describe('shoving', () => {
  test('stone slides until something stops it', () => {
    const { s, ev } = play(scene('#########\n#@h....r#\n#########', { lantern: 'bullseye' }), move(E));
    expect(s.enemies.map((e) => e.kind)).toEqual(['brute']);
    expect(who(s, 'brute')!.hp).toBe(2);
    expect(ev).toContainEqual({ type: 'shove', target: expect.any(Number) as number, from: { x: 2, y: 1 }, to: { x: 6, y: 1 }, result: 'collide' });
    expect(play(scene('#########\n#@h..^..#\n#########'), move(E)).s.player.ash).toBe(2);
  });
  test('into a pit destroys, into a wall does nothing', () => {
    expect(play(scene('######\n#@h^.#\n######'), move(E)).ev).toContainEqual(expect.objectContaining({ type: 'enemyDeath', cause: 'pit' }));
    const wall = play(scene('####\n#@h#\n####'), move(E));
    expect(who(wall.s, 'husk')).toMatchObject({ x: 2, hp: 1 });
    expect(wall.ev).toContainEqual(expect.objectContaining({ result: 'blocked' }));
  });
  test('into another creature hurts both, stone or not', () => {
    const { s } = play(scene('######\n#@hr.#\n######'), move(E));
    expect(who(s, 'husk')).toBeUndefined();
    expect(who(s, 'brute')!.hp).toBe(2);
  });
  test('breaks the wind-up of a creature that moves', () => {
    const s = scene('######\n#@h..#\n######');
    who(s, 'husk')!.windup = { tiles: [{ x: 1, y: 1 }], damage: 1 };
    expect(who(play(s, move(E)).s, 'husk')!.windup).toBeNull();
  });
  test('Bellringers and bosses do not budge', () => {
    for (const c of ['r', 'X', 'L', 'D']) expect(play(scene(`######\n#@${c}..#\n######`), move(E)).s.enemies[0]!.x).toBe(2);
  });
  test('fliers cross pits, and wraiths go into walls', () => {
    expect(play(scene('######\n#@m^.#\n######'), move(E)).s.enemies).toHaveLength(1);
    const s = play(scene('#######\n#.....#\n#@wo..#\n#.....#\n#######'), move(E)).s;
    expect(who(s, 'wraith')!.x).toBeGreaterThan(3);
  });
});

describe('floor', () => {
  test('every brazier opens the stair; the stair leads to boons, a path, then the next floor', () => {
    let { s, ev } = play(scene('######\n#b@bE#\n#...##\n######'), move(E));
    expect(s.floor.stairsOpen).toBe(false);
    expect(step(s, move(S)).ok).toBe(true);
    ({ s, ev } = play(s, move(W)));
    expect(has(ev, 'stairsOpen')).toBe(true);
    const t = scene('####\n#@E#\n####'); t.floor.stairsOpen = true;
    s = play(t, move(E)).s;
    expect(s.phase).toBe('boon');
    expect(s.offers).toHaveLength(3);
    s = play(s, { type: 'choose', index: 0 }).s;
    expect(s.phase).toBe('path');
    expect(step(s, { type: 'choose', index: -1 }).ok).toBe(false);
    const omen = s.offers[1]!.id;
    s = play(s, { type: 'choose', index: 1 }).s;
    expect(s).toMatchObject({ phase: 'play', floor: { index: 6, omen } });
  });
  test('a sealed stair, walls, pits and burning braziers refuse without passing a turn', () => {
    for (const c of ['E', '#', '^', 'B', 'o', 'g']) {
      const s = scene(`#####\n#@${c}.#\n#...#\n#####`), r = step(s, move(E));
      expect(r.ok).toBe(false);
      expect(r.state).toBe(s);
      expect(r.events[0]!.type).toBe('invalid');
    }
  });
  test('oil burns only with the shutter open; the lamp fails at none; flasks refill it', () => {
    expect(play(scene('####\n#@.#\n####', { open: false }), wait).s.player.oil).toBe(40);
    expect(has(play(scene('####\n#@.#\n####', { oil: 1 }), wait).ev, 'lampOut')).toBe(true);
    const s = scene('####\n#@.#\n####', { oil: 0 });
    s.floor.pickups.push({ id: 50, kind: 'oil', amount: 1, x: 2, y: 1 });
    expect(play(s, move(E)).s.player.oil).toBe(FLASK_OIL - 1);
  });
  test('a heart is left alone at full health', () => {
    const s = scene('####\n#@.#\n####');
    s.player.hp = s.player.maxHp;
    s.floor.pickups.push({ id: 50, kind: 'heart', amount: 1, x: 2, y: 1 });
    expect(play(s, move(E)).s.floor.pickups).toHaveLength(1);
    s.player.hp = 3;
    expect(play(s, move(E)).s.player.hp).toBe(4);
  });
  test('a shrine opens after the turn, sells for ash and can be left', () => {
    let s = newRun({ seed: 'shrine', lantern: 'hooded' }).state;
    s = structuredClone(s);
    s.enemies = [];
    s.player.ash = 5; s.player.hp = 2;
    const d = [N, E, S, W].find((k) => s.floor.tiles[(s.player.y + [-1, 0, 1, 0][k]!) * s.floor.width + s.player.x + [0, 1, 0, -1][k]!] === 'floor')!;
    s.floor.tiles[(s.player.y + [-1, 0, 1, 0][d]!) * s.floor.width + s.player.x + [0, 1, 0, -1][d]!] = 'shrine';
    s.floor.shrineStock = [{ id: 'heal', type: 'heal', cost: 5 }, { id: 'maxhp', type: 'maxhp', cost: 18 }];
    s = play(s, move(d)).s;
    expect(s.phase).toBe('shrine');
    expect(step(s, { type: 'choose', index: 1 }).ok).toBe(false);
    s = play(s, { type: 'choose', index: 0 }).s;
    expect(s.player).toMatchObject({ hp: 4, ash: 0 });
    expect(s.floor.shrineStock).toHaveLength(1);
    expect(play(s, { type: 'choose', index: -1 }).s.phase).toBe('play');
  });
  test('the Gathering comes faster and faster, and pays nothing', () => {
    const s = scene('#########\n#@......#\n#.......#\n#########');
    s.floor.gatherIn = 1;
    const r = play(s, wait);
    expect(has(r.ev, 'gathering')).toBe(true);
    expect(r.s.enemies[0]!.data.hollow).toBe(1);
    expect(r.s.floor.gatherIn).toBeLessThan(12);
  });
  const toll = (s: GameState, before: number): GameState => { s.floor.gatherIn = 1; s.floor.gatherings = before; return s; };
  test('a late toll wakes everything for one turn; only a very late one takes a heart', () => {
    const at = (before: number): ReturnType<typeof play> => play(toll(scene('#######\n#@.h..#\n#######'), before), wait);
    expect(who(at(GATHER_BITE - 2).s, 'husk')!.data.loose).toBeUndefined();
    const { s, ev } = at(GATHER_BITE - 1);
    expect(ev).toContainEqual(expect.objectContaining({ type: 'enemySpecial', name: 'woken' }));
    expect(creatureStates(s)[who(s, 'husk')!.id]).toEqual({ stone: false, held: false });
    const next = play(s, wait).s;
    expect(who(next, 'husk')).toMatchObject({ x: 2, data: { loose: 0 } });
    expect(who(play(next, wait).s, 'husk')!.x).toBe(2);
    expect(s.player.hp).toBe(5);
    expect(at(GATHER_DOOM - 1).s.player.hp).toBe(4);
  });
  test('from the twelfth toll on the bell lights a cold brazier, and so opens the stair', () => {
    const at = (before: number): GameState => play(toll(scene('#########\n#@.b...E#\n#########'), before), wait).s;
    expect(at(GATHER_SPARK - 2).floor.stairsOpen).toBe(false);
    expect(at(GATHER_SPARK - 1).floor).toMatchObject({ stairsOpen: true, braziers: [{ lit: true }] });
  });
  test('where a keeper stands the bell calls nobody and wakes the keeper; once it has fallen the bell is still', () => {
    const { s } = play(toll(scene('########\n#@..X..#\n#......#\n########', { boss: true }), 0), wait);
    expect(s.enemies).toHaveLength(1);
    expect(who(s, 'sexton')!.data.loose).toBe(1);
    expect(play(toll(scene('####\n#@.#\n####', { boss: true }), 0), wait).s.floor.gatherings).toBe(0);
  });
  test('the Gathering keeps few at once', () => {
    let s = scene('###########\n#@........#\n#.........#\n#.........#\n###########');
    s.player.hp = s.player.maxHp = 99;
    for (let i = 0; i < 12; i++) { toll(s, i); s = play(s, wait).s; expect(s.enemies.filter((e) => e.data.called).length).toBeLessThanOrEqual(CALLED); }
  });
  test('creatures balk at fixed light, then walk in, turn to stone, and at last wake for good', () => {
    let s = scene('##########\n#.....h.@#\n#.B......#\n##########', { open: false });
    s.floor.lights.push({ id: 60, kind: 'moon', x: 8, y: 1, radius: 1, ttl: null });
    const x = who(s, 'husk')!.x;
    s = play(s, wait, wait, wait).s;
    expect(who(s, 'husk')!.x).toBe(x);
    s = play(s, wait).s;
    expect(who(s, 'husk')!.x).toBe(x + 1);
    for (let i = 0; i < CRUMBLE; i++) s = play(s, wait).s;
    expect(who(s, 'husk')!.data.loose).toBe(2);
    expect(creatureStates(s)[who(s, 'husk')!.id]!.stone).toBe(false);
    s = play(s, wait, wait).s;
    expect(who(s, 'husk')!.data.loose).toBe(2);
  });
});

describe('bestiary', () => {
  const room = (row: string): string => `###########\n#.........#\n${row}\n#.........#\n###########`;
  const after = (row: string, turns: number, o = {}): GameState => play(scene(room(row), { dir: W, ...o }), ...Array.from({ length: turns }, () => wait)).s;
  test('husk walks one tile, lurcher two', () => {
    expect(who(after('#@......h.#', 1), 'husk')!.x).toBe(7);
    expect(who(after('#@......l.#', 1), 'lurcher')!.x).toBe(6);
  });
  test('lurcher goes round the light, husk walks into it', () => {
    const art = '#############\n#...........#\n#...........#\n#...........#\n#@........K.#\n#...........#\n#...........#\n#...........#\n#############';
    let s = scene(art.replace('K', 'l'), { dir: E });
    for (let i = 0; i < 4; i++) s = play(s, wait).s;
    expect(who(s, 'lurcher')!.y).not.toBe(4);
    s = scene(art.replace('K', 'h'), { dir: E });
    for (let i = 0; i < 8; i++) s = play(s, wait).s;
    expect(who(s, 'husk')).toMatchObject({ x: 5, y: 4 });
  });
  test('moth moves only in light, rests in the dark, drains oil', () => {
    expect(who(after('#@..m.....#', 1), 'moth')!.x).toBe(4);
    const near = scene(room('#@m.......#'), { dir: E });
    const s = play(near, wait, wait).s;
    expect(s.player).toMatchObject({ hp: 5, oil: 40 - 2 - 6 });
    expect(creatureStates(near)[near.enemies[0]!.id]).toEqual({ stone: true, held: false });
    expect(play(scene(room('#@m.......#'), { dir: W }), move(E)).s.enemies).toHaveLength(0);
  });
  test('cantor sings along the line, and stone stops the song', () => {
    const s = after('#@.....c..#', 1);
    expect(threatenedTiles(s).length).toBeGreaterThan(4);
    expect(play(s, wait).s.player.hp).toBe(4);
    const covered = scene(room('#@.h...c..#'), { dir: E });
    who(covered, 'cantor')!.dir = W;
    who(covered, 'cantor')!.windup = { tiles: [], damage: 1 };
    const r = play(covered, wait);
    expect(r.s.player.hp).toBe(5);
    expect(who(r.s, 'husk')).toBeDefined();
  });
  test('brute sweeps three tiles for one', () => {
    const s = after('#@r.......#', 1);
    expect(threatenedTiles(s)).toHaveLength(3);
    expect(play(s, move(N)).s.player.hp).toBe(4);
  });
  test('eclipse moves every other turn and is never stone', () => {
    const s = scene(room('#@....e...#'), { dir: E });
    expect(creatureStates(s)[s.enemies[0]!.id]!.stone).toBe(false);
    expect([1, 2, 3].map((n) => who(after('#@....e...#', n), 'eclipse')!.x)).toEqual([5, 5, 4]);
  });
  test('snuffer puts out braziers in spite of their light, and your lantern holds it', () => {
    let s = scene(room('#@......Bs#'), { dir: W });
    s = play(s, wait, wait).s;
    expect(s.floor.braziers[0]!.lit).toBe(false);
    expect(s.player.hp).toBe(5);
    const held = scene(room('#.....@sB.#'), { dir: E });
    expect(play(held, wait, wait, wait).s.floor.braziers[0]!.lit).toBe(true);
  });
  test('wraith crosses walls and pits', () => {
    const s = after('#@.#^^#.w.#', 4);
    expect(who(s, 'wraith')!.x).toBeLessThan(6);
  });
  test('no creature steps back and forth in front of a player who stands still', () => {
    const kinds: EnemyKind[] = ['husk', 'lurcher', 'cantor', 'brute', 'eclipse', 'wraith', 'snuffer'];
    for (let k = 0; k < 40; k++) for (const kind of kinds) {
      let s = structuredClone(newRun({ seed: `jitter${k}`, lantern: 'hooded' }).state);
      s.enemies = [{ ...s.enemies[0]!, kind }];
      s.player.hp = s.player.maxHp = 99; s.player.shutterOpen = false; s.floor.gatherIn = 999;
      const seen: string[] = [];
      for (let i = 0; i < 45; i++) { s = play(s, wait).s; seen.push(`${s.enemies[0]!.x},${s.enemies[0]!.y}`); }
      for (let i = 3; i < seen.length; i++) {
        const jitter = seen[i] === seen[i - 2] && seen[i - 1] === seen[i - 3] && seen[i] !== seen[i - 1];
        expect(jitter, `${kind} ${k}: ${seen.join(' ')}`).toBe(false);
      }
      // Anything that hunts must arrive.
      if (kind !== 'snuffer') expect(s.player.hp, `${kind} ${k} never arrived`).toBeLessThan(99);
    }
  });
});

describe('bosses', () => {
  const garden = '###########\n#G.......G#\n#....X....#\n#.........#\n#.........#\n#....@....#\n#G.......G#\n#...E.....#\n###########';
  test('the Sexton warns, then raises husks from dark graves only', () => {
    let s = scene(garden, { boss: true, dir: S });
    who(s, 'sexton')!.hp--;
    const first = play(s, wait);
    expect(first.ev).toContainEqual(expect.objectContaining({ type: 'enemySpecial', name: 'toll' }));
    s = first.s;
    s.floor.lights.push({ id: 80, kind: 'moon', x: 1, y: 6, radius: 1, ttl: null });
    const r = play(s, wait);
    const raised = r.s.enemies.filter((e) => e.kind === 'husk');
    expect(raised).toHaveLength(2);
    expect(raised.some((e) => e.x === 1 && e.y === 6)).toBe(false);
  });
  test('until he is hurt the Sexton raises one husk at a time and never strikes', () => {
    let s = scene(garden, { boss: true, dir: S, open: false }), raised = 0;
    for (let i = 0; i < 25; i++) {
      const r = play(s, wait);
      raised = Math.max(raised, r.ev.filter((e) => e.type === 'enemySpawn').length);
      expect(r.ev.some((e) => e.type === 'enemyWindup' && e.id === who(s, 'sexton')!.id)).toBe(false);
      s = r.s;
      s.player.hp = 5;
    }
    expect(raised).toBe(1);
  });
  test('a servant shoved into its keeper hurts him', () => {
    const s = scene('########\n#@h..X.#\n########', { boss: true });
    expect(who(play(s, move(E)).s, 'sexton')!.hp).toBe(HP.sexton - 1);
  });
  test('a fallen keeper gives back a heart', () => {
    const s = scene('######\n#.X@.#\n######', { boss: true, dir: E, open: false, hp: 2, index: 4 });
    s.enemies[0]!.hp = 1;
    expect(play(s, move(W)).s.player.hp).toBe(3);
    expect(play({ ...s, vigil: 4 }, move(W)).s.player.hp).toBe(2);
  });
  describe('shades', () => {
    /** The keeper falls; the lantern was open or closed. */
    const fell = (c: string, index: number, shades: number, open: boolean, relics: string[] = []): GameState => {
      const s = scene(`########\n#.${c}@...#\n########`, { boss: true, dir: E, open, index, relics });
      s.enemies[0]!.hp = 1; s.shades = shades;
      return play(s, move(W)).s;
    };
    const left = (s: GameState): boolean => s.floor.marks.some((m) => m.kind === 'shade');
    test('a keeper leaves its shade; kneeling on it in the dark takes it', () => {
      const s = fell('X', 4, 0, false);
      expect(left(s)).toBe(true);
      const on = play(s, move(W));
      expect(on.s.shades).toBe(0);
      const { s: took, ev } = play(on.s, wait);
      expect(took).toMatchObject({ shades: 1, phase: 'play' });
      expect(left(took)).toBe(false);
      expect(ev).toContainEqual(expect.objectContaining({ type: 'enemySpecial', name: 'shade' }));
      expect(play(play(fell('X', 4, 0, false, ['dripping_candle']), move(W)).s, wait).s.shades).toBe(1);
    });
    test('light burns it, but not before you had one action to close the shutter', () => {
      const s = fell('X', 4, 0, true);
      expect(left(s)).toBe(true);
      const burnt = play(s, wait);
      expect(left(burnt.s)).toBe(false);
      expect(burnt.ev).toContainEqual(expect.objectContaining({ type: 'enemySpecial', name: 'shadeBurnt' }));
      expect(play(s, shutter, move(W), wait).s.shades).toBe(1);
    });
    test('the Sun: without two shades it is dawn at once; with two its own shade is the last choice', () => {
      expect(fell('D', 12, 1, false)).toMatchObject({ phase: 'won', ending: 'dawn' });
      const s = fell('D', 12, 2, true);
      expect(s).toMatchObject({ phase: 'play', ending: null, enemies: [] });
      expect(play(s, wait).s).toMatchObject({ phase: 'won', ending: 'dawn' });
      expect(play(s, shutter, move(W), wait).s).toMatchObject({ phase: 'won', ending: 'dusk', shades: 3 });
    });
    test('walking over it is not enough, and shades hurry the bell on later floors', () => {
      const s = fell('X', 4, 0, false);
      expect(play(s, move(W), move(E), move(E)).s.shades).toBe(0);
      const go = (shades: number): number => { const t = scene('####\n#@E#\n####', { index: 3 }); t.floor.stairsOpen = true; t.shades = shades; return play(t, move(E), { type: 'choose', index: 0 }).s.floor.gatherIn; };
      expect(go(1)).toBe(go(0) - SHADE_TOLL);
    });
  });
  test('no light holds the last saint two turns running', () => {
    const s = scene('##########\n#@....L..#\n##########', { boss: true, lantern: 'bullseye' });
    const one = play(s, wait).s;
    expect(who(one, 'saintA')).toMatchObject({ x: 6, data: { loose: 1 } });
    expect(who(play(one, wait).s, 'saintA')!.x).toBeLessThan(6);
  });
  test('hurt, the Sexton sinks into a dark grave; with every grave lit he cannot', () => {
    const near = garden.replace('#....X....#', '#.........#').replace('#....@....#', '#...X@....#');
    const s = scene(near, { boss: true, dir: E });
    expect(play(s, move(W)).ev).toContainEqual(expect.objectContaining({ name: 'sink' }));
    for (const m of s.floor.marks) s.floor.lights.push({ id: 80 + m.x + m.y, kind: 'moon', x: m.x, y: m.y, radius: 1, ttl: null });
    const r = play(s, move(W));
    expect(r.ev.some((e) => e.type === 'enemySpecial' && e.name === 'sink')).toBe(false);
    expect(who(r.s, 'sexton')).toMatchObject({ x: 4, y: 5, hp: HP.sexton - 1 });
  });
  test('killing the keeper opens the stair and ends its servants', () => {
    const s = scene(garden.replace('#....X....#', '#h...h....#').replace('#....@....#', '#...X@....#'), { boss: true, dir: E });
    who(s, 'sexton')!.hp = 1;
    const r = play(s, move(W));
    expect(r.s.enemies).toHaveLength(0);
    expect(r.s.floor.stairsOpen).toBe(true);
  });
  test('light holds only the nearer saint, and the free one grows wrathful', () => {
    let s = scene('###########\n#@..L.....#\n#...C.....#\n###########', { boss: true, dir: E });
    const [a, b] = s.enemies;
    expect(creatureStates(s)[a!.id]!.held).toBe(true);
    expect(creatureStates(s)[b!.id]!.held).toBe(false);
    s = play(s, wait).s;
    expect(who(s, 'saintB')!.data.wrath).toBe(1);
    expect(who(s, 'saintA')!.data.wrath).toBe(0);
  });
  test('fires that hold a boss go out, one a turn', () => {
    const s = scene('#########\n#B......#\n#.D....@#\n#B......#\n#########', { boss: true, dir: W, open: false, index: 12 });
    const one = play(s, wait).s;
    expect(one.floor.braziers.filter((b) => b.lit)).toHaveLength(1);
  });
  test('the Sun turns the rule over at two thirds: light frees, darkness holds', () => {
    const s = scene('#########\n#.......#\n#..D@...#\n#.......#\n#########', { boss: true, dir: E, index: 12 }), sun = who(s, 'drownedSun')!;
    sun.hp = Math.floor((2 * HP.drownedSun) / 3) + 1;
    const r = play(s, move(W));
    expect(isInverted(r.s)).toBe(true);
    expect(creatureStates(r.s)[sun.id]).toEqual({ stone: false, held: false });
    const dark = play(r.s, shutter).s;
    expect(creatureStates(dark)[sun.id]).toEqual({ stone: true, held: true });
    expect(previewAction(r.s, move(W)).verb).toBe('strike');
  });
  test('the Sun\'s death wins the run and leaves the lantern as it was', () => {
    const s = scene('#########\n#..D@...#\n#########', { boss: true, dir: E, index: 12, open: false });
    who(s, 'drownedSun')!.hp = 1;
    const r = play(s, move(W)).s;
    expect(r.phase).toBe('won');
    expect(r.player.shutterOpen).toBe(false);
    expect(legalActions(r)).toHaveLength(0);
  });
});

describe('floors with a light of their own', () => {
  test('the lamp turns a quarter every two turns, and holds what its beam falls on', () => {
    let s = scene('#########\n#@......#\n#.......#\n#...T..h#\n#.......#\n#.......#\n#########', { rule: 'lamp', open: false });
    s.floor.turn = 2;
    expect(lampDir(s.floor)).toBe(E);
    expect(creatureStates(s)[who(s, 'husk')!.id]!.held).toBe(true);
    s = play(s, wait).s;
    expect(who(s, 'husk')!.x).toBe(7);
    s = play(s, wait).s;
    expect(lampDir(s.floor)).toBe(S);
    expect(creatureStates(s)[who(s, 'husk')!.id]!.held).toBe(false);
    s = play(s, wait).s;
    expect(who(s, 'husk')).not.toMatchObject({ x: 7, y: 3 });
  });
  test('in the Drowned Choir light frees and darkness holds', () => {
    const art = '########\n#@..h..#\n########';
    expect(who(play(scene(art, { rule: 'tide' }), wait).s, 'husk')!.x).toBe(3);
    const dark = scene(art, { rule: 'tide', open: false });
    expect(isInverted(dark)).toBe(true);
    expect(who(play(dark, wait).s, 'husk')!.x).toBe(4);
  });
  test('on the field of candles the dead burn on for eight turns', () => {
    const { s } = play(scene('########\n#.@h...#\n########', { rule: 'pyre', open: false }), move(E));
    expect(s.enemies).toHaveLength(0);
    expect(lit(s).split('\n')[1]).toBe('..***...');
    expect(play(s, wait, wait, wait, wait, wait, wait).s.floor.lights).toHaveLength(1);
    expect(play(s, wait, wait, wait, wait, wait, wait, wait).s.floor.lights).toHaveLength(0);
  });
  test('a descent has at most one, and most have one', () => {
    let some = 0;
    for (let k = 0; k < 60; k++) {
      const special = Array.from({ length: 12 }, (_, i) => makeFloor({ seed: `piece${k}`, index: i + 1, omen: null, vigil: 0, lantern: 'hooded', relics: [], locked: [], nextId: 1 }).floor).filter((f) => f.rule);
      expect(special.length).toBeLessThanOrEqual(1);
      for (const f of special) expect(f.lamp !== undefined).toBe(f.rule === 'lamp');
      some += special.length;
    }
    expect(some).toBeGreaterThan(30);
  });
});

describe('the newcomers', () => {
  test('a monstrance in light is stone and shines, and wakes the next one to shine too', () => {
    const s = scene('############\n#@..Q.Q.h..#\n############');
    expect(lit(s).split('\n')[1]).toBe('.********...');
    expect(Object.values(creatureStates(s)).every((e) => e.held)).toBe(true);
    const off = { ...s, player: { ...s.player, shutterOpen: false } };
    expect(lit(off)).not.toContain('*');
    expect(who(play(off, wait).s, 'monstrance')!.x).toBe(3);
  });
  test('darkness unmakes its light', () => {
    const s = scene('###########\n#B..e.Q.h.#\n#@........#\n###########', { open: false });
    expect(creatureStates(s)[who(s, 'husk')!.id]!.held).toBe(false);
  });
  test('an echo takes your step the other way, stands when you stand, and strikes for 2', () => {
    const s = scene('###########\n#...@....O#\n#.........#\n###########', { open: false });
    expect(who(play(s, wait).s, 'echo')!.x).toBe(9);
    expect(who(play(s, move(W)).s, 'echo')!.x).toBe(9);
    expect(who(play(s, move(E)).s, 'echo')!.x).toBe(8);
    expect(who(play(s, face(S)).s, 'echo')).toMatchObject({ x: 9, y: 1 });
    const close = play(scene('########\n#.@..O.#\n########', { open: false }), move(E)).s;
    expect(who(close, 'echo')).toMatchObject({ x: 4, windup: { damage: 2 } });
    expect(play(close, wait).s.player.hp).toBe(3);
  });
  test('light holds an echo', () => {
    expect(who(play(scene('########\n#.@..O.#\n########'), move(E)).s, 'echo')!.x).toBe(5);
  });
});
