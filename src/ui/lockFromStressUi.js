/**
 * "Lock plan & create the plan document" on the full view's Stress settings (7.12.0, lifted out of index.html): signed in, not
 * locked already, the question, a change still waiting to go sent (the boxes save themselves, lead4.md R3), then the plan run
 * once — and a way of drawing that cannot be paid for (PlanCommit.lockFitOf, the same reading V7's lock uses) is refused with
 * the one sentence (plannerWords.lockFitWords), and nothing is locked or written. Otherwise the run is handed to the shell's
 * commitPlanLock, so the document is built from it, in the lock's ONE write (step F5).
 * The lock never runs the Settings save: that wrote the whole form as it stood, a second write the simple view's lock does
 * not make. The shell's own functions are passed in (as homeBannerUi.js takes them); nothing here touches storage itself.
 *
 *   installLockFromStress(w, d)        window.lockPlanFromStress
 *   settleBeforeLock({ autosave, flushAll, showToast, outcomeWords, fixBox })   true when nothing typed is left unsaved: a
 *       box with a problem is said beside it and stops the lock; a change waiting to go is sent (the Settings form's,
 *       the Accumulation plan's and the Budget's, as leaving the page sends them); one that could not be written says why
 *       and stops the lock
 */
import { lockFitOf } from '../services/PlanCommit.js';
import { lockFitWords, lockFromStressQuestion } from './plannerWords.js';
import { LOCK } from '../v7/copy/lock.js';
import { esc } from './components/ReleaseNotesView.js';
import { fromHereCannotWords } from './fromHereUi.js';

/**
 * (7.32.0) The words of a refused lock. A plan in its drawing years is priced from the day (src/reading/lockFromToday.js), so a
 * way that cannot be bought says so in the one sentence every page says it in (fromHereCannotWords), after the plain fact that the
 * plan was not locked; any other plan as before (plannerWords.lockFitWords).
 */
export const LOCK_NOT_LOCKED = 'Your plan was not locked.';
export function lockRefusalWords(run, fit) {
  if (run && run.basis && run.basis.fromToday) return LOCK_NOT_LOCKED + ' ' + lockCannotWords({ reason: run.r && run.r.reason });
  return lockFitWords(fit);
}

/**
 * (F1b) The lock's own words for a way that cannot be bought on the day's figures: the cost as every page says it
 * (fromHereCannotWords), then what is missing (the pension short of the cost) and where each figure that could close it is
 * entered on Settings: what you hold (Your pot), the income and its years (Your income shape), the way (Income strategy).
 * Never "no chance to show": a lock shows no chance. A reason that is not a cost is said as every page says it.
 */
export function lockCannotWords({ reason = '', wayName = '' } = {}) {
  const r = String(reason || '').trim().replace(/\.$/, '');
  if (!/\bcosts?\b/.test(r)) return fromHereCannotWords({ reason, wayName });
  const short = /(£[\d,]+) more than/.exec(r);
  return (wayName ? wayName + ' buys' : 'This way of drawing buys') + ' its income with the pension at the start. On these figures, ' + r + '. '
    + (short ? 'The pension is ' + short[1] + ' short of it. ' : '')
    + 'You can enter what you hold under Settings, Your pot, if it is more than these figures; lower the income or the years under Your income shape; or choose another way of drawing under Income strategy. On figures that buy it, the plan can be locked.';
}

/** What a waiting change came to (settingsAutosave.js flush): these let the lock go on. */
const SETTLED = new Set(['saved', 'nothing', undefined, null]);

/** The header. */
export async function settleBeforeLock({ autosave = null, flushAll = null, showToast = () => {}, outcomeWords = {}, fixBox = '' } = {}) {
  if (autosave && typeof autosave.checkNow === 'function' && !autosave.checkNow()) { showToast(fixBox, 'error', 8000); return false; }
  const outs = typeof flushAll === 'function' ? await flushAll() : (autosave ? [await autosave.flush()] : []);
  const bad = (Array.isArray(outs) ? outs : [outs]).find((o) => !SETTLED.has(o));
  if (bad) { showToast(outcomeWords[bad] || outcomeWords.notSaved || '', 'error', 8000); return false; }
  return true;
}

/**
 * @param {object} w   the window
 * @param {{ isLoggedIn, planIsLocked, appConfirm, settle, runPlan, commitPlanLock, showToast, openPlanDocument, showIncome?, workStopped? }} d
 *   settle() → true when nothing typed is left unsaved (settleBeforeLock)
 *   runPlan() → { p, r, savingPath, success }: the plan document's run (lastsRun.js runForDocument; step F5), the one the
 *   document is built from
 */
export function installLockFromStress(w, d) {
  w.lockPlanFromStress = async function () {
    if (!d.isLoggedIn()) { d.showToast('Please sign in first', 'error'); return; }
    if (await d.planIsLocked()) { d.showToast('This plan is already locked.', 'info'); return; }
    const q = lockFromStressQuestion();
    if (!(await d.appConfirm({ html: q.html }, { okLabel: q.okLabel, cancelLabel: q.cancelLabel }))) return;
    try {
      if (!(await d.settle())) return;   // a box with a problem, or a change that could not be saved: said, nothing locked
      const run = await d.runPlan();
      // (F1b) "when you stop" only while work has not stopped, read on the day from the plan's settings (PlanTiming.workStoppedOf)
      const stopped = typeof d.workStopped === 'function' ? await d.workStopped() : null;
      const fit = lockFitOf(run, typeof stopped === 'boolean' ? { stopped } : {});
      if (fit) {
        const U = LOCK.unaffordable;
        const go = await d.appConfirm({ html: '<p style="font-size:14px;margin:0;">' + esc(lockRefusalWords(run, fit)) + '</p>' }, { okLabel: U.income, cancelLabel: U.close, danger: false });
        if (go && d.showIncome) d.showIncome();
        return;
      }
      const fresh = await d.commitPlanLock('locked from Stress settings', run);   // the run the fit was read from: the document is built from it (step F5)
      d.showToast('Plan locked' + (fresh ? '' : ' (it was already locked)') + ' — plan document written.', 'success', 5000);
      d.openPlanDocument();
    } catch (e) { console.error('Lock from Stress:', e); d.showToast('Could not lock: ' + e.message, 'error'); }
  };
}
