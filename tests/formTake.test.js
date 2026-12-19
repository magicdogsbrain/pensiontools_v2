/**
 * The form a person records on, and what they take from their pension (the form-and-take round): one reader of what is taken
 * (src/reading/takeFromPension.js), said first wherever the plan's month is said, with the plan's own figure beside it.
 * Made-up Jo (tests/helpers/joTake.js): step £24,000 for all income, a final-salary pension of £3,000, takes £1,900 a month.
 */
import { describe, it, expect } from 'vitest';
import { joTakePlan, JO_TAKE_NOW, JO_TAKE_TODAY, at } from './helpers/joTake.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import * as TFP from '../src/reading/takeFromPension.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { ladderMonthContextOf } from '../src/reading/planMonth.js';
import { takeBasisOf } from '../src/ui/heldTest.js';
import * as RV from '../src/ui/reviewView.js';

const build = (x) => enginePlanOf({ settings: x, now: JO_TAKE_NOW.toISOString() });
function readOn(plan) {
  return at(JO_TAKE_NOW, () => {
    const ctx = contextFor(plan, { now: JO_TAKE_NOW });
    const T = testTodayOf(plan, ctx, { planOf: build });
    const H = runWithHeld(T);
    const p = build(T.settings);
    const r = stressTestStrategy(T.settings.strategyId, H.held ? { ...p, held: H.held } : p);
    return { ctx, T, p, r };
  });
}
const JO = joTakePlan();
const R = readOn(JO);
const take = () => TFP.takeOfYear({ plan: JO, today: JO_TAKE_TODAY, runP: R.p, runR: R.r });

describe('1. the card at the top of the form, and the Review: what you take first, then the plan’s own figure', () => {
  it('the one reader gives what Jo takes, and the plan’s figure from its run (the step less the final-salary pension)', () => {
    const t = take();
    expect(t.from).toBe('kept');
    expect(Math.round(t.monthly)).toBe(1900);
    expect(Math.round(t.planYear.monthly)).toBe(1750);
    expect(Math.round(t.planYear.all)).toBe(24000);
    expect(Math.round(t.planYear.other)).toBe(3000);
  });
  it('the words: what is taken, then the plan’s figure with where it comes from', () => {
    expect(typeof TFP.takeLeadWords).toBe('function');
    expect(TFP.takeLeadWords(take())).toEqual({
      take: 'You take £1,900 a month from your pension',
      plan: 'Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)'
    });
  });
  it('the ladder’s month leads with what is taken, given the one reader’s words (the card at the top of the form)', () => {
    const t = take();
    const L = documentLadder(JO.planDocument, JO.stressTool.settings.strategyId);
    const lp = at(JO_TAKE_NOW, () => ladderPosition(L, { today: JO_TAKE_NOW, month: ladderMonthContextOf(JO, 2026), records: JO.decisionTool.history, lead: { taxYear: t.taxYear, ...TFP.takeLeadWords(t) } }));
    expect(lp.instruction).toBe('You take £1,900 a month from your pension. Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income), for the 4 months to 5 April 2027.');
  });
  it('without a lead the ladder’s month is as before', () => {
    const L = documentLadder(JO.planDocument, JO.stressTool.settings.strategyId);
    const lp = at(JO_TAKE_NOW, () => ladderPosition(L, { today: JO_TAKE_NOW, month: ladderMonthContextOf(JO, 2026), records: JO.decisionTool.history }));
    expect(lp.instruction).toMatch(/^The plan pays £1,750 a month before tax from your pension/);
  });
  it('the Review’s basis reads the plan’s figure by the one reader, with its words', () => {
    const B = at(JO_TAKE_NOW, () => takeBasisOf({ plan: JO, settings: R.T.settings, phase: 'drawing', today: JO_TAKE_TODAY, runP: R.p, runR: R.r }));
    expect(Math.round(B.planMonthly)).toBe(1750);
    expect(B.planWords).toBe('Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)');
  });
  it('the Review, a take kept: the one sentence of the count, then the plan’s figure as the row beside it', () => {
    const K = { said: JO.takingNow, planAmounts: true, planMonthly: 1750, planWords: 'Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)' };
    expect(RV.takeBesideSentence(K)).toBe('Counted on what you hold and what you take: £1,900 a month from your pension, the same in pounds, until 2029/30, then your plan’s amounts. In this tax year, before tax, your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income): the row “If you took what your plan sets out”.');
  });
});

import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { splitFromPlatform } from '../src/services/MonthlyEntry.js';
import * as BOX from '../src/ui/takeBox.js';

describe('2. the box: what is typed as taken is the month’s draw, and its tax', () => {
  const month = (draw) => at(JO_TAKE_NOW, () => {
    const I = monthInputsOf(JO, { now: JO_TAKE_NOW });
    const typed = { total: 545000, cash: 46000 };
    const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: false, byKind: true });
    return decideMonth(I, '2026-12', { equity: split.equity, bond: split.bond, cash: split.cash, isa: 9000, diversifier: 0, gia: 0 }, { byKind: true, ...(draw != null ? { draw } : {}) });
  });
  it('a sum typed is what the record keeps, and the month’s tax is worked out on it', () => {
    const base = month(null), typed = month(1900);
    expect(Math.round(typed.sippDraw)).toBe(1900);
    expect(Math.round(recordOf(typed).sipp)).toBe(1900);
    expect(Math.round(base.sippDraw)).not.toBe(1900);
    expect(typed.monthlyTax).not.toBe(base.monthlyTax);
  });
  it('nothing typed: the month as before', () => {
    expect(month(null).sippDraw).toBe(at(JO_TAKE_NOW, () => decideMonth(monthInputsOf(JO, { now: JO_TAKE_NOW }), '2026-12', { equity: 0, bond: 499000, cash: 46000, isa: 9000, diversifier: 0, gia: 0 }, { byKind: true })).sippDraw);
  });
  it('the box is filled from the one reader; another sum offers “from now on” or “this period only”', () => {
    const t = take();
    const box = BOX.takeBoxOf({ taxYear: t.taxYear, ...TFP.takeLeadWords(t), monthly: t.monthly, from: t.from, kept: t.kept, lastTaxYear: 2054, way: 'full-il-gilt', fixed: true, counts: true, tries: true });
    expect(box.value).toBe(1900);
    expect(box.hint).toBe('Filled in with what you take, as you said it: £1,900 a month. Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income).');
    expect(BOX.drawOfBox(box, '1900')).toBe(1900);   // a kept take is what is recorded
    expect(BOX.takeChoiceOf(box, '1900')).toBeNull();
    const c = BOX.takeChoiceOf(box, '2100');
    expect(c.now).toBe('From now on: £2,100 a month becomes what you take from your pension, until 5 April 2030; after that, your plan’s amounts. Every test from today counts it.');
    expect(c.once).toBe('This period only: the record says £2,100; what you take stays £1,900 a month.');
    expect(BOX.keepOfChoice(box, '2100', 'now')).toEqual({ monthly: 2100, rises: 'none', untilTaxYear: 2029 });
    expect(BOX.keepOfChoice(box, '2100', 'once')).toBeNull();
  });
  // (the box, the same on every way) filled from the plan only on a way that pays that month as it is: Jo's gilt ladder
  // (tests/takeBoxOneRule.test.js: every other way leaves the box for a sum said)
  it('filled from the plan and left as it is: the month is worked out as before (no draw handed in)', () => {
    const box = BOX.takeBoxOf({ taxYear: 2026, monthly: 1750, from: 'plan', take: null, plan: 'Your plan sets out £1,750 a month from your pension', way: 'full-il-gilt', fixed: true, counts: true, tries: true });
    expect(box.hint).toBe('Filled in with what your plan sets out: £1,750 a month.');
    expect(BOX.drawOfBox(box, '1750')).toBeNull();
    expect(BOX.drawOfBox(box, '')).toBeNull();
    expect(BOX.drawOfBox(box, '1600')).toBe(1600);
    expect(BOX.keepOfChoice(box, '1600', 'now')).toEqual({ monthly: 1600, rises: 'prices', untilTaxYear: 2026 });
  });
});

import { takeSinceHtml } from '../src/ui/components/PlanDocumentView.js';

describe('3. one reader everywhere: the plan document lists a kept take under what has changed since it was written', () => {
  it('a take kept after the document was written is listed; the document is not rewritten', () => {
    const t = take();
    const h = takeSinceHtml(JO.planDocument, t.kept);
    expect(h).toContain('Changed since this document was written: on 11 December 2026 you said you take £1,900 a month from your pension, the same in pounds, until 2029/30. The document is as written; every test from today counts what you take.');
    expect(JO.planDocument).toEqual(joTakePlan({ kept: false }).planDocument);
  });
  it('none kept: nothing listed', () => {
    expect(takeSinceHtml(JO.planDocument, null)).toBe('');
  });
});

import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { cashAsideWords } from '../src/ui/heldYearsView.js';
import { planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { monthFromOf, fromLabel } from '../src/reading/month.js';
import { heldListHtml } from '../src/ui/heldListView.js';

describe('4. “cash years”: what is held pays the years before the first gilt pays, said so', () => {
  // made-up Kim (tests/helpers/kimHeld.js): next to no cash, a short gilt that ends this tax year, shares; three cash years
  const KIM = kimPlan();
  const kb = (x) => enginePlanOf({ settings: x, now: KIM_OPEN.toISOString() });
  const Y = at(KIM_OPEN, () => {
    const T = testTodayOf(KIM, contextFor(KIM, { now: KIM_OPEN }), { planOf: kb });
    const p = kb(T.settings);
    const r = stressTestStrategy(T.settings.strategyId, { ...p, mcRuns: 40, stride: 36, held: T.held.held });
    return heldYearsOf({ plan: KIM, T, planOf: kb, r });
  });
  const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ');
  it('the plan document carries “What you hold, year by year”, and names the as-written table for what it is', () => {
    const h = at(KIM_OPEN, () => planDocumentHtml(KIM.planDocument, { heldYears: Y }));
    expect(h).toContain('What you hold, year by year');
    expect(h).toContain('What your plan set out when it was written');
    expect(h).not.toContain('>Year by year<');
  });
  it('under the cash years, the line in the page’s own figures', () => {
    const w = cashAsideWords(Y);
    expect(w).toMatch(/^Your plan set cash aside for these years\. You hold £[\d,]+ in cash and £[\d,]+ in a gilt that ends before then; the rest is paid by selling what else you hold: the table above\.$/);
    const h = at(KIM_OPEN, () => planDocumentHtml(KIM.planDocument, { heldYears: Y }));
    expect(strip(h)).toContain(w);
  });
  it('a plan document with no reading of what is held reads as before', () => {
    const h = at(KIM_OPEN, () => planDocumentHtml(KIM.planDocument, {}));
    expect(h).toContain('>Year by year<');
    expect(h).not.toContain('What your plan set out when it was written');
    expect(h).not.toContain('data-pd-cash-aside');
  });
  it('a plan that holds its cash years in cash: no such line', () => {
    expect(cashAsideWords({ ...Y, near: { ...Y.near, selling: 0, short: 0, shortGilt: 0, shortGiltWorth: 0 } })).toBe('');   // (the note list, A) the gilt said at its worth today
  });
  it('the month’s “Where it comes from”: a record holding shares or other is paid from what is held, never “the plan’s cash years”', () => {
    const d = { strategyOverlay: { floorMonthly: 1500, floorLabel: 'the cash years bucket', heldDiffers: true } };
    expect(monthFromOf(d).map(fromLabel)).toEqual(['Your cash, before your first gilt pays']);
    const plain = { strategyOverlay: { floorMonthly: 1500, floorLabel: 'the cash years bucket' } };
    expect(monthFromOf(plain).map(fromLabel)).toEqual(['The plan’s cash years']);
  });
  it('the list and the table say “the years before your first gilt pays” when they speak of what is held', () => {
    expect(Y.list).toBeTruthy();
    const list = strip(heldListHtml(KIM.holdings, Y.list));
    expect(list).toContain('the years before your first gilt pays');
    expect(list).not.toContain('for the cash years');
  });
});

import { thisTaxYearOf } from '../src/reading/thisYear.js';
describe('3. one reader: nothing kept, the tax year’s set-up is the year as set up, by its one reader', () => {
  it('takeOfYear reads the set-up through thisTaxYearOf, never a copy of its own', () => {
    const P = joTakePlan({ kept: false });
    const t = at(JO_TAKE_NOW, () => TFP.takeOfYear({ plan: P, today: JO_TAKE_TODAY, runP: R.p, runR: R.r }));
    const S = at(JO_TAKE_NOW, () => thisTaxYearOf(P, {}, { key: '26/27' }).setUp);
    expect(t.from).toBe(S && S.pension > 0 ? 'setUp' : 'plan');
    if (S && S.pension > 0) expect(t.monthly).toBe(S.pension);
    expect('setUpTakeOf' in TFP).toBe(false);
  });
});

describe('1. the card’s columns from the one reader', () => {
  it('the step as all income together, what makes it up, and what Jo takes, labelled', () => {
    const t = take();
    const g = (v) => '£' + Math.round(v).toLocaleString('en-GB');
    const TY = { taxYear: t.taxYear, ...TFP.takeLeadWords(t), planYear: t.planYear, monthly: t.monthly, from: t.from };
    const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(strip(BOX.takeStepHtml(TY, g))).toBe('Income step this year, all income together £24,000 other income £3,000 + from your pension £21,000 a year');
    expect(strip(BOX.takeMonthHtml(TY, g))).toBe('You take, before tax from your pension £1,900 / month');
  });
});
