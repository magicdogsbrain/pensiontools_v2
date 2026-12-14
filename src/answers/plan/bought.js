/**
 * Tools (7.23.0): the sums of "I've been quoted an annuity" and "Price a gilt ladder" that need no plan, and the one change
 * both make to a plan's settings — "your plan with this bought" (boughtRun.js runs the plan's own test on it, on the same
 * futures, beside the plan as it is). Pure: no engine, no storage, no clock (the day arrives as a string).
 *
 * What a purchase is, in the settings the engine already reads (nothing in the engine changes):
 *   - the pension's pots lower by what leaves the pension, in the proportions they are held: the three pots and the
 *     diversifiers sleeve scaled together, as "Try a strategy" scales them (lastsRun.js trySettingsOf); a pinned "Total in
 *     your SIPP" and a still-saving plan's pension at the stop (potAtRetirement.sipp) scaled with them, so the run's own pots
 *     fall by the same share;
 *   - an income added as a row of `extraIncomes` (the engine taxes every row as income, in the same bands as the pension it
 *     draws): its first plan year, its last when it has one, and how it rises — 'level' (the same pounds every year, so it
 *     buys less as prices rise: SimulationEngine.fixedIncomeFor pays `annual` as it is) or 'cpi' (rising with each future's
 *     own prices). The engine's third rise, 'lpi5' (prices, capped at 5% a year), is not a fixed percentage, and no row can
 *     rise by a fixed percentage a year: such a quote is not offered;
 *   - a plan that takes a quarter of each payment from the pension tax-free (accessMethod 'ufpls', the whole plan long, or
 *     with the quarter of what is left taken at the switch): the money that leaves the pension takes its quarter with it —
 *     of what leaves, a quarter is tax-free cash and three quarters buys the income — so the pots fall by the cost and a third
 *     of it more, and that third arrives as a lump sum of cash today (a row of `windfalls`, wrapper 'cash'), which the engine
 *     puts where any lump sum of cash goes (TaxableSleeve.routeWindfall: this year's ISA allowance unless the ISA is held,
 *     the pension's small yearly room, the rest a taxable account, here held as the pension is). Every pound leaving the pension then carries its quarter on both sides; the tax-free total is
 *     kept within the limit the engine starts from (taxFreeOf). A plan that takes its quarter only for some years and not at
 *     the switch cannot say which pounds of the cost would have carried one: it is not run (boughtRun.js says so).
 *
 *   QUOTE_RISES, LADDER_RISES                the rises offered
 *   quoteCheck(values)                       → { ok, values, errors } the quote's boxes read
 *   quoteFactsOf({ cost, annual, rises, ageNow, people, prices })   the quote in plain terms (no plan)
 *   taxYearsOffered(todayIso, { last })      the tax years a ladder can be asked for (next tax year on)
 *   ladderCheck(values, { todayIso })        → { ok, values, errors }
 *   ladderRowsOf({ amount, fromTaxYear, toTaxYear, todayIso, ageAt })   a row a year: how far away, what it pays, priced or not
 *   ladderCostOf(rows, y)                    the cost today of the priced rows at `y` and half a point either side (costBand)
 *   taxFreeOf({ access, cost, pension })     the tax-free cash a cost carries out of the pension with it (0 for 'drawdown')
 *   boughtSettings(settings, purchase)       the plan's settings with the purchase made (the same object with none)
 */
import { scheduleCost, costBand, yearsBetween, rungEndsOn, LADDER_YIELD_ASSUMPTION, isYield } from '../../services/LadderYield.js';
import { survival, LIFE_TABLE } from '../../services/LongevityModel.js';
import { taxYearStartOf } from '../../services/PlanTiming.js';
import { ASSUMED_PRICES } from '../../reading/yearTable.js';
import { LUMP_SUM_ALLOWANCE } from '../../services/PensionAccess.js';

export const QUOTE_RISES = Object.freeze(['level', 'cpi']);
export const LADDER_RISES = Object.freeze(['cpi', 'level']);
/** The boxes' limits (a figure outside is said, never clamped). */
export const QUOTE_LIMITS = Object.freeze({ cost: [1000, 5_000_000], annual: [100, 1_000_000], age: [40, 100] });
export const LADDER_LIMITS = Object.freeze({ amount: [100, 1_000_000], yieldPct: [-2, 10], age: [18, 100] });
/** The plan's own assumption for prices (the year tables', both views). */
export const PRICES = ASSUMED_PRICES;
/** The oldest age a pay-back is looked for (the oldest age a plan may run to). */
export const OLDEST = 105;
/** The tax-free limit the engine starts every run from (the lump sum allowance). */
export const TAX_FREE_LIMIT = LUMP_SUM_ALLOWANCE;
/** The labels the tried rows carry (the engine reads none of them; the income-anyway words name them). */
export const ANNUITY_LABEL = 'annuity tried';
export const LADDER_LABEL = 'gilt ladder tried';
export const TAX_FREE_LABEL = 'tax-free cash from the purchase tried';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const n0 = (v) => (Number.isFinite(+v) ? +v : 0);
const read = (v) => { const s = String(v == null ? '' : v).replace(/[£,\s]/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };

function box(errors, out, key, raw, [lo, hi], { optional = false, whole = true } = {}) {
  const n = read(raw);
  if (n === null) { if (!optional) errors[key] = 'required'; return; }
  if (Number.isNaN(n)) { errors[key] = 'notANumber'; return; }
  if (n < lo) { errors[key] = 'tooLow'; return; }
  if (n > hi) { errors[key] = 'tooHigh'; return; }
  out[key] = whole ? Math.round(n) : n;
}

/** The quote's boxes: cost, a year before tax, how it rises, the age today (optional: the sums that need it are left out). */
export function quoteCheck(values) {
  const v = values || {}, errors = {}, out = {};
  box(errors, out, 'cost', v.cost, QUOTE_LIMITS.cost);
  box(errors, out, 'annual', v.annual, QUOTE_LIMITS.annual);
  box(errors, out, 'age', v.age, QUOTE_LIMITS.age, { optional: true });
  out.rises = QUOTE_RISES.includes(v.rises) ? v.rises : 'level';
  if (isNum(out.cost) && isNum(out.annual) && out.annual >= out.cost) errors.annual = 'moreThanCost';
  return { ok: !Object.keys(errors).length, values: out, errors };
}

/**
 * The quote in plain terms. `people`: [{ sex: 'm'|'f', by }] — the plan's person when its sex is held, else a man and a
 * woman the same age (both said). Today's money at `prices` a year: a level quote's year k (k = 1 the first) is counted at
 * prices k − 1 years on; one that rises with prices is the same in today's money every year.
 *   per100k   pounds a year for each £100,000 it costs
 *   payback   { years, age } — the first whole year by whose end the payments, in today's money and before tax, add up to
 *             at least the cost (age = the age today + years), or null when that is not reached by OLDEST (`never`: a level
 *             quote whose payments never add up to it, however long)
 *   alive     [{ sex, of20 }] — about how many of 20 people that age live to the pay-back age (LongevityModel.survival)
 *   worth     { 10, 20 } — what a year of a level quote buys in today's money after 10 and after 20 years (null when rising)
 */
export function quoteFactsOf({ cost, annual, rises = 'level', ageNow = null, people = [], prices = PRICES, table = LIFE_TABLE } = {}) {
  const C = n0(cost), A = n0(annual);
  const level = rises !== 'cpi';
  const f = level ? 1 / (1 + prices) : 1;
  const per100k = C > 0 ? Math.round((A / C) * 100000) : null;
  const ageOk = isNum(ageNow) && ageNow > 0;
  const most = ageOk ? Math.max(0, Math.floor(OLDEST - ageNow)) : 200;
  let paid = 0, years = null;
  for (let k = 1; k <= most; k++) {
    paid += A * Math.pow(f, k - 1);
    if (paid >= C - 1e-9) { years = k; break; }
  }
  const never = years === null && level && A * (1 + prices) / prices < C;
  const payback = years === null ? null : { years, age: ageOk ? Math.floor(ageNow) + years : null };
  const alive = payback && ageOk ? (people || []).map((p) => ({ sex: p.sex, of20: Math.round(20 * survival(ageNow, p.by, p.sex, years, table)) })) : [];
  const worth = level ? { 10: Math.round(A * Math.pow(f, 10)), 20: Math.round(A * Math.pow(f, 20)) } : null;
  return { cost: C, annual: A, rises: level ? 'level' : 'cpi', prices, per100k, payback, never, alive, worth };
}

/** The tax year a day is in (April of). */
export const taxYearOf = (todayIso) => taxYearStartOf(new Date(String(todayIso).slice(0, 10) + 'T12:00:00'));

/** The tax years a ladder can be asked for: next tax year on, to a few years past the last gilt in issue (those are said, not priced). */
export function taxYearsOffered(todayIso, { last = LADDER_YIELD_ASSUMPTION.lastLinkerYear, beyond = 10 } = {}) {
  const first = taxYearOf(todayIso) + 1;
  const out = [];
  for (let Y = first; Y <= Math.max(first, last + beyond); Y++) out.push(Y);
  return out;
}

/** The ladder's boxes: an amount a year, the first and last tax year, how it rises, the yield (percent, optional: the plan's). */
export function ladderCheck(values, { todayIso }) {
  const v = values || {}, errors = {}, out = {};
  box(errors, out, 'amount', v.amount, LADDER_LIMITS.amount);
  box(errors, out, 'yieldPct', v.yieldPct, LADDER_LIMITS.yieldPct, { optional: true, whole: false });
  const years = taxYearsOffered(todayIso);
  const Y = (x) => { const n = Math.round(+x); return years.includes(n) ? n : null; };
  out.fromTaxYear = Y(v.fromTaxYear); out.toTaxYear = Y(v.toTaxYear);
  if (out.fromTaxYear === null) errors.fromTaxYear = 'required';
  if (out.toTaxYear === null) errors.toTaxYear = 'required';
  if (out.fromTaxYear !== null && out.toTaxYear !== null && out.toTaxYear < out.fromTaxYear) errors.toTaxYear = 'beforeFirst';
  out.rises = LADDER_RISES.includes(v.rises) ? v.rises : 'cpi';
  return { ok: !Object.keys(errors).length, values: out, errors };
}

/**
 * A row a year from `fromTaxYear` to `toTaxYear`: the money for a tax year is needed at its start, so a rung ends on the
 * last day of March before it (LadderYield.rungEndsOn) and its years away are counted from today to that day. A year after
 * the last gilt in issue (`last`) is said, not priced. `ageAt(Y)`: the age in tax year Y, or null.
 */
export function ladderRowsOf({ amount, fromTaxYear, toTaxYear, todayIso, ageAt = null, last = LADDER_YIELD_ASSUMPTION.lastLinkerYear }) {
  const rows = [];
  for (let Y = fromTaxYear; Y <= toTaxYear; Y++) {
    rows.push({ taxYear: Y, yearsAway: Math.max(0, yearsBetween(todayIso, rungEndsOn(Y))), amount: n0(amount), priced: Y <= last, age: typeof ageAt === 'function' ? ageAt(Y) : null });
  }
  return rows;
}

/** The cost today of the priced rows at `y`, and at half a point lower and higher (LadderYield.costBand: one sum). */
export function ladderCostOf(rows, y) {
  const priced = (rows || []).filter((r) => r.priced);
  return { ...costBand(priced, y), cost: scheduleCost(priced, y), priced: priced.length, unpriced: (rows || []).length - priced.length };
}

/** The yield a ladder of this rise is priced on: the one typed, else the plan's (or the assumption's) for that rise. */
export function ladderYieldFor(rises, yields, typedPct = null) {
  if (isNum(typedPct)) return { y: typedPct / 100, from: 'typed' };
  const ys = yields || {};
  if (rises === 'level') return { y: isYield(ys.cash) ? ys.cash : LADDER_YIELD_ASSUMPTION.cash, from: ys.cashFrom || 'assumption' };
  return { y: isYield(ys.real) ? ys.real : LADDER_YIELD_ASSUMPTION.real, from: ys.realFrom || 'assumption' };
}

/**
 * The tax-free cash a cost takes out of the pension with it. 'drawdown' (every pound taxed: the tax-free part kept apart or
 * already taken): none, and the pots fall by the cost. 'ufpls' (a quarter of each payment tax-free): a quarter of what
 * leaves the pension, so what leaves is the cost and a third of it more — kept within the tax-free limit the engine starts
 * every run from, as far as the pension left today could still take its own quarter of it: T = (4·limit − pension + cost)/3,
 * between 0 and cost/3 (so T + (pension − cost − T)/4 never passes the limit). `pension`: the pension today, in pounds.
 */
export function taxFreeOf({ access, cost, pension, limit = TAX_FREE_LIMIT }) {
  const C = n0(cost), P = n0(pension);
  if (access !== 'ufpls' || !(C > 0)) return 0;
  return Math.max(0, Math.min(C / 3, (4 * limit - P + C) / 3));
}

const POTS = ['equityMin', 'bondMin', 'cashTarget', 'diversifierStart'];
/** The pension today, as the planner's what-ifs count it: the three pots and the diversifiers sleeve. */
export const pensionOf = (s) => POTS.reduce((t, k) => t + n0(s && s[k]), 0);
/** The pension's mix, as a taxable account can hold one ({ equity, bond, cash }; the sleeve counted with shares). */
export function pensionMixOf(s) {
  const eq = n0(s.equityMin) + n0(s.diversifierStart), b = n0(s.bondMin), c = n0(s.cashTarget);
  const t = eq + b + c;
  return t > 0 ? { equity: eq / t, bond: b / t, cash: c / t } : 'equity';
}

/**
 * The settings with the purchase made. `purchase` = { cost, taxFree, income: { annual, rises, startYear, endYear? } }, the
 * years plan years of the settings (year 0 the plan's first tax year: the engine moves them to the day it runs from, as it
 * moves every income row). No cost and no income: the settings themselves, untouched (the plan's own test, figure for
 * figure). Throws when what leaves is more than the pension holds.
 */
export function boughtSettings(settings, purchase) {
  const s = settings || {};
  const pu = purchase || {};
  const cost = n0(pu.cost), taxFree = n0(pu.taxFree);
  const inc = pu.income && n0(pu.income.annual) > 0 ? pu.income : null;
  if (!(cost > 0) && !inc) return settings;
  const out = { ...s };
  const take = cost + taxFree;
  if (take > 0) {
    const P = pensionOf(s);
    if (!(P > 0) || take > P + 1e-6) throw new Error('boughtSettings: more than the pension holds');
    const k = (P - take) / P;
    for (const key of POTS) if (n0(s[key]) > 0) out[key] = Math.round(n0(s[key]) * k);
    if (s.strategyParams && n0(s.strategyParams.sippTotal) > 0) out.strategyParams = { ...s.strategyParams, sippTotal: Math.round(n0(s.strategyParams.sippTotal) * k) };
    if (s.retired === false && s.potAtRetirement && typeof s.potAtRetirement === 'object' && n0(s.potAtRetirement.sipp) > 0) out.potAtRetirement = { ...s.potAtRetirement, sipp: Math.round(n0(s.potAtRetirement.sipp) * k) };
  }
  if (inc) {
    const row = { label: inc.label || ANNUITY_LABEL, startYear: Math.max(0, Math.round(n0(inc.startYear))), annual: Math.round(n0(inc.annual)), indexation: inc.rises === 'cpi' ? 'cpi' : 'level' };
    if (inc.endYear != null) row.endYear = Math.max(row.startYear, Math.round(n0(inc.endYear)));
    out.extraIncomes = [...(Array.isArray(s.extraIncomes) ? s.extraIncomes : []), row];
  }
  if (taxFree > 0) {
    const year = Math.max(0, Math.round(n0(pu.taxFreeYear)));
    out.windfalls = [...(Array.isArray(s.windfalls) ? s.windfalls : []), { label: TAX_FREE_LABEL, year, amount: Math.round(taxFree), wrapper: 'cash', mix: pensionMixOf(s) }];
  }
  return out;
}
