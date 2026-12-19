/**
 * Sam, made up for the one birthday (the birthday a plan's ages are counted from, when the State Pension date is not on it).
 * Every figure is invented.
 *
 * Sam was born on 15 January 1961, in a year the State Pension timetable moves the age by months: born between 6 January and
 * 5 February 1961, the State Pension age is 66 and 10 months, so Sam's State Pension date is 15 November 2027 (66 years on, 15
 * January 2027, then 10 months on). A plan stores no date of birth: Sam's plan holds an age, 65, the day it was given, 1
 * December 2026, and the State Pension date from the forecast, 15 November 2027.
 *
 * Hand-worked: the only birth date the timetable turns into 15 November 2027 is 15 January 1961 (15 November 2027 less 66 years
 * and 10 months; less 66 years is 15 November 1961, whose age by the timetable is 67; less 67 years is 15 November 1960, 66 and
 * 8 months, which gives 15 July 2027). On 1 December 2026 someone born on 15 January 1961 is 65: it agrees with the age given.
 * So Sam is 66 on 5 April 2027 (the age reached in 2026/27, the plan's first tax year), 67 in 2027/28, and 66 and 10 months on
 * the State Pension date. Read the old way, the State Pension date's own day and month were taken as the birthday (15 November):
 * 65 in 2026/27, and the age on the State Pension date counted from 1 December (the day the age was given) was 65 and 11 months.
 *
 * Sam has stopped work and draws on Pots & Valves from 2026/27: £280,000 in a pension (£190,000 in shares, £60,000 in bonds,
 * £30,000 in cash), £36,000 in an ISA, £19,800 a year before tax, flat for 30 years. The State Pension is £225 a week. The plan
 * was saved the old way: the age saved for its first year is 65.
 *
 *   samBornDraft()     the plan as saved
 *   samBornPlan()      the draft brought up to date on SAM_BORN_OPEN
 *   SAM_BORN_OPEN       11 December 2026
 */
import { joDraft, asRead } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const SAM_BORN_OPEN = new Date(2026, 11, 11, 12, 0, 0);
export const SAM_SP = '15 November 2027';

export function samBornDraft() {
  const p = joDraft({ pension: { equity: 190000, bond: 60000, cash: 30000 }, isa: 36000 });
  p.id = 'SamBirthday'; p.name = 'Sam';
  p.planDetails = { ...p.planDetails, name: 'Sam’s plan', description: 'Drawing from 65' };
  const steps = [{ fromAge: 65, amount: 19800 }];
  const s = p.stressTool.settings;
  Object.assign(s, {
    currentAge: 65, currentAgeAsOf: '2026-12-01', shapeAgeNow: 65, retired: true, firstTaxYear: 2026, duration: 30,
    baseSalary: 19800, incomeShape: 'phases', incomeSteps: steps,
    spStartDate: SAM_SP, spWeeklyAmount: 225, dbAmount: 0, windfalls: [], strategyId: 'pots-and-valves', strategyParams: {}
  });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 65, duration: 30, baseSalary: 19800 });
  p.decisionTool.taxYears = {};
  return p;
}

export const samBornPlan = () => asRead(samBornDraft(), SAM_BORN_OPEN);
