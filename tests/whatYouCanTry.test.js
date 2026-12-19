/**
 * "What you can try" on From here (a gilt ladder tested on what is held): the rows as data and their words (src/ui/fromHereView.js
 * fromHereTryRowsOf, fromHereTryHtml), the Review's try read from its one place (src/ui/heldTest.js), and the engine's "no sale"
 * (held.noSale). Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { fromHereTryRowsOf, fromHereTryHtml, tryLabelOf, tryLessCostWords, TRY_HEADING, TRY_LINE, TRY_COST, TRY_COLUMNS, TRY_LESS_SHARES } from '../src/ui/fromHereView.js';
import { TRY_DEFAULT, TRY_YEARS, tryDefaultSaleOf, tryDefaultYearsOf, tryYearsOfferedOf } from '../src/ui/heldTest.js';
import { normaliseHeld, heldSellsOf } from '../src/services/AsHeldInput.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { joPlan, JO_OPEN } from './helpers/joOneAnswer.js';

const many = (o = {}) => ({ futures: 60, full: 47, short: 13, timing: { ages: { earliest: 88 } }, left: { middle: 123456 }, ...o });
const one = (o = {}) => ({ futures: 1, full: 1, short: 0, timing: { ages: {} }, left: { middle: 40000 }, ...o });

describe('the words', () => {
  it('the heading, the line under it and the columns', () => {
    expect(TRY_HEADING).toBe('What you can try');
    expect(TRY_LINE).toBe('The same test with one thing changed in each row. Nothing here is a recommendation and nothing is saved: each row shows what that change would do on these figures.');
    expect(TRY_COLUMNS).toEqual(['What is tried', 'Pays every year', 'First falls short', 'Left at the end (middle)', 'What it costs']);
    expect(TRY_LESS_SHARES).toEqual([0.05, 0.1, 0.15]);
  });
  it('each row\'s label', () => {
    expect(tryLabelOf({ kind: 'asIs' })).toBe('As it is');
    expect(tryLabelOf({ kind: 'less', share: 0.05 })).toBe('Take up to 5% less in a year whose own money runs short');
    expect(tryLabelOf({ kind: 'less', share: 0.1 })).toBe('Take up to 10% less in a year whose own money runs short');
    expect(tryLabelOf({ kind: 'less', share: 0.15 })).toBe('Take up to 15% less in a year whose own money runs short');
    expect(tryLabelOf({ kind: 'sale', age: 75, fall: 30 })).toBe('Sell the gilts for the years after age 75 into shares after a fall of 30%');
    expect(tryLabelOf({ kind: 'sale', fall: 30 })).toBe('Sell the gilts for the years after age … into shares after a fall of 30%');
    expect(tryLabelOf({ kind: 'keep' })).toBe('Keep every gilt: no sale after a fall');
    expect(tryLabelOf({ kind: 'isa', isa: 24000 })).toBe('Count the ISA your plan keeps aside (£24,000)');
  });
  it('each row\'s cost', () => {
    expect(TRY_COST.asIs).toBe('—');
    expect(TRY_COST.sale).toBe('What is sold is never bought back. Shares can fall further, and a gilt sold before it ends can fetch more or less than counted.');
    expect(TRY_COST.keep).toBe('No shares are bought after a fall, so nothing can grow back that way.');
    expect(TRY_COST.isa).toBe('Nothing is kept aside: the ISA is spent with the rest.');
    expect(tryLessCostWords(many({ less: { n: 20, years: 3, total: 14000 } }))).toBe('In the middle future that uses it, 3 years at a lower amount: £14,000 less in all.');
    expect(tryLessCostWords(many({ less: { n: 1, years: 1, total: 900 } }))).toBe('In the middle future that uses it, 1 year at a lower amount: £900 less in all.');
    expect(tryLessCostWords(one({ less: { n: 1, years: 2, total: 2000 } }))).toBe('2 years at a lower amount: £2,000 less in all.');
    expect(tryLessCostWords(many())).toBe('No year needed it.');
  });
  it('never a word of advice, nor a word the planner never uses', () => {
    const all = [TRY_HEADING, TRY_LINE.replace('Nothing here is a recommendation', ''), ...Object.values(TRY_COST), ...['asIs', 'keep'].map((kind) => tryLabelOf({ kind })), tryLabelOf({ kind: 'less', share: 0.1 }), tryLabelOf({ kind: 'sale', age: 75, fall: 30 }), tryLabelOf({ kind: 'isa', isa: 1 }), tryLessCostWords(many({ less: { n: 2, years: 2, total: 5 } }))].join(' ');
    for (const w of [/should/i, /consider/i, /suggest/i, /recommend/i, /bridge/i, /run-up/i, /advance/i, /borrow/i, /overdraft/i]) expect(all).not.toMatch(w);
  });
});

describe('the rows as data', () => {
  const tries = [
    { kind: 'asIs', d: many() },
    { kind: 'less', share: 0.05, d: many({ full: 50, short: 10, less: { n: 12, years: 2, total: 1500 } }) },
    { kind: 'less', share: 0.1, d: many({ full: 60, short: 0, timing: { ages: {} }, less: { n: 13, years: 3, total: 14000 } }) },
    { kind: 'less', share: 0.15 },
    { kind: 'sale', fall: 30 },
    { kind: 'isa', isa: 24000, d: null, cannot: 'failed' }
  ];
  const rows = fromHereTryRowsOf(tries);
  it('each column, row by row', () => {
    expect(rows.map((r) => r.key)).toEqual(['asIs', 'less-5', 'less-10', 'less-15', 'sale', 'isa']);
    expect(rows[0]).toMatchObject({ label: 'As it is', bold: true, working: false, pays: '47 of 60 futures', first: 'Age 88', left: '£123,000', cost: '—' });
    expect(rows[1]).toMatchObject({ pays: '50 of 60 futures', first: 'Age 88', cost: 'In the middle future that uses it, 2 years at a lower amount: £1,500 less in all.' });
    expect(rows[2]).toMatchObject({ pays: '60 of 60 futures', first: '—', cost: 'In the middle future that uses it, 3 years at a lower amount: £14,000 less in all.' });
    expect(rows[3]).toMatchObject({ working: true, pays: '…', first: '…', left: '…', cost: '…' });
    expect(rows[4]).toMatchObject({ working: true, label: 'Sell the gilts for the years after age … into shares after a fall of 30%' });
    expect(rows[5]).toMatchObject({ pays: 'Could not be tested', first: '—', left: '—', cost: '—' });
  });
  it('a test with one future: "Yes" or "No, short from age …"', () => {
    const [a, b] = fromHereTryRowsOf([{ kind: 'asIs', d: one({ short: 1, full: 0, timing: { ages: { earliest: 88 } } }) }, { kind: 'keep', d: one() }]);
    expect(a).toMatchObject({ pays: 'No, short from age 88', first: 'Age 88', left: '£40,000' });
    expect(b).toMatchObject({ pays: 'Yes', first: '—', cost: TRY_COST.keep });
  });
  it('the table: heading, line, columns, a row each, the working line until every run is back', () => {
    const h = fromHereTryHtml(rows, { done: 4, total: 6 });
    expect(h).toContain('What you can try');
    expect(h).toContain('data-fh-try-line="1">' + TRY_LINE.replace(/:/g, ':'));
    expect(h).toContain('Working: 4 of 6 runs done…');
    expect((h.match(/<tr data-fh-try=|<tr style="font-weight:700;" data-fh-try=/g) || []).length).toBe(6);
    expect(fromHereTryHtml(rows, { done: 6, total: 6 })).not.toContain('Working');
    expect(fromHereTryHtml([], { done: 0, total: 0 })).toBe('');
  });
});

describe('the Review\'s try, read from its one place', () => {
  it('its defaults: a fall of 30% from the high, the last 5 years (or the fewest offered)', () => {
    expect(TRY_DEFAULT).toEqual({ fall: 30, from: 'high', years: 5 });
    expect(tryDefaultYearsOf([2, 5, 10])).toBe(5);
    expect(tryDefaultYearsOf([2])).toBe(2);
    expect(tryDefaultSaleOf([2, 5])).toEqual({ from: 'high', fall: 30, lastYears: 5 });
    expect(tryDefaultSaleOf([])).toBe(null);
  });
  it('the years offered are the ladder years held after this tax year', () => {
    const runR = { plan: { years: [2026, 2027, 2028, 2029, 2030, 2031].map((Y) => ({ Y, from: 'rung-' + Y, need: 1000 })) } };
    expect(tryYearsOfferedOf(runR, null, 2026)).toEqual([2, 5]);
    expect(tryYearsOfferedOf(runR, [{ year: 2030, pays: 1000 }], 2026)).toEqual([]);
    expect(TRY_YEARS).toEqual([2, 5, 10]);
  });
});

describe('no sale after a fall (held.noSale)', () => {
  it('is kept only when said, and decides whether a run as held sells', () => {
    expect(normaliseHeld({ ladder: [], outside: {} }).noSale).toBe(undefined);
    expect(normaliseHeld({ ladder: [], outside: {}, noSale: 'yes' }).noSale).toBe(undefined);
    expect(normaliseHeld({ ladder: [], outside: {}, noSale: true }).noSale).toBe(true);
    expect(heldSellsOf('gilt-rotation', normaliseHeld({ ladder: [], outside: {} }))).toBe(true);
    expect(heldSellsOf('gilt-rotation', normaliseHeld({ ladder: [], outside: {}, noSale: true }))).toBe(false);
    expect(heldSellsOf('full-il-gilt', normaliseHeld({ ladder: [], outside: {} }))).toBe(false);
    expect(heldSellsOf('full-il-gilt', normaliseHeld({ ladder: [], outside: {}, sale: { fall: 30, lastYears: 2 } }))).toBe(true);
  });
  it('on the ladder with rotation (Jo, made up), it is the test of the full ladder on the same holdings, figure for figure', () => {
    const now = JO_OPEN;
    const plan = joPlan();
    const build = (s) => enginePlanOf({ settings: s, now: now.toISOString() });
    const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: build });
    expect(T.settings.strategyId).toBe('gilt-rotation');
    const held = runWithHeld(T).held;
    expect(held).toBeTruthy();
    const p = build(T.settings);
    const kept = stressTestStrategy('gilt-rotation', { ...p, held: { ...held, noSale: true } });
    const full = stressTestStrategy('full-il-gilt', { ...p, held });
    expect(kept.futuresMc).toEqual(full.futuresMc);
    expect(kept.failAges).toEqual(full.failAges);
    expect(fromHereOf(kept, p)).toEqual(fromHereOf(full, p));
    const sells = stressTestStrategy('gilt-rotation', { ...p, held });
    expect(sells.signature.rotateCutAge).toBeGreaterThan(0);
    expect(kept.signature.rotateCutAge).toBe(undefined);
  });
});
