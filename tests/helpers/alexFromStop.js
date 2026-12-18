/**
 * Alex from the stop, made up for the count of the years before a pension opens (7.39.0). Every figure is invented.
 *
 * Alex stopped work at 52 and draws on Pots & Valves: £330,000 in a pension (£230,000 in shares, £70,000 in bonds, £30,000 in
 * cash), £42,000 in an ISA, and an income of £22,400 a year before tax (£1,703 a month after tax on the 2026/27 bands), flat
 * to 96. The State Pension, £230 a week, starts at 67. The pension cannot be touched before 57: Alex is 57 on 10 September 2031
 * (the day of the State Pension date), so the plan first takes from it in September 2031, the month the birthday of Alex at
 * 57 falls in (7.39.0; until then the first tax year that started with Alex 57, 2032/33). Until then the ISA pays, and it pays only the
 * first of those years and part of the next: the rest is not paid.
 *
 *   alexStopDraft({ isa, way })   the plan before any lock (a saved plan's shape: fixture 13's, as Jo's); `isa` the ISA (the
 *                                 default £42,000; £400,000 pays every closed year), `way` the way of drawing
 *   alexStopPlan(o)               the draft, brought up to date on ALEX_STOP_OPEN
 *   alexStopLocked(o)             the same plan locked from the Stress settings on ALEX_STOP_LOCK (answers/plan/lock.js)
 */
import { joDraft, asRead, lockOn } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const ALEX_STOP_OPEN = new Date(2026, 11, 11, 12, 0, 0);
export const ALEX_STOP_TODAY = '2026-12-11';
export const ALEX_STOP_LOCK = new Date(2026, 8, 14, 12, 0, 0);
export const ALEX_STOP_LOCK_DAY = '2026-09-14';
export const ALEX_STOP = Object.freeze({ pension: Object.freeze({ equity: 230000, bond: 70000, cash: 30000 }), isa: 42000, income: 22400 });

export function alexStopDraft({ isa = ALEX_STOP.isa, way = 'pots-and-valves' } = {}) {
  const P = ALEX_STOP.pension;
  const p = joDraft({ pension: { equity: P.equity, bond: P.bond, cash: P.cash }, isa });
  p.id = 'AlexFromStop'; p.name = 'Alex';
  p.planDetails = { ...p.planDetails, name: 'Alex’s plan', description: 'Stopped work at 52' };
  const steps = [{ fromAge: 52, amount: ALEX_STOP.income }];
  const s = p.stressTool.settings;
  Object.assign(s, {
    currentAge: 52, currentAgeAsOf: '2026-09-10', shapeAgeNow: 52, retired: true, firstTaxYear: 2026, duration: 44,
    baseSalary: ALEX_STOP.income, incomeShape: 'phases', incomeSteps: steps,
    spStartDate: '10 September 2041', spWeeklyAmount: 230, dbAmount: 0, windfalls: [],
    strategyId: way, strategyParams: way === 'buckets-in-order' ? { bucketBand: 10 } : {}
  });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 52, duration: 44, baseSalary: ALEX_STOP.income });
  p.decisionTool.taxYears = {};
  return p;
}

export const alexStopPlan = (o = {}) => asRead(alexStopDraft(o), ALEX_STOP_OPEN);
export const alexStopLocked = (o = {}) => lockOn(asRead(alexStopDraft(o), ALEX_STOP_LOCK), ALEX_STOP_LOCK, ALEX_STOP_LOCK_DAY);
