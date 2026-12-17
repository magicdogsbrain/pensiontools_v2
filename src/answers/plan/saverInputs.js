/**
 * A saved saver's plan read as question B (research/saving-enough-and-check-in.md 4.4, release step R2): the plan's own
 * figures as SCHEMA_B inputs, so the plan's verdict — "are you paying in enough, and what would be?" — is answerB itself.
 * One test, no second model: the count, the incomes from the stop, the gap and what would be enough are B's, worked out on
 * the same lives.
 *
 *   saverInputsOf(plan, { today, checkIn }) → { ok: true, inputs, env, notes } | { ok: false, why }
 *   saverDraftOf(plan, { today })           → { ok: true, values, exactMix, mixes } | { ok: false, why }: the same inputs
 *                                              as the text of question B's boxes (the rail's "Ask a question", 4.1), and
 *                                              the plan's own mixes B runs with
 *     inputs   SCHEMA_B inputs, checked (validate.js checkInputs)
 *     env      { mix, savingMix, scheme?, fromPlan } — the plan's own mixes, exact, so no mix is rounded to a level; the
 *              plan itself as B reads it (below)
 *     notes    what the screen says beside the verdict (and, 7.22.0, where the mix while saving comes from — `savingMixFrom`,
 *              `savingLevel` — with the two mixes exact: `savingMix`, `drawingMix`): the plan's aim a year before tax and a month after it, the plan's
 *              own yearly rise in pay-ins when it is not the price rise B assumes (and something goes in), the share of pay
 *              while it agrees, where the pot came from (`potFrom`: the check-in, a record, What you hold, the saved pot
 *              today, the answer the plan was kept from, or none), whether it is a couple's plan read alone, and (`way`, only
 *              when it is so) the way the plan draws when that is not pots and valves or buckets
 *     why      'notSaving' (no saving years: retired, or no age to stop at) | 'noAim' (no income set) | 'invalid'
 *
 * What it reads (4.4): the age today and the age to stop from the Timing block (else the Saving tab's ages, when the
 * plan is placed by them, LifeStage 4.6); the pot from the check-in being read, else the newest pot record, else the
 * pension lines under What you hold, else the Saving tab's pot today; what goes in from the check-in, else the
 * Accumulation settings — a share of pay while it agrees with the pounds (services/SaverPayIn.js), else your part and your
 * employer's in pounds as they land (AccumulationEngine.contributionBreakdown) — read as rising with prices, B's rule; the
 * State Pension and a final-salary pension from the plan's settings; ISAs and savings and what goes into them; the plan's
 * allocation and the saving mix the path uses (SavingPath.savingPathMixes: what you hold, else the kept saving mix, else
 * the allocation); the charge, how savings grow and the plan's last age (counted on the plan's own clock); and the plan's
 * income as the engines read it from its start — the figure in force then, a year before tax, as a month after tax by
 * the one tax module — with the steps after it as B's spending shape.
 *
 * The plan itself (the lead's ruling 10, lead4.md D12): `env.fromPlan` carries the plan, the stop and the amount read here
 * and the plan's charge to the hundredth; question B then runs its drawing years on that plan's own (keep/planPath.js
 * planAtStop through planCaseOf), at its stop and amount and at every stop and amount B's levers ask, so the verdict is the
 * plan's own test ("Does it last?") and what would be enough is asked of the plan. B's inputs here are the saving years
 * (what is held and what goes in) and the words; the State Pension's date, the access method, the final-salary rule, the
 * plan-to age, lump sums and a taxable account are read from the plan by the plan's own reading, never from these inputs.
 * The answer a plan was kept from is never put in the plan's place: a plan kept from A, B or C reads the same.
 * The chance for what would be enough (`confidence`) is the plan's level (life.planLevelOf) when the answer it was kept
 * from chose one, else B's own default.
 * A couple's plan is read alone (one person, their own figures) until couples are read together (release step R5), and
 * `notes.couple` says so.
 *
 * Money taken from a pension flexibly (research/plan-start.md §2 J; services/FlexibleAccess.js): a plan that carries the
 * person's `flexibleAccess` (a saving plan made on going back to work) is read as someone already drawing (`you.alreadyDrawing`,
 * B's own yes/no), so B's verdict — and "Am I saving enough?" opened from the plan with its figures — says the £10,000
 * limit on what goes in, as B says it to anyone who has drawn. A plan without it is read as before (B's default, no).
 *
 * Pure: no clock, no storage, no runs. A check-in (release step R3; answers/plan/checkIn.js) is read before the plan: its
 * pot ({ pension, isa }), its pay and what goes in ({ kind, ownPct, employerPct | own, employer | total, savingsIn }, what
 * lands a month) and a pause still running (nothing going in now) — checkInPayIn turns it into B's pay-in. The check-in's
 * verdict is this same test on its figures: no second model.
 */
import { accessOf } from '../../reading/access.js';
import { statePensionOf as statePensionOfPlan } from '../../reading/statePension.js';
import { SCHEMA_B } from '../b/schema.js';
import { checkInputs, draftTextOf } from '../shared/validate.js';
import { fullStatePensionYearly, SAVING, LEVEL_DEFAULT } from '../shared/rules.js';
import { keptSexOf, planLevelOf } from './life.js';
import { planLevelChosen, windowChosenOf, windowYearsOf } from '../../services/Phases.js';
import { effectiveStressSettings, planStage } from '../../services/PlanReading.js';
import { deriveTiming } from '../../services/PlanTiming.js';
import { proportions } from '../../services/Holdings.js';
import { holdingsLines } from '../../services/HoldingsRecord.js';
import { savingPathMixes } from '../../services/SavingPath.js';
import { amountAtAge } from '../../services/IncomeSchedule.js';
import { chargesPctOf, CHARGES_LIMITS } from '../../services/Charges.js';
import { isIsaGrowth } from '../../services/IsaGrowth.js';
import { RISK_PRESETS } from '../../services/GlidepathService.js';
import { savingMixOf, PRICE_RISE_PCT } from '../../services/SaverPayIn.js';
import { saverFacts, payInOf } from '../../services/SaverFacts.js';
import { bandsOf, netOf } from './about.js';
import { flexibleAccessAlong } from '../../services/FlexibleAccess.js';
import { dateOf } from './dates.js';
import { spYearlyOf, spStartOf, spAgeOnDayOf } from '../../services/StatePensionStart.js';


const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hasSavingSettings = (plan) => !!(plan && plan.accumulationTool && isObj(plan.accumulationTool.settings));
const accOf = (plan) => (plan && plan.accumulationTool && isObj(plan.accumulationTool.settings) ? plan.accumulationTool.settings : {});
const LEVELS = ['cautious', 'balanced', 'adventurous'];

/** Whether a mix is a level's own, to the last bit (RISK_PRESETS). */
const isPreset = (mix, level) => !!mix && !!RISK_PRESETS[level] && ['equity', 'bond', 'cash'].every((k) => (mix[k] || 0) === (RISK_PRESETS[level][k] || 0));

/** The risk level nearest a mix by its share in shares (the level only names the mix in B's words; the run uses the mix). */
function levelOf(mix) {
  if (!mix) return 'balanced';
  let best = 'balanced', gap = Infinity;
  for (const k of LEVELS) { const d = Math.abs((RISK_PRESETS[k].equity || 0) - (mix.equity || 0)); if (d < gap) { gap = d; best = k; } }
  return best;
}

/**
 * The plan's income as the engines read it from its start (IncomeSchedule.scheduleFromSteps: the saved per-year schedule
 * first, else the steps compiled from the start age, else the flat target), a year before tax: the figure in force at
 * `headAge` and how it moves from there (the step in force: falling, moving evenly to the next step, or level), with every
 * step after it. Not the first step the plan holds: "About you and when" moves the stop without moving the steps, so a
 * plan whose stop moved later starts part-way down its steps, and the figure tested is the one it would draw then.
 */
function aimOf(ss, headAge) {
  const sched = Array.isArray(ss.targetSchedule) && ss.targetSchedule.length ? num(ss.targetSchedule[0]) : null;
  if (ss.incomeShape === 'phases' && Array.isArray(ss.incomeSteps) && ss.incomeSteps.length) {
    const priced = ss.incomeSteps.filter((s) => s && num(s.amount) > 0 && num(s.fromAge) != null)
      .map((s) => ({ fromAge: num(s.fromAge), amount: +s.amount, decline: num(s.decline) || 0, glide: !!s.glideToNext }))
      .sort((a, b) => a.fromAge - b.fromAge);
    if (!priced.length) return null;
    // the step in force at the start (amountAtAge's own choice); none yet, or £0 then: the first step above £0, as before
    const at = priced.reduce((k, s, i) => (s.fromAge <= headAge ? i : k), -1);
    const inForce = sched != null && sched > 0 ? sched : at >= 0 ? amountAtAge(priced.map((s) => ({ fromAge: s.fromAge, amount: s.amount, decline: s.decline, glideToNext: s.glide })), headAge, 0) : 0;
    if (!(inForce > 0)) return { head: { ...priced[0], fromAge: headAge }, later: priced.slice(1) };
    const step = at >= 0 ? priced[at] : null;
    return { head: { fromAge: headAge, amount: inForce, decline: step ? step.decline : 0, glide: !!step && step.glide && at + 1 < priced.length }, later: priced.slice(at + 1) };
  }
  const flat = sched != null ? sched : num(ss.baseSalary);
  return flat > 0 ? { head: { fromAge: headAge, amount: flat, decline: 0, glide: false }, later: [] } : null;
}

/** "Falls by", in the steps B can hold (shape.js SHAPE_LIMITS.fallsPct: 0.25% to 10% in steps of 0.25). */
const fallsOf = (pct) => clamp(Math.round(pct * 4) / 4, 0.25, 10);

/** The plan's aim as B's spend: the figure in force at the start a month after tax, the later steps as B's spending shape. */
function spendOf(aim, bands, stopAge, endAge) {
  if (!aim) return null;
  const { head } = aim;
  const month = (gross) => Math.round(netOf(gross, bands) / 12);
  const thenOf = (s) => (s.decline > 0 ? { then: 'falls', fallsPct: fallsOf(s.decline) } : s.glide ? { then: 'glides' } : { then: 'level' });
  const amount = clamp(month(head.amount), 1, 50_000);
  const later = aim.later.filter((s) => s.fromAge > Math.max(stopAge, head.fromAge) && s.fromAge < endAge && s.amount > 0);
  const spend = { kind: 'amount', amount, ...(later.length || head.decline > 0 || head.glide ? thenOf(head) : {}) };
  if (later.length) spend.steps = later.map((s) => ({ fromAge: s.fromAge, perMonth: clamp(month(s.amount), 1, 50_000), ...thenOf(s) }));
  if (spend.then === 'glides' && !later.length) delete spend.then;
  return { spend, aimYearly: Math.round(head.amount), aimMonthly: amount };
}

/** What goes in, as the plan's saved settings say it (B's pay-in and the share it was read from): the check-in's prefill. */
export const planPayInOf = (plan) => { const p = payInOf(accOf(plan)); return { payIn: p.b, share: p.share }; };

/**
 * A check-in's pay-in as B's (research/saving-enough-and-check-in.md 5.1, 5.6): the kind the person gave it in, what lands
 * a month. A pause still running at the check-in reads as nothing going in now — the verdict at £0 now — in the same kind,
 * so what would be enough is still said as a share of pay to a share payer. A share needs the pay it is of.
 */
export function checkInPayIn(ci) {
  const p = isObj(ci) && isObj(ci.payIn) ? ci.payIn : null;
  if (!p) return null;
  const pausedNow = isObj(ci.paused) && typeof ci.paused.from === 'string' && ci.paused.to == null;
  const cap = SAVING.payInCeiling;
  const m = (v) => (pausedNow ? 0 : clamp(round2(num(v) || 0), 0, cap));
  if (p.kind === 'share') return { kind: 'share', pay: Math.min(5_000_000, Math.max(0, num(ci.pay) || 0)), ownPct: pausedNow ? 0 : clamp(num(p.ownPct) || 0, 0, 100), employerPct: pausedNow ? 0 : clamp(num(p.employerPct) || 0, 0, 100) };
  if (p.kind === 'split') return { kind: 'split', own: m(p.own), employer: m(p.employer) };
  return { kind: 'total', total: m(p.total) };
}

/** Whether B's pay-in puts anything in a month. */
function paysIn(p) {
  if (!isObj(p)) return false;
  if (p.kind === 'split') return p.own > 0 || p.employer > 0;
  if (p.kind === 'share') return p.pay > 0 && (p.ownPct > 0 || p.employerPct > 0);
  return p.total > 0;
}

/** The State Pension as B takes it: the full amount (as B assumes it), a forecast a year, or none. */
function statePensionOf(ss) {
  // (F1d) the one amount every run of the plan counts (StatePensionStart.spYearlyOf)
  const yearly = round2(spYearlyOf(ss).yearly);
  if (!(yearly > 0)) return { kind: 'none' };
  if (Math.abs(yearly - fullStatePensionYearly()) < 0.01) return { kind: 'full' };
  return { kind: 'forecast', yearly: Math.min(20_000, round2(yearly)) };
}

/** A final-salary pension as B takes it, from the plan's settings. */
function finalSalaryOf(ss, clockAge) {
  const amount = num(ss.dbAmount) || 0;
  if (!(amount > 0)) return { has: false };
  const from = num(ss.dbStartAge) > 0 ? num(ss.dbStartAge) : clockAge + (num(ss.dbStartYear) || 0);
  return { has: true, yearly: clamp(Math.round(amount), 1, 200_000), fromAge: clamp(Math.round(from), 50, 75) };
}

/**
 * @param {object} plan   a saved plan, brought up to date in memory
 * @param {{ today: string, checkIn?: object|null, plans?: object[] }} o  `plans`: the plans at hand (plans or entries), so
 *   money taken flexibly on a plan before this one is read too (FlexibleAccess.flexibleAccessAlong)
 */
export function saverInputsOf(plan, { today, checkIn = null, plans = [] } = {}) {
  const now = dateOf(today);
  let ss, stage;
  try { ss = effectiveStressSettings(plan, { now }); stage = planStage(plan, { now }); } catch { return { ok: false, why: 'notSaving' }; }
  const t = deriveTiming(ss, now);
  const acc = accOf(plan);
  // the facts, one reader for every saver screen (services/SaverFacts.js): the age rolled forward, the age to stop, the pot
  // today (the check-in's, the newest record, What you hold, the pot saved, the plan's own pension total, or none)
  const ci = isObj(checkIn) ? checkIn : null;
  const facts = saverFacts(plan, ss, { now, checkIn: ci });
  if (!facts.saving) return { ok: false, why: 'notSaving' };
  // Two ages: the plan's own clock (its year 0's age, which its years and its last age count from) and the age its income
  // is read at. With the Timing block's ages they are one, the start. A plan placed by the Saving tab's ages (4.6)
  // still runs on its old clock — "About you and when" shows its last age from it — while the person stops at the
  // Accumulation stop, so the income is read there: confirming the ages unchanged on About then changes nothing here.
  const age = facts.age, stopAge = facts.stopAge;
  const clockAge = num(t.shapeAgeNow) || stopAge;
  const headAge = t.mode === 'future' ? clockAge : stopAge;

  const bands = bandsOf(ss);
  const duration = num(ss.duration) || 0;
  const endAge = clamp(Math.round(clockAge + duration), 75, 105);
  const aim = ss.incomeNotSet ? null : spendOf(aimOf(ss, headAge), bands, stopAge, endAge);   // no income given: no aim, never the default (7.12.0)
  if (!aim) return { ok: false, why: 'noAim' };

  const lines = holdingsLines(plan && plan.holdings);
  const pot = facts.pot.pension;
  let potFrom = facts.pot.from;
  const isa = facts.pot.isa;

  const ciPayIn = ci ? checkInPayIn(ci) : null;
  const read = ciPayIn ? { payIn: ciPayIn, share: ciPayIn.kind === 'share' && ciPayIn.pay > 0 ? ciPayIn : null } : { payIn: facts.payIn.b, share: facts.payIn.share };
  // what goes into ISAs and savings: the check-in's when it says (nothing while a pause runs), else the plan's
  const ciSavingsIn = ciPayIn && isNum(ci.payIn.savingsIn) ? (isObj(ci.paused) && ci.paused.to == null ? 0 : ci.payIn.savingsIn) : null;
  let prop = null;
  try { const p = proportions(lines); if (p.total > 0) prop = p; } catch { prop = null; }
  // the saving level the person chose (7.10.0, phases.saving.strategy.level) decides the saving mix when it is stored
  const mixes = savingPathMixes(ss, prop, acc, plan && plan.phases);
  const charge = chargesPctOf(ss);

  let inputs = {
    household: 'single',
    you: { pot: clamp(Math.round(pot), 0, 10_000_000), age, statePension: statePensionOf(ss), finalSalary: finalSalaryOf(ss, clockAge), payIn: read.payIn, ...(flexibleAccessAlong(plan, plans) ? { alreadyDrawing: true } : {}) },
    stop: { age: stopAge },
    spend: aim.spend,
    savings: clamp(Math.round(isa), 0, 10_000_000),
    savingsIn: clamp(round2(ciSavingsIn != null ? ciSavingsIn : num(acc.isaMonthly) || 0), 0, 10_000),
    savingRisk: levelOf(mixes.saving),
    risk: levelOf(mixes.drawing),
    charge: clamp(round2(Math.round(charge / CHARGES_LIMITS.step) * CHARGES_LIMITS.step), CHARGES_LIMITS.min, CHARGES_LIMITS.max),
    ...(isIsaGrowth(ss.isaGrowth) ? { isaGrowth: ss.isaGrowth } : {}),
    endAge,
    confidence: LEVEL_DEFAULT
  };
  // how the tax is added back, so what leaves take-home pay is said exactly (7.12.0): the plan's own scheme, with its pay
  const scheme = hasSavingSettings(plan) ? { kind: facts.payIn.scheme, salary: facts.payIn.salary } : null;
  // the plan itself (the lead's ruling 10): B's drawing years are this plan's own at each stop and amount B asks
  // (keep/planPath.js planAtStop), so every figure they read is the plan's — the State Pension's date, the access method,
  // the final-salary rule, the plan-to age, lump sums, a taxable account — and the charge is the plan's to the hundredth
  // — in the plan's own way of drawing (the lead's ruling 7): Pots & Valves, Buckets in order, or a way that buys its
  // income, whose verdict is whether each life's pot at the stop buys it, as the plan's own test reads its lives
  // — and the months to the stop as the plan's own test counts them (the timing's, SavingPath.savingCoreFrom), so the pot at
  // the stop B reads in each life is the one the plan's test draws, a stop part-way through a year included (saving.js); a stop
  // the whole years of the ages away hands on nothing, so its reading is what it was, key for key
  const months = t.mode === 'future' && Number.isInteger(t.monthsToStop) && t.monthsToStop >= 0 && t.monthsToStop !== 12 * (stopAge - age) ? { monthsToStop: t.monthsToStop } : {};
  const fromPlan = { plan, stopAge, monthly: aim.aimMonthly, charge, ...months };
  // the plan's own mixes, exact — unless they are the levels named, exactly (a plan kept as an answer's levels): then the
  // levels say them, and B's boxes hold them as they are (saverDraftOf `exactMix`)
  const exactLevels = isPreset(mixes.drawing, inputs.risk) && isPreset(mixes.saving, inputs.savingRisk);
  // how the tax-free part is taken (step F2, lead4.md D6; src/reading/access.js): the plan's one field — the plan's own test
  // reads it through fromPlan; B opened from the plan carries it as "already had the tax-free part" (saverDraftOf)
  const taxEnv = accessOf(plan).method === 'drawdown' ? { taxFreeTaken: true } : {};
  // "Start moving N years before you stop" (7.17.0): ONE setting — the plan's chosen window, as its own saving test reads it
  // (SavingPath.savingCoreFrom); a plan that never chose hands on nothing, so B's own ten years stand, to the last digit
  const slideEnv = windowChosenOf(plan) ? { slideYears: windowYearsOf(plan) } : {};
  // (F1c) the State Pension's age is the plan's own (reading/statePension.js, the one reader every page reads: its date, an
  // age typed, or the law's for the person's age), never one B works out again from the age alone
  let spRead = null;
  try { spRead = statePensionOfPlan(plan, { now }); } catch { spRead = null; }
  // (F1d) where the law's age has months, its years and months ("66 and 9 months"), never rounded to a whole age
  // (7.36.0, one clock) a saved date: the age on its day in years and months (StatePensionStart.spAgeOnDayOf, the age every
  // page says it with), so the answers' runs start it on its day, never at the whole age reached in its tax year
  const savedDay = spRead && spRead.startDate ? (() => { const st = spStartOf(ss, now); return st.from === 'date' ? spAgeOnDayOf(ss, st.day, now) : null; })() : null;
  const spYM = savedDay ? { years: savedDay.years, months: savedDay.months }
    : spRead && spRead.startMonths > 0 && spRead.lawAge > 0 ? { years: spRead.lawAge, months: spRead.startMonths } : spRead ? { years: Math.round(spRead.startAge) } : null;
  // (7.36.0) a saved date: the age on its day said in the words (`words`), the years the runs count left as they were
  const spDayWords = spRead && spRead.startDate && spRead.startAgeWords && spRead.startAgeWords !== String(spYM && spYM.years) ? { words: spRead.startAgeWords } : {};
  const spEnv = spRead && spRead.kind !== 'none' && spRead.startAge > 0 ? { statePensionAge: { ...spYM, from: spRead.ageFrom || null, ...spDayWords } } : {};
  const env = { ...(exactLevels ? {} : { mix: mixes.drawing, savingMix: mixes.saving }), ...(scheme ? { scheme } : {}), ...taxEnv, ...slideEnv, ...spEnv, fromPlan };

  // the answer's own level (7.8.0): the person's only when they chose it (the kept answer row's `levelChosen`); a level
  // stored before 7.8.0 ("9 in 10" was everyone's default) is Balanced. No figure of the plan's, so it stays the answer's
  // for as long as the plan keeps the record of it — with a check-in too
  // whatever answer the plan was kept from (A, B, C or D), as "Does it last?" reads it (life.planLevelOf)
  if (planLevelChosen(plan)) inputs.confidence = planLevelOf(plan);
  // which figures for how long people live (7.8.0): the kept answer's, only when it said one (a plan saves none of its own);
  // else the box's default, not said (the figures for women). The saver's plan is read for one person, so `you` alone —
  // that person's own figures, from whatever answer the plan was kept from (life.keptSexOf, as "Does it last?" reads them)
  const keptSex = keptSexOf(plan);
  if (keptSex === 'f' || keptSex === 'm') inputs.you.sex = keptSex === 'f' ? 'female' : 'male';

  const checked = checkInputs(SCHEMA_B, inputs, { today });
  if (!checked.ok) return { ok: false, why: 'invalid', errors: checked.errors };
  inputs = checked.inputs;

  // the plan's own rise in pay-ins (escalationPct, % a year in pounds of the day): B reads what goes in as rising with
  // prices; a plan that raises it by another figure is told so (4.4) — until R4 reads the plan's own rise. Nothing going
  // in, or no saving figures at all: there is nothing to rise, so nothing is said.
  const esc = num(acc.escalationPct) || 0;
  const hasSaving = !!(plan && plan.accumulationTool && isObj(plan.accumulationTool.settings));
  const goesIn = paysIn(inputs.you.payIn) || inputs.savingsIn > 0;
  const rise = !hasSaving || !goesIn || Math.abs(esc - PRICE_RISE_PCT) < 1e-9 ? null : { pct: esc, path: esc < PRICE_RISE_PCT ? 'less' : 'more' };
  // a couple's plan is read on its own until two plans are read together (release step R5): the screen says so
  const couple = !!(plan && plan.household && typeof plan.household.partnerScenarioId === 'string' && plan.household.partnerScenarioId)
    || !!(plan && isObj(plan.fromAnswer) && plan.fromAnswer.household === 'couple');
  return {
    ok: true, inputs, env,
    notes: {
      aimYearly: aim.aimYearly, aimMonthly: inputs.spend && inputs.spend.amount != null ? inputs.spend.amount : aim.aimMonthly, stopAge,
      rise, share: read.share ? { ownPct: read.share.ownPct, employerPct: read.share.employerPct } : null,
      potFrom, fromAccumulation: !!stage.fromAccumulation, couple,
      // (7.22.0) where the mix while saving comes from (SavingPath.savingPathMixes): the saving level chosen, what is held as
      // agreed, the saving mix kept from an answer, or the plan's own mix; and the mix itself, exact
      savingMixFrom: mixes.fromLevel ? 'level' : mixes.fromHoldings ? 'holdings' : mixes.fromSavingMix ? 'kept' : 'plan',
      ...(mixes.fromLevel ? { savingLevel: mixes.fromLevel } : {}),
      savingMix: { ...mixes.saving }, drawingMix: { ...mixes.drawing }
    }
  };
}

/**
 * The key a run of the plan's verdict is filed under: the plan, and every input the run reads — a plan whose saving
 * figures have not changed keeps its answer; any change asks again.
 */
export function saverRunKey(planId, read) {
  if (!read || !read.ok) return null;
  const { fromPlan, ...env } = read.env || {};
  return 'saver:' + String(planId) + ':' + JSON.stringify([read.inputs, env]) + (fromPlan ? ':' + hashOf(JSON.stringify(fromPlan)) : '');
}

/** A short hash of a text (FNV-1a, 32 bits, twice): the run key names the plan read without carrying it. */
function hashOf(text) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x811c9dc5) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

/**
 * The plan's figures as question B's draft (4.1: the rail's "Ask a question" opens B with the plan's figures, instead of
 * empty): saverInputsOf's inputs as the text B's boxes hold (validate.js draftTextOf — parseDraft reads them back to the
 * same inputs), so the person asking B from their plan sees the answer their plan gives. B's boxes hold a risk level:
 * `exactMix` says the levels are the plan's mixes exactly (a plan kept from B, read as kept), and `mixes` is null; else
 * `mixes` is the plan's own mixes with the levels the boxes name them by ({ risk, savingRisk, mix, savingMix }), which the
 * draft carries (draft/load) so B runs on them, as the plan's own reading does, while those boxes stay as loaded.
 * @returns {{ ok: true, values: object, exactMix: boolean, mixes: object|null } | { ok: false, why: string }}
 */
export function saverDraftOf(plan, { today, plans = [] } = {}) {
  const read = saverInputsOf(plan, { today, plans });
  if (!read.ok) return { ok: false, why: read.why };
  const exactMix = !read.env || !read.env.mix;
  // (step F2) a plan that takes every pound taxed carries that too, so B opened from it counts the plan's own tax
  // read as kept (the answer's own levels): the levels alone, with the access method when the plan takes every pound taxed
  const levels = { risk: read.inputs.risk, savingRisk: read.inputs.savingRisk };
  // (7.22.0) "Start moving N years before you stop": the plan's own number, as its own test reads it (env.slideYears), so B
  // opened from the plan moves the mix over the same years; a plan that never chose hands on nothing
  const slide = read.env && Number.isInteger(read.env.slideYears) ? { slideYears: read.env.slideYears } : null;
  const taxed = read.env && read.env.taxFreeTaken ? { taxFreeTaken: true } : null;
  const mixes = exactMix ? (taxed || slide ? { ...levels, ...(taxed || {}), ...(slide || {}) } : null) : { ...levels, mix: read.env.mix, savingMix: read.env.savingMix || read.env.mix, ...(taxed || {}), ...(slide || {}) };
  // (a plan's part in pounds is what lands: with no way said, B reads it so — payIn.js — and the line under the boxes says it)
  return { ok: true, values: draftTextOf(SCHEMA_B, read.inputs), exactMix, mixes };
}
