/**
 * (7.36.0, not-fixed item 1) One plan's month on every page in a tax year entered part-way with nothing recorded.
 *
 * Made-up Jo (tests/fixtures/one-answer/jo-ladder-locked-before-the-step-fix.json), read on 11 June 2031 with no month of
 * 2031/32 recorded. On the base, This period's ladder card, its month's note and the where-you-are strip said £561 a month
 * (what is left of the year spread over the 10 months left) while History's Plan vs actual and the Review said £467 (the
 * year over its twelve payments). Since 7.36.0 every page said £467; since the form-and-take round the Review said £450 (what
 * the count is made on). Now every page says £450 (the one-month round, src/reading/planMonth.js: the year's income less the
 * State Pension, other income and the lump sum spent on it, as the facts stand today); This period adds, as a second labelled
 * sentence, what each of the months left would take if nothing was taken in the months with no record. Every figure is invented.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asRead, at } from './helpers/joOneAnswer.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { contextFor } from '../src/reading/context.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { ladderMonthContextOf, planMonthOfYear } from '../src/reading/planMonth.js';
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { takeBasisOf } from '../src/ui/heldTest.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';

const JUN = new Date(2031, 5, 11, 12, 0, 0);
const FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'jo-ladder-locked-before-the-step-fix.json');
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
const jo = () => asRead(JSON.parse(readFileSync(FILE, 'utf8')), JUN);

const MONTH = 'The plan pays £450 a month before tax from your pension; with £1,714 a month of other income, that is £2,164 a month before tax and £1,963 after tax, for the 10 months to 5 April 2032.';
const NO_RECORD = '2 months of 2031/32 before June have no record: if nothing was taken from your pension in them, each of the 10 months to 5 April 2032 would take £540 before tax to pay the year’s £5,399.';

function cardOf(lp) {
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  const i = html.indexOf('    function ladderDecisionCardHtml(lp, sid, why = ');
  const j = html.indexOf('\n    }\n', i);
  const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
  const budEsc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  // eslint-disable-next-line no-new-func
  const make = new Function('gbp', 'budEsc', 'rotationWatchHtml', 'TAKEN_LABELS', html.slice(i, j + 6) + '\nreturn ladderDecisionCardHtml;');
  return text(make(gbp, budEsc, () => '', { pensionBefore: 'Taken from your pension before tax' })(lp, 'gilt-rotation'));
}

describe('Jo in June 2031, nothing of 2031/32 recorded: one plan’s month', () => {
  it('History’s Plan vs actual and the one reader: £450, the year’s £5,399 over twelve', () => {
    const L = jo();
    const m = at(JUN, () => planMonthOfYear(L, 2031, { now: JUN }));
    expect(Math.round(m.monthly)).toBe(450);
    expect(Math.round(at(JUN, () => ladderMonthsOf(L, { 0: [{ taxYear: '31/32' }] }, { now: JUN }).of(0).monthly))).toBe(450);
  });
  it('the where-you-are strip says £450, and not the months-left figure', () => {
    const L = jo();
    const strip = at(JUN, () => text(whereAmIHtml(whereAmIFor(L, { now: JUN }), null, { steps: incomeStepsOf(L, contextFor(L, { now: JUN, plans: [L] })).steps })));
    expect(strip).toContain(MONTH);
    expect(strip).not.toContain('£540');
    expect(strip).not.toContain('£467');
  });
  it('This period’s month: £450 as the plan’s month, then the months-left sentence, labelled', () => {
    const L = jo();
    const d = at(JUN, () => decideMonth(monthInputsOf(L, { now: JUN }), '2031-06', { equity: 0, bond: 300000, cash: 20000, isa: 0, diversifier: 0, gia: 0 }, { taxYears: { '31/32': { ...defaultTaxYearConfig(), startMonth: 4 } } }));
    expect(d.strategyOverlay.floorMonthly).toBe(450);
    expect(d.strategyOverlay.note).toContain(MONTH);
    expect(d.strategyOverlay.note).toContain(NO_RECORD);
  });
  it('This period’s gilt ladder card: £450 / month, and the months-left sentence apart', () => {
    const L = jo();
    const lp = at(JUN, () => ladderPosition(documentLadder(L.planDocument, 'gilt-rotation'), { today: JUN, month: ladderMonthContextOf(L, 2031, { now: JUN }), records: [] }));
    expect(Math.round(lp.monthlyNow)).toBe(450);
    const card = cardOf(lp);
    expect(card).toContain('£450 / month');
    expect(card).not.toContain('£467');
    expect(card).toContain(NO_RECORD);
  });
  it('the Review: “Your plan sets out” is the one reader’s, from the run its rows count (£450; the form and what you take)', () => {
    const L = jo();
    const B = at(JUN, () => {
      const T = testTodayOf(L, contextFor(L, { now: JUN, plans: [L] }));
      const p = enginePlanOf({ settings: T.run, now: JUN.toISOString() });
      const r = stressTestStrategy(T.run.strategyId, { ...p, mcRuns: 20, stride: 24 });
      return takeBasisOf({ plan: L, settings: T.run, phase: 'drawing', today: '2031-06-11', runP: p, runR: r });
    });
    expect(Math.round(B.planMonthly)).toBe(450);
  });
});

describe('the months-left sentence is said only when months of the year have no record', () => {
  const plan = { years: [{ Y: 2031, age: 68, gross: 12000, need: 12000, from: 'cash' }, { Y: 2032, age: 69, gross: 12000, need: 12000, from: 'cash' }], orders: [] };
  const rec = (m) => ({ date: m + '-15', sipp: 1000 });
  it('every month before this one recorded: the plan’s month only', () => {
    const lp = ladderPosition(plan, { today: new Date(2031, 5, 11), records: [rec('2031-04'), rec('2031-05')] });
    expect([lp.monthly, lp.leftEach, 'noRecord' in lp]).toEqual([1000, 1000, false]);
  });
  it('May recorded, April not: what is left after the month recorded, over the 10 months left', () => {
    const lp = ladderPosition(plan, { today: new Date(2031, 5, 11), records: [rec('2031-05')] });
    expect(lp.monthly).toBe(1000);
    expect(lp.leftEach).toBe(1100);
    expect(lp.noRecord).toBe('1 month of 2031/32 before June has no record: if nothing was taken from your pension in it, each of the 10 months to 5 April 2032 would take £1,100 before tax to pay what is left of the year’s £12,000 after the 1 month recorded, £11,000.');
  });
  it('April: nothing gone by, nothing to say', () => {
    const lp = ladderPosition(plan, { today: new Date(2031, 3, 20), records: [] });
    expect([lp.monthly, lp.leftEach, 'noRecord' in lp]).toEqual([1000, 1000, false]);
  });
});
