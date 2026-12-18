/**
 * The tax year a pension opens part-way: the year's income in all is counted once (src/reading/planMonth.js runMonthOf).
 *
 * Made-up Alex (alexFromStop.js): stopped work at 52, his pension opens in September 2031, his plan's income £22,400 a year in
 * today's money. In 2031/32 the pension pays seven months (September to March) and the money outside it pays the five before
 * (April to August). Before, the reader gave the right month from the pension but counted the five months twice: once in the
 * month × 12 and again as "other income" (£2,271 a month, £38,608 in all, less £11,355 of other income). Now the year's income
 * in all is the year once (£27,253: the pension's £2,271 a month over twelve months' worth, the five months paid from outside it),
 * and the five months are named as what they are.
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { alexStopPlan, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';
import { planMonthOfYear, restOfYearOf, ladderMonthContextOf } from '../src/reading/planMonth.js';
import { setUpLeadOf, takeLeadWords } from '../src/reading/takeFromPension.js';

const Y = 2031;
const r = (v) => Math.round(v);

for (const way of ['full-il-gilt', 'gilt-rotation']) {
  describe(way + ': the year Alex\'s pension opens in', () => {
    const plan = alexStopPlan({ isa: 400000, way });
    const P = planMonthOfYear(plan, Y, { now: ALEX_STOP_OPEN });
    const next = planMonthOfYear(plan, Y + 1, { now: ALEX_STOP_OPEN });

    it('the year in all is the year once: the pension\'s seven months and the five months the money outside it pays', () => {
      expect(r(P.monthly)).toBe(2271);
      // five months before September, each a month of the plan's income: what the money outside the pension pays
      expect(P.closed / P.monthly).toBeCloseTo(5, 2);
      expect(r(P.closedUnpaid)).toBe(0);
      expect(r(P.other)).toBe(0);
      // the pension pays seven of the twelve months
      expect(P.pension / P.monthly).toBeCloseTo(7, 2);
      // the year in all: the twelve months once (the month × 12), never £38,608
      expect(r(P.all)).toBe(r(P.monthly * 12));
      expect(r(P.all)).toBe(27253);
      expect(P.pension + P.closed + P.closedUnpaid + P.sp + P.other + P.lump).toBeCloseTo(P.all, 6);
    });

    it('a year the pension pays throughout reads as before: the month × 12, nothing from outside it', () => {
      expect(r(next.monthly)).toBe(2362);
      expect(r(next.all)).toBe(28343);
      expect(r(next.closed)).toBe(0);
      expect(r(next.pension)).toBe(r(next.monthly * 12));
    });

    it('the words name the five months as paid from outside the pension, never as other income, and add up', () => {
      const lead = setUpLeadOf(plan, Y, { today: '2026-12-11' }).plan;
      expect(lead).toBe('Your plan sets out £2,271 a month from your pension (£27,253 a year in all, less £11,355 from money outside your pension, for the months before your pension opens)');
      expect(lead).not.toMatch(/other income/);
      const rest = restOfYearOf(P);
      expect(rest.words).toBe('In 2031/32 your plan’s income is £27,253 a year before tax, in that year’s money: £15,898 from your pension and £11,355 from money outside your pension, for the months before your pension opens.');
      expect(rest.pension + rest.closed + rest.unpaid + rest.lump + rest.sp + rest.other).toBe(rest.step);
      expect(restOfYearOf(next)).toBe(null);
      // the ladder's month says the same sentence (its `rest`), and its income that comes in anyway holds none of the five months
      const M = ladderMonthContextOf(plan, Y, { now: ALEX_STOP_OPEN });
      expect(M.rest.words).toBe(rest.words);
      expect(r(M.otherInYear)).toBe(0);
    });
  });
}

describe('the money outside the pension does not reach the year: what nothing pays is said as that', () => {
  const plan = alexStopPlan({ way: 'full-il-gilt' });   // the default £42,000 ISA is spent before 2031/32
  const P = planMonthOfYear(plan, Y, { now: ALEX_STOP_OPEN });
  it('the five months are the year\'s, unpaid, and the words say so', () => {
    expect(r(P.closed)).toBe(0);
    expect(P.closedUnpaid / P.monthly).toBeCloseTo(5, 2);
    expect(r(P.all)).toBe(27253);
    expect(takeLeadWords({ planYear: P }).plan).toBe('Your plan sets out £2,271 a month from your pension (£27,253 a year in all, less £11,355 that nothing pays, for the months before your pension opens)');
    expect(restOfYearOf(P).words).toBe('In 2031/32 your plan’s income is £27,253 a year before tax, in that year’s money: £15,898 from your pension and £11,355 that nothing pays, for the months before your pension opens.');
  });
});
