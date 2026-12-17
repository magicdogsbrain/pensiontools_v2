/**
 * A State Pension already being paid counts in the household's years (walks3 W8-H4). Fictional: Kim, 66, retired, has
 * been paid the full State Pension since March 2026 (£230.25 a week) and a £6,000 final-salary pension, and wants £28,000
 * a year; Sam, 60, still works until 62. Worked by hand for this year (row 0):
 *   Kim's State Pension     230.25 × 52 = £11,973 (it showed £0)
 *   from the pots           28,000 − 11,973 − 6,000 = £10,027 (it showed £22,000)
 * (7.21.0) This year is Kim's plan's first, which Kim's own page counts from November: 5 months. Row 0 is those months —
 * State Pension 11,973 × 5/12 = £4,988.75; from the pots (28,000 − 6,000) × 5/12 − 4,988.75 = £4,178.25 (the need in whole pounds, £11,667) — and row 1 the
 * whole year above.
 */
import { describe, it, expect } from 'vitest';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';

const NOW = new Date(2026, 10, 18, 12);
const kim = { retired: true, currentAge: 66, shapeAgeNow: 67, spStartDate: '2026-03-06', spWeeklyAmount: 230.25, baseSalary: 28000, duration: 25, dbAmount: 6000, dbStartYear: 0, other: 0 };
const sam = { retired: false, currentAge: 60, shapeAgeNow: 62, spStartDate: '2033-05-06', spWeeklyAmount: 230.25, baseSalary: 20000, duration: 30, other: 0 };

describe('the household years count a State Pension already paid', () => {
  it('Kim\'s, this year for its 5 months: £4,988.75, and the pots pay £4,178.25; next year £11,973 and £10,027', () => {
    const rows = householdIncomeTimeline(kim, sam, 5, NOW);
    expect(rows[0].monthsA).toBe(5);
    expect(rows[0].spA).toBeCloseTo(4988.75, 6);
    expect(rows[0].drawNeed).toBeCloseTo(4178.25, 6);
    expect(rows[0].workingB).toBe(true);
    expect(rows[1].spA).toBeCloseTo(11973, 6);
    expect(rows[1].drawNeed).toBeCloseTo(10027, 6);
  });
  it('the same when Kim is the partner', () => {
    const rows = householdIncomeTimeline(sam, kim, 5, NOW);
    expect(rows[0].spB).toBeCloseTo(4988.75, 6);
    expect(rows[0].drawNeed).toBeCloseTo(4178.25, 6);
    expect(rows[1].spB).toBeCloseTo(11973, 6);
  });
  it('a State Pension still to come waits for its year', () => {
    const rows = householdIncomeTimeline(kim, sam, 10, NOW);
    expect(rows[0].spB).toBe(0);
    expect(rows.find((r) => r.spB > 0).calendarYear).toBeGreaterThanOrEqual(2033);
  });
});

import { personProfile } from '../src/services/HouseholdDraw.js';
describe('the household split\'s years read the same', () => {
  it('Kim\'s row this year carries her State Pension', () => {
    const r0 = personProfile(kim, { now: NOW, years: 3 }).rows[0];
    expect(r0.sp).toBeCloseTo(11973, 6);
    expect(r0.fixed).toBeCloseTo(11973 + 6000, 6);
  });
});

/**
 * A row that counts the State Pension as paid also says it is not years away (the checker's case). Fictional: Pat, retired,
 * whose plan's year 0 is 2024/25 and runs as committed (no later position recorded), so this tax year (2026/27) is the
 * plan's row 0. Pat's State Pension has been paid since 6 June 2026: by the plan's own count it starts in plan year
 * 2026 − 2024 = 2. Worked by hand for row 0 (today, 18 November 2026):
 *   State Pension        paid since 6 June: 11,973 × 303 ÷ 364 = £9,966.54 this tax year (7.36.0: its weeks, as the run counts)
 *   years until it       0 (it said 2 − 0 = 2, so the longevity ISA was levelled over two years: at most ISA ÷ 2 a year)
 */
describe('a State Pension paid now is not years away', () => {
  const pat = { retired: true, currentAge: 68, shapeAgeNow: 66, firstTaxYear: 2024, spStartDate: '2026-06-06', spWeeklyAmount: 230.25,
    baseSalary: 30000, duration: 25, other: 0, isaDrawdownStrategy: 'longevity' };
  it('row 0 counts it and says 0 years until it', () => {
    const p = personProfile(pat, { now: NOW, years: 3 });
    expect(p.sp.startYear).toBe(2);
    expect(p.sp.paidNow).toBe(true);
    // (7.36.0, one clock) this tax year pays it from 6 June: its 303 days to 5 April, 11,973 × 303 ÷ 364 = £9,966.54, as the
    // plan's own run and the Decision tool count it (it said the whole year)
    expect(p.rows[0].sp).toBeCloseTo(11973 * 303 / 364, 6);
    expect(p.rows[0].yearsUntilSp).toBe(0);
    expect(p.rows[1].yearsUntilSp).toBe(0);
  });
});
