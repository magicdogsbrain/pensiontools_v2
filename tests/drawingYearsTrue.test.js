/**
 * What a person living on their plan reads is true (F1). Every person and figure here is made up.
 *
 * Jo (tests/helpers/joHeld.js): 63, the gilt ladder with rotation, locked on 30 September 2026, drawing.
 *
 *   1. What you take is never called what the plan pays: a tax year set up on the person's own figure ("Set this year up on
 *      what I take") is said as what they take, with what the plan sets out beside it, on the plan document's strip, the
 *      Review, This period and History alike; a year set up on the plan's figure reads as before.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, at } from './helpers/joHeld.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { thisTaxYearOf, thisYearSentences, yearAgainstPlanOf } from '../src/reading/thisYear.js';
import { whereAmIFor, effectiveStressSettings, historyAscending } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { reviewBaseOf, inShortOf, monthsAt } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { tookOf, setUpTakeOf, periodRowsOf } from '../src/services/ThisPeriod.js';
import { periodRowWords } from '../src/ui/thisPeriodView.js';
import { sentenceText } from '../src/services/YearPlan.js';
import { buildTaxYearConfig } from '../src/services/TaxYearSetUp.js';
import { yearRowHtml } from '../src/ui/planStartUi.js';
import { yearPlanHtml } from '../src/ui/thisYearHtml.js';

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
    expect(year).toContain('In 2026/27 you set this year up to take £3,300 a month before tax. Your plan sets out ' + pounds(plan) + ' a month before tax: you take ' + pounds(gap) + ' a month more.');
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
    expect(text(yearPlanHtml(at(DEC, () => thisTaxYearOf(p, { now: DEC }))))).toMatch(/^In 2026\/27 your plan takes £[\d,]+ a month before tax\./);
    expect(setUpTakeOf(p, '26/27')).toBe(null);
    const row = text(yearRowHtml(2, historyAscending(p).filter((h) => h.taxYear === '26/27'), { sippDraw: 26500, tax: 2000, isaBalance: 0 }, p.decisionTool.taxYears['26/27'], 0, pounds));
    expect(row).not.toContain('set this year up');
  });
});
