/**
 * Plan Document — the plan as it was when it was locked, kept as a historical yardstick.
 *
 * Built once at lock time (or on demand for a plan locked earlier) from the saved Stress settings,
 * the plan object the engines run (`planFromSettings`) and the strategy result (`stressTestStrategy`).
 * Plain JSON only: no functions, no samples (they are re-drawable but big), so it fits in the
 * scenario document and can be re-rendered and printed years later even if the engine has moved on.
 * `whereAmI` reads the document against today's date, the recorded months and the pots, and says
 * where in the plan the user stands.
 *
 * Pure module: no DOM, no storage.
 */
import { deriveTiming, describeTiming, taxYearLabel, taxYearKey, planYearOf, taxYearStartOf, monthsUntilMonth, pricesMonthOf } from './PlanTiming.js';
import { cleanSteps, amountAtAge, scheduleFromSteps } from './IncomeSchedule.js';
import { spPlanYearsOf } from './StatePensionStart.js';
import { incomeLayersRows } from '../ui/incomeLayersGraphic.js';
import { monthsOf } from './PaidYear.js';
import { targetMixForYear, equityGlideFromRisk } from './GlidepathService.js';
import { projectAccumulation, contributionBreakdown } from './AccumulationEngine.js';
import { saverReading, saverPotOf } from './SaverReading.js';
/** The monthly pot record the saver's reading reads (index.html's Saving tab writes it through potRecordOf and shows its
 *  ISA through recordIsaOf, so a box left blank reads as no figure on the table and in the strip alike; review of 6.22.0). */
export { potRecordOf, recordIsaOf } from './SaverReading.js';
import { chargesPctOf } from './Charges.js';
import { isaGrowthOf } from './IsaGrowth.js';
import { isaFundsDecide } from './IsaFunds.js';
import { proportions as holdingsProportions, pensionPotFromHoldings } from './Holdings.js';
import { holdingsLines, normaliseHoldings, normaliseWrapper, numOrNull } from './HoldingsRecord.js';
import { cleanParams } from './StrategyState.js';
import { GIA_DEFAULTS } from './TaxableSleeve.js';
import { ENGINE_VERSION } from '../strategies/version.js';
import { VERSION } from '../constants.js';
import { toAgeAsWritten, planToAgeOf } from './AgeConvention.js';
import { takenAgainstPlan } from './YearPlan.js';
import { takenThisYearOf } from '../reading/takenThisYear.js';
import { usesLadder } from './LadderYield.js';
import { wrapperFigure, monthOf, monthsBetween, heldCandidate, newestPart, heldCandidatesOf, heldTiesOf } from './DrawingPot.js';

// 2 (6.13.0): `holdingsAtLock` — what the person held when the plan was locked, from the holdings record —
// for every strategy; the accumulation path projects from the holdings record or the recorded pot today,
// never from the pots the strategy was tested on.
// 3 (6.22.0): `assumptions.isaGrowth` — how the plan's ISA and savings grow ('cash', 'invested', or null: the fixed 3% a
// plan locked before the choice runs at); and, for a plan locked while still saving, a saving path drawn on V7's
// saving-years engine (`accumulation.version` 3, services/SavingPath.js) — pension and ISA, 1,000 futures, the 1-in-10
// lines, in pounds of the day. Documents written before are never rewritten; services/SaverReading.js reads both kinds.
// (7.26.0, the same version: an added field, absent on a document written before) `pots.from` and `pots.asOf` — where the pots
// it was priced on came from ('record' | 'saving' | 'checkIn' | 'holdings' | 'typed' | 'plan') and their day; the view says
// them in the words every page uses (src/reading/potsFrom.js).
export const PLAN_DOCUMENT_VERSION = 3;
/**
 * The definition a document without `assumptions.success` was tested under (7.8.0; every document locked before it): the
 * share of futures that lasted to the plan's own age, counted, not weighted; its verdict and tone read at the bars of the
 * time (OneAnswer CHANCE_BARS), its words "count to {age}". A document keeps the words it was locked with.
 */
export const LEGACY_DEFINITION = Object.freeze({ weighted: false, bars: Object.freeze([90, 75, 50]), words: 'count to {age}' });
/** The definition a document was tested under: its own `assumptions.success`, else LEGACY_DEFINITION. */
export const definitionOf = (doc) => (doc && doc.assumptions && doc.assumptions.success && typeof doc.assumptions.success === 'object' ? doc.assumptions.success : LEGACY_DEFINITION);
/**
 * The age a definition says its plan was tested to, in the one convention both apps say from 7.9.0 (AgeConvention.planToAgeOf:
 * "to 97" = to the 97th birthday): `planTo.age` as written when `planTo.ageRule` says so; a 7.8.0 definition stored the age in
 * the plan's last year, and is read one on (the same run, the age said as every page says it now). Null without one.
 */
export const planToAgeOfDefinition = (def) => (def && def.planTo && typeof def.planTo === 'object' ? toAgeAsWritten(def.planTo.age, def.planTo.ageRule) : null);
/**
 * A result's "income guaranteed" as every page says it now (7.9.0: "to 97" = to the 97th birthday). The full gilt ladder's
 * "N by contract (every year bought today)" names the age the plan runs to; a result stored before 7.9.0 (a locked plan's
 * document) wrote the age in its last year, start + years − 1, and is said one on — read from the result's own plan, never
 * rewritten. Any other text, or a ladder's that already names the plan-to age, is said as stored.
 */
/**
 * (7.29.0; F1b) The ladder + rotation's rule for its later years, as the plan document says it: { need (rung → its year's
 * need), paysInMiddle (fewer than half the futures tested made the rotation), words(where) → the sentence } for a Gilt ladder
 * + rotation document whose rungs are stored, else null. The document's table (PlanDocumentView rotationRowsOf) and the
 * Review's "Today your plan holds" (reviewView planHoldsWords) say the one sentence. Read only.
 */
export function rotationRuleOf(doc) {
  const st = doc && doc.strategy;
  if (!st || st.id !== 'gilt-rotation' || !st.r || !st.r.plan || !Array.isArray(st.r.plan.years)) return null;
  const sig = st.r.signature || {};
  const need = new Map(st.r.plan.years.filter((y) => y && typeof y.from === 'string' && y.from.startsWith('rung-')).map((y) => [y.from, +y.need || 0]));
  const share = Number.isFinite(+sig.triggeredShare) ? +sig.triggeredShare : null;
  const paysInMiddle = share != null && share < 0.5;
  const cut = Number.isFinite(+sig.rotateCutAge) ? Math.round(+sig.rotateCutAge) : null;
  const fall = Number.isFinite(+sig.rotateTrigger) ? Math.round(+sig.rotateTrigger) : 30;
  const inTen = share == null ? '' : ' In the futures tested it was made in about ' + Math.round(share * 100) + ' in 100.';
  const words = (where = '') => (cut ? 'From age ' + (cut + 1) + ', each' : 'Each') + ' later year is paid by the rung bought for it'
    + where + ', unless shares fall ' + fall + '% below their high: then the rungs for those years are sold for shares, and those years are paid from the shares instead.' + inTen;
  return { need, paysInMiddle, words };
}

export function guaranteeSaid(r, p) {
  const t = r ? r.guaranteedToAge : undefined;
  if (!r || r.strategyId !== 'full-il-gilt' || typeof t !== 'string' || !p) return t;
  const m = /^(\d+) by contract \(every year bought today\)$/.exec(t);
  const start = +p.startAge, years = +p.durationYears;
  if (!m || !Number.isFinite(start) || !Number.isFinite(years) || !(years > 0)) return t;
  return +m[1] === planToAgeOf(start, years) - 1 ? planToAgeOf(start, years) + ' by contract (every year bought today)' : t;
}
export const CONTRACT_STRATEGIES = ['full-il-gilt', 'gilt-rotation', 'floor-the-schedule'];
export const DECISION_ASSUMED_CPI_FOR_RECORD = 0.04;   // = PlanLock.PLAN_OF_RECORD_CPI (not imported: PlanLock pulls in the repositories)

/** JSON-safe deep copy: functions and undefined dropped, NaN/Infinity → null. */
export function plainClone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));
}

/** The strategy result without the bulky/transient parts; still renders through strategyResultCard. */
export function trimResult(r) {
  if (!r) return null;
  const { samples, survivedMc, configs, histWindows, futuresMc, ...rest } = r;   // histWindows: the per-start history (6.24.0) and futuresMc: the per-future read-out (6.25.0) are read-outs of the runs, not part of the record
  return plainClone({ ...rest, configs: {} });
}

/** The plan object without its function-valued fields. */
export function trimPlan(p) {
  if (!p) return null;
  // `now` is a test/replay clock (planFromSettings { now }), never part of the saved plan; `shock`, `returnDragPct` and
  // `perFutureCuts` are a row of "Try the bad years" (7.9.0, lastsRun.rowPlanOf), a run's own, never a document's
  // `stopLives` (ruling 8): read again from the pots at the stop (`potAtRetirement.lives`, which the document keeps) on every run
  const { pnvCfg, yieldForYear, now, shock, returnDragPct, perFutureCuts, stopLives, ...rest } = p;
  return plainClone(rest);
}

/** Slope wording for a step (mirrors the settings editor). */
export function slopeLabel(st, hasNext) {
  if (st.glideToNext && hasNext) return 'glides to the next step';
  const d = +st.decline || 0;
  return d > 0 ? '−' + d + '% a year (real)' : 'level within the step';
}

/**
 * The income-shape layers from SETTINGS (not the form): what `incomeStaircaseSvg` needs, plus the
 * guaranteed floor per plan year. Twin of the on-form assembly in renderIncomeShapePreview.
 */
export function shapeLayersFromSettings(settings, timing = deriveTiming(settings), { budgetGross = 0, essentials = 0, now } = {}) {
  const s = settings || {};
  const ageNow = timing.shapeAgeNow || +s.shapeAgeNow || 57;
  const dur = Math.max(1, +s.duration || 35);
  const steps = cleanSteps(Array.isArray(s.incomeSteps) && s.incomeSteps.length ? s.incomeSteps : (s.baseSalary > 0 ? [{ fromAge: ageNow, amount: +s.baseSalary }] : []));
  // (7.36.0, one clock) the State Pension as the plan's test counts it, from the one reader (StatePensionStart.spPlanYearsOf):
  // its day (a saved date, else the day the plan's count of the person's age reaches its age), the plan year that day falls
  // in and that year's share by its weeks; one paid before the plan's first year whole from year 0 — never a whole-year
  // fallback of its own
  let sp = null;
  const py = spPlanYearsOf({ ...s, shapeAgeNow: ageNow, firstTaxYear: timing.firstTaxYear }, now);
  if (py.annual > 0 && Number.isFinite(py.startYear)) sp = { annual: py.annual, fromAge: ageNow + Math.max(0, py.startYear), firstYearRatio: py.firstRatio ?? 1 };
  const other = [];
  if (+s.other > 0) other.push({ annual: +s.other, fromAge: 0, toAge: 999, label: 'other income' });
  if (+s.dbAmount > 0) other.push({ annual: +s.dbAmount, fromAge: ageNow + (+s.dbStartYear || 0), toAge: 999, label: 'DB pension' });
  for (const r of (Array.isArray(s.extraIncomes) ? s.extraIncomes : [])) if (r && +r.annual > 0) other.push({ annual: +r.annual, fromAge: ageNow + (+r.startYear || 0), toAge: r.endYear == null ? 999 : ageNow + (+r.endYear), label: r.label || 'income stream' });
  const events = [];
  for (const w of (Array.isArray(s.windfalls) ? s.windfalls : [])) if (w && +w.amount > 0 && w.year != null) events.push({ age: ageNow + (+w.year), amount: +w.amount, label: w.label || 'lump sum', kind: 'in', wrapper: w.wrapper || 'cash' });
  for (const w of (Array.isArray(s.extraWithdrawals) ? s.extraWithdrawals : [])) if (w && +w.amount > 0 && w.year != null) events.push({ age: ageNow + (+w.year), amount: +w.amount, label: w.label || 'one-off spend', kind: 'out', years: +w.years || 1 });
  const floorVals = Array.from({ length: dur }, (_, y) => {
    const age = ageNow + y;
    let f = 0;
    if (sp && age >= sp.fromAge) f += sp.annual * (age === sp.fromAge ? sp.firstYearRatio : 1);
    for (const o of other) if (age >= o.fromAge && age <= o.toAge) f += o.annual;
    return Math.round(f);
  });
  return { steps, ageNow, horizonAge: ageNow + dur - 1, sp, other, events, floorVals, budgetGross, essentials };
}

/**
 * Per-plan-year rows: tax year, age, gross, who pays it, lump sums. Always from the plan's year 0 to its end. A plan run as
 * seen from today (p.yearOffset, 6.50.0) has its run's year k at plan year yearOffset + k, each a whole year (the run's
 * twelve months from the day of its pots carry that plan year's figures: PlanFromToday.js, "The run's years"), so the
 * current year's row is the run's year 0 and adds up as every other does; the years lived before it are rows of the
 * plan's own schedule, marked `lived` (nothing was run or bought for them).
 */
export function buildTimeline({ settings, timing, p, r, layers }) {
  const s = settings || {};
  const lived = p && p.yearOffset > 0 ? p.yearOffset : 0;
  const N = lived + Math.max(1, Math.min(45, p?.durationYears || +s.duration || 35));
  const startAge = timing.shapeAgeNow;
  let rows = [];
  try { if (r && p) rows = incomeLayersRows(r, p); } catch (e) { rows = []; }
  const windfalls = Array.isArray(s.windfalls) ? s.windfalls : [];
  const spends = Array.isArray(s.extraWithdrawals) ? s.extraWithdrawals : [];
  // The plan's own year-by-year income, for the years lived (a run as seen from today only).
  const sched = lived > 0 ? scheduleFromSteps(s, startAge) : null;
  const planGross = (y) => (Array.isArray(sched) && sched.length ? (+sched[Math.min(y, sched.length - 1)] || 0) : amountAtAge(layers.steps, startAge + y, +s.baseSalary || 0))
    + spends.filter((w) => w && +w.amount > 0 && w.year != null && y >= +w.year && y < +w.year + Math.max(1, +w.years || 1)).reduce((t, w) => t + (+w.amount), 0);
  const out = [];
  for (let y = 0; y < N; y++) {
    const age = startAge + y;
    const k = y - lived;   // the run's year
    // the run's year for the months it has (services/PaidYear.js): a part first year says its months' figure, as its cone does
    const gross = k < 0 ? planGross(y)
      : ((p?.needByYear && p.needByYear[k] != null) ? p.needByYear[k]
      : (Array.isArray(p?.targetSchedule) && p.targetSchedule[k] != null ? p.targetSchedule[k] + ((p.otherIncomeByYear && p.otherIncomeByYear[k]) || 0)
      : amountAtAge(layers.steps, age, +s.baseSalary || 0))) * (p ? monthsOf(p, k) : 12) / 12;
    const lr = (k >= 0 && rows[k]) || {};
    const sp = lr.sp ?? ((layers.sp && age >= layers.sp.fromAge) ? layers.sp.annual * (age === layers.sp.fromAge ? layers.sp.firstYearRatio : 1) : 0);
    const other = lr.otherPure ?? lr.other ?? layers.other.reduce((t, o) => t + (age >= o.fromAge && age <= o.toAge ? o.annual : 0), 0);
    const yr = (k >= 0 && r?.plan?.years?.[k]) || null;
    // (7.39.0) a year before the pension opens: nothing from the pension (no contract, no market), what the money outside it pays
    // and what is not paid, as the plan counts them (p.pensionLock, the pounds of the year's months); the other income without the
    // ISA that pays it (planFromSettings reads it as other income in those years)
    const L = p && p.pensionLock;
    const closed = L && k >= 0 && k < (+L.years || 0) && Array.isArray(L.paid) ? { paid: Math.max(0, +L.paid[k] || 0), unpaid: Math.max(0, +(L.unpaid && L.unpaid[k]) || 0) } : null;
    // (7.39.0) the year the pension opens in: its months from then are paid as any open month, never more than their need (the
    // run's middle future can pay more of the closed months from the ISA than the plan counts, its ISA having grown; that is not
    // the pension's). A bought way's figure is the year's need less the other income, so what its closed months leave unpaid is
    // taken out of it
    const mk = closed && Array.isArray(L.months) && p ? monthsOf(p, k) : 0;
    const open = closed && mk > 0 && +L.months[k] < mk;
    out.push({
      y, taxYear: taxYearLabel(timing.firstTaxYear + y), age,
      gross: Math.round(gross), sp: Math.round(sp), other: Math.round(closed ? Math.max(0, other - closed.paid) : other), lump: Math.round(lr.lump || 0),
      contract: closed ? (open ? Math.round(Math.max(0, (lr.contract || 0) - closed.unpaid)) : 0) : Math.round(lr.contract || 0), market: closed ? (open ? Math.round(Math.min(lr.market || 0, Math.max(0, gross - sp - other - (lr.lump || 0) - closed.unpaid - (lr.contract ? Math.max(0, (lr.contract || 0) - closed.unpaid) : 0)))) : 0) : Math.round(lr.market || 0),
      ...(closed ? { closedPaid: Math.round(closed.paid), closedUnpaid: Math.round(closed.unpaid), ...(open ? { closedPart: true } : {}) } : {}),
      lumpIn: lumpsInOf(windfalls, y),
      lumpOut: spends.filter((w) => w && +w.amount > 0 && w.year != null && y >= +w.year && y < +w.year + Math.max(1, +w.years || 1)).map((w) => ({ label: w.label || 'One-off spend', amount: +w.amount / Math.max(1, +w.years || 1) })),
      cashYear: yr ? yr.from === 'cash' : false,
      source: yr ? (yr.from === 'cash' ? 'cash' : yr.from === 'none' ? 'uncovered' : yr.from) : null,
      ...(k < 0 ? { lived: true } : {})
    });
  }
  return out;
}

/** The lump sums a plan's settings bring in at plan year `y` (a document's timeline row `lumpIn`; measureDocOf reads them too). */
function lumpsInOf(windfalls, y) {
  return (Array.isArray(windfalls) ? windfalls : []).filter((w) => w && +w.amount > 0 && +w.year === y).map((w) => ({ label: w.label || 'Lump sum', amount: +w.amount, wrapper: w.wrapper || 'cash' }));
}

/** The ISA and taxable account a plan is priced with, and how its ISA is drawn (a document's `pots`; measureDocOf reads them too). */
function pricedPotsOf(settings, params) {
  const s = settings || {};
  return { isa: Math.round(params.sippTotal > 0 ? (+params.isaTotal || 0) : (+s.isaBalance || 0)), gia: Math.round(+s.taxableStart || 0), isaPolicy: s.isaDrawdownStrategy || null };
}

/**
 * (7.25.1) For a plan with no plan document, the few parts of one that say which accounts its pots are counted in (bandMeasure)
 * and when its first tax year is: the way of drawing, the ISA and taxable account it is priced with, how its ISA is drawn, its
 * diversifiers and the years its lump sums arrive, each as buildPlanDocument would write it from the same settings. Never
 * stored and never a document: only potsAsRecorded and bandMeasure read it.
 * @param {object} settings  the Stress settings as read (PlanReading.effectiveStressSettings)
 */
export function measureDocOf(settings, now = new Date()) {
  const s = settings || {};
  const timing = deriveTiming(s, now);
  const strategyId = s.strategyId || 'pots-and-valves';
  const params = cleanParams(strategyId, s.strategyParams);
  const windfalls = Array.isArray(s.windfalls) ? s.windfalls : [];
  const years = [...new Set(windfalls.filter((w) => w && +w.amount > 0 && Number.isInteger(+w.year) && +w.year >= 0).map((w) => +w.year))].sort((a, b) => a - b);
  return {
    timing: { mode: timing.mode, firstTaxYear: timing.firstTaxYear },
    strategy: { id: strategyId },
    pots: { ...pricedPotsOf(s, params), allocation: { diversifierStart: +s.diversifierStart || 0 } },
    timeline: years.map((y) => ({ y, lumpIn: lumpsInOf(windfalls, y) }))
  };
}

/** Target mix by plan year for the pot strategies (a contract strategy holds its ladder instead). */
export function buildTargetMix(settings, N) {
  const s = settings || {};
  const pot = (+s.equityMin || 0) + (+s.bondMin || 0) + (+s.cashTarget || 0);
  if (!(pot > 0)) return [];
  const alloc = { equity: s.equityMin / pot, bond: s.bondMin / pot, cash: s.cashTarget / pot, equityGlide: s.equityGlideEnabled ? equityGlideFromRisk(s.equityMin, s.bondMin) : undefined };
  const out = [];
  for (let y = 0; y < N; y += (y < 5 ? 1 : 5)) { const m = targetMixForYear(alloc, y, N); out.push({ y, equity: Math.round(m.equity * 100), bond: Math.round(m.bond * 100), cash: Math.round(m.cash * 100) }); }
  return out;
}

/**
 * The locked accumulation path (6.7.0): for a plan that starts later, the pot projected from today's
 * holdings and contributions to the start — the track a saver is read against each month.
 * `holdings` is the holdings record (or its lines): the pension pot is its SIPP total, else the Accumulation
 * planner's "pot today", else NULL — never equityMin+bondMin+cashTarget, which are the pots the strategy was
 * TESTED on, not what the person holds (6.13.0). With no pot the block records the gap (`potNow: null`,
 * empty `path`) so the document and the where-am-I strip can say "record your pot".
 * @returns {null | { startAge, retireAge, years, potNow, totalMonthly, mixRealReturn, mixText, path: rows }}
 */
export function buildAccumulationPath({ settings = {}, timing, accumulation = null, holdings = null } = {}) {
  if (!timing || timing.mode !== 'future' || !(timing.currentAge > 0)) return null;
  const a = accumulation || {};
  const lines = holdingsLines(holdings);
  const prop = lines.length ? holdingsProportions(lines) : null;
  const fromLedger = pensionPotFromHoldings(lines);
  const potNow = fromLedger > 0 ? fromLedger : (+a.potNow > 0 ? +a.potNow : null);
  let totalMonthly = 0;
  try { if (+a.netMonthly > 0 || +a.employerMonthly > 0) totalMonthly = contributionBreakdown({ netMonthly: +a.netMonthly || 0, salary: +a.salary || 0, schemeType: a.schemeType || 'ras', employerMonthly: +a.employerMonthly || 0 }).totalMonthly || 0; } catch (e) { totalMonthly = 0; }
  if (!(totalMonthly > 0) && prop && prop.contributions.monthly > 0) totalMonthly = prop.contributions.monthly;
  const years = Math.max(0, timing.shapeAgeNow - timing.currentAge);
  const mixRealReturn = prop && prop.total > 0 ? prop.expectedReal : null;
  // The plan's fund and platform charges (6.19.0): taken off the path monthly; on the "your mix" line they replace the
  // holdings' own fund charges. Recorded beside the path (absent on a document built before 6.19.0).
  const chargesPct = chargesPctOf(settings);
  if (potNow == null) {
    return plainClone({ startAge: timing.currentAge, retireAge: timing.shapeAgeNow, years, potNow: null, potSource: null, totalMonthly: Math.round(totalMonthly), mixRealReturn: null, mixText: null, chargesPct, path: [] });
  }
  const rows = projectAccumulation({ currentAge: 0, retirementAge: years, potNow, totalMonthly, escalationPct: +a.escalationPct || 0, mixRealReturn, chargesPct, mixOcf: mixRealReturn != null ? prop.weightedOcf : null });
  return plainClone({
    startAge: timing.currentAge, retireAge: timing.shapeAgeNow, years, potNow: Math.round(potNow), potSource: fromLedger > 0 ? 'holdings' : 'accumulation', totalMonthly: Math.round(totalMonthly), mixRealReturn, chargesPct,
    mixText: prop ? (Math.round(prop.buckets.shares * 100) + '% shares · ' + Math.round(prop.buckets.bonds * 100) + '% bonds · ' + Math.round((prop.buckets.diversifiers || 0) * 100) + '% diversifiers · ' + Math.round(prop.buckets.cash * 100) + '% cash') : null,
    path: rows.map((r) => ({ year: r.year, age: timing.currentAge + r.year, potLow: Math.round(r.potLow), potMid: Math.round(r.potMid), potHigh: Math.round(r.potHigh), ...(r.potMix != null ? { potMix: Math.round(r.potMix) } : {}), contributedToDate: Math.round(r.contributedToDate) }))
  });
}

/**
 * Build the document.
 * @param {object} a  { planName, settings (Stress), p (planFromSettings), r (stressTestStrategy, optional),
 *                      lockedAt, lockedBy, budgetGross, essentials, giltPricesAsOf, journey, accumulation, heldAtLock,
 *                      holdings (the holdings record — what the person holds, see HoldingsRecord.js), now,
 *                      savingPath (6.22.0: the saving path already drawn on V7's engine — services/SavingPath.js, which the
 *                      lock loads on demand so this module stays pure and light; absent → the FCA path, as before) }
 */
export function buildPlanDocument({ planName = 'My plan', settings = {}, p = null, r = null, lockedAt = null, lockedBy = null, budgetGross = 0, essentials = 0, giltPricesAsOf = null, journey = [], accumulation = null, holdings = null, now = new Date(), savingPath = undefined, success = null, potsSource = null, priced = null, heldAtLock = null } = {}) {
  const timing = deriveTiming(settings, now);
  const H = normaliseHoldings(holdings);   // absent → the empty record; never the Stress tester's fund list
  const layers = shapeLayersFromSettings(settings, timing, { budgetGross, essentials, now });
  // A plan run as seen from today (6.50.0): its run, cones and ladder start at plan year `lived`, on the pots entered today.
  const lived = p && p.yearOffset > 0 ? p.yearOffset : 0;
  const N = lived + Math.max(1, Math.min(45, p?.durationYears || +settings.duration || 35));
  const strategyId = r?.strategyId || settings.strategyId || 'pots-and-valves';
  const contract = CONTRACT_STRATEGIES.includes(strategyId);
  // The active strategy's OWN keys only (6.13.0): a sippTotal left behind by a deselected ladder must never size a
  // Pots & Valves document — it runs on the allocation and has no mini-pot.
  const params = cleanParams(strategyId, settings.strategyParams);
  const potToday = (params.sippTotal > 0) ? +params.sippTotal : ((+settings.equityMin || 0) + (+settings.bondMin || 0) + (+settings.cashTarget || 0) + (+settings.diversifierStart || 0));
  const steps = layers.steps.map((st, i) => ({
    fromAge: +st.fromAge, taxYear: taxYearLabel(timing.firstTaxYear + (+st.fromAge - timing.shapeAgeNow)),
    amount: Math.round(+st.amount), decline: +st.decline || 0, glideToNext: !!st.glideToNext, slope: slopeLabel(st, i < layers.steps.length - 1)
  }));
  return plainClone({
    version: PLAN_DOCUMENT_VERSION,
    createdAt: now.toISOString(),
    appVersion: VERSION, engineVersion: ENGINE_VERSION,
    planName, lockedAt: lockedAt || now.toISOString(), lockedBy: lockedBy || 'locked from Stress settings',
    // A plan run from a later plan year (lived > 0): the months of that year gone are the run's, from the day of its pots —
    // the lock's day, which a document written later must keep (PlanFromToday.lockedPotsAsOf reads them with pots.asOfPlanYear).
    // (7.26.0) a draft whose pots are what is held, run from the figure's month in year 0 (PlanFromToday.heldPotsAsOf): that
    // month, which a locked plan is read from afterwards (lockedPotsAsOf), as a document locked in a later plan year does
    timing: { ...timing, ...(lived > 0 ? { monthsIntoYear: Math.max(0, Math.min(11, Math.round(+p.monthsIntoYear || 0))) } : heldDayIn(settings) ? { monthsIntoYear: Math.max(0, Math.min(11, Math.round(+settings.potsAsOf.monthsIntoYear || 0))) } : {}), text: describeTiming(timing, settings, now), currentAgeAsOf: settings.currentAgeAsOf || null },
    journey: Array.isArray(journey) ? journey.map((j) => ({ stage: j.stage, label: j.label, at: j.at, ...(j.note ? { note: j.note } : {}) })) : [],
    // null unless retiring later (6.7.0); drawn on V7's saving-years engine when the caller has it (6.22.0)
    accumulation: savingPath !== undefined && timing.mode === 'future' ? savingPath : buildAccumulationPath({ settings, timing, accumulation, holdings: H.lines }),
    // What the person HELD when the plan was locked (6.13.0) — every strategy; the Transition tool's baseline.
    holdingsAtLock: { updatedAt: H.updatedAt, source: H.source, lines: H.lines },
    steps,
    layers: { sp: layers.sp, other: layers.other, events: layers.events, floorVals: layers.floorVals, ageNow: layers.ageNow, horizonAge: layers.horizonAge, budgetGross, essentials },
    timeline: buildTimeline({ settings, timing, p, r, layers }),
    pots: {
      sipp: Math.round(potToday), ...pricedPotsOf(settings, params), taxableMix: settings.taxableMix || null,
      // (7.26.0) where the pots it was priced on came from and their day: a month recorded ('record'), a saving record
      // ('saving'), a check-in, What you hold ('holdings'), a figure typed with its day ('typed'), or the figures typed into the
      // plan with no day ('plan'). Absent on every document written before (and on a saver's, priced on the pots at the stop).
      ...(potsSource && potsSource.from ? { from: String(potsSource.from), ...(potsSource.asOf ? { asOf: String(potsSource.asOf) } : {}) } : {}),
      potAtRetirement: settings.potAtRetirement || null,
      // The plan year the pots above belong to (6.50.0): a plan locked in its year N was run from today's pots, so its
      // band's year 0 is plan year N (potReading). Absent = 0: every document locked in year 0 or before. 0, written: a
      // retired plan whose pots a reader placed in a plan year already begun (`potsAsOf`: one that says when work stopped,
      // or carries a closed plan on, locked in its year 0 after its 6 April — 6.51.0): its months of year 0 from the
      // lock's day are spread from that day (PlanFromToday.lockedPotsAsOf, LadderPosition's potsDay).
      ...(lived > 0 ? { asOfPlanYear: lived } : potsInYear0(settings, timing) || heldDayIn(settings) ? { asOfPlanYear: 0 } : {}),
      // The allocation the strategy was TESTED on. `taggedFunds` is the Stress tester's "funds to test" list —
      // a strategy input, not a record of holdings (those are `holdingsAtLock`).
      allocation: { equityMin: +settings.equityMin || 0, bondMin: +settings.bondMin || 0, cashTarget: +settings.cashTarget || 0, diversifierStart: +settings.diversifierStart || 0, allocMode: settings.allocMode || null, taggedFunds: (settings.taggedFunds || []).map((f) => ({ name: f.name ?? null, ticker: f.ticker ?? null, value: +f.value || 0, wrapper: f.wrapper || null })) }
    },
    strategy: { id: strategyId, name: r?.name || strategyId, params: { ...params }, contract, r: trimResult(r), p: trimPlan(p) },
    targetMix: contract ? [] : buildTargetMix(settings, N),
    assumptions: {
      spStartDate: settings.spStartDate || null, spWeeklyAmount: +settings.spWeeklyAmount || 0,
      pa: +settings.pa || 12570, brl: +settings.brl || 50270, hrl: +settings.hrl || 125140, taxMode: settings.taxMode || 'inflates',
      cpiDecision: DECISION_ASSUMED_CPI_FOR_RECORD, duration: N, firstTaxYear: timing.firstTaxYear,
      // A ladder's cash years are its only cash (7.4.2): a document written before may also carry the extra cash it set
      // aside, which every reader now ignores.
      cashYears: params.cashYears ?? null, giltPricesAsOf: giltPricesAsOf || (r?.plan ? now.toISOString().slice(0, 10) : null),
      // A gilt ladder's money left over in shares (6.35.0); absent = kept, holding its value (every document before it).
      // On the ladder + rotation it also pays a rotated year the sleeve cannot (in shares from 6.36.0, kept from 6.37.0);
      // an earlier document has no spareFillsCuts and reads as it was locked (never drawn).
      ...(params.spareGrowth ? { spareGrowth: true } : {}),
      // 7.8.0: the definition the plan was tested under (the plan run's successOf, lastsRun.js, worked out from the live result
      // before trimResult drops its futures): the level, its lines, the age tested to, the age the futures were followed on
      // to, the weighted and fixed-age figures, the table. Absent — every document before, and every one while
      // SUCCESS.weighted is false — means LEGACY_DEFINITION: 9 in 10, to a fixed age, unweighted. Inside the lock's one
      // write, with no version bump: no reader before 7.8.0 reads it.
      ...(success && typeof success === 'object' ? { success: plainClone(success) } : {}),
      // Only where there is a block to rotate: with nothing above the cut age the test is the full ladder's (no cut years).
      ...(strategyId === 'gilt-rotation' && r?.signature?.soldRungs > 0 && (params.spareGrowth || r.signature.spare > 0) ? { spareFillsCuts: true } : {}),
      // Fund and platform charges the plan's figures were worked out at, percent a year (6.19.0). A document locked
      // before 6.19.0 has no key: its figures were worked out without charges.
      chargesPct: chargesPctOf(settings),
      // How the ISA and savings grow (6.22.0): 'cash', 'invested', or null — the fixed 3% a year of a plan without the
      // choice. `isaFromFunds`: the ISA funds in the list of funds to test decide instead. A document written before
      // 6.22.0 has no key: its ISA grew at a fixed 3% a year.
      isaGrowth: isaGrowthOf(settings), ...(isaFundsDecide(settings) ? { isaFromFunds: true } : {})
    },
    // (7.32.0) a lock made in the plan's drawing years was priced from its day (src/reading/lockFromToday.js pricedOf): the day, the
    // tax year it starts in, the payments left in it, the years after, and what the records show was taken before. Absent on every
    // other document, which reads as it always did
    ...(priced && typeof priced === 'object' ? { priced: plainClone(priced) } : {}),
    // a lock tested on what is held that day (src/reading/heldAtLock.js): what was held, by kind and against the plan's ladder,
    // and the count on it beside the count as the plan holds. Absent on every other document, which reads as it always did
    ...(heldAtLock && typeof heldAtLock === 'object' ? { heldAtLock: plainClone(heldAtLock) } : {}),
    decisionRun: {
      year0: taxYearLabel(timing.firstTaxYear), contract,
      monthlyAsks: contract ? ['Gilt ladder value (unpaid rungs)', 'Cash, including the money-market fund', ...(params.spareGrowth ? ['The money left over in shares (as equity)'] : []), 'ISA balance', 'Taxable account (GIA), if any']
        : ['Equity funds', 'Bond funds', 'Cash', 'Diversifiers, if any', 'ISA balance', 'Taxable account (GIA), if any']
    }
  });
}

/** A draft's pots read as what is held, placed in a plan year by the figure's day (PlanFromToday.heldPotsAsOf, 7.26.0). */
const heldDayIn = (settings) => !!(settings && settings.potsAsOf && typeof settings.potsAsOf === 'object' && typeof settings.potsAsOf.day === 'string');

/**
 * Do a retired plan's pots belong to its year 0 already begun (6.51.0)? A reader says so with `potsAsOf` on the settings
 * (PlanFromToday: a plan that says when work stopped, or carries a closed plan on, after its year 0's 6 April); a saver's
 * never do. Until 7.4.2 the run carried this as a flag of its own, set by the same test on the same settings.
 */
export function potsInYear0(settings, timing) {
  return !!(settings && settings.potsAsOf) && !!timing && timing.mode !== 'future';
}

/** The strategies whose band is "all pots": the Pots & Valves engine's SIPP + ISA + taxable account (stressTest pnvRun). */
export const POT_STRATEGIES = ['pots-and-valves', 'buckets-in-order'];
/**
 * The strategies whose band holds the gilts as held to repay (stressTest fullGiltTest / rotationTest: each unpaid rung
 * rising from its cost to what it pays, yields unchanged — at cost in documents locked before 6.34.0), where the Decision
 * record holds their market value. The two are not the same measure and the band is flat, so the strip gives no verdict
 * on these (6.20.1). The other ladder strategies value the unpaid rungs on the plan's own yield curve at each year
 * (ladderPvAt), next to a market sleeve whose spread dominates the band.
 */
export const RUNGS_HELD_TO_PAY = ['full-il-gilt', 'gilt-rotation'];

/**
 * Which accounts the plan's wealth band counts at a plan year (6.20.1). Read from the stored document only.
 *  - Pots & Valves / Buckets: SIPP + ISA + taxable account (`potByYear + isaByYear`; a held ISA still sits in it).
 *  - Every bought strategy: the growth part + the unpaid rungs, bought from SIPP + ISA — the ISA only when it is not
 *    held aside (`availablePot`) — plus any lump sum not yet spent (`windfallCarryByYear`, the taxable account too).
 *  - The diversifier sleeve is in a Pots & Valves band; the Decision record does not keep its value.
 * An account counts when the plan was priced with money in it, or a lump sum it routes there has arrived by `planYear`
 * (a cash lump: the first £20,000 to an ISA not held aside, the rest to the taxable account — routeWindfall).
 * Not visible from the document: an ISA built only by band-fill recycling or a PCLS switch (both opt-in).
 * @returns {{ strategyId, potsStrategy, isa: boolean, gia: boolean, diversifiers: boolean, isaLeftOut: boolean }}
 */
export function bandMeasure(doc, { planYear = 0 } = {}) {
  const d = doc || {};
  const strategyId = d.strategy?.id || 'pots-and-valves';
  const potsStrategy = POT_STRATEGIES.includes(strategyId);
  const P = d.pots || {};
  const held = P.isaPolicy === 'hold';
  const isaInBand = potsStrategy || !held;
  const arrived = (Array.isArray(d.timeline) ? d.timeline : []).filter((r) => r && +r.y <= planYear).flatMap((r) => (Array.isArray(r.lumpIn) ? r.lumpIn : []));
  let isaLump = false, giaLump = false;
  for (const l of arrived) {
    const w = String(l.wrapper || 'cash').toLowerCase(), amt = +l.amount || 0;
    if (w === 'pension' || w === 'sipp' || !(amt > 0)) continue;
    if (w === 'isa') isaLump = true;
    else if (w === 'gia') giaLump = true;
    else if (held) giaLump = true;
    else { isaLump = true; if (amt > GIA_DEFAULTS.ISA_ALLOWANCE) giaLump = true; }
  }
  const isaPriced = (+P.isa || 0) > 0;
  return {
    strategyId, potsStrategy,
    isa: isaInBand && (isaPriced || isaLump),
    gia: (+P.gia || 0) > 0 || giaLump,
    diversifiers: potsStrategy && (+P.allocation?.diversifierStart || 0) > 0,
    isaLeftOut: !isaInBand && isaPriced   // a bought plan with its ISA held aside: neither side counts it
  };
}

/** Plan year of a month (April opens the tax year — as planYearOf reads a 'YYYY-MM' record), and months into it. */
const planYearAt = (at, fty) => (at.m >= 4 ? at.y : at.y - 1) - fty;
// April 0 … March 11: the months already paid before a record's own. A record's month, not a date: all of April is 0
// (PlanTiming.taxYearMonthsGone, read from a date, counts 1–5 April as the year before's 11 — the only days they differ).
const monthsIntoTaxYear = (at) => (at.m + 8) % 12;

/**
 * How far prices have moved from the start of the plan to month `at` (6.20.1): the factor that turns a pot in that
 * month's pounds into the plan's own pounds. Every band the engines draw is in prices at the start of the plan
 * ("today's money": SimulationEngine divides potByYear and isaByYear by cumInf; the ladder bands are real), while a
 * pot read off a platform is in the pounds of its month.
 * The chain is the Decision tool's own (legacyDecision glidepathsForYear), so the strip and the monthly figures agree:
 * plan year y is in prices Π (1 + CPI of tax year firstTaxYear + i) for i < y — the CPI entered for that tax year in
 * the Decision tool, else the plan's assumption (`assumptions.cpiDecision`, 4%); a blank or 0 reads as not entered,
 * as it does there. Within a year, the year's CPI for the months gone. A month before year 0 is at the starting
 * prices (factor 1), as the Decision tool and the engines treat it.
 * @param {object} taxYears  the Decision tool's tax-year set-ups ({ 'YY/YY': { cpi } }), or null
 * @returns {{ factor, assumed, years: [{ taxYear, cpi, entered, share }] }}
 */
/**
 * The month ('YYYY-MM') the plan's figures are in, as its document holds them: the lock's month for a document locked in a later
 * plan year, else April of its first tax year; null when unknown. The one label (PlanTiming.pricesMonthOf), from the document.
 */
export function pricesMonthKeyOf(doc) {
  const fty = +(doc && doc.timing && doc.timing.firstTaxYear);
  if (!(Number.isFinite(fty) && fty > 2000)) return null;
  const asOf = doc && doc.pots && +doc.pots.asOfPlanYear > 0 ? Math.round(+doc.pots.asOfPlanYear) : 0;
  if (asOf > 0 && doc.lockedAt && /^\d{4}-\d{2}/.test(String(doc.lockedAt))) return String(doc.lockedAt).slice(0, 7);
  return pricesMonthOf(fty, fty, null);
}

export function pricesSinceStart(doc, at, taxYears = null) {
  const assumed = +doc?.assumptions?.cpiDecision > 0 ? +doc.assumptions.cpiDecision : DECISION_ASSUMED_CPI_FOR_RECORD;
  const fty = +doc?.timing?.firstTaxYear;
  const m = monthOf(at);
  const out = { factor: 1, assumed, years: [] };
  if (!m || !Number.isFinite(fty)) return out;
  const pY = planYearAt(m, fty);
  const frac = monthsIntoTaxYear(m) / 12;
  const T = taxYears && typeof taxYears === 'object' ? taxYears : {};
  // A document locked in its plan year N (pots.asOfPlanYear, 6.50.0) was run in the pounds of the day it was locked,
  // `timing.monthsIntoYear` months into that year: prices count from there.
  const from = Math.max(0, +doc?.pots?.asOfPlanYear || 0);
  const gone = from > 0 ? Math.max(0, Math.min(11, +doc?.timing?.monthsIntoYear || 0)) / 12 : 0;
  for (let i = from; i <= pY; i++) {
    const share = (i < pY ? 1 : frac) - (i === from ? gone : 0);
    if (!(share > 0)) break;
    const key = taxYearKey(fty + i);
    const entered = +(T[key] && T[key].cpi) || 0;
    const cpi = entered || assumed;
    out.factor *= Math.pow(1 + cpi, share);
    out.years.push({ taxYear: key, cpi, entered: !!entered, share });
  }
  return out;
}

/**
 * The pot to set against the band (6.20.1): the same accounts the band counts, at a known date.
 * `potsToday` (a figure the caller has already made like the band, in today's pounds) is taken as given; else the pots as last
 * recorded (potsAsRecorded, the one reader of them).
 */
function potLikeTheBand(doc, { today, history, potsToday, holdings, held }) {
  if (potsToday != null) {
    const t = today.toISOString().slice(0, 10), at = monthOf(today);
    return { source: 'today', asOf: t, at, pension: Math.round(+potsToday), parts: [{ key: 'all', value: +potsToday, source: 'today', asOf: t }], missing: [], measure: bandMeasure(doc, { planYear: planYearAt(at, +doc.timing.firstTaxYear) }) };
  }
  return potsAsRecorded(doc, { today, history, holdings, held });
}

/**
 * The pots as last recorded (7.25.1: ONE reader, which needs no plan document): each account the plan counts, with where its
 * figure came from and its month. whereAmI's pot reading takes its parts from here, and so do the Review, This period and
 * every test "from today's figures" (PlanReading.potsAsRecordedFor), with or without a document.
 * `of` is the plan document, or, for a plan with none, measureDocOf(its settings): only which accounts the plan counts
 * (bandMeasure) and its first tax year are read from it.
 * The figures come from dated candidates (services/DrawingPot.js): the month records (the newest pot record's pension, by
 * class where it holds them, and taxable account; the newest typed ISA) and What you hold (the plan's statement `held`, else
 * its saved list). ONE rule for every account: the newest dated figure wins. A tie of months goes to the record for the
 * pension and the taxable account, and to What you hold for the ISA; on a Pots & Valves plan holding diversifiers What you
 * hold wins a tie for the pension and the taxable account too. A record that keeps its classes keeps its gold and trend, in
 * its pension (7.35.0: DrawingPot.recordPensionOf, `sleeveIn`); when a record made before records kept them wins the pension,
 * the diversifiers held are added beside it with their own date. A figure the plan counts and nobody has given is listed in `missing`.
 * An ISA the plan keeps aside is no part of the pots set against the band; its newest dated figure is `isaAside` (absent with none).
 * @returns {{ source: 'record'|'holdings'|null, asOf, at, pension, parts: [{ key, value, source, asOf }], missing, measure, isaAside? }}
 */
export function potsAsRecorded(of, { today, history, holdings, held = undefined, more = [], recordsWrittenBy = null }) {
  const measureAt = (at) => bandMeasure(of, { planYear: planYearAt(at, +of.timing.firstTaxYear) });
  const diversifiers = bandMeasure(of).diversifiers;   // a property of the plan, not of the year
  const heldNow = heldCandidate({ held, holdings });
  const candidates = heldCandidatesOf({ history, heldNow, more, recordsWrittenBy });
  const { recordTie, isaTie } = heldTiesOf(diversifiers);
  const missing = [], extra = [];
  const pen = newestPart(candidates, 'pension', recordTie);
  const source = pen ? pen.from : null, asOf = pen ? pen.asOf : null;
  // a record that keeps its classes (7.15.0 on) keeps its gold and trend, in its pension already (`sleeveIn`, none when it
  // held none); one made before records kept them takes What you hold's beside it
  if (pen && source === 'record' && diversifiers && !(pen.part && (pen.part.sleeveIn > 0 || (pen.part.byClass && typeof pen.part.byClass === 'object')))) {
    const div = heldNow && heldNow.parts.diversifiers;
    if (!div) missing.push('diversifiers');
    else if (div.value > 0) extra.push({ key: 'diversifiers', value: div.value, source: 'holdings', asOf: div.asOf !== undefined ? div.asOf : heldNow.asOf });
  }
  const at = monthOf(asOf) || monthOf(today);
  const measure = measureAt(at);
  if (source == null) return { source: null, asOf: null, at, pension: null, parts: [], missing: ['pension'], measure };
  const parts = [{ key: 'pension', value: pen.value, source, asOf }, ...extra];
  for (const [key, tieTo] of [['isa', isaTie], ['gia', recordTie]]) {
    if (!measure[key]) continue;
    const x = newestPart(candidates, key, tieTo);
    if (x) parts.push({ key, value: x.value, source: x.from, asOf: x.asOf });
    else missing.push(key);
  }
  // an ISA the plan keeps aside (bandMeasure `isaLeftOut`): no part of the pot set against the band, but still what the person
  // holds — its newest dated figure by the same rule, said beside the pots and counted in the test's own start (`isaAside`)
  let isaAside = null;
  if (measure.isaLeftOut) { const x = newestPart(candidates, 'isa', isaTie); if (x && x.asOf) isaAside = { value: x.value, source: x.from, asOf: x.asOf }; }
  // (7.27.0) a ladder held to pay whose newest figure says the pension holds shares or other holdings beside the gilts and the
  // cash (a record or a statement by class): said by the pot's words, which then speak of the plan's gilts, not the figure's
  const k = pen.part && pen.part.byClass && typeof pen.part.byClass === 'object' ? pen.part.byClass : null;
  const beyondGilts = !!k && RUNGS_HELD_TO_PAY.includes(measure.strategyId) && ((+k.shares || 0) >= 0.5 || (+k.other || 0) >= 0.5);
  return { source, asOf, at, pension: Math.round(pen.value), parts, missing, measure, ...(beyondGilts ? { beyondGilts: true } : {}), ...(isaAside ? { isaAside } : {}) };
}

/**
 * The plan's band at a point in plan year `yi`, `frac` of the way through it. Plan year y's figure is its START
 * (stressTest: every engine records its wealth when the year opens), so within a year the median moves on a straight
 * line towards the next year's start as the year's income is paid out. The spread either side does not: market spread
 * grows roughly with the square root of time, so the distance of each line from the median is drawn on a square-root
 * time scale between the two years — in year 0, where every line starts at the same figure, the distance is next
 * year's times √frac (a straight line there made the first months' band far too narrow and read a normal two-month
 * dip as "below the 1-in-10 bad line").
 */
export function bandAt(wc, yi, frac = 0) {
  const at = (arr, i) => (Array.isArray(arr) && i < arr.length && Number.isFinite(+arr[i]) ? +arr[i] : null);
  const n = Array.isArray(wc?.p50) ? wc.p50.length : 0;
  if (!n) return { p10: null, p50: null, p90: null };
  const i = Math.min(Math.max(0, yi), n - 1);
  const a50 = at(wc.p50, i), b50 = at(wc.p50, i + 1);
  if (a50 == null) return { p10: null, p50: null, p90: null };
  const go = frac > 0 && b50 != null;
  const p50 = go ? a50 + frac * (b50 - a50) : a50;
  const s = go ? (Math.sqrt(i + frac) - Math.sqrt(i)) / (Math.sqrt(i + 1) - Math.sqrt(i)) : 0;
  const line = (arr) => {
    const a = at(arr, i);
    if (a == null) return null;
    const b = at(arr, i + 1);
    if (!go || b == null) return a + (p50 - a50);
    const dA = a - a50, dB = b - b50;
    return p50 + dA + s * (dB - dA);
  };
  return { p10: line(wc.p10), p50, p90: line(wc.p90) };
}

/**
 * The pot against the plan's band, like with like (6.20.1). Null for a saver before the plan starts: the band begins
 * at retirement, on the pots grown to it, and the saving line reads today's pot against the locked path instead.
 *  - The same accounts (potLikeTheBand), at the same point in the plan: the band is read at the pot's month (bandAt).
 *  - The same pounds: the band is in prices at the start of the plan, so the pot is turned into those prices
 *    (pricesSinceStart) before it is compared; `actual` stays the pot as recorded, `real` is what is compared.
 * A verdict (`band`) is given only when the two are the same measure and the band has opened:
 *  - `verdict: 'gilts-held-to-pay'` — Full ladder / Ladder + rotation: the band holds the gilts as held to repay, the
 *    record at today's market prices (RUNGS_HELD_TO_PAY). No verdict; the ladder line says whether the rungs are on track.
 *  - `verdict: 'start'` — before year 0, or April of it: every line is still the starting figure.
 *  - `verdict: 'not-open'` — the 1-in-10 bad line is still the median (nothing to be below).
 *  - `verdict: 'band'` — `band` is set.
 * Stale figures (more than three months older than today) are listed in `stale`.
 */
function potReading(doc, wc, { today, history, potsToday, holdings, held, taxYears }) {
  const fty = +doc.timing.firstTaxYear;
  const P = potLikeTheBand(doc, { today, history, potsToday, holdings, held });
  const pY = planYearAt(P.at, fty);
  if (doc.timing.mode === 'future' && pY < 0) return null;
  // Which point of the band the pot's month is. A document locked in its plan year 0 or before: plan year pY, months into
  // it (the band's year y is 6 April of plan year y). A document locked in a later plan year (pots.asOfPlanYear, 6.50.0)
  // was run from the pots of the day it was locked, `timing.monthsIntoYear` months into that year, and its run's year k
  // is the twelve months from that day plus k years (PlanFromToday.js, "The run's years"): the band is read on the
  // run's own axis, the months since that day. A pot from before that day reads the band's start.
  const asOf = Math.max(0, +doc.pots?.asOfPlanYear || 0);
  const sinceRun = asOf > 0 && pY >= 0 ? (pY - asOf) * 12 + monthsIntoTaxYear(P.at) - Math.max(0, Math.min(11, Math.round(+doc.timing.monthsIntoYear || 0))) : null;
  const yi = asOf > 0 ? (sinceRun > 0 ? Math.floor(sinceRun / 12) : 0) : Math.max(0, pY);
  const frac = asOf > 0 ? (sinceRun > 0 ? (sinceRun % 12) / 12 : 0) : (pY >= 0 ? monthsIntoTaxYear(P.at) / 12 : 0);
  const atStart = asOf > 0 ? !(sinceRun > 0) : (pY < 0 || (pY === 0 && frac === 0));
  const { p10, p50, p90 } = bandAt(wc, yi, frac);
  const actual = P.missing.length ? null : P.parts.reduce((t, x) => t + x.value, 0);
  const prices = pricesSinceStart(doc, P.at, taxYears);
  const real = actual == null ? null : actual / prices.factor;
  // "Bought by contract" only when the cone is flat over the WHOLE run — every cone is flat at year 0 (6.10.4). Only a
  // ladder held to repay draws one (fullGiltTest), so a document without its strategy id is read as one too.
  const flatAll = Array.isArray(wc.p10) && Array.isArray(wc.p90) && wc.p10.length > 1 && wc.p10.every((v, i) => Math.abs((wc.p90[i] ?? v) - v) < 1);
  const heldToPay = RUNGS_HELD_TO_PAY.includes(P.measure.strategyId) || flatAll;
  // A document locked before engine 6.34.0 holds its gilts at what they cost (the cone it stored); later ones as held to repay.
  const atCost = heldToPay && engineBefore(doc.engineVersion, '6.34.0');
  let verdict = null, band = null;
  if (real != null && p50 != null) {
    if (heldToPay) verdict = 'gilts-held-to-pay';
    else if (p10 == null || p90 == null || Math.abs(p50 - p10) < 1) {
      const closed = p10 == null || p90 == null || Math.abs(p90 - p10) < 1;
      verdict = closed && atStart ? 'start' : 'not-open';
    }
    else { verdict = 'band'; band = real < p10 ? 'below p10' : real < p50 ? 'p10–p50' : real <= p90 ? 'p50–p90' : 'above p90'; }
  }
  const todayM = monthOf(today);
  const stale = P.parts.filter((x) => x.source !== 'today' && monthOf(x.asOf) && todayM && monthsBetween(monthOf(x.asOf), todayM) > 3).map((x) => ({ key: x.key, source: x.source, asOf: x.asOf }));
  const r0 = (v) => (v == null ? null : Math.round(v));
  return {
    actual: r0(actual), real: r0(real), pension: P.pension, parts: P.parts.map((x) => ({ ...x, value: Math.round(x.value) })), missing: P.missing,
    // Months into the pot's tax year (in a document run from a day inside a later plan year, `frac` counts from that day).
    source: P.source, asOf: P.asOf, planYear: pY, monthsIn: pY < 0 ? 0 : monthsIntoTaxYear(P.at),
    // `since`: the month the plan's figures are in, as both views say it ("at the prices of April 2026", 7.12.0): April of the
    // first tax year, or the month a document locked in a later plan year was locked (pricesSinceStart counts from there)
    prices: { factor: prices.factor, assumed: prices.assumed, years: prices.years.length, entered: prices.years.filter((x) => x.entered).length, since: pricesMonthKeyOf(doc) },
    p10: r0(p10), p50: r0(p50), p90: r0(p90),
    verdict, band, flat: flatAll, atCost, isaLeftOut: P.measure.isaLeftOut, stale, ...(heldToPay && P.beyondGilts ? { beyondGilts: true } : {}),
    // a document that records what was held when it was locked: the plan was tested on that, not on its rungs held as bought
    ...(heldToPay && doc.heldAtLock && typeof doc.heldAtLock === 'object' ? { heldAtLock: true } : {}),
    // the document's pots said as "tested on" rather than "priced on" (testedNotPriced): the strip says them the same way
    ...(testedNotPriced(doc) ? { tested: true } : {})
  };
}

const isHeldAtLockDoc = (doc) => !!(doc && doc.heldAtLock && typeof doc.heldAtLock === 'object' && !Array.isArray(doc.heldAtLock));
/** (7.36.0) the pot read with no band, and what the document records was held when it was locked: { on, total, byKind, planAs } */
function heldNoBandOf(doc, P) {
  if (!P) return P;
  const H = doc.heldAtLock;
  const k = H.byKind && typeof H.byKind === 'object' ? H.byKind : {};
  const r0 = (v) => Math.round(Number.isFinite(+v) ? +v : 0);
  return { ...P, noBand: true, heldAtLock: true, held: { on: typeof H.on === 'string' ? H.on : null, total: r0(H.total), byKind: { shares: r0(k.shares), bonds: r0(k.bonds), cash: r0(k.cash), other: r0(k.other) }, planAs: H.planAs || null } };
}

/**
 * Whether a document's pots are said as "tested on" rather than "priced on": a document that records what was held when it
 * was locked (src/reading/heldAtLock.js), and every document of a way that holds no ladder (nothing is priced on a way that
 * holds pots: Pots & Valves, Buckets in order and the other ways of the market). Words only: nothing stored is read differently.
 * A document that names no way keeps "priced on".
 */
export function testedNotPriced(doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.heldAtLock && typeof doc.heldAtLock === 'object') return true;
  const id = (doc.strategy && (doc.strategy.id || (doc.strategy.r && doc.strategy.r.strategyId))) || '';
  return !!id && !usesLadder(id);
}

/** True when engine version `v` ('6.22.0') is before `than`, or absent (a document from before engines were stamped). */
function engineBefore(v, than) {
  const a = String(v || '0').split('.').map((x) => +x || 0), b = String(than).split('.').map((x) => +x || 0);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  return false;
}

/**
 * Where the user stands today against the document. Pure; the document is only read.
 * `holdings` is today's holdings record (or its lines): when no month has been recorded and no pot is passed
 * in, its SIPP total stands in as the pension — never the pots the strategy was tested on (6.13.0). `held` (7.25.1): the plan's
 * dated statement of what is held (storage/stated.js heldNowOf), read in the list's place on a plan brought up to date.
 * The pot set against the band counts what the band counts (6.20.1; see `bandMeasure`, `potLikeTheBand`), in the
 * band's pounds (`taxYears`: the Decision tool's tax-year set-ups, for the CPI entered each year — see
 * `pricesSinceStart`), and the band is read at the pot's own month (`bandAt`). A figure the band needs that is missing → `pot.missing`, no reading; a band that is not the same measure → no verdict.
 */
export function whereAmI(doc, { today = new Date(), history = [], potsToday = null, ladderPos = null, accHistory = [], holdings = null, held = undefined, taxYears = null } = {}) {
  if (!doc || !doc.timing) return null;
  const ledgerPot = pensionPotFromHoldings(holdingsLines(holdings));
  const ledgerAsOf = holdings && !Array.isArray(holdings) && holdings.updatedAt ? holdings.updatedAt : null;
  // Saver against the locked path (6.7.0; like with like from 6.22.0 — services/SaverReading.js): before a retire-later
  // plan starts, the latest pot record is read against the locked saving path at the record's OWN month, counted from the
  // path's own start (a refreshed document starts again), in the path's pounds, and with the ISA when the path counts
  // one. A plan locked with no pot on record has an empty path: say so (`pathMissing`) so the strip asks for the pot.
  let saving = null;
  if (doc.accumulation && doc.timing.mode === 'future') {
    const isaFig = wrapperFigure(holdings, 'ISA');
    const pot = saverPotOf({ accHistory, potsToday, holdingsPension: ledgerPot, holdingsIsa: isaFig ? isaFig.value : null, holdingsAsOf: ledgerAsOf, today });
    const r = saverReading(doc, { at: pot.at, pension: pot.pension, isa: pot.isa });
    // (7.12.0) to go: to the month work stops, the count the header chip gives (LifeStage); a document saved before it kept
    // the stop month counts to the first tax year, as it did
    const stopMonth = /^\d{4}-\d{2}$/.test(String(doc.timing.startMonth || '')) ? doc.timing.startMonth : null;
    const start = new Date(+doc.timing.firstTaxYear, 3, 6);
    const monthsToGo = stopMonth ? monthsUntilMonth(stopMonth, today) : Math.max(0, Math.round((start.getTime() - today.getTime()) / (30.44 * 24 * 3600 * 1000)));
    saving = {
      monthsToGo, stopMonth, pathMissing: r.pathMissing, version: r.version, expected: r.expected, low: r.low, high: r.high,
      actual: r.pathMissing || r.actual == null ? (pot.pension == null ? null : Math.round(pot.pension)) : r.actual,
      compared: r.compared, pension: r.pension, isa: r.isa, isaCounted: r.isaCounted, missing: r.missing, prices: r.prices, at: r.at, start: r.start,
      actualSource: pot.source, recordedAt: pot.source === 'record' ? pot.recordedAt : (pot.source === 'holdings' ? ledgerAsOf : null),
      band: r.band, contributions: doc.accumulation.totalMonthly || 0, isaMonthly: doc.accumulation.isaMonthly || 0
    };
  }
  const fty = +doc.timing.firstTaxYear;
  const y = planYearOf(today, fty);
  // Before the plan's year 0: a saver still working (the saving line above), or a plan stored the old way whose later
  // start is still ahead (shown the move of its start, never a reading against figures of a later year).
  const beforeStart = y < 0;
  const N = doc.timeline?.length || doc.assumptions?.duration || 35;
  const age = doc.timing.shapeAgeNow + y;
  const taxYear = taxYearLabel(taxYearStartOf(today));
  const steps = (doc.steps || []).slice().sort((a, b) => a.fromAge - b.fromAge);
  const cur = steps.filter((st) => st.fromAge <= Math.max(age, steps[0]?.fromAge ?? age)).pop() || steps[0] || null;
  const next = steps.find((st) => st.fromAge > (cur ? cur.fromAge : age)) || null;   // before the start, step 1 is still ahead
  const stepNow = cur ? Math.round(amountAtAge(steps.map((st) => ({ fromAge: st.fromAge, amount: st.amount, decline: st.decline, glideToNext: st.glideToNext })), Math.max(age, cur.fromAge), cur.amount)) : null;
  const key = String(taxYearStartOf(today) % 100).padStart(2, '0') + '/' + String((taxYearStartOf(today) + 1) % 100).padStart(2, '0');
  const recs = (history || []).filter((h) => h && h.taxYear === key);
  const tp = takenAgainstPlan(recs);
  // (7.32.0) what was taken, by the one reader every page says it with (src/reading/takenThisYear.js): `drawn` is the income
  // this tax year before tax — from the pots (pension, ISAs, ordinary account) and other income — and `said` moves with it,
  // so the difference from what the months said is the pension's alone, as before
  const tt = takenThisYearOf(history, { year: taxYearStartOf(today) });   // (F1d) the year itself, never its key's two digits
  const drawn = Math.round(tt.income);   // to the pound, as `drawn` always was
  const sayExtra = drawn - tp.taken;
  // The pot against the band (6.20.1): the same accounts, read at the same point in the plan — see potReading.
  const wc = doc.strategy?.r?.cones?.wealth || null;
  // (7.36.0) a document that records what was held when it was locked, on a ladder way whose run as the plan holds kept no
  // range of pots (its ladder cost more than the pension): the pot held is still read, with no band, and what it was tested on
  const heldNoBand = !wc && isHeldAtLockDoc(doc) && RUNGS_HELD_TO_PAY.includes(doc.strategy?.id || '');
  const pot = wc ? potReading(doc, wc, { today, history, potsToday, holdings, held, taxYears })
    : heldNoBand ? heldNoBandOf(doc, potReading(doc, { p10: [], p50: [], p90: [] }, { today, history, potsToday, holdings, held, taxYears })) : null;
  return {
    today: today.toISOString().slice(0, 10), planYear: y, planYears: N, beforeStart, taxYear, age,
    planStart: taxYearLabel(fty),
    step: cur ? { amount: stepNow, from: cur.fromAge, taxYear: cur.taxYear, index: steps.indexOf(cur) + 1, of: steps.length, next: next ? { fromAge: next.fromAge, amount: next.amount, taxYear: next.taxYear, yearsAway: next.fromAge - age } : null } : null,
    // every record of this tax year, whatever it is marked (filled in later, paid ahead), read against what each month told
    // the person to take (7.12.0, services/YearPlan.js takenAgainstPlan — the one reader of "the plan said"): `drawn` what
    // was taken, `said` what the months said, `diff` the difference, `net` what reached the bank; `months` names them, in
    // date order, `setUpMonths` those filled in from the tax year's set-up figures, `cut` those the plan's protection cut.
    // The document's year row is no longer read for this: it is frozen at the lock and in the lock's prices.
    incomeThisYear: {
      recorded: tp.n, drawn, said: tp.said + sayExtra, diff: tp.diff, net: tp.net,
      months: tp.months, setUpMonths: tp.setUpMonths, cut: tp.cut, taxYear,
      pension: tt.pension, isa: tt.isa, gia: tt.gia, recycled: tt.recycled, pots: tt.pots, other: tt.other, income: tt.income
    },
    pot,
    // not paying yet, the instruction says when it starts and what a month will be (year 0 pays for the months it has)
    ladder: ladderPos ? { phase: ladderPos.phase, instruction: ladderPos.instruction, monthly: ladderPos.monthlyNow != null ? ladderPos.monthlyNow : ladderPos.monthly, firstMonthly: ladderPos.upcoming ? ladderPos.upcoming.monthly : null, source: ladderPos.source, verdict: ladderPos.cashCheck?.verdict || null } : null,
    contract: !!doc.strategy?.contract,
    strategyId: doc.strategy?.id || 'pots-and-valves',   // the strip's words follow the way of drawing (StrategyWords.js)
    saving
  };
}

/** The ways of drawing the guardrail reading is for: the pots drawn on by the plan's own rule (never a bought or contract way). */
export const GUARDRAIL_STRATEGIES = Object.freeze(['pots-and-valves', 'buckets-in-order']);
/** The guardrail's lines, as a share of the start rate (Timeline's 20/10): a fifth above or below; a tenth less or more. */
export const GUARDRAIL = Object.freeze({ upper: 1.2, lower: 0.8, step: 0.1 });

/**
 * A plan year's draw from the pots: what the plan pays before tax, less the State Pension and the other income that come in
 * anyway, less any one-off spend at the amount the year's gross carries it — so a one-off spend never moves the reading.
 * A run year's gross is the plan's own need that year (buildTimeline: `needByYear`), which carries each one-off spend as
 * PlanNeed does: a fixed sum ('level') at its value in today's prices that year, not as typed; so the spend taken off is
 * the plan's own `extraNeedByYear` for that run year. A year lived before the run (or a document without it): the document's
 * own events at their typed amounts, as that year's gross added them, else the row's.
 */
function potDrawOf(doc, row) {
  const p = doc.strategy && doc.strategy.p && typeof doc.strategy.p === 'object' ? doc.strategy.p : null;
  const k = (Number.isFinite(+row.y) ? +row.y : -1) - (p && +p.yearOffset > 0 ? +p.yearOffset : 0);   // the run's year
  const carried = p && k >= 0 && Array.isArray(p.needByYear) && p.needByYear[k] != null && Array.isArray(p.extraNeedByYear) && Number.isFinite(+p.extraNeedByYear[k]) ? +p.extraNeedByYear[k] : null;
  const events = Array.isArray(doc.layers && doc.layers.events) ? doc.layers.events.filter((e) => e && e.kind === 'out' && +e.amount > 0 && Number.isFinite(+e.age)) : null;
  const oneOff = carried != null ? carried
    : events && events.length
      ? events.filter((e) => row.age >= +e.age && row.age < +e.age + Math.max(1, +e.years || 1)).reduce((t, e) => t + (+e.amount), 0)
      : (Array.isArray(row.lumpOut) ? row.lumpOut.reduce((t, x) => t + (+x.amount || 0), 0) : 0);
  const draw = (+row.gross || 0) - (+row.sp || 0) - (+row.other || 0) - oneOff;
  // (7.26.1) a run year of fewer than twelve months (a plan locked part-way through a tax year: PaidYear.monthsOf) holds its
  // months' figures: said as a year's, at that year's rate (the plan's own yearly figure, as buildTimeline read it before it
  // took the year's months, so no rounding is scaled up), the one-off spends as they are
  const m = p && k >= 0 ? monthsOf(p, k) : 12;
  if (!(m > 0 && m < 12)) return draw;
  const yearGross = Array.isArray(p.needByYear) && p.needByYear[k] != null ? +p.needByYear[k]
    : Array.isArray(p.targetSchedule) && p.targetSchedule[k] != null ? +p.targetSchedule[k] + ((p.otherIncomeByYear && +p.otherIncomeByYear[k]) || 0)
      : (+row.gross || 0) * 12 / m;
  return yearGross - ((+row.sp || 0) + (+row.other || 0)) * 12 / m - oneOff;
}

/**
 * The guardrail reading (7.9.0; research/v7/replan-nov-2026.md §5): what the plan takes from the pots this year as a share
 * of what they hold now, beside the share it took when the plan as locked began; a fifth above or below that share is the
 * line, and a tenth less or more is what would bring it back. No engine and no write: read from the document and from
 * whereAmI's output `w`, which is left as it is. Both apps say it (STRESS.guardrail).
 *   - this year's row is the timeline's plan year `w.planYear` (the lived years first), the start row the plan year the
 *     document's pots belong to (`pots.asOfPlanYear`, else 0); the start pot the band's own year 0 (cones.wealth.p50[0]),
 *     today's pot the one whereAmI set against the band (`w.pot.real`, in the band's pounds and accounts);
 *   - shown on pots-and-valves and buckets-in-order only, once drawing has started, with a complete pot, a draw above 0 and
 *     the ISA counted on both sides (never when `isaLeftOut`). `cutsOn`: the plan's own rule for cuts is on.
 * @returns {null | { state: 'within'|'above'|'below', draw, rate, startRate, upper, lower, less, lessRate, more, moreRate,
 *   startTaxYear, cutsOn, slots }}  `slots`: the figures in words for the sentence (pounds, one-decimal percentages, the tax year)
 */
export function guardrailOf(doc, w) {
  if (!doc || !w || !doc.timing || w.beforeStart || w.saving || w.contract) return null;
  if (!GUARDRAIL_STRATEGIES.includes(w.strategyId) || (doc.strategy && doc.strategy.contract)) return null;
  const pot = w.pot;
  if (!pot || pot.real == null || !(pot.real > 0) || (Array.isArray(pot.missing) && pot.missing.length) || pot.isaLeftOut) return null;
  const tl = Array.isArray(doc.timeline) ? doc.timeline : null;
  const asOf = Math.max(0, Math.round(+(doc.pots && doc.pots.asOfPlanYear) || 0));
  const row = tl && Number.isInteger(w.planYear) && w.planYear >= 0 ? tl[w.planYear] : null;
  const start = tl ? tl[asOf] : null;
  const wc = doc.strategy && doc.strategy.r && doc.strategy.r.cones && doc.strategy.r.cones.wealth;
  const startPot = wc && Array.isArray(wc.p50) ? +wc.p50[0] : NaN;
  if (!row || !start || !(startPot > 0)) return null;
  const draw = potDrawOf(doc, row), startDraw = potDrawOf(doc, start);
  if (!(draw > 0) || !(startDraw > 0)) return null;
  const rate = draw / pot.real, startRate = startDraw / startPot;
  const upper = GUARDRAIL.upper * startRate, lower = GUARDRAIL.lower * startRate;
  const state = rate > upper ? 'above' : rate < lower ? 'below' : 'within';
  const less = draw * (1 - GUARDRAIL.step), more = draw * (1 + GUARDRAIL.step);
  const startTaxYear = +doc.timing.firstTaxYear + asOf;
  const sig = doc.strategy && doc.strategy.r && doc.strategy.r.signature;
  const cutsOn = !!(sig && sig.protection && sig.protection.enabled === true);
  const pounds = (v) => '£' + String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const pct = (v) => (Math.round(v * 1000) / 10).toFixed(1) + '%';
  return {
    state, draw: Math.round(draw), rate, startRate, upper, lower, less: Math.round(less), lessRate: rate * (1 - GUARDRAIL.step), more: Math.round(more), moreRate: rate * (1 + GUARDRAIL.step),
    startTaxYear, cutsOn,
    slots: { draw: pounds(draw), pct: pct(rate), startYear: startTaxYear + ' to ' + (startTaxYear + 1), startPct: pct(startRate), upperPct: pct(upper), lowerPct: pct(lower),
      less: pounds(less), lessPct: pct(rate * (1 - GUARDRAIL.step)), more: pounds(more), morePct: pct(rate * (1 + GUARDRAIL.step)) }
  };
}

/**
 * The plan document's timing sentence as it is read (7.12.0, one end-age rule): the stored text with its trailing "Plan runs
 * to age N." said again in the one rule, from the document's own start age and years (AgeConvention.planToAgeOf). A document
 * written before 7.9.0 said the age in its last year, one below every other page; nothing stored changes.
 */
export function timingWords(doc) {
  const t = doc && doc.timing;
  const text = t && typeof t.text === 'string' ? t.text : '';
  if (!text) return '';
  const years = Array.isArray(doc.timeline) && doc.timeline.length ? doc.timeline.length : +(doc.assumptions && doc.assumptions.duration) || 0;
  const start = Number.isFinite(+t.shapeAgeNow) && t.shapeAgeNow !== null && t.shapeAgeNow !== '' ? +t.shapeAgeNow : null;
  if (!(years > 0) || start == null) return text;
  return text.replace(/\s*Plan runs to age \d+\.\s*$/, '') + ' Plan runs to age ' + planToAgeOf(start, years) + '.';
}
