import { expect, test } from 'vitest';
import * as core from '../../src/core/index';

test('core exposes its public API', () => {
  for (const name of ['newRun', 'step', 'legalActions', 'previewAction', 'computeLight', 'threatenedTiles', 'toolTargets'] as const) {
    expect(typeof core[name]).toBe('function');
  }
});
