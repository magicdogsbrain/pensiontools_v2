/**
 * (the income and age round) Pots & Valves shares each year between the pension and the ISA: the one reader gives the year's
 * income in all in that year's money and no month from the pension, and nothing reads the plan document's row in its place.
 * As it stood before:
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
  // (the income and age round) Pots & Valves shares each year between the pension and the ISA: the plan fixes the year's income,
  // not a month from the pension, so the one reader gives the year in all (from the one test's own run, in that year's money)
  // and no month; the document's row (the middle future, cut where that future is cut) is read nowhere
  it('the plan’s year in all is in that year’s money, by the rises entered; no month from the pension', () => {
    expect(pricesForTaxYear(plan, 2028)).toBeCloseTo(1.04 * 1.03, 10);
    const M = planMonthOfYear(plan, 2028);
    expect(M.monthly).toBeNull();
    expect(M.shares).toBe('pensionAndIsa');
    expect(M.prices).toBeCloseTo(1.04 * 1.03, 10);
    expect(M.assumed).toEqual([]);
    // the same year with no rise entered for 2027/28 (4% assumed): the year in all moves by the prices alone
    const A = planMonthOfYear(alexPlan('pots-and-valves'), 2028);
    expect(M.all / A.all).toBeCloseTo(1.03 / 1.04, 6);
  });

  it('History sets the records’ income in all against the plan’s, like with like; the retired month page says no month', () => {
    const M = planMonthOfYear(plan, 2028);
    const L = ladderMonthsOf(plan, { 2: [{ taxYear: '28/29', sipp: 1500, isa: 300, other: 0, state: 0 }] });
    expect(L.of(2).monthly).toBeNull();
    const html = yearRowHtml(2, [{ taxYear: '28/29', sipp: 1500, isa: 300 }], { sippDraw: 2506 * 12, tax: 0, isaBalance: 0 }, null, 0, gbp, L.of(2));
    // after tax against after tax: the plan's month after tax, and all the records hold less the tax they hold (none here)
    expect(text(html)).toContain(gbp(M.afterMonthly) + '/mo (all income, after tax)');
    expect(text(html)).toContain('£1,800/mo (all income, after tax,');
    expect(text(html)).not.toContain('£2,506');
    expect(planMonthOf(plan, '28/29', '2028-06')).toBeNull();
    expect(text(L.hint)).toContain('The plan\'s figures are at April 2026 prices, raised with the price rises entered for each tax year.');
    expect(text(L.hint)).toContain('Your plan’s income for 2028/29 is ' + gbp(M.all) + ' a year before tax');
    expect(text(L.hint)).not.toMatch(/what it takes from your pension/);
  });

  it('a year whose rise is assumed, none being entered, says so', () => {
    // (2029/30 and 2030/31 take nothing from the pots in this run: the reader has no year for them, as for every way)
    const M = planMonthOfYear(plan, 2031);
    expect(M.assumed).toEqual(['2028/29', '2029/30', '2030/31']);
    expect(assumedRisesWords(M)).toBe('No price rises are entered for 2028/29, 2029/30 and 2030/31, so each is assumed at 4%.');
    expect(assumedRisesWords({ assumed: ['2025/26'], cpi: 0.04 })).toBe('No price rise is entered for 2025/26, so it is assumed at 4%.');
    const L = ladderMonthsOf(plan, { 5: [{ taxYear: '31/32', sipp: 1000 }] });
    expect(text(L.hint)).toContain('No price rises are entered for 2028/29, 2029/30 and 2030/31, so each is assumed at 4%.');
  });

  it('the plan’s own first year: no month from the pension either', () => {
    expect(planMonthOfYear(plan, 2026).shares).toBe('pensionAndIsa');
    expect(planMonthOf(plan, '26/27', '2026-12')).toBeNull();
  });
});

describe('every made-up locked plan: a month from the pension only where the plan fixes one', () => {
  it('a Pots & Valves or Buckets plan in its first tax year: no month where it shares the year with the ISA, else the one month', () => {
    for (const x of corpus()) {
      const plan = x.plan;
      if (!isLocked(plan) || !plan.planDocument || !Array.isArray(plan.planDocument.timeline)) continue;
      const way = (plan.stressTool && plan.stressTool.settings && plan.stressTool.settings.strategyId) || 'pots-and-valves';
      if (!['pots-and-valves', 'buckets-in-order'].includes(way)) continue;
      const fty = +plan.planDocument.timing.firstTaxYear;
      const key = String(fty % 100).padStart(2, '0') + '/' + String((fty + 1) % 100).padStart(2, '0');
      const M = planMonthOfYear(plan, fty);
      if (!M) continue;
      expect(M.prices, x.name).toBe(1);
      if (M.shares) { expect(M.monthly, x.name).toBeNull(); expect(planMonthOf(plan, key, fty + '-12'), x.name).toBeNull(); }
      else expect(planMonthOf(plan, key, fty + '-12').amount, x.name).toBe(gbp(M.monthly));
    }
  });
});
