import { describe, it, expect } from 'vitest';
import { householdIncomeTimeline, targetForYear } from '../src/services/HouseholdService.js';
import { scheduleFromSteps } from '../src/services/IncomeSchedule.js';

describe('householdIncomeTimeline', () => {
  const setA = { duration: 30, baseSalary: 30000, statePension: 12000, statePensionYear: 8, other: 0 };
  const setB = { duration: 25, baseSalary: 22000, statePension: 11000, statePensionYear: 3, dbAmount: 6000, dbStartYear: 0 };

  it('SP steps land in the right years; the waiting-for-a-State-Pension flag clears once both SPs pay', () => {
    const rows = householdIncomeTimeline(setA, setB);
    expect(rows[0].guaranteed).toBe(6000);              // DB only
    expect(rows[0].beforeStatePension).toBe(true);
    expect(rows[3].spB).toBe(11000);                    // partner SP starts year 3
    expect(rows[3].beforeStatePension).toBe(true);                  // still waiting for A's SP
    expect(rows[8].spA).toBe(12000);
    expect(rows[8].beforeStatePension).toBe(false);                 // both in payment
    expect(rows[8].guaranteed).toBe(12000 + 11000 + 6000);
  });

  it('needs stack while both plans run, drop when the shorter plan ends', () => {
    const rows = householdIncomeTimeline(setA, setB);
    expect(rows[0].need).toBe(52000);
    expect(rows[26].needB).toBe(0);                     // B's 25-year plan is over
    expect(rows[26].need).toBe(rows[26].needA);
    expect(rows[10].drawNeed).toBe(52000 - 29000);      // need − (both SPs + DB)
  });

  it('respects a per-year targetSchedule when present', () => {
    const rows = householdIncomeTimeline({ ...setA, targetSchedule: [40000, 20000] }, setB);
    expect(rows[0].needA).toBe(40000);
    expect(rows[1].needA).toBe(20000);
    expect(rows[2].needA).toBe(30000);                  // falls back to baseSalary
  });

  // Review, 1 Oct 2026: a couple's plans made from a V7 answer hold their shape as income STEPS with no saved schedule
  // (the engines compile it). The Household table read only a saved schedule, so it showed each plan's first step in
  // every year ("£25,300 | £9,046" from 2036 to 2071) while the plans' own tests followed the steps.
  it('follows the income steps the engines run when there is no saved schedule (as createSimulationConfigFromSettings does)', () => {
    const stepsA = { ...setA, shapeAgeNow: 62, incomeShape: 'phases', baseSalary: 25300, incomeSteps: [{ fromAge: 62, amount: 25300 }, { fromAge: 67, amount: 29761 }, { fromAge: 69, amount: 18539 }] };
    const stepsB = { ...setB, shapeAgeNow: 60, incomeShape: 'phases', baseSalary: 9046, incomeSteps: [{ fromAge: 60, amount: 9046 }, { fromAge: 65, amount: 5477 }, { fromAge: 67, amount: 14926 }] };
    const rows = householdIncomeTimeline(stepsA, stepsB);
    expect([rows[0].needA, rows[4].needA, rows[5].needA, rows[6].needA, rows[7].needA, rows[20].needA]).toEqual([25300, 25300, 29761, 29761, 18539, 18539]);
    expect([rows[0].needB, rows[4].needB, rows[5].needB, rows[6].needB, rows[7].needB]).toEqual([9046, 9046, 5477, 5477, 14926]);
    // one schedule for both: what the Household tab reads is what the engine config carries
    for (const [set, rowKey] of [[stepsA, 'needA'], [stepsB, 'needB']]) {
      const sched = scheduleFromSteps(set);
      for (let y = 0; y < 20; y++) expect(rows[y][rowKey], rowKey + ' ' + y).toBe(sched[y]);
    }
    // the survivor and care checks and the tax nudge read the same per-year target
    expect(targetForYear(stepsA, 5)).toBe(29761);
    expect(targetForYear(setA, 5)).toBe(30000);                                          // a level plan: unchanged
    expect(targetForYear({ ...stepsA, targetSchedule: [1, 2, 3] }, 1)).toBe(2);           // a saved schedule still wins
  });
});

import { householdDrawSplit, headlineWords } from '../src/services/HouseholdDraw.js';
// The allowance-filling nudge (one sentence about year 0, the saving reckoned at 20% of the shifted slice) was replaced
// in 6.25.0 by "who draws what" (services/HouseholdDraw.js, tests/householdDraw.test.js): the same situations, read
// from the real withdrawal policy year by year, with the saving from the app's own tax sums.
describe('who draws what, where the nudge used to be', () => {
  const base = { configured: true, retired: true, currentAge: 60, shapeAgeNow: 60, duration: 30, other: 0, statePensionYear: 99, statePension: 0, equityMin: 600000, bondMin: 200000, cashTarget: 50000, isaBalance: 0, isaDrawdownStrategy: 'hold', pa: 12570, brl: 50270, hrl: 125140 };
  const split = (a, b) => householdDrawSplit({ settings: { ...base, ...a }, name: 'Alex' }, { settings: { ...base, equityMin: 100000, bondMin: 50000, cashTarget: 20000, ...b }, name: 'Sam' }, { now: new Date('2026-10-17T10:00:00Z') });
  it('40%-band spend on one side against unused 20% band on the other: a saving, and the words name who pays 40%', () => {
    const s = split({ baseSalary: 70000 }, { baseSalary: 20000 });
    expect(s.saving.year).toBeGreaterThan(1000);
    expect(s.applies).toBe(true);
    expect(headlineWords(s).why).toMatch(/Alex pays 40%/);
    expect(headlineWords(s).why).toMatch(/Sam/);
  });
  it('stays silent when both are inside their bands', () => {
    const s = split({ baseSalary: 30000 }, { baseSalary: 25000 });
    expect(s.unchanged).toBe(true);
    expect(s.applies).toBe(false);
  });
  it('a large ISA bridge means NO higher-rate tax and NO bogus saving (the real withdrawal policy caps the SIPP at the band)', () => {
    const s = split({ baseSalary: 70000, isaBalance: 500000, isaDrawdownStrategy: 'tax-efficient' }, { baseSalary: 20000 });
    expect(s.rows[0].own.taxableA).toBeLessThanOrEqual(50270 + 1);
    expect(s.rows[0].saving).toBeLessThan(1);
  });
});

import { startOffset } from '../src/services/HouseholdService.js';

describe('calendar alignment for a partner who is still working', () => {
  it('startOffset = income-start age − age today (0 when retired or unknown)', () => {
    expect(startOffset({ currentAge: 58, shapeAgeNow: 60 })).toBe(2);
    expect(startOffset({ currentAge: 62, shapeAgeNow: 62 })).toBe(0);
    expect(startOffset({})).toBe(0);
  });
  it('timeline: the working partner needs nothing and gets no SP until their plan starts', () => {
    const a = { baseSalary: 30000, duration: 30, currentAge: 58, shapeAgeNow: 60, statePension: 12000, statePensionYear: 7 };
    const b = { baseSalary: 20000, duration: 30, statePension: 11000, statePensionYear: 3 };
    const rows = householdIncomeTimeline(a, b);
    expect(rows[0].workingA).toBe(true);
    expect(rows[0].needA).toBe(0);
    expect(rows[0].needB).toBe(20000);
    expect(rows[2].workingA).toBe(false);
    // (7.21.0) a first plan year its own page counts for fewer months is those months here too
    expect(rows[2].needA).toBe(rows[2].monthsA ? Math.round(30000 * rows[2].monthsA / 12) : 30000);
    expect(rows[3].needA).toBe(30000);
    // A's SP is plan year 7 → calendar year 9
    expect(rows[8].spA).toBe(0);
    expect(rows[9].spA).toBe(12000);
    expect(rows[3].spB).toBe(11000);
    expect(rows.length).toBe(33);
  });
});

import { combineHouseholdStrategies } from '../src/services/HouseholdService.js';
describe('household with each partner on their own strategy', () => {
  it('pairs futures by index and sums the wealth samples', () => {
    const rA = { survivedMc: [true, true, false, true], samples: { wealth: [[100, 90], [100, 80]] }, cones: { wealth: { p50: [] } } };
    const rB = { survivedMc: [true, false, false, true], samples: { wealth: [[50, 60], [50, 40]] }, cones: { wealth: { p50: [] } } };
    const r = combineHouseholdStrategies(rA, rB);
    expect(r.runs).toBe(4);
    expect(r.successA).toBeCloseTo(0.75, 5);
    expect(r.successB).toBeCloseTo(0.5, 5);
    expect(r.jointSuccess).toBeCloseTo(0.5, 5);
    expect(r.potFan[0].p50).toBe(150);
    expect(r.byStrategy).toBe(true);
  });
});

describe('household pairing with a deterministic partner', () => {
  it('a one-future plan is broadcast across the other plan\'s futures', () => {
    const rA = { survivedMc: [true, false, true, true], samples: { wealth: [[100, 90], [100, 0]] }, cones: { wealth: { p50: [] } } };
    const gilt = { survivedMc: [true], samples: null, cones: { wealth: { p50: [40, 30] } } };
    const r = combineHouseholdStrategies(rA, gilt);
    expect(r.runs).toBe(4);
    expect(r.successB).toBe(1);
    expect(r.jointSuccess).toBeCloseTo(0.75, 5);
    expect(r.potFan[0].p50).toBe(140);
  });
});

describe('householdIncomeTimeline — already retired in the run-up (6.12.5)', () => {
  it('a retired person whose ladder starts next April is not "still working" this year', () => {
    const alex = { retired: true, currentAge: 62, currentAgeAsOf: '2026-03-01', shapeAgeNow: 64, baseSalary: 46000, duration: 30, spStartDate: '12 June 2030', spWeeklyAmount: 230 };
    const sam = { retired: false, currentAge: 58, currentAgeAsOf: '2026-09-16', shapeAgeNow: 59, baseSalary: 30000, duration: 35, spStartDate: '20 August 2035', spWeeklyAmount: 230 };
    const rows = householdIncomeTimeline(alex, sam, 3);
    expect(rows[0].workingA).toBe(false);          // Alex is already drawing
    expect(rows[0].needA).toBe(rows[0].monthsA ? Math.round(46000 * rows[0].monthsA / 12) : 46000);   // the first step, for the months its own page counts (7.21.0)
    expect(rows[0].workingB).toBe(true);           // Sam stops next August
    expect(rows[1].workingB).toBe(false);
  });
});

describe('the year table for Kim and Sam (7.12.0): a person\'s money counts only while their plan runs', async () => {
  const { kimSettings, samSettings } = await import('./fixtures/kimAndSam.js');
  const NOW = new Date(2026, 10, 16, 12);
  const rows = householdIncomeTimeline(kimSettings(), samSettings(), null, NOW);
  const SP = 221.2 * 52;   // £11,502.40 a year each
  it('this year: Sam still working, so only Kim\'s £28,000 less Kim\'s State Pension and £6,000 final-salary pension comes from the pots', () => {
    expect(rows[0].calendarYear).toBe(2026);
    expect(rows[0].workingB).toBe(true);
    expect(rows[0].needB).toBe(0);
    // (7.21.0) Kim's plan's first year, counted from November as Kim's own page counts it: 5 months
    expect(rows[0].monthsA).toBe(5);
    expect(rows[0].drawNeed).toBeCloseTo(Math.round(28000 * 5 / 12) - SP * 5 / 12 - 6000 * 5 / 12, 2);
    expect(rows[1].drawNeed).toBeCloseTo(28000 - SP - 6000, 2);   // 10,497.60, the whole year
  });
  it('both stopped, Sam under 67: both needs less Kim\'s State Pension and final-salary pension', () => {
    const r = rows.find((x) => !x.workingA && !x.workingB);
    expect(r.calendarYear).toBe(2028);
    // (7.21.0) Sam's first plan year is counted for its months, as Sam's own page counts it; the year after is whole
    const sh = r.monthsB ? r.monthsB / 12 : 1;
    expect(r.drawNeed).toBeCloseTo(28000 + Math.round(16000 * sh) - SP - 6000, 2);
    const next = rows.find((x) => x.calendarYear === 2029);
    expect(next.drawNeed).toBeCloseTo(28000 + 16000 - SP - 6000, 2);   // 26,497.60
  });
  // (7.36.0, one clock) its weeks from 16 November 2032 to 5 April 2033, 140 days, 20 of 52 weeks: as the Decision tool and
  // every run count it (5 of 12 months before)
  it('both State Pensions paid: Sam\'s first tax year pays its 20 weeks from 16 November, as Sam\'s own page counts it; the whole year after', () => {
    const r = rows.find((x) => x.spA > 0 && x.spB > 0);
    expect(r.calendarYear).toBe(2032);
    expect(r.spB).toBeCloseTo(SP * 20 / 52, 6);
    expect(r.drawNeed).toBeCloseTo(44000 - SP - SP * 20 / 52 - 6000, 2);
    const next = rows.find((x) => x.calendarYear === 2033);
    expect(next.drawNeed).toBeCloseTo(44000 - 2 * SP - 6000, 2);   // 14,995.20
  });
  it('year 30, when Kim would be 96: Kim\'s plan has ended, so nothing of Kim\'s counts — only Sam\'s £16,000 less Sam\'s State Pension', () => {
    const r = rows[30];
    expect(r.calendarYear).toBe(2056);
    expect(r.endedA).toBe(true);
    expect(r.endedB).toBe(false);
    expect(r.spA).toBe(0);
    expect(r.db).toBe(0);
    expect(r.needA).toBe(0);
    expect(r.drawNeed).toBeCloseTo(16000 - SP, 2);   // 4,497.60
  });
  it('year 29, Kim at 95, still counts Kim', () => {
    expect(rows[29].endedA).toBe(false);
    expect(rows[29].db).toBe(6000);
  });
});

describe('the pooled verdict says whose plan fell short, in that person\'s ages (7.12.0)', async () => {
  const { combineHouseholdStrategies: combine } = await import('../src/services/HouseholdService.js');
  // 10 futures. A (year 0 at 66) falls short in futures 1 and 2, at plan years 20 and 26; B (year 0 at 62) in future 3 at
  // year 30. Each time the other plan ends with plenty, so it pays.
  const side = (fails) => {
    const failYear = Array.from({ length: 10 }, (_, i) => (fails[i] != null ? fails[i] : null));
    return { survivedMc: failYear.map((f) => f == null), futuresMc: { terminal: Array.from({ length: 10 }, () => 5000000), failYear }, cones: { wealth: { p50: [1, 1] } }, samples: { wealth: [[1, 1]] } };
  };
  const need = Array.from({ length: 40 }, () => 10000);
  const c = combine(side({ 1: 20, 2: 26 }), side({ 3: 30 }), { needA: need, needB: need, startAgeA: 66, startAgeB: 62 });
  it('A\'s shortfalls at 66 + 20 = 86 and 66 + 26 = 92; B\'s at 62 + 30 = 92; one mixed median is gone', () => {
    expect(c.pooled.shortA).toEqual({ n: 2, median: 92, earliest: 86 });
    expect(c.pooled.shortB).toEqual({ n: 1, median: 92, earliest: 92 });
    expect(c.pooled).not.toHaveProperty('fromAgeMedian');
    expect(c.pooled.success).toBe(1);
  });
});
