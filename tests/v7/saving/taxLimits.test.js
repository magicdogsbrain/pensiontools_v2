/**
 * Two limits on the saving side, worked by hand (7.16.0): the personal allowance's taper above £100,000 (£1 for every
 * £2, gone at £125,140), and the £268,275 cap on tax-free cash. Standard 2026/27 figures: allowance £12,570, basic rate
 * to £50,270 (a band of £37,700), additional rate above £125,140.
 */
import { describe, it, expect } from 'vitest';
import { calculateTax } from '../../../src/services/TaxCalculator.js';
import { pcls, LUMP_SUM_ALLOWANCE } from '../../../src/services/PensionAccess.js';
import { contributionBreakdown, taxReliefOn } from '../../../src/services/AccumulationEngine.js';
import { RULES } from '../../../src/answers/shared/rules.js';

const tax = (x) => calculateTax(x, 12570, 50270, 125140);

describe('the personal allowance taper above £100,000', () => {
  it('£110,000: allowance 12,570 − 5,000 = 7,570; 37,700 × 20% + (110,000 − 7,570 − 37,700) × 40% = 7,540 + 25,892 = £33,432', () => {
    expect(tax(110000)).toBeCloseTo(33432, 6);
  });
  it('£125,140: no allowance left; 7,540 + (125,140 − 37,700) × 40% = £42,516', () => {
    expect(tax(125140)).toBeCloseTo(42516, 6);
  });
  it('£130,000: 7,540 + 87,440 × 40% + (130,000 − 125,140) × 45% = 7,540 + 34,976 + 2,187 = £44,703', () => {
    expect(tax(130000)).toBeCloseTo(44703, 6);
  });
  it('a pension payment from pay in the taper gets 60% back: £6,000 from £110,000 saves 6,000 × 60% = £3,600', () => {
    expect(taxReliefOn(110000, 6000)).toBeCloseTo(3600, 6);
  });
  it('relief at source at £110,000: £400 a month lands £500 (6,000 a year); 3,600 back in all, 1,200 at source, £2,400 a year (£200 a month) to claim', () => {
    const b = contributionBreakdown({ netMonthly: 400, salary: 110000, schemeType: 'ras' });
    expect(b.grossMonthly).toBeCloseTo(500, 6);
    expect(b.hrClaimMonthly).toBeCloseTo(200, 6);
  });
  it('net pay at £110,000, £500 a month (6,000 a year) from take-home: the first 10,000 gross costs 4,000 (60% back), the other 2,000 buys 2,000 ÷ 0.6 = 3,333.33; £13,333.33 a year, £1,111.11 a month', () => {
    expect(contributionBreakdown({ netMonthly: 500, salary: 110000, schemeType: 'netpay' }).grossMonthly).toBeCloseTo(13333.333 / 12, 2);
  });
  it('salary sacrifice at £110,000, £500 a month: 62% back on the first 10,000 (60% + 2% NI) costs 3,800; 2,200 ÷ 0.58 = 3,793.10 more; £13,793.10 a year', () => {
    expect(contributionBreakdown({ netMonthly: 500, salary: 110000, schemeType: 'salsac' }).grossMonthly).toBeCloseTo(13793.103 / 12, 2);
  });
  it('band by band below the taper too: net pay at £55,000, £500 a month: 4,730 at 40% costs 2,838, the other 3,162 buys 3,162 ÷ 0.8 = 3,952.50; £8,682.50 a year', () => {
    expect(contributionBreakdown({ netMonthly: 500, salary: 55000, schemeType: 'netpay' }).grossMonthly).toBeCloseTo(8682.5 / 12, 2);
  });
  it('wholly in one band nothing changes: net pay at £35,000, £400 a month lands £500; salary sacrifice 400 ÷ 0.72', () => {
    expect(contributionBreakdown({ netMonthly: 400, salary: 35000, schemeType: 'netpay' }).grossMonthly).toBeCloseTo(500, 6);
    expect(contributionBreakdown({ netMonthly: 400, salary: 35000, schemeType: 'salsac' }).grossMonthly).toBeCloseTo(400 / 0.72, 6);
  });
});

describe('the £268,275 cap on tax-free cash', () => {
  it('the one figure everywhere', () => {
    expect(LUMP_SUM_ALLOWANCE).toBe(268275);
    expect(RULES.taxFreeLimit).toBe(268275);
  });
  it('taking it at once: £1,000,000 crystallised gives 25% = £250,000; £1,200,000 would give £300,000, capped at £268,275', () => {
    expect(pcls({ crystallised: 1000000 }).taxFreeCash).toBe(250000);
    const big = pcls({ crystallised: 1200000 });
    expect(big.taxFreeCash).toBe(268275);
    expect(big.cappedByLSA).toBe(true);
    expect(big.intoDrawdown).toBe(1200000 - 268275);
  });
  it('some used already: £100,000 left of it caps £600,000 crystallised (25% = £150,000) at £100,000', () => {
    expect(pcls({ crystallised: 600000, lumpSumAllowanceRemaining: 100000 }).taxFreeCash).toBe(100000);
  });
});
