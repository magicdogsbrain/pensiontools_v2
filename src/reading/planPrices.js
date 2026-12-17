/**
 * The prices a plan's figures are in, and how far a tax year's payments are above them (F1b): ONE reader for every page that
 * says a plan's figure in a later tax year's money, and the one set of words that names the prices.
 *
 * A plan's figures (its steps, its run, a gilt ladder's rungs and cash years) are in the prices of one month: for a plan
 * locked in a later plan year, the month it was locked (its run was priced on that day: PlanDocument.pricesMonthKeyOf);
 * else April of its first tax year. A tax year's payments are in that tax year's prices: the chain the Decision tool's
 * set-up and month compound (PlanDocument.pricesSinceStart, the CPI entered for each tax year, else the plan's assumption),
 * from that month to April of the tax year.
 *
 *   planPricesOf(plan) → { since: 'YYYY-MM', words: 'at April 2059 prices' } | null
 *   pricesForTaxYear(plan, taxYear, { firstTaxYear }) → factor (1 in the plan's own first year; null when unknown)
 *   ladderMonthContextOf(plan, taxYear) → { prices, other, share, bands }: a ladder's month in that year's money (below)
 *   ladderMonthOfYear(plan, taxYear) → { monthly, months, prices, other, words } | null: a locked ladder's month in that year's
 *                                       money, and the other income the plan counts in it a month (null when not known)
 *
 * Pure.
 */
import { pricesSinceStart, pricesMonthKeyOf } from '../services/PlanDocument.js';
import { monthWords } from '../answers/plan/dates.js';
import { taxFreeFractionOf } from '../services/FlexibleAccess.js';
import { documentLadder } from '../services/LadderPosition.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

/** The plan's own first tax year: its document's when locked, else its settings'. */
function firstTaxYearOf(plan) {
  const doc = isLocked(plan) && isObj(plan.planDocument) ? plan.planDocument : null;
  const v = (doc && doc.timing && +doc.timing.firstTaxYear) || +(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.firstTaxYear)
    || +(plan && plan.stressTool && plan.stressTool.settings && plan.stressTool.settings.firstTaxYear);
  return Number.isFinite(v) && v > 2000 ? v : null;
}

/** The document whose prices the plan's figures are in: its plan document when locked, else one with its first tax year. */
function baseDocOf(plan, firstTaxYear = null) {
  const doc = isLocked(plan) && isObj(plan.planDocument) && plan.planDocument.timing ? plan.planDocument : null;
  if (doc) return doc;
  const fty = Number.isFinite(+firstTaxYear) && +firstTaxYear > 2000 ? +firstTaxYear : firstTaxYearOf(plan);
  return fty ? { timing: { firstTaxYear: fty } } : null;
}

export function planPricesOf(plan, { firstTaxYear = null } = {}) {
  const since = pricesMonthKeyOf(baseDocOf(plan, firstTaxYear));
  return since ? { since, words: 'at ' + monthWords(since) + ' prices' } : null;
}

export function pricesForTaxYear(plan, taxYear, { firstTaxYear = null } = {}) {
  const doc = baseDocOf(plan, firstTaxYear);
  if (!doc || !Number.isFinite(+taxYear)) return null;
  const T = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears : null;
  if (+taxYear < +doc.timing.firstTaxYear) return 1;
  return pricesSinceStart(doc, +taxYear + '-04', T).factor;
}

/**
 * (F1b) What a gilt ladder's month needs to be said in the year's money with its labels (LadderPosition `o.month`): the prices
 * of tax year `taxYear` over the plan's (pricesForTaxYear), the income that comes in anyway as the plan counts it
 * (`otherInYear`: its document's row for the year, other income and State Pension, in the year's money for the months it
 * pays; with no document, `other`: a year of it as the year was set up, null when not set up), the share of each payment that is
 * tax-free that year (FlexibleAccess.taxFreeFractionOf on the plan's settings and records: the one rule) and the year's bands.
 * Null when the prices are not known.
 */
export function ladderMonthContextOf(plan, taxYear) {
  const prices = pricesForTaxYear(plan, taxYear);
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
  if (row) return { prices, otherInYear: ((+row.other || 0) + (+row.sp || 0)) * prices, share, bands };
  const other = cfg ? (+cfg.other || 0) + (+cfg.statePension || 0) : null;
  return { prices, other, share, bands };
}

/**
 * (F1b) The plan's month from the pension before tax in tax year `taxYear`, in that year's money, on a locked plan whose way
 * pays by contract (its plan document's ladder: LadderPosition.documentLadder): the ladder's year at its monthly rate (its
 * need over the months it holds; a first year built for part of the year holds those months) raised by pricesForTaxYear. The
 * figure the Decision tool's month says ("The plan pays £X a month before tax from your pension") and the Review's "Your plan
 * sets out", for History's Plan vs actual. `words` names the prices the plan's figures are in. Null when the plan holds no
 * such ladder or the year is not one of it.
 */
export function ladderMonthOfYear(plan, taxYear) {
  if (!isLocked(plan) || !isObj(plan.planDocument) || !Number.isFinite(+taxYear)) return null;
  const ss = plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  const L = documentLadder(plan.planDocument, ss.strategyId || null);
  const y = L ? L.years.find((r) => r && +r.Y === +taxYear) : null;
  const prices = pricesForTaxYear(plan, +taxYear);
  if (!y || !(prices > 0)) return null;
  const months = +y.months > 0 && +y.months < 12 ? +y.months : 12;
  const pp = planPricesOf(plan);
  // the income that comes in anyway, a month, as the plan counts it in that year's money (ladderMonthContextOf); null unknown
  let other = null;
  try {
    const C = ladderMonthContextOf(plan, +taxYear);
    other = C && C.otherInYear != null && Number.isFinite(+C.otherInYear) ? +C.otherInYear / months : C && C.other != null && Number.isFinite(+C.other) ? +C.other / 12 : null;
  } catch { other = null; }
  return { monthly: ((+y.need || 0) / months) * prices, months, prices, other, words: pp ? pp.words : null };
}
