/**
 * What has changed (src/services/WhatsChanged.js, 7.14.0): the split of a pot's move into what was taken or paid in and what
 * the investments did, the money taken between two records, prices over the months, and the next twelve months. Every
 * figure and date is made up and worked by hand in the comments.
 */
import { describe, it, expect } from 'vitest';
import { potEntriesOf, takenOf, potMoveOf, betweenOf, pricesBetween, comingUpOf, comingUpKeyOf } from '../src/services/WhatsChanged.js';

describe('the split of a pot\'s move', () => {
  it('a drawing pot: £400,000 to £396,500 with £2,000 taken — the investments took away £1,500', () => {
    // moved = 396,500 − 400,000 = −3,500; investments = moved + taken − paid in = −3,500 + 2,000 − 0 = −1,500
    expect(potMoveOf({ from: 400000, to: 396500, taken: 2000 })).toEqual({ from: 400000, to: 396500, moved: -3500, taken: 2000, paidIn: 0, investments: -1500 });
  });
  it('a saving pot: £120,000 to £126,000 with £1,500 paid in — the investments added £4,500', () => {
    // moved = 6,000; investments = 6,000 + 0 − 1,500 = 4,500
    expect(potMoveOf({ from: 120000, to: 126000, paidIn: 1500 }).investments).toBe(4500);
  });
  it('a pot that rose while money was taken: the investments added more than the rise', () => {
    // 250,000 → 251,000, £1,800 taken: investments = 1,000 + 1,800 = 2,800
    expect(potMoveOf({ from: 250000, to: 251000, taken: 1800 }).investments).toBe(2800);
  });
  it('no figure, no split', () => { expect(potMoveOf({ from: null, to: 5 })).toBeNull(); });
  it('what a record took: pension draw + ISA draw + taxable draw, less money put back', () => {
    // 1,500 + 300 + 200 − 100 = 1,900
    expect(takenOf({ sipp: 1500, isa: 300, giaDraw: 200, recycleNet: 100 })).toBe(1900);
    expect(takenOf({ sipp: 0, recycleNet: 50 })).toBe(0);
  });
});

describe('the records, batches merged, and the money taken between two of them', () => {
  const H = [
    { date: '2026-03-01', equity: 200000, bond: 80000, cash: 20000, isaBalance: 30000, sipp: 1500 },
    { date: '2026-04-01', equity: 200000, bond: 80000, cash: 20000, isaBalance: 30000, sipp: 1500 },   // the same pots: one batch with March
    { date: '2026-06-01', equity: 198000, bond: 79000, cash: 18000, isaBalance: 30500, sipp: 1600 },   // May has no record
    { date: '2026-07-01', equity: 199000, bond: 79500, cash: 16500, sipp: 1600, filledIn: true }
  ];
  it('three entries: March (with April), June, July', () => {
    const e = potEntriesOf(H);
    expect(e.map((x) => x.month)).toEqual(['2026-03', '2026-06', '2026-07']);
    expect(e[0].months).toEqual(['2026-03', '2026-04']);
    expect(e[1].pension).toBe(295000);   // 198,000 + 79,000 + 18,000
    expect(e[2].isa).toBeNull();
  });
  it('from March up to June: March and April taken, May a gap', () => {
    expect(betweenOf(H, '2026-03', '2026-06')).toEqual({ taken: 3000, months: 3, gaps: ['2026-05'] });
  });
});

describe('prices over the months', () => {
  it('six months at an entered 3% a year: (1.03)^(6/12)', () => {
    const p = pricesBetween('2026-04', '2026-10', { taxYears: { '26/27': { cpi: 0.03 } } });
    expect(p.months).toBe(6);
    expect(p.entered).toBe(6);
    expect(p.factor).toBeCloseTo(Math.sqrt(1.03), 12);
  });
  it('across a tax year: three months entered at 2%, three assumed at 4%', () => {
    // January–March 2027 are in 26/27 (entered 2%); April–June 2027 are in 27/28 (none entered: 4% assumed)
    const p = pricesBetween('2027-01', '2027-07', { taxYears: { '26/27': { cpi: 0.02 } } });
    expect(p.entered).toBe(3);
    expect(p.factor).toBeCloseTo(Math.pow(1.02, 3 / 12) * Math.pow(1.04, 3 / 12), 12);
  });
  it('no months, no rise', () => { expect(pricesBetween('2026-05', '2026-05').factor).toBe(1); });
});

describe('the next twelve months from made-up dates', () => {
  const today = '2026-12-12';
  const items = [
    { kind: 'taxYear', on: '2027-04-06' },
    { kind: 'statePension', on: '2027-02-03' },
    { kind: 'step', on: '2027-12-12' },          // the same day next year: in
    { kind: 'lump', on: '2027-12-13' },          // a day past the year: out
    { kind: 'stop', on: '2026-12-12' },          // today: out (only what is still to come)
    { kind: 'finalSalary', on: '2027-06' },      // a month alone reads as its 1st
    { kind: 'statePension', on: '2027-02-03' },  // the same kind and day twice: once
    { kind: 'pensionOpens', on: '2027-03-01' }
  ];
  it('in date order, inside the year, once each', () => {
    const out = comingUpOf(items, { today });
    expect(out.map((x) => x.kind + ' ' + x.on)).toEqual(['statePension 2027-02-03', 'pensionOpens 2027-03-01', 'taxYear 2027-04-06', 'finalSalary 2027-06-01', 'step 2027-12-12']);
    expect(out[0].key).toBe('review.statePension@2027-02-03');
  });
  it('an item put away is left out', () => {
    const dismissed = { [comingUpKeyOf({ kind: 'taxYear', on: '2027-04-06' })]: { at: '2026-12-01' } };
    expect(comingUpOf(items, { today, dismissed }).map((x) => x.kind)).not.toContain('taxYear');
  });
  it('the key is a task key', () => {
    expect(/^[a-z]+\.[A-Za-z]+(@[A-Za-z0-9/_-]{1,64})?$/.test(comingUpKeyOf({ kind: 'statePension', on: '2027-02-03' }))).toBe(true);
  });
});
