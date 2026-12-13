/**
 * Over the years (7.18.0) and the split of a move into what the investments did and what was taken, worked by hand on
 * made-up records: someone recording monthly with a month missed, a quarterly recorder with an ISA, a yearly recorder
 * with a month missed in the second year. Every figure below is worked out in the comment beside it.
 */
import { describe, it, expect } from 'vitest';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { overTheYearsHtml } from '../src/ui/overTheYearsView.js';
import { takenOf, betweenOf, potMoveOf, potEntriesOf } from '../src/services/WhatsChanged.js';

const pad = (n) => String(n).padStart(2, '0');
const addM = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + m - 1 + n; return Math.floor(t / 12) + '-' + pad((t % 12) + 1); };
const rec = (month, { equity = 0, bond = 0, cash = 0, sipp = 0, isa = 0, net = 0, isaBalance, strategyId = null } = {}) => ({ date: month + '-15', equity, bond, cash, sipp, isa, monthlyNet: net, ...(isaBalance != null ? { isaBalance } : {}), ...(strategyId ? { strategyId } : {}) });

describe('the split: what the investments did, what was taken', () => {
  it('a move of −£5,000 with £11,000 taken: the investments added £6,000', () => {
    expect(potMoveOf({ from: 100000, to: 95000, taken: 11000 })).toEqual({ from: 100000, to: 95000, moved: -5000, taken: 11000, paidIn: 0, investments: 6000 });
  });
  it('an ISA draw is not counted as taken when the ISA balance is not compared; a move into the ISA is', () => {
    const r = { sipp: 1000, isa: 200, giaDraw: 0, recycleNet: 150 };
    expect(takenOf(r)).toBe(1050);                       // 1,000 + 200 − 150, every pot
    expect(takenOf(r, ['pension'])).toBe(1000);          // the pension alone: all 1,000 left it (150 of it went to the ISA, not counted)
    expect(takenOf(r, ['pension', 'isa'])).toBe(1050);   // both: the 150 moved between them stays in
  });
});

describe('Over the years, worked by hand', () => {
  it('monthly, August missed: the 2025/26 row has no split and says which month; the open year counts what is recorded', () => {
    const H = [];
    for (let i = 0; i < 12; i++) {
      const m = addM('2025-04', i);
      if (m === '2025-08') continue;
      H.push(rec(m, { equity: 60000 - i * 400, bond: 30000, cash: 10000, sipp: 1000, net: 900 }));
    }
    H.push(rec('2026-04', { equity: 55000, bond: 30000, cash: 10000, sipp: 1000, net: 900 }));
    const o = overTheYearsOf(H);
    expect(o.rows).toHaveLength(2);
    const [a, b] = o.rows;
    // April 2025 to April 2026: start 60,000 + 30,000 + 10,000 = 100,000; end 55,000 + 30,000 + 10,000 = 95,000
    expect(a).toMatchObject({ label: '2025/26', from: '2025-04', to: '2026-04', months: 12, start: 100000, end: 95000, gaps: ['2025-08'], investments: null, open: false });
    expect(a.taken).toBe(11000);    // eleven months recorded × £1,000
    expect(a.income).toBe(9900);    // eleven × £900
    // 2026/27: one month recorded so far, no end and no split
    expect(b).toMatchObject({ label: '2026/27', from: '2026-04', to: null, end: null, investments: null, open: true, recordedTo: '2026-04', months: 1, taken: 1000, income: 900 });
    const h = overTheYearsHtml(o, { names: {} });
    expect(h).toContain('(2025/26: August 2025)');
    expect(h).toContain('The latest tax year has no record after it yet');
    expect(h).toContain('April 2026, the months recorded');
  });

  it('quarterly with an ISA: October to April is six months; pension and ISA both compared; the investments added £1,600', () => {
    const H = [];
    const q = (start, pots, isaBalance) => { for (let i = 0; i < 3; i++) H.push(rec(addM(start, i), { ...pots, sipp: 500, isa: 100, net: 550, isaBalance })); };
    q('2025-10', { equity: 50000, bond: 50000 }, 20000);
    q('2026-01', { equity: 49000, bond: 49000 }, 20500);
    q('2026-04', { equity: 48500, bond: 48500 }, 21000);
    const o = overTheYearsOf(H);
    expect(o.entries.map((e) => e.month)).toEqual(['2025-10', '2026-01', '2026-04']);   // each quarter recorded at once is one record
    const [a, b] = o.rows;
    // start 100,000 + 20,000 = 120,000; end 97,000 + 21,000 = 118,000; taken 6 × (500 + 100) = 3,600; −2,000 + 3,600 = 1,600
    expect(a).toMatchObject({ label: '2025/26', from: '2025-10', to: '2026-04', months: 6, keys: ['pension', 'isa'], start: 120000, end: 118000, taken: 3600, investments: 1600, income: 3300, gaps: [] });
    expect(b).toMatchObject({ label: '2026/27', open: true, months: 3, taken: 1800, income: 1650 });
    const h = overTheYearsHtml(o, { names: {} });
    expect(h).toContain('From October 2025 to April 2026 (6 months)');
    expect(h).toContain('+£1,600');
    expect(h).toContain('your pension and ISA');
  });

  it('yearly with September 2025 missed: the first year splits, the second is open with the gap said', () => {
    const H = [];
    for (let i = 0; i < 12; i++) H.push(rec(addM('2024-04', i), { equity: 120000, bond: 60000, cash: 20000, sipp: 1500, net: 1300 }));
    for (let i = 0; i < 12; i++) { const m = addM('2025-04', i); if (m !== '2025-09') H.push(rec(m, { equity: 118000, bond: 58000, cash: 20000, sipp: 1500, net: 1300 })); }
    const o = overTheYearsOf(H);
    // the second year's records either side of the gap are two entries: April to August, and October to March
    expect(o.entries.map((e) => e.month)).toEqual(['2024-04', '2025-04', '2025-10']);
    const [a, b] = o.rows;
    // 200,000 → 196,000 with 12 × 1,500 = 18,000 taken: −4,000 + 18,000 = 14,000
    expect(a).toMatchObject({ label: '2024/25', from: '2024-04', to: '2025-04', months: 12, start: 200000, end: 196000, taken: 18000, investments: 14000, income: 15600 });
    expect(b).toMatchObject({ label: '2025/26', open: true, from: '2025-04', recordedTo: '2026-03', months: 12, taken: 16500, gaps: ['2025-09'] });
    expect(o.rows).toHaveLength(2);
    expect(overTheYearsHtml(o, { names: {} })).toContain('with 1 month unrecorded');
  });

  it('a change of way is marked between two records that both name it; one record says there is nothing to compare', () => {
    const H = [rec('2026-01', { equity: 1000, strategyId: 'a' }), rec('2026-02', { equity: 900, strategyId: 'a' }), rec('2026-03', { equity: 950, strategyId: 'b' })];
    const o = overTheYearsOf(H);
    expect(o.changes).toEqual([{ at: 2, from: 'a', to: 'b', month: '2026-03' }]);
    const h = overTheYearsHtml(o, { names: { a: 'Way A', b: 'Way B' } });
    expect(h).toContain('From your record for March 2026 the way of drawing is Way B (before it, Way A).');
    expect(h).toContain('stroke-dasharray');
    const one = overTheYearsHtml(overTheYearsOf([rec('2026-11', { equity: 5000 })]), {});
    expect(one).toContain('You have one record so far (November 2026), so there is nothing to compare yet.');
    expect(overTheYearsOf([])).toBeNull();
  });

  it('every layer has its own pattern or a solid fill named in the key, and every bar\'s figures are in a table', () => {
    const H = [rec('2026-01', { equity: 1000, bond: 500, cash: 100, isaBalance: 300 }), rec('2026-02', { equity: 900, bond: 500, cash: 100, isaBalance: 300 })];
    const h = overTheYearsHtml(overTheYearsOf(H), {});
    for (const w of ['Pension: shares', 'Pension: bonds', 'Pension: cash', 'ISA']) expect(h).toContain(w);
    expect(h).not.toContain('Taxable account');   // no record holds one
    expect(h).toContain('The figures in the picture');
    expect(h).toContain('role="img"');
  });
});

describe('the Review\'s own split agrees', () => {
  it('betweenOf with the pots compared, and potEntriesOf carries the pension\'s three parts and the way', () => {
    const H = [rec('2026-01', { equity: 10, bond: 20, cash: 30, sipp: 5, isa: 7, strategyId: 'x' }), rec('2026-02', { equity: 10, bond: 20, cash: 31 })];
    expect(betweenOf(H, '2026-01', '2026-02', ['pension']).taken).toBe(5);
    expect(betweenOf(H, '2026-01', '2026-02').taken).toBe(12);
    expect(potEntriesOf(H)[0]).toMatchObject({ equity: 10, bond: 20, cash: 30, strategyId: 'x', pension: 60 });
  });
});
