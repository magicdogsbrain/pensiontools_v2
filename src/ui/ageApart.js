/**
 * (F1b) The one line Settings says when the age given in the plan and the age given on the Budget page do not fit each other
 * (PlanTiming.ageSourceOf `apart`): both ages, each with its day, and which one the plan uses (the later). '' when they fit,
 * or when either has no day. Pure: the saved plan and the day come in.
 */
import { ageSourceOf } from '../services/PlanTiming.js';
import { budgetAgesKnown } from '../services/BudgetModel.js';
import { dayText } from '../reading/format.js';

export function ageApartWords(scenario, { now = new Date() } = {}) {
  const s = scenario && scenario.stressTool && scenario.stressTool.settings;
  const b = scenario && scenario.budgetTool && scenario.budgetTool.settings;
  if (!s || !b || !budgetAgesKnown(b)) return '';
  const A = ageSourceOf(s, b, now);
  if (!A.apart) return '';
  const { plan, budget } = A.apart;
  const used = A.from === 'budget' ? budget : plan;
  return 'Two ages are given that do not fit each other: ' + plan.age + ' here (given on ' + dayText(plan.asOf) + ') and '
    + budget.age + ' on the Budget page (given on ' + dayText(budget.asOf) + '). The plan uses ' + used.age
    + ', the one given later. You can change either so they agree.';
}
