/**
 * (7.36.0) A final-salary pension or other income starts once (walk D5, D6, D15, D16). Made-up people only.
 *
 *  - Work stops later in the tax year the plan starts in: nothing the plan's first year pays is paid yet, so a final-salary
 *    pension from the stop is never "being paid now" (the strategies' lines) nor "has been paid since" (the Review's life line).
 *  - The year's set-up counts other income in that tax year's money, raised by the chain the income step is raised by, so the
 *    set-up and the plan's month say one figure for it; a final-salary pension that does not rise stays at its figure.
 *  - "Other income" beside the plan's month counts the State Pension too; the set-up's own figure leaves it out and says so.
 */
import { describe, it, expect } from 'vitest';
import { getStressSettings, createSimulationConfigFromSettings } from '../../src/storage/StressRepository.js';
import { planFromSettings } from '../../src/strategies/stressTest.js';
import { incomeAnywayWords } from '../../src/strategies/incomeAnyway.js';
import { deriveTiming } from '../../src/services/PlanTiming.js';
import { lifeTimelineOf } from '../../src/services/LifeTimeline.js';
import { otherIncomeFromStress } from '../../src/services/TaxYearSetUp.js';
import { setUpAgainstPlanWords } from '../../src/services/LadderPosition.js';

// Sam, made up: 57 on 20 February 2027, born 14 March 1969; stops work at 58, in March 2027; a final-salary pension of
// £9,000 a year from the stop
const NOW = new Date(2027, 1, 20, 12, 0, 0);
const sam = (() => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, currentAge: 57, currentAgeAsOf: '2027-02-20', spStartDate: '14 March 2036', spWeeklyAmount: 230,
    retired: false, retireAge: 58, duration: 37, baseSalary: 26000, equityMin: 200000, bondMin: 80000, cashTarget: 20000, dbAmount: 9000, dbStartYear: 0, dbStartAge: 58 };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
})();

describe('a final-salary pension from a stop later this tax year', () => {
  it('the timing: the plan starts this tax year and work stops next month', () => {
    const t = deriveTiming(sam, NOW);
    expect(t.mode).toBe('future');
    expect(t.yearsToStart).toBe(0);
    expect(t.monthsToStop).toBeGreaterThan(0);
  });
  it('the strategies\' line says the age it starts at, never "being paid now"', () => {
    const p = planFromSettings(sam, createSimulationConfigFromSettings({}, sam, NOW), { now: NOW, startAge: +sam.shapeAgeNow });
    expect(p.firstPaymentAhead).toBe(true);
    const w = incomeAnywayWords(p);
    expect(w).toMatch(/final-salary pension £9,000 a year \(from age 58\)/);
    expect(w).not.toMatch(/being paid now/);
    // the day after the stop, it is being paid
    const later = new Date(2027, 2, 20, 12);
    const q = planFromSettings(sam, createSimulationConfigFromSettings({}, sam, later), { now: later, startAge: +sam.shapeAgeNow });
    expect(q.firstPaymentAhead).toBeUndefined();
  });
  it('the life line says it starts when work stops, never "has been paid since"', () => {
    const L = lifeTimelineOf({ stressTool: { settings: sam }, decisionTool: { settings: {} } }, { now: NOW, settings: sam });
    expect(L.ok !== false).toBe(true);
    const db = (L.marks || []).find((m) => m.kind === 'finalSalary');
    expect(db).toBeTruthy();
    expect(db.words).toMatch(/^Your final-salary pension starts /);
    expect(db.words).not.toMatch(/has been paid since/);
  });
});

describe('other income in the set-up, in the tax year\'s money', () => {
  it('raised by the chain the step is raised by; a level final-salary pension is not', () => {
    const ss = { other: 1200, dbAmount: 9000, dbStartYear: 0, extraIncomes: [{ annual: 600, startYear: 0 }] };
    expect(otherIncomeFromStress(ss, '28/29', 2026)).toBe(10800);
    expect(otherIncomeFromStress(ss, '28/29', 2026, 1.0816)).toBe(Math.round(10800 * 1.0816));
    expect(otherIncomeFromStress({ ...ss, dbIndexation: 'level' }, '28/29', 2026, 1.0816)).toBe(Math.round(1800 * 1.0816 + 9000));
  });
  it('the set-up\'s own other income is named as leaving the State Pension out', () => {
    const lp = { phase: 'running', monthly: 1500, monthlyNow: 1500 };
    const cfg = { yearSetupComplete: true, expectedMonthly: { sipp: { gross: 1300 }, other: { gross: 780 } } };
    expect(setUpAgainstPlanWords(lp, cfg)).toMatch(/\(and £780 a month of other income besides the State Pension\)/);
  });
});
