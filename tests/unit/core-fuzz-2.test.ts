import { test } from 'vitest';
import { fuzz } from './core-fuzzing';

test('random starts 100-199 keep every invariant, and previews are the outcome', () => { fuzz(100, 200); }, 60_000);
