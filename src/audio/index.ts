/** Public API of the audio engine. Other folders import only from here. */
import type { GameAudio } from './types';

export type { GameAudio, MusicScene, UiSound, Volumes } from './types';

export function createAudio(): GameAudio {
  return { unlock() {}, onEvents() {}, ui() {}, setMusic() {}, setVolumes() {}, suspend() {}, resume() {} };
}
