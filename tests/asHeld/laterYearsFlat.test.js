/**
 * A gilt ladder tested on what is held: a year whose own money runs short is paid from the money held for later years. Worked by
 * hand with every future flat (the share series and every future a level line), on made-up plans.
 *
 * Alex (made up): 60, six years, £10,000 a year, no State Pension within them, no charges, no cash years. Alex holds the ladder
 * years 2–5 (each paying its £10,000) and £15,000 in cash outside the ladder.
 *
 * At a real yield of nil (each rung costs what it pays, and is worth that all along): year 0 is paid from cash (£5,000 left);
 * year 1 has £5,000 of cash and needs £10,000, so £5,000 is taken early from the ladder years held for later (worth £40,000 at
 * the start of year 1): year 1 is paid. Years 2–4 are paid by their own gilts; what was taken early stays £5,000 (no rise at a
 * nil yield) and is never more than the years after each is worth (£30,000, £20,000, £10,000). In year 5 nothing is held after
 * it, so the £5,000 comes out of year 5's own gilt: it pays £5,000 of the year, nothing else is held, and year 5 is £5,000
 * short. So the plan falls short at 65, not at 61 (as before, when year 1 was left £5,000 short and the rest paid in full).
 * Held at the start of each year: £55,000, £45,000, £35,000, £25,000, £15,000, £5,000, then nothing (the gilts not yet paid and
 * the cash, less the £5,000 owed from year 2). Paid £55,000 = held £15,000 + the gilts' £40,000.
 *
 * At the way's own yield the same, but what was taken early rises with the gilts' own rise in worth over each year (a little
 * under 2% a year), so year 5 is short by £5,000 × that rise over four years, and that rise is what taking money early cost.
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
const { accretedValue } = await import('../../src/strategies/GiltLadderPlan.js');
const { fromHereOf } = await import('../../src/services/FromHere.js');
const { oneFutureWords } = await import('../../src/ui/fromHereView.js');

const N = 6;
const ALEX = { pot: 300000, isa: 0, isaHold: true, startAge: 60, durationYears: N, targetAnnual: 10000, targetSchedule: Array.from({ length: N + 1 }, () => 10000),
  spAnnual: 0, spStartYear: 99, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-12-01', chargesPct: 0, otherIncomeByYear: [], mcRuns: 20, stride: 12,
  params: { cashYears: 0 }, pnvCfg: {} };
const level = (n) => Array.from({ length: n }, () => 1);
const heldOf = (p, cash = 15000) => { const way = stressTestStrategy('full-il-gilt', p); return { way, held: { ladder: way.plan.years.slice(2).map((yr) => ({ year: yr.Y, pays: yr.need })), outside: { cash } } }; };
const walkOf = (p, held, { later = true } = {}) => {
  const way = stressTestStrategy('full-il-gilt', p);
  const { ctx } = heldLadderCtx(way.plan, p, normaliseHeld(held), {});
  if (!later) delete ctx.held.later;
  const trace = [];
  const w = runRotationPath(level((N + 1) * 12 + 3), 0, ctx, null, trace);
  return { w, trace, ctx };
};
const sum = (a) => a.reduce((t, v) => t + v, 0);

describe('Alex at a real yield of nil, worked by hand', () => {
  const P0 = { ...ALEX, ladderYield: 0 };
  const { held } = heldOf(P0);
  const { w, trace, ctx } = walkOf(P0, held);
  const before = walkOf(P0, held, { later: false }).w;
  it('the plan is as worked: £10,000 a year, years 2–5 held, worth £40,000 at the start of year 1', () => {
    expect(ctx.held.contract).toEqual([0, 0, 10000, 10000, 10000, 10000]);
    expect(ctx.held.later.all.later.map((v) => Math.round(v))).toEqual([40000, 40000, 30000, 20000, 10000, 0]);
    expect(ctx.held.later.all.g.every((g) => Math.abs(g) < 1e-12)).toBe(true);
  });
  it('before, year 1 was £5,000 short (at 61) and every later year paid', () => {
    expect(before.failAge).toBe(61);
    expect(before.short.map(Math.round)).toEqual([0, 5000, 0, 0, 0, 0]);
  });
  it('now year 1 is paid from the money held for later years; year 5 is £5,000 short (at 65)', () => {
    expect(w.fromLater.map(Math.round)).toEqual([0, 5000, 0, 0, 0, 0]);
    expect(w.short.map(Math.round)).toEqual([0, 0, 0, 0, 0, 5000]);
    expect(w.failAge).toBe(65);
    expect(w.laterFirst).toBe(1);
    expect(w.laterPeak).toBeCloseTo(5000, 6);
    expect(w.laterCost).toBeCloseTo(0, 6);
    expect(w.income.slice(0, N).map(Math.round)).toEqual([10000, 10000, 10000, 10000, 10000, 5000]);
    // year 5's own gilt makes good the £5,000 from what it pays: it pays £5,000 of its own year
    expect(trace[5].repaid.surplus).toBe(0);
    expect(trace[5].repaid.contract).toBeCloseTo(5000, 6);
  });
  it('held at the start of each year: the gilts not yet paid and the cash, less what is owed (invariant 7)', () => {
    expect(w.wealth.map((v) => Math.round(v))).toEqual([55000, 45000, 35000, 25000, 15000, 5000, 0]);
    expect(w.advAt.map((v) => Math.round(v))).toEqual([0, 0, 5000, 5000, 5000, 5000, 0]);
  });
  it('paid + left = held outside + what the ladder paid − the cost, to the pound (invariant 3)', () => {
    expect(sum(trace.map((t) => t.paid)) + w.wealth[N]).toBeCloseTo(15000 + 40000 - w.laterCost, 6);
  });
  it('the one test says it the same way: every future falls short at 65; one used later money, none pays in full', () => {
    const r = stressTestStrategy('full-il-gilt', { ...P0, held });
    expect(r.failAges).toEqual([65]);
    expect(r.futuresMc.failYear).toEqual([5]);
    expect(r.futuresMc.laterUsed).toBe(1);
    expect(r.futuresMc.laterFull).toBe(0);
    expect(r.futuresMc.laterFirstAge).toBe(61);
    expect(r.futuresMc.laterPeak).toBe(5000);
    expect(r.cones.wealth.p50.map((v) => Math.round(v))).toEqual([55000, 45000, 35000, 25000, 15000, 5000, 0]);
    expect(r.assumes).toContain('laterYearsPay');
  });
  it('the page says it: the plan falls short at 65, and the year at 61 was paid from money held for later years', () => {
    const r = stressTestStrategy('full-il-gilt', { ...P0, held });
    expect(oneFutureWords(fromHereOf(r, P0))).toBe('the plan falls short at age 65, before 66. From age 61 a year’s own money ran short and money held for later years paid it, £5,000 at most, until a year nothing held could pay.');
  });
  it('with £5,000 more in cash nothing is taken, every year is paid, and the walk is the walk without the rule (invariant 2)', () => {
    const { held: h2 } = heldOf(P0, 20000);
    const a = walkOf(P0, h2).w, b = walkOf(P0, h2, { later: false }).w;
    expect(a.failAge).toBe(null);
    expect(a.laterFirst).toBe(null);
    for (const k of ['wealth', 'income', 'short', 'outside', 'paidShort', 'owed']) expect(a[k]).toEqual(b[k]);
  });
});

describe('Alex at the way\'s own yield: taking money early costs the gilts\' own rise', () => {
  const { held } = heldOf(ALEX);
  const { w, trace, ctx } = walkOf(ALEX, held);
  const g = ctx.held.later.all.g;
  it('each year\'s rise is a little under 2%', () => {
    for (let y = 0; y < N - 1; y++) { expect(g[y]).toBeGreaterThan(0.0195); expect(g[y]).toBeLessThan(0.0201); }
  });
  it('year 1 takes £5,000; year 5 is short by £5,000 × the rise of years 1–4; the cost is that rise', () => {
    const grown = 5000 * (1 + g[1]) * (1 + g[2]) * (1 + g[3]) * (1 + g[4]);
    expect(w.fromLater[1]).toBeCloseTo(5000, 6);
    expect(w.short[5]).toBeCloseTo(grown, 6);
    expect(w.laterCost).toBeCloseTo(grown - 5000, 6);
    expect(w.failAge).toBe(65);
  });
  it('paid + left = held outside + what the ladder paid − the cost, to the pound (invariant 3)', () => {
    expect(sum(trace.map((t) => t.paid)) + w.wealth[N]).toBeCloseTo(15000 + 40000 - w.laterCost, 6);
  });
  it('held at the start of each year: the gilts not yet paid at their worth, the cash, less what is owed (invariant 7)', () => {
    for (let y = 0; y <= N; y++) expect(w.wealth[y]).toBeCloseTo(ctx.keptWealthByYear[y] - ctx.held.outside0 + w.outside[y] - w.advAt[y], 6);
    expect(w.advAt[2]).toBeCloseTo(5000 * (1 + g[1]), 6);
    expect(w.wealth[N]).toBeCloseTo(0, 6);
  });
});

describe('a sale on a fall after money was taken early (invariant 6)', () => {
  // Sam (made up): 60, twelve years, £30,000 a year; holds ladder years 1 and 2 (kept) and 9–11 (sold on a 30% fall from the
  // start, the trigger armed until two years before them); £5,000 in cash. Year 0 takes £25,000 early from the later years (the
  // block among them: not sold yet). The sale in year 2 (month 26): no year kept after year 2 is held, so all that is owed is made
  // good from the proceeds first; the sleeve then pays years 3–8 (no gilt for them) and the sold years.
  const M = 12;
  const SAM = { ...ALEX, durationYears: M, targetAnnual: 30000, targetSchedule: Array.from({ length: M + 1 }, () => 30000), params: { cashYears: 0, rotateDisarmYears: 2 } };
  const way = stressTestStrategy('full-il-gilt', SAM);
  const ladder = way.plan.years.filter((yr, y) => [1, 2, 9, 10, 11].includes(y)).map((yr) => ({ year: yr.Y, pays: yr.need }));
  const H = normaliseHeld({ ladder, outside: { cash: 5000 }, sale: { from: 'start', fall: 30, lastYears: 3 } });
  const { ctx } = heldLadderCtx(way.plan, SAM, H, { rotate: true, cutAge: 75, trigger: 0.3 });
  const fall = Array.from({ length: (M + 1) * 12 + 3 }, (_, m) => (m < 26 ? 1 : 0.6));
  const trace = [];
  const w = runRotationPath(fall, 0, ctx, null, trace);
  const S = ctx.split.soldOrders.reduce((s, o) => s + accretedValue(o, 26 / 12, o.yearsToMaturity), 0);
  const keptPays = 60000;
  it('the sale fires in year 2; year 0 took £25,000 early; at the sale all that is owed is made good from the proceeds', () => {
    expect(w.triggeredYear).toBe(2);
    expect(w.fromLater[0]).toBeCloseTo(25000, 6);
    expect(ctx.held.later.kept.later[2]).toBe(0);
    const owedAtSale = 25000 * (1 + ctx.held.later.all.g[0]) * (1 + ctx.held.later.all.g[1]);
    expect(trace[2].repaidSale).toBeCloseTo(owedAtSale, 6);
    expect(w.advAt[3]).toBe(0);
  });
  it('paid + left = held outside + the kept years\' gilts + what the sale fetched − the cost, to the pound', () => {
    expect(sum(trace.map((t) => t.paid)) + w.wealth[M]).toBeCloseTo(5000 + keptPays + S - w.laterCost, 6);
  });
  it('no year is left unpaid while the later years or the sleeve still hold more than £1 (invariant 1)', () => {
    for (const t of trace) if (t.short > 1) { expect(t.laterLeft).toBeLessThanOrEqual(1); expect(t.sleeveLeft || 0).toBeLessThanOrEqual(1); }
  });
  it('what the sleeve pays beyond its own part (years with no gilt of their own) is money held for later years, taken early, and never made good', () => {
    const bySleeve = sum(trace.map((t) => t.fromSleeve || 0));
    expect(bySleeve).toBeGreaterThan(0);
    for (const t of trace) if (t.fromSleeve) expect(t.fromLater).toBeGreaterThanOrEqual(t.fromSleeve - 1e-6);
    expect(w.laterPeak).toBeGreaterThanOrEqual(bySleeve - 1e-6);
  });
  it('with no fall the sale never fires, and the same sum holds with the block\'s own gilts', () => {
    const t2 = [];
    const w2 = runRotationPath(level((M + 1) * 12 + 3), 0, ctx, null, t2);
    expect(w2.triggeredYear).toBe(null);
    expect(sum(t2.map((t) => t.paid)) + w2.wealth[M]).toBeCloseTo(5000 + keptPays + 90000 - w2.laterCost, 6);
    for (const t of t2) if (t.short > 1) expect(t.laterLeft).toBeLessThanOrEqual(1);
  });
});
