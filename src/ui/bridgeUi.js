/**
 * The bridge years' "Try the ways" (7.17.0): one press runs each way on the active plan in the engine worker (the four
 * numbers' own job, answers/plan/bridgeWays.js bridgeJobsOf) and lists the chance of each, none chosen. Nothing is saved.
 *
 *   installBridgeWays(win, doc, { runInWorker, readPlan, bridge })  window.tryBridgeWays; `bridge()` gives the page's
 *                                                                   bridge reading (Bridge.bridgeOfTimeline)
 */
import { bridgeJobsOf } from '../answers/plan/bridgeWays.js';
import { bridgeWaysHtml } from './bridgeView.js';
import { activePlanRead } from './fourNumbersUi.js';

export function installBridgeWays(win, doc, { runInWorker, readPlan = activePlanRead, bridge = () => win._bridgeReading || null }) {
  let run = 0;
  win.tryBridgeWays = async () => {
    const out = doc.getElementById('bwResult');
    const B = bridge();
    if (!out || !B) return;
    const mine = ++run;
    const typed = { partTime: Math.max(0, Math.round(+((doc.getElementById('bwPartTime') || {}).value) || 0)) };
    out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>Trying each way on your plan…</div>';
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan) { out.innerHTML = '<p class="hint">Your plan could not be read just now.</p>'; return; }
    const jobs = bridgeJobsOf({ plan: r.plan, plans: r.plans, today: r.today, bridgeYears: B.bridgeYears, partTimeYearly: typed.partTime, openAge: B.openAge });
    const rows = [];
    for (let i = 0; i < jobs.length; i++) {
      if (mine !== run) return;
      out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>Trying each way on your plan (' + (i + 1) + ' of ' + jobs.length + ')…</div>';
      let res = null;
      try { res = await runInWorker('fourNumbers', jobs[i].job); } catch { res = null; }
      const a = res && res.ok ? (res.answer || (res.whatIf && res.whatIf.answer) || null) : null;
      const none = !!(res && res.ok && res.whatIf && res.whatIf.status === 'none');
      rows.push({ id: jobs[i].id, chance: a && a.b ? a.b.chance : null, failed: !none && !(a && a.b), none });
    }
    if (mine !== run) return;
    out.innerHTML = bridgeWaysHtml(rows, B, typed);
  };
}
