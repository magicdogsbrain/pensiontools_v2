/**
 * The next-step banner (one sentence and one button at the top of the planner), worked out from what the plan holds.
 * Moved out of index.html's updateNextStepBanner in 6.20.2, when it began to follow the life stage.
 *
 *  - A LOCKED plan: its stage's sentence (LifeStage.STAGES), or nothing once it is running (the where-am-I strip
 *    speaks). Its settings are frozen, so "open Settings" would mislead.
 *  - Otherwise the onboarding chain: the budget → the target → the Stress tester's settings → then the life stage's own
 *    sentence (a saver: the Saving tab; within five years: stress-test and lock; a retiree's draft: lock it
 *    from the Stress tester). Until 6.20.2 the last step told everyone, a saver included, to "set up the monthly
 *    Decision Tool" — and recording a Decision month locks the plan. Only a plan the app cannot place (no age today)
 *    keeps that step.
 *  - A plan made from a V7 answer (scenario.fromAnswer): the budget is a guide (our rule, 1 Oct 2026), so it is
 *    never "Start here" and never offered as the target. With no budget yet, a line beside the stage's sentence offers
 *    the walk-through as a guide, until it is put away.
 *  - (F2) The walk-through is the headline only while the plan's spending is not set (no budget line, no income typed in
 *    Settings, not made from an answer) and until it is put away for good; a saver whose spending is set gets no stage
 *    sentence, and the banner says what is next for them (ui/homeBannerUi.js).
 *
 * 7.10.0: the banner shows the plan home's first thing due first (src/ui/homeBannerUi.js, answers/plan/home.js homeOf — one
 * reading for both apps); this chain is what it says when nothing is due. A plan's start is no longer a thing to do (it is
 * changed on "About you and when", or under Timing here).
 *
 * Pure: the caller reads the plan and its stage; nextStepAction turns a step's `action` into what its button does.
 */
import { monthWordsOf } from './PlanClosed.js';

export const NEXT_STEP_WORDS = Object.freeze({
  startHere: 'Start here: walk through what retirement will actually cost — about 10 minutes, with typical UK figures when you\'re unsure.',
  startHereBtn: 'Start the budget walk-through',
  applyBudgetBtn: 'Use it as the start of my income shape',
  stressText: 'Target set. Now the big question: can your pension actually pay for it? Open the Stress Tester settings, tell it what you have, and run the simulation.',
  stressBtn: 'Open Stress Tester settings',
  decisionText: 'Your target is set and the Stress Tester is ready — when the long-term picture looks right, set up the monthly Decision Tool (it tells you what to draw, from where, each month).',
  decisionBtn: 'Open the Decision Tool',
  // A closed plan whose successor is not here (deleted since, 6.56.0): kept to read, its months the way on.
  closedAlone: 'This plan is closed: it ran to the end of {closed}. Its months stay here to read.',
  closedAloneBtn: 'See its months'
});

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const OPEN_GUIDE = "switchToTab('budget'); setTimeout(() => openBudgetWizard(), 400); return false;";
/** The guide line beside a stage's sentence, with the walk-through as a link. */
const GUIDE_LINE = 'Your budget is a guide: <a href="#" data-on-click="' + OPEN_GUIDE + '">walk through what retirement costs</a> (about 10 minutes) to see it beside the amount you chose. It changes nothing unless you choose to.';

function stageStep(stage, successorName = null) {
  const b = stage.banner;
  const words = b.text;
  // a closed plan's button opens the plan that carries it on (PlanClosed.js), by its name — only when that plan is there
  // (the page found its name): one deleted since leaves the closed plan to read, with its months the way on
  if (stage.key === 'closed') {
    if (stage.nextPlanId && successorName) return { html: esc(words.replace('carries on in a new plan', 'carries on in ‘' + successorName + '’')), btn: 'Open ‘' + successorName + '’', action: { kind: 'plan', planId: stage.nextPlanId } };
    return { html: esc(NEXT_STEP_WORDS.closedAlone.replace('{closed}', monthWordsOf(stage.closedAt))), btn: NEXT_STEP_WORDS.closedAloneBtn, action: { kind: 'tab', tab: 'decision', sub: 'history' } };
  }
  return { html: esc(words), btn: b.btn, action: { kind: 'tab', tab: b.tab, ...(b.sub ? { sub: b.sub } : {}) } };
}

/** (F2) The task key the budget walk-through is put away under, for good (answers/plan/tasks.js: the plan's dismissed tasks). */
export const WALK_THROUGH_KEY = 'guide.walkThrough';

/**
 * (F2) Whether the plan's spending is set: a budget with a line, the first step of the income shape typed in Settings, or the
 * amount chosen when the plan was made from an answer. The walk-through is never the headline then.
 */
export function spendingSetOf({ budget, stress, fromAnswer = false } = {}) {
  return !!fromAnswer || ((budget || {}).lines || []).some((l) => +l.annual > 0) || (+((stress || {}).baseSalary) || 0) > 0;
}

/**
 * @param {{ stage: object|null, budget: object, stress: object, decision: object, fromAnswer?: boolean, successorName?: string|null, walkPutAway?: boolean }} plan
 *   `stage` from LifeStage.deriveStage; the Budget, Stress and Decision settings as loaded; whether the plan was made
 *   from a V7 answer; for a closed plan, the name of the plan that carries it on (when the page has it); whether the
 *   walk-through was put away for good (WALK_THROUGH_KEY in the plan's tasks)
 * @returns {{ html: string, btn: string, action: object, walk?: true }|null}   `walk`: the step offers the walk-through, so the
 *   × puts it away for good
 *
 * (F2) The walk-through is the headline only while the plan's spending is not set and it has not been put away; a saver whose
 * spending is set gets no stage sentence (the banner says what is next for them instead: homeBannerUi.js).
 */
export function nextStepFor({ stage, budget, stress, decision, fromAnswer = false, successorName = null, walkPutAway = false }) {
  if (stage && (stage.locked || stage.key === 'closed')) return stage.banner ? stageStep(stage, successorName) : null;
  const b = budget || {}, s = stress || {}, d = decision || {};
  const budgetDone = (b.lines || []).some((l) => +l.annual > 0);
  const spendingSet = spendingSetOf({ budget: b, stress: s, fromAnswer });
  if (!fromAnswer) {
    if (!spendingSet) { if (!walkPutAway) return { html: esc(NEXT_STEP_WORDS.startHere), btn: NEXT_STEP_WORDS.startHereBtn, action: { kind: 'budget-wizard' }, walk: true }; }
    else if (budgetDone && !((s.baseSalary || 0) > 0)) {
      const m = b.derived && b.derived.allInComfortableMonthly;
      return {
        html: esc('Your budget adds up' + (m ? ' to about ' + gbp(m) + '/mo take-home' : '') + '. That is today\'s spending — use it as the first step of your income shape, then draw the later years and see if the pension can pay for them.'),
        btn: NEXT_STEP_WORDS.applyBudgetBtn, action: { kind: 'apply-budget' }
      };
    }
  }
  let step = null;
  if (!s.configured) step = { html: esc(NEXT_STEP_WORDS.stressText), btn: NEXT_STEP_WORDS.stressBtn, action: { kind: 'stress-settings' } };
  else if (stage && stage.key === 'saving' && spendingSet) step = null;   // (F2) what is next for them is said instead
  else if (stage && stage.banner) step = stageStep(stage);
  else if (!d.configured) step = { html: esc(NEXT_STEP_WORDS.decisionText), btn: NEXT_STEP_WORDS.decisionBtn, action: { kind: 'tab', tab: 'decision' } };
  // a plan made from an answer, with no budget: the walk-through offered beside the step as a guide, until it is put away (its
  // amount is set, so never as the headline on its own)
  if (fromAnswer && !budgetDone && !walkPutAway && step) step = { ...step, html: step.html + ' ' + GUIDE_LINE, walk: true };
  return step;
}

/** What a step's button does, on the page `win` (the planner's own globals: switchToTab, openBudgetWizard, …). */
export function nextStepAction(action, win) {
  const a = action || {};
  const later = (fn) => setTimeout(fn, 400);
  if (a.kind === 'budget-wizard') return () => { win.switchToTab('budget'); later(() => win.openBudgetWizard()); };
  if (a.kind === 'apply-budget') return async () => { await win.applyBudgetToPlan(); win.updateNextStepBanner(); };
  // Settings pressed only when it is not open already: a press of the open tab used to draw the stored plan over what was typed
  if (a.kind === 'stress-settings') return () => { win.switchToTab('stress'); later(() => { const b = win.document.querySelector('.sub-tab[data-stresstab="stresssettings"]'); if (b && !(b.classList && b.classList.contains('active'))) b.click(); }); win.scrollTo({ top: 0 }); };
  // a month to record: the month box set to it once the page has drawn and set its own default, and the form's listeners run
  // (as OpenPlace does) — "Record October" never opens on November
  const setMonth = () => {
    const box = win.document.getElementById && win.document.getElementById('entryMonth');
    if (!box) return;
    box.value = a.month;
    for (const t of ['input', 'change']) box.dispatchEvent(new win.Event(t, { bubbles: true }));
  };
  if (a.kind === 'tab') return () => { win.switchToTab(a.tab); if (a.sub) later(() => { win.document.querySelector('.sub-tab[data-decisiontab="' + a.sub + '"]')?.click(); if (a.month) setMonth(); }); };   // (7.13.0: the planner's own page for what the plan home names; src/ui/homeBannerUi.js plannerActionOf)
  // another plan (a closed plan's successor): the planner's own way to open a plan (src/ui/planCloseUi.js openPlanById)
  if (a.kind === 'plan') return () => win.openPlanById(a.planId);
  // a page of the new app (7.10.0: the plan home's review, "did you stop work?", an age, a partner's plan): its address there
  if (a.kind === 'v7') return () => { win.location.href = a.href; };
  return () => {};
}
