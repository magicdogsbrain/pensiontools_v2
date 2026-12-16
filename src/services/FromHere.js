/**
 * "From here" (7.13.0, Stress Tester → From here; src/ui/fromHereView.js says it): the one test, run on the years left from
 * today's pots. No new engine: the boxes make a what-if copy of the plan's settings the way "Try a strategy" does
 * (answers/plan/lastsRun.js trySettingsOf), the worker's `strategy` job runs it, and everything said is read off its result
 * (services/FutureTiming.js). Nothing here is saved. Pure.
 *
 *   fromHereStartOf(s, start, planOf) where the boxes start: the years behind, the years left and the age, seen from the day of
 *                                    the pots (7.14.0: a locked plan's last record is today's money, so the plan is seen from today)
 *   fromHereSettingsOf(s, boxes)     the copy the test runs on: pots, years left, the amount (or the plan's own steps), strategy
 *   scaleIncomeOf(c, f)              the same copy with every income figure × f (the ladder's rows in "the plan's own steps")
 *   ladderStepsOf(amount)            the five amounts: −20%, −10%, as asked, +10%, +20%
 *   fromHereOf(r, p, { meta })       everything the page says, as data
 */
import { trySettingsOf, closedOf } from '../answers/plan/lastsRun.js';
import { POTS_TODAY } from './PlanFromToday.js';
import { worstStarts } from './OneAnswer.js';
import { dataMeta } from '../strategies/ladderEngine.js';
import { futureCountOf, headlineChanceOf, shortfallTimingOf, shortAgesOf, stillGoingOf, terminalRangeOf, boughtShortOf } from './FutureTiming.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);

/** The ladder's five rows, as a share of the amount asked. */
export const FROM_HERE_STEPS = Object.freeze([-20, -10, 0, 10, 20]);
export const FROM_HERE_MODES = Object.freeze(['flat', 'steps']);

/**
 * The copy of the plan's settings the test runs on.
 * @param {object} s      the plan's settings, as its own test reads them
 * @param {{ way, pot, isa, years, lived, mode, incomeYear }} b
 *        way: the strategy; pot/isa: the pension and ISA to start from (today's money); years: the years to cover from
 *        here; lived: the plan years already behind (its own run's yearOffset; 0 before or in year 0); mode: 'flat' (one
 *        amount a year, `incomeYear`, a year before tax as the run takes it) or 'steps' (the plan's own steps for the years left);
 *        today: the pots are today's (fromHereStartOf), so the copy is seen from today
 */
/**
 * Where the boxes start (7.14.0). `start` is lasts.js tryStartOf; `planOf(settings)` builds the engine's plan on the page's
 * day. Pots from a locked plan's record are today's money, so the copy is seen from today (`potsAsOf` 'today', as the
 * yearly review's run from today's pots is: answers/plan/review.js): the years already behind, the months of this tax
 * year still to pay, and the age reached. Otherwise the plan as its own test reads it (a draft is already seen from today;
 * a plan with nothing recorded since its lock starts from the lock).
 * @returns {{ today: boolean, lived: number, yearsLeft: number, startAge: number }}
 */
export function fromHereStartOf(s, start, planOf) {
  const today = !!(start && start.rec);
  const p0 = planOf(today ? { ...s, potsAsOf: POTS_TODAY } : s);
  return { today, lived: p0.yearOffset || 0, yearsLeft: p0.durationYears, startAge: p0.startAge };
}

export function fromHereSettingsOf(s, b = {}) {
  const lived = Math.max(0, Math.round(num(b.lived)));
  const years = Math.max(1, Math.round(num(b.years)));
  const flat = b.mode === 'flat';
  const c = trySettingsOf(s, {
    way: b.way || s.strategyId || 'pots-and-valves', pot: num(b.pot), isa: num(b.isa), isaPolicy: 'saved',
    incomeMode: flat ? 'flat' : 'shape', income: flat ? num(b.incomeYear) : 0, years: lived + years, cuts: 'saved'
  });
  if (b.today) c.potsAsOf = POTS_TODAY;   // the pots are today's: the copy is seen from today (fromHereStartOf)
  return c;
}

/** Every income figure of a settings copy × f (the plan's own steps, scaled for the ladder's rows). A new object. */
export function scaleIncomeOf(c, f) {
  const k = num(f);
  const out = { ...c };
  out.baseSalary = Math.round(num(c.baseSalary) * k);
  if (Array.isArray(c.incomeSteps)) out.incomeSteps = c.incomeSteps.map((st) => (st && st.amount != null ? { ...st, amount: Math.round(num(st.amount) * k) } : st));
  if (Array.isArray(c.targetSchedule)) out.targetSchedule = c.targetSchedule.map((v) => (v == null ? v : Math.round(num(v) * k)));
  return out;
}

/** The five amounts the ladder runs: −20%, −10%, as asked, +10%, +20%, rounded to the pound. */
export function ladderStepsOf(amount) {
  const a = num(amount);
  return FROM_HERE_STEPS.map((pc) => ({ pc, factor: 1 + pc / 100, amount: Math.round(a * (1 + pc / 100)) }));
}

/** "1871" from "1871-01". */
const yearOf = (ym) => { const m = /^(\d{4})/.exec(String(ym || '')); return m ? +m[1] : null; };

/**
 * Everything the page says, read off the one result.
 * @param {object} r   the test's result (stressTestStrategy)
 * @param {object} p   the plan it ran on
 * @param {{ meta?: { start: string, end: string } }} o   the market data's own range (ladderEngine.dataMeta, the default), never typed in
 */
export function fromHereOf(r, p, { meta = dataMeta() } = {}) {
  if (!r || !r.affordable || !r.ruin) return null;
  const N = Math.max(1, Math.round(num(p && p.durationYears)));
  const startAge = num(p && p.startAge);
  const futures = futureCountOf(r);
  const t = shortfallTimingOf(r, N, startAge);
  const chance = headlineChanceOf(r);
  const short = t.short;
  const full = futures - short;
  const coverage = r.coverage != null ? num(r.coverage) : chance;
  const range = terminalRangeOf(r);
  const histN = Math.round(num(r.n && r.n.hist));
  const histShort = Math.round(histN * num(r.ruin.hist) / 100);
  const worst = Array.isArray(r.histWindows) && r.histWindows.length ? worstStarts(r.histWindows, 5).filter((w) => w.failed).map((w) => w.year) : [];
  // (7.26.2) a plan still saving whose way is bought at the stop: the futures whose own pots cannot buy it, apart from those that
  // bought it and fell short later (FutureTiming.boughtShortOf), so the words never say the first "lasted" 0 years
  const bought = t.short ? boughtShortOf(r, t, startAge) : null;
  return {
    years: N, startAge, endAge: startAge + N, futures, full, short, chance,
    timing: { byYear: t.byYear, earliest: t.earliest, middle: t.middle, meanLasted: t.meanLasted, ages: t.short ? shortAgesOf(r, t) : t.ages, early: t.early, ...(bought ? { bought } : {}) },
    yearsPaid: Math.round(coverage * N / 10) / 10, yearsPaidExact: coverage * N / 100, coverage,   // "19.4 of the 20 years paid in full": the share funded, in years
    stillGoing: stillGoingOf(r, N),
    left: range ? { low: range.p10, middle: range.p50, high: range.p90 } : null,
    history: histN > 0 ? { stretches: histN, short: histShort, worstYears: worst, from: meta ? yearOf(meta.start) : null, to: meta ? yearOf(meta.end) : null, fromYm: meta ? meta.start : null, toYm: meta ? meta.end : null } : null,
    cut: !!r.ruinLabel,
    // the years the pension is still closed and the money outside it cannot pay in full (the plan home's reading:
    // PensionLock.closedYearsShort): their income is cut, never counted as running out, so the count says so beside it
    closedShort: closedShortOf(p)
  };
}

/** The closed years left unpaid, for the words: { age, amount, years } (closedOf's), or null. */
function closedShortOf(p) {
  let c = null;
  try { c = closedOf(p); } catch { c = null; }
  return c && c.short ? { age: c.age, amount: c.short.perYear, years: c.short.years } : null;
}
