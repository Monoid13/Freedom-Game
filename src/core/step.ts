import type { Action, GameEvent, Offer, GameState, NewRunOptions, Preview, StepResult, Vec } from './types.ts';
import * as K from './config.ts';
import { TOOLS, TUTORIAL } from './data.ts';
import { act, raise, redraw } from './ai.ts';
import { brittle, canShove, clone, flag, flipTide, gainAsh, gainOil, has, heal, hurtEnemy, hurtPlayer, lightBrazier, moveEnemy, shove, trigger, addLight, isBoss, tendShade, openStairs, type Ctx } from './engine.ts';
import { manhattan, ahead, at, DIRS, dirTo, distSq, enemyAt, same, tileAt, turn } from './grid.ts';
import { gatherSpots, isBossFloor, makeFloor, stratumOf } from './gen.ts';
import { GLOW, HEARTH, isHeldIn, isStoneIn, LANTERN, lightBits, reachSq, toLightMap } from './light.ts';
import { boonOffers, mendOffer, declineBoon, giveTool, pathOffers, shrineOffers, takeOffer } from './offers.ts';
import { applyTool, targetsFor, usable } from './tools.ts';
import { hash } from './rng.ts';
import { makeStation, STATION_DATA, type Station } from './stations.ts';
import { makeTutorialFloor } from './tutorial.ts';

type Verb = Preview['verb'];
interface Turn { state: GameState; events: GameEvent[]; ok: boolean; verb: Verb; snap: Uint8Array; held: number[]; freed: number[] }

export function newRun(o: NewRunOptions): StepResult {
  const vigil = o.tutorial ? 0 : Math.max(0, Math.min(8, Math.floor(o.vigil ?? 0)));
  const wound = vigil >= 4 ? 1 : 0;
  const maxOil = K.LANTERN_OIL[o.lantern], maxHp = K.START_HP[o.lantern] - (vigil >= 1 ? 1 : 0);
  const c: Ctx = {
    ev: [], bits: new Uint8Array(0),
    s: {
      version: 1, seed: o.seed, rng: hash(`${o.seed}/play`), nextId: 1, phase: 'play', vigil,
      player: { x: 1, y: 1, dir: 1, hp: maxHp - wound, maxHp, oil: maxOil, maxOil, ash: 0, shutterOpen: true, lantern: o.lantern, relics: [], tools: [], flags: {} },
      enemies: [], floor: null as unknown as GameState['floor'], offers: [],
      stats: { turns: 0, kills: 0, shoved: 0, pitKills: 0, braziersLit: 0, damageTaken: 0, ashEarned: 0, killedBy: null },
      tutorial: o.tutorial ?? false, shades: 0, ending: null, station: null, goal: null, locked: [...(o.locked ?? [])],
    },
  };
  enterFloor(c, 1, null);
  return { state: c.s, events: c.ev, ok: true };
}

/** A fixed puzzle: phase 'won' when its goal is met, 'dead' when you fall. Undo by keeping earlier states. */
export function newStation(index: number): StepResult {
  const d = STATION_DATA[index];
  if (!d) throw new RangeError(`There is no station ${index}.`);
  return openStation(d, index);
}

/** Also used by the workshop, on drawings that are not in the table yet. */
export function openStation(d: Station, index: number): StepResult {
  const { state: s } = newRun({ seed: `station${index}`, lantern: d.lantern ?? 'hooded' }), made = makeStation(d, index), hearts = d.hearts ?? 1;
  Object.assign(s, { floor: made.floor, enemies: made.enemies, nextId: made.nextId, station: index, goal: d.goal });
  Object.assign(s.player, { x: made.start.x, y: made.start.y, dir: d.dir, hp: hearts, maxHp: hearts, shutterOpen: d.open ?? true, tools: (d.tools ?? []).map((t) => ({ ...t })) });
  redraw(s);
  return { state: s, events: [{ type: 'floorEnter', index: made.floor.index, stratum: made.floor.stratum, boss: made.floor.boss }], ok: true };
}

/** Reaching the stair proves itself in descend; the other two goals are checked after each half of the turn. */
function checkGoal(c: Ctx): void {
  const { s } = c;
  if (s.phase !== 'play' || !s.goal) return;
  if (s.goal === 'kill' ? !s.enemies.length : s.goal === 'light' && s.floor.braziers.every((b) => b.lit)) finish(c);
}
function finish(c: Ctx): void {
  c.s.stats.turns++; // the last action counts towards par, though its turn never ends
  setPhase(c, 'won');
}

function enterFloor(c: Ctx, index: number, omen: string | null): void {
  const { s } = c, p = s.player;
  const made = s.tutorial ? makeTutorialFloor(index, s.nextId) : makeFloor({
    seed: s.seed, index, omen, vigil: s.vigil, lantern: p.lantern, relics: p.relics, locked: s.locked, nextId: s.nextId,
  });
  s.floor = made.floor;
  s.floor.gatherIn = Math.max(K.GATHER_NEXT, s.floor.gatherIn - K.SHADE_TOLL * s.shades);
  s.enemies = made.enemies;
  s.nextId = made.nextId;
  s.phase = 'play';
  s.offers = [];
  p.x = made.start.x; p.y = made.start.y;
  p.flags = {};
  // Look into the room: along whichever axis is longer from here to the middle.
  p.dir = dirTo(p, { x: (s.floor.width - 1) / 2, y: (s.floor.height - 1) / 2 });
  if (s.floor.tiles.includes('shrine')) s.floor.shrineStock = shrineOffers(s);
  if (s.tutorial) {
    p.maxHp = p.hp = index === TUTORIAL.length ? 3 : 1;
    p.oil = p.maxOil;
    p.shutterOpen = true;
  }
  c.ev.push({ type: 'floorEnter', index, stratum: stratumOf(index), boss: s.floor.boss });
  if (index > 1 && !s.tutorial) {
    gainOil(c, omen === 'longwick' ? p.maxOil : K.DESCEND_OIL);
    for (const t of p.tools) t.charges = Math.min(t.maxCharges, t.charges + 1);
  }
}

function setPhase(c: Ctx, phase: GameState['phase']): void {
  c.s.phase = phase;
  c.ev.push({ type: 'phase', phase });
}

const refuse = (s: GameState, reason: string): Turn =>
  ({ state: s, events: [{ type: 'invalid', reason }], ok: false, verb: 'none', snap: lightBits(s), held: [], freed: [] });

const done = (c: Ctx, verb: Verb): Turn => ({ state: c.s, events: c.ev, ok: true, verb, snap: lightBits(c.s), held: [], freed: [] });

const useless = (s: GameState, o: Offer): boolean => (o.type === 'heal' || o.type === 'maxhp') && has(s, 'glass_heart');

function choose(s0: GameState, index: number): Turn {
  const s = clone(s0), c: Ctx = { s, ev: [], bits: lightBits(s) }, offer = s.offers[index];
  if (index !== -1 && !offer) return refuse(s0, 'There is nothing there to choose.');
  if (s.phase === 'shrine') {
    if (!offer) { s.offers = []; setPhase(c, 'play'); return done(c, 'none'); }
    if (offer.cost > s.player.ash) return refuse(s0, 'You do not have enough ash.');
    if (useless(s, offer)) return refuse(s0, 'Glass does not mend.');
    gainAsh(c, -offer.cost);
    takeOffer(c, offer);
    // Glass Heart bought here also rules out the remaining heart offers.
    s.floor.shrineStock = s.floor.shrineStock.filter((o, i) => i !== index && !useless(s, o));
    s.offers = s.floor.shrineStock.map((o) => ({ ...o }));
    return done(c, 'none');
  }
  if (s.phase === 'boon') {
    if (offer && useless(s, offer)) return refuse(s0, 'Glass does not mend.');
    if (offer?.id === 'mend') {
      if (offer.cost > s.player.ash) return refuse(s0, 'You do not have enough ash.');
      gainAsh(c, -offer.cost);
      heal(c, K.MEND_HEARTS);
      s.mends = (s.mends ?? 0) + 1;
      s.offers = s.offers.filter((o) => o !== offer);
      if (s.player.hp < s.player.maxHp) s.offers.push(mendOffer(s));
      return done(c, 'none');
    }
    if (offer) takeOffer(c, offer); else declineBoon(c);
    goOn(c);
    return done(c, 'none');
  }
  if (!offer) return refuse(s0, 'One of the ways must be taken.');
  enterFloor(c, s.floor.index + 1, offer.id);
  return done(c, 'none');
}

/** On to the next floor, by a way the player chooses unless a keeper waits there. */
function goOn(c: Ctx): void {
  const { s } = c;
  if (isBossFloor(s.floor.index + 1)) enterFloor(c, s.floor.index + 1, null);
  else { s.offers = pathOffers(s); setPhase(c, 'path'); }
}

/** Things lying where the player now stands. A heart is left alone at full health. */
function collect(c: Ctx): void {
  const { s } = c, p = s.player, f = s.floor;
  for (const k of f.pickups.filter((o) => same(o, p))) {
    if (k.kind === 'heart' && p.hp >= p.maxHp) continue;
    f.pickups = f.pickups.filter((o) => o !== k);
    c.ev.push({ type: 'pickup', kind: k.kind, at: at(k) });
    if (k.kind === 'heart') heal(c, k.amount);
    else if (k.kind === 'oil') gainOil(c, k.amount * K.FLASK_OIL);
    else if (k.kind === 'ash') gainAsh(c, k.amount);
    else if (k.toolId) giveTool(s, k.toolId);
  }
}

function arrive(c: Ctx, to: Vec): void {
  const p = c.s.player, from = at(p);
  p.x = to.x; p.y = to.y;
  c.ev.push({ type: 'playerMove', from, to: at(to) });
  collect(c);
}

function strike(c: Ctx, main: Vec): void {
  const { s } = c, p = s.player, target = enemyAt(s, main.x, main.y)!;
  const dark = !p.shutterOpen || !c.bits[p.y * s.floor.width + p.x];
  const damage = 1 + (has(s, 'glass_heart') ? 1 : 0) + (has(s, 'knife_dark') && dark ? 1 : 0) + flag(s, 'breath') + brittle(s);
  const cuts = cutsStone(c), tiles = [main];
  if (has(s, 'mirror_shard')) tiles.push(ahead(p, turn(p.dir, 2)));
  if (has(s, 'pike')) tiles.push(ahead(main, p.dir));
  if (has(s, 'reapers_arc')) tiles.push(ahead(main, turn(p.dir, 1)), ahead(main, turn(p.dir, 3)));
  // Decide every target before anything is hurt: a death must not change who is stone.
  const victims = tiles.map((v) => enemyAt(s, v.x, v.y)).filter((e) => e !== undefined).filter((e) => cuts || !isStoneIn(s, c.bits, e));
  c.ev.push({ type: 'strike', target: target.id, at: at(main) });
  for (const e of victims) hurtEnemy(c, e, damage, 'strike');
  if (target.hp <= 0 && s.phase === 'play' && has(s, 'follow_through') && tileAt(s.floor, main.x, main.y) === 'floor' && !enemyAt(s, main.x, main.y)) {
    trigger(c, 'follow_through');
    arrive(c, main);
  }
}

const cutsStone = (c: Ctx): boolean => has(c.s, 'sacristans_key') && (c.bits[c.s.player.y * c.s.floor.width + c.s.player.x]! & HEARTH) !== 0;

/** What walking into a tile would do, or why it cannot be done. */
function intent(c: Ctx, to: Vec): Verb | string {
  const { s } = c, f = s.floor, e = enemyAt(s, to.x, to.y), t = tileAt(f, to.x, to.y);
  if (e) {
    if (isStoneIn(s, c.bits, e) && !cutsStone(c)) return 'shove';
    // The first lesson is light alone.
    return s.tutorial && f.index === 1 ? 'The blade is the next lesson. Hold it with your light.' : 'strike';
  }
  if (t === 'floor') return 'move';
  if (t === 'brazier') return f.braziers.find((b) => same(b, to))?.lit ? 'The brazier already burns.' : 'light';
  if (t === 'stairs') return f.stairsOpen ? 'descend' : f.boss ? 'The stair is sealed while its keeper stands.' : 'The stair is sealed. Light every brazier.';
  if (t === 'shrine') return f.shrineStock.length ? 'shrine' : 'The shrine has nothing left to give.';
  return t === 'pit' ? 'A pit.' : 'The way is blocked.';
}
const VERBS = new Set(['move', 'strike', 'shove', 'light', 'descend', 'shrine']);

/** The whole turn. Everything public goes through here, so a preview is the outcome. */
export function runTurn(s0: GameState, a: Action): Turn {
  if (a.type === 'choose') {
    return s0.phase === 'boon' || s0.phase === 'path' || s0.phase === 'shrine' ? choose(s0, a.index) : refuse(s0, 'There is nothing to choose.');
  }
  if (s0.phase !== 'play') return refuse(s0, 'Not now.');
  const s = clone(s0), p = s.player, shown = lightBits(s), c: Ctx = { s, ev: [], bits: shown };
  const heldBefore = new Map(s.enemies.map((e) => [e.id, isHeldIn(s, shown, e)]));
  let verb: Verb = a.type === 'move' ? 'none' : a.type, echo: Uint8Array | null = null, spent = true;

  if (a.type === 'move') {
    if (!DIRS.includes(a.dir)) return refuse(s0, 'Unknown direction.');
    const to = ahead(p, a.dir), what = intent(c, to);
    if (!VERBS.has(what)) return refuse(s0, what);
    verb = what as Verb;
    if (p.dir !== a.dir) { p.dir = a.dir; c.ev.push({ type: 'playerFace', dir: a.dir }); }
    if (verb === 'move') { arrive(c, to); p.flags.vane = 1; c.stride = a.dir; }
    else if (verb === 'strike') { strike(c, to); p.flags.breath = 0; }
    else if (verb === 'light') lightBrazier(c, to);
    else if (verb === 'shove') {
      const e = enemyAt(s, to.x, to.y)!;
      if (!canShove(s, e)) c.ev.push({ type: 'shove', target: e.id, from: at(e), to: at(e), result: 'blocked' });
      else if (shove(c, e, a.dir) && has(s, 'procession') && s.phase === 'play' && tileAt(s.floor, to.x, to.y) === 'floor' && !enemyAt(s, to.x, to.y)) {
        trigger(c, 'procession');
        arrive(c, to);
      } else if (e.kind === 'moth' && e.hp > 0 && same(e, to) && s.phase === 'play') {
        // A moth in fixed light can be neither struck nor, with its back to a wall, pushed: change places, or it would wall you in.
        const back = at(p);
        e.windup = null;
        arrive(c, to);
        moveEnemy(c, e, back);
      }
    } else if (verb === 'descend') { descend(c, to); return done(c, verb); }
  } else if (a.type === 'face') {
    if (!DIRS.includes(a.dir) || a.dir === p.dir) return refuse(s0, 'You already face that way.');
    p.dir = a.dir;
    c.ev.push({ type: 'playerFace', dir: a.dir });
    if (has(s, 'afterglow')) { echo = shown; trigger(c, 'afterglow'); }
    if (has(s, 'weathervane') && flag(s, 'vane')) { p.flags.vane = 0; spent = false; trigger(c, 'weathervane'); }
  } else if (a.type === 'shutter') {
    if (p.shutterOpen && has(s, 'blind_saint')) return refuse(s0, 'The Lidless Saint will not look away.');
    p.shutterOpen = !p.shutterOpen;
    c.ev.push({ type: 'shutter', open: p.shutterOpen });
    if (!p.shutterOpen && has(s, 'afterglow')) { echo = shown; trigger(c, 'afterglow'); }
    if (p.shutterOpen && has(s, 'backdraft')) {
      let used = false;
      for (const d of DIRS) {
        const v = ahead(p, d), e = enemyAt(s, v.x, v.y);
        if (e && canShove(s, e)) { if (!used) trigger(c, 'backdraft'); used = true; shove(c, e, d); }
      }
    }
  } else if (a.type === 'wait') {
    if (has(s, 'held_breath')) p.flags.breath = 1;
    if (has(s, 'dripping_candle') && !s.floor.marks.some((m) => m.kind === 'shade' && same(m, p)) && !s.floor.lights.some((l) => l.kind === 'candle' && same(l, p))) { trigger(c, 'dripping_candle'); addLight(c, 'candle', p, 1, 3); }
  } else {
    const slot = p.tools[a.slot], info = slot && TOOLS[slot.id];
    if (!slot || !info) return refuse(s0, 'You carry nothing there.');
    if (slot.charges <= 0) return refuse(s0, `The ${info.name} is spent until the next floor.`);
    const target = a.target && at(a.target);
    if (info.targeting !== 'none' && !(target && targetsFor(c, slot.id).some((v) => same(v, target)))) return refuse(s0, 'That is not a place for it.');
    if (!usable(c, slot.id)) return refuse(s0, 'Your lantern is lighting no one.');
    slot.charges--;
    c.ev.push(target ? { type: 'tool', id: slot.id, from: at(p), target } : { type: 'tool', id: slot.id, from: at(p) });
    applyTool(c, slot.id, target, (to) => arrive(c, to));
  }

  checkGoal(c);
  if (s.phase !== 'play' || !spent) { redraw(s); return done(c, verb); }

  // Gutter before taking the snapshot, or a dark lantern could still light a monstrance.
  const snap = lightBits(s, echo, s.vigil >= 8 && c.stride !== undefined);
  c.bits = snap;
  const held: number[] = [], freed: number[] = [];
  for (const e of s.enemies) (isHeldIn(s, snap, e) ? held : freed).push(e.id);
  const heldSet = new Set(held);
  tellChanges(c, heldBefore, (id) => heldSet.has(id));
  stirWrath(c, heldSet);

  // Ids only ever grow and creatures are appended, so list order is id order.
  for (const e of [...s.enemies]) {
    if (e.hp > 0 && !heldSet.has(e.id) && s.phase === 'play') act(c, e);
  }
  checkGoal(c);
  if (!stopped(s)) tendShade(c, snap, verb === 'wait');
  if (!stopped(s)) endOfTurn(c, snap);
  if (s.tutorial && isDead(s)) {
    // A lesson can be failed but not lost: the floor starts again.
    c.ev = c.ev.filter((e) => e.type !== 'phase');
    s.stats.killedBy = null;
    enterFloor(c, s.floor.index, null);
    return { state: s, events: c.ev, ok: true, verb, snap, held, freed };
  }
  redraw(s);
  if (verb === 'shrine' && s.phase === 'play') {
    s.offers = s.floor.shrineStock.map((o) => ({ ...o }));
    setPhase(c, 'shrine');
  }
  const after = lightBits(s);
  tellChanges(c, new Map(s.enemies.map((e) => [e.id, heldSet.has(e.id)])), (id) => isHeldIn(s, after, s.enemies.find((e) => e.id === id)!));
  return { state: s, events: c.ev, ok: true, verb, snap, held, freed };
}

const stopped = (s: GameState): boolean => s.phase !== 'play';
const isDead = (s: GameState): boolean => s.phase === 'dead';

function tellChanges(c: Ctx, before: Map<number, boolean>, now: (id: number) => boolean): void {
  for (const e of c.s.enemies) {
    const was = before.get(e.id), is = now(e.id);
    if (was !== undefined && was !== is) c.ev.push({ type: is ? 'enemyFrozen' : 'enemyFreed', id: e.id });
  }
}

/** A saint left free while its twin is held grows wrathful; being held calms it. The last saint never calms. */
function stirWrath(c: Ctx, held: Set<number>): void {
  const saints = c.s.enemies.filter((e) => e.kind === 'saintA' || e.kind === 'saintB');
  for (const e of saints) {
    const twin = saints.find((o) => o !== e);
    if (!twin) { e.data.wrath = 3; continue; }
    if (held.has(e.id)) e.data.wrath = 0;
    else if (held.has(twin.id)) {
      e.data.wrath = Math.min(3, (e.data.wrath ?? 0) + 1);
      if (e.data.wrath === 2) c.ev.push({ type: 'enemySpecial', id: e.id, name: 'wrath', at: at(e) });
    }
  }
}

function endOfTurn(c: Ctx, snap: Uint8Array): void {
  const { s } = c, f = s.floor, p = s.player;
  for (const l of f.lights) if (l.ttl !== null && --l.ttl <= 0) c.ev.push({ type: 'lightExpired', at: at(l) });
  f.lights = f.lights.filter((l) => l.ttl === null || l.ttl > 0);
  for (const d of f.darks) d.ttl--;
  f.darks = f.darks.filter((d) => d.ttl > 0);
  for (const m of f.marks) if (m.ttl !== null) m.ttl--;
  f.marks = f.marks.filter((m) => m.ttl === null || m.ttl > 0);
  if (p.flags.mirror) p.flags.mirror--;

  if (p.shutterOpen && p.oil > 0 && !s.tutorial && !s.goal) {
    const useful = s.enemies.some((e) => snap[e.y * f.width + e.x]! & LANTERN);
    if (!has(s, 'blind_saint') && (!has(s, 'slow_burn') || useful) && !(p.lantern === 'votive' && f.turn % 2)) gainOil(c, f.omen === 'longwick' ? -2 : -1);
  }
  baskInFire(c, snap);
  // No light holds the last saint two turns running.
  const saints = s.enemies.filter((e) => e.kind === 'saintA' || e.kind === 'saintB');
  for (const e of s.enemies) if (e.data.loose === 1) e.data.loose = 0; else if (saints.length === 1 && e === saints[0] && isStoneIn(s, snap, e)) {
    e.data.loose = 1;
    c.ev.push({ type: 'enemySpecial', id: e.id, name: 'woken', at: at(e) });
  }
  f.turn++;
  s.stats.turns++;

  const sun = s.enemies.find((e) => e.kind === 'drownedSun');
  if (sun?.data.tideIn) {
    sun.data.tideIn--;
    if (sun.data.tideIn === 1) c.ev.push({ type: 'enemySpecial', id: sun.id, name: 'tideTurning', at: at(sun) });
    if (sun.data.tideIn === 0) { flipTide(c, sun); sun.data.tideIn = 3 * sun.hp > sun.maxHp ? 8 : 5; }
  }
  const quiet = f.boss && !s.enemies.some((e) => isBoss(e.kind));
  if (!s.tutorial && !s.goal && !quiet && !(has(s, 'quiet_shoes') && !flag(s, 'kindled') && f.turn <= 40)) {
    // A closed lantern calls them twice as fast.
    f.gatherIn -= p.shutterOpen || p.lantern === 'votive' ? 1 : 2;
    if (f.gatherIn <= 0) gather(c);
  }
}

/**
 * Fixed light never becomes a prison or a wall. Stone that stays in it for CRUMBLE turns wakes for good:
 * light never holds it again. And a fire whose light falls on a boss goes out, one each turn.
 */
function baskInFire(c: Ctx, snap: Uint8Array): void {
  const { s } = c, f = s.floor;
  if (s.tutorial || s.goal) return;
  for (const e of [...s.enemies]) {
    const here = snap[e.y * f.width + e.x]!;
    if (isBoss(e.kind)) {
      const fire = here & HEARTH && f.braziers.find((b) => b.lit && distSq(b, e) <= reachSq(K.BRAZIER_RADIUS + 1));
      if (!fire) continue;
      fire.lit = false;
      c.ev.push({ type: 'enemySpecial', id: e.id, name: 'gutter', at: at(e) }, { type: 'brazier', id: fire.id, lit: false, at: at(fire) });
    } else if (here & (HEARTH | GLOW) && isStoneIn(s, snap, e)) {
      e.data.bask = (e.data.bask ?? 0) + 1;
      if (e.data.bask < K.CRUMBLE) continue;
      e.data.loose = 2;
      c.ev.push({ type: 'enemySpecial', id: e.id, name: 'woken', at: at(e) });
    }
  }
}

/** The bell calls a creature, or two from vigil 7 on, except where a keeper stands. A late toll also wakes everything: light holds nothing for one turn. */
function gather(c: Ctx): void {
  const { s } = c, f = s.floor, count = ++f.gatherings;
  c.ev.push({ type: 'gathering' });
  c.bits = lightBits(s);
  if (f.boss || count >= K.GATHER_BITE) {
    for (const e of s.enemies) if (!e.data.loose) { e.data.loose = 1; c.ev.push({ type: 'enemySpecial', id: e.id, name: 'woken', at: at(e) }); }
  }
  for (let called = 0; called < (s.vigil >= 7 ? 2 : 1); called++) {
    const spots = f.boss ? [] : gatherSpots(s, c.bits).slice(0, 4);
    if (!spots.length || s.enemies.length >= K.GATHER_CROWD || s.enemies.filter((e) => e.data.called).length >= K.CALLED) break;
    const roll = hash(`${s.rng}/${count}`);
    s.rng = roll;
    const kind = count === 4 ? 'eclipse' : count > 5 && count % 3 === 0 ? (f.stratum === 'undersun' ? 'wraith' : 'lurcher') : count > 2 && count % 2 ? 'lurcher' : 'husk';
    const arrival = raise(c, called ? 'lurcher' : kind, spots[roll % spots.length]!);
    arrival.data.called = 1;
    if (called) arrival.data.loose = 2;
  }
  if (!f.boss && count >= K.GATHER_SPARK) spark(c);
  if (count >= K.GATHER_DOOM) hurtPlayer(c, 1, 'other', true);
  f.gatherIn = Math.max(K.GATHER_MIN, K.GATHER_NEXT - count);
}

/** The bell lights the cold brazier nearest to the player. It is no work of the player's, so no relic answers. */
function spark(c: Ctx): void {
  const { s } = c, f = s.floor, b = f.braziers.filter((o) => !o.lit).sort((a, o) => manhattan(a, s.player) - manhattan(o, s.player))[0];
  if (!b) return;
  b.lit = true;
  c.ev.push({ type: 'brazier', id: b.id, lit: true, at: at(b) });
  if (f.braziers.every((o) => o.lit)) openStairs(c);
}

function descend(c: Ctx, to: Vec): void {
  const { s } = c, p = s.player, from = at(p);
  p.x = to.x; p.y = to.y;
  c.ev.push({ type: 'playerMove', from, to: at(to) });
  if (s.goal) { finish(c); return; }
  if (s.tutorial) {
    if (s.floor.index >= TUTORIAL.length) setPhase(c, 'won'); else enterFloor(c, s.floor.index + 1, null);
    return;
  }
  if (s.vigil >= 6 && !s.floor.boss && s.floor.gatherings >= K.ALTAR_COLD) { goOn(c); return; }
  s.offers = boonOffers(s);
  setPhase(c, 'boon');
}

export function step(state: GameState, action: Action): StepResult {
  const { state: next, events, ok } = runTurn(state, action);
  return { state: next, events, ok };
}

export function legalActions(s: GameState): Action[] {
  if (s.phase === 'dead' || s.phase === 'won') return [];
  if (s.phase !== 'play') {
    const out: Action[] = s.offers.flatMap((o, index): Action[] => (o.cost <= s.player.ash && !useless(s, o) ? [{ type: 'choose', index }] : []));
    if (s.phase !== 'path') out.push({ type: 'choose', index: -1 });
    return out;
  }
  const c: Ctx = { s, ev: [], bits: lightBits(s) }, out: Action[] = [];
  for (const dir of DIRS) if (VERBS.has(intent(c, ahead(s.player, dir)))) out.push({ type: 'move', dir });
  for (const dir of DIRS) if (dir !== s.player.dir) out.push({ type: 'face', dir });
  if (!(s.player.shutterOpen && has(s, 'blind_saint'))) out.push({ type: 'shutter' });
  out.push({ type: 'wait' });
  s.player.tools.forEach((t, slot) => {
    if (t.charges <= 0 || !usable(c, t.id)) return;
    if (TOOLS[t.id]!.targeting === 'none') out.push({ type: 'tool', slot });
    else for (const target of targetsFor(c, t.id)) out.push({ type: 'tool', slot, target });
  });
  return out;
}

export function toolTargets(s: GameState, slot: number): Vec[] {
  const t = s.player.tools[slot];
  return t && t.charges > 0 ? targetsFor({ s, ev: [], bits: lightBits(s) }, t.id) : [];
}

export function threatenedTiles(s: GameState): Vec[] {
  const seen = new Set<number>(), out: Vec[] = [];
  for (const e of s.enemies) {
    if (!e.windup || e.kind === 'snuffer') continue;
    for (const v of e.windup.tiles) {
      const i = v.y * s.floor.width + v.x;
      if (!seen.has(i)) { seen.add(i); out.push(at(v)); }
    }
  }
  return out;
}

export function previewAction(s: GameState, a: Action): Preview {
  const t = runTurn(s, a);
  let damage = 0;
  const kills: number[] = [];
  for (const e of t.events) {
    if (e.type === 'playerHurt') damage += e.amount;
    if (e.type === 'enemyDeath') kills.push(e.id);
  }
  return { ok: t.ok, verb: t.verb, light: toLightMap(t.snap), damage, kills, frozen: t.held, freed: t.freed, threatened: threatenedTiles(t.state) };
}
