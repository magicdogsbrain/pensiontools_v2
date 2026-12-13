/**
 * Finding 24 (7.20.0): what "lasts" means for each plan alone in "Your household" is what that plan's own page says. Until
 * 7.20.0 the household's rows for each plan said "lasts in 9 futures out of 10" with no age and no word on what was counted,
 * while each plan's page said its own count "to {age}" beside a weighted headline — the two read as different answers. Now
 * each plan's row is its page's count of futures to the age it is tested to, says that age, and the household's figure says
 * what it counts. The couple fixtures (09 and 10, made up), at the corpus day.
 */
import { describe, it, expect } from 'vitest';
import { runHousehold } from '../../../src/answers/plan/householdRun.js';
import { lastsOf } from '../../../src/answers/plan/lastsRun.js';
import { householdVerdictOf } from '../../../src/answers/plan/household.js';
import { effectiveStressSettings } from '../../../src/services/PlanReading.js';
import { planEndAgeOf } from '../../../src/services/PlanTiming.js';
import { corpus, entryOf, TODAY, noon } from './_plans.js';

describe('finding 24: each plan alone in the household is its own page\'s count, to the age its page says', () => {
  const C = corpus();
  const a = entryOf(C['09-couple-a']).plan, b = entryOf(C['10-couple-b']).plan;
  const now = noon(TODAY);
  it('the rows for each plan are the share of futures its own page counts, and name the age it is counted to', () => {
    const h = runHousehold(a, b, { today: TODAY });
    const la = lastsOf(a, { today: TODAY }), lb = lastsOf(b, { today: TODAY });
    expect(h.own.combined.successA).toBeCloseTo(la.a.share, 6);
    expect(h.own.combined.successB).toBeCloseTo(lb.a.share, 6);
    const ends = { a: planEndAgeOf(effectiveStressSettings(a, { now }), now), b: planEndAgeOf(effectiveStressSettings(b, { now }), now) };
    const v = householdVerdictOf({ combined: h.own.combined, lasts: h.lasts }, { a: 'Alex', b: 'Sam' }, h.offsets, ends);
    const row = (id) => v.rows.find((r) => r.id === id);
    expect(row('a').to).toBe(String(ends.a));
    expect(row('b').to).toBe(String(ends.b));
    expect(row('a').pct).toBe(String(Math.round(la.a.share * 1000) / 10).replace(/\.0$/, ''));
    expect(['weighted', 'pooled']).toContain(v.counts);
  }, 120000);
});
