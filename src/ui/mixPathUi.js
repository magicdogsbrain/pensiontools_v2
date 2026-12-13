/**
 * The path of your mix, three ways side by side (7.17.0, answers/plan/mixPathCompare.js): one press tests each on the
 * active plan in the engine worker (the four numbers' own job) and lists, for each, your pension when you stop in a poor
 * case (1 in 10) and a middling one, and the chance your whole plan lasts. None is chosen; nothing is saved.
 *
 *   installMixPathCompare(win, doc, { runInWorker, readPlan, years })  window.comparePathWays
 *   pathCompareHtml(rows)                                              the answers, one line a way
 */
import { pathCompareJobsOf } from '../answers/plan/mixPathCompare.js';
import { futuresWords } from './fourNumbersView.js';
import { activePlanRead } from './fourNumbersUi.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const gbp = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pct = (w) => (isNum(w) ? Math.round(w * 1000) / 10 + '%' : '');
const yearsWords = (n) => (n === 1 ? 'one year' : n + ' years');

export function pathWayHead(r) {
  if (r.id === 'thisPath') return r.years === 0 ? 'Your plan as it is: keeping your saving mix to the stop' : 'Your plan as it is: starting to move ' + yearsWords(r.years) + ' before you stop';
  if (r.id === 'half') return 'Starting half as many years before: ' + yearsWords(r.years);
  if (r.id === 'tenYears') return 'Starting to move ten years before you stop';
  return 'Keeping your saving mix to the stop';
}

export function pathCompareHtml(rows) {
  if (!Array.isArray(rows) || !rows.length) return '';
  return '<ul data-testid="mvCompareRows" style="margin:0 0 0 20px;padding:0;">' + rows.map((r) => {
    const t = pathWayHead(r) + ': ' + (r.failed || !r.b ? 'could not be worked out on this plan.'
      : (r.b.potAtStop ? 'your pension when you stop ' + gbp(r.b.potAtStop.careful) + ' in a poor case (1 in 10), ' + gbp(r.b.potAtStop.middling) + ' in a middling one; ' : '')
        + 'your whole plan lasts in ' + futuresWords(r.b.chance) + ' (' + pct(r.b.chance) + ').');
    return '<li data-way="' + esc(r.id) + '">' + esc(t) + '</li>';
  }).join('') + '</ul><p class="hint" style="margin:4px 0 0;">Today\'s money. The chance is counted by how long people live. None of these is chosen for you, and nothing here is saved.</p>';
}

export function installMixPathCompare(win, doc, { runInWorker, readPlan = activePlanRead, years = () => (win._pathYears == null ? null : win._pathYears) }) {
  let run = 0;
  win.comparePathWays = async () => {
    const out = doc.getElementById('mvCompareResult');
    const W = years();
    if (!out || W == null) return;
    const mine = ++run;
    out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>Testing the three…</div>';
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan) { out.innerHTML = '<p class="hint">Your plan could not be read just now.</p>'; return; }
    const jobs = pathCompareJobsOf({ plan: r.plan, plans: r.plans, today: r.today, years: W });
    const rows = [];
    for (let i = 0; i < jobs.length; i++) {
      if (mine !== run) return;
      out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>Testing the three (' + (i + 1) + ' of ' + jobs.length + ')…</div>';
      let res = null;
      try { res = await runInWorker('fourNumbers', jobs[i].job); } catch { res = null; }
      const a = res && res.ok ? res.answer : null;
      rows.push({ id: jobs[i].id, years: jobs[i].years, b: a && a.b ? a.b : null, failed: !(a && a.b) });
    }
    if (mine !== run) return;
    out.innerHTML = pathCompareHtml(rows);
  };
}
