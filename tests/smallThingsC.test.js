/**
 * Small things (C), made-up plans only:
 *   - Try a strategy's years box takes one year and up: a plan with fewer than five years left can try the years it has (until
 *     now the box's least was 5 and the copy ran at least 5 years whatever was typed);
 *   - a gilt ladder plan's lump sum expected later: the plan document's table that lists it says, once, how the plan counts it
 *     (cash that keeps pace with prices from the year it arrives, whatever account it arrives in: PlanNeed.applyWindfallsToNeed).
 * (The short gilt's rest is in tests/shortGiltWorth.test.js; Try the bad years with no years left in tests/planLastYearWords.test.js.)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { trySettingsOf, TRY_YEARS } from '../src/answers/plan/lastsRun.js';
import { getStressSettings } from '../src/storage/StressRepository.js';
import { ladderLumpWords, LADDER_LUMP_WORDS, planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { joPlan } from './helpers/joOneAnswer.js';
import { alexStopLocked } from './helpers/alexFromStop.js';

describe('Try a strategy: one year and up', () => {
  const s = { ...getStressSettings(), duration: 30 };
  it('three years typed runs three years (it ran five); the box takes 1 to 45', () => {
    expect(TRY_YEARS).toEqual({ min: 1, max: 45 });
    expect(trySettingsOf(s, { years: 3 }).duration).toBe(3);
    expect(trySettingsOf(s, { years: 1 }).duration).toBe(1);
    expect(trySettingsOf(s, { years: 60 }).duration).toBe(45);
    expect(trySettingsOf(s, { years: 12 }).duration).toBe(12);
    expect(readFileSync('index.html', 'utf8')).toContain('<input type="number" id="tryYears" min="1" max="45">');
  });
});

describe('a gilt ladder plan\'s lump sum expected later, said once where it is listed', () => {
  it('Jo (Gilt ladder + rotation, money from a relative in 2029/30): the sentence, once; Alex on Pots & Valves: none', () => {
    const jo = joPlan();
    const d = jo.planDocument;
    expect(d.timeline.some((x) => x.lumpIn && x.lumpIn.length)).toBe(true);
    expect(ladderLumpWords(d)).toBe(LADDER_LUMP_WORDS);
    expect(LADDER_LUMP_WORDS).not.toMatch(/\bshould\b|\bmust\b/i);
    expect(ladderLumpWords(alexStopLocked().planDocument)).toBe('');
    expect(ladderLumpWords({ strategy: { id: 'full-il-gilt' }, timeline: [{ y: 0, lumpIn: [] }] })).toBe('');
  });
  it('the plan document says it under its table, once', () => {
    const html = planDocumentHtml(joPlan().planDocument, {});
    expect(html.split(LADDER_LUMP_WORDS).length - 1).toBe(1);
  });
});
