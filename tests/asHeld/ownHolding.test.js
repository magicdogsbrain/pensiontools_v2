/**
 * A holding of the person's own (services/OwnHolding.js): four figures, never a name; three presets beside the person's own
 * figures; a monthly real path per future for the ladder ways' walker and a yearly real return per future for Pots & Valves
 * and Buckets, each from its own seeded stream. Made-up figures only.
 */
import { describe, it, expect } from 'vitest';
import { normaliseOwn, logParamsOf, ownMonthlyPath, ownYearlyReturns, ownSeed, OWN_PRESETS, OWN_PRESETS_AS_OF, WORLD_SHARES_REAL_GROWTH, HIST_KEY } from '../../src/services/OwnHolding.js';
import { bootstrapPaths, getRtr } from '../../src/strategies/ladderEngine.js';

const FUTURES = 1000, YEARS = 30;
const meanSd = (a) => { const mu = a.reduce((t, x) => t + x, 0) / a.length; return { mu, sd: Math.sqrt(a.reduce((t, x) => t + (x - mu) ** 2, 0) / (a.length - 1)) }; };
/** The yearly real returns drawn over the test's own futures (seed i × 7919 + 3), monthly or yearly. */
function drawn(h, kind) {
  const out = [];
  for (let i = 0; i < FUTURES; i++) {
    const rtr = bootstrapPaths(i * 7919 + 3, YEARS * 12 + 1, 60).rtr;
    if (kind === 'monthly') { const p = ownMonthlyPath(h, rtr, 0, YEARS * 12, ownSeed(i)); for (let y = 0; y < YEARS; y++) out.push(p[12 * (y + 1)] / p[12 * y] - 1); }
    else out.push(...ownYearlyReturns(h, rtr, 0, YEARS, ownSeed(i, 0, true)));
  }
  return meanSd(out);
}

describe('a holding made whole', () => {
  it('an amount of zero (or none) is no holding at all', () => {
    expect(normaliseOwn({ amount: 0, growth: 0.04, swings: 0.3, link: 0.5 })).toBe(null);
    expect(normaliseOwn({ growth: 0.04 })).toBe(null);
    expect(normaliseOwn(null)).toBe(null);
  });
  it('a preset fills the three figures; a figure given wins; out-of-range figures are held to their range', () => {
    expect(normaliseOwn({ amount: 1000, preset: 'veryVolatile' })).toEqual({ amount: 1000, growth: 0.04, swings: 0.75, link: 0.3, preset: 'veryVolatile' });
    expect(normaliseOwn({ amount: 1000, preset: 'singleCompany', swings: 0.5 }).swings).toBe(0.5);
    expect(normaliseOwn({ amount: 1000, growth: 9, swings: -1, link: 3 })).toEqual({ amount: 1000, growth: 0.5, swings: 0, link: 1 });
  });
  it('the presets are one dated table, each with a line of basis, and none grows faster than world shares', () => {
    expect(OWN_PRESETS_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Object.keys(OWN_PRESETS)).toEqual(['gold', 'singleCompany', 'veryVolatile']);
    for (const p of Object.values(OWN_PRESETS)) {
      expect(p.growth).toBeLessThanOrEqual(WORLD_SHARES_REAL_GROWTH);
      expect(p.basis.length).toBeGreaterThan(20);
    }
    expect(OWN_PRESETS.gold).toMatchObject({ growth: 0.03, swings: 0.155, link: 0.05 });   // the engine's gold kind, less 2.5% inflation
  });
});

describe('the paths', () => {
  const rtr = bootstrapPaths(3, 241, 60).rtr;
  it('growth and swings of zero keep their value exactly, whatever the link', () => {
    const h = { amount: 5000, growth: 0, swings: 0, link: 0.9 };
    expect(ownMonthlyPath(h, rtr, 0, 240, 1).every((v) => v === 1)).toBe(true);
    expect(ownYearlyReturns(h, rtr, 0, 20, 1).every((v) => v === 0)).toBe(true);
    expect(logParamsOf(h)).toEqual({ m: 0, v: 0 });
  });
  it('growth with no swings grows smoothly at the growth asked', () => {
    const p = ownMonthlyPath({ amount: 1, growth: 0.03, swings: 0, link: 0 }, rtr, 0, 120, 1);
    expect(p[120]).toBeCloseTo(1.03 ** 10, 9);
  });
  it('the same seed gives the same path; another seed another', () => {
    const h = normaliseOwn({ amount: 1, preset: 'singleCompany' });
    expect(ownMonthlyPath(h, rtr, 0, 240, ownSeed(7))).toEqual(ownMonthlyPath(h, rtr, 0, 240, ownSeed(7)));
    expect(ownMonthlyPath(h, rtr, 0, 240, ownSeed(8))).not.toEqual(ownMonthlyPath(h, rtr, 0, 240, ownSeed(7)));
    expect(ownYearlyReturns(h, rtr, 0, 20, ownSeed(7, 0, true))).toEqual(ownYearlyReturns(h, rtr, 0, 20, ownSeed(7, 0, true)));
    // the streams are the holding's own: a history's key never meets a future's, a yearly stream never a monthly one
    expect(ownSeed(HIST_KEY + 0)).not.toBe(ownSeed(0));
    expect(ownSeed(5, 0, true)).not.toBe(ownSeed(5));
  });
  it('a holding linked to shares falls with them more often than one that is not', () => {
    const hist = getRtr();
    const linked = ownMonthlyPath({ growth: 0.04, swings: 0.3, link: 0.9 }, hist, 0, 1200, 11);
    const free = ownMonthlyPath({ growth: 0.04, swings: 0.3, link: 0 }, hist, 0, 1200, 11);
    const agree = (p) => { let n = 0; for (let k = 0; k < 1200; k++) if ((p[k + 1] > p[k]) === (hist[k + 1] > hist[k])) n++; return n / 1200; };
    expect(agree(linked)).toBeGreaterThan(agree(free) + 0.15);
  });
});

describe('the drawn series match what was asked, within the stated tolerance (mean within 1 point, spread within 12%)', () => {
  const cases = [
    ['unlinked', { growth: 0.04, swings: 0.35, link: 0 }],
    ['half linked', { growth: 0.04, swings: 0.35, link: 0.5 }],
    ['gold', normaliseOwn({ amount: 1, preset: 'gold' })],
    ['very volatile', normaliseOwn({ amount: 1, preset: 'veryVolatile' })]
  ];
  it.each(cases)('%s, monthly and yearly', (_, h) => {
    for (const kind of ['monthly', 'yearly']) {
      const d = drawn(h, kind);
      expect(Math.abs(d.mu - h.growth), `${kind} mean ${d.mu}`).toBeLessThan(0.01);
      expect(Math.abs(d.sd / h.swings - 1), `${kind} spread ${d.sd}`).toBeLessThan(0.12);
    }
  }, 60000);
});
