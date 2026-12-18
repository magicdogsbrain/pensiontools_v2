/**
 * Pat, made up from scratch (as e2e/planner-one-answer.spec.js builds her): stopped work at 64 in March 2000 and drew from 2000/01
 * (26 years: her last tax year 2025/26). Her age (90 on 1 April 2026) and State Pension date (a birthday in May) make her 65 in
 * 2000/01, while the stored copy says 64: 7.44.0 counts the age worked out from them, so the age the plan runs to is one on. `years` other than 26 moves the age the plan runs to; `currentAgeAsOf` the day
 * her age (90) was given. Every figure is invented.
 *   patEndedPlan({ years, currentAgeAsOf, way }) → the plan
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function patEndedPlan({ years = 26, currentAgeAsOf = '2026-04-01', way = 'pots-and-valves' } = {}) {
  const p = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', '13-stopped-drawing-since.json'), 'utf8'));
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const s = {
    ...p.stressTool.settings, currentAge: 90, currentAgeAsOf, shapeAgeNow: 64, retired: true, retireAge: null, firstTaxYear: 2000, stoppedWork: '2000-03',
    duration: years, equityMin: 200000, bondMin: 150000, cashTarget: 50000, diversifierStart: 0, isaBalance: 0, taxableStart: 0, accessMethod: 'drawdown',
    spStartDate: '10 May 2003', spWeeklyAmount: 230, statePension: 0, dbAmount: 0, windfalls: [], extraIncomes: [], extraWithdrawals: [],
    strategyId: way, strategyParams: {}, baseSalary: 20000, incomeShape: 'phases', incomeSteps: [{ fromAge: 64, amount: 20000 }], targetSchedule: Array(years).fill(20000)
  };
  delete s.legacyFirstTaxYear;
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2000, accessMethod: 'drawdown' };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = []; p.decisionTool.taxYears = {};
  return { ...p, id: 'PatEndedPlan', name: 'Pat', isActive: true, planDetails: { ...(p.planDetails || {}), name: 'Pat’s plan' } };
}
