/**
 * (7.36.0, one clock) The State Pension in a tax year, in that year's money: ONE reader (src/reading/setUpStatePension.js
 * planStatePensionInfo) for the tax-year set-up, Monthly Entry's month and its record, the Tax Years page and History.
 *
 * Before: the set-up's year total was raised from the year the State Pension starts, with 2.5% for any year not entered, and
 * its monthly payment (what the month and the record keep) not at all, while the income step around it was raised with prices
 * since the plan began. So the pot paid the rises the State Pension was missing, and History read it as the person taking more
 * than the plan; one line said "£1,046 a month (£14,114 this tax year)". Now both are the plan's figure raised by the plan's
 * own chain of prices (planPrices.pricesForTaxYear), the chain the step uses. A forecast put right under the lock is the new
 * figure from the tax year of its day, in that year's money; the years before keep the figure as it was.
 *
 * Jo (made up, tests/helpers/joHeld.js): her plan locked on 30 September 2026, a forecast of £216.85 a week from 11 May 2030.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, at } from '../helpers/joHeld.js';
import { planStatePensionInfo, spFactInYear } from '../../src/reading/setUpStatePension.js';
import { pricesForTaxYear } from '../../src/reading/planPrices.js';
import { planMonthOfYear } from '../../src/reading/planMonth.js';
import { statePensionLine } from '../../src/services/TaxYearSetUp.js';
import { monthInputsOf, decideMonth } from '../../src/services/MonthDecision.js';
import { defaultTaxYearConfig } from '../../src/models/TaxYear.js';
import { factChangePatch } from '../../src/services/FactChange.js';
import { applyPatch } from '../../src/answers/plan/lock.js';

const DEC = new Date(2026, 11, 10, 12);
const WEEK = 216.85;
const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');

describe('the State Pension in a tax year, in that year\'s money', () => {
  it('a full year: the year\'s total and the monthly payment are the plan\'s figure raised by the plan\'s own prices', () => {
    const jo = joPlan('pots-and-valves');
    for (const Y of [2031, 2040, 2055]) {
      const key = String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');
      const info = planStatePensionInfo(jo, {}, key, { now: DEC });
      const p = pricesForTaxYear(jo, Y);
      expect(p).toBeGreaterThan(1);
      expect(info.amount).toBeCloseTo(WEEK * 52 * p, 6);
      expect(info.monthlyFull).toBe(Math.round(WEEK * p * 52 / 12 * 100) / 100);
      // one State Pension on the set-up's line: the month is a twelfth of the year (it was the figure as typed beside a raised year)
      const m = /£([\d,]+) a month \(£([\d,]+) this tax year\)/.exec(statePensionLine(info, Y + '-04', 0, key));
      expect(m).not.toBeNull();
      expect(Math.abs(+m[1].replace(/,/g, '') * 12 - +m[2].replace(/,/g, ''))).toBeLessThanOrEqual(12);
    }
  });

  it('the first year: its share of the year, in that year\'s money', () => {
    const jo = joPlan('pots-and-valves');
    const info = planStatePensionInfo(jo, {}, '30/31', { now: DEC });
    const p = pricesForTaxYear(jo, 2030);
    expect(info.isFirstYear).toBe(true);
    expect(info.amount).toBeCloseTo(WEEK * p * info.weeksInYear, 0);
    expect(info.monthlyFull).toBe(Math.round(WEEK * p * 52 / 12 * 100) / 100);
  });

  it('the month and its record keep the payment in the year\'s money', () => {
    const jo = joPlan('pots-and-valves');
    const now = new Date(2032, 5, 20, 12);
    const I = at(now, () => monthInputsOf(jo, { now }));
    const ty = { ...I.taxYears, '32/33': { ...defaultTaxYearConfig(), yearSetupComplete: true, startMonth: 4, confirmedSalary: 30000 } };
    const d = at(now, () => decideMonth(I, '2032-06', { equity: 150000, bond: 150000, cash: 20000, isa: 0, diversifier: 0, gia: 0 }, { taxYears: ty }));
    expect(d.statePension).toBe(planStatePensionInfo(jo, ty, '32/33', { now }).monthlyFull);
    expect(d.statePension).toBe(Math.round(WEEK * pricesForTaxYear(jo, 2032) * 52 / 12 * 100) / 100);
  });

  it('a forecast put right under the lock: the new figure from the tax year of its day, in that year\'s money; the years before as they were', () => {
    const jo = joPlan('pots-and-valves');
    const w = factChangePatch(jo, { kind: 'statePension', values: { spWeeklyAmount: 200 }, at: '2033-05-02T10:00:00.000Z' });
    expect(w.ok).toBe(true);
    const jo2 = applyPatch(jo, w.patch);
    expect(spFactInYear(jo2, 2032).fromYear).toBe(null);
    expect(spFactInYear(jo2, 2033).fromYear).toBe(2033);
    // 2032/33: the forecast as it was, raised from the plan's prices, as on the plan before the change
    expect(planStatePensionInfo(jo2, {}, '32/33', { now: DEC }).monthlyFull).toBe(planStatePensionInfo(jo, {}, '32/33', { now: DEC }).monthlyFull);
    // 2033/34 on: the new figure, in 2033/34's money (no rise yet), then raised from there
    expect(planStatePensionInfo(jo2, {}, '33/34', { now: DEC }).monthlyFull).toBe(Math.round(200 * 52 / 12 * 100) / 100);
    const rise = pricesForTaxYear(jo2, 2036) / pricesForTaxYear(jo2, 2033);
    expect(planStatePensionInfo(jo2, {}, '36/37', { now: DEC }).monthlyFull).toBe(Math.round(200 * rise * 52 / 12 * 100) / 100);
  });

  it('History\'s plan figure: the pension pays what a State Pension put right no longer does, from its year only', () => {
    const jo = joPlan('pots-and-valves');
    const w = factChangePatch(jo, { kind: 'statePension', values: { spWeeklyAmount: 200 }, at: '2033-05-02T10:00:00.000Z' });
    const jo2 = applyPatch(jo, w.patch);
    const was = planMonthOfYear(jo, 2034), now = planMonthOfYear(jo2, 2034);
    expect(was).not.toBeNull();
    const spWas = planStatePensionInfo(jo, {}, '34/35', { now: DEC }).amount, spNow = planStatePensionInfo(jo2, {}, '34/35', { now: DEC }).amount;
    expect(spNow).toBeLessThan(spWas);
    // the year's income is the same; the pots pay the State Pension's fall (Pots & Valves shares the year between the pension
    // and the ISA: the year in all and what the pots pay together, never a month from the pension it does not fix)
    expect(now.monthly).toBeNull();
    expect(now.all).toBeCloseTo(was.all, 6);
    expect(now.pots + now.other + now.sp).toBeCloseTo(was.pots + was.other + was.sp, 6);
    expect(now.pots - was.pots).toBeCloseTo(was.sp - now.sp, 6);
    // a year before the change: the same income in all (the one reader reads the one test's plan, with the facts as they stand
    // today, so the State Pension figure put right is the one it runs on)
    expect(planMonthOfYear(jo2, 2032).all).toBeCloseTo(planMonthOfYear(jo, 2032).all, 6);
    expect(gbp(now.pots)).not.toBe(gbp(was.pots));
  });
});
