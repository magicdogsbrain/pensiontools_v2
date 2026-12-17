/**
 * Alex's fixtures (tests/helpers/alexPots.js) are what buildAlex makes today, read as they were locked: the made-up Alex plans
 * were locked before 7.36.0, so their documents hold the State Pension's first tax year in whole months (a locked plan keeps
 * what it was locked with); the build is read here with that count put back (tests/helpers/spShareAsBefore.js), and with a
 * saved State Pension date's age said as the code before said it (tests/helpers/spDayAgeAsBefore.js). Everything else is
 * held byte for byte. Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync } from 'node:fs';
import { JO_OPEN } from './helpers/joOneAnswer.js';
import { buildAlex, ALEX_FILE, ALEX_BUCKETS_FILE } from './helpers/alexPots.js';
import { spDayAgeAsBefore } from './helpers/spDayAgeAsBefore.js';

describe('Alex\'s first tax year, set up as the planner sets it up', () => {
  it('the fixtures are what buildAlex makes today', () => {
    // (7.36.0, not-fixed item 3) a document locked today says the State Pension's age on its saved day ("65 and 8 months") where
    // the fixtures, locked before, say the age reached in its tax year: words only, read here as the code before said them
    const asBefore = (plan) => spDayAgeAsBefore(plan, JO_OPEN)(JSON.parse(JSON.stringify(plan)));
    expect(JSON.parse(readFileSync(ALEX_FILE, 'utf8'))).toEqual(asBefore(buildAlex()));
    expect(JSON.parse(readFileSync(ALEX_BUCKETS_FILE, 'utf8'))).toEqual(asBefore(buildAlex({ way: 'buckets-in-order' })));
  }, 120_000);
});
