/**
 * The working spinner (7.3.0; research/v7/mockups/README.md, "The working spinner"): a ring of small bars filling as a run
 * goes, the count said only in the unit the run really counts, and a least time before the verdict shows.
 *
 *   - the words: "3 of 9 ways tried", "2 of 8 mixes tried", "1 of 4 tests run" — and, for a run whose steps are not something
 *     a person counts ("Does it last?" reports its two stages), only "Running futures…": never a number of futures the page
 *     does not have;
 *   - the least time: a run that ends at once still shows the ring for AT_LEAST_MS, and the verdict waits — on "Does it
 *     last?" (AtLeast), "How the money is taken" (its cards' figures) and "Which mix lasts best?" (the compare's cells);
 *   - a page opened on a verdict already there shows it at once.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { WORKING } from '../../../src/v7/copy/home.js';

afterEach(() => { vi.useRealTimers(); });

describe('the ring\'s words: a count only in the run\'s own unit', () => {
  it('the ring\'s words never count futures', () => {
    // "Does it last?" reports its two stages, not its futures: never "Running 2 futures… 0"
    for (const s of [WORKING.running, ...Object.values(WORKING.count)]) expect(s).not.toMatch(/\{\w+\}\s*futures|futures…\s*\{/);
  });
});

