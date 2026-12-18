/**
 * The tax year's set-up says the same month from the pension as every other page (the note list, B): what the plan sets out a
 * month from the pension for the year set up, from the one reader (src/reading/planMonth.js planMonthOfYear), beside the year's
 * income in all and the income that comes in anyway, in This period's words (src/reading/takeFromPension.js takeLeadWords); and
 * where an amount is kept for that year, that it is and how much. Nothing the set-up stores reads them. Jo and Kim are made up
 * (tests/helpers/joTake.js, tests/helpers/kimHeld.js).
 *
 * Jo, by hand, in 2026/27: the plan's income is £24,000 a year, £3,000 of it other income, so the pension's part is £21,000 a
 * year, £1,750 a month; Jo said she takes £1,900 a month until 2029/30. Kim, 2027/28: £39,520 a year (£38,000 raised by the 4%
 * assumed for 2026/27), nothing coming in anyway, so £3,293 a month.
 */
import { describe, it, expect } from 'vitest';
import { setUpLeadOf, takeLeadWords, takeOfYear } from '../src/reading/takeFromPension.js';
import { planMonthOfYear } from '../src/reading/planMonth.js';
import { wizardDataFrom, suggestedIncomeFor } from '../src/services/TaxYearSetUp.js';
import { planStatePensionInfo } from '../src/reading/setUpStatePension.js';
import { storedStressSettings } from '../src/services/PlanReading.js';
import { monthInputsOf } from '../src/services/MonthDecision.js';
import { joTakePlan, JO_TAKE_NOW, JO_TAKE_TODAY } from './helpers/joTake.js';
import { kimPlan, KIM_OPEN, KIM_TODAY } from './helpers/kimHeld.js';

/** The set-up's own suggestion for a tax year (what its big figure says before tax, as the engines keep it). */
function suggestionOf(plan, Y, now) {
  const key = String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');
  const I = monthInputsOf(plan, { now });
  const ctx = wizardDataFrom(Y + '-04', { settings: I.settings, stressSettings: storedStressSettings(plan), existingConfig: {}, allTaxYears: I.taxYears, statePensionInfo: planStatePensionInfo(plan, I.taxYears, key, { now }, I.settings), now, history: I.history });
  return suggestedIncomeFor(ctx, null);
}

describe('Jo, with what she takes kept', () => {
  const plan = joTakePlan();
  it('says what she takes, then the plan’s month with the year in all and the other income: the words This period says', () => {
    const L = setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY });
    expect(L.take).toBe('You take £1,900 a month from your pension');
    expect(L.plan).toBe('Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)');
    const T = takeOfYear({ plan, today: JO_TAKE_TODAY });
    expect(takeLeadWords(T)).toEqual(L);   // This period's own card, word for word
  });
  it('the three add up in that year’s money, and the year in all is the set-up’s own figure', () => {
    const P = planMonthOfYear(plan, 2026, { now: JO_TAKE_NOW });
    expect(P.monthly * 12 + P.other + P.sp + P.lump).toBeCloseTo(P.all, 6);
    expect(Math.round(P.all)).toBe(suggestionOf(plan, 2026, JO_TAKE_NOW));
  });
  it('a year after the one she said she takes until: the plan’s figure alone', () => {
    const L = setUpLeadOf(plan, 2030, { today: JO_TAKE_TODAY });
    expect(L.take).toBeNull();
    // her State Pension has started by 2030/31: the year in all less it and the other income is the month from the pension, to
    // the pound with the rounding (926 x 12 = 11,112; 28,077 - 13,456 - 3,510 = 11,111)
    const m = L.plan.match(/^Your plan sets out £([\d,]+) a month from your pension \(£([\d,]+) a year in all, less £([\d,]+) of State Pension and £([\d,]+) of other income\)$/);
    expect(m).not.toBeNull();
    const n = (x) => +x.replace(/,/g, '');
    expect(Math.abs(n(m[1]) * 12 - (n(m[2]) - n(m[3]) - n(m[4])))).toBeLessThanOrEqual(6);
  });
});

describe('Jo, nothing kept, and Kim', () => {
  it('Jo with nothing kept: the plan’s figure alone', () => {
    const L = setUpLeadOf(joTakePlan({ kept: false }), 2026, { today: JO_TAKE_TODAY });
    expect(L).toEqual({ take: null, plan: 'Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)' });
  });
  it('Kim, 2027/28: nothing comes in anyway, so the year in all is the pension’s', () => {
    const plan = kimPlan();
    const L = setUpLeadOf(plan, 2027, { today: KIM_TODAY });
    expect(L).toEqual({ take: null, plan: 'Your plan sets out £3,293 a month from your pension' });
    expect(suggestionOf(plan, 2027, KIM_OPEN)).toBe(39520);
    expect(Math.round(planMonthOfYear(plan, 2027, { now: KIM_OPEN }).monthly * 12)).toBe(39520);
  });
  it('no plan, or no year: nothing is said', () => {
    expect(setUpLeadOf(null, 2026)).toEqual({ take: null, plan: null });
    expect(setUpLeadOf(kimPlan(), 'x')).toEqual({ take: null, plan: null });
  });
});
