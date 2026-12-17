/**
 * Household Service — the couples view (Tier 4 v1, Aug 2026).
 *
 * DESIGN: UK pensions and tax are strictly individual, so the ENGINES stay per-person — a
 * household is two per-person plans presented together (the same architecture Guiide chose,
 * and the documented DIY workaround on the MSE forums). What two separate plans cannot answer
 * is "can WE afford to retire, together?" — that is this module's job.
 *
 * Every "will it last" figure here comes from the ONE test (6.24.0): each plan through its own strategy's
 * stressTestStrategy, on the plan planFromSettings builds, paired future for future (every strategy draws future i from
 * the same seeded market) and pooled by combineHouseholdStrategies. Nothing in this module runs an engine itself: the
 * caller hands in `test(settings, cfg, strategyId) → { r, p }` (the worker's or the page's planFromSettings +
 * stressTestStrategy). tests/oneTestOnly.test.js keeps it that way.
 */

import { spendingSmileFactor } from './SpendingModel.js';
import { spSimConfigFromSettings, currentAgeNow, parseStatePensionDate, spTaxYearFirstRatio } from '../utils/StatePensionUtils.js';
import { defaultSpYear, scheduleFromSteps } from '../services/IncomeSchedule.js';
import { withSpDay } from './StatePensionStart.js';
import { simulationConfigFromSettings } from './SimulationConfig.js';
import { deriveTiming, taxYearStartOf } from './PlanTiming.js';
import { runPositionOf } from './PlanFromToday.js';
import { grossToNet, netToGross } from './TaxCalculator.js';
import { oneAnswer } from './OneAnswer.js';
import { takenOfTarget } from './BeforeTax.js';
import { planNeedOf } from './PlanNeed.js';
import { spIn } from './PaidYear.js';

/**
 * (7.21.0) The plan year a plan's own pages count for fewer than twelve months, read as they read it (PlanNeed.planNeedOf, the
 * reader the plan's life timeline and year tables use; services/PaidYear.js): { y: its plan year, months, paid } or null for a
 * plan whose every year is whole. `paid` is the PaidYear shape (spIn(paid, 0) is the State Pension in those months).
 */
export function partYearOf(settings, now = new Date()) {
  try {
    const s = settings || {};
    const n = planNeedOf(s, simulationConfigFromSettings({}, s, now), { now, startAge: +s.shapeAgeNow || 57 });
    if (!(n.y0 > 0 && n.y0 < 12)) return null;
    return { y: n.lived, months: Math.round(n.y0), paid: { year0Months: n.y0, spAnnual: n.spAnnual, spStartYear: n.spStartYear, spFirstYearRatioTaxYear: n.spFirstYearRatioTaxYear } };
  } catch (e) { return null; }
}

/**
 * Per-person yearly gross target (today's money): the schedule the ENGINES run (scheduleFromSteps — the saved per-year
 * schedule, else the income steps compiled), else baseSalary; × the spending profile. Until 1 Oct 2026 this read only a
 * saved targetSchedule, so a plan whose shape was steps without one (every plan made from a V7 answer, and any whose
 * steps were never re-saved) showed its first step every year here while its own test followed the steps.
 */
export function targetForYear(settings, year) {
  const sched = scheduleFromSteps(settings, +settings.shapeAgeNow || 57);
  const anchor = Array.isArray(sched) && sched[year] != null ? sched[year] : (settings.baseSalary || 0);
  return anchor * spendingSmileFactor(year, settings.spendingProfile || 'flat');
}

/**
 * State Pension start year + annual amount (today's money) from either settings format, and `paidNow`: its date is on or
 * before today, so it is being paid this year whatever year the plan's own count gives it (7.12.0, walks3 W8-H4: a
 * retiree whose plan counts its years from a later birthday showed £0 for a State Pension already paid).
 */
/** (7.20.0) A State Pension in a plan year: nothing before it starts, its first-year share in the year it starts, the whole after. */
export function spInYear(sp, y) {
  if (!sp || !(sp.annual > 0)) return 0;
  if (sp.paidNow) return sp.annual;
  if (y < sp.startYear) return 0;
  return y === sp.startYear ? sp.annual * (sp.firstRatio ?? 1) : sp.annual;
}
export function spFor(settings0, now = new Date()) {
  // (F1c) the plan's own State Pension as its test counts it: with no date saved, from its day (StatePensionStart.withSpDay)
  const settings = settings0 ? withSpDay(settings0, now) : settings0;
  const cfg = spSimConfigFromSettings(settings, now);
  const d = settings && settings.spStartDate ? parseStatePensionDate(settings.spStartDate) : null;
  const paidNow = !!d && d.getTime() <= now.getTime();
  // (7.20.0) `firstRatio`: the share paid in the tax year it starts, in whole months, as each plan's own pages count it
  if (cfg) { const r = paidNow ? 1 : spTaxYearFirstRatio(settings); return { startYear: cfg.spStartYear, annual: cfg.spWeeklyAmount * 52, paidNow, firstRatio: r == null ? 1 : r }; }
  if (settings.statePension > 0) {
    // Same fallback as the simulation config: no SP date => 67 − income-start age.
    return { startYear: defaultSpYear(settings), annual: settings.statePension };
  }
  return { startYear: Infinity, annual: 0 };
}

/**
 * Deterministic household income timeline (today's money, before tax): what the household needs each year — each plan's
 * year before tax as it is taken (`needA`, `needB`: BeforeTax.takenOfTarget, ruling Z1; `targetA`, `targetB` the figures as
 * the engines hold them) — what is guaranteed (two State Pensions, DB floors, other income), and what must come from the
 * pots — with the years before both State Pensions are in payment flagged (`beforeStatePension`).
 * `year` counts from today (0 is this year); `calendarYear` is that year's number.
 * @returns {Array<{year, calendarYear, needA, needB, need, spA, spB, db, other, guaranteed, drawNeed, beforeStatePension, endedA, endedB}>}
 */
export function householdIncomeTimeline(setA, setB, labelYears = null, now = new Date()) {   // `now`: injectable clock (tests)
  const durA = setA.duration || 35;
  const durB = setB.duration || 35;
  const offA = startOffset(setA, now), offB = startOffset(setB, now);
  const years = labelYears ?? Math.max(durA + offA, durB + offB);
  const a = spFor(setA, now), b = spFor(setB, now);
  // (7.21.0) a plan's first year counted for its months, as its own pages count it (partYearOf): until 7.21.0 a whole year here
  const partA = partYearOf(setA, now), partB = partYearOf(setB, now);
  const rows = [];
  // `year` is CALENDAR years from today; each plan's own year is that less its start offset.
  for (let c = 0; c <= years; c++) {
    const yA = c - offA, yB = c - offB;
    // Before a plan's year 0 the person is "still working" ONLY if the Timing block says they have not retired: someone
    // retired is drawing, and their need counts from today (6.12.5: "Household seems to think I'm still working").
    // (7.20.0) before a plan's year 0 nothing of it is counted: the years its own pages show before it starts. Someone still
    // saving is "still working" then; someone retired whose plan starts in a later tax year is said to be before it.
    const beforeA = yA < 0, beforeB = yB < 0;
    const workingA = beforeA && !isRetired(setA), workingB = beforeB && !isRetired(setB);
    // A person's money counts only while their plan runs (7.12.0): after its last year, nothing of theirs — not their
    // spending, their State Pension, their final-salary pension or their other income. The final-salary pension keeps its
    // own start year (it may pay while they still work); it only gains the end.
    const endedA = yA > durA, endedB = yB > durB;
    const inA = !beforeA && !endedA, inB = !beforeB && !endedB;
    // (7.21.0) the share of the year each plan's own pages count: 1, or its part year's months over twelve
    const shA = inA && partA && yA === partA.y ? partA.months / 12 : 1, shB = inB && partB && yB === partB.y ? partB.months / 12 : 1;
    const rateA = inA ? targetForYear(setA, Math.max(0, yA)) : 0;
    const rateB = inB ? targetForYear(setB, Math.max(0, yB)) : 0;
    const targetA = rateA * shA, targetB = rateB * shB;
    const spA = inA ? (shA < 1 ? spIn(partA.paid, 0) : spInYear(a, yA)) : 0;
    const spB = inB ? (shB < 1 ? spIn(partB.paid, 0) : spInYear(b, yB)) : 0;
    const dbRateA = setA.dbAmount > 0 && !endedA && yA >= Math.max(0, setA.dbStartYear || 0) ? setA.dbAmount : 0;
    const dbRateB = setB.dbAmount > 0 && !endedB && yB >= Math.max(0, setB.dbStartYear || 0) ? setB.dbAmount : 0;
    const dbA = dbRateA * shA, dbB = dbRateB * shB;
    const db = dbA + dbB;
    const otherA = inA ? (setA.other || 0) * shA : 0, otherB = inB ? (setB.other || 0) * shB : 0;
    const other = otherA + otherB;
    // what each needs a year before tax, as it is taken (ruling Z1, services/BeforeTax.js takenOfTarget): the target the
    // engines read (every pound taxed) with the plan's own tax-free share and the income that comes in anyway that year; a part
    // year is the year's rate for its months (BeforeTax.yearTakenOf's rule: the rates taken, then their share)
    const needA = inA ? Math.round(takenOfTarget(rateA, setA, { fixed: spA / shA + dbRateA + otherA / shA, bands: bandsOf(setA) }) * shA) : 0;
    const needB = inB ? Math.round(takenOfTarget(rateB, setB, { fixed: spB / shB + dbRateB + otherB / shB, bands: bandsOf(setB) }) * shB) : 0;
    const need = needA + needB;
    const guaranteed = spA + spB + db + other;
    rows.push({
      year: c, calendarYear: now.getFullYear() + c, taxYear: taxYearStartOf(now) + c,
      // (7.20.0) each person's age in that tax year, as their own plan's page counts it (the age reached in its year 0, plus the years since)
      ageA: Number.isFinite(+setA.shapeAgeNow) && setA.shapeAgeNow !== '' && setA.shapeAgeNow != null ? +setA.shapeAgeNow + yA : null,
      ageB: Number.isFinite(+setB.shapeAgeNow) && setB.shapeAgeNow !== '' && setB.shapeAgeNow != null ? +setB.shapeAgeNow + yB : null,
      monthsA: shA < 1 ? partA.months : null, monthsB: shB < 1 ? partB.months : null, needA, needB, targetA, targetB, need, spA, spB, db, other, guaranteed, workingA, workingB, beforeA: beforeA && !workingA, beforeB: beforeB && !workingB, endedA, endedB,
      drawNeed: Math.max(0, need - guaranteed),
      beforeStatePension: (inA && a.annual > 0 && yA < a.startYear && !a.paidNow) || (inB && b.annual > 0 && yB < b.startYear && !b.paidNow)
    });
  }
  return rows;
}

/** The Timing block's "I have already retired" (saved as retired: true; older plans may hold the string). */
export function isRetired(settings) { return settings && (settings.retired === true || settings.retired === 'true'); }

/**
 * Signed: the tax years from this one to the plan's year 0. Positive for a plan that starts later (still saving, or a
 * retired plan whose first tax year is ahead), 0 for one whose year 0 is this tax year, negative for one whose year 0 is
 * behind it — calendar year c from this tax year is its plan year c − offset, whichever of those it is.
 */
export function startOffset(settings, clock = new Date()) {
  // (7.20.0) The plan's own clock: its year 0 is its first tax year (PlanTiming.deriveTiming, the one every page of the plan
  // counts its years by: services/LifeTimeline.js puts plan year y in tax year firstTaxYear + y), so calendar year c from this
  // tax year is plan year c − (firstTaxYear − this tax year). Until 7.20.0 this was worked out from the ages (the start age
  // less today's age, rounded) and a retired plan was always given 0: a plan whose first tax year is next year, or one still
  // saving with a birthday late in the year, sat a year early in the household's years, and its ages with it.
  return deriveTiming(settings || {}, clock).firstTaxYear - taxYearStartOf(clock);
}

/**
 * Where a plan's own test starts, in years from this tax year (7.20.0): its year 0's offset (startOffset) plus the plan years
 * its run starts after (PlanFromToday.runPositionOf: a draft or a locked plan seen from a later year). A plan run from today
 * gives 0; one still saving the years until its stop; one run as committed from a year 0 already behind it a negative figure.
 */
export function runStartOf(settings, clock = new Date()) {
  const s = settings || {};
  return startOffset(s, clock) + runPositionOf(s, deriveTiming(s, clock)).elapsedYears;
}

// ---- The survivor and care checks: each plan through its own strategy's one test (household sweep, Oct 2026) ----------
// Until then both ran the Pots & Valves engine directly on each plan's equity/bond/cash, whatever its strategy: a gilt
// ladder was modelled as a growth portfolio, the inheritance was the median pension plus the median ISA (from different
// futures) then raised by 2.5% a year into nominal pounds beside today's-money spending — about double what a ladder leaves.

/** The strategies whose test runs the Pots & Valves engine: their wealth cone holds the ISA, held or not. */
const PNV_ENGINE = ['pots-and-valves', 'buckets-in-order'];
const idOf = (settings) => (settings && settings.strategyId) || 'pots-and-valves';
const bandsOf = (s) => ({ pa: +s.pa > 0 ? +s.pa : 12570, brl: +s.brl > 0 ? +s.brl : 50270, hrl: +s.hrl > 0 ? +s.hrl : 125140 });
const netOf = (gross, b) => grossToNet(Math.max(0, +gross || 0), b.pa, b.brl, b.hrl);
/** The planner's own gross-up (BudgetModel.grossUpAnnual): exact within the allowance. */
const grossOf = (net, b) => { const n = Math.max(0, +net || 0); return n <= b.pa ? n : netToGross(n, b.pa, b.brl, b.hrl); };
const runOne = (test, settings, now) => test(settings, simulationConfigFromSettings({}, settings, now), idOf(settings));

/** The yearly spending (before tax, today's money) a plan's engines read: the saved schedule, else the steps compiled, else the flat figure. */
export function scheduleOf(settings) {
  const s = scheduleFromSteps(settings, +settings.shapeAgeNow || 57);
  const n = Math.max(1, +settings.duration || 35) + 1;
  if (Array.isArray(s) && s.length) return Array.from({ length: Math.max(n, s.length) }, (_, y) => +s[Math.min(y, s.length - 1)] || 0);
  return Array.from({ length: n }, () => +settings.baseSalary || 0);
}

/** The ISA a bought strategy holds aside, outside its own test's wealth (untouched, holding its real value); 0 otherwise. */
export function heldIsaOf(p, strategyId) {
  return p && !PNV_ENGINE.includes(strategyId || 'pots-and-valves') && p.isaHold ? Math.max(0, +p.isa || 0) : 0;
}

/**
 * What a plan leaves at its plan year y, read from its own test: the median and the worst 1 in 10 of the TOTAL wealth
 * the test carries (cones.wealth p50 / p10 — never a median pension plus a median ISA), today's money. A bought strategy
 * (ladders, floors, bridge) leaves a held ISA out of its cone — it buys nothing with it — so the held ISA is added as the
 * plan holds it: untouched, at its value at the start, holding its real value (the planner's assumption for parked money).
 * The Pots & Valves engines carry the ISA in their own cone. `isaShare`: the share of the rest that is ISA money, in the
 * proportion the plan started with (the cone is one total), so the inheritance can pass as pension and as ISA.
 */
export function leftAtYear(r, p, strategyId, y) {
  const w = r.cones.wealth;
  const i = Math.max(0, Math.min(Math.round(y), w.p50.length - 1));
  const held = heldIsaOf(p, strategyId);
  const pot = Math.max(0, +p.pot || 0), isa = Math.max(0, +p.isa || 0);
  const isaShare = held > 0 || pot + isa <= 0 ? 0 : isa / (pot + isa);
  const split = (v) => { const rest = Math.max(0, v); const toIsa = held + rest * isaShare; return { total: rest + held, isa: toIsa, pension: rest + held - toIsa }; };
  return { year: i, middling: split(w.p50[i]), bad: split(w.p10[i]), heldIsa: held, isaShare };
}

/**
 * The survivor's plan from the year of death, written in the planner's own keys (nothing here is a second model):
 *  - spending (targetSchedule, which every engine reads first): their own until then; from then the chosen share of the
 *    household's spending — both plans' figures for that calendar year taken after tax on each one's own bands, the
 *    share of that grossed up again on the survivor's bands (one person's tax, not two);
 *  - the inheritance as two windfalls in today's money: the pension stays a pension (wrapper 'pension': beneficiary
 *    drawdown), the ISA passes as ISA (wrapper 'isa': the additional permitted subscription);
 *  - a final-salary survivor's pension as an income stream (extraIncomes), on the deceased's own indexation.
 */
export function survivorSettingsFor({ survivorSettings: sv, deceasedSettings: dc, survivorYear, offsets, spendFraction, dbSurvivorPct, inherit = null, spPassed = 0, need = null }) {
  const own = scheduleOf(sv), theirs = scheduleOf(dc);
  const bS = bandsOf(sv), bD = bandsOf(dc);
  const durD = Math.max(1, +dc.duration || 35);
  const shift = (offsets.survivor || 0) - (offsets.deceased || 0);
  // (7.21.0) the household's spending after tax in a year: the one need the two of you keep (household.need), while the other's
  // plan would still run; else both plans' own figures, each after tax on its own bands
  const targetSchedule = own.map((g, y) => {
    if (y < survivorYear) return g;
    const yd = Math.max(0, y + shift);   // the deceased's plan year in the same calendar year (their first figure while still working)
    const d = yd <= durD ? theirs[Math.min(yd, theirs.length - 1)] : 0;
    const both = need != null && need > 0 && yd <= durD ? need : netOf(g, bS) + netOf(d, bD);
    return Math.round(grossOf(spendFraction * both, bS));
  });
  // (until 7.21.0) the inheritance as two windfalls of one figure each; from 7.21.0 the check counts it future by future
  // (survivorFuturesOf) and passes none here
  const windfalls = [...(Array.isArray(sv.windfalls) ? sv.windfalls : []), ...(inherit ? [
    { label: 'Inherited pension', year: survivorYear, amount: Math.round(inherit.pension), wrapper: 'pension', indexation: 'cpi' },
    { label: 'Inherited ISA', year: survivorYear, amount: Math.round(inherit.isa), wrapper: 'isa', indexation: 'cpi' }
  ].filter((w) => w.amount > 0) : [])];
  const extraIncomes = [...(Array.isArray(sv.extraIncomes) ? sv.extraIncomes : [])];
  if (+dc.dbAmount > 0 && dbSurvivorPct > 0) {
    extraIncomes.push({ label: 'Survivor\'s pension', startYear: Math.max(survivorYear, (+dc.dbStartYear || 0) - shift), annual: Math.round(+dc.dbAmount * dbSurvivorPct), indexation: dc.dbIndexation || 'lpi5' });
  }
  // (7.21.0) a State Pension passed on from the one who died, only when a figure is typed (none by default)
  if (+spPassed > 0) extraIncomes.push({ label: 'State Pension passed on', startYear: survivorYear, annual: Math.round(+spPassed), indexation: 'cpi' });
  return { ...sv, targetSchedule, windfalls, extraIncomes };
}

const answerOf = (x) => (x && x.r && x.r.affordable ? oneAnswer(x.r, x.p) : null);
/** The plan years a test's run starts after (the plan as seen from today, 6.50.0): its year k is plan year this + k. */
const yearOffsetOf = (p) => (p && p.yearOffset > 0 ? p.yearOffset : 0);
const reasonOf = (x) => (x && x.r && !x.r.affordable ? (x.r.reason || 'not affordable as configured') : null);

/**
 * What the one who is left has, besides the inheritance (7.12.0), from the figures the survivor's run already holds:
 *  - pension: the share of the deceased's final-salary pension paid on, a year (today's money) and the survivor's plan year it
 *    pays from — null when the deceased has none or the share is 0;
 *  - statePension: the survivor's own, a year, from their State Pension age, and whether it is already paid today — null when
 *    they have none;
 *  - toAge: the survivor's last tested age (their plan's start age and its length).
 * Their own pot at that date is never given as a figure here (one median added to another, see leftAtYear): it is theirs, counted.
 */
export function survivorHas({ survivorSettings: sv, deceasedSettings: dc, survivorYear, offsets, dbSurvivorPct, now = new Date() }) {
  const shift = (offsets.survivor || 0) - (offsets.deceased || 0);
  const pension = +dc.dbAmount > 0 && dbSurvivorPct > 0 ? { annual: Math.round(+dc.dbAmount * dbSurvivorPct), fromYear: Math.max(survivorYear, (+dc.dbStartYear || 0) - shift), pct: Math.round(dbSurvivorPct * 100) } : null;
  const sp = spFor(sv, now);
  const start = +sv.shapeAgeNow || 0;
  const fromAge = Number.isFinite(sp.startYear) && start > 0 ? start + sp.startYear : null;
  const ageNow = Math.floor(currentAgeNow(sv, now)) || start;
  const statePension = sp.annual > 0 && fromAge != null ? { annual: Math.round(sp.annual), fromAge, paid: ageNow >= fromAge } : null;
  const toAge = start > 0 && +sv.duration > 0 ? start + +sv.duration : null;
  return { pension, statePension, toAge };
}

const pctOf = (arr, q) => { if (!arr.length) return null; const s2 = [...arr].sort((x, y) => x - y); return s2[Math.min(s2.length - 1, Math.floor(q * s2.length))]; };
const sideOf = (ages) => { const sorted = [...ages].sort((x, y) => x - y); return { n: sorted.length, median: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null, earliest: sorted.length ? sorted[0] : null }; };
const bcOf = (arr, i) => (!Array.isArray(arr) || !arr.length ? null : arr.length === 1 ? arr[0] : arr[i]);

/**
 * (7.21.0) What the one who is left lives on, a year at a time from the year of the death, before tax and in today's money, from
 * the survivor's plan after the death (survivorSettingsFor): their own State Pension, the final-salary pensions (their own and
 * the share paid on), other income (theirs and a State Pension passed on, when typed), and what the pots and the money passed
 * on must pay — the year as taken (BeforeTax.takenOfTarget, ruling Z1) less the income that comes anyway. `draw` is the same
 * year as the engines hold it, less that income (the pooled verdict's need: HouseholdDraw needByYear).
 */
export function survivorYearsOf(X, { survivorYear, offsets, now = new Date() }) {
  const sp = spFor(X, now), b = bandsOf(X);
  const dur = Math.max(1, +X.duration || 35);
  const startAge = +X.shapeAgeNow || 57;
  const extra = Array.isArray(X.extraIncomes) ? X.extraIncomes : [];
  const streamIn = (label, y) => extra.filter((e) => e.label === label && y >= (+e.startYear || 0)).reduce((t, e) => t + (+e.annual || 0), 0);
  const rows = [];
  for (let y = Math.max(0, survivorYear); y <= dur; y++) {
    const statePension = spInYear(sp, y);
    const finalSalary = (+X.dbAmount > 0 && y >= (+X.dbStartYear || 0) ? +X.dbAmount : 0) + streamIn('Survivor\'s pension', y);
    const other = (+X.other || 0) + streamIn('State Pension passed on', y);
    const fixed = statePension + finalSalary + other;
    const target = targetForYear(X, y);
    const taken = takenOfTarget(target, X, { fixed, bands: b });
    rows.push({ y, age: startAge + y, taxYear: taxYearStartOf(now) + y + (offsets.survivor || 0), statePension, finalSalary, other,
      fromPots: Math.max(0, taken - fixed), total: Math.max(taken, fixed), net: Math.round(netOf(Math.max(target, fixed), b)), draw: Math.max(0, target - fixed) });
  }
  return rows;
}

/**
 * (7.21.0) "If one of us dies", future by future: every future of the test (1,000, as the household check counts them; a plan
 * whose run is one future, a ladder, is the same in each). The money of the one who dies stays invested as their plan has it:
 * what their plan would have gone on to draw from the death (its planned draws, by plan year, to the year its own run fell
 * short or its end; less what it left unpaid where the test says) and what it has at its end (plus an ISA a bought strategy
 * holds aside) go to the one who is left. What it would have drawn is counted at face value, never grown on (cautious). The
 * survivor's own plan after the death (spending share, final-salary share, any State Pension passed on) runs through their
 * own test (X), its spending before tax on their own bands, so a pound inherited pays a pound of it: no tax is added on top.
 * A future comes through when
 *   shortD + shortX <= has, where
 *   shortD = what the deceased fell short of before the death (what it left unpaid, or its need from the year it was cut),
 *            a quarter higher (POOLED_TAX_UPLIFT), as the pooled verdict counts it; their plan then pays nothing more on;
 *   shortX = what X left unpaid, or its need from the year X was cut to its end;
 *   has    = paidD + termD (+ X's money at its end, if X lasted).
 * A death after the deceased's plan would end passes only what that plan had at its end.
 * Where a future falls short, the survivor's age then: from X's fail year, each year's need is taken from what is left of
 * `has` until it cannot pay. What is inherited at the death is shown from the sampled paths (worst 1 in 10, middle, best 1
 * in 10), or, for a plan without sampled paths, its one scheduled figure (`one`). Pure: the results arrive.
 * @param {{ D: {r,p}, X: {r,p}, dRun: number, needD: number[], offD: number, needX: number[], offX: number, heldD: number,
 *   startAgeX: number, survivorYearOfD: (runYear: number) => number }} o
 */
export function survivorFuturesOf({ D, X, dRun, needD, offD = 0, needX, offX = 0, heldD = 0, startAgeX, survivorYearOfD }) {
  const rd = D.r, rx = X.r;
  const fd = rd.futuresMc || {}, fx = rx.futuresMc || {};
  const lenD = (rd.survivedMc || [true]).length, lenX = (rx.survivedMc || [true]).length;
  const N = Math.max(lenD, lenX);
  // the deceased's run years are 0 … endD − 1 (its plan years offD on)
  const endD = D.p && +D.p.durationYears > 0 ? +D.p.durationYears : Math.max(0, needD.length - offD);
  // the survivor's plan years the run draws in end at its run's end (never the extra year past it that a need list may hold)
  const endX = X.p && +X.p.durationYears > 0 ? Math.min(needX.length, +X.p.durationYears + offX) : needX.length;
  const sum = (need, from, to) => { let t = 0; for (let y = Math.max(0, from); y < Math.min(need.length, to); y++) t += Math.max(0, need[y] || 0); return t; };
  const U = POOLED_TAX_UPLIFT;
  const after = dRun >= endD;
  const shortAges = [];
  let ok = 0;
  for (let i = 0; i < N; i++) {
    const fyD = bcOf(fd.failYear, i), unpaidD = fd.unpaid ? bcOf(fd.unpaid, i) : null;
    const termD = Math.max(0, +bcOf(fd.terminal, i) || 0) + heldD;
    let paidD = 0, shortD = 0;
    if (after) {
      if (fyD != null) shortD = (unpaidD != null ? unpaidD : sum(needD, fyD + offD, endD + offD)) * U;
    } else if (fyD != null && fyD < dRun) {
      shortD = (unpaidD != null ? Math.min(unpaidD, sum(needD, fyD + offD, dRun + offD)) : sum(needD, fyD + offD, dRun + offD)) * U;
    } else {
      const to = fyD != null && unpaidD == null ? fyD : endD;
      paidD = Math.max(0, sum(needD, dRun + offD, to + offD) - (unpaidD != null ? unpaidD : 0));
    }
    const survX = !!bcOf(rx.survivedMc || [true], i);
    const fyX = bcOf(fx.failYear, i), unpaidX = fx.unpaid ? bcOf(fx.unpaid, i) : null;
    const shortX = unpaidX != null ? Math.max(0, unpaidX) : (survX || fyX == null ? 0 : sum(needX, fyX + offX, endX));
    const has = paidD + termD + (survX ? Math.max(0, +bcOf(fx.terminal, i) || 0) : 0);
    if (shortD + shortX <= has) { ok++; continue; }
    // when it falls short, in the survivor's ages: from X's fail year, a year's need at a time from what is left
    let y;
    if (shortX > 0 && fyX != null) {
      let left = has - shortD, t = fyX + offX;
      while (t < endX && left >= (needX[t] || 0)) { left -= (needX[t] || 0); t++; }
      y = t;
    } else y = typeof survivorYearOfD === 'function' && fyD != null ? survivorYearOfD(fyD) : 0;
    if (startAgeX > 0) shortAges.push(startAgeX + y);
  }
  // what is inherited at the death, shown: the sampled paths' wealth then (or at the plan's end), plus the ISA held aside
  const samples = rd.samples && Array.isArray(rd.samples.wealth) && rd.samples.wealth.length && lenD > 1 ? rd.samples.wealth : null;
  let inherit;
  if (samples) {
    const step = Math.max(1, Math.floor(lenD / samples.length));
    const vals = samples.map((w, k) => (after ? Math.max(0, +bcOf(fd.terminal, k * step) || 0) : Math.max(0, +w[Math.max(0, dRun)] || 0)) + heldD);
    inherit = { p10: pctOf(vals, 0.10), p50: pctOf(vals, 0.50), p90: pctOf(vals, 0.90) };
  } else {
    const path = rd.cones && rd.cones.wealth && Array.isArray(rd.cones.wealth.p50) ? rd.cones.wealth.p50 : [];
    const one = after || !path.length ? Math.max(0, +bcOf(fd.terminal, 0) || 0) + heldD : Math.max(0, +path[Math.min(path.length - 1, Math.max(0, dRun))] || 0) + heldD;
    inherit = { one };
  }
  return { n: N, ok, short: sideOf(shortAges), inherit };
}

/**
 * (7.21.0) The survivor's plan after a death `deathYear` years from this tax year (survivorSettingsFor), with what the future-by-
 * future count needs: the plan years of each, the survivor's draw need by plan year, and whether the deceased's plan has begun.
 */
export function survivorPlanFor({ survivorSettings, deceasedSettings, deathYear, spendFraction = 0.7, dbSurvivorPct = 0.5, spPassed = 0, need = null, now = new Date() }) {
  const offsets = { survivor: startOffset(survivorSettings, now), deceased: startOffset(deceasedSettings, now) };
  const deceasedYear = deathYear - offsets.deceased, survivorYear = Math.max(0, deathYear - offsets.survivor);
  const X = survivorSettingsFor({ survivorSettings, deceasedSettings, survivorYear, offsets, spendFraction, dbSurvivorPct, spPassed, need });
  const years = survivorYearsOf(X, { survivorYear, offsets, now });
  // the survivor's draw need by plan year: their own before the death (as the pooled verdict reads it), the years above after
  const before = personNeedOf(survivorSettings, now);
  const needX = Array.from({ length: Math.max(1, +X.duration || 35) + 1 }, (_, y) => (y < survivorYear ? before[y] || 0 : (years.find((r) => r.y === y) || { draw: 0 }).draw));
  return { X, offsets, deceasedYear, survivorYear, years, needX };
}

/** A plan's draw need by plan year (the engines' figure less the income that comes anyway), for the futures count. */
function personNeedOf(s, now) {
  const sp = spFor(s, now);
  return Array.from({ length: Math.max(1, +s.duration || 35) + 1 }, (_, y) => Math.max(0, targetForYear(s, y) - (spInYear(sp, y) + (+s.dbAmount > 0 && y >= (+s.dbStartYear || 0) ? +s.dbAmount : 0) + (+s.other || 0))));
}

/**
 * "If one of us dies" (7.21.0: future by future; until then one middling and one bad-case inheritance, each a single figure).
 * Each plan through its own strategy's one test, in today's money:
 *  - both plans as they are (A, B: as written, or scaled to the need the two of you keep), and the household's pooled chance with
 *    both alive (combineHouseholdStrategies, as the household check counts it);
 *  - the survivor's plan after the death (survivorPlanFor) through the survivor's own test, and the futures count
 *    (survivorFuturesOf): the survivor's chance to their own last age, how many futures fall short and when, what passes on;
 *  - what the survivor lives on a year, by source (survivorYearsOf);
 *  - a death every five years from now to the earlier of the two last ages, for each of you (`table`), each one more run.
 * `who`: 'a' or 'b', the one who dies. `needs`: each plan's draw need by plan year (HouseholdDraw's needs.own) for the pooled
 * chance and the deceased's shortfall. `test(settings, cfg, strategyId) → { r, p }`.
 */
export function runSurvivorCheck({ setA, setB, who = 'a', deathYear = 10, spendFraction = 0.7, dbSurvivorPct = 0.5, spPassed = 0, need = null, needs = null, table = [], now = new Date(), onRun = null }, test) {
  const tick = () => { if (typeof onRun === 'function') onRun(); };
  const A = runOne(test, setA, now); tick();
  const B = runOne(test, setB, now); tick();
  const bad = [['a', A], ['b', B]].find(([, x]) => !x.r.affordable);
  if (bad) return { affordable: false, who: bad[0] === who ? 'deceased' : 'survivor', reason: reasonOf(bad[1]) };
  const nA = needs && needs.a ? needs.a : personNeedOf(setA, now), nB = needs && needs.b ? needs.b : personNeedOf(setB, now);
  const both = combineHouseholdStrategies(A.r, B.r, { needA: nA, needB: nB, startAgeA: A.p.startAge, startAgeB: B.p.startAge,
    heldA: heldIsaOf(A.p, idOf(setA)), heldB: heldIsaOf(B.p, idOf(setB)), yearOffsetA: yearOffsetOf(A.p), yearOffsetB: yearOffsetOf(B.p) });
  const one = (w, years) => {
    const D = w === 'b' ? B : A, setD = w === 'b' ? setB : setA, setS = w === 'b' ? setA : setB, needD = w === 'b' ? nB : nA;
    const plan = survivorPlanFor({ survivorSettings: setS, deceasedSettings: setD, deathYear: years, spendFraction, dbSurvivorPct, spPassed, need, now });
    const dRun = plan.deceasedYear - yearOffsetOf(D.p);
    if (dRun < 0) return { plan, before: true };   // the death is before the deceased's plan begins: not counted (their pot is still being saved)
    const X = runOne(test, plan.X, now); tick();
    if (!X.r.affordable) return { plan, reason: reasonOf(X) };
    const startAgeX = +plan.X.shapeAgeNow || X.p.startAge || 0;
    const shift = plan.offsets.deceased - plan.offsets.survivor;
    const futures = survivorFuturesOf({ D, X, dRun, needD, offD: yearOffsetOf(D.p), needX: plan.needX, offX: yearOffsetOf(X.p), heldD: heldIsaOf(D.p, idOf(setD)), startAgeX,
      survivorYearOfD: (fy) => fy + yearOffsetOf(D.p) + shift });
    return { plan, futures, toAge: startAgeX > 0 ? startAgeX + Math.max(1, +plan.X.duration || 35) : null };
  };
  const asked = one(who, deathYear);
  const setS = who === 'b' ? setA : setB, setD = who === 'b' ? setB : setA;
  const rows = (Array.isArray(table) ? table : []).map((years) => {
    const row = { years };
    for (const w of ['a', 'b']) {
      const o = w === who && years === deathYear ? asked : one(w, years);
      row[w] = o.before ? { before: true } : o.reason ? { reason: o.reason } : { n: o.futures.n, ok: o.futures.ok, short: o.futures.short };
    }
    return row;
  });
  const p = asked.plan;
  const first = p.years[0] || null;
  return {
    affordable: true, deathYear, deceasedYear: p.deceasedYear, survivorYear: p.survivorYear, offsets: p.offsets,
    has: survivorHas({ survivorSettings: setS, deceasedSettings: setD, survivorYear: p.survivorYear, offsets: p.offsets, dbSurvivorPct, now }),
    deceasedStrategy: idOf(setD), survivorStrategy: idOf(setS),
    both: { runs: both.runs, success: both.pooled ? both.pooled.success : both.jointSuccess },
    before: !!asked.before, reason: asked.reason || null,
    survivor: asked.futures ? { ...asked.futures, toAge: asked.toAge } : null,
    years: p.years,
    spending: first ? { net: first.net, taken: first.total } : null,
    needKept: need != null && need > 0,
    table: rows,
    settings: p.X   // the survivor's plan as run (a what-if: never saved)
  };
}

/**
 * The care cost as the planner's own one-off spend rows (extraWithdrawals, as 6.29.0's spend step writes them): a year
 * before tax, today's money ('cpi'), on top of that year's figure — the after-tax cost grossed up at the plan's own bands
 * on top of that year's spending (one row a year, each at its own year's figure). Plan years before 0 count at year 0.
 */
export function careRowsFor(settings, { fromYear, years, annualCost }) {
  const sched = scheduleOf(settings), b = bandsOf(settings);
  const rows = [];
  for (let k = 0; k < years; k++) {
    const y = Math.max(0, fromYear + k);
    const g = sched[Math.min(y, sched.length - 1)] || 0;
    const gross = Math.round(grossOf(netOf(g, b) + annualCost, b) - grossOf(netOf(g, b), b));
    if (gross > 0) rows.push({ label: 'Care', amount: gross, year: y, years: 1, indexation: 'cpi' });
  }
  return rows;
}

const jointOf = (c) => (c ? { runs: c.runs, jointSuccess: c.jointSuccess, successA: c.successA, successB: c.successB, pooled: c.pooled } : null);

/**
 * Long-term-care one-shot stress: "if one of you needs care from N years from now for M years at £X a year (after
 * tax, today's money), while the other keeps living normally — do the plans hold?" Deliberately cautious: the cost is
 * ADDED to that person's plan in full (no offset for reduced normal spending), and only the COST is modelled — never
 * local-authority means-testing, which is benefits advice. Each plan through its own strategy's one test, paired
 * future for future, the household read pooled (combineHouseholdStrategies, 6.25.0) — with the care and without it.
 * @param {{ needs?: { a: number[], b: number[] } }} o   each plan's draw need by plan year (HouseholdDraw's needs.own),
 *   for the pooled verdict; the care years' cost before tax is added to the cared-for plan's need
 */
export function runCareCheck({ setA, setB, who = 'A', startYear = 15, years = 3, annualCost = 90000, needs = null, now = new Date() }, test) {
  const care = who === 'B' ? setB : setA;
  const fromYear = startYear - startOffset(care, now);
  const rows = careRowsFor(care, { fromYear, years, annualCost });
  const withCare = { ...care, extraWithdrawals: [...(Array.isArray(care.extraWithdrawals) ? care.extraWithdrawals : []), ...rows] };
  const A = runOne(test, setA, now), B = runOne(test, setB, now);
  const bad = [A, B].find((x) => !x.r.affordable);
  if (bad) return { affordable: false, reason: reasonOf(bad) };
  const C = runOne(test, withCare, now);
  if (!C.r.affordable) return { affordable: false, reason: reasonOf(C) };
  const addCare = (need) => {
    if (!Array.isArray(need)) return null;
    const out = [...need];
    for (const r of rows) if (r.year < out.length) out[r.year] = (out[r.year] || 0) + r.amount;
    return out;
  };
  const nA = needs && needs.a, nB = needs && needs.b;
  const opts = (careA, careB) => ({ needA: careA ? addCare(nA) : nA, needB: careB ? addCare(nB) : nB, startAgeA: A.p.startAge, startAgeB: B.p.startAge,
    heldA: heldIsaOf(A.p, idOf(setA)), heldB: heldIsaOf(B.p, idOf(setB)), yearOffsetA: yearOffsetOf(A.p), yearOffsetB: yearOffsetOf(B.p) });
  const baseline = combineHouseholdStrategies(A.r, B.r, opts(false, false));
  const withIt = who === 'B' ? combineHouseholdStrategies(A.r, C.r, opts(false, true)) : combineHouseholdStrategies(C.r, B.r, opts(true, false));
  return {
    affordable: true, who, fromYear, rows,
    baseline: jointOf(baseline), care: jointOf(withIt),
    totalCareCost: annualCost * years,
    totalCareGross: rows.reduce((t, r) => t + r.amount, 0),
    settings: withCare   // the cared-for plan as run (a what-if: never saved)
  };
}


/**
 * Household check with each partner on their OWN strategy. Every engine draws future i from the
 * same seeded market (seed i·7919+3), so partner A's future i and partner B's future i are the same
 * markets and "both survive" is read off the paired survival arrays. Wealth is summed from the
 * evenly spaced sample of futures each strategy exposes (the same indices for both when the run
 * counts match). A working partner's later start is NOT year-shifted here (the contract engines
 * generate their own paths) — the caller states that caveat.
 * @param {object} rA - stressTestStrategy result for partner A (needs survivedMc, samples.wealth)
 * @param {object} rB - same for partner B
 */
/**
 * The pooled household verdict (usability audit §5 decision 5, option (a); household-draw-split.md §8): when one pot is
 * empty the other pays that share, so the household runs out only when both have. Read from each test's per-future
 * read-out (stressTest futuresOf): in a future where one plan ran out in plan year t and the other lasted, the other
 * covers it if the wealth it had left at its end is at least the empty plan's draw need from t to its end — counted a
 * quarter higher for the tax the payer's own bands add. A future cut with money left and the income short (a lean year,
 * a smaller income, a rotated year part paid) says what it left unpaid (futuresMc.unpaid, 6.37.0), and the other plan
 * covers that, a quarter higher; until 6.37.0 such a future was covered whenever the other plan lasted. Without needs or
 * read-outs the pooled share is the paired one.
 * @param {{ needA?: number[], needB?: number[], startAgeA?: number, startAgeB?: number, heldA?: number, heldB?: number, yearOffsetA?: number, yearOffsetB?: number }} [opts]  each plan's draw need
 *   by plan year (gross, today's money, net of its own guaranteed income) and the age its run's year 0 is; heldA / heldB: an ISA
 *   each plan holds aside (heldIsaOf), added to every year of the combined figure; yearOffsetA / yearOffsetB: the plan years
 *   each run starts after (a plan run as seen from today, 6.50.0 — its run's year k is plan year offset + k; absent = 0)
 */
export function combineHouseholdStrategies(rA, rB, opts = {}) {
  const sa = rA.survivedMc || [true], sb = rB.survivedMc || [true];
  // A deterministic plan (one "future", e.g. the full gilt ladder) is broadcast across the other's futures.
  const bc = (arr, i) => (arr.length === 1 ? arr[0] : arr[i]);
  const n = (sa.length === 1 || sb.length === 1) ? Math.max(sa.length, sb.length) : Math.min(sa.length, sb.length);
  let both = 0, okA = 0, okB = 0;
  for (let i = 0; i < n; i++) { const a = !!bc(sa, i), b = !!bc(sb, i); if (a) okA++; if (b) okB++; if (a && b) both++; }
  const wa = (rA.samples && rA.samples.wealth && rA.samples.wealth.length) ? rA.samples.wealth : [rA.cones.wealth.p50];
  const wb = (rB.samples && rB.samples.wealth && rB.samples.wealth.length) ? rB.samples.wealth : [rB.cones.wealth.p50];
  const m = (wa.length === 1 || wb.length === 1) ? Math.max(wa.length, wb.length) : Math.min(wa.length, wb.length);
  const years = Math.max(wa[0] ? wa[0].length : 0, wb[0] ? wb[0].length : 0);
  const pct = (arr, q) => { const s2 = [...arr].sort((x, y) => x - y); return s2[Math.min(s2.length - 1, Math.floor(q * s2.length))]; };
  // An ISA a bought strategy holds aside is outside its test's wealth: added as the plan holds it (leftAtYear), so the
  // combined figure is everything both plans hold (sweep 20 Oct 2026 — it was left out of a ladder plan's side).
  const held = Math.max(0, +opts.heldA || 0) + Math.max(0, +opts.heldB || 0);
  // (wrap-up) each row is a calendar year from today: a plan still saving starts its run at its stop (startA / startB, the
  // years from today to its run's year 0), so the rows begin when the later run begins, each plan that many years into its
  // own run — the pots at the stop were said against this year. Both drawing now (no starts): year 0 is this year, as before.
  // (7.20.0) a run that began before today (a plan run as committed from a year 0 already behind it) has a negative start:
  // row c is its run's year c − start. The rows begin today at the earliest.
  const sA = Math.round(+opts.startA || 0), sB = Math.round(+opts.startB || 0);
  const c0 = Math.max(0, sA, sB);
  const lenA = wa[0] ? wa[0].length : 0, lenB = wb[0] ? wb[0].length : 0;
  const end = Math.max(lenA + sA, lenB + sB, years);
  const potFan = [];
  let ends = [];
  for (let c = c0; c < end; c++) {
    const vals = [];
    for (let i = 0; i < m; i++) { const a = bc(wa, i) || [], b = bc(wb, i) || []; vals.push((a[Math.min(c - sA, a.length - 1)] || 0) + (b[Math.min(c - sB, b.length - 1)] || 0) + held); }
    potFan.push({ year: c, p10: pct(vals, 0.10), p50: pct(vals, 0.50), p90: pct(vals, 0.90) });
    ends = vals;   // (7.21.0) what each sampled future holds in the last year: "After you both"'s sum to leave counts them
  }
  const pooled = pooledVerdict(rA, rB, sa, sb, n, opts, bc);
  return { runs: n, jointSuccess: n ? both / n : 0, successA: n ? okA / n : 0, successB: n ? okB / n : 0, independenceAssumed: n ? (okA / n) * (okB / n) : 0, potFan, ends: ends.map((v) => Math.round(v)), sampleFutures: m, byStrategy: true, pooled };
}

/** The gross-up on a share one plan pays for the other (its own bands are already in use: a quarter more, pessimistic). */
export const POOLED_TAX_UPLIFT = 1.25;

function pooledVerdict(rA, rB, sa, sb, n, opts, bc) {
  const fa = rA.futuresMc, fb = rB.futuresMc;
  const needA = Array.isArray(opts.needA) ? opts.needA : null, needB = Array.isArray(opts.needB) ? opts.needB : null;
  if (!fa || !fb || !needA || !needB || !n) return null;
  const rest = (need, from) => { let t = 0; for (let y = from; y < need.length; y++) t += Math.max(0, need[y] || 0); return t * POOLED_TAX_UPLIFT; };
  let ok = 0, coveredByA = 0, coveredByB = 0;
  // the ages each side's plan fell short at, in its own owner's years (7.12.0): never one list of two people's ages
  const shortAges = { a: [], b: [] };
  for (let i = 0; i < n; i++) {
    const a = !!bc(sa, i), b = !!bc(sb, i);
    if (a && b) { ok++; continue; }
    if (!a && !b) continue;
    const payer = a ? fa : fb, empty = a ? fb : fa, need = a ? needB : needA, startAge = a ? opts.startAgeB : opts.startAgeA;
    const off = Math.max(0, +(a ? opts.yearOffsetB : opts.yearOffsetA) || 0);   // the need is by plan year, the fail year by the run's
    const fy = bc(empty.failYear, i);
    // What the other plan must find: the income the cut plan left unpaid when its test says (a lean year or a smaller
    // income still pays most of it, 6.37.0), else all of its need from the year it was cut (an empty pot).
    const short = empty.unpaid ? bc(empty.unpaid, i) : null;
    const covered = fy == null || bc(payer.terminal, i) >= (short != null ? short * POOLED_TAX_UPLIFT : rest(need, fy + off));
    if (covered) { ok++; if (a) coveredByA++; else coveredByB++; if (fy != null && startAge > 0) shortAges[a ? 'b' : 'a'].push(startAge + fy); }
  }
  const sideOf = (ages) => {
    const sorted = [...ages].sort((x, y) => x - y);
    return { n: sorted.length, median: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null, earliest: sorted.length ? sorted[0] : null };
  };
  // shortA: futures where A's plan fell short and B's paid (A's ages); shortB the other way
  return { success: ok / n, coveredByA, coveredByB, shortA: sideOf(shortAges.a), shortB: sideOf(shortAges.b) };
}

/** The parts of a strategy result the couples table reads (what the worker sends back for each plan each way). */
export function compactStrategyResult(r) {
  if (!r) return null;
  if (!r.affordable) return { affordable: false, reason: r.reason || '', name: r.name };
  const w = (r.cones && r.cones.wealth) || {};
  return { affordable: true, name: r.name, ruin: r.ruin, terminal: r.terminal, n: r.n, cones: { wealth: { p10: w.p10 || [], p50: w.p50 || [] } } };
}

/**
 * Both plans through the ONE test (stressTestStrategy), paired future for future, each way — "each draws for their
 * own plan" and "drawing together" — with the pooled household verdict. `test(settings, cfg, id)` runs one plan (the
 * worker's or the page's planFromSettings + stressTestStrategy) and returns { r, p }.
 * @param {{ own: { settingsA, cfgA, settingsB, cfgB }, together: {…} }} ways
 * @param {{ own: { a: number[], b: number[] }, together: {…} }} needs   each plan's draw need by plan year, each way
 */
export function runHouseholdWays(ways, needs, idA, idB, test, starts = null) {
  // (wrap-up) the years from today to each run's year 0 (householdRun's offsets; a plan started earlier runs from today: 0)
  // (7.20.0) where each run starts, in years from this tax year: the plan's year 0 (startOffset) plus the plan years its run
  // starts after (p.yearOffset) — 0 for a plan run from today, the years to the stop for one still saving, negative for one
  // run as committed from a year 0 already behind it
  const out = {};
  for (const w of Object.keys(ways)) {
    const x = ways[w];
    const A = test(x.settingsA, x.cfgA, idA), B = test(x.settingsB, x.cfgB, idB);
    const startA = (starts ? +starts.a || 0 : 0) + yearOffsetOf(A.p), startB = (starts ? +starts.b || 0 : 0) + yearOffsetOf(B.p);
    const nd = (needs && needs[w]) || {};
    out[w] = {
      combined: (A.r.affordable && B.r.affordable) ? combineHouseholdStrategies(A.r, B.r, { needA: nd.a, needB: nd.b, startAgeA: A.p.startAge, startAgeB: B.p.startAge, heldA: heldIsaOf(A.p, idA), heldB: heldIsaOf(B.p, idB), yearOffsetA: yearOffsetOf(A.p), yearOffsetB: yearOffsetOf(B.p), startA, startB }) : null,
      rA: compactStrategyResult(A.r), rB: compactStrategyResult(B.r)
    };
  }
  return out;
}
