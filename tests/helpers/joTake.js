/**
 * Jo, made up from scratch for the form and what you take. Every figure is invented.
 *
 * Jo is 63, stopped work in March 2026 and draws on the full gilt ladder. Her plan's income step is £24,000 a year for all her
 * income together; a final-salary pension of £3,000 a year is being paid, so the plan sets out £21,000 a year from her
 * pension (£1,750 a month) until her State Pension starts in 2029. She locked the plan on 14 September 2026, recorded October
 * from the platform view by kind, and on 11 December 2026 says she takes £1,900 a month from her pension, the same in pounds,
 * until the end of 2029/30.
 *
 *   joTakePlan({ kept })   the plan (kept: with what she takes kept; default true), built through the app's own lock and month code
 *   JO_TAKE_NOW            the day the pages are read (11 December 2026)
 */
import { joDraft, at, asRead, lockOn, recordMonth, JO_LOCK, JO_LOCK_DAY } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const JO_TAKE_NOW = new Date(2026, 11, 11, 12, 0, 0);
export const JO_TAKE_TODAY = '2026-12-11';
export const JO_TAKE = Object.freeze({ monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-11', writtenAt: '2026-12-11T12:00:00.000Z' });
const POTS = { equity: 120000, bond: 380000, cash: 50000 };

export function joTakePlan({ kept = true, way = 'full-il-gilt' } = {}) {
  const d = joDraft({ pension: POTS, isa: 9000 });
  d.id = 'JoTakeForm'; d.planDetails = { ...d.planDetails, name: 'Jo’s plan' };
  const s = d.stressTool.settings;
  const steps = [{ fromAge: 63, amount: 24000 }];
  Object.assign(s, { baseSalary: 24000, incomeSteps: steps, dbAmount: 3000, dbStartYear: 0, windfalls: [], strategyId: way });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 63, duration: 29, baseSalary: 24000 });
  let p = lockOn(asRead(d, JO_LOCK), JO_LOCK, JO_LOCK_DAY);
  p = recordMonth(p, { total: 550000 - 2900, cash: 50000 - 1900, isa: 9040 }, { now: new Date(2026, 9, 29, 12, 0, 0), month: '2026-10' });
  return kept ? { ...p, takingNow: { ...JO_TAKE } } : p;
}

export { at };
