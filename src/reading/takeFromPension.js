/**
 * What this person takes from the pension in a tax year: ONE reader (the one-entry round, second part). In order:
 *   1. what they said they take and kept (services/TakingNow.js takingNowOf: a sum a month before tax, rising with prices or
 *      the same in pounds, until the end of a tax year), while it is in force;
 *   2. else the tax year's set-up (the pension's part of the year as it was set up), when there is one;
 *   3. else the plan's own figure: the one reader of it (src/reading/planMonth.js planMonthOfYear: the year's income less the
 *      State Pension and other income as the facts stand today, over the months the year pays, in that year's money), never
 *      the income step over 12. `planYear` carries it ({ monthly, factor, months, all, other, sp }).
 *
 *   takeOfYear({ plan, today, runP, setUp })           → { taxYear, monthly, from: 'kept'|'setUp'|'plan'|'none', kept, plan,
 *                                                         rises, untilTaxYear } | null ('none': a year a way shares between
 *                                                         the pension and the money outside it, nothing said or set up: no
 *                                                         sum, the year's income in `planYear`)
 *   takeDrawOf(plan, { today, runP })                  → the engine's `pensionDraw` for a kept take, in the plan's money, or
 *                                                         null: what every test from today runs on (src/reading/testToday.js)
 *   drawOfSaid(said, factor)                           → the same for any take said (kept or typed on the Review), given the
 *                                                         prices since the plan's first year
 *   takeCountWords(kept)                               → the one sentence every page says the count was made on
 *   takeLeadWords(take)                                → { take, plan }: what is taken this tax year, said first ("You take
 *                                                         £1,900 a month from your pension"; null when nothing is said or set
 *                                                         up), and the plan's own figure with where it comes from ("Your plan
 *                                                         sets out £1,750 a month from your pension (£24,000 a year in all,
 *                                                         less £3,000 of other income)"): the card at the top of This period,
 *                                                         the ladder's month and the Review say these
 *   setUpLeadOf(plan, taxYear, { today })              → { take, plan }: the same two sentences for the tax year a set-up is
 *                                                         for (services/TaxYearSetUp.js; the set-up's first screen): what is
 *                                                         taken and kept, where it covers that year, and the plan's own figure
 *                                                         for that year from the one reader, so the set-up says what This
 *                                                         period says
 *
 * Pure: no storage, no clock of its own (`today` is handed in).
 */
import { takingNowOf, taxYearOfDay, pensionDrawOf } from '../services/TakingNow.js';
import { pricesSinceFirstYearOf } from '../services/Review.js';
import { thisTaxYearOf } from './thisYear.js';
import { planMonthOfYear, closedPartsOf } from './planMonth.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const pounds = (v) => '£' + Math.round(num(v)).toLocaleString('en-GB');
const taxYearText = (Y) => (Number.isFinite(+Y) ? +Y + '/' + String((+Y + 1) % 100).padStart(2, '0') : '');
const firstYearOf = (runP) => Math.round(num(runP && (runP.firstTaxYear || runP.runFirstTaxYear))) || null;

function setUpOfYear(plan, taxYear) {
  const key = String(+taxYear % 100).padStart(2, '0') + '/' + String((+taxYear + 1) % 100).padStart(2, '0');
  try { const t = thisTaxYearOf(plan, {}, { key }); return t && t.setUp && num(t.setUp.pension) > 0 ? { pension: num(t.setUp.pension) } : null; } catch { return null; }
}

// a year the pension does not open in (planMonth: nothing from the pots, the months before it opens): no box for what is taken from it
const closedThroughout = (P) => !(Math.round(num(P.pots)) >= 1) && Math.round(num(P.closed) + num(P.closedUnpaid)) >= 1;

export function takeOfYear({ plan = null, today = null, runP = null, setUp = null } = {}) {
  const taxYear = taxYearOfDay(today);
  if (taxYear == null) return null;
  let P = null; try { P = planMonthOfYear(plan, taxYear, { now: today ? new Date(String(today).slice(0, 10) + 'T12:00:00') : null }); } catch { P = null; }
  const planYear = P ? { planYear: P } : {};
  const kept = takingNowOf(plan, { today });
  if (kept) return { taxYear, monthly: num(kept.monthly), from: 'kept', kept, plan: P ? P.monthly : null, rises: kept.rises, untilTaxYear: kept.untilTaxYear, ...planYear };
  // the tax year's set-up: handed in, else the one reader of the year as set up (src/reading/thisYear.js thisTaxYearOf)
  const S = setUp || setUpOfYear(plan, taxYear);
  const su = S && num(S.pension) > 0 ? num(S.pension) : null;
  if (su != null) return { taxYear, monthly: su, from: 'setUp', kept: null, plan: P ? P.monthly : null, rises: null, untilTaxYear: taxYear, ...planYear };
  // the plan's own figure: only where the plan fixes a month from the pension (a way that shares the year between the pension
  // and the ISA fixes none: nothing is said or stored as taken from the pension that the plan did not fix)
  if (P && P.monthly > 0) return { taxYear, monthly: P.monthly, from: 'plan', kept: null, plan: P.monthly, rises: null, untilTaxYear: null, ...planYear };
  // (7.45.0) such a way's year, with nothing said and nothing set up: no sum (`from: 'none'`, `monthly` null), the year's income
  // in `planYear`, so This period says it beside an empty box
  if (P && P.shares && !closedThroughout(P)) return { taxYear, monthly: null, from: 'none', kept: null, plan: null, rises: null, untilTaxYear: null, ...planYear };
  return null;
}

/** What is said taken (kept or typed), as the engine's `pensionDraw`: in the plan's money (today's ÷ prices since its steps' prices year). */
export function drawOfSaid(said, factor) {
  const pd = pensionDrawOf(said);
  if (!pd) return null;
  return { ...pd, monthly: pd.monthly / (factor > 0 ? factor : 1) };
}

export function takeDrawOf(plan, { today = null, runP = null } = {}) {
  const kept = takingNowOf(plan, { today });
  if (!kept) return null;
  return drawOfSaid(kept, pricesSinceFirstYearOf(plan, { taxYear: taxYearOfDay(today), firstTaxYear: firstYearOf(runP), now: today ? new Date(String(today).slice(0, 10) + 'T12:00:00') : null }));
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
  if (P && P.shares) return { take: what, plan: sharesLeadOf(P) };
  if (!P || !(P.monthly > 0)) return { take: what, plan: null };
  // the months before the pension opens, in the year it opens in: what the money outside it pays (or nothing pays) of them,
  // named as that, never as other income (planMonth.closedPartsOf)
  const less = [...closedPartsOf(P)];
  if (Math.round(P.sp) >= 1) less.push(pounds(P.sp) + ' of State Pension');
  if (Math.round(P.other) >= 1) less.push(pounds(P.other) + ' of other income');
  if (Math.round(num(P.lump)) >= 1) less.push(pounds(P.lump) + ' from a lump sum');
  const list = less.length > 1 ? less.slice(0, -1).join(', ') + ' and ' + less[less.length - 1] : less.join('');
  const why = less.length ? ' (' + pounds(P.all) + ' a year in all, less ' + list + ')' : '';
  return { take: what, plan: 'Your plan sets out ' + pounds(P.monthly) + ' a month from your pension' + why };
}

/**
 * How a way that shares the year between the pension and the money outside it takes the plan's income, from what its engine
 * does (each with the line it rests on); null for a way whose rule is not said in one sentence (the income line alone).
 *  - Pots & Valves, Buckets in order: DrawdownStrategy.planDrawdown (the pension up to the basic-rate limit with the income
 *    that comes in anyway, the ISA the gap after tax, the pension again only when the ISA cannot); the ISA spread over the
 *    years to the State Pension under its "longevity" rule (IsaDrawdown annualCap); the taxable account with the ISA
 *    (SimulationEngine: the top-up pot is the ISA and the taxable account).
 *  - Floor & Flex: compareRunner.deriveCompareConfigs `ff` (the essentials floor bought from the pension and ISA together; on
 *    top, a share of what is left invested each year, rate × sleeve, or under its fixed rule the plan above the essentials).
 */
function sharesRuleOf(P) {
  const name = P.wayName || 'Your plan';
  if (P.way === 'pots-and-valves' || P.way === 'buckets-in-order') {
    const outside = P.gia ? 'your ISA and taxable account' : 'your ISA';
    // (7.45.0) a year the plan needs nothing from the pension (planMonth `pots` 0): what the income line lists pays it (the State
    // Pension, other income, a lump sum, or the money outside the pension before it opens)
    if (!(Math.round(num(P.pots)) >= 1)) return name + ' takes nothing from your pension this year';
    return name + ' takes it from your pension up to the top of the basic-rate band and from ' + outside + ' above that'
      + (P.isaRule === 'maximiseLongevity' ? ', spreading your ISA over the years to your State Pension' : '') + ': This period works out how much from each';
  }
  if (P.way === 'floor-and-flex') {
    return name + ' pays your essentials from a floor of gilts bought with your pension and ISA together, and '
      + (P.treats === 'fixed' ? 'the rest of your plan’s income from what is left invested' : 'on top a share each year of what is left invested, so that part rises and falls with the markets');
  }
  return null;
}

/**
 * The lead of a year a way shares between the pension and the money outside it (planMonth `shares`): the plan's income for the
 * year before tax and a month after tax, with what comes in anyway, and how the way takes it. Never a month from the pension.
 *   "Your plan’s income for 2026/27 is £64,000 a year before tax, £4,470 a month after tax (with £9,000 of State Pension). Pots &
 *    Valves takes it from your pension up to the top of the basic-rate band and from your ISA above that: This period works out
 *    how much from each"
 */
function sharesLeadOf(P) {
  const L = sharesLeadPartsOf(P);
  return L.income + (L.rule ? '. ' + L.rule : '');
}

/** The two halves of that lead, for a page that says several years: each year's income line, and the way's rule (said once). */
export function sharesLeadPartsOf(P) {
  const withs = [...closedPartsOf(P)];
  if (Math.round(num(P.sp)) >= 1) withs.push(pounds(P.sp) + ' of State Pension');
  if (Math.round(num(P.other)) >= 1) withs.push(pounds(P.other) + ' of other income');
  if (Math.round(num(P.lump)) >= 1) withs.push(pounds(P.lump) + ' from a lump sum');
  const list = withs.length > 1 ? withs.slice(0, -1).join(', ') + ' and ' + withs[withs.length - 1] : withs.join('');
  const after = P.afterMonthly > 0 ? ', ' + pounds(P.afterMonthly) + ' a month after tax' : '';
  return { income: 'Your plan’s income for ' + taxYearText(P.taxYear) + ' is ' + pounds(P.all) + ' a year before tax' + after + (list ? ' (with ' + list + ')' : ''), rule: sharesRuleOf(P) };
}

/**
 * The set-up's lead for tax year `taxYear` (see the header): takeLeadWords on the plan's month for that year (planMonthOfYear) and
 * what is taken and kept, where it is in force on `today` and covers that year. { take: null, plan: null } when neither is known.
 */
export function setUpLeadOf(plan, taxYear, { today = null } = {}) {
  if (!plan || !Number.isFinite(+taxYear)) return { take: null, plan: null };
  const Y = Math.round(+taxYear);
  let P = null; try { P = planMonthOfYear(plan, Y, { now: today ? new Date(String(today).slice(0, 10) + 'T12:00:00') : null }); } catch { P = null; }
  let kept = null; try { kept = takingNowOf(plan, { today }); } catch { kept = null; }
  const K = kept && Number.isFinite(+kept.untilTaxYear) && Y <= +kept.untilTaxYear ? kept : null;
  return takeLeadWords({ taxYear: Y, monthly: K ? num(K.monthly) : P ? P.monthly : 0, from: K ? 'kept' : 'plan', ...(P ? { planYear: P } : {}) });
}
