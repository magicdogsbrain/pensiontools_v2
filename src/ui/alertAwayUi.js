/**
 * Notes on the month's card put away (7.18.0): "Hide for now" until next month, "Don't show again" for good, stored on the plan
 * open with its other put-away to-dos (ScenarioRepository.saveActivePlanTasks, answers/plan/tasks.js); "Show it again" shows
 * them on the page only, until the next plan is read. Never changes the month's figures: only whether a note is drawn.
 *
 *   installAlertAway(win, deps)  window.putAlertAway(key, kind), window.putAlertsBack(); returns { setPlan(plan|null) }
 *
 * deps (the page's own): saveActivePlanTasks, getActiveScenarioAsync, todayOf, showToast, redraw() (the month card again)
 */
import { setAlertAwayCheck } from './components/DecisionPanel.js';
import { isPutOff } from '../answers/plan/tasks.js';

export function installAlertAway(win, deps) {
  const d = deps || {};
  let plan = null, showAll = false;
  setAlertAwayCheck((key) => !showAll && !!plan && isPutOff(plan, key, { now: d.todayOf() }));
  win.putAlertAway = async function (key, kind) {
    try {
      const tasks = await d.saveActivePlanTasks(key, { kind: kind === 'done' ? 'done' : 'notNow', now: d.todayOf() });
      const sc = await d.getActiveScenarioAsync().catch(() => null);
      plan = sc ? { ...sc, tasks } : plan ? { ...plan, tasks } : null;
    } catch (e) { d.showToast('That note could not be put away: ' + (e && e.message ? e.message : e), 'error'); return; }
    showAll = false;
    d.redraw();
    d.showToast(kind === 'done' ? 'That note will not show again on this plan.' : 'That note is put away until next month.', 'success');
  };
  win.putAlertsBack = function () { showAll = true; d.redraw(); };
  return { setPlan(sc) { plan = sc || null; showAll = false; } };
}
