import type { EnemyKind, GameEvent, GameState } from '../core/index';
import { lampDir } from '../core/index';
import { BOSS, schedule, slideMs, tilesBetween, TWIN } from '../render/timeline';
import { type Kit, bell, choir, crackle, drop, hiss, thump, tone } from './synth';
import type { UiSound } from './types';
import { hz } from './theory';

export type SoundId =
  | 'step' | 'splash' | 'turn' | 'open' | 'close' | 'slash' | 'cut' | 'grind' | 'bump' | 'crash' | 'fall' | 'dissolve'
  | 'crumble' | 'scuttle' | 'heavy' | 'flutter' | 'windup' | 'swing' | 'chant' | 'freeze' | 'wake' | 'spawn' | 'hurt' | 'heal' | 'oil' | 'lowOil'
  | 'lampOut' | 'ash' | 'ignite' | 'snuff' | 'stairs' | 'pickup' | 'treasure' | 'tool' | 'flare' | 'fade' | 'gather' | 'relic' | 'toll'
  | 'lamp' | 'candle' | 'pyre' | 'shine' | 'mend' | 'chest' | 'near' | 'crack' | 'glass' | 'raise' | 'wrath' | 'tideHigh' | 'tideLow' | 'omen' | 'sextonRise' | 'saintsDescend' | 'sunRise' | 'sextonDeath' | 'saintDeath' | 'sunDeath' | 'mourn' | 'turning' | 'death' | 'victory' | 'chime' | 'enter' | 'deny'
  | `ui_${UiSound}`;

/** A sound to play: when (seconds from now), where (-1 left .. 1 right) and how many events it stands for. */
export interface Hit { id: SoundId; at: number; pan: number; count: number }

/** What gives way when too much happens at once. */
const MINOR: ReadonlySet<SoundId> = new Set(['step', 'splash', 'turn', 'scuttle', 'chest', 'glass', 'flutter', 'oil', 'ash', 'freeze', 'fade', 'candle']);
/** Never dropped: the player's life hangs on hearing these. */
const VITAL: ReadonlySet<SoundId> = new Set(['hurt', 'death', 'victory', 'sextonRise', 'saintsDescend', 'sunRise', 'sextonDeath', 'saintDeath', 'sunDeath', 'lampOut', 'windup', 'gather', 'near', 'stairs']);
const RINGING: ReadonlySet<SoundId> = new Set([
  'toll', 'gather', 'near', 'stairs', 'sextonRise', 'saintsDescend', 'sunRise', 'sextonDeath', 'saintDeath', 'sunDeath', 'mourn', 'turning', 'death', 'victory', 'enter', 'chant', 'wrath', 'tideHigh', 'tideLow', 'fall', 'heal', 'lampOut', 'pyre', 'shine',
]);
export const MAX_HITS = 9;

const SPECIALS: Record<string, SoundId> = { toll: 'toll', raise: 'raise', sink: 'raise', wrath: 'wrath', highTide: 'tideHigh', lowTide: 'tideLow', tideTurning: 'turning', crumble: 'crumble', woken: 'crack', shadeLeft: 'omen', shade: 'omen', shadeBurnt: 'dissolve' };
/** Told by the event that follows them. */
const SILENT: ReadonlySet<string> = new Set(['gutter']);
/** How each boss arrives and ends. The saints come and go as one. */
const ENTRANCE: Partial<Record<EnemyKind, SoundId>> = { sexton: 'sextonRise', saintA: 'saintsDescend', saintB: 'saintsDescend', drownedSun: 'sunRise' };
const ENDING: Partial<Record<EnemyKind, SoundId>> = { sexton: 'sextonDeath', saintA: 'saintDeath', saintB: 'saintDeath', drownedSun: 'sunDeath' };

/** Turns before the Gathering that are counted aloud. The board darkens over the same turns. */
const COUNTED = 3;

/**
 * Turn a turn's events into a short list of sounds: same sound at about the same time becomes one.
 * `wasIn` is how far off the Gathering was before them, `lampWas` where the beam of a lamp floor pointed.
 * Below 0 they are not known, and nothing is told of them.
 */
export function collect(events: readonly GameEvent[], state: GameState, wasIn = -1, lampWas = -1): Hit[] {
  const w = Math.max(2, state.floor.width);
  const { lamp } = state.floor;
  /** Hearts bought with ash. */
  const paid = events.some((e) => e.type === 'ash' && e.delta < 0);
  const hits: Hit[] = [];
  const kinds = new Map<number, string>(state.enemies.map((e) => [e.id, e.kind]));
  for (const e of events) if (e.type === 'enemyDeath' || e.type === 'enemySpawn') kinds.set(e.id, e.kind);
  const add = (id: SoundId | null, ms: number, x?: number): void => {
    if (!id) return;
    const at = ms / 1000;
    const pan = x === undefined ? 0 : Math.max(-0.6, Math.min(0.6, ((x + 0.5) / w - 0.5) * 1.3));
    const same = hits.find((h) => h.id === id && Math.abs(h.at - at) < 0.075);
    if (same) {
      same.pan = (same.pan * same.count + pan) / (same.count + 1);
      same.count++;
    } else hits.push({ id, at, pan, count: 1 });
  };
  for (const { ev, at } of schedule(events)) {
    switch (ev.type) {
      case 'playerMove': add(Math.abs(ev.to.x - ev.from.x) + Math.abs(ev.to.y - ev.from.y) > 1 ? 'tool' : state.floor.stratum === 'cistern' ? 'splash' : 'step', at, ev.to.x); break;
      case 'playerFace': add('turn', at, state.player.x); break;
      case 'shutter': add(ev.open ? 'open' : 'close', at); break;
      case 'strike': add('slash', at, ev.at.x); break;
      case 'shove': {
        const tiles = tilesBetween(ev.from, ev.to);
        const stop = at + slideMs(tiles);
        if (tiles) add('grind', at, ev.from.x);
        if (ev.result === 'collide') add('crash', tiles ? stop : at, ev.to.x);
        else if (ev.result !== 'pit') add('bump', tiles ? stop : at, ev.to.x);
        break;
      }
      case 'enemyMove': {
        const k = kinds.get(ev.id);
        add(k === 'moth' ? 'flutter' : k === 'brute' || k === 'sexton' ? 'heavy' : k === 'monstrance' ? 'chest' : k === 'echo' ? 'glass' : k === 'wraith' || k === 'eclipse' || k === 'drownedSun' ? null : 'scuttle', at, ev.to.x);
        break;
      }
      case 'enemyWindup': add('windup', at, ev.tiles[0]?.x); break;
      case 'enemyStrike': {
        const k = kinds.get(ev.id);
        add(k === 'cantor' || k === 'saintB' ? 'chant' : 'swing', at, ev.tiles[0]?.x);
        break;
      }
      case 'enemyFrozen': add(kinds.get(ev.id) === 'monstrance' ? 'shine' : 'freeze', at); break;
      case 'enemyFreed': add('wake', at); break;
      case 'enemyHurt': if (ev.hp > 0) add('cut', at, ev.at.x); break;
      case 'enemyDeath': {
        add(ENDING[ev.kind] ?? (ev.cause === 'pit' ? 'fall' : ev.cause === 'collide' ? 'crumble' : 'dissolve'), at, ev.at.x);
        const twin = TWIN[ev.kind] && state.enemies.find((o) => o.kind === TWIN[ev.kind]);
        if (twin) add('mourn', at + 250, twin.x);
        break;
      }
      case 'enemySpawn': add('spawn', at, ev.at.x); break;
      case 'enemySpecial': if (!SILENT.has(ev.name)) add(SPECIALS[ev.name] ?? 'omen', at, ev.at.x); break;
      case 'playerHurt': add('hurt', at); break;
      case 'playerHeal': add(paid ? 'mend' : 'heal', at); break;
      case 'oil':
        if (ev.delta > 1) add('oil', at);
        else if (ev.delta < 0 && state.player.oil > 0 && state.player.oil <= 5) add('lowOil', at);
        break;
      case 'lampOut': add('lampOut', at); break;
      case 'ash': if (ev.delta > 0) add('ash', at); break;
      case 'brazier': add(ev.lit ? 'ignite' : 'snuff', at, ev.at.x); break;
      case 'stairsOpen': add('stairs', at, ev.at.x); break;
      case 'pickup': add(ev.kind === 'tool' || ev.kind === 'heart' ? 'treasure' : 'pickup', at, ev.at.x); break;
      case 'tool': add('tool', at, ev.target?.x); break;
      case 'lightAdded': {
        const here = (v: { x: number; y: number }): boolean => v.x === ev.at.x && v.y === ev.at.y;
        const candle = state.floor.lights.some((l) => l.kind === 'candle' && here(l));
        add(!candle ? 'flare' : events.some((e) => e.type === 'enemyDeath' && here(e.at)) ? 'pyre' : 'candle', at, ev.at.x);
        break;
      }
      case 'lightExpired': add('fade', at, ev.at.x); break;
      case 'gathering': add('gather', at); break;
      case 'relicTrigger': add('relic', at); break;
      case 'phase': add(ev.phase === 'dead' ? 'death' : ev.phase === 'won' ? 'victory' : ev.phase === 'play' ? null : 'chime', at); break;
      case 'floorEnter':
        add('enter', at);
        if (ev.boss) for (const o of state.enemies) add(ENTRANCE[o.kind] ?? null, at + BOSS.enterAfter, o.x);
        break;
      case 'invalid': add('deny', at); break;
    }
  }
  if (lamp && lampWas >= 0 && lampWas !== lampDir(state.floor) && !events.some((e) => e.type === 'floorEnter')) add('lamp', 40, lamp.x);
  const { gatherIn } = state.floor;
  // One stroke more each turn. After the blows, so that both can be told apart.
  if (state.phase === 'play' && gatherIn < wasIn && gatherIn <= COUNTED) hits.push({ id: 'near', at: 0.3, pan: 0, count: COUNTED + 1 - Math.max(1, gatherIn) });
  if (hits.length <= MAX_HITS) return hits;
  const rank = (h: Hit): number => (VITAL.has(h.id) ? 0 : MINOR.has(h.id) ? 2 : 1);
  return hits.sort((a, b) => rank(a) - rank(b) || a.at - b.at).slice(0, MAX_HITS).sort((a, b) => a.at - b.at);
}

/** Wetness: big, distant and sacred things ring; footwork stays dry and close. */
export const wetOf = (id: SoundId): number => (id.startsWith('ui_') || MINOR.has(id) ? 0.1 : RINGING.has(id) ? 0.6 : 0.24);

/** Trim per sound in dB, set by measuring each one offline against a target peak (hurt -8, blade -16, feet -23 dBFS). */
export const TRIM: Record<SoundId, number> = {
  step: 6, splash: 10, turn: 14, open: 14, close: 6, slash: 16, cut: 8, grind: 8, bump: 6, crash: 6, fall: 5, dissolve: 7, crumble:
  6, scuttle: 19, heavy: 2, near: 11.5, crack: 8, chest: 5, lamp: 7, candle: 5.5, pyre: -2, shine: 0, mend: 4, glass: 13, flutter: 12, windup: 13, swing: 8, chant: 10.5, freeze: 15, wake: 21, spawn: 8.5, hurt: 5, heal: 6, oil: 2,
  lowOil: 14, lampOut: 9, ash: 10, ignite: 6, snuff: 7, stairs: 7.5, pickup: 8, treasure: 6, tool: 12, flare: 10, fade: 13, gather: 10.5,
  relic: 10, toll: 3, raise: 6, wrath: 3, tideHigh: 4, tideLow: 3, omen: 5, sextonRise: 2, saintsDescend: 3, sunRise: 0, sextonDeath: 4, saintDeath: 4,
  sunDeath: 0, mourn: 3, turning: 7, death: 3, victory: 2, chime: 6, enter: 4,
  deny: 13, ui_deny: 13, ui_hover: 11, ui_click: 9, ui_back: 10, ui_open: 8, ui_boon: 5, ui_doom: 6.5,
};

type Play = (k: Kit, o: AudioNode, t: number, count: number) => void;

const chord = (k: Kit, o: AudioNode, t: number, notes: readonly number[], gap: number, gain: number, decay: number): void =>
  notes.forEach((n, i) => bell(k, o, t + i * gap, hz(n), gain, decay, 5));

const refuse: Play = (k, o, t) => {
  // Two dry knocks on wood, going down.
  for (const [at, m] of [[0, 57], [0.075, 56]] as const) {
    tone(k, o, t + at, hz(m), { type: 'triangle', gain: 0.13, decay: 0.09 });
    hiss(k, o, t + at, { freq: 1300, q: 2.2, gain: 0.12, decay: 0.035 });
  }
};

/** Tuned parts ring in D, so effects sit inside the music instead of on top of it. */
export const SOUNDS: Record<SoundId, Play> = {
  step: (k, o, t) => { thump(k, o, t, 78, 0.13, 0.09); hiss(k, o, t, { freq: 1500, q: 0.8, gain: 0.05, decay: 0.05 }); },
  splash: (k, o, t) => { hiss(k, o, t, { freq: 1100, to: 420, q: 1.2, gain: 0.13, decay: 0.16 }); drop(k, o, t + 0.05, 620, 0.05); },
  turn: (k, o, t) => { hiss(k, o, t, { freq: 900, to: 1900, q: 1.4, gain: 0.055, attack: 0.03, decay: 0.1 }); tone(k, o, t + 0.03, 2350, { gain: 0.012, decay: 0.07 }); },
  open: (k, o, t) => {
    tone(k, o, t, 1900, { type: 'square', gain: 0.035, decay: 0.03, lowpass: 3800 });
    hiss(k, o, t + 0.02, { freq: 260, to: 1500, q: 0.8, gain: 0.2, attack: 0.05, decay: 0.32 });
    bell(k, o, t + 0.05, hz(74), 0.05, 0.7, 4);
  },
  close: (k, o, t) => {
    hiss(k, o, t, { freq: 1300, to: 200, q: 0.8, gain: 0.17, attack: 0.01, decay: 0.2 });
    tone(k, o, t + 0.06, 1350, { type: 'square', gain: 0.045, decay: 0.035, lowpass: 3000 });
    thump(k, o, t + 0.06, 96, 0.13, 0.1);
  },
  slash: (k, o, t) => { hiss(k, o, t, { freq: 700, to: 4200, q: 1.3, gain: 0.24, attack: 0.035, decay: 0.1 }); tone(k, o, t + 0.05, 3100, { gain: 0.022, decay: 0.2 }); },
  cut: (k, o, t) => { thump(k, o, t, 92, 0.3, 0.16); hiss(k, o, t, { freq: 1900, q: 0.8, gain: 0.2, decay: 0.09 }); },
  grind: (k, o, t) => {
    hiss(k, o, t, { type: 'lowpass', freq: 520, q: 3, gain: 0.34, attack: 0.02, decay: 0.24, rate: 0.5 });
    crackle(k, o, t + 0.02, { count: 7, span: 0.2, freq: 900, gain: 0.26 });
    thump(k, o, t, 60, 0.2, 0.16);
  },
  bump: (k, o, t) => { thump(k, o, t, 74, 0.32, 0.14); crackle(k, o, t, { count: 3, span: 0.05, freq: 1400, gain: 0.2 }); },
  crash: (k, o, t) => {
    thump(k, o, t, 58, 0.44, 0.24);
    crackle(k, o, t, { count: 11, span: 0.24, freq: 1700, gain: 0.42 });
    hiss(k, o, t, { freq: 900, to: 300, q: 0.6, gain: 0.26, decay: 0.26 });
  },
  fall: (k, o, t) => {
    tone(k, o, t, 330, { type: 'triangle', to: 58, bend: 0.62, gain: 0.13, attack: 0.03, decay: 0.7, lowpass: 900 });
    thump(k, o, t + 0.62, 40, 0.3, 0.5);
    crackle(k, o, t + 0.62, { count: 5, span: 0.2, freq: 480, gain: 0.2 });
  },
  dissolve: (k, o, t, n) => {
    thump(k, o, t, 70, 0.26, 0.2);
    hiss(k, o, t + 0.02, { freq: 2600, to: 320, q: 0.9, gain: 0.23, attack: 0.02, decay: 0.42 });
    crackle(k, o, t + 0.08, { count: 8, span: 0.36, freq: 3200, gain: 0.16 });
    bell(k, o, t + 0.03, hz(n > 1 ? 69 : 62), 0.09, 0.9, 4);
  },
  crumble: (k, o, t) => { thump(k, o, t, 50, 0.4, 0.3); crackle(k, o, t, { count: 16, span: 0.46, freq: 1200, gain: 0.44, decay: 0.05 }); },
  scuttle: (k, o, t, n) => { for (let i = 0; i < Math.min(4, 1 + n); i++) hiss(k, o, t + i * 0.034, { freq: 1050 + i * 170, q: 3, gain: 0.07, attack: 0.002, decay: 0.035 }); },
  /** A small cracked bell, struck once, twice, three times: how many turns are gone. */
  near: (k, o, t, n) => {
    for (let i = 0; i < Math.min(COUNTED, n); i++) {
      bell(k, o, t + i * 0.2, hz(63), 0.15, 0.9, 5);
      tone(k, o, t + i * 0.2, hz(75) * 1.012, { gain: 0.05, decay: 0.4 });
      thump(k, o, t + i * 0.2, 88, 0.1, 0.1);
    }
  },
  /** Stone that light no longer holds: it splits once, from the inside, and something breathes in. */
  crack: (k, o, t, n) => {
    hiss(k, o, t, { freq: 2600, q: 0.7, gain: 0.34, attack: 0.001, decay: 0.045 });
    thump(k, o, t, 82, 0.36, 0.16);
    crackle(k, o, t + 0.04, { count: 5 + Math.min(4, n), span: 0.14, freq: 1500, gain: 0.3 });
    tone(k, o, t + 0.06, hz(44), { type: 'sawtooth', to: hz(56), bend: 0.42, gain: 0.12, attack: 0.16, decay: 0.3, lowpass: 1500 });
    hiss(k, o, t + 0.1, { freq: 420, to: 1700, q: 2, gain: 0.14, attack: 0.26, decay: 0.08 });
  },
  /** A beam of light carried round on old iron: the pivot groans, the ratchet falls. */
  lamp: (k, o, t) => {
    tone(k, o, t, 164, { type: 'sawtooth', to: 131, bend: 0.2, gain: 0.1, attack: 0.05, decay: 0.24, lowpass: 720 });
    [0, 0.075, 0.17].forEach((at, i) => {
      tone(k, o, t + at, 1680 - i * 240, { type: 'square', gain: 0.075, decay: 0.05, lowpass: 3200 });
      hiss(k, o, t + at, { freq: 3000, q: 3, gain: 0.08, attack: 0.001, decay: 0.025 });
    });
  },
  /** A match, and a wick that takes. */
  candle: (k, o, t) => { hiss(k, o, t, { type: 'highpass', freq: 4200, q: 0.5, gain: 0.12, attack: 0.002, decay: 0.07 }); hiss(k, o, t + 0.06, { freq: 760, to: 1500, q: 1.6, gain: 0.1, attack: 0.04, decay: 0.12 }); },
  /** The wick takes, and whoever died here has a voice again for one breath. */
  pyre: (k, o, t) => {
    hiss(k, o, t, { type: 'highpass', freq: 4200, q: 0.5, gain: 0.08, attack: 0.002, decay: 0.07 });
    choir(k, o, t + 0.04, 74, 0.16, 0.7);
    choir(k, o, t + 0.16, 78, 0.1, 0.7);
    // Its overtone, where no music is.
    tone(k, o, t + 0.1, hz(93), { gain: 0.045, attack: 0.16, decay: 0.7 });
  },
  /** Rays springing open: glass overtones that swell where other stone only cracks. */
  shine: (k, o, t, n) => {
    crackle(k, o, t, { count: 3, span: 0.06, freq: 1600, gain: 0.14 });
    for (const [m, g] of [[78, 0.1], [85, 0.075], [90, 0.055], [93, 0.035]] as const) for (const detune of [-9, 9]) tone(k, o, t + 0.01, hz(m), { gain: g * (n > 1 ? 1.15 : 1), attack: 0.11, decay: 0.6, detune });
  },
  /** Ash rubbed into a crack, twice, and the wound closes on a low chord. */
  mend: (k, o, t) => {
    for (const at of [0, 0.15]) hiss(k, o, t + at, { freq: 1500, to: 520, q: 0.9, gain: 0.24, attack: 0.045, decay: 0.09, rate: 0.7 });
    thump(k, o, t + 0.3, 82, 0.26, 0.2);
    for (const [m, g] of [[50, 0.13], [57, 0.1], [62, 0.09], [66, 0.06]] as const) tone(k, o, t + 0.3, hz(m), { type: 'triangle', gain: g, attack: 0.05, decay: 0.9 });
  },
  /** Claws on stone under a wooden box, and its rays shivering. */
  chest: (k, o, t) => {
    for (const at of [0, 0.07]) { tone(k, o, t + at, 190 - at * 500, { type: 'triangle', gain: 0.1, decay: 0.06 }); hiss(k, o, t + at, { freq: 1500, q: 2.4, gain: 0.07, decay: 0.03 }); }
    tone(k, o, t + 0.08, hz(93), { gain: 0.012, decay: 0.16 });
  },
  /** A fingertip on a pane. */
  glass: (k, o, t) => { tone(k, o, t, hz(86), { gain: 0.05, decay: 0.12 }); tone(k, o, t + 0.045, hz(93), { gain: 0.03, decay: 0.16 }); hiss(k, o, t, { freq: 3200, q: 2, gain: 0.03, decay: 0.03 }); },
  heavy: (k, o, t) => { thump(k, o, t + 0.08, 46, 0.36, 0.26); crackle(k, o, t + 0.09, { count: 3, span: 0.08, freq: 700, gain: 0.12 }); },
  flutter: (k, o, t) => { for (let i = 0; i < 5; i++) hiss(k, o, t + i * 0.03, { freq: 1900, q: 1.1, gain: 0.05, attack: 0.008, decay: 0.022 }); },
  windup: (k, o, t, n) => {
    // A second that wants to resolve and is not allowed to.
    tone(k, o, t, hz(57), { type: 'sawtooth', gain: 0.06, attack: 0.09, decay: 0.32, lowpass: 1100 });
    tone(k, o, t, hz(58), { type: 'sawtooth', gain: 0.05, attack: 0.12, decay: 0.3, lowpass: 1100 });
    // The same rub an octave up, thin and bright, where the music leaves room.
    for (const m of [81, 82]) tone(k, o, t + 0.02, hz(m), { type: 'sawtooth', gain: 0.032, attack: 0.08, decay: 0.28, lowpass: 3200 });
    if (n > 1) tone(k, o, t, hz(51), { type: 'sawtooth', gain: 0.05, attack: 0.09, decay: 0.34, lowpass: 800 });
  },
  swing: (k, o, t) => { hiss(k, o, t, { freq: 340, to: 1500, q: 1, gain: 0.26, attack: 0.05, decay: 0.12 }); thump(k, o, t + 0.075, 62, 0.28, 0.18); },
  chant: (k, o, t) => { for (const m of [62, 63, 69]) choir(k, o, t, m, 0.09, 0.32); hiss(k, o, t + 0.04, { freq: 1100, to: 3000, q: 1.6, gain: 0.26, attack: 0.05, decay: 0.2 }); },
  freeze: (k, o, t, n) => { crackle(k, o, t, { count: 4 + Math.min(4, n), span: 0.16, freq: 2100, gain: 0.17 }); tone(k, o, t + 0.02, hz(86), { to: hz(81), bend: 0.12, gain: 0.028, decay: 0.24 }); },
  wake: (k, o, t, n) => {
    crackle(k, o, t, { count: 6 + Math.min(4, n), span: 0.18, freq: 1000, gain: 0.26 });
    hiss(k, o, t + 0.03, { freq: 320, to: 850, q: 2.4, gain: 0.12, attack: 0.14, decay: 0.2 });
  },
  spawn: (k, o, t) => { hiss(k, o, t, { freq: 240, to: 1300, q: 1.7, gain: 0.19, attack: 0.24, decay: 0.12 }); tone(k, o, t, 74, { to: 104, bend: 0.3, gain: 0.17, attack: 0.18, decay: 0.24 }); },
  hurt: (k, o, t) => {
    thump(k, o, t, 44, 0.6, 0.38);
    hiss(k, o, t, { freq: 760, q: 0.6, gain: 0.3, decay: 0.12 });
    tone(k, o, t, hz(50), { type: 'sawtooth', gain: 0.1, to: hz(44), bend: 0.4, decay: 0.5, lowpass: 750 });
    tone(k, o, t, hz(56), { type: 'sawtooth', gain: 0.07, to: hz(50), bend: 0.4, decay: 0.42, lowpass: 900 });
  },
  heal: (k, o, t) => { chord(k, o, t, [62, 66, 69, 74], 0.07, 0.13, 1.4); hiss(k, o, t, { freq: 500, to: 1500, q: 0.7, gain: 0.07, attack: 0.15, decay: 0.4 }); },
  oil: (k, o, t) => { for (let i = 0; i < 3; i++) drop(k, o, t + i * 0.07, 330 + i * 95, 0.1); },
  lowOil: (k, o, t) => { hiss(k, o, t, { freq: 3400, q: 1.6, gain: 0.07, decay: 0.05 }); hiss(k, o, t + 0.09, { freq: 2700, q: 1.6, gain: 0.05, decay: 0.05 }); tone(k, o, t, hz(81), { gain: 0.022, decay: 0.12 }); },
  lampOut: (k, o, t) => {
    crackle(k, o, t, { count: 6, span: 0.24, freq: 3000, gain: 0.2 });
    hiss(k, o, t + 0.16, { freq: 2300, to: 300, q: 0.9, gain: 0.42, attack: 0.02, decay: 0.7 });
    bell(k, o, t + 0.2, hz(45), 0.24, 2.6);
  },
  ash: (k, o, t) => tone(k, o, t + 0.04, hz(86), { gain: 0.035, decay: 0.3 }),
  ignite: (k, o, t) => {
    hiss(k, o, t, { freq: 180, to: 1500, q: 0.6, gain: 0.38, attack: 0.07, decay: 0.6 });
    thump(k, o, t, 54, 0.26, 0.3);
    crackle(k, o, t + 0.16, { count: 9, span: 0.6, freq: 2500, gain: 0.13 });
    chord(k, o, t + 0.05, [57, 62, 66], 0.055, 0.15, 2.4);
  },
  snuff: (k, o, t) => { hiss(k, o, t, { freq: 2900, to: 240, q: 0.7, gain: 0.27, attack: 0.01, decay: 0.55 }); tone(k, o, t, hz(57), { to: hz(50), bend: 0.4, gain: 0.1, decay: 0.55 }); },
  stairs: (k, o, t) => {
    hiss(k, o, t, { type: 'lowpass', freq: 380, q: 3, gain: 0.42, attack: 0.1, decay: 0.8, rate: 0.4 });
    crackle(k, o, t + 0.05, { count: 12, span: 0.7, freq: 700, gain: 0.26 });
    chord(k, o, t + 0.22, [62, 69, 74, 78], 0.12, 0.17, 2.8);
  },
  pickup: (k, o, t) => chord(k, o, t, [74, 81], 0.06, 0.12, 0.7),
  treasure: (k, o, t) => chord(k, o, t, [69, 74, 78, 81], 0.065, 0.13, 1.4),
  tool: (k, o, t) => { hiss(k, o, t, { freq: 600, to: 3000, q: 1.1, gain: 0.16, attack: 0.02, decay: 0.16 }); tone(k, o, t + 0.02, hz(69), { type: 'triangle', to: hz(81), bend: 0.12, gain: 0.08, decay: 0.24 }); },
  flare: (k, o, t) => { hiss(k, o, t, { type: 'highpass', freq: 2300, q: 0.6, gain: 0.13, attack: 0.01, decay: 0.6 }); hiss(k, o, t, { freq: 420, to: 1300, q: 0.6, gain: 0.2, attack: 0.03, decay: 0.3 }); },
  fade: (k, o, t) => hiss(k, o, t, { freq: 1500, to: 300, q: 0.8, gain: 0.1, attack: 0.02, decay: 0.4 }),
  gather: (k, o, t) => {
    // A horn from under the floor.
    for (const [m, g] of [[38, 0.16], [39, 0.075], [45, 0.09]] as const) tone(k, o, t, hz(m), { type: 'sawtooth', gain: g, attack: 0.32, decay: 1.5, lowpass: 420 });
    // Its breath, high enough to be heard over any music.
    for (const [m, g] of [[62, 0.05], [63, 0.03], [69, 0.035]] as const) tone(k, o, t + 0.05, hz(m), { type: 'sawtooth', gain: g, attack: 0.36, decay: 1.3, lowpass: 2400 });
    hiss(k, o, t, { freq: 180, q: 0.8, gain: 0.16, attack: 0.4, decay: 1 });
    hiss(k, o, t + 0.1, { freq: 1500, q: 1.2, gain: 0.07, attack: 0.4, decay: 0.8 });
  },
  relic: (k, o, t) => chord(k, o, t, [81, 86], 0.05, 0.065, 0.9),
  toll: (k, o, t) => { bell(k, o, t, hz(38), 0.62, 4.5); thump(k, o, t, 48, 0.3, 0.3); },
  raise: (k, o, t) => { crackle(k, o, t, { count: 13, span: 0.4, freq: 520, gain: 0.36, decay: 0.05 }); tone(k, o, t, 62, { to: 98, bend: 0.4, gain: 0.2, attack: 0.1, decay: 0.42 }); },
  wrath: (k, o, t) => { for (const m of [50, 56, 62, 65]) choir(k, o, t, m, 0.12, 0.7); thump(k, o, t, 42, 0.44, 0.6); },
  tideHigh: (k, o, t) => {
    tone(k, o, t, 42, { to: 128, bend: 0.9, gain: 0.34, attack: 0.1, decay: 1.2 });
    hiss(k, o, t, { freq: 180, to: 2400, q: 0.7, gain: 0.3, attack: 0.6, decay: 0.8 });
    for (const m of [50, 51, 57]) choir(k, o, t + 0.2, m, 0.1, 1.1, true);
  },
  tideLow: (k, o, t) => {
    tone(k, o, t, 128, { to: 38, bend: 0.9, gain: 0.34, attack: 0.03, decay: 1.3 });
    hiss(k, o, t, { freq: 2300, to: 160, q: 0.7, gain: 0.3, attack: 0.05, decay: 1.1 });
    for (const m of [50, 57, 62]) choir(k, o, t + 0.2, m, 0.1, 1.1);
  },
  omen: (k, o, t) => { bell(k, o, t, hz(51), 0.24, 1.8); tone(k, o, t, hz(57), { gain: 0.09, attack: 0.05, decay: 0.8 }); },
  sextonRise: (k, o, t) => {
    // Three heaves out of the grave, each with the dead men's bells shaken, then the great one.
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.46;
      thump(k, o, at, 50 - i * 4, 0.4, 0.34);
      hiss(k, o, at, { type: 'lowpass', freq: 460, q: 2, gain: 0.3, attack: 0.04, decay: 0.3, rate: 0.5 });
      crackle(k, o, at, { count: 9, span: 0.3, freq: 620, gain: 0.3, decay: 0.05 });
      bell(k, o, at + 0.06, hz(74 - i * 5), 0.06, 0.9, 5);
    }
    bell(k, o, t + 1.4, hz(38), 0.6, 4.2);
    bell(k, o, t + 1.42, hz(45), 0.2, 3.2);
  },
  saintsDescend: (k, o, t) => {
    // Two voices a step apart, falling into a fifth as the feet touch down.
    for (const [a, b] of [[74, 69], [75, 62]] as const) { choir(k, o, t, a, 0.1, 0.9, true); choir(k, o, t + 0.85, b, 0.13, 1.3); }
    hiss(k, o, t, { freq: 3400, to: 700, q: 0.8, gain: 0.13, attack: 0.5, decay: 0.7 });
    thump(k, o, t + 1.05, 46, 0.42, 0.4);
    bell(k, o, t + 1.05, hz(50), 0.3, 3.4);
    bell(k, o, t + 1.12, hz(57), 0.2, 3);
  },
  sunRise: (k, o, t) => {
    tone(k, o, t, 34, { to: 73, bend: 1.4, gain: 0.4, attack: 0.3, decay: 1.7 });
    hiss(k, o, t, { type: 'lowpass', freq: 240, to: 1700, q: 1, gain: 0.34, attack: 1, decay: 0.7 });
    for (let i = 0; i < 9; i++) drop(k, o, t + 0.2 + i * 0.13, 300 + ((i * 137) % 420), 0.05);
    for (const m of [38, 45, 50, 56]) choir(k, o, t + 0.5, m, 0.1, 1.5, true);
    thump(k, o, t + 1.43, 36, 0.55, 0.8);
    bell(k, o, t + 1.43, hz(38), 0.42, 4);
  },
  sextonDeath: (k, o, t) => {
    // Every bell he stole comes loose, and the earth closes.
    thump(k, o, t, 42, 0.5, 0.6);
    [81, 78, 74, 69, 66, 62, 57].forEach((m, i) => bell(k, o, t + 0.1 + i * 0.17, hz(m), 0.13, 1.8 + i * 0.25, 5));
    hiss(k, o, t + 0.65, { type: 'lowpass', freq: 420, q: 2, gain: 0.36, attack: 0.3, decay: 1.3, rate: 0.45 });
    crackle(k, o, t + 0.65, { count: 20, span: 1.3, freq: 560, gain: 0.32, decay: 0.06 });
    bell(k, o, t + 1.45, hz(38), 0.5, 4.5);
  },
  saintDeath: (k, o, t) => {
    thump(k, o, t, 44, 0.44, 0.5);
    crackle(k, o, t, { count: 14, span: 0.5, freq: 2600, gain: 0.24 });
    for (const [m, at] of [[62, 0], [69, 0.25], [74, 0.5], [81, 0.8]] as const) choir(k, o, t + 0.1 + at, m, 0.1, 1.2);
    hiss(k, o, t + 0.2, { freq: 700, to: 4200, q: 0.7, gain: 0.15, attack: 0.9, decay: 1 });
    chord(k, o, t + 1.2, [74, 81, 86], 0.16, 0.12, 2.8);
  },
  sunDeath: (k, o, t) => {
    // Pressure for a second, then the blast on the same instant as the picture, then daylight.
    const blast = t + (BOSS.death * BOSS.blast) / 1000;
    tone(k, o, t, 55, { type: 'sawtooth', to: 165, bend: 1.05, gain: 0.16, attack: 0.5, decay: 0.62, lowpass: 900 });
    hiss(k, o, t, { freq: 260, to: 3000, q: 0.9, gain: 0.26, attack: 0.95, decay: 0.14 });
    crackle(k, o, t + 0.1, { count: 18, span: 0.95, freq: 1500, gain: 0.3 });
    thump(k, o, blast, 32, 0.75, 1.3);
    hiss(k, o, blast, { freq: 2200, to: 110, q: 0.5, gain: 0.42, attack: 0.01, decay: 1.8 });
    chord(k, o, blast + 0.35, [50, 57, 62, 66, 69, 74, 78], 0.12, 0.19, 4);
    for (const m of [50, 57, 62, 66]) choir(k, o, blast + 0.5, m, 0.08, 2.2);
  },
  mourn: (k, o, t) => {
    choir(k, o, t, 70, 0.11, 0.8);
    choir(k, o, t + 0.05, 69, 0.11, 0.8);
    for (const m of [50, 53, 56, 62]) choir(k, o, t + 0.85, m, 0.12, 0.9);
    thump(k, o, t + 0.9, 44, 0.42, 0.6);
  },
  turning: (k, o, t) => { for (let i = 0; i < 3; i++) { drop(k, o, t + i * 0.16, 260 - i * 40, 0.12); bell(k, o, t + i * 0.16, hz(56 - i), 0.12, 1.3, 4); } },
  death: (k, o, t) => {
    hiss(k, o, t, { freq: 1500, to: 120, q: 0.6, gain: 0.3, attack: 0.03, decay: 1.3 });
    [62, 57, 53, 50].forEach((m, i) => bell(k, o, t + 0.25 + i * 0.36, hz(m), 0.2, 2.8, 6));
    tone(k, o, t + 0.2, hz(26), { gain: 0.3, attack: 0.2, decay: 2.4 });
  },
  victory: (k, o, t) => { chord(k, o, t, [62, 66, 69, 74, 78, 81], 0.13, 0.17, 3.6); for (const m of [50, 57, 62, 66]) choir(k, o, t + 0.2, m, 0.09, 2.4); },
  chime: (k, o, t) => chord(k, o, t + 0.05, [81, 86], 0.1, 0.14, 1.6),
  enter: (k, o, t) => { thump(k, o, t, 40, 0.36, 0.6); hiss(k, o, t, { type: 'lowpass', freq: 300, q: 1, gain: 0.2, attack: 0.15, decay: 1 }); bell(k, o, t + 0.12, hz(50), 0.2, 2.8, 6); },
  deny: refuse,
  ui_deny: refuse,
  ui_hover: (k, o, t) => tone(k, o, t, hz(81), { gain: 0.03, decay: 0.05 }),
  ui_click: (k, o, t) => { tone(k, o, t, hz(74), { gain: 0.08, decay: 0.12 }); hiss(k, o, t, { freq: 2300, q: 1.2, gain: 0.07, decay: 0.03 }); },
  ui_back: (k, o, t) => { tone(k, o, t, hz(69), { gain: 0.07, decay: 0.1 }); tone(k, o, t + 0.05, hz(62), { gain: 0.06, decay: 0.12 }); },
  ui_open: (k, o, t) => { hiss(k, o, t, { freq: 600, to: 1500, q: 0.9, gain: 0.07, attack: 0.04, decay: 0.12 }); tone(k, o, t + 0.02, hz(62), { gain: 0.06, decay: 0.16 }); tone(k, o, t + 0.07, hz(69), { gain: 0.06, decay: 0.2 }); },
  // Two heartbeats and a cold tone over them. Nothing else in the game beats.
  ui_doom: (k, o, t) => {
    for (const at of [0, 0.17]) thump(k, o, t + at, at ? 62 : 74, 0.34, 0.13);
    for (const m of [75, 81]) tone(k, o, t + 0.02, hz(m), { type: 'triangle', gain: 0.05, attack: 0.03, decay: 0.42 });
  },
  ui_boon: (k, o, t) => { chord(k, o, t, [62, 69, 74, 78], 0.08, 0.15, 2.2); hiss(k, o, t, { freq: 400, to: 1900, q: 0.7, gain: 0.1, attack: 0.2, decay: 0.4 }); },
};
