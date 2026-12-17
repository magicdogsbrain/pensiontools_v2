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
 *   ladderStepApartOf(plan, taxYear, ctx) → { taxYear, ladder, step, year, month, share, words } | null: a locked ladder that
 *                                       pays the year at a figure other than the plan's income step takes, and why (below);
 *                                       ladderMonthContextOf carries it as `apart` when it is not null
 *   planMonthOfYear(plan, taxYear) → { monthly, months, prices, other, words, assumed, cpi } | null: (7.36.0) any locked plan's
 *                                       month in that year's money (a ladder's as ladderMonthOfYear); assumedRisesWords(m)
 *   ladderRestOfYear(plan, taxYear) → { taxYear, step, pension, lump, sp, other, words } | null: where the rest of a year's
 *                                       step comes from when a lump sum pays part of it (below); ladderMonthContextOf carries
 *                                       it as `rest`
 *
 * Pure.
 */
import { pricesSinceStart, pricesMonthKeyOf } from '../services/PlanDocument.js';
import { monthWords } from '../answers/plan/dates.js';
import { taxFreeFractionOf } from '../services/FlexibleAccess.js';
import { documentLadder, afterTaxMonth } from '../services/LadderPosition.js';
import { incomeStepsOf } from './income.js';
import { takenBeforeTax } from '../services/BeforeTax.js';
import { todayOf } from './clock.js';
import { monthsOf } from '../services/PaidYear.js';
import { spFactInYear, planStatePensionInfo } from './setUpStatePension.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/**
 * (7.36.0, one clock) The State Pension of a document's row in tax year `Y`, in that year's money: the row's (the plan's prices)
 * raised, as before; a State Pension put right under the lock since (FactChange.js) is the new figure from the tax year of its
 * day, read by the one reader (setUpStatePension.planStatePensionInfo). → { sp, moved } (moved: the row's no longer holds).
 */
function rowSpInYear(plan, Y, row, prices) {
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
  const C = monthContextOf(plan, taxYear);
  if (!C) return null;
  // a ladder locked to pay a year at a figure other than its step takes: the one sentence that says why (below)
  let apart = null; try { apart = ladderStepApartOf(plan, taxYear); } catch { apart = null; }
  // a year whose income step is paid in part by a lump sum: the one sentence that says where the rest comes from (below)
  let rest = null; try { rest = ladderRestOfYear(plan, taxYear); } catch { rest = null; }
  return { ...C, ...(apart ? { apart } : {}), ...(rest ? { rest } : {}) };
}

function monthContextOf(plan, taxYear) {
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
  if (row) return { prices, otherInYear: (+row.other || 0) * prices + rowSpInYear(plan, +taxYear, row, prices).sp, share, bands };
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

/**
 * (7.36.0) The plan's month from the pension before tax in tax year `taxYear`, in that year's money, on ANY locked plan: a way
 * that pays by contract, its ladder's (ladderMonthOfYear, as before); any other way, its plan document's row for the year (what
 * it takes from the pension's investments and what a ladder pays, over the months the row pays: a part first year its months)
 * raised by pricesForTaxYear, the price rises entered for each tax year and the plan's assumption for a year with none. The one
 * figure History's Plan vs actual, Monthly Entry and the Review say. `assumed`: the tax years whose rise was assumed, none
 * being entered ('2027/28'), with `cpi` the rise assumed. Null with no document row, nothing taken, or prices unknown.
 */
export function planMonthOfYear(plan, taxYear) {
  const L = ladderMonthOfYear(plan, taxYear);
  if (!isLocked(plan) || !isObj(plan.planDocument) || !Number.isFinite(+taxYear)) return null;
  const doc = plan.planDocument;
  const assumedOf = () => {
    const base = baseDocOf(plan);
    if (!base || +taxYear <= +base.timing.firstTaxYear) return { assumed: [], cpi: null };
    const T = plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears : null;
    const P = pricesSinceStart(base, +taxYear + '-04', T);
    return { assumed: P.years.filter((y) => !y.entered && y.share > 0).map((y) => '20' + y.taxYear), cpi: P.assumed };
  };
  if (L) return { ...L, ladder: true, ...assumedOf() };
  const Y = +taxYear;
  const label = Y + '/' + String((Y + 1) % 100).padStart(2, '0');
  const row = Array.isArray(doc.timeline) ? doc.timeline.find((r) => r && r.taxYear === label && !r.lived) : null;
  if (!row) return null;
  const year = (+row.market || 0) + (+row.contract || 0);
  const prices = pricesForTaxYear(plan, Y);
  if (!(year > 0) || !(prices > 0)) return null;
  const p = doc.strategy && doc.strategy.p;
  const months = monthsOf(p, (+row.y || 0) - (p && +p.yearOffset > 0 ? +p.yearOffset : 0));
  const pp = planPricesOf(plan);
  // (7.36.0) the State Pension that year by the one reader once it was put right: the pension pays what it no longer does
  const S = rowSpInYear(plan, Y, row, prices);
  const fromPension = year * prices + (S.moved ? (+row.sp || 0) * prices - S.sp : 0);
  return { monthly: Math.max(0, fromPension) / months, months, prices, other: ((+row.other || 0) * prices + S.sp) / months, words: pp ? pp.words : null, ...assumedOf() };
}

/** "the rise for 2027/28 was assumed at 4%, none being entered" — '' when every rise was entered. */
export function assumedRisesWords(m) {
  if (!m || !Array.isArray(m.assumed) || !m.assumed.length || !(+m.cpi > 0)) return '';
  const ys = m.assumed;
  const list = ys.length === 1 ? ys[0] : ys.slice(0, -1).join(', ') + ' and ' + ys[ys.length - 1];
  const pct = Math.round(+m.cpi * 1000) / 10;
  return 'The rise for ' + list + ' is assumed at ' + pct + '%, as none ' + (ys.length === 1 ? 'is' : 'are') + ' entered for ' + (ys.length === 1 ? 'it' : 'them') + '.';
}

const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');

/**
 * (known list, item A) Where the rest of a year's income step comes from, on a locked plan whose way pays by contract: the plan's
 * month is what its ladder pays from the pension (ladderMonthOfYear), and in a year a lump sum pays part of the step that month
 * is only part of it. One sentence from the document's own row for the year (its "From your pension" — by contract and from the
 * market —, "From a lump sum", State Pension and other-income columns), in that year's money (pricesForTaxYear):
 *   "In 2031/32 the plan’s income is £33,823 a year before tax, in that year’s money: £5,609 from your pension, £7,650 from
 *    a lump sum, £13,994 from the State Pension and £6,570 from other income."
 * → { taxYear, step, pension, lump, sp, other, words } | null. Null with no such row or no lump sum that year: a year the
 * pension and the income that comes anyway pay is said by the plan's month and its other income already.
 */
export function ladderRestOfYear(plan, taxYear) {
  if (!isLocked(plan) || !isObj(plan.planDocument) || !Array.isArray(plan.planDocument.timeline) || !Number.isFinite(+taxYear)) return null;
  const Y = +taxYear;
  const label = Y + '/' + String((Y + 1) % 100).padStart(2, '0');
  const row = plan.planDocument.timeline.find((r) => r && r.taxYear === label);
  const prices = row ? pricesForTaxYear(plan, Y) : null;
  if (!row || !(prices > 0)) return null;
  const inYear = (v) => Math.round((Number.isFinite(+v) ? +v : 0) * prices);
  const lump = inYear(row.lump);
  if (!(lump >= 1)) return null;
  const pension = inYear((+row.contract || 0) + (+row.market || 0)), sp = inYear(row.sp), other = inYear(row.other);
  const step = pension + lump + sp + other;
  const parts = [gbp(pension) + ' from your pension', gbp(lump) + ' from a lump sum'];
  if (sp >= 1) parts.push(gbp(sp) + ' from the State Pension');
  if (other >= 1) parts.push(gbp(other) + ' from other income');
  const list = parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  const inMoney = Math.abs(prices - 1) > 0.0005 ? ', in that year’s money' : '';
  return { taxYear: Y, step, pension, lump, sp, other, words: 'In ' + label + ' the plan’s income is ' + gbp(step) + ' a year before tax' + inMoney + ': ' + list + '.' };
}
const shareWords = (f) => (Math.abs(f - 0.25) < 1e-9 ? 'a quarter' : Math.round(f * 100) + '%');

/**
 * (F1b) A locked plan whose way pays by contract, in tax year `taxYear`: what its document's ladder pays from the pension that
 * year and what its income step takes from the pension that year, both in that year's money (pricesForTaxYear), and the one
 * sentence every page says after the plan's month when they differ.
 *
 * A plan locked before the step was read as taken (F1b item 1) holds a ladder bought on the step as held: a year "before tax"
 * counted as if every pound were taxed. With a share of each payment tax-free, the step takes less before tax for the same
 * income (src/reading/income.js, the one step reader: the step in force that year, with the income that comes in anyway in
 * it as the plan's document counts it), so that ladder pays more than the step takes. A plan locked since buys the year as
 * taken: the two agree.
 *
 *   ladder  the ladder's year from the pension (its need at its monthly rate, for twelve months)
 *   step    the step's year from the pension, as taken
 *   year    ladder − step, whole pounds;  month  the same a month after tax (LadderPosition afterTaxMonth: the year's
 *           tax-free share and bands, with the other income the plan counts in the year)
 *
 * Null when they agree to the pound, when either is unknown, when no share of the year's payments is tax-free, when the
 * document kept the step as held beside the year as taken (locked since: bought as taken), and when the ladder pays the year
 * at a figure other than the step as held (a rotation's year bought in part, a year with money the plan expects, a step
 * that falls within itself): that difference is not this one, and this reader does not say it. The ladder never pays less
 * than the step takes here: with a share tax-free a step takes no more before tax than it holds.
 */
export function ladderStepApartOf(plan, taxYear, ctx = {}) {
  if (!isLocked(plan) || !isObj(plan.planDocument) || !Number.isFinite(+taxYear)) return null;
  const Y = +taxYear;
  const ss = plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  const L = documentLadder(plan.planDocument, ss.strategyId || null);
  const y = L ? L.years.find((r) => r && +r.Y === Y) : null;
  // a document whose run kept the step as held beside the year as taken (F1b: stressTest.takenForBought) bought its ladder as
  // taken: the two agree, year by year, by how it was built
  const P = isObj(plan.planDocument.strategy) && isObj(plan.planDocument.strategy.p) ? plan.planDocument.strategy.p : null;
  if (P && Array.isArray(P.heldSchedule) && P.heldSchedule.length) return null;
  const C = y && +y.need > 0 ? monthContextOf(plan, Y) : null;
  if (!C || !(+C.prices > 0)) return null;
  // the share of each payment that is tax-free that year (the plan's settings and records: FlexibleAccess, the one rule)
  const share = +C.share || 0;
  if (!(share > 0)) return null;
  const months = +y.months > 0 && +y.months < 12 ? +y.months : 12;
  const prices = +C.prices;
  // the income that comes in anyway, a year, in the plan's prices (the document's row: the months the year pays)
  const otherYear = C.otherInYear != null && Number.isFinite(+C.otherInYear) ? (+C.otherInYear / months) * 12 / prices
    : C.other != null && Number.isFinite(+C.other) ? +C.other / prices : null;
  if (otherYear == null) return null;
  const R = incomeStepsOf(plan, { now: ctx && ctx.now instanceof Date ? ctx.now : todayOf(), ...(ctx && isObj(ctx.settings) ? { settings: ctx.settings } : {}) });
  // the step in force in the year: the last whose first tax year is this one or before
  const firstOf = (st) => (st && typeof st.taxYear === 'string' && /^\d{4}\//.test(st.taxYear) ? +st.taxYear.slice(0, 4) : null);
  const inForce = (R.steps || []).filter((st) => firstOf(st) != null && firstOf(st) <= Y).pop() || null;
  if (!inForce || !(+inForce.stored > 0)) return null;
  const ladderYear = (+y.need / months) * 12;
  const held = +inForce.stored - otherYear;
  if (Math.abs(ladderYear - held) >= 1) return null;
  // the step reader's rule (BeforeTax.takenOfTarget: the year's tax-free share, the plan's bands, the year's other income),
  // before rounding, so a later year's money is the step's own figure raised, as the ladder's is
  const taken = takenBeforeTax(+inForce.stored, { taxFreeFraction: share, fixed: otherYear, ...(R.bands || {}) }) - otherYear;
  const ladder = Math.round(ladderYear * prices), step = Math.round(taken * prices);
  // with a share tax-free the step takes no more than it holds (BeforeTax.takenBeforeTax), so the ladder never pays less here
  const year = ladder - step;
  if (!(year > 0)) return null;
  const otherMonth = (otherYear * prices) / 12;
  const after = (v) => afterTaxMonth(v / 12, otherMonth, { share, bands: C.bands });
  const month = Math.round(after(ladderYear * prices) - after(taken * prices));
  const label = Y + '/' + String((Y + 1) % 100).padStart(2, '0');
  const inMoney = Math.abs(prices - 1) > 0.0005 ? ' in ' + label + '’s money' : '';
  const words = 'Your plan’s ladder was locked to pay ' + gbp(ladder) + ' a year from your pension' + inMoney + ', as if every pound were taxed; with '
    + shareWords(share) + ' of each payment tax-free, your income step takes ' + gbp(step) + ' of it, so the ladder pays ' + gbp(year)
    + ' a year more than the step, ' + gbp(month) + ' a month more after tax.';
  return { taxYear: Y, ladder, step, year, month, share, words };
}
