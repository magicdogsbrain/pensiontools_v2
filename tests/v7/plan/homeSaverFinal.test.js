/**
 * A saving plan's home is not "ready" until its answer is the final one, and says so while it shows a first figure
 * (7.12.0; the round-3 walk of Jo, 33: straight after signing in the home read "23.5% of your pay in all (… £744 …)" while
 * What you pay in read "23% (… £728 …)" for the same plan — the home was showing the 100-futures first figure with nothing
 * to say so, and the page was marked ready). The same rule as What you pay in and "Does it last?" (select.js readyMark).
 */
import { describe, it, expect } from 'vitest';
import { HOME } from '../../../src/v7/copy/home.js';
import { SAVING } from '../../../src/v7/copy/saving.js';

describe('the home of a saving plan waits for the final answer', () => {
  it('no first figure is ever shown or said (lead4.md R6): the saver\'s run is one pass, and a first status is not kept', () => {
    expect(HOME.saver.first).toBeUndefined();
    expect(SAVING.verdict.first).toBeUndefined();
  });
});
