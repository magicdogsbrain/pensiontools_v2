/**
 * (7.29.0) The planner's readings of the test today (src/reading/testToday.js) for the plan that is open, lifted out of
 * index.html: whether it is in its drawing years, its answer in words (from the one test every tab reads, oneTestFor), the
 * plan document's "Where you are" filled with it, what the Strategies pages run on, and the one sentence for a way that
 * cannot be bought from today's figures. Nothing is saved.
 *
 *   testTodayPage(win, doc, d) → { drawingTestToday, planDrawsToday, testTodayAnswerNow, fillTestToday, strategySettingsAsync, cannotTodayHtml }
 *   d: { getActiveScenarioAsync, settingsNow, oneTestNow, contextFor, todayOf, strategyPlanFor, names, esc }
 *      settingsNow() the page's settings as its other tabs read them; oneTestNow() the one test every tab reads, on them
 *      (both are the page's own readers, handed in: this file reads the plan through src/reading/testToday.js)
 */
import { testTodayOf } from '../reading/testToday.js';
import { testTodayAnswerOf } from './testTodayView.js';
import { testTodayLeadHtml, lockedShortTodayHtml } from './components/PlanDocumentView.js';
import { fromHereCannotWords } from './fromHereUi.js';

export function testTodayPage(win, doc, d) {
  const todayOfPlan = async () => {
    await win._marketReady;
    const sc = await d.getActiveScenarioAsync();
    return sc ? testTodayOf(sc, d.contextFor(sc, { now: d.todayOf() }), { planOf: d.strategyPlanFor }) : null;
  };
  /** The test today of the plan open, when it is in its drawing years; null otherwise. */
  const drawingTestToday = async () => { const T = await todayOfPlan(); return T && T.drawing ? T : null; };
  /** Is the open plan in its drawing years? Its plan document then leads "Where you are" with the test today's answer. */
  const planDrawsToday = async () => { try { return !!(await drawingTestToday()); } catch (e) { return false; } };
  /** The test today's answer in words (src/ui/testTodayView.js), from the one test every tab reads. */
  const testTodayAnswerNow = async () => {
    let t = null;
    // (a plan with no years left runs nothing: its answer is the one sentence, testTodayView.js)
    try { t = await d.oneTestNow(); } catch (e) { if (e && e.ended && e.today) return testTodayAnswerOf(e.today, null); throw e; }
    return t.today ? testTodayAnswerOf(t.today, t, { wayName: d.names[t.settings.strategyId || 'pots-and-valves'] || '' }) : null;
  };
  /** The plan document's "Where you are" and its "cost more than its pots" slot, filled when the answer is in. */
  const fillTestToday = async (pd) => {
    let a = null; try { a = await testTodayAnswerNow(); } catch (e) { a = null; }
    if (win._planDocLast !== pd) return;
    const lead = doc.getElementById('pdTestToday');
    if (lead) lead.outerHTML = a ? testTodayLeadHtml(a) : '<div id="pdTestToday" data-test-today="failed"><p class="hint" style="margin:4px 0 0;">The test from today’s figures could not run.</p></div>';
    const slot = doc.getElementById('pdLockedShortSlot');
    if (slot && a) slot.innerHTML = lockedShortTodayHtml(pd, a);
  };
  /**
   * What the Strategies pages run on: for a plan in its drawing years, the test today's copy (today's figures, the years
   * left, the plan's own income), so its own way's figure is the one every page gives; otherwise its settings, as before.
   */
  const strategySettingsAsync = async () => {
    const s = await d.settingsNow();
    try { const T = await drawingTestToday(); return T ? { settings: T.settings, T } : { settings: s, T: null }; } catch (e) { return { settings: s, T: null }; }
  };
  /** A plan drawing whose own way cannot be bought from today's figures: the one sentence every page says. */
  const cannotTodayHtml = (T, id, r) => '<div class="alert alert-warning" data-test-today="cannot" style="margin-top:10px;">' + d.esc(fromHereCannotWords({ reason: r && r.reason, wayName: d.names[id] || '' })) + (T && T.words ? '<br><span class="hint">' + d.esc(T.words) + '</span>' : '') + '</div>';
  return { drawingTestToday, planDrawsToday, testTodayAnswerNow, fillTestToday, strategySettingsAsync, cannotTodayHtml };
}
