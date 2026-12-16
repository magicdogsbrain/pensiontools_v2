/**
 * The Moving tab's reading (7.17.0): the plan's life timeline (services/LifeTimeline.js: this plan's own marks; 7.29.0, a
 * linked partner's dates are read on the Household tab only) and the years before the State Pension read off it
 * (services/Bridge.js).
 *
 *   movingReadingOf(plan, { now, settings })  → { T, BR }  (either null when it cannot be read)
 *
 * Pure apart from the console: no storage, no DOM, the clock is `now`.
 */
import { lifeTimelineOf } from './LifeTimeline.js';
import { bridgeOfTimeline } from './Bridge.js';
import { payInOf } from './SaverFacts.js';

export function movingReadingOf(plan, { now, settings }) {
  let T = null, BR = null;
  try {
    T = lifeTimelineOf(plan, { now, settings });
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
