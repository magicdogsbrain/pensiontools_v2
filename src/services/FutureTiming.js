/**
 * When the simulated futures of one test fall short, read off the result the test already made (7.13.0: the stress test
 * result as it was in October, and "From here"). A read-out of `r`, never a second test: no engine, no storage, no DOM.
 *
 * A future "falls short" exactly when the test counts it against the headline chance (100 − r.ruin.mc): the strategy's
 * own per-future record, `r.survivedMc` (false: it ran out, or for a strategy that cuts, it was cut), else a fail year
 * in `r.futuresMc.failYear`. The year it first fell short is the strategy's own (`futuresMc.headYear` where a closed-years
 * cut has rewritten `failYear` for every future: stressTest.js closedYearsCut), else `failYear`; a future that fell short
 * with no year recorded is counted in the plan's last year, so the still-going line always ends at the headline chance.
 *
 *   futureCountOf(r)                    how many futures the test ran
 *   failureYearsOf(r, years)            per future: null (paid in full to the end) or the plan year (0-based) it first fell short
 *   stillGoingOf(r, years)              [years + 1] percentages: the share of futures still paying in full at the start of each
 *                                       plan year, 100 at year 0, the headline chance at the end
 *   worstFutureOf(r, years)             { years, p10Years }: the years paid in full by the worst future (the smallest fail year,
 *                                       or the whole plan when none fell short), and by the 1-in-10 worst
 *   shortfallTimingOf(r, years, startAge)  { n, short, byYear[], earliest, middle, meanLasted, earlyShare, early, ages }
 *   boughtShortOf(r, t, startAge)       (7.26.2) a way bought at the stop: the futures whose own pots cannot buy it apart from
 *                                       those that bought it and fell short later; null when every future's pots buy it
 *   terminalRangeOf(r)                  { p5, p10, p25, p50, p75, p90, p95 } of what is left at the end, today's money
 *   headlineChanceOf(r)                 100 − r.ruin.mc (the card's figure)
 */
import { pct } from '../strategies/ladderEngine.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);

/** The headline chance the money lasts (or the plan is paid in full) to the plan's end, as a percentage. */
export function headlineChanceOf(r) {
  return Math.max(0, Math.min(100, 100 - num(r && r.ruin && r.ruin.mc)));
}

/** How many futures the test ran: its own per-future record, else its count. */
export function futureCountOf(r) {
  if (!r) return 0;
  if (Array.isArray(r.survivedMc) && r.survivedMc.length) return r.survivedMc.length;
  const f = r.futuresMc;
  if (f && Array.isArray(f.failYear) && f.failYear.length) return f.failYear.length;
  return num(r.n && r.n.mc);
}

/** Per future: null when it paid in full to the end, else the plan year (0 … years − 1) it first fell short. */
export function failureYearsOf(r, years) {
  const n = futureCountOf(r);
  const f = (r && r.futuresMc) || {};
  const fy = Array.isArray(f.failYear) ? f.failYear : [];
  const head = Array.isArray(f.headYear) ? f.headYear : null;
  const surv = Array.isArray(r && r.survivedMc) ? r.survivedMc : null;
  const last = Math.max(0, Math.round(num(years)) - 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const failed = surv ? surv[i] === false : fy[i] != null;
    if (!failed) { out.push(null); continue; }
    const y = head && head[i] != null ? head[i] : fy[i] != null ? fy[i] : last;
    out.push(Math.max(0, Math.min(last, Math.floor(num(y)))));
  }
  return out;
}

/** The share of futures still paying in full at the start of each plan year (0 … years), in percent. */
export function stillGoingOf(r, years) {
  const N = Math.max(1, Math.round(num(years)));
  const ys = failureYearsOf(r, N);
  const n = ys.length;
  if (!n) return Array.from({ length: N + 1 }, () => headlineChanceOf(r));
  const out = [];
  for (let y = 0; y <= N; y++) out.push(100 * ys.filter((fy) => fy == null || fy >= y).length / n);
  return out;
}

/** The worst future's years paid in full (the smallest fail year; the whole plan when none fell short), and the 1-in-10 worst. */
export function worstFutureOf(r, years) {
  const N = Math.max(1, Math.round(num(years)));
  const lasted = failureYearsOf(r, N).map((fy) => (fy == null ? N : fy)).sort((a, b) => a - b);
  if (!lasted.length) return { years: N, p10Years: N, of: N };
  return { years: lasted[0], p10Years: lasted[Math.min(lasted.length - 1, Math.floor(0.1 * lasted.length))], of: N };
}

/**
 * When the futures that fell short did so: a count per plan year, the earliest and the middle one (as plan years and
 * ages), how long the short ones lasted on average, and whether most fell short in the first half of the plan.
 */
export function shortfallTimingOf(r, years, startAge = 0) {
  const N = Math.max(1, Math.round(num(years)));
  const ys = failureYearsOf(r, N);
  const n = ys.length;
  const short = ys.filter((y) => y != null).sort((a, b) => a - b);
  const byYear = Array.from({ length: N }, () => 0);
  for (const y of short) byYear[y] += 1;
  const k = short.length;
  const earliest = k ? short[0] : null;
  const middle = k ? short[Math.floor((k - 1) / 2)] : null;   // the lower middle: half had fallen short by then
  const meanLasted = k ? short.reduce((a, y) => a + y, 0) / k : null;
  const earlyN = short.filter((y) => y < N / 2).length;
  const age = (y) => (y == null ? null : num(startAge) + y);
  return {
    n, short: k, years: N, byYear, earliest, middle, meanLasted,
    earlyShare: k ? earlyN / k : 0, early: k > 0 && earlyN * 2 >= k,
    ages: { earliest: age(earliest), middle: age(middle) }
  };
}

/**
 * (7.26.2) The futures that fell short on a plan still saving whose way buys its income at the stop, split by why. Those whose
 * own pots when work stops cannot buy the way (r.lives.cannotBuy: stressTest.js boughtOnLives counts each short in year 0, its
 * age the age the plan starts) never drew from it; the rest bought it and fell short later. `t` is shortfallTimingOf's.
 *   → null when no future's pots fail to buy it, else { cannot, short, byYear, earliest, middle, meanLasted, early, ages }:
 *     `short` and the rest describe only the futures that bought the way and later fell short (short 0: none did).
 * The ages are the result card's own rule (shortAgesOf: r.failAges when it holds exactly those futures), the futures that could
 * not buy taken out, else the plan years they first fell short in.
 */
export function boughtShortOf(r, t, startAge = 0) {
  const cannot = r && r.lives ? Math.round(num(r.lives.cannotBuy)) : 0;
  if (!(cannot > 0) || !t || !Array.isArray(t.byYear) || !(t.byYear[0] >= cannot)) return null;
  const byYear = t.byYear.slice();
  byYear[0] -= cannot;
  const years = [];
  byYear.forEach((c, y) => { for (let j = 0; j < c; j++) years.push(y); });
  const k = years.length;
  const N = byYear.length;
  const earliest = k ? years[0] : null;
  const middle = k ? years[Math.floor((k - 1) / 2)] : null;
  const meanLasted = k ? years.reduce((a, y) => a + y, 0) / k : null;
  const earlyN = years.filter((y) => y < N / 2).length;
  let ages = { earliest: earliest == null ? null : Math.round(num(startAge) + earliest), middle: middle == null ? null : Math.round(num(startAge) + middle) };
  const fa = Array.isArray(r.failAges) ? r.failAges : [];
  if (k && fa.length === t.short && !(r.futuresMc && r.futuresMc.headYear)) {
    const sorted = [...fa].sort((a, b) => a - b).slice(cannot);
    if (sorted.length === k) ages = { middle: Math.round(sorted[Math.floor(k / 2)]), earliest: Math.round(sorted[0]) };
  }
  return { cannot, short: k, byYear, earliest, middle, meanLasted, early: k > 0 && earlyN * 2 >= k, ages };
}

/**
 * The ages to say for the futures that fell short (`t`: shortfallTimingOf's): the result card's own "When it ran out" row's
 * (r.failAges: half before the middle one, the earliest) when it holds exactly those futures, else the plan years they
 * first fell short in. One rule for the card and From here, so the two never say different ages.
 */
export function shortAgesOf(r, t) {
  const fa = r && Array.isArray(r.failAges) ? r.failAges : [];
  if (fa.length && fa.length === t.short && !(r.futuresMc && r.futuresMc.headYear)) {
    const sorted = [...fa].sort((a, b) => a - b);
    return { middle: Math.round(sorted[Math.floor(fa.length / 2)]), earliest: Math.round(Math.min(...fa)) };
  }
  return { middle: Math.round(t.ages.middle), earliest: Math.round(t.ages.earliest) };
}

/**
 * What is left at the end, across the futures, today's money: 5%, 10%, 25%, middle, 75%, 90%, 95%. The test's own
 * percentile (ladderEngine.pct, the one r.terminal is made with), moved by the same amount r.terminal was (a windfall
 * parked and not yet spent is added to a bought strategy's terminal figures after the futures are read: stressTest.js),
 * so the middle is always the "typically left" figure and the 10% and 90% the bad and good cases.
 */
export function terminalRangeOf(r) {
  const terms = r && r.futuresMc && Array.isArray(r.futuresMc.terminal) ? r.futuresMc.terminal.filter((v) => Number.isFinite(v)) : [];
  const t = (r && r.terminal) || {};
  if (!terms.length) return Number.isFinite(t.p50) ? { p5: null, p10: t.p10 ?? null, p25: null, p50: t.p50, p75: null, p90: t.p90 ?? null, p95: null } : null;
  const shift = Number.isFinite(t.p50) ? t.p50 - pct(terms, 0.5) : 0;
  const at = (q) => pct(terms, q) + shift;
  return { p5: at(0.05), p10: at(0.10), p25: at(0.25), p50: at(0.5), p75: at(0.75), p90: at(0.90), p95: at(0.95) };
}
