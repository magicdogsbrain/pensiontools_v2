/**
 * 7.9.0 "Try the bad years" on a plan's "Does it last?" (the build spec's §2.1, §6), drawn from states with made-up row results
 * (runStressRow's shape; the real runs are stressPanelRun.slow.test.js): before the press — the button, what is accepted with
 * Withdraw, the keep agreement's state and its link, no run; the press asks for the rows As planned first; the rows drawn in
 * short — each title and what it changes, ONE chance line (the weighted chance beside its fixed-age count) and ONE "runs out"
 * line, each beside the reference; when, how long and how much closed under "More about this line"; what still comes in
 * said once above the rows; no history figure, no banned word, nothing unfilled; "I accept this risk" asks on the screen, then ONE plan/amend with the row;
 * a locked ladder's rows not tried and said so; the held rows the keep agreement's state, never an accept. Fictional plans.
 */
import { describe, it, expect } from 'vitest';
import { stressKeyOf, stressAmendPatch } from '../../../src/answers/plan/stressPanel.js';
import { applyPatch } from '../../../src/answers/plan/about.js';
import { corpus, entryOf, TODAY } from './_plans.js';
import { asMoving } from './_alex.js';

const C = corpus();
const plan0 = (name, id) => { const p = JSON.parse(JSON.stringify(C[name])); if (id) p.id = id; return entryOf(p).plan; };
const AT = '2026-10-02T12:00:00.000Z';

/** The 7.8.0 render rule on a drawn panel (tests/v7/render/lastsRule.test.js, held here on the rows). */

const WORDS = (twentieths, fixedOf20, age = 97) => ({
  headline: `Counting how long people your age live, the money lasts as long as you do ${twentieths} times in 20.`,
  fixed: `If you live to ${age}, the money lasts that long in ${fixedOf20} of 20 futures we tried.`,
  floor: 'If the money ran out at 88, you would still have £12,500 a year after tax from the income you get anyway.',
  left: `If you live to ${age}, what is typically left then is £180,000 at today's prices. In the best 1 in 10 futures it is £640,000 or more.`,
  assumed: [], why: null
});
/** A made-up row result (runStressRow's shape) for `key`. */
const row = (key, id, { w = 0.9, f = 0.85, words = WORDS(18, 17), shortfall = { when: { typical: 88, worst: 84, worstLasts: false, count: 150, n: 1000, to: 103 }, howLong: { paid: 22, of: 31, count: 120 }, howMuch: 0.9 }, cuts = null, cutsOn = false, na = null } = {}) => (na ? { id, key, na, runs: 0, basis: { today: TODAY } } : {
  id, key, na: null, runs: 2, shortfall, ran: { family: true, cutsOn, cutPct: 20, months: 3 }, basis: { today: TODAY, strategyId: 'pots-and-valves' },
  a: { weighted: w, sumW: Math.round((1 - w) * 1000 * 1073741824), n: 1000, fixedAge: f, share: f, chancePct: f * 100, futures: 1000, planToAge: 97, weightToAge: 103, typicalLeft: 180000, badCaseLeft: 40000, goodCaseLeft: 640000,
    floor: { age: 88, yearly: 12500 }, cuts, level: 'balanced', verdict: w >= 0.85 ? 'yes' : 'no', lasts: w >= 0.85, failKind: 'ran-out', reason: null, words }
});

/** A state on #/plan/<id>/lasts with these rows held (as the effect files them), the reading refreshed as the plan source does. */

describe('the keep test folds into the bad years: information, never a to-do (replan §3, §6.4)', () => {
  const kept = () => {
    const raw = JSON.parse(JSON.stringify(C['20-locked-start-after-stop']));
    raw.holdings.lines.push({ asOf: '2026-09-01', contribution: null, kind: null, name: 'Example Shares plc', ocf: null, sedol: null, subClass: null, ticker: 'EXMPL', units: 100, value: 15000, wrapper: 'SIPP', keep: { as: 'mine', fundsGaps: true } });
    raw.id = 'SamKeeps20';
    // 7.12.0: read as Moving — living on a ladder, what is held counts as it is and there is no keep test
    return entryOf(asMoving(raw)).plan;
  };
  it('the keep confirm\'s second button says "Go back"', async () => {
    const { KEEPTEST } = await import('../../../src/v7/copy/keepTest.js');
    expect(KEEPTEST.acceptNo).toBe('Go back');
  });
});
