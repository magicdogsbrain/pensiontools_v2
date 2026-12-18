/**
 * One figure for an income step, before tax and after (F1b, item 1). Every person and figure here is made up.
 *
 * Jo (tests/helpers/joOneAnswer.js): 63, a gilt ladder with rotation, a final-salary pension of £5,400 a year, her first step
 * £27,800 a year as held (counted as if every pound were taxed: £2,063 a month after tax). Here she takes a quarter of each
 * pension payment tax-free. She locks on 14 September 2026.
 *
 * How a withdrawal is taxed is ONE rule, read from the plan's own tax-free cash choice, for every way of drawing: with a
 * quarter tax-free, £2,063 a month after tax takes £26,482 a year before tax (£21,082 from the pension, £5,400 final-salary).
 * Until now a way that buys its income bought £22,400 from the pension (the figure held) and every page of a ladder plan said
 * £27,800, while Settings for the same step on Pots & Valves said £26,482 and the Decision tool took the ladder's payments a
 * quarter tax-free (so £1,867 a month from the pension gave more than £2,063 after tax). The plan's month is said in the tax
 * year's money on every page, with its labels, and the prices the plan's figures are in are named in the same words.
 */
import { describe, it, expect } from 'vitest';
import { joDraft, asRead, lockOn, at } from './helpers/joOneAnswer.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { contextFor } from '../src/reading/context.js';
import { whereAmIFor, effectiveStressSettings } from '../src/services/PlanReading.js';
import { whereAmIHtml, firstStepText } from '../src/ui/components/PlanDocumentView.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { takenOfTarget } from '../src/services/BeforeTax.js';
import { takeBasisOf } from '../src/ui/heldTest.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { planPricesOf, pricesForTaxYear } from '../src/reading/planPrices.js';
import { planMonthOfYear as ladderMonthOfYear } from '../src/reading/planMonth.js';
import { yearRowHtml, ladderMonthsOf } from '../src/ui/planStartUi.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';

const LOCK = new Date(2026, 8, 14, 12, 0, 0);
const DEC = new Date(2026, 11, 11, 12, 0, 0);
const MAY = new Date(2027, 3, 20, 12, 0, 0);
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
const pounds = (v) => '£' + Math.round(v).toLocaleString('en-GB');

/** Jo's draft with the tax-free cash choice given: 'ufpls' (a quarter of each payment tax-free) or 'drawdown'. */
function draft(access = 'ufpls', way = 'gilt-rotation') {
  const d = joDraft();
  d.stressTool.settings.accessMethod = access;
  d.stressTool.settings.strategyId = way;
  d.decisionTool.settings.accessMethod = access;
  return asRead(d, LOCK);
}
const locked = (access = 'ufpls') => lockOn(draft(access), LOCK, '2026-09-14');
const engineOf = (plan, now) => at(now, () => enginePlanOf({ settings: effectiveStressSettings(plan, { now }), now: now.toISOString() }));

describe('the plan’s test: every way buys the year as taken', () => {
  it('a quarter tax-free: the ladder buys £21,082 from the pension, so with £5,400 final-salary the year is £26,482 before tax', () => {
    const p = engineOf(draft(), LOCK);
    const fixed = 5400;
    const taken = takenOfTarget(27800, { accessMethod: 'ufpls' }, { fixed });
    expect(taken).toBe(26482);
    expect(Math.round(p.targetSchedule[1])).toBe(taken - fixed);
    expect(Math.round(p.heldSchedule[1])).toBe(27800 - fixed);
    // the run's ladder buys it: its first whole year's rung
    const r = at(LOCK, () => stressTestStrategy('full-il-gilt', { ...p, mcRuns: 20, stride: 24 }));
    expect(Math.round(r.plan.years[1].need)).toBe(taken - fixed);
  });
  it('every payment taxed (tax-free cash taken already): the schedule reads as before', () => {
    const p = engineOf(draft('drawdown'), LOCK);
    expect(Math.round(p.targetSchedule[1])).toBe(27800 - 5400);
    expect(p.heldSchedule).toBeUndefined();
  });
});

describe('one figure for the step on every page, the same day', () => {
  it('Settings, the plan document, its strip and the month: £26,482 a year before tax, £2,207 a month, £2,063 after tax', () => {
    const L = locked();
    at(DEC, () => {
      const ctx = contextFor(L, { now: DEC, plans: [L] });
      const st = incomeStepsOf(L, ctx).steps;
      // Settings and the plan document read the one step reader: what is taken, never the figure held
      expect(st[0]).toMatchObject({ stored: 27800, beforeTax: 26482, drawn: 26482, monthAfterTax: 2063 });
      expect(text(firstStepText(L.planDocument, st))).toBe('£26,482 a year before tax, from age 63');
      // a way that draws says the same for the same step
      const pv = { ...L, planDocument: { ...L.planDocument, strategy: { ...L.planDocument.strategy, id: 'pots-and-valves' } } };
      expect(incomeStepsOf(pv, ctx).steps[0].beforeTax).toBe(26482);
      // the plan document's strip: the step, with the prices it is in, and the plan's month with its labels
      const strip = text(whereAmIHtml(whereAmIFor(L, { now: DEC }), null, { steps: st }));
      expect(strip).toContain('Income step 1 of 3: £26,482 a year before tax at April 2026 prices');
      const month = 'The plan pays £1,757 a month before tax from your pension (£21,082 a year); with £450 a month of other income, that is £2,207 a month before tax and £2,063 after tax.';
      expect(strip).toContain(month);
      expect(pounds(26482 / 12)).toBe('£2,207');
      // the Decision tool's month: the same sentence, and the plan's figure for the month is the one said
      const I = monthInputsOf(L, { now: DEC });
      const d = decideMonth(I, '2026-12', { equity: 0, bond: 300000, cash: 20000, isa: 0, diversifier: 0, gia: 0 }, {});
      expect(d.strategyOverlay.note).toContain(month);
      expect(d.strategyOverlay.floorMonthly).toBe(1757);
    });
  });

  it('the year’s figure never says the figure held: no page says £27,800 before tax', () => {
    const L = locked();
    at(DEC, () => {
      const st = incomeStepsOf(L, contextFor(L, { now: DEC, plans: [L] })).steps;
      const strip = text(whereAmIHtml(whereAmIFor(L, { now: DEC }), null, { steps: st }));
      expect(strip + text(firstStepText(L.planDocument, st))).not.toMatch(/£27,800/);
    });
  });
});

describe('the plan’s month in a later tax year: one figure, raised with prices, on the Review and This period', () => {
  it('2027/28: the ladder’s £21,082 a year in the plan’s prices is £1,827 a month in 2027/28’s money on both', () => {
    const L = locked();
    const factor = pricesForTaxYear(L, 2027);
    expect(factor).toBeCloseTo(1.04, 6);   // the plan's assumption, no price rise entered
    const ladder = L.planDocument.strategy.r.plan;
    const need = ladder.years.find((y) => y.Y === 2027).need;
    const want = Math.round(need / 12 * factor);
    expect(want).toBe(1827);
    // the Review's "Your plan sets out … a month before tax from your pension this tax year"
    const B = takeBasisOf({ plan: L, settings: { strategyId: 'gilt-rotation' }, phase: 'drawing', today: '2027-04-20', runP: { firstTaxYear: 2026, durationYears: 29 }, runR: { plan: ladder } });
    expect(Math.round(B.planMonthly)).toBe(want);
    // This period: "Your plan pays £X of it"
    at(MAY, () => {
      const I = monthInputsOf(L, { now: MAY });
      const taxYears = { ...I.taxYears, '27/28': { ...I.taxYears['26/27'], startMonth: 4, remainingMonths: 12 } };
      const d = decideMonth(I, '2027-04', { equity: 0, bond: 300000, cash: 40000, isa: 0, diversifier: 0, gia: 0 }, { taxYears });
      expect(d.strategyOverlay.floorMonthly).toBe(Math.min(want, Math.round(d.sippDraw)));
      expect(d.strategyOverlay.note).toContain('The plan pays ' + pounds(want) + ' a month before tax from your pension');
    });
  });
});

describe('History’s Plan vs actual: the plan’s month from the same reader, with the same label', () => {
  it('on the gilt ladder, 2026/27 and 2027/28 say the ladder’s month in each year’s money, as This period and the Review do', () => {
    const L = locked();
    const por = L.decisionTool.planOfRecord;
    const ladder = L.planDocument.strategy.r.plan;
    const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
    for (const [y, Y] of [[0, 2026], [1, 2027]]) {
      const row = ladder.years.find((r) => r.Y === Y);
      const want = Math.round(row.need / (row.months > 0 && row.months < 12 ? row.months : 12) * pricesForTaxYear(L, Y));
      const lm = ladderMonthOfYear(L, Y);
      expect(Math.round(lm.monthly)).toBe(want);
      expect(lm.words).toBe(planPricesOf(L).words);
      const recs = [{ date: Y + '-12', taxYear: String(Y % 100) + '/' + String((Y + 1) % 100), sipp: want, taxPaidMonthly: 0, isaBalance: 0 }];
      const html = yearRowHtml(y, recs, por.drawdown[y], null, 0, gbp, lm);
      expect(text(html)).toContain(gbp(want) + '/mo ' + gbp(want) + '/mo (+£0)');
      // the yardstick's own model of the draw is another figure: History said it until now
      expect(Math.round(por.drawdown[y].sippDraw / (por.drawdown[y].months || 12))).not.toBe(want);
    }
    expect(Math.round(ladderMonthOfYear(L, 2027).monthly)).toBe(1827);
    // the page reads each plan year's month through ladderMonthsOf, with the line that says which prices
    const lad = ladderMonthsOf(L, { 0: [{ taxYear: '26/27' }], 1: [{ taxYear: '27/28' }] });
    expect(Math.round(lad.of(1).monthly)).toBe(1827);
    expect(lad.hint).toContain('from your pension before tax: the year’s income less the State Pension and other income, as the facts stand today, in each tax year’s money'.replace(/’/g, '\''));
  });
  it('£100 less from the pension in a month when other income covered it is not said as a shortfall', () => {
    const L = locked();
    const por = L.decisionTool.planOfRecord;
    const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
    const lm = ladderMonthOfYear(L, 2026);
    expect(lm.other).toBeGreaterThan(0);   // the final-salary pension the plan counts
    const want = Math.round(lm.monthly), other = Math.round(lm.other);
    const rec = (sipp, oth) => [{ date: '2026-12', taxYear: '26/27', sipp, other: oth, state: 0, taxPaidMonthly: 0, isaBalance: 0 }];
    const covered = text(yearRowHtml(0, rec(want - 100, other + 100), por.drawdown[0], null, 0, gbp, lm));
    expect(covered).toContain('(£100 less from your pension; ' + gbp(other + 100) + ' a month of other income came in, so all your income was as planned)');
    expect(covered).not.toContain('(−£100)');
    const short = text(yearRowHtml(0, rec(want - 100, other), por.drawdown[0], null, 0, gbp, lm));
    expect(short).toContain('so all your income was £100 less than planned)');
    // no other income in the records: the pension's shortfall as before
    expect(text(yearRowHtml(0, rec(want - 100, 0), por.drawdown[0], null, 0, gbp, lm))).toContain('(−£100)');
  });
  it('a plan whose run shares the year between the pension and the ISA fixes no month from the pension: the year in all, from the same run, never its plan document’s row', () => {
    const d = joDraft(); d.stressTool.settings.strategyId = 'pots-and-valves';
    const P = lockOn(asRead(d, LOCK), LOCK, '2026-09-14');
    const m = ladderMonthOfYear(P, 2027);
    expect(m.fromRun).toBe(true);
    expect(m.monthly).toBeNull();
    expect(m.shares).toBe('pensionAndIsa');
    expect(m.prices).toBeCloseTo(pricesForTaxYear(P, 2027), 10);
    expect(m.all).toBeGreaterThan(0);
  });
});

describe('the prices the plan’s figures are in: one set of words', () => {
  it('the Review, the strip and the take row name the same month', () => {
    const L = locked();
    expect(planPricesOf(L).words).toBe('at April 2026 prices');
    at(DEC, () => {
      const ctx = contextFor(L, { now: DEC, plans: [L] });
      const rv = reviewBaseOf(L, ctx, { settings: effectiveStressSettings(L, { now: DEC }) });
      expect(rv.pricesWords).toBe('at April 2026 prices');
      const B = takeBasisOf({ plan: L, settings: { strategyId: 'gilt-rotation' }, phase: 'drawing', today: '2026-12-11', runP: { firstTaxYear: 2026, durationYears: 29 }, runR: { plan: L.planDocument.strategy.r.plan } });
      expect(B.pricesWords).toBe('at April 2026 prices');
    });
  });
});
