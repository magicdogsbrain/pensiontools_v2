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
    expect(h).toContain(short + ' of ' + r.survivedMc.length + ' futures fell short before the plan ended');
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

// ---- 7.13.0 fix round: one title, and a plan still saving names both figures ------------------------------------------
import { verdictBlockView, UNDER_HEROES_TITLE } from '../src/ui/oneAnswerView.js';
import { savingNoteHtml } from '../src/ui/stressResultView.js';
import { unmarked } from '../src/reading/mark.js';
import { lifeOfSettings } from '../src/answers/plan/life.js';

describe('the full card says its question once; a saving plan names both figures under the big ones', () => {
  // Pat, made up: stops at 60, a middling pot at the stop of £428,000; 1 of 20 futures fails late; the saver run gives 0.85
  const LIFE = lifeOfSettings({ currentAge: 52, currentAgeAsOf: '2026-05-01' }, new Date(2026, 10, 17, 12), { startAge: 60 });
  const PS = { startAge: 60, durationYears: 35, spAnnual: 11973, spStartYear: 8, pot: 428000 };
  const survivedMc = Array.from({ length: 20 }, (_, i) => i >= 1);
  const run = { strategyId: 'pots-and-valves', affordable: true, ruin: { mc: 5, hist: 0 }, n: { mc: 20, hist: 705 }, coverage: 99.7, worst12: { min: 25082, median: 28992 },
    terminal: { p10: 0, p50: 1047000, p90: 4158000 }, failAges: [], survivedMc, futuresMc: { headYear: survivedMc.map((ok, i) => (ok ? null : 30 + i)), failYear: [] } };
  const saving = { life: LIFE, level: 'balanced', savingChance: 0.85 };
  it('the weighted block under the big figures is headed by what it does, keeps "How careful?", and has no second question title', () => {
    const block = unmarked(verdictBlockView(run, PS, { ...saving, coverShown: true, underHeroes: true }));
    expect(block).toContain(UNDER_HEROES_TITLE + ', at Balanced');
    expect(block).not.toMatch(/Will your money last\? — /);
    expect(block).toMatch(/How careful\?/);
    const heroes = unmarked(heroesHtml(run, PS, saving));
    expect((heroes + block).match(/Will your money last\? — /g)).toHaveLength(1);
  });
  // (F2) the count is said where a sentence can hold it in every form it takes ("in every future we tried", "17 times in 20"):
  // never where a figure goes, which read "The in every future we tried below…" (tests/savingAndMovingTrue.test.js item 7)
  it('a plan still saving: "The 95% starts from £428,000 … The chance below also counts the saving years … 17 times in 20", and the old sentence is gone', () => {
    const note = unmarked(savingNoteHtml(run, PS, saving)).replace(/<[^>]+>/g, '');
    expect(note).toBe('The ' + pctText(95, 1, CHANCE_BARS) + ' starts from £428,000, the middling pot on the day work stops. The chance below also counts the saving years, each future saving its own pot, so the two can differ: counting them, the money lasts as long as you do 17 times in 20.');
    expect(verdictBlockView(run, PS, { ...saving, coverShown: true, underHeroes: true })).not.toMatch(/chance above|Everything below starts from/);
  });
  it('a plan already drawing gets no such line', () => {
    expect(savingNoteHtml(run, PS, { life: LIFE, level: 'balanced' })).toBe('');
    expect(savingNoteHtml(run, PS, {})).toBe('');
  });
});
