/**
 * A gilt ladder tested on what is held, with the try "take up to X% less in a year whose own money runs short"
 * (held.lessWhenShort; GiltRotation.js runRotationPath). Worked by hand with every future flat, on a made-up plan.
 *
 * Alex (made up, as tests/asHeld/laterYearsFlat.test.js): 60, six years, £10,000 a year, no State Pension within them, no charges,
 * no cash years, a real yield of nil (each rung costs what it pays, and is worth that all along). Alex holds the ladder years 2–5
 * (each paying its £10,000) and £15,000 in cash outside the ladder.
 *
 * X = 10% (invariant 5), by hand:
 *   year 0: £10,000 from cash (£5,000 left). Its own money pays it: untouched.
 *   year 1: £5,000 from cash; its own money is £5,000 short, so it aims at £9,000; £4,000 is taken early from the ladder years held
 *           for later (worth £40,000): paid £9,000, £1,000 less than the plan. It counts as paid.
 *   years 2–4: paid by their own gilts (£10,000 each); £4,000 is owed, never more than the years after each are worth.
 *   year 5: nothing is held after it, so the £4,000 comes out of its own gilt: it pays £6,000; its own money is short, it aims at
 *           £9,000, nothing held can pay more: £3,000 short of that aim (before the try: £5,000 short of £10,000).
 *   Paid £10,000 + £9,000 + £10,000 × 3 + £6,000 = £55,000 = the cash £15,000 + the gilts £40,000; nothing is left at the end.
 *   The plan still falls short at 65; one year (61) was paid at a lower amount, £1,000 less in all.
 * X = 50%: year 1 is paid £5,000 by its own cash, at the lower aim already: nothing is taken early, and year 5 is paid in full by its
 *   own gilt. Every year counts as paid; one year at a lower amount, £5,000 less in all; £0 left.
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
const { lessWhenShortOf, ASSUMES } = await import('../../src/services/AsHeldInput.js');
const { fromHereOf } = await import('../../src/services/FromHere.js');

const N = 6;
const ALEX = { pot: 300000, isa: 0, isaHold: true, startAge: 60, durationYears: N, targetAnnual: 10000, targetSchedule: Array.from({ length: N + 1 }, () => 10000),
  spAnnual: 0, spStartYear: 99, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-12-01', chargesPct: 0, otherIncomeByYear: [], mcRuns: 20, stride: 12,
  params: { cashYears: 0 }, pnvCfg: {}, ladderYield: 0 };
const level = (n) => Array.from({ length: n }, () => 1);
const heldOf = (cash = 15000, more = {}) => { const way = stressTestStrategy('full-il-gilt', ALEX); return { ladder: way.plan.years.slice(2).map((yr) => ({ year: yr.Y, pays: yr.need })), outside: { cash }, ...more }; };
const walkOf = (held) => {
  const way = stressTestStrategy('full-il-gilt', ALEX);
  const { ctx } = heldLadderCtx(way.plan, ALEX, normaliseHeld(held), {});
  const trace = [];
  const w = runRotationPath(level((N + 1) * 12 + 3), 0, ctx, null, trace);
  return { w, trace, ctx };
};
const sum = (a) => a.reduce((t, v) => t + v, 0);

describe('the input', () => {
  it('is a share from 0 to 0.5 (a figure above 1 is a percentage); absent, 0 or not a number: none', () => {
    expect(lessWhenShortOf(0.1)).toBe(0.1);
    expect(lessWhenShortOf(15)).toBe(0.15);
    expect(lessWhenShortOf(0.7)).toBe(0.5);
    expect(lessWhenShortOf(80)).toBe(0.5);
    for (const v of [undefined, null, 0, -0.1, 'x']) expect(lessWhenShortOf(v)).toBe(0);
    expect(normaliseHeld({ ladder: [], outside: {} }).lessWhenShort).toBe(undefined);
    expect(normaliseHeld({ ladder: [], outside: {}, lessWhenShort: 0 }).lessWhenShort).toBe(undefined);
    expect(normaliseHeld({ ladder: [], outside: {}, lessWhenShort: 0.05 }).lessWhenShort).toBe(0.05);
  });
  it('the line for how things are counted says the share tried', () => {
    expect(ASSUMES.lessWhenShort(0.1)).toBe('In a year its own money cannot pay, up to 10% less is taken, before money held for later years is used. That year counts as paid.');
    expect(ASSUMES.lessWhenShort(0.05)).toContain('up to 5% less');
  });
});

describe('Alex, X = 10%, worked by hand (invariant 5)', () => {
  const { w, trace } = walkOf(heldOf(15000, { lessWhenShort: 0.1 }));
  it('what each year pays, what is taken from later years, and what is short', () => {
    expect(trace.map((t) => Math.round(t.paid))).toEqual([10000, 9000, 10000, 10000, 10000, 6000]);
    expect(w.fromLater.map(Math.round)).toEqual([0, 4000, 0, 0, 0, 0]);
    expect(w.short.map(Math.round)).toEqual([0, 0, 0, 0, 0, 3000]);
    expect(w.failAge).toBe(65);
    expect(trace[5].repaid.contract).toBeCloseTo(4000, 6);
  });
  it('one year paid at a lower amount (61), £1,000 less in all (invariant 6)', () => {
    expect(w.lessYears).toBe(1);
    expect(w.lessFirst).toBe(1);
    expect(w.lessTotal).toBeCloseTo(1000, 6);
    expect(trace[1].less).toBeCloseTo(1000, 6);
  });
  it('the income is what was paid; the sums close: paid + left = cash + gilts', () => {
    expect(w.income.slice(0, N).map(Math.round)).toEqual([10000, 9000, 10000, 10000, 10000, 6000]);
    expect(w.wealth[N]).toBeCloseTo(0, 6);
    expect(sum(trace.map((t) => t.paid)) + w.wealth[N]).toBeCloseTo(15000 + 40000, 6);
  });
  it('the one test says it: still short at 65, one future used the try, one year and £1,000 in its middle future', () => {
    const r = stressTestStrategy('full-il-gilt', { ...ALEX, held: heldOf(15000, { lessWhenShort: 0.1 }) });
    expect(r.failAges).toEqual([65]);
    expect(r.futuresMc.lessBy).toEqual([{ years: 1, total: 1000, y: 1 }]);
    expect(r.futuresMc.lessUsed).toBe(1);
    expect(r.futuresMc.lessMiddle).toEqual({ years: 1, total: 1000 });
    expect(r.assumes).toContain('lessWhenShort');
    expect(r.assumes).toContain('laterYearsPay');
    expect(r.held.lessWhenShort).toBe(0.1);
    // the income the page reads is what was paid, year by year
    expect(r.cones.income.p50.slice(0, N).map(Math.round)).toEqual([10000, 9000, 10000, 10000, 10000, 6000]);
    expect(fromHereOf(r, ALEX).less).toEqual({ n: 1, years: 1, total: 1000 });
  });
});

describe('Alex, X = 50%: year 1 is paid at the lower amount by its own cash, and every year counts as paid', () => {
  const { w, trace } = walkOf(heldOf(15000, { lessWhenShort: 0.5 }));
  it('nothing is taken early; year 5 is paid in full by its own gilt', () => {
    expect(trace.map((t) => Math.round(t.paid))).toEqual([10000, 5000, 10000, 10000, 10000, 10000]);
    expect(w.fromLater.every((v) => v === 0)).toBe(true);
    expect(w.laterFirst).toBe(null);
    expect(w.failAge).toBe(null);
    expect(w.lessYears).toBe(1);
    expect(w.lessTotal).toBeCloseTo(5000, 6);
    expect(sum(trace.map((t) => t.paid)) + w.wealth[N]).toBeCloseTo(55000, 6);
  });
  it('the one test: the plan pays every year at the amounts the try takes; the try is listed, money for later years is not', () => {
    const r = stressTestStrategy('full-il-gilt', { ...ALEX, held: heldOf(15000, { lessWhenShort: 0.5 }) });
    expect(r.failAges).toEqual([]);
    expect(r.assumes).toContain('lessWhenShort');
    expect(r.assumes).not.toContain('laterYearsPay');
  });
});

describe('the try changes nothing where it is not used', () => {
  it('X absent or 0: every figure is the walk without it, to the penny (invariant 1)', () => {
    const base = walkOf(heldOf()).w;
    for (const X of [0, undefined]) {
      const a = walkOf(heldOf(15000, { lessWhenShort: X })).w;
      expect(a).toEqual(base);
    }
    const r0 = stressTestStrategy('full-il-gilt', { ...ALEX, held: heldOf() });
    const r1 = stressTestStrategy('full-il-gilt', { ...ALEX, held: heldOf(15000, { lessWhenShort: 0 }) });
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r0));   // (the result carries functions: compared as data)
  });
  it('a plan whose every year its own money pays takes the need in every year, whatever X (invariant 4)', () => {
    const base = walkOf(heldOf(20000)).w;
    for (const X of [0.05, 0.1, 0.15]) {
      const { w, trace } = walkOf(heldOf(20000, { lessWhenShort: X }));
      expect(w.lessYears).toBe(0);
      expect(trace.map((t) => Math.round(t.paid))).toEqual([10000, 10000, 10000, 10000, 10000, 10000]);
      for (const k of ['wealth', 'income', 'short', 'outside', 'paidShort', 'owed', 'failAge']) expect(w[k]).toEqual(base[k]);
    }
    const r = stressTestStrategy('full-il-gilt', { ...ALEX, held: heldOf(20000, { lessWhenShort: 0.1 }) });
    expect(r.assumes).not.toContain('lessWhenShort');
    expect(r.futuresMc.lessBy).toBe(undefined);
  });
});
