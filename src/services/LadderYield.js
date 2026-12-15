/**
 * A gilt ladder as income by year, priced from ONE yield (7.15.0).
 *
 * The planner no longer holds a list of gilts or follows their prices. A ladder is a schedule: an amount a year for each
 * year covered, either rising with prices or fixed. What it costs today comes from one yield held on the plan:
 *   - `ladderRealYield`  the yield above inflation, for a schedule that rises with prices (index-linked gilts);
 *   - `ladderCashYield`  the yield in pounds, for a fixed schedule (conventional gilts, or cash held to the year).
 * Each defaults to the dated figure below, set by hand (the Assumptions page shows it and its date). The person can see
 * and change either; the cost is shown at that yield and at half a point lower and higher.
 *
 * Cost of a schedule: each year's amount divided by (1 + yield) to the power of the years away, summed. A year's money is
 * needed at the start of its tax year, so a rung is "an index-linked gilt ending in or just before the year the money is
 * needed": no gilt is named and no nominal amount is worked out.
 *
 * Pure: no storage, no DOM, no clock of its own.
 */
import { statedOf, isStatedPlan, noteFallback, READ_MARK } from '../storage/stated.js';

/** The yields a plan uses until the person sets its own, and the date we set them. */
export const LADDER_YIELD_ASSUMPTION = Object.freeze({
  real: 0.020,          // above inflation, a year: a little under the Bank of England's real curve at ten to thirty years
  cash: 0.045,          // in pounds, a year: near the Bank of England's nominal curve at five to ten years
  asOf: '2026-12-10',
  source: "set by hand from the Bank of England's published gilt yield curves",
  // the last year index-linked gilts in issue run to, as at the date above (a ladder cannot buy a year beyond it)
  lastLinkerYear: 2073
});

/** Where the public list of gilts in issue is published (the tool links to it and names none). */
export const GILTS_IN_ISSUE_URL = 'https://www.dmo.gov.uk/data/pdfdatareport?reportCode=D1A';

/** The kind of gilt a rung is, in words. */
export const RUNG_KIND_WORDS = Object.freeze({
  rising: 'an index-linked gilt ending in or just before the year the money is needed',
  fixed: 'a conventional gilt (or cash) ending in or just before the year the money is needed'
});

/** The strategies that buy years of income in advance and so price rungs from the yield. */
export const LADDER_STRATEGY_IDS = Object.freeze(['full-il-gilt', 'gilt-rotation', 'ladder-and-ratchet', 'bridge-and-engine', 'floor-and-flex', 'floor-the-schedule', 'floor-to-age']);
export const usesLadder = (strategyId) => LADDER_STRATEGY_IDS.includes(strategyId);

/** Plans made on or after this day (the 7.15.0 release) never get a kept yield: they never had a ladder cost to keep. */
export const KEPT_YIELD_MADE_BEFORE = '2026-12-13';

/**
 * The plan's settings as read, marked for a kept yield (fix round, 7.15.0; worked out in reading/ladderYield.js): a plan made
 * before 7.15.0 (its `createdAt`, or none; a copy's `madeAt`, the day its original was made) whose SAVED way buys a ladder and holds no yield nor mark of its own gets
 * `ladderYieldKeep: <that way>`, in memory only. Anything else is returned as given. Engine-free.
 */
export function ladderYieldMarkOf(scenario, settings) {
  if (!settings || typeof settings !== 'object') return settings;
  // a mark is the read's alone: one that reached storage by mistake is never trusted
  const { ladderYieldKeep: _stale, ...s } = settings;
  if (isYield(s.ladderRealYield) || s.ladderYieldFrom) return s;
  const stored = scenario && scenario.stressTool && scenario.stressTool.settings && typeof scenario.stressTool.settings === 'object' ? scenario.stressTool.settings : null;
  const saved = (stored && stored.strategyId) || s.strategyId;
  if (!usesLadder(saved) || saved !== s.strategyId) return s;
  // (7.25.0) a plan brought up to date states whether its ladder keeps a cost and the yield that keeps it (storage/stated.js):
  // read from there, never from the day it was made nor from the gilt price copy
  const st = statedOf(scenario, 'stress');
  if ('ladderYieldKeep' in st) {
    if (!st.ladderYieldKeep) return s;
    return { ...s, ladderYieldKeep: saved, [READ_MARK]: { ...(s[READ_MARK] && typeof s[READ_MARK] === 'object' ? s[READ_MARK] : {}), ladderRealYield: isYield(st.ladderRealYield) ? st.ladderRealYield : null } };
  }
  if (isStatedPlan(scenario)) return s;   // brought up to date with none kept: none
  noteFallback('ladderKeep');
  // a copy carries the day its original was first made (`madeAt`, services/PlanCopy.js): it is read as its original is
  const madeOn = scenario ? [scenario.madeAt, scenario.createdAt].find((v) => typeof v === 'string' && v) : null;
  const made = madeOn ? madeOn.slice(0, 10) : null;
  if (made && made >= KEPT_YIELD_MADE_BEFORE) return s;
  return { ...s, ladderYieldKeep: saved };
}

/** A yield as a plan may store it: a number from −5% to 15% a year. */
export const isYield = (v) => typeof v === 'number' && Number.isFinite(v) && v > -0.05 && v < 0.15;

/**
 * The yields a plan's settings price its ladder on: its own when it holds them, else the assumption. `from` says which:
 * 'plan' (the person's, or one given to a saved plan so its ladder keeps its cost: `ladderYieldFrom: 'cost'` then says so),
 * or 'assumption'.
 */
export function ladderYieldsOf(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const ownReal = isYield(s.ladderRealYield), ownCash = isYield(s.ladderCashYield);
  return {
    real: ownReal ? s.ladderRealYield : LADDER_YIELD_ASSUMPTION.real,
    cash: ownCash ? s.ladderCashYield : LADDER_YIELD_ASSUMPTION.cash,
    realFrom: ownReal ? (s.ladderYieldFrom === 'cost' ? 'cost' : 'plan') : 'assumption',
    cashFrom: ownCash ? 'plan' : 'assumption',
    asOf: LADDER_YIELD_ASSUMPTION.asOf
  };
}

/** What £1 needed `years` from now costs today at `y` a year. */
export const discount = (y, years) => Math.pow(1 + y, -Math.max(0, years));

/**
 * The cost today of a schedule at one yield: Σ amount / (1 + y)^yearsAway.
 * @param {Array<{ yearsAway: number, amount: number }>} rows
 * @param {number} y
 */
export function scheduleCost(rows, y) {
  let c = 0;
  for (const r of rows || []) if (r && +r.amount > 0) c += +r.amount * discount(y, +r.yearsAway || 0);
  return c;
}

/** The cost at `y` and at half a point lower and higher (a lower yield costs more). */
export function costBand(rows, y) {
  return { yield: y, cost: scheduleCost(rows, y), lower: { yield: y - 0.005, cost: scheduleCost(rows, y - 0.005) }, higher: { yield: y + 0.005, cost: scheduleCost(rows, y + 0.005) } };
}

/**
 * The one yield at which `costAt(y)` equals `target` (costAt falls as y rises), by halving; null when no yield in
 * [lo, hi] reaches it or the target is not a positive amount.
 */
export function solveYield(costAt, target, { lo = -0.04, hi = 0.14, tolerance = 1e-9 } = {}) {
  if (!(target > 0) || typeof costAt !== 'function') return null;
  const cLo = costAt(lo), cHi = costAt(hi);
  if (!(cLo >= target && cHi <= target)) return null;
  let a = lo, b = hi;
  for (let i = 0; i < 200 && b - a > tolerance; i++) {
    const m = (a + b) / 2;
    if (costAt(m) > target) a = m; else b = m;
  }
  return (a + b) / 2;
}

/** Years from `fromIso` to `toIso` (both 'YYYY-MM-DD', read in UTC), never below 0. */
export function yearsBetween(fromIso, toIso) {
  const a = Date.parse(String(fromIso).slice(0, 10)), b = Date.parse(String(toIso).slice(0, 10));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, (b - a) / (365.25 * 864e5)) : 0;
}

/** The day a rung for the tax year starting in April of `taxYear` ends: the last day of March before it. */
export const rungEndsOn = (taxYear) => `${taxYear}-03-31`;

/** A yield as words: "2.0%". */
export const yieldWords = (y, dp = 1) => (isYield(y) ? (y * 100).toFixed(dp) + '%' : '—');

/** A rung's own key: a ladder made from one yield keys its rungs by year (`key`); one locked before 7.15.0 by its gilt. */
export const rungKeyOf = (o) => (o && (o.key || o.tidm)) || null;
