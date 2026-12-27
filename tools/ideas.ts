/**
 * The idea behind each station, as a turn that uses it. Forbid those turns and the station must become impossible:
 * that is how "no shortcut skips the idea" is proven, both in the workshop and in the tests.
 */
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
  /** A creature walks because you let it. */ lure: any((e) => e.type === 'enemyMove'),
};
export type Idea = keyof typeof IDEAS;

/** What each station cannot be finished without, in the order of STATIONS. */
export const STATION_IDEAS: Idea[][] = [
  ['pit'], // The Long Slide
  ['blade'], // Turn Your Back
  ['blade'], // What the Flame Wants
  ['rest', 'lure'], // The Cell
  ['lure'], // The Ringer at the Door
  ['rest'], // Rest
  ['blade', 'turn'], // Two Thirsts
  ['lure', 'turn'], // The Narrow Vestry
  ['betrayal'], // Wide Swing
  ['tool', 'pit'], // The Chain
  ['rest', 'crash'], // Its Own Night
  ['rest', 'light'], // Behind the Choir
  ['snuffed'], // Let It Work
  ['lure', 'turn'], // Ember Watch
  ['wall', 'crash'], // No Wall for the Dead
  ['rest', 'crash'], // Three and a Moon
  ['tool', 'rest', 'crash'], // A Cap for the Moon
  ['tool', 'rest'], // The Changeling
  ['crash'], // One Beam Down Two Halls
  ['rest', 'crash'], // The Mason's Problem
  ['rest', 'pit'], // Stepping Stones
  ['tool', 'lure'], // Raven Ink
  ['wall', 'rest', 'crash'], // The Quarry
  ['rest', 'crash'], // The Last Lamp
];
