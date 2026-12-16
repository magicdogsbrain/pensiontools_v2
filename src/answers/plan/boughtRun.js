/**
 * Tools (7.23.0): "your plan with this bought" — the one runner both tools use, in the engine worker (job 'bought'). The
 * plan's own test (lastsRun.js oneTestRun: planFor, the one builder of the engine's plan, then stressTestStrategy) on the
 * plan's effective settings as they are, and on the same settings with the purchase made (bought.js boughtSettings: the
 * pension's pots lower by what leaves it, an income added that the engine taxes as pension income, and for a plan that takes
 * a quarter of each payment tax-free, that quarter arriving as cash today). The same futures on both sides (the engine's
 * own fixed seeds); nothing is reimplemented and nothing is written.
 *
 *   boughtBasis(plan, { today })   → { ok, runs, why, way, … } what the tools need to know of the plan (no run): whether it
 *       can be run with a purchase, and why not — 'saving' (its first year of drawing is a later tax year), 'way' (its way of
 *       drawing buys a ladder or a floor, or holds no pots of its own: only Pots & Valves and Buckets hold them), 'phased' (a
 *       quarter tax-free only for some years, none at the switch), 'noPots' (no pension to buy from) — the person's age, the
 *       sexes to read the life tables for, the tax years, the yields a ladder is priced on, the pension today and how its
 *       tax-free part is taken
 *   runBought(plan, { today, trial, onProgress })  → { ok, side, figures, took, basis }   one side: `trial` null, the plan as
 *       it is; else { kind: 'quote', cost, annual, rises } or { kind: 'ladder', amount, rises, fromTaxYear, toTaxYear, yieldPct }
 *
 * The figures of a side are the ones "Will it last?" reads off the same run (OneAnswer.oneAnswer; the cuts as its tile counts
 * them): how often the money lasts (100 − ruin.mc: of how many futures, and the percentage the page says), what is left at
 * the end in a poor (1 in 10), middle and good (1 in 10) future, in how many futures income was cut and by how much a year
 * typically, and the income that arrives whatever markets do (life.js floorAt: State Pension and other income, after tax,
 * today's money) in the years worth naming. Plain data out.
 */
import { contextFor } from '../../reading/context.js';
import { testTodayOf } from '../../reading/testToday.js';
import { planFor, oneTestRun } from './lastsRun.js';
import { oneAnswer } from '../../services/OneAnswer.js';
import { planToAgeOf } from '../shared/rules.js';
import { floorAt, lifeOf } from './life.js';
import { deriveTiming } from '../../services/PlanTiming.js';
import { ladderYieldsOf } from '../../services/LadderYield.js';
import { withLadderYield } from '../../reading/ladderYield.js';
import { PNV_FAMILY } from '../../services/NamedStarts.js';
import { STRATEGY_NAME } from '../../services/MonthDecision.js';
import { boughtSettings, taxFreeOf, pensionOf, ladderRowsOf, ladderCostOf, ladderYieldFor, taxYearOf, LADDER_LABEL, ANNUITY_LABEL, quoteCheck, ladderCheck } from './bought.js';

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

function settingsOf(plan, today) {
  // (7.29.0) the test today (src/reading/testToday.js): a plan drawing from today's figures and the years left, as every page
  const ctx = contextFor(plan, { today });
  return { now: ctx.now, settings: testTodayOf(plan, ctx).settings };
}

/** How the plan takes its tax-free part from today (the run's own config, after the years already lived): 'ufpls', 'drawdown' or 'phased'. */
function accessOf(p) {
  const c = (p && p.pnvCfg) || {};
  if (c.accessMethod !== 'ufpls') return 'drawdown';
  return +c.ufplsYears > 0 && !c.ufplsThenPcls ? 'phased' : 'ufpls';
}

function basisOf(plan, today) {
  const { now, settings } = settingsOf(plan, today);
  const timing = deriveTiming(settings, now);
  const p = planFor(settings, now);
  const strategyId = settings.strategyId || 'pots-and-valves';
  const life = lifeOf(plan, now, { settings, startAge: p.startAge });
  const currentTaxYear = taxYearOf(today);
  const lived = p.yearOffset > 0 ? p.yearOffset : 0;
  // the age at the run's start (the plan's first year of drawing, or the year it has reached)
  const startAge = +p.startAge || 0;
  const access = accessOf(p);
  const pension = pensionOf(settings);
  const why = (timing.planYearNow ?? 0) < 0 ? 'saving' : !PNV_FAMILY.includes(strategyId) ? 'way' : access === 'phased' ? 'phased' : !(pension > 0) ? 'noPots' : null;
  const y = ladderYieldsOf(withLadderYield(settings, { now }));
  const spAge = p.spAnnual > 0 && Number.isFinite(+p.spStartYear) && +p.spStartYear < 99 ? startAge + Math.max(0, +p.spStartYear) : null;
  return {
    now, settings, timing, p, strategyId, lived,
    basis: {
      ok: true, runs: !why, why, strategyId, way: STRATEGY_NAME[strategyId] || strategyId, locked: isLocked(plan), retired: settings.retired !== false,
      ageNow: Number.isFinite(life.ageNow) ? Math.floor(life.ageNow) : null, ageKnown: !!life.ageKnown, sex: life.sex, sexGiven: !!life.sexGiven, by: life.by,
      currentTaxYear, firstTaxYear: timing.firstTaxYear, planYearNow: timing.planYearNow ?? 0, startAge, runFirstTaxYear: timing.firstTaxYear + lived,
      spAge, years: p.durationYears, endAge: startAge + (+p.durationYears || 0),
      access, pension: Math.round(pension),
      yields: { real: y.real, cash: y.cash, realFrom: y.realFrom, cashFrom: y.cashFrom, asOf: y.asOf }
    }
  };
}

export function boughtBasis(plan, { today }) {
  return plain(basisOf(plan, today).basis);
}

/** The run years worth naming the income-anyway at: now, the ladder's first and last years, the State Pension's first. */
function floorYears(p, b, trial) {
  const n = Math.max(1, +p.durationYears || 1);
  const ks = [0];
  if (b.spAge != null) ks.push(b.spAge - b.startAge);
  if (trial && trial.kind === 'quote') ks.push(10, 20);   // a level income's worth wears down with prices: shown ten and twenty years on
  if (trial && trial.kind === 'ladder') { ks.push(trial.fromTaxYear - b.currentTaxYear); ks.push(trial.lastPriced - b.currentTaxYear); ks.push(trial.lastPriced - b.currentTaxYear + 1); }
  return [...new Set(ks.filter((k) => Number.isInteger(k) && k >= 0 && k < n))].sort((a, c) => a - c);
}

/** One side's figures: the run, read as "Will it last?" reads it, and the income that arrives whatever markets do. */
/**
 * The income that arrives whatever markets do, after tax, in run years `ks` (life.js floorAt). A lump sum is not such income,
 * and neither is a taxable account spent down (the plan's need reads both as other income in the years they pay), so the
 * floor is read with the lump sums and the taxable account left out, on both sides alike.
 */
function floorOf(settings, now, b, ks) {
  const sF = { ...settings, windfalls: [], taxableStart: 0 };
  const pF = planFor(sF, now);
  return ks.map((k) => ({ k, age: b.startAge + k, net: floorAt(sF, pF, k, now) }));
}

function figuresOf(settings, now, b, trial) {
  const { p, r } = oneTestRun(settings, now);
  const a = r && r.affordable ? oneAnswer(r, p) : null;
  if (!a) return { affordable: false };
  const futures = Math.round(a.futures) || 0;
  const c = a.cuts;
  const cutN = c && c.cutN > 0 && (c.typicalCutTotal > 0 || c.worstCutTotal > 0) ? +c.cutN : 0;   // as the result's tile counts it
  const floor = floorOf(settings, now, b, floorYears(p, b, trial));
  return {
    affordable: true, futures, chancePct: a.chancePct, lastN: Math.round(futures * a.chancePct / 100),
    bad: a.badCaseLeft, mid: a.typicalLeft, good: a.goodCaseLeft,
    kind: r.ruinLabel ? 'cut' : 'ran-out',   // as "Will it last?" words its line (oneAnswerView kindOf: a way that cuts says "paid in full")
    cut: { n: cutN, of: c ? +c.futures || futures : futures, perYear: cutN ? Math.round(+c.typicalCutPerYear || 0) : 0 },
    floor, toAge: planToAgeOf(+p.startAge || 0, +p.durationYears || 0)
  };
}

/**
 * The purchase a trial makes, in the settings' own plan years (the engine moves them to the day it runs from). Null with a
 * reason when it cannot be made: 'boxes' (a box is out of bounds), 'tooDear' (what leaves is more than the pension holds),
 * 'nothingPriced' (every year of the ladder is past the last gilt in issue).
 */
export function purchaseOf(trial, b, settings, today) {
  const toPlanYear = (Y) => Y - b.firstTaxYear;   // a tax year as a plan year of the settings
  if (trial.kind === 'quote') {
    const q = quoteCheck({ cost: trial.cost, annual: trial.annual, rises: trial.rises });
    if (!q.ok) return { purchase: null, reason: 'boxes' };
    const cost = q.values.cost;
    const taxFree = taxFreeOf({ access: b.access, cost, pension: pensionOf(settings) });
    if (cost + taxFree > pensionOf(settings) + 1e-6) return { purchase: null, reason: 'tooDear', cost, taxFree };
    return { purchase: { cost, taxFree, taxFreeYear: toPlanYear(b.currentTaxYear), income: { label: ANNUITY_LABEL, annual: q.values.annual, rises: q.values.rises, startYear: toPlanYear(b.currentTaxYear) } }, cost, taxFree };
  }
  const l = ladderCheck({ amount: trial.amount, rises: trial.rises, fromTaxYear: trial.fromTaxYear, toTaxYear: trial.toTaxYear, yieldPct: trial.yieldPct }, { todayIso: today });
  if (!l.ok) return { purchase: null, reason: 'boxes' };
  const v = l.values;
  const rows = ladderRowsOf({ amount: v.amount, fromTaxYear: v.fromTaxYear, toTaxYear: v.toTaxYear, todayIso: today });
  const priced = rows.filter((r) => r.priced);
  if (!priced.length) return { purchase: null, reason: 'nothingPriced' };
  const { y } = ladderYieldFor(v.rises, b.yields, v.yieldPct ?? null);
  const cost = ladderCostOf(rows, y).cost;
  const taxFree = taxFreeOf({ access: b.access, cost, pension: pensionOf(settings) });
  if (cost + taxFree > pensionOf(settings) + 1e-6) return { purchase: null, reason: 'tooDear', cost, taxFree };
  const lastPriced = priced[priced.length - 1].taxYear;
  return { purchase: { cost, taxFree, taxFreeYear: toPlanYear(b.currentTaxYear), income: { label: LADDER_LABEL, annual: v.amount, rises: v.rises, startYear: toPlanYear(v.fromTaxYear), endYear: toPlanYear(lastPriced) } }, cost, taxFree, y, lastPriced, fromTaxYear: v.fromTaxYear };
}

/**
 * @param {object} plan   a saved plan, brought up to date in memory
 * @param {{ today: string, trial?: object|null, onProgress?: Function }} o
 */
export function runBought(plan, { today, trial = null, onProgress = null } = {}) {
  const tell = (i, n) => { if (typeof onProgress === 'function') onProgress(i, n); };
  const { now, settings, basis: b } = basisOf(plan, today);
  if (!b.runs) return plain({ ok: false, why: b.why, basis: b });
  tell(0, 1);
  if (!trial) {
    const figures = figuresOf(settings, now, b, null);
    tell(1, 1);
    return plain({ ok: true, side: 'asIs', figures, took: null, basis: b });
  }
  const made = purchaseOf(trial, b, settings, today);
  if (!made.purchase) return plain({ ok: false, why: made.reason, took: made.cost != null ? { cost: Math.round(made.cost), taxFree: Math.round(made.taxFree || 0) } : null, basis: b });
  const s = boughtSettings(settings, made.purchase);
  const figures = figuresOf(s, now, b, trial.kind === 'ladder' ? { kind: 'ladder', fromTaxYear: made.fromTaxYear, lastPriced: made.lastPriced } : { kind: 'quote' });
  // the plan as it is, at the same years (no run: the floor is read off the plan's own settings)
  const floorAsIs = figures.affordable ? floorOf(settings, now, b, figures.floor.map((x) => x.k)) : [];
  tell(1, 1);
  return plain({ ok: true, side: 'bought', figures, floorAsIs, took: { cost: Math.round(made.cost), taxFree: Math.round(made.taxFree), total: Math.round(made.cost + made.taxFree) }, ...(made.lastPriced ? { lastPriced: made.lastPriced, y: made.y } : {}), basis: b });
}
