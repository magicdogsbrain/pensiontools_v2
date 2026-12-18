/**
 * The plan's month from the pension (the one-month round): ONE figure for a tax year, the one every page says and the count is
 * made on.
 *
 * For tax year Y, "what your plan sets out a month from your pension" is the year's income in all, less the State Pension and
 * the other income that arrive that year as the facts stand today (a final-salary pension, the State Pension or other income
 * put right under the lock included: they are in the plan's settings, FactChange.js), over the months the year pays, in that
 * year's money. It is read from the plan's own years (GiltLadderPlan.planYearsOf on the engine's plan of the settings the one
 * test runs on today: testToday.testSettingsOf), so it is known before any future is run, on every way.
 *
 * The plan document's own figure (as written when the plan was locked) is said only inside the plan document. A gilt ladder
 * built to repay a different sum than the plan takes that year is said as that, after the one figure (ladderApartOf).
 *
 *   planMonthOfYear(plan, taxYear, { now, runP, planOf }) → { taxYear, monthly, months, prices, factor, all, pension, closed,
 *       closedUnpaid, other, sp, lump, words, assumed, cpi } | null
 *       monthly  what the plan sets out a month from the pension before tax, in that year's money
 *       all      the year's income in all, a year, each pound once (pension + closed + closedUnpaid + sp + other + lump);
 *                pension what the pension pays of it (monthly over the months it pays: monthly × 12 in a year it pays
 *                throughout); closed what the money outside the pension pays for the months before the pension opens, and
 *                closedUnpaid what nothing pays of them (p.pensionLock, the count's own measure); sp the State Pension, other
 *                the other income, lump what a lump sum pays of the year (each a year)
 *       prices   (= factor) the prices of that year over the plan's (planPrices.pricesForTaxYear); words names the plan's prices
 *       assumed, cpi  the tax years whose rise was assumed, none being entered, and the rise assumed (planPrices.assumedRisesOf)
 *     `runP` the engine's plan when the caller has run it (the same settings); else it is built from the plan on the day
 *     (`planOf(settings)`, else gather.enginePlanOf). Null when the year is not one of the plan's, or it takes nothing.
 *   lastPlanYearOf(plan, { now }) → the last tax year of those years
 *   ladderMonthContextOf(plan, taxYear, { now }) → { prices, otherInYear|other, share, bands, plan?, apart?, rest? }: what a
 *       gilt ladder's month needs (LadderPosition `o.month`): `plan` the one figure above for the year
 *   restOfYearOf(P) → { taxYear, step, pension, closed, unpaid, lump, sp, other, words } | null: a year a lump sum pays part of,
 *       or one the pension opens in part-way, in one sentence
 *   ladderApartOf(plan, taxYear, { now }) → { taxYear, ladder, plan, year, words } | null: a locked ladder that repays a sum other
 *       than the plan takes from the pension that year, in one sentence
 *
 * Pure: no storage; the day is handed in (else clock.todayOf).
 */
import { testSettingsOf } from './testToday.js';
import { enginePlanOf } from './gather.js';
import { contextFor } from './context.js';
import { todayOf } from './clock.js';
import { ladderInputsOf } from '../strategies/stressTest.js';
import { planYearsOf } from '../strategies/GiltLadderPlan.js';
import { pricesForTaxYear, planPricesOf, assumedRisesOf, monthContextOf, rowSpInYear } from './planPrices.js';
import { monthsOf } from '../services/PaidYear.js';
import { windfallUsedOf } from '../services/PlanNeed.js';
import { documentLadder } from '../services/LadderPosition.js';
import { lockFactLogOf } from '../services/FactChange.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
const labelOf = (Y) => Y + '/' + String((Y + 1) % 100).padStart(2, '0');
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

// one engine plan a plan and a day: pages read the month many times a paint (History reads it a year at a time)
const CACHE = new WeakMap();
const keyOf = (plan, day) => {
  const dt = plan && isObj(plan.decisionTool) ? plan.decisionTool : {};
  const h = Array.isArray(dt.history) ? dt.history : [];
  return day + '|' + JSON.stringify(plan && plan.stressTool && plan.stressTool.settings || null) + '|' + JSON.stringify(dt.settings || null)
    + '|' + h.length + '|' + (h.length ? String(h[h.length - 1] && h[h.length - 1].date) : '') + '|' + JSON.stringify(plan && plan.planDocument && plan.planDocument.writtenAt || null);
};

/** The engine's plan of the settings the one test runs on today, and the plan's years from it. Null when it cannot be read. */
function runOf(plan, now, planOf) {
  const day = todayOf(now);
  const k = keyOf(plan, day.toISOString().slice(0, 10));
  const was = CACHE.get(plan);
  if (was && was.k === k && !planOf) return was.v;
  const ctx = contextFor(plan, { now: day });
  const build = typeof planOf === 'function' ? planOf : (x) => enginePlanOf({ settings: x, now: day.toISOString() });
  let v = null;
  try { const S = testSettingsOf(plan, ctx, build); v = yearsOfP(build(S.settings)); } catch { v = null; }
  if (!planOf) CACHE.set(plan, { k, v });
  return v;
}

/** The plan's years from an engine plan: [{ k, Y, gross, sp, need, months? }], with the plan's first tax year and its way. */
function yearsOfP(p) {
  if (!p) return null;
  const inputs = ladderInputsOf(p);
  return { p, years: planYearsOf(inputs), planFirst: Math.round(num(p.firstTaxYear || p.runFirstTaxYear)) || null };
}

/** The last tax year of the plan's years as the one test runs them today (null when they cannot be read). */
export function lastPlanYearOf(plan, { now = null } = {}) {
  const R = plan ? runOf(plan, now || todayOf(), null) : null;
  return R && R.years.length ? +R.years[R.years.length - 1].Y : null;
}

const LADDER_WAYS = Object.freeze(['full-il-gilt', 'gilt-rotation']);
const wayOf = (plan) => (plan && plan.stressTool && isObj(plan.stressTool.settings) && plan.stressTool.settings.strategyId) || 'pots-and-valves';

export function planMonthOfYear(plan, taxYear, { now = null, runP = null, planOf = null } = {}) {
  if (!plan || !Number.isFinite(+taxYear)) return null;
  const Y = Math.round(+taxYear);
  // a way that draws its pots by its own rules (Pots & Valves, Buckets in order, the floor ways) shares each year between the
  // pension and the ISA as its run goes: what it takes from the pension is its plan document's row for the year, as before
  if (!LADDER_WAYS.includes(wayOf(plan))) return documentMonthOf(plan, Y, { now, planOf });
  return runMonthOf(plan, Y, { now, runP, planOf });
}

/** The plan's month for tax year Y from the one test's own run today (the ladder ways' reader, and see documentMonthOf). */
function runMonthOf(plan, Y, { now = null, runP = null, planOf = null } = {}) {
  const R = runP ? yearsOfP(runP) : runOf(plan, now || todayOf(), planOf);
  const y = R ? R.years.find((x) => x && +x.Y === Y) : null;
  if (!y || !(num(y.need) > 0)) return null;
  const factor = pricesForTaxYear(plan, Y, { firstTaxYear: R.planFirst, now });
  if (!(factor > 0)) return null;
  const months = num(y.months) > 0 && num(y.months) < 12 ? num(y.months) : 12;
  // the year a year, in that year's money: what the pension pays for the months the year pays, the State Pension in it, and
  // the other income the run counts that year (its own list, by the same year: the schedule's index)
  // a lump sum spent on the year (PlanNeed.applyWindfallsToNeed: what it pays that year, read back as a rate a year) is said
  // apart from the other income it is counted with
  const i = y.k - 1;
  const list = Array.isArray(R.p.otherIncomeByYear) ? R.p.otherIncomeByYear : null;
  const U = windfallUsedOf(R.p);
  const used = U ? num(U[i]) : 0;
  const lumpYear = used / (months / 12);
  const lump = lumpYear * factor;
  const sp = (num(y.sp) / (months / 12)) * factor;
  // (7.39.0) the year the pension opens in: what it pays over the months it pays
  const open = Math.max(1, openMonthsOf(R.p, Y, months));
  const monthly = (num(y.need) / open) * factor;
  // the months of the year before the pension opens: what the money outside the pension pays of them (`closed`) and what it
  // leaves unpaid (`closedUnpaid`), each a year as the parts above, from the count's own measure (p.pensionLock: PlanNeed
  // payClosedYears). The run counts the money outside the pension paying them with its other income (PlanNeed.js): it is
  // taken out of `other` here, so the year's income in all counts it once
  const C = closedOfYear(R.p, Y, months);
  const closed = C.paid * factor, closedUnpaid = C.unpaid * factor;
  const other = list ? Math.max(0, num(list[i]) - lumpYear - C.paid) * factor : 0;
  // what the pension pays of the year, a year: its month over the months it pays
  const pension = monthly * Math.min(open, months) / (months / 12);
  const pp = planPricesOf(plan, { firstTaxYear: R.planFirst, now });
  const A = assumedRisesOf(plan, Y, { firstTaxYear: R.planFirst, now });
  return { taxYear: Y, monthly, months, prices: factor, factor, all: pension + closed + closedUnpaid + sp + other + lump, pension, closed, closedUnpaid, other, sp, lump,
    words: pp ? pp.words : null, ...A, fromRun: true };
}

/**
 * The months of run year Y before the pension opens, from the count's own measure (p.pensionLock, PlanNeed.lockOfNeed): what
 * the money outside the pension pays of them and what it leaves unpaid, each read back as a rate a year (the pounds of the
 * year's months over its share of twelve), in the plan's prices. { paid: 0, unpaid: 0 } outside the closed years.
 */
function closedOfYear(p, Y, months) {
  const L = p && p.pensionLock;
  const i = L ? Math.round(+Y) - (+L.fromTaxYear) : -1;
  if (!L || !Array.isArray(L.paid) || !(i >= 0) || i >= (+L.years || 0)) return { paid: 0, unpaid: 0 };
  const share = months / 12;
  return { paid: num(L.paid[i]) / share, unpaid: num(Array.isArray(L.unpaid) ? L.unpaid[i] : 0) / share };
}

const CLOSED_PAID = ' from money outside your pension, for the months before your pension opens';
const CLOSED_UNPAID = ' that nothing pays, for the months before your pension opens';

/**
 * The parts of a year's income in all the money outside the pension pays, or leaves unpaid, for the months before the pension
 * opens, in words ("£11,355 from money outside your pension, for the months before your pension opens"): one place, read by
 * takeLeadWords and restOfYearOf (which the ladder's month, History and the Review say). [] in a year the pension pays throughout.
 */
export function closedPartsOf(P) {
  if (!P) return [];
  const out = [];
  if (Math.round(num(P.closed)) >= 1) out.push(gbp(P.closed) + CLOSED_PAID);
  if (Math.round(num(P.closedUnpaid)) >= 1) out.push(gbp(P.closedUnpaid) + CLOSED_UNPAID);
  return out;
}


/**
 * (known list, item A) Where the rest of a year's income comes from when a lump sum pays part of it, or the money outside the
 * pension pays (or nothing pays) the months before the pension opens, from the one reader:
 *   "In 2031/32 your plan’s income is £33,823 a year before tax, in that year’s money: £5,400 from your pension, £7,650 from
 *    a lump sum, £13,994 from the State Pension and £6,570 from other income."
 *   "In 2031/32 your plan’s income is £27,252 a year before tax, in that year’s money: £15,897 from your pension and £11,355
 *    from money outside your pension, for the months before your pension opens."
 * The parts are each rounded to the pound and `step` is their sum, so the sentence adds up.
 * → { taxYear, step, pension, closed, unpaid, lump, sp, other, words } | null (neither: the plan's month and its other income
 * say the year already).
 */
export function restOfYearOf(P) {
  const closedParts = closedPartsOf(P);
  if (!P || (!(Math.round(num(P.lump)) >= 1) && !closedParts.length)) return null;
  const r = (v) => Math.round(num(v));
  const pension = r(P.pension != null ? P.pension : P.monthly * 12), lump = r(P.lump), sp = r(P.sp), other = r(P.other);
  const closed = r(P.closed), unpaid = r(P.closedUnpaid);
  const step = pension + closed + unpaid + lump + sp + other;
  const parts = [gbp(pension) + ' from your pension', ...closedParts];
  if (lump >= 1) parts.push(gbp(lump) + ' from a lump sum');
  if (sp >= 1) parts.push(gbp(sp) + ' from the State Pension');
  if (other >= 1) parts.push(gbp(other) + ' from other income');
  const list = parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  const inMoney = Math.abs(num(P.prices) - 1) > 0.0005 ? ', in that year’s money' : '';
  return { taxYear: P.taxYear, step, pension, closed, unpaid, lump, sp, other, words: 'In ' + labelOf(P.taxYear) + ' your plan’s income is ' + gbp(step) + ' a year before tax' + inMoney + ': ' + list + '.' };
}

/**
 * (F1b) What a gilt ladder's month needs to be said in the year's money with its labels (LadderPosition `o.month`): the prices,
 * the share of each payment that is tax-free and the year's bands (planPrices.monthContextOf), the one figure for the year
 * (`plan`, planMonthOfYear) with the income that comes in anyway as it counts it (`otherInYear`, for the months the year pays),
 * the one sentence when the plan's ladder repays another sum (`apart`) and where the rest of a year a lump sum pays part of
 * comes from (`rest`). Null when the prices are not known.
 */
export function ladderMonthContextOf(plan, taxYear, { now = null } = {}) {
  const C = monthContextOf(plan, taxYear, { now });
  if (!C) return null;
  let P = null; try { P = planMonthOfYear(plan, taxYear, { now }); } catch { P = null; }
  const one = P ? { plan: P, otherInYear: (P.other + P.sp) * (P.months / 12) } : {};
  let apart = null; try { apart = ladderApartOf(plan, taxYear, { now, P }); } catch { apart = null; }
  const rest = restOfYearOf(P);
  return { ...C, ...one, ...(apart ? { apart } : {}), ...(rest ? { rest } : {}) };
}

const shareWords = (f) => (Math.abs(f - 0.25) < 1e-9 ? 'a quarter' : Math.round(f * 100) + '%');
const FACT_WORDS = Object.freeze({ finalSalary: 'a final-salary pension', statePension: 'the State Pension', otherIncome: 'other income' });

/**
 * A locked plan whose document holds a gilt ladder, in tax year `taxYear`: what the ladder was built to repay that year from the
 * pension (its need, a year, in that year's money) and what the plan takes from the pension that year (planMonthOfYear, a
 * year), when they differ by a pound or more, and the one sentence every page says after the plan's month. Why, where it is
 * known: a ladder locked before the step was read as taken (bought as if every pound were taxed, with a share of each payment
 * tax-free), or facts put right since it was locked. Null when they agree, either is unknown, or the plan holds no such ladder.
 */
export function ladderApartOf(plan, taxYear, { now = null, P = null } = {}) {
  if (!isLocked(plan) || !isObj(plan.planDocument) || !Number.isFinite(+taxYear)) return null;
  const Y = Math.round(+taxYear);
  const ss = plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  const L = documentLadder(plan.planDocument, ss.strategyId || null);
  const y = L ? L.years.find((r) => r && +r.Y === Y) : null;
  const M = P || planMonthOfYear(plan, Y, { now });
  const prices = pricesForTaxYear(plan, Y, { now });
  if (!y || !(num(y.need) > 0) || !M || !(prices > 0)) return null;
  const months = num(y.months) > 0 && num(y.months) < 12 ? num(y.months) : 12;
  const ladder = Math.round((num(y.need) / Math.max(1, openMonthsOf(isObj(plan.planDocument.strategy) ? plan.planDocument.strategy.p : null, Y, months))) * 12 * prices);   // (7.39.0) as the plan's month reads it
  const takes = Math.round(M.monthly * 12);
  const year = ladder - takes;
  if (Math.abs(year) < 1) return null;
  const inMoney = Math.abs(prices - 1) > 0.0005 ? ', in that year’s money' : '';
  const head = 'In ' + labelOf(Y) + ', your ladder was built to repay ' + gbp(ladder) + ' from your pension' + inMoney + '; your plan takes ' + gbp(takes) + ' from your pension that year';
  const tail = year > 0 ? ': the ' + gbp(year) + ' more stays in your pension.' : ': the ' + gbp(-year) + ' more is paid from what else your pension holds.';
  // why, where it is known
  const why = [];
  const docP = isObj(plan.planDocument.strategy) && isObj(plan.planDocument.strategy.p) ? plan.planDocument.strategy.p : null;
  const C = monthContextOf(plan, Y, { now });
  const share = C ? num(C.share) : 0;
  if (year > 0 && share > 0 && !(docP && Array.isArray(docP.heldSchedule) && docP.heldSchedule.length)) {
    why.push('It was built as if every pound were taxed; with ' + shareWords(share) + ' of each payment tax-free, the plan takes less before tax for the same income.');
  }
  let kinds = [];
  try { kinds = [...new Set(lockFactLogOf(plan).map((e) => e && e.kind).filter((k) => FACT_WORDS[k]))]; } catch { kinds = []; }
  if (kinds.length) {
    const names = kinds.map((k) => FACT_WORDS[k]);
    why.push('Since it was built, ' + (names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]) + (names.length === 1 ? ' was' : ' were') + ' put right, and your plan counts the facts as they stand today.');
  }
  return { taxYear: Y, ladder, plan: takes, year, words: head + tail + (why.length ? ' ' + why.join(' ') : '') };
}

/**
 * (7.36.0, as before) On a way that is not a gilt ladder: a locked plan's month from its plan document's row for the year (what it
 * takes from the pension's investments and what a contract pays, over the months the row pays), raised by pricesForTaxYear, with a
 * State Pension put right since read by the one reader (the pension pays what it no longer does); a document ladder (a floor
 * way's) its year's need over its months. Null unlocked, with no row, or nothing taken.
 */
// (7.39.0) the months of a run year the pension pays: all of them, less the months before it opens in the year it opens in
// (p.pensionLock.months, the one clock: PlanTiming.pensionOpensOf); a year closed throughout has none
function openMonthsOf(p, Y, months) {
  const L = p && p.pensionLock;
  const i = L ? Math.round(+Y) - (+L.fromTaxYear) : -1;
  if (!L || !Array.isArray(L.months) || !(i >= 0) || i >= (+L.years || 0)) return months;
  return Math.max(0, months - Math.max(0, +L.months[i] || 0));
}

function documentMonthOf(plan, Y, { now = null, planOf = null } = {}) {
  if (!isLocked(plan) || !isObj(plan.planDocument)) return null;
  const doc = plan.planDocument;
  const prices = pricesForTaxYear(plan, Y, { now });
  if (!(prices > 0)) return null;
  const pp = planPricesOf(plan, { now });
  const A = assumedRisesOf(plan, Y, { now });
  const base = { taxYear: Y, prices, factor: prices, words: pp ? pp.words : null, lump: 0, ...A };
  const L = documentLadder(doc, wayOf(plan));
  const ly = L ? L.years.find((r) => r && +r.Y === Y) : null;
  if (ly) {
    const months = num(ly.months) > 0 && num(ly.months) < 12 ? num(ly.months) : 12;
    const C = monthContextOf(plan, Y, { now });
    const otherYear = C && C.otherInYear != null ? num(C.otherInYear) * 12 / months : C && C.other != null ? num(C.other) : 0;
    const monthly = (num(ly.need) / Math.max(1, openMonthsOf(doc.strategy && doc.strategy.p, Y, months))) * prices;   // (7.39.0) over the months it pays
    return { ...base, monthly, months, other: otherYear, sp: 0, all: monthly * 12 + otherYear };
  }
  const label = labelOf(Y);
  const row = Array.isArray(doc.timeline) ? doc.timeline.find((r) => r && r.taxYear === label && !r.lived) : null;
  if (!row) return null;
  const year = num(row.market) + num(row.contract);
  const p = doc.strategy && doc.strategy.p;
  if (!(year > 0)) {
    // (7.39.0, round 3) a document written before the one clock in months closed the whole tax year the birthday falls in
    // (its lock has no month: `opensOn`); the plan today takes from the pension from the month of the birthday. That year's
    // month is the one test's own, over the months it pays, and says the document was written under the earlier rule
    // (`writtenBefore`): never a month from the pension of nothing, without a word
    const DL = p && p.pensionLock;
    if (row.closedPaid != null && DL && !DL.opensOn && Number.isFinite(+DL.opensTaxYear) && +DL.opensTaxYear > Y) {
      const M = runMonthOf(plan, Y, { now, planOf });
      if (M && M.monthly > 0) return { ...M, writtenBefore: { opensTaxYear: +DL.opensTaxYear } };
    }
    return null;
  }
  const k = num(row.y) - (p && num(p.yearOffset) > 0 ? num(p.yearOffset) : 0);
  const months = monthsOf(p, k);
  const S = rowSpInYear(plan, Y, row, prices);
  const fromPension = Math.max(0, year * prices + (S.moved ? num(row.sp) * prices - S.sp : 0));
  const other = num(row.other) * prices * 12 / months, sp = S.sp * 12 / months;
  // the pension's month in the year it opens in: what it pays over the months it pays
  const monthly = fromPension / Math.max(1, row.closedPart ? openMonthsOf(p, Y, months) : months);
  return { ...base, monthly, months, other, sp, all: monthly * 12 + other + sp };
}
