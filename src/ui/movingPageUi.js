/**
 * The Moving tab (7.17.0), top to bottom: the life timeline, the bridge years, the path of your mix (moving between mixes,
 * src/ui/movingByClassView.js) and the facts before you stop. Built here so the planner's inline script stays short
 * (tests/v7/shellRatchet.test.js).
 *
 *   movingPageHtml(plan, M, { now, settings, plans, movingOpts })  the page's HTML; sets window._bridgeReading and
 *                                                                   window._pathYears for the two "try" buttons
 *   installMovingPage(win, { save, today })                        window.tickBeforeStop / dismissBeforeStop, each one
 *                                                                   write of the plan's `transition` through `save`
 *   lockedWindowRefusal(plan)                                      the words a locked plan says for "Start moving", or null
 */
import { lifeTimelineOf } from '../services/LifeTimeline.js';
import { timelineHtml } from './lifeTimelineView.js';
import { bridgeOfTimeline } from '../services/Bridge.js';
import { bridgeHtml } from './bridgeView.js';
import { beforeStopOf, beforeStopPatch } from '../services/BeforeStop.js';
import { beforeStopHtml } from './beforeStopView.js';
import { movingHtml } from './movingByClassView.js';
import { contextFor } from '../reading/context.js';
import { effectiveStressSettings } from '../services/PlanReading.js';

const INTRO = 'From working, through the years before a pension or the State Pension starts, to the age your plan is tested to: the dates, what pays each year, and the path of your mix. Everything here is information about your plan; what you do with it is your choice.';

/** The page's reading: the timeline (a linked partner's stop and State Pension on it) and the bridge. */
export function movingReadingOf(plan, { now, settings, plans = [] }) {
  let T = null, BR = null;
  try {
    const ctx = contextFor(plan, { now, plans });
    const pp = ctx.partnerPlan ? ((plans || []).find((x) => x && x.id === ctx.partnerPlan.id) || ctx.partnerPlan) : null;
    T = lifeTimelineOf(plan, { now, settings, partner: pp ? { plan: pp, settings: effectiveStressSettings(pp, { now }) } : null });
  } catch (e) { console.error('moving: the timeline', e); T = null; }
  try { BR = T && T.ok ? bridgeOfTimeline(T, settings) : null; } catch (e) { console.error('moving: the bridge', e); BR = null; }
  return { T, BR };
}

export function movingPageHtml(plan, M, { now, settings, plans = [], movingOpts = {}, win = typeof window !== 'undefined' ? window : null } = {}) {
  const { T, BR } = movingReadingOf(plan, { now, settings, plans });
  if (win) { win._bridgeReading = BR; win._pathYears = M.stopped || M.sameMix ? null : M.window; }
  // the facts before you stop: while work, or the years the pension is still closed, are ahead
  const facts = T && T.ok && (T.saving || (T.lock && T.lock.years > 0)) ? beforeStopHtml(beforeStopOf(plan, T, { now })) : '';
  return '<h2 style="margin-top:0;">Moving</h2><p class="hint">' + INTRO + '</p>'
    + '<div class="settings-section" id="mvTimeline"><div class="section-title">Your life on one line</div>' + (T ? timelineHtml(T, { id: 'mvlt' }) : '<p class="hint">The timeline could not be drawn for this plan.</p>') + '</div>'
    + (BR ? bridgeHtml(BR, T) : '') + movingHtml(M, movingOpts) + facts;
}

export function installMovingPage(win, { save, today }) {
  win.tickBeforeStop = (id, on) => save((tr) => { Object.assign(tr, beforeStopPatch(tr, id, on ? 'tick' : 'untick', { at: today() })); }, on ? 'Ticked.' : 'Unticked.');
  win.dismissBeforeStop = (id) => save((tr) => { Object.assign(tr, beforeStopPatch(tr, id, 'gone', { at: today() })); }, 'Put away for good.');
}

export function lockedWindowRefusal(plan) {
  return plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked ? 'This plan is locked: “Start moving” stays as it is until you unlock it.' : null;
}
