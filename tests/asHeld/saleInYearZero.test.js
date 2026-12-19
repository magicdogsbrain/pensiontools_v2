/**
 * A sale on a fall that fires inside year 0, when the block sold includes year 0 (rotationPathsCtx: lastRotateYear is at least 0,
 * so a person past the cut age can sell in year 0). Worked by hand with every future flat, on a made-up plan.
 *
 * Pat (made up): 80, four years, £10,000 a year, a real yield of nil (each rung costs what it pays and is worth that all along).
 * Pat holds the ladder years 0–3; year 0's gilt pays £12,000 (£2,000 above the year's need); nothing else is held. A sale of every
 * year above age 75 on a 30% fall from the start; shares fall 40% in month 3 and stay there.
 *
 * Held at the start: £42,000 of gilts. Year 0's £2,000 above its need comes into cash at the start of year 0. The sale in month 3
 * sells the four rungs; year 0's rung has already paid its £2,000, so the proceeds are £40,000 (before: £42,000, the £2,000 counted
 * twice, once in cash and once in the proceeds). The sleeve pays £10,000 a year for four years: £40,000 paid, £2,000 left (the
 * cash). Paid + left = £42,000 = what was held. Before the fix: £40,000 paid and £4,000 left, £44,000 from £42,000.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/strategies/ladderEngine.js', async (orig) => {
  const real = await orig();
  const flat = Array.from({ length: 1830 }, () => 1);
  return { ...real, getRtr: () => flat, bootstrapPaths: (seed, months) => ({ rtr: Array.from({ length: months + 1 }, () => 1), cpi: Array.from({ length: months + 1 }, () => 1) }) };
});
const { stressTestStrategy } = await import('../../src/strategies/stressTest.js');
const { heldLadderCtx, normaliseHeld } = await import('../../src/strategies/AsHeld.js');
const { runRotationPath } = await import('../../src/strategies/GiltRotation.js');

const N = 4;
const PAT = { pot: 300000, isa: 0, isaHold: true, startAge: 80, durationYears: N, targetAnnual: 10000, targetSchedule: Array.from({ length: N + 1 }, () => 10000),
  spAnnual: 0, spStartYear: 99, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-12-01', chargesPct: 0, otherIncomeByYear: [], mcRuns: 20, stride: 12,
  params: { cashYears: 0 }, pnvCfg: {}, ladderYield: 0 };
const sum = (a) => a.reduce((t, v) => t + v, 0);

function walk(year0Pays) {
  const way = stressTestStrategy('full-il-gilt', PAT);
  const ladder = way.plan.years.map((yr, y) => ({ year: yr.Y, pays: y === 0 ? year0Pays : yr.need }));
  const H = normaliseHeld({ ladder, outside: { cash: 0 }, sale: { from: 'start', fall: 30, aboveAge: 75 } });
  const { ctx } = heldLadderCtx(way.plan, PAT, H, { rotate: true, cutAge: 75, trigger: 0.3 });
  const fall = Array.from({ length: (N + 1) * 12 + 3 }, (_, m) => (m < 3 ? 1 : 0.6));
  const trace = [];
  const w = runRotationPath(fall, 0, ctx, null, trace);
  return { w, trace, ctx };
}

describe('a sale in year 0 that sells year 0: what the year paid above its need is counted once', () => {
  const { w, trace, ctx } = walk(12000);
  it('the plan is as worked: every year sold, the sale armed in year 0, year 0 pays £2,000 above its need', () => {
    expect(ctx.lastRotateYear).toBe(0);
    expect([...ctx.soldAges]).toEqual([80, 81, 82, 83]);
    expect(ctx.held.contract).toEqual([10000, 10000, 10000, 10000]);
    expect(ctx.held.surplus).toEqual([2000, 0, 0, 0]);
  });
  it('the sale fires in year 0; year 0\'s £2,000 is left out of the proceeds', () => {
    expect(w.triggeredYear).toBe(0);
    expect(trace[0].surplusNotSold).toBeCloseTo(2000, 6);
  });
  it('every year is paid; £2,000 is left (the cash); held at the start of each year, by hand', () => {
    expect(w.short.every((v) => v === 0)).toBe(true);
    expect(trace.map((t) => Math.round(t.paid))).toEqual([10000, 10000, 10000, 10000]);
    expect(w.wealth.map(Math.round)).toEqual([42000, 32000, 22000, 12000, 2000]);
    expect(w.outside.map(Math.round)).toEqual([0, 2000, 2000, 2000, 2000]);
  });
  it('paid + left = what was held, to the pound', () => {
    expect(sum(trace.map((t) => t.paid)) + w.wealth[N]).toBeCloseTo(42000, 6);
  });
  it('a year 0 that pays only its need is the walk it always was (nothing left out)', () => {
    const b = walk(10000);
    expect(b.trace[0].surplusNotSold).toBe(undefined);
    expect(b.w.wealth.map(Math.round)).toEqual([40000, 30000, 20000, 10000, 0]);
  });
});
