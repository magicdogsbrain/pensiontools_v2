/**
 * Every reading of one plan, step by step, from the plan modules under src/answers/plan (the readings the planner's pages,
 * its review and its quick questions are drawn from), with nothing typed and no run held in memory. Not a test file. The
 * upgrade tests use it to say that bringing a plan up to date moves no figure and no word anywhere a plan is read.
 *
 *   planReadingsOf(list, id, step, { today, source })   step: null (the plan's home), or one of STEPS
 */
import { planRows, planPage } from '../../src/answers/plan/read.js';
import { homeOf } from '../../src/answers/plan/home.js';
import { aboutOf } from '../../src/answers/plan/about.js';
import { incomeOf } from '../../src/answers/plan/income.js';
import { spendOf } from '../../src/answers/plan/spend.js';
import { potsOf } from '../../src/answers/plan/pots.js';
import { lastsOf } from '../../src/answers/plan/lasts.js';
import { wayOf } from '../../src/answers/plan/way.js';
import { householdOf } from '../../src/answers/plan/household.js';
import { holdOf } from '../../src/answers/plan/hold.js';
import { moveOf } from '../../src/answers/plan/move.js';
import { budgetOf } from '../../src/answers/plan/budget.js';
import { savingOf, saverVerdictOf } from '../../src/answers/plan/saving.js';
import { checkInOf } from '../../src/answers/plan/checkIn.js';
import { reviewOf } from '../../src/answers/plan/review.js';
import { monthOf } from '../../src/answers/plan/month.js';

export const STEPS = [null, 'review', 'saving', 'move', 'household', 'month', 'lasts', 'pots', 'about', 'income', 'spend', 'checkin', 'hold', 'budget', 'way'];

export function planReadingsOf(list, id, step, { today, source = 'account' }) {
  const o = { today, typed: {}, source };
  const rows = planRows(list, { today, source }).groups;
  const page = planPage(list, id, step || undefined, { today, source });
  const out = { rows, page };
  if (!page.found) return out;
  if (!step) out.home = homeOf(list, id, { today, source, page });
  if (!step || step === 'lasts') out.saver = saverVerdictOf(list, id, { today });
  if (step === 'way') out.way = wayOf(list, id, { today });
  if (step === 'household') out.household = householdOf(list, id, { ...o, H: null });
  if (step === 'hold') out.hold = holdOf(list, id, o);
  if (step === 'budget') out.budget = budgetOf(list, id, o);
  if (step === 'move') out.move = moveOf(list, id, { today, index: null, M: null, source, page });
  if (step === 'saving') out.saving = savingOf(list, id, o);
  if (step === 'review') out.review = reviewOf(list, id, { ...o, page, held: null });
  if (step === 'checkin' || (step === 'review' && out.review.phase === 'saving')) out.checkin = checkInOf(list, id, o);
  if (step === 'month') out.month = monthOf(list, id, o);
  const read = { about: aboutOf, income: incomeOf, spend: spendOf, pots: potsOf, lasts: lastsOf }[step];
  if (read) out[step] = read(list, id, { today, typed: {} });
  return out;
}
