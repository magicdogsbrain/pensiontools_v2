/**
 * The gilt prices a figure is counted at, said with their own day (F1b, item 4). Every figure here is made up.
 *
 * The Review said "at the day’s gilt prices (the real-yield curve of 10 December 2026)" on any later day, while the prices
 * the tool holds are of 10 December. Read on a later day it now says "at the latest gilt prices we hold (10 December 2026)";
 * read on that day itself, as before.
 */
import { describe, it, expect } from 'vitest';
import { giltPricesWords, planHoldsWords, giltsValuedWords } from '../src/ui/reviewView.js';

const P = { at: 'day', asOf: '2026-12-10', gilts: 190000, cash: 9500, left: 0, invested: false };
const G = { at: 'day', asOf: '2026-12-10', held: 185000, plan: 190000 };

describe('the gilt prices said with their own day', () => {
  it('on a later day: the latest gilt prices we hold, with their date', () => {
    expect(giltPricesWords('2026-12-10', '2027-03-20')).toBe('at the latest gilt prices we hold (10 December 2026)');
    const w = planHoldsWords(P, '2027-03-20');
    expect(w).toContain('its gilts, £190,000 at the latest gilt prices we hold (10 December 2026)');
    expect(w).toContain('Its gilts are counted at those prices, as a platform shows yours');
    expect(w).not.toMatch(/the day’s/);
    expect(giltsValuedWords(G, '2027-03-20')).toBe('Your gilts, £185,000, were set against what your plan’s ladder for the years left is worth at the latest gilt prices we hold (10 December 2026), £190,000, so a move in gilt prices alone does not count as gilts missing.');
  });
  it('on the day of the prices: the day’s gilt prices, as before', () => {
    expect(giltPricesWords('2026-12-10', '2026-12-10')).toBe('at the day’s gilt prices (the real-yield curve of 10 December 2026)');
    expect(planHoldsWords(P, '2026-12-10')).toContain('at the day’s gilt prices (the real-yield curve of 10 December 2026)');
    expect(giltsValuedWords(G, '2026-12-10')).toBe(giltsValuedWords(G));
  });
});
