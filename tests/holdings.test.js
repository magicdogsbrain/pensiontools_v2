import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { proportions, describeMix, pensionPotFromHoldings, ASSUMED_CPI } from '../src/services/Holdings.js';
import { tagPortfolio } from '../src/services/PortfolioTagger.js';
import { projectAccumulation, potOnPath } from '../src/services/AccumulationEngine.js';
import { buildAccumulationPath, buildPlanDocument, whereAmI } from '../src/services/PlanDocument.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { deriveTiming } from '../src/services/PlanTiming.js';

// A saver: LifeStrategy 80 in the SIPP, a world tracker in the ISA, some cash; contributes into VLS80.
const ledger = [
  { ticker: 'VLS80', value: 300000, wrapper: 'SIPP', ocf: 0.22, contribution: 1500 },
  { ticker: 'VWRP', value: 100000, wrapper: 'ISA', ocf: 0.22 },
  { ticker: 'CSH2', value: 20000, wrapper: 'SIPP', ocf: 0.10 }
];

describe('multi-asset funds split by the catalogue mix', () => {
  it('a LifeStrategy 80 counts as 80% shares and 20% bonds', () => {
    const t = tagPortfolio([{ ticker: 'VLS80', value: 100000, wrapper: 'SIPP' }]);
    expect(t.tagged.length).toBe(2);
    expect(Math.round(t.buckets.shares)).toBe(80000);
    expect(Math.round(t.buckets.bonds)).toBe(20000);
    expect(t.untagged).toEqual([]);
  });
  it('an explicit mix on the holding is honoured, weights normalised', () => {
    const t = tagPortfolio([{ ticker: 'XYZ', value: 1000, mix: { worldGrowth: 3, globalAggHedged: 1 } }]);
    expect(Math.round(t.buckets.shares)).toBe(750);
    expect(Math.round(t.buckets.bonds)).toBe(250);
  });
  it('a plain single-class ticker is untouched', () => {
    const t = tagPortfolio([{ ticker: 'VWRP', value: 500 }]);
    expect(t.tagged.length).toBe(1);
    expect(t.buckets.shares).toBe(500);
  });
});

describe('proportions — tickers in, proportions modelled', () => {
  const p = proportions(ledger);
  it('rolls every wrapper up to bucket fractions and wrapper totals', () => {
    expect(p.total).toBe(420000);
    expect(p.byWrapper).toEqual({ SIPP: 320000, ISA: 100000, GIA: 0, CASH: 0 });
    expect(Math.round(p.buckets.shares * 100)).toBe(81);   // 240k + 100k of 420k
    expect(Math.round(p.buckets.bonds * 100)).toBe(14);    // 60k
    expect(Math.round(p.buckets.cash * 100)).toBe(5);      // 20k
    expect(Math.abs(p.buckets.shares + p.buckets.bonds + p.buckets.diversifiers + p.buckets.cash - 1)).toBeLessThan(1e-9);
  });
  it('costs are value-weighted and the expected real return is net of CPI and cost', () => {
    expect(p.weightedOcf).toBeCloseTo((300000 * 0.0022 + 100000 * 0.0022 + 20000 * 0.001) / 420000, 6);
    expect(p.expectedReal).toBeCloseTo(p.expectedNominal - ASSUMED_CPI - p.weightedOcf, 9);
    expect(p.expectedReal).toBeGreaterThan(0.02);
    expect(p.expectedReal).toBeLessThan(0.06);
  });
  it('contributions go where the destination holding sits', () => {
    expect(p.contributions.monthly).toBe(1500);
    expect(Math.round(p.contributions.byBucket.shares * 100)).toBe(80);
    expect(p.contributions.byWrapper.SIPP).toBe(1500);
  });
  it('reads as a sentence; pension pot = SIPP-wrapped holdings', () => {
    expect(describeMix(p)).toMatch(/81% shares · 14% bonds · 5% cash; cost 0\.2\d%\/yr; about \d\.\d% a year real/);
    expect(pensionPotFromHoldings(ledger)).toBe(320000);
    expect(describeMix(proportions([]))).toBe('No holdings entered yet.');
  });
  // retaken in 7.12.0 round 3 (decision 4): a line nothing places counts as shares until the person says what it is
  it('a ticker nothing places counts as shares, not dropped', () => {
    const q = proportions([{ ticker: 'ZZZZ', value: 100 }]);
    expect(q.total).toBe(100);
    expect(q.buckets.shares).toBe(1);
    expect(q.untagged).toEqual([]);
  });
});

describe('projection at your own mix + a point on the path', () => {
  const rows = projectAccumulation({ currentAge: 58, retirementAge: 60, potNow: 320000, totalMonthly: 1875, mixRealReturn: 0.04 });
  it('adds a potMix column between the FCA bands when a mix return is given', () => {
    expect(rows[2].potMix).toBeGreaterThan(rows[2].potLow);
    expect(rows[2].potMix).toBeLessThan(rows[2].potHigh);
    expect(projectAccumulation({ currentAge: 58, retirementAge: 60, potNow: 1000, totalMonthly: 0 })[1].potMix).toBeUndefined();
  });
  it('potOnPath interpolates between yearly rows', () => {
    const mid = potOnPath(rows, 0.5, 'potMix');
    expect(mid).toBeGreaterThan(rows[0].potMix);
    expect(mid).toBeLessThan(rows[1].potMix);
    expect(potOnPath(rows, 9, 'potMix')).toBe(rows[2].potMix);   // clamped to the last row
    expect(potOnPath([], 1)).toBeNull();
  });
});

describe('the locked accumulation path in the plan document, and the saver\'s where-am-I', () => {
  const NOW = new Date(2026, 8, 10);
  // The Stress settings carry a DIFFERENT list as taggedFunds (the funds to test) and pot floors: neither may be read as holdings.
  const settings = { currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60, taggedFunds: [{ ticker: 'VWRP', value: 999999, wrapper: 'SIPP' }], equityMin: 500000, bondMin: 200000, cashTarget: 50000, baseSalary: 40000, duration: 30, incomeShape: 'phases', incomeSteps: [{ fromAge: 60, amount: 40000 }] };
  const accumulation = { netMonthly: 1200, salary: 60000, schemeType: 'ras', employerMonthly: 375 };
  const holdings = { version: 1, updatedAt: '2026-09-10', source: 'typed', offerDismissed: false, lines: ledger };
  it('buildAccumulationPath: two years, from the SIPP holdings, at the ledger\'s mix', () => {
    const t = deriveTiming(settings, NOW);
    const a = buildAccumulationPath({ settings, timing: t, accumulation, holdings });
    expect(a.years).toBe(2);
    expect(a.potNow).toBe(320000);
    expect(a.potSource).toBe('holdings');
    expect(a.totalMonthly).toBeGreaterThan(1500);      // gross-up of £1,200 net plus employer £375
    expect(a.path.length).toBe(3);
    expect(a.path[2].potMix).toBeGreaterThan(320000);
    expect(a.mixText).toMatch(/shares/);
    expect(buildAccumulationPath({ settings, timing: t, accumulation, holdings: ledger }).potNow).toBe(320000);   // lines alone work too
  });
  it('the tested pots are NOT holdings (6.13.0): no record and no pot today → potNow null, empty path; pot today is the fallback', () => {
    const t = deriveTiming(settings, NOW);
    const none = buildAccumulationPath({ settings, timing: t, accumulation });
    expect(none.potNow).toBeNull();
    expect(none.path).toEqual([]);
    expect(none.totalMonthly).toBeGreaterThan(1500);   // contributions are still known
    const fromAcc = buildAccumulationPath({ settings, timing: t, accumulation: { ...accumulation, potNow: 250000 } });
    expect(fromAcc.potNow).toBe(250000);
    expect(fromAcc.potSource).toBe('accumulation');
    expect(fromAcc.path[0].potMix).toBeUndefined();    // no mix without holdings
  });
  it('no path for someone already retired', () => {
    expect(buildAccumulationPath({ settings: { ...settings, retired: true, retireAge: null }, timing: deriveTiming({ ...settings, retired: true, retireAge: null }, NOW), accumulation, holdings })).toBeNull();
  });
  it('whereAmI reads the latest pot record against the path', () => {
    const doc = buildPlanDocument({ planName: 'Sam Example', settings, p: null, r: null, accumulation, holdings, lockedAt: NOW.toISOString(), now: NOW });
    expect(doc.accumulation.path.length).toBe(3);
    expect(doc.holdingsAtLock.lines.length).toBe(3);
    const later = new Date(2027, 8, 10);   // a year on
    const w = whereAmI(doc, { today: later, accHistory: [{ date: '2027-09', sipp: 380000, isa: 110000, total: 490000 }] });
    expect(w.beforeStart).toBe(true);
    expect(w.saving.monthsToGo).toBe(12);   // to the month work stops, September 2028 (58 in September 2026, stops at 60), as the chip counts
    expect(w.saving.actual).toBe(380000);
    expect(w.saving.expected).toBeGreaterThan(320000);
    expect(['below the locked path', 'on or above the locked path', 'above the strong line', 'below the cautious line']).toContain(w.saving.band);
    const h = whereAmIHtml(w);
    expect(h).toContain('to go');
    expect(h).toContain('£380,000');
    expect(h).toContain('locked path');
  });
  it('without a record it says one can be recorded; today\'s holdings record stands in when passed', () => {
    const doc = buildPlanDocument({ planName: 'Sam Example', settings, accumulation, holdings, lockedAt: NOW.toISOString(), now: NOW });
    const w = whereAmI(doc, { today: new Date(2027, 0, 10) });
    expect(w.saving.actual).toBeNull();
    expect(whereAmIHtml(w)).toMatch(/You can record this month's pot on the Saving tab, and it is set against the path then\./);   // (7.36.0) told, never asked
    const w2 = whereAmI(doc, { today: new Date(2027, 0, 10), holdings: { ...holdings, updatedAt: '2027-01-05', lines: [{ ticker: 'VLS80', value: 350000, wrapper: 'SIPP' }] } });
    expect(w2.saving.actual).toBe(350000);
    expect(w2.saving.actualSource).toBe('holdings');
    expect(w2.saving.recordedAt).toBe('2027-01-05');
    expect(whereAmIHtml(w2)).toContain('saved amounts as of 5 January 2027');   // UK words, never an ISO stamp (ukDates.js)
  });
  it('locked with no pot on record: the strip and the document ask for the pot instead of comparing with nothing', () => {
    const doc = buildPlanDocument({ planName: 'Sam Example', settings, accumulation, lockedAt: NOW.toISOString(), now: NOW });
    expect(doc.accumulation.potNow).toBeNull();
    const w = whereAmI(doc, { today: new Date(2027, 0, 10) });
    expect(w.saving.pathMissing).toBe(true);
    expect(w.saving.expected).toBeNull();
    expect(whereAmIHtml(w)).toMatch(/locked before it had a pension figure to draw a saving path from/);   // retaken in 7.12.0: said as what happened
    const w2 = whereAmI(doc, { today: new Date(2027, 0, 10), holdings: ledger });
    expect(w2.saving.actual).toBe(320000);
    expect(whereAmIHtml(w2)).toContain('£320,000');
  });
});
