import { describe, expect, test } from 'vitest';
import { computeLight, legalActions, newRun, OMENS, previewAction, RELICS, step, TOOLS, toolTargets, VIGILS, type Action, type GameState } from '../../src/core/index';
import { CROWD, KILL_OIL, MAX_TOOLS, MEND_HEARTS, MEND_PRICE, MEND_RISE } from '../../src/core/config';
import { boonOffers, shrineOffers, giveTool, pathOffers, takeOffer } from '../../src/core/offers';
import { heal } from '../../src/core/engine';
import { lightBits } from '../../src/core/light';
import { makeFloor } from '../../src/core/gen';
import { E, face, has, move, N, play, S, scene, shutter, tool, W, wait, who } from './core-scene';

const tested = new Set<string>();
/** Runs the same scene with and without a relic. */
const relic = (id: string, name: string, body: (relics: string[]) => void): void => { tested.add(id); test(`${id}: ${name}`, () => body([id])); };
const litAt = (s: GameState, x: number, y: number): boolean => computeLight(s).lit[y * s.floor.width + x]!;

describe('relics', () => {
  relic('mirror_shard', 'strikes flesh behind you as well', (relics) => {
    const art = '#####\n#h@h#\n#####';
    expect(play(scene(art, { relics, open: false }), move(E)).s.enemies).toHaveLength(0);
    expect(play(scene(art, { open: false }), move(E)).s.enemies).toHaveLength(1);
  });
  relic('weathervane', 'one free turn after each step', (relics) => {
    const { s } = play(scene('######\n#@...#\n#....#\n######', { relics }), move(E));
    const free = play(s, face(N)).s;
    expect(free.floor.turn).toBe(s.floor.turn);
    expect(play(free, face(E)).s.floor.turn).toBe(s.floor.turn + 1);
  });
  relic('vesper_bell', 'the last brazier heals', (relics) => {
    expect(play(scene('####\n#@b#\n####', { relics, hp: 3 }), move(E)).s.player.hp).toBe(4);
    expect(play(scene('#####\n#b@b#\n#####', { relics, hp: 3 }), move(E)).s.player.hp).toBe(3);
  });
  relic('tallow_hands', 'braziers give oil', (relics) => { expect(play(scene('####\n#@b#\n####', { relics }), move(E)).s.player.oil).toBe(47); });
  relic('spite_wick', 'a wound lights a flare', (relics) => {
    const r = play(scene('#####\n#h@.#\n#####', { relics, dir: E }), wait, wait);
    expect(r.s.player.hp).toBe(4);
    expect(r.s.floor.lights[0]).toMatchObject({ kind: 'flare', radius: 2, x: 2 });
  });
  relic('vesper_ward', 'the first blow does nothing', (relics) => {
    const r = play(scene('#####\n#h@.#\n#####', { relics, open: false }), wait, wait);
    expect(r.s.player.hp).toBe(5);
    expect(play(r.s, wait, wait).s.player.hp).toBe(4);
  });
  relic('deep_toll', 'the first fall heals, once', (relics) => {
    const r = play(scene('########\n#^h@h^.#\n########', { relics, hp: 2, dir: E }), move(E));
    expect(r.s.player.hp).toBe(3);
    expect(r.s.player.flags.tolled).toBe(1);
  });
  relic('kindling', 'stone shoved into a brazier burns and lights it', (relics) => {
    expect(play(scene('#####\n#@hb#\n#####', { relics }), move(E)).s.enemies).toHaveLength(0);
    expect(play(scene('#####\n#@hb#\n#####', { relics }), move(E)).s.floor.braziers[0]!.lit).toBe(true);
    expect(play(scene('#####\n#@hb#\n#####'), move(E)).s.floor.braziers[0]!.lit).toBe(false);
  });
  relic('dripping_candle', 'waiting leaves a candle', (relics) => {
    const s = play(scene('#####\n#.@.#\n#####', { relics, open: false }), wait).s;
    expect(s.floor.lights[0]).toMatchObject({ kind: 'candle', radius: 1, ttl: 2 });
  });
  relic('held_breath', 'the strike after waiting is harder', (relics) => {
    const s = play(scene('######\n#..r.#\n#..@.#\n######', { relics, dir: S }), wait).s;
    expect(who(play(s, move(N)).s, 'brute')!.hp).toBe(1);
    expect(who(play(s, face(E), move(N)).s, 'brute')!.hp).toBe(1);
  });
  relic('follow_through', 'steps in after a kill', (relics) => { expect(play(scene('#####\n#h@.#\n#####', { relics, dir: E }), move(W)).s.player.x).toBe(1); });
  relic('quiet_shoes', 'the Gathering waits for a brazier or turn 40', (relics) => {
    let s = scene('######\n#@..b#\n######', { relics });
    s = play(s, wait).s;
    expect(s.floor.gatherIn).toBe(500);
    s.floor.turn = 41;
    expect(play(s, wait).s.floor.gatherIn).toBe(499);
  });
  relic('backdraft', 'opening the shutter pushes', (relics) => {
    const r = play(scene('########\n#..h@h.#\n########', { relics, open: false }), shutter);
    expect(r.ev.filter((e) => e.type === 'shove').map((e) => e.to.x)).toEqual([6, 1]);
  });
  relic('cracked_font', 'walls hurt what is shoved into them', (relics) => { expect(play(scene('####\n#@h#\n####', { relics }), move(E)).s.enemies).toHaveLength(0); });
  relic('lever', 'Bellringers can be shoved', (relics) => { expect(who(play(scene('#####\n#@r.#\n#####', { relics }), move(E)).s, 'brute')!.x).toBe(3); });
  relic('knife_dark', 'harder with the shutter closed', (relics) => {
    expect(who(play(scene('#####\n#@r.#\n#####', { relics, open: false }), move(E)).s, 'brute')!.hp).toBe(1);
    expect(who(play(scene('#####\n#r@.#\n#####', { relics }), move(W)).s, 'brute')!.hp).toBe(2);
  });
  relic('procession', 'you follow what you shove', (relics) => {
    expect(play(scene('#####\n#@h.#\n#####', { relics }), move(E)).s.player.x).toBe(2);
    expect(play(scene('####\n#@h#\n####', { relics }), move(E)).s.player.x).toBe(1);
  });
  relic('afterglow', 'light lingers when you turn', (relics) => {
    const art = '#######\n#@.h..#\n#.....#\n#######';
    expect(previewAction(scene(art, { relics }), face(S)).frozen).toHaveLength(1);
    expect(previewAction(scene(art, { relics }), shutter).frozen).toHaveLength(1);
    expect(previewAction(scene(art), face(S)).frozen).toHaveLength(0);
  });
  relic('thin_veil', 'no shadows', (relics) => {
    expect(litAt(scene('#######\n#@h...#\n#######', { relics }), 4, 1)).toBe(true);
    expect(litAt(scene('#######\n#@h...#\n#######'), 4, 1)).toBe(false);
  });
  relic('far_lens', 'further, but not the tile you face', (relics) => {
    const s = scene('##########\n#@.......#\n#........#\n##########', { relics });
    expect([2, 3, 8].map((x) => litAt(s, x, 1))).toEqual([false, true, true]);
    expect(litAt(s, 2, 2)).toBe(true);
  });
  relic('reapers_arc', 'strikes both sides of the target', (relics) => {
    expect(play(scene('#####\n#h..#\n#h@.#\n#h..#\n#####', { relics, dir: E }), move(W)).s.enemies).toHaveLength(0);
  });
  relic('pike', 'strikes behind the target', (relics) => { expect(play(scene('######\n#hh@.#\n######', { relics, dir: E }), move(W)).s.enemies).toHaveLength(0); });
  relic('slow_burn', 'burns only when useful', (relics) => {
    expect(play(scene('#####\n#@..#\n#####', { relics }), wait).s.player.oil).toBe(40);
    expect(play(scene('#####\n#@.h#\n#####', { relics }), wait).s.player.oil).toBe(39);
  });
  relic('paper_shroud', 'spends all ash instead of a heart', (relics) => {
    const o = { relics, open: false, ash: 12 };
    expect(play(scene('#####\n#h@.#\n#####', { ...o, ash: 11 }), wait, wait).s.player).toMatchObject({ hp: 4, ash: 11 });
    expect(play(scene('#####\n#h@.#\n#####', o), wait, wait).s.player).toMatchObject({ hp: 5, ash: 0 });
    expect(play(scene('#####\n#h@.#\n#####', { ...o, ash: 9 }), wait, wait).s.player).toMatchObject({ hp: 4, ash: 9 });
  });
  relic('sacristans_key', 'cuts stone from hearth light', (relics) => {
    expect(play(scene('######\n#B@h.#\n######', { relics }), move(E)).s.enemies).toHaveLength(0);
    expect(play(scene('######\n#.@h.#\n######', { relics }), move(E)).s.enemies).toHaveLength(1);
  });
  relic('second_wick', 'survives once, with full oil', (relics) => {
    const s = play(scene('#####\n#h@.#\n#####', { relics, open: false, hp: 1, oil: 3 }), wait, wait).s;
    expect(s).toMatchObject({ phase: 'play', player: { hp: 1, oil: 60, relics: [] } });
    expect(play(s, wait, wait).s.phase).toBe('dead');
  });
  relic('long_shove', 'a shoved creature hurts those it slides past', (relics) => {
    const art = '#########\n#...r...#\n#@h.....#\n#########';
    expect(who(play(scene(art, { relics }), move(E)).s, 'brute')!.hp).toBe(2);
    expect(who(play(scene(art), move(E)).s, 'brute')!.hp).toBe(3);
  });
  relic('glass_heart', 'both blades deal more', (relics) => {
    expect(who(play(scene('#####\n#r@.#\n#####', { relics, dir: E }), move(W)).s, 'brute')!.hp).toBe(1);
    expect(play(scene('#####\n#h@.#\n#####', { relics, open: false }), wait, wait).s.player.hp).toBe(3);
    const hurt = scene('###\n#@#\n###', { relics, hp: 1 });
    heal({ s: hurt, ev: [], bits: lightBits(hurt) }, 2);
    expect(hurt.player.hp).toBe(1);
    expect(shrineOffers(hurt).some((o) => o.type === 'heal')).toBe(false);
    for (let i = 0; i < 24; i++) {
      expect(boonOffers({ ...hurt, seed: String(i) }).some((o) => o.type === 'heal')).toBe(false);
    }
    Object.assign(hurt, { phase: 'shrine', offers: [{ id: 'heal', type: 'heal', cost: 0 }] });
    expect(step(hurt, { type: 'choose', index: 0 }).ok).toBe(false);
    expect(legalActions(hurt)).toEqual([{ type: 'choose', index: -1 }]);
  });
  test('Glass Heart excludes Fortify even when the relic deck runs out', () => {
    const s = scene('###\n#@#\n###', { relics: ['glass_heart'], hp: 1, ash: 60 });
    s.locked = Object.keys(RELICS);
    expect(shrineOffers(s).some((o) => o.type === 'maxhp')).toBe(false);
    const boons = boonOffers(s);
    expect(boons.some((o) => o.type === 'maxhp')).toBe(false);
    expect(boons.some((o) => o.type === 'oil')).toBe(true);
    for (const phase of ['shrine', 'boon'] as const) {
      s.phase = phase;
      s.offers = [{ id: 'maxhp', type: 'maxhp', cost: phase === 'shrine' ? 26 : 0 }];
      const rejected = step(s, { type: 'choose', index: 0 });
      expect(rejected).toMatchObject({ ok: false, events: [{ type: 'invalid', reason: 'Glass does not mend.' }] });
      expect(rejected.state.player).toMatchObject({ hp: 1, maxHp: 5, ash: 60 });
      expect(legalActions(s)).toEqual([{ type: 'choose', index: -1 }]);
    }
  });
  test('buying Glass Heart removes both heart offers without moving the other stock out of sync', () => {
    const s = scene('####\n#@H#\n####', { hp: 2, oil: 1, ash: 60 });
    s.locked = Object.keys(RELICS).filter((id) => id !== 'glass_heart');
    s.floor.shrineStock = shrineOffers(s);
    const at = play(s, move(E)).s;
    const buy = (state: GameState, id: string): GameState => play(state, { type: 'choose', index: state.offers.findIndex((o) => o.id === id) }).s;
    const glass = buy(at, 'glass_heart');
    expect(glass.player.relics).toContain('glass_heart');
    expect(glass.offers.map((o) => o.type)).toEqual(['oil', 'tool']);
    expect(glass.floor.shrineStock).toEqual(glass.offers);
    const filled = buy(glass, 'oil');
    expect(filled.player.oil).toBe(30);
    expect(filled.floor.shrineStock).toEqual(filled.offers);
    expect(filled.offers.map((o) => o.type)).toEqual(['tool']);
  });
  test('Old Wounds still allows Fortify without Glass Heart', () => {
    const s = scene('####\n#@H#\n####', { vigil: 4, hp: 2, ash: 60 });
    s.floor.shrineStock = shrineOffers(s);
    const at = play(s, move(E)).s;
    const index = at.offers.findIndex((o) => o.type === 'maxhp');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(at.player.maxHp).toBe(3);
    expect(play(at, { type: 'choose', index }).s.player).toMatchObject({ hp: 3, maxHp: 4, ash: 34 });
  });
  relic('blind_saint', 'no closing, and no oil burnt', (relics) => {
    const s = scene('#####\n#h@.#\n#####', { relics, dir: E, oil: 10 });
    expect(step(s, shutter).ok).toBe(false);
    const hall = '##########\n#@.......#\n##########';
    expect([litAt(scene(hall), 7, 1), litAt(scene(hall, { relics }), 7, 1), litAt(scene(hall, { relics }), 8, 1)]).toEqual([false, true, false]);
    expect(legalActions(s)).not.toContainEqual(shutter);
    expect(play(s, move(W)).s.player.oil).toBe(10 + KILL_OIL);
    const closed = scene('###\n#@#\n###', { open: false });
    takeOffer({ s: closed, ev: [], bits: lightBits(closed) }, { id: 'blind_saint', type: 'relic', cost: 0 });
    expect(closed.player.shutterOpen).toBe(true);
  });
  relic('crow_tithe', 'one more boon, two more husks', (relics) => {
    const s = scene('###\n#@#\n###'), t = scene('###\n#@#\n###', { relics });
    expect(boonOffers(t).length).toBe(boonOffers(s).length + 1);
    const at = (r: string[], index: number): string[] => makeFloor({ seed: 'x', index, omen: null, vigil: 0, lantern: 'hooded', relics: r, locked: [], nextId: 1 }).enemies.map((e) => e.kind);
    expect(at(relics, 1)).toEqual([...at([], 1), 'husk', 'husk']);
    // A full floor makes room for them: its last creatures stay away.
    const full = at([], 3);
    expect(at(relics, 3)).toEqual([...full.slice(0, CROWD - 2), 'husk', 'husk']);
  });
  test('every relic has a test and every text is short', () => {
    expect([...tested].sort()).toEqual(Object.keys(RELICS).sort());
    for (const r of Object.values(RELICS)) expect(r.text.length, r.id).toBeLessThan(125);
  });
});

describe('tools', () => {
  test('flare lights a tile you can see for four turns', () => {
    const s = scene('########\n#@...#.#\n########', { tools: ['flare'], open: false });
    expect(toolTargets(s, 0)).not.toContainEqual({ x: 6, y: 1 });
    const one = play(s, tool(0, 4, 1)).s;
    expect(one.floor.lights[0]).toMatchObject({ kind: 'flare', ttl: 3 });
    expect(one.player.tools[0]!.charges).toBe(1);
    expect(play(one, wait, wait, wait).s.floor.lights).toHaveLength(0);
  });
  test('snuff drowns brazier light, so stone there can be cut', () => {
    const s = play(scene('#######\n#B.h@.#\n#######', { tools: ['snuff'], dir: E }), tool(0, 3, 1)).s;
    expect(litAt(s, 3, 1)).toBe(false);
    expect(play(scene('#######\n#B..@.#\n#######', { tools: ['snuff'], dir: E }), tool(0, 3, 1), wait, wait).s.floor.darks).toHaveLength(0);
  });
  test('blink goes only to dark, free floor, walls or not', () => {
    const s = scene('#######\n#@.#.h#\n#######', { tools: ['blink'] });
    expect(toolTargets(s, 0)).toEqual([{ x: 4, y: 1 }]);
    expect(play(s, tool(0, 4, 1)).s.player.x).toBe(4);
  });
  test('mirror shines behind for four turns', () => {
    const s = play(scene('#######\n#..@..#\n#######', { tools: ['mirror'] }), tool(0)).s;
    expect(litAt(s, 1, 1)).toBe(true);
    expect(litAt(play(s, wait, wait, wait).s, 1, 1)).toBe(false);
  });
  test('bell breaks every wind-up', () => {
    const s = play(scene('#####\n#...#\n#h@.#\n#####', { tools: ['bell'], dir: E }), wait).s;
    expect(previewAction(s, tool(0)).damage).toBe(0);
  });
  test('salt cannot be crossed, and dissolves', () => {
    let s = play(scene('#########\n#@.....h#\n#########', { tools: ['salt'], open: true, dir: E }), tool(0, 2, 1)).s;
    expect(s.floor.marks).toHaveLength(3);
    s.player.shutterOpen = false;
    for (let i = 0; i < 5; i++) s = play(s, wait).s;
    expect(who(s, 'husk')!.x).toBeGreaterThan(4);
    for (let i = 0; i < 4; i++) s = play(s, wait).s;
    expect(s.floor.marks).toHaveLength(0);
  });
  test('hook drags a creature to your side, drops it in a pit on the way, or drags you to the heavy', () => {
    expect(who(play(scene('#######\n#@..h.#\n#######', { tools: ['hook'] }), tool(0, 2, 1)).s, 'husk')!.x).toBe(2);
    expect(play(scene('#######\n#@.^h.#\n#######', { tools: ['hook'] }), tool(0, 2, 1)).ev).toContainEqual(expect.objectContaining({ type: 'enemyDeath', cause: 'pit' }));
    expect(play(scene('#######\n#@.^.r#\n#######', { tools: ['hook'] }), tool(0, 2, 1)).s.player.x).toBe(4);
    expect(toolTargets(scene('#######\n#@.o.h#\n#######', { tools: ['hook'] }), 0)).toEqual([]);
  });
  test('burning glass hurts everything the lantern lights, stone or not', () => {
    const s = scene('#######\n#h@.h.#\n#######', { tools: ['lens'], dir: E });
    expect(play(s, tool(0)).s.enemies.map((e) => e.x)).toEqual([1]);
    expect(step(scene('####\n#@.#\n####', { tools: ['lens'] }), tool(0)).ok).toBe(false);
  });
  test('candle goes beside you and burns twelve turns', () => {
    const s = play(scene('#####\n#@..#\n#####', { tools: ['candle'] }), tool(0, 2, 1)).s;
    expect(s.floor.lights[0]).toMatchObject({ kind: 'candle', radius: 1, ttl: 11 });
  });
  test('swap trades places with what the lantern lights, never a boss', () => {
    const s = play(scene('#######\n#@..r.#\n#######', { tools: ['swap'] }), tool(0, 4, 1)).s;
    expect(s.player.x).toBe(4);
    expect(s.enemies[0]!.x).toBeLessThan(3);
    expect(toolTargets(scene('#######\n#@..X.#\n#######', { tools: ['swap'] }), 0)).toEqual([]);
  });
  test('a spent tool refuses, returns one charge a floor, and a double adds a charge', () => {
    const s = scene('####\n#@E#\n####', { tools: ['bell'] });
    s.floor.stairsOpen = true;
    s.player.tools[0]!.charges = 0;
    expect(step(s, tool(0)).ok).toBe(false);
    let next = play(s, move(E), { type: 'choose', index: -1 }).s;
    next = play(next, { type: 'choose', index: 0 }).s;
    expect(next.player.tools[0]!.charges).toBe(1);
    giveTool(next, 'bell');
    expect(next.player.tools).toEqual([{ id: 'bell', charges: 3, maxCharges: 3 }]);
  });
  test('never more tools than hands, and full hands are offered only what they hold', () => {
    const s = scene('###\n#@#\n###', { tools: ['bell', 'salt', 'hook'] });
    for (let i = 1; i < 12; i++) { s.floor.index = i; for (const o of boonOffers(s)) if (o.type === 'tool') expect(['bell', 'salt', 'hook']).toContain(o.id); }
    giveTool(s, 'flare');
    expect(s.player.tools).toHaveLength(MAX_TOOLS);
  });
  test('texts name their range and charges truly', () => {
    expect(Object.keys(TOOLS)).toHaveLength(10);
    for (const t of Object.values(TOOLS)) if (t.targeting === 'tile' && t.range > 1 && t.id !== 'swap') expect(t.text).toContain(`within ${t.range}`);
  });
});

describe('omens and vigils', () => {
  const floor = (omen: string | null, vigil = 0, index = 5): ReturnType<typeof makeFloor> => makeFloor({ seed: 'omen', index, omen, vigil, lantern: 'hooded', relics: [], locked: [], nextId: 1 });
  const count = (f: ReturnType<typeof makeFloor>, kind: string): number => f.enemies.filter((e) => e.kind === kind).length;
  const items = (f: ReturnType<typeof makeFloor>, kind: string): number => f.floor.pickups.filter((p) => p.kind === kind).length;
  const plain = floor(null);
  test('each omen does what it says', () => {
    expect(count(floor('moths'), 'moth')).toBe(count(plain, 'moth') + 2);
    expect(items(floor('moths'), 'oil')).toBe(items(plain, 'oil') + 1);
    expect(items(floor('drought'), 'oil')).toBe(0);
    expect(floor('pits').floor.tiles.filter((t) => t === 'pit').length).toBeGreaterThan(plain.floor.tiles.filter((t) => t === 'pit').length);
    expect(floor('restless').floor.gatherIn).toBe(plain.floor.gatherIn - 14);
    expect(floor('moonlit').floor.lights).toHaveLength(2);
    expect(count(floor('moonlit'), 'lurcher')).toBe(count(plain, 'lurcher') + 1);
    expect(floor('embers').floor.braziers.filter((b) => b.lit)).toHaveLength(1);
    expect(count(floor('embers'), 'snuffer')).toBe(count(plain, 'snuffer') + 1);
    expect(items(floor('fog'), 'heart')).toBe(1);
    expect(items(floor('reliquary'), 'tool')).toBe(1);
    expect(count(floor('reliquary'), 'brute')).toBe(count(plain, 'brute') + 1);
    expect(floor('pilgrim').floor.tiles).toContain('shrine');
    expect(Object.keys(OMENS)).toHaveLength(11);
  });
  test('glass hour, dry wells and low fog change the turn itself', () => {
    expect(play(scene('#####\n#h@.#\n#####', { open: false, omen: 'brittle' }), wait, wait).s.player.hp).toBe(3);
    expect(who(play(scene('#####\n#r@.#\n#####', { dir: E, omen: 'brittle' }), move(W)).s, 'brute')!.hp).toBe(1);
    expect(play(scene('#####\n#h@.#\n#####', { dir: E, oil: 10, omen: 'drought' }), move(W)).s.player.oil).toBe(9 + 2 * KILL_OIL);
    expect(litAt(scene('########\n#@.....#\n########', { omen: 'fog' }), 5, 1)).toBe(false);
    expect(play(scene('####\n#@.#\n####', { omen: 'longwick' }), wait).s.player.oil).toBe(38);
    expect(play(scene('######\n#@h^.#\n######', { omen: 'pits', oil: 10 }), move(E)).s.player.oil).toBe(10 + KILL_OIL + 8 - 1);
  });
  test('each vigil adds its one rule', () => {
    expect(VIGILS).toHaveLength(9);
    const run = (vigil: number): GameState => newRun({ seed: 'v', lantern: 'hooded', vigil }).state;
    expect(run(1).floor.gatherIn).toBe(run(0).floor.gatherIn - 14);
    expect(run(1).player.maxHp).toBe(run(0).player.maxHp - 1);
    expect(run(1).player.hp).toBe(run(0).player.hp - 1);
    expect(newRun({ seed: 'v', lantern: 'hooded', vigil: 8, tutorial: true }).state.vigil).toBe(0);
    const awake = (index: number): number[] => [0, 1, 2].map((vigil) => floor(null, vigil, index).enemies.filter((e) => e.data.loose === 2).length);
    expect(awake(1)).toEqual([0, 1, 2]);
    expect(awake(5)).toEqual([2, 3, 4]);
    // The seventh floor already reaches the half-awake limit at vigil 1.
    expect(awake(7)).toEqual([3, 4, 4]);
    const struck = (vigil: number): number => { const s = scene('######\n#.@h.#\n######', { open: false, vigil }); return s.player.hp - play(s, wait, wait).s.player.hp; };
    expect([struck(2), struck(3)]).toEqual([1, 2]);
    expect(run(4).player.maxHp).toBe(run(3).player.maxHp - 1);
    expect(run(4).player.hp).toBe(run(3).player.hp - 2);
    for (const lantern of ['hooded', 'bullseye', 'votive', 'janus'] as const) {
      for (const vigil of [4, 5, 6, 7, 8]) {
        const p = newRun({ seed: 'wound', lantern, vigil }).state.player;
        expect(p.hp).toBe(p.maxHp - 1);
        expect(p.hp).toBeGreaterThan(0);
      }
    }
    const mends = (vigil: number): boolean => shrineOffers(run(vigil)).some((o) => o.type === 'heal');
    expect([mends(3), mends(4)]).toEqual([true, false]);
    const kinds = (vigil: number, kind: string, index = 3): number => floor(null, vigil, index).enemies.filter((e) => e.kind === kind).length;
    expect([kinds(4, 'wraith'), kinds(5, 'wraith'), kinds(5, 'wraith', 4)]).toEqual([0, 1, 0]);
    const past = (vigil: number, tolls: number, index = 5): string => {
      const s = scene('####\n#@E#\n####', { vigil, index, boss: index === 4 });
      Object.assign(s.floor, { stairsOpen: true, gatherings: tolls });
      return play(s, move(E)).s.phase;
    };
    expect([past(5, 9), past(6, 4), past(6, 5), past(6, 9, 4)]).toEqual(['boon', 'boon', 'path', 'boon']);
    const called = (vigil: number): number => {
      const s = newRun({ seed: 'v', lantern: 'hooded', vigil }).state;
      s.floor.gatherIn = 1;
      return play(s, wait).s.enemies.length - s.enemies.length;
    };
    expect([called(6), called(7)]).toEqual([1, 2]);
    const pair = run(7);
    pair.floor.gatherIn = 1;
    const arrivals = play(pair, wait).s.enemies.filter((e) => e.data.called);
    expect(arrivals.map((e) => e.kind)).toEqual(['husk', 'lurcher']);
    expect(arrivals[1]!.data.loose).toBe(2);
    const crept = (vigil: number, a: Action): number => play(scene('#########\n#@...r..#\n#########', { vigil }), a).s.enemies[0]!.x;
    expect([crept(7, move(E)), crept(8, move(E)), crept(8, wait)]).toEqual([5, 4, 5]);
  });
  test('on the Long Night, a guttering lantern cannot light a monstrance', () => {
    const s = scene('########\n#@..Qh.#\n########', { vigil: 8 });
    expect(previewAction(s, wait).frozen).toEqual(s.enemies.map((e) => e.id));
    expect(previewAction(s, move(E)).frozen).toEqual([]);
    expect(who(play(s, move(E)).s, 'monstrance')!.x).toBe(3);
    s.floor.lights.push({ id: s.nextId++, kind: 'moon', x: 4, y: 1, radius: 0, ttl: null });
    expect(previewAction(s, move(E)).frozen).toEqual(s.enemies.map((e) => e.id));
    expect(who(play(s, move(E)).s, 'monstrance')!.x).toBe(4);
  });
  test('at least half of what lives on a floor can be held by light, at every depth and vigil', () => {
    for (let k = 0; k < 6; k++) for (let index = 1; index < 12; index++) if (index % 4) for (const vigil of [0, 2, 8]) {
      const { enemies } = makeFloor({ seed: `half${k}`, index, omen: null, vigil, lantern: 'hooded', relics: [], locked: [], nextId: 1 });
      if (vigil >= 5) expect(enemies.some((e) => e.kind === 'wraith' && e.data.loose === 2)).toBe(true);
      expect(2 * enemies.filter((e) => e.data.loose).length).toBeLessThanOrEqual(enemies.length);
    }
  });
  test('a new free boon heals one heart while posted old offers still heal two', () => {
    const s = newRun({ seed: 'mercy', lantern: 'hooded' }).state;
    s.player.hp = 1;
    const gift = Array.from({ length: 64 }, (_, i) => boonOffers({ ...s, seed: String(i) }))
      .flat().find((o) => o.type === 'heal' && o.cost === 0)!;
    expect(gift.id).toBe('soothe');
    for (const [offer, hp] of [[gift, 2], [{ ...gift, id: 'heal' }, 3]] as const) {
      const fresh = structuredClone(s);
      takeOffer({ s: fresh, ev: [], bits: lightBits(fresh) }, offer);
      expect(fresh.player.hp).toBe(hp);
    }
  });
  test('ash mends a heart beside the boon, and costs more each time', () => {
    const s = scene('####\n#@E#\n####', { ash: 60, hp: 1 });
    s.floor.stairsOpen = true;
    const mend = (t: GameState): number => t.offers.findIndex((o) => o.id === 'mend');
    const at = play(s, move(E)).s;
    expect(at.offers[mend(at)]).toMatchObject({ type: 'heal', cost: MEND_PRICE });
    const one = play(at, { type: 'choose', index: mend(at) }).s;
    expect(one).toMatchObject({ phase: 'boon', mends: 1, player: { hp: 1 + MEND_HEARTS, ash: 60 - MEND_PRICE } });
    expect(one.offers[mend(one)]!.cost).toBe(MEND_PRICE + MEND_RISE);
    expect(step(one, { type: 'choose', index: mend(one) }).ok).toBe(false);
    expect(play(one, { type: 'choose', index: 0 }).s.phase).toBe('path');
    expect(mend(play({ ...s, player: { ...s.player, hp: s.player.maxHp } }, move(E)).s)).toBe(-1);
    expect(mend(play({ ...s, vigil: 4 }, move(E)).s)).toBe(-1);
    const poor = play({ ...s, player: { ...s.player, ash: 5 } }, move(E)).s;
    expect(step(poor, { type: 'choose', index: mend(poor) }).ok).toBe(false);
  });
  test('one boon after each floor, and nothing for sale there', () => {
    const s = scene('####\n#@E#\n####', { ash: 50 });
    s.floor.stairsOpen = true;
    const r = play(s, move(E), { type: 'choose', index: 0 }).s;
    expect(r).toMatchObject({ phase: 'path', player: { ash: 50 } });
  });
  test('locked things are never offered', () => {
    const locked = Object.keys(RELICS).slice(0, 25).concat(Object.keys(TOOLS).slice(0, 9));
    const s = newRun({ seed: 'lock', lantern: 'hooded', locked }).state;
    for (let i = 1; i < 12; i++) { const t = { ...s, floor: { ...s.floor, index: i } }; for (const o of boonOffers(t)) expect(locked).not.toContain(o.id); }
  });
  test('what you own or choose never reshuffles a later floor', () => {
    const base = { seed: 'same', index: 7, omen: 'fog', vigil: 0, lantern: 'hooded' as const, locked: [], nextId: 1 };
    expect(makeFloor({ ...base, relics: [] }).floor.tiles).toEqual(makeFloor({ ...base, relics: ['pike', 'crow_tithe'], lantern: 'votive' }).floor.tiles);
    const s = scene('###\n#@#\n###'), rich = scene('###\n#@#\n###', { relics: ['pike'], ash: 40, hp: 1 });
    expect(pathOffers(s)).toEqual(pathOffers(rich));
  });
});
test('helpers agree with the events', () => { expect(has(play(scene('####\n#@b#\n####'), move(E)).ev, 'brazier')).toBe(true); });

describe('tools and relics together', () => {
  test('the Blackened Knife can strike from a snuffed tile with the shutter locked open', () => {
    const start = scene('######\n#.@r.#\n######', { tools: ['snuff'], relics: ['knife_dark', 'blind_saint'] });
    const { s } = play(start, tool(0, 2, 1));
    expect(s.player.shutterOpen).toBe(true);
    expect(who(play(s, move(E)).s, 'brute')!.hp).toBe(1);
    s.enemies[0]!.hp = 2;
    expect(previewAction(s, move(E)).kills).toEqual([s.enemies[0]!.id]);
    expect(play(s, move(E)).s.enemies).toHaveLength(0);
    // Snuffing the target alone leaves the bearer in light.
    const edge = play(start, tool(0, 4, 1)).s;
    expect(who(play(edge, move(E)).s, 'brute')!.hp).toBe(2);
  });

  test('laying salt prepares a single stronger strike, even after a wait', () => {
    const start = scene('#######\n#.r@..#\n#######', { tools: ['salt'], relics: ['held_breath'] });
    for (const s of [start, play(start, wait).s]) {
      const ready = play(s, tool(0, 4, 1)).s;
      expect(ready.player.flags.breath).toBe(1);
      expect(ready.floor.marks).toHaveLength(2);
      const hit = play(ready, move(W)).s;
      expect(who(hit, 'brute')!.hp).toBe(1);
      expect(hit.player.flags.breath).toBe(0);
    }
  });

  test('only spent Grave Candles yield oil, never the candle left by waiting', () => {
    const s = scene('#####\n#@..#\n#####', { tools: ['candle'], relics: ['dripping_candle', 'tallow_hands'], open: false });
    const lit = play(s, wait, tool(0, 2, 1));
    expect(lit.s.player.oil).toBe(s.player.oil + 8);
    expect(lit.s.player.tools[0]!.charges).toBe(1);
    expect(lit.ev.filter((e) => e.type === 'relicTrigger' && e.id === 'tallow_hands')).toHaveLength(1);
  });
});
