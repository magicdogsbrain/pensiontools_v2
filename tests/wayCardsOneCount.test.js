/**
 * The Stress tester's way cards, its card table, "Why it might fall short" and the compare table's "What can go wrong" cell say
 * the one count's words (src/ui/strategyCountWords.js, on src/ui/fromHereView.js countSentenceOf), never "ran out of money" or
 * "running out" where a year was not paid in full. Where the only years not paid in full are those before a pension opens, the
 * money did not run out: they say so, with why. A way with its own true word keeps it (a lean year; a cut).
 *
 * Made up: Sam, 52, £97,094 in an ISA that pays the months before the pension opens at 57 in August 2031 but not all of
 * 2031/32 (tests/oneClock/pensionOpensMonth.test.js case c, by hand: every future falls short in 2031/32 alone); Pat, 62, a
 * pot drawn hard enough that some futures fall short later in life.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getStressSettings, createSimulationConfigFromSettings } from '../src/storage/StressRepository.js';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { countSentenceOf, closedShortWords } from '../src/ui/fromHereView.js';
import { strategyCountLeadHtml, wayShortWords } from '../src/ui/strategyCountWords.js';
import { whyShortHtml, CLOSED_WHY } from '../src/ui/stressResultView.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const planOf = (s) => planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
const withAge = (x) => ({ ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow });
const SAM = withAge({ ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 52, currentAgeAsOf: '2026-12-13', spStartDate: '1 August 2041', spWeeklyAmount: 230, statePension: 11960,
  retired: true, duration: 43, baseSalary: 24000, isaBalance: 97094, equityMin: 280000, bondMin: 90000, cashTarget: 30000 });
const PAT = { ...getStressSettings(), equityMin: 300000, bondMin: 80000, cashTarget: 20000, isaBalance: 10000, baseSalary: 30000, duration: 33, shapeAgeNow: 62, currentAge: 62, statePension: 11973, statePensionYear: 5, configured: true };

describe('the only years not paid in full are before the pension opens', () => {
  for (const way of ['pots-and-valves', 'buckets-in-order']) {
    const p = planOf({ ...SAM, strategyId: way });
    const r = stressTestStrategy(way, { ...p, mcRuns: 40, stride: 12 });
    const d = fromHereOf(r, p);
    it(way + ': the card leads with the one count, and "Why it might fall short" says it, with why, never an age the money ran out by', () => {
      expect(r.ruin.mc).toBe(100);
      expect(d.closedShort).toBeTruthy();
      const lead = text(strategyCountLeadHtml(r, p, { hist: '0%' }));
      expect(lead).toContain(countSentenceOf(d));
      expect(lead).toContain('as none pays the years before your pension opens in full');
      expect(lead).toContain('the tax year 2031/32 is not paid in full');
      // the Stress tester's card says the count without which years (its head above says them once)
      const card = text(strategyCountLeadHtml(r, p, { hist: '0%', why: false }));
      expect(card).toContain(countSentenceOf(d));
      expect(card).not.toContain(closedShortWords(d));
      const why = text(whyShortHtml(r, p));
      expect(why).toContain(CLOSED_WHY);
      expect(why).not.toContain(closedShortWords(d));
      expect(why).not.toMatch(/ran out|run out|running out/i);
      expect(why).not.toMatch(/Half of them had done so before age/);
      expect(why).toMatch(/What you can try: you can test a lower income for the years before your pension opens/);
      expect(why).not.toMatch(/\byou should\b/i);
    });
    it(way + ': the compare table\'s cell says falling short and why', () => {
      expect(wayShortWords(r, p)).toBe('chance of falling short, as none pays the years before your pension opens in full');
    });
  }
});

describe('futures that fall short later in life', () => {
  const p = planFromSettings(PAT, createSimulationConfigFromSettings({}, PAT), { now: new Date('2026-10-01T12:00:00Z') });
  p.mcRuns = 80; p.stride = 24;
  const r = stressTestStrategy('pots-and-valves', p);
  it('the cell and the callout say fell short; no reason about a pension opening', () => {
    expect(r.ruin.mc).toBeGreaterThan(0);
    expect(wayShortWords(r, p)).toBe('chance of falling short');
    expect(wayShortWords(r, p, { bought: true })).toBe('chance of falling short (bought)');
    const why = text(whyShortHtml(r, p));
    expect(why).toMatch(/futures fell short before the plan ended\. Half of them had done so before age \d+/);
    expect(why).not.toMatch(/ran out of money/);
  });
});

describe('a way with its own true word keeps it; no cut "after undefined"', () => {
  it('a lean year, a cut after an age, and a run whose label has no age says falling short', () => {
    expect(wayShortWords({ strategyId: 'floor-and-flex', ruinLabel: 'x', signature: {} }, null)).toBe('chance of a lean year (>10% under the plan; bills always paid)');
    expect(wayShortWords({ strategyId: 'floor-to-age', ruinLabel: 'x', signature: { floorToAge: 80 } }, null)).toBe('chance of a cut after 80');
    expect(wayShortWords({ strategyId: 'gilt-rotation', ruinLabel: 'x', signature: { rotateCutAge: 75 } }, null)).toBe('chance of a cut after 75');
    // Pots & Valves with years before a pension opens not paid in full carries a label and no age: never "a cut after undefined"
    expect(wayShortWords({ strategyId: 'pots-and-valves', ruinLabel: 'chance a year is not paid in full, the years before the pension opens included', signature: {} }, null)).toBe('chance of falling short');
  });
});

describe('the shell says the one count\'s words (index.html)', () => {
  const src = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  it('no card, row or cell says "ran out of money" or "running out" for a share of futures', () => {
    expect(src).not.toContain('Ran out of money in');
    expect(src).not.toContain("'chance of running out");
    expect(src).not.toContain("'Chance of running out'");
  });
  it('the Pots & Valves and Buckets cards lead with the one count, the compare cell reads wayShortWords', () => {
    expect((src.match(/head = \(strategyCountLeadHtml\(r, p, \{ hist: pctText\(ruinH, 1\), esc: budEsc, why: false \}\) \|\| ''\)/g) || []).length).toBe(2);
    expect(src).toContain("wayShortWords(r, lockedOwn && lockedOwn.id === id ? lockedOwn.p : c.p,");
    expect(src).not.toContain("'chance of a cut after ' + (r.signature");
  });
});
