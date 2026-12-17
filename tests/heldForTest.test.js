/**
 * 7.28.0: on a gilt ladder plan, the Review tests what you hold beside what your plan holds. The rules, one by one:
 *   1. the one mapping from what is held to the test's input (services/HeldForTest.js): the ways, the ladder held in its order
 *      (typed rungs, then the gilts against the plan's at the margin's edges), what is outside the ladder, the ISA
 *   2. the block's words (src/ui/reviewView.js): the two rows, the sentence by case, when, how it was counted, the choice,
 *      "In short", every data-on-* parsed; the schedule bought up front's one sentence
 *   3. Moving's line above the ladder's table where the rungs are not typed
 * Every person and figure here is made up.
 */
import { describe, it, expect } from 'vitest';
import { heldForTestOf, planLadderYearsOf, typedRungsOf, OTHER_AS, OTHER_AS_DEFAULT, OTHER_SAID } from '../src/services/HeldForTest.js';
import { HELD_MARGIN } from '../src/services/HeldAgainstPlan.js';
import { normaliseHeld, HELD_REASONS } from '../src/services/AsHeldInput.js';
import { heldSection, heldTestHtml, heldCountSentence, heldWhenSentence, heldCountedLines, heldShortLine, sectionsOf, HELD_PLAN_SENTENCE, HELD_REST_SENTENCE, HELD_CANNOT, HELD_WORKING, HELD_ROWS, HELD_COUNTED_HEAD, OTHER_AS_WORDS } from '../src/ui/reviewView.js';
import { heldTestOf, heldSideOf, heldTestInputOf } from '../src/ui/heldTest.js';
import { heldGiltsLine, movingHtml } from '../src/ui/movingByClassView.js';
import { handlersOf } from './helpers/handlers.js';

// a made-up ladder: two cash years (2026, 2027), then rungs 2028 to 2032; the plan in the tax year 2026
const LADDER = { years: [
  { Y: 2026, from: 'cash', need: 15000 }, { Y: 2027, from: 'cash', need: 26000 },
  { Y: 2028, from: 'rung-2028', need: 26000 }, { Y: 2029, from: 'rung-2029', need: 26000 }, { Y: 2030, from: 'rung-2030', need: 20000 },
  { Y: 2031, from: 'none', need: 0 }, { Y: 2032, from: 'rung-2032', need: 18000 }
], orders: [] };
const LP = { taxYear: 2026, cashYears: { need: 41000, months: 18 } };
const PLAN = { gilts: 80000, cash: 41000, left: 79000, invested: false, amounts: { shares: 0, bonds: 80000, cash: 120000, other: 0 }, total: 200000 };
const reading = (byClass, from = 'record') => ({ dated: true, pension: { from, asOf: '2026-09', byClass } });
const of = (byClass, o = {}) => heldForTestOf({ strategyId: 'gilt-rotation', held: reading(byClass), planHolds: PLAN, ladder: LADDER, lp: LP, ...o });

describe('1. the mapping from what is held to the test\'s input', () => {
  it('only the two ladder ways (and the two pot ways), drawing, with a dated reading by class; every other way says why, never a guess', () => {
    const held = { shares: 50000, bonds: 80000, cash: 70000, other: 0 };
    for (const way of ['floor-the-schedule', 'ladder-and-ratchet', 'bridge-and-engine', 'floor-and-flex', 'floor-to-age', null]) {
      expect(heldForTestOf({ strategyId: way, held: reading(held), planHolds: PLAN, ladder: LADDER, lp: LP }), String(way)).toEqual({ no: HELD_REASONS.wayNotHeld });
    }
    // Pots & Valves and Buckets in order map their pots as held, with no ladder (tests/potsAsHeld.test.js)
    for (const way of ['pots-and-valves', 'buckets-in-order']) expect(heldForTestOf({ strategyId: way, held: reading(held), planHolds: { shares: 50000, bonds: 80000, cash: 70000, other: 0 } }).held.ladder, way).toEqual([]);
    expect(of(held, { phase: 'saving' })).toEqual({ no: 'saving' });
    expect(of(held, { phase: 'drawing' }).held).toBeTruthy();
    expect(heldForTestOf({ strategyId: 'full-il-gilt', held: { dated: false, pension: { byClass: held } }, planHolds: PLAN, ladder: LADDER, lp: LP })).toEqual({ no: 'noHeld' });
    expect(heldForTestOf({ strategyId: 'full-il-gilt', held: reading(held), planHolds: null, ladder: LADDER, lp: LP })).toEqual({ no: 'noPlan' });
  });
  it('the plan\'s ladder is its rungs after the tax year it is in: its cash years are not in it', () => {
    expect(planLadderYearsOf(LADDER, LP)).toEqual([{ year: 2028, pays: 26000 }, { year: 2029, pays: 26000 }, { year: 2030, pays: 20000 }, { year: 2032, pays: 18000 }]);
    expect(planLadderYearsOf(LADDER, { taxYear: 2028 })).toEqual([{ year: 2029, pays: 26000 }, { year: 2030, pays: 20000 }, { year: 2032, pays: 18000 }]);
  });
  it('a typed rung replaces its own year alone: every other year is counted by the gilts rule, so no gilt is dropped', () => {
    const funded = { 2028: 26000, 2030: 10000, 2026: 5000, 2029: 0 };
    expect(typedRungsOf(funded, LP)).toEqual([{ year: 2028, pays: 26000 }, { year: 2030, pays: 10000 }]);
    for (const bonds of [10000, 80000, 300000]) {
      const M = of({ shares: 50000, bonds, cash: 20000, other: 0 }, { funded });
      const N = of({ shares: 50000, bonds, cash: 20000, other: 0 });
      const typed = new Map([[2028, 26000], [2030, 10000]]);
      const want = new Map(N.held.ladder.map((r) => [r.year, r.pays]));
      for (const [Y, v] of typed) want.set(Y, v);
      expect(M.held.ladder).toEqual([...want.entries()].map(([year, pays]) => ({ year, pays })).sort((a, b) => a.year - b.year));
      expect(M.said[0]).toBe('rungsTyped');
      expect(M.said[1]).toBe(N.said[0]);
      expect(M.held.outside.bonds).toBe(N.held.outside.bonds);
      expect(M.ladderShare).toBe(N.ladderShare);
    }
    expect(of({ shares: 50000, bonds: 80000, cash: 20000, other: 0 }, { funded: {} }).said[0]).toBe('giltsAsPlanLadder');   // nothing typed: the gilts rule
  });
  it('the three branches of the gilts rule, at the margin\'s edges (a twentieth of the pension either way)', () => {
    expect(HELD_MARGIN).toBe(0.05);
    // the pension is 200,000 in every case below: the margin is 10,000; the plan's gilts are 80,000
    const at = (bonds) => of({ shares: 200000 - bonds - 20000, bonds, cash: 20000, other: 0 });
    for (const bonds of [70000, 80000, 90000]) {
      const M = at(bonds);
      expect(M.said[0], String(bonds)).toBe('giltsAsPlanLadder');
      expect(M.held.ladder).toEqual(planLadderYearsOf(LADDER, LP));
      expect(M.held.outside.bonds).toBeUndefined();
    }
    const below = at(69999);
    expect(below.said[0]).toBe('giltsShareOfLadder');
    expect(below.ladderShare).toBeCloseTo(69999 / 80000, 12);
    expect(below.held.ladder.map((r) => r.year)).toEqual([2028, 2029, 2030, 2032]);
    below.held.ladder.forEach((r, i) => expect(r.pays).toBeCloseTo(planLadderYearsOf(LADDER, LP)[i].pays * 69999 / 80000, 9));
    const above = at(90001);
    expect(above.said[0]).toBe('giltsOverLadder');
    expect(above.held.ladder).toEqual(planLadderYearsOf(LADDER, LP));
    expect(above.held.outside.bonds).toBeCloseTo(10001, 9);
    expect(at(0).held.ladder).toEqual([]);   // no gilts at all: the ladder holds nothing, every year is paid from outside it
  });
  it('outside the ladder: cash and shares as held, other holdings on a preset (gold unless chosen); the ISA where the plan keeps its money left over', () => {
    const held = { shares: 50000, bonds: 80000, cash: 20000, other: 30000 };
    expect(OTHER_AS).toEqual(['gold', 'singleCompany', 'veryVolatile']);
    expect(OTHER_AS_DEFAULT).toBe('gold');
    const M = of(held, { isa: 15000 });
    expect(M.held.outside).toEqual({ cash: 35000, shares: 50000, own: [{ amount: 30000, preset: 'gold' }] });
    expect(M.said).toEqual(['giltsAsPlanLadder', 'otherAsGold', 'rotationAsWay', 'isaAsPlanned']);
    for (const k of OTHER_AS) {
      const X = of(held, { otherAs: k });
      expect(X.held.outside.own).toEqual([{ amount: 30000, preset: k }]);
      expect(X.said).toContain(OTHER_SAID[k]);
    }
    expect(of(held, { otherAs: 'nonsense' }).held.outside.own[0].preset).toBe('gold');
    const inShares = heldForTestOf({ strategyId: 'full-il-gilt', held: reading(held), planHolds: { ...PLAN, invested: true }, ladder: LADDER, lp: LP, isa: 15000 });
    expect(inShares.held.outside).toEqual({ cash: 20000, shares: 65000, own: [{ amount: 30000, preset: 'gold' }] });
    expect(inShares.said).not.toContain('rotationAsWay');   // the full ladder has no rotation
    expect(of({ shares: 50000, bonds: 80000, cash: 70000, other: 0 }).said).not.toContain('isaAsPlanned');   // no ISA: no line for it
    expect(M.cashYears).toBe(41000);
  });
  it('the input is the engine lane\'s shape: normaliseHeld reads it as given', () => {
    const M = of({ shares: 50000, bonds: 60000, cash: 20000, other: 30000 }, { isa: 5000 });
    const H = normaliseHeld(M.held);
    expect(H.ladder).toEqual(M.held.ladder.map((r) => ({ year: r.year, pays: r.pays })));
    expect(H.outside).toMatchObject({ shares: 50000, cash: 25000, bonds: 0, own: [{ amount: 30000, preset: 'gold' }] });
    expect(H.order.flat()).toEqual(['cash', 'bonds', 'own', 'shares']);   // the engine's default order
    expect(H.sale).toBeNull();   // the way's own sale rule
  });
  it('pure: reading the same thing twice gives the same input, and nothing given is changed', () => {
    const args = { strategyId: 'full-il-gilt', held: reading({ shares: 50000, bonds: 60000, cash: 20000, other: 0 }), planHolds: PLAN, ladder: LADDER, lp: LP, funded: { 2029: 9000 }, isa: 1 };
    const before = JSON.stringify(args);
    expect(heldForTestOf(args)).toEqual(heldForTestOf(args));
    expect(JSON.stringify(args)).toBe(before);
  });
  it('the Review\'s input only when 7.27.0\'s block shows', () => {
    const V = { differs: false, plan: PLAN };
    expect(heldTestInputOf({}, { heldVsPlan: V, settings: { strategyId: 'full-il-gilt' } })).toBeNull();
    expect(heldTestInputOf({}, { heldVsPlan: null, settings: { strategyId: 'full-il-gilt' } })).toBeNull();
    const W = { differs: true, plan: PLAN };
    Object.defineProperty(W, 'basis', { value: { ladder: LADDER, lp: LP, reading: reading({ shares: 50000, bonds: 80000, cash: 70000, other: 0 }) }, enumerable: false });
    const plan = { transition: { funded: { 2028: 1000 } } };
    const M = heldTestInputOf(plan, { heldVsPlan: W, settings: { strategyId: 'full-il-gilt' }, phase: 'drawing', runPlan: { isa: 7000, isaHold: false } });
    expect(M.said[0]).toBe('rungsTyped');
    expect(M.said.slice(2)).toEqual(['isaAsPlanned']);
    expect(M.held.outside.cash).toBe(77000);
    expect(heldTestInputOf(plan, { heldVsPlan: W, settings: { strategyId: 'full-il-gilt' }, phase: 'drawing', runPlan: { isa: 7000, isaHold: true } }).held.outside.cash).toBe(70000);
    expect(heldTestInputOf(plan, { heldVsPlan: W, settings: { strategyId: 'floor-the-schedule' } })).toEqual({ no: 'wayNotHeld' });
  });
});

// ---- 2. the block's words --------------------------------------------------------------------------------------------------

const side = (o) => ({ futures: 1000, full: 1000, short: 0, chance: 100, one: false, left: { low: 100000, middle: 150000, high: 300000 }, endAge: 90, failYears: [], ...o });
const T0 = (plan, held, o = {}) => ({ state: 'done', otherAs: 'gold', hasOther: false, plan: side(plan), held: side(held), said: ['giltsShareOfLadder', 'isaAsPlanned'], assumes: ['ladderPricedAsWay', 'cashHoldsValue', 'sharesOnShareSeries', 'drawnMonthly'], ladderShare: 0.71, cashYears: true, outside: { cash: 20000, shares: 150000 }, ...o });
const V = { differs: true, plan: { ...PLAN, amounts: { shares: 0, bonds: 80000, cash: 120000, other: 0 } }, held: { amounts: { shares: 100000, bonds: 60000, cash: 40000, other: 0 }, total: 200000, from: 'record', asOf: '2026-09' } };
const text = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

describe('2. what the Review shows', () => {
  it('the two rows, the counts and the middle future\'s figure; the plan\'s sentence replaced', () => {
    const T = T0({}, { full: 959, short: 41, chance: 95.9, failYears: [{ taxYear: 2027, n: 10 }, { taxYear: 2030, n: 10 }, { taxYear: 2031, n: 21 }], left: { low: 0, middle: 412345, high: 900000 } });
    const h = heldTestHtml(T);
    expect(text(h)).toContain('Paid in full to 90');
    expect(text(h)).toContain('Left at 90, middle future');
    expect(text(h)).toContain(HELD_ROWS.plan + ' 1,000 of 1,000 (100%) £150,000');
    expect(text(h)).toContain(HELD_ROWS.held + ' 959 of 1,000 (95.9%) £412,000');
    // (7.32.0) the answer is the row as you hold it; the plan's holdings are the comparison
    expect(text(h).indexOf(HELD_ROWS.held)).toBeLessThan(text(h).indexOf(HELD_ROWS.plan));
    expect(text(h)).toContain('If you held what your plan holds, 41 fewer futures in 1,000 would fall short than as you hold it.');
    expect(text(h)).toContain('Of the 41 futures that fall short as you hold it, the earliest first falls short in 2027/28, and half have fallen short by 2031/32.');
    expect(text(h)).toContain(HELD_REST_SENTENCE);
    expect(text(h)).not.toContain(HELD_PLAN_SENTENCE);
    const sec = heldSection({ heldVsPlan: V, heldTest: T });
    expect(text(sec)).toContain('What you hold differs from what your plan holds today');
    expect(text(sec)).toContain(HELD_REST_SENTENCE);
    expect(text(sec)).not.toContain(HELD_PLAN_SENTENCE);
  });
  it('the sentence by case: the same, fewer, more; one future; singular', () => {
    expect(heldCountSentence(T0({ full: 950, short: 50 }, { full: 950, short: 50 }))).toBe('If you held what your plan holds, the same number of futures would pay in full.');
    expect(heldCountSentence(T0({ full: 950, short: 50 }, { full: 970, short: 30 }))).toBe('If you held what your plan holds, 20 more futures in 1,000 would fall short than as you hold it.');
    expect(heldCountSentence(T0({ full: 950, short: 50 }, { full: 949, short: 51 }))).toBe('If you held what your plan holds, 1 fewer future in 1,000 would fall short than as you hold it.');
    // the plan's side with one future (fixed sums): every future the same, paid in full or not
    const one = T0({ futures: 1, full: 1, short: 0, one: true }, { full: 988, short: 12 });
    expect(heldCountSentence(one)).toBe('If you held what your plan holds, 12 fewer futures in 1,000 would fall short than as you hold it.');
    expect(text(heldTestHtml(one))).toContain(HELD_ROWS.plan + ' 1,000 of 1,000 (100%)');
    expect(text(heldTestHtml(one))).toContain('If you held what your plan holds, nothing would move with markets, so every future would be the same.');
    expect(heldCountSentence(T0({ futures: 1, full: 0, short: 1, one: true }, { full: 300, short: 700 }))).toBe('If you held what your plan holds, 300 more futures in 1,000 would fall short than as you hold it.');
  });
  it('when: the earliest tax year and the one by which half have; one future; none', () => {
    expect(heldWhenSentence(T0({}, { short: 0 }))).toBe('');
    expect(heldWhenSentence(T0({}, { short: 1, failYears: [{ taxYear: 2044, n: 1 }] }))).toBe('The one future that falls short as you hold it first falls short in 2044/45.');
    expect(heldWhenSentence(T0({}, { short: 150, failYears: [{ taxYear: 2027, n: 145 }, { taxYear: 2043, n: 5 }] }))).toBe('Of the 150 futures that fall short as you hold it, half or more first fall short in 2027/28, the earliest year any does.');
  });
  it('how what is held was counted: one plain line for each thing assumed', () => {
    const lines = (T) => heldCountedLines(T).map((l) => l.text);
    expect(lines(T0({}, {}))).toEqual([
      'Your gilts come to 71% of what your plan’s ladder costs today, so each of its years is counted as paying 71%. If only their price has moved, you can type what each rung will pay on Moving, and they are counted from that.',
      'The years before your first gilt pays, which your plan set cash aside for, are paid from your money outside the ladder, as any year your gilts do not pay.',
      'Cash keeps its value against prices.',
      'Shares follow the same futures as the rest of the test, after charges.',
      'A year your gilts do not pay is paid from your cash first, then from your shares.',
      'Your ISA is counted as your plan has it.'
    ]);
    expect(lines(T0({}, {}, { said: ['giltsAsPlanLadder'] }))[0]).toBe('Your gilts are counted as your plan’s ladder: they pay the years it pays.');
    expect(lines(T0({}, {}, { said: ['rungsTyped'] }))[0]).toBe('A year you typed a rung for on Moving is paid by what you typed for it; every other year is counted as below.');
    expect(lines(T0({}, {}, { said: ['giltsOverLadder'], assumes: ['bondsHoldValue', 'drawnMonthly'], outside: { cash: 1, bonds: 2, shares: 3 } }))).toEqual([
      'Your gilts are counted as your plan’s ladder, and what they come to above its cost today as bonds outside it: money that can be spent now, from the years your plan pays from its cash, before any shares are sold. A gilt’s money comes in the years it pays; a list of your gilts, line by line, on Moving, lets each be counted in those years. If only their price has moved, you can type what each rung will pay on Moving, and they are counted from that.',
      'The years before your first gilt pays, which your plan set cash aside for, are paid from your money outside the ladder, as any year your gilts do not pay.',
      'Bonds outside the ladder keep their value against prices.',
      'A year your gilts do not pay is paid from your cash first, then from your bonds outside the ladder, then from your shares.'
    ]);
    const other = lines(T0({}, {}, { said: ['giltsAsPlanLadder', 'otherAsSingleCompany', 'rotationAsWay'], assumes: ['ownByFigures', 'drawnMonthly'], otherAs: 'singleCompany', outside: { cash: 1, shares: 3, own: [{ amount: 2 }] } }));
    expect(other).toContain('A year your gilts do not pay is paid from your cash first, then from your other holdings, then from your shares.');
    expect(other).toContain('Other holdings are counted like one company’s shares.');
    expect(other).toContain('Your plan’s rotation rule is applied to the gilts you hold.');
  });
  it('the choice for other holdings: three buttons, the one in use pressed, none recommended; their figures stated; every handler parses', () => {
    const T = T0({}, {}, { hasOther: true, otherAs: 'veryVolatile', assumes: ['ownByFigures', 'drawnMonthly'], outside: { cash: 1, own: [{ amount: 2 }] } });
    const h = heldTestHtml(T);
    expect([...handlersOf(h)]).toEqual(['reviewOtherAs']);
    for (const k of OTHER_AS) expect(h).toContain('data-on-click="reviewOtherAs(\'' + k + '\')"');
    expect(h).toContain('aria-pressed="true" data-rv-otheras="veryVolatile"');
    expect((h.match(/aria-pressed="true"/g) || []).length).toBe(1);
    expect(text(h)).toContain(OTHER_AS_WORDS.gold + ' ' + OTHER_AS_WORDS.singleCompany + ' ' + OTHER_AS_WORDS.veryVolatile);
    expect(text(h)).toContain('What each choice assumes');
    expect(text(h)).toContain('Like gold: grows 3% a year after prices on average');
    expect(text(h)).toMatch(/Very volatile: grows 4% a year after prices on average, its value swings by about 75% in a typical year/);
    expect(h).toContain('class="rv-noprint" data-rv-held-otheras="1"');   // the buttons are not printed or copied; the line saying the choice is
    expect(text(heldTestHtml({ ...T, hasOther: false }))).not.toContain('What each choice assumes');
    expect(text(heldTestHtml({ ...T, rerunning: true }))).toContain(HELD_WORKING);
  });
  it('while the run is out, if it fails, or the way cannot be run: 7.27.0\'s sentence stays', () => {
    const working = text(heldSection({ heldVsPlan: V, heldTest: { state: 'working' } }));
    expect(working).toContain(HELD_WORKING);
    expect(working).toContain(HELD_PLAN_SENTENCE);
    const failed = text(heldSection({ heldVsPlan: V, heldTest: { state: 'failed' } }));
    expect(failed).toContain(HELD_PLAN_SENTENCE);
    expect(failed).not.toContain(HELD_WORKING);
    const no = text(heldSection({ heldVsPlan: V, heldTest: { state: 'no', no: 'wayNotHeld' } }));
    expect(no.endsWith(HELD_PLAN_SENTENCE + ' ' + HELD_CANNOT)).toBe(true);
    expect(heldSection({ heldVsPlan: V })).toBe(heldSection({ heldVsPlan: V, heldTest: undefined }));
    expect(heldSection({ heldVsPlan: { ...V, differs: false }, heldTest: T0({}, {}) })).toBe('');   // nothing differs: nothing at all
  });
  it('"In short": the count as you hold it, once (the page\'s own run); no second count beside it', () => {
    expect(heldShortLine(T0({}, { full: 959, short: 41 }))).toBeNull();
    expect(heldShortLine(T0({ full: 959, short: 41 }, { full: 959, short: 41 }))).toBeNull();
    expect(heldShortLine({ state: 'working' })).toBeNull();
    const lasts = { years: 27, startAge: 63, endAge: 90, futures: 1000, full: 1000, short: 0, chance: 100, timing: { byYear: [], ages: {} }, left: { low: 1, middle: 2, high: 3 }, cut: true };
    const ids = (rv) => sectionsOf(rv).find((s) => s.id === 'short').html.match(/data-rv-s="(\w+)"/g);
    const rv = { today: '2026-09-30', phase: 'drawing', lasts, heldVsPlan: V, heldTest: T0({}, { full: 959, short: 41 }) };
    expect(ids(rv)).toEqual(['data-rv-s="lasts"']);
    expect(ids({ ...rv, heldTest: T0({}, {}) })).toEqual(['data-rv-s="lasts"']);
  });
  it('a side read from the page\'s own reading, the tax years from the run\'s first', () => {
    const d = { futures: 1000, full: 990, short: 10, chance: 99, endAge: 90, left: { low: 1, middle: 2, high: 3 }, timing: { byYear: [0, 4, 0, 6] } };
    expect(heldSideOf(d, 2026)).toEqual({ futures: 1000, full: 990, short: 10, chance: 99, one: false, left: d.left, endAge: 90, failYears: [{ taxYear: 2027, n: 4 }, { taxYear: 2029, n: 6 }] });
    expect(heldTestOf({ lasts: d, heldLasts: null, input: null, firstTaxYear: 2026 }).held).toBeNull();
  });
  it('the schedule bought up front with shares recorded: its one sentence in Where you are now', () => {
    const base = { today: '2026-09-30', phase: 'drawing', figures: { from: 'record', month: '2026-09', total: 430000, pots: [{ key: 'pension', value: 430000, month: '2026-09' }], byClass: { month: '2026-09', shares: 150000, bonds: 260000, cash: 20000, other: 0 } } };
    const where = (rv) => sectionsOf(rv).find((s) => s.id === 'where').html;
    expect(text(where({ ...base, strategyId: 'floor-the-schedule' }))).toContain(HELD_CANNOT);
    expect(text(where({ ...base, strategyId: 'full-il-gilt' }))).not.toContain(HELD_CANNOT);
    expect(text(where({ ...base, strategyId: 'floor-the-schedule', figures: { ...base.figures, byClass: { ...base.figures.byClass, shares: 0 } } }))).not.toContain(HELD_CANNOT);
  });
  it('the words tell, never instruct; nothing to sell, buy or move', () => {
    const all = [HELD_PLAN_SENTENCE, HELD_REST_SENTENCE, HELD_CANNOT, HELD_WORKING, HELD_COUNTED_HEAD, ...Object.values(HELD_ROWS),
      text(heldTestHtml(T0({}, { full: 959, short: 41, failYears: [{ taxYear: 2027, n: 41 }] }, { hasOther: true, said: ['giltsOverLadder', 'otherAsGold', 'rotationAsWay', 'isaAsPlanned', 'rungsTyped'], assumes: ['ownByFigures', 'drawnMonthly', 'bondsHoldValue', 'ladderYearsOutsidePlan', 'rungSurplusToCash'], outside: { cash: 1, bonds: 1, shares: 1, own: [{ amount: 1 }] } })))];
    for (const t of all) {
      expect(t).not.toMatch(/\bshould\b|\bmust\b|run-up|bridge|\bsell\b|\bbuy\b|recommend/i);
      expect(t).not.toMatch(/undefined|NaN/);
    }
  });
});

// ---- 3. Moving: one line where the rungs are not typed ------------------------------------------------------------------------

describe('3. Moving: the ladder\'s table where the rungs are not typed', () => {
  const F = { rows: [{ Y: 2028, need: 26000, pays: 0, funded: false, gap: 26000, gapCost: 25000, yearsAway: 1.5 }], fundedYears: [], gapYears: [2028], gapCost: 25000, y: 0.015, budget: 0, orders: { nearest: [], even: { share: 0, years: [2028] }, allAtOnce: { cost: 25000, covered: false } }, cashYears: [], typed: false };
  it('a record holding gilts: the line; a statement: its day; typed rungs or no gilts: none', () => {
    expect(heldGiltsLine({ ...F, heldGilts: { amount: 260000, from: 'record', asOf: '2026-09' } })).toBe('Your record says you hold £260,000 in gilts. This table counts a year as funded only where you type what its rung will pay.');
    expect(heldGiltsLine({ ...F, heldGilts: { amount: 240000, from: 'typed', asOf: '2026-09-20' } })).toBe('You said on 20 September 2026 that you hold £240,000 in gilts. This table counts a year as funded only where you type what its rung will pay.');
    expect(heldGiltsLine({ ...F, typed: true, heldGilts: { amount: 260000, from: 'record', asOf: '2026-09' } })).toBe('');
    expect(heldGiltsLine({ ...F, heldGilts: { amount: 0, from: 'record', asOf: '2026-09' } })).toBe('');
    expect(heldGiltsLine(F)).toBe('');
  });
  it('the line sits above the table and the table\'s sums do not change', () => {
    const M = { ladderWay: true, stopped: true, today: { amounts: { shares: 0, bonds: 0, cash: 0, other: 0 }, total: 0, shares: { shares: 0, bonds: 0, cash: 0, other: 0 } }, funding: F };
    const without = movingHtml(M, {});
    const withLine = movingHtml({ ...M, funding: { ...F, heldGilts: { amount: 260000, from: 'record', asOf: '2026-09' } } }, {});
    expect(withLine.replace(/<p data-mv-held-gilts="1"[^>]*>[^<]*<\/p>/, '')).toBe(without);
    expect(withLine.indexOf('data-mv-held-gilts')).toBeLessThan(withLine.indexOf('<table><thead><tr><th>Tax year'));
    expect([...handlersOf(withLine)].sort()).toEqual([...handlersOf(without)].sort());
  });
});
