/**
 * What this person takes from the pension in a tax year: ONE reader (the one-entry round, second part). In order:
 *   1. what they said they take and kept (services/TakingNow.js takingNowOf: a sum a month before tax, rising with prices or
 *      the same in pounds, until the end of a tax year), while it is in force;
 *   2. else the tax year's set-up (the pension's part of the year as it was set up), when there is one;
 *   3. else the plan's own figure: what the plan's run takes from the pension that year (its year's need, which is the income
 *      step less the income that comes in anyway), over the months the year pays, in that year's money: the figure Moving's
 *      "What you hold, year by year" counts from (src/reading/heldYears.js `need`), never the income step over 12.
 *
 *   planMonthOf({ plan, runP, runR, taxYear })        → { monthly, factor, months } | null   the plan's own figure (3)
 *   takeOfYear({ plan, today, runP, runR, setUp })     → { taxYear, monthly, from: 'kept'|'setUp'|'plan', kept, plan, rises,
 *                                                         untilTaxYear } | null
 *   takeDrawOf(plan, { today, runP })                  → the engine's `pensionDraw` for a kept take, in the plan's money, or
 *                                                         null: what every test from today runs on (src/reading/testToday.js)
 *   takeCountWords(kept)                               → the one sentence every page says the count was made on
 *
 * Pure: no storage, no clock of its own (`today` is handed in).
 */
import { takingNowOf, taxYearOfDay, pensionDrawOf } from '../services/TakingNow.js';
import { pricesSinceFirstYearOf } from '../services/Review.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const pounds = (v) => '£' + Math.round(num(v)).toLocaleString('en-GB');
const taxYearText = (Y) => (Number.isFinite(+Y) ? +Y + '/' + String((+Y + 1) % 100).padStart(2, '0') : '');
const firstYearOf = (runP) => Math.round(num(runP && (runP.firstTaxYear || runP.runFirstTaxYear))) || null;

export function planMonthOf({ plan = null, runP = null, runR = null, taxYear } = {}) {
  const years = runR && runR.plan && Array.isArray(runR.plan.years) ? runR.plan.years : null;
  const y = years ? years.find((x) => x && +x.Y === +taxYear) : null;
  if (!y || !(num(y.need) > 0)) return null;
  const factor = pricesSinceFirstYearOf(plan, { taxYear: +taxYear, firstTaxYear: firstYearOf(runP) });
  if (!(factor > 0)) return null;
  const months = num(y.months) > 0 && num(y.months) < 12 ? num(y.months) : 12;
  return { monthly: (num(y.need) / months) * factor, factor, months };
}

export function takeOfYear({ plan = null, today = null, runP = null, runR = null, setUp = null } = {}) {
  const taxYear = taxYearOfDay(today);
  if (taxYear == null) return null;
  const P = planMonthOf({ plan, runP, runR, taxYear });
  const kept = takingNowOf(plan, { today });
  if (kept) return { taxYear, monthly: num(kept.monthly), from: 'kept', kept, plan: P ? P.monthly : null, rises: kept.rises, untilTaxYear: kept.untilTaxYear };
  const su = setUp && num(setUp.pension) > 0 ? num(setUp.pension) : null;
  if (su != null) return { taxYear, monthly: su, from: 'setUp', kept: null, plan: P ? P.monthly : null, rises: null, untilTaxYear: taxYear };
  if (P) return { taxYear, monthly: P.monthly, from: 'plan', kept: null, plan: P.monthly, rises: null, untilTaxYear: null };
  return null;
}

export function takeDrawOf(plan, { today = null, runP = null } = {}) {
  const kept = takingNowOf(plan, { today });
  const pd = pensionDrawOf(kept);
  if (!pd) return null;
  const factor = pricesSinceFirstYearOf(plan, { taxYear: taxYearOfDay(today), firstTaxYear: firstYearOf(runP) });
  return { ...pd, monthly: pd.monthly / (factor > 0 ? factor : 1) };
}

const RISES = Object.freeze({ prices: 'rising with prices', none: 'the same in pounds' });
export function takeCountWords(kept) {
  if (!kept) return null;
  return 'Counted on what you hold and what you take: ' + pounds(kept.monthly) + ' a month from your pension, ' + (RISES[kept.rises] || RISES.prices) + ', until ' + taxYearText(kept.untilTaxYear) + ', then your plan’s amounts.';
}
