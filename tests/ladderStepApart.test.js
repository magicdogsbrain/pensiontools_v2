/**
 * (F1b follow-up; the one-month round) A gilt ladder plan locked before the step was read as taken: its document's ladder was
 * bought on the step as held (a year before tax counted as if every pound were taxed), so with a quarter of each payment
 * tax-free the ladder repays more than the plan takes. Every page says the one figure, what the plan takes (£1,757 a month:
 * src/reading/planMonth.js), and one sentence after it says what the ladder was built to repay and that the rest stays in the
 * pension. On the base the card, the strip, the month and History said the ladder's £1,867 while the Review said £1,757.
 *
 * Made-up Jo (tests/helpers/joOneAnswer.js), locked 14 September 2026 on the code before the fix
 * (tests/fixtures/one-answer/jo-ladder-locked-before-the-step-fix.json), read on 11 December 2026. Every figure is invented.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joDraft, asRead, lockOn, at } from './helpers/joOneAnswer.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { contextFor } from '../src/reading/context.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { takeBasisOf } from '../src/ui/heldTest.js';
import { takeBesideSentence } from '../src/ui/reviewView.js';
import { ladderApartOf, ladderMonthContextOf, planMonthOfYear } from '../src/reading/planMonth.js';
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';

const LOCK = new Date(2026, 8, 14, 12, 0, 0);
const DEC = new Date(2026, 11, 11, 12, 0, 0);
const FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'jo-ladder-locked-before-the-step-fix.json');
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();

const SAID = 'In 2026/27, your ladder was built to repay £22,400 from your pension; your plan takes £21,082 from your pension that year: the £1,318 more stays in your pension. It was built as if every pound were taxed; with a quarter of each payment tax-free, the plan takes less before tax for the same income.';
const MONTH = 'The plan pays £1,757 a month before tax from your pension (£21,082 a year); with £450 a month of other income, that is £2,207 a month before tax and £2,063 after tax. In 2026/27 that is 7 payments, September 2026 to March 2027: £12,298.';

const oldLock = () => asRead(JSON.parse(readFileSync(FILE, 'utf8')), DEC);
function draft(access) {
  const d = joDraft();
  d.stressTool.settings.accessMethod = access;
  d.stressTool.settings.strategyId = 'gilt-rotation';
  d.decisionTool.settings.accessMethod = access;
  return asRead(d, LOCK);
}
const lockedNow = (access = 'ufpls') => lockOn(draft(access), LOCK, '2026-09-14');
/** The old lock with every payment taxed (its tax-free cash taken already): the ladder bought on the step is the step. */
function oldLockAllTaxed() {
  const L = oldLock();
  L.stressTool.settings.accessMethod = 'drawdown';
  L.decisionTool.settings.accessMethod = 'drawdown';
  return L;
}
const stripOf = (L) => at(DEC, () => {
  const st = incomeStepsOf(L, contextFor(L, { now: DEC, plans: [L] })).steps;
  return text(whereAmIHtml(whereAmIFor(L, { now: DEC }), null, { steps: st }));
});
const monthNoteOf = (L) => at(DEC, () => {
  const d = decideMonth(monthInputsOf(L, { now: DEC }), '2026-12', { equity: 0, bond: 300000, cash: 20000, isa: 0, diversifier: 0, gia: 0 }, {});
  return d.strategyOverlay;
});
/** This period's gilt ladder card (index.html ladderDecisionCardHtml), drawn from the page's own source. */
function cardOf(lp) {
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  const i = html.indexOf('    function ladderDecisionCardHtml(lp, sid, why = ');
  const j = html.indexOf('\n    }\n', i);
  const src = html.slice(i, j + 6);
  const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
  const budEsc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  // eslint-disable-next-line no-new-func
  const make = new Function('gbp', 'budEsc', 'rotationWatchHtml', 'TAKEN_LABELS', src + '\nreturn ladderDecisionCardHtml;');
  return text(make(gbp, budEsc, () => '', { pensionBefore: 'Taken from your pension before tax' })(lp, 'gilt-rotation'));
}
const cardPositionOf = (L) => at(DEC, () => {
  const plan = documentLadder(L.planDocument, 'gilt-rotation');
  const month = ladderMonthContextOf(L, 2026, { now: DEC });
  return ladderPosition(plan, { today: DEC, month, startsOn: new Date(2026, 8, 1) });
});
/** The Review's take row beside the plan's month: its basis from the page's own run from today's figures (testTodayOf). */
const reviewOf = (L) => at(DEC, () => {
  const T = testTodayOf(L, contextFor(L, { now: DEC, plans: [L] }));
  const p = enginePlanOf({ settings: T.run, now: DEC.toISOString() });
  const r = stressTestStrategy(T.run.strategyId, { ...p, mcRuns: 20, stride: 24 });
  const B = takeBasisOf({ plan: L, settings: T.run, phase: 'drawing', today: '2026-12-11', runP: p, runR: r });
  return { B, said: takeBesideSentence({ planMonthly: B.planMonthly, ...(B.planWords ? { planWords: B.planWords } : {}), said: { monthly: 1500, rises: 'none', untilTaxYear: 2027 }, ...(B.apart ? { apart: B.apart } : {}) }) };
});
const historyOf = (L) => at(DEC, () => ladderMonthsOf(L, { 0: [{ taxYear: '26/27' }] }));

const ONE = 1757;   // the one figure: the step as taken (£26,482 a year in all) less the £5,400 of other income, over 12

describe('a ladder locked before the step was read as taken: one figure, and the ladder’s repayment said as what it is', () => {
  it('2026/27: the plan takes £21,082 a year from the pension (£1,757 a month); the ladder was built to repay £22,400', () => {
    const P = at(DEC, () => planMonthOfYear(oldLock(), 2026, { now: DEC }));
    expect(Math.round(P.monthly)).toBe(ONE);
    expect(Math.round(P.all)).toBe(26482);
    expect(Math.round(P.other)).toBe(5400);
    const A = at(DEC, () => ladderApartOf(oldLock(), 2026, { now: DEC }));
    expect(A).toMatchObject({ taxYear: 2026, ladder: 22400, plan: 21082, year: 1318 });
    expect(A.words).toBe(SAID);
  });
  it('2027/28: the same two figures in 2027/28’s money', () => {
    expect(Math.round(at(DEC, () => planMonthOfYear(oldLock(), 2027, { now: DEC })).monthly)).toBe(1827);
    const A = at(DEC, () => ladderApartOf(oldLock(), 2027, { now: DEC }));
    expect(A).toMatchObject({ taxYear: 2027, ladder: 23296, plan: 21926, year: 1370 });
    expect(A.words).toContain('In 2027/28, your ladder was built to repay £23,296 from your pension, in that year’s money; your plan takes £21,926');
  });
});

describe('every page says £1,757, then the one sentence of the ladder apart', () => {
  it('the where-you-are strip', () => {
    const strip = stripOf(oldLock());
    expect(strip).toContain(MONTH + ' ' + SAID);
    expect(strip).toContain('Income step 1 of 3: £26,482 a year before tax at April 2026 prices');
  });
  it('This period: the figure the month is worked out on, its note, and the gilt ladder card', () => {
    const ov = monthNoteOf(oldLock());
    expect(ov.floorMonthly).toBe(ONE);
    expect(ov.note).toContain(MONTH + ' ' + SAID);
    const lp = cardPositionOf(oldLock());
    expect(Math.round(lp.monthlyNow)).toBe(ONE);
    expect(lp.apart).toBe(SAID);
    const card = cardOf(lp);
    expect(card).toContain('£1,757 / month');
    expect(card).toContain(SAID);
    expect(card).not.toContain('£1,867');
  });
  it('the Review: “Your plan sets out” and the row’s run', () => {
    const { B, said } = reviewOf(oldLock());
    expect(Math.round(B.planMonthly)).toBe(ONE);
    expect(said).toMatch(/^In this tax year, before tax, your plan sets out £1,757 a month from your pension.*; this row takes .*, then your plan’s amounts\. /);
    expect(said.endsWith(' ' + SAID)).toBe(true);
  });
  it('History’s Plan vs actual: the row’s month and the line over the table', () => {
    const lad = historyOf(oldLock());
    expect(Math.round(lad.of(0).monthly)).toBe(ONE);
    expect(text(lad.hint)).toContain('raised with the price rises entered for each tax year. ' + SAID);
  });
});

describe('a plan whose ladder repays what the plan takes says nothing more', () => {
  for (const [name, make, want] of [['locked on today’s code, a quarter tax-free', () => lockedNow('ufpls'), 1757], ['locked on today’s code, every payment taxed', () => lockedNow('drawdown'), 1867], ['locked before the fix, every payment taxed', oldLockAllTaxed, 1867]]) {
    it(name, () => {
      const L = make();
      expect(Math.round(at(DEC, () => planMonthOfYear(L, 2026, { now: DEC })).monthly)).toBe(want);
      expect(at(DEC, () => [ladderApartOf(L, 2026, { now: DEC }), ladderApartOf(L, 2027, { now: DEC })])).toEqual([null, null]);
      expect(at(DEC, () => 'apart' in ladderMonthContextOf(L, 2026, { now: DEC }))).toBe(false);
      expect(stripOf(L)).not.toContain('was built to repay');
      const ov = monthNoteOf(L);
      expect(ov.note).not.toContain('was built to repay');
      expect(ov.floorMonthly).toBe(want);
      const lp = cardPositionOf(L);
      expect('apart' in lp).toBe(false);
      expect(Math.round(lp.monthlyNow)).toBe(want);
      expect(cardOf(lp)).not.toContain('was built to repay');
      const { B, said } = reviewOf(L);
      expect('apart' in B).toBe(false);
      expect(Math.round(B.planMonthly)).toBe(want);
      expect(said).not.toContain('was built to repay');
      expect(historyOf(L).hint).not.toContain('was built to repay');
    });
  }
});
