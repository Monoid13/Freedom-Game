/**
 * The idea behind each station, as a turn that uses it. Forbid those turns and the station must become impossible:
 * that is how "no shortcut skips the idea" is proven, both in the workshop and in the tests.
 */
import { computeLight, creatureStates, isInverted } from '../src/core/index.ts';
import type { GameEvent, GameState, StepResult } from '../src/core/index.ts';

export type Uses = (before: GameState, r: StepResult) => boolean;
const any = (test: (e: GameEvent, s: GameState) => boolean): Uses => (s, r) => r.events.some((e) => test(e, s));
const died = (cause: string, kind?: string): Uses => any((e) => e.type === 'enemyDeath' && e.cause === cause && (!kind || e.kind === kind));
const lantern = (s: GameState): boolean => s.player.shutterOpen;

export const IDEAS = {
  /** A creature falls. */ pit: died('pit'),
  /** The blade kills. */ blade: died('strike'),
  /** Stone breaks on stone. */ crash: died('collide'),
  /** Creatures kill each other. */ betrayal: died('other'),
  /** A shoved creature comes to rest somewhere useful. */ rest: any((e) => e.type === 'shove' && e.result === 'moved'),
  /** The shutter closes. */ shutter: any((e) => e.type === 'shutter' && !e.open),
  /** A tool is used. */ tool: any((e) => e.type === 'tool'),
  /** A snuffer puts out a fire. */ snuffed: any((e) => e.type === 'brazier' && !e.lit),
  /** A brazier is lit. */ kindle: any((e) => e.type === 'brazier' && e.lit),
  /** You turn on the spot. */ turn: any((e) => e.type === 'playerFace'),
  /** The lantern burns. */ light: ((_, r) => lantern(r.state)) as Uses,
  /** A cantor's song kills. */ song: ((_, r) => r.events.some((e, i) => e.type === 'enemyDeath' && e.cause === 'other' && r.events.slice(0, i).some((o) => o.type === 'enemyStrike' && o.tiles.length > 3))) as Uses,
  /** A creature is pushed through a wall. */ wall: any((e, s) => e.type === 'shove' && s.enemies.find((o) => o.id === e.target)?.kind === 'wraith'),
  /** A blow that meets nobody carries the creature on. */ overreach: ((s, r) => r.events.some((e, i) => e.type === 'enemyMove' && r.events.slice(0, i).some((o) => o.type === 'enemyStrike' && o.id === e.id) && s.enemies.some((o) => o.id === e.id && o.windup))) as Uses,
  /** A saint is held or freed by where its twin stands in the light. */ twin: ((s, r) => { const a = creatureStates(s), t = s.enemies.filter((e) => e.kind === 'saintA' || e.kind === 'saintB'), l = computeLight(s); return t.length === 2 && r.ok && t.every((e) => l.lit[e.y * s.floor.width + e.x]) && t.some((e) => !a[e.id]!.stone); }) as Uses,
  /** You act while the tide is high. */ tide: ((s) => isInverted(s)) as Uses,
  /** A creature walks because you let it. */ lure: any((e) => e.type === 'enemyMove'),
};
export type Idea = keyof typeof IDEAS;

/** What each station cannot be finished without, by its id. */
export const STATION_IDEAS: Record<string, Idea[]> = {
  'the-long-slide': ['pit'],
  'turn-your-back': ['blade'],
  'what-the-flame-wants': ['blade'],
  'the-cell': ['rest', 'lure'],
  'the-ringer-at-the-door': ['lure'],
  'rest': ['rest'],
  'two-thirsts': ['blade', 'turn'],
  'the-narrow-vestry': ['lure', 'turn'],
  'wide-swing': ['betrayal'],
  'the-chain': ['tool', 'pit'],
  'its-own-night': ['blade', 'lure'],
  'behind-the-choir': ['rest', 'light'],
  'let-it-work': ['snuffed'],
  'ember-watch': ['lure', 'turn'],
  'no-wall-for-the-dead': ['wall', 'crash'],
  'two-haloes': ['twin', 'blade'],
  'a-cap-for-the-moon': ['tool', 'rest', 'crash'],
  'the-changeling': ['tool', 'rest'],
  'one-beam-down-two-halls': ['crash'],
  'the-masons-problem': ['rest', 'crash'],
  'the-overreach': ['overreach', 'crash', 'rest'],
  'raven-ink': ['tool', 'lure'],
  'the-quarry': ['wall', 'rest', 'crash'],
  'the-last-lamp': ['rest', 'crash'],
};
