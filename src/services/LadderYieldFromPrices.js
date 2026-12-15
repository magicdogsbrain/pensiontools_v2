/**
 * The one step that still reads gilt prices (7.15.0), and only to keep a saved plan's figures where they were.
 *
 * Until 7.15.0 a ladder was priced from the gilts in issue and their prices (the nightly file, else the copy built into
 * the site). From 7.15.0 it is priced from one yield on the plan (services/LadderYield.js). A plan saved before, whose way
 * buys a ladder, is given — when first read — the ONE yield at which its ladder costs what it cost on the last prices we
 * used, so its result does not move beyond rounding; the person sees that yield and can change it. Nothing else reads
 * this file: no strategy, screen or test prices from it. It goes in the clean-up release with the copy of the prices.
 *
 *   oldLadderCost(strategyId, p, { todayIso })   what the way's ladder cost on the last prices: the full ladder's total
 *                                                (cash years + gilts at their prices, spread and dealing fee), or a
 *                                                bought way's ladder or floor priced on the real-yield curve
 *   yieldKeepingCost(strategyId, p, { todayIso }) the one yield at which the way's ladder costs that, or null
 *
 * `p` is planFromSettings's plan. Pure but for the copy of the prices built into the site (or `prices` handed in).
 */
import bundled from '../data/giltsSnapshot.js';
import { cashCostFactor, spreadFor, LADDER_DEFAULTS, buildGiltLadder } from '../strategies/GiltLadderPlan.js';
import { ladderInputsOf } from '../strategies/stressTest.js';
import { deriveCompareConfigs } from '../strategies/compareRunner.js';
import { spIn as spInYear } from './PaidYear.js';
import { solveYield, usesLadder, isYield } from './LadderYield.js';
import { planFromSettings } from '../strategies/stressTest.js';
import { simulationConfigFromSettings } from './SimulationConfig.js';
import { taxYearPaidBy } from './PlanFromToday.js';

/** The last prices, as the old loader read them: the 3-month-lag index-linked gilts with a price, and the real curve. */
function pricesOf(data) {
  const d = data || bundled;
  const gilts = (d.gilts || []).filter((g) => g && g.type !== 'conventional').map((g) => ({
    key: g.tidm || g.isin || g.name || String(g.maturity),
    maturityDateIso: typeof g.maturity === 'string' ? g.maturity : null,
    cleanPrice: g.cleanPrice ?? null,
    lag: g.lag ?? (g.type === 'il8' ? 8 : 3)
  })).filter((g) => g.lag === 3 && g.cleanPrice != null && g.maturityDateIso).sort((a, b) => a.maturityDateIso.localeCompare(b.maturityDateIso));
  const curve = (d.realCurve || []).filter((x) => Number.isFinite(x.years) && Number.isFinite(x.yield)).sort((a, b) => a.years - b.years);
  return { gilts, curve, asOf: d.curve_as_of || d.as_of || null };
}

/** The real yield k years out on the old curve (interpolated, flat beyond its ends; 2.3% with no curve). */
function curveYield(curve, k) {
  if (!curve.length) return 0.023;
  if (k <= curve[0].years) return curve[0].yield;
  if (k >= curve[curve.length - 1].years) return curve[curve.length - 1].yield;
  for (let i = 1; i < curve.length; i++) {
    if (k <= curve[i].years) { const a = curve[i - 1], b = curve[i]; return a.yield + (b.yield - a.yield) * (k - a.years) / (b.years - a.years); }
  }
  return curve[curve.length - 1].yield;
}

/** The full ladder's total on the last prices, as buildGiltLadder priced it until 7.15.0 (cash years, then gilt by gilt). */
function oldFullLadderTotal(inp, gilts) {
  const o = LADDER_DEFAULTS;
  const today = Date.parse(inp.todayIso);
  const m0 = inp.firstYearMonths > 0 && inp.firstYearMonths < 12 ? Math.round(inp.firstYearMonths) : 0;
  const spPlan = { spAnnual: inp.spAnnual, spStartYear: inp.spStartAge - inp.startAge, spFirstYearRatioTaxYear: inp.spFirstYearRatio ?? 1, year0Months: m0 };
  let cash = 0;
  const perGilt = new Map();
  let uncovered = 0;
  for (let k = 1; k <= inp.durationYears; k++) {
    const age = inp.startAge + k - 1;
    const Y = inp.firstTaxYear + k - 1;
    const gross = inp.amountAtAge(age) * (k === 1 && m0 ? m0 / 12 : 1);
    const need = Math.max(0, gross - spInYear(spPlan, k - 1));
    if (k <= inp.cashYears) { cash += need * cashCostFactor(k, o.cashRealDrag, inp.chargesPct, inp.returnDragPct); continue; }
    const lo = (Y - 1) + '-04-01', hi = Y + '-03-31';
    let g = gilts.filter((x) => x.maturityDateIso >= lo && x.maturityDateIso <= hi).pop();
    if (!g) g = gilts.filter((x) => x.maturityDateIso < lo).pop();
    if (!g) { uncovered++; continue; }
    const e = perGilt.get(g.key) || { g, pays: 0 };
    e.pays += need; perGilt.set(g.key, e);
  }
  let giltsCost = 0;
  for (const e of perGilt.values()) {
    const t = (Date.parse(e.g.maturityDateIso) - today) / (365.25 * 864e5);
    giltsCost += e.pays * e.g.cleanPrice / 100 * (1 + spreadFor(t, o)) + o.dealFee;
  }
  return uncovered ? null : { cash, giltsCost, total: cash + giltsCost + (cash > 0 ? o.dealFee : 0) };
}

/** Each bought way's ladder (or floor) cost as deriveCompareConfigs reads it. */
const COST_OF = {
  'ladder-and-ratchet': (c) => c.baseLadderCost,
  'floor-and-flex': (c) => c.ffFloorCost,
  'floor-the-schedule': (c) => c.fsFloorCost,
  'floor-to-age': (c) => c.faFloorCost,
  'bridge-and-engine': (c) => c.beCost
};

/** The first tax year a gilt still to mature on `todayIso` pays, on the last prices (the old reading of a running ladder). */
function firstPaidOld(gilts, todayIso) {
  const live = gilts.filter((g) => g.maturityDateIso > String(todayIso).slice(0, 10));
  return live.length ? taxYearPaidBy(live[0].maturityDateIso) : null;
}

/**
 * The full ladder's total on the last prices, and the function its total at a yield comes from. The old total is bought
 * as it was (a running plan's cash years counted against the gilts that could still pay on those prices); the new one as
 * the plan now buys it (PlanFromToday.ladderAsSeenFromToday from today), so the yield found makes the WHOLE ladder — cash
 * years and rungs — cost what it did, and what is left over is unchanged.
 */
function fullLadderPair(p, prices, todayIso) {
  const pp = { ...p, todayIso };
  const inpOld = ladderInputsOf(pp, { firstPaidTaxYear: firstPaidOld(prices.gilts, todayIso) });
  const inpNew = ladderInputsOf(pp);
  const old = oldFullLadderTotal(inpOld, prices.gilts);
  return old ? { old: old.total, at: (y) => buildGiltLadder({ ...inpNew, realYield: y }).total } : null;
}

/** What the way's ladder cost on the last prices (see the header), or null when it buys none or none could be priced. */
export function oldLadderCost(strategyId, p, { todayIso, prices = null } = {}) {
  if (!usesLadder(strategyId) || !p) return null;
  const pr = pricesOf(prices);
  if (strategyId === 'full-il-gilt' || strategyId === 'gilt-rotation') { const f = fullLadderPair(p, pr, todayIso); return f ? f.old : null; }
  const c = deriveCompareConfigs({ ...p, yieldForYear: (k) => curveYield(pr.curve, k) });
  const v = COST_OF[strategyId](c);
  return v > 0 ? v : null;
}

/**
 * The one yield at which the way's ladder costs what it did on the last prices; null when the way buys no ladder, its
 * ladder costs nothing, or no yield from −4% to 14% reaches the cost.
 */
export function yieldKeepingCost(strategyId, p, { todayIso, prices = null } = {}) {
  if (!usesLadder(strategyId) || !p) return null;
  const pr = pricesOf(prices);
  if (strategyId === 'full-il-gilt' || strategyId === 'gilt-rotation') {
    const f = fullLadderPair(p, pr, todayIso);
    if (!f) return null;
    return solveYield(f.at, f.old);
  }
  const target = oldLadderCost(strategyId, p, { todayIso, prices });
  if (!(target > 0)) return null;
  return solveYield((y) => COST_OF[strategyId](deriveCompareConfigs({ ...p, yieldForYear: () => y })), target);
}

/** The date of the last prices (said beside the yield found). */
export const lastPricesAsOf = (prices = null) => pricesOf(prices).asOf;

/**
 * The kept yield of a plan's SAVED way (7.15.0; worked out here since 7.25.0 so the chain's step 4 can write it once): the one
 * yield at which `saved`'s ladder costs what it did on the prices copy, from the settings as read with `strategyId` the saved
 * way, on the day `now`; rounded to 1e-7; null when none is found. reading/ladderYield.js withLadderYield reads it for a plan
 * not yet brought up to date; storage/migrations.js toV4 writes it into the plan.
 */
export function keptYieldFor(saved, now) {
  let y;
  try {
    const at = now instanceof Date ? now : new Date(now);
    const day = at.toISOString().slice(0, 10);
    const p = planFromSettings(saved, simulationConfigFromSettings({}, saved, at), { startAge: +saved.shapeAgeNow || 57, now: at });
    y = yieldKeepingCost(saved.strategyId, p, { todayIso: day });
  } catch (e) { y = null; }
  return isYield(y) ? Math.round(y * 1e7) / 1e7 : null;
}
