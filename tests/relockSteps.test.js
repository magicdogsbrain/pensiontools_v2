/**
 * A plan locked again keeps its steps' worth (PlanTiming.stepsPricesYearOf, PlanTiming.priceRiseBetween).
 *
 * Made-up Sam (tests/helpers/samRelock.js): first tax year 2026/27, locked on 14 April 2026 with one step of £24,000 a year
 * (every pound taxed), each April set up with its own price rise entered (3%, 5%, 2%, 6%, 4%, 1.5% for 2026/27 to 2031/32),
 * unlocked and locked again on 20 March 2030 (tax year 2029/30) with the step at £27,000. The step was typed in 2029/30's
 * prices, so worked by hand:
 *   2029/30   £27,000                          (the plan document's "at March 2030 prices")
 *   2030/31   £27,000 × 1.06        = £28,620  (2029/30's rise)
 *   2031/32   £28,620 × 1.04        = £29,764.80
 * Before this change every figure was raised again from the plan's first tax year (× 1.03 × 1.05 × 1.02 = 1.103130 more):
 * £29,785 for 2029/30, £31,572 for 2030/31, £32,834 for 2031/32.
 * Every figure and person is made up.
 */
import { describe, it, expect } from 'vitest';
import { samPlan, SAM_RELOCK } from './helpers/samRelock.js';
import { at } from './helpers/joOneAnswer.js';
import { reviewPage } from './helpers/joHeld.js';
import { thisTaxYearOf, thisYearSentences } from '../src/reading/thisYear.js';
import { planMonthOfYear } from '../src/reading/planMonth.js';
import { planPricesOf, pricesForTaxYear } from '../src/reading/planPrices.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { stepSentence } from '../src/reading/where.js';
import { partText } from '../src/answers/shared/format.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { historyForEngine } from '../src/services/MonthFill.js';
import { ladderMonthsOf, yearRowHtml } from '../src/ui/planStartUi.js';
import { decisionAnchorYear, planYearOf } from '../src/services/PlanTiming.js';

const day = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0, 0);
const RELOCK_DAY = day(2030, 3, 20, 15), APRIL_2030 = day(2030, 4, 25), APRIL_2031 = day(2031, 4, 25);
const sentenceText = (s) => s.parts.map((p) => (typeof p === 'string' ? p : '£' + s.figures[p.key])).join('');
const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');

describe('Sam, locked again four tax years in: the step is in 2029/30’s prices', () => {
  it('the plan document names the prices of the lock, and the step beside it is the step typed', () => {
    const plan = samPlan(RELOCK_DAY);
    const r = at(RELOCK_DAY, () => {
      const steps = incomeStepsOf(plan, { now: RELOCK_DAY }).steps;
      const st = stepSentence(whereAmIFor(plan, { now: RELOCK_DAY }), steps);
      return { prices: planPricesOf(plan, { now: RELOCK_DAY }), step: st ? st.parts.map((p) => partText(p, st.figures)).join('') : null };
    });
    expect(r.prices).toEqual({ since: '2030-03', words: 'at March 2030 prices', year: 2029 });
    expect(r.step).toContain('Income step 1 of 1: £27,000 a year before tax at March 2030 prices');
  });

  it('the year it was locked in: "Your plan sets out" is the step as typed, £27,000 (it said £29,785)', () => {
    const plan = samPlan(RELOCK_DAY);
    const ty = at(RELOCK_DAY, () => thisTaxYearOf(plan, { now: RELOCK_DAY }));
    expect(ty.key).toBe('29/30');
    expect(ty.planSays.stored).toBe(27000);
    const said = thisYearSentences(ty).map(sentenceText).join(' ');
    expect(said).toContain('Your plan sets out £27000 a year before tax.');
    expect(at(RELOCK_DAY, () => pricesForTaxYear(plan, 2029, { now: RELOCK_DAY }))).toBe(1);
  });

  it('2030/31: the set-up takes £28,620, the Review and the month say £2,385 a month', async () => {
    const plan = samPlan(APRIL_2030);
    const cfg = plan.decisionTool.taxYears['30/31'];
    expect(cfg.yearSetupComplete).toBe(true);
    expect(Math.round(cfg.confirmedSalary)).toBe(28620);
    expect(Math.round(cfg.planSaid)).toBe(28620);
    const M = at(APRIL_2030, () => planMonthOfYear(plan, 2030, { now: APRIL_2030 }));
    expect(M.monthly).toBeCloseTo(2385, 6);
    expect(M.words).toBe('at March 2030 prices');
    const R = await reviewPage(plan, { now: APRIL_2030, mcRuns: 20, stride: 36 });
    expect(R.text).toContain('In this tax year\'s money (2030/31), this year\'s income step is £2,385 a month before tax');
    expect(R.text).not.toContain('£2,631');
  }, 120_000);

  it('2031/32: the set-up takes £29,765 (£29,764.80), the Review and the month say £2,480 a month', async () => {
    const plan = samPlan(APRIL_2031);
    expect(Math.round(plan.decisionTool.taxYears['31/32'].confirmedSalary)).toBe(29765);
    const M = at(APRIL_2031, () => planMonthOfYear(plan, 2031, { now: APRIL_2031 }));
    expect(M.monthly).toBeCloseTo(29764.8 / 12, 6);
    const R = await reviewPage(plan, { now: APRIL_2031, mcRuns: 20, stride: 36 });
    expect(R.text).toContain('In this tax year\'s money (2031/32), this year\'s income step is £2,480 a month before tax');
  }, 120_000);

  it('the month worked out with no figure set up raises the step from the year it was locked, not the plan’s first', () => {
    const plan = samPlan(APRIL_2030);
    const r = at(APRIL_2030, () => {
      const I = monthInputsOf(plan, { now: APRIL_2030 });
      const taxYears = { ...I.taxYears, '30/31': { ...I.taxYears['30/31'], confirmedSalary: 0 } };
      const last = I.history[I.history.length - 1];
      const d = decideMonth({ ...I, taxYears }, '2030-05', { equity: 0, bond: +last.bond, cash: +last.cash, isa: 0, diversifier: 0, gia: 0 }, { taxYears });
      return { pricesYear: I.stepsPricesYear, target: d.calculationDetails && d.calculationDetails.inputs && d.calculationDetails.inputs.targetGross };
    });
    expect(r.pricesYear).toBe(2029);
    expect(Math.round(r.target)).toBe(28620);
  });

  it('the set-up says what its figure was raised from: the prices of the lock', () => {
    const plan = samPlan(APRIL_2030);
    const cfg = plan.decisionTool.taxYears['30/31'];
    expect(cfg.yearSetupComplete).toBe(true);
    // the words the set-up and the ladder card say (src/v7/copy/month.js, LadderPosition.setUpAgainstPlanWords)
    return import('../src/services/TaxYearSetUp.js').then(({ wizardDataFrom, scheduleLeadKeyOf }) => {
      const ctx = at(APRIL_2030, () => {
        const I = monthInputsOf(plan, { now: APRIL_2030 });
        return wizardDataFrom('2030-04', { settings: I.settings, stressSettings: I.stressSettings, existingConfig: { ...plan.decisionTool.taxYears['30/31'], yearSetupComplete: false }, allTaxYears: I.taxYears, statePensionInfo: null, now: APRIL_2030, history: I.history });
      });
      expect(ctx.pricesYear).toBe(2029);
      expect(ctx.pricesSince).toBe('March 2030');
      expect(ctx.suggestedSalary).toBe(28620);
      expect(ctx.suggestionSource).toBe("budget-schedule");
      expect(scheduleLeadKeyOf(ctx)).toBe('scheduleLeadPricesSince');
    });
  });

  it('History: a year lived under the earlier plan shows the month its records were worked out on, never this plan’s', () => {
    const plan = samPlan(APRIL_2030);
    const rows = at(APRIL_2030, () => {
      const T = plan.decisionTool.taxYears;
      const anchor = decisionAnchorYear(plan.decisionTool.settings, T, null, plan.stressTool.settings);
      const byYear = {};
      for (const h of historyForEngine(plan.decisionTool.history, T)) { const y = planYearOf(h.taxYear, anchor); if (y >= 0) (byYear[y] = byYear[y] || []).push(h); }
      const lad = ladderMonthsOf(plan, byYear, { now: APRIL_2030 });
      const por = plan.decisionTool.planOfRecord;
      return Object.keys(byYear).map(Number).sort((a, b) => a - b).map((y) => ({ y, lived: !!(por.drawdown[y] && por.drawdown[y].lived), std: byYear[y].map((h) => h.stdSipp), html: por.drawdown[y] ? yearRowHtml(y, byYear[y], por.drawdown[y], T[byYear[y][0].taxYear] || null, 0, gbp, lad.of(y)) : '' }));
    });
    const lived = rows.filter((r) => r.lived);
    expect(lived.map((r) => r.y)).toEqual([0, 1, 2]);
    // the first plan's months: £24,000 a year, raised by 3% then 5%, a twelfth of it a month
    expect(lived.map((r) => Math.round(r.std[0]))).toEqual([2000, 2060, 2163]);
    for (const r of lived) {
      expect(r.html).toContain('lived before this plan was locked');
      expect(r.html).toContain('<td>' + gbp(r.std[0]) + '/mo</td>');
      expect(r.html).not.toContain('£2,250/mo</td>');   // this plan's step, £27,000 a year: never laid over the years before it
    }
  });
});

describe('the steps’ prices year (PlanTiming.stepsPricesYearOf)', () => {
  it('is written by the lock: the lock’s tax year; a plan locked in its first tax year has nothing written', () => {
    expect(samPlan(RELOCK_DAY).decisionTool.settings.stepsPricesYear).toBe(2029);
    // locked on 14 April 2026, in the plan's first tax year: its first tax year, read from the lock as it always was
    const once = samPlan(day(2026, 5, 25), { relock: null });
    expect(once.decisionTool.settings.stepsPricesYear == null).toBe(true);
    expect(at(day(2026, 5, 25), () => planPricesOf(once, { now: day(2026, 5, 25) }))).toEqual({ since: '2026-04', words: 'at April 2026 prices', year: 2026 });
  });

  it('a plan locked once and never again raises from its first tax year, as before (2028/29: £24,000 × 1.03 × 1.05 = £25,956)', () => {
    const plan = samPlan(day(2028, 4, 25), { relock: null });
    expect(Math.round(plan.decisionTool.taxYears['28/29'].confirmedSalary)).toBe(25956);
  });

  it('a plan locked again in the tax year it began raises from its first tax year (2027/28: £27,000 × 1.03 = £27,810)', () => {
    const plan = samPlan(day(2027, 4, 25), { relock: new Date(2026, 8, 20, 12, 0, 0) });
    expect(plan.decisionTool.settings.stepsPricesYear == null).toBe(true);   // nothing written: read from the lock's date, 2026
    expect(Math.round(plan.decisionTool.taxYears['27/28'].confirmedSalary)).toBe(27810);
  });

  it('is the relock’s and not the first lock’s in the checksum: neither moves a record’s settings checksum', async () => {
    const { decisionSettingsChecksum } = await import('../src/services/PlanCommit.js');
    const ds = samPlan(RELOCK_DAY).decisionTool.settings;
    expect(decisionSettingsChecksum({ ...ds, stepsPricesYear: 2031 })).toBe(decisionSettingsChecksum(ds));
  });

  it('a lock with none stored is read from its own date; an unlocked plan from today', async () => {
    const { stepsPricesYearOf } = await import('../src/services/PlanTiming.js');
    expect(stepsPricesYearOf({ locked: true, lockedAt: SAM_RELOCK.toISOString() }, 2026)).toBe(2029);
    expect(stepsPricesYearOf({ locked: true, lockedAt: '2025-11-02T10:00:00.000Z' }, 2026)).toBe(2026);
    expect(stepsPricesYearOf({ locked: true }, 2026)).toBe(2026);
    expect(stepsPricesYearOf({ locked: true, lockedAt: SAM_RELOCK.toISOString(), stepsPricesYear: 2028 }, 2026)).toBe(2028);
    expect(stepsPricesYearOf({ locked: false }, 2025, day(2026, 12, 18))).toBe(2026);
    expect(stepsPricesYearOf({ locked: false }, 2027, day(2026, 12, 18))).toBe(2027);
  });
});
