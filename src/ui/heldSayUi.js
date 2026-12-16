/**
 * The card "What you hold today" on Stress tester → Settings (7.32.0): a locked plan that has stopped and is not closed says what
 * its pension holds by kind (and its ISA and taxable account), dated today, in ONE write of that statement alone
 * (ScenarioRepository.saveActiveHeldStated; both lock guards check it). The boxes are the ones the Settings pots give a plan that
 * is not locked, built into the same statement (HeldToday.statedHeldPatch over typedHeldOf). Opening the card, opening the boxes
 * and Cancel write nothing. The Review's "Not right? You can say what you hold." opens it.
 *
 *   installHeldSay(win, doc, deps)
 *     win.paintHeldCard()     draw the card into #ssHeldCard (hidden on a plan not locked, still saving, or closed)
 *     win.openHeldCard()      the Review's link: Settings, the card, its boxes open
 *     win.heldSayOpen() / heldSayCancel() / heldSaySave()
 *     win.heldSayMoving()     to Moving, where what each ladder year will pay is typed
 *     win._heldSayState()     the card's state (a test hook)
 *
 * deps: getActiveScenarioAsStored, saveActiveHeldStated, settingsOf(plan) → the Stress settings as read, repaint(reason),
 *       goToSettings(), goToMoving(), todayOf
 */
import { heldTodayOf } from '../services/HeldToday.js';
import { isPlanLockedError } from '../services/LockedPlanGuard.js';
import { isClosedPlan } from '../services/PlanClosed.js';
import { CONTRACT_IDS } from '../services/ContractWays.js';
import { momentOf, dayKeyOf, todayOf } from '../reading/clock.js';
import { heldSayCardHtml, heldSayDraftOf, HELD_SAY_WORDS } from './heldSayView.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const lockedOf = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const closedOf = (p) => !!p && (isClosedPlan(p) || p.closedAt != null);
const BOXES = ['cash', 'bonds', 'shares', 'other', 'isa', 'taxable'];

/**
 * The kinds the figure read today is made of, when the reading carries none: a plan locked on what was said held is read from its
 * document's pots (DrawingPot.pricedCandidate: the same figure, without its kinds), so the statement it was priced on gives them
 * when it is that figure on that day.
 */
export function withStatedClasses(plan, held) {
  const H = held;
  const st = plan && isObj(plan.heldNow) && plan.heldNow.from === 'typed' && isObj(plan.heldNow.pension) ? plan.heldNow : null;
  if (!H || !H.pension || H.pension.byClass || !st || String(st.asOf || '') !== String(H.pension.asOf || '')) return H;
  const c = st.pension;
  const sum = ['shares', 'bonds', 'cash', 'other'].reduce((t, k) => t + (Number.isFinite(+c[k]) ? +c[k] : 0), 0);
  if (Math.round(sum) !== Math.round(+H.pension.value)) return H;
  return { ...H, pension: { ...H.pension, byClass: { shares: +c.shares || 0, bonds: +c.bonds || 0, cash: +c.cash || 0, other: +c.other || 0 } } };
}

export function installHeldSay(win, doc, deps) {
  const d = deps || {};
  const W = HELD_SAY_WORDS;
  let st = { open: false, draft: null, problem: null, saving: false, saved: null, planId: null };
  let plan = null, settings = null;

  const now = () => (typeof d.todayOf === 'function' ? d.todayOf() : todayOf());
  const el = () => doc.getElementById('ssHeldCard');
  const shows = () => !!plan && lockedOf(plan) && !closedOf(plan) && !!settings && settings.retired !== false;
  const heldOf = () => { try { return withStatedClasses(plan, heldTodayOf(plan, { settings })); } catch (e) { return null; } };

  function paint() {
    const box = el();
    if (!box) return;
    if (!shows()) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = '';
    box.innerHTML = heldSayCardHtml({ plan, held: heldOf(), settings, open: st.open, draft: st.draft, problem: st.problem, saving: st.saving, saved: st.saved, ladderWay: CONTRACT_IDS.includes(settings.strategyId) });
  }
  async function read() {
    try { plan = await d.getActiveScenarioAsStored(); } catch (e) { plan = null; }
    try { settings = plan && typeof d.settingsOf === 'function' ? await d.settingsOf(plan) : (plan && plan.stressTool && plan.stressTool.settings) || null; } catch (e) { settings = (plan && plan.stressTool && plan.stressTool.settings) || null; }
    const id = plan && plan.id != null ? String(plan.id) : null;
    if (id !== st.planId) st = { open: false, draft: null, problem: null, saving: false, saved: null, planId: id };
    return plan;
  }
  function readDraft() {
    const dr = { ...(st.draft || {}) };
    for (const k of BOXES) { const x = doc.getElementById('hsBox_' + k); if (x) dr[k] = String(x.value ?? ''); }
    st.draft = dr;
    return dr;
  }

  win.paintHeldCard = async function () { await read(); paint(); };

  win.heldSayOpen = async function () {
    await read();
    if (!shows()) { paint(); return; }
    st = { ...st, open: true, problem: null, saving: false, saved: null, draft: heldSayDraftOf(heldOf(), settings) };
    paint();
    const first = doc.getElementById('hsBox_cash');
    if (first && typeof first.focus === 'function') { try { first.focus(); } catch (e) { /* not focusable here */ } }
  };

  win.heldSayCancel = function () { st = { ...st, open: false, draft: null, problem: null, saving: false }; paint(); };

  win.heldSaySave = async function () {
    if (!st.open || st.saving) return;
    const dr = readDraft();
    const stop = (why) => { st.saving = false; st.problem = why; paint(); };
    try {
      st.saving = true; paint();
      const out = await d.saveActiveHeldStated(dr, { now: momentOf(now()), settings });
      if (!out || !out.ok) {
        if (out && out.problems) return stop(out.problems);
        await read();
        return stop(out && out.why === 'closed' ? W.closed : W.stale);
      }
      st = { ...st, open: false, draft: null, problem: null, saving: false, saved: { day: dayKeyOf(now()) } };
      await read();
      paint();
      // every tab reads what is held as written; the same plan written from this page, so it stays on Settings (repaintPlan.js SAME_PLAN)
      if (typeof d.repaint === 'function') await d.repaint('lock');
      paint();
    } catch (e) {
      console.warn('held say', e);
      if (isPlanLockedError(e)) { await read(); return stop(e.closed ? W.closed : W.stale); }
      stop(W.failed);
    }
  };

  win.openHeldCard = async function () {
    if (typeof d.goToSettings === 'function') await d.goToSettings();
    await read();
    if (!shows()) { paint(); return false; }
    await win.heldSayOpen();
    const box = el();
    if (box && typeof box.scrollIntoView === 'function') { try { box.scrollIntoView({ block: 'start' }); } catch (e) { /* old browser */ } }
    return true;
  };

  win.heldSayMoving = async function () { if (typeof d.goToMoving === 'function') await d.goToMoving(); };

  win._heldSayState = () => ({ ...st, shows: shows(), statement: plan && isObj(plan.heldNow) ? { ...plan.heldNow } : null });
}
