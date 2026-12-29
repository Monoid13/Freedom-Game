import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEEDS, deedFor, isDone, lockedIds, logTurn, newFloorLog, news, nextGoal, tally, topVigil, toTry, withTurn } from '../../src/app/deeds';
import { cleanSeed, dailyLantern, hash, randomSeed, score, shareText, utcDay } from '../../src/app/daily';
import { CURSED_HINT, HINTS, nextHint } from '../../src/app/hints';
import { isOver, join, pack, unpack } from '../../src/app/carry';
import { listenToPointer, type PointerHost } from '../../src/app/pointer';
import { bind, COMMAND_IDS, keyFor, keyIntent, PadReader, readKeys, swipe, type KeyChoice } from '../../src/app/input';
import { defaultProfile, defaultSettings, loadProfile, PROFILE_KEY, PROFILE_VERSION, readProfile, recordRun, saveProfile, solved, type Profile, type RunRecord } from '../../src/app/profile';
import { extend, frames, leadsTo, TRAIL_TURNS, type Trail } from '../../src/app/replay';
import { loadRun, RUN_KEY, RUN_RULES, RUN_VERSION, saveRun, validState, type Run } from '../../src/app/runsave';
import { back, canGo, go, open, top, type Screen, type Stack } from '../../src/app/screens';
import { due, FULL, Governor, interval, ladder } from '../../src/app/pace';
import { memoryStore, openStore } from '../../src/app/storage';
import { actionFor, aroundYou, meaning } from '../../src/app/point';
import { bellHurried, forecast, narrate, readEnemy, readTile, same, woundLine } from '../../src/app/telling';
import { Session } from '../../src/app/session';
import { interrupted, pathTiles, route, safeStep } from '../../src/app/walk';
import { ALTAR_COLD, creatureStates, ENEMIES, FLOOR_RULES, legalActions, MEND_HEARTS, newRun, newStation, OMENS, previewAction, RELICS, STATIONS, step, TOOLS, type Action, type EnemyKind, type GameEvent, type GameState } from '../../src/core/index';
import { floorRule } from '../../src/app/rule';
import { offerText } from '../../src/ui/views';
import { hasIcon } from '../../src/ui/icons';
import '../../src/ui/icons-things';
import { stationId, wayOut } from '../../src/app/stations';
import { explore } from '../../tools/solve';
import { playRun } from '../../tools/bots';
import oldSaves from './fixtures/old-saves.json';
import laterSaves from './fixtures/old-saves-2.json';
import thirdSaves from './fixtures/old-saves-3.json';
import { E, scene, S, wait, W } from './core-scene';
import { counsel, deathLine, INSCRIPTIONS, nextInscription, RULES } from '../../src/ui/story';

const start = (seed = 'test'): GameState => newRun({ seed, lantern: 'hooded' }).state;
const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  at: '2026-01-02T03:04:05.000Z', kind: 'normal', seed: 's', lantern: 'hooded', vigil: 0, won: false, left: false, ending: null,
  floor: 4, turns: 100, kills: 9, ash: 5, score: 500, killedBy: 'husk', ...over,
});
/** Play a run with a fixed, seedless policy so that many different states are covered. */
function* states(seed: string, turns: number): Generator<GameState> {
  let s = start(seed);
  for (let i = 0; i < turns; i++) {
    yield s;
    const acts = legalActions(s);
    if (!acts.length) return;
    s = step(s, acts[(i * 7 + s.stats.turns * 3) % acts.length]!).state;
  }
}

describe('screens', () => {
  test('overlays return to exactly where they came from', () => {
    const play: Stack = ['play'];
    const s = open(open(play, 'pause'), 'settings');
    expect(top(s)).toBe('settings');
    expect(back(back(s))).toEqual(play);
    expect(back(play)).toBe(play);
  });
  test('impossible transitions are errors, not surprises', () => {
    expect(() => go(['title'], 'pause')).toThrow();
    expect(() => open(['title'], 'play')).toThrow();
    expect(() => open(['play'], 'codex')).toThrow();
  });
  test('the title can be reached from every bottom screen', () => {
    for (const s of ['offer', 'lantern', 'play', 'boon', 'path', 'shrine', 'summary'] as Screen[]) expect(canGo([s], 'title')).toBe(true);
  });
});

describe('storage', () => {
  test('a full disk can still be read, and is durable again only when everything has been written', () => {
    const disk = new Map([['old', 'kept']]);
    let full = true;
    const store = openStore(() => ({ getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { if (full && v.length > 1 || full && k === 'vesperstone.probe') throw new Error('full'); disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } }) as unknown as Storage);
    expect(store.durable).toBe(false);
    expect(store.get('old')).toBe('kept');
    store.set('run', 'too long');
    store.set('small', '1');
    expect(store.durable, 'one of the two is not on the disk').toBe(false);
    expect(store.get('run')).toBe('too long');
    full = false;
    store.set('run', 'too long');
    expect(store.durable).toBe(true);
    expect(disk.get('run')).toBe('too long');
  });
  test('a browser without storage falls back to memory', () => {
    const s = openStore(() => { throw new Error('blocked'); });
    s.set('a', '1');
    expect(s.get('a')).toBe('1');
    expect(s.durable).toBe(false);
  });
  test('a full disk keeps the newest value for this session', () => {
    let full = false;
    const map = new Map<string, string>();
    const native = {
      getItem: (k: string) => map.get(k) ?? null, removeItem: (k: string) => void map.delete(k),
      setItem: (k: string, v: string) => { if (full) throw new Error('quota'); map.set(k, v); },
    } as unknown as Storage;
    const s = openStore(() => native);
    s.set('k', 'old');
    full = true;
    s.set('k', 'new');
    expect(s.get('k')).toBe('new');
    expect(s.durable).toBe(false);
  });
});

describe('profile', () => {
  test('survives a round trip', () => {
    const store = memoryStore();
    const p = recordRun({ ...defaultProfile(), tutorialDone: true }, record({ won: true, ending: 'dusk' }), null);
    saveProfile(store, p);
    expect(loadProfile(store)).toEqual({ profile: p, damaged: false });
  });
  test('board view defaults to 3D on old profiles and keeps an explicit choice of flat', () => {
    expect(readProfile({ version: PROFILE_VERSION, settings: { quality: 'low' } }).settings).toMatchObject({ quality: 'low', flat: false });
    expect(readProfile({ version: PROFILE_VERSION, settings: { flat: 'false' } }).settings.flat).toBe(false);
    const store = memoryStore();
    const p = defaultProfile();
    p.settings.flat = true;
    saveProfile(store, p);
    expect(loadProfile(store).profile.settings.flat).toBe(true);
  });
  test('nonsense is repaired field by field', () => {
    const p = readProfile({ version: 2, settings: { master: 99, textScale: 'big', pad: 'x' }, totals: { kills: -4, runs: 3 }, history: [null, { at: 'never' }], daily: { bad: {} }, feats: [1, 'pair', 'pair'] });
    expect(p.settings).toMatchObject({ master: 1, textScale: 1, pad: 'auto' });
    expect(p.totals).toMatchObject({ kills: 0, runs: 3 });
    expect(p.history).toEqual([]);
    expect(p.daily).toEqual({});
    expect(p.feats).toEqual(['pair']);
  });
  test('version 1 is migrated', () => {
    const p = readProfile({ version: 1, settings: { volume: 0.3 }, marks: ['pair'], totals: { kills: 7 } });
    expect(p.settings.master).toBe(0.3);
    expect(p.feats).toEqual(['pair']);
    expect(p.totals.kills).toBe(7);
    expect(p.version).toBe(PROFILE_VERSION);
  });
  test('unreadable text is set aside, not destroyed', () => {
    const store = memoryStore();
    store.set(PROFILE_KEY, '{oops');
    expect(loadProfile(store).damaged).toBe(true);
    expect(store.get(`${PROFILE_KEY}.unreadable`)).toBe('{oops');
    expect(loadProfile(store).damaged).toBe(false);
  });
  test('the daily keeps the best score and counts tries', () => {
    let p = recordRun(defaultProfile(), record({ kind: 'daily', score: 300 }), '2026-01-02');
    p = recordRun(p, record({ kind: 'daily', score: 100 }), '2026-01-02');
    expect(p.daily['2026-01-02']).toMatchObject({ score: 300, tries: 2 });
  });
  test('lessons leave no trace', () => {
    const p = defaultProfile();
    expect(recordRun(p, record({ kind: 'tutorial' }), null)).toBe(p);
  });
});

describe('run save', () => {
  const run = (state: GameState): Run => ({ version: RUN_VERSION, rules: RUN_RULES, vow: null, kind: 'normal', day: null, state, floorLog: { damage: 1, kills: 2, blade: 0, opened: true }, inscriptions: ['1:c1'], met: [], deepest: null, log: ['x'], trail: null });
  const probe = (s: GameState): void => void previewAction(s, { type: 'wait' });
  test('every state of a run is accepted and comes back identical', () => {
    for (const seed of Array.from({ length: 12 }, (_, i) => `s${i}`)) {
      for (const s of states(seed, 150)) {
        const store = memoryStore();
        saveRun(store, run(s));
        const got = loadRun(store, probe);
        expect(got.damaged).toBe(false);
        expect(got.run?.state).toEqual(s);
      }
    }
  });
  test('damaged saves are refused and set aside', () => {
    const good = start();
    const bad: unknown[] = [
      null, [], 5, {}, { ...good, phase: 'lunch' }, { ...good, player: { ...good.player, x: 400 } }, { ...good, floor: { ...good.floor, tiles: [] } },
      { ...good, enemies: [{ id: 1 }] }, { ...good, player: { ...good.player, tools: [{ id: 3 }] } }, { ...good, floor: { ...good.floor, darks: undefined } }, { ...good, shades: undefined }, { ...good, goal: undefined }, { ...good, station: 3 },
    ];
    for (const state of bad) {
      expect(validState(state)).toBe(false);
      const store = memoryStore();
      store.set(RUN_KEY, JSON.stringify({ version: RUN_VERSION, state }));
      expect(loadRun(store, probe)).toEqual({ run: null, damaged: true });
      expect(store.get(RUN_KEY)).toBeNull();
      expect(store.get(`${RUN_KEY}.unreadable`)).not.toBeNull();
    }
  });
  test('a state the simulation chokes on is refused', () => {
    const store = memoryStore();
    saveRun(store, run(start()));
    expect(loadRun(store, () => { throw new Error('no'); }).damaged).toBe(true);
  });
});

describe('deeds', () => {
  test('a new player starts with one lantern, some things locked, vigil 0', () => {
    const p = defaultProfile();
    expect(topVigil(p)).toBe(0);
    expect(lockedIds(p).length).toBeGreaterThan(5);
    for (const id of ['bullseye', 'votive', 'janus'] as const) expect(deedFor(id)?.how).toBeTruthy();
  });
  test('locked ids exist, and most of the pool is open from the start', () => {
    const locked = lockedIds(defaultProfile());
    for (const id of locked) expect(id in RELICS || id in TOOLS).toBe(true);
    expect(Object.keys(RELICS).filter((id) => !locked.includes(id)).length).toBeGreaterThanOrEqual(15);
    expect(Object.keys(TOOLS).filter((id) => !locked.includes(id)).length).toBeGreaterThanOrEqual(5);
  });
  test('two deaths in one turn, pits and braziers are counted', () => {
    const s = start();
    const at = { x: 1, y: 1 };
    const p = tally(defaultProfile(), s, [
      { type: 'enemyDeath', id: 1, kind: 'husk', at, cause: 'pit' }, { type: 'enemyDeath', id: 2, kind: 'moth', at, cause: 'collide' },
      { type: 'brazier', id: 1, lit: true, at }, { type: 'floorEnter', index: 3, stratum: 'cloister', boss: false },
    ], s, newFloorLog(s));
    expect(p.feats).toContain('pair');
    expect(p.totals).toMatchObject({ kills: 2, pitKills: 1, braziers: 1, deepest: 3 });
    expect(news(p).map((d) => d.id)).toEqual(['descent', 'pair']);
    expect(news({ ...p, told: ['descent', 'pair'] })).toEqual([]);
  });
  test('winning opens the next vigil', () => {
    expect(topVigil(recordRun(defaultProfile(), record({ won: true, vigil: 0 }), null))).toBe(1);
  });
  test('ids are unique', () => expect(new Set(DEEDS.map((d) => d.id)).size).toBe(DEEDS.length));
});

describe('daily and sharing', () => {
  test('the day is UTC and the lantern depends only on it', () => {
    expect(utcDay(new Date('2026-03-01T23:59:59-05:00'))).toBe('2026-03-02');
    expect(dailyLantern('2026-03-02')).toBe(dailyLantern('2026-03-02'));
    const days = Array.from({ length: 60 }, (_, i) => dailyLantern(new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)));
    expect(new Set(days).size).toBe(4);
  });
  test('seeds are tidy', () => {
    expect(cleanSeed('  My  Seed!! ')).toBe('my-seed');
    expect(cleanSeed('***')).toBe('');
    expect(cleanSeed(randomSeed(() => 0.5))).toBe(randomSeed(() => 0.5));
  });
  test('the shared text says what happened', () => {
    expect(shareText(record({ floor: 4 }), '2026-01-02', { lantern: 'Hooded', killer: 'the husk' })).toBe(
      'Vesperstone daily 2026-01-02\n[###x........] fell on floor 4 to the husk\nHooded lantern, vigil 0, 100 turns, 9 kills, score 500');
  });
  test('score rewards depth and vigil', () => {
    const s = start();
    expect(score({ ...s, floor: { ...s.floor, index: 5 } })).toBeGreaterThan(score(s));
    expect(score({ ...s, vigil: 4 })).toBeGreaterThan(score(s));
  });
});

describe('input', () => {
  const key = (code: string, shiftKey = false, ctrlKey = false) => keyIntent({ code, shiftKey, ctrlKey, metaKey: false, altKey: false });
  test('keys', () => {
    expect(key('KeyW')).toEqual({ type: 'dir', dir: 0, turn: false });
    expect(key('ArrowLeft', true)).toEqual({ type: 'dir', dir: 3, turn: true });
    expect(key('KeyF', false, true)).toBeNull();
    expect(key('KeyQ')).toBeNull();
  });
  test('swipes', () => {
    expect(swipe(40, 8)).toBe(1);
    expect(swipe(-3, -60)).toBe(0);
    expect(swipe(10, 10)).toBeNull();
  });
  test('a held pad button fires once, a held direction repeats', () => {
    const pad = new PadReader();
    const frame = (pressed: number[]) => ({ axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) });
    expect(pad.read(frame([2]), 0)).toEqual([{ type: 'shutter' }]);
    expect(pad.read(frame([2]), 16)).toEqual([]);
    expect(pad.read(frame([]), 32)).toEqual([]);
    expect(pad.read(frame([15]), 100)).toEqual([{ type: 'dir', dir: 1, turn: false }]);
    for (let t = 116; t < 420; t += 16) expect(pad.read(frame([15]), t)).toEqual([]);
    expect(pad.read(frame([15, 4]), 420)).toEqual([{ type: 'dir', dir: 1, turn: true }]);
    for (let t = 436; t < 590; t += 16) expect(pad.read(frame([15]), t)).toEqual([]);
    expect(pad.read(frame([15]), 590)).toEqual([{ type: 'dir', dir: 1, turn: false }]);
  });
  test('a gamepad tapped once during a hitch is one step, not two', () => {
    const pad = new PadReader();
    const frame = (...pressed: number[]) => ({ axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) });
    expect(pad.read(frame(15), 1000)).toHaveLength(1);
    expect(pad.read(frame(15), 1900)).toEqual([]);
    expect(pad.read(frame(), 1916)).toEqual([]);
    expect(pad.read(frame(15), 1932)).toHaveLength(1);
  });
});

describe('telling', () => {
  /** Thousands of small comparisons: a plain one costs nothing, and what is wrong is told at the end all the same. */
  const claims = (): { claim: (ok: boolean, what: () => string) => void; faults: string[] } => {
    const faults: string[] = [];
    return { faults, claim: (ok, what) => { if (!ok && faults.length < 10) faults.push(what()); } };
  };
  test.each([0, 10, 20, 30])('the forecast is what then happens, in every state of ten runs from f%i', (first) => {
    let hurt = 0;
    let checked = 0;
    const { claim, faults } = claims();
    for (const seed of Array.from({ length: 10 }, (_, i) => `f${first + i}`)) {
      for (const s of states(seed, 200)) {
        if (s.phase !== 'play') continue;
        for (const a of legalActions(s).slice(0, 6)) {
          const f = forecast(s, a);
          const after = step(s, a);
          const where = (what: string) => () => `${seed}, turn ${s.stats.turns}, ${JSON.stringify(a)}: ${what}`;
          claim(f.ok && !!f.title, where('has a title'));
          claim(f.fatal === (after.state.phase === 'dead'), where('says when it is the end'));
          const lost = after.events.reduce((n, e) => n + (e.type === 'playerHurt' ? e.amount : 0), 0);
          claim(f.phrases.some((p) => /You lose|You die/.test(p.text)) === lost > 0, where('says when it hurts'));
          checked++;
          if (lost) hurt++;
          narrate(s, after.events, after.state);
        }
        for (const e of s.enemies) claim(/^If you wait: .+\.$/.test(readEnemy(s, e).next), () => `${seed}: ${e.kind} has no next move`);
      }
    }
    expect(faults).toEqual([]);
    expect(hurt).toBeGreaterThan(13);
    expect(checked).toBeGreaterThan(400);
  });
  // These descents are short: each was chosen because everything that can be pointed at comes up in it.
  test.each(['p2', 'p4', 'p6', 'p11', 'p14', 'p15', 'p19', 'p20', 'p21', 'p23'])('pointing at any tile names what a click there really does, in run %s', (seed) => {
    const kinds = new Set<string>();
    const { claim, faults } = claims();
    for (const s of states(seed, 120)) {
      if (s.phase !== 'play') continue;
      const legal = new Map<string, boolean>();
      for (let y = 0; y < s.floor.height; y++) {
        for (let x = 0; x < s.floor.width; x++) {
          const v = { x, y };
          for (const turning of [false, true]) {
            const m = meaning(s, v, turning);
            const a = actionFor(s, v, turning);
            const { title } = m.say;
            const where = (what: string) => () => `${seed}, turn ${s.stats.turns}, ${x},${y}, "${title}": ${what}`;
            claim(!/^If you wait/.test(title), where('is about the tile'));
            if (!a) { claim(/^(Nothing to do here|You already face that way)$/.test(title) && !!m.hint, where('says why nothing happens')); kinds.add('nothing'); continue; }
            if (a.type !== 'walk') {
              const key = JSON.stringify(a);
              if (!legal.has(key)) legal.set(key, step(s, a).ok);
              const real = forecast(s, a);
              claim(legal.get(key)! && title === real.title, where(`does "${real.title}"`));
              kinds.add(title.split(' ')[0]!);
              continue;
            }
            const { plan } = a;
            if (!plan.safe) { claim(/^No safe way/.test(title), where('is not safe')); kinds.add('unsafe'); continue; }
            claim(new RegExp(`^Walk .+: ${plan.turns} turns?$`).test(title) && plan.turns > 0, where(`takes ${plan.turns}`));
            kinds.add(plan.ends);
          }
        }
      }
    }
    expect(faults).toEqual([]);
    for (const k of ['nothing', 'Wait', 'Step', 'Turn', 'Shove', 'on', 'light', 'beside', 'unsafe']) expect([...kinds], seed).toContain(k);
  });
  test('the bell is shown to count two a turn exactly when it does', () => {
    for (const lantern of ['hooded', 'votive'] as const) {
      let s = newRun({ seed: 'bell', lantern }).state;
      s = step(s, { type: 'wait' }).state;
      for (const a of [{ type: 'wait' }, { type: 'shutter' }, { type: 'wait' }, { type: 'shutter' }] as const) {
        const after = step(s, a).state;
        expect(s.floor.gatherIn - after.floor.gatherIn).toBe(bellHurried(after) ? 2 : 1);
        s = after;
      }
    }
  });
  test('every tile can be read', () => {
    const s = start();
    for (let y = 0; y < s.floor.height; y++) for (let x = 0; x < s.floor.width; x++) expect(readTile(s, { x, y }).name).toBeTruthy();
  });
});

describe('walking', () => {
  test('a route is contiguous, stays on open floor and ends at the goal', () => {
    for (const seed of ['r1', 'r2', 'r3']) {
      const s = start(seed);
      for (const goal of s.floor.braziers) {
        const dirs = route(s, goal);
        if (!dirs) continue;
        const tiles = pathTiles(s.player, dirs);
        expect(same(tiles[tiles.length - 1]!, goal)).toBe(true);
        for (const t of tiles.slice(0, -1)) expect(s.floor.tiles[t.y * s.floor.width + t.x]).toBe('floor');
      }
    }
  });
  test('walls and the outside have no route', () => {
    const s = start();
    expect(route(s, { x: 0, y: 0 })).toBeNull();
    expect(route(s, { x: -1, y: 3 })).toBeNull();
    expect(route(s, s.player)).toEqual([]);
  });
  test('a safe step never costs a heart and harm always interrupts', () => {
    for (const s of states('walk', 250)) {
      if (s.phase !== 'play') continue;
      for (const dir of [0, 1, 2, 3] as const) {
        const r = step(s, { type: 'move', dir });
        if (safeStep(s, dir)) expect(r.events.some((e) => e.type === 'playerHurt')).toBe(false);
        if (r.events.some((e) => e.type === 'playerHurt' || e.type === 'enemyWindup')) expect(interrupted(s, r.events, r.state)).toBeTruthy();
      }
    }
  });
});

describe('a way out for beginners', () => {
  test('an attack that the light holds back: the tip names the steps that leave it, and they do', () => {
    let s = scene(`
      ########
      #......#
      #.h@...#
      #......#
      ########`, { dir: E });
    for (const a of [wait, { type: 'face', dir: W }] as const) s = step(s, a).state;
    const named = /Clear of the attack if you step ([^.]+)\./.exec(aroundYou(s, true)!)?.[1]?.split(/, | or /);
    expect(named).toEqual(['north', 'east', 'south'].filter((d) => named?.includes(d)));
    for (const d of named!) {
      const next = step(s, { type: 'move', dir: ['north', 'east', 'south', 'west'].indexOf(d) as 0 }).state;
      expect(next.player.hp).toBe(s.player.hp);
      expect(step(next, wait).events.some((e) => e.type === 'playerHurt'), d).toBe(false);
    }
    expect(aroundYou(s), 'whoever knows the game is not told').not.toMatch(/Clear of/);
  });
  test('when staying hurts, the guided tip names only what does not, or says that nothing helps', () => {
    let named = 0;
    for (const seed of ['new3', 'new7', 'new1']) playRun('naive', 'hooded', seed, 0, { depth: 1, width: 1 }, (s) => {
      // What the Gathering takes cannot be dodged, and has a sentence of its own.
      const dealt = (a: Action): boolean => step(s, a).events.some((e) => e.type === 'playerHurt' && e.by !== 'other');
      if (s.phase !== 'play' || !dealt(wait)) return;
      const free = legalActions(s).filter((a) => a.type !== 'tool' && a.type !== 'wait' && !dealt(a));
      const tip = aroundYou(s, true)!;
      if (!free.length) { expect(tip).toMatch(/hurts/); return; }
      const titles = free.map((a) => { const t = forecast(s, a).title.toLowerCase(); return a.type === 'move' && !/north|east|south|west/.test(t) ? `${t} to the ${['north', 'east', 'south', 'west'][a.dir]}` : t; });
      const said = /^(?:At the next bell[^.]*\. (?:Go down\. )?|The Gathering takes [^.]*\. )?(?:Not hurt|No other wound) if you (.*)\.$/.exec(tip)?.[1]?.toLowerCase();
      expect(said, tip).toBeTruthy();
      expect(titles.some((t) => said === t || (said!.startsWith(`${t} or `) && titles.includes(said!.slice(t.length + 4)))), `${said} of ${titles}`).toBe(true);
      named++;
    });
    expect(named).toBeGreaterThan(5);
  });
  test('an attack that the light holds back is not announced as a new one, and turning away is warned of', () => {
    let s = scene(`
      ########
      #......#
      #.h@...#
      #......#
      ########`, { dir: E });
    s = step(s, wait).state;
    expect(s.enemies[0]!.windup, 'raised in the dark').toBeTruthy();
    s = step(s, { type: 'face', dir: W }).state;
    const f = forecast(s, wait);
    expect(f.preview.damage).toBe(0);
    expect(f.phrases.map((p) => p.text).join(' ')).toMatch(/held only by the light/);
    expect(f.phrases.map((p) => p.text).join(' ')).not.toMatch(/Then an attack is raised/);
    expect(aroundYou(s)).toMatch(/Turning (away|.*east.*) or closing the shutter hurts\./);
    expect(step(s, { type: 'face', dir: S }).events.some((e) => e.type === 'playerHurt')).toBe(true);
  });
  {
    const hurts = (r: { events: GameEvent[] }) => r.events.some((e) => e.type === 'playerHurt');
    /** Nothing but tools could still help. */
    const shut = (s: GameState) => s.phase === 'play' && legalActions(s).filter((a) => a.type !== 'tool').every((a) => hurts(step(s, a)));
    let named = 0;
    let marked = 0;
    // One descent to a test: each asks for every way out of every turn.
    test.each(['early5', 'early6', 'early10', 'early12', 'early14', 'new3'])('a corner is told a turn before it closes, and only then, in run %s', (seed) => { playRun('naive', 'hooded', seed, 0, { depth: 1, width: 1 }, (s) => {
      if (s.phase !== 'play' || s.floor.index > 4 || s.floor.gatherings > 3) return;
      const tip = aroundYou(s, true) ?? '';
      const still = step(s, wait);
      expect(/You will be cornered/.test(tip) && !shut(still.state), `${seed} ${s.stats.turns}: ${tip}`).toBe(false);
      const ways = /cornered unless you ([^.]*)\./.exec(tip)?.[1];
      if (ways) {
        named++;
        const good = legalActions(s).filter((a) => a.type !== 'tool' && a.type !== 'wait' && !hurts(step(s, a)) && !shut(step(s, a).state)).map((a) => forecast(s, a).title.toLowerCase());
        for (const w of ways.toLowerCase().split(' or ')) expect(good.some((t) => w.startsWith(t)), `${w} of ${good}`).toBe(true);
      }
      for (const d of /Going ([^.]*) corners you/.exec(tip)?.[1]?.split(/, | or /) ?? []) {
        marked++;
        const r = step(s, { type: 'move', dir: ['north', 'east', 'south', 'west'].indexOf(d) as 0 });
        expect(!hurts(r) && shut(r.state), `${seed} ${s.stats.turns}: ${tip}`).toBe(true);
      }
    }); });
    test('those runs had corners to tell of', () => {
      expect(named).toBeGreaterThan(2);
      expect(marked).toBeGreaterThan(2);
    });
  }
  /** The toll from which each also takes a heart (GATHER_DOOM). The next lines fail if it changes. */
  const DOOM = 20;
  test('the share the Gathering takes is told before it is due, and named when it is', () => {
    const s = scene(`
      ######
      #....#
      #.@..#
      ######`, { dir: E });
    const late = (gatherIn: number): GameState => ({ ...s, floor: { ...s.floor, gatherings: DOOM - 1, gatherIn } });
    expect(aroundYou(late(5))).toMatch(/The next bell takes a heart/);
    expect(aroundYou(late(1))).toBe('The Gathering takes a heart now.');
    const open = (gatherIn: number): GameState => ({ ...late(gatherIn), floor: { ...late(gatherIn).floor, stairsOpen: true } });
    expect(aroundYou(open(1)), 'the stair is named only when it can be taken').toMatch(/takes a heart now, unless you take the stair/);
    expect(aroundYou(open(5))).toMatch(/takes a heart\. Go down\./);
    expect(forecast(late(1), wait).phrases[0]!.text).toBe('You lose 1 heart to the Gathering.');
    expect(step(late(1), wait).events.some((e) => e.type === 'playerHurt' && e.by === 'other')).toBe(true);
    expect(aroundYou({ ...s, floor: { ...s.floor, gatherIn: 5 } })).toBeNull();
  });
  test('a wound names who dealt it', () => {
    expect(woundLine([{ type: 'playerHurt', amount: 1, hp: 3, by: 'husk' }, { type: 'playerHurt', amount: 1, hp: 2, by: 'cantor' }])).toBe('The husk and the cantor hurt you.');
    expect(woundLine([])).toBeNull();
  });
});

describe('hints', () => {
  test('every creature whose rule cannot be seen is introduced once, and every hint has a drawing', () => {
    const s = start('hints');
    const given: string[] = ['goal', 'stone'];
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const met: GameState = { ...s, floor: { ...s.floor, tiles: s.floor.tiles.map((t) => (t === 'pit' || t === 'shrine' ? 'floor' : t)) }, enemies: [{ ...s.enemies[0]!, kind }] };
      const h = nextHint(met, given);
      if (kind === 'husk' || kind === 'lurcher' || kind === 'saintB') { expect(h, kind).toBeNull(); continue; }
      expect(h, kind).not.toBeNull();
      given.push(h!.id);
      expect(nextHint(met, given), kind).toBeNull();
    }
    for (const h of HINTS) expect(hasIcon(h.icon), h.icon).toBe(true);
  });
  test('the most pressing hint comes first', () => {
    const s = start('hints');
    const late: GameState = { ...s, player: { ...s.player, oil: 9 }, floor: { ...s.floor, gatherIn: 5 }, enemies: [{ ...s.enemies[0]!, kind: 'moth' }] };
    expect(nextHint(late, [])?.id).toBe('gathering');
    expect(nextHint(late, ['gathering'])?.id).toBe('oil');
    expect(nextHint(late, ['gathering', 'oil'])?.id).toBe('moth');
  });
  test('whoever skipped the lessons is told what the floor wants', () => {
    expect(nextHint(start(), [])?.id).toBe('goal');
    const met = scene(`
      #######
      #@.h..#
      #######`, { dir: E });
    expect(nextHint(met, ['goal'])?.id, 'the one rule, once there is something in the light').toBe('stone');
    expect(nextHint(met, ['goal'], true), 'the lessons have taught it').toBeNull();
    expect(nextHint({ ...met, player: { ...met.player, dir: W } }, ['goal'])).toBeNull();
  });
  test('lessons and stations are left alone', () => {
    expect(nextHint(newRun({ seed: 'x', lantern: 'hooded', tutorial: true }).state, [])).toBeNull();
    expect(nextHint(newStation(2).state, [])).toBeNull();
  });
});

describe('keys', () => {
  test('swapping keeps every command on exactly one key', () => {
    let keys: KeyChoice = {};
    keys = bind(keys, 'shutter', { code: 'Space', label: 'Space' });
    keys = bind(keys, 'undo', { code: 'KeyW', label: 'W' });
    expect(keyIntent({ code: 'Space', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }, keys)).toEqual({ type: 'shutter' });
    expect(new Set(COMMAND_IDS.map((id) => keyFor(keys, id).code)).size).toBe(COMMAND_IDS.length);
    expect(readKeys(JSON.parse(JSON.stringify(keys)))).toEqual(keys);
  });
  test('a stored choice that would lose a command is refused', () => {
    expect(readKeys({ shutter: { code: 'Space', label: 'Space' } })).toEqual({});
    expect(readKeys({ shutter: { code: 'Escape', label: 'Esc' } })).toEqual({});
    expect(readKeys('no')).toEqual({});
  });
});

describe('content', () => {
  test('everything has its own drawing', () => {
    for (const id of [...Object.keys(RELICS), ...Object.keys(TOOLS), ...Object.keys(OMENS), ...Object.keys(ENEMIES)]) expect(hasIcon(id), id).toBe(true);
  });
  test('every killer has a line, and the unknown one too', () => {
    for (const k of [...(Object.keys(ENEMIES) as EnemyKind[]), 'pit', null]) for (let i = 0; i < 3; i++) expect(deathLine(k, i)).toBeTruthy();
  });
  test('a first descent finds how a shade is taken before the first keeper, and whom to bring before the second; three descents read nearly everything', () => {
    const read: string[] = [];
    for (let run = 0; run < 3; run++) {
      const shown: string[] = [];
      for (let f = 1; f <= 11; f++) {
        const i = nextInscription(f <= 4 ? 'cloister' : f <= 8 ? 'cistern' : 'undersun', f, shown, read, run * 31 + f * 13)!;
        // Nothing comes a second time while there is something new to read there.
        if (read.includes(i.id)) expect(INSCRIPTIONS.filter((x) => x.stratum === i.stratum && f >= (x.from ?? 0) && !read.includes(x.id))).toEqual([]);
        shown.push(i.id);
        read.push(i.id);
      }
      if (!run) { expect(shown.slice(1, 3)).toEqual(['s0', 'c0']); expect(shown[5]).toBe('s7'); expect(shown[10]).toBe('u5'); }
    }
    expect(new Set(read).size).toBe(INSCRIPTIONS.length);
  });
  test('whoever can kill has something to be done about it', () => {
    for (const k of ['husk', 'lurcher', 'moth', 'cantor', 'brute', 'eclipse', 'wraith', 'monstrance', 'echo', 'sexton', 'saintA', 'saintB', 'drownedSun', 'other', null]) expect(counsel(k)!.split(' ').length, String(k)).toBeLessThanOrEqual(24);
  });
  test('the chain is always found on floor 11, and nothing repeats within a run', () => {
    const shown: string[] = [];
    for (let f = 1; f <= 11; f++) {
      const st = f <= 4 ? 'cloister' : f <= 8 ? 'cistern' : 'undersun';
      const i = nextInscription(st, f, shown, INSCRIPTIONS.map((x) => x.id), f * 13)!;
      expect(shown).not.toContain(i.id);
      shown.push(i.id);
    }
    expect(shown[2]).toBe('c0');
    expect(shown[10]).toBe('u5');
  });
});

describe('deeds that ask for another way to play', () => {
  const at = { x: 1, y: 1 };
  const floor3 = (over: Partial<GameState['player']> = {}): GameState => { const s = start(); return { ...s, player: { ...s.player, ...over }, floor: { ...s.floor, index: 3 } }; };
  /** Play these turns on floor 3, then leave it. */
  const finish = (turns: GameEvent[][], shut = false, s = floor3({ shutterOpen: !shut })): string[] => {
    let log = newFloorLog(s);
    let p = defaultProfile();
    for (const events of turns) { log = logTurn(log, events, s); p = tally(p, s, events, s, log); }
    const out = { ...s, phase: 'boon' as const };
    const last: GameEvent[] = [{ type: 'phase', phase: 'boon' }];
    return tally(p, s, last, out, logTurn(log, last, out)).feats;
  };
  const dies = (cause: 'strike' | 'pit' | 'other', id = 1): GameEvent => ({ type: 'enemyDeath', id, kind: 'husk', at, cause });
  test('nothing killed, nothing lost', () => { expect(finish([[], []])).toEqual(['untouched', 'softly']); });
  test('three falls and no blade, or one stroke of it', () => {
    expect(finish([[dies('pit')], [dies('pit')], [dies('pit')]])).toContain('clean');
    expect(finish([[dies('pit')], [dies('pit')], [dies('pit')], [dies('strike')]])).not.toContain('clean');
    expect(finish([[dies('pit')], [dies('pit')]])).not.toContain('clean');
  });
  test('a shutter closed from the first turn to the last', () => {
    expect(finish([[]], true)).toContain('shut');
    const s = floor3({ shutterOpen: false });
    const opened = logTurn(newFloorLog(s), [], { ...s, player: { ...s.player, shutterOpen: true } });
    expect(tally(defaultProfile(), s, [], { ...s, phase: 'boon' }, logTurn(opened, [], s)).feats).not.toContain('shut');
  });
  test('a blow meant for the player', () => {
    const swing: GameEvent = { type: 'enemyStrike', id: 2, tiles: [at], hit: false };
    expect(finish([[swing, dies('other')]])).toContain('quarrel');
    expect(finish([[dies('other')]])).not.toContain('quarrel');
    expect(finish([[{ ...swing, id: 1 }, dies('other')]])).not.toContain('quarrel');
  });
  test('empty hands at floor 5', () => {
    const enter: GameEvent[] = [{ type: 'floorEnter', index: 5, stratum: 'cistern', boss: false }];
    const s = start();
    expect(tally(defaultProfile(), s, enter, s, newFloorLog(s)).feats).toContain('empty');
    const kit = { ...s, player: { ...s.player, relics: ['pike'] } };
    expect(tally(defaultProfile(), kit, enter, kit, newFloorLog(kit)).feats).not.toContain('empty');
  });
  test('there is always something to try, until there is nothing left', () => {
    const p = defaultProfile();
    expect(toTry(p, 0)).toBeTruthy();
    expect(toTry({ ...p, totals: { ...p.totals, braziers: 24 } }, 0)!.id).toBe('lamplighter');
    const all = { ...p, feats: ['pair', 'untouched', 'dawn', 'quarrel', 'softly', 'clean', 'shut', 'empty'], totals: { ...p.totals, deepest: 12, braziers: 99, pitKills: 9 }, killsByKind: { sexton: 1 }, vigilWon: 8,
      winsByLantern: { hooded: 1, bullseye: 1, votive: 1, janus: 1 }, stations: Object.fromEntries(STATIONS.map((_, i) => [stationId(i), 9])) };
    expect(DEEDS.filter((d) => !isDone(d, all)).map((d) => d.id)).toEqual(['dusk']);
    expect(toTry(all, 0)).toBeNull();
  });
  test('after an ending every kind of goal comes round, and there is one even when all is done', () => {
    const base = defaultProfile();
    expect(nextGoal(base)).toBe(toTry(base, 0)!.how);
    const won = (runs: number): Profile => ({ ...base, vigilWon: 0, winsByLantern: { hooded: 1 }, feats: ['dawn'], totals: { ...base.totals, runs, wins: 1, deepest: 12 } });
    const goals = new Set(Array.from({ length: 5 }, (_, i) => nextGoal(won(i))));
    expect(goals.size).toBe(5);
    for (const what of [/other ending/, /^Vigil 1, /, /Bullseye/, /^Station 1, /]) expect([...goals].some((g) => what.test(g)), String(what)).toBe(true);
    const all: Profile = { ...base, vigilWon: 8, feats: ['pair', 'untouched', 'dawn', 'dusk', 'quarrel', 'softly', 'clean', 'shut', 'empty'], totals: { ...base.totals, deepest: 12, braziers: 99, pitKills: 9 }, killsByKind: { sexton: 1 },
      winsByLantern: { hooded: 1, bullseye: 1, votive: 1, janus: 1 }, stations: Object.fromEntries(STATIONS.map((_, i) => [stationId(i), 9])) };
    expect(nextGoal(all)).toMatch(/Today/);
  });
  test('vigils are kept for each lantern, and read off the ledger of an older profile', () => {
    const p = recordRun(recordRun(defaultProfile(), record({ won: true, vigil: 2 }), null), record({ won: true, vigil: 1 }), null);
    expect(p.vigilByLantern).toEqual({ hooded: 2 });
    const { vigilByLantern: _gone, ...older } = p;
    expect(readProfile(older).vigilByLantern).toEqual({ hooded: 2 });
  });
});

describe('the words of the rules', () => {
  const texts = [...RULES.map(([, t]) => t), ...HINTS.map((h) => h.text), CURSED_HINT.text];
  test('no rule needs more than 25 words', () => { expect(texts.filter((t) => t.split(/\s+/).length > 25)).toEqual([]); });
  test('one thing has one name', () => {
    const said = [...texts, ...DEEDS.flatMap((d) => [d.how, d.gives])];
    // Voices on the walls may say what they like. Rules may not.
    expect(said.filter((t) => /\b(frozen|petrified|wind-up|boss|runs?|wins?|lamp|freed)\b/.test(t))).toEqual([]);
  });
});

describe('stations', () => {
  const start = newStation(0).state;
  const { solution } = explore(start, undefined, 400_000, true);
  test('help goes on from the way that works', () => {
    const past: GameState[] = [];
    let s = start;
    for (const a of solution) {
      expect(wayOut(0, past, s, solution)).toEqual({ back: 0, action: a });
      past.push(s);
      s = step(s, a).state;
    }
    expect(s.phase).toBe('won');
  });
  test('help takes back exactly what led away from it', () => {
    const one = step(start, solution[0]!).state;
    const off = step(one, { type: 'shutter' }).state;
    const further = step(off, { type: 'wait' }).state;
    expect(wayOut(0, [start, one, off], further, solution)).toEqual({ back: 2, action: solution[1] });
    expect(wayOut(0, [], further, solution)).toBeNull();
    expect(wayOut(0, [], start, [])).toBeNull();
  });
  test('what was found alone is worth more than what was shown', () => {
    const shown = solved(defaultProfile(), 'rest', 7, true);
    expect([shown.stations, shown.helped]).toEqual([{ rest: 7 }, ['rest']]);
    const alone = solved(shown, 'rest', 12);
    expect([alone.stations, alone.helped]).toEqual([{ rest: 12 }, []]);
    expect(solved(alone, 'rest', 7, true)).toBe(alone);
    expect(solved(alone, 'rest', 9).stations).toEqual({ rest: 9 });
    expect(solved(alone, 'rest', 20).stations).toEqual({ rest: 12 });
  });
  test('records of an older profile move from places to names', () => {
    const p = readProfile({ ...defaultProfile(), version: 2, stations: { 0: 3, 5: 8, 23: 30, 99: 1 } });
    expect(p.stations).toEqual({ 'the-long-slide': 3, 'rest': 8, 'the-last-lamp': 30 });
    expect(readProfile(p)).toEqual(p);
    expect(new Set(STATIONS.map((_, i) => stationId(i))).size).toBe(STATIONS.length);
  });
});

describe('looking back', () => {
  test('a trail replays the last turns exactly, survives the save, and stays short', () => {
    let deaths = 0;
    for (const seed of Array.from({ length: 30 }, (_, i) => `end${i}`)) {
      let trail: Trail | null = null;
      const passed: GameState[] = [];
      let s = start(seed);
      for (let i = 0; i < 400 && s.phase !== 'dead'; i++) {
        const acts = legalActions(s);
        const a = acts[(i * 7 + s.stats.turns * 3) % acts.length]!;
        const next = step(s, a).state;
        trail = extend(trail, s, a, next);
        s = next;
        passed.push(s);
      }
      expect(trail!.actions.length).toBeLessThanOrEqual(TRAIL_TURNS);
      expect(leadsTo(trail!, s)).toBe(true);
      const seen = frames(trail!);
      expect(seen.map((f) => f.state).slice(1)).toEqual(passed.slice(passed.length - trail!.actions.length));
      expect(seen.at(-1)).toMatchObject({ said: null });
      const store = memoryStore();
      saveRun(store, { version: RUN_VERSION, rules: RUN_RULES, vow: null, kind: 'normal', day: null, state: s, floorLog: newFloorLog(s), inscriptions: [], met: [], deepest: null, log: [], trail });
      expect(loadRun(store, () => undefined).run?.trail).toEqual(trail);
      // A trail that leads elsewhere is dropped, the descent is kept.
      saveRun(store, { version: RUN_VERSION, rules: RUN_RULES, vow: null, kind: 'normal', day: null, state: { ...s, player: { ...s.player, ash: 77 } }, floorLog: newFloorLog(s), inscriptions: [], met: [], deepest: null, log: [], trail });
      expect(loadRun(store, () => undefined).run).toMatchObject({ trail: null });
      if (s.phase === 'dead') { deaths++; expect(seen.at(-2)!.said!.fatal).toBe(true); }
    }
    expect(deaths).toBeGreaterThan(5);
  });
});

describe('progress carried as a text', () => {
  const probe = (s: GameState): void => void previewAction(s, { type: 'wait' });
  const busy = (n: number): Profile => {
    let p: Profile = { ...defaultProfile(), stations: { rest: 5 + n, 'the-cell': 9 - n }, helped: n % 2 ? ['rest'] : [], feats: [`f${n}`, 'pair'], seenEnemies: ['husk', `k${n}`], daily: {}, tutorialDone: n > 1, settings: { ...defaultSettings(), music: n / 10 } };
    for (let i = 0; i < 3 + n; i++) p = recordRun(p, record({ at: `2026-0${n + 1}-0${i + 1}T00:00:00.000Z`, seed: `s${n}${i}`, floor: 3 + ((i * n) % 9), won: i === 2, ending: i === 2 ? 'dawn' : null, vigil: n, kind: i ? 'normal' : 'daily', score: 100 * n + i }), '2026-01-02');
    return p;
  };
  const run = (s: GameState): Run => ({ version: RUN_VERSION, rules: RUN_RULES, vow: null, kind: 'normal', day: null, state: s, floorLog: newFloorLog(s), inscriptions: [], met: [], deepest: 2, log: ['The brazier\u2019s light.'], trail: null });
  test('comes back exactly as it went, also with line breaks in it, and with the descent', () => {
    for (const n of [0, 1, 2, 3]) {
      const text = pack(busy(n), run(start()));
      expect(unpack(text.replace(/(.{70})/g, '$1\n '), probe)).toEqual({ profile: busy(n), run: run(start()) });
    }
  });
  const reseal = (value: unknown): string => {
    const body = btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `VESPERSTONE-1.${body}.${hash(body).toString(16).padStart(8, '0')}`;
  };
  test('a text from before the choice of board view still carries the whole ledger', () => {
    const profile = readProfile(busy(2));
    const { flat: _flat, ...settings } = profile.settings;
    expect(unpack(reseal({ profile: { ...profile, settings }, run: null }), probe)).toEqual({ profile, run: null });
    expect(unpack(reseal({ profile: { ...profile, settings: { ...settings, flat: 'false' } }, run: null }), probe)).toMatch(/damaged/);
  });
  test('whatever is not whole and unchanged is refused, and the reason is said', () => {
    const text = pack(busy(2), null);
    for (let i = 15; i < text.length; i += 97) expect(typeof unpack(text.slice(0, i) + (text[i] === 'A' ? 'B' : 'A') + text.slice(i + 1), probe), `letter ${i}`).toBe('string');
    for (const [bad, why] of [
      ['', /no text/], ['hello', /not a Vesperstone text/], [text.slice(0, 200), /not whole/], [text.replace('VESPERSTONE-1', 'VESPERSTONE-2'), /newer version/], ['x'.repeat(500_000), /too long/],
      [reseal({ profile: { ...busy(1), version: 9 }, run: null }), /newer version/], [reseal({ profile: { ...busy(1), vigilWon: 99 }, run: null }), /damaged/], [reseal({ profile: { ...busy(1), more: 1 }, run: null }), /damaged/],
      [reseal({ profile: busy(1), run: { version: 1, state: {} } }), /damaged/], [reseal({ profile: { ...busy(1), history: [{ at: 'never' }] }, run: null }), /damaged/], [reseal([]), /damaged/], [reseal({ profile: null }), /damaged/],
    ] as const) expect(unpack(bad, probe)).toMatch(why);
  });
  test('joined, neither side loses anything', () => {
    const worse = (a: Record<string, number>, b: Record<string, number>): string[] => Object.keys(a).filter((k) => !(b[k]! >= a[k]!));
    for (const [i, k] of [[0, 1], [1, 2], [3, 0], [2, 2]] as const) {
      const a = busy(i);
      const b = busy(k);
      const both = join(a, b);
      expect(both.settings).toEqual(a.settings);
      for (const p of [a, b]) {
        for (const key of ['killsByKind', 'winsByLantern', 'vigilByLantern', 'bestByLantern'] as const) expect(worse(p[key], both[key]), key).toEqual([]);
        expect(worse({ ...p.totals } as Record<string, number>, { ...both.totals })).toEqual([]);
        for (const key of ['feats', 'told', 'seenEnemies', 'readInscriptions', 'hinted'] as const) expect(both[key]).toEqual(expect.arrayContaining(p[key]));
        expect(both.history).toEqual(expect.arrayContaining(p.history));
        expect(both.daily['2026-01-02']!.score).toBeGreaterThanOrEqual(p.daily['2026-01-02']!.score);
        for (const [id, count] of Object.entries<number>(p.stations)) if (!p.helped.includes(id)) { expect(both.stations[id]).toBeLessThanOrEqual(count); expect(both.helped).not.toContain(id); }
      }
      expect({ ...join(b, a), settings: null, feats: [], seenEnemies: [] }).toEqual({ ...both, settings: null, feats: [], seenEnemies: [] });
      expect(join(both, b), 'twice changes nothing').toEqual(both);
    }
  });
  test('bringing in an older descent gives the same warning with or without a local descent', () => {
    const there = new Session(memoryStore());
    there.begin('normal', 'hooded', 5, 'other', null);
    there.run!.state.player.relics.push('paper_shroud');
    const text = pack(there.profile, { ...there.run!, rules: 4 });
    for (const existing of [false, true]) {
      const here = new Session(memoryStore());
      if (existing) here.begin('normal', 'hooded', 0, 'local', null);
      const result = here.bring(text);
      const message = existing ? result.warning : result.said;
      expect(message).toContain('An ending still counts for vigil 5');
      expect(message).toContain('12 ash');
      expect(here.run!.state.seed).toBe(existing ? 'local' : 'other');
      if (existing) here.take(result.other!);
      expect(here.run!.state.vigil).toBe(0);
      expect(here.run!.vow).toBe(5);
    }
  });
  test('a descent waits to be asked about when there is one here, and one that is over stays over', () => {
    const here = new Session(memoryStore());
    here.begin('normal', 'hooded', 0, 'here', null);
    const there = new Session(memoryStore());
    there.begin('normal', 'hooded', 0, 'there', null);
    const text = there.carried();
    const { other } = here.bring(text);
    expect(other?.state.seed).toBe('there');
    expect(here.run!.state.seed).toBe('here');
    here.take(other!);
    expect(here.run!.state.seed).toBe('there');
    expect(here.profile.history.map((r) => r.seed)).toEqual(['here']);
    expect(here.bring(text)).toEqual({ said: 'Everything in this text is already here.', other: null });
    here.finish(true);
    expect(isOver(here.profile, there.run!)).toBe(true);
    here.bring(text);
    expect(here.run, 'an older text does not bring it back').toBeNull();
  });
});

/**
 * Written by the page of round 6, before the rules of round 3 of the simulation, and by the page of round 7, before
 * those of its round 4. The names say where each was left. The second set keeps vigils through 2, the third through 4.
 */
type OldSave = { rules?: number; state: GameState };
const before: [string, OldSave, number][] = [
  ...Object.entries(oldSaves).map(([name, old]): [string, OldSave, number] => [`first rules, ${name}`, old as unknown as OldSave, 0]),
  ...Object.entries(laterSaves).map(([name, old]): [string, OldSave, number] => [`second rules, ${name}`, old as unknown as OldSave, old.state.vigil > 2 ? 0 : old.state.vigil]),
  ...Object.entries(thirdSaves).filter(([, old]) => old.state.vigil > 4).map(([name, old]): [string, OldSave, number] => [`third rules, ${name}`, old as unknown as OldSave, 0]),
];
describe('a descent begun under the rules of before', () => {
  test('the second rules are really in the second set', () => {
    expect(Object.values(laterSaves).every((x) => x.rules === 2)).toBe(true);
    expect(Object.values(thirdSaves).every((x) => x.rules === 3)).toBe(true);
    expect(RUN_RULES).toBe(5);
  });
  for (const [name, old] of Object.entries(thirdSaves).filter(([, x]) => x.state.vigil < 4)) test(`third rules, ${name}: only future mends change, and the last turns can still be looked at`, () => {
    const store = memoryStore();
    store.set(RUN_KEY, JSON.stringify(old));
    const session = new Session(store);
    expect(session.notice).toMatch(/Mending now costs more ash/);
    expect(session.run!.state).toEqual(old.state);
    expect(session.run!.trail).toEqual(old.trail);
    expect(new Session(store).notice).not.toMatch(/Mending/);
  });
  test('fourth rules: keep hearts and the original vigil in the ledger, lift only a vigil that changes during play', () => {
    for (let vigil = 0; vigil <= 8; vigil++) {
      const store = memoryStore();
      const here = new Session(store);
      here.begin('normal', 'hooded', vigil, 'before', null);
      const { state } = here.run!;
      const old = { ...state, player: { ...state.player, hp: state.player.maxHp } };
      saveRun(store, { ...here.run!, rules: 4, state: old, trail: { state: old, actions: [] } });
      const session = new Session(store);
      const kept = vigil !== 1 && vigil <= 4;
      expect(session.run!.state).toEqual({ ...old, vigil: kept ? vigil : 0 });
      expect(session.run!.trail).toEqual(kept ? { state: old, actions: [] } : null);
      if (kept && vigil < 4) expect(session.notice).toMatch(/Mending/);
      else if (kept) expect(session.notice).not.toMatch(/Mending|rules/);
      else expect(session.notice).toContain(`An ending still counts for vigil ${vigil}`);
      const again = new Session(store);
      expect(again.notice).not.toMatch(/Mending|rules/);
      expect(again.finish(true).record.vigil).toBe(vigil);
    }
  });
  test('an existing Paper Shroud warns of its new threshold once, even without mending', () => {
    const store = memoryStore(), session = new Session(store);
    session.begin('normal', 'hooded', 4, 'shroud', null);
    const run = session.run!;
    run.state.player.relics.push('paper_shroud');
    saveRun(store, { ...run, rules: 4 });
    expect(new Session(store).notice).toContain('12 ash');
    expect(new Session(store).notice).toEqual(new Session(memoryStore()).notice);
  });
  test('the second mend still costs the 35 ash on the card, and an obsolete replay is discarded', () => {
    const store = memoryStore();
    const old = thirdSaves['mended once, the boon still open'];
    store.set(RUN_KEY, JSON.stringify({ ...old, rules: 4 }));
    const { state } = new Session(store).run!;
    const action = { type: 'choose', index: state.offers.findIndex((o) => o.id === 'mend') } as const;
    const after = step(state, action);
    expect(after.ok).toBe(true);
    expect(after.state.player.ash).toBe(state.player.ash - 35);
    expect(after.state.player.hp).toBe(state.player.hp + MEND_HEARTS);
    // A replay ending with the former third price cannot lead to the same state any more.
    const offers = after.state.offers.map((o) => o.id === 'mend' ? { ...o, cost: 50 } : o);
    const end = { ...after.state, offers };
    store.set(RUN_KEY, JSON.stringify({ ...old, rules: 4, state: end, trail: { state, actions: [action] } }));
    const resumed = new Session(store);
    expect(resumed.run!.state).toEqual(end);
    expect(resumed.run!.trail).toBeNull();
  });
  for (const [name, old, kept] of before) test(`${name}: goes on, and the player is told`, () => {
    const store = memoryStore();
    store.set(RUN_KEY, JSON.stringify(old));
    const session = new Session(store);
    const { vigil } = old.state;
    const shroud = old.state.player.relics.includes('paper_shroud') ? ' Paper Shroud now needs at least 12 ash to stop a blow.' : '';
    expect(session.notice).toBe(`The rules have changed since you left your descent. It goes on under the new ones${vigil !== kept ? `, but free of its vigil. An ending still counts for vigil ${vigil}` : ''}.${shroud}`);
    const { state, trail } = session.run!;
    const offers = old.state.phase === 'boon' && !old.rules ? old.state.offers.map((o) => ({ ...o, cost: 0 })) : old.state.offers;
    expect({ ...state, vigil }, 'nothing else is touched').toEqual({ ...old.state, offers });
    expect(state.vigil).toBe(kept);
    expect(trail, 'its last turns cannot be played again').toBeNull();
    // Played on in many ways, every preview is the outcome and every state can be saved.
    for (const pace of [3, 5, 7, 11]) {
      let s: GameState = state;
      for (let i = 0; i < 150; i++) {
        const acts = legalActions(s);
        if (!acts.length) break;
        const a = acts[(i * 7 + pace * 3) % acts.length]!;
        if (s.phase === 'play') { forecast(s, a); aroundYou(s, true); for (const e of s.enemies) readEnemy(s, e); }
        const said = previewAction(s, a);
        const r = step(s, a);
        expect(r.ok, JSON.stringify(a)).toBe(true);
        expect(said.damage).toBe(r.events.reduce((n, e) => n + (e.type === 'playerHurt' ? e.amount : 0), 0));
        narrate(s, r.events, r.state);
        s = r.state;
        expect(validState(s)).toBe(true);
      }
    }
    // Said once, and the vigil it was begun at stays with it.
    const again = new Session(store);
    expect(again.notice).toBe('This page may not save anything here. You can play, but nothing is kept when it closes.');
    expect(again.run!.state).toEqual(state);
    expect(again.finish(true).record.vigil).toBe(vigil);
  });
  test('a second boon that was on offer is a gift: it shows no price, and takes none', () => {
    const old = oldSaves['a second boon on offer'];
    expect(old.state.offers.every((o) => o.cost > 0)).toBe(true);
    const store = memoryStore();
    store.set(RUN_KEY, JSON.stringify(old));
    const { state } = new Session(store).run!;
    expect(state.offers.map((o) => o.cost)).toEqual(old.state.offers.map(() => 0));
    const next = step(state, { type: 'choose', index: 0 });
    expect(next.ok).toBe(true);
    expect(next.state.phase).not.toBe('boon');
    expect(next.state.player.ash).toBe(old.state.player.ash);
  });
  test('a station was never written to the disk: such a file is set aside, and that is said', () => {
    const store = memoryStore();
    store.set(RUN_KEY, JSON.stringify({ ...oldSaves['the Sexton, hurt'], kind: 'station', state: { ...oldSaves['the Sexton, hurt'].state, station: 15 } }));
    const session = new Session(store);
    expect(session.run).toBeNull();
    expect(session.notice).toMatch(/could not be read and has been set aside/);
    expect(store.get(`${RUN_KEY}.unreadable`)).not.toBeNull();
  });
});

describe('rules that came with round 4 of the simulation', () => {
  test('ash mends beside the boon, for the price that is shown', () => {
    const s = start('mend');
    const hurt: GameState = { ...s, phase: 'boon', player: { ...s.player, hp: 2, ash: 45 }, offers: [{ id: 'pike', type: 'relic', cost: 0 }, { id: 'mend', type: 'heal', cost: 15 }] };
    const words = offerText(hurt.offers[1]!, hurt);
    expect(words.text).toContain(`${MEND_HEARTS} heart`);
    const once = step(hurt, { type: 'choose', index: 1 }).state;
    expect([once.phase, once.player.hp - 2, once.player.ash]).toEqual(['boon', MEND_HEARTS, 30]);
    const again = once.offers.find((o) => o.id === 'mend')!;
    expect(again.cost).toBeGreaterThan(15);
    expect(offerText({ ...again, id: 'heal' }, once).text, 'the free one is another').not.toBe(words.text);
    // The boon itself is still to be had, and a descent left in between is taken up as it was.
    const store = memoryStore();
    saveRun(store, { version: RUN_VERSION, rules: RUN_RULES, vow: null, kind: 'normal', day: null, state: once, floorLog: newFloorLog(once), inscriptions: [], met: [], deepest: null, log: [], trail: null });
    expect(loadRun(store, () => {}).run!.state).toEqual(once);
    expect(step(once, { type: 'choose', index: 0 }).state.player.relics).toContain('pike');
  });
  test('from vigil 6 the last bell before the boon is gone is announced, and it is then gone', () => {
    const s = scene(`
      ######
      #....#
      #.@..#
      ######`, { dir: E, vigil: 6 });
    const at = (gatherings: number, more: Partial<GameState['floor']> = {}): GameState => ({ ...s, floor: { ...s.floor, gatherings, gatherIn: 1, ...more } });
    expect(aroundYou(at(ALTAR_COLD - 1))).toMatch(/boon is gone/);
    for (const other of [at(ALTAR_COLD - 2), at(ALTAR_COLD), at(ALTAR_COLD - 1, { boss: true }), { ...at(ALTAR_COLD - 1), vigil: 5 }]) expect(aroundYou(other) ?? '').not.toMatch(/boon/);
    const down = (gatherings: number): string => step({ ...at(gatherings, { gatherIn: 9, stairsOpen: true, stairs: { x: 3, y: 2 }, tiles: s.floor.tiles.map((t, i) => (i === 2 * s.floor.width + 3 ? 'stairs' : t)) }) }, { type: 'move', dir: E }).state.phase;
    expect([down(ALTAR_COLD - 1), down(ALTAR_COLD)]).toEqual(['boon', 'path']);
  });
  test('no carving is lost where a vigil leaves no boon', () => {
    const session = new Session(memoryStore());
    session.begin('normal', 'hooded', 7, 'carved', null);
    const at = (index: number, phase: GameState['phase']): GameState => ({ ...session.run!.state, phase, floor: { ...session.run!.state.floor, index, stratum: index < 5 ? 'cloister' : index < 9 ? 'cistern' : 'undersun' } });
    const found = session.carving(at(2, 'path'));
    expect(found?.id, 'no boon, so it is found on the way').toBe('s0');
    expect(session.carving(at(2, 'path')), 'and is still there after a break').toEqual(found);
    const boon = session.carving(at(4, 'boon'));
    expect(boon).not.toBeNull();
    expect(session.carving(at(4, 'path')), 'one to a floor').toBeNull();
    expect(session.carving(at(11, 'play'))?.id, 'from the stair straight to the last keeper').toBe('u5');
    expect(session.profile.readInscriptions).toEqual(['s0', boon!.id, 'u5']);
  });
  test('a floor that leaves no boon counts all the same', () => {
    const s = { ...start(), vigil: 7 };
    const floor3: GameState = { ...s, floor: { ...s.floor, index: 3 } };
    const enter: GameEvent[] = [{ type: 'floorEnter', index: 4, stratum: 'cloister', boss: true }];
    const down: GameState = { ...floor3, floor: { ...floor3.floor, index: 4 } };
    const log = newFloorLog(floor3);
    const feats = (events: GameEvent[], after: GameState, had = log): string[] => tally(defaultProfile(), floor3, events, after, withTurn(had, events, after)).feats;
    expect(feats(enter, down)).toEqual(['untouched', 'softly']);
    expect(feats([], { ...floor3, phase: 'path' })).toEqual(['untouched', 'softly']);
    expect(feats(enter, down, { ...log, damage: 1, kills: 1 }), 'the log is that of the floor that was left').toEqual([]);
    expect(feats([], floor3)).toEqual([]);
  });
  test('on the longest night it is said which steps set free what the board shows as held', () => {
    let freed = 0;
    let told = 0;
    for (let n = 0; n < 12; n++) playRun('naive', 'hooded', `night${n}`, 8, { depth: 1, width: 1 }, (s) => {
      if (s.phase !== 'play') return;
      const now = creatureStates(s);
      const wait = previewAction(s, { type: 'wait' });
      const steps = ([0, 1, 2, 3] as const).map((dir) => forecast(s, { type: 'move', dir })).filter((f) => f.ok && f.preview.verb === 'move');
      for (const f of steps) {
        const ids = f.preview.freed.filter((id) => !wait.freed.includes(id) && !f.preview.kills.includes(id));
        if (!ids.length || f.fatal) continue;
        freed++;
        expect(f.phrases.filter((p) => p.tone === 'free').flatMap((p) => p.ids)).toEqual(expect.arrayContaining(ids));
      }
      for (const e of s.enemies) {
        const said = readEnemy(s, e).next.includes('Any step sets it free.');
        if (said) { told++; expect(wait.freed.includes(e.id) || now[e.id]!.held).toBe(true); }
        expect(said).toBe(!wait.freed.includes(e.id) && steps.length > 0 && steps.every((f) => f.preview.freed.includes(e.id)));
      }
    });
    expect(freed).toBeGreaterThan(20);
    expect(told).toBeGreaterThan(20);
  });
  test('a lit moth with its back to a wall changes places, and that is what is said', () => {
    const s = scene(`
      #######
      #m@...#
      #######`, { dir: W });
    const go = { type: 'move', dir: W } as const;
    const { state, events } = step(s, go);
    expect([state.player.x, state.enemies[0]!.x], 'the rule itself').toEqual([1, 2]);
    const f = forecast(s, go);
    expect(f.title).toBe('Change places with the lamp moth');
    expect(f.phrases.map((p) => p.text).join(' ')).not.toMatch(/budge/);
    expect(narrate(s, events, state)[0]).toBe('You change places with the lamp moth.');
    expect(aroundYou(s)).toMatch(/Ahead of you: change places with the lamp moth\./);
    const free = scene(`
      #######
      #.m@..#
      #######`, { dir: W });
    expect(forecast(free, go).title).toBe('Shove the lamp moth west');
  });
  test('the great pillar says where its beam points', () => {
    const s = start();
    const lamp: GameState = { ...s, floor: { ...s.floor, rule: 'lamp', lamp: { x: 3, y: 3 } } };
    expect(floorRule(s)).toBeNull();
    expect(floorRule(lamp)).toEqual({ id: 'lamp', ...FLOOR_RULES.lamp });
    const said = new Set(Array.from({ length: 8 }, (_, turn) => readTile({ ...lamp, floor: { ...lamp.floor, turn } }, { x: 3, y: 3 }).text));
    expect(said.size, 'it goes all the way round').toBe(4);
    expect(validState(lamp)).toBe(true);
    for (const floor of [{ rule: 'other' }, { rule: 'toString' }, { rule: 'lamp' }, { rule: 'lamp', lamp: { x: -1, y: 0 } }]) expect(validState({ ...s, floor: { ...s.floor, ...floor } }), JSON.stringify(floor)).toBe(false);
    expect(validState({ ...s, mends: -1 })).toBe(false);
  });
});

describe('words for a crowd', () => {
  const crowd = (kinds: EnemyKind[]): GameState => {
    const s = start('crowd');
    // In a row to the east, out of the light, nearest first.
    return { ...s, player: { ...s.player, x: 0, y: 0, shutterOpen: false }, floor: { ...s.floor, lights: [], braziers: [], tiles: s.floor.tiles.map(() => 'floor') },
      enemies: kinds.map((kind, i) => ({ id: 100 + i, kind, x: 2 + i, y: 3, hp: 1, maxHp: 1, dir: 0, data: {}, windup: null })) } as GameState;
  };
  const free = (s: GameState): string => forecast(s, { type: 'wait' }).phrases.filter((p) => p.tone === 'free').map((p) => p.text).join();
  test('up to three kinds are named, the nearest first', () => {
    expect(free(crowd(['wraith', 'husk', 'husk', 'brute']))).toBe('The wraith, 2 husks and the bellringer are free to act.');
  });
  test('of more kinds only the two most pressing are named, and none is lost from the count', () => {
    const s = crowd(['husk', 'wraith', 'cantor', 'brute', 'lurcher', 'husk']);
    expect(free(s)).toBe('2 husks, the wraith and 3 more are free to act.');
    const raised = { ...s, enemies: s.enemies.map((e, i) => (i === 4 ? { ...e, windup: { tiles: [{ x: 9, y: 9 }], damage: 1 } } : e)) };
    expect(free(raised)).toMatch(/^The lurcher, 2 husks and 3 more/);
  });
  test('the Twins are one name', () => {
    expect(free(crowd(['saintB', 'saintA']))).toBe('The Twin Saints are free to act.');
  });
});

describe('pace: detail follows what the device can do', () => {
  /** A device draws for so many seconds; `gap` says how long a frame takes at a level. Returns every level it went through. */
  const watch = (g: Governor, seconds: number, gap: (level: number) => number): number[] => {
    const seen = [g.level];
    for (let t = 0; t < seconds * 1000;) {
      const d = gap(g.level);
      t += d;
      if (g.frame(d)) seen.push(g.level);
    }
    return seen;
  };
  test('a ladder has no steps that change nothing', () => {
    expect(ladder(1)).toEqual([{ quality: 'high', dpr: 1 }, { quality: 'low', dpr: 1 }]);
    expect(ladder(3).map((d) => `${d.quality} ${d.dpr}`)).toEqual(['high 2', 'high 1', 'low 2', 'low 1']);
    expect(ladder(0)).toHaveLength(2);
  });
  test('a fast device never leaves full detail, not even with hiccups', () => {
    const g = new Governor(3);
    let n = 0;
    expect(watch(g, 600, () => (++n % 9 ? 16.7 : 90))).toEqual([0]);
  });
  test('a slow device settles on the finest level it can hold, within a few seconds', () => {
    const g = new Governor(3);
    expect(watch(g, 8, (l) => [70, 45, 17, 17][l]!)).toEqual([0, 1, 2]);
  });
  test('a device far too slow is not made to wait for the verdict', () => {
    const g = new Governor(3);
    expect(watch(g, 1.9, () => 190).at(-1)).toBe(1);
    expect(watch(new Governor(3), 0.7, () => 120).at(-1)).toBe(0);
  });
  test('a hopeless device ends at the bottom and stays there', () => {
    const g = new Governor(3);
    expect(watch(g, 300, (l) => [400, 300, 200, 100][l]!)).toEqual([0, 1, 2, 3]);
  });
  test('more detail is tried again, and less often each time it fails', () => {
    const g = new Governor(1);
    const tries = (minutes: number): number => watch(g, minutes * 60, (l) => (l ? 17 : 60)).filter((l) => l === 0).length;
    expect(tries(10)).toBeGreaterThan(3);
    tries(30);
    expect(tries(10)).toBeLessThanOrEqual(1);
  });
  test('a device that was only busy for a while gets its detail back for good', () => {
    const g = new Governor(3);
    expect(watch(g, 5, (l) => (l < 2 ? 50 : 17)).at(-1)).toBe(2);
    expect(watch(g, 600, () => 17)).toEqual([2, 1, 0]);
  });
  test('a screen held at 30 a second keeps its detail: there is nothing to gain', () => {
    const g = new Governor(3);
    expect(watch(g, 600, () => 33.3)).toEqual([0, 1, 2, 3, 0]);
    expect(watch(g, 20, (l) => (l < 2 ? 60 : 33.3)).at(-1)).toBe(2);
  });
  test('pauses are not frames', () => {
    const g = new Governor(3);
    for (let i = 0; i < 500; i++) expect(g.frame(5000)).toBe(false);
    expect(g.level).toBe(0);
  });
  test('the quieter it is, the fewer pictures are drawn, and none are missed while something moves', () => {
    const m = { busy: false, covered: false, picture: false, reduced: false, quiet: 0 };
    const drawn = (rest: number, hz: number): number => {
      let last = -Infinity;
      let n = 0;
      for (let i = 0; i < hz; i++) { const now = (i * 1000) / hz; if (due(now - last, rest)) { last = now; n++; } }
      return n;
    };
    expect(interval({ ...m, busy: true, quiet: 1e6 })).toBe(FULL);
    expect(drawn(interval(m), 60)).toBe(60);
    expect(drawn(interval(m), 120)).toBe(60);
    expect(drawn(interval({ ...m, quiet: 5000 }), 60)).toBe(30);
    expect(drawn(interval({ ...m, quiet: 60_000 }), 60)).toBeLessThanOrEqual(17);
    expect(drawn(interval({ ...m, covered: true, picture: true }), 60)).toBeLessThanOrEqual(4);
  });
});

describe('rules that came with round 3 of the simulation', () => {
  test('records of stations that are gone are kept, count for nothing and harm nothing', () => {
    const old = readProfile({ ...defaultProfile(), version: 2, stations: { 0: 3, 15: 9, 20: 7 } });
    expect(old.stations).toMatchObject({ 'three-and-a-moon': 9, 'stepping-stones': 7 });
    const ids = STATIONS.map((_, i) => stationId(i));
    for (const gone of ['three-and-a-moon', 'stepping-stones']) expect(ids).not.toContain(gone);
    expect(DEEDS.find((d) => d.id === 'rounds')!.progress!(old)).toEqual([1, STATIONS.length]);
    const all = { ...old, stations: Object.fromEntries(ids.filter((id) => id !== 'the-long-slide').map((id) => [id, 5])) };
    expect(DEEDS.find((d) => d.id === 'rounds')!.progress!({ ...all, stations: { ...old.stations, ...all.stations } })).toEqual([STATIONS.length, STATIONS.length]);
  });
  test('every station has a name that lasts and knows its way out', () => {
    expect(new Set(STATIONS.map((x) => x.id)).size).toBe(STATIONS.length);
    for (const [i, x] of STATIONS.entries()) {
      const first = newStation(i).state;
      expect(wayOut(i, [], first), x.id).toEqual({ back: 0, action: x.solution[0] });
    }
  });
  test('a creature that no light holds says so, and a late bell is announced', () => {
    const s = scene(`
      #########
      #@..h...#
      #.......#
      #########`, { dir: E });
    const awake: GameState = { ...s, enemies: s.enemies.map((e) => ({ ...e, data: { ...e.data, loose: 2 } })) };
    expect(readEnemy(s, s.enemies[0]!)).toMatchObject({ traits: [] });
    expect(readEnemy(awake, awake.enemies[0]!).traits).toEqual(['Awake: nothing holds it']);
    expect(readEnemy(awake, awake.enemies[0]!).state).toMatch(/^Flesh.*free to act/);
    const late = (gatherings: number, gatherIn = 2): GameState => ({ ...s, floor: { ...s.floor, gatherings, gatherIn } });
    expect(aroundYou(late(0), true) ?? '').not.toMatch(/bell/);
    for (const guided of [true, false]) expect(aroundYou(late(8), guided)).toMatch(/At the next bell nothing is held for a turn/);
    expect(aroundYou(late(8, 3), true) ?? '', 'late bells come every third turn: not said all the time').not.toMatch(/bell/);
  });
});

describe('a finger on the board', () => {
  const setUp = (): { send: (type: string, timeStamp: number) => void; did: string[] } => {
    const on = new Map<string, (e: unknown) => void>();
    const board = { addEventListener: (type: string, f: (e: unknown) => void) => on.set(type, f), setPointerCapture: () => undefined };
    const did: string[] = [];
    const host: PointerHost = { tileAt: () => ({ x: 1, y: 1 }), click: () => did.push('click'), tap: () => did.push('tap'), hold: () => did.push('hold'), pointAt: () => undefined };
    listenToPointer(board as unknown as HTMLElement, host);
    return { did, send: (type, timeStamp) => on.get(type)!({ isPrimary: true, pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5, timeStamp }) };
  };
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', { setTimeout }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  test('that rests looks, and does not also act when it is lifted', () => {
    const { send, did } = setUp();
    send('pointerdown', 0);
    vi.advanceTimersByTime(600);
    send('pointerup', 600);
    expect(did).toEqual(['hold']);
  });

  test('that tapped still acts when a busy page hears of the lifting too late', () => {
    const { send, did } = setUp();
    send('pointerdown', 0);
    vi.advanceTimersByTime(900);
    send('pointerup', 80);
    expect(did.at(-1)).toBe('tap');
  });
});

describe('choosing equipment', () => {
  test('an offer explains both halves of a tactic, but only when the other half is carried', () => {
    const s = start();
    const salt = { type: 'tool', id: 'salt', cost: 0 } as const;
    const breath = { type: 'relic', id: 'held_breath', cost: 0 } as const;
    expect(offerText(salt, s).pair).toBeUndefined();
    s.player.relics = ['held_breath'];
    const tip = offerText(salt, s).pair?.tip;
    expect(tip).toContain('Held Breath');
    s.player.relics = [];
    s.player.tools = [{ id: 'salt', charges: 0, maxCharges: 2 }];
    expect(offerText(breath, s).pair?.tip).toBe(tip);
  });
  test('a glass heart stops even the last heart of Second Wick', () => {
    const s = start();
    s.player.relics = ['glass_heart'];
    expect(offerText({ type: 'relic', id: 'second_wick', cost: 0 }, s).pair?.clash).toBe(true);
  });
  test('a disabled relic does not prompt a tactic and old heart offers explain the refusal', () => {
    const s = start();
    expect(offerText({ type: 'heal', cost: 0, id: 'soothe' }, s).text).toContain('1 heart.');
    s.player.relics = ['blind_saint', 'backdraft', 'deep_toll', 'glass_heart'];
    expect(offerText({ type: 'relic', id: 'cracked_font', cost: 0 }, s).pair).toBeUndefined();
    expect(offerText({ type: 'tool', id: 'hook', cost: 0 }, s).pair).toBeUndefined();
    expect(offerText({ type: 'maxhp', id: 'maxhp', cost: 26 }, s)).toMatchObject({ blocked: true, text: 'Glass Heart prevents healing.' });
  });
  test('losing a shutter action takes precedence over a possible combination', () => {
    const s = start();
    s.player.relics = ['far_lens', 'backdraft'];
    const saint = offerText({ type: 'relic', id: 'blind_saint', cost: 0 }, s);
    expect(saint.pair?.clash).toBe(true);
    expect(saint.pair?.tip).toContain('Backdraft');
  });
});
