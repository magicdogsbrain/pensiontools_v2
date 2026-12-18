/**
 * The plan's month from the pension: ONE figure on every page (the one-month round, src/reading/planMonth.js).
 *
 * Made-up Robin, built from scratch: 63, stopped work in March 2026, draws on the full gilt ladder, an income step of £24,000 a
 * year for all income together, no other income when the plan was locked on 14 September 2026, October recorded. On
 * 20 November 2026 Robin puts right a fact under the lock: a final-salary pension of £4,800 a year, already being paid. The
 * count from today runs on £24,000 less £4,800: £19,200 a year, £1,600 a month. On the base, the card's step, the strip, the
 * month and History said the ladder's £2,000 (the step over 12, as the plan document was written) while the count ran on less.
 * Now every page says £1,600, and the ladder's £24,000 is said as what it was built to repay. Every figure is invented.
 */
import { describe, it, expect } from 'vitest';
import { joDraft, at, asRead, lockOn, recordMonth, JO_LOCK, JO_LOCK_DAY } from './helpers/joOneAnswer.js';
import { compileSteps } from '../src/services/IncomeSchedule.js';
import { factChangePatch } from '../src/services/FactChange.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { planMonthOfYear, ladderMonthContextOf } from '../src/reading/planMonth.js';
import { takeOfYear, takeLeadWords } from '../src/reading/takeFromPension.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { splitFromPlatform } from '../src/services/MonthlyEntry.js';
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { takeBasisOf } from '../src/ui/heldTest.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { planMonthOf as monthAnswerPlanMonthOf } from '../src/answers/plan/month.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const TODAY = '2026-12-11';
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();

function robin({ fact = true } = {}) {
  const d = joDraft({ pension: { equity: 120000, bond: 380000, cash: 50000 }, isa: 9000 });
  d.id = 'RobinOneMonth'; d.planDetails = { ...d.planDetails, name: 'Robin’s plan' };
  const s = d.stressTool.settings;
  const steps = [{ fromAge: 63, amount: 24000 }];
  Object.assign(s, { baseSalary: 24000, incomeSteps: steps, dbAmount: 0, windfalls: [], strategyId: 'full-il-gilt' });
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 63, duration: 29, baseSalary: 24000 });
  let p = lockOn(asRead(d, JO_LOCK), JO_LOCK, JO_LOCK_DAY);
  p = recordMonth(p, { total: 550000 - 2000, cash: 50000 - 2000, isa: 9040 }, { now: new Date(2026, 9, 29, 12, 0, 0), month: '2026-10' });
  if (!fact) return p;
  const w = factChangePatch(p, { kind: 'finalSalary', values: { dbAmount: 4800, dbStartYear: 0, dbStartAge: 63, dbIndexation: 'cpi', dbInPayment: true }, at: '2026-11-20T10:00:00.000Z' });
  if (!w.ok) throw new Error('fact not put right: ' + w.why);
  return { ...p, stressTool: { ...p.stressTool, settings: w.patch['stressTool.settings'] }, factLog: w.patch.factLog };
}

const build = (x) => enginePlanOf({ settings: x, now: NOW.toISOString() });
function runOn(plan) {
  return at(NOW, () => {
    const ctx = contextFor(plan, { now: NOW });
    const T = testTodayOf(plan, ctx, { planOf: build });
    const H = runWithHeld(T);
    const p = build(T.settings);
    const r = stressTestStrategy(T.settings.strategyId, H.held ? { ...p, held: H.held } : p);
    return { ctx, T, p, r };
  });
}

const ROBIN = robin();
const R = runOn(ROBIN);
const ONE = 1600;   // £24,000 less the £4,800 final-salary pension, over 12

describe('Robin: a final-salary pension entered after the lock, the same pounds on every page', () => {
  it('the one reader: the step less that pension, over twelve', () => {
    const P = at(NOW, () => planMonthOfYear(ROBIN, 2026, { now: NOW }));
    expect(Math.round(P.monthly)).toBe(ONE);
    expect(Math.round(P.all)).toBe(24000);
    expect(Math.round(P.other)).toBe(4800);
    // the same with the page's own run handed in
    expect(Math.round(at(NOW, () => planMonthOfYear(ROBIN, 2026, { runP: R.p })).monthly)).toBe(ONE);
  });
  it('This period’s card: the headline, the sentence and the step column', () => {
    const t = at(NOW, () => takeOfYear({ plan: ROBIN, today: TODAY }));
    // the year was set up at the lock: the card says that first, then the plan's figure
    expect(t.from).toBe('setUp');
    expect(Math.round(t.plan)).toBe(ONE);
    expect(takeLeadWords(t).plan).toBe('Your plan sets out £1,600 a month from your pension (£24,000 a year in all, less £4,800 of other income)');
    expect(Math.round(t.planYear.monthly * 12)).toBe(19200);
  });
  it('the ladder’s month (the card’s figure and LadderPosition’s monthlyNow): £1,600, and the ladder’s repayment said as what it is', () => {
    const L = documentLadder(ROBIN.planDocument, 'full-il-gilt');
    const lp = at(NOW, () => ladderPosition(L, { today: NOW, month: ladderMonthContextOf(ROBIN, 2026, { now: NOW }), records: ROBIN.decisionTool.history }));
    expect(Math.round(lp.monthlyNow)).toBe(ONE);
    expect(lp.instruction).toMatch(/^The plan pays £1,600 a month before tax from your pension; with £400 a month of other income, that is £2,000 a month before tax/);
    expect(lp.instruction).toContain('your ladder was built to repay £24,000 from your pension; your plan takes £19,200 from your pension that year: the £4,800 more stays in your pension.');
    expect(lp.instruction).toContain('Since it was built, a final-salary pension was put right, and your plan counts the facts as they stand today.');
    expect(lp.instruction).not.toContain('£2,000 a month before tax from your pension');
  });
  it('the where-you-are strip', () => {
    const strip = at(NOW, () => text(whereAmIHtml(whereAmIFor(ROBIN, { now: NOW }), null, { steps: incomeStepsOf(ROBIN, contextFor(ROBIN, { now: NOW, plans: [ROBIN] })).steps })));
    expect(strip).toContain('The plan pays £1,600 a month before tax from your pension');
    expect(strip).not.toContain('The plan pays £2,000 a month');
  });
  it('the month: the figure it is worked out on (floorMonthly) and its note', () => {
    const d = at(NOW, () => {
      const I = monthInputsOf(ROBIN, { now: NOW });
      const split = splitFromPlatform({ total: 546000, cash: 46000 }, { contract: I.contract, hasDiversifiers: false, byKind: true });
      return decideMonth(I, '2026-12', { equity: split.equity, bond: split.bond, cash: split.cash, isa: 9000, diversifier: 0, gia: 0 }, { byKind: true });
    });
    expect(d.strategyOverlay.floorMonthly).toBe(ONE);
    expect(d.strategyOverlay.note).toContain('The plan pays £1,600 a month before tax from your pension');
  });
  it('the month answer before the year is set up', () => {
    expect(at(NOW, () => monthAnswerPlanMonthOf(ROBIN, '26/27', '2026-12', NOW))).toEqual({ month: 'December 2026', amount: '£1,600' });
  });
  it('History’s Plan vs actual for this tax year', () => {
    const L = at(NOW, () => ladderMonthsOf(ROBIN, { 0: [{ taxYear: '26/27', sipp: 2000 }] }, { now: NOW }));
    expect(Math.round(L.of(0).monthly)).toBe(ONE);
    expect(text(L.hint)).toContain('your ladder was built to repay £24,000 from your pension');
  });
  it('the Review’s sentence and its row “If you took what your plan sets out” (the run it counts)', () => {
    const B = at(NOW, () => takeBasisOf({ plan: ROBIN, settings: R.T.settings, phase: 'drawing', today: TODAY, runP: R.p, runR: R.r }));
    expect(Math.round(B.planMonthly)).toBe(ONE);
    expect(B.planWords).toBe('Your plan sets out £1,600 a month from your pension (£24,000 a year in all, less £4,800 of other income)');
    const y = R.r.plan.years.find((x) => x.Y === 2026);
    expect(Math.round((y.need / (y.months || 12)) * B.factor)).toBe(ONE);
  });
  it('the held table’s “from your pension” for this year', () => {
    const H = at(NOW, () => heldYearsOf({ plan: ROBIN, T: R.T, planOf: build, r: R.r }));
    expect(H).not.toBe(null);
    const row = H.rows.find((x) => x.Y === 2026);
    expect(Math.round(row.need / (row.months || 12))).toBe(ONE);
  });
});

describe('Robin before the fact was put right: one figure, the ladder’s, and nothing apart', () => {
  const P0 = robin({ fact: false });
  it('every page says £2,000 and no sentence of a ladder apart', () => {
    const P = at(NOW, () => planMonthOfYear(P0, 2026, { now: NOW }));
    expect(Math.round(P.monthly)).toBe(2000);
    const C = at(NOW, () => ladderMonthContextOf(P0, 2026, { now: NOW }));
    expect(C.apart).toBeUndefined();
    const L = documentLadder(P0.planDocument, 'full-il-gilt');
    const lp = at(NOW, () => ladderPosition(L, { today: NOW, month: C, records: P0.decisionTool.history }));
    expect(Math.round(lp.monthlyNow)).toBe(2000);
  });
});

import { periodRowsOf } from '../src/services/ThisPeriod.js';
import { periodRowWords } from '../src/ui/thisPeriodView.js';
import { installThisPeriod } from '../src/ui/thisPeriodUi.js';

describe('This period: a sum typed in the box gains a row at that sum (Calculate)', () => {
  it('the row and its words: what was typed, counted on what is held, nothing saved', () => {
    const tp = { base: {}, lasts: { chance: 0.9, futures: 400 }, points: [{ f: 1, chance: 0.9 }], typed: { monthly: 1750, untilTaxYear: 2026, rises: 'prices', chance: 0.85 } };
    const rows = periodRowsOf(tp);
    const r = rows.find((x) => x.id === 'typed');
    expect(r).toBeTruthy();
    expect(rows.indexOf(r)).toBe(1);   // after the plan's own amount
    const w = periodRowWords(r, tp);
    expect(w.title).toBe('What you typed: £1,750 a month from your pension');
    expect(w.what).toBe('The same test on what you hold, with £1,750 a month before tax taken from your pension until 5 April 2027, then your plan’s amounts. Nothing is saved until you save the month.');
    expect(periodRowWords({ ...r, chance: null }, tp).chance).toBe('…');
  });
  it('the run is the test today on what is held, with that draw from the pension', async () => {
    // a page with This period's block, Robin's plan open; the runs recorded, not run
    const calls = [];
    const el = { innerHTML: '', hidden: true };
    const doc = { getElementById: (id) => (id === 'thisPeriod' ? el : null) };
    const win = { _marketReady: Promise.resolve() };
    const fakeRun = async (settings, extra = {}) => { calls.push(extra); return { p: build(settings), r: { affordable: true } }; };
    installThisPeriod(win, doc, { getActiveScenarioAsync: async () => ROBIN, listScenariosAsync: async () => [ROBIN], todayOf: () => NOW, strategyPlanFor: build, runInWorker: async (kind, x) => fakeRun(x.settings, x) });
    await at(NOW, () => win.loadThisPeriodUI());
    const T = at(NOW, () => testTodayOf(ROBIN, contextFor(ROBIN, { now: NOW }), { planOf: build }));
    expect(T.held).toBeTruthy();   // Robin's October record is by kind: the test today is on what is held
    calls.length = 0;
    await at(NOW, () => win.thisPeriodTake({ monthly: 1750, untilTaxYear: 2026, rises: 'prices' }));
    expect(calls.length).toBe(1);
    expect(calls[0].held && calls[0].held.pensionDraw && Math.round(calls[0].held.pensionDraw.monthly)).toBe(1750);
    expect(win._thisPeriodState().typed.monthly).toBe(1750);
  });
  it('(7.39.0) a sum typed before the first run is done is kept and run as soon as it is: its row is never dropped', async () => {
    const calls = [];
    const el = { innerHTML: '', hidden: true };
    const doc = { getElementById: (id) => (id === 'thisPeriod' ? el : null) };
    const win = { _marketReady: Promise.resolve() };
    let release = null, asked = null;
    const firstAsked = new Promise((ok) => { asked = ok; });
    const gate = new Promise((ok) => { release = ok; });
    const fakeRun = async (settings, extra = {}) => { calls.push(extra); if (calls.length === 1) { asked(); await gate; } return { p: build(settings), r: { affordable: true } }; };
    installThisPeriod(win, doc, { getActiveScenarioAsync: async () => ROBIN, listScenariosAsync: async () => [ROBIN], todayOf: () => NOW, strategyPlanFor: build, runInWorker: async (kind, x) => fakeRun(x.settings, x) });
    const loading = at(NOW, () => win.loadThisPeriodUI());
    await firstAsked;   // the first run is going
    await at(NOW, () => win.thisPeriodTake({ monthly: 1500, untilTaxYear: 2026, rises: 'prices' }));
    await at(NOW, () => win.thisPeriodTake({ monthly: 1750, untilTaxYear: 2026, rises: 'prices' }));   // typed again: the latest is the one kept
    expect(calls.length).toBe(1);
    expect(win._thisPeriodState().typed).toBeUndefined();
    release();
    await loading;
    for (let i = 0; i < 20 && !(win._thisPeriodState().typed && win._thisPeriodState().typed.chance != null); i++) await new Promise((ok) => setTimeout(ok, 5));
    const typedRuns = calls.filter((c) => c.held && c.held.pensionDraw);
    expect(typedRuns.length).toBe(1);
    expect(Math.round(typedRuns[0].held.pensionDraw.monthly)).toBe(1750);
    expect(win._thisPeriodState().typed.monthly).toBe(1750);
    // (the row itself on the page: e2e/planner-take-box.spec.js, where Calculate is pressed while the first run is going)
    // put away (another plan opened): nothing kept from before
    win.stopThisPeriodUI();
    await at(NOW, () => win.thisPeriodTake({ monthly: 1900, untilTaxYear: 2026, rises: 'prices' }));
    expect(calls.filter((c) => c.held && c.held.pensionDraw).length).toBe(1);
  });
});
