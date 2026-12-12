/**
 * Moving between mixes by class and by year (7.15.0): what the Transition tab reads, with no fund, share or gilt named.
 *
 *   mixTodayOf(plan, { typed })           the mix today in pounds by class: typed (transition.mixToday), else the latest
 *                                         record's pots, else the plan's own starting figures
 *   targetMixOf(settings)                 the plan's mix as shares of the whole, from its own split (shares, bonds, cash, other)
 *   pathOf({ from, target, yearsToStop, window })    the mix the path reaches at the end of each year until the stop: the
 *                                         mix while saving before the window opens, a straight line through it, the target at the stop
 *   heldListByClass(holdings)             a saved line-by-line list (before 7.15.0) summed into the four classes, once
 *   movingOf(plan, { now, settings, ladder })   the whole Transition tab's reading
 *   stepThisYear({ amounts, aim, newMoney })   this year's step in pounds by class: new money goes to the classes below the
 *                                         aim first, and only what it cannot cover is sold from those above
 *   driftOf(sharesNow, aim)               how far each class is from where the path is now, in points, and the largest
 *   ladderFunding(rows, funded, { y })    each year of a ladder's schedule funded or not, what the years not funded cost at
 *                                         the plan's yield
 *   fundingOrders(unfunded, budget, { y }) which years a sum would fund under each order of buying: nearest first, spread
 *                                         evenly, all at once
 *
 * Pure: no storage, no DOM, no clock of its own. Pounds are today's money.
 */
import { moveYearsOf, stopMonthOf, windowChosenOf } from './Phases.js';
import { discount, yearsBetween } from './LadderYield.js';
import { holdingsLines, normaliseWrapper, numOrNull } from './HoldingsRecord.js';
import { SUB_ASSET_PROFILES } from './SubAssetModel.js';
import { savingPathMixes } from './SavingPath.js';
import { deriveTiming } from './PlanTiming.js';

export const CLASSES = Object.freeze(['shares', 'bonds', 'cash', 'other']);
export const CLASS_WORDS = Object.freeze({ shares: 'Shares', bonds: 'Bonds', cash: 'Cash', other: 'Other' });
/** The years the path may take, and its length unless the plan says otherwise (the engine's own assumption). */
export const WINDOW_LIMITS = Object.freeze({ min: 0, max: 15, def: 10 });

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const zero = () => ({ shares: 0, bonds: 0, cash: 0, other: 0 });
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Pounds by class → { amounts, total, shares } (shares of the whole; all 0 when there is nothing). */
export function mixOfAmounts(a) {
  const amounts = zero();
  for (const k of CLASSES) amounts[k] = Math.max(0, num(a && a[k]));
  const total = CLASSES.reduce((t, k) => t + amounts[k], 0);
  const shares = zero();
  if (total > 0) for (const k of CLASSES) shares[k] = amounts[k] / total;
  return { amounts, total, shares };
}

/** The plan's own split in pounds by class (its Stress settings' pots). */
export const splitOfSettings = (s) => ({ shares: num(s && s.equityMin), bonds: num(s && s.bondMin), cash: num(s && s.cashTarget), other: num(s && s.diversifierStart) });

/** The plan's mix as shares of the whole. */
export function targetMixOf(settings) { return mixOfAmounts(splitOfSettings(settings)).shares; }

/** The latest record with pots in it, by date. */
function latestRecord(plan) {
  const h = plan && plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
  return h.filter((r) => isObj(r) && (num(r.equity) + num(r.bond) + num(r.cash)) > 0).sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).pop() || null;
}

/** A line's class: its sub-class's bucket (SubAssetModel), cash lines and the cash wrapper as cash, anything unknown as shares. */
function classOfLine(l) {
  if (normaliseWrapper(l.wrapper) === 'CASH' || l.kind === 'cash') return 'cash';
  if (l.kind === 'gilt') return 'bonds';
  const prof = l.subClass && SUB_ASSET_PROFILES[l.subClass];
  const b = prof ? prof.bucket : null;
  return b === 'bonds' ? 'bonds' : b === 'cash' ? 'cash' : b === 'diversifiers' ? 'other' : 'shares';
}

/**
 * A saved line-by-line list (What you hold, before 7.15.0) summed into the four classes: the pension's lines (SIPP), and
 * every line. Read once to fill the mix today when nothing newer says it; the list itself stays in storage, untouched.
 * @returns {{ pension: object, all: object, lines: number, asOf: string|null }|null}  pounds by class; null with no line of value
 */
export function heldListByClass(holdings) {
  const lines = holdingsLines(holdings).filter((l) => l && numOrNull(l.value) != null && numOrNull(l.value) > 0);
  if (!lines.length) return null;
  const pension = zero(), all = zero();
  let asOf = null;
  for (const l of lines) {
    const c = classOfLine(l), v = numOrNull(l.value);
    all[c] += v;
    if (normaliseWrapper(l.wrapper) === 'SIPP') pension[c] += v;
    const d = typeof l.asOf === 'string' ? l.asOf.slice(0, 10) : null;
    if (d && (!asOf || d > asOf)) asOf = d;
  }
  const updated = holdings && typeof holdings.updatedAt === 'string' ? holdings.updatedAt.slice(0, 10) : null;
  return { pension, all, lines: lines.length, asOf: asOf || updated };
}

/**
 * The mix today in pounds by class: what the person typed on the Transition tab (`transition.mixToday`), else the latest
 * record's pots (its amounts by class where it holds them), else a saved line-by-line list summed by class (the pension's
 * lines), else the plan's own starting figures.
 * @returns {{ amounts, total, shares, source: 'typed'|'record'|'list'|'plan', month: string|null }}
 */
export function mixTodayOf(plan, { settings = null } = {}) {
  const t = plan && isObj(plan.transition) && isObj(plan.transition.mixToday) ? plan.transition.mixToday : null;
  if (t && CLASSES.some((k) => num(t[k]) > 0)) return { ...mixOfAmounts(t), source: 'typed', month: typeof t.asOf === 'string' ? t.asOf.slice(0, 7) : null };
  const r = latestRecord(plan);
  if (r) {
    const c = isObj(r.byClass) ? r.byClass : { shares: r.equity, bonds: r.bond, cash: r.cash, other: r.diversifier };
    return { ...mixOfAmounts(c), source: 'record', month: String(r.date || '').slice(0, 7) || null };
  }
  const listed = heldListByClass(plan && plan.holdings);
  if (listed && CLASSES.some((k) => listed.pension[k] > 0)) return { ...mixOfAmounts(listed.pension), source: 'list', month: listed.asOf ? listed.asOf.slice(0, 7) : null };
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  return { ...mixOfAmounts(splitOfSettings(s)), source: 'plan', month: null };
}

/** The path's length in years: the plan's moving window when chosen (phases.moving.window), 0 to 15, else 10 (Phases.moveYearsOf). */
export const windowOfPlan = (plan) => moveYearsOf(plan);

/**
 * The share of the move made by the end of plan year k (k = 1 is this year), with `yearsToStop` years until the stop and
 * a window of `window` years before it: 0 before the window opens, a straight line through it, 1 at the stop (and after).
 */
export function movedBy(k, yearsToStop, window) {
  const W = Math.max(0, Math.round(num(window)));
  const left = num(yearsToStop) - k;   // years still to the stop at the end of year k
  if (left <= 0) return 1;
  if (W === 0 || left >= W) return 0;
  return (W - left) / W;
}

/**
 * The mix at the end of each year from now to the stop (at least this year), as shares: the mix `from` (while saving) until
 * the window opens, a straight line through the window, `target` at the stop. `now` is where the path is today.
 */
export function pathOf({ from, target, yearsToStop, window }) {
  const n = Math.max(1, Math.ceil(num(yearsToStop)));
  const at = (m) => { const mix = zero(); for (const c of CLASSES) mix[c] = num(from[c]) + (num(target[c]) - num(from[c])) * m; return mix; };
  const out = [];
  for (let k = 1; k <= n; k++) { const m = movedBy(k, yearsToStop, window); out.push({ year: k, moved: m, mix: at(m) }); }
  return { now: at(movedBy(0, yearsToStop, window)), years: out };
}

/**
 * This year's step in pounds by class, from `amounts` (pounds by class now) to the `aim` (shares at the end of the year),
 * with `newMoney` pounds coming in during it. New money goes first to the classes furthest below their aim; only what it
 * cannot cover is moved out of the classes above (a sale).
 * @returns {{ rows: [{ cls, now, aimAmount, fromNewMoney, bought, sold, after }], newMoney, sold, bought, total }}
 */
export function stepThisYear({ amounts, aim, newMoney = 0 }) {
  const nm = Math.max(0, num(newMoney));
  const total = CLASSES.reduce((t, k) => t + Math.max(0, num(amounts && amounts[k])), 0) + nm;
  const rows = CLASSES.map((cls) => {
    const now = Math.max(0, num(amounts && amounts[cls]));
    return { cls, now, aimAmount: total * Math.max(0, num(aim && aim[cls])), fromNewMoney: 0, bought: 0, sold: 0, after: now };
  });
  const short = rows.filter((r) => r.aimAmount > r.now).map((r) => ({ r, need: r.aimAmount - r.now }));
  const needAll = short.reduce((t, x) => t + x.need, 0);
  // new money first, shared across the classes below their aim by what each is short
  let left = nm;
  for (const x of short) { const give = needAll > 0 ? Math.min(x.need, nm * (x.need / needAll)) : 0; x.r.fromNewMoney = give; x.need -= give; left -= give; }
  // new money beyond every shortfall goes in the aim's own shares
  if (left > 1e-9) for (const r of rows) r.fromNewMoney += left * Math.max(0, num(aim && aim[r.cls]));
  // what new money could not cover is sold from the classes above their aim and bought in those below
  const over = rows.filter((r) => r.now + r.fromNewMoney > r.aimAmount);
  const stillShort = short.reduce((t, x) => t + Math.max(0, x.need), 0);
  const overAll = over.reduce((t, r) => t + (r.now + r.fromNewMoney - r.aimAmount), 0);
  const move = Math.min(stillShort, overAll);
  for (const r of over) r.sold = overAll > 0 ? move * ((r.now + r.fromNewMoney - r.aimAmount) / overAll) : 0;
  for (const x of short) x.r.bought = stillShort > 0 ? move * (Math.max(0, x.need) / stillShort) : 0;
  for (const r of rows) r.after = r.now + r.fromNewMoney + r.bought - r.sold;
  return { rows, newMoney: nm, sold: rows.reduce((t, r) => t + r.sold, 0), bought: rows.reduce((t, r) => t + r.bought + r.fromNewMoney, 0), total };
}

/** How far each class is from the aim, in points (positive: above it), and the largest gap either way. */
export function driftOf(sharesNow, aim) {
  const by = {};
  let largest = 0;
  for (const k of CLASSES) { by[k] = (num(sharesNow && sharesNow[k]) - num(aim && aim[k])) * 100; if (Math.abs(by[k]) > Math.abs(largest)) largest = by[k]; }
  return { by, largest };
}

/**
 * A ladder's schedule against what the person has ticked as funded: `rows` = [{ Y, need, yearsAway }] (the rungs, not the
 * cash years), `funded` = { [taxYear]: what that rung will pay }. A year is funded when what is typed covers its need.
 * @returns {{ rows: [{ Y, need, pays, funded, gap, gapCost }], fundedYears, gapYears, gapCost }}
 */
export function ladderFunding(rows, funded, { y }) {
  const f = isObj(funded) ? funded : {};
  const out = (rows || []).filter((r) => r && num(r.need) > 0).map((r) => {
    const pays = Math.max(0, num(f[r.Y]));
    const gap = Math.max(0, num(r.need) - pays);
    return { Y: r.Y, need: num(r.need), yearsAway: num(r.yearsAway), pays, funded: gap < 1, gap, gapCost: gap * discount(y, num(r.yearsAway)) };
  });
  return { rows: out, fundedYears: out.filter((r) => r.funded).map((r) => r.Y), gapYears: out.filter((r) => !r.funded).map((r) => r.Y), gapCost: out.reduce((t, r) => t + r.gapCost, 0) };
}

/**
 * Which of the years not funded a sum would fund, under each order of buying:
 *   nearest   the nearest years first, each in full, until the sum runs out (the last one in part);
 *   even      the same share of every year not funded;
 *   allAtOnce every year at once: whether the sum covers them all, and what all of them cost.
 * @param {Array<{ Y, gap, gapCost }>} unfunded  ladderFunding's rows not funded
 */
export function fundingOrders(unfunded, budget) {
  const list = (unfunded || []).filter((r) => r && r.gapCost > 0).slice().sort((a, b) => a.Y - b.Y);
  const B = Math.max(0, num(budget));
  const all = list.reduce((t, r) => t + r.gapCost, 0);
  const nearest = [];
  let left = B;
  for (const r of list) {
    if (left <= 0) break;
    const share = Math.min(1, left / r.gapCost);
    nearest.push({ Y: r.Y, share });
    left -= r.gapCost * share;
  }
  const evenShare = all > 0 ? Math.min(1, B / all) : 0;
  return { budget: B, nearest, even: { share: evenShare, years: list.map((r) => r.Y) }, allAtOnce: { cost: all, covered: B >= all - 0.5 } };
}

/** A month 'YYYY-MM' from a Date (local time, as the planner's one clock reads it). */
const monthOfDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const monthIndex = (ym) => { const m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? +m[1] * 12 + (+m[2] - 1) : null; };

/**
 * The ladder's years for the Transition tab: a built ladder's rungs (buildGiltLadder, or a plan document's), not its cash
 * years, each with what it pays and how far away it ends.
 */
export function ladderYearsOf(ladder, { todayIso }) {
  if (!ladder || !Array.isArray(ladder.years)) return [];
  return ladder.years.filter((r) => r && r.from !== 'cash' && r.from !== 'none' && num(r.need) > 0)
    .map((r) => ({ Y: +r.Y, need: num(r.need), yearsAway: Math.max(0, yearsBetween(todayIso, String(r.matures || (r.Y + '-03-31'))) ) }));
}

/** Whether the plan's timing reads as already stopped (a plan drawing since a date it does not give has no stop month). */
function retiredMode(s, now) {
  try { return deriveTiming(s, now).mode === 'retired'; } catch { return false; }
}

/**
 * The Transition tab's reading (7.15.0), by class and by year: the mix today, the plan's target and the path between them
 * over the moving window, where today sits against the path, this year's step in pounds (new money first), the choice to
 * keep the mix as it is, and for a ladder each year funded or not with what the gaps cost and what this year's step would
 * fund under each order of buying.
 * @param {object} plan  the stored plan
 * @param {{ now: Date, settings?: object, ladder?: object|null, yields?: { real: number }|null }} o
 */
export function movingOf(plan, { now, settings = null, ladder = null, yields = null } = {}) {
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  const tr = plan && isObj(plan.transition) ? plan.transition : {};
  const today = mixTodayOf(plan, { settings: s });
  const target = targetMixOf(s);
  let saving = target;
  try { saving = savingPathMixes(s, null, plan && plan.accumulationTool && plan.accumulationTool.settings, plan && plan.phases).saving; } catch { saving = target; }
  const from = { shares: num(saving.equity), bonds: num(saving.bond), cash: num(saving.cash), other: 0 };
  const sum = CLASSES.reduce((t, k) => t + from[k], 0);
  const fromMix = sum > 0 ? from : target;
  const window = windowOfPlan(plan);
  const stop = stopMonthOf(plan, { now, settings: s });
  const monthsToStop = stop && monthIndex(stop) != null ? monthIndex(stop) - monthIndex(monthOfDate(now)) : null;
  const yearsToStop = monthsToStop == null ? 0 : Math.max(0, monthsToStop / 12);
  const path = pathOf({ from: fromMix, target, yearsToStop, window });
  const aim = path.years[0].mix;
  const drift = driftOf(today.shares, path.now);
  const keep = isObj(tr.keepMix) && typeof tr.keepMix.at === 'string' ? { at: tr.keepMix.at.slice(0, 10) } : null;
  const newMoney = Math.max(0, num(tr.newMoney));
  const step = keep ? null : stepThisYear({ amounts: today.amounts, aim, newMoney });
  let funding = null;
  if (ladder && yields && Number.isFinite(+yields.real)) {
    const todayIso = monthOfDate(now) + '-' + String(now.getDate()).padStart(2, '0');
    const rows = ladderYearsOf(ladder, { todayIso });
    if (rows.length) {
      const f = ladderFunding(rows, isObj(tr.funded) ? tr.funded : {}, { y: +yields.real });
      const budget = step ? step.rows.find((r) => r.cls === 'bonds') : null;
      const toBonds = budget ? budget.fromNewMoney + budget.bought : 0;
      funding = { ...f, y: +yields.real, budget: toBonds, orders: fundingOrders(f.rows.filter((r) => !r.funded), toBonds) };
    }
  }
  return {
    today, target, from: fromMix, window, windowChosen: windowChosenOf(plan), stop, yearsToStop, path, aim, drift, keep, newMoney, step, funding,
    // stopped: the stop month has come, or the plan says work has stopped without saying when (deriveTiming's 'retired')
    stopped: (monthsToStop != null && monthsToStop <= 0) || retiredMode(s, now)
  };
}
