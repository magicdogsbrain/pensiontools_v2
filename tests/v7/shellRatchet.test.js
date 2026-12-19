/**
 * The old shell only shrinks (research/v7/architecture.md, section 1 "Old shell"): index.html's inline script is
 * frozen to fixes from V7 step 3 on. New behaviour goes into V7 (src/v7/), not into this script.
 *
 * When a fix makes the script SHORTER, lower MAX_LINES to the new count in the same change.
 * If a fix truly must add lines, raise MAX_LINES in that change and say why in the commit — that is a decision,
 * and this test exists so that it is one.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// 10,585 counted at v6.15.0, 30 Sep 2026. "Save this as a plan" (research/v7/save-as-plan.md, Contract C.2 and open
// question 15) added its import, the start-up call, the call after sign-in and the call on sign-out; its steps live in
// src/ui/components/NewPlanFromSeed.js and src/services/PlanSeed.js. Its review (1 Oct 2026) moved the Stress tester's
// "starting balances" and pots-at-retirement words and the Budget page's target words out to modules
// (src/ui/startingPotsWords.js, PlanSeed.budgetSummaryWords), so the script ends 2 lines SHORTER than it started: 10,583.
// 6.20.2's safety fixes (research/v7/square-one-audit.md §5 item 1) put their logic in modules — the lock guard in the
// repositories, the next-step banner (src/services/NextStep.js), the phone's More sheet (src/ui/mobileMenu.js), the
// Budget's income-shape arithmetic (src/services/BudgetToPlan.js) — and the script ends 52 lines shorter: 10,531.
// 6.22.0 (how the ISA grows, a saver's lock that reads true, one bar for "on course") put its logic in modules — the
// setting's words and state (src/ui/isaGrowthSetting.js), the saver's reading (src/services/SaverReading.js) and path
// (src/services/SavingPath.js, loaded by src/ui/savingPathForLock.js), the Saving tab's table and "Am I on
// course?" (src/ui/accumulationProjection.js), the bar and its words (src/services/OnCourse.js) — and the script ends
// 30 lines shorter: 10,501.
// 6.23 (the monthly entry asks what a platform shows; every pasted line counts) moved the entry card's helpers — the
// per-fund popup, the plausibility guard, the taxable account's cost pre-fill, the view switch — to src/ui/monthlyEntry.js
// and the paste preview to src/ui/components/HoldingsPasteView.js, and the script ends 84 lines shorter: 10,417.

// 6.23.0 (usability audit decisions 6–9: the budget's one button into the plan, visitors, and five retirements) put its
// logic in modules — the budget's figure, question and Undo (src/services/BudgetToPlan.js, src/ui/undoToast.js), the
// guest's three plans and the read-only example (src/services/GuestPlans.js), the guest's words (GuestMeter.js) — and
// deleted the welcome tour, the Edit Tools modal and its per-tool wizard, the tab-visibility code, the "Copy from
// Stress / Decision" buttons and the headroom box: the script ends 315 lines shorter: 10,186.
// Merged 6.23.0 (batches A, B and C): the limit is set to the merged script length below.
// 6.24.0 (one "will it last" answer per plan; usability audit decision 2) retired the Monte Carlo tab's own run, the
// Historical tab's own run, the looped Scenarios, the allocation optimiser and the ranking's level-footing toggle, and put
// the one answer's words and screens in modules (src/services/OneAnswer.js, src/services/NamedStarts.js,
// src/ui/oneAnswerView.js): the script ends 786 lines shorter: 9,313.
// 6.25.0 (who draws what; usability audit decision 5) put the Household tab's results in modules — the rule
// (src/services/HouseholdDraw.js), the writes (src/services/HouseholdSplitApply.js), the HTML (src/ui/householdView.js),
// the one household budget (src/storage/ScenarioRepository.js) — and the script ends 21 lines shorter: 9,292.
// The household sweep (Oct 2026: the survivor and care checks through each plan's own test) put their words in
// src/ui/householdView.js (survivorResultHtml, careResultHtml) and the script ends 15 lines shorter: 9,277.
// Road step 11b (6.45.0) lifted the Budget page's handlers (BudgetModel.js), "Turn a lump sum into income"
// (IncomeSchedule.lumpIntoSteps) and the named stresses' start years (NamedStarts.SCENARIO_START): 92 lines shorter: 9,185.
// Without an account, straight in (reported 2 Nov 2026): the planner's start-up gains ONE call after the landing
// page is drawn (straightIn, its decision and steps in src/ui/components/OpenPlace.js) — the planner's own start-up, which
// cannot live in V7: 9,186.
// Month by month (decided 3 Nov 2026: why Save is off, a failed Calculate kept on the page, the missed months filled in) put
// its rules and words in src/services/MonthFill.js and the form's side — the line, the alert, the offer, the Save flow with
// the batch as before — in src/ui/monthFillEntry.js; the shell keeps one call for each, and ends 9 lines shorter: 9,177.
// Fill in from a month you choose (Nov 2026) put the Calculate's refusal of a month already recorded or before its tax
// year's set-up (MonthFill.refusedMonthWords) and the History view's choice of which records a delete takes
// (MonthFill.recordsToDelete) in a module: 10 lines shorter: 9,167.
// Say when you stopped work (6.51.0) put the Timing block's month box, the words of a record before the plan's income
// starts, plan vs actual's lived years and the ladder's month (src/ui/planStartUi.js; LadderPosition.ladderMonthAdvice) in
// modules, the shell keeping one call for each: 7 lines shorter: 9,160.
// Move a locked plan's start (6.53.0) put its line and action in src/ui/lockedStartUi.js and plan vs actual's row for a
// plan year in planStartUi.yearRowHtml, each import and statement on its own line: 17 lines shorter: 9,143.
// Move to a new plan (6.56.0) put its line, its question and a closed plan's lock banner in src/ui/planCloseUi.js (installed
// and drawn with the locked start's, src/ui/lockedStartUi.js), the shell changing existing lines only: 1 line shorter: 9,142.
// Its review (a closed plan read, not changed, in every tool) moved the Decision tool's lock banner and the empty plan
// document's words into src/ui/planCloseUi.js, the shell calling each from its existing line: 3 lines shorter: 9,139.
// Back to work (research/plan-start.md §2 J) read the Accumulation page's limit on what goes in through one call
// (services/FlexibleAccess.js mpaaOf, the person's carried fact beside the plan's own records): 3 lines shorter: 9,136.
// One plan per press of the setup wizard (src/ui/components/SetupWizard.js once): a plan not made now rejects, so the try
// that swallowed it went: 3 lines shorter: 9,133.
// Month by month in the new app (7.2.0): the Decision tool's engine inputs (services/MonthDecision.js engineSetup, engineDeps)
// and where a month is paid from (services/DecisionOverlay.js strategyOverlayOf) lifted out for both apps to call: 58 lines
// shorter: 9,075.
// The chance the money lasts as long as you do (7.8.0): the verdict block every strategy card opens with moved to
// src/ui/oneAnswerView.js (verdictBlockView, with the block before 7.8.0 kept there byte for byte for old documents), the
// shell keeping a one-line pass-through; its level control, tone and Assumptions row read from the module: 16 lines
// shorter: 9,059.
// The classic banner reads the plan home (7.10.0): the rest of updateNextStepBanner and the banner's ✕ moved to
// src/ui/homeBannerUi.js, the shell keeping the newer-plan banner and the stage inline, first: 16 lines shorter: 9,043.
// One home in both views (7.11.0): the banner's three steps moved to src/ui/homeBannerUi.js updateHomeBanner, and the
// opening tab reads the plan's phase there (openingTabOf); the plan menu redraws the banner from its existing line: 7 lines
// shorter: 9,036.
// One saver, one set of facts (7.12.0): the Saving tab opens from the saver's facts (accumulationProjection.js
// accumulationBoxes) and saves through one repository call that also records a new pot today: 10 lines shorter: 9,026.
// The pots when you stop worked out from the saver's facts (7.12.0): the Timing block calls PotsAtStop.timingPotsAtStop
// in place of the fixed-rate projection, and no longer reads the Accumulation settings itself: 1 line shorter: 9,025.
// The lock asks one question first (7.12.0): the Stress settings' lock button moved to src/ui/lockFromStressUi.js, the shell
// installing it in one line: 11 lines shorter.
// A plan not locked yet reads its own figures in the Decision tool (7.12.0): the set-up banners and isToolConfigured went,
// with the other 7.12.0 lanes' shrinks joined: 8,986.
// The living record (7.12.0): the ISA box is pre-filled by src/ui/monthlyEntry.js, so the two lines that blanked it went
// (the "set up first" banner itself went with the line above).
// Couples, one answer on both views (7.12.0): the Household tab's picker and its save moved to src/ui/householdTabUi.js
// (installHouseholdTab), reading the link either way; a plan switch reads the tab again from the menu's existing line.
// The four 7.12.0 lanes joined: 8,965.
// "Am I on course?" is the simple view's answer block (7.12.0, src/ui/saverAnswerUi.js): the full view's own fixed-rate check
// went, the button calling the module in one line: 8,950.
// Decision → Settings has no Save (7.12.0): an unlocked plan's settings follow Stress tester → Settings and a locked plan's
// are frozen, so the button and its handler went: 8,862.
// The ladder box reads one need (7.12.0, LadderPosition.ladderCheckWords): its "parked" alert went, and the check is one line: 8,848.
// The Stress tester's sub-tabs moved to src/ui/stressSubTabs.js (7.12.0, the race hunt): Settings pressed while open is not
// drawn again: 8,827.
// Settings and the Saving tab save as they change (7.12.0, src/ui/settingsAutosave.js), and Settings' order moved to
// src/ui/settingsLayout.js: 8,820.
// No default figure as the person's (7.12.0): the Saving tab's reader moved to src/ui/settingsAutosave.js, Try a
// strategy's refill to src/ui/tryBoxes.js: 8,810.
// The household check reads one rule for "can be tested" (7.12.0, PlanFigures.testReadyOf), naming what is missing: 8,807.
// One reading, one repaint (step S, lead4.md R2): the plan's state in src/ui/planState.js, the repaint after any change of
// plan in src/ui/repaintPlan.js, what a Save writes in src/ui/settingsChanged.js: 8,788.
// One app (7.13.0): the simple-view links and notes gone, the stress result's order in src/ui/stressResultView.js, From here
// in src/ui/fromHereUi.js: 8,717.
// No gilt list, no prices and no fund lists (7.15.0): the ladder from one yield, the Transition tab by class in
// src/ui/movingByClassView.js, the fund-list and example-portfolio code gone: 8,546. Its fix round adds the money-for-rungs,
// rung-for-every-year and clear handlers and the two figures' call (their working is in src/services/MovingInputs.js): 8,556.
// One answer from today's figures (7.29.0): the test today's helpers in src/ui/testTodayPage.js: 8,554.
// (7.45.0) The year figures kept at a lock read the count's: the unused import of the old year-by-year projection gone: 8,553.
// The unused import of the glide-path projection gone (nothing called it): 8,552.
const MAX_LINES = 8552;

describe('index.html\'s inline script may only get shorter', () => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\bsrc=/.test(m[1]));

  it('there is still exactly one inline script', () => {
    expect(scripts.length).toBe(1);
  });
  it(`it has at most ${MAX_LINES} lines`, () => {
    const lines = scripts[0][2].split('\n').length;
    expect(lines).toBeLessThanOrEqual(MAX_LINES);
  });
});
