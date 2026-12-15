/**
 * The step that changes a locked plan's way of drawing or mix (7.19.0), on the page, never a browser dialog. Wherever the
 * planner used to refuse a locked plan's switch (index.html setActiveStrategyChecked and its callers: Try a strategy, a way's
 * own page, the rotation, the Strategies cards) or held its mix (Stress tester → Settings), this opens instead: what changes,
 * what does not (records, income, dates), the plan tested from today's figures as it is and with the change side by side
 * (the test This period runs: src/ui/periodRuns.js), and "Change it" / "Leave it". "Change it" makes ONE write
 * (ScenarioRepository.saveActiveWayChange): the Stress settings with the change, the root strategy block, one log entry more
 * (services/WayChange.js) and the plan document written again (answers/plan/lock.js documentPatch, the one before archived),
 * which both lock guards check. Then every tab is drawn again, and "Change it back" is one more logged change.
 *
 *   installWayChange(win, doc, deps)
 *     win.openWayChange(req)   req: { to: { strategyId, dials?, extraParams? }, mix?, docExtra? } | { mix } | { back }
 *                              (docExtra: kept in the plan document written with it, as the rotation's record); resolves true when the
 *                              plan is locked (the step is open: the caller does nothing more), false when it is not (the
 *                              caller goes on as before)
 *     win.openMixChange()      the mix chooser (Settings, a locked plan)
 *     win.wayChangeBack()      "Change it back": the latest change undone, as one more logged change
 *     win.wayChangeMixPick()   a choice in the mix chooser (its boxes)
 *     win.wayChangeGo()        "Change it"
 *     win.wayChangeLeave()     "Leave it" / "Close"
 *     win._wayChangeState()    the step's state (a test hook)
 *
 * deps: getActiveScenarioAsStored, getActiveScenarioAsync, listScenariosAsync, saveActiveWayChange, readLock (index.html
 * lockReadingNow), documentRun(plan, entries, now) (index.html documentRunNow), repaint(reason), todayOf, runInWorker,
 * strategyPlanFor, stressTestStrategy, names, showToast
 */
import { wayChangePatch, wayOf, mixOfChoice, mixWordsOf, latestChangeOf, wayChanged, mixChanged } from '../services/WayChange.js';
import { isPlanLockedError } from '../services/LockedPlanGuard.js';
import { isClosedPlan } from '../services/PlanClosed.js';
import { levelOfMix } from '../services/GlidepathService.js';
import { fromHereOf } from '../services/FromHere.js';
import { documentPatch } from '../answers/plan/lock.js';
import { lockedPotsAsOf } from '../services/PlanFromToday.js';
import { applyPatch } from '../answers/plan/about.js';
import { contextFor } from '../reading/context.js';
import { lastsInputOf } from '../reading/gather.js';
import { tryStartOf } from '../reading/tryStart.js';
import { dayKeyOf, momentOf } from '../reading/clock.js';
import { getDefaultStressSettings } from '../storage/stressDefaults.js';
import { reviewRunsOf, runnersOf, lastsFromWords, atLockOf } from './periodRuns.js';
import { wayChangeStepHtml, WAY_CHANGE_WORDS } from './wayChangeView.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The document written with a change keeps the day its pots belong to. A plan whose pots sit in its year 0 is read from the
 * month its document says (PlanFromToday.lockedPotsAsOf: `timing.monthsIntoYear` with `pots.asOfPlanYear` 0); the change's
 * run read the month the document before it said, and a document built today says today's month, so the plan as written
 * would be read from a later month than its figure was worked out on. The month the run read is kept. `planRun` is the plan
 * the run was made on; `doc` the document to write. The same object when there is nothing to keep.
 */
export function documentKeepingPosition(doc, planRun) {
  if (!isObj(doc) || !isObj(doc.pots) || doc.pots.asOfPlanYear !== 0) return doc;
  const pos = lockedPotsAsOf(planRun);
  if (!pos || +pos.elapsedYears > 0 || !Number.isFinite(+pos.monthsIntoYear)) return doc;
  const timing = isObj(doc.timing) ? doc.timing : {};
  return +timing.monthsIntoYear === +pos.monthsIntoYear ? doc : { ...doc, timing: { ...timing, monthsIntoYear: +pos.monthsIntoYear } };
}
const lockedOf = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const closedOf = (p) => !!p && (isClosedPlan(p) || p.closedAt != null);
const stressOf = (p, defaults) => (p && p.stressTool && isObj(p.stressTool.settings) ? p.stressTool.settings : (defaults || {}));

export function installWayChange(win, doc, deps) {
  const d = deps || {};
  const { run } = runnersOf(d);
  const W = WAY_CHANGE_WORDS;
  let st = null;       // the step's state
  let token = null;    // the runs of the step open now
  let req = null;      // the change asked for
  let read = null;     // { sc, ctx, start }: the plan as the page reads it, for the tests

  const defaults = () => getDefaultStressSettings();
  function paint() {
    if (!st) return;
    let ov = doc.getElementById('wayChangeStep');
    if (!ov) {
      ov = doc.createElement('div');
      ov.id = 'wayChangeStep';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:10000;display:flex;align-items:center;justify-content:center;padding:12px;';
      const box = doc.createElement('div');
      box.id = 'wayChangeBox';
      box.style.cssText = 'background:var(--card,#1e293b);border:1px solid var(--border,#334155);border-radius:12px;max-width:620px;width:100%;padding:18px;max-height:100%;overflow-y:auto;font-size:14px;line-height:1.5;';
      ov.appendChild(box);
      doc.body.appendChild(ov);
    }
    doc.getElementById('wayChangeBox').innerHTML = wayChangeStepHtml(st, { names: d.names || {} });
  }
  function close() { token = null; st = null; req = null; read = null; const ov = doc.getElementById('wayChangeStep'); if (ov) ov.remove(); }

  /** One test from today's figures on a plan (the This period run): the cell's figures. */
  async function testOf(sc, ctx) {
    const s = lastsInputOf(sc, ctx).settings;
    const start = tryStartOf(sc, { today: dayKeyOf(ctx.now) });
    const { settings: c } = reviewRunsOf(s, start, d.strategyPlanFor);
    const res = await run(c);
    const L = res ? fromHereOf(res.r, res.p) : null;
    if (!L) return { state: 'failed', why: (res && res.r && res.r.reason) || 'The test could not run on these figures.', unaffordable: !!(res && res.r && res.r.affordable === false) };
    return { state: 'done', chance: L.chance, futures: L.futures, one: L.futures === 1, short: !!L.short, shortAge: L.timing && L.timing.ages ? L.timing.ages.earliest : null, endAge: L.endAge, from: lastsFromWords(start, s) };
  }

  /** The change on the plan as the page reads it (for the test with the change), or null. */
  function readAfter(r) {
    const w = wayChangePatch(read.sc, { ...r, at: new Date(read.ctx.now).toISOString(), defaults: defaults() });
    return w.ok ? applyPatch(read.sc, w.patch) : null;
  }

  /** What the step says of a change, from the plan as stored (the copy the write is checked against). */
  function describe(stored, r) {
    const now = momentOf().toISOString();
    const w = wayChangePatch(stored, { ...r, at: now, defaults: defaults() });
    const was = wayOf(stressOf(stored, defaults()));
    if (!w.ok) return { nothing: true, wayFrom: was.strategyId, wayTo: was.strategyId, mixFrom: mixWordsOf(was.mix), mixTo: mixWordsOf(was.mix), why: w.why };
    const n = w.entry.now;
    return { nothing: false, wayFrom: was.strategyId, wayTo: n.strategyId, wayDials: was.strategyId === n.strategyId && wayChanged(was, n), mixChanged: mixChanged(was, n), mixFrom: mixWordsOf(was.mix), mixTo: mixWordsOf(n.mix) };
  }

  async function runTests(which) {
    const my = token;
    try {
      if (win._marketReady) await win._marketReady;
      if (which.was) { const t = await testOf(read.sc, read.ctx); if (token !== my || !st) return; st.test.was = t; st.from = t.from || st.from; st.endAge = t.endAge || st.endAge; paint(); }
      if (which.now) {
        const after = readAfter(req);
        const t = after ? await testOf(after, read.ctx) : { state: 'failed', why: 'The test could not run with the change.' };
        if (token !== my || !st) return;
        st.test.now = t; paint();
      }
    } catch (e) { console.warn('way change test', e); if (token === my && st) { if (st.test.was.state === 'working') st.test.was = { state: 'failed' }; if (st.test.now.state === 'working') st.test.now = { state: 'failed' }; paint(); } }
  }

  async function open(r, kind, extra = {}) {
    let stored = null;
    try { stored = await d.getActiveScenarioAsStored(); } catch (e) { stored = null; }
    if (!lockedOf(stored)) return false;
    close();
    token = {};
    req = r;
    if (closedOf(stored)) { st = { kind, phase: 'refused', why: W.closed }; paint(); return true; }
    const sc = await d.getActiveScenarioAsync().catch(() => stored);
    const plans = await d.listScenariosAsync().catch(() => []);
    const ctx = contextFor(sc, { now: d.todayOf(), plans });
    read = { sc, ctx };
    st = { kind, phase: 'ask', today: dayKeyOf(ctx.now), test: { was: { state: 'working' }, now: { state: 'working' } }, ...extra, ...describe(stored, r) };
    if (kind !== 'mix' && st.nothing) { close(); if (d.showToast) d.showToast(kind === 'back' ? 'The plan is already as it was before its latest change.' : 'That is already this plan\'s way of drawing, with these settings.', 'info', 5000); return true; }
    paint();
    runTests({ was: true, now: !st.nothing });
    return true;
  }

  win.openWayChange = async function (r) {
    if (!r || typeof r !== 'object') return false;
    return open(r, r.back ? 'back' : (r.to ? 'way' : 'mix'));
  };

  win.openMixChange = async function () {
    let stored = null;
    try { stored = await d.getActiveScenarioAsStored(); } catch (e) { stored = null; }
    const s = stressOf(stored, defaults());
    const L = levelOfMix(s);
    const choice = { level: L.custom ? null : L.key, sleeve: (+s.diversifierStart || 0) > 0, tent: !!s.equityGlideEnabled };
    return open({ mix: wayOf(s).mix }, 'mix', { choice, choiceFrom: { ...choice, key: L.key } });
  };

  win.wayChangeMixPick = function () {
    if (!st || st.kind !== 'mix' || st.phase !== 'ask') return;
    const box = doc.getElementById('wayChangeBox');
    const picked = box && box.querySelector('input[name="wcLevel"]:checked');
    const sleeveEl = doc.getElementById('wcSleeve'), tentEl = doc.getElementById('wcTent');
    st.choice = { level: picked ? picked.value : st.choice.level, sleeve: !!(sleeveEl && sleeveEl.checked), tent: !!(tentEl && tentEl.checked) };
    const f = st.choiceFrom;
    // the amounts are set from a level only when the level or the sleeve changes: the tent alone keeps the split as it is
    const levelMoved = st.choice.level !== f.level || st.choice.sleeve !== f.sleeve;
    const s = stressOf(read && read.sc, defaults());
    req = { mix: mixOfChoice(s, { level: levelMoved ? (st.choice.level || f.key) : null, sleeve: st.choice.sleeve, tent: st.choice.tent }) };
    d.getActiveScenarioAsStored().then((stored) => {
      if (!st) return;
      const was = st.test.was;
      Object.assign(st, { nothing: false, wayDials: false, mixChanged: false }, describe(stored, req));
      token = {};
      st.test = { was, now: { state: 'working' } };
      paint();
      if (!st.nothing) runTests({ was: was.state !== 'done', now: true });
    });
  };

  win.wayChangeBack = async function () {
    let stored = null;
    try { stored = await d.getActiveScenarioAsStored(); } catch (e) { stored = null; }
    const last = latestChangeOf(stored);
    if (!last) { if (d.showToast) d.showToast('This plan has no change to put back.', 'info'); return; }
    return open({ back: last.was }, 'back', { backTo: String(last.at).slice(0, 10) });
  };

  win.wayChangeLeave = function () { close(); };

  win.wayChangeGo = async function () {
    if (!st || st.phase !== 'ask' || st.nothing) return;
    const my = token;
    st.phase = 'saving'; paint();
    const refuse = (why) => { if (token !== my) return; st.phase = 'refused'; st.why = why; paint(); };
    try {
      const stored = await d.getActiveScenarioAsStored();
      const at = momentOf().toISOString();
      const t = st.test;
      const tested = t.was.state === 'done' && t.now.state === 'done' ? { was: { chance: t.was.chance, one: t.was.one }, now: { chance: t.now.chance, one: t.now.one }, from: st.from || null } : null;
      const w = wayChangePatch(stored, { ...req, at, defaults: defaults(), tested });
      if (!w.ok) return refuse(w.why === 'nothing' ? W.nothing : W.failed);
      const R = await d.readLock();
      if (!R || !R.plan) return refuse(W.failed);
      const planAfter = applyPatch(R.plan, w.patch);
      const runAfter = await d.documentRun(planAfter, R.entries, R.now);
      if (!runAfter || !runAfter.p || !runAfter.r) return refuse(W.noRun);
      if (runAfter.r.affordable === false) return refuse(W.unaffordable);
      const dp = documentPatch(planAfter, { now: new Date(at), run: runAfter, entries: R.entries });
      if (!dp.ok) return refuse(W.noRun);
      const lockFigure = atLockOf(R.plan.planDocument);
      const planDocument = documentKeepingPosition({ ...dp.patch.planDocument, ...(isObj(req.docExtra) ? req.docExtra : {}), changedAt: at, ...(lockFigure ? { atLock: lockFigure } : {}) }, planAfter);
      await d.saveActiveWayChange({ ...w.patch, ...dp.patch, planDocument });
      if (token !== my) return;
      st.phase = 'done'; st.at = at.slice(0, 10);
      paint();
      await d.repaint('lock');
    } catch (e) {
      console.warn('way change', e);
      if (isPlanLockedError(e)) { refuse(e.closed ? W.closed : W.stale); try { await d.repaint('lock'); } catch (x) { /* the words stand */ } return; }
      refuse(W.failed);
    }
  };

  win._wayChangeState = () => st;
}
