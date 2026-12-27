/** Public API of the audio engine. Other folders import only from here. */
import { buildAudio } from './engine';
import type { GameAudio } from './types';

export type { GameAudio, MusicScene, UiSound, Volumes } from './types';

/** Silent until unlock() is called from a user gesture. Never throws when the device has no audio. */
export const createAudio = (): GameAudio => buildAudio();
