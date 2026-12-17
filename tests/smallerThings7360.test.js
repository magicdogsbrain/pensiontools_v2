/**
 * (7.36.0, the not-fixed list, item 7) Smaller things, each on a made-up plan:
 *   a. a plan document that records what was held when it was locked, whose plan's ladder cost more than the pension: the code
 *      before said no pot line at all on the where-you-are strip (its run keeps no cones); now it says the pot held and what
 *      the plan was tested on.
 *   b. the only rule a way follows is told, never an order ("each March you can check", never "each March, check").
 *   c. Moving, a ladder with rotation whose every rung year comes after the cut age: the code before showed nothing at all
 *      under the ladder's years (no table, no line about the later years); now the later years are said, with no table.
 *   d. the strategy card's line on how ladder rungs are costed: only on a run that holds or buys a rung.
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { movingOf } from '../src/services/MovingByClass.js';
import { movingHtml, rotatedWords } from '../src/ui/movingByClassView.js';
import { at, asRead } from './helpers/joOneAnswer.js';
import { leePlan, leeWithNovember } from './helpers/leeHeld.js';
import { lockKim } from './helpers/kimLock.js';
import { unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { ruleWords, FULL_LADDER_RULE } from '../src/ui/ruleWords.js';
import { heldCardHeadHtml } from '../src/ui/heldPages.js';
import { runHasRungs } from '../src/ui/ladderScheduleView.js';
import { readFileSync } from 'node:fs';

const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('c. Moving: a ladder with rotation whose every rung year is after the cut age', () => {
  // Pat: cash for 2026/27 at 64, rungs for 2027/28 and 2028/29 at 65 and 66, the cut at 64
  const LADDER = { years: [
    { Y: 2026, age: 64, from: 'cash', need: 20000 },
    { Y: 2027, age: 65, from: 'rung-2027', need: 20000, matures: '2027-03-22' },
    { Y: 2028, age: 66, from: 'rung-2028', need: 20000, matures: '2028-03-22' }
  ] };
  const now = new Date(2026, 11, 16, 12);
  const plan = { id: 'pat', stressTool: { settings: { strategyId: 'gilt-rotation', retired: true } }, transition: {} };
  const M = movingOf(plan, { now, settings: plan.stressTool.settings, ladder: LADDER, yields: { real: 0.02 }, rotation: { cutAge: 64, trigger: 30 } });

  it('no table to fill: the later years are said, and the cash year', () => {
    expect(M.funding).toBeNull();
    expect(M.rotatedOnly).toEqual({ cutAge: 64, trigger: 30, years: [2027, 2028], cashYears: [2026] });
    const h = movingHtml(M, { yields: { real: 0.02 } });
    expect(h).not.toContain('<table><thead><tr><th>Tax year</th><th>It pays');
    expect(h).toContain('data-mv-rotated="1"');
    expect(text(h)).toContain('Your ladder’s years 2026/27 is the year before your first gilt pays: your plan set cash aside for it. After age 64, 2027/28 to 2028/29 are paid by the rung bought for each year unless shares fall 30% below their high: then the rotation sells those rungs for shares, and those years are paid from the shares instead. Your plan’s test says how often that happens.');
    expect(text(h)).not.toContain('not in the table above');
  });

  it('with a table, the line is as before', () => {
    expect(rotatedWords({ cutAge: 66, trigger: 30, years: [2029] })).toBe('After age 66, 2029/30 is paid by the rung bought for each year unless shares fall 30% below their high: then the rotation sells those rungs for shares, and those years are paid from the shares instead. Your plan’s test says how often that happens; that year is not in the table above or its totals.');
  });
});

describe('a. the strip on a document that records what was held, its ladder costing more than the pension', () => {
  const LEE_DAY = new Date(2026, 11, 11, 12, 0, 0);
  const LEE_UNLOCK = new Date(2026, 11, 11, 9, 0, 0);
  const plain = (h) => text(h).replace(/&#39;/g, '\'').replace(/&amp;/g, '&');
  it('says the pot held, what the plan was tested on, and why there is no range', () => {
    // Lee: unlocked and locked again on what is held (£100,000 in gilts recorded), the plan's ladder costing more than the pension
    let L = asRead(leeWithNovember(leePlan(), { gilts: 100000 }), LEE_DAY);
    const U = at(LEE_UNLOCK, () => unlockPatch(L, { now: LEE_UNLOCK }));
    L = asRead(applyPatch(L, U.patch), LEE_DAY);
    const K = lockKim(L, LEE_DAY);
    const D = K.plan.planDocument;
    expect(D.heldAtLock).toBeTruthy();
    expect(D.heldAtLock.planAs).toBe('prescribed');
    const w = at(LEE_DAY, () => whereAmIFor(K.plan, { now: LEE_DAY }));
    expect(w.pot.noBand).toBe(true);
    const t = plain(whereAmIHtml(w));
    expect(t).toMatch(/The plan was tested on what you held when it was locked on \d+ \w+ 2026: £[\d,]+ in your pension \(/);
    expect(t).toContain('Your plan’s ladder cost more than your pots that day, so the plan keeps no range of pots to set your figure against.');
  });
});

describe('b. the only rule, told', () => {
  it('the full ladder: "you can check", no order', () => {
    expect(FULL_LADDER_RULE).toBe('a standing monthly withdrawal at the planned amount; each March you can check that twelve months of cash is there.');
    const h = heldCardHeadHtml({ asHeld: true, held: { ladderYears: 3 }, strategyId: 'full-il-gilt', signature: {}, ruin: { mc: 0, hist: 0 }, n: { mc: 100, hist: 50 } }, { pctText: (v) => v + '%', RUIN_BARS: null });
    expect(h).toContain('<strong>The only rule:</strong> ' + FULL_LADDER_RULE);
    expect(h).not.toMatch(/each March, check/);
    const html = readFileSync('index.html', 'utf8');
    expect(html).not.toMatch(/each March, check/);
    expect(html).toContain("'<br><strong>The only rule:</strong> ' + budEsc(FULL_LADDER_RULE) + ' Old age needs no decisions.'");
  });
  it('a rule a run carries, said in telling words; one it does not know, as it is', () => {
    expect(ruleWords('Once a year: if the reserve is more than double its glide line (starting value x 1.05^years), spend the excess on rungs beyond the horizon or on raising the later years; otherwise leave it.'))
      .toBe('Once a year: if the reserve is more than double its glide line (starting value x 1.05^years), the excess can go on rungs beyond the horizon or on raising the later years; otherwise it is left as it is.');
    expect(ruleWords('Nothing to decide until 80. At 80: price the remaining years on that day\'s real-yield curve (or an RPI annuity quote); buy the schedule if the reserve covers it, otherwise the level income it does cover.'))
      .toBe('Nothing to decide until 80. At 80 the remaining years can be priced on that day\'s real-yield curve (or an RPI annuity quote): the reserve buys the schedule if it covers it, otherwise the level income it does cover.');
    const bridge = 'Nothing to decide until 67: the cash years pay first, then each rung matures before the April it funds.';
    expect(ruleWords(bridge)).toBe(bridge);
  });
});

describe('d. how rungs are costed: only where the run holds or buys a rung', () => {
  it('reads the run', () => {
    expect(runHasRungs({ strategyId: 'pots-and-valves' })).toBe(false);
    expect(runHasRungs({ strategyId: 'full-il-gilt', signature: { orders: 12 } })).toBe(true);
    expect(runHasRungs({ strategyId: 'full-il-gilt', signature: { orders: 0, giltsCost: 0 } })).toBe(false);   // every year in cash
    expect(runHasRungs({ strategyId: 'full-il-gilt', asHeld: true, held: { ladderYears: 0 }, signature: { orders: 12 } })).toBe(false);   // tested on what is held: no gilts held
    expect(runHasRungs({ strategyId: 'gilt-rotation', asHeld: true, held: { ladderYears: 4 } })).toBe(true);
    expect(runHasRungs({ strategyId: 'bridge-and-engine', signature: { B: 3, cashYears: 3 } })).toBe(false);   // cash years only
    expect(runHasRungs({ strategyId: 'bridge-and-engine', signature: { B: 5, cashYears: 2 } })).toBe(true);
    expect(runHasRungs({ strategyId: 'floor-to-age', signature: { A: 0, floorCost: 0 } })).toBe(false);
    expect(runHasRungs({ strategyId: 'floor-the-schedule', signature: { floorCost: 250000 } })).toBe(true);
    expect(runHasRungs({ strategyId: 'ladder-and-ratchet', signature: { ladderYears: 0 } })).toBe(true);   // the ratchet buys rungs as it goes
  });
  it('the card says it only then', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain("runHasRungs(r) ? budEsc(ladderCostedWords({ real: p.ladderYield, realFrom: p.ladderYieldFrom })) : ''");
  });
});
