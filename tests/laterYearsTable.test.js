/**
 * "What you hold, year by year" (src/reading/heldYears.js, src/ui/heldYearsView.js) where a year's own money runs short and money
 * held for later years pays it: the column (only when some year uses it), "Not paid" only what nothing held could pay, every row
 * and "All the years" adding up to the pound, and the sentences under the table. Kim (made up, tests/helpers/kimHeld.js): the
 * years before her first gilt need more than her other holdings, and some later years have only interest and money carried.
 * A table made by hand for the words. Every figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { leePlan } from './helpers/leeHeld.js';
import { JO_OPEN } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { heldYearsHtml, heldYearsText } from '../src/ui/heldYearsView.js';

const text = (html) => new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document.getElementById('b').textContent.replace(/\s+/g, ' ').trim();
const tableOf = (plan, now) => {
  const build = (s) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); p.mcRuns = 60; p.stride = 36; return p; };
  const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: build });
  const p = build(T.settings);
  const r = stressTestStrategy(T.settings.strategyId, { ...p, held: runWithHeld(T).held });
  return heldYearsOf({ plan, T, planOf: build, r });
};
const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');

describe('Kim: the years paid in part from money held for later years', () => {
  const Y = tableOf(kimPlan(), KIM_OPEN);
  const T = Y.totals;
  it('every row adds up to the pound: gilts + money carried + cash + selling + money held for later years + not paid = the need', () => {
    for (const r of Y.rows) expect(r.byGilts + r.fromCarried + r.fromCash + r.fromLump + r.soldTotal + r.fromLater + r.short).toBeCloseTo(r.need, 4);
    expect(T.byGilts + T.fromCarried + T.fromCash + T.fromLump + T.bonds + T.own + T.shares + T.fromLater + T.short).toBeCloseTo(T.need, 4);
  });
  it('some years take from later years; nothing is left unpaid on the table\'s prices', () => {
    expect(Y.later.years).toEqual([2028, 2031, 2035, 2041]);
    expect(T.fromLater).toBeGreaterThan(50000);
    expect(T.short).toBeLessThan(0.5);
    expect(Y.later.first).toBe(null);
    // what later years' gilts pay to make it good: what was taken, and what the gilts would have earned in the meantime
    expect(T.madeGood).toBeGreaterThan(T.fromLater);
    for (const r of Y.rows) if (r.madeGood > 0) expect(r.byGilts + r.carriedOn + r.madeGood).toBeCloseTo(r.gilts.reduce((t, g) => t + g.amount, 0), 4);
  });
  it('the cash still adds up: held + what comes in + what the gilts pay above their years (less what makes good) = what pays years + what is left', () => {
    expect(Y.start.cash + T.arrives + T.carriedOn + T.cashArrives).toBeCloseTo(T.fromCash + T.fromCarried + T.fromLump + Y.end.cash, 4);
  });
  it('the column, the rows in words and the sentences', () => {
    const t = text(heldYearsHtml(Y));
    expect(t).toContain('From money held for later years');
    expect(heldYearsText(Y).find((x) => x.startsWith('2028/29'))).toContain('from later years ' + gbp(Y.rows.find((r) => r.Y === 2028).fromLater));
    expect(t).toContain('4 years (2028/29, 2031/32, 2035/36, 2041/42) are paid in part from money held for later years, taken early.');
    expect(t).toContain('of it is taken early from money held for later years');
    expect(t).toContain('That leaves less for the later years, and they are still paid in full.');
    expect(t).toMatch(/Money held for later years: £[\d,]+ taken early for the years above; £[\d,]+ of what your gilts pay in later years makes it good, with the £[\d,]+ they would have earned in the meantime\./);
    expect(t).toMatch(/of what they pay makes good money taken early for an earlier year/);
    expect(t).not.toMatch(/\bbridge\b|run-up|advance|borrow|overdraft/i);
  });
});

describe('a plan whose years are all paid from what they hold: no column, no sentence', () => {
  it('Lee', () => {
    const Y = tableOf(leePlan(), JO_OPEN);
    expect(Y.later).toBe(null);
    const t = text(heldYearsHtml(Y));
    expect(t).not.toContain('money held for later years');
  });
});

describe('a table made by hand: the words', () => {
  // Jo (made up): 2027/28 needs £30,000: £10,000 cash, £20,000 from later years; 2028/29 and 2029/30 paid by gilts of £30,000,
  // the last making good £20,400 (the £20,000 and £400 the gilts would have earned) from its part of the need, so it is
  // £20,400 short
  const row = (Y, age, o) => ({ Y, age, months: 12, need: 30000, gilts: [], byGilts: 0, carriedOn: 0, madeGood: 0, fromLater: 0, fromCarried: 0, fromCash: 0, arrives: 0, fromLump: 0, sold: { bonds: 0, own: 0, shares: 0 }, soldTotal: 0, short: 0, typed: false, funded: false, endsHere: [], ...o });
  const rows = [
    row(2027, 62, { fromCash: 10000, fromLater: 20000 }),
    row(2028, 63, { gilts: [{ name: 'Your gilts', amount: 30000, kind: 'assumed' }], byGilts: 30000, funded: true }),
    row(2029, 64, { gilts: [{ name: 'Your gilts', amount: 30000, kind: 'assumed' }], byGilts: 9600, madeGood: 20400, short: 20400 })
  ];
  const Y = { rows, totals: { need: 90000, byGilts: 39600, carriedOn: 0, madeGood: 20400, fromLater: 20000, fromCarried: 0, fromCash: 10000, arrives: 0, fromLump: 0, cashArrives: 0, bonds: 0, own: 0, shares: 0, short: 20400 },
    start: { cash: 10000, bonds: 0, shares: 0, own: 0 }, end: { cash: 0, bonds: 0, shares: 0, own: 0 }, charges: { shares: 0, own: 0 }, forCash: [],
    near: { from: 2027, to: 2027, firstGiltYear: 2028, need: 30000, cash: 10000, interest: 0, selling: 0, short: 0, fromLater: 20000, worth: 0, expected: [], fromExpected: 0, shortGilt: 0, shortGiltWorth: 0, isaAside: 0 },
    later: { years: [2027], short: 20400, first: { Y: 2029, age: 64 } }, assumed: false, typed: false, shortFutures: 0, futures: 1 };
  const t = text(heldYearsHtml(Y));
  it('the row and "All the years" with the column', () => {
    expect(t).toContain('2027/2862£30,000——£10,000—£20,000—');
    expect(t).toContain('All the years£90,000£39,600£0£10,000£0£20,000£20,400');
  });
  it('under the table: what is taken early, what that leaves short and from when', () => {
    expect(t).toContain('Before 2028/29, the first year one of your gilts repays, your plan takes £30,000 from your pension (2027/28). Of that, your cash £10,000 pay £10,000. £20,000 is left to come from selling your other holdings, which are worth £0 today: £20,000 less than that. If prices only keep pace with inflation, £20,000 of it is taken early from money held for later years. That leaves less for the later years: £20,400 of them is not paid, from 2029/30 (age 64). The chance above is the test of whether they rise enough.');
    expect(t).toContain('2027/28 is paid in part from money held for later years, taken early.');
    expect(t).toContain('£20,400 of what they pay makes good money taken early for an earlier year');
    expect(t).toContain('Money held for later years: £20,000 taken early for the years above; £20,400 of what your gilts pay in later years makes it good, with the £400 they would have earned in the meantime.');
  });
});
