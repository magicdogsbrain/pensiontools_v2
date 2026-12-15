/**
 * A sale of ladder years on a fall, as a try (engine lane P4): the rotation's rule with its three parts given — the level
 * the fall is measured from (the running high, as the way does, or the level at the start of the run), the size of the fall,
 * and which ladder years are sold (above an age, as the way does, or the last N years). Given as the way's own, it is the
 * rotation exactly; on the full ladder, a try that turns it into a rotation. Made-up plan only.
 */
import { describe, it, expect } from 'vitest';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { prescribedHeldOf, heldLadderCtx, normaliseHeld } from '../../src/strategies/AsHeld.js';
import { runRotationPath } from '../../src/strategies/GiltRotation.js';
import { saleOf } from '../../src/services/AsHeldInput.js';

const N = 30;
// Pat (made up): 60, thirty years, £45,000 a year, a State Pension from year 7
const P = { pot: 1400000, isa: 0, isaHold: true, startAge: 60, durationYears: N, targetAnnual: 45000, targetSchedule: Array.from({ length: N + 1 }, () => 45000),
  spAnnual: 11000, spStartYear: 7, spFirstYearRatioTaxYear: 1, firstTaxYear: 2027, todayIso: '2026-10-20', chargesPct: 0.2, otherIncomeByYear: [], mcRuns: 80, stride: 12, pnvCfg: {} };
const way = stressTestStrategy('gilt-rotation', P);
const held = prescribedHeldOf(way.plan, P);
const tryOf = (sale, id = 'gilt-rotation') => stressTestStrategy(id, { ...P, held: { ...held, sale } });

describe('the sale\'s three parts', () => {
  it('made whole: a fall given in percent or as a share, one choice of years', () => {
    expect(saleOf({ from: 'start', fall: 25, lastYears: 6 })).toEqual({ from: 'start', fall: 0.25, lastYears: 6 });
    expect(saleOf({ fall: 0.4, aboveAge: 80 })).toEqual({ fall: 0.4, aboveAge: 80 });
    expect(saleOf({ from: 'sideways' })).toBe(null);
  });
  it('given as the way\'s own (the running high, 30%, above 75): the rotation exactly', () => {
    const r = tryOf({ from: 'high', fall: 30, aboveAge: 75 });
    for (const k of ['ruin', 'terminal', 'cones', 'survivedMc', 'coverage']) expect(r[k]).toEqual(way[k]);
    expect(r.futuresMc.failYear).toEqual(way.futuresMc.failYear);
    expect(r.signature.triggeredShare).toBe(way.signature.triggeredShare);
  });
  it('measured from the start of the run it fires no more often than from the running high (the high is never below the start)', () => {
    expect(tryOf({ from: 'start' }).signature.triggeredShare).toBeLessThanOrEqual(tryOf({ from: 'high' }).signature.triggeredShare);
  });
  it('a bigger fall fires no more often', () => {
    let prev = 1;
    for (const fall of [15, 25, 35, 45]) { const t = tryOf({ fall }).signature.triggeredShare; expect(t).toBeLessThanOrEqual(prev); prev = t; }
  });
  it('the last N years: exactly those rungs are sold', () => {
    for (const n of [3, 8]) {
      const r = tryOf({ lastYears: n });
      expect(r.signature.soldRungs).toBe(n);
      expect(r.assumes).toContain('saleOnFall');
    }
  });
  it('on the full ladder, a sale given is a try: the ladder becomes a rotation on the years held', () => {
    const r = tryOf({ fall: 30, aboveAge: 75 }, 'full-il-gilt');
    expect(r.signature.soldRungs).toBe(way.signature.soldRungs);
    expect(r.ruin).toEqual(way.ruin);
  });
});

describe('the walker reads the sale', () => {
  it('a market that falls 35% from a high it reached after the start and never below the start: the running high fires, the start never', () => {
    const months = (N + 1) * 12 + 1;
    // up 60% over two years, then down 35% from that high (still above the start), then flat
    const series = Array.from({ length: months }, (_, m) => (m <= 24 ? 100 * 1.6 ** (m / 24) : m <= 36 ? 160 * (1 - 0.35 * (m - 24) / 12) : 104));
    const ctxOf = (sale) => heldLadderCtx(way.plan, P, normaliseHeld({ ...held, sale }), { rotate: true, cutAge: 75, trigger: 0.3 }).ctx;
    expect(runRotationPath(series, 0, ctxOf({ from: 'high' })).triggeredYear).toBe(2);
    expect(runRotationPath(series, 0, ctxOf({ from: 'start' })).triggeredYear).toBe(null);
  });
});
