/**
 * A ladder way as held, worked by hand with every future made flat (engine lane P1): the share series and every future are
 * a level line, so shares hold their value, and the figures below can be worked on paper.
 *
 * Jo (made up): 65, a ten-year full ladder, £20,000 a year, no State Pension within the ten years, no charges, no cash years.
 * Jo holds the ladder's first five years (each paying its £20,000) and, outside the ladder, £30,000 in cash and £50,000 in
 * shares. Years 0–4 are paid by the ladder. Years 5–9 need £100,000 from the £80,000 outside it, drawn month by month,
 * cash first (£1,666.67 a month): cash pays year 5 and half of year 6, shares the rest of year 6 and years 7 and 8. Nothing is
 * left for year 9 (age 74): it is £20,000 short, so every future fails in year 9 — a chance of 0 — and the income is £20,000 a
 * year for years 0–8 and £0 in year 9. What is left at the start of year 5 is the £80,000 outside the ladder (every rung held
 * has paid out), £60,000 at the start of year 6, and nothing from year 9. At the start of year 0 it is the five rungs at
 * their cost (the way's own prices) plus the £80,000. With a sixth year held the £80,000 covers years 6–9 exactly.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/strategies/ladderEngine.js', async (orig) => {
  const real = await orig();
  const flat = Array.from({ length: 1830 }, () => 1);
  return { ...real, getRtr: () => flat, bootstrapPaths: (seed, months) => ({ rtr: Array.from({ length: months + 1 }, () => 1), cpi: Array.from({ length: months + 1 }, () => 1) }) };
});
const { stressTestStrategy } = await import('../../src/strategies/stressTest.js');

const N = 10;
const JO = { pot: 400000, isa: 0, isaHold: true, startAge: 65, durationYears: N, targetAnnual: 20000, targetSchedule: Array.from({ length: N + 1 }, () => 20000),
  spAnnual: 0, spStartYear: 99, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-12-01', chargesPct: 0, otherIncomeByYear: [], mcRuns: 40, stride: 12,
  params: { cashYears: 0 }, pnvCfg: {} };

describe('Jo, every future flat', () => {
  const way = stressTestStrategy('full-il-gilt', JO);
  const ladderOf = (n) => way.plan.years.slice(0, n).map((yr) => ({ year: yr.Y, pays: yr.need }));
  const r = stressTestStrategy('full-il-gilt', { ...JO, held: { ladder: ladderOf(5), outside: { cash: 30000, shares: 50000 } } });
  it('every year the ladder holds pays £20,000; year 9 is £20,000 short in every future', () => {
    expect(way.plan.years.every((yr) => yr.need === 20000)).toBe(true);
    expect(r.ruin.mc).toBe(100);
    expect(r.ruin.hist).toBe(100);
    expect(r.futuresMc.failYear.every((y) => y === 9)).toBe(true);
    for (const u of r.futuresMc.unpaid) expect(u).toBeCloseTo(20000, 4);
    for (let y = 0; y < 9; y++) expect(r.cones.income.p50[y]).toBeCloseTo(20000, 4);
    expect(r.cones.income.p50[9]).toBeCloseTo(0, 4);
  });
  it('what is left: the rungs at cost and £80,000; then £80,000, £60,000 … nothing', () => {
    const rungs = way.plan.orders.slice(0, 5).reduce((a, o) => a + o.cost, 0);
    expect(rungs).toBeLessThan(5 * 20000);
    expect(r.cones.wealth.p50[0]).toBeCloseTo(rungs + 80000, 4);
    expect(r.cones.wealth.p50[5]).toBeCloseTo(80000, 4);
    expect(r.cones.wealth.p50[6]).toBeCloseTo(60000, 4);
    expect(r.cones.wealth.p50[7]).toBeCloseTo(40000, 4);
    expect(r.cones.wealth.p50[9]).toBeCloseTo(0, 4);
    expect(r.terminal.p50).toBeCloseTo(0, 4);
    expect(r.coverage).toBeCloseTo(90, 6);   // one year of ten unpaid
  });
  it('a sixth ladder year held: the money outside covers years 6–9 exactly, and every future lasts', () => {
    const six = stressTestStrategy('full-il-gilt', { ...JO, held: { ladder: ladderOf(6), outside: { cash: 30000, shares: 50000 } } });
    expect(six.ruin.mc).toBe(0);
    expect(six.terminal.p50).toBeCloseTo(0, 3);
    expect(six.cones.income.p50.slice(0, N).every((v) => Math.abs(v - 20000) < 1e-6)).toBe(true);
  });
  it('a holding of one\'s own with no growth and no swings is money holding its value: the same as cash', () => {
    const own = stressTestStrategy('full-il-gilt', { ...JO, held: { ladder: ladderOf(5), outside: { own: [{ amount: 30000, growth: 0, swings: 0, link: 0.7 }], shares: 50000 } } });
    expect(own.cones).toEqual(r.cones);
    expect(own.futuresMc.failYear).toEqual(r.futuresMc.failYear);
  });
});
