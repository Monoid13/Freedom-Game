import { test } from 'vitest';
import { fuzz } from './core-fuzzing';

test('random starts 200-299 keep every invariant, and previews are the outcome', () => { fuzz(200, 300); }, 60_000);
