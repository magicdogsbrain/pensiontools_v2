/**
 * Jo on a gilt ladder, made up for the tax year a pension opens part-way. Every figure is invented.
 *
 * Jo was born on 20 October 1972: 54 on 20 October 2026 (the day the age was given), with a State Pension date of 20 October
 * 2039 (67). Jo is 55 on 20 October 2027, before 6 April 2028, so the pension can first be touched at 55: from 20 October 2027,
 * the month it first pays in being October 2027 (7.39.0). Jo has stopped work and draws on the gilt ladder from 2026/27: £300,000 in a pension (£40,000
 * in shares, £230,000 in bonds, £30,000 in cash) and £60,000 in an ISA, which pays the months before the pension opens; an income
 * of £24,000 a year before tax, flat for 35 years, nothing else coming in until the State Pension (£220 a week).
 *
 * The tax year 2027/28 is the one the pension opens in: its first six months (April to September 2027) are paid from the ISA,
 * its last six (October 2027 to March 2028) from the pension. Hand-worked, in the plan's own prices: the year's £24,000 is
 * £12,000 for each half, so the pension pays £12,000 that year, £2,000 a month for its six months.
 *
 *   joLadderDraft()      the plan before any lock
 *   joLadderPlan(now)    the draft brought up to date on `now`
 *   JO_LADDER_BEFORE     15 June 2027 (the pension not yet open this tax year)
 *   JO_LADDER_AFTER      15 November 2027 (open since October)
 */
import { joDraft, asRead } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const JO_LADDER_BEFORE = new Date(2027, 5, 15, 12, 0, 0);
export const JO_LADDER_AFTER = new Date(2027, 10, 15, 12, 0, 0);

export function joLadderDraft() {
  const p = joDraft({ pension: { equity: 40000, bond: 230000, cash: 30000 }, isa: 60000 });
  p.id = 'JoLadderOpens'; p.name = 'Jo';
  p.planDetails = { ...p.planDetails, name: 'Jo’s ladder', description: 'Drawing from 54' };
  const steps = [{ fromAge: 54, amount: 24000 }];
  const s = p.stressTool.settings;
  Object.assign(s, {
    currentAge: 54, currentAgeAsOf: '2026-10-20', shapeAgeNow: 54, retired: true, firstTaxYear: 2026, duration: 35,
    baseSalary: 24000, incomeShape: 'phases', incomeSteps: steps,
    spStartDate: '20 October 2039', spWeeklyAmount: 220, dbAmount: 0, windfalls: [], strategyId: 'full-il-gilt', strategyParams: {}
  });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 54, duration: 35, baseSalary: 24000 });
  p.decisionTool.taxYears = {};
  return p;
}

export const joLadderPlan = (now) => asRead(joLadderDraft(), now);
