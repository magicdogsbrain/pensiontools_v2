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
import { discount, yearsBetween, usesLadder } from './LadderYield.js';
import { holdingsLines, normaliseWrapper, numOrNull } from './HoldingsRecord.js';
import { SUB_ASSET_PROFILES } from './SubAssetModel.js';
import { savingPathMixes } from './SavingPath.js';
import { deriveTiming } from './PlanTiming.js';
import { heldNowOf, isStatedPlan, noteFallback } from '../storage/stated.js';
import { heldDayOf } from './DrawingPot.js';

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

/**
 * Which ways hold the split in Settings (shares, bonds, cash, other): Pots & Valves and Buckets in order. The other seven
 * buy a ladder or a floor (LadderYield.usesLadder) and hold what that costs, whatever the split says.
 */
export const readsSplit = (strategyId) => !usesLadder(strategyId || 'pots-and-valves');

/** The ways that buy a ladder or floor and run the rest invested: the test runs that part in shares, whatever the split. */
const INVESTS_REST = Object.freeze(['ladder-and-ratchet', 'bridge-and-engine', 'floor-and-flex', 'floor-the-schedule', 'floor-to-age']);
/** Whether a way that buys its income keeps a part invested (the full ladder and the rotation only when the left-over is set to shares). */
export function investsPart(strategyId, { spareInvested = false } = {}) {
  return INVESTS_REST.includes(strategyId) || ((strategyId === 'full-il-gilt' || strategyId === 'gilt-rotation') && !!spareInvested);
}

/**
 * What a way that buys its income holds at the stop, from its own test's figures: the ladder or floor at its cost at the
 * plan's yield as bonds, the ladder's cash years as cash, what is left as shares when the way invests it, else as cash; as
 * shares of the pot the test uses at the stop (`pot`: the plan's middle projection). null when the pot does not buy it.
 * @param {{ strategyId: string, pot: number, cost: number, cash?: number, spareInvested?: boolean }} o  `cost` includes `cash`
 */
export function boughtMixAtStop({ strategyId, pot, cost, cash = 0, spareInvested = false }) {
  if (!(num(pot) > 0) || !(num(cost) > 0) || num(cost) > num(pot) + 0.5) return null;
  const c = Math.max(0, Math.min(num(cash), num(cost)));
  const left = Math.max(0, num(pot) - num(cost));
  const invested = investsPart(strategyId, { spareInvested });
  const amounts = { shares: invested ? left : 0, bonds: num(cost) - c, cash: c + (invested ? 0 : left), other: 0 };
  return { amounts, shares: mixOfAmounts(amounts).shares, pot: num(pot), cost: num(cost), cash: c, left, invested };
}

/**
 * (7.27.0) What a way that pays by contract holds today, by class, from its own ladder: the rungs still to come at their cost at
 * the plan's yield as bonds (the years after this tax year, each its need discounted to today), the cash its cash years still
 * need as cash (LadderPosition's `cashYears`: this year's payments to come and the later cash years), and what is left of the
 * pension `total` over those two as shares when the way invests it (investsPart), else as cash. The same make-up as
 * boughtMixAtStop, read on today. Null without a ladder, its place in it (`lp`) or a yield.
 * @param {{ strategyId: string, ladder: object, lp: object, y: number, total: number, todayIso: string, spareInvested?: boolean }} o
 * @returns {{ amounts, total, gilts, cash, left, invested }|null}
 */
export function planHoldsTodayOf({ strategyId, ladder, lp, y, total, todayIso, spareInvested = false }) {
  if (!ladder || !lp || !lp.cashYears || !Number.isFinite(+y)) return null;
  const Y = +lp.taxYear;
  const gilts = ladderYearsOf(ladder, { todayIso }).filter((r) => r.Y > Y).reduce((t, r) => t + r.need * discount(+y, r.yearsAway), 0);
  const cash = Math.max(0, num(lp.cashYears.need));
  const left = Math.max(0, num(total) - gilts - cash);
  const invested = investsPart(strategyId, { spareInvested });
  const amounts = { shares: invested ? left : 0, bonds: gilts, cash: cash + (invested ? 0 : left), other: 0 };
  return { amounts, total: CLASSES.reduce((t, k) => t + amounts[k], 0), gilts, cash, left, invested };
}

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
  const b = listByClass(holdings);
  return b ? { pension: b.pension, all: b.all, lines: b.lines, asOf: b.asOf } : null;
}

/** The list summed by class, by wrapper too (the pension, ISAs, taxable accounts) — one loop, so every total is the same to the penny. */
function listByClass(holdings) {
  const lines = holdingsLines(holdings).filter((l) => l && numOrNull(l.value) != null && numOrNull(l.value) > 0);
  if (!lines.length) return null;
  const pension = zero(), all = zero(), isa = zero(), taxable = zero();
  let asOf = null, anyIsa = false, anyTaxable = false;
  for (const l of lines) {
    const c = classOfLine(l), v = numOrNull(l.value);
    all[c] += v;
    const w = normaliseWrapper(l.wrapper);
    if (w === 'SIPP') pension[c] += v;
    else if (w === 'ISA') { isa[c] += v; anyIsa = true; }
    else if (w === 'GIA') { taxable[c] += v; anyTaxable = true; }
    const d = typeof l.asOf === 'string' ? l.asOf.slice(0, 10) : null;
    if (d && (!asOf || d > asOf)) asOf = d;
  }
  const updated = holdings && typeof holdings.updatedAt === 'string' ? holdings.updatedAt.slice(0, 10) : null;
  return { pension, all, isa: anyIsa ? isa : null, taxable: anyTaxable ? taxable : null, lines: lines.length, asOf: asOf || updated };
}

/**
 * What is held, as a dated statement (7.25.0; storage/stated.js HELD_SHAPE): a saved list's totals by class, written into
 * the plan as `heldNow` by step 4 of the chain and by every later change of the list (answers/plan/hold.js holdPatch), so the
 * mix today is read from the plan's own statement and the list is no longer read for it. Null with no line of value.
 * @param {object} holdings   the holdings record
 * @param {string} writtenAt  ISO: when it is written
 */
export function heldStatementOf(holdings, writtenAt) {
  const b = listByClass(holdings);
  if (!b) return null;
  return { asOf: b.asOf || null, writtenAt: String(writtenAt), from: 'saved-list', pension: b.pension, isa: b.isa, taxable: b.taxable, all: b.all, lines: b.lines, ladderYears: null };
}

/** The sources of the pension today (reading/money.js pensionToday `from`) that the mix today takes as a figure of their own. */
const PENSION_NOW_FROM = Object.freeze({ record: 'potRecord', checkIn: 'potRecord', saved: 'entered', answer: 'entered' });

/**
 * The mix today in pounds by class: what the person typed on the Transition tab (`transition.mixToday`), else the latest
 * record's pots (its amounts by class where it holds them), else a saved line-by-line list summed by class (the pension's
 * lines), else the plan's own starting figures.
 *
 * (F2) `pensionNow`: the pension today as the Review's "Where you are now" reads it (reading/money.js pensionToday, the one
 * reader: a saver's pot record or check-in, a drawn plan's month, what was entered). When it is newer than every figure by
 * class above (a saver's pot records hold a total only), the mix today is that figure: source 'potRecord' (a pot record or a
 * check-in, with its month) or 'entered' (the pension today as entered, undated, read only when nothing else is), its total
 * split in `splitIn` (shares of the whole: where the plan's own path holds the pension now), with `split: true`. A figure by
 * class of the same month keeps the place it had (it holds the classes). Only a plan with none of these falls back to the
 * plan's own starting figures.
 * @returns {{ amounts, total, shares, source: 'typed'|'record'|'list'|'plan'|'potRecord'|'entered', month: string|null, split?: true }}
 */
export function mixTodayOf(plan, { settings = null, pensionNow = null, splitIn = null } = {}) {
  // (7.26.0) the newest by date, not a fixed order: a mix typed (transition.mixToday), the newest month recorded, What you hold
  // (heldNow, on the day its list was saved: DrawingPot.heldDayOf), else, on a plan not yet brought up to date, the saved list.
  // Compared by month; a tie of months keeps the order before (typed, then a record, then the list). A typed mix with no day
  // still wins as before when nothing else is dated; a dated figure newer than it now wins over it.
  const found = [];
  const t = plan && isObj(plan.transition) && isObj(plan.transition.mixToday) ? plan.transition.mixToday : null;
  if (t && CLASSES.some((k) => num(t[k]) > 0)) found.push({ rank: 0, month: typeof t.asOf === 'string' ? t.asOf.slice(0, 7) : null, mix: () => ({ ...mixOfAmounts(t), source: 'typed', month: typeof t.asOf === 'string' ? t.asOf.slice(0, 7) : null }) });
  const r = latestRecord(plan);
  if (r) {
    const c = isObj(r.byClass) ? r.byClass : { shares: r.equity, bonds: r.bond, cash: r.cash, other: r.diversifier };
    const m = String(r.date || '').slice(0, 7) || null;
    found.push({ rank: 1, month: m, mix: () => ({ ...mixOfAmounts(c), source: 'record', month: m }) });
  }
  // what the plan states is held (7.25.0, heldNow): the saved list's totals, written once; the list is no longer read for it
  const held = heldNowOf(plan);
  if (held) {
    const day = heldDayOf(held, plan && plan.holdings);
    const m = day ? String(day).slice(0, 7) : held.asOf ? String(held.asOf).slice(0, 7) : null;
    found.push({ rank: 2, month: m, mix: () => (CLASSES.some((k) => num(held.pension[k]) > 0) ? { ...mixOfAmounts(held.pension), source: held.from === 'typed' ? 'typed' : 'list', month: m } : planMix(plan, settings)) });
  } else if (!isStatedPlan(plan)) {
    // a plan not yet brought up to date: the saved list itself, summed by class (the fallback, counted)
    const listed = heldListByClass(plan && plan.holdings);
    if (listed && CLASSES.some((k) => listed.pension[k] > 0)) found.push({ rank: 2, month: listed.asOf ? listed.asOf.slice(0, 7) : null, fallback: true, mix: () => ({ ...mixOfAmounts(listed.pension), source: 'list', month: listed.asOf ? listed.asOf.slice(0, 7) : null }) });
  }
  // (F2) the pension today as the Review reads it: a total, split in the shares the plan's path holds now
  const pn = isObj(pensionNow) && PENSION_NOW_FROM[pensionNow.from] && Number.isFinite(+pensionNow.value) && +pensionNow.value > 0 ? pensionNow : null;
  if (pn) {
    const source = pn.from === 'record' && pn.entered ? 'entered' : PENSION_NOW_FROM[pn.from];   // (F2) typed into a box: as entered
    const m = (source === 'potRecord' || pn.entered) && typeof pn.asOf === 'string' ? pn.asOf.slice(0, 7) : null;
    const sh = isObj(splitIn) && CLASSES.some((k) => num(splitIn[k]) > 0) ? splitIn : targetMixOf(settings || (plan && plan.stressTool && plan.stressTool.settings) || {});
    const w = CLASSES.reduce((t, k) => t + Math.max(0, num(sh[k])), 0);
    const amounts = zero();
    for (const k of CLASSES) amounts[k] = w > 0 ? +pn.value * Math.max(0, num(sh[k])) / w : (k === 'shares' ? +pn.value : 0);
    // the classes sum to the figure read, to the penny (the largest class takes what the division leaves)
    const big = CLASSES.reduce((b, k) => (amounts[k] > amounts[b] ? k : b), 'shares');
    amounts[big] += +pn.value - CLASSES.reduce((t, k) => t + amounts[k], 0);
    // a figure with a month is weighed with the others by month (a figure by class of the same month keeps its place); an
    // undated one only fills a page that has nothing else
    if (m) found.push({ rank: 1.5, month: m, mix: () => ({ ...mixOfAmounts(amounts), source, month: m, split: true }) });
    else if (!found.length) return { ...mixOfAmounts(amounts), source, month: null, split: true };
  }
  if (!found.length) return planMix(plan, settings);
  const undatedTyped = found.find((f) => f.rank === 0 && !f.month);
  const dated = found.filter((f) => f.month);
  const best = dated.sort((a, b) => (a.month === b.month ? a.rank - b.rank : a.month < b.month ? 1 : -1))[0] || null;
  // a typed mix with no day: it wins as it did (it was typed after anything stored before days were kept)
  const pick = undatedTyped || best || found.sort((a, b) => a.rank - b.rank)[0];
  if (pick.fallback) noteFallback('heldList');
  return pick.mix();
}

function planMix(plan, settings) {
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

/**
 * (F2) The gilts held against the plan's ladder, as the Review's test on what is held counts them (HeldForTest.heldForTestOf):
 * `heldGilts` { held, plan, margin, from, asOf } — the gilts held, the plan's gilts today, the margin in pounds (HeldAgainstPlan:
 * a twentieth of the pension held). → { share (1 within the margin or above, else held ÷ plan), how: 'asPlan'|'share'|'over',
 * amount, from, asOf } or null with no gilts held.
 */
export function heldSharesOf(heldGilts) {
  const G = isObj(heldGilts) ? num(heldGilts.held) : 0, P = isObj(heldGilts) ? num(heldGilts.plan) : 0;
  if (!(G >= 0.5) || !(P > 0)) return null;
  const how = Math.abs(G - P) <= num(heldGilts.margin) ? 'asPlan' : G < P ? 'share' : 'over';
  return { share: how === 'share' ? G / P : 1, how, amount: G, from: heldGilts.from || null, asOf: heldGilts.asOf || null };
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
    .map((r) => ({ Y: +r.Y, need: num(r.need), yearsAway: Math.max(0, yearsBetween(todayIso, String(r.matures || (r.Y + '-03-31'))) ), ...(Number.isFinite(+r.age) ? { age: +r.age } : {}) }));
}

/** Whether the plan's timing reads as already stopped (a plan drawing since a date it does not give has no stop month). */
function retiredMode(s, now) {
  try { return deriveTiming(s, now).mode === 'retired'; } catch { return false; }
}

/** Whether two mixes are the same to the half point in every class. */
const sameMixes = (a, b) => !!a && !!b && CLASSES.every((k) => Math.abs(num(a[k]) - num(b[k])) < 0.005);

/**
 * The Transition tab's reading (7.15.0), by class and by year.
 *   - A way that reads the split (Pots & Valves, Buckets in order): the mix today, the plan's mix and the path between them
 *     over the moving window, where today sits against the path, this year's step in pounds (new money first), the choice
 *     to keep the mix as it is.
 *   - A way that buys a ladder or floor, work stopped: no mix to move to and nothing worked out to sell (`target` null).
 *   - A way that buys a ladder or floor, still saving: the target is what the way holds at the stop (`bought`, from its own
 *     test: boughtMixAtStop); without it, no target, and `boughtAt` null with `boughtCost` saying what it would cost.
 *   - For a ladder: each year funded or not, what the gaps cost, and what the money for rungs this year would fund under
 *     each order of buying (typed, else the bonds part of this year's step).
 * @param {object} plan  the stored plan
 * @param {{ now: Date, settings?: object, ladder?: object|null, yields?: { real: number }|null,
 *   bought?: { pot: number, cost: number, cash?: number, spareInvested?: boolean, affordable?: boolean }|null,
 *   planPayIn?: number|null, spareInvested?: boolean, pensionNow?: object|null, payIn?: object|null }} o  `payIn`: (F2) what goes in
 *   this year (src/reading/payInNow.js payInThisYearOf), for the words beside the plan's pay-in
 */
export function movingOf(plan, { now, settings = null, ladder = null, yields = null, bought = null, planPayIn = null, spareInvested = false, pensionNow = null, payIn = null, contractYears = null, heldGilts = null, rotation = null } = {}) {
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  const tr = plan && isObj(plan.transition) ? plan.transition : {};
  const strategyId = s.strategyId || 'pots-and-valves';
  const ladderWay = !readsSplit(strategyId);
  const stop = stopMonthOf(plan, { now, settings: s });
  const monthsToStop = stop && monthIndex(stop) != null ? monthIndex(stop) - monthIndex(monthOfDate(now)) : null;
  // stopped: the stop month has come, or the plan says work has stopped without saying when (deriveTiming's 'retired')
  const stopped = (monthsToStop != null && monthsToStop <= 0) || retiredMode(s, now);
  const yearsToStop = stopped || monthsToStop == null ? 0 : Math.max(0, monthsToStop / 12);
  let target = targetMixOf(s), targetFrom = 'split', boughtAt = null;
  if (ladderWay) {
    boughtAt = !stopped && bought && bought.affordable !== false ? boughtMixAtStop({ strategyId, ...bought }) : null;
    target = boughtAt ? boughtAt.shares : null;
    targetFrom = boughtAt ? 'bought' : 'none';
  }
  let saving = target;
  try { saving = savingPathMixes(s, null, plan && plan.accumulationTool && plan.accumulationTool.settings, plan && plan.phases).saving; } catch { saving = target; }
  const from = saving ? { shares: num(saving.equity), bonds: num(saving.bond), cash: num(saving.cash), other: 0 } : zero();
  const sum = CLASSES.reduce((t, k) => t + from[k], 0);
  const fromMix = sum > 0 ? from : target;
  const window = windowOfPlan(plan);
  const path = target ? pathOf({ from: fromMix, target, yearsToStop, window }) : null;
  const aim = path ? path.years[0].mix : null;
  // (F2) the mix today, from the newest figure the Review reads too; a total alone is split where the plan's path is now
  const today = mixTodayOf(plan, { settings: s, pensionNow, splitIn: path ? path.now : fromMix });
  // a total split in the path's own shares says nothing of how far the pension is from the path: no drift is worked out
  const drift = path && !today.split ? driftOf(today.shares, path.now) : null;
  const keep = target && isObj(tr.keepMix) && typeof tr.keepMix.at === 'string' ? { at: tr.keepMix.at.slice(0, 10) } : null;
  // new money this year: what the person typed (0 included), else the plan's own pay-in for a year while saving
  const typedNew = tr.newMoney != null && Number.isFinite(+tr.newMoney);
  // the plan's pay-in for this year, over the months left before the stop when fewer than twelve (NOT-FIXED 7.12.0 #11:
  // a stop in the year counted a whole year's pay-in)
  const payInMonths = !stopped && monthsToStop != null ? Math.max(0, Math.min(12, monthsToStop)) : 12;
  const payInYear = !stopped && num(planPayIn) > 0 ? num(planPayIn) * payInMonths / 12 : 0;
  const newMoney = typedNew ? Math.max(0, num(tr.newMoney)) : payInYear;
  const newMoneyFrom = typedNew ? 'typed' : payInYear > 0 ? 'plan' : null;
  const step = target && !keep ? stepThisYear({ amounts: today.amounts, aim, newMoney }) : null;
  const bondsRow = step ? step.rows.find((r) => r.cls === 'bonds') : null;
  const stepToBonds = bondsRow ? bondsRow.fromNewMoney + bondsRow.bought : 0;
  const typedRung = tr.rungMoney != null && Number.isFinite(+tr.rungMoney);
  const rungMoney = typedRung ? Math.max(0, num(tr.rungMoney)) : stepToBonds >= 1 ? Math.round(stepToBonds) : null;
  const rungMoneyFrom = typedRung ? 'typed' : rungMoney != null ? 'step' : null;
  let funding = null, rotatedOnly = null;
  const cashYears = ladder && Array.isArray(ladder.years) ? ladder.years.filter((r) => r && r.from === 'cash').map((r) => +r.Y).filter(Number.isFinite) : [];
  if (ladder && yields && Number.isFinite(+yields.real)) {
    const todayIso = monthOfDate(now) + '-' + String(now.getDate()).padStart(2, '0');
    // (F2) the years the plan pays by contract, as its document's year-by-year table has them (`contractYears`, when there is
    // one), each priced at its own year: a year beyond the longest gilt used to take that gilt's end date, so every such gap
    // cost the same today
    const by = Array.isArray(contractYears) ? new Set(contractYears.map(Number)) : null;
    const all = ladderYearsOf(ladder, { todayIso }).filter((r) => !by || by.has(r.Y)).map((r) => ({ ...r, yearsAway: Math.max(0, yearsBetween(todayIso, r.Y + '-03-31')) }));
    // (known list, item B) a ladder with rotation and no plan document (`rotation`: its cut age and the fall that sells): the
    // years to the cut age are paid by contract; the years after it are paid by their rungs unless the rotation sells them,
    // which only the plan's test can say. They are said apart and counted in no total here. A document's years: as above.
    const cut = !by && isObj(rotation) && Number.isFinite(+rotation.cutAge) ? +rotation.cutAge : null;
    const after = cut != null ? all.filter((r) => Number.isFinite(r.age) && r.age > cut) : [];
    const rows = after.length ? all.filter((r) => !after.includes(r)) : all;
    const rotated = after.length ? { cutAge: cut, trigger: Number.isFinite(+rotation.trigger) ? +rotation.trigger : 30, years: after.map((r) => r.Y) } : null;
    if (rows.length) {
      const typed = isObj(tr.funded) && Object.keys(tr.funded).length > 0;
      // (F2) nothing typed: the gilts held count as the Review counts them (HeldForTest.heldForTestOf, the margin of
      // HeldAgainstPlan.js): within the margin of the plan's gilts, or above them, every year paid; below, each year that share
      const held = heldSharesOf(heldGilts);
      const pays = typed ? tr.funded : held ? Object.fromEntries(rows.map((r) => [r.Y, r.need * held.share])) : {};
      const f = ladderFunding(rows, pays, { y: +yields.real });
      const budget = rungMoney || 0;
      funding = { ...f, y: +yields.real, budget, orders: fundingOrders(f.rows.filter((r) => !r.funded), budget), cashYears, typed, ...(!typed && held ? { held } : {}), ...(rotated ? { rotated } : {}) };
    } else if (rotated) rotatedOnly = { ...rotated, ...(cashYears.length ? { cashYears } : {}) };   // (7.36.0) every rung year after the cut age: no table, the later years said alone
  }
  return {
    strategyId, ladderWay, investsPart: ladderWay && investsPart(strategyId, { spareInvested: bought ? bought.spareInvested : spareInvested }),
    today, target, targetFrom, boughtAt, boughtCost: ladderWay && !stopped && bought && num(bought.cost) > 0 ? { cost: num(bought.cost), pot: num(bought.pot) } : null,
    from: fromMix, sameMix: !stopped && !!target && sameMixes(fromMix, target),
    window, windowChosen: windowChosenOf(plan), stop, yearsToStop, path, aim, drift, keep,
    newMoney, newMoneyFrom, planPayIn: payInYear, payInMonths, ...(!stopped && payIn ? { payInNow: payIn } : {}), step, rungMoney, rungMoneyFrom, funding, ...(rotatedOnly ? { rotatedOnly } : {}), stopped
  };
}
