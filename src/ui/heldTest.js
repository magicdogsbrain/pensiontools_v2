/**
 * The Review's test on what is held (7.28.0), on a gilt ladder plan whose record or statement says the pension holds something
 * other than the plan's gilts and cash (7.27.0's block: heldVsPlan.differs). From 7.32.0 the page's own run IS the test on what
 * is held (src/reading/testToday.js testTodayOf `held`: the answer every page gives); the block sets beside it the same run, on
 * the same settings, day and futures, without `held` — the test if what is held were what the plan holds (7.29.0's run from
 * today's figures). Both are read by FromHere.fromHereOf. The comparison goes to the engine worker only: if the worker cannot
 * run it, the page says nothing new (the main thread runs no test). Nothing is saved: the choice of how other holdings are
 * counted is a try, in memory.
 *
 *   heldTestInputOf(plan, { heldVsPlan, settings, phase, otherAs, runPlan })
 *       → null (7.27.0's block does not show) | HeldForTest.heldForTestOf's answer ({ held, said, ladderShare } | { no });
 *         `runPlan` is the engine's plan of the page's own run (the ISA it spends with the pension is read off it)
 *   heldSideOf(lasts)        a FromHere reading as one row of the comparison: { futures, full, short, chance, one, left, failYears }
 *   heldTestOf(plan, lasts, heldLasts, input, otherAs, assumes)   the comparison the page draws (src/ui/reviewView.js heldTestHtml)
 *   runHeldTest(runInWorker, c, input)   the held side's run: the worker's 'strategy' job on the page's own copy `c`, `held` added
 */
import { heldForTestOf, OTHER_AS_DEFAULT } from '../services/HeldForTest.js';
import { fromHereOf } from '../services/FromHere.js';
import { AS_HELD_LADDER_WAYS, prescribedHeldOf } from '../services/AsHeldInput.js';
import { pricesSinceFirstYearOf } from '../services/Review.js';
import { planPricesOf } from '../reading/planPrices.js';
import { ladderApartOf, restOfYearOf } from '../reading/planMonth.js';
import { takeOfYear, takeLeadWords, drawOfSaid } from '../reading/takeFromPension.js';
import { taxYearOfDay, takingYearsOf } from '../services/TakingNow.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function heldTestInputOf(plan, { heldVsPlan = null, settings = null, phase = null, otherAs = OTHER_AS_DEFAULT, runPlan = null } = {}) {
  const V = heldVsPlan;
  if (!V || !V.differs) return null;
  const B = V.basis || {};
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  const funded = plan && isObj(plan.transition) && isObj(plan.transition.funded) ? plan.transition.funded : null;
  const isa = runPlan && !runPlan.isaHold ? Math.max(0, +runPlan.isa || 0) : 0;   // as the run spends it (stressTest.js availablePot)
  return heldForTestOf({ strategyId: s.strategyId, held: B.reading, planHolds: V.plan, ladder: B.ladder, lp: B.lp, funded, otherAs, phase, isa });
}

/** The tax year each future that falls short first does so in: [{ taxYear, n }], earliest first (FromHere's year-by-year count). */
function failYearsOf(d, firstTaxYear) {
  const by = d && d.timing && Array.isArray(d.timing.byYear) ? d.timing.byYear : [];
  return by.map((n, y) => ({ taxYear: firstTaxYear + y, n: Math.round(+n || 0) })).filter((x) => x.n > 0);
}

/** One row of the comparison from a FromHere reading (null without one). */
export function heldSideOf(d, firstTaxYear) {
  if (!d) return null;
  return { futures: d.futures, full: d.full, short: d.short, chance: d.chance, one: d.futures === 1, left: d.left, endAge: d.endAge, failYears: failYearsOf(d, firstTaxYear) };
}

/** The comparison the page draws: both rows, what was assumed, how other holdings are counted. */
export function heldTestOf({ lasts, heldLasts, input, otherAs = OTHER_AS_DEFAULT, assumes = [], firstTaxYear, hasOther = false }) {
  return {
    state: 'done', otherAs, hasOther,
    plan: heldSideOf(lasts, firstTaxYear), held: heldSideOf(heldLasts, firstTaxYear),
    said: (input && input.said) || [], assumes: Array.isArray(assumes) ? assumes : [], ladderShare: input ? input.ladderShare : null,
    cashYears: !!(input && input.cashYears > 0.5), outside: input && input.held ? input.held.outside : null,
    gilts: input && input.gilts ? input.gilts : null, onHeld: true,
    // (holdings as held) the list the gilts were counted from, and the groups the person said each other line is counted as
    ...(input && input.fromList ? { fromList: input.fromList } : {}), ...(input && input.groups ? { groups: input.groups } : {}), ...(input && input.isaFromList ? { isaFromList: input.isaFromList } : {}),
    // Pots & Valves and Buckets in order: the pots held, counted by the way's own rules (src/ui/reviewView.js words them)
    ...(input && input.pots ? { pots: true, way: input.way || null } : {})
  };
}

/** The held side's run, in the engine worker only: the page's own copy `c`, `held` added. { r, p } or throws. */
export async function runHeldTest(runInWorker, c, input) {
  const res = await runInWorker('strategy', { settings: c, strategyId: c.strategyId, essentialsAnnual: undefined, held: input.held });
  if (!res || !res.r) throw new Error('the test on what you hold did not run');
  return res;
}

/** The held side read as the page reads its own run. */
export const heldLastsOf = (res) => (res && res.r ? fromHereOf(res.r, res.p) : null);

// ---- 7.30.0: what you take, and a sale after a fall, as more rows of the same test ---------------------------------------
//
//   takeBasisOf({ plan, settings, phase, today, runP, runR, pays })
//       → null (not offered: not a gilt ladder way, not drawing, no run, no money to count it in) | { thisTaxYear,
//         lastTaxYear, years, factor, planMonthly, kept, fill, tryYears }
//         `factor`: prices since the plan's first year (services/Review.js pricesSinceFirstYearOf): what is taken is said in
//         today's money, the plan's run counts in its first year's prices; `planMonthly`: what the plan's run sets out from the
//         pension this tax year, in this tax year's money (null when the run does not give it); `kept`: what is kept as taken
//         and in force (services/TakingNow.js takingNowOf); `fill`: what the form offers before anything is kept (the pension's
//         part of this tax year's latest record, else of its set-up; '' with neither); `tryYears`: the ladder years a try may sell
//   takeDrawOf(said, factor)        what is taken, as the engine's `pensionDraw` (in the plan's money)
//   tryYearsOf(runR, heldLadder, thisTaxYear)   how many ladder years a sale could sell (rungs after this tax year, held)
//   runSide(runInWorker, c, { held, pensionDraw })   one more row's run: the worker's 'strategy' job on the page's own copy
//   blockOf({ heldT, lasts, take, fall, firstTaxYear })   the block the page draws: 7.28.0's comparison (or the plan's row
//                                   alone) with the take and fall rows laid on it

/** The ladder years a sale may sell, in the order a try offers them. */
export const TRY_YEARS = Object.freeze([2, 5, 10]);
export const TRY_FALLS = Object.freeze([20, 30, 40]);
export const TRY_FROM = Object.freeze(['high', 'start']);
/** The try's own defaults, as the Review's form opens on them: a fall of 30% from the high, the ladder's last 5 years (or the
 * fewest offered where 5 are not). From here's "What you can try" reads them too (src/ui/fromHereUi.js). */
export const TRY_DEFAULT = Object.freeze({ fall: 30, from: 'high', years: 5 });
export const tryDefaultYearsOf = (years) => (years.includes(TRY_DEFAULT.years) ? TRY_DEFAULT.years : years[0]);
/** The try on its defaults, as the engine's `held.sale`; null when no try is offered (`tryYears` empty). */
export const tryDefaultSaleOf = (tryYears) => (Array.isArray(tryYears) && tryYears.length ? { from: TRY_DEFAULT.from, fall: TRY_DEFAULT.fall, lastYears: tryDefaultYearsOf(tryYears) } : null);
const isLadderYear = (y) => y && y.from !== 'cash' && y.from !== 'none' && (+y.need || 0) > 0;

/** How many ladder years a sale could sell: the run's rungs after this tax year (cash years never), held (when `heldLadder`). */
export function tryYearsOf(runR, heldLadder, thisTaxYear) {
  const years = runR && runR.plan && Array.isArray(runR.plan.years) ? runR.plan.years : [];
  const held = Array.isArray(heldLadder) ? new Set(heldLadder.filter((r) => (+r.pays || 0) > 0).map((r) => Math.round(+r.year))) : null;
  return years.filter((y) => isLadderYear(y) && y.Y > thisTaxYear && (!held || held.has(y.Y))).length;
}

/** The ladder years a try offers (TRY_YEARS a sale could sell: tryYearsOf), in the order it offers them. */
export const tryYearsOfferedOf = (runR, heldLadder, thisTaxYear) => { const n = tryYearsOf(runR, heldLadder, thisTaxYear); return TRY_YEARS.filter((k) => k <= n); };

const dayOf = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) ? new Date(d.slice(0, 10) + 'T12:00:00') : null);

export function takeBasisOf({ plan = null, settings = null, phase = null, today = null, runP = null, runR = null, pays = null, heldLadder = null } = {}) {
  const s = settings || {};
  if (!AS_HELD_LADDER_WAYS.includes(s.strategyId) || phase !== 'drawing' || !runP || !runR || !runR.plan) return null;
  const thisTaxYear = taxYearOfDay(today);
  const first = Math.round(+(runP.runFirstTaxYear || runP.firstTaxYear) || 0);
  const lastTaxYear = first + Math.round(+runP.durationYears || 0) - 1;
  const years = takingYearsOf({ thisTaxYear, lastTaxYear });
  const factor = pricesSinceFirstYearOf(plan, { taxYear: thisTaxYear, firstTaxYear: Math.round(+runP.firstTaxYear || 0) || null, now: dayOf(today) });
  if (!years.length || !(factor > 0)) return null;
  // the plan's own figure this tax year is the one reader's (src/reading/planMonth.js planMonthOfYear: the year's income less the
  // State Pension and other income as the facts stand today, over its months, in this tax year's money), with where it comes from
  let TK = null; try { TK = takeOfYear({ plan, today, runP, runR }); } catch { TK = null; }
  const PY = TK && TK.planYear ? TK.planYear : null;
  const planMonthly = PY && PY.monthly > 0 ? PY.monthly : null;
  const planWords = planMonthly != null ? takeLeadWords({ planYear: PY }).plan : null;
  const P = pays || {};
  const fill = P.record && Number.isFinite(+P.record.pension) && +P.record.pension > 0 ? String(Math.round(+P.record.pension))
    : P.setUp && Number.isFinite(+P.setUp.pension) && +P.setUp.pension > 0 ? String(Math.round(+P.setUp.pension)) : '';
  // (F1b) the words that name the prices the plan's figures are in (src/reading/planPrices.js), as every page says them
  let pricesWords = null; try { const pp = planPricesOf(plan, { firstTaxYear: Math.round(+runP.firstTaxYear || 0) || null, now: dayOf(today) }); pricesWords = pp ? pp.words : null; } catch { pricesWords = null; }
  // (F1b) a ladder locked to pay the year at a figure other than its income step takes: the sentence that says why (null: agree)
  let apart = null; try { const A = planMonthly > 0 ? ladderApartOf(plan, thisTaxYear, { now: dayOf(today), P: PY }) : null; apart = A ? A.words : null; } catch { apart = null; }
  // (known list, item A) a year a lump sum pays part of the step: where the rest comes from, said after the plan's month with
  // the sentence above (the page says `apart` after "Your plan sets out … from your pension")
  let rest = null; try { const R = planMonthly != null ? restOfYearOf(PY) : null; rest = R ? R.words : null; } catch { rest = null; }
  if (rest) apart = apart ? apart + ' ' + rest : rest;
  return { thisTaxYear, lastTaxYear, years, factor, planMonthly, ...(planWords ? { planWords } : {}), pricesWords, kept: TK && TK.from === 'kept' ? TK.kept : null, fill, tryYears: tryYearsOfferedOf(runR, heldLadder, thisTaxYear), ...(apart ? { apart } : {}) };
}

/** What is taken, as the engine's `pensionDraw`: in the plan's money (today's money ÷ prices since its first year). */
export const takeDrawOf = drawOfSaid;   // the one copy: src/reading/takeFromPension.js

/** `held` exactly as the plan's way prescribes, from the page's own run (services/AsHeldInput.js prescribedHeldOf). */
export const prescribedOf = (runR, runP) => prescribedHeldOf(runR.plan, runP);

/** One more row's run, in the engine worker only. { r, p, lasts } or throws. */
export async function runSide(runInWorker, c, { held = null, pensionDraw = null } = {}) {
  const res = await runInWorker('strategy', { settings: c, strategyId: c.strategyId, essentialsAnnual: undefined, ...(held ? { held } : {}), ...(pensionDraw ? { pensionDraw } : {}) });
  if (!res || !res.r) throw new Error('the row did not run');
  const lasts = fromHereOf(res.r, res.p);
  if (!lasts) throw new Error('the row gave no result');
  return { r: res.r, p: res.p, lasts };
}

/**
 * The block the page draws. `heldT`: 7.28.0's comparison (heldTestOf) when what is held differs, else null; `lasts` the page's
 * own reading. `take`: { run, said, planMonthly, differs } | null; `fall`: { run, sale, rotation } | null (each run a runSide
 * result). The rows' own words are src/ui/reviewView.js heldTestHtml's.
 */
export function blockOf({ heldT = null, lasts, take = null, fall = null, firstTaxYear, outside = null, onHeld = false }) {
  // (7.32.0) `onHeld`: the page's own run is on what is held (the test today), so its row is "as you hold it"
  const T = heldT ? { ...heldT } : { state: 'done', otherAs: null, hasOther: false, plan: heldSideOf(lasts, firstTaxYear), held: null, said: [], assumes: take ? (take.assumes || take.run.r.assumes || []) : fall ? (fall.run.r.assumes || []) : [], ladderShare: null, cashYears: false, outside, onHeld: !!onHeld };
  if (take) T.take = { side: heldSideOf(take.run.lasts, firstTaxYear), said: take.said, planMonthly: take.planMonthly, ...(take.planWords ? { planWords: take.planWords } : {}), planAmounts: !!take.planAmounts, differs: !!heldT, onHeld: !!onHeld, assumes: take.assumes || take.run.r.assumes || [],
    factor: take.factor || 1, firstTaxYear: take.planFirstTaxYear || null, ...(take.pricesWords ? { pricesWords: take.pricesWords } : {}), levelYears: Math.max(0, take.said.untilTaxYear - firstTaxYear) };
  if (fall) {
    const h = fall.run.r.held || {};
    const sig = fall.run.r.signature || {};
    T.fall = { side: heldSideOf(fall.run.lasts, firstTaxYear), sale: fall.sale, rotation: !!fall.rotation, soldTaxYears: Array.isArray(h.soldTaxYears) ? h.soldTaxYears : [], triggered: Number.isFinite(+sig.triggeredShare) && sig.triggeredShare != null ? +sig.triggeredShare : null, over: take ? 'take' : heldT ? 'held' : 'plan', assumes: fall.run.r.assumes || [] };
  }
  return T;
}
