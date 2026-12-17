import { describe, it, expect } from 'vitest';
import { ladderPosition, taxYearOf, monthsLeftInTaxYear, ladderCheckWords } from '../src/services/LadderPosition.js';

// A ladder plan (fictional): £50,000 a year from 61, £43,000 from 64, £36,000 from 71, State Pension £11,900.
const plan = {
  firstTaxYear: 2027,
  cash: 150000,
  years: [
    { Y: 2027, age: 61, gross: 50000, need: 50000, from: 'cash' },
    { Y: 2028, age: 62, gross: 50000, need: 50000, from: 'cash' },
    { Y: 2030, age: 64, gross: 43000, need: 43000, from: 'T29', held: true, matures: '2029-03-22' },
    { Y: 2038, age: 72, gross: 36000, need: 24100, from: 'TR37', matures: '2037-11-22' }
  ],
  orders: [
    { tidm: 'T29', name: '0.125% IL 2029', matures: '2029-03-22', nominal: 58300, pays: 86000, taxYears: [2030, 2031] },
    { tidm: 'TR37', name: '1.125% IL 2037', matures: '2037-11-22', nominal: 11700, pays: 24100, taxYears: [2038] }
  ]
};

describe('taxYearOf', () => {
  it('splits on 6 April', () => {
    expect(taxYearOf(new Date('2027-04-05'))).toBe(2026);
    expect(taxYearOf(new Date('2027-04-06'))).toBe(2027);
    expect(taxYearOf(new Date('2027-12-31'))).toBe(2027);
  });
});

describe('monthsLeftInTaxYear', () => {
  it('is 12 at the start and 1 in the final month', () => {
    expect(monthsLeftInTaxYear(2027, new Date('2027-04-06'))).toBe(12);
    expect(monthsLeftInTaxYear(2027, new Date('2028-03-20'))).toBe(1);
  });
});

describe('ladderPosition', () => {
  it('reports the income step, the monthly instruction and the source', () => {
    const p = ladderPosition(plan, { today: new Date('2030-04-10') });
    expect(p.taxYearLabel).toBe('2030/31');
    expect(p.age).toBe(64);
    expect(p.fromLadder).toBe(43000);
    expect(p.source).toBe('T29');
    expect(p.monthly).toBeCloseTo(43000 / 12, 0);
    expect(p.instruction).toContain('a month');
    // 7.12.0 round 3 (decision 6): what the plan's rule does, never an order to give: £43,000 ÷ 12 = £3,583 for the 12 months
    expect(p.instruction).toBe('The plan pays £3,583 a month before tax from your pension, for the 12 months to 5 April 2031.');
    expect(p.instruction).not.toMatch(/broker|instruct/i);
  });

  it('nets the State Pension off the ladder draw', () => {
    const p = ladderPosition(plan, { today: new Date('2038-06-01') });
    expect(p.gross).toBe(36000);
    expect(p.statePension).toBe(11900);
    expect(p.fromLadder).toBe(24100);
  });

  it('counts money already drawn and re-spreads over the months left', () => {
    const p = ladderPosition(plan, { today: new Date('2030-10-06'), drawnThisYear: 21300 });
    expect(p.remaining).toBe(21700);
    expect(p.monthsLeft).toBe(6);
    // (7.36.0) the plan's month stays the year over its twelve payments; what the months left would each take is said apart
    expect(p.monthly).toBeCloseTo(43000 / 12, 0);
    expect(p.leftEach).toBeCloseTo(21700 / 6, 0);
    expect(ladderCheckWords(p)[0]).toBe('£3,617 a month for the 6 months to 5 April 2031: £21,700.');
  });

  // retaken in 7.12.0: a gilt matured for a later year is cash held, not "parked" money with a need of its own, and the check
  // is a fact (cash held against what the cash years still need), never a verdict telling the person what to do
  it('a gilt matured for a later year adds nothing to what the cash years still need', () => {
    const p2 = ladderPosition({ ...plan, years: [...plan.years, { Y: 2031, age: 65, gross: 43000, need: 43000, from: 'T29', held: true, matures: '2029-03-22' }] }, { today: new Date('2030-05-01'), cashBalance: 0 });
    expect(p2.parked).toBeUndefined();
    expect(p2.cashCheck.laterCashYears).toBe(0);    // no later year is paid from cash: 2030 and 2031 are T29's
  });

  it('sets the cash held against what the cash years still need', () => {
    // 10 April 2030, tax year 2030/31 paid by T29: 43,000 over 12 months = 3,583.33 a month, 12 months to come; no later cash year
    const p = ladderPosition(plan, { today: new Date('2030-04-10'), cashBalance: 43000 });
    expect(p.cashCheck).toMatchObject({ balance: 43000, laterCashYears: 0 });
    expect(Math.round(p.cashCheck.dueThisYear)).toBe(43000);
    expect(Math.round(p.cashCheck.diff)).toBe(0);
    expect(p.cashCheck.verdict).toBeUndefined();
    const q = ladderPosition(plan, { today: new Date('2030-04-10'), cashBalance: 20000 });
    expect(Math.round(q.cashCheck.diff)).toBe(-23000);
  });

  it('describes the next maturity and how long it sits', () => {
    const p = ladderPosition(plan, { today: new Date('2030-04-10') });
    expect(p.next.tidm).toBe('TR37');
    expect(p.next.sitsMonths).toBeGreaterThan(3);
  });

  it('returns null for an empty plan', () => {
    expect(ladderPosition({ years: [] })).toBeNull();
  });
});

describe('borrowedFloorStatus', () => {
  it('prices rebuying the sold income on the given curve and drops past years', async () => {
    const { borrowedFloorStatus } = await import('../src/services/LadderPosition.js');
    const bf = { soldAt: '2032-05-01', proceeds: 400000, years: [
      { Y: 2046, age: 80, need: 21300 }, { Y: 2047, age: 81, need: 21300 }, { Y: 2020, age: 50, need: 99999 }
    ] };
    const st = borrowedFloorStatus(bf, () => 0.02, new Date('2033-06-01'));
    expect(st.yearsLeft).toBe(2);
    expect(st.ages).toEqual([80, 81]);
    expect(st.rebuyCostToday).toBeGreaterThan(25000);
    expect(st.rebuyCostToday).toBeLessThan(42600);      // discounted below face
    expect(borrowedFloorStatus(null, null)).toBeNull();
  });
});
