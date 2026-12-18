/**
 * The count beside closed years left unpaid (7.17.0 fix round; 7.36.0; 7.39.0). Since 7.39.0 the count itself holds every
 * future as falling short when the money outside the pension cannot pay the years before it opens (stressTest.js
 * closedYearsCount, tests/closedYearsCount.test.js): the sentence says no future pays in full and, leaving those years aside,
 * how many the way's own test pays to the end; one sentence beside it (PensionLock.closedYearsWords) says which tax years, by
 * about how much a month, and when the plan first takes from the pension. Made-up person: Alex, 30, stops at 50 with a
 * £30,000 ISA and seven closed years.
 */
import { describe, it, expect } from 'vitest';
import { fromHereOf } from '../src/services/FromHere.js';
import { fromHereHtml, closedShortWords, countSentenceOf } from '../src/ui/fromHereView.js';
import { getStressSettings, createSimulationConfigFromSettings } from '../src/storage/StressRepository.js';
import { planFromSettings } from '../src/strategies/stressTest.js';
import { closedYearsShort, shortYearsWords, closedYearsWords, closedShortYearsOf } from '../src/services/PensionLock.js';
import { deriveTiming } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const s = (() => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
    retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 30000 };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
})();
const p = planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
// a result read as the page reads it: ten futures, none ran out (a plan with no closed year short, or before 7.39.0)
const r = { affordable: true, ruin: { mc: 0, hist: 0 }, survivedMc: Array(10).fill(true), futuresMc: { failYear: Array(10).fill(null) }, n: { mc: 10, hist: 0 } };
// the same ten futures as the one count reads them (closedYearsCount): every one short in the first short closed year, and
// leaving those years aside 7 paid to the end and 3 short later
const fy0 = closedShortYearsOf(p.pensionLock)[0].y;
const rc = { ...r, ruin: { mc: 100, hist: 0 }, survivedMc: Array(10).fill(false), futuresMc: { failYear: Array(10).fill(fy0), afterOpen: [null, null, null, null, null, null, null, 30, 31, 35] } };

describe('the count, beside closed years left unpaid', () => {
  it('Alex\'s closed years are short (the home\'s reading), and the page says so beside the count with the same figures', () => {
    const short = closedYearsShort(p.pensionLock);
    expect(short).not.toBeNull();
    const d = fromHereOf(rc, p);
    expect(d.short).toBe(10);                                        // the count itself: none pays in full (7.39.0)
    expect(d.full).toBe(0);
    expect(d.aside).toEqual({ full: 7, short: 3 });                  // two counts that differ, said apart
    expect(countSentenceOf(d)).toMatch(/^Of 10 futures, none pays in full for all \d+ years, as none pays the years before your pension opens in full\. Leaving those years aside, 7 keep paying from your pension to the end; 3 fall short later\.$/);
    expect(countSentenceOf({ ...d, aside: { full: 10, short: 0 } })).toMatch(/Leaving those years aside, every one keeps paying from your pension to the end\.$/);
    expect(d.closedShort).toEqual({ age: 57, amount: short.perYear, years: shortYearsWords(short), words: closedYearsWords(p.pensionLock) });
    const w = closedShortWords(d);
    expect(w).toBe(closedYearsWords(p.pensionLock));                 // the one sentence (PensionLock), never a second
    expect(w).toContain(shortYearsWords(short) + ' are not paid in full, by £' + short.perMonth.toLocaleString('en-GB') + ' a month on average.');
    expect(w).toMatch(/ Your plan first takes from your pension in [A-Z][a-z]+ \d{4}\.$/);   // (7.39.0) the month it first takes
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
