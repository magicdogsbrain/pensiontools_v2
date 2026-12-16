/**
 * What the Review reads and runs on a plan (7.28.0), in Node, without the page: the block of what is held against the plan,
 * the mapping, the page's own run from today's figures and the same run with `held` added (as the engine worker runs them),
 * each read by FromHere.fromHereOf. Every person and figure is made up (tests/helpers/joHeld.js).
 */
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { contextFor } from '../../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../../src/reading/gather.js';
import { reviewBaseOf } from '../../src/services/Review.js';
import { heldVsPlanFor } from '../../src/ui/heldVsPlan.js';
import { tryStartOf } from '../../src/reading/tryStart.js';
import { dayKeyOf } from '../../src/reading/clock.js';
import { reviewRunsOf } from '../../src/ui/periodRuns.js';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { fromHereOf } from '../../src/services/FromHere.js';
import { heldTestInputOf } from '../../src/ui/heldTest.js';
import { at, JO_NOW, workerRun } from './joHeld.js';

/** What the Review reads and runs on a plan, in Node, on the day. */
export function reviewSides(plan, { now = JO_NOW, otherAs, withHeld = true } = {}) {
  return at(now, () => {
    const ctx = contextFor(plan, { now, plans: [plan] });
    const s = lastsInputOf(plan, ctx).settings;
    const base = reviewBaseOf(plan, ctx, { settings: s });
    const strategyPlanFor = (x) => enginePlanOf({ settings: x, now: now.toISOString() });
    const V = heldVsPlanFor(plan, { now, settings: s, phase: base.phase, strategyPlanFor, stressTestStrategy });
    const start = tryStartOf(plan, { today: dayKeyOf(ctx.now) });
    const { settings: c } = reviewRunsOf(s, start, strategyPlanFor);
    const one = workerRun(c, now);
    const lasts = fromHereOf(one.r, one.p);
    const M = heldTestInputOf(plan, { settings: s, phase: base.phase, heldVsPlan: V, otherAs, runPlan: one.p });
    let heldRun = null, heldLasts = null;
    if (withHeld && M && M.held) { heldRun = workerRun(c, now, M.held); heldLasts = fromHereOf(heldRun.r, heldRun.p); }
    return { s, base, V, c, one, lasts, M, heldRun, heldLasts };
  });
}
