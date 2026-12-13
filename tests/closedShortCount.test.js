/**
 * The count beside closed years left unpaid (7.17.0 fix round): the test counts a future as falling short only when the
 * pension runs out (SimulationEngine: a closed month the money outside the pension cannot pay is a cut, never a run-out),
 * so where the count is said for a plan whose closed years leave income unpaid, one sentence beside it says how much a year,
 * in which years, and what the count counts. Words only: no count moves. Made-up person: Alex, 30, stops at 50 with a
 * £30,000 ISA and seven closed years.
 */
import { describe, it, expect } from 'vitest';
import { fromHereOf } from '../src/services/FromHere.js';
import { fromHereHtml, closedShortWords, countSentenceOf } from '../src/ui/fromHereView.js';
import { getStressSettings, createSimulationConfigFromSettings } from '../src/storage/StressRepository.js';
import { planFromSettings } from '../src/strategies/stressTest.js';
import { closedYearsShort, shortYearsWords } from '../src/services/PensionLock.js';
import { deriveTiming } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const s = (() => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
    retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 30000 };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
})();
const p = planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
// a result read as the page reads it: ten futures, none ran out
const r = { affordable: true, ruin: { mc: 0, hist: 0 }, survivedMc: Array(10).fill(true), futuresMc: { failYear: Array(10).fill(null) }, n: { mc: 10, hist: 0 } };

describe('the count, beside closed years left unpaid', () => {
  it('Alex\'s closed years are short (the home\'s reading), and the page says so beside the count with the same figures', () => {
    const short = closedYearsShort(p.pensionLock);
    expect(short).not.toBeNull();
    const d = fromHereOf(r, p);
    expect(d.short).toBe(0);                                         // the count itself: nothing moved
    expect(countSentenceOf(d)).toMatch(/every one pays in full/);
    expect(d.closedShort).toEqual({ age: 57, amount: short.perYear, years: shortYearsWords(short) });
    const w = closedShortWords(d);
    expect(w).toContain('£' + short.perYear.toLocaleString('en-GB') + ' a year in ' + shortYearsWords(short));
    expect(w).toMatch(/this count is of your pension not running out/);
    expect(w).not.toMatch(/should|must/i);
    expect(fromHereHtml(d)).toContain('data-fh-closed-short="1"');
  });
  it('a plan whose closed years are paid (or with none) says nothing more', () => {
    const rich = { ...s, isaBalance: 400000 };
    const p2 = planFromSettings(rich, createSimulationConfigFromSettings({}, rich, NOW), { now: NOW, startAge: +rich.shapeAgeNow });
    const d = fromHereOf(r, p2);
    expect(d.closedShort).toBeNull();
    expect(closedShortWords(d)).toBe('');
    expect(fromHereHtml(d)).not.toContain('data-fh-closed-short');
  });
});
