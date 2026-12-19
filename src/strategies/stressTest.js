/**
 * ONE stress test for every strategy — the single source of truth behind both the Stress tab
 * (when a plan is locked to a strategy) and the Strategies compare table. Whatever strategy the
 * user switches to, the numbers they see come from THIS function on THIS plan, so the compare
 * row and the locked-plan result can never disagree (tests/strategySwitch.slow.test.js pins it).
 *
 * All three strategies run on the same real-terms Shiller history (every window) and the same
 * block-bootstrapped Monte-Carlo futures (deterministic seeds). Each returns the same shape:
 *   ruin {hist, mc}, worst12 {min, median}, guaranteedToAge, terminal {p10, p50, p90},
 *   cones: wealth (p10/p25/p50/p75/p90 by plan year, today's money) and income (same),
 *   plus a strategy-specific `signature` and the derived config used.
 */

import { ON_COURSE_SHARE } from '../services/OnCourse.js';   // "on course" = lasts in 9 futures out of 10, everywhere (6.22.0)
import { getRtr, getCpi, bootstrapPaths, annualNominal, pct, curvePricer, flatYieldPricer, shockPath } from './ladderEngine.js';
import { getStrategy } from './registry.js';
import { runLadderWindows, runLadderMonteCarlo } from './LadderAndRatchet.js';
import { runFlexWindows, runFlexMonteCarlo } from './FloorAndFlex.js';
import { rotationPathsCtx, runRotationWindows, runRotationMonteCarlo, splitLadderAtAge, runRotationPath, spareGrowthRuns, heldOwnPaths } from './GiltRotation.js';
import { normaliseHeld, normalisePensionDraw, prescribedHeldOf, heldLadderCtx, heldPotsPlan, withOwnReturns } from './AsHeld.js';
import { canRunAsHeld, AS_HELD_LADDER_WAYS, AS_HELD_POT_WAYS, drawYearsOf, HELD_REASONS } from '../services/AsHeldInput.js';
import { HIST_KEY } from '../services/OwnHolding.js';
import { deriveCompareConfigs, compareAll } from './compareRunner.js';
import { taxYearStartOf } from '../services/PlanTiming.js';
import { spIn, otherIn, monthsOf, needAtK, paidYearOf } from '../services/PaidYear.js';
import { ladderAsSeenFromToday } from '../services/PlanFromToday.js';
import { grossToNet, netToGross } from '../services/TaxCalculator.js';
import { takenBeforeTax } from '../services/BeforeTax.js';
import { taxFreeFractionOf, LUMP_SUM_ALLOWANCE } from '../services/FlexibleAccess.js';
import { cashCostFactor, buildGiltLadder, ladderWealthByYear } from './GiltLadderPlan.js';
import { isYield, ladderYieldsOf } from '../services/LadderYield.js';
import { chargesPctOf, monthlyCostFactor } from '../services/Charges.js';
import { summariseCuts, pctText, weightedFailsOf, headYearsOf } from '../services/OneAnswer.js';
import { LEVEL_FAILS20, levelOf, passes as passesLevel } from '../answers/shared/rules.js';
import { planToAgeOf } from '../services/AgeConvention.js';   // the income cuts, counted from the same futures (6.24.0: one answer)
import { pensionLockOf, pensionPotOf, closedShortYearsOf } from '../services/PensionLock.js';
import { planNeedOf, lockOfNeed } from '../services/PlanNeed.js';
import { spStartOf, spPlanYearsOf, spPaidBefore } from '../services/StatePensionStart.js';
import { stopPotsByLife } from '../services/SavingPath.js';
import { withIncomeAnyway, worstTwelveOf, incomeAnywayWords, NO_INCOME_ANYWAY, notYetMonthsOf } from './incomeAnyway.js';
// the closed years as a plan's run sees them, with no test run (services/PlanNeed.js): re-exported, as both apps read it here
export { pensionLockForSettings } from '../services/PlanNeed.js';

export const STRATEGY_NAMES = {
  'pots-and-valves': 'Pots & Valves', 'buckets-in-order': 'Buckets in order', 'ladder-and-ratchet': 'Ladder & Ratchet', 'bridge-and-engine': 'Gilts to State Pension, then shares', 'floor-and-flex': 'Floor & Flex', 'floor-the-schedule': 'Floor the schedule', 'floor-to-age': 'Floor to an age, then decide', 'full-il-gilt': 'Full index-linked gilt ladder', 'gilt-rotation': 'Gilt ladder + rotation'
};

/** p10/p50/p90 band of one per-window series (array index = plan year). */
function bandOf(windows, pick, years) { return Array.from({ length: years + 1 }, (_, y) => { const v = windows.map((w) => pick(w, y) ?? 0); return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) }; }); }

/** The money a bought strategy may spend: SIPP + ISA, unless the ISA is held aside (policy 'hold'). */
const availablePot = (p) => p.pot + (p.isaHold ? 0 : (p.isa || 0));

/** Percentile bands (p10/p25/p50/p75/p90) of a set of per-year series. */
/** Evenly-spaced sample of the raw per-future series, for spaghetti charts (never the full 1,000). */
export function sampleOf(seriesList, years, n = 80) {
  const step = Math.max(1, Math.floor(seriesList.length / n));
  const out = [];
  for (let i = 0; i < seriesList.length && out.length < n; i += step) {
    const src = seriesList[i] || [];
    out.push(Array.from({ length: years + 1 }, (_, y) => (src[y] != null && Number.isFinite(src[y])) ? src[y] : 0));
  }
  return out;
}

/**
 * The per-future read-out the couples check pools pots with (6.25.0, household-draw-split.md §8): for every future the
 * test ran, the wealth left at the plan's end (today's money) and the plan year it was first cut — null when it lasted.
 * A strategy that knows that year passes `failYears` (the engine's own fail age or first short year); without it, the
 * first year the wealth is gone. A strategy whose cut still pays part of the income (a lean year, a smaller level
 * income, a rotated year part paid) also passes `unpaid`: the income it left unpaid from that year on, today's money,
 * so the other plan is asked to cover only that. `cutReal` (7.9.0, a row's run only): each future's income cut over the run.
 * Without `unpaid` the cut plan is taken to pay nothing from that year (an
 * empty pot). Until 6.37.0 only the rotation passed its year: a Floor & Flex or Floor to an age future that was cut
 * kept its wealth, so every one read as never cut, or cut only at the plan's end. A read-out of the runs each test
 * already made, never a second test.
 */
export function futuresOf(wealthList, survived, terminals, failYears = null, unpaid = null, cutReal = null) {
  const failYear = wealthList.map((w, i) => {
    if (survived[i] !== false) return null;
    if (failYears) return failYears[i] ?? null;   // a strategy that knows the year it was cut says so
    const y = (w || []).findIndex((v) => !(v > 1));
    return y >= 0 ? y : null;
  });
  const out = { terminal: terminals.map((v) => (Number.isFinite(v) ? v : 0)), failYear };
  if (unpaid) out.unpaid = failYear.map((fy, i) => (fy == null ? null : Math.max(0, unpaid[i] || 0)));
  // a row of "Try the bad years" (7.9.0, p.perFutureCuts): each future's income cut, today's money (Pots & Valves, Buckets)
  if (cutReal) out.cutReal = cutReal.map((v) => (Number.isFinite(v) ? Math.max(0, v) : 0));
  return out;
}

/**
 * (7.32.0) How short each future that fell short was, a report of the walk (no arithmetic changes): `shortBy[i]` what each plan
 * year left unpaid in future i (today's money, to the pound; null for a future paid in full), `asked[y]` what the pension was
 * asked to pay in plan year y (the walker's own need: the same in every future). Read by services/FromHere.js howShortOf.
 */
export function shortReportOf(walks, needAt, N) {
  const shortBy = walks.map((w) => (w && Array.isArray(w.short) && w.short.some((v) => v > 1) ? w.short.slice(0, N).map((v) => (v > 1 ? Math.round(v) : 0)) : null));
  if (!shortBy.some(Boolean)) return {};
  return { shortBy, asked: Array.from({ length: N }, (_, y) => Math.round(needAt(y))) };
}

/**
 * (a gilt ladder tested on what is held) The money held for later years, a report of the walk beside shortReportOf (no arithmetic
 * changes): where a year's own money ran short and the ladder years held for later paid it (GiltRotation.js runRotationPath).
 * `laterBy[i]` per future: { y: the first plan year later money was used, peak: the most outstanding at any time, today's money }
 * or null; `laterUsed` how many futures used it, `laterFull` how many of those pay every year in full, `laterFirstAge` the
 * earliest age it was first used, `laterPeak` the peak in the middle future of those that used it. {} when no future used it.
 * Read by services/FromHere.js laterOf, which says it of the futures the count says pay in full.
 */
export function laterReportOf(walks, startAge) {
  const laterBy = walks.map((w) => (w && w.laterFirst != null ? { y: w.laterFirst, peak: Math.round(w.laterPeak || 0) } : null));
  const used = laterBy.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  if (!used.length) return {};
  const peaks = used.map((i) => laterBy[i].peak).sort((a, b) => a - b);
  return { laterBy, laterUsed: used.length, laterFull: used.filter((i) => walks[i].failAge == null).length,
    laterFirstAge: startAge + Math.min(...used.map((i) => laterBy[i].y)), laterPeak: peaks[Math.floor((peaks.length - 1) / 2)] };
}

/**
 * (a gilt ladder tested on what is held, a try: `held.lessWhenShort`) The years paid at a lower amount, a report of the walk beside
 * laterReportOf (GiltRotation.js runRotationPath): `lessBy[i]` per future { years: how many years were paid at the lower amount,
 * total: what they were paid below the plan's amounts in all, today's money, to the pound, y: the first such plan year } or null;
 * `lessUsed` how many futures used it; `lessMiddle` { years, total } of the middle future (by total) of those that used it. {} when
 * no future used it (and on every run without the try).
 */
export function lessReportOf(walks) {
  const lessBy = walks.map((w) => (w && w.lessYears > 0 ? { years: w.lessYears, total: Math.round(w.lessTotal || 0), y: w.lessFirst } : null));
  const used = lessBy.filter(Boolean);
  if (!used.length) return {};
  const mid = used.slice().sort((a, b) => a.total - b.total)[Math.floor((used.length - 1) / 2)];
  return { lessBy, lessUsed: used.length, lessMiddle: { years: mid.years, total: mid.total } };
}

/** The plan year of a fail age (fractional, from the engine's fail month) — the year it was first short, never later. */
const yearOfAge = (failAge, startAge) => (failAge == null ? null : Math.max(0, Math.floor(failAge - startAge + 1e-9)));

/** From the first year below `minShare` of plan, that year and what is left unpaid against the plan to the end (6.37.0). */
function cutFromIncome(income, plannedAt, N, minShare) {
  const fy = income.findIndex((v, y) => v < plannedAt(y) * minShare);
  if (fy < 0) return { fy: null, unpaid: 0 };
  let unpaid = 0;
  for (let y = fy; y < Math.max(fy + 1, N); y++) unpaid += Math.max(0, plannedAt(y) - income[y]);
  return { fy, unpaid };
}

/** DB pension / income streams / 'other' for plan year y, today's money (0 when the plan has none). */

export function coneOf(seriesList, years) {
  const out = { years: Array.from({ length: years + 1 }, (_, i) => i), p10: [], p25: [], p50: [], p75: [], p90: [] };
  for (let y = 0; y <= years; y++) {
    const vals = seriesList.map((s) => (s && s[y] != null && Number.isFinite(s[y])) ? s[y] : 0);
    out.p10.push(pct(vals, 0.10)); out.p25.push(pct(vals, 0.25)); out.p50.push(pct(vals, 0.50));
    out.p75.push(pct(vals, 0.75)); out.p90.push(pct(vals, 0.90));
  }
  return out;
}

// lumpyByYear and applyWindfallsToNeed live in services/PlanNeed.js (7.4.1): re-exported, as every caller reads them here
export { lumpyByYear, applyWindfallsToNeed } from '../services/PlanNeed.js';

/**
 * The plan every strategy is judged on, built ONCE from the app's stress settings + the P&V
 * simulation config (createSimulationConfigFromSettings). Honours the strategy parameters the
 * user saved in Settings (ladder years, bolted draw, essentials, horizon, sleeve rate) and the
 * plan's real State Pension start year — never a hard-coded "year 10".
 * `now` (optional) pins the clock: it reaches deriveTiming here and, carried on the plan as `p.now`, the gilt-ladder
 * pricing date — so a test (or a replay of a locked plan) gets the same numbers on any day. Omitted = today, as before.
 * `startAge` is the age at the plan's year 0 (the income shape's first age).
 *
 * A plan whose pots belong to a later plan year than its year 0 runs from that year (6.50.0, services/PlanFromToday.js:
 * its settings' `potsAsOf` — a draft seen from today, a locked plan from the day it was locked): at the age reached in
 * it, for the years left, on those pots. `cfg` comes shifted from
 * simulationConfigFromSettings (it carries `yearOffset`); a config built any other way is shifted here, never twice. The
 * plan then carries `yearOffset` (the years lived: run year k is plan year yearOffset + k), `monthsIntoYear` and
 * `runFirstTaxYear` (the tax year the run starts in); `firstTaxYear` stays the plan's year 0. A plan in its year 0 or
 * before has none of the three and is the plan object it always was.
 */
/** (F1d) { spAgeWords } for a State Pension with no date saved whose law age has months ("66 and 9 months"); {} otherwise. */
function spAgeWordsOf(settings, now, spAnnual) {
  if (!(spAnnual > 0) || (settings && settings.spStartDate)) return {};
  let st = null;
  try { st = spStartOf(settings, now instanceof Date ? now : now ? new Date(now) : undefined); } catch { st = null; }
  return st && st.months > 0 && st.ageWords ? { spAgeWords: st.ageWords } : {};
}

export function planFromSettings(settings, cfg, { essentialsAnnual, startAge, now, maxYears } = {}) {
  // The plan's need year by year, what pays it before the pots, and the years the pension is closed: services/PlanNeed.js
  // (7.4.1 review: lifted out so the plan's home reads the closed years' shortfall without the engine), exactly as it was here.
  const n = planNeedOf(settings, cfg, { startAge, now, ...(maxYears > 0 ? { maxYears } : {}) });
  // (the run's first year for the months it has, and the State Pension's share of its first tax year, are read there too)
  const { params, timing, lived, pot, isa, target, spAnnual, spStartYear, durationYears, rawSchedule, extraNeedByYear, windfallByYear, hasLumpy, needByYear, windfallUse, otherIncomeByYear, closed, closedPay, monthsGone, y0, y0Sp, spFirstYearRatioTaxYear } = n;
  cfg = n.cfg; startAge = n.startAge;
  // (7.39.0) a closed year buys nothing from the pension; the year the birthday falls in buys its open months' part alone (the
  // year's need less what comes anyway, the money outside the pension included, and less what its closed months leave unpaid)
  const partClosed = (y) => closedPay && n.closedMonthsByYear[y] < n.monthsByYear[y];
  const targetSchedule = closedPay ? needByYear.map((v, y) => (y < closed ? (partClosed(y) ? Math.max(0, v - otherIncomeByYear[y] - closedPay.unpaid[y] * 12 / n.monthsByYear[y]) : 0) : Math.max(0, v - otherIncomeByYear[y])))
    : hasLumpy ? needByYear.map((v, y) => Math.max(0, v - otherIncomeByYear[y])) : rawSchedule;
  // The ISA set aside for a closed year not yet reached is still wealth (stressTestStrategy adds it as it adds a lump not yet spent).
  const closedParked = closedPay ? Array.from({ length: durationYears + 1 }, (_, y) => closedPay.spent.reduce((a, v, k) => a + (k > y ? v : 0), 0)) : null;
  const carryByYear = closedParked
    ? closedParked.map((v, y) => v + ((windfallUse && windfallUse.carryByYear[y]) || 0))
    : windfallUse ? windfallUse.carryByYear : null;
  const stopLives = stopLivesOf(settings);
  const pnvLock = cfg.pensionLockedMonths === undefined ? pensionLockOf(settings, { now, fromTaxYear: timing.firstTaxYear + lived, pensionPot: pensionPotOf(cfg), year0Months: y0 }) : null;
  const out = {
    pot, isa: closedPay ? closedPay.left : isa, targetAnnual: target,
    otherIncomeByYear, extraNeedByYear, needByYear, rawSchedule, windfallByYear,
    windfallCarryByYear: carryByYear,   // unspent windfall (and ISA set aside for a closed year) parked at each year end (bought strategies only)
    ...(closedPay ? { pensionLock: lockOfNeed(n) } : {}),
    essentialsAnnual: params.essentialsAnnual || essentialsAnnual || Math.round(target * 0.55),
    durationYears, startAge, spAnnual, spStartYear,
    // (F1d) the law's State Pension age with its months, in words ("66 and 9 months"), where it has them and no date is saved:
    // the words of the run say it so (incomeAnyway.js, the plan document, the assumed State Pension's sentence)
    ...spAgeWordsOf(settings, now, spAnnual),
    // (7.44.0) the first year's age the run counts from (the age it was handed: PlanTiming.runStartAgeOf), never a stale copy
    incomeShape: settings.incomeShape, incomeSteps: settings.incomeSteps, shapeAgeNow: +settings.currentAge > 0 ? startAge - lived : settings.shapeAgeNow,
    targetSchedule,
    params: {
      ladderYears: params.ladderYears, drawAnnual: params.drawAnnual, triggerMode: params.triggerMode,
      bandThreshold: params.bandThreshold, horizonAge: params.horizonAge, sleeveRate: params.sleeveRate,
      floorToAge: params.floorToAge, cashYears: params.cashYears,
      bridgeAge: params.bridgeAge, bucketBand: params.bucketBand, treatsRule: params.treatsRule,
      rotateCutAge: params.rotateCutAge, rotateTrigger: params.rotateTrigger, rotateDisarmYears: params.rotateDisarmYears,
      spareGrowth: params.spareGrowth === true || undefined   // a gilt ladder's money left over in shares (6.35.0); absent = kept
    },
    spFirstYearRatio: cfg.spFirstYearRatio ?? 1,
    // A State Pension already being paid when the run starts (begun in an earlier tax year, or before `now`): the
    // guaranteed line says "being paid now", not an age (strategies/incomeAnyway.js). Only when true.
    ...(spAnnual > 0 && !(timing.yearsToStart > 0) && (spPaidBefore(settings, timing.firstTaxYear + lived)
      || (now && settings.spStartDate && new Date(settings.spStartDate) <= now)
      // (F1d) with no date saved, by its day (the day the plan's count of the person's age reaches it): the one reader's paidNow
      || (now && !settings.spStartDate && spPaidNowOf(settings, now))) ? { spPaidNow: true } : {}),
    // No State Pension entered: the engine falls back to the legacy £12,000-from-67 default. Say so.
    spAssumed: !settings.spStartDate && !(+settings.spWeeklyAmount > 0) && spAnnual > 0,
    // Ladder rungs are per TAX year: the SP's first-year share is measured against April, in whole months (PlanNeed.js:
    // a whole year in a run from today when it was already being paid before this tax year; a part year 0's own months).
    spFirstYearRatioTaxYear,
    firstTaxYear: timing.firstTaxYear,   // saved with the plan (6.4.0) — it no longer slides each January
    yearsToStart: timing.yearsToStart, timingMode: timing.mode,
    // (7.36.0) work stops later in the tax year the plan starts in: nothing the plan's first year pays is paid yet (the words)
    ...(timing.mode === 'future' && !(timing.yearsToStart > 0) && +timing.monthsToStop > 0 ? { firstPaymentAhead: true } : {}),
    // a first year that starts in the month work stops (7.12.0): the months it has, only when fewer than twelve
    ...(y0 < 12 ? { year0Months: y0 } : {}),
    ...(lived > 0 ? { yearOffset: lived, monthsIntoYear: monthsGone, runFirstTaxYear: timing.firstTaxYear + lived } : {}),
    // the years the plan has left seen from today (PlanFromToday.yearsLeftOf): 0 when it has reached the age it runs to, and then
    // this run's one year is not a year the plan has (reading/testToday.js says nothing is left and shows no run)
    ...(lived > 0 && n.yearsLeft === 0 ? { yearsLeft: 0 } : {}),
    stride: 2, mcRuns: 1000,   // identical on both surfaces: compare row == locked-plan run
    isaHold: settings.isaDrawdownStrategy === 'hold',   // powder-dry ISA: never funds rungs/floors
    // Fund and platform charges (6.19.0): the plan's percent a year, from its engine config (createSimulationConfigFromSettings;
    // a plan locked before charges has none → 0). Pots & Valves reads it from pnvCfg (the same config); the bought
    // strategies get its monthly factor on their sleeves (compareRunner.deriveCompareConfigs) and the gilt ladders' cash years.
    chargesPct: chargesPctOf(cfg),
    pnvCfg: { ...cfg, startAge, targetSchedule: rawSchedule, ...(pnvLock ? { pensionLockedMonths: pnvLock.closedMonths } : {}),
      // the engine spreads year 0's State Pension over the twelve months and pays only year 0's own: so its share is the
      // months it pays over the months year 0 has (one already being paid: 1, a whole month's State Pension in each)
      ...(y0 < 12 ? { year0Months: y0, ...(y0Sp != null ? { spFirstYearRatio: y0Sp / y0 } : {}) } : {}) },   // year 0 for the months it has   // the plan's own tax mode / ISA rate: it runs nominally now; it applies DB/extras itself
    // every rung and floor priced from the plan's ONE yield (7.15.0, services/LadderYield.js): its own, else the assumption.
    // A `yieldForYear` handed in is no longer read: no curve, no gilt prices.
    ...(() => { const ly = ladderYieldsOf(settings); return { yieldForYear: () => ly.real, ladderYield: ly.real, ladderYieldFrom: ly.realFrom }; })(),
    ...(stopLives ? { stopLives } : {}),
    ...(now ? { now } : {})   // only when injected: the plan object is otherwise byte-identical to before
  };
  return takenForBought(out, cfg, lived);
}

/**
 * (F1b) ONE rule for how a withdrawal is taxed, whatever the way: the plan's own tax-free cash choice (FlexibleAccess
 * taxFreeFractionOf on the run's config: its access method, its phased years). Pots & Valves and Buckets in order draw
 * from the pension what planDrawdown works out for the year's income after tax (SimulationEngine). The ways that buy their
 * income read `targetSchedule` (net of the other income: PaidYear.js); until now they bought it as held, counted as if
 * every pound were taxed, so with a quarter of each payment tax-free they bought more than the plan's income after tax
 * while the Decision tool took their payments a quarter tax-free. Here their schedule is the year as TAKEN
 * (BeforeTax.takenBeforeTax on the plan's bands, the State Pension and other income in the year counted as they come), so
 * every way pays the one figure before tax that gives the plan's income after tax. The tax-free part stops once it would
 * pass the Lump Sum Allowance, as the month's own rule does. `heldSchedule` keeps the figure as held, `taxFreeShare` the run's
 * first year's share (a page reading a saved run, whose `pnvCfg` is not kept, reads it). With no tax-free share the plan
 * object is returned as it was.
 */
function takenForBought(p, cfg, lived) {
  const sched = Array.isArray(p.targetSchedule) && p.targetSchedule.length ? p.targetSchedule : null;
  if (!sched || !cfg || !(taxFreeFractionOf(cfg, [], lived) > 0 || taxFreeFractionOf(cfg, [], lived + 1) > 0)) return p;
  const bands = { pa: cfg.pa, brl: cfg.brl, hrl: cfg.hrl };
  let used = 0;
  const taken = sched.map((rate, y) => {
    const v = +rate || 0;
    const f = used < LUMP_SUM_ALLOWANCE ? taxFreeFractionOf(cfg, [], lived + y) : 0;
    if (!(f > 0) || !(v > 0)) return v;
    const m = monthsOf(p, y) / 12;
    const other = (p.otherIncomeByYear && +p.otherIncomeByYear[y]) || 0;
    const sp = m > 0 ? spIn(p, y) / m : 0;
    const t = takenBeforeTax(v + other, { taxFreeFraction: f, fixed: other + sp, ...bands });
    used += f * Math.max(0, t - other - sp) * m;
    return Math.max(0, t - other);
  });
  return { ...p, targetSchedule: taken, heldSchedule: sched, taxFreeShare: taxFreeFractionOf(cfg, [], lived) };
}

/** (F1d) A State Pension with no date saved already being paid on `now`, by its day (StatePensionStart.spPlanYearsOf). */
function spPaidNowOf(settings, now) {
  try { return spPlanYearsOf(settings, now instanceof Date ? now : new Date(now)).paidNow === true; } catch { return false; }
}

/**
 * Whole lives for a plan still saving (lead4-engine.md ruling 8): the saving years' own figures its pots at the stop were
 * worked out from (PotsAtStop: `potAtRetirement.lives`, SavingPath.savingCoreFrom), with the middling pots the plan's
 * config was scaled to (a plan locked since keeps them with its document's pots, so it runs the lives it was locked on).
 * Null for every other plan (retired, a figure the person typed, a document locked before, a stop this year): its run is
 * the one it always was.
 */
export function stopLivesOf(settings) {
  const at = settings && settings.retired === false && settings.potAtRetirement && typeof settings.potAtRetirement === 'object' ? settings.potAtRetirement : null;
  const core = at && at.source === 'worked' && at.lives && typeof at.lives === 'object' ? at.lives : null;
  if (!core || !(core.years > 0) || core.potNow == null) return null;
  // each life is measured against the lives' own middle (`mid`): the plan's config was scaled to the pots at the stop as
  // they now read, so a change made to them after they were worked out (a fall in shares tried) moves every life alike
  const mid = core.mid && typeof core.mid === 'object' ? core.mid : at;
  // (F2) `months`: the months to the stop when they are not whole years (the core's own), where the drawing years' market begins
  return { years: core.years, ...(Number.isInteger(core.months) ? { months: core.months } : {}), core, sipp: +mid.sipp || 0, isa: +mid.isa || 0 };
}

/**
 * Life i of a plan still saving (ruling 8): its Pots & Valves config with life i's own pots at the stop — the pension's
 * pots and floors scaled by life i's pension over the lives' middle (the config holds the pots at the stop as read: the
 * middle, or the middle after a fall tried on it), its savings likewise — and its market from the stop: the same
 * future i, block-bootstrapped from today (seed i × 7919 + 3), read on from month 12 × S. The engine's own draws (seed i)
 * start at the stop, as every run's do. `shock` (a row of "Try the bad years") starts from the stop too.
 */
function stopLifeOf(p, lives, i, END) {
  // (F2) the market from the stop: the month it falls in (a stop that is not a whole number of years away, its own months)
  const off = Number.isInteger(p.stopLives.months) ? p.stopLives.months : 12 * p.stopLives.years;
  const shock = p.shock ? { ...p.shock, from: (+p.shock.from || 0) + off } : p.shock;
  const path = shockPath(bootstrapPaths(i * 7919 + 3, off + END), shock);
  const c = p.pnvCfg;
  const k = p.stopLives.sipp > 0 ? lives.pension[i] / p.stopLives.sipp : 1;
  const kIsa = p.stopLives.isa > 0 ? lives.savings[i] / p.stopLives.isa : 1;
  const x = (v) => (v == null ? v : v * k);
  const cfg = { ...c, equityStart: x(c.equityStart), bondStart: x(c.bondStart), cashStart: x(c.cashStart), equityMin: x(c.equityMin), bondMin: x(c.bondMin), cashTarget: x(c.cashTarget),
    ...(c.diversifierStart != null ? { diversifierStart: x(c.diversifierStart) } : {}), isaBalance: (c.isaBalance || 0) * kIsa };
  return { cfg, returns: annualNominal(path.rtr, path.cpi, off, p.durationYears) };
}

/**
 * One P&V run on a NOMINAL path (real equity history × that window's own inflation), exactly as the
 * Monte Carlo tab runs it — tax bands, cash and bond models all see real inflation — with the
 * outputs converted to today's money. (An earlier version fed the engine inflation≈0 and frozen
 * bands, which let the nominal bond/cash models read as REAL returns and flattered P&V by
 * several points of ruin.)
 */
function pnvRun(cfg, returns, seed, planYears, startAge) {
  const eng = getStrategy('pots-and-valves').engine;
  const r = eng.simulate({ ...cfg, years: planYears, trace: true }, returns, seed);
  const t = r.trace || [];
  // Income on a GROSS-EQUIVALENT basis so it is comparable with the £ target and with the ladder
  // strategies (whose draw is the gross target): SIPP draws are gross; ISA top-ups are net, so
  // they are grossed up at the plan's own average rate for the year (target ÷ net-of-target).
  // Previously ISA £ were added at net value, which read a full-income month as a shortfall.
  const inc = t.map((row) => {
    const pi = row.planInputs || {};
    const taxableYr = ((row.effectiveSipp || 0) + (pi.fixed || 0) / 12) * 12;
    const isaYr = ((row.effectiveIsa ?? row.isaMonthly ?? 0) + (row.giaNet || 0)) * 12;   // tax-free-in-the-hand money: ISA + the taxable sleeve's net
    if (!(pi.pa > 0)) return (taxableYr + isaYr) / 12;
    const netYr = grossToNet(taxableYr, pi.pa, pi.brl, pi.hrl) + isaYr;   // what lands in the bank
    return netToGross(netYr, pi.pa, pi.brl, pi.hrl) / 12 / (row.cumInf || 1);   // gross-equivalent, today's money
  });
  // After the money runs out the person still has the income that comes anyway (State Pension, a final-salary pension,
  // other income): the months the run did not reach are that, never £0 (strategies/incomeAnyway.js).
  const lived = r.failed ? withIncomeAnyway(inc, cfg, returns, planYears * 12) : inc;
  // Year 0 for the months it has (7.12.0): the months before the plan starts paying are not lived on the plan, so they are
  // neither a lean 12 months nor part of year 0's income.
  const notYet = notYetMonthsOf(cfg);
  const worst12 = worstTwelveOf(lived.slice(notYet));
  const incomeByYear = [];
  for (let y = 0; y < planYears; y++) { let s = 0; for (let m = y === 0 ? notYet : 0; m < 12; m++) s += lived[12 * y + m] || 0; incomeByYear.push(s); }
  incomeByYear.push(incomeByYear[incomeByYear.length - 1] || 0);
  const wealth = (r.potByYear || []).map((v, y) => (v == null ? 0 : v) + (r.isaByYear && r.isaByYear[y] != null ? r.isaByYear[y] : 0));
  return {
    failed: r.failed, failAge: r.failed ? startAge + r.failMonth / 12 : null,
    terminal: r.failed ? 0 : (r.finalReal + (r.finalIsa || 0) / (r.cumInflation || 1)),   // today's money
    worst12, protMonths: r.protMonths, wealthByYear: wealth, incomeByYear,
    cutYears: r.cutYears || 0, cutReal: r.cutReal || 0   // the engine's own record of income actually unpaid (6.24.0: the cuts the one answer reports)
  };
}

function pnvTest(p, configs) {
  const rtr = getRtr(), cpi = getCpi();
  const planYears = p.durationYears;
  const END = configs.END;
  const hist = [];
  // (as held, a holding of the person's own adds its yearly return from its own stream: strategies/AsHeld.js withOwnReturns —
  // without one, the very returns given)
  for (let s = 0; s < rtr.length - END; s += (p.stride || 1)) hist.push({ s, ...pnvRun(p.pnvCfg, withOwnReturns(annualNominal(rtr, cpi, s, planYears), p.pnvCfg, rtr, s, planYears, HIST_KEY + s), s, planYears, p.startAge) });
  const mc = [];
  const runs = p.mcRuns || 400;
  // Seed i*7919+3 is the SAME as runFlexMonteCarlo / runLadderMonteCarlo: future i is one market for every strategy.
  // "Try the bad years" (7.9.0): a row's shock on every future (p.shock; absent, the path itself), never on a real history
  // A plan still saving (ruling 8): each future is one whole life, its own pots at the stop drawn on its own market from there.
  const lives = p.stopLives ? stopPotsByLife(p.stopLives.core, runs) : null;
  for (let i = 0; i < runs; i++) {
    if (lives) { const l = stopLifeOf(p, lives, i, END); mc.push(pnvRun(l.cfg, l.returns, i, planYears, p.startAge)); continue; }
    const path = shockPath(bootstrapPaths(i * 7919 + 3, END), p.shock); mc.push(pnvRun(p.pnvCfg, withOwnReturns(annualNominal(path.rtr, path.cpi, 0, planYears), p.pnvCfg, path.rtr, 0, planYears, i), i, planYears, p.startAge));
  }
  const terms = mc.map((w) => w.terminal);
  return {
    affordable: true,
    ruin: { hist: 100 * hist.filter((w) => w.failed).length / hist.length, mc: 100 * mc.filter((w) => w.failed).length / mc.length },
    worst12: { min: Math.min(...hist.map((w) => w.worst12)), median: pct(hist.map((w) => w.worst12), 0.5) },
    guaranteedToAge: incomeAnywayWords(p),   // every source that comes anyway, State Pension first (incomeAnyway.js)
    terminal: { p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90), histMedian: pct(hist.map((w) => w.terminal), 0.5) },
    cones: { wealth: coneOf(mc.map((w) => w.wealthByYear), planYears), income: coneOf(mc.map((w) => w.incomeByYear), planYears) },
    samples: { wealth: sampleOf(mc.map((w) => w.wealthByYear), planYears), income: sampleOf(mc.map((w) => w.incomeByYear), planYears) },
    failAges: mc.filter((w) => w.failed).map((w) => w.failAge),
    survivedMc: mc.map((w) => !w.failed),
    // the year the money ran out (the wealth read-out is start-of-year, so it showed the year after: 6.37.0)
    futuresMc: futuresOf(mc.map((w) => w.wealthByYear), mc.map((w) => !w.failed), terms, mc.map((w) => (w.failed ? yearOfAge(w.failAge, p.startAge) : null)), null, p.perFutureCuts ? mc.map((w) => w.cutReal) : null),
    // One answer (6.24.0): the income cuts counted from these same futures, and the per-start record of the real
    // histories (what History and Scenarios explain) — read-outs of the runs above, not a second test.
    cuts: summariseCuts(mc, planYears),
    histWindows: hist.map((w) => ({ s: w.s, failed: !!w.failed, failAge: w.failAge, terminal: w.terminal, worst12: w.worst12, protMonths: w.protMonths, cutYears: w.cutYears, cutReal: w.cutReal })),
    signature: { protMonthsMedian: pct(hist.map((w) => w.protMonths), 0.5),
      pots: { equity: p.pnvCfg.equityStart || 0, bond: p.pnvCfg.bondStart || 0, cash: p.pnvCfg.cashStart || 0, diversifier: p.pnvCfg.diversifierStart || 0, isa: p.pnvCfg.isaBalance || 0 },
      floors: { equity: p.pnvCfg.equityMin || 0, bond: p.pnvCfg.bondMin || 0, cash: p.pnvCfg.cashTarget || 0 },
      protection: { enabled: !p.pnvCfg.disableProtection, cutPct: Math.round((1 - (p.pnvCfg.protectionMult ?? 0.8)) * 100), limit: p.pnvCfg.consecutiveLimit ?? 3 } },
    n: { hist: hist.length, mc: runs },
    wealthLabel: 'All pots (SIPP + ISA), today\'s money'
  };
}

/**
 * "Worst 12 months" for a bought strategy: the lowest ANNUAL income the person actually receives in
 * any year of any history — rungs + State Pension + other income (a DB pension, a lump sum's use) —
 * NOT the bought amount alone. The bought amount is £0 in a year a lump sum pays, and net of a DB
 * pension, so the old figure read "£0" or "£28,000" on a plan whose income never dipped.
 */
/**
 * How many years at the front of a run's yearly income are not a whole year lived on the plan: 1 when year 0 pays for fewer
 * than twelve months (7.12.0, planYear.monthsOf: from the stop month, or from the month of the pots' day, a plan seen from
 * today included), else 0. A part year 0 is never the worst 12 months: the months before it were not the plan's to pay
 * (Pots & Valves slices the same months off).
 */
const partYearsAtFront = (p) => (monthsOf(p, 0) < 12 ? 1 : 0);
/** The lowest whole year of a run's income: from year `from` on (partYearsAtFront), to year `to` (exclusive) when given. */
const lowestYear = (income, from, to = income.length) => { const v = income.slice(from, to); return v.length ? Math.min(...v) : Math.min(...income.slice(0, to)); };

function worst12Of(series) {
  const mins = series.map((inc) => Math.min(...inc.slice(1)));
  return { min: mins.length ? Math.min(...mins) : 0, median: mins.length ? pct(mins, 0.5) : 0 };
}

/** PV at year y of the ladder rungs still to be paid (years y+1 .. lastRung). */
function ladderPvAt(y, lastRung, drawForYear, pricer) {
  let v = 0;
  for (let k = y + 1; k <= lastRung; k++) v += pricer(k, y * 12);
  return v;
}

function ladderTest(p, configs) {
  const lr = configs.lr;
  if (!lr) return { affordable: false, reason: `the base ladder costs £${Math.round(configs.baseLadderCost).toLocaleString()} — £${Math.round(configs.baseLadderCost - availablePot(p)).toLocaleString()} more than the pot`, shortfall: configs.baseLadderCost - availablePot(p) };
  const planYears = p.durationYears;
  const drawForYear = lr.drawNetOfSp;
  const pricer = lr.yieldForYear ? curvePricer(drawForYear, lr.yieldForYear) : flatYieldPricer(drawForYear, lr.realYield);
  const h = runLadderWindows(lr);
  const hist = h.windows.slice(0, h.meta.fullN);
  const mc = runLadderMonteCarlo(lr, p.mcRuns || 400);
  const enrich = (w) => {
    const wealth = [], income = [];
    for (let y = 0; y <= planYears; y++) {
      const sleeve = w.sleeveByYear[y] ?? 0;
      // Rungs owned at year y: the base ladder plus whatever the ratchet had bought BY then.
      const securedBy = (w.trades || []).filter((t) => t.t <= 12 * y).reduce((a, t) => a + t.bought, 0);
      const lastRung = Math.min(lr.ladderYears + securedBy, planYears);
      wealth.push(sleeve + ladderPvAt(y, lastRung, drawForYear, pricer));
      const failedBy = w.survived === false && w.failAge != null && (p.startAge + y) >= w.failAge;
      // Run out: the rungs and the sleeve pay nothing more; the State Pension and other income still come.
      income.push((failedBy ? 0 : drawForYear(y + 1)) + spIn(p, y) + otherIn(p, y));   // what arrives in the year's months (services/PaidYear.js)
    }
    return { wealth, income };
  };
  const mcE = mc.windows.map(enrich);
  const terms = mc.windows.map((w) => w.terminal ?? 0);
  const sleeveCone = bandOf(mc.windows, (w, y) => w.sleeveByYear[y], planYears);
  const failAgesMc = mc.windows.filter((w) => w.survived === false).map((w) => w.failAge);
  const securedByYear = Array.from({ length: planYears + 1 }, (_, y) => pct(mc.windows.map((w) => (w.trades || []).filter((t) => t.t <= 12 * y).reduce((a, t) => a + t.bought, 0)), 0.5));
  return {
    affordable: true,
    ruin: { hist: 100 * hist.filter((w) => w.survived === false).length / hist.length, mc: 100 - (mc.stats.survivalPct ?? 100) },
    ruinMcHalfWidthPp: mc.stats.survivalHalfWidthPp,
    worst12: worst12Of(hist.map((w) => enrich(w).income)),
    // A plan run from today whose base ladder has all been paid (PlanFromToday.countLeftFromToday: none left) holds nothing by
    // contract from today: only the rungs the ratchet secures, and the sleeve.
    guaranteedToAge: lr.ladderYears > 0 ? `${p.startAge + lr.ladderYears} by contract; median ratchets to ${p.startAge + lr.ladderYears + h.stats.securedMedian}`
      : `none by contract now: the base ladder has all been paid, so the ratcheted rungs and the sleeve pay from today; median ratchets to ${p.startAge + h.stats.securedMedian}`,
    terminal: { p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90), histMedian: h.stats.terminalMedian },
    cones: { wealth: coneOf(mcE.map((e) => e.wealth), planYears), income: coneOf(mcE.map((e) => e.income), planYears) },
    samples: { wealth: sampleOf(mcE.map((e) => e.wealth), planYears), income: sampleOf(mcE.map((e) => e.income), planYears) },
    failAges: mc.windows.filter((w) => w.survived === false).map((w) => w.failAge),
    survivedMc: mc.windows.map((w) => w.survived !== false),
    futuresMc: futuresOf(mcE.map((e) => e.wealth), mc.windows.map((w) => w.survived !== false), terms,
      mc.windows.map((w) => (w.survived === false ? yearOfAge(w.failAge, p.startAge) : null))),
    signature: {
      neverPct: h.stats.neverPct, fullySecuredPct: h.stats.fullySecuredPct, securedMedian: h.stats.securedMedian,
      securedMedianMc: mc.stats.securedMedian, sellEventsMedian: h.stats.sellEventsMedian,
      sleeveMedian: h.stats.sleeveMedian, sleeveWorst: h.stats.sleeveWorst, baseLadderCost: configs.baseLadderCost, ladderYears: lr.ladderYears,
      sleeveCone, securedByYear, glide: { E0: lr.E0, gp: lr.glideRate ?? 0.05, b: lr.trigger.b ?? 1.2, mode: lr.trigger.mode },
      failAgeP10: failAgesMc.length ? pct(failAgesMc, 0.5) : null, drawNet: Array.from({ length: planYears }, (_, k) => drawForYear(k + 1)),
      // what each rung costs bought at the plan's start, on the run's own prices (the trigger check reads its next rung here)
      rungCost: Array.from({ length: planYears }, (_, k) => pricer(k + 1, 0))
    },
    n: { hist: hist.length, mc: mc.windows.length },
    wealthLabel: 'Growth sleeve + unpaid ladder rungs, today\'s money'
  };
}

function flexTest(p, configs) {
  const ff = configs.ff;
  if (!ff) return { affordable: false, reason: `the essentials floor costs £${Math.round(configs.ffFloorCost).toLocaleString()} — £${Math.round(configs.ffFloorCost - availablePot(p)).toLocaleString()} more than the pot`, shortfall: configs.ffFloorCost - availablePot(p) };
  const planYears = p.durationYears;
  const floorDraw = ff.floorDraw;
  const pricer = ff.yieldForYear ? curvePricer(floorDraw, ff.yieldForYear) : flatYieldPricer(floorDraw, 0.023);
  const h = runFlexWindows(ff);
  const mc = runFlexMonteCarlo(ff, p.mcRuns || 400);
  const enrich = (w) => {
    const wealth = [], income = [];
    for (let y = 0; y <= planYears; y++) {
      // Unpaid rungs are valued only to the floor's horizon (what was actually bought), never to the plan end.
      wealth.push((w.sleeveByYear[y] ?? 0) + ladderPvAt(y, Math.min(planYears, (ff.horizonAge || (p.startAge + planYears)) - p.startAge), floorDraw, pricer));
      // the treats are a rate a year: a part year pays its months of them (the sleeve pays none before the plan starts)
      income.push(floorDraw(y + 1) + spIn(p, y) + (w.dByYear[Math.min(y, w.dByYear.length - 1)] ?? 0) * monthsOf(p, y) / 12 + otherIn(p, y));
    }
    return { wealth, income };
  };
  const mcE = mc.windows.map(enrich);
  const hE = h.windows.map(enrich);
  const terms = mc.windows.map((w) => w.terminal);
  const sleeveCone = bandOf(mc.windows, (w, y) => w.sleeveByYear[y], planYears);
  const treatsCone = bandOf(mc.windows, (w, y) => w.dByYear[Math.min(y, w.dByYear.length - 1)], planYears);
  // The bills cannot fail, so "ruin" here is the honest risk: a year that pays LESS THAN THE PLAN
  // (essentials + treats below the income the plan asked for). Coverage = share of planned income delivered.
  // the plan's spending for the year's months (services/PaidYear.js): a part year 0 is planned for the months it has
  const plannedAt = (y) => paidYearOf(p, y).spending;
  // A "lean year" is one paying more than 10% under the plan; a strategy built to flex should not be
  // marked down for a £200 dip. Coverage (below) still counts every pound of shortfall.
  const paidInFull = (e) => e.income.every((v, y) => v >= plannedAt(y) * 0.90);
  const covOf = (arr) => 100 * arr.reduce((t, e) => t + e.income.reduce((a, v, y) => a + Math.min(1, v / Math.max(1, plannedAt(y))), 0) / (planYears + 1), 0) / Math.max(1, arr.length);
  return {
    affordable: true,
    ruin: { hist: 100 * hE.filter((e) => !paidInFull(e)).length / Math.max(1, hE.length), mc: 100 * mcE.filter((e) => !paidInFull(e)).length / Math.max(1, mcE.length) },
    ruinLabel: 'chance of at least one lean year — more than 10% under the plan (the bills are always paid; the treats shrank)',
    coverage: covOf(mcE),
    survivedMc: mcE.map(paidInFull),
    // a lean year still pays most of the plan: the first one, and what the lean years left unpaid (6.37.0)
    futuresMc: (() => { const cuts = mcE.map((e) => cutFromIncome(e.income, plannedAt, planYears, 0.90)); return futuresOf(mcE.map((e) => e.wealth), mcE.map(paidInFull), terms, cuts.map((c) => c.fy), cuts.map((c) => c.unpaid)); })(),
    worst12: { min: p.essentialsAnnual + h.stats.worstMin, median: p.essentialsAnnual + h.stats.worstMedian },
    guaranteedToAge: `${ff.horizonAge} by contract (essentials)`,
    terminal: { p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90), histMedian: h.stats.terminalMedian },
    cones: { wealth: coneOf(mcE.map((e) => e.wealth), planYears), income: coneOf(mcE.map((e) => e.income), planYears) },
    samples: { wealth: sampleOf(mcE.map((e) => e.wealth), planYears), income: sampleOf(mcE.map((e) => e.income), planYears) },
    failAges: [],
    signature: {
      year1Flex: h.stats.year1D, worstFlexMedian: h.stats.worstMedian, worstFlexP10: h.stats.worstP10,
      shareLeanYears: h.stats.shareYearsUnder(10000), floorCost: configs.ffFloorCost, horizonAge: ff.horizonAge,
      sleeveCone, treatsCone, rate: ff.rate, sleeveE0: ff.E0, treatsRule: ff.treatsRule || 'share', fixedTreats: ff.flexMax ?? null, floorByYear: Array.from({ length: planYears }, (_, k) => floorDraw(k + 1)),
      amountsByAge: Array.from({ length: planYears }, (_, k) => ({ age: p.startAge + k, gross: p.essentialsAnnual, sp: spIn(p, k) }))
    },
    n: { hist: h.stats.n, mc: mc.windows.length },
    wealthLabel: 'Flex sleeve + unpaid floor rungs, today\'s money'
  };
}

function scheduleFloorTest(p, configs) {
  const c = configs.fs;
  if (!c) return { affordable: false, reason: `buying the whole schedule costs £${Math.round(configs.fsFloorCost).toLocaleString()} — £${Math.round(configs.fsFloorCost - availablePot(p)).toLocaleString()} more than the pot`, shortfall: configs.fsFloorCost - availablePot(p) };
  const planYears = p.durationYears;
  const pricer = c.yieldForYear ? curvePricer(c.floorDraw, c.yieldForYear) : flatYieldPricer(c.floorDraw, 0.023);
  const h = runFlexWindows(c);
  const mc = runFlexMonteCarlo(c, p.mcRuns || 400);
  const enrich = (w) => {
    const wealth = [], income = [];
    for (let y = 0; y <= planYears; y++) {
      wealth.push((w.sleeveByYear[y] ?? 0) + ladderPvAt(y, planYears, c.floorDraw, pricer));
      income.push(c.floorDraw(y + 1) + spIn(p, y) + otherIn(p, y));   // = the schedule for the year's months, by contract
    }
    return { wealth, income };
  };
  const mcE = mc.windows.map(enrich);
  const terms = mc.windows.map((w) => w.terminal);
  const sleeveAt = (y) => { const v = mc.windows.map((w) => w.sleeveByYear[Math.min(y, planYears)] ?? 0); return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) }; };
  const reserveCone = bandOf(mc.windows, (w, y) => w.sleeveByYear[y], planYears);
  return {
    affordable: true,
    ruin: { hist: 0, mc: 0 },   // every year of the schedule is bought; the sleeve is never drawn
    worst12: worst12Of((Array.isArray(h.windows) ? h.windows : mc.windows).map((w) => enrich(w).income)),
    guaranteedToAge: `${c.horizonAge} by contract (the whole schedule)`,
    futuresMc: futuresOf(mcE.map((e) => e.wealth), mcE.map(() => true), terms),
    terminal: { p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90), histMedian: h.stats.terminalMedian },
    cones: { wealth: coneOf(mcE.map((e) => e.wealth), planYears), income: coneOf(mcE.map((e) => e.income), planYears) },
    samples: { wealth: sampleOf(mcE.map((e) => e.wealth), planYears), income: sampleOf(mcE.map((e) => e.income), planYears) },
    failAges: [],
    signature: {
      floorCost: configs.fsFloorCost, sleeveE0: c.E0, shareOfPot: configs.fsFloorCost / availablePot(p),
      sleeveAt10: sleeveAt(10), sleeveAt23: sleeveAt(23), sleeveAtEnd: sleeveAt(planYears), horizonAge: c.horizonAge, reserveCone,
      amountsByAge: Array.from({ length: planYears }, (_, k) => ({ age: p.startAge + k, gross: c.amountAt(k + 1), sp: spIn(p, k) })),
      rule: 'Once a year: if the reserve is more than double its glide line (starting value x 1.05^years), spend the excess on rungs beyond the horizon or on raising the later years; otherwise leave it.'
    },
    n: { hist: h.stats.n, mc: mc.windows.length },
    wealthLabel: 'Reserve sleeve + unpaid schedule rungs, today\'s money'
  };
}

function floorToAgeTest(p, configs) {
  const c = configs.fa;
  if (!c) return { affordable: false, reason: `buying the schedule to ${p.params?.floorToAge || 80} costs £${Math.round(configs.faFloorCost).toLocaleString()} — £${Math.round(configs.faFloorCost - availablePot(p)).toLocaleString()} more than the pot`, shortfall: configs.faFloorCost - availablePot(p) };
  const N = p.durationYears, A = c.A;
  const pricer = c.yieldForYear ? curvePricer(c.floorDraw, c.yieldForYear) : flatYieldPricer(c.floorDraw, 0.023);
  const spAt = (y) => spIn(p, y);   // what arrives in the year's months (services/PaidYear.js)
  const h = runFlexWindows(c);
  const mc = runFlexMonteCarlo(c, p.mcRuns || 400);
  // AT age A the reserve buys the rest of the schedule if it can; else the level income it can buy.
  const decide = (w) => {
    const sA = w.sleeveByYear[A] ?? 0;
    const full = sA >= c.restCostFull;
    const level = full ? null : sA / c.annuityFactor;                    // £/yr net of SP, level, to the horizon
    const leftover = full ? sA - c.restCostFull : 0;
    const wealth = [], income = [];
    for (let y = 0; y <= N; y++) {
      if (y <= A) {
        wealth.push((w.sleeveByYear[y] ?? 0) + ladderPvAt(y, A, c.floorDraw, pricer));
        income.push(c.floorDraw(y + 1) + spAt(y) + otherIn(p, y));
      } else {
        const grow = (w.sleeveByYear[y] ?? 0) / Math.max(1e-9, sA);
        const rungsPv = full
          ? (() => { let v = 0; for (let k = y + 1; k <= N; k++) v += needAtK(p, k, c.amountAt(k)) * Math.pow(1 + (c.yieldForYear ? c.yieldForYear(k - y) : 0.023), -(k - y)); return v; })()
          : (() => { let v = 0; for (let k = y + 1; k <= N; k++) v += level * Math.pow(1 + (c.yieldForYear ? c.yieldForYear(k - y) : 0.023), -(k - y)); return v; })();
        wealth.push(leftover * grow + rungsPv);
        income.push((full ? needAtK(p, y + 1, c.amountAt(y + 1)) : level) + spAt(y) + otherIn(p, y));
      }
    }
    return { sA, full, level, leftover, wealth, income, worst: lowestYear(income, partYearsAtFront(p)) };
  };
  const hE = h.windows.map(decide), mcE = mc.windows.map(decide);
  const pctCut = (arr) => 100 * arr.filter((e) => !e.full).length / arr.length;
  const sAt = (arr) => { const v = arr.map((e) => e.sA); return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) }; };
  const reserveCone = Array.from({ length: A + 1 }, (_, y) => { const v = mc.windows.map((w) => w.sleeveByYear[y] ?? 0); return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) }; });
  const canBuy = (amount) => { const cost = c.restCost(() => amount); return { amount, cost, hist: 100 * hE.filter((e) => e.sA >= cost).length / hE.length, mc: 100 * mcE.filter((e) => e.sA >= cost).length / mcE.length }; };
  const lowest = Math.min(...Array.from({ length: N - A }, (_, i) => c.amountAt(A + 1 + i)));
  const terms = mcE.map((e) => e.wealth[N]);
  const planned = Array.from({ length: N + 1 }, (_, y) => c.amountAt(Math.min(N, y + 1)) + otherIn(p, y));
  const coverage = 100 * mcE.reduce((t, e) => t + e.income.reduce((a, v, y) => a + Math.min(1, v / Math.max(1, planned[y])), 0) / (N + 1), 0) / mcE.length;
  const cutAfterA = (e) => {
    if (e.full) return { fy: null, unpaid: 0 };
    let fy = null, unpaid = 0;
    for (let y = A + 1; y < Math.max(A + 2, N); y++) { const short = planned[y] - e.income[y]; if (short > 1) { if (fy == null) fy = y; unpaid += short; } }
    return { fy: fy ?? Math.min(N, A + 1), unpaid };
  };
  return {
    affordable: true,
    coverage,
    // Never runs out: the reserve always buys SOMETHING at A. 'ruin' here = the plan is CUT after A.
    ruin: { hist: pctCut(hE), mc: pctCut(mcE) },
    ruinLabel: 'chance the plan is cut after ' + c.floorToAge + ' (it never runs out — the reserve buys a smaller income)',
    worst12: { min: Math.min(...hE.map((e) => e.worst)), median: pct(hE.map((e) => e.worst), 0.5) },
    guaranteedToAge: `${c.floorToAge} by contract; the rest decided at ${c.floorToAge} with a known price`,
    terminal: { p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90), histMedian: pct(hE.map((e) => e.wealth[N]), 0.5) },
    cones: { wealth: coneOf(mcE.map((e) => e.wealth), N), income: coneOf(mcE.map((e) => e.income), N) },
    samples: { wealth: sampleOf(mcE.map((e) => e.wealth), N), income: sampleOf(mcE.map((e) => e.income), N) },
    failAges: [],
    survivedMc: mcE.map((e) => e.full),
    // cut after A: the first year the smaller income is under the plan, and what it leaves unpaid to the end (6.37.0)
    futuresMc: (() => { const cuts = mcE.map((e) => cutAfterA(e)); return futuresOf(mcE.map((e) => e.wealth), mcE.map((e) => e.full), terms, cuts.map((c) => c.fy), cuts.map((c) => c.unpaid)); })(),
    signature: {
      floorToAge: c.floorToAge, A, floorCost: configs.faFloorCost, sleeveE0: c.E0, shareOfPot: configs.faFloorCost / availablePot(p),
      sleeveAtA: sAt(mcE), sleeveAtAHist: sAt(hE), restCostFull: c.restCostFull, reserveCone,
      amountsByAge: Array.from({ length: N }, (_, k) => ({ age: p.startAge + k, gross: c.amountAt(k + 1), sp: spAt(k) })),
      canBuy: [canBuy(c.amountAt(A + 1)), canBuy(lowest)].filter((x, i, a) => i === 0 || x.amount !== a[0].amount),
      levelIfCut: { p10: pct(mcE.filter((e) => !e.full).map((e) => e.level + p.spAnnual), 0.1) || null, p50: pct(mcE.filter((e) => !e.full).map((e) => e.level + p.spAnnual), 0.5) || null },
      rule: `Nothing to decide until ${c.floorToAge}. At ${c.floorToAge}: price the remaining years on that day's real-yield curve (or an RPI annuity quote); buy the schedule if the reserve covers it, otherwise the level income it does cover.`
    },
    n: { hist: h.stats.n, mc: mc.windows.length },
    wealthLabel: 'Reserve + unpaid rungs to ' + c.floorToAge + ' (after ' + c.floorToAge + ': what the reserve bought + what is left), today\'s money'
  };
}

/**
 * Bridge & engine: the years to the bridge age (default: State Pension age) are bought today —
 * the first `cashYears` in cash, the rest as one index-linked rung per year — and the remainder
 * of the pot (the engine) rides in world equities untouched. After the bridge the engine pays the
 * schedule net of the State Pension by ordinary total-return draws: nothing is re-bought, there
 * is no trigger and no ratchet. It can run out — and if it does, it does so late.
 */
function bridgeTest(p, configs) {
  const c = configs.be;
  if (!c) return { affordable: false, reason: `buying the gilts to ${configs.beBridgeAge} costs £${Math.round(configs.beCost).toLocaleString()} — £${Math.round(configs.beCost - availablePot(p)).toLocaleString()} more than the pot`, shortfall: configs.beCost - availablePot(p) };
  const N = p.durationYears, B = c.B;
  const yf = c.yieldForYear || (() => 0.023);
  const spAt = (y) => spIn(p, y);   // what arrives in the year's months (services/PaidYear.js)
  // Value at plan year y of the unpaid bridge: cash years at face, gilt years discounted from y.
  const bridgePvAt = (y) => { let v = 0; for (let k = y + 1; k <= B; k++) v += c.floorDraw(k) * (k <= c.cashYears ? cashCostFactor(k - y, undefined, p.chargesPct, p.returnDragPct) : Math.pow(1 + yf(k - y), -(k - y))); return v; };
  const h = runFlexWindows(c);
  const mc = runFlexMonteCarlo(c, p.mcRuns || 400);
  const run = (w) => {
    // Plan years 1..B (indices 0..B-1) are the bridge; from index B the engine pays the schedule.
    const wealth = [], income = [];
    let eng = w.sleeveByYear[B] ?? 0, failAge = null;
    for (let y = 0; y <= N; y++) {
      if (y < B) {
        wealth.push((w.sleeveByYear[y] ?? 0) + bridgePvAt(y));
        income.push(c.floorDraw(y + 1) + spAt(y) + otherIn(p, y));
        continue;
      }
      if (y > B) eng *= (w.sleeveByYear[y] ?? 0) / Math.max(1e-9, w.sleeveByYear[y - 1] ?? 1e-9);
      const need = c.floorDraw(y + 1);            // this year's schedule net of the State Pension
      if (eng >= need) { eng -= need; income.push(c.amountAt(y + 1) + otherIn(p, y)); }
      else { if (failAge == null) failAge = p.startAge + y; income.push(Math.max(0, eng) + spAt(y) + otherIn(p, y)); eng = 0; }
      wealth.push(Math.max(0, eng));
    }
    return { engineAtB: w.sleeveByYear[B] ?? 0, failed: failAge != null, failAge, wealth, income, worst: lowestYear(income, partYearsAtFront(p)) };
  };
  const hE = h.windows.map(run), mcE = mc.windows.map(run);
  const pctFail = (arr) => 100 * arr.filter((e) => e.failed).length / arr.length;
  const at = (arr) => { const v = arr.map((e) => e.engineAtB); return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) }; };
  const engineCone = Array.from({ length: B + 1 }, (_, y) => { const v = mc.windows.map((w) => w.sleeveByYear[y] ?? 0); return { p10: pct(v, 0.1), p50: pct(v, 0.5), p90: pct(v, 0.9) }; });
  const terms = mcE.map((e) => e.wealth[N]);
  const fails = mcE.filter((e) => e.failed).map((e) => e.failAge);
  return {
    affordable: true,
    ruin: { hist: pctFail(hE), mc: pctFail(mcE) },
    worst12: { min: Math.min(...hE.map((e) => e.worst)), median: pct(hE.map((e) => e.worst), 0.5) },
    guaranteedToAge: `${c.bridgeAge} by contract; then the engine`,   // the State Pension is named after it, when there is one
    terminal: { p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90), histMedian: pct(hE.map((e) => e.wealth[N]), 0.5) },
    cones: { wealth: coneOf(mcE.map((e) => e.wealth), N), income: coneOf(mcE.map((e) => e.income), N) },
    samples: { wealth: sampleOf(mcE.map((e) => e.wealth), N), income: sampleOf(mcE.map((e) => e.income), N) },
    failAges: fails,
    survivedMc: mcE.map((e) => !e.failed),
    futuresMc: futuresOf(mcE.map((e) => e.wealth), mcE.map((e) => !e.failed), terms),
    signature: {
      bridgeAge: c.bridgeAge, B, cashYears: c.cashYears, bridgeCost: configs.beCost, engineE0: c.E0, shareOfPot: configs.beCost / availablePot(p),
      engineAtB: at(mcE), engineAtBHist: at(hE), engineCone, restCostFull: c.restCostFull, pot: availablePot(p),
      amountsByAge: Array.from({ length: N }, (_, k) => ({ age: p.startAge + k, gross: c.amountAt(k + 1), sp: spAt(k), bridge: k < B })),
      failAgeP10: fails.length ? pct(fails, 0.1) : null, failAgeMedian: fails.length ? pct(fails, 0.5) : null,
      rule: `Nothing to decide until ${c.bridgeAge}: the cash years pay first, then each rung matures before the April it funds. From ${c.bridgeAge} the State Pension arrives and the engine pays the rest by a standing monthly withdrawal — no re-buying, no trigger.`
    },
    n: { hist: h.stats.n, mc: mc.windows.length },
    wealthLabel: 'Engine + unpaid gilts to ' + c.bridgeAge + ' (after: the engine), today\'s money'
  };
}

/** Buckets in order: the Pots & Valves engine with ordered sourcing and no rebalancing (see WithdrawalSourcing.planSourcingOrdered). */
function bucketsTest(p, configs) {
  const q = pnvFamilyPlan('buckets-in-order', p);
  const band = q.pnvCfg.bucketBand;
  const r = pnvTest(q, configs);
  const draw = Math.max(1, p.targetAnnual - (p.spAnnual || 0) * 0);
  r.signature = { ...r.signature, ordered: true, band, eqPath: q.pnvCfg.equityStart || 0, cashYears: (q.pnvCfg.cashStart || 0) / draw,
    failAgeP10: r.failAges.length ? pct(r.failAges, 0.1) : null,
    order: ['cash', 'bonds', 'diversifiers', 'equities (last)'] };
  r.wealthLabel = 'All pots (SIPP + ISA), today\'s money — buckets in order';
  return r;
}

/**
 * What fullGiltTest hands buildGiltLadder for a plan, priced at no yield yet (7.15.0): the yield is the plan's
 * (p.ladderYield, services/LadderYield.js). `firstPaidTaxYear` is the first tax year a rung bought today can pay (a plan
 * already running; PlanFromToday.ladderAsSeenFromToday works it out from today when not given). Also read by the one step
 * that gives a saved ladder plan the yield that keeps its cost (services/LadderYieldFromPrices.js).
 */
export function ladderInputsOf(p, { firstPaidTaxYear = null } = {}) {
  const N = p.durationYears;
  const sched = Array.isArray(p.targetSchedule) && p.targetSchedule.length ? p.targetSchedule : null;
  const amountAtAge = (age) => { const k = age - p.startAge; return sched ? (sched[Math.min(k, sched.length - 1)] ?? p.targetAnnual) : p.targetAnnual; };
  const now = p.now || new Date();   // injected clock (planFromSettings { now }) or today
  const todayIso = p.todayIso || now.toISOString().slice(0, 10);   // the pricing date: each rung's years away are counted from it
  // A plan whose year 0 is behind it (p.yearOffset, the plan as seen from today — 6.50.0): the ladder is bought from the
  // tax year the run starts in (the current one), so no year already lived is bought again; its first rung stays where
  // the plan's year 0 and cash years put it, the years from today to it paid from cash, and no rung that would have ended
  // by today (PlanFromToday.ladderAsSeenFromToday). Its rungs' lives are measured from the day it is priced
  // (`pricedAt`), not from the April before its first year. A plan in its year 0 or before: exactly as always.
  const running = p.yearOffset > 0;
  const cashYears = p.params?.cashYears ?? 2;
  const fromToday = running ? ladderAsSeenFromToday({ planFirstTaxYear: p.firstTaxYear, runFirstTaxYear: p.runFirstTaxYear, cashYears, todayIso, firstPaidTaxYear }) : null;
  const firstTaxYear = fromToday ? fromToday.firstTaxYear : (p.firstTaxYear || taxYearStartOf(now));   // no year: this tax year (7.4.0; it was the calendar year after today)
  // The ladder's cash years are its only cash (7.4.2): plan years from year 0, paid from the money-market fund. The extra
  // cash an older plan may still carry in its params is inert: no plan has months before its year 0.
  return {
    todayIso,
    pot: availablePot(p), startAge: p.startAge, durationYears: N, amountAtAge,
    spAnnual: p.spAnnual, spStartAge: p.startAge + (p.spStartYear ?? 99), spFirstYearRatio: p.spFirstYearRatioTaxYear ?? p.spFirstYearRatio ?? 1,
    firstTaxYear,
    cashYears: fromToday ? fromToday.cashYears : cashYears,
    ...(p.year0Months > 0 && p.year0Months < 12 ? { firstYearMonths: p.year0Months } : {}),   // the run's first year for the months it has (services/PaidYear.js)
    chargesPct: p.chargesPct,   // the cash years sit in a money-market fund: charged (6.19.0); the gilts are not
    ...(p.returnDragPct > 0 ? { returnDragPct: p.returnDragPct } : {}),   // "lower returns" (7.9.0): on the cash years too
    ...(fromToday ? { lifeFromPricing: true } : {})
  };
}

function fullGiltTest(p, configs, { spareRuns = true } = {}) {
  const N = p.durationYears;
  const sched = Array.isArray(p.targetSchedule) && p.targetSchedule.length ? p.targetSchedule : null;
  const amountAtAge = (age) => { const k = age - p.startAge; return sched ? (sched[Math.min(k, sched.length - 1)] ?? p.targetAnnual) : p.targetAnnual; };
  const inputs = ladderInputsOf(p);
  const firstTaxYear = inputs.firstTaxYear;
  // every rung priced from the plan's one yield (7.15.0: no gilt list, no prices)
  const plan = buildGiltLadder({ ...inputs, ...(isYield(p.ladderYield) ? { realYield: p.ladderYield } : {}) });
  if (!plan.affordable) return { affordable: false, reason: plan.reason, plan };
  // Deterministic: income = the schedule; wealth = unpaid rungs at their accreted value (+ cash, + spare) — no market
  // exposure. Held at cost until 6.34.0, which understated what a ladder holds mid-plan (the survivor's estate, the cone).
  const income = [];
  const wealth = ladderWealthByYear(plan, N);
  for (let y = 0; y <= N; y++) {
    // what the ladder pays in the year's months, State Pension included (its year rows: a part year 0 holds its months)
    const age = p.startAge + y; income.push((y < N && plan.years[y] ? plan.years[y].gross : amountAtAge(Math.min(age, p.startAge + N - 1))) + otherIn(p, y));
  }
  const flat = (arr) => ({ years: arr.map((_, i) => i), p10: arr, p25: arr, p50: arr, p75: arr, p90: arr });
  const minInc = lowestYear(income, partYearsAtFront(p), N);   // a part year 0 is never the worst 12 months
  // The spare in the growth part (strategyParams.spareGrowth, 6.35.0): the income stays bought by contract; what is
  // left rides the market, on the test's own histories and futures (GiltRotation spareGrowthRuns).
  const grow = spareRuns && !!(p.params && p.params.spareGrowth) && plan.spare > 0;
  const runs = grow ? spareGrowthRuns(N, plan.spare, monthlyCostFactor(p), p.mcRuns || 400, p.shock, 12 - monthsOf(p, 0)) : null;   // a part year 0: no growth before it pays
  const withSpare = (sp) => wealth.map((w, y) => w - plan.spare + sp[y]);
  const mcW = grow ? runs.mc.map(withSpare) : null;
  const ends = grow ? mcW.map((w) => w[N]).sort((a, b) => a - b) : null;
  const histEnds = grow ? runs.hist.map((sp) => withSpare(sp)[N]).sort((a, b) => a - b) : null;
  const q = (arr, pr) => arr[Math.min(arr.length - 1, Math.floor(arr.length * pr))] ?? 0;
  if (grow) return {
    affordable: true, plan,
    ruin: { hist: 0, mc: 0 },
    worst12: { min: minInc, median: minInc },
    guaranteedToAge: planToAgeOf(p.startAge, N) + ' by contract (every year bought today)',
    futuresMc: futuresOf(mcW, mcW.map(() => true), mcW.map((w) => w[N])),
    terminal: { p10: q(ends, 0.1), p50: q(ends, 0.5), p90: q(ends, 0.9), histMedian: q(histEnds, 0.5) },
    cones: { wealth: coneOf(mcW, N), income: flat(income) },
    samples: { wealth: sampleOf(mcW, N) },
    survivedMc: mcW.map(() => true),
    failAges: [],
    signature: { cash: plan.cash, giltsCost: plan.giltsCost, total: plan.total, spare: plan.spare, orders: plan.orders.length, doubleDrops: plan.orders.filter((o) => o.taxYears.length > 1).length, firstTaxYear, cashYears: plan.cashYears.length, spareGrowth: true },
    n: { hist: runs.hist.length, mc: mcW.length },
    wealthLabel: "Unpaid rungs (each rising from its cost to what it pays, yields unchanged) + cash + the money left over in shares, today's money"
  };
  return {
    affordable: true, plan,
    ruin: { hist: 0, mc: 0 },
    worst12: { min: minInc, median: minInc },
    guaranteedToAge: planToAgeOf(p.startAge, N) + ' by contract (every year bought today)',
    futuresMc: { terminal: [plan.spare], failYear: [null] },
    terminal: { p10: plan.spare, p50: plan.spare, p90: plan.spare, histMedian: plan.spare },
    cones: { wealth: flat(wealth), income: flat(income) },
    failAges: [],
    signature: { cash: plan.cash, giltsCost: plan.giltsCost, total: plan.total, spare: plan.spare, orders: plan.orders.length, doubleDrops: plan.orders.filter((o) => o.taxYears.length > 1).length, firstTaxYear, cashYears: plan.cashYears.length },
    n: { hist: 1, mc: 1 },
    wealthLabel: "Unpaid rungs (each rising from its cost to what it pays, yields unchanged) + cash, today's money (no market exposure)"
  };
}

// Gilt ladder + rotation: the full ladder, plus the ONE pre-agreed escape — on the first month
// equities close >=trigger below their running all-time high, the rungs funding ages above
// cutAge are sold (accreted value) and become an equity sleeve that pays those years instead.
// Never triggers => identical to the full ladder. See src/strategies/GiltRotation.js.
/**
 * The age the rotation keeps its rungs to (its cut age), as its test sets it: the plan's own (`rotateCutAge`, else 75), at least
 * a year after the start and at most two before the end. The one rule, read by the test and by Moving (known list, item B).
 */
export function rotationCutAgeOf(p) {
  return Math.max(p.startAge + 1, Math.min(p.params?.rotateCutAge || 75, p.startAge + p.durationYears - 2));
}

/** The rotation's own set-up — the ladder, the cut age, the trigger — as its test builds it (shared with NamedStarts). */
function rotationSetup(p, configs) {
  // The ladder only: the rotation grows the money left over in its own paths, so the full ladder's runs of it are not needed.
  const base = fullGiltTest(p, configs, { spareRuns: false });
  if (!base.affordable) return { base, ctx: null };
  const cutAge = rotationCutAgeOf(p);
  const trigger = (p.params?.rotateTrigger > 0 ? p.params.rotateTrigger : 30) / 100;
  return { base, cutAge, trigger, ctx: rotationPathsCtx(base.plan, p, { cutAge, trigger }) };
}

/**
 * One real start replayed through the rotation, exactly as its test counts that window (runRotationWindows walks every
 * month from January 1871; this is one of them). Null when the ladder cannot be bought. Sweep 18 Oct 2026: History and
 * Scenarios said "no start-year replay" for the rotation strategy.
 */
export function rotationReplay(p, startYear, configs = deriveCompareConfigs(p)) {
  const { ctx } = rotationSetup(p, configs);
  if (!ctx) return null;
  const off = (startYear - 1871) * 12;
  const hist = getRtr();
  if (off < 0 || off + (ctx.N + 1) * 12 >= hist.length) return { tooShort: true };
  const w = runRotationPath(hist, off, ctx);
  const N = ctx.N;
  return { failAge: w.failAge, triggeredYear: w.triggeredYear, terminal: w.wealth[N], worst12: lowestYear(w.income, partYearsAtFront(p), N), startAge: ctx.startAge, rotates: ctx.split.soldOrders.length > 0 };
}

function rotationTest(p, configs) {
  const { base, cutAge, trigger, ctx } = rotationSetup(p, configs);
  if (!ctx) return { ...base, strategyIdHint: 'gilt-rotation' };
  if (!ctx.split.soldOrders.length) return fullGiltTest(p, configs);   // nothing above the cut: it IS the full ladder
  return rotationResultOf(p, base.plan, cutAge, trigger, ctx);
}

/** The rotation's result from its context: its walks over every real start and every future, read as every reader reads them. */
function rotationResultOf(p, plan, cutAge, trigger, ctx) {
  const N = p.durationYears;
  const hist = runRotationWindows(ctx);
  const mc = runRotationMonteCarlo(ctx, p.mcRuns || 400);
  const ruinOf = (rs) => 100 * rs.filter((r) => r.failAge != null).length / Math.max(1, rs.length);
  const failAges = mc.filter((r) => r.failAge != null).map((r) => r.failAge);
  const wealthList = mc.map((r) => r.wealth), incomeList = mc.map((r) => r.income);
  const terminals = mc.map((r) => r.wealth[N]).sort((a, b) => a - b);
  const q = (arr, pr) => arr[Math.floor(arr.length * pr)] ?? 0;
  const histTerm = hist.map((r) => r.wealth[N]).sort((a, b) => a - b);
  const worstInc = mc.map((r) => lowestYear(r.income, partYearsAtFront(p), N)).sort((a, b) => a - b);
  const owed = mc[0] ? mc[0].owed : 0;
  const coverage = 100 * (1 - (mc.reduce((s2, r) => s2 + r.paidShort, 0) / Math.max(1, mc.length * Math.max(1, owed))) * (owed / Math.max(1, mc[0] ? mc[0].income.slice(0, N).reduce((a, b) => a + b, 0) : 1)));   // the plan's N years (point N repeats the last)
  const triggeredShare = mc.filter((r) => r.triggeredYear != null).length / Math.max(1, mc.length);
  return {
    ...(ctx.held ? { _shorts: mc.map((r) => r.short) } : {}),   // as held: what each year left unpaid, per future (heldLadderTest reads it, then drops it)
    affordable: true, plan,
    ruin: { hist: ruinOf(hist), mc: ruinOf(mc) },
    ruinLabel: 'chance the rotated years (after ' + cutAge + ') are cut' + (ctx.spare > 0 ? ' once the money left over' + (ctx.spareGrowth ? ' in shares' : '') + ' is spent' : '') + ' — the floor to ' + cutAge + ' and the State Pension never fail',
    worst12: { min: q(worstInc, 0.0), median: q(worstInc, 0.5) },
    guaranteedToAge: cutAge + ' by contract whatever happens; above that, contract until the trigger fires (' + pctText(triggeredShare * 100) + ' of futures rotate)',
    terminal: { p10: q(terminals, 0.1), p50: q(terminals, 0.5), p90: q(terminals, 0.9), histMedian: q(histTerm, 0.5) },
    cones: { wealth: coneOf(wealthList, N), income: coneOf(incomeList, N) },
    samples: { wealth: sampleOf(wealthList, N), income: sampleOf(incomeList, N) },
    survivedMc: mc.map((r) => r.failAge == null),
    // The year each future was first cut, from the path itself: what is left need never reach nothing (the money left
    // over, the kept rungs), so reading it from wealth said "never cut" and the couples check counted every cut future as
    // covered (until 6.36.0). What the cut years left unpaid goes with it (6.37.0).
    futuresMc: { ...futuresOf(wealthList, mc.map((r) => r.failAge == null), mc.map((r) => r.wealth[N]), mc.map((r) => (r.failAge == null ? null : r.failAge - p.startAge)), mc.map((r) => r.paidShort)), ...shortReportOf(mc, ctx.needAt, N), ...laterReportOf(mc, p.startAge), ...lessReportOf(mc) },
    coverage: Math.max(0, Math.min(100, coverage)),
    failAges,
    signature: { rotateTrigger: trigger * 100, rotateCutAge: cutAge, spareGrowth: !!ctx.spareGrowth, blockValueToday: ctx.split.blockCostToday, blockIncome: ctx.split.soldIncomeTotal, soldRungs: ctx.split.soldOrders.length, giltsCost: plan.giltsCost, total: plan.total, cash: plan.cash, spare: plan.spare, firstTaxYear: plan.firstTaxYear, triggeredShare },
    n: { hist: hist.length, mc: mc.length },
    wealthLabel: 'Unpaid rungs + the rotation block (accreted, then the equity sleeve once the trigger fires)' + (ctx.spareGrowth ? ' + the money left over in shares' : '') + ', today\'s money'
  };
}

/**
 * (7.32.0) One real start replayed AS HELD (History and Scenarios on a plan tested on what is held): the walk the held test
 * counted that window with (heldLadderTest's context, runRotationWindows's walk at that start). Null when there is nothing held.
 */
export function heldReplay(strategyId, p, startYear) {
  if (!p || !p.held || !AS_HELD_LADDER_WAYS.includes(strategyId)) return null;
  const base = fullGiltTest(p, {}, { spareRuns: false });
  if (!base.plan) return null;
  const H = normaliseHeld(p.held);
  if (!H) return null;
  const rotate = strategyId === 'gilt-rotation' || !!H.sale;
  const cutAge = rotationCutAgeOf(p);
  const trigger = (p.params?.rotateTrigger > 0 ? p.params.rotateTrigger : 30) / 100;
  // an amount kept rides with what is held (`held.pensionDraw`), as stressTestStrategy and heldYearsWalk read it: a replay
  // of the same plan takes the same amount
  const { ctx } = heldLadderCtx(base.plan, p, H, { rotate, cutAge, trigger, pensionDraw: normalisePensionDraw(p.pensionDraw || (p.held && p.held.pensionDraw) || null) });
  const off = (startYear - 1871) * 12;
  const hist = getRtr();
  if (off < 0 || off + (ctx.N + 1) * 12 >= hist.length) return { tooShort: true };
  const w = runRotationPath(hist, off, ctx, heldOwnPaths(ctx, hist, off, HIST_KEY + off));
  const N = ctx.N;
  return { failAge: w.failAge, triggeredYear: rotate ? w.triggeredYear : null, terminal: w.wealth[N], worst12: lowestYear(w.income, partYearsAtFront(p), N), startAge: ctx.startAge };
}

/**
 * (holdings as held) One walk AS HELD with prices that only keep pace with inflation (every month's real return nil): the
 * context the held test counts with (heldLadderCtx), the one walker (runRotationPath), and its per-year report of what each
 * year drew from each kind (`trace`). No figure of the test is read from it or changed by it: it is the table of what pays each
 * year, as held (src/reading/heldYears.js). Null when there is nothing held.
 *   → { years: [{ y, Y, age, months, need, contract, surplus, start, drawn, paid, short }], end, outside0, N, firstTaxYear }
 */
export function heldYearsWalk(strategyId, p) {
  if (!p || !p.held || !AS_HELD_LADDER_WAYS.includes(strategyId)) return null;
  const base = fullGiltTest(p, {}, { spareRuns: false });
  if (!base.plan) return null;
  const H = normaliseHeld(p.held);
  if (!H) return null;
  const rotate = strategyId === 'gilt-rotation' || !!H.sale;
  // a kept take rides with what is held (`held.pensionDraw`, as stressTestStrategy reads it): the table's years are the years the
  // test counts, what is taken for the years it covers and the plan's amounts after
  const { ctx } = heldLadderCtx(base.plan, p, H, { rotate, cutAge: rotationCutAgeOf(p), trigger: (p.params?.rotateTrigger > 0 ? p.params.rotateTrigger : 30) / 100, pensionDraw: normalisePensionDraw(p.pensionDraw || (p.held && p.held.pensionDraw) || null) });
  const months = (ctx.N + 1) * 12 + 2;
  const flat = new Array(months + 1).fill(1);
  const own = ctx.held.own.map(() => flat);
  const trace = [];
  runRotationPath(flat, 0, ctx, own.length ? own : null, trace);
  const plan = base.plan;
  const years = trace.map((t) => { const yr = plan.years[Math.min(t.y, plan.years.length - 1)] || {}; return { ...t, Y: yr.Y, age: yr.age, months: yr.months || 12 }; });
  return { years, end: trace.end || null, outside0: ctx.held.outside0, start: { ...ctx.held.pots, own: ctx.held.pots.own.reduce((a, v) => a + v, 0) }, N: ctx.N, firstTaxYear: plan.firstTaxYear };
}

/**
 * Per future, the first run year a pension draw said in pounds (P5) could not be paid in full, within the years it covers:
 * { years: how many run years it covers, futures: how many futures fell short in them, firstYear: per future, or null }.
 * `shorts` are per-future lists of what each year left unpaid (the ladder ways' walker) or, for Pots & Valves and Buckets,
 * `failYears` (the year the money ran out: the draw is never cut, so a year it cannot pay is the year it runs out).
 */
function drawShortOf(D, { shorts = null, failYears = null } = {}) {
  if (!(D > 0)) return null;
  const firstYear = shorts ? shorts.map((sh) => { const y = (sh || []).findIndex((v, k) => k < D && v > 1); return y >= 0 ? y : null; })
    : (failYears || []).map((fy) => (fy != null && fy < D ? fy : null));
  return { years: D, futures: firstYear.filter((y) => y != null).length, firstYear };
}

/**
 * A LADDER WAY AS HELD (the full ladder, the ladder + rotation; strategies/AsHeld.js). The way's ladder is built and priced as
 * the way builds it (fullGiltTest's plan, bought or not); the ladder years the person holds pay by contract, and the money
 * outside the ladder pays the rest month by month in the order given — the rotation's own walker (GiltRotation.js
 * runRotationPath), with the rotation's rule on the years held (the ladder + rotation, or a sale given as a try) or a trigger
 * that never fires (the full ladder). `held` absent (a pension draw alone): the way as prescribed (prescribedHeldOf). The
 * result has the way's own shape, so every reader reads it unchanged, plus `asHeld`, `assumes` (keys: services/AsHeldInput.js
 * ASSUMES) and, with a pension draw, `drawShort`. Held exactly as prescribed, it is the way's own result, figure for figure.
 */
function heldLadderTest(strategyId, p, configs) {
  const base = fullGiltTest(p, configs, { spareRuns: false });
  if (!base.plan) return base;
  const plan = base.plan;
  const H = normaliseHeld(p.held) || normaliseHeld(prescribedHeldOf(plan, p));
  const pd = normalisePensionDraw(p.pensionDraw);
  const D = drawYearsOf(pd, p.runFirstTaxYear || p.firstTaxYear);
  const rotate = strategyId === 'gilt-rotation' || !!H.sale;
  const cutAge = rotationCutAgeOf(p);
  const trigger = (p.params?.rotateTrigger > 0 ? p.params.rotateTrigger : 30) / 100;
  const { ctx, assumes: assumed, deterministic } = heldLadderCtx(plan, p, H, { rotate, cutAge, trigger, pensionDraw: pd });
  // (a year its own money cannot pay, paid from the ladder years held for later: GiltRotation.js) listed where some future did it
  const assumesOf = (r) => {
    const f = (r && r.futuresMc) || {};
    // (a try: taking less in a short year, GiltRotation.js) listed where some future used it
    return f.laterUsed > 0 || f.lessUsed > 0 ? [...assumed, ...(f.laterUsed > 0 ? ['laterYearsPay'] : []), ...(f.lessUsed > 0 ? ['lessWhenShort'] : [])] : assumed;
  };
  const held = { ladderYears: H.ladder.length, ladderPays: H.ladder.reduce((a, r) => a + r.pays, 0), outside: ctx.held.outside0,
    byKind: { cash: ctx.held.pots.cash, bonds: ctx.held.pots.bonds, shares: ctx.held.pots.shares, own: ctx.held.pots.own.reduce((a, v) => a + v, 0) }, order: H.order, ...(H.sale ? { sale: H.sale } : {}),
    // (7.30.0) the tax years a sale on a fall sells, as the walker splits them (no arithmetic: what the page says the sale does)
    ...(rotate && H.sale ? { soldTaxYears: ctx.split.soldYears.map((y) => y.Y).sort((a, b) => a - b) } : {}),
    // (a try) the share less a short year may take (ASSUMES.lessWhenShort says it with this share)
    ...(H.lessWhenShort > 0 ? { lessWhenShort: H.lessWhenShort } : {}) };
  if (rotate && ctx.split.soldOrders.length) {
    const r = rotationResultOf(p, plan, ctx.cutAge, ctx.trigger, ctx);
    const ds = drawShortOf(D, { shorts: r._shorts });
    delete r._shorts;
    return { ...r, asHeld: true, assumes: assumesOf(r), held,
      ruinLabel: 'chance a year is not paid in full: the ladder years held pay by contract (until sold on a fall), the rest from the money outside the ladder',
      ...(ds ? { drawShort: ds } : {}) };
  }
  const r = fullLadderHeldResult(p, plan, ctx, deterministic, pd, D);
  return { ...r, asHeld: true, assumes: assumesOf(r), held };
}

/** The full ladder as held: its own result's shape (one walk when nothing moves with a market, else every start and future). */
function fullLadderHeldResult(p, plan, ctx, deterministic, pd, D) {
  const N = p.durationYears;
  const sched = Array.isArray(p.targetSchedule) && p.targetSchedule.length ? p.targetSchedule : null;
  const amountAtAge = (age) => { const k = age - p.startAge; return sched ? (sched[Math.min(k, sched.length - 1)] ?? p.targetAnnual) : p.targetAnnual; };
  // the way's own income (fullGiltTest), less what each year left unpaid; with a pension draw, what the walk paid
  const wayIncome = Array.from({ length: N + 1 }, (_, y) => (y < N && plan.years[y] ? plan.years[y].gross : amountAtAge(Math.min(p.startAge + y, p.startAge + N - 1))) + otherIn(p, y));
  // (a try: taking less in a short year) what a lower aim left unpaid beyond what is counted short (`lowered`, GiltRotation.js)
  const incomeOf = (r) => (pd ? r.income : wayIncome.map((v, y) => v - r.short[Math.min(y, N - 1)] - (r.lowered ? r.lowered[Math.min(y, N - 1)] : 0)));
  const planned = Array.from({ length: N }, (_, y) => ctx.needAt(y) + ctx.spAtY(y) + ctx.otherAtY(y)).reduce((a, b) => a + b, 0);
  const flat = (arr) => ({ years: arr.map((_, i) => i), p10: arr, p25: arr, p50: arr, p75: arr, p90: arr });
  const q = (arr, pr) => arr[Math.min(arr.length - 1, Math.floor(arr.length * pr))] ?? 0;
  const signature = { cash: plan.cash, giltsCost: plan.giltsCost, total: plan.total, spare: plan.spare, orders: plan.orders.length, doubleDrops: plan.orders.filter((o) => o.taxYears.length > 1).length, firstTaxYear: plan.firstTaxYear, cashYears: plan.cashYears.length };
  const guaranteedToAge = 'the ladder years held by contract; the rest from the money outside the ladder';
  const wealthLabel = "Unpaid ladder years held (each rising from its cost to what it pays, yields unchanged) + the money outside the ladder, today's money";
  if (deterministic) {
    const hist0 = getRtr();
    const w = runRotationPath(hist0, 0, ctx, heldOwnPaths(ctx, hist0, 0, 0));
    // the money outside the ladder untouched at a year's start, and nothing taken early from later years: the ladder's own figure
    // for that year, to the penny
    const wealth = w.wealth.map((v, y) => (w.outside[y] === ctx.held.outside0 && !(w.advAt[y] > 0) ? ctx.keptWealthByYear[y] + ctx.blockWealthByYear[y] : v));
    const income = incomeOf(w);
    const failed = w.failAge != null;
    const minInc = lowestYear(income, partYearsAtFront(p), N);
    const ds = drawShortOf(D, { shorts: [w.short] });
    return {
      affordable: true, plan,
      ruin: { hist: failed ? 100 : 0, mc: failed ? 100 : 0 },
      worst12: { min: minInc, median: minInc },
      guaranteedToAge,
      futuresMc: { ...futuresOf([wealth], [!failed], [wealth[N]], [failed ? w.failAge - p.startAge : null], failed ? [w.paidShort] : null), ...shortReportOf([w], ctx.needAt, N), ...laterReportOf([w], p.startAge), ...lessReportOf([w]) },
      terminal: { p10: wealth[N], p50: wealth[N], p90: wealth[N], histMedian: wealth[N] },
      cones: { wealth: flat(wealth), income: flat(income) },
      failAges: failed ? [w.failAge] : [],
      ...(failed ? { survivedMc: [false], coverage: Math.max(0, Math.min(100, 100 * (1 - w.paidShort / Math.max(1, planned)))) } : {}),
      ...(ds ? { drawShort: ds } : {}),
      signature, n: { hist: 1, mc: 1 }, wealthLabel
    };
  }
  const hist = runRotationWindows(ctx), mc = runRotationMonteCarlo(ctx, p.mcRuns || 400);
  const ruinOf = (rs) => 100 * rs.filter((r) => r.failAge != null).length / Math.max(1, rs.length);
  const mcW = mc.map((r) => r.wealth), incs = mc.map(incomeOf);
  const ends = mcW.map((w) => w[N]).sort((a, b) => a - b), histEnds = hist.map((r) => r.wealth[N]).sort((a, b) => a - b);
  const failedAny = mc.some((r) => r.failAge != null);
  const varies = incs.some((inc) => inc.some((v, y) => v !== incs[0][y]));
  const worst = incs.map((inc) => lowestYear(inc, partYearsAtFront(p), N)).sort((a, b) => a - b);
  const ds = drawShortOf(D, { shorts: mc.map((r) => r.short) });
  return {
    affordable: true, plan,
    ruin: { hist: ruinOf(hist), mc: ruinOf(mc) },
    worst12: { min: q(worst, 0), median: q(worst, 0.5) },
    guaranteedToAge,
    futuresMc: { ...futuresOf(mcW, mc.map((r) => r.failAge == null), mcW.map((w) => w[N]), failedAny ? mc.map((r) => (r.failAge == null ? null : r.failAge - p.startAge)) : null, failedAny ? mc.map((r) => r.paidShort) : null), ...shortReportOf(mc, ctx.needAt, N), ...laterReportOf(mc, p.startAge), ...lessReportOf(mc) },
    terminal: { p10: q(ends, 0.1), p50: q(ends, 0.5), p90: q(ends, 0.9), histMedian: q(histEnds, 0.5) },
    cones: { wealth: coneOf(mcW, N), income: varies ? coneOf(incs, N) : flat(incs[0]) },
    samples: { wealth: sampleOf(mcW, N), ...(varies ? { income: sampleOf(incs, N) } : {}) },
    survivedMc: mc.map((r) => r.failAge == null),
    failAges: mc.filter((r) => r.failAge != null).map((r) => r.failAge),
    ...(failedAny ? { coverage: Math.max(0, Math.min(100, 100 * (1 - mc.reduce((a, r) => a + r.paidShort, 0) / Math.max(1, mc.length * planned)))) } : {}),
    ...(ds ? { drawShort: ds } : {}),
    signature, n: { hist: hist.length, mc: mc.length }, wealthLabel
  };
}

/**
 * The pot a given strategy needs at retirement for the plan to pass, today's money — the
 * accumulation "am I on course?" yardstick. Contract strategies (Full IL gilt, floor the schedule)
 * pass when affordable; market strategies when Monte-Carlo ruin ≤ (1 − successTarget). Bisects the
 * SIPP pot with the plan's ISA left as configured. Fewer runs than the compare (speed).
 *
 * 7.8.0: the third argument may instead be { level, life, planW } (answers/plan/lastsRun.js onCourseOptsOf): a pot passes
 * when the chance the money lasts as long as you do passes the level (rules.js passes on the weighted failures,
 * OneAnswer.weightedFailsOf), run on `planW` — the plan followed on to the weighting age, scaled to the pot as the plan is.
 * Where there is no weighted figure (life.reason, or no planW: a way of drawing whose purchases follow the plan's length),
 * it passes on the count to the plan's own age at floor(t·n/20), and the result says so (`weighted: false`).
 */
export function requiredPotForStrategy(strategyId, p, successTarget = ON_COURSE_SHARE, opts = {}) {
  const how = successTarget && typeof successTarget === 'object' ? successTarget : null;
  if (how) opts = how;
  const runs = opts.mcRuns || 200, stride = opts.stride || 6;
  const level = how ? levelOf(how.level) : null;
  const weighted = !!(how && how.planW && how.life && !how.life.reason);
  const base = weighted ? how.planW : p;
  // each pot tried once, whatever level asks (the range below reads the same runs): { ok: affordable, sumW, n, fails, kept }
  const seen = new Map();
  const runAt = (pot) => {
    if (seen.has(pot)) return seen.get(pot);
    // (one pot at the stop is what is searched for: a plan still saving's own lives are not read here)
    const q = { ...base, pot, mcRuns: runs, stride: weighted ? base.stride : stride, stopLives: null };
    if (q.pnvCfg) { const scale = pot / Math.max(1, base.pot); q.pnvCfg = { ...q.pnvCfg, equityStart: (base.pnvCfg.equityStart || 0) * scale, bondStart: (base.pnvCfg.bondStart || 0) * scale, cashStart: (base.pnvCfg.cashStart || 0) * scale, diversifierStart: (base.pnvCfg.diversifierStart || 0) * scale, equityMin: (base.pnvCfg.equityMin || 0) * scale, bondMin: (base.pnvCfg.bondMin || 0) * scale, cashTarget: (base.pnvCfg.cashTarget || 0) * scale }; }
    const r = stressTestStrategy(strategyId, q);
    let out;
    if (!r.affordable) out = { ok: false };
    else {
      const lost = Array.isArray(r.survivedMc) ? r.survivedMc : [];
      const n = lost.length;
      // the count to the plan's own age (on the weighted run, the futures that first failed within the plan's own years)
      const head = weighted ? headYearsOf(r) : null;
      const failsToAge = weighted
        ? lost.reduce((c, x, i) => c + (x === false && !(head && typeof head[i] === 'number' && head[i] >= p.durationYears) ? 1 : 0), 0)
        : lost.filter((x) => x === false).length;
      const f = weighted ? weightedFailsOf(r, how.life, q.startAge, Math.max(0, q.durationYears - 1)) : null;
      out = { ok: true, ruinMc: r.ruin?.mc ?? 0, n, fails: lost.filter((x) => x === false).length, failsToAge, sumW: f ? f.sumW : null };
    }
    seen.set(pot, out);
    return out;
  };
  const passesAt = (t) => (pot) => {
    const v = runAt(pot);
    if (!v.ok) return false;
    if (!how) return v.ruinMc <= (1 - successTarget) * 100 + 1e-9;
    if (weighted) return passesLevel(v.sumW, v.n, t);
    return v.fails <= Math.floor((t * v.n) / 20);
  };
  // the least pot that passes, bisected from a bracket (lo fails or is 0, hi passes); null when even the most tried fails
  const search = (ok, lo0, hi0) => {
    let lo = lo0, hi = hi0;
    let n = 0;
    while (!ok(hi) && n++ < 8) { lo = hi; hi *= 2; }
    if (n >= 8) return null;
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
    return hi;
  };
  const t = level ? LEVEL_FAILS20[level] : null;
  const found = search(passesAt(t), 0, Math.max(50_000, p.pot || 0));
  if (found === null) return { requiredPot: Infinity, passesAt: null };
  const requiredPot = Math.ceil(found / 1000) * 1000;
  if (!how) return { requiredPot, basis: strategyId };
  // the plan's own age ("to 97" = to the 97th birthday, as both apps say it: rules.js planToAgeOf) and, at the pot found, the
  // chance said beside it: the weighted one and the count to that age (the same run)
  const at = runAt(found);
  const chance = at.ok ? { weighted: weighted ? 1 - at.sumW / (at.n * 2 ** 30) : null, fixedAge: at.n ? 1 - at.failsToAge / at.n : 1, n: at.n, sumW: at.sumW } : null;
  // `levels` (7.8.0): the other two levels' pots as well, never a lone pot — Careful's at or above it, Bold's at or below
  let levels = null;
  if (opts.levels) {
    levels = { [level]: requiredPot };
    for (const k of ['careful', 'balanced', 'bold']) {
      if (k === level) continue;
      const tk = LEVEL_FAILS20[k];
      const v = tk < t ? search(passesAt(tk), found, found) : search(passesAt(tk), 0, found);
      levels[k] = v === null ? null : Math.ceil(v / 1000) * 1000;
    }
  }
  return { requiredPot, basis: strategyId, level, weighted, planToAge: planToAgeOf(p.startAge, p.durationYears), chance, ...(levels ? { levels } : {}) };
}

/** One P&V run on the real history starting at (year, month): wealth + income by plan year, today's money. */
export function pnvDecadeSeries(p, year, month = 1) {
  const rtr = getRtr(), cpi = getCpi(); const planYears = p.durationYears; const s = (year - 1871) * 12 + (month - 1);
  if (s < 0 || s + planYears * 12 >= rtr.length) return null;
  return pnvRun(p.pnvCfg, annualNominal(rtr, cpi, s, planYears), s, planYears, p.startAge);
}

/**
 * WAYS THAT BUY THEIR INCOME, FOR A PLAN STILL SAVING (lead4-engine.md ruling 7; lead4.md D12). What the way costs at the
 * stop: the least pot that may buy (availablePot: the pension and the savings it may use) that buys it, read from its own
 * test's result and configs — the gilt ladders' total (GiltLadderPlan: affordable when the total is at most the pot), the
 * floors', Bridge & engine's and Ladder & Ratchet's base cost (compareRunner: affordable when the pot is more).
 */
const BOUGHT_COST = Object.freeze({
  'full-il-gilt': (r) => (r.plan ? r.plan.total : null),
  'gilt-rotation': (r) => (r.plan ? r.plan.total : null),
  'ladder-and-ratchet': (r, c) => c.baseLadderCost,
  'floor-and-flex': (r, c) => c.ffFloorCost,
  'floor-the-schedule': (r, c) => c.fsFloorCost,
  'floor-to-age': (r, c) => c.faFloorCost,
  'bridge-and-engine': (r, c) => c.beCost
});
/** Whether a way buys its income (the ways BOUGHT_COST prices). */
export const buysIncome = (strategyId) => Object.prototype.hasOwnProperty.call(BOUGHT_COST, strategyId);
/** The cost at the stop of a way that buys its income, from its test's result at the middle pot; null where it is not bought. */
export function boughtCostOf(strategyId, r, configs) {
  const f = BOUGHT_COST[strategyId];
  const v = f && r && r.affordable ? f(r, configs || r.configs || {}) : null;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
/**
 * Life i's pot that may buy (availablePot) from its own pension and savings at the stop: the plan's pots scaled by the
 * life's over the lives' middle, as stopLifeOf scales a Pots & Valves life.
 */
export function lifeAvailableOf(p, pension, savings) {
  const sl = p.stopLives;
  const k = sl && sl.sipp > 0 ? pension / sl.sipp : 1;
  const kIsa = sl && sl.isa > 0 ? savings / sl.isa : 1;
  return (p.pot || 0) * k + (p.isaHold ? 0 : (p.isa || 0) * kIsa);
}
/**
 * Life i on a way that buys its income: when its pot buys it, the way's own result in future i (its test at the middle pot:
 * a gilt ladder lasts in every future once bought; a sleeve's market is future i's); when it cannot, it fails in year 0
 * with nothing bought and nothing left. One rule for the plan's own test and for question B on the plan (keep/planPath.js).
 */
export function boughtLifeOf(r, i, buys) {
  const f = r.futuresMc || {};
  const at = (a) => (Array.isArray(a) && a.length ? a[Math.min(i, a.length - 1)] : undefined);
  if (!buys) return { survived: false, failYear: 0, terminal: 0, unpaid: null };
  const s = at(r.survivedMc);
  const fy = at(f.failYear);
  const t = at(f.terminal);
  const u = at(f.unpaid);
  return { survived: s !== false, failYear: fy === undefined ? null : fy, terminal: typeof t === 'number' && Number.isFinite(t) ? t : 0, unpaid: typeof u === 'number' ? u : null };
}
/** The test of a plan still saving on a way that buys its income, read over its lives (in place): see boughtLifeOf. */
function boughtOnLives(strategyId, r, p, configs) {
  const cost = boughtCostOf(strategyId, r, configs);
  if (cost === null) return;
  const runs = p.mcRuns || 400;
  const lives = stopPotsByLife(p.stopLives.core, runs);
  const f = r.futuresMc || {};
  const out = Array.from({ length: runs }, (_, i) => boughtLifeOf(r, i, lifeAvailableOf(p, lives.pension[i], lives.savings[i]) >= cost));
  const buys = out.map((x, i) => lifeAvailableOf(p, lives.pension[i], lives.savings[i]) >= cost);
  const cannotBuy = buys.filter((b) => !b).length;
  const terms = out.map((x) => x.terminal);
  r.survivedMc = out.map((x) => x.survived);
  r.futuresMc = { ...f, failYear: out.map((x) => (x.survived ? null : x.failYear)), terminal: terms,
    ...(Array.isArray(f.unpaid) ? { unpaid: out.map((x) => (x.survived ? null : x.unpaid)) } : {}),
    // (7.35.0) the report of how short each future was (shortReportOf) is the way's own walk in future i: a life that cannot
    // buy the way never walked it, so its report is none (until now it kept future i's, so a count of the futures short by
    // some pound took in lives already counted as short from the start). A report only: no figure above moves.
    ...(Array.isArray(f.shortBy) ? { shortBy: f.shortBy.map((x, i) => (buys[i] ? x : null)) } : {}) };
  delete r.futuresMc.cutReal;
  r.ruin = { ...(r.ruin || {}), mc: 100 * out.filter((x) => !x.survived).length / runs };
  r.n = { ...(r.n || {}), mc: runs };
  r.terminal = { ...(r.terminal || {}), p10: pct(terms, 0.10), p50: pct(terms, 0.5), p90: pct(terms, 0.90) };
  // the lives whose pot at the stop cannot buy it: said beside the way's own figures
  r.lives = { cost, cannotBuy, n: runs };
  if (cannotBuy > 0) r.failAges = [...(r.failAges || []), ...Array(cannotBuy).fill(p.startAge)];
  // (7.26.2) the years funded, on the same count as the chance: a life whose pots cannot buy the way funds none of its
  // years, and the lives that buy it fund theirs as the test found. Until now the figure was the middle pot's alone, so a
  // page could say nearly every year is paid in full beside a count of lives short from the start.
  if (cannotBuy > 0 && r.coverage != null && Number.isFinite(+r.coverage)) r.coverage = +r.coverage * (runs - cannotBuy) / runs;
}

/** Stress-test ONE strategy on the plan. */
/**
 * The Pots & Valves row is P&V whatever the plan's SAVED strategy. A plan saved on Buckets in order
 * carries sourcingMode 'ordered' (+ bucketBand) in its config, which used to make the P&V row identical
 * to the Buckets row in the ranked table.
 */
function pnvPlain(p, configs) {
  return pnvTest(pnvFamilyPlan('pots-and-valves', p), configs);
}
/**
 * The plan the Pots & Valves family's own test ran on (pnvPlain / bucketsTest) — so a replay of one real start year
 * (NamedStarts) is the same arithmetic the test counted that window with.
 */
export function pnvFamilyPlan(strategyId, p) {
  if (strategyId === 'buckets-in-order') {
    const band = p.params?.bucketBand > 0 ? p.params.bucketBand / 100 : 0.10;
    return { ...p, pnvCfg: { ...p.pnvCfg, sourcingMode: 'ordered', bucketBand: band, equityGlide: null } };
  }
  return { ...p, pnvCfg: { ...p.pnvCfg, sourcingMode: undefined, bucketBand: undefined } };
}

/**
 * THE COUNT of a plan whose years before the pension opens are not paid (7.39.0; 7.4.1 review before it). A future pays in full
 * only when no year is short, the years before the pension opens included. planFromSettings pays those years from the money
 * outside the pension, held at its real value, so what it leaves unpaid is the same in every future (p.pensionLock); a year is
 * short by the one measure (PensionLock.closedShortYearsOf: more than £1 and more than 1% of the year's need unpaid). Until now
 * the count was each strategy's own (Pots & Valves and Buckets count the shortfall as a cut in their engine, never a run out;
 * the bought ways' schedules are nothing in those years), so a plan that paid nothing for years read "every future pays in
 * full". Here, for every way, on the result every page reads (the Stress tester, From here, the Review, the plan document, the
 * weighted chance, the household's joint reading):
 *   - every future falls short (survivedMc false, ruin.mc 100, and the real histories with it), in the first short year
 *     (futuresMc.failYear, failAges), so the weighted chance and the bars of when futures fall short follow the same futures;
 *   - what was left unpaid (futuresMc.unpaid) is the closed years' shortfall, with the strategy's own after it where it falls
 *     short later (`closedUnpaid`: the closed years' part, the same in every future);
 *   - the years paid in full (coverage) leave the short closed years out;
 *   - `afterOpen`: per future, the run year it first falls short by the strategy's own test once the pension has opened (null
 *     where it pays to the end): the count "leaving those years aside" (FromHere) and nothing else.
 * The bought ways also count the shortfall as their income cut (`cuts`, OneAnswer.summariseCuts: a tax year more than 1% short),
 * as before; Pots & Valves and Buckets keep their engine's own. Nothing is done when every closed year is paid: every other
 * plan's result is the object it always was.
 */
function closedYearsCount(strategyId, r, p) {
  if (!r || !r.affordable) return;
  const short = closedShortYearsOf(p && p.pensionLock);
  if (!short.length) return;
  const total = short.reduce((a, x) => a + x.unpaid, 0);
  const n = Math.max(1, (Array.isArray(r.survivedMc) && r.survivedMc.length) || (r.n && r.n.mc) || 1);
  const own = Array.from({ length: n }, (_, i) => !(Array.isArray(r.survivedMc) && r.survivedMc[i] === false));
  // a future a test counts as run out (no ruin label: the money ran out) is counted among the cut ones, as summariseCuts does
  if (strategyId !== 'pots-and-valves' && strategyId !== 'buckets-in-order' && !r.cuts) {
    r.cuts = summariseCuts(own.map((ok) => ({ failed: !r.ruinLabel && !ok, cutYears: short.length, cutReal: total })), p.durationYears);
  }
  const N = Math.max(1, Math.round(+p.durationYears || 1));
  const fy0 = short[0].y;
  const f = r.futuresMc || {};
  const was = Array.isArray(f.failYear) ? f.failYear : [];
  const wasUnpaid = Array.isArray(f.unpaid) ? f.unpaid : null;
  const unpaidFrom = (y) => short.reduce((a, x) => a + (x.y >= y ? x.unpaid : 0), 0);
  // the strategy's own year (a future it counts as short with no year recorded: its last year, as FutureTiming reads it)
  const afterOpen = own.map((ok, i) => (ok ? null : Number.isFinite(was[i]) ? was[i] : N - 1));
  r.futuresMc = {
    ...f,
    failYear: afterOpen.map((y) => (y == null ? fy0 : Math.min(y, fy0))),
    // the closed years' shortfall from the year first short, and the test's own from its year on where it has a figure (a test
    // without one: null, read as the closed years' part and the need from its own year: OneAnswer.planShortfallOf)
    unpaid: afterOpen.map((y, i) => (y == null ? unpaidFrom(fy0) : wasUnpaid && Number.isFinite(wasUnpaid[i]) ? wasUnpaid[i] + unpaidFrom(Math.min(y, fy0)) : null)),
    closedUnpaid: total,
    afterOpen
  };
  // the years paid in full: the short closed years are not (a life that could not buy its way already counted none of them)
  const k = short.filter((x) => x.y < N).length;
  const bought = r.lives && r.lives.n > 0 ? (r.lives.n - (r.lives.cannotBuy || 0)) / r.lives.n : 1;
  if (r.coverage != null && Number.isFinite(+r.coverage)) r.coverage = Math.max(0, +r.coverage - 100 * (k / N) * bought);
  r.survivedMc = own.map(() => false);
  r.failAges = own.map(() => p.startAge + fy0);
  r.ruin = { ...(r.ruin || {}), mc: 100, ...(r.ruin && +((r.n && r.n.hist) || 0) > 0 ? { hist: 100 } : {}) };
  // what falling short is here: a year not paid in full, never the money running out (OneAnswer failKind 'cut')
  if (!r.ruinLabel) r.ruinLabel = 'chance a year is not paid in full, the years before the pension opens included';
}

/**
 * Whether a way, once bought at this pot, lasts in every future (7.26.1): a gilt ladder, a schedule bought up front. Then the
 * lives that last are exactly the lives whose pots buy it, whatever each has left over. A way whose later years still lean on
 * what is left invested fails some futures at the least pot that buys it; a life with more could last where that pot does
 * not, so reading every life at that pot would count too few.
 */
export function lastsOnceBought(r) {
  if (!r || !r.affordable) return false;
  // (7.39.0) a plan whose years before the pension opens are short: whether the way lasts once bought is its own test's, once
  // the pension has opened (closedYearsCount `afterOpen`)
  const after = r.futuresMc && Array.isArray(r.futuresMc.afterOpen) ? r.futuresMc.afterOpen : null;
  if (after) return !after.some((y) => y != null);
  if (Array.isArray(r.survivedMc) && r.survivedMc.some((x) => x === false)) return false;
  return !(r.ruin && +r.ruin.mc > 0);
}

/** The plan at the least pot that buys its way, from that way's result `r0` on the plan `p` when `p` cannot buy it; null when it can, or there is no cost to read. */
export function leastBuyingPlanOf(strategyId, r0, p, configs) {
  const f = BOUGHT_COST[strategyId];
  const cost = f && r0 && !r0.affordable ? f(r0, configs || r0.configs || {}) : null;
  if (typeof cost !== 'number' || !Number.isFinite(cost) || !(cost > 0)) return null;
  const short = cost - availablePot(p);
  return short > 0 ? { ...p, pot: (p.pot || 0) + short + 1 } : null;
}

/**
 * A plan still saving on a way that buys its income, when the middle pot at the stop cannot buy it (7.26.1): the way's cost
 * is known all the same (its test priced it), so the way is run once at the least pot that buys it — the pension raised by
 * what the middle pot is short, and one pound — and each life then buys or not with its own pot (boughtOnLives). The result
 * says `middleBuys: false`: in the middle case the pot at the stop does not buy this way. Before, the test stopped at the
 * middle pot: no figure, and every life read as failed. Question B on the plan reads the same (keep/planPath.js).
 * Only for a way that lasts in every future once bought (lastsOnceBought); any other keeps no figure, as before.
 */
function boughtAtLeastPot(strategyId, fn, r0, p, configs) {
  const q = leastBuyingPlanOf(strategyId, r0, p, configs);
  if (!q) return null;
  const qc = deriveCompareConfigs(q);
  const r = fn(q, qc);
  if (!r || !r.affordable) return null;
  // only where buying it is the whole question (lastsOnceBought): a way that still leans on what is left invested would be
  // read here at a pot with nothing left over, and every life that buys it counted as that pot — too low. It keeps no figure
  if (!lastsOnceBought(r)) return null;
  // what the middle pot is short and why, as its own test said it (the lock still refuses on it: PlanCommit.lockFitOf)
  r.middleBuys = false;
  r.middleShort = q.pot - 1 - (p.pot || 0);
  r.middleReason = r0.reason || null;
  return { r, configs: qc };
}

export function stressTestStrategy(strategyId, p, configs = deriveCompareConfigs(p)) {
  // THE TEST AS HELD (engine lane; services/AsHeldInput.js, strategies/AsHeld.js): `p.held` and `p.pensionDraw`, optional and in
  // memory only. With neither, nothing below changes. A way that buys its income inside the test cannot run as held.
  // (the one-entry round) a kept take rides with what is held (`held.pensionDraw`, src/reading/testToday.js): every page that
  // runs the test on what is held runs it on what is taken too; a `pensionDraw` handed in beside it still wins
  if (p && !p.pensionDraw && p.held && p.held.pensionDraw) p = { ...p, pensionDraw: p.held.pensionDraw };
  const asHeld = !!(p && (p.held || p.pensionDraw));
  if (asHeld && !canRunAsHeld(strategyId)) throw new Error('stressTestStrategy: ' + strategyId + ' cannot run as held (' + HELD_REASONS.wayNotHeld + ')');
  let potsHeld = null;
  if (asHeld && AS_HELD_POT_WAYS.includes(strategyId)) { potsHeld = heldPotsPlan(p, normaliseHeld(p.held), normalisePensionDraw(p.pensionDraw)); p = potsHeld.p; }
  const ladderHeld = asHeld && AS_HELD_LADDER_WAYS.includes(strategyId) ? (q, c) => heldLadderTest(strategyId, q, c) : null;
  const fn = ladderHeld || { 'pots-and-valves': pnvPlain, 'buckets-in-order': bucketsTest, 'ladder-and-ratchet': ladderTest, 'bridge-and-engine': bridgeTest, 'floor-and-flex': flexTest, 'floor-the-schedule': scheduleFloorTest, 'floor-to-age': floorToAgeTest, 'full-il-gilt': fullGiltTest, 'gilt-rotation': rotationTest }[strategyId];
  if (!fn) throw new Error('unknown strategy ' + strategyId);
  let r = fn(p, configs);
  if (!asHeld && p.stopLives && !r.affordable && BOUGHT_COST[strategyId]) {
    const least = boughtAtLeastPot(strategyId, fn, r, p, configs);
    if (least) { r = least.r; configs = least.configs; }
  }
  if (potsHeld) {
    r.asHeld = true; r.assumes = potsHeld.assumes;
    const D = p.pnvCfg.pensionDraw ? p.pnvCfg.pensionDraw.years : 0;
    const ds = drawShortOf(D, { failYears: r.futuresMc && r.futuresMc.failYear });
    if (ds) r.drawShort = ds;
  }
  // a plan still saving on a way that buys its income: each life buys it with its own pots at the stop, or cannot (ruling 7)
  if (!asHeld && p.stopLives && r.affordable && BOUGHT_COST[strategyId]) boughtOnLives(strategyId, r, p, configs);
  // A bought way's guaranteed line names, beside what the contract buys, every source that comes anyway (State Pension
  // first, as the Pots & Valves family's line: incomeAnyway.js), which its worst 12 months already count (7.12.0).
  if (strategyId !== 'pots-and-valves' && strategyId !== 'buckets-in-order' && typeof r.guaranteedToAge === 'string' && / by contract/.test(r.guaranteedToAge)) {
    const anyway = incomeAnywayWords(p);
    if (anyway !== NO_INCOME_ANYWAY) r.guaranteedToAge += '; plus ' + anyway;
  }
  // A windfall not yet spent on rungs is still wealth: add the parked balance to the wealth series
  // of the bought strategies (the P&V engine already carries it inside its own pots).
  const carry = p.windfallCarryByYear;
  if (r.affordable && carry && carry.some((v) => v > 0) && strategyId !== 'pots-and-valves' && strategyId !== 'buckets-in-order') {
    const at = (y) => carry[Math.min(y, carry.length - 1)] || 0;
    if (r.cones && r.cones.wealth) for (const k of ['p10', 'p25', 'p50', 'p75', 'p90']) if (r.cones.wealth[k]) r.cones.wealth[k] = r.cones.wealth[k].map((v, y) => v + at(y));
    if (r.samples && r.samples.wealth) r.samples.wealth = r.samples.wealth.map((ser) => ser.map((v, y) => v + at(y)));
    const end = at(p.durationYears);
    if (end > 0 && r.terminal) for (const k of ['p10', 'p50', 'p90', 'histMedian']) if (r.terminal[k] != null) r.terminal[k] += end;
  }
  // Coverage (Estrada & Kritzman): the average share of the plan's years that were paid, across the
  // futures — a late shortfall costs far less than an early one. Contract strategies score 100 by
  // construction; a strategy may set its own income-based figure (Floor to an age does).
  // Per-future survival for pairing (household): contract strategies survive every future by construction.
  if (r.affordable && !r.survivedMc) r.survivedMc = Array.from({ length: Math.max(1, (r.n && r.n.mc) || 1) }, () => true);
  // What was actually spent over the plan (today's money): median across futures of the summed income
  // series — the counterpart to "what is left". A flexible strategy that spends its upside scores here.
  if (r.affordable && r.spentMedian == null && r.samples && r.samples.income && r.samples.income.length) {
    const tots = r.samples.income.map((ser) => ser.reduce((a, v) => a + (v || 0), 0));
    r.spentMedian = pct(tots, 0.5);
  } else if (r.affordable && r.spentMedian == null && r.cones && r.cones.income) {
    r.spentMedian = r.cones.income.p50.reduce((a, v) => a + (v || 0), 0);
  }
  if (r.affordable && r.coverage == null) {
    const N = Math.max(1, p.durationYears), nMc = (r.n && r.n.mc) || 0, fails = r.failAges || [];
    r.coverage = nMc > 0 ? 100 * ((nMc - fails.length) + fails.reduce((t, a) => t + Math.max(0, Math.min(1, (a - p.startAge) / N)), 0)) / nMc : 100;
  }
  // the years before the pension opens, when they are not paid: every way's count, on every page (closedYearsCount)
  closedYearsCount(strategyId, r, p);
  return { strategyId, name: STRATEGY_NAMES[strategyId], ...r, configs };
}

/** All three on the identical plan (the Strategies compare). */
export function stressTestAll(p) {
  return compareAll(p);   // the one loop over the nine (compareRunner.compareAll, 6.40.0): the same configs, the same order
}


/**
 * Scores for ranking strategies on one plan (all in today's money):
 *  - coverageRatio: Estrada & Kritzman (2019) C = Y/L — years of planned withdrawals sustained during
 *    the plan PLUS the years the money left over would have paid, over the plan length. C < 1 failed;
 *    C = 1 lasted exactly; C > 1 left a bequest.
 *  - vol: the volatility a retiree lives with — the standard deviation of year-on-year changes in total
 *    wealth along each future, averaged. Floored at VOL_FLOOR so a fully contracted plan (whose wealth
 *    barely moves) does not divide by zero.
 *  - vac: Estrada (2024) volatility-adjusted coverage ratio, C / vol, averaged across futures.
 * Computed on the evenly-spaced sample of futures every strategy exposes (`samples`), so every
 * strategy is scored the same way. Contract-only strategies without samples use their median path.
 */
export const VOL_FLOOR = 0.03;
export function scoreStrategy(r, p) {
  if (!r || !r.affordable) return null;
  const N = Math.max(1, p.durationYears);
  const need = Math.max(1, p.targetAnnual || 1);
  const paths = (r.samples && r.samples.wealth && r.samples.wealth.length) ? r.samples.wealth : [r.cones.wealth.p50];
  let cSum = 0, vSum = 0, vacSum = 0, n = 0;
  for (const w of paths) {
    if (!w || !w.length) continue;
    let fail = -1;
    for (let y = 1; y < w.length; y++) { if (!(w[y] > 0)) { fail = y; break; } }
    const yearsFunded = fail < 0 ? N : Math.max(0, fail - 1);
    const terminal = fail < 0 ? Math.max(0, w[Math.min(N, w.length - 1)] || 0) : 0;
    const C = (yearsFunded + terminal / need) / N;
    const rets = [];
    for (let y = 1; y < w.length && (fail < 0 || y < fail); y++) if (w[y - 1] > 0 && w[y] > 0) rets.push(Math.log(w[y] / w[y - 1]));
    const mean = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
    const vol = rets.length > 1 ? Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1)) : 0;
    const v = Math.max(VOL_FLOOR, vol);
    cSum += C; vSum += v; vacSum += C / v; n++;
  }
  if (!n) return null;
  return { coverageRatio: cSum / n, vol: vSum / n, vac: vacSum / n, n };
}
