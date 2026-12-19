/**
 * The count's words where a year's own money ran short and money held for later years paid it (a gilt ladder tested on what is
 * held): ONE sentence after the count, said in one place (src/ui/fromHereView.js countSentenceOf / oneFutureWords, on
 * services/FromHere.js laterOf), reading right for one, some, all and none. The assumption, in the list of what a held test
 * assumes. Every figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { countSentenceOf, oneFutureWords, laterWords } from '../src/ui/fromHereView.js';
import { laterOf } from '../src/services/FromHere.js';
import { heldCountedLines, takeCountedLines } from '../src/ui/reviewView.js';
import { ASSUMES } from '../src/services/AsHeldInput.js';
import { laterReportOf } from '../src/strategies/stressTest.js';

const TAIL = ' The test counts that year as paid; it leaves less for the later years.';
const d = (full, short, later, extra = {}) => ({ futures: full + short, full, short, years: 30, endAge: 90, timing: { ages: { earliest: 88 } }, later, ...extra });
const G = (n, of, firstAge = 62, peak = 21000) => ({ n, of, ...(n ? { firstAge, peak } : {}) });

describe('the sentence after the count', () => {
  it('some of those that pay in full', () => {
    expect(countSentenceOf(d(820, 180, { full: G(700, 820), short: G(100, 180, 61, 30000) })))
      .toBe('Of 1,000 futures, 820 pay in full for all 30 years; 180 fall short. In 700 of the 820 that pay in full, a year’s own money ran short and money held for later years paid it: first at age 62, £21,000 at most in the middle one.' + TAIL);
  });
  it('all of those that pay in full', () => {
    expect(laterWords(d(820, 180, { full: G(820, 820), short: G(0, 180) }))).toBe('In all 820 that pay in full, a year’s own money ran short and money held for later years paid it: first at age 62, £21,000 at most in the middle one.' + TAIL);
  });
  it('one of them, and the one that pays in full', () => {
    expect(laterWords(d(820, 180, { full: G(1, 820), short: G(0, 180) }))).toBe('In 1 of the 820 that pay in full, a year’s own money ran short and money held for later years paid it: at age 62, £21,000 at most.' + TAIL);
    expect(laterWords(d(1, 999, { full: G(1, 1), short: G(5, 999) }))).toBe('In the one that pays in full, a year’s own money ran short and money held for later years paid it: at age 62, £21,000 at most.' + TAIL);
  });
  it('every future pays in full: "of them", "every one", "both"', () => {
    expect(countSentenceOf(d(1000, 0, { full: G(600, 1000), short: G(0, 0) })))
      .toBe('Of 1,000 futures, every one pays in full for all 30 years. In 600 of them, a year’s own money ran short and money held for later years paid it: first at age 62, £21,000 at most in the middle one.' + TAIL);
    expect(laterWords(d(1000, 0, { full: G(1000, 1000), short: G(0, 0) }))).toBe('In every one, a year’s own money ran short and money held for later years paid it: first at age 62, £21,000 at most in the middle one.' + TAIL);
    expect(laterWords(d(2, 0, { full: G(2, 2), short: G(0, 0) }))).toMatch(/^In both, /);
  });
  it('none pays in full: said of those that fall short, and where nothing held could pay', () => {
    expect(countSentenceOf(d(0, 1000, { full: G(0, 0), short: G(1000, 1000, 61, 30000) })))
      .toBe('Of 1,000 futures, none pays in full for all 30 years; every one falls short. In every one, a year’s own money ran short and money held for later years paid it until a year nothing held could pay: first at age 61, £30,000 at most in the middle one.');
    expect(laterWords(d(0, 1000, { full: G(0, 0), short: G(300, 1000, 61, 30000) }))).toBe('In 300 of them, a year’s own money ran short and money held for later years paid it until a year nothing held could pay: first at age 61, £30,000 at most in the middle one.');
  });
  it('none of those that pay in full used it, some that fall short did: said of those that fall short', () => {
    expect(laterWords(d(820, 180, { full: G(0, 820), short: G(1, 180, 61, 30000) }))).toBe('In 1 of the 180 that fall short, a year’s own money ran short and money held for later years paid it until a year nothing held could pay: at age 61, £30,000 at most.');
  });
  it('no future used it: the count as it always was', () => {
    expect(countSentenceOf(d(820, 180, null))).toBe('Of 1,000 futures, 820 pay in full for all 30 years; 180 fall short.');
  });
  it('a plan whose years before the pension opens are short: of those that keep paying from the pension', () => {
    const x = d(0, 1000, { full: G(700, 800), short: G(0, 200), aside: true }, { closedShort: { words: '' }, aside: { full: 800, short: 200 } });
    expect(countSentenceOf(x)).toBe('Of 1,000 futures, none pays in full for all 30 years, as none pays the years before your pension opens in full. Leaving those years aside, 800 keep paying from your pension to the end; 200 fall short later. In 700 of the 800 that keep paying from your pension, a year’s own money ran short and money held for later years paid it: first at age 62, £21,000 at most in the middle one.' + TAIL);
  });
  it('a test with one future', () => {
    expect(oneFutureWords(d(1, 0, { full: G(1, 1), short: G(0, 0) }))).toBe('the plan pays in full for all 30 years, to age 90. At age 62 a year’s own money ran short and money held for later years paid it, £21,000 at most.' + TAIL);
    expect(oneFutureWords(d(0, 1, { full: G(0, 0), short: G(1, 1, 61, 5000) }))).toBe('the plan falls short at age 88, before 90. From age 61 a year’s own money ran short and money held for later years paid it, £5,000 at most, until a year nothing held could pay.');
    expect(oneFutureWords(d(0, 1, null))).toBe('the plan falls short at age 88, before 90.');
  });
});

describe('the reading under the words (FromHere.laterOf on the run\'s report)', () => {
  it('splits the futures as the count does, and the middle one\'s peak', () => {
    const walks = [
      { laterFirst: 2, laterPeak: 9000, failAge: null }, { laterFirst: null, failAge: null }, { laterFirst: 1, laterPeak: 4000, failAge: null },
      { laterFirst: 3, laterPeak: 20000, failAge: 88 }, { laterFirst: null, failAge: 70 }
    ];
    const rep = laterReportOf(walks, 60);
    expect(rep.laterUsed).toBe(3);
    expect(rep.laterFull).toBe(2);
    expect(rep.laterFirstAge).toBe(61);
    expect(rep.laterPeak).toBe(9000);
    const r = { survivedMc: walks.map((w) => w.failAge == null), futuresMc: { failYear: walks.map((w) => (w.failAge == null ? null : w.failAge - 60)), ...rep } };
    expect(laterOf(r, { startAge: 60, durationYears: 30 })).toEqual({ full: { n: 2, of: 3, firstAge: 61, peak: 4000 }, short: { n: 1, of: 2, firstAge: 63, peak: 20000 } });
    expect(laterReportOf([{ laterFirst: null }, {}], 60)).toEqual({});
  });
});

describe('how it was counted', () => {
  it('the assumption, in the plan\'s words, where the held test listed it', () => {
    expect(ASSUMES.laterYearsPay).toBe('A year its own money cannot pay is paid from the ladder years held for later, counted at what they are worth then if yields do not change. A gilt sold before it ends can fetch more or less than that on the day.');
    expect(heldCountedLines({ said: [], assumes: ['laterYearsPay'] }).find((l) => l.k === 'laterYearsPay').text).toBe(ASSUMES.laterYearsPay);
    expect(heldCountedLines({ said: [], assumes: [] }).some((l) => l.k === 'laterYearsPay')).toBe(false);
    const take = takeCountedLines({ assumes: [], take: { assumes: ['laterYearsPay'], said: { monthly: 1000, rises: 'prices', untilTaxYear: 2029 } } });
    expect(take.find((l) => l.k === 'laterYearsPay').text).toBe(ASSUMES.laterYearsPay);
    const fall = takeCountedLines({ assumes: ['laterYearsPay'], fall: { assumes: ['laterYearsPay', 'saleOnFall'] } });
    expect(fall.some((l) => l.k === 'laterYearsPay')).toBe(false);   // said once, with the run it came with
  });
});
