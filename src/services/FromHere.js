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
 *   howShortOf(r, p)                 (7.32.0) how short the futures that fall short are, from the run's own report
 *                                    (`r.futuresMc.shortBy`, `asked`): null when the run does not report it or none is short
 *   laterOf(r, p)                    (a gilt ladder tested on what is held) the futures in which a year's own money ran short
 *                                    and money held for later years paid it, from the run's own report (`r.futuresMc.laterBy`):
 *                                    null when none did
 *   lessOf(r)                        (the same, with the try of taking less in a short year) how many futures paid a year at the
 *                                    lower amount, and the years and pounds less in the middle one: null when none did
 */
import { trySettingsOf, closedOf } from '../answers/plan/lastsRun.js';
import { POTS_TODAY, figureDayOf, runYearsOf } from './PlanFromToday.js';
import { deriveTiming, opensWhenWords } from './PlanTiming.js';
import { worstStarts } from './OneAnswer.js';
import { closedYearsWords, closedShortYearsOf } from './PensionLock.js';
import { dataMeta } from '../strategies/ladderEngine.js';
import { futureCountOf, headlineChanceOf, shortfallTimingOf, shortAgesOf, stillGoingOf, terminalRangeOf, boughtShortOf, failureYearsOf } from './FutureTiming.js';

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
 *        today: the pots are today's (fromHereStartOf), so the copy is seen from today; potsAt: the place a record dated after
 *        today puts them in (fromHereStartOf), when it is; isaPolicy (a try only, What you can try): 'draw' spends an ISA the plan
 *        keeps aside (lastsRun.js trySettingsOf); absent, the plan's own rule
 */
/**
 * Where the boxes start (7.14.0). `start` is lasts.js tryStartOf; `planOf(settings)` builds the engine's plan on the page's
 * day. Pots from a locked plan's record are today's money, so the copy is seen from today (`potsAsOf` 'today', as the
 * yearly review's run from today's pots is: answers/plan/review.js): the years already behind, the months of this tax
 * year still to pay, and the age reached. Otherwise the plan as its own test reads it (a draft is already seen from today;
 * a plan with nothing recorded since its lock starts from the lock).
 * A record dated after today's month (made with "this month's payment has already been made", the record a month on: lasts.js
 * tryPotFromRecord `ahead`) holds the pots after that payment: the copy is seen from that record's month, so the months of
 * this tax year still to pay are counted from it, never a month the record says is paid (`potsAt`, the position the copy
 * carries as its `potsAsOf`: PlanFromToday.runPositionOf reads it). Every other plan is seen from today, as before.
 * @returns {{ today: boolean, lived: number, yearsLeft: number, startAge: number, potsAt?: { elapsedYears, monthsIntoYear } }}
 */
export function fromHereStartOf(s, start, planOf) {
  const today = !!(start && start.rec);
  const potsAt = today ? potsAtOf(s, start.rec.pension && start.rec.pension.ahead) : null;
  const p0 = planOf(today ? { ...s, potsAsOf: potsAt || POTS_TODAY } : s);
  // the years left (PlanFromToday.yearsLeftOf, read by the engine's plan): none once the plan has reached the age it runs to
  const yearsLeft = p0.yearsLeft === 0 ? 0 : p0.durationYears;
  return { today, lived: p0.yearOffset || 0, yearsLeft, startAge: p0.startAge, ...(potsAt ? { potsAt } : {}) };
}

/**
 * The months of this tax year the pots still have to pay, as the place in the plan they are counted from: null for today
 * (`potsAsOf` 'today'), else the plan year and months gone at the record's month `ym` ('YYYY-MM', after today's month).
 */
export function potsAtOf(s, ym) {
  const d = ym ? figureDayOf(ym) : null;
  if (!d) return null;
  const t = deriveTiming(s || {}, d);
  return { elapsedYears: Math.max(0, Math.round(+t.elapsedYears || 0)), monthsIntoYear: Math.max(0, Math.min(11, Math.round(+t.monthsIntoYear || 0))) };
}

export function fromHereSettingsOf(s, b = {}) {
  const lived = Math.max(0, Math.round(num(b.lived)));
  const years = runYearsOf(Math.round(num(b.years)));   // (a plan with none left is never run as its answer: testToday.js)
  const flat = b.mode === 'flat';
  const c = trySettingsOf(s, {
    way: b.way || s.strategyId || 'pots-and-valves', pot: num(b.pot), isa: num(b.isa), isaPolicy: b.isaPolicy === 'draw' || b.isaPolicy === 'hold' ? b.isaPolicy : 'saved',
    incomeMode: flat ? 'flat' : 'shape', income: flat ? num(b.incomeYear) : 0, years: lived + years, cuts: 'saved'
  });
  // the pots are today's: the copy is seen from today, or from a record's month when it is dated after today (fromHereStartOf)
  if (b.today) c.potsAsOf = b.potsAt && typeof b.potsAt === 'object' ? { ...b.potsAt } : POTS_TODAY;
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
  const N = runYearsOf(Math.round(num(p && p.durationYears)));   // the run's own years (a plan with none left is never run: testToday.js)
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
    // the years the pension is still closed and the money outside it cannot pay in full (PensionLock.closedShortYearsOf, the
    // one measure the count reads: no future pays in full, stressTest closedYearsCount), with the one sentence that says why
    closedShort: closedShortOf(p),
    // (7.39.0) leaving those years aside: the futures the way's own test pays to the end once the pension has opened, and those
    // it does not (the result's `afterOpen`); only where the count is of such a plan
    ...asideOf(r),
    // (7.35.0) said only when it counts the futures the count says fall short (those that bought it, on a way bought at the
    // stop): never a second number for "the futures that fall short"
    howShort: t.short ? agreeingHowShort(howShortOf(r, p), bought ? bought.short : short) : null,
    // where a year's own money ran short and money held for later years paid it: said once, after the count
    later: laterOf(r, p),
    // (a try: taking less in a short year) only on a run with the try where some future used it
    ...(lessOf(r) ? { less: lessOf(r) } : {})
  };
}

/**
 * (a gilt ladder tested on what is held, the try "take up to X% less in a year whose own money runs short": strategies/stressTest.js
 * lessReportOf) { n: how many futures paid some year at the lower amount, years, total: the years and pounds less (today's money) in
 * the middle one of them }. Null when no future did (and on every run without the try).
 */
export function lessOf(r) {
  const f = r && r.futuresMc;
  if (!f || !(num(f.lessUsed) > 0) || !f.lessMiddle) return null;
  return { n: Math.round(num(f.lessUsed)), years: Math.round(num(f.lessMiddle.years)), total: Math.round(num(f.lessMiddle.total)) };
}

/**
 * The money held for later years (a gilt ladder tested on what is held: strategies/stressTest.js laterReportOf), said of the
 * futures the count says pay in full (`full`) and of those it says fall short (`short`), each { n: how many of them used it, of: how
 * many there are, firstAge: the earliest age it was first used, peak: the most outstanding in the middle one of them, pounds }.
 * On a plan whose years before the pension opens are short (no future pays in full), the futures the way's own test pays to the
 * end once the pension has opened stand for those that pay in full (`aside`). Null when no future used it.
 */
export function laterOf(r, p) {
  const f = r && r.futuresMc;
  const by = f && Array.isArray(f.laterBy) ? f.laterBy : null;
  if (!by || !by.some(Boolean)) return null;
  const startAge = num(p && p.startAge);
  const after = Array.isArray(f.afterOpen) ? f.afterOpen : null;
  const counted = after || failureYearsOf(r, runYearsOf(Math.round(num(p && p.durationYears))));
  const groupOf = (pays) => {
    const all = counted.map((y, i) => i).filter((i) => (counted[i] == null) === pays);
    const used = all.filter((i) => by[i]);
    if (!used.length) return { n: 0, of: all.length };
    const peaks = used.map((i) => num(by[i].peak)).sort((a, b) => a - b);
    return { n: used.length, of: all.length, firstAge: startAge + Math.min(...used.map((i) => num(by[i].y))), peak: peaks[Math.floor((peaks.length - 1) / 2)] };
  };
  return { full: groupOf(true), short: groupOf(false), ...(after ? { aside: true } : {}) };
}

/** How short, kept only when its futures are the count's (`n`): the futures short in some years and those that stay short. */
function agreeingHowShort(H, n) {
  if (!H) return null;
  const S = (H.back ? H.back.n : 0) + (H.stay ? H.stay.n : 0);
  return S === n ? H : null;
}

/**
 * How short (7.32.0), in today's money, from the run's own figures: the futures that are short in some years and then paid in
 * full again to the end (`back`), apart from those that run short and are still short in the plan's last year (`stay`). For
 * each group: how many, the tax years (`years`: the first and last tax year any of them is short in, `only` when every one is
 * short in that one tax year alone; for `stay`, the first and last tax year one of them first falls short in), and the middle
 * future of the group by what it was short in all (`middle`: { total, years: how many tax years it is short in, worst: { taxYear,
 * short, asked } its largest year, asked: what the pension was asked to pay in its short years }). Null without the report.
 */
export function howShortOf(r, p) {
  const f = r && r.futuresMc;
  if (!f || !Array.isArray(f.shortBy) || !Array.isArray(f.asked)) return null;
  const first = Math.round(num(p && (p.runFirstTaxYear || p.firstTaxYear)));
  const asked = f.asked;
  // (7.35.0) only the futures the count says fall short (FutureTiming.failureYearsOf, the headline's own rule): one count of
  // the futures that fall short on every page
  // (a run that does not say which futures fell short, as a report made by hand, is read as it is)
  const says = Array.isArray(r.survivedMc) || Array.isArray(f.failYear);
  const counted = says ? failureYearsOf(r, runYearsOf(Math.round(num(p && p.durationYears)))) : null;
  const back = [], stay = [];
  f.shortBy.forEach((sb, i) => {
    if (!Array.isArray(sb) || (counted && counted[i] == null)) return;
    const ys = [];
    sb.forEach((v, y) => { if (num(v) > 0) ys.push(y); });
    if (!ys.length) return;
    const total = ys.reduce((t, y) => t + num(sb[y]), 0);
    (num(sb[sb.length - 1]) > 0 ? stay : back).push({ ys, total, sb });
  });
  if (!back.length && !stay.length) return null;
  const groupOf = (list, firstOnly) => {
    if (!list.length) return null;
    const tops = list.map((x) => (firstOnly ? [x.ys[0]] : x.ys)).flat();
    const lo = Math.min(...tops), hi = Math.max(...tops);
    const only = !firstOnly && list.every((x) => x.ys.length === 1 && x.ys[0] === lo) ? first + lo : null;
    const sorted = list.slice().sort((a, b) => a.total - b.total);
    const m = sorted[Math.floor((sorted.length - 1) / 2)];
    let wy = m.ys[0];
    for (const y of m.ys) if (num(m.sb[y]) > num(m.sb[wy])) wy = y;
    const middle = { total: m.total, years: m.ys.length, firstTaxYear: first + m.ys[0], worst: { taxYear: first + wy, short: num(m.sb[wy]), asked: num(asked[wy]) }, asked: m.ys.reduce((t, y) => t + num(asked[y]), 0) };
    return { n: list.length, years: { from: first + lo, to: first + hi }, only, middle };
  };
  return { back: groupOf(back, false), stay: groupOf(stay, true) };
}

/** { aside: { full, short } } from a result whose years before the pension opens are short (closedYearsCount), else {}. */
function asideOf(r) {
  const a = r && r.futuresMc && Array.isArray(r.futuresMc.afterOpen) ? r.futuresMc.afterOpen : null;
  if (!a) return {};
  const short = a.filter((y) => y != null).length;
  return { aside: { full: a.length - short, short } };
}

/** The closed years left unpaid, for the words: { age, amount, years, words } (closedOf's; words: PensionLock.closedYearsWords), or null. */
function closedShortOf(p) {
  let c = null;
  try { c = closedOf(p); } catch { c = null; }
  // (7.36.0) the run's first tax year (this one, seen from today) left short: what it sets out and what is paid, a month
  const L = p && p.pensionLock;
  const u0 = L && Array.isArray(L.unpaid) ? Math.max(0, +L.unpaid[0] || 0) : 0;
  const m0 = L && Array.isArray(L.months) && +L.months[0] > 0 ? +L.months[0] : 12;
  // (7.39.0) short by the one measure the count reads (PensionLock.closedShortYearsOf)
  // (the year the pension opens in: until the month it opens, PensionLock opensOn)
  const until = L && L.opensOn && +L.opensTaxYear === +L.fromTaxYear && +L.years === 1 ? opensWhenWords(L) : null;
  const now = closedShortYearsOf(L).some((x) => x.y === 0) ? { taxYear: L.fromTaxYear, short: u0 / m0, paid: Math.max(0, +(L.paid && L.paid[0]) || 0) / m0, ...(until ? { until } : {}) } : null;
  return c && c.short ? { age: c.age, amount: c.short.perYear, years: c.short.years, words: closedYearsWords(L), ...(now ? { now } : {}) } : null;
}
