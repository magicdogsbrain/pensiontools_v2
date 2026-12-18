/**
 * The Strategies pages' count (the note list, D): Buckets in order and Pots and valves lead with the one count's own words
 * (src/ui/strategyCountWords.js, through fromHereView.js countSentenceOf), never "Ran out in X% of futures". Made-up Alex, 30, who
 * stops at 50 with a £30,000 ISA and seven years before his pension opens, as tests/closedShortCount.test.js builds him.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strategyCountLeadHtml } from '../src/ui/strategyCountWords.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { countSentenceOf, closedShortWords } from '../src/ui/fromHereView.js';
import { getStressSettings, createSimulationConfigFromSettings } from '../src/storage/StressRepository.js';
import { planFromSettings } from '../src/strategies/stressTest.js';
import { closedShortYearsOf } from '../src/services/PensionLock.js';
import { deriveTiming } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const s = (() => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
    retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 30000 };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
})();
const p = planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
const fy0 = closedShortYearsOf(p.pensionLock)[0].y;
// ten futures, each short in the first closed year not paid in full; leaving those years aside 7 paid to the end, 3 short later
const rc = { affordable: true, ruin: { mc: 100, hist: 0 }, survivedMc: Array(10).fill(false), futuresMc: { failYear: Array(10).fill(fy0), afterOpen: [null, null, null, null, null, null, null, 30, 31, 35] }, n: { mc: 10, hist: 0 } };
const rich = { ...s, isaBalance: 400000 };
const p2 = planFromSettings(rich, createSimulationConfigFromSettings({}, rich, NOW), { now: NOW, startAge: +rich.shapeAgeNow });
// ten futures, 8 paid to the end, 2 short (in years 30 and 33)
const r2 = { affordable: true, ruin: { mc: 20, hist: 3 }, survivedMc: [true, true, true, true, true, true, true, true, false, false], futuresMc: { failYear: [null, null, null, null, null, null, null, null, 30, 33] }, n: { mc: 10, hist: 50 } };

describe('the count a Strategies page leads with', () => {
  it('years before the pension opens not paid: the one count\'s sentence and which years, never "ran out"', () => {
    const h = strategyCountLeadHtml(rc, p, { hist: '0%', failAge: 81 });
    const d = fromHereOf(rc, p);
    expect(h).toBe('<strong>' + countSentenceOf(d) + '</strong> ' + closedShortWords(d) + ' In the real histories, 0% fall short.');
    expect(h).toMatch(/^<strong>Of 10 futures, none pays in full for all 40 years, as none pays the years before your pension opens in full\. Leaving those years aside, 7 keep paying from your pension to the end; 3 fall short later\.<\/strong> /);
    expect(h).not.toMatch(/ran out|worst tenth/i);   // the worst tenth's age is not said beside years the money did not run out in
  });
  it('a plan whose closed years are paid: the count, the real histories and the worst tenth\'s age', () => {
    expect(strategyCountLeadHtml(r2, p2, { hist: '3%', failAge: 79.6 })).toBe('<strong>Of 10 futures, 8 pay in full for all 40 years; 2 fall short.</strong> In the real histories, 3% fall short; the worst tenth of the futures that fall short do so by 80.');
    expect(strategyCountLeadHtml(r2, p2, { hist: '3%' })).toBe('<strong>Of 10 futures, 8 pay in full for all 40 years; 2 fall short.</strong> In the real histories, 3% fall short.');
  });
  it('no count: nothing', () => { expect(strategyCountLeadHtml(null, p)).toBe(null); });
  it('the two pages say it, and keep no "Ran out in" of their own', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).not.toMatch(/'<strong>Ran out in ' \+ pctText\(r\.ruin\.mc/);
    // the three Strategies pages, and the Stress tester's Pots & Valves, Buckets and (7.44.0) bought-years-then-invested cards
    expect(html.match(/strategyCountLeadHtml\(r, p, \{/g)).toHaveLength(6);
    expect(html).not.toMatch(/ran out before the horizon in <strong>' \+ pctText\(ruinMc, 1, RUIN_BARS\) \+ ' of '|the money ran out before the horizon/);
  });
});
