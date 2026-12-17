/**
 * (7.36.0, not-fixed item 5) A locked plan's month from the pension in a tax year, on every way: its plan document's year in
 * that year's money, by the price rises entered for each tax year (the plan's assumption only for a year with none entered,
 * and said so). One reader (src/reading/planPrices.js planMonthOfYear) for History's Plan vs actual and This period, the
 * prices the Review raises the step by (pricesForTaxYear).
 *
 * On the base, Alex (Pots & Valves, locked September 2026) read in June 2028 with 3% entered for 2027/28: History's plan column
 * said £2,506 a month (its plan of record, raised by a set 4% a year on its own model of the draw), This period £1,802 (the
 * document's year in April 2026 prices, no rise at all), while the Review raised the step by the rises entered (1.04 × 1.03).
 * Now History and This period both say £1,931: the document's £1,802 × 1.04 × 1.03. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { alexPlan } from './helpers/alexPots.js';
import { planMonthOf } from '../src/answers/plan/month.js';
import { ladderMonthsOf, yearRowHtml } from '../src/ui/planStartUi.js';
import { assumedRisesWords, pricesForTaxYear } from '../src/reading/planPrices.js';
import { planMonthOfYear } from '../src/reading/planMonth.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';
import { corpus, isLocked } from './helpers/heldCorpus.js';

const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;|&amp;#39;/g, '\'').replace(/\s+/g, ' ').trim();

function alex() {
  const plan = alexPlan('pots-and-valves');
  plan.decisionTool.taxYears['27/28'] = { ...defaultTaxYearConfig(), cpi: 0.03 };
  return plan;
}

describe('Alex on Pots & Valves, read in 2028/29 with a price rise entered for 2027/28', () => {
  const plan = alex();
  const row = plan.planDocument.timeline.find((r) => r.taxYear === '2028/29');
  const docMonth = ((+row.market || 0) + (+row.contract || 0)) / 12;

  it('the plan’s month is the document’s year in that year’s money, by the rises entered', () => {
    expect(Math.round(docMonth)).toBe(1802);
    expect(pricesForTaxYear(plan, 2028)).toBeCloseTo(1.04 * 1.03, 10);
    const M = planMonthOfYear(plan, 2028);
    expect(M.monthly).toBeCloseTo(docMonth * 1.04 * 1.03, 6);
    expect(Math.round(M.monthly)).toBe(1931);
    expect(M.assumed).toEqual([]);
  });

  it('History and This period say the same month', () => {
    const L = ladderMonthsOf(plan, { 2: [{ taxYear: '28/29', sipp: 1931 }] });
    expect(Math.round(L.of(2).monthly)).toBe(1931);
    const html = yearRowHtml(2, [{ taxYear: '28/29', sipp: 1931 }], { sippDraw: 2506 * 12, tax: 0, isaBalance: 0 }, null, 0, gbp, L.of(2));
    expect(text(html)).toContain('£1,931/mo');
    expect(text(html)).not.toContain('£2,506');
    expect(planMonthOf(plan, '28/29', '2028-06')).toEqual({ month: 'June 2028', amount: '£1,931' });
    expect(text(L.hint)).toBe('The plan\'s month is what it takes from your pension before tax, in each tax year\'s money: the plan\'s figures are at April 2026 prices, raised with the price rises entered for each tax year.');
  });

  it('a year whose rise is assumed, none being entered, says so', () => {
    const M = planMonthOfYear(plan, 2029);
    expect(M.assumed).toEqual(['2028/29']);
    expect(assumedRisesWords(M)).toBe('The rise for 2028/29 is assumed at 4%, as none is entered for it.');
    const L = ladderMonthsOf(plan, { 3: [{ taxYear: '29/30', sipp: 1000 }] });
    expect(text(L.hint)).toContain('The rise for 2028/29 is assumed at 4%, as none is entered for it.');
  });

  it('the plan’s own first year: as before, its months', () => {
    expect(planMonthOf(plan, '26/27', '2026-12')).toEqual({ month: 'December 2026', amount: '£1,867' });
    expect(planMonthOfYear(plan, 2026).months).toBe(7);
  });
});

describe('every made-up locked plan: This period’s month moves only by the prices, or to the ladder’s on a ladder', () => {
  it('in its first tax year a Pots & Valves or Buckets plan says what it said', () => {
    for (const x of corpus()) {
      const plan = x.plan;
      if (!isLocked(plan) || !plan.planDocument || !Array.isArray(plan.planDocument.timeline)) continue;
      const way = (plan.stressTool && plan.stressTool.settings && plan.stressTool.settings.strategyId) || 'pots-and-valves';
      if (!['pots-and-valves', 'buckets-in-order'].includes(way)) continue;
      const fty = +plan.planDocument.timing.firstTaxYear;
      const key = String(fty % 100).padStart(2, '0') + '/' + String((fty + 1) % 100).padStart(2, '0');
      const row = plan.planDocument.timeline.find((r) => r && r.taxYear === fty + '/' + String((fty + 1) % 100).padStart(2, '0') && !r.lived);
      if (!row) continue;
      const M = planMonthOfYear(plan, fty);
      if (!M) continue;
      expect(M.prices, x.name).toBe(1);
      expect(planMonthOf(plan, key, fty + '-12').amount, x.name).toBe(gbp(M.monthly));
    }
  });
});
