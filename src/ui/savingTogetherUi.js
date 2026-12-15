/**
 * Saving together (7.24.0): the planner's Household tab section for two linked plans while one or both still save, and the
 * Saving tab's line that goes there. The section's reading has no run (answers/plan/savingTogether.js); each of its three
 * presses is worked in the engine worker (job 'savingTogether', answers/plan/savingTogetherRun.js) with the progress said:
 * a later press of the same kind wins, and what each gave is kept while the page is open, for the two plans as they are
 * (a change to either makes a new key). Nothing here writes: no save, no "use these".
 *
 *   installSavingTogether(win, doc, deps) → { paint(entries, activeId, now) }
 *     deps: { listScenariosAsync, getActiveScenarioId, runInWorker, marketReady?, now? }
 *   win.loadSavingTogether()          the section for the plan open now (no run)
 *   win.workSavingTogether()          each alone and together
 *   win.workSavingTogetherChanges()   what would change it
 *   win.workSavingTogetherEnough()    what would be enough together
 *   win.openSavingTogether()          from the Saving tab: the Household tab, at the section
 */
import { savingTogetherOf } from '../answers/plan/savingTogether.js';
import { sectionHtml, figuresHtml, changesHtml, enoughHtml, workingHtml, TOGETHER_WORDS } from './savingTogetherView.js';
import { entriesOf } from './homeBannerUi.js';
import { planKeyOf } from './toolsUi.js';
import { dayKeyOf, todayOf } from '../reading/clock.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const OUT = { figures: 'hhTogetherFigures', changes: 'hhTogetherChangesOut', enough: 'hhTogetherEnoughOut' };
const HTML = { figures: figuresHtml, changes: changesHtml, enough: enoughHtml };

/** The key the two plans' results are kept under while the page is open. */
export const pairKeyOf = (own, partner, today) => planKeyOf(own, today) + '|' + planKeyOf(partner, today);

export function installSavingTogether(win, doc, deps) {
  const kept = new Map();      // pair key → { figures, changes, enough }
  const tokens = {};           // kind → the press that may still paint
  let state = null;            // { view, own, partner, plans, today, key }

  function paint(entries, activeId, now) {
    const box = doc.getElementById('hhTogether');
    if (!box) return null;
    const today = dayKeyOf(now || todayOf());
    let view = null;
    try { view = savingTogetherOf(entries, activeId, { today }); } catch (e) { view = null; }
    if (!view || !view.show) { box.innerHTML = ''; state = null; return view; }
    const list = (entries || []).map((e) => (e && e.plan ? e.plan : e)).filter(Boolean);
    const own = list.find((p) => String(p.id) === String(activeId));
    const partner = list.find((p) => String(p.id) === String(view.partnerId));
    const key = pairKeyOf(own, partner, today);
    state = { view, own, partner, plans: list, today, key };
    box.innerHTML = sectionHtml(view, kept.get(key) || {});
    return view;
  }

  win.loadSavingTogether = async function () {
    try {
      const [scenarios, activeId] = await Promise.all([deps.listScenariosAsync(), deps.getActiveScenarioId()]);
      const now = deps.now ? deps.now() : todayOf();
      return paint(entriesOf(Array.isArray(scenarios) ? scenarios : [], now), activeId, now);
    } catch (e) { console.error('saving together', e); return null; }
  };

  async function work(kind) {
    const s = state;
    const out = doc.getElementById(OUT[kind]);
    if (!s || !out) return;
    const my = {}; tokens[kind] = my;
    const alive = () => tokens[kind] === my && state && state.key === s.key;
    out.innerHTML = workingHtml(null);
    try {
      if (deps.marketReady) await deps.marketReady();
      const res = await deps.runInWorker('savingTogether', { plan: s.own, partner: s.partner, plans: s.plans, today: s.today, kind }, (pr) => { if (alive() && pr && pr.n) out.innerHTML = workingHtml(pr); });
      if (!alive()) return;
      const k = kept.get(s.key) || {};
      kept.set(s.key, { ...k, [kind]: res });
      out.innerHTML = HTML[kind](s.view, res);
    } catch (e) {
      console.error('saving together', e);
      if (alive()) out.innerHTML = '<div class="alert alert-warning">' + esc(TOGETHER_WORDS.failed) + '</div>';
    }
  }
  win.workSavingTogether = () => work('figures');
  win.workSavingTogetherChanges = () => work('changes');
  win.workSavingTogetherEnough = () => work('enough');

  win.openSavingTogether = function () {
    if (typeof win.switchToTab === 'function') win.switchToTab('household');
    setTimeout(() => { const el = doc.getElementById('hhTogether'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 400);
  };

  return { paint };
}
