/**
 * The stress test result as it was in October, on today's test (src/ui/stressResultView.js, 7.13.0). Every figure on the
 * card is one the result `r` already holds: the plain chance is 100 − r.ruin.mc, the years funded r.coverage, the worst
 * future the smallest fail year, "typically left" r.terminal.p50 as the Left row says it, the cut futures the Income cuts
 * row's count; the still-going line ends at the plain chance. The plan is fictional (Sam, 62, a made-up pot drawn hard enough
 * that some futures fall short).
 */
import { describe, it, expect } from 'vitest';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { createSimulationConfigFromSettings, getStressSettings } from '../src/storage/StressRepository.js';
import { heroesHtml, reconcileHtml, whyShortHtml, tilesHtml, stillGoingHtml, moreDetailHtml, resultHeadOf, coverageOf } from '../src/ui/stressResultView.js';
import { cardToneOf, cutsRowHtml } from '../src/ui/oneAnswerView.js';
import { pctText, CHANCE_BARS, oneAnswer, leftText } from '../src/services/OneAnswer.js';
import { stillGoingOf, failureYearsOf } from '../src/services/FutureTiming.js';

const SAM = { ...getStressSettings(), equityMin: 300000, bondMin: 80000, cashTarget: 20000, isaBalance: 10000, baseSalary: 30000, duration: 33, shapeAgeNow: 62, currentAge: 62, statePension: 11973, statePensionYear: 5, configured: true };
const NOW = new Date('2026-10-01T12:00:00Z');
const run = (s, id = 'pots-and-valves') => {
  const cfg = createSimulationConfigFromSettings({}, s);
  const p = planFromSettings(s, cfg, { now: NOW });
  p.mcRuns = 80; p.stride = 24;
  return { p, r: stressTestStrategy(id, p) };
};
const { p, r } = run(SAM);
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the October result on today\'s test', () => {
  it('some futures fall short in this made-up plan (so every part shows)', () => {
    expect(r.ruin.mc).toBeGreaterThan(0);
    expect(r.ruin.mc).toBeLessThan(100);
  });
  it('the two big figures: the plain chance (100 − r.ruin.mc, the table\'s rounding) and r.coverage', () => {
    const h = heroesHtml(r, p, {});
    expect(h).toContain('>' + pctText(100 - r.ruin.mc, 1, CHANCE_BARS) + '<');
    expect(h).toContain(pctText(coverageOf(r)));
    expect(coverageOf(r)).toBe(r.coverage);
    expect(h).toContain('data-plain-chance="' + (100 - r.ruin.mc) + '"');
    expect(text(h)).toMatch(/chance your money lasts the whole plan, to age \d+/);
    expect(text(h)).toMatch(/of retirement years funded/);
    expect(h).not.toMatch(/Estrada|Kritzman/);
  });
  it('the title\'s word and colour agree with the card\'s tone (cardToneOf)', () => {
    const head = resultHeadOf(r, p, {});
    expect('alert-' + head.tone).toBe(cardToneOf(r, p, {}));
    expect(heroesHtml(r, p, {})).toContain('verdict verdict-' + head.tone);
    expect(heroesHtml(r, p, {})).toContain('Will your money last? — ' + head.word);
  });
  it('the reconciling sentence only when the plan is weighed', () => {
    expect(reconcileHtml(r, p, {})).toBe('');
    expect(reconcileHtml(r, p, { definition: {} })).toBe('');
  });
  it('the still-going chart ends at the plain chance; the worst-future tile is the smallest fail year', () => {
    const s = stillGoingOf(r, p.durationYears);
    expect(s[0]).toBe(100);
    expect(s[s.length - 1]).toBeCloseTo(100 - r.ruin.mc, 9);
    expect(stillGoingHtml(r, p)).toContain(pctText(100 - r.ruin.mc, 1, CHANCE_BARS) + ' at the end');
    const ys = failureYearsOf(r, p.durationYears).filter((y) => y != null);
    const min = Math.min(...r.futuresMc.failYear.filter((y) => y != null));
    expect(Math.min(...ys)).toBe(min);
    expect(tilesHtml(r, p)).toContain('data-worst-years="' + min + '"');
    expect(tilesHtml(r, p)).toContain(min + ' / ' + p.durationYears + ' yrs');
  });
  it('typically left is the Left row\'s figure; the cut futures are the Income cuts row\'s count', () => {
    const a = oneAnswer(r, p);
    expect(tilesHtml(r, p)).toContain(leftText(a.typicalLeft));
    const m = /income was cut in <strong>([\d,]+) of/.exec(cutsRowHtml(a));
    const shown = /data-cut-futures="(\d+)"/.exec(tilesHtml(r, p));
    expect(shown).not.toBe(null);
    expect(+shown[1]).toBe(m ? +m[1].replace(/,/g, '') : 0);
  });
  it('"Why it might fall short" and "What you can try" when futures fall short, worded as things to test', () => {
    const h = text(whyShortHtml(r, p));
    const short = r.futuresMc.failYear.filter((y) => y != null).length;
    expect(h).toContain(short + ' of ' + r.survivedMc.length + ' futures ran out of money');
    expect(h).toMatch(/Half of them had done so before age \d+; the earliest at \d+\./);
    expect(h).toMatch(/What you can try: you can test /);
    expect(h).not.toMatch(/\byou should\b|\brun-up\b/i);
    const none = { ...r, ruin: { ...r.ruin, mc: 0 }, survivedMc: r.survivedMc.map(() => true), futuresMc: { ...r.futuresMc, failYear: r.futuresMc.failYear.map(() => null) } };
    expect(whyShortHtml(none, p)).toBe('');
  });
  it('More detail: the worst real periods (ten, worst first), the range left, the card\'s rows, closed', () => {
    const h = moreDetailHtml(r, p, { rows: '<tr><td>x</td></tr>', after: '<p>one test</p>' });
    expect(h).toMatch(/^<details /);
    expect(h).not.toMatch(/<details[^>]* open/);
    expect((h.match(/<tr>/g) || []).length).toBeGreaterThanOrEqual(10);
    expect(h).toContain('unluckiest 5%');
    expect(h).toContain(leftText(r.terminal.p50));
    expect(h).toContain('<p>one test</p>');
  });
});
