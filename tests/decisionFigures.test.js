/**
 * The Decision tool's figures agree with each other and say what they are (7.32.0). Every person and figure is made up.
 *
 * Jo (tests/helpers/joHeld.js): 63, a gilt ladder with rotation, locked; here with £120 a month of other income in 2026/27 and
 * September, October and November 2026 recorded; December 2026 is the month being worked out.
 *
 *   1. One meaning a figure, one label a figure: the pension before this month + this month's pension = the pension this tax
 *      year; the pots = pension + ISA + savings taken; income before tax = pots + other income — Monthly Entry, History, the
 *      plan document and the Review agree, and each label appears with one figure only.
 *   3. The set-up counts the State Pension the plan's test counts, from the date it starts: "my forecast", "the full amount",
 *      a State Pension put right under the lock; a plan with none says none. The Decision settings and their checksum stay.
 *   7. The pre-fill names the month its figures are from, never "last month" for the month being worked out.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, at, lockOn } from './helpers/joHeld.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';
import { takenThisYearOf, TAKEN_LABELS, incomeWords, potsWords } from '../src/reading/takenThisYear.js';
import { drawnFromRecords, ladderPosition } from '../src/services/LadderPosition.js';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { overTheYearsHtml } from '../src/ui/overTheYearsView.js';
import { whereAmIFor, effectiveStressSettings } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { spSettingsOfPlan, planStatePensionInfo } from '../src/reading/setUpStatePension.js';
import { pricesForTaxYear } from '../src/reading/planPrices.js';
import { statePensionLine } from '../src/services/TaxYearSetUp.js';
import { factChangePatch } from '../src/services/FactChange.js';
import { applyPatch } from '../src/answers/plan/lock.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { RULES } from '../src/answers/shared/rules.js';

const DEC = new Date(2026, 11, 16, 12, 0, 0);
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const pounds = (v) => '£' + Math.round(v).toLocaleString('en-GB');

/** One month recorded as the Decision tool's Calculate and Save keep it (gilts and cash only), on that month's own day. */
function record(plan, month, { total, cash }) {
  const [y, m] = month.split('-').map(Number);
  const now = new Date(y, m - 1, 28, 12, 0, 0);
  return at(now, () => {
    const I = monthInputsOf(plan, { now });
    const d = decideMonth(I, month, { equity: 0, bond: total - cash, cash, isa: 0, diversifier: 0, gia: 0 }, { taxYears: I.taxYears });
    const rec = recordOf(d, I.settings);
    const h = Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
    return { ...plan, decisionTool: { ...plan.decisionTool, history: [...h.filter((r) => r.date !== rec.date), rec].sort((a, b) => a.date.localeCompare(b.date)) } };
  });
}

/** Jo with £1,440 a year of other income in 2026/27 and three months recorded. */
function joWithMonths() {
  let p = joPlan();
  const ty = { ...p.decisionTool.taxYears };
  ty['26/27'] = { ...(ty['26/27'] || defaultTaxYearConfig()), other: 1440 };
  p = { ...p, decisionTool: { ...p.decisionTool, taxYears: ty } };
  p = record(p, '2026-09', { total: 430000, cash: 30000 });
  p = record(p, '2026-10', { total: 428000, cash: 27500 });
  p = record(p, '2026-11', { total: 426000, cash: 25000 });
  return p;
}

describe('1. one meaning a figure, one label a figure', () => {
  const jo = joWithMonths();
  const H = jo.decisionTool.history;
  const t = takenThisYearOf(H, { key: '26/27' });

  it('the reader: pots = pension + ISA + savings taken; income = pots + other income', () => {
    expect(t.n).toBe(3);
    expect(t.pension).toBeGreaterThan(0);
    expect(t.other).toBe(360);   // £120 a month, three months
    expect(t.pots).toBe(t.pension + t.isa + t.gia - t.recycled);
    expect(t.income).toBe(t.pots + t.other);
    // made-up records with an ISA draw and a recycle: the sums hold
    const r = takenThisYearOf([{ date: '2026-05', sipp: 2000, isa: 300, giaDraw: 100, recycleNet: 50, other: 120, state: 0 }, { date: '2026-06', sipp: 2000, isa: 300, other: 120, state: 200 }], { year: 2026 });
    expect(r).toMatchObject({ pension: 4000, isa: 600, gia: 100, recycled: 50, pots: 4650, other: 440, income: 5090 });
    expect(potsWords(r)).toBe('From your pots this tax year: £4,650 (£4,000 from your pension, £600 from your ISAs and £100 from your ordinary investment account, less £50 paid back into your ISA).');
    expect(incomeWords(r)).toBe('Income this tax year before tax: £5,090 (£4,650 from your pots and £440 of other income).');
  });

  it('Monthly Entry: the pension before this month + this month’s pension = the pension this tax year', () => {
    const before = takenThisYearOf(H, { key: '26/27', before: '2026-12' }).pension;
    expect(drawnFromRecords(H, 2026, '2026-12')).toBe(Math.round(before));   // the box: the same figure, to the pound
    expect(before).toBe(t.pension);
    const withDec = record(jo, '2026-12', { total: 424000, cash: 22500 });
    const dec = withDec.decisionTool.history.find((h) => h.date.startsWith('2026-12'));
    expect(takenThisYearOf(withDec.decisionTool.history, { key: '26/27' }).pension).toBeCloseTo(before + dec.sipp, 2);
    // the ladder card's box is that figure, under its one label
    const lp = ladderPosition({ years: [{ Y: 2026, need: 30000, gross: 30000, from: 'cash', age: 63 }], orders: [] }, { today: DEC, records: H });
    expect(lp.drawnThisYear).toBe(Math.round(before));
    expect(TAKEN_LABELS.pensionBefore).toBe('From your pension this tax year, before this month');
  });

  it('History, the plan document and the Review say the same figures, each under its one label', () => {
    const o = overTheYearsOf(H);
    const row = o.rows.find((r) => r.label === '2026/27');
    expect(row.open).toBe(true);
    expect(row.taken).toBe(t.pots);
    const hist = text(overTheYearsHtml(o));
    expect(hist).toContain(TAKEN_LABELS.potsColumn);
    expect(hist).not.toMatch(/\bTaken\b/);

    const w = at(DEC, () => whereAmIFor(jo, { now: DEC }));
    expect(w.incomeThisYear).toMatchObject({ recorded: 3, drawn: Math.round(t.income), income: t.income, pots: t.pots, other: t.other, pension: t.pension });
    const strip = text(whereAmIHtml(w));
    expect(strip).toContain(TAKEN_LABELS.income + ': ' + pounds(t.income) + ' (' + pounds(t.pots) + ' from your pots and ' + pounds(t.other) + ' of other income)');
    expect(strip).not.toContain('taken before tax');

    const ctx = contextFor(jo, { now: DEC, plans: [jo] });
    const base = at(DEC, () => reviewBaseOf(jo, ctx, { settings: effectiveStressSettings(jo, { now: DEC }) }));
    const where = text((sectionsOf(base).find((x) => x.id === 'where') || {}).html);
    expect(where).toContain(TAKEN_LABELS.income + ': ' + pounds(t.income) + ' (' + pounds(t.pots) + ' from your pots and ' + pounds(t.other) + ' of other income)');
    expect(where).not.toContain('taken before tax');

    // each label with one figure only, across the four places
    const all = [hist, strip, where].join(' ');
    for (const label of [TAKEN_LABELS.income, TAKEN_LABELS.pensionBefore, TAKEN_LABELS.pots]) {
      const figs = new Set([...all.matchAll(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':? (£[\\d,]+)', 'g'))].map((m) => m[1]));
      expect(figs.size).toBeLessThanOrEqual(1);
    }
  });
});

describe('3. the set-up counts the State Pension the plan’s test counts, from the date it starts', () => {
  it('my forecast: from its own date (May 2030), paid in full the year after, none the year before', () => {
    const jo = joPlan();
    expect(spSettingsOfPlan(jo, { now: DEC })).toEqual({ spStartDate: '2030-05-11', spWeeklyAmount: 216.85 });
    const y0 = planStatePensionInfo(jo, {}, '29/30', { now: DEC });
    const y1 = planStatePensionInfo(jo, {}, '30/31', { now: DEC });
    const y2 = planStatePensionInfo(jo, {}, '31/32', { now: DEC });
    expect(y0.amount).toBe(0);
    expect(y1.startYm).toBe('2030-05');
    expect(y1.amount).toBeGreaterThan(0);
    expect(y1.amount).toBeLessThan(y2.amount);
    // (7.36.0, one clock) in each tax year's money: the forecast raised with prices from the plan's own, as the step around it is
    const p31 = pricesForTaxYear(jo, 2031), p30 = pricesForTaxYear(jo, 2030);
    expect(p31).toBeGreaterThan(p30); expect(p30).toBeGreaterThan(1);
    expect(y2.monthlyFull).toBe(Math.round(216.85 * p31 * 52 / 12 * 100) / 100);
    expect(y2.amount).toBeCloseTo(216.85 * p31 * 52, 6);
    const m30 = '£' + Math.round(216.85 * p30 * 52 / 12).toLocaleString('en-GB');
    expect(statePensionLine(y1, '2030-04', 0, '30/31')).toBe('State Pension: starts 11 May 2030, ' + m30 + ' a month (£' + Math.round(y1.amount).toLocaleString('en-GB') + ' this tax year).');
  });

  it('the full amount with no date, and the Decision settings with no copy: counted from the day the runs start it', () => {
    const jo = joPlan();
    const checksum = decisionSettingsChecksum(jo.decisionTool.settings);
    const ss = { ...jo.stressTool.settings, spWeeklyAmount: RULES.fullStatePensionWeekly, spStartDate: null };
    const ds = { ...jo.decisionTool.settings }; delete ds.spStartDate; delete ds.spWeeklyAmount;
    const kim = { ...jo, stressTool: { ...jo.stressTool, settings: ss }, decisionTool: { ...jo.decisionTool, settings: ds }, planDocument: { ...jo.planDocument, assumptions: { ...jo.planDocument.assumptions, spStartDate: null, spWeeklyAmount: RULES.fullStatePensionWeekly } } };
    const sp = spSettingsOfPlan(kim, { now: DEC });
    expect(sp).not.toBeNull();
    expect(sp.spWeeklyAmount).toBe(RULES.fullStatePensionWeekly);
    // (F1c) the day the plan's count of Jo's age reaches 67 (61 on 6 November 2024, as the plan holds it), never 6 April
    expect(sp.spStartDate).toBe('2030-11-06');
    const Y = 2030;
    const key = '30/31';
    const info = planStatePensionInfo(kim, {}, key, { now: DEC });
    expect(info.amount).toBeGreaterThan(0);
    expect(info.amount).toBeLessThan(Math.round(RULES.fullStatePensionWeekly * 52 / 2));
    expect(info.startYm).toBe(Y + '-11');
    expect(info.ageDay).toEqual({ age: 67 });
    expect(statePensionLine(info, Y + '-12', 0, key)).toMatch(/It is counted from 6 November 2030, the day your plan’s count of your age reaches 67\./);
    expect(statePensionLine(info, Y + '-04', 0, key)).not.toMatch(/not in your plan/);
    expect(decisionSettingsChecksum(jo.decisionTool.settings)).toBe(checksum);
  });

  it('a State Pension put right under the lock: the set-up and the month read it; the Decision settings and checksum stay', () => {
    const jo = joPlan();
    const before = JSON.stringify(jo.decisionTool.settings);
    const checksum = decisionSettingsChecksum(jo.decisionTool.settings);
    const w = factChangePatch(jo, { kind: 'statePension', values: { spWeeklyAmount: 180, spStartDate: '2028-07-06' }, at: '2026-12-15T10:00:00.000Z' });
    expect(w.ok).toBe(true);
    const jo2 = applyPatch(jo, w.patch);
    expect(JSON.stringify(jo2.decisionTool.settings)).toBe(before);
    expect(decisionSettingsChecksum(jo2.decisionTool.settings)).toBe(checksum);
    const info = planStatePensionInfo(jo2, {}, '28/29', { now: DEC });
    expect(info.startYm).toBe('2028-07');
    // (7.36.0, one clock) the forecast is in the money of the tax year it was put right in (2026/27), raised from there
    const rise = pricesForTaxYear(jo2, 2028) / pricesForTaxYear(jo2, 2026);
    expect(rise).toBeGreaterThan(1);
    const month = Math.round(780 * rise * 100) / 100;
    expect(info.monthlyFull).toBe(month);
    expect(planStatePensionInfo(jo2, {}, '30/31', { now: DEC }).amount).toBeGreaterThanOrEqual(180 * 52);
    expect(planStatePensionInfo(jo2, {}, '27/28', { now: DEC }).amount).toBe(0);
    // the month the Decision tool works out reads the same: State Pension in the month from July 2028
    const I = monthInputsOf(jo2, { now: new Date(2028, 6, 20, 12) });
    const ty = { ...I.taxYears, '28/29': { ...defaultTaxYearConfig(), yearSetupComplete: true, startMonth: 4, confirmedSalary: 30000 } };
    const d = at(new Date(2028, 6, 20, 12), () => decideMonth(I, '2028-07', { equity: 0, bond: 380000, cash: 20000, isa: 0, diversifier: 0, gia: 0 }, { taxYears: ty }));
    expect(d.statePension).toBe(month);
  });

  it('a plan with none says none', () => {
    const jo = joPlan();
    const ss = { ...jo.stressTool.settings, spWeeklyAmount: 0, statePension: 0, spStartDate: null };
    const pat = { ...jo, stressTool: { ...jo.stressTool, settings: ss }, planDocument: { ...jo.planDocument, assumptions: { ...jo.planDocument.assumptions, spWeeklyAmount: 0, spStartDate: null } } };
    expect(spSettingsOfPlan(pat, { now: DEC })).toBeNull();
    const info = planStatePensionInfo(pat, {}, '31/32', { now: DEC }, jo.decisionTool.settings);
    expect(info.amount).toBe(0);
    expect(statePensionLine(info, '2031-04', 0, '31/32')).toBe('State Pension: not in your plan. You can add your forecast under Settings.');
  });
});

describe('4. ISA and savings of £0: the set-up proposes nothing from an ISA', () => {
  it('the box starts at £0, the top-up is not a choice, and the year as stored takes nothing from an ISA', async () => {
    const { isaCalcFor, topUpStart, settleTopUp, noTopUpPot } = await import('../src/services/TaxYearSetUp.js');
    const { topUpHeldOf } = await import('../src/services/TaxYearWizardService.js');
    const ctx = { statePension: { amount: 0 }, selectedMonth: '2027-04', remainingMonths: 12 };
    const inputs = { confirmedSalary: 70000, brl: 50270, pa: 12570, hrl: 125140, other: 0, grossIncomeToDate: 0, isaSavingsAllocation: 0 };
    const calc = isaCalcFor(ctx, inputs);
    expect(calc.isaNeeded).toBeGreaterThan(0);
    expect(topUpStart(calc)).toBe(Math.round(calc.isaNeeded));   // an ISA not known: as before
    expect(noTopUpPot(0)).toBe(true);
    expect(noTopUpPot(null)).toBe(false);
    expect(topUpStart(calc, 0)).toBe(0);
    expect(settleTopUp(inputs, calc, 'increase', { held: 0 })).toBeNull();
    expect(settleTopUp(inputs, calc, 'inefficient', { held: 0 })).toMatchObject({ isaSavingsAllocation: 0, isTaxEfficient: false });
    // what is known: the latest record that says, else the plan's own figures
    expect(topUpHeldOf([{ date: '2026-10', isaBalance: 0, isa: 0 }], { isaBalance: 5000 })).toBe(0);
    expect(topUpHeldOf([], { isaBalance: 0 })).toBe(0);
    expect(topUpHeldOf([], {})).toBeNull();
  });
});

describe('6. an amount that cannot be bought: This period, the Review and From here say the same words, never "0%"', () => {
  it('This period’s rows read the point the runs mark, in the words the others say', async () => {
    const { periodRowsOf } = await import('../src/services/ThisPeriod.js');
    const { periodRowWords } = await import('../src/ui/thisPeriodView.js');
    const { cannotRowWords } = await import('../src/ui/fromHereView.js');
    const tp = {
      base: { pays: null }, lasts: { chance: 62, futures: 1000, endAge: 95 }, took: null, cut: null,
      noRise: { f: 0.96 }, levels: [],
      points: [{ f: 1, chance: 62 }, { f: 0.96, chance: 0, cannot: 'cost' }, { f: 0.9, chance: 0, cannot: 'failed' }]
    };
    const rows = periodRowsOf(tp);
    const nr = rows.find((r) => r.id === 'norise'), less = rows.find((r) => r.id === 'less');
    expect(periodRowWords(nr, tp).chance).toBe(cannotRowWords('cost'));
    expect(periodRowWords(nr, tp).chance).toBe('Cannot be bought on these figures');
    expect(periodRowWords(less, tp).chance).toBe('Could not be tested');
    for (const r of rows) expect(periodRowWords(r, tp).chance).not.toMatch(/^0(\.0)?%/);
  });
});

describe('5. a plan that is not locked: the page says in plain words whether a month can be recorded', () => {
  it('not locked: recording locks it, asked first; after a refused lock: why no month can be recorded, on the page, with the lock’s reason', async () => {
    const { askBeforeMonthLocks } = await import('../src/ui/decisionLockAsk.js');
    const { draftLineOf, paintDraftLines } = await import('../src/ui/draftPlanLine.js');
    const { deriveStage } = await import('../src/services/LifeStage.js');
    const jo = joPlan();
    const sam = { ...jo, id: 'SamRefused', decisionTool: { ...jo.decisionTool, settings: { ...jo.decisionTool.settings, locked: false }, history: [], taxYears: {} } };
    delete sam.planDocument;
    const stage = deriveStage(sam, DEC);
    const plain = draftLineOf(sam, { stage });
    expect(plain.text).toMatch(/^This plan is not locked yet\. Recording its first month locks it, and you are asked first\./);
    const reason = 'This plan cannot be locked as it is. Its gilt ladder costs £480,000. Your pension comes to £430,000: £50,000 short. You can lower the income, or choose another way of drawing, and lock it then.';
    const toasts = [];
    let painted = 0;
    const go = await askBeforeMonthLocks(stage, { planId: sam.id, confirm: async () => true, lock: async () => { throw new Error(reason); }, say: (m) => toasts.push(m), repaint: async () => { painted += 1; } });
    expect(go).toBe(false);
    expect(toasts).toHaveLength(1);   // the passing message is still said …
    expect(painted).toBe(1);          // … and the page is drawn again at once
    const line = draftLineOf(sam, { stage });
    expect(line.kind).toBe('refused');
    expect(line.text).toBe('This plan is not locked, so no month can be recorded yet: months are recorded against a locked plan, and it could not be locked when you tried. ' + reason);
    // on the page: above the entry and beside its Save
    document.body.innerHTML = '<div id="dsSetupBanner"></div><p id="entryLockRefused" hidden></p>';
    paintDraftLines(window, document, { plan: sam, stage });
    expect(document.getElementById('dsSetupBanner').textContent).toContain('no month can be recorded yet');
    expect(document.getElementById('entryLockRefused').hidden).toBe(false);
    expect(document.getElementById('entryLockRefused').textContent).toBe(line.text);
    // a lock that goes through puts it away
    await askBeforeMonthLocks(stage, { planId: sam.id, confirm: async () => true, lock: async () => {}, say: () => {}, repaint: null });
    expect(draftLineOf(sam, { stage }).kind).toBe('figures');
  });
});

describe('2. monthly amounts: each said once, for what it is', () => {
  it('a gilt ladder month in two parts: one withdrawal from the pension, one line; the plan’s split said apart, as the plan’s', async () => {
    const { monthFromHtml } = await import('../src/ui/components/DecisionPanel.js');
    const d = { strategyOverlay: { id: 'gilt-rotation', floorMonthly: 2208, sleeveMonthly: 180, floorLabel: 'the cash years bucket', hidePots: true } };
    const h = monthFromHtml(d);
    expect((h.match(/<li/g) || []).length).toBe(1);
    const text = h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(text).toBe('From your pension £2,388 Your plan pays £2,208 of it from the plan’s cash years. The other £180 is above your plan’s figure for this month: it comes from what else your pension holds.');
    // one part stays one line, in the plan's words; a way that is not bought by contract keeps its pots
    expect((monthFromHtml({ strategyOverlay: { id: 'gilt-rotation', floorMonthly: 2208, sleeveMonthly: 0, floorLabel: 'the cash years bucket', hidePots: true } }).match(/<li/g) || []).length).toBe(1);
    expect((monthFromHtml({ drawFromCash: 1000, drawFromEquity: 500 }).match(/<li/g) || []).length).toBe(2);
  });
  it('a month whose withdrawal is less than the plan’s figure (other income pays part): what comes from the pension is the withdrawal, never more than is taken', async () => {
    const { strategyOverlayOf } = await import('../src/services/DecisionOverlay.js');
    const settings = { strategyId: 'full-il-gilt', firstTaxYear: 2026, shapeAgeNow: 63, duration: 29 };
    const lp = { phase: 'running', monthly: 2167, source: 'cash', taxYear: 2026, taxYearLabel: '2026/27', age: 63, instruction: 'The plan’s cash years pay this month.' };
    const of = (d) => strategyOverlayOf(d, '2026-11', { strategy: { id: 'full-il-gilt' }, stressSettings: settings, name: 'Full index-linked gilt ladder', ladder: { lp, firstRung: null } });
    // £2,067 taken from the pension where the plan's month is £2,167 (£100 of other income): the line says £2,067
    const less = of({ sippDraw: 2067, cash: 0 });
    expect(less.floorMonthly).toBe(2067);
    expect(less.sleeveMonthly).toBe(0);
    expect(less.cashShort.month).toBe(2067);
    expect(less.note).toContain('so this month’s £2,067 is not in cash');
    expect(less.note).not.toContain('£2,167');
    // the plan's figure when that is what is taken, and its two parts when more is: as before
    expect(of({ sippDraw: 2167, cash: 5000 })).toMatchObject({ floorMonthly: 2167, sleeveMonthly: 0, cashShort: null });
    expect(of({ sippDraw: 2400, cash: 5000 })).toMatchObject({ floorMonthly: 2167, sleeveMonthly: 233 });
    // a month with nothing taken keeps the plan's figure (nothing to set it against)
    expect(of({ sippDraw: 0, cash: 5000 }).floorMonthly).toBe(2167);
  });
  it('the set-up takes another amount than “the plan pays”: why, in one sentence', async () => {
    const { setUpAgainstPlanWords } = await import('../src/services/LadderPosition.js');
    const lp = { phase: 'running', monthly: 2208, taxYear: 2026, taxYearLabel: '2026/27' };
    const cfg = (o) => ({ yearSetupComplete: true, expectedMonthly: { sipp: { gross: 2388.5 } }, ...o });
    expect(setUpAgainstPlanWords(lp, cfg({ planSaid: 28662, confirmedSalary: 28662 }), { planFirstTaxYear: 2024 }))
      .toBe('This tax year was set up to take £2,389 a month from your pension: your plan’s income for 2026/27, raised with prices since the plan began. The £2,208 here is in your plan’s own prices, as its gilts and cash years were bought.');
    expect(setUpAgainstPlanWords(lp, cfg({ planSaid: 26500, confirmedSalary: 28800 }), { planFirstTaxYear: 2026 }))
      .toBe('This tax year was set up to take £2,389 a month from your pension, on the income you gave when you set it up (£28,800 a year before tax). The £2,208 here is your plan’s own figure.');
    expect(setUpAgainstPlanWords(lp, cfg({ expectedMonthly: { sipp: { gross: 2208.2 } } }), {})).toBe('');   // they agree: nothing said
    // other income given in the set-up: the pension pays the rest (seen in the browser walk: never put down to prices)
    expect(setUpAgainstPlanWords(lp, cfg({ planSaid: 26496, confirmedSalary: 26496, expectedMonthly: { sipp: { gross: 2108 }, other: { gross: 100 } } }), { planFirstTaxYear: 2026 }))
      .toBe('This tax year was set up to take £2,108 a month from your pension: with the £100 a month of other income you gave, that makes the £2,208 the plan pays.');
    expect(setUpAgainstPlanWords(lp, { yearSetupComplete: false }, {})).toBe('');
  });
});

describe('10. words', () => {
  it('a batch of months recorded at once: the pension by class is said for the month its figures were typed in, never a month not yet lived', async () => {
    const { latestByClass } = await import('../src/services/Review.js');
    const byClass = { shares: 120000, bonds: 300000, cash: 25000, other: 0 };
    const batch = ['2070-07', '2070-08', '2070-09', '2070-10', '2070-11', '2070-12', '2071-01', '2071-02', '2071-03'].map((m) => ({ date: m + '-01', byClass }));
    const plan = { decisionTool: { history: [{ date: '2070-06-01', byClass: { ...byClass, cash: 27000 } }, ...batch] } };
    expect(latestByClass(plan, new Date(2070, 6, 20)).month).toBe('2070-07');   // read in July 2070: July, not March 2071
    expect(latestByClass(plan, new Date(2070, 9, 2)).month).toBe('2070-07');    // read in October: still the month typed
    expect(latestByClass(plan, new Date(2070, 9, 2)).cash).toBe(25000);
  });
  it('the rules are said as they stand in their tax year, and as they stood when read in a later one', async () => {
    const { rulesAsWords, beforeStopOf } = await import('../src/services/BeforeStop.js');
    expect(rulesAsWords(new Date(2026, 11, 16))).toBe('As the rules stand in 2026/27');
    expect(rulesAsWords(new Date(2027, 3, 5))).toBe('As the rules stand in 2026/27');
    expect(rulesAsWords(new Date(2070, 6, 20))).toBe('As the rules stood in 2026/27 (the last tax year we checked them; they may have changed since)');
    const later = beforeStopOf({}, null, { now: new Date(2070, 6, 20) }).map((f) => f.text).join(' ');
    expect(later).not.toContain('rules stand in');
    const { reliefFactAt } = await import('../src/ui/bridgeView.js');
    expect(reliefFactAt(new Date(2070, 6, 20))).toMatch(/^As the rules stood in 2026\/27 \(/);
  });
});
