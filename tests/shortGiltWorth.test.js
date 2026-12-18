/**
 * A fixed-interest gilt that ends before a plan's first rung year (heldGilts.js status 'cashYears'): counted with the cash for the
 * years before the first gilt pays at what it is worth today, as every other gilt on the list is, and its interest and what it
 * repays above that coming into the cash in the tax year each is paid. What the test starts from is what the list holds, and the
 * words that say the amount say the same figure. Kim (tests/helpers/kimHeld.js) and every other figure are made up.
 *
 * Kim's short gilt, worked by hand: 21,000 nominal of a 4 1/8% gilt ending on 29 January 2027, at a clean price of 99.97 on the
 * public list: worth 21,000 × 0.9997 = £20,993.70 today. Still to come: the last coupon, 21,000 × 4.125% ÷ 2 = £433.13, and the
 * £21,000 repaid, both on 29 January 2027, in tax year 2026/27 (the year Kim is in), £21,343.49 in today's money. So £20,993.70 is
 * counted in the cash today and the other £349.79 comes into it in 2026/27; before, all £21,343.49 was counted in the cash today,
 * £349.79 above what the list holds. In the same year, the money is the same: Kim's chance, counts and years do not move.
 */
import { describe, it, expect } from 'vitest';
import bundled from '../src/data/giltsSnapshot.js';
import { heldListOf } from '../src/reading/heldGilts.js';
import { standInPays } from '../src/services/TransitionPlanner.js';
import { heldForTestOf } from '../src/services/HeldForTest.js';
import { normaliseHeld } from '../src/services/AsHeldInput.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { heldYearsHtml } from '../src/ui/heldYearsView.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { kimPlan, KIM_OPEN, kimShortGilt, KIM_SHORT_NOMINAL } from './helpers/kimHeld.js';
import { buildOn, textOf } from './helpers/pageReadings.js';

const sum = (xs) => xs.reduce((t, x) => t + x, 0);
const TODAY = new Date(2026, 11, 14, 12, 0, 0);
const sedolOf = (g) => g.isin.slice(4, 11);
const taxYearOf = (iso) => { const y = +iso.slice(0, 4), md = iso.slice(5, 10); return md >= '04-06' ? y : y - 1; };

describe('a short gilt’s worth today and what it pays above it', () => {
  it('Kim’s gilt, by hand', () => {
    const L = heldListOf(kimPlan(), { today: KIM_OPEN, firstRung: 2029 });
    const G = L.gilts.find((x) => x.status === 'cashYears');
    expect(G.valueToday).toBeCloseTo(KIM_SHORT_NOMINAL * 0.9997, 2);   // £20,993.70
    expect(G.start).toBeCloseTo(20993.70, 2);
    expect(G.cash).toBeCloseTo(21343.49, 1);
    expect(Object.keys(G.arrives)).toEqual(['2026']);
    expect(G.arrives[2026]).toBeCloseTo(349.79, 1);
    expect(L.cashYearsStart).toBeCloseTo(20993.70, 2);
    expect(L.cashYearsArrive[2026]).toBeCloseTo(349.79, 1);
    expect(G.start + G.arrives[2026]).toBeCloseTo(G.cash, 6);   // no pound lost
  });
  it('a gilt paying a coupon in one tax year and ending in the next: each payment’s share of what it pays above its worth, in its own year', () => {
    const conv = bundled.gilts.filter((x) => x.type === 'conventional' && x.maturity > '2028-04-06' && x.maturity < '2029-04-06' && +x.coupon > 1)[0];
    const line = { wrapper: 'SIPP', name: conv.name, sedol: sedolOf(conv), units: 10000, value: Math.round(10000 * +conv.cleanPrice / 100), kind: 'gilt', asOf: '2026-12-01' };
    const L = heldListOf({ holdings: { lines: [line] } }, { today: TODAY, firstYear: 2026, lastYear: 2050, firstRung: 2031 });
    const G = L.gilts[0];
    expect(G.status).toBe('cashYears');
    const P = standInPays(line, { today: TODAY, schedule: true });
    const all = sum(P.payments.map((x) => x.amount));
    const by = {};
    for (const x of P.payments) { const Y = Math.max(2026, taxYearOf(x.on)); by[Y] = (by[Y] || 0) + x.amount * (all - G.valueToday) / all; }
    expect(Object.keys(G.arrives).sort()).toEqual(Object.keys(by).sort());
    for (const Y of Object.keys(by)) expect(G.arrives[Y]).toBeCloseTo(by[Y], 6);
    expect(G.start).toBeCloseTo(G.valueToday, 6);
    expect(G.start + sum(Object.values(G.arrives))).toBeCloseTo(all, 6);
  });
});

describe('the test starts from what the list holds', () => {
  const lp = { taxYear: 2026, cashYears: { need: 0 } };
  const ladder = { years: Array.from({ length: 20 }, (_, i) => ({ Y: 2029 + i, from: 'rung', need: 9000 })) };
  const g = kimShortGilt();
  const line = { wrapper: 'SIPP', name: g.name, sedol: sedolOf(g), units: KIM_SHORT_NOMINAL, value: 21000, kind: 'gilt', asOf: '2026-12-01' };
  const L = heldListOf({ holdings: { lines: [line, { wrapper: 'SIPP', name: 'Cash', kind: 'cash', value: 500 }] } }, { today: TODAY, firstYear: 2026, lastYear: 2048, firstRung: 2029 });
  const H = heldForTestOf({ strategyId: 'full-il-gilt', planHolds: { gilts: 150000 }, ladder, lp, phase: 'drawing', lastYear: 2048, list: L,
    held: { dated: true, pension: { byClass: { shares: 0, bonds: L.valueGilts, cash: 500, other: 0 } } } });
  it('the cash is the cash held and the gilt at its worth today; the rest comes in the year it is paid', () => {
    expect(H.said).toContain('giltsForCashYears');
    expect(H.held.outside.cash).toBeCloseTo(500 + L.gilts[0].valueToday, 6);
    expect(H.held.cashArrives).toEqual([{ year: 2026, amount: L.cashYearsArrive[2026] }]);
    expect(H.fromList.cashYearsStart).toBeCloseTo(L.gilts[0].valueToday, 6);
    expect(normaliseHeld(H.held).cashArrives).toEqual([{ year: 2026, amount: L.cashYearsArrive[2026] }]);
  });
  it('a plan with no such gilt holds nothing to come in (its input is as before)', () => {
    const L2 = heldListOf({ holdings: { lines: [{ wrapper: 'SIPP', name: 'Cash', kind: 'cash', value: 500 }] } }, { today: TODAY, firstYear: 2026, lastYear: 2048, firstRung: 2029 });
    expect(L2.cashYearsStart).toBe(0);
    expect(L2.cashYearsArrive).toEqual({});
    expect(normaliseHeld({ ladder: [], outside: { cash: 5 } }).cashArrives).toBeUndefined();
  });
});

describe('Kim’s table of what pays each year', () => {
  it('starts from the list’s cash and the gilt at its worth today, and says the £349 that comes in 2026/27: the total said less the worth said', async () => {
    const plan = kimPlan();
    const T = await testTodayOf(plan, contextFor(plan, { now: KIM_OPEN }), { planOf: buildOn(KIM_OPEN) });
    const Y = heldYearsOf({ plan, T, planOf: buildOn(KIM_OPEN) });
    expect(Y.start.cash).toBeCloseTo(4 + 20993.70, 1);
    expect(Y.recon.cash).toBeCloseTo(0, 6);
    expect(Y.totals.cashArrives).toBeCloseTo(349.79, 1);
    expect(Y.rows[0].Y).toBe(2026);
    expect(Y.rows[0].cashArrives).toBeCloseTo(349.79, 1);
    // what the cash pays over the years is as before: £4 + £21,343.49
    expect(Y.totals.fromCash).toBeCloseTo(4 + 21343.49, 0);
    const t = textOf(heldYearsHtml(Y));
    // (each said in whole pounds: £21,343 in all less £20,994 worth today is £349, never the £350 the rest rounds to on its own)
    expect(t).toContain('Cash: £20,998 held, £349 a short gilt pays above what it is worth today,');
    expect(t).toContain('it is counted with your cash for these years at what it is worth today, £20,994, in the cash above, and pays £21,343 in all with its interest, the rest coming into your cash in the year it is paid;');
    expect(t).toContain('£349 of what ' + kimShortGilt().name + ' pays this year, its interest and what it repays above what it is worth today, comes into your cash this year.');
    expect(t).not.toContain('£21,347 held');
    expect(t).not.toContain('£350');
  });
});

describe('the rest said is the total said less the worth said (restSaidOf)', () => {
  it('one year, by hand; two years, the last takes what the rounding leaves; nothing above its worth', async () => {
    const { restSaidOf } = await import('../src/reading/heldGilts.js');
    expect(restSaidOf({ start: 20993.70, cash: 21343.49, arrives: { 2026: 349.79 } })).toEqual({ byYear: { 2026: 349 }, all: 349 });
    // made up: worth £10,000.40, pays £10,601.20 in all, £300.40 in 2027/28 and £300.40 in 2028/29: said £10,000, £10,601, so £601
    expect(restSaidOf({ start: 10000.40, cash: 10601.20, arrives: { 2028: 300.40, 2027: 300.40 } })).toEqual({ byYear: { 2027: 300, 2028: 301 }, all: 601 });
    expect(restSaidOf({ start: 5000, cash: 5000, arrives: {} })).toEqual({ byYear: {}, all: 0 });
  });
});
