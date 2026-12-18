/**
 * "In November your plan takes £X before tax from your pension" (Month by month, before the tax year is set up) on a plan
 * locked part way through a tax year. The plan document's first row holds what the plan pays in the months that year has
 * (services/PaidYear.js: year 0 pays for its months), so the month is that row over its months, never over twelve.
 * Fictional person only (Kim, 66), the parity fixture's draft, locked here on 16 November 2026: 5 payments, November to March.
 * (the income and age round) Her way shares each year between the pension and the ISA, so no month from the pension is said.
 */
import { pricesForTaxYear } from '../../../src/reading/planPrices.js';
import { describe, it, expect } from 'vitest';
import { FIXTURES, PARITY_DAY } from '../../../e2e/parity/fixtures/plans.js';
import { upgradeScenario } from '../../../src/firebase/scenarioMigration.js';
import { applyPatch } from '../../../src/answers/plan/about.js';
import { lockPatch } from '../../../src/answers/plan/lock.js';
import { runForDocument } from '../../../src/answers/plan/lastsRun.js';
import { planMonthOf } from '../../../src/answers/plan/month.js';
import { pounds } from '../../../src/answers/plan/income.js';

const noon = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };

function lockedKim() {
  const f = FIXTURES.find((x) => x.key === 'retired-draft');
  const plan = upgradeScenario(JSON.parse(JSON.stringify(f.plans()[0])), { now: noon(PARITY_DAY) }).scenario;
  const run = runForDocument(plan, { today: PARITY_DAY });
  const lock = lockPatch(plan, { now: noon(PARITY_DAY), run, entries: [{ plan }] });
  expect(lock.ok).toBe(true);
  return applyPatch(plan, lock.patch);
}

describe('a plan locked in November: the month is the first row over its five months', () => {
  const plan = lockedKim();
  const doc = plan.planDocument;
  const row0 = doc.timeline.find((r) => r.taxYear === '2026/27');
  const row1 = doc.timeline.find((r) => r.taxYear === '2027/28');

  it('the document says year 0 has 5 months, and its row is for those months', () => {
    expect(doc.strategy.p.year0Months).toBe(5);
    expect(row0.market + row0.contract).toBeGreaterThan(0);
    // a whole year's row is far more than the part year's: 12 months against 5, less what the State Pension pays of the
    // whole year (7.36.0, one clock: Kim's law age is 66 and 8 months; the kept plan holds the next birthday, 67, in 2027/28,
    // where the answers' whole-year rounding took it as 66, already paid; the pots pay all of the five months and part of
    // the next year)
    expect((row1.market + row1.contract) / (row0.market + row0.contract)).toBeGreaterThan(1.5);
  });

  // (the income and age round) Kim's way shares each year between her pension and her ISA: the plan fixes the year's income,
  // not a month from the pension, so the month page says none, and the document's row (the middle future) is never read for it
  it('November and a whole year later: no month from the pension, and never the document’s row in its place', () => {
    expect(planMonthOf(plan, '26/27', '2026-11')).toBeNull();
    expect(planMonthOf(plan, '27/28', '2027-05')).toBeNull();
    expect(pricesForTaxYear(plan, 2027)).toBeGreaterThan(1);
  });
});
