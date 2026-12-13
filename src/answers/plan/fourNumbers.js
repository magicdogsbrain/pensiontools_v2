/**
 * The four numbers (7.16.0): when I stop, what I spend (until when), what I pay in, how sure. Fix the others, work one
 * out. One engine behind the Saving tab's block and every quick question: it dispatches to the solvers question A and
 * question B already have, on the plan's own figures (answers/plan/saverInputs.js, B's plan path) or on figures typed
 * with no plan at all. No arithmetic of its own: every figure here is one A or B worked out.
 *
 *   ASKS                 the five things that can be worked out: payIn, stop, spend, lasts, chance
 *   LEVERS               "what matters most": the five changes tried one at a time
 *   numbersOf(inputs)    B's inputs → the four numbers as they stand { stopAge, spend, endAge, payIn, pension, employer,
 *                        savingsIn, level, ageNow }
 *   withNumbers(inputs, set, { lever }) → B's inputs with the numbers in `set` put in (and one lever, when given)
 *   prepare({ inputs, env, set, lever })  → { inputs, env }: as withNumbers, and a plan's own settings for the levers a
 *                        plan holds itself (charges, the State Pension's date, the plan-to age) on a copy of the plan
 *                        (env.fromPlan.plan): nothing is ever written
 *   runFourNumbers({ inputs, env, ask, set }, deps)  → the answer (see `summaryOf`), plain JSON
 *   runLevers({ inputs, env, ask, set, base }, deps, onProgress) → the levers, each with its answer, the biggest move first
 *   fourNumbersPlanPatch(plan, set, { today }) → { ok, patch, previous, problem }: "Use these in my plan", the plan's own
 *                        writes (saving.js wantWrites, about.js aboutPatch, checkIn.js settingsFromCheckIn, Phases)
 *
 * `deps`: { answerB(inputs, env), answerA(inputs, env), aEnv? } — the worker's, or the tests'. A plan's A runs on the env
 * "When could I retire?" uses (src/reading/whenStop.js), handed in as deps.aEnv.
 *
 * Pure: no clock, no storage, no DOM.
 */
import { SCHEMA_A } from '../a/schema.js';
import { checkInputs } from '../shared/validate.js';
import { payInParts } from '../shared/payIn.js';
import { LEVEL_FAILS20, SAVING, RULES } from '../shared/rules.js';
import { CHARGES_LIMITS } from '../../services/Charges.js';
import { wantWrites, savedWant, scaledSpendPlan } from './saving.js';
import { aboutPatch, applyPatch, get, savedAbout } from './about.js';
import { settingsFromCheckIn } from './checkIn.js';
import { SAVING_WRITES, SAVING_WANT_WRITES } from './schema.js';
import { planLevelOf } from '../../services/Phases.js';
import { phaseChoicePatch } from './review.js';
import { planStage } from '../../services/PlanReading.js';
import { checkInAllowed } from '../../services/LifeStage.js';
import { dateOf } from './dates.js';

export const ASKS = Object.freeze(['payIn', 'stop', 'spend', 'lasts', 'chance']);
export const LEVELS = Object.freeze(['careful', 'balanced', 'bold']);
/** The changes "what matters most" tries, one at a time, in this order before they are ranked. */
/** "Your number" without the State Pension (7.16.0): your own State Pension taken out, one person's plan only; never a lever. */
export const NO_STATE_PENSION = Object.freeze({ id: 'noStatePension' });

export const LEVERS = Object.freeze([
  Object.freeze({ id: 'oneMoreYear', years: 1 }),
  Object.freeze({ id: 'payMore', monthly: 100 }),
  Object.freeze({ id: 'lowerCharges', by: 0.5 }),
  Object.freeze({ id: 'spendLess', share: 0.1 }),
  Object.freeze({ id: 'statePensionLater', years: 1 })
]);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const round2 = (x) => Math.round(x * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** A chance as whole futures in 20, never rounded up past the level it passes (a level passes at 1 − t/20). */
export const in20 = (w) => (isNum(w) ? Math.max(0, Math.min(20, Math.floor(w * 20 + 1e-9))) : null);

/** The four numbers as B's inputs hold them (one person: a couple's plan is read alone, as the saver's verdict reads it). */
export function numbersOf(inputs) {
  const you = (inputs && inputs.you) || {};
  const parts = payInParts(you.payIn);
  const savingsIn = isNum(inputs && inputs.savingsIn) ? inputs.savingsIn : 0;
  const pension = round2(parts.total || 0);
  return {
    ageNow: you.age,
    stopAge: inputs && inputs.stop ? inputs.stop.age : null,
    spend: inputs && inputs.spend && inputs.spend.kind === 'amount' ? inputs.spend.amount : null,
    endAge: inputs ? inputs.endAge : null,
    pension, employer: round2(parts.employer || 0), savingsIn: round2(savingsIn),
    payIn: round2(pension + savingsIn),
    level: LEVELS.includes(inputs && inputs.confidence) ? inputs.confidence : 'balanced',
    charge: inputs ? inputs.charge : null,
    // (a plan whose spending changes later: `spend` is the amount it starts at, every later one kept in proportion)
    ...(hasLaterSteps(inputs) ? { steps: true } : {})
  };
}

/**
 * What goes in a month, `total` (pensions as they land, and ISAs and savings): a change goes on your own pension payments;
 * your employer's part stays as it is. Less than your employer's part takes from ISAs and savings, then from your
 * employer's part last. → { payIn (B's), savingsIn }
 */
export function payInFor(you, savingsIn, total) {
  const parts = payInParts(you && you.payIn);
  const now = round2((parts.total || 0) + (savingsIn || 0));
  if (!isNum(total) || Math.abs(total - now) < 0.005) return { payIn: copy(you && you.payIn), savingsIn };
  const employer = round2(parts.employer || 0);
  let pension = round2((parts.total || 0) + (total - now));
  let savings = savingsIn || 0;
  if (pension < employer) { savings = round2(Math.max(0, savings - (employer - pension))); pension = employer; }
  if (pension + savings > total + 0.005) pension = round2(Math.max(0, total - savings));
  pension = clamp(pension, 0, SAVING.payInCeiling);
  const payIn = parts.kind === 'total' || !(employer > 0) ? { kind: 'total', total: pension } : { kind: 'split', own: round2(Math.max(0, pension - employer)), employer };
  return { payIn, savingsIn: clamp(round2(savings), 0, 10_000) };
}

/** B's spend at a new amount a month: the later steps keep their place against the first (one share of it). */
function spendAt(spend, amount) {
  if (!isObj(spend) || spend.kind !== 'amount' || !isNum(amount)) return spend;
  const out = { ...copy(spend), amount: clamp(Math.round(amount), 1, 50_000) };
  if (Array.isArray(spend.steps) && spend.amount > 0) {
    const k = out.amount / spend.amount;
    out.steps = spend.steps.map((s) => ({ ...s, perMonth: clamp(Math.round(s.perMonth * k), 1, 50_000) }));
  }
  return out;
}

/**
 * B's inputs with the numbers of `set` put in — { stopAge, spend, endAge, payIn, level }, each left as it is when not
 * given — and one lever. A lever the plan holds itself (charges, the State Pension's date) is put into the plan's copy by
 * `prepare`; here it is put into the inputs too, so an answer with no plan reads it the same way.
 */
export function withNumbers(inputs, set = {}, { lever = null } = {}) {
  const out = copy(inputs);
  const s = set || {};
  if (isNum(s.stopAge)) out.stop = { ...(out.stop || {}), age: Math.round(s.stopAge) };
  if (isNum(s.spend)) out.spend = spendAt(out.spend, s.spend);
  if (isNum(s.endAge)) out.endAge = Math.round(s.endAge);
  if (isNum(s.payIn) && Math.abs(s.payIn - numbersOf(out).payIn) >= 0.005) { const p = payInFor(out.you, out.savingsIn || 0, s.payIn); out.you = { ...out.you, payIn: p.payIn }; out.savingsIn = p.savingsIn; }
  if (LEVELS.includes(s.level)) out.confidence = s.level;
  const L = lever ? LEVERS.find((x) => x.id === (lever.id || lever)) : null;
  if (L) {
    const n = numbersOf(out);
    if (L.id === 'oneMoreYear' && isNum(n.stopAge)) out.stop = { ...out.stop, age: Math.min(RULES.stopAgeMax, n.stopAge + L.years) };
    if (L.id === 'payMore') { const p = payInFor(out.you, out.savingsIn || 0, n.payIn + L.monthly); out.you = { ...out.you, payIn: p.payIn }; out.savingsIn = p.savingsIn; }
    if (L.id === 'lowerCharges') out.charge = Math.max(CHARGES_LIMITS.min, round2((isNum(out.charge) ? out.charge : SAVING.chargesPct) - L.by));
    if (L.id === 'spendLess' && isNum(n.spend)) out.spend = spendAt(out.spend, n.spend * (1 - L.share));
  }
  return out;
}

/** A plan whose spending has later steps, as B reads it (saverInputs.js spendOf: the steps after the stop). */
export const hasLaterSteps = (inputs) => !!(inputs && isObj(inputs.spend) && Array.isArray(inputs.spend.steps) && inputs.spend.steps.length);

/** The plan's settings with the State Pension a year (or `years`) later: by its date, else by its year. */
export function statePensionLater(ss, years = 1) {
  const out = { ...ss };
  const m = typeof ss.spStartDate === 'string' ? /^(\d{4})(.*)$/.exec(ss.spStartDate) : null;
  if (m && +ss.spWeeklyAmount > 0) out.spStartDate = String(+m[1] + years) + m[2];
  else if (isNum(+ss.statePensionYear) && ss.statePensionYear != null && ss.statePensionYear !== '') out.statePensionYear = +ss.statePensionYear + years;
  else return null;
  return out;
}

/**
 * The inputs and env an answer runs on: withNumbers, and on a plan (env.fromPlan) a copy of the plan carrying the levers it
 * holds itself and the plan-to age, so the plan path reads them. The copy is never written. A lever the plan cannot hold
 * (no State Pension to move) is `skip`.
 */
export function prepare({ inputs, env, set = {}, lever = null }) {
  const id = lever ? lever.id || lever : null;
  const L = id ? LEVERS.find((x) => x.id === id) || (id === NO_STATE_PENSION.id ? NO_STATE_PENSION : null) : null;
  const ins = withNumbers(inputs, set, { lever: L });
  let e = { ...(env || {}) };
  const from = e.fromPlan;
  if (L && L.id === 'statePensionLater' && !from) e = { ...e, statePensionLater: L.years };
  if (from && isObj(from.plan)) {
    const base = numbersOf(inputs);
    const endMove = isNum(set.endAge) && isNum(base.endAge) ? Math.round(set.endAge) - base.endAge : 0;
    // a spend typed, or 10% less, on a plan whose spending has later steps: every step scaled on the copy (the plan's own
    // writes move only the amount in force at the stop), and the copy's amount handed on so planAtStop reads it as it is
    const k = hasLaterSteps(inputs) && isNum(base.spend) && base.spend > 0 && isNum(numbersOf(ins).spend) ? numbersOf(ins).spend / base.spend : 1;
    const scale = Math.abs(k - 1) > 1e-9;
    const needs = scale || endMove !== 0 || (L && (L.id === 'lowerCharges' || L.id === 'statePensionLater' || L.id === 'noStatePension'));
    if (needs) {
      let plan = copy(from.plan);
      let monthly = from.monthly;
      if (scale) {
        const sc = scaledSpendPlan(plan, k, { today: e.today, tryOnly: true });
        if (!sc.ok) return { inputs: ins, env: e, skip: true, why: 'spendShape' };
        plan = copy(sc.plan);
        monthly = numbersOf(ins).spend;
      }
      const ss = isObj(plan.stressTool) && isObj(plan.stressTool.settings) ? plan.stressTool.settings : null;
      if (!ss) return { inputs: ins, env: e, skip: !!L };
      if (endMove !== 0 && isNum(+ss.duration)) ss.duration = Math.max(1, +ss.duration + endMove);
      let charge = from.charge;
      if (L && L.id === 'lowerCharges') { charge = Math.max(CHARGES_LIMITS.min, round2((isNum(from.charge) ? from.charge : +ss.chargesPct || 0) - L.by)); ss.chargesPct = charge; }
      if (L && L.id === 'statePensionLater') {
        const later = statePensionLater(ss, L.years);
        if (!later) return { inputs: ins, env: e, skip: true };
        Object.assign(ss, later);
      }
      if (L && L.id === 'noStatePension') {
        if (!(+ss.spWeeklyAmount > 0 || +ss.statePension > 0)) return { inputs: ins, env: e, skip: true };
        ss.spWeeklyAmount = 0; ss.statePension = 0;
      }
      e = { ...e, fromPlan: { ...from, plan, charge, monthly } };
    }
    // the searches of an amount (B's most a month) scale the whole shape on such a plan (keep/planPath.js planAtStop)
    if (hasLaterSteps(inputs)) e = { ...e, fromPlan: { ...e.fromPlan, scaleSteps: true } };
    // B reads the plan copy on its plan path and the inputs off it (a pension still closed at the stop, a spending
    // shape, a couple): a State Pension lever goes into both, and each path reads only its own, so it is never put in twice
    if (L && L.id === 'statePensionLater') e = { ...e, statePensionLater: L.years };
    if (L && L.id === 'noStatePension') return { inputs: { ...ins, you: { ...ins.you, statePension: { kind: 'none' } } }, env: e, skip: false };
  } else if (L && L.id === 'statePensionLater') {
    const sp = ins.you && ins.you.statePension;
    if (sp && sp.kind === 'none') return { inputs: ins, env: e, skip: true };
  } else if (L && L.id === 'noStatePension') {
    const sp = ins.you && ins.you.statePension;
    if (!sp || sp.kind === 'none') return { inputs: ins, env: e, skip: true };
    return { inputs: { ...ins, you: { ...ins.you, statePension: { kind: 'none' } } }, env: e, skip: false };
  }
  return { inputs: ins, env: e, skip: false };
}

/** A's inputs from B's: "show me ages" (or the age named), the same person, money and spending (src/reading/whenStop.js's way). */
export function aInputsOf(bInputs, today, stop = { kind: 'ages' }) {
  const { stop: _s, try: _t, ...rest } = bInputs || {};
  void _s; void _t;
  const you = { ...(rest.you || {}) };
  delete you.lump;
  return checkInputs(SCHEMA_A, { ...rest, you, stop }, { today });
}

const chanceOf = (r) => (r && r.chance && isNum(r.chance.weighted) ? r.chance.weighted : null);
const passes = (w, level) => isNum(w) && w >= 1 - LEVEL_FAILS20[level] / 20 - 1e-12;

/** What an answer of B says, kept small: the figures the four numbers' words read. */
function fromB(b, level) {
  if (!b || b.status === 'invalid') return null;
  const lv = b.levels || {};
  const at = b.enough && b.enough.atLevel ? b.enough.atLevel : null;
  return {
    status: b.status,
    chance: chanceOf(b),
    planToAge: b.chance ? b.chance.planToAge : null,
    verdict: b.verdict ? b.verdict.band : null,
    onCourse: !!b.onCourse,
    payInNow: b.payIn ? b.payIn.now : null,
    payInNeeded: lv[level] && isNum(lv[level].payIn) ? lv[level].payIn : null,
    payInNeededChance: lv[level] && isNum(lv[level].weighted) ? lv[level].weighted : null,
    savingsInNeeded: at && isNum(at.savingsIn) ? at.savingsIn : null,
    takeHome: at && isNum(at.takeHome) ? at.takeHome : null,
    spendMonthly: isNum(b.monthlyIfShort) ? b.monthlyIfShort : null,
    pots: Object.fromEntries(LEVELS.map((k) => [k, lv[k] && isNum(lv[k].pot) ? lv[k].pot : null])),
    potAtStop: b.potAtStop && b.potAtStop.now ? b.potAtStop.now : null,
    potAtStopNeeded: b.potAtStop && b.potAtStop.needed ? b.potAtStop.needed : null,
    runsOut: b.runsOut || null,
    runOutBad: b.wholeLife ? b.wholeLife.runOutAge : null,
    guaranteedMonthly: b.guaranteed ? b.guaranteed.monthlyAfterTax : null,
    stopLater: b.levers && b.levers.stopLater ? b.levers.stopLater.age : null,
    assumed: Array.isArray(b.assumed) ? b.assumed.map((a) => (a && a.text) || '').filter(Boolean).slice(0, 6) : [],
    head: b.sentences && b.sentences.head && b.sentences.head.text ? b.sentences.head.text : null
  };
}

const bEnvOf = (env) => ({ ...(env || {}), runsOut: true });

/** What an answer of A at a named age says, in fromB's shape (stopping now: B asks only about a stop to come). */
function fromA(a, level) {
  if (!a || a.status === 'invalid' || !a.shown) return null;
  const lv = a.shown.levels && a.shown.levels[level] ? a.shown.levels[level] : null;
  return {
    status: a.status, chance: isNum(a.shown.weighted) ? a.shown.weighted : a.chance ? a.chance.weighted : null,
    planToAge: a.chance ? a.chance.planToAge : null, verdict: a.shown.verdict, onCourse: a.shown.verdict === 'yes',
    payInNow: null, payInNeeded: null, payInNeededChance: null, savingsInNeeded: null, takeHome: null,
    spendMonthly: lv ? lv.monthly : null, pots: null, potAtStop: a.shown.potAtStop ? { careful: a.shown.potAtStop.careful, middling: a.shown.potAtStop.middling, good: a.shown.potAtStop.good } : null,
    runsOut: a.runsOut || null, runOutBad: a.shown.runOutAge, guaranteedMonthly: a.guaranteed ? a.guaranteed.monthlyAfterTax : null,
    stopLater: null, assumed: Array.isArray(a.assumed) ? a.assumed.map((x) => (x && x.text) || '').filter(Boolean).slice(0, 6) : [], head: null
  };
}

/** One answer at prepared numbers: B, or — stopping now (the stop at today's age) — A at that named age. */
function answerAt(p, level, deps, today) {
  const n = numbersOf(p.inputs);
  if (isNum(n.stopAge) && isNum(n.ageNow) && n.stopAge <= n.ageNow) {
    const a = aInputsOf(p.inputs, today, { kind: 'age', age: n.ageNow });
    if (!a.ok) return null;
    const { fromPlan: _f, ...plain } = p.env;
    void _f;
    return fromA(deps.answerA(a.inputs, deps.aEnv ? { ...deps.aEnv, today, detail: 'answer', runsOut: true } : { ...plain, detail: 'answer', runsOut: true }), level);
  }
  return fromB(deps.answerB(p.inputs, bEnvOf(p.env)), level);
}

/**
 * The answer to one ask: the numbers as tried, and the figure worked out.
 *   ask 'payIn'  → payIn: { pension, savingsIn, total, takeHome, chance } (B's least pay-in at the level) or null (out of reach)
 *   ask 'stop'   → stop: { age, chance, rows: [{ age, chance, monthly }] }: A's sweep finds it, B settles it (the first age
 *                  B's own test passes at the level, the age before checked too)
 *   ask 'spend'  → spend: { monthly } (B's most a month at the level, paying in as now)
 *   ask 'lasts'  → lasts: { typical, worst, worstLasts, endAge }: when the money runs out, in the middling failing future
 *                  and in the worst 1 in 10
 *   ask 'chance' → the chance alone
 * Every answer carries `b`: B's figures at the numbers tried (the chance, the pots, the pot needed at each level).
 */
export function runFourNumbers({ inputs, env, ask, set = {} }, deps) {
  if (!ASKS.includes(ask)) throw new Error('fourNumbers: no ask called "' + ask + '"');
  const p = prepare({ inputs, env, set });
  const n = numbersOf(p.inputs);
  const level = n.level;
  const runB = (ins, e = p.env) => deps.answerB(ins, bEnvOf(e));
  const out = { ask, level, numbers: n, status: 'ok' };
  if (ask === 'stop') {
    const today = env && env.today;
    const a = aInputsOf(p.inputs, today);
    if (!a.ok) return { ...out, status: 'invalid', problems: Object.entries(a.errors).map(([field, messageId]) => ({ field, messageId })) };
    // A's env: a plan's is "When could I retire?"'s (deps.aEnv); with no plan, the same env as B's, every age
    const { fromPlan: _f, ...plain } = p.env;
    void _f;
    const ar = deps.answerA(a.inputs, deps.aEnv ? { ...deps.aEnv, today } : { ...plain, detail: 'all' });
    if (!ar || ar.status === 'invalid' || !Array.isArray(ar.ages)) return { ...out, status: 'invalid', problems: (ar && ar.problems) || [] };
    const rows = ar.ages.map((r) => ({ age: r.age, chance: isNum(r.weighted) ? r.weighted : null, monthly: r.levels && r.levels[level] ? r.levels[level].monthly : null }));
    const found = ar.levels && ar.levels[level] ? ar.levels[level].stopAge : null;
    if (!isNum(found)) return { ...out, status: 'none', stop: { age: null, rows }, b: null };
    // B settles it: the first age B's test passes at the level, from A's age (on the same figures as every other ask)
    const at = (age) => fromB(runB({ ...p.inputs, stop: { ...p.inputs.stop, age } }), level);
    let age = Math.max(found, n.ageNow + 1);
    let b = at(age);
    for (let k = 0; b && !passes(b.chance, level) && k < 3; k++) {
      const next = isNum(b.stopLater) ? b.stopLater : age + 1;
      if (next > RULES.stopAgeMax) { b = null; break; }
      age = next; b = at(age);
    }
    if (!b || !passes(b.chance, level)) return { ...out, status: 'none', stop: { age: null, rows }, b: null };
    for (let k = 0; age - 1 > n.ageNow && k < 3; k++) {
      const before = at(age - 1);
      if (!before || !passes(before.chance, level)) break;
      age -= 1; b = before;
    }
    return { ...out, numbers: { ...n, stopAge: age }, stop: { age, chance: b.chance, rows }, b };
  }
  const b = answerAt(p, level, deps, env && env.today);
  if (!b) return { ...out, status: 'invalid' };
  if (ask === 'payIn') {
    const pension = b.payInNeeded;
    const savingsIn = isNum(b.savingsInNeeded) ? b.savingsInNeeded : n.savingsIn;
    out.payIn = pension === null ? null : { pension, savingsIn, total: round2(pension + savingsIn), takeHome: b.takeHome, chance: b.payInNeededChance };
    if (b.status === 'guaranteed-only') out.payIn = { pension: 0, savingsIn: 0, total: 0, takeHome: 0, chance: b.chance, anyway: true };
  }
  if (ask === 'spend') out.spend = { monthly: b.spendMonthly };
  if (ask === 'lasts') out.lasts = { ...(b.runsOut || { typical: null, worst: b.runOutBad, worstLasts: false }), endAge: b.planToAge };
  return { ...out, b };
}

/**
 * "What matters most": the same numbers after each lever, one at a time, each answered by B at the numbers of the answer
 * (for 'stop', at the age worked out). Each { id, chance, delta, figure } — `figure`: the ask's own figure after the change
 * where B gives it (the pay-in needed, the most a month, the run-out ages) — ranked by how much it moves the chance, the
 * biggest first. A lever the plan cannot take (no State Pension) is left out.
 */
export function runLevers({ inputs, env, ask, set = {}, base = null }, deps, onProgress = null) {
  // at the numbers of the answer: the age, the pay-in or the amount worked out put in, so each change moves the answer shown
  const at = { ...(set || {}) };
  if (ask === 'stop' && base && base.stop && isNum(base.stop.age)) at.stopAge = base.stop.age;
  if (ask === 'payIn' && base && base.payIn && isNum(base.payIn.total)) at.payIn = base.payIn.total;
  if (ask === 'spend' && base && base.spend && base.spend.monthly > 0) at.spend = base.spend.monthly;
  const level = numbersOf(withNumbers(inputs, at)).level;
  let baseChance = base && base.b ? base.b.chance : null;
  if ((ask === 'payIn' && at.payIn !== undefined) || (ask === 'spend' && at.spend !== undefined)) {
    const b0 = answerAt(prepare({ inputs, env, set: at }), level, deps, env && env.today);
    baseChance = b0 ? b0.chance : null;
  }
  const out = [];
  const stopped = (() => { const n = numbersOf(withNumbers(inputs, at)); return isNum(n.stopAge) && isNum(n.ageNow) && n.stopAge <= n.ageNow; })();
  LEVERS.forEach((L, i) => {
    if (typeof onProgress === 'function') onProgress(i, LEVERS.length);
    if (stopped && (L.id === 'oneMoreYear' || L.id === 'payMore')) return;   // stopped already: no more work, nothing paid in
    const p = prepare({ inputs, env, set: at, lever: L });
    if (p.skip && p.why === 'spendShape') { out.push({ id: L.id, failed: true, chance: null, delta: null, figure: null }); return; }
    if (p.skip) return;
    let b = null;
    // (a change this plan's settings cannot take is named as not worked out, never a broken list)
    try { b = answerAt(p, level, deps, env && env.today); } catch { out.push({ id: L.id, failed: true, chance: null, delta: null, figure: null }); return; }
    if (!b || !isNum(b.chance)) return;
    const figure = ask === 'payIn' ? b.payInNeeded : ask === 'spend' ? b.spendMonthly : ask === 'lasts' ? (b.runsOut || null) : null;
    out.push({ id: L.id, chance: b.chance, delta: isNum(baseChance) ? b.chance - baseChance : null, figure: ask === 'spend' && L.id === 'spendLess' ? null : figure, numbers: numbersOf(p.inputs) });
  });
  out.sort((x, y) => (x.failed ? 1 : 0) - (y.failed ? 1 : 0) || (y.delta ?? 0) - (x.delta ?? 0) || LEVERS.findIndex((l) => l.id === x.id) - LEVERS.findIndex((l) => l.id === y.id));
  // "Your number" without your State Pension: the pots that would be enough with none (one person only; with a partner
  // the household's State Pensions are not one person's to take out)
  let withoutStatePension = null;
  if (!stopped && !(inputs && inputs.household === 'couple')) {
    // (at the numbers of the pots "Your number" states beside it: the answer's own B run — the stop worked out, else the
    // numbers as typed, never the pay-in or the amount worked out)
    const head = ask === 'stop' ? at : { ...(set || {}) };
    const p = prepare({ inputs, env, set: head, lever: NO_STATE_PENSION });
    if (!p.skip) { let b = null; try { b = answerAt(p, level, deps, env && env.today); } catch { b = null; } if (b && b.pots) withoutStatePension = { pots: b.pots }; }
  }
  return { base: baseChance, levers: out, withoutStatePension };
}

// ---- What if… (7.16.0): one press, the same answer again, nothing saved --------------------------------------------------

/**
 * The what-ifs: each the four numbers' answer again on changed figures, the same ask (part-time: the chance, as question A
 * answers it at the stop age, the part-time pay from then). Never saved.
 *   stopPayingIn   nothing more paid in from now (yours, your employer's and into savings)
 *   payHalf        half of every pay-in (your pension, your employer's and into savings)
 *   oneMoreYear    stopping a year later
 *   lumpNow        { amount }: a one-off sum of your own into your pension now, landing with basic-rate tax added back (B's
 *                  "you.lump")
 *   partTime       { yearly, years }: part-time pay (before tax, £ a year) for so many years from the stop age (A's partTime)
 *   statePensionLater  the State Pension a year later (7.17.0, the bridge years' ways): the lever of the same name, answered
 *                  as a what-if
 * A change to what you pay in under "How much must I pay in?", and a year later under "When can I stop?", ask the chance.
 */
export const WHAT_IFS = Object.freeze(['stopPayingIn', 'payHalf', 'oneMoreYear', 'lumpNow', 'partTime', 'statePensionLater']);

export function runWhatIf({ inputs, env, ask, set = {}, whatIf }, deps) {
  const id = whatIf && (whatIf.id || whatIf);
  if (!WHAT_IFS.includes(id)) throw new Error('fourNumbers: no what-if called "' + id + '"');
  const n = numbersOf(withNumbers(inputs, set));
  const stopped = isNum(n.stopAge) && isNum(n.ageNow) && n.stopAge <= n.ageNow;
  if (stopped && id !== 'lumpNow') return { whatIf: id, status: 'notNow' };
  const { payIn: _p, ...rest } = set || {};
  void _p;
  const you = (inputs && inputs.you) || {};
  // the ask the change can move: what you pay in after a change to what you pay in, or the stop after "a year later", would
  // only be worked out again; those ask the chance instead
  ask = (ask === 'payIn' && (id === 'stopPayingIn' || id === 'payHalf')) || (ask === 'stop' && id === 'oneMoreYear') ? 'chance' : ask;
  if (id === 'oneMoreYear') return { whatIf: id, answer: runFourNumbers({ inputs, env, ask, set: { ...set, stopAge: n.stopAge + 1 } }, deps) };
  if (id === 'statePensionLater') {
    // the lever "State Pension a year later" (prepare: on a plan's copy, by its date or its year), the chance at it
    const p = prepare({ inputs, env, set, lever: LEVERS.find((x) => x.id === 'statePensionLater') });
    if (p.skip) return { whatIf: id, status: 'none' };
    const b = answerAt(p, n.level, deps, env && env.today);
    if (!b) return { whatIf: id, status: 'invalid' };
    return { whatIf: id, answer: { ask: 'chance', level: n.level, numbers: numbersOf(p.inputs), status: 'ok', b } };
  }
  if (id === 'stopPayingIn' || id === 'payHalf') {
    const k = id === 'stopPayingIn' ? 0 : 0.5;
    const typed = withNumbers(inputs, set);
    const parts = payInParts(typed.you && typed.you.payIn);
    const employer = id === 'stopPayingIn' ? 0 : round2((parts.employer || 0) * k);
    const own = round2(((parts.total || 0) - (parts.employer || 0)) * k);
    const ins = { ...typed, you: { ...typed.you, payIn: employer > 0 ? { kind: 'split', own, employer } : { kind: 'total', total: own } }, savingsIn: round2((typed.savingsIn || 0) * k) };
    return { whatIf: id, answer: runFourNumbers({ inputs: ins, env, ask, set: rest }, deps) };
  }
  if (id === 'lumpNow') {
    const amount = whatIf && isNum(whatIf.amount) ? Math.round(whatIf.amount) : 0;
    if (!(amount > 0)) return { whatIf: id, status: 'invalid' };
    if (stopped) return { whatIf: id, status: 'notNow' };
    return { whatIf: id, amount, answer: runFourNumbers({ inputs: { ...inputs, you: { ...you, lump: amount } }, env, ask, set }, deps) };
  }
  // part-time: question A at the stop age, with the part-time pay from then
  const yearly = whatIf && isNum(whatIf.yearly) ? Math.round(whatIf.yearly) : 0;
  const years = whatIf && isNum(whatIf.years) ? Math.round(whatIf.years) : 0;
  if (!(yearly > 0) || !(years > 0)) return { whatIf: id, status: 'invalid' };
  const p = prepare({ inputs, env, set });
  const a = aInputsOf(p.inputs, env && env.today, { kind: 'age', age: n.stopAge });
  if (!a.ok) return { whatIf: id, status: 'invalid' };
  const { fromPlan: _f, ...plain } = p.env;
  void _f;
  const ar = deps.answerA({ ...a.inputs, partTime: { has: true, yearly, years } }, deps.aEnv ? { ...deps.aEnv, today: env && env.today, detail: 'answer', runsOut: true } : { ...plain, detail: 'answer', runsOut: true });
  const b = fromA(ar, n.level);
  if (!b) return { whatIf: id, status: 'invalid' };
  return { whatIf: id, yearly, years, answer: { ask: 'chance', level: n.level, numbers: n, status: 'ok', b } };
}

// ---- "Use these in my plan" ------------------------------------------------------------------------------------------------

const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

/**
 * The plan's own writes for the numbers in `set` ({ stopAge, spend, endAge, payIn, level } as the block shows them; B's
 * inputs `inputs` are the plan read as a saver, to put the pay-in in the plan's own kind): the stop and the amount through
 * "What you want" (saving.js wantWrites), the plan-to age through About (aboutPatch), what goes in through the check-in's own
 * settings (checkIn.js settingsFromCheckIn), the level through the plan's phases (Phases.phaseChoicePatch).
 * → { ok, patch, previous } | { ok: false, problem: 'locked' | 'notSaving' | 'invalid', errors? }
 */
export function fourNumbersPlanPatch(plan, set, { today, inputs = null, at = null } = {}) {
  if (isLocked(plan)) return { ok: false, problem: 'locked' };
  let stage = { key: 'unknown' };
  try { stage = planStage(plan, { now: dateOf(today) }); } catch { stage = { key: 'unknown' }; }
  if (!checkInAllowed(stage).ok) return { ok: false, problem: 'notSaving' };
  const s = set || {};
  const patch = {};
  let base = plan;
  const typed = {};
  // a plan whose spending has later steps: the amount is the whole shape scaled (every step in proportion), as answered
  const was = inputs ? numbersOf(inputs).spend : null;
  const scale = isNum(s.spend) && hasLaterSteps(inputs) && isNum(was) && was > 0 && Math.round(s.spend) !== Math.round(was);
  if (isNum(s.stopAge)) typed['want.stopAge'] = String(Math.round(s.stopAge));
  if (isNum(s.spend) && !scale) typed['want.monthly'] = String(Math.round(s.spend));
  if (Object.keys(typed).length) {
    const w = wantWrites(base, typed, { today });
    if (!w.ok) return { ok: false, problem: 'invalid', errors: w.errors };
    Object.assign(patch, w.patch); base = w.plan;
  }
  if (scale) {
    const sc = scaledSpendPlan(base, Math.round(s.spend) / was, { today });
    if (!sc.ok) return { ok: false, problem: 'invalid', errors: { 'want.monthly': 'notWithSpend' } };
    Object.assign(patch, sc.patch); base = sc.plan;
  }
  if (isNum(s.endAge)) {
    const saved = savedAbout(base, { today });
    if (saved && saved.values && Math.round(+saved.values.endAge) !== Math.round(s.endAge)) {
      const a = aboutPatch(base, { endAge: String(Math.round(s.endAge)) }, { today });
      if (!a.ok) return { ok: false, problem: 'invalid', errors: a.errors };
      Object.assign(patch, a.patch); base = applyPatch(base, a.patch);
    }
  }
  if (isNum(s.payIn) && inputs) {
    const now = numbersOf(inputs);
    if (Math.abs(now.payIn - s.payIn) >= 0.005) {
      const p = payInFor(inputs.you, inputs.savingsIn || 0, s.payIn);
      const parts = payInParts(p.payIn);
      const payIn = p.payIn.kind === 'split' ? { kind: 'split', own: parts.own || 0, employer: parts.employer || 0, savingsIn: p.savingsIn } : { kind: 'total', total: parts.total || 0, savingsIn: p.savingsIn };
      patch['accumulationTool.settings'] = settingsFromCheckIn(base, { pay: null, payIn }, today);
      base = applyPatch(base, { 'accumulationTool.settings': patch['accumulationTool.settings'] });
    }
  }
  if (patch['accumulationTool.settings']) for (const k of Object.keys(patch)) if (k.startsWith('accumulationTool.settings.')) delete patch[k];
  for (const k of Object.keys(patch)) if (!SAVING_WRITES.includes(k) && !SAVING_WANT_WRITES.includes(k)) throw new Error('fourNumbers: "' + k + '" is not a declared field path');
  if (LEVELS.includes(s.level) && s.level !== planLevelOf(base)) {
    const lp = phaseChoicePatch(base, 'level', s.level, { at: at || (today + 'T12:00:00.000Z'), today });
    if (lp.ok && lp.patch && lp.patch.phases) patch.phases = lp.patch.phases;
  }
  const previous = {};
  for (const k of Object.keys(patch)) previous[k] = copy(get(plan, k));
  return { ok: true, patch, previous };
}

/** The plan's want, read (for the block's first figures when the plan is not saving yet: nothing to show). */
export const wantOf = (plan, today) => savedWant(plan, { today });
