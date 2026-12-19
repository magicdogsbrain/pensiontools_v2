/**
 * The box for what you take, the same on every way: one rule in one place (src/ui/takeBox.js takeBoxOf), the box filled from the
 * one reader's answer (src/reading/takeFromPension.js takeOfYear), one call on the page for every way.
 *
 * What we checked first: on Pots & Valves, a box filled with the tax year's set-up and left as it is hands no sum to the month
 * (drawOfBox null), so the month is worked out by services/legacyDecision.js. That does not take what the box says: with money
 * in the ISA it takes its own plan for the year (DrawdownStrategy.planDrawdown, the pension to the top of the basic-rate band),
 * never the set-up's figure; in a long fall it cuts it; after one it tops it up within the band. Made-up Jo (tests/helpers/
 * joTake.js) on Pots & Valves, her 2026/27 set up on £1,500 a month of her own, no month recorded in it yet: the month worked out
 * takes £2,389. So on such a way the box is never filled with the set-up's or the plan's figure: it is left for a sum the person
 * says, with that figure said beside it and that the way works out this period's sum. What the person said and kept fills it on
 * every way (the month takes it: the sum is handed in as the draw).
 *
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { joTakePlan, JO_TAKE_NOW, JO_TAKE_TODAY, at } from './helpers/joTake.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { takeOfYear, takeLeadWords } from '../src/reading/takeFromPension.js';
import { wayOfPlan } from '../src/reading/planMonth.js';
import { takeBoxOf, drawOfBox, takeChoiceOf } from '../src/ui/takeBox.js';

/** Jo's plan with 2026/27 set up on £1,500 a month of her own and no month of it recorded yet. */
function setUpOwn(way) {
  const p = joTakePlan({ kept: false, way });
  const cfg = p.decisionTool.taxYears['26/27'];
  return { ...p, decisionTool: { ...p.decisionTool, history: [], taxYears: { ...p.decisionTool.taxYears, '26/27': { ...cfg, expectedMonthly: { ...cfg.expectedMonthly, sipp: { ...cfg.expectedMonthly.sipp, gross: 1500 } } } } } };
}
/** index.html takeLeadFor's answer for a plan on Jo's day (src/ui/takeBoxUi.js). */
function leadOf(plan) {
  const t = takeOfYear({ plan, today: JO_TAKE_TODAY });
  return t ? { taxYear: t.taxYear, ...takeLeadWords(t), planYear: t.planYear || null, monthly: t.monthly, from: t.from, kept: t.kept || null, lastTaxYear: 2054, ...wayOfPlan(plan) } : null;
}
const monthOf = (plan) => at(JO_TAKE_NOW, () => decideMonth(monthInputsOf(plan, { now: JO_TAKE_NOW }), '2026-12', { equity: 120000, bond: 380000, cash: 46000, isa: 9000, diversifier: 0, gia: 0 }, { byKind: true }));

describe('the check: on Pots & Valves the month worked out is not the set-up’s figure', () => {
  it('Jo, set up on £1,500 a month of her own: the month worked out takes £2,389', () => at(JO_TAKE_NOW, () => {
    const plan = setUpOwn('pots-and-valves');
    const t = takeOfYear({ plan, today: JO_TAKE_TODAY });
    expect([t.from, Math.round(t.monthly)]).toEqual(['setUp', 1500]);
    expect(Math.round(monthOf(plan).sippDraw)).toBe(2389);
  }));
});

describe('the one rule (takeBoxOf)', () => {
  it('Pots & Valves, the year set up: the box left empty, the set-up said beside it and that the way works out this period’s sum', () => at(JO_TAKE_NOW, () => {
    const lead = leadOf(setUpOwn('pots-and-valves'));
    expect(lead).toMatchObject({ from: 'setUp', way: 'pots-and-valves', wayName: 'Pots & Valves', fixed: false });
    const box = takeBoxOf(lead);
    expect(box.value).toBeNull();
    expect(box.from).toBe('setUp');
    expect(box.hint).toMatch(/^This tax year is set up to take £1,500 a month from your pension\. /);
    expect(box.hint).toMatch(/ The box is left for a sum you say you take\.$/);
    expect(box.hint).not.toMatch(/Filled in/);
    // left empty: the month is worked out by the way; a sum typed is the month's draw and offers the two choices
    expect(drawOfBox(box, '')).toBeNull();
    expect(drawOfBox(box, '1500')).toBe(1500);
    expect(takeChoiceOf(box, '1500').once).toBe('This period only: the record says £1,500; what you take stays as your plan and this tax year’s set-up say.');
  }));

  it('a way that fixes no month and whose year has a figure from the plan: left empty, the plan’s figure said, the way named', () => {
    const box = takeBoxOf({ taxYear: 2026, monthly: 1750, from: 'plan', take: null, plan: 'Your plan sets out £1,750 a month from your pension', way: 'bridge-and-engine', wayName: 'Bridge & Engine', fixed: false });
    expect(box).toEqual({ value: null, from: 'plan', thisTaxYear: 2026, lastTaxYear: null, kept: null,
      hint: 'Your plan sets out £1,750 a month from your pension. Bridge & Engine works out this period’s sum by its own rule, so the box is left for a sum you say you take.' });
  });

  it('a gilt ladder, the year set up: filled with the set-up’s figure, as before', () => at(JO_TAKE_NOW, () => {
    const lead = leadOf(joTakePlan({ kept: false, way: 'full-il-gilt' }));
    expect(lead).toMatchObject({ from: 'setUp', fixed: true });
    const box = takeBoxOf(lead);
    expect(box.value).toBe(2389);
    expect(box.hint).toMatch(/^Filled in with what this tax year is set up to take: £2,389 a month\./);
  }));

  it('what the person said and kept fills it on every way', () => at(JO_TAKE_NOW, () => {
    for (const way of ['pots-and-valves', 'full-il-gilt']) {
      const box = takeBoxOf(leadOf(joTakePlan({ kept: true, way })));
      expect([way, box.value, box.from]).toEqual([way, 1900, 'kept']);
      expect(drawOfBox(box, '1900')).toBe(1900);
    }
  }));
});

describe('the page: one call for every way, the special case gone', () => {
  const html = readFileSync('index.html', 'utf8');
  const ui = readFileSync('src/ui/takeBoxUi.js', 'utf8');
  it('index.html fills the box once, on every way, from the one reader; the ladder card reads the same answer', () => {
    expect(html).not.toMatch(/fillSharedYearBox/);
    expect((html.match(/fillTakeBox\(/g) || []).length).toBe(1);
    expect(html).toContain('const leadP = takeLeadFor(settings).catch(() => null); leadP.then((lead) => { try { fillTakeBox(lead); }');
    expect(html).toContain('const lead = await leadP;');
  });
  it('src/ui/takeBoxUi.js hands the box the way, with no rule of its own', () => {
    expect(ui).not.toMatch(/fillSharedYearBox/);
    expect(ui).toContain('...wayOfPlan(sc)');
    expect(ui).toContain("input.value = box && box.value != null ? String(box.value) : ''");
  });
});
