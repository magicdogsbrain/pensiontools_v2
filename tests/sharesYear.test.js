/**
 * Pots & Valves, Buckets in order and the floor ways: the income the plan fixes, never a pension figure it does not.
 *
 * These ways work to an income after tax and decide, each time, how much the pension and the ISA pay. The plan fixes the year's
 * income, not a month from the pension. Before, the one reader gave them their plan document's row (the middle future, cut where
 * that future is cut) as "Your plan sets out £X a month from your pension". Now the one reader (src/reading/planMonth.js
 * planMonthOfYear) gives every way the year from the one test's own run; a month from the pension only where the plan fixes one
 * (a gilt ladder, the scheduled floor, a year the pension is the only pot drawn); elsewhere the year's income before tax and a
 * month after tax, and how the way takes it.
 *
 * Jo (tests/helpers/joTake.js): £24,000 a year, £3,000 of it other income, an ISA of £9,000, locked in 2026. After tax on the
 * 2026/27 bands: (24,000 − 12,570) × 20% = £2,286 of tax, £21,714 a year, £1,810 a month. Alex (tests/helpers/alexFromStop.js,
 * an ISA of £400,000) for a year his ISA pays part of. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { joTakePlan, JO_TAKE_NOW, JO_TAKE_TODAY } from './helpers/joTake.js';
import { alexStopPlan, alexStopDraft, ALEX_STOP_OPEN, ALEX_STOP_TODAY } from './helpers/alexFromStop.js';
import { planMonthOfYear, restOfYearOf, wayOfPlan } from '../src/reading/planMonth.js';
import { ladderMonthsOf, yearRowHtml } from '../src/ui/planStartUi.js';
import { setUpLeadOf, takeOfYear, takeLeadWords } from '../src/reading/takeFromPension.js';
import { wizardDataFrom, suggestedIncomeFor } from '../src/services/TaxYearSetUp.js';
import { planStatePensionInfo } from '../src/reading/setUpStatePension.js';
import { storedStressSettings } from '../src/services/PlanReading.js';
import { monthInputsOf } from '../src/services/MonthDecision.js';
import { joDraft, asRead } from './helpers/joOneAnswer.js';
import { compileSteps } from '../src/services/IncomeSchedule.js';
import { takeBoxOf, drawOfBox, takeChoiceOf } from '../src/ui/takeBox.js';
import { readFileSync } from 'node:fs';

/** The set-up's own suggestion for a tax year (its big figure, before tax). */
function suggestionOf(plan, Y, now) {
  const key = String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');
  const I = monthInputsOf(plan, { now });
  const ctx = wizardDataFrom(Y + '-04', { settings: I.settings, stressSettings: storedStressSettings(plan), existingConfig: {}, allTaxYears: I.taxYears, statePensionInfo: planStatePensionInfo(plan, I.taxYears, key, { now }, I.settings), now, history: I.history });
  return suggestedIncomeFor(ctx, null);
}

/** Jo's plan with no tax year set up: what is taken is then the plan's own figure, or nothing. */
const unset = (plan) => ({ ...plan, decisionTool: { ...plan.decisionTool, taxYears: {} } });

const RULE = ' takes it from your pension up to the top of the basic-rate band and from your ISA above that: This period works out how much from each';
const INCOME = 'Your plan’s income for 2026/27 is £24,000 a year before tax, £1,810 a month after tax (with £3,000 of other income)';

describe('Jo on Pots & Valves and Buckets in order: the year’s income, never a month from the pension', () => {
  for (const [way, name] of [['pots-and-valves', 'Pots & Valves'], ['buckets-in-order', 'Buckets in order']]) {
    it(name + ': the one reader gives the year and no month; the lead says the income and how the way takes it', () => {
      const plan = joTakePlan({ kept: false, way });
      const P = planMonthOfYear(plan, 2026, { now: JO_TAKE_NOW });
      expect(P.monthly).toBeNull();
      expect(P.pension).toBeNull();
      expect(P.shares).toBe('pensionAndIsa');
      expect(Math.round(P.all)).toBe(24000);
      expect(Math.round(P.afterMonthly)).toBe(1810);
      expect(Math.round(P.pots + P.other)).toBe(24000);
      const L = setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY });
      expect(L).toEqual({ take: null, plan: INCOME + '. ' + name + RULE });
      expect(L.plan).not.toMatch(/a month from your pension/);
      // nothing is said or stored as taken from the pension that the plan did not fix (Jo's tax year set up aside): (7.45.0) the
      // year is still the plan's, with no sum, so This period says its income beside an empty box
      const none = takeOfYear({ plan: unset(plan), today: JO_TAKE_TODAY });
      expect(none).toMatchObject({ taxYear: 2026, monthly: null, from: 'none', kept: null, plan: null });
      expect(none.planYear.shares).toBe('pensionAndIsa');
    });
  }

  it('an amount kept is still said first, and still the pension alone; the plan’s line beside it is the year’s income', () => {
    const plan = joTakePlan({ way: 'pots-and-valves' });
    const T = takeOfYear({ plan, today: JO_TAKE_TODAY });
    expect(T.from).toBe('kept');
    expect(T.plan).toBeNull();
    expect(takeLeadWords(T)).toEqual({ take: 'You take £1,900 a month from your pension', plan: INCOME + '. Pots & Valves' + RULE });
    expect(setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY })).toEqual(takeLeadWords(T));
  });

  it('an ISA kept aside: the pension is the only pot drawn, so the plan fixes the month, in the words as before', () => {
    const plan = joTakePlan({ kept: false, way: 'pots-and-valves' });
    plan.stressTool.settings.isaDrawdownStrategy = 'hold';
    if (plan.decisionTool && plan.decisionTool.settings) plan.decisionTool.settings.isaDrawdownStrategy = 'hold';
    const P = planMonthOfYear(plan, 2026, { now: JO_TAKE_NOW });
    expect(P.shares).toBeUndefined();
    expect(Math.round(P.monthly)).toBe(1750);
    expect(setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY }).plan).toBe('Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)');
    expect(takeOfYear({ plan: unset(plan), today: JO_TAKE_TODAY }).from).toBe('plan');
  });
});

describe('the floor ways', () => {
  it('the scheduled floor fixes its month (its contract, bought up front): the words as before', () => {
    const plan = joTakePlan({ kept: false, way: 'floor-the-schedule' });
    expect(setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY }).plan).toBe('Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income)');
  });
  it('Floor & Flex: the income, and how it pays it', () => {
    const plan = joTakePlan({ kept: false, way: 'floor-and-flex' });
    expect(setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY }).plan).toBe(INCOME + '. Floor & Flex pays your essentials from a floor of gilts bought with your pension and ISA together, and on top a share each year of what is left invested, so that part rises and falls with the markets');
  });
  it('Floor & Flex set to pay a fixed sum on top: said as that, never as a share that rises and falls', () => {
    const plan = joTakePlan({ kept: false, way: 'floor-and-flex' });
    plan.stressTool.settings.strategyParams = { ...(plan.stressTool.settings.strategyParams || {}), treatsRule: 'fixed' };
    const P = planMonthOfYear(plan, 2026, { now: JO_TAKE_NOW });
    expect(P.treats).toBe('fixed');
    const L = setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY }).plan;
    expect(L).toBe(INCOME + '. Floor & Flex pays your essentials from a floor of gilts bought with your pension and ISA together, and the rest of your plan’s income from what is left invested');
    expect(L).not.toMatch(/rises and falls/);
  });
  for (const way of ['floor-to-age', 'bridge-and-engine', 'ladder-and-ratchet']) {
    it(way + ': the income line alone (its rule is not said in one sentence)', () => {
      const plan = joTakePlan({ kept: false, way });
      expect(planMonthOfYear(plan, 2026, { now: JO_TAKE_NOW }).monthly).toBeNull();
      expect(setUpLeadOf(plan, 2026, { today: JO_TAKE_TODAY }).plan).toBe(INCOME);
    });
  }
});

describe('a year the ISA pays part of: the set-up’s year in all and the one reader’s are one figure', () => {
  it('Alex on Pots & Valves in 2031/32, his pension opening in September: the set-up’s figure is the year in all, to the pound', () => {
    const plan = alexStopPlan({ isa: 400000 });
    const P = planMonthOfYear(plan, 2031, { now: ALEX_STOP_OPEN });
    expect(P.shares).toBe('pensionAndIsa');
    expect(Math.round(P.all)).toBe(suggestionOf(plan, 2031, ALEX_STOP_OPEN));
    expect(Math.round(P.all)).toBe(27253);
    expect(setUpLeadOf(plan, 2031, { today: '2026-12-11' }).plan).toBe('Your plan’s income for 2031/32 is £27,253 a year before tax, £2,072 a month after tax (with £11,355 from money outside your pension, for the months before your pension opens). Pots & Valves' + RULE);
    // the lead says the year's parts already: no second sentence states a sum as coming from the pension and the ISA, which the
    // plan does not fix (money from an ISA is not taxed, so fewer pounds before tax pay the same income)
    expect(restOfYearOf(P)).toBeNull();
  });
});

describe('History on a way that shares the year: after tax against after tax, and the rule said once', () => {
  const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
  const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;|&amp;#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

  it('a year taken exactly as Pots & Valves shares it reads as planned, though its pounds before tax are fewer than the plan’s', () => {
    // Jo's plan pays £1,810 a month after tax (the header). A month taken as the way shares it: £1,250 from the pension, £250 of
    // other income, £515 from the ISA (not taxed), £205 of tax: £2,015 in all before tax, £1,810 after. Before tax that is £15
    // over the plan's £2,000 a month, and with more from the ISA it would be under: only after tax is like with like
    const plan = joTakePlan({ kept: false, way: 'pots-and-valves' });
    const recs = [{ taxYear: '26/27', sipp: 1250, isa: 515, other: 250, state: 0, taxPaidMonthly: 205 }];
    const L = ladderMonthsOf(plan, { 0: recs }, { now: JO_TAKE_NOW });
    expect(L.of(0).monthly).toBeNull();
    const html = text(yearRowHtml(0, recs, { sippDraw: 21000, tax: 0, isaBalance: 0 }, null, 0, gbp, L.of(0)));
    expect(html).toContain('£1,810/mo (all income, after tax)');
    expect(html).toContain('£1,810/mo (all income, after tax, +£0)');
    expect(html).not.toContain('£2,000/mo');
    expect(html).not.toContain('£2,015/mo');
  });

  it('two tax years recorded: each year’s income line, and how the way takes it said once', () => {
    const plan = joTakePlan({ kept: false, way: 'pots-and-valves' });
    const L = ladderMonthsOf(plan, { 0: [{ taxYear: '26/27', sipp: 1250, isa: 515 }], 1: [{ taxYear: '27/28', sipp: 1250, isa: 515 }] }, { now: JO_TAKE_NOW });
    const hint = text(L.hint);
    expect(hint).toContain('Your plan’s income for 2026/27 is £24,000 a year before tax, £1,810 a month after tax (with £3,000 of other income).');
    expect(hint).toContain('Your plan’s income for 2027/28 is ');
    expect(hint.split('Pots & Valves' + RULE + '.').length - 1).toBe(1);
    expect(hint).not.toMatch(/from your pension and ISA together/);
    expect(hint).toMatch(/^The plan's figures are /);
  });
});

/**
 * (7.45.0) A year the pots pay nothing of, on a way that shares the year: still a year of the plan, with its income line; and This
 * period's box shown empty beside it where nothing is said or set up.
 *
 * Robin (made up from scratch on Jo's draft, tests/helpers/joOneAnswer.js) is 63 in 2026/27 with a final-salary pension of £9,000 a
 * year paid now. The plan's step is £24,000 a year, then £8,000 from 65: from 2028/29 the final-salary pension pays more than the
 * step, so the plan needs nothing from the pension or the ISA. In 2028/29 that pension is £9,000 × 1.04² = £9,734 (the plan's
 * price rises, 4% a year), under the personal allowance, so £9,734 ÷ 12 = £811 a month after tax. Before, the one reader gave no
 * answer for such a year and every page said nothing of it.
 */
const ROBIN_NOW = new Date(2026, 11, 11, 12, 0, 0);
const ROBIN_TODAY = '2026-12-11';
function robinFinalSalary(way, steps) {
  const d = joDraft({ pension: { equity: 120000, bond: 380000, cash: 50000 }, isa: 9000 });
  d.id = 'RobinFinalSalary'; d.planDetails = { ...d.planDetails, name: 'Robin’s plan' };
  const s = d.stressTool.settings;
  Object.assign(s, { baseSalary: steps[0].amount, incomeSteps: steps, dbAmount: 9000, dbStartYear: 0, windfalls: [], strategyId: way });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 63, duration: 29, baseSalary: steps[0].amount });
  return unset(asRead(d, ROBIN_NOW));
}
const LATER = [{ fromAge: 63, amount: 24000 }, { fromAge: 65, amount: 8000 }];
const FROM_NOW = [{ fromAge: 63, amount: 8000 }];

describe('a year the pots pay nothing of: its income line, as any other year', () => {
  for (const [way, name] of [['pots-and-valves', 'Pots & Valves'], ['buckets-in-order', 'Buckets in order']]) {
    it(name + ': 2028/29 is £9,734 before tax, £811 a month after tax, all of it the final-salary pension; nothing from the pension', () => {
      const plan = robinFinalSalary(way, LATER);
      const P = planMonthOfYear(plan, 2028, { now: ROBIN_NOW });
      expect(P).toMatchObject({ taxYear: 2028, monthly: null, pension: null, pots: 0, shares: 'pensionAndIsa' });
      expect(Math.round(P.all)).toBe(9734);
      expect(Math.round(P.other)).toBe(9734);
      expect(Math.round(P.afterMonthly)).toBe(811);
      expect(Math.round(9000 * 1.04 * 1.04)).toBe(9734);
      expect(setUpLeadOf(plan, 2028, { today: ROBIN_TODAY })).toEqual({ take: null, plan: 'Your plan’s income for 2028/29 is £9,734 a year before tax, £811 a month after tax (with £9,734 of other income). ' + name + ' takes nothing from your pension this year' });
      // a year the pots pay part of is as before: the way's rule
      expect(setUpLeadOf(plan, 2026, { today: ROBIN_TODAY }).plan).toBe('Your plan’s income for 2026/27 is £24,000 a year before tax, £1,810 a month after tax (with £9,000 of other income). ' + name + RULE);
    });
  }
  it('a way that fixes a month from the pension still has no month to say in such a year', () => {
    expect(planMonthOfYear(robinFinalSalary('full-il-gilt', LATER), 2028, { now: ROBIN_NOW })).toBeNull();
  });
});

describe('This period on such a way: the box shown empty, the plan’s income line beside it', () => {
  const plan = robinFinalSalary('pots-and-valves', FROM_NOW);
  const t = takeOfYear({ plan, today: ROBIN_TODAY });
  const lead = { taxYear: t.taxYear, ...takeLeadWords(t), planYear: t.planYear, monthly: t.monthly, from: t.from, kept: t.kept, lastTaxYear: 2054, ...wayOfPlan(plan) };
  const box = takeBoxOf(lead);
  it('nothing kept, nothing set up: no sum, and the box is shown with nothing in it and no pension figure said', () => {
    expect(t).toMatchObject({ taxYear: 2026, monthly: null, from: 'none' });
    expect(box).toEqual({ value: null, from: 'none', thisTaxYear: 2026, lastTaxYear: 2054, kept: null, wayName: 'Pots & Valves', counts: false, tries: true,
      hint: 'Your plan’s income for 2026/27 is £9,000 a year before tax, £750 a month after tax (with £9,000 of other income). Pots & Valves takes nothing from your pension this year.' });
    expect(box.hint).not.toMatch(/a month from your pension/);
  });
  it('left empty, the month is worked out as before; a sum typed is the month’s draw, this period’s record only (the way’s test does not count a sum kept)', () => {
    expect(drawOfBox(box, '')).toBeNull();
    expect(takeChoiceOf(box, '')).toBeNull();
    expect(drawOfBox(box, '400')).toBe(400);
    expect(takeChoiceOf(box, '400')).toEqual({ once: 'This period only: the record says £400. The tests on Pots & Valves count your plan’s income, so a sum is not kept from here on.' });
  });
  it('a year the pension does not open in has no box (as on the ladder ways): Alex, whose ISA of £98,000 pays the years before it opens', () => {
    const alex = unset(asRead(alexStopDraft({ isa: 98000 }), ALEX_STOP_OPEN));
    const A = planMonthOfYear(alex, 2026, { now: ALEX_STOP_OPEN });
    expect(A.shares).toBe('pensionAndIsa');
    expect(A.pots).toBe(0);
    expect(Math.round(A.closed + A.closedUnpaid)).toBeGreaterThan(0);
    expect(takeOfYear({ plan: alex, today: ALEX_STOP_TODAY })).toBeNull();
  });
  it('the browser test’s plan (tests/fixtures/take-box/robin-final-salary-pots.json, this plan locked on 14 September 2026, nothing set up) reads the same on 17 December', () => {
    const raw = JSON.parse(readFileSync('tests/fixtures/take-box/robin-final-salary-pots.json', 'utf8'));
    const on = new Date(2026, 11, 17, 12, 0, 0);
    const R = asRead(raw, on);
    const T = takeOfYear({ plan: R, today: '2026-12-17' });
    expect(T.from).toBe('none');
    expect(takeBoxOf({ taxYear: T.taxYear, ...takeLeadWords(T), monthly: T.monthly, from: T.from }).hint).toBe(box.hint);
  });
  it('a sum said and kept on such a year: the box filled with it, the plan’s income line still beside it', () => {
    const raw = JSON.parse(readFileSync('tests/fixtures/take-box/robin-final-salary-pots.json', 'utf8'));
    const R = asRead({ ...raw, takingNow: { monthly: 400, rises: 'prices', untilTaxYear: 2026, saidOn: '2026-12-01', writtenAt: '2026-12-01T12:00:00.000Z' } }, new Date(2026, 11, 17, 12, 0, 0));
    const T = takeOfYear({ plan: R, today: '2026-12-17' });
    expect([T.from, T.monthly]).toEqual(['kept', 400]);
    const kept = takeBoxOf({ taxYear: T.taxYear, ...takeLeadWords(T), monthly: T.monthly, from: T.from, kept: T.kept, ...wayOfPlan(R) });
    expect(kept.value).toBe(400);
    expect(kept.hint).toMatch(/^Filled in with what you take, as you said it: £400 a month\. The tests on Pots & Valves count your plan’s income, not this sum\. Your plan’s income for 2026\/27 is /);
  });
  // (the box, the same on every way) one call on the page for every way, one rule in takeBox.takeBoxOf: a tax year's set-up on
  // these ways is said beside the empty box, never put in it (tests/takeBoxOneRule.test.js)
  it('the page fills the box once, for every way: empty with nothing said, filled with a sum said and kept', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).not.toContain('fillSharedYearBox');
    expect(html).toContain('leadP.then((lead) => { try { fillTakeBox(lead); }');
    const ui = readFileSync('src/ui/takeBoxUi.js', 'utf8');
    expect(ui).not.toContain('fillSharedYearBox');
    expect(ui).toContain("input.value = box && box.value != null ? String(box.value) : ''");
  });
});
