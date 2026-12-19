/**
 * The prices a plan's figures are in, and how far a tax year's payments are above them (F1b): ONE reader for every page that
 * says a plan's figure in a later tax year's money, and the one set of words that names the prices.
 *
 * A plan's figures (its steps, its run, a gilt ladder's rungs and cash years, its other income) are in the prices of one tax
 * year, the steps' prices year (PlanTiming.stepsPricesYearOf: a locked plan's lock year, or its first tax year when it starts
 * later; an unlocked plan's current tax year, or its first when that is later). A tax year's payments are in that tax year's
 * prices: the chain the Decision tool's set-up and month compound (PlanTiming.priceRiseBetween, the CPI entered for each tax
 * year, else the plan's assumption), from the steps' prices year to the tax year. The month they are named by is the lock's
 * when the plan was locked in a later tax year than its first, else April of that year (PlanTiming.pricesMonthOf).
 *
 *   stepsPricesOf(plan, { firstTaxYear, now }) → { year, firstTaxYear, since: 'YYYY-MM', words, assumed } | null
 *   planPricesOf(plan, { firstTaxYear, now }) → { since: 'YYYY-MM', words: 'at April 2059 prices', year } | null
 *   pricesForTaxYear(plan, taxYear, { firstTaxYear, now }) → factor (1 in the steps' prices year and before; null when unknown)
 *   monthContextOf(plan, taxYear, { now }) → { prices, otherInYear|other, share, bands }: the prices, tax-free share and bands of a
 *                                       year's month (src/reading/planMonth.js ladderMonthContextOf adds the plan's month)
 *   assumedRisesOf(plan, taxYear, { firstTaxYear, now }) → { assumed, cpi }: the tax years whose rise was assumed, none being entered; assumedRisesWords(m)
 *   (the one-month round) the plan's month from the pension is src/reading/planMonth.js planMonthOfYear, the one reader
 *
 * Pure (the day is the clock's, todayOf, unless handed in: `now`, which only an unlocked plan's prices year reads).
 */
import { DECISION_ASSUMED_CPI_FOR_RECORD } from '../services/PlanDocument.js';
import { stepsPricesYearOf, priceRiseBetween, pricesMonthOf } from '../services/PlanTiming.js';
import { monthWords } from '../answers/plan/dates.js';
import { taxFreeFractionOf } from '../services/FlexibleAccess.js';
import { todayOf } from './clock.js';
import { spFactInYear, planStatePensionInfo } from './setUpStatePension.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/**
 * (7.36.0, one clock) The State Pension of a document's row in tax year `Y`, in that year's money: the row's (the plan's prices)
 * raised, as before; a State Pension put right under the lock since (FactChange.js) is the new figure from the tax year of its
 * day, read by the one reader (setUpStatePension.planStatePensionInfo). → { sp, moved } (moved: the row's no longer holds).
 */
export function rowSpInYear(plan, Y, row, prices) {
  const asRow = (+row.sp || 0) * prices;
  let F = null; try { F = spFactInYear(plan, Y); } catch { F = null; }
  if (!F || F.fromYear == null) return { sp: asRow, moved: false };
  const key = String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');
  let info = null; try { info = planStatePensionInfo(plan, plan.decisionTool && plan.decisionTool.taxYears, key, { now: todayOf() }); } catch { info = null; }
  return info && Number.isFinite(+info.amount) ? { sp: +info.amount, moved: true } : { sp: asRow, moved: false };
}
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

/** The plan's own first tax year: its document's when locked, else its settings'. */
function firstTaxYearOf(plan) {
  const doc = isLocked(plan) && isObj(plan.planDocument) ? plan.planDocument : null;
  const v = (doc && doc.timing && +doc.timing.firstTaxYear) || +(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.firstTaxYear)
    || +(plan && plan.stressTool && plan.stressTool.settings && plan.stressTool.settings.firstTaxYear);
  return Number.isFinite(v) && v > 2000 ? v : null;
}

/**
 * The steps' prices of a plan (the header): the tax year (PlanTiming.stepsPricesYearOf on its Decision settings and first tax
 * year), the month it is named by and the rise assumed for a year with none entered (its document's when locked). `firstTaxYear`
 * stands for the plan's own when the caller has it (the run's); `now` the day (the clock's when none).
 */
export function stepsPricesOf(plan, { firstTaxYear = null, now = null } = {}) {
  const doc = isLocked(plan) && isObj(plan.planDocument) && plan.planDocument.timing ? plan.planDocument : null;
  const fty = doc && +doc.timing.firstTaxYear > 2000 ? +doc.timing.firstTaxYear : Number.isFinite(+firstTaxYear) && +firstTaxYear > 2000 ? +firstTaxYear : firstTaxYearOf(plan);
  if (!fty) return null;
  const ds = plan && plan.decisionTool && isObj(plan.decisionTool.settings) ? plan.decisionTool.settings : {};
  const year = stepsPricesYearOf(ds, fty, now instanceof Date ? now : now ? new Date(now) : todayOf());
  if (!year) return null;
  const since = pricesMonthOf(fty, year, isLocked(plan) ? (ds.lockedAt || (doc && doc.lockedAt) || null) : null);
  const assumed = doc && +(doc.assumptions && doc.assumptions.cpiDecision) > 0 ? +doc.assumptions.cpiDecision : DECISION_ASSUMED_CPI_FOR_RECORD;
  return { year, firstTaxYear: fty, since, words: since ? 'at ' + monthWords(since) + ' prices' : null, assumed };
}

export function planPricesOf(plan, { firstTaxYear = null, now = null } = {}) {
  const P = stepsPricesOf(plan, { firstTaxYear, now });
  return P && P.since ? { since: P.since, words: P.words, year: P.year } : null;
}

export function pricesForTaxYear(plan, taxYear, { firstTaxYear = null, now = null } = {}) {
  const P = stepsPricesOf(plan, { firstTaxYear, now });
  if (!P || !Number.isFinite(+taxYear)) return null;
  const T = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears : null;
  return priceRiseBetween(P.year, +taxYear, T, P.assumed).factor;
}

/**
 * (F1b) The prices of tax year `taxYear` over the plan's (pricesForTaxYear), the income that comes in anyway as the plan's
 * document counts it (`otherInYear`: its row for the year, other income and State Pension, in the year's money for the months
 * it pays; with no document, `other`: a year of it as the year was set up, null when not set up), the share of each payment
 * that is tax-free that year (FlexibleAccess.taxFreeFractionOf on the plan's settings and records: the one rule) and the year's
 * bands. Null when the prices are not known.
 */
export function monthContextOf(plan, taxYear, { now = null } = {}) {
  const prices = pricesForTaxYear(plan, taxYear, { now });
  if (!(prices > 0)) return null;
  const key = String(+taxYear % 100).padStart(2, '0') + '/' + String((+taxYear + 1) % 100).padStart(2, '0');
  const dt = plan && isObj(plan.decisionTool) ? plan.decisionTool : {};
  const cfg = isObj(dt.taxYears) && isObj(dt.taxYears[key]) && dt.taxYears[key].yearSetupComplete ? dt.taxYears[key] : null;
  const ds = isObj(dt.settings) ? dt.settings : {};
  const ss = plan && plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  const settings = { ...ss, ...ds, accessMethod: ds.accessMethod || ss.accessMethod, ufplsYears: ds.ufplsYears ?? ss.ufplsYears };
  const fty = firstTaxYearOf(plan);
  const share = taxFreeFractionOf(settings, Array.isArray(dt.history) ? dt.history : [], fty ? Math.max(0, +taxYear - fty) : 0);
  const doc = isLocked(plan) && isObj(plan.planDocument) && isObj(plan.planDocument.assumptions) ? plan.planDocument.assumptions : null;
  const b = cfg && Number.isFinite(+cfg.pa) ? cfg : doc && Number.isFinite(+doc.pa) ? doc : settings;
  const bands = { pa: Number.isFinite(+b.pa) ? +b.pa : 12570, brl: Number.isFinite(+b.brl) ? +b.brl : 50270, hrl: Number.isFinite(+b.hrl) ? +b.hrl : 125140 };
  // the income that comes in anyway, as the plan counts it: its document's row for the tax year (in the plan's prices, for
  // the months the year pays), raised to the year's; a plan with no document, the year as set up
  const label = +taxYear + '/' + String((+taxYear + 1) % 100).padStart(2, '0');
  const row = isLocked(plan) && isObj(plan.planDocument) && Array.isArray(plan.planDocument.timeline) ? plan.planDocument.timeline.find((r) => r && r.taxYear === label) : null;
  if (row) return { prices, otherInYear: (+row.other || 0) * prices + rowSpInYear(plan, +taxYear, row, prices).sp, share, bands };
  const other = cfg ? (+cfg.other || 0) + (+cfg.statePension || 0) : null;
  return { prices, other, share, bands };
}

/** The tax years from the steps' prices year to before `taxYear` whose price rise was assumed, none being entered ('2027'), and the rise assumed. */
export function assumedRisesOf(plan, taxYear, { firstTaxYear = null, now = null } = {}) {
  const P = stepsPricesOf(plan, { firstTaxYear, now });
  if (!P || !Number.isFinite(+taxYear) || +taxYear <= P.year) return { assumed: [], cpi: null };
  const T = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears : null;
  const R = priceRiseBetween(P.year, +taxYear, T, P.assumed);
  return { assumed: R.years.filter((y) => !y.entered).map((y) => '20' + y.taxYear), cpi: P.assumed };
}

/** "the rise for 2027/28 was assumed at 4%, none being entered" — '' when every rise was entered. */
export function assumedRisesWords(m) {
  if (!m || !Array.isArray(m.assumed) || !m.assumed.length || !(+m.cpi > 0)) return '';
  const ys = m.assumed;
  const list = ys.length === 1 ? ys[0] : ys.slice(0, -1).join(', ') + ' and ' + ys[ys.length - 1];
  const pct = Math.round(+m.cpi * 1000) / 10;
  // one plain sentence, one year or several: "No price rise is entered for 2025/26, so it is assumed at 4%." / "No price rises
  // are entered for 2028/29, 2029/30 and 2030/31, so each is assumed at 4%."
  return ys.length === 1 ? 'No price rise is entered for ' + list + ', so it is assumed at ' + pct + '%.'
    : 'No price rises are entered for ' + list + ', so each is assumed at ' + pct + '%.';
}


