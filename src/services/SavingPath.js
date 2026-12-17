/**
 * The saving path of a plan locked while still saving, drawn on V7's saving-years engine (6.22.0, plan document
 * version 3; research/saver-lock-and-savings-growth.md §4.2; our decision (A) of 2 Oct 2026: "for NEW locks use
 * V7's saving-years engine (one future per life, 1-in-10 line) for the saving path").
 *
 * Until 6.22.0 the path was the FCA's three fixed rates (2/5/8% nominal), pension only, in the prices of the day it was
 * drawn (PlanDocument.buildAccumulationPath — still used to READ the documents locked before; services/SaverReading.js).
 * This one:
 *  - counts the pension AND the ISA, and what goes into each every month (the Saving tab's contributions,
 *    grossed up, and "Into ISAs and savings"), both raised each year by the planner's "Raise contributions by";
 *  - grows them on 1,000 futures, one per life (V7's lives, seed 0 — the same lives V7's question B uses), month by
 *    month: the pension at the saving mix (what you hold, diversifiers counted with bonds; else the plan's allocation),
 *    sliding to the plan's allocation over the last ten years; the ISA as the plan says ("Mostly cash": the cash factor;
 *    "Invested like my pension": the pension's mix; no choice: the fixed 3% a year the engines run such a plan at) — or,
 *    when the ISA funds in the list of funds to test decide, at those funds' own mix (their runs follow them);
 *    the plan's fund and platform charge off every month;
 *  - stores, for the start of each year to the stop, the middle line and the 1-in-10 bad and good lines of pension + ISA,
 *    in pounds of the day (`nominal`, what a recorded pot is compared with — each future carries its own prices, so no
 *    price guess is needed) and in the prices of the day it was drawn (`real`, what the document's table shows); the
 *    pension's and the ISA's own middle lines; and what had gone in.
 *
 * Drawn when a plan is locked or its document refreshed, in both views through the one document run
 * (answers/plan/lastsRun.js savingPathFor, in the engine worker; step F5). Pure: no DOM, no storage, no clock (the caller passes `now`). Plain JSON out — no typed arrays,
 * functions or lives (CLAUDE.md: never store functions or samples in the plan document).
 */
import { windowChosenOf, windowYearsOf } from './Phases.js';
import { livesList } from '../answers/shared/lives.js';
import { savingPlan, savingYearsByLife, riseYearOf } from '../answers/shared/saving.js';
import { bandIndexes } from '../answers/shared/band.js';
import { contributionBreakdown } from './AccumulationEngine.js';
import { proportions as holdingsProportions, pensionPotFromHoldings } from './Holdings.js';
import { holdingsLines, normaliseWrapper, numOrNull } from './HoldingsRecord.js';
import { chargesPctOf, monthlyChargeFactor } from './Charges.js';
import { isaGrowthOf } from './IsaGrowth.js';
import { isaFundsSavingMix } from './IsaFunds.js';
import { RISK_PRESETS } from './GlidepathService.js';
import { savingMixOf, PRICE_RISE_PCT } from './SaverPayIn.js';
import { ISA_DEFAULTS } from '../constants.js';

export const SAVING_PATH_VERSION = 3;
export const SAVING_PATH_LIVES = 1000;
export const SAVING_PATH_SEED = 0;

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const r0 = (v) => Math.round(v);
const monthKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

/** Shares : bonds : cash of a mix, as shares of 1. Null when there is nothing in it. */
function mix3(equity, bond, cash) {
  const t = num(equity) + num(bond) + num(cash);
  return t > 0 ? { equity: num(equity) / t, bond: num(bond) / t, cash: num(cash) / t } : null;
}

/** The saving levels a person may choose (7.10.0, services/Phases.js SAVING_LEVELS; GlidepathService.RISK_PRESETS' names). */
const SAVING_LEVELS = ['cautious', 'balanced', 'adventurous'];
/**
 * The saving level the person chose for the plan (7.10.0: `phases.saving.strategy.level`), only when it is stored; null
 * otherwise. A level the plan is only read at (derived) is never read here: the engine reads a choice, nothing derived.
 */
export function storedSavingLevelOf(phases) {
  const st = phases && typeof phases === 'object' && phases.saving && typeof phases.saving === 'object' ? phases.saving.strategy : null;
  const level = st && typeof st === 'object' ? st.level : null;
  return SAVING_LEVELS.includes(level) ? level : null;
}

/**
 * The pension's mixes: while saving (the saving level the person chose — `phases.saving.strategy.level`, 7.10.0 — else
 * what you hold, else the saving mix kept from an answer — `accumulation.savingMix`, research/saving-enough-and-check-in.md
 * 4.4 — else the plan's allocation) and at the stop (the plan's allocation). With no level chosen and no saving mix kept,
 * exactly the mixes it always was.
 * @param {object|null} [phases]  the plan's `phases` root as stored (only a chosen level is read from it)
 */
export function savingPathMixes(settings, prop, accumulation = null, phases = null) {
  const s = settings || {};
  const drawing = mix3(s.equityMin, s.bondMin, s.cashTarget) || { ...RISK_PRESETS.balanced };
  const level = storedSavingLevelOf(phases);
  const chosen = level ? mix3(RISK_PRESETS[level].equity, RISK_PRESETS[level].bond, RISK_PRESETS[level].cash) : null;
  // (7.12.0, lead decision 4) what is held decides the saving mix only once the person has accepted it as the plan ("This is
  // how I want to hold it": phases.moving.agreed); until then the plan is tested on its own mix, as What you hold says, so
  // marking a holding never changes the answer without a word
  const agreed = phases && typeof phases === 'object' && phases.moving && typeof phases.moving === 'object' ? phases.moving.agreed : null;
  // (the agreement as Phases.storedAgreementOf reads it: a way of drawing, how it was agreed — Phases.AGREED_HOWS — and when)
  const accepted = !!(agreed && typeof agreed === 'object' && typeof agreed.strategyId === 'string' && agreed.strategyId && ['done', 'asHeld', 'nothing'].includes(agreed.how) && typeof agreed.at === 'string');
  const held = !chosen && accepted && prop && prop.total > 0 ? mix3(prop.buckets.shares, (prop.buckets.bonds || 0) + (prop.buckets.diversifiers || 0), prop.buckets.cash) : null;
  const kept = chosen || held ? null : savingMixOf(accumulation);
  return { saving: chosen || held || kept || drawing, drawing, fromHoldings: !!held, ...(kept ? { fromSavingMix: true } : {}), ...(chosen ? { fromLevel: level } : {}) };
}

/** The ISA lines under What you hold, summed; null when there are none. */
function isaFromHoldings(lines) {
  const isa = lines.filter((l) => l && normaliseWrapper(l.wrapper) === 'ISA' && numOrNull(l.value) != null);
  return isa.length ? isa.reduce((t, l) => t + numOrNull(l.value), 0) : null;
}

/** careful / middling / good positions of a list of n figures (V7's bandIndexes): sorted upwards. */
function spread(values) {
  const s = Array.from(values).sort((a, b) => a - b);
  const at = bandIndexes(s.length);
  return { careful: r0(s[at.careful]), middling: r0(s[at.middling]), good: r0(s[at.good]) };
}

/** A figure handed in explicitly: a number of £0 or more, else null (not given: the path reads its own). */
const given = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/**
 * What the saving years run on, read once from the plan's facts (buildSavingPath's inputs): the years to the stop, the
 * pension and savings today, what goes into each a month, the charge, how the savings grow, the mixes — exact figures, plain
 * data (no typed arrays, no functions), so the plan test can carry it in a plan's settings and draw the same lives again
 * (stopPotsByLife). `head0`: the path head's fields read from the same figures (rounded as the path stores them).
 */
export function savingCoreFrom({ settings = {}, timing, accumulation = null, holdings = null, explicit = null, phases = null } = {}) {
  const s = settings || {};
  const a = accumulation || {};
  const x = explicit && typeof explicit === 'object' ? explicit : {};
  const lines = holdingsLines(holdings);
  const prop = lines.length ? holdingsProportions(lines) : null;
  const fromLedger = pensionPotFromHoldings(lines);
  const potGiven = given(x.potNow);
  const potNow = potGiven != null ? potGiven : fromLedger > 0 ? fromLedger : (num(a.potNow) > 0 ? num(a.potNow) : null);
  const isaLedger = isaFromHoldings(lines);
  const isaGiven = given(x.isaNow);
  const isaNow = isaGiven != null ? isaGiven : isaLedger != null ? isaLedger : Math.max(0, num(s.isaBalance));
  let totalMonthly = 0;
  try { if (num(a.netMonthly) > 0 || num(a.employerMonthly) > 0) totalMonthly = contributionBreakdown({ netMonthly: num(a.netMonthly), salary: num(a.salary), schemeType: a.schemeType || 'ras', employerMonthly: num(a.employerMonthly) }).totalMonthly || 0; } catch (e) { totalMonthly = 0; }
  if (!(totalMonthly > 0) && prop && prop.contributions.monthly > 0) totalMonthly = prop.contributions.monthly;
  if (given(x.totalMonthly) != null) totalMonthly = given(x.totalMonthly);
  const isaMonthly = given(x.isaMonthly) != null ? given(x.isaMonthly) : num(a.isaMonthly) > 0 ? num(a.isaMonthly) : 0;
  const escalationPct = num(a.escalationPct);
  // (F2) the months to the stop (the timing's own count, from this month to the month work stops): when they are not the
  // whole years the ages give, the saving lives run those months, the last year cut short at the stop, and `months` says so.
  // A stop a whole number of years away keeps the core it always had, key for key.
  const byAges = Math.max(0, Math.round(timing.shapeAgeNow - timing.currentAge));
  const M = Number.isInteger(timing.monthsToStop) && timing.monthsToStop >= 0 ? timing.monthsToStop : null;
  const partYear = M != null && M !== 12 * byAges;
  const years = partYear ? Math.ceil(M / 12) : byAges;
  const chargesPct = chargesPctOf(s);
  const isaGrowth = isaGrowthOf(s);
  // An ISA made of the ISA funds in the list of funds to test: the runs follow those funds whatever the choice says, so the
  // path does too — the funds' own mix on the same futures (review of 6.22.0; services/IsaFunds.js).
  const fundsMix = isaFundsSavingMix(s);
  const mixes = savingPathMixes(s, prop, a, phases);
  const isaReturn = fundsMix || isaGrowth ? null : (Number.isFinite(+s.isaReturn) ? +s.isaReturn : ISA_DEFAULTS.RETURN);
  const head0 = {
    potNow: potNow == null ? null : r0(potNow), potSource: potNow == null ? null : potGiven != null ? (typeof x.potSource === 'string' ? x.potSource : 'check-in') : (fromLedger > 0 ? 'holdings' : 'accumulation'),
    isaNow: r0(isaNow), isaSource: isaGiven != null ? 'check-in' : isaLedger != null ? 'holdings' : 'settings',
    totalMonthly: r0(totalMonthly), isaMonthly: r0(isaMonthly), escalationPct, chargesPct,
    isaGrowth, ...(fundsMix ? { isaFromFunds: true, isaMix: fundsMix } : isaGrowth ? {} : { isaReturn }),
    mixes: { saving: mixes.saving, drawing: mixes.drawing, fromHoldings: mixes.fromHoldings }
  };
  // what goes in is raised each year as the plan says (lead4.md D16, step F1): the price rise every saving figure assumes
  // (PRICE_RISE_PCT, what a plan kept from an answer stores) is each future's own prices, as the answer has it (escalation
  // null); any other rise is that share a year in pounds of the day; none, the same pounds each year. One rule for the pot
  // at the stop on every page, for the path a lock keeps and for the lives the plan test draws (ruling 8).
  const withPrices = Math.abs((+escalationPct || 0) - PRICE_RISE_PCT) < 1e-9;
  const core = { years, potNow, isaNow, totalMonthly, isaMonthly, escalation: withPrices ? null : escalationPct / 100, isaEscalation: escalationPct / 100, chargesPct, isaGrowth: isaGrowth || null,
    isaReturn, fundsMix: fundsMix || null, mixes: { saving: mixes.saving, drawing: mixes.drawing },
    // the years the mix moves over (7.15.0): the plan's moving window, only when it has chosen one (else the test's own 10)
    ...(windowChosenOf({ phases }) ? { slideYears: windowYearsOf({ phases }) } : {}),
    // (F2) the months to the stop, when they are not whole years (savingYearsByLife's `months`)
    ...(partYear ? { months: M } : {}) };
  return { core, head0, prop };
}

/**
 * The saving years over `count` lives (seed 0, V7's lives), from a core (savingCoreFrom): savingYearsByLife's arrays, the ISA
 * at its fixed rate where the plan has no ISA choice. → { out: { pension, savings, price, paidIn } (life i, year y at
 * i × W + y, pounds of the day), W }.
 */
/**
 * The saving path's lives, `count` of them for T years (V7's lives, seed SAVING_PATH_SEED): the first of one longer list,
 * kept. Each life is the first years of a longer one and life i does not depend on how many there are (lives.js), and the
 * saving years read only their own years of it, so the figures are the same to the bit (step P3's speed).
 */
let LIVES_KEPT = null;
function savingLives(count, T) {
  if (!LIVES_KEPT || LIVES_KEPT.count < count || LIVES_KEPT.T < T) {
    // (ten years more than asked: an answer asks again at later stops, a year at a time)
    const c = Math.max(count, LIVES_KEPT ? LIVES_KEPT.count : 0), t = Math.max(T, LIVES_KEPT ? LIVES_KEPT.T : 0) + 10;
    LIVES_KEPT = { count: c, T: t, lives: livesList(c, t, { seed: SAVING_PATH_SEED }) };
  }
  return LIVES_KEPT.count === count ? LIVES_KEPT.lives : LIVES_KEPT.lives.slice(0, count);
}

const GROW_MEMO = new Map();
const GROW_MEMO_SIZE = 4;
function growLives(core, count, env = {}) {
  // the last few, kept by their core and count (read only by their callers): an answer asks the plan keeping would write at
  // each amount it tries, and the saving years are the same at every amount (step P3's speed: each was 1,000 lives again)
  const made = !!(env && env.futureReturns);                         // tests: made-up futures, never kept
  const key = made ? null : JSON.stringify([core, count]);
  const hit = made ? null : GROW_MEMO.get(key);
  if (hit) return hit;
  const res = growLivesOnce(core, count, env);
  if (made) return res;
  GROW_MEMO.set(key, res);
  while (GROW_MEMO.size > GROW_MEMO_SIZE) GROW_MEMO.delete(GROW_MEMO.keys().next().value);
  return res;
}
function growLivesOnce(core, count, env = {}) {
  const { years, potNow, isaNow, totalMonthly, isaMonthly, chargesPct, isaGrowth, fundsMix, mixes } = core;
  const household = {
    people: [{ who: 'you', age: 0, pots: { pension: potNow, isa: isaNow }, saving: { payIn: { total: totalMonthly }, savingsIn: isaMonthly } }],
    chargesPct, ...(isaGrowth ? { isaGrowth } : {}), portfolio: { kind: 'risk', level: 'balanced' }
  };
  const plan = savingPlan(household, years, { mix: mixes.drawing, savingMix: mixes.saving, ...(core.slideYears != null ? { slideYears: core.slideYears } : {}) });
  const lives = env && env.futureReturns ? livesList(count, years + 1, { seed: SAVING_PATH_SEED, futureReturns: env.futureReturns }) : savingLives(count, years + 1);
  const esc = core.escalation;
  const out = savingYearsByLife(plan, 0, lives, { ...(esc === null ? {} : { escalation: esc }), ...(fundsMix ? { savingsMix: fundsMix } : {}), ...(core.months != null ? { months: core.months } : {}) });
  const W = years + 1;
  if (!isaGrowth && !fundsMix) {
    // No choice (a plan locked before it, unlocked again without one): the ISA at the fixed rate the engines run such a
    // plan at — each month's payment in, the month's growth, then the charge; the same in every future in pounds of the day.
    const q = Math.pow(1 + core.isaReturn, 1 / 12), chargeM = monthlyChargeFactor(chargesPct);
    const fixed = new Float64Array(W);
    let sav = isaNow; fixed[0] = sav;
    // (F2) the stop's months: the last year cut short at the stop when they are not whole years
    const M = core.months != null ? core.months : 12 * years;
    for (let y = 0; y < years; y++) {
      // (the fixed rate's payments rise by the plan's yearly rise, on the plan's own years: riseYearOf)
      for (let m = 12 * y; m < Math.min(12 * y + 12, M); m++) sav = (sav + isaMonthly * Math.pow(1 + core.isaEscalation, riseYearOf(m, years, M))) * q * chargeM;
      fixed[y + 1] = sav;
    }
    for (let i = 0; i < count; i++) for (let y = 0; y < W; y++) out.savings[i * W + y] = fixed[y];
  }
  return { out, W };
}

const LIVES_MEMO = new Map();
const LIVES_MEMO_SIZE = 4;
/**
 * Each life's pension and savings when work stops, at today's prices (each life's own prices to the stop), for the first
 * `count` lives: the pots the plan test of a plan still saving draws from, life by life (lead4-engine.md ruling 8; the
 * path's own figures at its last year, before the spread). → { years, pension: Float64Array, savings: Float64Array }, or
 * null with no pension pot on record. The last few are kept by their core and count. `env.futureReturns`: tests only.
 */
export function stopPotsByLife(core, count, env = {}) {
  if (!core || core.potNow == null || !(count > 0)) return null;
  const made = !!(env && env.futureReturns);                         // tests: made-up futures, never kept
  const key = made ? null : JSON.stringify([core, count]);
  const hit = made ? null : LIVES_MEMO.get(key);
  if (hit) return hit;
  const { out, W } = growLives(core, count, env);
  const pension = new Float64Array(count), savings = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const k = i * W + core.years, P = out.price[k];
    pension[i] = out.pension[k] / P; savings[i] = out.savings[k] / P;
  }
  const res = { years: core.years, pension, savings };
  if (made) return res;
  LIVES_MEMO.set(key, res);
  while (LIVES_MEMO.size > LIVES_MEMO_SIZE) LIVES_MEMO.delete(LIVES_MEMO.keys().next().value);
  return res;
}

/**
 * Draw the path.
 * @param {object} a  { settings (Stress), timing (deriveTiming), accumulation (the planner's saved inputs), holdings (the
 *                    record or its lines), now, lives?, env? ({ futureReturns } for tests: V7's lives.js), explicit?, phases? }
 *   pensionBand true: each year also carries the pension's bad and good cases in today's money (realCareful, realGood)
 *   phases    the plan's `phases` root (7.10.0): a saving level the person chose decides the saving mix (savingPathMixes)
 *   explicit  { potNow, isaNow, totalMonthly, isaMonthly } (research/saving-enough-and-check-in.md 5.3): each one given is
 *             used in place of what the path would read — a saver's first check-in draws the path from its own pension,
 *             ISA and what goes into each, never from the holdings ledger or the saved settings, and the head says so
 *             (`potSource: 'check-in'`). The holdings then decide only the saving mix. A lock (7.12.0) passes the pension
 *             today every screen reads (services/PensionToday.js) with its own `potSource`: 'holdings', 'accumulation',
 *             'record' or 'plan'.
 * @returns {null | object}  null unless retiring later; the block stored as `planDocument.accumulation`
 */
export function buildSavingPath({ settings = {}, timing, accumulation = null, holdings = null, now = new Date(), lives: count = SAVING_PATH_LIVES, env = {}, explicit = null, phases = null, pensionBand = false } = {}) {
  if (!timing || timing.mode !== 'future' || !(timing.currentAge > 0)) return null;
  const { core, head0, prop } = savingCoreFrom({ settings, timing, accumulation, holdings, explicit, phases });
  const head = {
    version: SAVING_PATH_VERSION, asOf: monthKey(now), drawnAt: now.toISOString(), lives: count, seed: SAVING_PATH_SEED,
    startAge: timing.currentAge, retireAge: timing.shapeAgeNow, years: core.years, ...(core.months != null ? { months: core.months } : {}),
    ...head0,
    mixText: prop && prop.total > 0 ? (Math.round(prop.buckets.shares * 100) + '% shares · ' + Math.round(prop.buckets.bonds * 100) + '% bonds · ' + Math.round((prop.buckets.diversifiers || 0) * 100) + '% diversifiers · ' + Math.round(prop.buckets.cash * 100) + '% cash') : null
  };
  // Locked with no pension pot on record: the gap is recorded, never a path from the pots the strategy was tested on.
  if (core.potNow == null) return JSON.parse(JSON.stringify({ ...head, path: [] }));
  const { out, W } = growLives(core, count, env);
  const years = core.years;
  const path = [];
  const tot = new Float64Array(count), real = new Float64Array(count), pen = new Float64Array(count), penReal = new Float64Array(count), isa = new Float64Array(count), isaReal = new Float64Array(count);
  for (let y = 0; y < W; y++) {
    for (let i = 0; i < count; i++) {
      const k = i * W + y, P = out.price[k];
      pen[i] = out.pension[k]; isa[i] = out.savings[k]; tot[i] = pen[i] + isa[i];
      real[i] = tot[i] / P; penReal[i] = pen[i] / P; isaReal[i] = isa[i] / P;
    }
    // (F2) a stop that is not a whole number of years away: the last row is the stop itself, its months said (`months`)
    const stopRow = core.months != null && y === years;
    path.push({
      year: y, age: stopRow ? timing.shapeAgeNow : timing.currentAge + y, ...(stopRow ? { months: core.months } : {}),
      nominal: spread(tot), real: spread(real),
      // `pensionBand` (step F1): the pension's own bad and good cases in today's money, from the same lives — the pot at the
      // stop's middle with its band (services/PotsAtStop.js, src/reading/atStop.js); a lock's stored path keeps its shape
      pension: (() => { const pr = spread(penReal); return pensionBand ? { middling: spread(pen).middling, real: pr.middling, realCareful: pr.careful, realGood: pr.good } : { middling: spread(pen).middling, real: pr.middling }; })(),
      isa: { middling: spread(isa).middling, real: spread(isaReal).middling },
      paidIn: r0(out.paidIn[y])
    });
  }
  return JSON.parse(JSON.stringify({ ...head, path }));
}
