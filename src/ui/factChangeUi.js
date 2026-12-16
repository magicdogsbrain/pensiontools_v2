/**
 * The card "Facts you can put right without unlocking" on Stress tester → Settings (a locked plan, not closed), and the Review's
 * quiet links to it. "Put this right" opens a fact's own boxes in the card; Save makes ONE write (ScenarioRepository
 * .saveActiveFactChange: the Stress settings with that fact and one entry more in the plan's fact log, services/FactChange.js),
 * which both lock guards check; then every tab is drawn again. Opening the card, opening a form and Cancel write nothing.
 *
 *   installFactChange(win, doc, deps)
 *     win.paintFactCard()        draw the card into #ssFactCard (hidden on a plan not locked, or closed)
 *     win.openFactCard(kind)     the Review's "Not right? You can put it right.": Settings, the card, that fact's boxes open (a
 *                                plan not locked: Settings at that fact's own boxes)
 *     win.factPutRight(kind)     open a fact's boxes
 *     win.factCancel()           close them; nothing written
 *     win.factSave()             the one write
 *     win.factRowAdd() / factRowRemove(n)   a lump sum or an income for some years, added or taken off the open form
 *     win.factWhenPicked() / factAgeTyped() / factSpKindPicked()   the form's own choices
 *     win._factState()           the card's state (a test hook)
 *
 * deps: getActiveScenarioAsStored, saveActiveFactChange, repaint(reason), todayOf, goToSettings(), showToast
 */
import { factChangePatch, factLogOf } from '../services/FactChange.js';
import { isPlanLockedError } from '../services/LockedPlanGuard.js';
import { isClosedPlan } from '../services/PlanClosed.js';
import { getDefaultStressSettings } from '../storage/stressDefaults.js';
import { momentOf, dayKeyOf, todayOf } from '../reading/clock.js';
import { factCardHtml, draftOf, valuesOf, changeSentence, fsHintOf, timingOf, FACT_WORDS } from './factChangeView.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const lockedOf = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const closedOf = (p) => !!p && (isClosedPlan(p) || p.closedAt != null);
const stressOf = (p) => (p && p.stressTool && isObj(p.stressTool.settings) ? p.stressTool.settings : getDefaultStressSettings());
/** The settings form's own box for a fact, for a plan that is not locked (the Review's link lands there). */
const FORM_BOX = { finalSalary: 'ssDbAmount', statePension: 'ssSpKind', lumpSums: 'ssExtraIncomes', otherIncome: 'ssOther' };

export function installFactChange(win, doc, deps) {
  const d = deps || {};
  const W = FACT_WORDS;
  let st = { open: null, draft: null, problem: null, saving: false, saved: null, planId: null };
  let plan = null;   // the plan as stored, as last read for the card

  const now = () => (typeof d.todayOf === 'function' ? d.todayOf() : todayOf());
  const el = () => doc.getElementById('ssFactCard');
  function paint() {
    const box = el();
    if (!box) return;
    if (!plan || !lockedOf(plan) || closedOf(plan)) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = '';
    box.innerHTML = factCardHtml({ stress: stressOf(plan), now: now(), plan, open: st.open, draft: st.draft, problem: st.problem, saving: st.saving, saved: st.saved });
  }
  async function read() {
    try { plan = await d.getActiveScenarioAsStored(); } catch (e) { plan = null; }
    // another plan opened: nothing of the last plan's card stays
    const id = plan && plan.id != null ? String(plan.id) : null;
    if (id !== st.planId) st = { open: null, draft: null, problem: null, saving: false, saved: null, planId: id };
    return plan;
  }

  /** The open form's boxes, as the person left them. */
  function readDraft() {
    const kind = st.open;
    if (!kind) return null;
    const v = (id) => { const x = doc.getElementById(id); return x ? String(x.value ?? '') : ''; };
    const dr = { ...(st.draft || {}) };
    if (kind === 'finalSalary') {
      const picked = doc.querySelector('input[name="fcDbWhen"]:checked');
      Object.assign(dr, { amount: v('fcDbAmount'), when: picked ? picked.value : dr.when, age: v('fcDbAge'), rises: v('fcDbRises') || dr.rises });
    } else if (kind === 'statePension') {
      Object.assign(dr, { kind: v('fcSpKind') || dr.kind, weekly: doc.getElementById('fcSpWeekly') ? v('fcSpWeekly') : dr.weekly, date: doc.getElementById('fcSpDate') ? v('fcSpDate') : dr.date });
    } else if (kind === 'lumpSums') {
      dr.rows = (dr.rows || []).map((r, n) => ({ ...r, label: v('fcLumpLabel' + n), amount: v('fcLumpAmount' + n), year: v('fcLumpYear' + n), wrapper: v('fcLumpAs' + n) || r.wrapper }));
    } else if (kind === 'otherIncome') {
      dr.other = v('fcOther');
      dr.rows = (dr.rows || []).map((r, n) => ({ ...r, label: v('fcIncLabel' + n), annual: v('fcIncAnnual' + n), startYear: v('fcIncFrom' + n), endYear: v('fcIncTo' + n), rises: v('fcIncRises' + n) || r.rises }));
    }
    st.draft = dr;
    return dr;
  }

  win.paintFactCard = async function () { await read(); paint(); };

  win.factPutRight = async function (kind) {
    await read();
    if (!plan || !lockedOf(plan) || closedOf(plan)) { paint(); return; }
    st.open = kind; st.problem = null; st.saving = false; st.saved = null;
    st.draft = draftOf(kind, stressOf(plan), { now: now() });
    paint();
    const form = doc.querySelector('[data-fact-form="' + kind + '"]');
    const first = form && form.querySelector('input, select');
    if (first && typeof first.focus === 'function') { try { first.focus(); } catch (e) { /* not focusable here */ } }
  };

  win.factCancel = function () { st.open = null; st.draft = null; st.problem = null; st.saving = false; paint(); };

  win.factWhenPicked = function () { readDraft(); paint(); };
  win.factSpKindPicked = function () { readDraft(); paint(); };
  win.factAgeTyped = function () {
    const dr = readDraft();
    const hint = doc.getElementById('fcDbHint');
    if (!dr || !hint) return;
    const h = fsHintOf(dr, timingOf(stressOf(plan), now()));
    hint.textContent = h.text;
    hint.style.color = h.level === 'error' ? 'var(--danger, #ef4444)' : h.level === 'warn' ? 'var(--warning, #f59e0b)' : '';
  };
  win.factRowAdd = function () {
    const dr = readDraft();
    if (!dr || !Array.isArray(dr.rows)) return;
    const T = timingOf(stressOf(plan), now());
    const first = T.fty != null ? Math.max(0, T.thisTY - T.fty) : 0;
    dr.rows.push(st.open === 'lumpSums' ? { i: null, label: '', amount: '', year: String(first), wrapper: 'cash' } : { i: null, label: '', annual: '', startYear: String(first), endYear: '', rises: 'lpi5' });
    paint();
  };
  win.factRowRemove = function (n) {
    const dr = readDraft();
    if (!dr || !Array.isArray(dr.rows)) return;
    dr.rows.splice(+n, 1);
    paint();
  };

  win.factSave = async function () {
    if (!st.open || st.saving) return;
    const kind = st.open;
    const dr = readDraft();
    const stale = (why) => { st.saving = false; st.problem = why; paint(); };
    try {
      const stored = await d.getActiveScenarioAsStored();
      if (!stored || !lockedOf(stored)) { plan = stored; return stale(W.failed); }
      if (closedOf(stored)) { plan = stored; return stale(W.closed); }
      const v = valuesOf(kind, dr, stressOf(stored), { now: now() });
      if (v.problem) return stale(v.problem);
      const at = momentOf().toISOString();
      const w = factChangePatch(stored, { kind, values: v.values, at, defaults: getDefaultStressSettings() });
      if (!w.ok) return stale(w.why === 'nothing' ? W.nothing : W.failed);
      st.saving = true; paint();
      await d.saveActiveFactChange(w.patch);
      st = { ...st, open: null, draft: null, problem: null, saving: false, saved: { day: dayKeyOf(now()), sentence: changeSentence(w.entry, stressOf(stored), { now: now(), plan: stored }) } };
      await read();
      paint();
      if (typeof d.repaint === 'function') await d.repaint('lock');   // the same plan, written from this page: every tab reads the fact as written
    } catch (e) {
      console.warn('fact change', e);
      if (isPlanLockedError(e)) { await read(); st.open = kind; st.draft = draftOf(kind, stressOf(plan), { now: now() }); return stale(e.closed ? W.closed : W.stale); }
      stale(W.failed);
    }
  };

  win.openFactCard = async function (kind) {
    if (typeof d.goToSettings === 'function') await d.goToSettings();
    await read();
    if (plan && lockedOf(plan) && !closedOf(plan)) {
      await win.factPutRight(kind);
      const box = el();
      if (box && typeof box.scrollIntoView === 'function') { try { box.scrollIntoView({ block: 'start' }); } catch (e) { /* old browser */ } }
      return true;
    }
    const target = doc.getElementById(FORM_BOX[kind] || 'ssDbAmount');
    if (target && typeof target.scrollIntoView === 'function') { try { target.scrollIntoView({ block: 'center' }); } catch (e) { /* old browser */ } }
    return false;
  };

  win._factState = () => ({ ...st, entries: factLogOf(plan).length });
}
