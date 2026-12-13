/**
 * The path of your mix, three ways side by side (7.17.0): on the path your plan has (moving N years before you stop),
 * starting half as many years before, and keeping your saving mix to the stop. Each is the four numbers' own answer
 * (fourNumbersRun.js, B on the plan's own figures) on a copy of the plan with only the one setting changed — "Start moving
 * N years before you stop", the plan's `phases.moving.window` (Phases.js), which the saving test reads (SavingPath,
 * answers/plan/saverInputs.js). None is chosen and nothing is saved: a locked plan still sees it.
 *
 *   pathWaysOf(years)                     → [{ id, years }] the three, in order (this path first); a path of none adds
 *                                           the ten years a plan starts with and half of them instead
 *   pathCompareJobsOf({ plan, plans, today, years })  → [{ id, years, job }] the worker jobs
 *
 * Pure: no clock, no storage, no DOM.
 */
import { phasesPatch } from '../../services/Phases.js';

const copy = (v) => JSON.parse(JSON.stringify(v));

export function pathWaysOf(years) {
  const W = Math.max(0, Math.min(15, Math.round(+years || 0)));
  if (W === 0) return [{ id: 'thisPath', years: 0 }, { id: 'tenYears', years: 10 }, { id: 'half', years: 5 }];
  const half = Math.round(W / 2);
  const out = [{ id: 'thisPath', years: W }];
  if (half !== W && half > 0) out.push({ id: 'half', years: half });
  out.push({ id: 'keep', years: 0 });
  return out;
}

/** The plan with "Start moving N years before you stop" at `years` (a copy; the plan's own write builder, never stored). */
export function withWindow(plan, years) {
  const p = copy(plan);
  const patch = phasesPatch(p, 'window', years, { at: '2000-01-01T00:00:00.000Z' });
  p.phases = patch.phases;
  return p;
}

export function pathCompareJobsOf({ plan, plans = [], today, years }) {
  return pathWaysOf(years).map((w) => {
    const p = withWindow(plan, w.years);
    return { ...w, job: { plan: p, plans: (plans || []).map((x) => (x && x.id === plan.id ? p : x)), today, ask: 'chance', kind: 'answer' } };
  });
}
