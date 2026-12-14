/**
 * "After you both" (7.21.0): services/Estate.js, worked by hand. Made-up figures for made-up people.
 *
 * The rules (IHT_RULES, read 14 Dec 2026): nil-rate band £325,000; residence band £175,000 when a home goes to children or
 * grandchildren, never more than the home, less £1 for every £2 over £2 million; 40% above the bands; married or civil partners
 * pass their unused bands to the one who is left; pensions count in the estate for deaths from 6 April 2027.
 */
import { describe, it, expect } from 'vitest';
import { IHT_RULES, ihtAt, leftByYear, shareLeaving, endsFan, LEFT_OUT } from '../src/services/Estate.js';

describe('the rules table', () => {
  it('each rule has a gov.uk source and the day it was read', () => {
    expect(IHT_RULES.read).toBe('2026-12-14');
    for (const k of ['nilRateBand', 'residenceNilRateBand', 'rate', 'spouseTransfer', 'pensionsInEstate', 'isasInEstate']) expect(IHT_RULES[k].source, k).toMatch(/^https:\/\/www\.gov\.uk\//);
    expect([IHT_RULES.nilRateBand.amount, IHT_RULES.residenceNilRateBand.amount, IHT_RULES.residenceNilRateBand.taperFrom, IHT_RULES.rate.value]).toEqual([325000, 175000, 2000000, 0.4]);
    expect(LEFT_OUT).toEqual(['gifts', 'trusts', 'charity', 'reliefs', 'abroad', 'pensionIncomeTax']);
  });
});

describe('a rough inheritance tax figure at the second death', () => {
  it('married, a home going to the children: 600,000 + 450,000 + 50,000 = 1,100,000; bands 650,000 + 350,000; 40% of 100,000 = 40,000', () => {
    expect(ihtAt({ pots: 600000, married: true, home: 450000, homeToDescendants: true, other: 50000, taxYear: 2040 })).toMatchObject({ estate: 1100000, nrb: 650000, rnrb: 350000, over: 100000, tax: 40000 });
  });
  it('the same two not married: one of each band, 325,000 + 175,000; 40% of 600,000 = 240,000', () => {
    expect(ihtAt({ pots: 600000, married: false, home: 450000, homeToDescendants: true, other: 50000, taxYear: 2040 })).toMatchObject({ nrb: 325000, rnrb: 175000, over: 600000, tax: 240000 });
  });
  it('over £2 million: 1,900,000 + 500,000 = 2,400,000; the residence bands 350,000 less (400,000 ÷ 2) = 150,000; 40% of 1,600,000 = 640,000', () => {
    expect(ihtAt({ pots: 1900000, married: true, home: 500000, homeToDescendants: true, taxYear: 2040 })).toMatchObject({ estate: 2400000, rnrb: 150000, tapered: 200000, over: 1600000, tax: 640000 });
  });
  it('never more residence band than the home: a 200,000 home with 800,000 of pots: bands 650,000 + 200,000; 40% of 150,000 = 60,000', () => {
    expect(ihtAt({ pots: 800000, married: true, home: 200000, homeToDescendants: true, taxYear: 2040 })).toMatchObject({ rnrb: 200000, over: 150000, tax: 60000 });
  });
  it('a home not going to children or grandchildren takes no residence band; with nothing typed, the pots alone', () => {
    expect(ihtAt({ pots: 600000, married: true, home: 450000, homeToDescendants: false, taxYear: 2040 })).toMatchObject({ rnrb: 0, over: 400000, tax: 160000 });
    expect(ihtAt({ pots: 900000, married: true, taxYear: 2040 })).toMatchObject({ estate: 900000, over: 250000, tax: 100000 });
    expect(ihtAt({ pots: 300000, married: true, taxYear: 2040 }).tax).toBe(0);
  });
  it('a death before 6 April 2027 does not count the pensions', () => {
    expect(ihtAt({ pots: 900000, married: true, taxYear: 2026 })).toMatchObject({ pots: 0, estate: 0, tax: 0 });
  });
});

describe('what is typically left', () => {
  const fan = [0, 1, 2, 3, 4, 5, 6].map((y) => ({ year: y, p10: 100 * y, p50: 200 * y, p90: 300 * y }));
  it('the years asked, read off the combined money; a year past the last reads the last', () => {
    expect(leftByYear(fan, [5, 9])).toEqual([{ year: 5, low: 500, middle: 1000, high: 1500 }, { year: 9, low: 600, middle: 1200, high: 1800 }]);
  });
  it('a sum to leave: how many of the futures counted leave at least that much', () => {
    const ends = [0, 50000, 100000, 150000, 200000, 250000, 300000, 350000, 400000, 450000];
    expect(shareLeaving(ends, 200000)).toEqual({ k: 6, n: 10 });
    expect(shareLeaving(ends, 0)).toEqual({ k: 10, n: 10 });
    expect(endsFan(ends)).toEqual({ low: 50000, middle: 250000, high: 450000 });
  });
});
