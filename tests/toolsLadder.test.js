/**
 * "Price a gilt ladder" (7.23.0): what a set income for set tax years costs today, through the planner's own schedule view
 * (ladderScheduleView.exampleScheduleHtml, LadderYield.scheduleCost), and the plan with it bought (boughtRun.js). Fictional
 * plans only (the committed test corpus, brought up to date in memory); every amount is made up.
 *
 *  - the cost here is the schedule view's for the same years, amount and yield, and the runner's;
 *  - a longer ladder costs more; a lower yield costs more; the first year offered is next tax year;
 *  - a year after the last gilt in issue is said, not priced, and the plan is tested with the priced years;
 *  - the yield box starts at the plan's own (the ladder that rises with prices) or the fixed one, with where it came from;
 *  - the page on an open plan, a locked ladder plan and in the dialog; the stored plan byte for byte.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { ladderRowsOf, ladderCostOf, ladderCheck, taxYearsOffered } from '../src/answers/plan/bought.js';
import { boughtBasis, runBought } from '../src/answers/plan/boughtRun.js';
import { exampleScheduleHtml } from '../src/ui/ladderScheduleView.js';
import { ladderPricedHtml } from '../src/ui/ladderToolView.js';
import { scheduleCost, LADDER_YIELD_ASSUMPTION, GILTS_IN_ISSUE_URL } from '../src/services/LadderYield.js';
import { installTools, TOOLS_DIALOG_ID } from '../src/ui/toolsUi.js';
import { corpus, entryOf } from './v7/plan/_plans.js';

const DAY = '2026-12-14';
const raw = corpus();
const planOf = (k) => entryOf(raw[k], DAY).plan;
const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
const totalOf = (html) => /Total today<\/strong><\/td><td><strong>(£[\d,]+)</.exec(html)[1];

describe('the cost', () => {
  const rows = ladderRowsOf({ amount: 10000, fromTaxYear: 2027, toTaxYear: 2036, todayIso: DAY });
  it('is the schedule view’s and scheduleCost’s for the same years, amount and yield, and the runner’s', () => {
    const y = LADDER_YIELD_ASSUMPTION.real;
    const c = ladderCostOf(rows, y);
    expect(c.cost).toBe(scheduleCost(rows, y));
    expect(totalOf(exampleScheduleHtml(rows, { y }))).toBe(gbp(c.cost));
    const page = ladderPricedHtml({ rows, y, rises: 'cpi', amount: 10000 });
    expect(totalOf(page)).toBe(gbp(c.cost));
    expect(page).toContain('costs about ' + gbp(c.cost) + ' today at 2.00% a year above prices');
    const res = runBought(planOf('02-pnv-draft'), { today: DAY, trial: { kind: 'ladder', amount: 10000, rises: 'cpi', fromTaxYear: 2027, toTaxYear: 2036 } });
    expect(res.took.cost).toBe(Math.round(c.cost));
    // the first year's money is needed on 1 April 2027: 108 days away, so £10,000 ÷ 1.02^(108/365.25)
    expect(rows[0].yearsAway).toBeCloseTo(108 / 365.25, 2);
  });
  it('a longer ladder costs more, a lower yield more, a fixed ladder is priced at the yield in pounds', () => {
    const longer = ladderRowsOf({ amount: 10000, fromTaxYear: 2027, toTaxYear: 2041, todayIso: DAY });
    expect(ladderCostOf(longer, 0.02).cost).toBeGreaterThan(ladderCostOf(rows, 0.02).cost);
    const c = ladderCostOf(rows, 0.02);
    expect(c.lower.cost).toBeGreaterThan(c.cost);
    expect(c.higher.cost).toBeLessThan(c.cost);
    expect(ladderPricedHtml({ rows, y: LADDER_YIELD_ASSUMPTION.cash, rises: 'level', amount: 10000 })).toContain('a year in pounds for 10 tax years, 2027/28 to 2036/37, costs about ' + gbp(scheduleCost(rows, 0.045)) + ' today at 4.50% a year;');
  });
  it('the first year offered is next tax year; a year after the last gilt in issue is said, not priced', () => {
    expect(taxYearsOffered(DAY)[0]).toBe(2027);
    expect(taxYearsOffered('2027-04-06')[0]).toBe(2028);
    expect(ladderCheck({ amount: '5000', fromTaxYear: 2026, toTaxYear: 2030 }, { todayIso: DAY }).errors).toEqual({ fromTaxYear: 'required' });
    expect(ladderCheck({ amount: '5000', fromTaxYear: 2030, toTaxYear: 2028 }, { todayIso: DAY }).errors).toEqual({ toTaxYear: 'beforeFirst' });
    const last = LADDER_YIELD_ASSUMPTION.lastLinkerYear;
    const r = ladderRowsOf({ amount: 5000, fromTaxYear: last - 1, toTaxYear: last + 3, todayIso: DAY });
    expect(r.map((x) => x.priced)).toEqual([true, true, false, false, false]);
    const page = ladderPricedHtml({ rows: r, y: 0.02, rises: 'cpi', amount: 5000 });
    expect(totalOf(page)).toBe(gbp(scheduleCost(r.slice(0, 2), 0.02)));
    expect(page).toContain((last + 1) + '/' + String(last + 2).slice(2) + ' to ' + (last + 3) + '/' + String(last + 4).slice(2) + ' come after ' + last);
    expect(page).toContain(GILTS_IN_ISSUE_URL);
    expect(page).not.toMatch(/\b[A-Z]{2}\d{9,}\b|\bTR\d{2}\b/);   // no gilt named
    const res = runBought(planOf('02-pnv-draft'), { today: DAY, trial: { kind: 'ladder', amount: 5000, rises: 'cpi', fromTaxYear: last - 1, toTaxYear: last + 3 } });
    expect(res.lastPriced).toBe(last);
    expect(runBought(planOf('02-pnv-draft'), { today: DAY, trial: { kind: 'ladder', amount: 5000, rises: 'cpi', fromTaxYear: last + 1, toTaxYear: last + 2 } })).toMatchObject({ ok: false, why: 'nothingPriced' });
  });
});

describe('the income that arrives whatever markets do', () => {
  it('a plan with a taxable account and lump sums: a ladder adds its income in its years (the account and the lumps left out)', () => {
    // £10,000 a year more, taxed at the basic rate on top of income already above the allowance: £8,000 after tax
    const r = runBought(planOf('12-lumpy-db-gia'), { today: DAY, trial: { kind: 'ladder', amount: 10000, rises: 'cpi', fromTaxYear: 2027, toTaxYear: 2036 } });
    const before = new Map(r.floorAsIs.map((x) => [x.k, x.net]));
    const at = (k) => r.figures.floor.find((x) => x.k === k).net - before.get(k);
    expect([at(0), at(1), at(10), at(11)]).toEqual([0, 8000, 8000, 0]);
  }, 60000);
});

const worker = (calls) => async (type, payload) => {
  calls.push(type + (payload.basis ? ':basis' : payload.trial ? ':trial' : ':asIs'));
  return JSON.parse(JSON.stringify(payload.basis ? boughtBasis(payload.plan, { today: payload.today }) : runBought(payload.plan, { today: payload.today, trial: payload.trial || null })));
};

describe('the page', () => {
  let win, doc;
  beforeEach(() => {
    const dom = new JSDOM('<!doctype html><body><div id="toolsPage"></div></body>', { url: 'https://example.test/' });
    win = dom.window; doc = win.document;
  });
  const form = (root) => root.querySelector('[data-ladder-form]');

  it('an open plan: priced at its yield, then the two sides; the stored plan byte for byte', async () => {
    const plan = planOf('02-pnv-draft');
    const before = JSON.stringify(plan);
    const calls = [];
    installTools(win, doc, { runInWorker: worker(calls), readPlan: async () => ({ plan, plans: [plan], today: DAY }), today: () => DAY });
    await win.loadToolsUI();
    const root = doc.querySelector('#toolsPage [data-tools-root]');
    expect(form(root).querySelector('[name="yieldPct"]').value).toBe('2');
    expect(form(root).querySelector('[name="fromTaxYear"] option').textContent).toBe('2027/28 (age 63)');
    form(root).querySelector('[name="amount"]').value = '10000';
    await win.workToolLadder(root.querySelector('[data-testid="tools-ladder-work"]'));
    const c = ladderCostOf(ladderRowsOf({ amount: 10000, fromTaxYear: 2027, toTaxYear: 2036, todayIso: DAY }), 0.02).cost;
    expect(root.querySelector('[data-testid="tools-ladder-cost"]').textContent).toContain(gbp(c));
    expect(root.querySelector('[data-tools-plan="ladder"] [data-testid="tools-sides"]')).not.toBeNull();
    expect(root.querySelector('[data-tools-plan="ladder"]').textContent).toContain(gbp(c));
    expect(calls).toEqual(['bought:basis', 'bought:asIs', 'bought:trial']);
    // fixed in pounds: the box follows, at the yield in pounds
    const sel = form(root).querySelector('[name="rises"]');
    sel.value = 'level'; win.toolsLadderRises(sel);
    expect(form(root).querySelector('[name="yieldPct"]').value).toBe('4.5');
    expect(root.querySelector('[data-ladder-hint]').textContent).toMatch(/In pounds: the same sum every year/);
    expect(JSON.stringify(plan)).toBe(before);
  }, 60000);

  it('a locked ladder plan: priced at its own yield, and one sentence why the plan is not tested', async () => {
    const plan = planOf('03-gilt-ladder-locked');
    const before = JSON.stringify(plan);
    const calls = [];
    installTools(win, doc, { runInWorker: worker(calls), readPlan: async () => ({ plan, plans: [plan], today: DAY }), today: () => DAY });
    await win.loadToolsUI();
    const root = doc.querySelector('#toolsPage [data-tools-root]');
    const basis = boughtBasis(plan, { today: DAY });
    expect(form(root).querySelector('[name="yieldPct"]').value).toBe(String(Math.round(basis.yields.real * 10000) / 100));
    form(root).querySelector('[name="amount"]').value = '12000';
    await win.workToolLadder(root.querySelector('[data-testid="tools-ladder-work"]'));
    const c = ladderCostOf(ladderRowsOf({ amount: 12000, fromTaxYear: 2027, toTaxYear: 2036, todayIso: DAY }), basis.yields.real).cost;
    expect(root.querySelector('[data-testid="tools-ladder-cost"]').textContent).toContain(gbp(c));   // the plan's own yield, to the digit
    expect(root.querySelector('[data-tools-plan="ladder"]').textContent).toMatch(/already buys a ladder or a floor/);
    expect(calls).toEqual(['bought:basis']);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('the dialog: priced at the dated assumption, said with its date and source; nothing run', async () => {
    const calls = [];
    installTools(win, doc, { runInWorker: worker(calls), readPlan: async () => null, today: () => DAY });
    win.openToolsDialog();
    const root = doc.querySelector('#' + TOOLS_DIALOG_ID + ' [data-tools-root]');
    expect(root.querySelector('[data-ladder-hint]').textContent).toContain('set by hand on 10 December 2026');
    form(root).querySelector('[name="amount"]').value = '8000';
    await win.workToolLadder(root.querySelector('[data-testid="tools-ladder-work"]'));
    expect(root.querySelector('[data-testid="tools-ladder-priced"]')).not.toBeNull();
    expect(calls).toEqual([]);
  });
});
