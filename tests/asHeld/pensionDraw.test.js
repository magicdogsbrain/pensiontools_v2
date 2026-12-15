/**
 * A pension draw said in pounds (engine lane P5): for the tax years given, what is taken from the pension before tax is the
 * figure said — a month, today's money, rising with prices or not — whatever the plan's steps say, and the way's cut rule does
 * not cut it; after them the plan's own steps apply. The result says in which futures and years it could not be paid.
 * Made-up plans only.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { normalisePensionDraw, drawYearsOf } from '../../src/services/AsHeldInput.js';
import { planFor } from '../../src/answers/plan/lastsRun.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { simulate } from '../../src/services/SimulationEngine.js';

const NOW = new Date('2026-12-01T12:00:00');
const plan = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'plans', '02-pnv-draft.json'), 'utf8'));
const fixtureP = planFor(effectiveStressSettings(plan, { now: NOW }), NOW);
const FIGURES = ['affordable', 'ruin', 'worst12', 'terminal', 'cones', 'survivedMc', 'failAges', 'coverage', 'n', 'histWindows'];
const figures = (r) => Object.fromEntries([...FIGURES.map((k) => [k, r[k]]), ['failYear', r.futuresMc.failYear], ['terminals', r.futuresMc.terminal]]);

describe('the input made whole', () => {
  it('a month in pounds, rising with prices unless it says not, to a tax year', () => {
    expect(normalisePensionDraw({ monthly: 1500, untilTaxYear: 2030 })).toEqual({ monthly: 1500, annual: 18000, rises: 'prices', untilTaxYear: 2030 });
    expect(normalisePensionDraw({ monthly: 1500, rises: 'none', untilTaxYear: 2030 }).rises).toBe('none');
    expect(normalisePensionDraw({ monthly: 0, untilTaxYear: 2030 })).toBe(null);
    expect(normalisePensionDraw({ monthly: 1500 })).toBe(null);
    expect(drawYearsOf(normalisePensionDraw({ monthly: 1, untilTaxYear: 2030 }), 2027)).toBe(4);
    expect(drawYearsOf(normalisePensionDraw({ monthly: 1, untilTaxYear: 2026 }), 2027)).toBe(0);
  });
});

// Kim (made up): Pots & Valves, £24,000 a year from the pension and nothing else — no State Pension, no other income, no ISA,
// the cut rule off so the plan's own draw is never trimmed either
const KIM = (() => {
  const c = fixtureP.pnvCfg;
  const years = fixtureP.durationYears;
  return { ...fixtureP, mcRuns: 120, stride: 12, spAnnual: 0, otherIncomeByYear: fixtureP.otherIncomeByYear.map(() => 0),
    pnvCfg: { ...c, baseSalary: 24000, targetSchedule: Array.from({ length: years + 1 }, () => 24000), spWeeklyAmount: 0, other: 0, dbAmount: 0, extraIncomes: [], windfalls: [],
      extraWithdrawals: [], isaBalance: 0, taxableStart: 0, disableProtection: true, bandFillRecycle: false, spendingProfile: 'flat', accessMethod: 'drawdown', pensionLockedMonths: 0 } };
})();
const firstTY = KIM.runFirstTaxYear || KIM.firstTaxYear;

describe('Pots & Valves: the draw the plan\'s own target implies, rising with prices, is the plan\'s own result', () => {
  it('figure for figure', () => {
    const way = stressTestStrategy('pots-and-valves', KIM);
    const r = stressTestStrategy('pots-and-valves', { ...KIM, pensionDraw: { monthly: 2000, rises: 'prices', untilTaxYear: firstTY + 4 } });
    expect(figures(r)).toEqual(figures(way));
    expect(r.assumes).toEqual(['drawInPounds']);
    expect(r.drawShort).toMatchObject({ years: 5 });
    expect(r.drawShort.firstYear).toHaveLength(KIM.mcRuns);
  });
  it('a bigger draw for the first years never lasts longer, and every future it could not pay is named with its year', () => {
    const way = stressTestStrategy('pots-and-valves', KIM);
    const r = stressTestStrategy('pots-and-valves', { ...KIM, pensionDraw: { monthly: 6000, rises: 'prices', untilTaxYear: firstTY + 9 } });
    expect(100 - r.ruin.mc).toBeLessThanOrEqual(100 - way.ruin.mc);
    r.drawShort.firstYear.forEach((y, i) => { const fy = r.futuresMc.failYear[i]; expect(y).toBe(fy != null && fy < 10 ? fy : null); });
    expect(r.drawShort.futures).toBe(r.drawShort.firstYear.filter((y) => y != null).length);
  });
});

describe('in the engine, worked by hand', () => {
  // Lee (made up): £400,000 all in shares, a plan for £30,000 a year; a draw of £1,000 a month for three years
  const years = 6;
  const cfg = { ...KIM.pnvCfg, years, duration: years, baseSalary: 30000, targetSchedule: null, equityStart: 400000, bondStart: 0, cashStart: 0, equityMin: 300000, bondMin: 0, cashTarget: 0,
    disableProtection: false, consecutiveLimit: 1, protectionMult: 0.8, chargesPct: undefined, equityGlide: undefined, diversifierStart: undefined, year0Months: undefined, trace: true };
  const flatReturns = (eq) => ({ equity: Object.fromEntries(Array.from({ length: years }, (_, y) => [y, eq[y]])), inflation: Object.fromEntries(Array.from({ length: years }, (_, y) => [y, 0.03])) });
  it('rising with prices: £12,000 a year times prices for three years, taken in full in a fall the plan would cut; then the plan\'s own draw', () => {
    const ret = flatReturns([-0.4, -0.3, -0.2, 0.05, 0.05, 0.05]);
    const r = simulate({ ...cfg, pensionDraw: { annual: 12000, rises: 'prices', years: 3 } }, ret, 1);
    const own = simulate(cfg, ret, 1);
    for (const row of r.trace.filter((x) => x.year < 3)) {
      expect(row.sippMonthly).toBeCloseTo(12000 * row.cumInf / 12, 9);
      expect(row.effectiveSipp).toBe(row.sippMonthly);   // never cut, never caught up
    }
    expect(r.trace.some((row) => row.year < 3 && row.inProtection)).toBe(true);   // the plan would have been cutting
    expect(own.trace.some((row) => row.year < 3 && row.effectiveSipp < row.sippMonthly)).toBe(true);
    // after the draw's years the plan's own target: £30,000 a year times prices, its own draw
    const y3 = r.trace.find((row) => row.year === 3);
    expect(y3.planInputs.target).toBeCloseTo(30000 * y3.cumInf, 6);
  });
  it('not rising: the same pounds every month, so its real value falls with prices', () => {
    const r = simulate({ ...cfg, pensionDraw: { annual: 12000, rises: 'none', years: 3 } }, flatReturns([0.05, 0.05, 0.05, 0.05, 0.05, 0.05]), 1);
    for (const row of r.trace.filter((x) => x.year < 3)) expect(row.sippMonthly).toBe(1000);
    expect(r.trace.find((x) => x.year === 2).cumInf).toBeCloseTo(1.03 ** 2, 9);
  });
});

describe('a ladder way: the draw is the need for its years', () => {
  // Sam (made up): 66, a twenty-year full ladder of £36,000 a year, no State Pension in it
  const S = { pot: 900000, isa: 0, isaHold: true, startAge: 66, durationYears: 20, targetAnnual: 36000, targetSchedule: Array.from({ length: 21 }, () => 36000),
    spAnnual: 0, spStartYear: 99, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-12-01', chargesPct: 0.2, otherIncomeByYear: [], mcRuns: 60, stride: 12, params: { cashYears: 2 }, pnvCfg: {} };
  it('the draw the plan implies, rising with prices, held as the way prescribes: the way\'s own result', () => {
    const way = stressTestStrategy('full-il-gilt', S);
    const r = stressTestStrategy('full-il-gilt', { ...S, pensionDraw: { monthly: 3000, rises: 'prices', untilTaxYear: 2031 } });
    for (const k of ['ruin', 'terminal', 'cones', 'worst12', 'n']) expect(r[k]).toEqual(way[k]);
    expect(r.futuresMc).toEqual(way.futuresMc);
    expect(r.assumes).toEqual(expect.arrayContaining(['drawInPounds']));
    expect(r.drawShort).toMatchObject({ years: 5, futures: 0 });
  });
  it('not rising: real value falling at the ladder engines\' fixed 2.5%, named', () => {
    const r = stressTestStrategy('full-il-gilt', { ...S, pensionDraw: { monthly: 3000, rises: 'none', untilTaxYear: 2031 } });
    expect(r.assumes).toEqual(expect.arrayContaining(['drawInPounds', 'drawLevelAt2_5', 'rungSurplusToCash']));
    expect(r.ruin.mc).toBe(0);   // less is drawn in real terms than the ladder pays: the rest goes to cash
    expect(r.terminal.p50).toBeGreaterThan(stressTestStrategy('full-il-gilt', S).terminal.p50);
  });
});
