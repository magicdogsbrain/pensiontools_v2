/**
 * A LADDER WAY AS HELD (engine lane P1): the full ladder and the ladder + rotation run on the ladder years a person actually
 * holds and the money they hold outside the ladder, by kind, on the test's own walker (GiltRotation.js runRotationPath) — and
 * held exactly as the way prescribes, the way's own result, figure for figure. Made-up plans only.
 */
import { describe, it, expect } from 'vitest';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { prescribedHeldOf, heldLadderCtx, normaliseHeld } from '../../src/strategies/AsHeld.js';
import { runRotationPath, heldOwnPaths } from '../../src/strategies/GiltRotation.js';
import { bootstrapPaths } from '../../src/strategies/ladderEngine.js';
import { ASSUMES, orderOf } from '../../src/services/AsHeldInput.js';

const N = 30;
// Alex: 60, thirty years, £50,000 a year, a State Pension from year 7 — made up
const P = { pot: 1500000, isa: 60000, isaHold: true, startAge: 60, durationYears: N, targetAnnual: 50000, targetSchedule: Array.from({ length: N + 1 }, () => 50000),
  spAnnual: 12000, spStartYear: 7, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-10-20', chargesPct: 0.25, otherIncomeByYear: [], mcRuns: 60, stride: 12, pnvCfg: {} };
const run = (id, extra = {}) => stressTestStrategy(id, { ...P, ...extra });
/** What every reader reads off a result. */
const FIGURES = ['affordable', 'ruin', 'worst12', 'terminal', 'cones', 'survivedMc', 'failAges', 'coverage', 'n', 'spentMedian'];
const figures = (r) => Object.fromEntries([...FIGURES.map((k) => [k, r[k]]), ['failYear', r.futuresMc.failYear], ['terminals', r.futuresMc.terminal], ['unpaid', r.futuresMc.unpaid ?? null], ['samples', r.samples ?? null]]);
const chance = (r) => 100 - r.ruin.mc;

describe.each([
  ['full-il-gilt', {}], ['full-il-gilt', { spareGrowth: true }],
  ['gilt-rotation', {}], ['gilt-rotation', { spareGrowth: true }]
])('%s %o, held exactly as the way prescribes', (id, params) => {
  const way = run(id, { params });
  const held = prescribedHeldOf(way.plan, { ...P, params });
  const asHeld = run(id, { params, held });
  it('is the way\'s own result, figure for figure', () => {
    expect(way.affordable).toBe(true);
    expect(figures(asHeld)).toEqual(figures(way));
    expect(asHeld.asHeld).toBe(true);
    expect(way.asHeld).toBeUndefined();
  });
  it('says what it assumed, as keys', () => {
    expect(asHeld.assumes).toContain('ladderPricedAsWay');
    for (const k of asHeld.assumes) expect(Object.keys(ASSUMES)).toContain(k);
    expect(asHeld.assumes).not.toContain('drawnMonthly');   // nothing is drawn: every year is held
  });
});

describe('a way as held, with a sale given as the way\'s own rule (P4 defaults)', () => {
  it('the running high, the way\'s trigger and its cut age: the rotation exactly', () => {
    const way = run('gilt-rotation');
    const held = { ...prescribedHeldOf(way.plan, P), sale: { from: 'high', fall: 30, aboveAge: 75 } };
    expect(figures(run('gilt-rotation', { held }))).toEqual(figures(way));
  });
});

describe('the rotation\'s rule runs on the ladder years held', () => {
  it('only the rungs held above the cut age are sold on a fall', () => {
    const way = run('gilt-rotation');
    const all = prescribedHeldOf(way.plan, P);
    const r = run('gilt-rotation', { held: { ladder: all.ladder.filter((_, i) => i % 2 === 0), outside: { cash: 400000 } } });
    const heldAbove = way.plan.years.filter((yr, i) => i % 2 === 0 && yr.age > 75 && yr.from !== 'cash').length;
    expect(r.signature.soldRungs).toBe(heldAbove);
    expect(r.signature.soldRungs).toBeLessThan(way.signature.soldRungs);
    expect(r.signature.triggeredShare).toBeGreaterThan(0);
    expect(r.assumes).toContain('drawnMonthly');
  });
});

// Sam: 66, a twenty-year full ladder priced by the way; holds its first eight years, the rest of the money outside it — made up
const S = { ...P, startAge: 66, durationYears: 20, targetSchedule: Array.from({ length: 21 }, () => 40000), targetAnnual: 40000, spStartYear: 99, spAnnual: 0, params: { cashYears: 0 } };
const sam = (outside, years = 8, extra = {}) => {
  const way = stressTestStrategy('full-il-gilt', S);
  const ladder = way.plan.years.slice(0, years).map((yr) => ({ year: yr.Y, pays: yr.need }));
  return stressTestStrategy('full-il-gilt', { ...S, held: { ladder, outside, ...extra } });
};

describe('more money, more years held: never a lower chance', () => {
  it('more outside money — cash, shares or a holding of one\'s own — never lowers the chance, nor brings a future\'s fail year forward', () => {
    for (const [a, b] of [[{ shares: 250000 }, { shares: 300000 }], [{ cash: 200000 }, { cash: 260000 }], [{ shares: 200000, own: [{ amount: 50000, preset: 'veryVolatile' }] }, { shares: 200000, own: [{ amount: 90000, preset: 'veryVolatile' }] }]]) {
      const lo = sam(a), hi = sam(b);
      expect(chance(hi)).toBeGreaterThanOrEqual(chance(lo));
      hi.futuresMc.failYear.forEach((fy, i) => { const was = lo.futuresMc.failYear[i]; if (was != null && fy != null) expect(fy).toBeGreaterThanOrEqual(was); if (was == null) expect(fy).toBe(null); });
    }
  });
  it('one more ladder year funded never lowers it', () => {
    let prev = -1;
    for (const years of [4, 5, 6, 7, 8, 9, 10]) { const c = chance(sam({ shares: 260000 }, years)); expect(c).toBeGreaterThanOrEqual(prev); prev = c; }
    expect(prev).toBeGreaterThan(chance(sam({ shares: 260000 }, 4)));
  });
  it('the same input twice gives the same output', () => {
    const h = { shares: 200000, cash: 20000, own: [{ amount: 40000, preset: 'singleCompany' }] };
    expect(JSON.stringify(sam(h))).toBe(JSON.stringify(sam(h)));
  });
});

describe('the same money in cash never does worse in a year than in shares, in a future where shares fell', () => {
  const way = stressTestStrategy('full-il-gilt', S);
  const ladder = way.plan.years.slice(0, 8).map((yr) => ({ year: yr.Y, pays: yr.need }));
  const ctxOf = (outside) => heldLadderCtx(way.plan, S, normaliseHeld({ ladder, outside }), { rotate: false, cutAge: 99, trigger: 0.3 }).ctx;
  const cashCtx = ctxOf({ cash: 300000 }), sharesCtx = ctxOf({ shares: 300000 });
  const months = 21 * 12 + 1;
  const falling = [
    Array.from({ length: months }, (_, m) => 100 * 0.997 ** m),                                   // a steady fall
    Array.from({ length: months }, (_, m) => (m < 12 ? 100 - 3 * m : 64)),                      // a crash, then flat
    Array.from({ length: months }, (_, m) => (m < 24 ? 100 - 2 * m : Math.min(95, 52 + 0.4 * (m - 24))))   // a crash, part recovered
  ];
  // and every future of the test's own in which the index never rises above where it started
  for (let i = 0; i < 400; i++) { const r = bootstrapPaths(i * 7919 + 3, months, 60).rtr; if (Math.max(...r) <= r[0]) falling.push(r); }
  it.each(falling.map((s, i) => [i, s]))('future %i', (_, series) => {
    const c = runRotationPath(series, 0, cashCtx, heldOwnPaths(cashCtx, series, 0, 0));
    const s = runRotationPath(series, 0, sharesCtx, heldOwnPaths(sharesCtx, series, 0, 0));
    for (let y = 0; y < S.durationYears; y++) expect(c.income[y]).toBeGreaterThanOrEqual(s.income[y] - 1e-6);
  });
});

describe('the order the money outside the ladder pays in', () => {
  it('every kind once, missing kinds after in the default order, an inner list a tie', () => {
    expect(orderOf(undefined)).toEqual([['cash'], ['bonds'], ['own'], ['shares']]);
    expect(orderOf(['shares', ['own', 'cash'], 'shares'])).toEqual([['shares'], ['own', 'cash'], ['bonds']]);
  });
  it('the order is read: cash first leaves the shares longer in the market than shares first, so the middle future ends with more', () => {
    const at = (order) => sam({ cash: 200000, shares: 300000 }, 8, { order });
    const cashFirst = at(['cash', 'shares']), sharesFirst = at(['shares', 'cash']), tie = at([['cash', 'shares']]);
    expect(cashFirst.terminal.p50).toBeGreaterThan(sharesFirst.terminal.p50);
    expect(tie.terminal.p50).toBeLessThan(cashFirst.terminal.p50);
    expect(tie.terminal.p50).toBeGreaterThan(sharesFirst.terminal.p50);
  });
});

describe('the result has the way\'s shape', () => {
  const r = sam({ shares: 200000, own: [{ amount: 60000, preset: 'veryVolatile' }] });
  it('every reader\'s figure is there', () => {
    expect(r.futuresMc.failYear).toHaveLength(P.mcRuns);
    expect(r.futuresMc.terminal).toHaveLength(P.mcRuns);
    for (const k of ['p10', 'p25', 'p50', 'p75', 'p90']) { expect(r.cones.wealth[k]).toHaveLength(21); expect(r.cones.income[k]).toHaveLength(21); }
    expect(typeof r.coverage).toBe('number');
    expect(r.n.mc).toBe(P.mcRuns);
    expect(r.n.hist).toBeGreaterThan(1000);
    expect(r.assumes).toEqual(expect.arrayContaining(['sharesOnShareSeries', 'ownByFigures', 'drawnMonthly']));
    expect(r.held).toMatchObject({ ladderYears: 8, outside: 260000 });
  });
  it('a way that buys as it goes cannot run as held', () => {
    expect(() => stressTestStrategy('ladder-and-ratchet', { ...P, held: { outside: { cash: 1 } } })).toThrow(/wayNotHeld/);
  });
});
