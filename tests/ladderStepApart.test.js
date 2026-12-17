/**
 * (F1b follow-up) A gilt ladder plan locked before the step was read as taken: its document's ladder was bought on the step
 * as held (a year before tax counted as if every pound were taxed), so with a quarter of each payment tax-free the ladder
 * pays more than the income step takes. Both figures are true of that plan; every page that says the plan's month from the
 * ladder now says one sentence after it naming the two and why. No figure moves: the month stays the ladder's, the step
 * stays as taken.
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
import { ladderStepApartOf, ladderMonthContextOf, ladderMonthOfYear } from '../src/reading/planPrices.js';
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';

const LOCK = new Date(2026, 8, 14, 12, 0, 0);
const DEC = new Date(2026, 11, 11, 12, 0, 0);
const FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'jo-ladder-locked-before-the-step-fix.json');
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();

const SAID = 'Your plan’s ladder was locked to pay £22,400 a year from your pension, as if every pound were taxed; with a quarter of each payment tax-free, your income step takes £21,082 of it, so the ladder pays £1,318 a year more than the step, £93 a month more after tax.';
const MONTH = 'The plan pays £1,867 a month before tax from your pension (£22,400 a year); with £450 a month of other income, that is £2,317 a month before tax and £2,156 after tax. In 2026/27 that is 7 payments, September 2026 to March 2027: £13,067.';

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
  const month = ladderMonthContextOf(L, 2026);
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

describe('a ladder locked before the step was read as taken: one reader for the two figures', () => {
  it('2026/27: the ladder pays £22,400 a year from the pension, the step takes £21,082, £1,318 apart, £93 a month after tax', () => {
    const A = at(DEC, () => ladderStepApartOf(oldLock(), 2026));
    expect(A).toMatchObject({ taxYear: 2026, ladder: 22400, step: 21082, year: 1318, month: 93, share: 0.25 });
    expect(A.words).toBe(SAID);
  });
  it('2027/28: the same two figures in 2027/28’s money', () => {
    const A = at(DEC, () => ladderStepApartOf(oldLock(), 2027));
    expect(A).toMatchObject({ taxYear: 2027, ladder: 23296, step: 21926, year: 1370 });
    expect(A.words).toContain('£23,296 a year from your pension in 2027/28’s money, as if every pound were taxed');
  });
  it('a year the ladder pays at another figure than the step as held (a rotation’s year bought in part) says nothing', () => {
    const L = oldLock();
    const y = L.planDocument.strategy.r.plan.years.find((r) => r.Y === 2031);
    expect(y.need).toBeGreaterThan(0);
    expect(at(DEC, () => ladderStepApartOf(L, 2031))).toBe(null);
  });
});

describe('every page that says the plan’s month from the ladder says the one sentence after it', () => {
  it('the where-you-are strip: the month as it was, then the sentence', () => {
    const strip = stripOf(oldLock());
    expect(strip).toContain(MONTH + ' ' + SAID);
    expect(strip).toContain('Income step 1 of 3: £26,482 a year before tax at April 2026 prices');
  });
  it('This period: the month’s note and the gilt ladder card', () => {
    const ov = monthNoteOf(oldLock());
    expect(ov.note).toContain(MONTH + ' ' + SAID);
    expect(ov.floorMonthly).toBe(1867);
    const lp = cardPositionOf(oldLock());
    expect(lp.apart).toBe(SAID);
    const card = cardOf(lp);
    expect(card).toContain('£1,867 / month');
    expect(card).toContain(SAID);
  });
  it('the Review: after “Your plan sets out”', () => {
    const { B, said } = reviewOf(oldLock());
    // (the form and what you take) the Review's month is the one reader's (src/reading/takeFromPension.js planMonthOf): what the
    // run its rows count takes from the pension this tax year, the figure its row "If you took what your plan sets out" runs on;
    // the document's ladder's figure stays History's and This period's (said in the hand-back as a copy still to join)
    expect(Math.round(B.planMonthly)).toBe(1757);
    expect(said).toMatch(/^In this tax year, before tax, your plan sets out £1,757 a month from your pension.*; this row takes .*, then your plan’s amounts\. /);
    expect(said.endsWith(' ' + SAID)).toBe(true);
  });
  it('History’s Plan vs actual: the line over the table, the row’s month the ladder’s as before', () => {
    const lad = historyOf(oldLock());
    expect(text(lad.hint)).toContain('raised with prices since. ' + SAID);
    expect(Math.round(lad.of(0).monthly)).toBe(1867);
    expect(Math.round(ladderMonthOfYear(oldLock(), 2026).monthly)).toBe(1867);
  });
});

describe('a plan whose ladder pays what the step takes says nothing more', () => {
  for (const [name, make] of [['locked on today’s code, a quarter tax-free', () => lockedNow('ufpls')], ['locked on today’s code, every payment taxed', () => lockedNow('drawdown')], ['locked before the fix, every payment taxed', oldLockAllTaxed]]) {
    it(name, () => {
      const L = make();
      expect(at(DEC, () => [ladderStepApartOf(L, 2026), ladderStepApartOf(L, 2027)])).toEqual([null, null]);
      expect(at(DEC, () => 'apart' in ladderMonthContextOf(L, 2026))).toBe(false);
      expect(stripOf(L)).not.toContain('was locked to pay');
      expect(monthNoteOf(L).note).not.toContain('was locked to pay');
      const lp = cardPositionOf(L);
      expect('apart' in lp).toBe(false);
      expect(cardOf(lp)).not.toContain('was locked to pay');
      const { B, said } = reviewOf(L);
      expect('apart' in B).toBe(false);
      expect(said).not.toContain('was locked to pay');
      expect(historyOf(L).hint).not.toContain('was locked to pay');
    });
  }
});
