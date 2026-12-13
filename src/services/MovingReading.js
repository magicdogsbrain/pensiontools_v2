/**
 * The Moving tab's reading (7.17.0): the plan's life timeline (services/LifeTimeline.js, with a linked partner's stop and
 * State Pension on the same line) and the years before the State Pension read off it (services/Bridge.js).
 *
 *   movingReadingOf(plan, { now, settings, plans })  → { T, BR }  (either null when it cannot be read)
 *
 * Pure apart from the console: no storage, no DOM, the clock is `now`.
 */
import { lifeTimelineOf } from './LifeTimeline.js';
import { bridgeOfTimeline } from './Bridge.js';
import { contextFor } from '../reading/context.js';
import { effectiveStressSettings } from './PlanReading.js';
import { payInOf } from './SaverFacts.js';

export function movingReadingOf(plan, { now, settings, plans = [] }) {
  let T = null, BR = null;
  try {
    const ctx = contextFor(plan, { now, plans });
    const pp = ctx.partnerPlan ? ((plans || []).find((x) => x && x.id === ctx.partnerPlan.id) || ctx.partnerPlan) : null;
    T = lifeTimelineOf(plan, { now, settings, partner: pp ? { plan: pp, settings: effectiveStressSettings(pp, { now }) } : null });
  } catch (e) { console.error('moving: the timeline', e); T = null; }
  try { BR = T && T.ok ? bridgeOfTimeline(T, settings, { ownMonthly: ownMonthlyOf(plan) }) : null; } catch (e) { console.error('moving: the years before the State Pension', e); BR = null; }
  return { T, BR };
}

/** What the person pays into the pension a month from their own pay (the saving settings' take-home figure), or null. */
function ownMonthlyOf(plan) {
  const acc = plan && plan.accumulationTool && plan.accumulationTool.settings;
  if (!acc || typeof acc !== 'object') return null;
  try { return payInOf(acc).ownTakeHome; } catch { return null; }
}
