import type { GameEvent, GameState, Stratum } from '../core/index';

export type UiSound = 'hover' | 'click' | 'back' | 'open' | 'deny' | 'boon'
  /** The action under the pointer would be the last one. */
  | 'doom';
export type MusicScene = 'title' | Stratum | 'boss' | 'dead'
  /** The two endings: a dawn that never moves on, and an evening. */
  | 'won' | 'dusk';
export interface Volumes { master: number; music: number; sfx: number }

export interface GameAudio {
  /** Call from a user gesture. Safe to call repeatedly. */
  unlock(): void;
  onEvents(events: GameEvent[], state: GameState): void;
  ui(kind: UiSound): void;
  /** intensity 0..1 brings in more layers. */
  setMusic(scene: MusicScene | null, intensity?: number): void;
  setVolumes(v: Volumes): void;
  suspend(): void;
  resume(): void;
}
