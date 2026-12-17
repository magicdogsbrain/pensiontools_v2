/**
 * What this person takes from the pension in a tax year: ONE reader (the one-entry round, second part). In order:
 *   1. what they said they take and kept (services/TakingNow.js takingNowOf: a sum a month before tax, rising with prices or
 *      the same in pounds, until the end of a tax year), while it is in force;
 *   2. else the tax year's set-up (the pension's part of the year as it was set up), when there is one;
 *   3. else the plan's own figure: what the plan's run takes from the pension that year (its year's need, which is the income
 *      step less the income that comes in anyway), over the months the year pays, in that year's money: the figure Moving's
 *      "What you hold, year by year" counts from (src/reading/heldYears.js `need`), never the income step over 12.
 *
 *   planMonthOf({ plan, runP, runR, taxYear })        → { monthly, factor, months, all, other, sp } | null   the plan's own
 *                                                         figure (3), with the year it comes from in that year's money: `all`
 *                                                         the year's income in all (the step), `other` the income that comes
 *                                                         in anyway besides the State Pension, `sp` the State Pension, each a
 *                                                         year (monthly × 12 = all − other − sp)
 *   takeOfYear({ plan, today, runP, runR, setUp })     → { taxYear, monthly, from: 'kept'|'setUp'|'plan', kept, plan, rises,
 *                                                         untilTaxYear } | null
 *   takeDrawOf(plan, { today, runP })                  → the engine's `pensionDraw` for a kept take, in the plan's money, or
 *                                                         null: what every test from today runs on (src/reading/testToday.js)
 *   setUpTakeOf(taxYears, taxYear)                     → { pension } | null: what tax year `taxYear`'s set-up takes a month
 *                                                         from the pension (the Decision tool's taxYears, set up), for `setUp`
 *   drawOfSaid(said, factor)                           → the same for any take said (kept or typed on the Review), given the
 *                                                         prices since the plan's first year
 *   takeCountWords(kept)                               → the one sentence every page says the count was made on
 *   takeLeadWords(take)                                → { take, plan }: what is taken this tax year, said first ("You take
 *                                                         £1,900 a month from your pension"; null when nothing is said or set
 *                                                         up), and the plan's own figure with where it comes from ("Your plan
 *                                                         sets out £1,750 a month from your pension (£24,000 a year in all,
 *                                                         less £3,000 of other income)"): the card at the top of This period,
 *                                                         the ladder's month and the Review say these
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
  // the year a year, in that year's money: the step's share the pots and the State Pension pay (the run's `gross`, for the
  // months the year pays), the State Pension in it, and the other income the run counts that year (its own list, by run year)
  const share = months / 12;
  const first = Math.round(num(runP && (runP.runFirstTaxYear || runP.firstTaxYear))) || (years && years[0] ? +years[0].Y : +taxYear);
  const list = runP && Array.isArray(runP.otherIncomeByYear) ? runP.otherIncomeByYear : null;
  const other = list ? num(list[+taxYear - first]) * factor : 0;
  const sp = (num(y.sp) / share) * factor;
  const monthly = (num(y.need) / months) * factor;
  return { monthly, factor, months, all: monthly * 12 + sp + other, other, sp };
}

export function takeOfYear({ plan = null, today = null, runP = null, runR = null, setUp = null } = {}) {
  const taxYear = taxYearOfDay(today);
  if (taxYear == null) return null;
  const P = planMonthOf({ plan, runP, runR, taxYear });
  const planYear = P ? { planYear: P } : {};
  const kept = takingNowOf(plan, { today });
  if (kept) return { taxYear, monthly: num(kept.monthly), from: 'kept', kept, plan: P ? P.monthly : null, rises: kept.rises, untilTaxYear: kept.untilTaxYear, ...planYear };
  const su = setUp && num(setUp.pension) > 0 ? num(setUp.pension) : null;
  if (su != null) return { taxYear, monthly: su, from: 'setUp', kept: null, plan: P ? P.monthly : null, rises: null, untilTaxYear: taxYear, ...planYear };
  if (P) return { taxYear, monthly: P.monthly, from: 'plan', kept: null, plan: P.monthly, rises: null, untilTaxYear: null, ...planYear };
  return null;
}

/** What is said taken (kept or typed), as the engine's `pensionDraw`: in the plan's money (today's ÷ prices since its first year). */
export function drawOfSaid(said, factor) {
  const pd = pensionDrawOf(said);
  if (!pd) return null;
  return { ...pd, monthly: pd.monthly / (factor > 0 ? factor : 1) };
}

export function takeDrawOf(plan, { today = null, runP = null } = {}) {
  const kept = takingNowOf(plan, { today });
  if (!kept) return null;
  return drawOfSaid(kept, pricesSinceFirstYearOf(plan, { taxYear: taxYearOfDay(today), firstTaxYear: firstYearOf(runP) }));
}

const RISES = Object.freeze({ prices: 'rising with prices', none: 'the same in pounds' });
export function takeCountWords(kept) {
  if (!kept) return null;
  return 'Counted on what you hold and what you take: ' + pounds(kept.monthly) + ' a month from your pension, ' + (RISES[kept.rises] || RISES.prices) + ', until ' + taxYearText(kept.untilTaxYear) + ', then your plan’s amounts.';
}

/**
 * What is taken this tax year, said first, and the plan's own figure beside it: one reader for the card at the top of This
 * period, the ladder's month and the Review. `take` is takeOfYear's answer with `planYear` (planMonthOf's) where the run gives it.
 */
export function takeLeadWords(take) {
  if (!take) return { take: null, plan: null };
  const P = take.planYear || null;
  const what = take.from === 'kept' ? 'You take ' + pounds(take.monthly) + ' a month from your pension'
    : take.from === 'setUp' ? 'This tax year is set up to take ' + pounds(take.monthly) + ' a month from your pension' : null;
  if (!P || !(P.monthly > 0)) return { take: what, plan: null };
  const less = [];
  if (Math.round(P.sp) >= 1) less.push(pounds(P.sp) + ' of State Pension');
  if (Math.round(P.other) >= 1) less.push(pounds(P.other) + ' of other income');
  const why = less.length ? ' (' + pounds(P.all) + ' a year in all, less ' + less.join(' and ') + ')' : '';
  return { take: what, plan: 'Your plan sets out ' + pounds(P.monthly) + ' a month from your pension' + why };
}

/** What a tax year's set-up takes a month from the pension before tax ({ pension }), or null when it is not set up. */
export function setUpTakeOf(taxYears, taxYear) {
  if (!taxYears || typeof taxYears !== 'object' || !Number.isFinite(+taxYear)) return null;
  const key = String(+taxYear % 100).padStart(2, '0') + '/' + String((+taxYear + 1) % 100).padStart(2, '0');
  const cfg = taxYears[key];
  const v = cfg && cfg.yearSetupComplete && cfg.expectedMonthly && cfg.expectedMonthly.sipp ? +cfg.expectedMonthly.sipp.gross : NaN;
  return Number.isFinite(v) && v > 0 ? { pension: v } : null;
}

