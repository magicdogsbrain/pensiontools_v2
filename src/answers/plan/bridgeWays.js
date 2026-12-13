/**
 * Ways to cover the bridge years (7.17.0): the plan as it stands, stopping a year later, part-time work for the bridge
 * years, spending less until a pension opens, and the State Pension a year later. Each is the four numbers' own answer
 * (fourNumbersRun.js, B on the plan's own figures) on a changed copy, never saved; none is chosen.
 *
 *   BRIDGE_WAYS                         the ways, in the order they are shown
 *   SPEND_LESS_SHARE                    "spending less" is every year's income before tax 10% lower until the pension opens
 *   spendLessUntilPlan(plan, openAge, { today, share })  → { ok, plan } a copy whose income steps are `share` lower before
 *                                       `openAge` and as they were from it (the planner's own rows and compiled schedule,
 *                                       spend.js), or { ok: false, why }
 *   bridgeJobsOf({ plan, plans, today, bridgeYears, partTimeYearly, openAge })  → [{ id, job }] the worker jobs, one a way
 *
 * Pure: no clock, no storage, no DOM. Nothing here is saved.
 */
import { savedSpend, compiledSchedule } from './spend.js';

export const BRIDGE_WAYS = Object.freeze(['asPlanned', 'oneMoreYear', 'partTime', 'spendLessUntilOpen', 'statePensionLater']);
export const SPEND_LESS_SHARE = 0.9;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => JSON.parse(JSON.stringify(v));

/** A copy of the plan whose income before tax is `share` of what it was in each year before `openAge`, and the same from it. */
export function spendLessUntilPlan(plan, openAge, { today, share = SPEND_LESS_SHARE } = {}) {
  if (!isObj(plan) || !isObj(plan.stressTool) || !isObj(plan.stressTool.settings)) return { ok: false, why: 'noPlan' };
  if (!(share > 0 && share < 1) || !Number.isFinite(+openAge)) return { ok: false, why: 'invalid' };
  let s = null;
  try { s = savedSpend(plan, { today }); } catch { s = null; }
  if (!s || !s.first || !(s.first.amount > 0)) return { ok: false, why: 'noSpend' };
  const ageNow = s.ageNow;
  if (!(openAge > ageNow)) return { ok: false, why: 'noBridge' };
  // (the first row is in force from the plan's start, whatever age it was typed at: a plan whose stop moved earlier keeps it)
  const rows = [s.first, ...(s.steps || [])].map((r, i) => ({ fromAge: i === 0 ? Math.min(+r.fromAge, ageNow) : +r.fromAge, amount: +r.amount, decline: +r.decline || 0, glideToNext: !!r.glideToNext }))
    .sort((a, b) => a.fromAge - b.fromAge);
  const before = rows.filter((r) => r.fromAge < openAge);
  const from = rows.filter((r) => r.fromAge >= openAge);
  // the row in force when the pension opens, as it stood then (its fall already taken: the schedule's own figure)
  const inForce = before.length ? before[before.length - 1] : null;
  const yOpen = Math.round(openAge - ageNow);
  const was = Array.isArray(s.schedule) && s.schedule[yOpen] != null ? +s.schedule[yOpen] : inForce ? inForce.amount : 0;
  const out = before.map((r) => ({ ...r, amount: Math.round(r.amount * share) }));
  if (inForce && !(from.length && from[0].fromAge === openAge)) out.push({ fromAge: openAge, amount: Math.round(was), decline: inForce.decline, glideToNext: inForce.glideToNext });
  out.push(...from);
  const schedule = compiledSchedule(out, out[0].amount, s.ss, s.timing, ageNow, s.duration, s.now);
  const p = copy(plan);
  const ss = p.stressTool.settings;
  ss.incomeShape = 'phases';
  ss.incomeSteps = out;
  ss.targetSchedule = schedule;
  ss.baseSalary = out[0].amount;
  ss.spendingProfile = 'flat';
  if (isObj(p.decisionTool) && isObj(p.decisionTool.settings) && !p.decisionTool.settings.locked) { p.decisionTool.settings.baseSalary = out[0].amount; p.decisionTool.settings.targetSchedule = schedule; }
  return { ok: true, plan: p, rows: out, schedule, was: s.schedule };
}

/**
 * The worker jobs, one a way (fourNumbersRun.js fourNumbersJob, ask 'chance'). `partTimeYearly`: the part-time pay a year
 * before tax the person typed (none: that way is left out). `bridgeYears`: the whole years from the stop to the pension
 * opening. `openAge`: the age the pension opens. A way the plan cannot take is left out.
 */
export function bridgeJobsOf({ plan, plans = [], today, bridgeYears, partTimeYearly = 0, openAge }) {
  const base = { plan, plans, today, ask: 'chance' };
  const jobs = [{ id: 'asPlanned', job: { ...base, kind: 'answer' } }, { id: 'oneMoreYear', job: { ...base, kind: 'whatIf', whatIf: { id: 'oneMoreYear' } } }];
  if (partTimeYearly > 0 && bridgeYears > 0) jobs.push({ id: 'partTime', job: { ...base, kind: 'whatIf', whatIf: { id: 'partTime', yearly: Math.round(partTimeYearly), years: Math.round(bridgeYears) } } });
  const less = spendLessUntilPlan(plan, openAge, { today });
  if (less.ok) jobs.push({ id: 'spendLessUntilOpen', job: { ...base, plan: less.plan, plans: (plans || []).map((x) => (x && plan && x.id === plan.id ? less.plan : x)), kind: 'answer' } });
  jobs.push({ id: 'statePensionLater', job: { ...base, kind: 'whatIf', whatIf: { id: 'statePensionLater' } } });
  return jobs;
}
