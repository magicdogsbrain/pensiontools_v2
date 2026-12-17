/**
 * (7.35.0) One count of the futures that fall short, and one way of saying a chance, on every page.
 *
 *   1. On a plan still saving whose way buys its income at the stop, the futures that fall short are the count's: those whose
 *      pots cannot buy the way, and those that bought it and fell short later, add up to it; how short the later ones are is
 *      said of them, never of "the N futures that fall short" with another N. The engine's report of how short each future
 *      was (futuresMc.shortBy) is the way's own walk: a life that cannot buy the way never walked it, so it has none.
 *   2. A chance is said one way (OneAnswer.chancePct: one decimal place), on the Review, the Stress tester and From here.
 * Jo is the made-up ladder saver of the browser journey e2e/planner-ladder-saver-pot.spec.js. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { asRead } from './helpers/joOneAnswer.js';
import { reviewPage } from './helpers/joHeld.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { failureYearsOf } from '../src/services/FutureTiming.js';
import { chancePct } from '../src/services/OneAnswer.js';
import { heroesHtml } from '../src/ui/stressResultView.js';
import { fromHereHtml, howShortWords, shortTimingWords } from '../src/ui/fromHereView.js';

const NOW = new Date('2057-12-10T10:00:00.000Z');
const jo = () => asRead(JSON.parse(readFileSync('e2e/fixtures/ladder-saver/jo.json', 'utf8')), NOW);
const build = (s) => enginePlanOf({ settings: s, now: NOW.toISOString() });
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const n0 = (n) => n.toLocaleString('en-GB');

function joRun() {
  const plan = jo();
  const T = testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build });
  const p = build(T.settings);
  return { plan, p, r: stressTestStrategy(T.settings.strategyId, p) };
}

describe('1. one count of the futures that fall short', () => {
  const { p, r } = joRun();
  const d = fromHereOf(r, p);
  it('the engine: a life that cannot buy the way has no report of how short it was; every report is of a future the count says falls short', () => {
    expect(r.lives.cannotBuy).toBeGreaterThan(0);
    const fy = failureYearsOf(r, d.years);
    const reported = r.futuresMc.shortBy.map((x, i) => (Array.isArray(x) ? i : -1)).filter((i) => i >= 0);
    expect(reported.every((i) => fy[i] != null)).toBe(true);
    expect(reported.length).toBe(d.timing.bought.short);
  });
  it('the parts add up to the count: could not buy it + bought it and fell short later = the futures that fall short', () => {
    const b = d.timing.bought;
    expect(b.cannot + b.short).toBe(d.short);
    const H = d.howShort;
    expect((H.back ? H.back.n : 0) + (H.stay ? H.stay.n : 0)).toBe(b.short);
    const w = howShortWords(d);
    expect(w.startsWith('Of the ' + n0(b.short) + ' futures that bought it and fell short later, ')).toBe(true);
    expect(shortTimingWords(d, { review: true })).toContain('The other ' + n0(b.short) + ' bought it and fell short later');
  });
  it('the Review and From here say no other number of "the futures that fall short"', async () => {
    const R = await reviewPage(jo(), { now: NOW });
    const L = R.rv.lasts;
    const counts = [...R.text.matchAll(/Of the ([\d,]+) futures that (fall short|bought it and fell short later)/g)].map((m) => [m[2], +m[1].replace(/,/g, '')]);
    expect(counts.length).toBeGreaterThan(0);
    for (const [kind, n] of counts) expect(n, kind).toBe(kind === 'fall short' ? L.short : L.timing.bought.short);
    expect(R.text).toContain(n0(L.short) + ' fall short.');
    expect(R.text).toContain('in ' + n0(L.timing.bought.cannot) + ' of them, the pots when work stops are not enough to buy this way of drawing');
    expect(R.text).toContain('The other ' + n0(L.timing.bought.short) + ' bought it and fell short later');
    const F = text(fromHereHtml(d));
    for (const m of F.matchAll(/Of the ([\d,]+) futures that (fall short|bought it and fell short later)/g)) expect(+m[1].replace(/,/g, '')).toBe(m[2] === 'fall short' ? d.short : d.timing.bought.short);
  }, 900_000);
});

describe('2. a chance said one way', () => {
  it('one decimal place, never rounded across a verdict line', () => {
    expect(chancePct(81)).toBe('81.0%');
    expect(chancePct(81.25)).toBe('81.3%');
    expect(chancePct(89.96)).toBe('89.96%');
    expect(chancePct(100)).toBe('100%');
  });
  it('Jo: the Stress tester\'s headline, From here and the Review say the same share for the same count', async () => {
    const { p, r } = joRun();
    const d = fromHereOf(r, p);
    const said = chancePct(d.chance);
    expect(text(heroesHtml(r, p))).toContain(said + ' chance');
    expect(text(fromHereHtml(d))).toContain('That is ' + said + ' of the futures');
    const R = await reviewPage(jo(), { now: NOW });
    expect(R.text).toContain('That is ' + chancePct(R.rv.lasts.chance) + ' of the futures');
  }, 900_000);
  it('the pages say a chance through the one formatter: none rounds it to a whole number', () => {
    for (const f of ['src/ui/reviewView.js', 'src/ui/stressResultView.js', 'src/ui/fromHereView.js', 'src/ui/thisPeriodView.js', 'src/ui/oneAnswerView.js', 'src/ui/boughtView.js', 'src/answers/plan/lasts.js', 'src/answers/plan/way.js', 'src/services/Review.js']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/pctText\([^;]*?, 1, CHANCE_BARS\)/);
      // the ranking's share on the Stress tester; the old verdict block (an old document, word for word) keeps its own
      expect(src.split('pctText(sr, 0, CHANCE_BARS)').join(''), f).not.toMatch(/pctText\([^;]*?, 0, CHANCE_BARS\)/);
    }
  });
});
