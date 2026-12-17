/**
 * The ladder + rotation's later years, said the same on the Review as in the plan document (F1b, item 4). Every person and
 * figure here is made up.
 *
 * Jo (tests/helpers/joHeld.js) draws on the gilt ladder with rotation and holds shares beside her gilts, so the Review sets
 * what her plan holds today beside what she holds. It said her plan holds "its gilts ... and the money left over, kept in
 * cash", while the plan document's table pays her later years "from the market" and says why under it: the rungs for those
 * years are sold for shares if shares fall far enough. The Review now says that rule in the document's own sentence. What
 * the plan holds today is unchanged: the rungs for every year to come, and the money left over in cash, as the test on
 * "If you held what your plan holds" counts them.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, withMonth, reviewPage, JO_NOW } from './helpers/joHeld.js';
import { rotationRuleOf } from '../src/services/PlanDocument.js';
import { rotationRowsOf } from '../src/ui/components/PlanDocumentView.js';

describe('one sentence for the rotation’s later years', () => {
  it('the Review says the plan document’s rule where it says what the plan holds today', async () => {
    const plan = withMonth(joPlan(), { total: 430000, cash: 20000, shares: 150000 });
    const rule = rotationRuleOf(plan.planDocument);
    expect(rule).not.toBeNull();
    const words = rule.words();
    expect(words).toMatch(/^From age \d+, each later year is paid by the rung bought for it, unless shares fall \d+% below their high: then the rungs for those years are sold for shares, and those years are paid from the shares instead\./);
    // the document's table says the same sentence (with where the rung shows, when it pays in the middle future)
    expect(rotationRowsOf(plan.planDocument).words.replace(', shown under "By contract"', '')).toBe(words);
    const R = await reviewPage(plan, { now: JO_NOW, mcRuns: 40, stride: 12 });
    const said = R.doc.querySelector('[data-rv-held="1"]') ? R.text : '';
    expect(said).toContain('Today your plan holds its gilts');
    expect(R.text).toContain(words);
    expect(R.text.indexOf(words)).toBeGreaterThan(R.text.indexOf('Today your plan holds its gilts'));
  }, 300_000);
});
