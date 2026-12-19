/**
 * The gilt ladder's card in the tax year a pension opens part-way: the year's figure from the pension is what the pension pays
 * in the months it is open, never the plan's month times twelve.
 *
 * Made-up Jo (tests/helpers/joLadderOpens.js): £24,000 a year before tax, flat, on a gilt ladder; the pension opens in October
 * 2027, the month Jo reaches 55. Hand-worked for 2027/28, in the plan's own prices (no rise assumed yet):
 *   - the plan's month from the pension: £24,000 ÷ 12 = £2,000, paid for the six months October 2027 to March 2028
 *   - on 15 June 2027 the year still has ten payments to come (June to March): four from the money outside the pension (June
 *     to September, 4 × £2,000 = £8,000) and six from the pension (6 × £2,000 = £12,000)
 *   - the one reader (planMonthOfYear) says the year a year, over those ten months: from the pension £12,000 × 12 / 10 =
 *     £14,400, from money outside it £8,000 × 12 / 10 = £9,600, £24,000 in all
 *   - on 15 November 2027 the pension is open: five payments to come, each £2,000, £10,000 (as before this change)
 *   - the card's income step says the pounds for those months, each with its months (the one reader's `opening`): from the
 *     pension £12,000 for the 6 months October 2027 to March 2028, from money outside it £8,000 for the 4 months June to
 *     September 2027 (the card's own ladder figures, never the rates a year beside them)
 * Before this change the card said £20,000 from the ladder (£2,000 × the ten months to come), "for the 10 months to 5 April
 * 2028", and the income step "from your pension £24,000 a year".
 */
import { describe, it, expect } from 'vitest';
import { joLadderPlan, JO_LADDER_BEFORE, JO_LADDER_AFTER } from './helpers/joLadderOpens.js';
import { at } from './helpers/joOneAnswer.js';
import { planMonthOfYear, ladderMonthContextOf } from '../src/reading/planMonth.js';
import { ladderPosition, ladderCheckWords } from '../src/services/LadderPosition.js';
import { takeOfYear } from '../src/reading/takeFromPension.js';
import { takeStepHtml } from '../src/ui/takeBox.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { readFileSync } from 'node:fs';

const g = (v) => '£' + Math.round(v).toLocaleString('en-GB');
const text = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const dayOf = (d) => d.toISOString().slice(0, 10);

/** The ladder the plan's own run buys today (no plan document yet), placed on `now` as This period places it. */
function cardOn(now) {
  const plan = joLadderPlan(now);
  const build = (x) => enginePlanOf({ settings: x, now: now.toISOString() });
  const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: build });
  const L = stressTestStrategy('full-il-gilt', build(T.settings)).plan;
  const month = ladderMonthContextOf(plan, 2027, { now });
  return { plan, P: planMonthOfYear(plan, 2027, { now }), lp: ladderPosition(L, { today: now, month, records: [] }) };
}

describe('June 2027: the pension opens in October', () => {
  it('the one reader: £2,000 a month, £14,400 a year from the pension over the ten months to come, £9,600 from money outside it', () => at(JO_LADDER_BEFORE, () => {
    const { P } = cardOn(JO_LADDER_BEFORE);
    expect([Math.round(P.monthly), P.months, Math.round(P.pension), Math.round(P.closed), Math.round(P.closedUnpaid), Math.round(P.all)]).toEqual([2000, 10, 14400, 9600, 0, 24000]);
  }));

  it('the ladder: £12,000 from the pension this tax year, six payments of £2,000 from October; the four before paid from money outside it', () => at(JO_LADDER_BEFORE, () => {
    const { lp } = cardOn(JO_LADDER_BEFORE);
    expect(Math.round(lp.fromLadder)).toBe(12000);
    expect(Math.round(lp.monthly)).toBe(2000);
    expect(lp.monthsLeft).toBe(6);
    expect(Math.round(lp.leftEach)).toBe(2000);
    expect(Math.round(lp.remaining)).toBe(12000);
    expect(Math.round(lp.cashYears.dueThisYear)).toBe(12000);
    expect(lp.opens).toMatchObject({ month: '2027-10', label: 'October 2027', later: true, months: 6 });
    expect(Math.round(lp.opens.closed)).toBe(8000);
    expect(Math.round(lp.opens.closedUnpaid)).toBe(0);
    expect(lp.instruction).toContain('for the 6 months from October 2027 to 5 April 2028.');
    expect(ladderCheckWords(lp)[0]).toBe('£2,000 a month for the 6 months from October 2027 to 5 April 2028: £12,000.');
  }));

  it('the income step on the card: the year from the pension as the one reader gives it, and the months before it opens', () => at(JO_LADDER_BEFORE, () => {
    const plan = joLadderPlan(JO_LADDER_BEFORE);
    const t = takeOfYear({ plan, today: dayOf(JO_LADDER_BEFORE) });
    expect(t.from).toBe('plan');
    const step = text(takeStepHtml(t, g));
    // the pounds for the months, each with its months, in this tax year's money: the pension's six payments of £2,000 (£12,000)
    // from October, the four months June to September paid from money outside it (4 × £2,000 = £8,000); April and May are past
    expect(t.planYear.opening).toMatchObject({ months: 10, open: 6, before: 4, span: 'June 2027 to March 2028', openSpan: 'October 2027 to March 2028', beforeSpan: 'June to September 2027' });
    expect([Math.round(t.planYear.opening.pension), Math.round(t.planYear.opening.closed), Math.round(t.planYear.opening.closedUnpaid)]).toEqual([12000, 8000, 0]);
    expect(step).toBe('Income step this year, all income together £24,000 a year In this tax year’s money, for the 10 months June 2027 to March 2028: from your pension £12,000 for the 6 months October 2027 to March 2028 + from money outside your pension £8,000 for the 4 months June to September 2027, before it opens');
  }));
});

describe('November 2027: the pension open since October, as before', () => {
  it('the income step: no months to say, each part a year, as before', () => at(JO_LADDER_AFTER, () => {
    const t = takeOfYear({ plan: joLadderPlan(JO_LADDER_AFTER), today: dayOf(JO_LADDER_AFTER) });
    expect(t.planYear.opening).toBeUndefined();
    expect(text(takeStepHtml(t, g))).toBe('Income step this year, all income together £24,000 from your pension £24,000 a year');
  }));
  it('five payments of £2,000 to come, £10,000; no opening month said', () => at(JO_LADDER_AFTER, () => {
    const { P, lp } = cardOn(JO_LADDER_AFTER);
    expect([Math.round(P.monthly), P.months, Math.round(P.pension), Math.round(P.closed)]).toEqual([2000, 5, 24000, 0]);
    expect([Math.round(lp.fromLadder), Math.round(lp.monthly), lp.monthsLeft, Math.round(lp.remaining)]).toEqual([10000, 2000, 5, 10000]);
    expect(lp.opens).toBeUndefined();
    expect(lp.instruction).toContain('for the 5 months to 5 April 2028.');
  }));
});

describe('the card (index.html ladderDecisionCardHtml) says the months from the month the pension opens', () => {
  const html = readFileSync('index.html', 'utf8');
  it('the month box and the income step’s parts read lp.opens', () => {
    expect(html).toMatch(/lp\.opens && lp\.opens\.later \? ' from ' \+ budEsc\(lp\.opens\.label\)/);
    expect(html).toMatch(/money outside your pension ' \+ g\(lp\.opens\.closed\)/);
  });
});
