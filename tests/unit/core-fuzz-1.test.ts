import { test } from 'vitest';
import { fuzz } from './core-fuzzing';

test('random starts 0-99 keep every invariant, and previews are the outcome', () => { fuzz(0, 100); }, 60_000);
