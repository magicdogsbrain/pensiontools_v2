/**
 * Robin, made up for the age the test counts from (7.44.0). Every figure is invented.
 *
 * Robin is 60 (as of 10 September 2026), has stopped work and draws on Pots & Valves from 2026/27: £330,000 in a pension, £42,000
 * in an ISA, £22,400 a year before tax, flat to 96. The plan was saved with a State Pension date of 10 September 2033 (a birthday
 * in September: 60 on 5 April 2027, the age saved for the plan's first year). Robin then put the State Pension date right, to
 * 10 January 2034 (a birthday in January), without saving Settings again: on 5 April 2027 Robin is 61, while the saved copy of
 * the first year's age still says 60.
 *
 *   robinDraft({ spStartDate })   the plan as saved (`spStartDate` the date as it now stands; the age saved is the September one)
 *   robinPlan(o)                  the draft brought up to date on ROBIN_OPEN
 *   ROBIN_OPEN                    11 December 2026
 */
import { alexStopDraft } from './alexFromStop.js';
import { asRead } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const ROBIN_OPEN = new Date(2026, 11, 11, 12, 0, 0);
export const ROBIN_SAVED_SP = '10 September 2033';
export const ROBIN_SP = '10 January 2034';

export function robinDraft({ spStartDate = ROBIN_SP } = {}) {
  const p = alexStopDraft({ isa: 42000 });
  p.id = 'RobinAge'; p.name = 'Robin';
  p.planDetails = { ...p.planDetails, name: 'Robin’s plan', description: 'Drawing from 60' };
  const steps = [{ fromAge: 60, amount: 22400 }];
  const s = p.stressTool.settings;
  Object.assign(s, { currentAge: 60, currentAgeAsOf: '2026-09-10', shapeAgeNow: 60, duration: 36, incomeSteps: steps, spStartDate });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 60, duration: 36, baseSalary: 22400 });
  return p;
}

export const robinPlan = (o = {}) => asRead(robinDraft(o), ROBIN_OPEN);
