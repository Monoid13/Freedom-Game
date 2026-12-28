import { test } from 'vitest';
import { fuzz } from './core-fuzzing';

test.each([0, 50])('50 random starts from %i keep every invariant, and previews are the outcome', (from) => { fuzz(from, from + 50); }, 60_000);
