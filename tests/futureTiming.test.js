/**
 * When the futures fall short (src/services/FutureTiming.js, 7.13.0): a read-out of the one test's own result.
 *   - the still-going line starts at 100 and ends at the headline chance (100 − r.ruin.mc), for every strategy;
 *   - the worst future is the smallest fail year (the whole plan when none fell short);
 *   - the counts add up: the bars sum to the number that fell short, which is the headline's;
 *   - percentiles on a hand-made array; the middle, bad and good cases are r.terminal's own.
 * The plan is fictional (Alex, 60, retiring on a made-up pot).
 */
import { describe, it, expect } from 'vitest';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { createSimulationConfigFromSettings, getStressSettings } from '../src/storage/StressRepository.js';
import { STRATEGY_IDS } from '../src/strategies/registry.js';
import { failureYearsOf, stillGoingOf, worstFutureOf, shortfallTimingOf, terminalRangeOf, headlineChanceOf, futureCountOf } from '../src/services/FutureTiming.js';

const ALEX = { ...getStressSettings(), equityMin: 300000, bondMin: 80000, cashTarget: 20000, isaBalance: 10000, baseSalary: 30000, duration: 33, shapeAgeNow: 62, currentAge: 62, statePension: 11973, statePensionYear: 5, configured: true };
const NOW = new Date('2026-10-01T12:00:00Z');
function run(s, id) {
  const cfg = createSimulationConfigFromSettings({}, s);
  const p = planFromSettings(s, cfg, { now: NOW });
  p.mcRuns = 60; p.stride = 24;
  return { p, r: stressTestStrategy(id, p) };
}

describe('the still-going line and the counts, on every strategy\'s own result', () => {
  for (const id of Object.values(STRATEGY_IDS)) {
    it(id, () => {
      const { p, r } = run(ALEX, id);
      if (!r.affordable) return;
      const N = p.durationYears;
      const s = stillGoingOf(r, N);
      expect(s).toHaveLength(N + 1);
      expect(s[0]).toBe(100);
      expect(s[N]).toBeCloseTo(headlineChanceOf(r), 9);
      for (let y = 1; y <= N; y++) expect(s[y]).toBeLessThanOrEqual(s[y - 1]);
      const t = shortfallTimingOf(r, N, p.startAge);
      expect(t.n).toBe(futureCountOf(r));
      expect(t.byYear.reduce((a, b) => a + b, 0)).toBe(t.short);
      expect(Math.round(t.n * r.ruin.mc / 100)).toBe(t.short);
      const ys = failureYearsOf(r, N).filter((y) => y != null);
      expect(worstFutureOf(r, N).years).toBe(ys.length ? Math.min(...ys) : N);
      const range = terminalRangeOf(r);
      if (range && r.terminal) { expect(range.p50).toBe(r.terminal.p50); expect(range.p10).toBeCloseTo(r.terminal.p10, 6); expect(range.p90).toBeCloseTo(r.terminal.p90, 6); }
    });
  }
});

describe('hand-made results', () => {
  const made = (failYear, extra = {}) => ({ ruin: { mc: 100 * failYear.filter((y) => y != null).length / failYear.length }, survivedMc: failYear.map((y) => y == null), futuresMc: { failYear, terminal: failYear.map(() => 0) }, n: { mc: failYear.length }, ...extra });
  it('the worst future is the smallest fail year; none fell short: the whole plan', () => {
    expect(worstFutureOf(made([null, 7, 3, null, 12]), 20)).toMatchObject({ years: 3, of: 20 });
    expect(worstFutureOf(made([null, null]), 20)).toMatchObject({ years: 20, p10Years: 20 });
  });
  it('still going, year by year, from the fail years', () => {
    expect(stillGoingOf(made([null, 1, 3, null]), 4)).toEqual([100, 100, 75, 75, 50]);
  });
  it('a future that fell short with no year recorded counts in the last year; (7.39.0) a year before the pension opens that is short is where each future first falls short', () => {
    const r = { ruin: { mc: 50 }, survivedMc: [true, false], futuresMc: { failYear: [2, null] }, n: { mc: 2 } };
    expect(failureYearsOf(r, 10)).toEqual([null, 9]);
    // stressTest closedYearsCount: every future short in year 1; the way's own year once the pension opens is afterOpen, never the count's
    const closed = { ruin: { mc: 100 }, survivedMc: [false, false], futuresMc: { failYear: [1, 1], afterOpen: [null, 6] }, n: { mc: 2 } };
    expect(failureYearsOf(closed, 10)).toEqual([1, 1]);
    expect(stillGoingOf(closed, 10)[10]).toBe(0);
    expect(stillGoingOf(closed, 10)[1]).toBe(100);
    expect(stillGoingOf(closed, 10)[2]).toBe(0);
  });
  it('timing: earliest, middle, average years lasted, early or late', () => {
    const t = shortfallTimingOf(made([null, 2, 4, 6, 18, null, null, null]), 20, 60);
    expect(t).toMatchObject({ n: 8, short: 4, earliest: 2, middle: 4, meanLasted: 7.5, early: true, ages: { earliest: 62, middle: 64 } });
    expect(t.byYear[2] + t.byYear[4] + t.byYear[6] + t.byYear[18]).toBe(4);
    expect(shortfallTimingOf(made([15, 17, 19, null]), 20, 60).early).toBe(false);
  });
  it('percentiles on a hand-made array, the test\'s own rule (sorted, floor of q × n)', () => {
    const terminal = Array.from({ length: 100 }, (_, i) => (99 - i) * 1000);
    const r = { futuresMc: { terminal, failYear: terminal.map(() => null) }, terminal: { p10: 10000, p50: 50000, p90: 90000 } };
    expect(terminalRangeOf(r)).toEqual({ p5: 5000, p10: 10000, p25: 25000, p50: 50000, p75: 75000, p90: 90000, p95: 95000 });
    // a windfall added to r.terminal after the futures were read moves the whole range by the same amount
    const moved = { ...r, terminal: { p10: 12000, p50: 52000, p90: 92000 } };
    expect(terminalRangeOf(moved)).toEqual({ p5: 7000, p10: 12000, p25: 27000, p50: 52000, p75: 77000, p90: 92000, p95: 97000 });
  });
});
