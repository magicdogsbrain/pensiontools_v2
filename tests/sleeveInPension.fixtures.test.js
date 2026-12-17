/**
 * Alex's fixtures (tests/helpers/alexPots.js) are what buildAlex makes today, read as they were locked: the made-up Alex plans
 * were locked before 7.36.0, so their documents hold the State Pension's first tax year in whole months (a locked plan keeps
 * what it was locked with); the build is read here with that count put back (tests/helpers/spShareAsBefore.js). Everything
 * else is held byte for byte. Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync } from 'node:fs';
import { buildAlex, ALEX_FILE, ALEX_BUCKETS_FILE } from './helpers/alexPots.js';
import { buildAsStamped } from './helpers/fixtureStamp.js';

describe('Alex\'s first tax year, set up as the planner sets it up', () => {
  it('the fixtures are what buildAlex makes today', () => {
    // (the fixtures keep the version they were locked under: tests/helpers/fixtureStamp.js)
    const pots = JSON.parse(readFileSync(ALEX_FILE, 'utf8')), buckets = JSON.parse(readFileSync(ALEX_BUCKETS_FILE, 'utf8'));
    expect(pots).toEqual(buildAsStamped(buildAlex(), pots));
    expect(buckets).toEqual(buildAsStamped(buildAlex({ way: 'buckets-in-order' }), buckets));
  }, 120_000);
});
