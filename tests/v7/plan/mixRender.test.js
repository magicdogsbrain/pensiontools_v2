/**
 * "The mix": the paths a change of mix may write are exactly the design's (way-and-mix.md 3.3).
 */
import { describe, it, expect } from 'vitest';
import { MIX_WRITES } from '../../../src/answers/plan/schema.js';

describe('the mix\'s writes', () => {
  it('the declared paths of the mix are exactly the design\'s (way-and-mix.md 3.3)', () => {
    expect(MIX_WRITES).toEqual(['equityMin', 'bondMin', 'cashTarget', 'diversifierStart', 'subAsset', 'allocMode', 'taggedFunds', 'isaBalance', 'equityGlideEnabled', 'glideEndgame', 'strategyState'].map((k) => 'stressTool.settings.' + k));
  });
});
