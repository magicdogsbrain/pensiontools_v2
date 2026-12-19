/**
 * A sold year's surplus is counted once (a ladder way as held, a sale after a fall). Worked by hand, on a made-up plan.
 *
 * Pat (made up): 60, twelve years, £30,000 a year, no State Pension within them, no charges, no cash years. Pat holds every
 * ladder year: years 0–8 pay their £30,000, years 9–11 pay £40,000 each (£10,000 a year above the need). Outside the ladder,
 * £5,000 in cash. A sale of the last three years after a 30% fall from the start; shares fall 40% in month 2 and stay there,
 * so the sale fires in year 0 (month 2) and the sleeve, bought after the fall, stays level.
 *
 * The three rungs sold pay £40,000 each, so the sale fetches what they are worth then (S, about £96,873): all £120,000 they
 * pay, the £10,000 a year above the need included. Years 9–11 are paid £30,000 each from the sleeve. Nothing more is owed by
 * those years. So, money in = £5,000 + the years 0–8's £270,000 + S, money out = £360,000 paid; left at the end:
 * £5,000 cash (never drawn: every year is paid by its gilts or the sleeve) and S − £90,000 in the sleeve. Before, each sold
 * year also put its £10,000 into cash, as if its rung had paid it: £35,000 cash at the end, £30,000 that was never there.
 */
import { describe, it, expect } from 'vitest';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { heldLadderCtx, normaliseHeld } from '../../src/strategies/AsHeld.js';
import { runRotationPath } from '../../src/strategies/GiltRotation.js';
import { accretedValue } from '../../src/strategies/GiltLadderPlan.js';

const N = 12;
const PAT = { pot: 600000, isa: 0, isaHold: true, startAge: 60, durationYears: N, targetAnnual: 30000, targetSchedule: Array.from({ length: N + 1 }, () => 30000),
  spAnnual: 0, spStartYear: 99, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-12-01', chargesPct: 0, otherIncomeByYear: [], mcRuns: 10, stride: 12,
  params: { cashYears: 0 }, pnvCfg: {} };
const way = stressTestStrategy('full-il-gilt', PAT);
const ladder = way.plan.years.map((yr, y) => ({ year: yr.Y, pays: y >= 9 ? 40000 : yr.need }));
const H = normaliseHeld({ ladder, outside: { cash: 5000 }, sale: { from: 'start', fall: 30, lastYears: 3 } });
const { ctx } = heldLadderCtx(way.plan, PAT, H, { rotate: true, cutAge: 75, trigger: 0.3 });
const series = Array.from({ length: (N + 1) * 12 + 3 }, (_, m) => (m < 2 ? 1 : 0.6));

describe('Pat: a sold year that pays above its need', () => {
  const trace = [];
  const w = runRotationPath(series, 0, ctx, null, trace);
  const S = ctx.split.soldOrders.reduce((s, o) => s + accretedValue(o, 2 / 12, o.yearsToMaturity), 0);
  it('the plan is as worked: £30,000 a year, the last three years held at £40,000, the sale in year 0', () => {
    expect(way.plan.years.every((yr) => yr.need === 30000)).toBe(true);
    expect(ctx.held.surplus.slice(9)).toEqual([10000, 10000, 10000]);
    expect(w.triggeredYear).toBe(0);
    expect(w.failAge).toBe(null);
    expect(S).toBeGreaterThan(90000);
    expect(S).toBeLessThan(120000);
  });
  it('every year is paid; the cash held is never drawn and nothing more comes into it', () => {
    expect(trace.map((t) => Math.round(t.paid))).toEqual(Array(N).fill(30000));
    expect(trace.end.cash).toBeCloseTo(5000, 6);
    expect(trace.slice(9).map((t) => t.surplus)).toEqual([0, 0, 0]);
  });
  it('what is left = what was held + what the ladder paid − what was paid, to the penny', () => {
    const paid = trace.reduce((a, t) => a + t.paid, 0);
    expect(w.wealth[N]).toBeCloseTo(5000 + S - 90000, 6);
    expect(paid + w.wealth[N]).toBeCloseTo(5000 + 270000 + S, 6);
  });
  it('with no sale, the same years put their £10,000 into cash when they pay (their rungs are held and pay it)', () => {
    const level = Array.from({ length: (N + 1) * 12 + 3 }, () => 1);
    const t2 = [];
    const w2 = runRotationPath(level, 0, ctx, null, t2);
    expect(w2.triggeredYear).toBe(null);
    expect(t2.end.cash).toBeCloseTo(35000, 6);
  });
});
