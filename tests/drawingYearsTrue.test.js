/**
 * What a person living on their plan reads is true (F1). Every person and figure here is made up.
 *
 * Jo (tests/helpers/joHeld.js): 63, the gilt ladder with rotation, locked on 30 September 2026, drawing.
 *
 *   1. What you take is never called what the plan pays: a tax year set up on the person's own figure ("Set this year up on
 *      what I take") is said as what they take, with what the plan sets out beside it, on the plan document's strip, the
 *      Review, This period and History alike; a year set up on the plan's figure reads as before.
 *   2. The plan's month, before and after tax never swapped: one reader gives it from the pension before tax, all income
 *      before tax and all income after tax, and each page labels each figure as what it is.
 *   3. One step, one figure: what comes in anyway over a stretch is said a year over the stretch's own months.
 *   5. Ages, one rule (PlanTiming.ageOnDate): the life line's stop, a month, is said at the age on its last day, so a birthday
 *      in that month is in it; and the start of a tax year, a day, is said with the age on that day.
 *   6. The final-salary pension's line: always with its age (the plan's own for it); "starts" only before the plan's year it
 *      starts in, "has been paid since" from then.
 *   7. From here opens with the answer for a plan in its drawing years: the boxes as filled run the one test today, with the
 *      same count as the plan's other pages and the same sentence of where its figures come from.
 *   8. The State Pension with no date saved: never a made-up day. With an age recorded (F1c), the day the plan's count of the
 *      person's age reaches it, said with why; with none, the tax year and the plan's age for it, and in that year, that the
 *      whole year is counted and where the date can be added.
 *   9. Smaller sentences put right: the months a taking is counted over, named (never "over 0 months"); "1 year", never
 *      "1 years"; what you take "the same in pounds each year"; the stop's next step names the planner's own place.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, at } from './helpers/joHeld.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { thisTaxYearOf, thisYearSentences, yearAgainstPlanOf, yearMonthOf } from '../src/reading/thisYear.js';
import { whereAmIFor, effectiveStressSettings, historyAscending } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { reviewBaseOf, inShortOf, monthsAt } from '../src/services/Review.js';
import { sectionsOf, spanWords, takeFormHtml } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { tookOf, setUpTakeOf, periodRowsOf } from '../src/services/ThisPeriod.js';
import { periodRowWords } from '../src/ui/thisPeriodView.js';
import { sentenceText } from '../src/services/YearPlan.js';
import { buildTaxYearConfig } from '../src/services/TaxYearSetUp.js';
import { yearRowHtml } from '../src/ui/planStartUi.js';
import { yearPlanHtml } from '../src/ui/thisYearHtml.js';
import { stretchesOf, lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { joDraft, asRead } from './helpers/joOneAnswer.js';
import { compileSteps } from '../src/services/IncomeSchedule.js';
import { installFromHere } from '../src/ui/fromHereUi.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { planStatePensionInfo } from '../src/reading/setUpStatePension.js';
import { statePensionLine, statePensionFact } from '../src/services/TaxYearSetUp.js';
import { statePensionOf, spDayWords } from '../src/reading/statePension.js';
import { addYears } from '../src/answers/shared/rules.js';
import { RULES } from '../src/answers/shared/rules.js';
import { yearsWords } from '../src/ui/stressResultView.js';
import { PLAN } from '../src/v7/copy/plan.js';
import { readFileSync } from 'node:fs';
const HOME_COPY = (/'plan\.confirmStop':[^\n]*/.exec(readFileSync('src/v7/copy/home.js', 'utf8')) || [''])[0];
const REVIEW_COPY = (/confirmStop: '[^\n]*/.exec(readFileSync('src/v7/copy/review.js', 'utf8')) || [''])[0];
import { stretchWords } from '../src/ui/lifeTimelineView.js';

const DEC = new Date(2026, 11, 16, 12, 0, 0);
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, '\'').replace(/\s+/g, ' ').replace(/ ([,.:])/g, '$1').trim();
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

/**
 * Jo with 2026/27 set up on `stored` (the year as the engines keep it), its pension a month `sipp` before tax, beside the
 * plan's own figure that day; `fromTaking` as "Set this year up on what I take" writes it. October and November recorded.
 */
function joSetUp({ own = true } = {}) {
  let p = joPlan();
  const planSays = at(DEC, () => thisTaxYearOf(p, { now: DEC })).planSays;
  const cfg = p.decisionTool.taxYears['26/27'];
  const set = own
    ? { planSaid: planSays.stored, confirmedSalary: 40000, fromTaking: true, expectedMonthly: { ...cfg.expectedMonthly, sipp: { gross: 3300, tax: 400, net: 2900 }, totalGross: 3300, totalTax: 400, totalNet: 2900 } }
    : { planSaid: planSays.stored, confirmedSalary: planSays.stored };
  p = { ...p, decisionTool: { ...p.decisionTool, taxYears: { '26/27': { ...cfg, ...set } } } };
  p = record(p, '2026-10', { total: 428000, cash: 27500 });
  return record(p, '2026-11', { total: 426000, cash: 25000 });
}

const reviewOf = (p) => { const ctx = contextFor(p, { now: DEC, plans: [p] }); return at(DEC, () => reviewBaseOf(p, ctx, { settings: effectiveStressSettings(p, { now: DEC }) })); };
const section = (rv, id) => text((sectionsOf(rv).find((x) => x.id === id) || {}).html);

describe('1. what you take is never called what the plan pays', () => {
  it('the set-up keeps that it was set up on what you take; the one reader reads the two figures apart', () => {
    expect(buildTaxYearConfig({ confirmedSalary: 30000, planSaid: 25000, fromTaking: true }).fromTaking).toBe(true);
    expect('fromTaking' in buildTaxYearConfig({ confirmedSalary: 30000, planSaid: 30000 })).toBe(false);
    const p = joSetUp();
    const t = at(DEC, () => thisTaxYearOf(p, { now: DEC }));
    expect(t.setUp).toMatchObject({ own: true, onTake: true });
    expect(yearAgainstPlanOf(t)).toEqual({ take: 3300, plan: Math.round(t.planSays.perMonth), gap: 3300 - Math.round(t.planSays.perMonth), onTake: true });
    const plain = joSetUp({ own: false });
    expect(yearAgainstPlanOf(at(DEC, () => thisTaxYearOf(plain, { now: DEC })))).toBe(null);
  });

  it('every page says what you take as yours, and the plan’s figure as the plan’s: the same figure on each', () => {
    const p = joSetUp();
    const t = at(DEC, () => thisTaxYearOf(p, { now: DEC }));
    const plan = Math.round(t.planSays.perMonth), gap = 3300 - plan;
    const gapWords = pounds(gap) + ' a month more than your plan sets out (' + pounds(plan) + ' a month before tax)';

    // the Tax Years tab and the plan document's strip: the year as set up
    const year = text(yearPlanHtml(t));
    expect(year).toContain('In 2026/27 you set this year up to take £3,300 a month before tax from your pension (£2,850 after tax). Your plan sets out ' + pounds(plan) + ' a month before tax: you take ' + pounds(gap) + ' a month more.');
    expect(year).not.toMatch(/your plan takes/);

    // the plan document's strip: the months recorded, against what the year was set up to take
    const w = at(DEC, () => whereAmIFor(p, { now: DEC }));
    const strip = text(whereAmIHtml(w));
    expect(strip).toContain('as you set this year up to take. That is ' + gapWords + '.');
    expect(strip).not.toMatch(/as your plan said/);

    // the Review: In short, the take section, where you are
    const rv = reviewOf(p);
    const short = inShortOf(rv).find((x) => x.id === 'pays').text;
    expect(short).toBe('This year you take £2,850 a month after tax, as you last recorded it. Your plan sets out ' + pounds(rv.pays.own.planAfter) + ' a month after tax (' + pounds(plan) + ' before tax).');
    expect(section(rv, 'take')).toContain(short);
    expect(section(rv, 'take')).toContain('was set up on what you take, at £3,300 a month before tax');
    expect(section(rv, 'where')).toContain('as you set this year up to take. That is ' + gapWords);
    expect(section(rv, 'where') + section(rv, 'take') + section(rv, 'short')).not.toMatch(/the plan pays £2,850|the same as the months set out/);
    // the Review's money for "the plan's income" is the plan's own figure this tax year, not what is taken
    expect(monthsAt(rv.pays, 1).before).toBe(plan);

    // This period: what the plan sets out, what you set this year up to take, what the record took
    const tp = { base: rv, took: tookOf(historyAscending(p), p), setUp: setUpTakeOf(p, '26/27'), points: [{ f: 1, chance: 1 }], lasts: { chance: 1, futures: 1000 } };
    const rows = periodRowsOf(tp);
    expect(rows.map((r) => r.id).slice(0, 2)).toEqual(['plan', 'setUp']);
    expect(rows.some((r) => r.id === 'took')).toBe(false);   // the record took what the year was set up to take: said on that row
    const planRow = periodRowWords(rows[0], tp), setUpRow = periodRowWords(rows[1], tp);
    expect(planRow.before).toBe(pounds(plan));
    expect(planRow.what).toBe('The income your plan sets out this tax year.');
    expect(setUpRow.title).toBe('What you set this year up to take');
    expect(setUpRow.before).toBe('£3,300');
    expect(setUpRow.what).toContain('of what your plan sets out (£3,300 of ' + pounds(plan) + ' a month before tax). Your record for November 2026 took this amount.');

    // History, plan against actual: the draw the year was set up to take, named as yours
    const row = text(yearRowHtml(2, historyAscending(p).filter((h) => h.taxYear === '26/27'), { sippDraw: 26500, tax: 2000, isaBalance: 0 }, p.decisionTool.taxYears['26/27'], 0, pounds));
    expect(row).toContain('you set this year up to take £3,300/mo');
  });

  it('a year set up on the plan’s own figure reads as it did: the plan pays, as your plan said', () => {
    const p = joSetUp({ own: false });
    const w = at(DEC, () => whereAmIFor(p, { now: DEC }));
    expect(w.incomeThisYear.own).toBeUndefined();
    expect(text(whereAmIHtml(w))).toContain('as your plan said.');
    const rv = reviewOf(p);
    expect(inShortOf(rv).find((x) => x.id === 'pays').text).toMatch(/^This year the plan pays £[\d,]+ a month after tax, as you last recorded it\.$/);
    expect(section(rv, 'where')).toContain('the same as the months set out');
    expect(text(yearPlanHtml(at(DEC, () => thisTaxYearOf(p, { now: DEC }))))).toMatch(/^In 2026\/27 your plan takes £[\d,]+ a month before tax from your pension \(£[\d,]+ after tax\)\./);
    expect(setUpTakeOf(p, '26/27')).toBe(null);
    const row = text(yearRowHtml(2, historyAscending(p).filter((h) => h.taxYear === '26/27'), { sippDraw: 26500, tax: 2000, isaBalance: 0 }, p.decisionTool.taxYears['26/27'], 0, pounds));
    expect(row).not.toContain('set this year up');
  });
});

describe('2. the plan’s month: before tax and after tax, each said as what it is', () => {
  /** Jo with 2026/27 set up part-way, from September: £1,500 a month from the pension and £600 of other income, £1,950 after tax. */
  function joPartYear() {
    const p = joPlan();
    const cfg = p.decisionTool.taxYears['26/27'];
    const em = { sipp: { gross: 1500, tax: 100, net: 1400 }, other: { gross: 600, tax: 50, net: 550 }, statePension: { gross: 0, tax: 0, net: 0 }, isa: { gross: 0, tax: 0, net: 0 }, totalGross: 2100, totalTax: 150, totalNet: 1950 };
    return { ...p, decisionTool: { ...p.decisionTool, history: [], taxYears: { '26/27': { ...cfg, startMonth: 9, remainingMonths: 7, other: 7200, expectedMonthly: em } } } };
  }

  it('one reader gives the month from the pension before tax, all income before tax and all income after tax', () => {
    const p = joPartYear();
    const t = at(DEC, () => thisTaxYearOf(p, { now: DEC }));
    expect(yearMonthOf(t)).toEqual({ pension: 1500, all: 2100, after: 1950, other: 600 });
    const s = sentenceText(thisYearSentences(t)[0]);
    expect(s).toBe('In 2026/27 your plan takes £1,500 a month before tax from your pension; with £600 a month of other income, that is £2,100 a month before tax and £1,950 after tax, from September 2026: 7 payments, £14,700 before tax in all.');
  });

  it('the Review says the same three figures with the same labels, and its whole-year sum is labelled as one', () => {
    const p = joPartYear();
    const rv = reviewOf(p);
    const take = section(rv, 'take');
    expect(take).toContain('was set up at £1,500 a month before tax from your pension; with £600 a month of other income, £2,100 a month before tax and £1,950 after tax, 7 payments from September 2026.');
    expect(take).toMatch(/a month after tax taxed as a whole tax year, on the tax bands this tax year was set up with/);
    // never one figure under the other's label
    const all = take + ' ' + text(yearPlanHtml(at(DEC, () => thisTaxYearOf(p, { now: DEC }))));
    expect(all).not.toMatch(/£2,100 a month after tax|£1,950 a month before tax|£2,100 after tax/);
  });
});

describe('3. one income step, one figure: a year of what comes in anyway is a year of it', () => {
  it('a stretch of 8 years and a month says a steady final-salary pension at its own figure a year, not spread over 9 tax years', () => {
    // the stop in March (one month of its tax year), then eight whole years to the State Pension: £6,000 a year paid throughout
    const years = [{ Y: 2030, age: 60, phase: 'plan', months: 1, fromPots: 1000, outside: 0, short: 0, closed: false, statePension: 0, finalSalary: 500, other: 0 }];
    for (let k = 1; k <= 8; k++) years.push({ Y: 2030 + k, age: 60 + k, phase: 'plan', months: 12, fromPots: 12000, outside: 0, short: 0, closed: false, statePension: 0, finalSalary: 6000, other: 0 });
    years.push({ Y: 2039, age: 69, phase: 'plan', months: 12, fromPots: 4000, outside: 0, short: 0, closed: false, statePension: 9000, finalSalary: 6000, other: 0 });
    const [A] = stretchesOf(years, [2039]);
    expect(A).toMatchObject({ months: 97, years: 9, needYear: 12000, comesAnyway: 48500, comesYear: 6000 });
    expect(stretchWords(A, 0, {})).toBe('A. From 60 to 69, 8 years and one month: your pots pay £12,000 a year (£97,000 in all), on top of £6,000 a year that comes in anyway.');
  });
});

/**
 * Pat (made up): 63 on 20 March 2026 (so a birthday late in March), a final-salary pension of £5,400 a year, the plan's income
 * £27,800 a year from its first tax year; `o` sets when work stops and when the final-salary pension starts.
 */
function patPlan(o) {
  const p = joDraft();
  const s = p.stressTool.settings;
  const steps = [{ fromAge: o.shapeAgeNow, amount: 27800 }];
  Object.assign(s, { currentAge: 63, currentAgeAsOf: '2026-03-20', spStartDate: null, dbAmount: 5400, incomeSteps: steps, baseSalary: 27800, duration: 30 }, o);
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: o.shapeAgeNow, duration: 30, baseSalary: 27800 });
  return p;
}
const lineOf = (p, now) => { const plan = asRead(p, now); return lifeTimelineOf(plan, { now, settings: effectiveStressSettings(plan, { now }) }); };
const markOf = (T, kind) => T.marks.find((m) => m.kind === kind);
const STOPPED = { shapeAgeNow: 64, firstTaxYear: 2026, retired: true, stoppedWork: '2027-03', dbStartYear: 0, dbStartAge: 64 };

describe('5. ages: one rule', () => {
  it('a stop in the month of a birthday is said at the age reached in that month, as the plan’s settings say it', () => {
    const T = lineOf(patPlan(STOPPED), new Date(2027, 8, 20, 12));
    // work stopped in March 2027, the month Pat turned 64; the plan starts its income at 64 (its settings, its plan document)
    expect(markOf(T, 'stop').words).toBe('You stopped work at 64, in March 2027.');
    expect(T.stopAge).toBe(64);
  });

  it('"from the start of this tax year" is said with the age on that day, not the age the year is labelled with', () => {
    // 10 April 2027: the tax year 2027/28 counted whole; Pat is 64 on 6 April 2027 and reaches 65 in March 2028
    const T = lineOf(patPlan(STOPPED), new Date(2027, 3, 10, 12));
    expect(T.stretches[0].from).toEqual({ kind: 'yearStart', age: 64 });
    // (F1c) Pat's State Pension has no date saved: it is counted from 20 March 2030, the day the plan's count of Pat's age
    // reaches 67, so the stretch before it runs to that month (it was 2 years when the whole tax year 2029/30 was counted)
    expect(stretchWords(T.stretches[0], 0, T)).toMatch(/^A\. From the start of this tax year \(64\) to your State Pension starting \(67\), 2 years and 11 months:/);
  });
});

describe('6. the final-salary pension’s line', () => {
  const SEPT = new Date(2027, 8, 20, 12);
  it('once its year has begun: paid since its age and tax year, never "starts"', () => {
    const w = markOf(lineOf(patPlan(STOPPED), SEPT), 'finalSalary').words;
    expect(w).toBe('Your final-salary pension has been paid since 64 (2026/27): £5,400 a year before tax, as entered.');
  });
  it('before it starts: "starts at" its age, or "starts when you stop work, at" when that is the stop', () => {
    const later = { shapeAgeNow: 64, firstTaxYear: 2026, retired: true, stoppedWork: '2027-03', dbStartYear: 3, dbStartAge: 67 };
    expect(markOf(lineOf(patPlan(later), SEPT), 'finalSalary').words).toBe('Your final-salary pension starts at 67: £5,400 a year before tax, as entered.');
    const saving = { shapeAgeNow: 66, firstTaxYear: 2029, retired: false, retireAge: 66, stoppedWork: null, dbStartYear: 0, dbStartAge: 66 };
    const T = lineOf(patPlan(saving), SEPT);
    expect(markOf(T, 'stop').words).toBe('You stop work at 66, in March 2029.');
    expect(markOf(T, 'finalSalary').words).toBe('Your final-salary pension starts when you stop work, at 66: £5,400 a year before tax, as entered.');
  });
});

describe('7. From here opens with the answer', () => {
  const MC = 120, STRIDE = 24;
  const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
  const build = (s) => { const p = enginePlanOf({ settings: s, now: DEC.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
  const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId, held ? { ...p, held } : p) }); };

  /** From here installed on one made-up page and opened as the sub-tab opens it (the boxes filled, no button pressed). */
  async function opened(plan) {
    const { JSDOM } = await import('jsdom');
    const dom = new JSDOM('<p id="fhStartNote"></p><select id="fhStrategy"></select><input id="fhPot"><input id="fhIsa"><input id="fhYears"><input id="fhAmount">'
      + '<select id="fhIncomeMode"><option value="flat">flat</option><option value="steps">steps</option></select><div id="fhAmountWrap"></div><div id="fromHereResults"></div><div id="fromHereLadder"></div>');
    const win = dom.window, doc = win.document;
    let runs = 0;
    installFromHere(win, doc, {
      flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], contextFor, todayOf: () => DEC, dayKeyOf, lastsInputOf,
      strategyPlanFor: build, tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, stressTestStrategy, names: STRATEGY_NAMES,
      runInWorker: async (type, payload) => { runs++; return run(payload.settings, payload.held || null); },
      refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
    });
    await win.resetFromHereUI();
    const q = (sel) => { const x = doc.querySelector(sel); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
    return { text: text(doc.getElementById('fromHereResults').innerHTML), source: q('[data-fh-source]'), runs, win, doc, q };
  }

  it('a plan drawing opens on the count the plan’s own test gives, with where its figures come from', async () => {
    const plan = joPlan();
    const T = testTodayOf(plan, contextFor(plan, { now: DEC }), { planOf: build });
    expect(T.drawing).toBe(true);
    const one = run(T.settings, runWithHeld(T).held || null);
    const lasts = fromHereOf(one.r, one.p);
    const F = await opened(plan);
    expect(F.runs).toBeGreaterThan(0);
    expect(F.text).toContain('Of ' + MC + ' futures, ');
    // the same count the Review, the Stress tester and the plan document read (one test, one answer)
    expect(F.text).toContain('Of ' + lasts.futures + ' futures, ' + (lasts.short ? (lasts.full ? lasts.full + ' pay in full' : 'none pays in full') : 'every one pays in full'));
    expect(F.source).toBe(T.words);
  });

  it('boxes changed from the plan’s are a what-if: no sentence says they are the plan’s figures', async () => {
    const F = await opened(joPlan());
    F.doc.getElementById('fhPot').value = String(Math.round(+F.doc.getElementById('fhPot').value / 2));
    await F.win.runFromHereUI();
    expect(F.q('[data-fh-source]')).toBe('');
  });
});

describe('8. the State Pension with no date saved: no made-up day', () => {
  /** Jo with the full State Pension and no date for it anywhere: the runs start it on a day the plan works out (F1c). */
  function noDate({ age = true } = {}) {
    const jo = joPlan();
    const ss = { ...jo.stressTool.settings, spWeeklyAmount: RULES.fullStatePensionWeekly, spStartDate: null };
    if (!age) { delete ss.currentAge; delete ss.currentAgeAsOf; }
    const ds = { ...jo.decisionTool.settings }; delete ds.spStartDate; delete ds.spWeeklyAmount;
    const bt = jo.budgetTool && !age ? { ...jo.budgetTool, settings: { ...jo.budgetTool.settings, currentAge: null, currentAgeAsOf: null, agesSetByUser: false } } : jo.budgetTool;
    return { ...jo, budgetTool: bt, stressTool: { ...jo.stressTool, settings: ss }, decisionTool: { ...jo.decisionTool, settings: ds }, planDocument: { ...jo.planDocument, assumptions: { ...jo.planDocument.assumptions, spStartDate: null, spWeeklyAmount: RULES.fullStatePensionWeekly } } };
  }
  const key = (Y) => String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');

  // (F1c) with an age recorded, the day is the one the plan's count of Jo's age reaches her State Pension age (67, the State
  // Pension age for her age as the law stands): her age as the plan holds it, on the day it was recorded, that many years on
  const dayOfJo = (p) => { const ss = effectiveStressSettings(p, { now: DEC }); return addYears(String(ss.currentAgeAsOf).slice(0, 10), 67 - Math.floor(ss.currentAge)); };
  it('the years before it say the day and why, never 6 April', () => {
    const p = noDate();
    const sp = statePensionOf(p, { now: DEC });
    expect(sp.startDate).toBe(null);
    const day = dayOfJo(p), words = spDayWords(day);
    expect([sp.day, sp.dayFrom, sp.startAge, sp.ageFrom]).toEqual([day, 'age', 67, 'law']);
    expect(day.slice(5)).not.toBe('04-06');
    const Y = sp.taxYear;
    const info = planStatePensionInfo(p, {}, key(Y - 2), { now: DEC });
    const line = statePensionLine(info, (Y - 2) + '-05', RULES.fullStatePensionWeekly * 52, key(Y - 2));
    expect(line).toBe('State Pension: £12,548 a year from ' + words + '. None is paid in ' + (Y - 2) + '/' + String((Y - 1) % 100).padStart(2, '0') + '. It is counted from ' + words + ', the day your plan’s count of your age reaches 67. You can add the date on your forecast to count it from that day.');
    expect(line).not.toMatch(/6 April/);
  });

  it('its first year is counted from that day, and says so', () => {
    const p = noDate();
    const sp = statePensionOf(p, { now: DEC });
    const Y = sp.taxYear;
    const info = planStatePensionInfo(p, {}, key(Y), { now: DEC });
    expect(info.noDate).toBeUndefined();
    expect(info.ageDay).toEqual({ age: 67 });
    expect(statePensionFact(info, Y + '-05').id).not.toBe('wholeYear');
    const line = statePensionLine(info, (Y + 1) + '-03', 0, key(Y));
    const words = spDayWords(dayOfJo(p));
    expect(line).toMatch(new RegExp('^State Pension: £[\\d,]+ a month \\(£[\\d,]+ this tax year\\)\\. It is counted from ' + words + ', the day your plan’s count of your age reaches 67\\. You can add the date on your forecast to count it from that day\\.$'));
    // the year's amount is from the day, not the whole tax year
    expect(info.amount).toBeLessThan(RULES.fullStatePensionWeekly * 52 * 0.6);
  });

  it('with no age recorded either, the tax year and the plan’s age for it, and that the whole year is counted (never a made-up day)', () => {
    const p = noDate({ age: false });
    const sp = statePensionOf(p, { now: DEC });
    expect(sp.startDate).toBe(null);
    expect(sp.day).toBe(null);
    const Y = sp.taxYear;
    const info = planStatePensionInfo(p, {}, key(Y), { now: DEC });
    expect(info.noDate).toEqual({ Y, age: sp.startAge });
    expect(statePensionFact(info, Y + '-05').id).toBe('wholeYear');
    const line = statePensionLine(info, Y + '-05', 0, key(Y));
    expect(line).toMatch(/^State Pension: £[\d,]+ this tax year \(the tax year \d{4}\/\d\d, the year you reach \d+\)\. With no date saved for it, the whole tax year is counted\. You can add the date from your forecast under Settings to count it from that day\.$/);
  });

  it('a saved date reads as before', () => {
    const info = planStatePensionInfo(joPlan(), {}, '30/31', { now: DEC });
    expect(info.noDate).toBeUndefined();
    expect(info.ageDay).toBeUndefined();
    expect(statePensionLine(info, '2030-04', 0, '30/31')).toMatch(/^State Pension: starts \d+ \w+ 2030, /);
  });
});

describe('9. smaller sentences put right', () => {
  const span = (from, months, taken = 2400, moved = -1000) => ({ from, to: null, keys: ['pension'], gaps: [], months, prices: null, move: { from: 500000, to: 500000 + moved, moved, taken, investments: moved + taken, paidIn: 0 } });
  it('what was taken is said over the months it counts, named; both figures in one month take nothing between them', () => {
    expect(spanWords(span('2060-02', 1), 'Since the plan was locked on 20 February 2060')[1]).toMatch(/^£2,400 was taken out before tax in February 2060; the investments added £1,400, after charges/);
    expect(spanWords(span('2060-02', 2), 'X')[1]).toMatch(/^£2,400 was taken out before tax in the 2 months from February to March 2060;/);
    expect(spanWords(span('2059-12', 2), 'X')[1]).toMatch(/^£2,400 was taken out before tax in the 2 months from December 2059 to January 2060;/);
    const none = spanWords(span('2060-03', 0, 0), 'X')[1];
    expect(none).toMatch(/^Both figures are from March 2060, so no month's taking falls between them; the investments took away £1,000/);
    expect(none).not.toMatch(/over 0 months|£0 was taken/);
  });
  it('a year of years agrees with its noun', () => {
    expect(yearsWords(1)).toBe('1 year');
    expect(yearsWords(1.04)).toBe('1 year');
    expect(yearsWords(2.5)).toBe('2.5 years');
    expect(yearsWords(0)).toBe('0 years');
  });
  it('what you take is "the same in pounds each year", a phrase that reads in its sentence', () => {
    const html = takeFormHtml({ take: { mode: 'kept', kept: { monthly: 2000, rises: 'none', untilTaxYear: 2040 } } });
    expect(text(html)).toContain('You take £2,000 a month before tax from your pension, the same in pounds each year, until the end of tax year 2040/41.');
    const up = takeFormHtml({ take: { mode: 'kept', kept: { monthly: 2000, rises: 'prices', untilTaxYear: 2040 } } });
    expect(text(up)).toContain('You take £2,000 a month before tax from your pension, rising with prices each year, until the end of tax year 2040/41.');
  });
  it('the stop’s next step names the planner’s own place', () => {
    const words = [PLAN.next['P.confirmStop'], HOME_COPY, REVIEW_COPY].join(' ');
    expect(words).not.toMatch(/About you and when/);
    expect(PLAN.next['P.confirmStop']).toBe('Your plan says you stop work in {stop}. Next: if you have, say so in Settings ("I have stopped work").');
  });
});
