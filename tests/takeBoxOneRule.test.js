/**
 * The box for what you take, the same on every way: one rule in one place (src/ui/takeBox.js takeBoxOf), the box filled from the
 * one reader's answer (src/reading/takeFromPension.js takeOfYear), one call on the page for every way.
 *
 * Why the box is left empty on a way that does not fix the month (every way but a gilt ladder and the scheduled floor): a box
 * filled with the tax year's set-up and left as it is hands no sum to the month (drawOfBox null), so the month is worked out by
 * services/legacyDecision.js, and there the month is not read from the set-up in three places: with money in the ISA or a
 * taxable account in a tax-efficient year it is the way's own plan for the year (lines 328-355: DrawdownStrategy.planDrawdown on
 * the year's target and the balance, the set-up's expectedMonthly.sipp.gross not read); in a long fall it is cut (lines 384-388
 * and 465-468, protectionMultForStreak); after one it is topped up within the band (lines 419-428, 476-504, planTaxBoost).
 *
 * The check below shows the first on a state MADE BY HAND: Jo's 2026/27 set-up changed to £1,500 a month with the year's target
 * left as it was, which no form makes. On the state the app's own code makes for Jo (the wizard's set-up, October recorded)
 * the month worked out equals the set-up, £2,389, on all nine ways, with the ISA at £9,000, £500 or nothing and after a deep
 * fall in what is held (the last test of this block): we have not shown the difference on a state a form makes. The rule
 * rests on the lines named above.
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

const ALL_WAYS = ['pots-and-valves', 'buckets-in-order', 'ladder-and-ratchet', 'bridge-and-engine', 'floor-and-flex', 'floor-the-schedule', 'floor-to-age', 'full-il-gilt', 'gilt-rotation'];
const monthAt = (plan, pots) => at(JO_TAKE_NOW, () => decideMonth(monthInputsOf(plan, { now: JO_TAKE_NOW }), '2026-12', { diversifier: 0, gia: 0, ...pots }, { byKind: true }));

describe('the check: where legacyDecision.js does not read the set-up', () => {
  it('A STATE MADE BY HAND (no form makes it): Jo’s set-up changed to £1,500 a month, the target left: the month takes £2,389', () => at(JO_TAKE_NOW, () => {
    const plan = setUpOwn('pots-and-valves');
    const t = takeOfYear({ plan, today: JO_TAKE_TODAY });
    expect([t.from, Math.round(t.monthly)]).toEqual(['setUp', 1500]);
    expect(Math.round(monthOf(plan).sippDraw)).toBe(2389);
  }));

  it('the state the app’s own code makes (the wizard’s set-up, October recorded): the month equals the set-up on all nine ways', () => {
    for (const way of ALL_WAYS) {
      const plan = joTakePlan({ kept: false, way });
      for (const pots of [{ equity: 120000, bond: 380000, cash: 46000, isa: 9000 }, { equity: 120000, bond: 380000, cash: 46000, isa: 500 }, { equity: 120000, bond: 380000, cash: 46000, isa: 0 }, { equity: 20000, bond: 150000, cash: 10000, isa: 9000 }]) {
        expect([way, pots.equity, pots.isa, Math.round(monthAt(plan, pots).sippDraw)]).toEqual([way, pots.equity, pots.isa, 2389]);
      }
    }
  });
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
    // left empty: the month is worked out by the way; a sum typed is the month's draw, this period's record only (the way's
    // test does not count a sum kept: tests/takeBoxCounts.test.js)
    expect(drawOfBox(box, '')).toBeNull();
    expect(drawOfBox(box, '1500')).toBe(1500);
    expect(takeChoiceOf(box, '1500')).toEqual({ once: 'This period only: the record says £1,500. The tests on Pots & Valves count your plan’s income, so a sum is not kept from here on.' });
  }));

  it('a way that fixes no month and whose year has a figure from the plan: left empty, the plan’s figure said, the way named', () => {
    const box = takeBoxOf({ taxYear: 2026, monthly: 1750, from: 'plan', take: null, plan: 'Your plan sets out £1,750 a month from your pension', way: 'bridge-and-engine', wayName: 'Gilts to State Pension, then shares', fixed: false });
    expect(box).toEqual({ value: null, from: 'plan', thisTaxYear: 2026, lastTaxYear: null, kept: null, wayName: 'Gilts to State Pension, then shares', counts: false, tries: false,
      hint: 'Your plan sets out £1,750 a month from your pension. Gilts to State Pension, then shares works out this period’s sum by its own rule, so the box is left for a sum you say you take.' });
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
