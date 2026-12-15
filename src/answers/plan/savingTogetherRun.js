/**
 * Saving together (7.24.0): the runs of the Household tab's section, in the engine worker (job 'savingTogether'). Nothing is
 * reimplemented and nothing is written: every figure is a run the planner already makes.
 *
 *   savingTogetherJob({ plan, partner, plans, today, kind }, { answerB, planPath, onProgress }) →
 *     kind 'figures' (default) → { ok, alone: { a, b }, together, basis }
 *       alone     each plan's own reading. A plan still saving: its Saving tab's answer — question B on the plan's figures
 *                 (answers/plan/saving.js saverVerdictOf, the reading "Am I on course?" runs; src/reading/runs.js SAVER_RUN;
 *                 the plan path, env.fromPlan), so its chance, its level and what would be enough are that tab's, figure for
 *                 figure. A plan drawing: its own "Does it last?" (lastsRun.js lastsOf, the one runner of the plan's test).
 *       together  the two plans as they are, on the same futures: the plan path's household run (keep/planPath.js
 *                 householdReadingOf) — the figure the Household tab's verdict states when no amount is kept for the two
 *                 (householdRun.js householdLastsOf), the same run; { reason } when it cannot run ('notPotsAndValves':
 *                 a way of drawing that buys a ladder or a floor; 'notSameStart')
 *     kind 'changes' → { ok, base, rows, basis } | { ok: false, reason }   what would change the together figure: each row one
 *       change, none saved —
 *         'stopLater'  someone still saving stops a year later: the plan read with About's own write of the stop age (the
 *                      want's write, saving.js wantWrites, tryOnly — the reading the four numbers and question B ask of a
 *                      saved plan at another stop: planPath.planAtStop), then the household run on the two plans
 *         'payMore'    someone still saving pays in £100 a month more into their pension, rising as what they pay in rises:
 *                      the household run's own stop runner (coupleCaseOf runnerWith: each future from each one's own pots at
 *                      their stop), with that person's pots at the stop in each future from the saving years with £100 more
 *                      going in (SavingPath.stopPotsByLife on the plan's own saving lives, as the couple case holds them: coupleCaseOf stopLivesOf) — the
 *                      way a couple's answer asks a pay-in of the same household run
 *         'spendLess'  the household spends 10% less: every amount each plan spends scaled by 0.9 in What you spend's own
 *                      write (saving.js scaledSpendPlan, tryOnly — the four numbers' "10% less spending")
 *       Rows only where they apply: someone drawing has no stop and no pay-in row.
 *
 * The figures of a household run: the count that lasts and of how many futures, the weighted chance (either of you alive),
 * the verdict at the more careful of the two plans' levels, the middle run-out age of the futures that ran out, the bad
 * case (the worst 1 in 10) and what is typically left, in the younger's ages (householdReadingOf's own).
 * Plain data out; the clock is `today`.
 */
import { saverVerdictOf, wantWrites, scaledSpendPlan, savedWant } from './saving.js';
import { lastsOf } from './lastsRun.js';
import { stopPotsByLife } from '../../services/SavingPath.js';
import { verdictAt } from '../shared/stopAt.js';
import { SAVER_RUN } from '../../reading/runs.js';
import { payInWithinReach } from '../shared/shown.js';
import { personOf } from './savingTogether.js';
import { SAVING, RULES } from '../shared/rules.js';
import { dateOf } from './dates.js';

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** The changes "What would change it" tries, in this order. */
export const CHANGES = Object.freeze({ stopLater: { years: 1 }, payMore: { monthly: 100 }, spendLess: { share: 0.1 } });
const FUTURES = 1000;

/** A household reading kept small: the figures the page says. */
function togetherOf(h) {
  if (!h || h.reason) return { reason: (h && h.reason) || 'notPotsAndValves' };
  return { lasted: h.lasted, n: h.n, weighted: h.weighted, chance: isNum(h.weighted) ? h.weighted : h.lasted / h.n, verdict: h.verdict, floorAge: h.floorAge, worstAge: h.worstAge,
    left: h.left, planToAge: h.planToAge, level: h.level, levelWords: h.levelWords };
}

/** One plan still saving, as its Saving tab reads it: question B on its figures (the "Am I on course?" run). */
function saverAloneOf(entries, plan, today, { answerB, planPath }) {
  const v = saverVerdictOf(entries, plan.id, { today });
  if (!v || !v.ok) return { kind: 'saver', status: 'notRead', why: (v && v.why) || 'notSaving' };
  const res = answerB(v.inputs, { today, ...SAVER_RUN, ...(v.env || {}), planPath });
  if (!res || res.status === 'invalid') return { kind: 'saver', status: 'notRead', why: 'invalid' };
  const level = v.inputs.confidence;
  const lv = res.levels && res.levels[level] ? res.levels[level] : {};
  return {
    kind: 'saver', status: res.status, level, stopAge: v.inputs.stop ? v.inputs.stop.age : null,
    chance: res.chance ? res.chance.weighted : null, fixed: res.chance ? res.chance.fixedAge : null, n: res.chance ? res.chance.n : null,
    weighted: !!(res.basis && res.basis.weighted), planToAge: res.chance ? res.chance.planToAge : null,
    band: res.verdict ? res.verdict.band : null, onCourse: !!res.onCourse,
    payInNow: res.payIn && isNum(res.payIn.now) ? res.payIn.now : null,
    payInNeeded: isNum(lv.payIn) ? lv.payIn : null, withinReach: payInWithinReach(res)
  };
}

/** One plan drawing, as its own "Does it last?" reads it. */
function drawingAloneOf(plan, today) {
  const { a, strategyId } = lastsOf(plan, { today, futures: FUTURES });
  if (!a) return { kind: 'drawing', status: 'notRead' };
  return { kind: 'drawing', status: 'ok', strategyId, chance: isNum(a.weighted) ? a.weighted : a.fixedAge, weighted: isNum(a.weighted), fixed: a.fixedAge,
    planToAge: a.planToAge, verdict: a.verdict, level: a.level || null };
}

/** The figures (see the header). */
function figuresOf(plan, partner, entries, today, deps, tell) {
  const now = dateOf(today);
  const two = [plan, partner];
  const alone = {};
  ['a', 'b'].forEach((k, i) => {
    const p = two[i];
    tell(i, 3);
    alone[k] = personOf(p, now).saving ? saverAloneOf(entries, p, today, deps) : drawingAloneOf(p, today);
  });
  tell(2, 3);
  const together = togetherOf(deps.planPath.householdReadingOf(plan, partner, { today, futures: FUTURES }));
  tell(3, 3);
  return { ok: true, alone, together };
}

/**
 * The household run's own case on the two plans as they are (coupleCaseOf, as householdReadingOf builds it), with what a
 * pay-in run needs: each plan's saving lives as the case's runner reads them (coupleCaseOf stopLivesOf: null for someone drawing) and each one's own pots
 * at the stop in every future.
 */
export function payInCaseOf(plan, partner, today, { planPath }) {
  const env = { today, futures: FUTURES, seed: 0 };
  const c = planPath.coupleCaseOf(null, null, env, { planAt: () => ({ yours: plan, partner: partner || null }) });
  const sls = c.stopLivesOf();
  const own = sls.map((sl) => (sl ? stopPotsByLife(sl.core, c.sp.n) : null));
  return { c, sls, own };
}

/**
 * The household run with each saver's pots at the stop from `extras[j]` more a month going into their pension (plan order;
 * see 'payMore'): the case's own stop runner (runnerWith), each future from those pots. Null when someone asked to pay
 * more has no saving figures to add to.
 */
export function togetherWithPayIn(pc, extras) {
  const { c, sls, own } = pc;
  const n = c.sp.n;
  for (let j = 0; j < sls.length; j++) if ((extras[j] || 0) !== 0 && !sls[j]) return null;
  const more = sls.map((sl, j) => (sl && (extras[j] || 0) !== 0 ? stopPotsByLife({ ...sl.core, totalMonthly: (sl.core.totalMonthly || 0) + extras[j] }, n) : own[j]));
  // life i: each saver's pots at the stop (the more paid in, or their own); someone drawing now keeps their own config
  // (handed the same figure as its reference, so the runner reads it unchanged)
  const pots = new Array(n).fill(null);
  const potsOf = (i) => pots[i] || (pots[i] = sls.map((sl, j) => (sl ? { pension: more[j].pension[i], isa: more[j].savings[i] } : { pension: 0, isa: 0 })));
  const refOf = (i) => sls.map((sl, j) => (sl ? { pension: own[j].pension[i], isa: own[j].savings[i] } : potsOf(i)[j]));
  const v = verdictAt(c.sp, c.runnerWith(potsOf, refOf), 0, { weigher: c.weigher, level: c.level, toMonth: c.toMonth });
  // (how sure only: what is left is the case's own reading of its own pots, so it is not said for a changed pay-in)
  return { lasted: n - v.fails, n, weighted: c.weigher.weighted ? v.weighted : null, chance: c.weigher.weighted ? v.weighted : (n - v.fails) / n, verdict: v.verdict, level: c.level };
}

/** A row's figures: how sure, and at its level or not. */
const rowOf = (r) => ({ lasted: r.lasted, n: r.n, weighted: r.weighted, chance: r.chance, verdict: r.verdict });

/** The changes (see the header). */
function changesOf(plan, partner, today, deps, tell) {
  const now = dateOf(today);
  const H = (a, b) => togetherOf(deps.planPath.householdReadingOf(a, b, { today, futures: FUTURES }));
  const base = H(plan, partner);
  if (base.reason) return { ok: false, reason: base.reason };
  const two = [plan, partner];
  const who = ['a', 'b'];
  const savers = two.map((p) => personOf(p, now).saving);
  let pc = null;
  const pcOf = () => pc || (pc = payInCaseOf(plan, partner, today, deps));
  const jobs = [];
  two.forEach((p, j) => {
    if (!savers[j]) return;
    const w = savedWant(p, { today });
    jobs.push({ id: 'stopLater', who: who[j], stopAge: w && w.stopAge != null ? w.stopAge + CHANGES.stopLater.years : null, run: () => {
      if (!w || !w.open || w.stopAge == null) return null;
      const r = wantWrites(p, { 'want.stopAge': String(w.stopAge + CHANGES.stopLater.years) }, { today, tryOnly: true });
      if (!r.ok) return null;
      return j === 0 ? H(r.plan, partner) : H(plan, r.plan);
    } });
  });
  two.forEach((p, j) => {
    if (!savers[j]) return;
    jobs.push({ id: 'payMore', who: who[j], monthly: CHANGES.payMore.monthly, run: () => togetherWithPayIn(pcOf(), j === 0 ? [CHANGES.payMore.monthly, 0] : [0, CHANGES.payMore.monthly]) });
  });
  jobs.push({ id: 'spendLess', who: null, share: CHANGES.spendLess.share, run: () => {
    const a = scaledSpendPlan(plan, 1 - CHANGES.spendLess.share, { today, tryOnly: true });
    const b = scaledSpendPlan(partner, 1 - CHANGES.spendLess.share, { today, tryOnly: true });
    return a.ok && b.ok ? H(a.plan, b.plan) : null;
  } });
  const rows = [];
  jobs.forEach((x, i) => {
    tell(i, jobs.length);
    let r = null;
    try { r = x.run(); } catch { r = null; }
    const { run, ...row } = x;
    void run;
    rows.push(r && !r.reason ? { ...row, ...rowOf(r) } : { ...row, failed: true });
  });
  tell(jobs.length, jobs.length);
  return { ok: true, base, rows };
}

/** The least of `lo`…`hi` (whole steps) at which `ok` holds, `ok` read as holding from some point on; null when not even at `hi`. */
function leastOf(lo, hi, ok) {
  if (!ok(hi)) return null;
  if (ok(lo)) return lo;
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

/**
 * What would be enough together (see the header, kind 'enough'): the least extra a month, in whole £10, going into the
 * pensions of whoever still saves in the shares they pay in now, that brings the household to its level; and for the first
 * to stop (each of the two when they stop in the same tax year) the earliest stop with the household at its level. Both
 * asked of the household run alone (togetherWithPayIn; the want's write of the stop age and householdReadingOf), searched
 * as the four numbers search: the verdict at the level read as holding from some amount and some age on.
 */
function enoughOf(plan, partner, today, deps, tell) {
  const now = dateOf(today);
  const H = (a, b) => togetherOf(deps.planPath.householdReadingOf(a, b, { today, futures: FUTURES }));
  const base = H(plan, partner);
  if (base.reason) return { ok: false, reason: base.reason };
  const two = [plan, partner];
  const who = ['a', 'b'];
  const people = two.map((p) => personOf(p, now));
  let step = 0;
  const STEPS = 22;
  const told = () => tell(Math.min(STEPS - 1, step++), STEPS);
  // 1. the least extra a month, shared as now
  const pc = payInCaseOf(plan, partner, today, deps);
  const paid = pc.sls.map((sl) => (sl ? Math.max(0, sl.core.totalMonthly || 0) : 0));
  const all = paid.reduce((t, v) => t + v, 0);
  let payIn;
  if (base.verdict === 'yes') payIn = { already: true };
  else if (!(all > 0)) payIn = { none: true };                     // nothing goes in now: no shares to keep
  else {
    const at = (k) => { told(); const x = 10 * k; const r = togetherWithPayIn(pc, paid.map((v) => (x * v) / all)); return !!r && r.verdict === 'yes'; };
    const k = leastOf(1, Math.floor(SAVING.payInCeiling / 10), at);
    if (k == null) payIn = { reach: false, most: SAVING.payInCeiling };
    else {
      const extra = 10 * k;
      const r = togetherWithPayIn(pc, paid.map((v) => (extra * v) / all));
      payIn = { extra, parts: paid.map((v, j) => ({ who: who[j], extra: Math.round((extra * v) / all) })).filter((x, j) => paid[j] > 0), ...rowOf(r) };
    }
  }
  // 2. the earliest stop for the first to stop
  const firsts = people.map((x, j) => j).filter((j) => people[j].saving && people[j].firstTaxYear === Math.min(...people.filter((x) => x.saving).map((x) => x.firstTaxYear)));
  const stops = firsts.map((j) => {
    const p = two[j];
    const w = savedWant(p, { today });
    if (!w || !w.open || w.stopAge == null || w.ageNow == null) return { who: who[j], failed: true };
    const readAt = (age) => {
      const r = wantWrites(p, { 'want.stopAge': String(age) }, { today, tryOnly: true });
      if (!r.ok) return null;
      return { plan: r.plan, h: j === 0 ? H(r.plan, partner) : H(plan, r.plan) };
    };
    const memo = new Map();
    const ok = (age) => { if (!memo.has(age)) { told(); memo.set(age, age === w.stopAge ? { plan: p, h: base } : readAt(age)); } const m = memo.get(age); return !!m && m.h.verdict === 'yes'; };
    const lo = w.ageNow + 1, hi = Math.max(lo, RULES.stopAgeMax);
    const age = leastOf(lo, hi, ok);
    if (age == null) return { who: who[j], stopAge: w.stopAge, reach: false, most: hi };
    const m = memo.get(age);
    return { who: who[j], stopAge: w.stopAge, earliest: age, taxYear: personOf(m.plan, now).firstTaxYear, ...rowOf(m.h) };
  });
  tell(STEPS, STEPS);
  return { ok: true, base, payIn, stops };
}

export function savingTogetherJob(payload, { answerB, planPath, onProgress = null }) {
  const p = payload || {};
  const today = p.today;
  if (!p.plan || !p.partner) return { ok: false, why: 'noPartner' };
  const tell = (i, n) => { if (typeof onProgress === 'function') onProgress(i, n); };
  const entries = (Array.isArray(p.plans) && p.plans.length ? p.plans : [p.plan, p.partner]).filter(Boolean).map((x) => (x && x.plan ? x : { plan: x }));
  const deps = { answerB, planPath };
  const out = p.kind === 'changes' ? changesOf(p.plan, p.partner, today, deps, tell) : p.kind === 'enough' ? enoughOf(p.plan, p.partner, today, deps, tell) : figuresOf(p.plan, p.partner, entries, today, deps, tell);
  return plain({ ...out, basis: { today, futures: FUTURES } });
}
