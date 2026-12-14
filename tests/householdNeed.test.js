/**
 * What the two of you need, and who draws what year by year (7.20.0). Made-up people only: Alex (a big pot, retired) and Sam
 * (a small pot, retired younger), the household-draw-split fixtures; Jo and Lee for the swap.
 *
 *  - finding 23: a typed need was compared with the two plans as written, so a lower spending was counted as a tax saving. Now
 *    both columns pay the same spending (each plan drawing for itself is scaled to the need), the saving is tax alone, and the
 *    sentence explaining it is made of one year's own figures.
 *  - the headline's saving is the sum of the year table's column, said over the years it saves.
 *  - the need is one figure kept once for the pair, read either way; keeping it writes `household.need` and nothing else;
 *    typing it and clearing it leaves both stored plans as they were.
 *  - finding 25 / 34: the full view's Household tab has the need box, and what it says before the check is true.
 *  - every control drawn speaks the page's handler grammar (src/ui/inlineHandlers.js).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { householdDrawSplit, noSplitWords } from '../src/services/HouseholdDraw.js';
import { targetForYear } from '../src/services/HouseholdService.js';
import { splitView, storedNeedOf, needPatches, householdOf, checkHousehold } from '../src/answers/plan/household.js';
import { HOUSEHOLD_WRITES } from '../src/answers/plan/schema.js';
import { needSectionHtml, splitSectionHtml, whatToDoHtml } from '../src/ui/householdView.js';
import { parse } from '../src/ui/inlineHandlers.js';
import { HOUSEHOLD } from '../src/v7/copy/household.js';
import { householdWhyWords } from '../src/reading/sentenceMarks.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';

const NOW = new Date('2026-10-17T10:00:00Z');
const BANDS = { pa: 12570, brl: 50270, hrl: 125140 };
const ALEX = { configured: true, retired: true, currentAge: 64, shapeAgeNow: 64, duration: 28, baseSalary: 64100, equityMin: 600000, bondMin: 250000, cashTarget: 60000, isaBalance: 0, isaDrawdownStrategy: 'hold', dbAmount: 6100, dbStartYear: 0, statePension: 11973, statePensionYear: 3, accessMethod: 'drawdown', ...BANDS, strategyId: 'pots-and-valves' };
const SAM = { configured: true, retired: true, currentAge: 59, shapeAgeNow: 59, duration: 33, baseSalary: 5000, equityMin: 125000, bondMin: 45000, cashTarget: 15000, isaBalance: 0, isaDrawdownStrategy: 'drawdown', statePension: 11973, statePensionYear: 8, accessMethod: 'drawdown', ...BANDS, strategyId: 'pots-and-valves' };
const split = (a, b, o = {}) => householdDrawSplit({ settings: a, name: 'Alex' }, { settings: b, name: 'Sam' }, { now: NOW, ...o });
const net = (w) => w.netA + w.netB;
const tax = (w) => w.taxA + w.taxB;

describe('finding 23: a typed need is compared with the same spending both ways — a lower spending is never called a tax saving', () => {
  const s = split(ALEX, SAM, { need: 50000 });
  it('in every year both draw, each plan drawing for itself and the two drawn together pay the need between them, after tax', () => {
    const both = s.rows.filter((r) => r.activeA && r.activeB && !r.fallback);
    expect(both.length).toBeGreaterThan(5);
    for (const r of both) {
      expect(Math.abs(net(r.own) - 50000)).toBeLessThan(1);
      expect(Math.abs(net(r.together) - 50000)).toBeLessThan(1);
    }
  });
  it('the saving is tax alone: each year\'s saving is the two columns\' tax, and the plans as written (which pay more) are kept beside them, never in the sum', () => {
    for (const r of s.rows) expect(r.saving).toBeCloseTo(tax(r.own) - tax(r.together), 6);
    expect(s.baseline.written).toBeGreaterThan(50000);
    expect(s.saving.whole).toBeCloseTo(s.rows.reduce((a, r) => a + r.saving, 0), 6);
    // the plans as written pay more, and so pay more tax: that difference is not in the saving
    const writtenTax = s.rows.reduce((a, r) => a + r.written.taxA + r.written.taxB, 0);
    expect(writtenTax - s.tax.whole.together).toBeGreaterThan(s.saving.whole + 1);
  });
  it('the sentence explaining the saving is one year\'s own figures, and says no clause with nothing in it', () => {
    const v = splitView(s, null, s.names, { dismissed: false, lockedNames: [] }, 'write');
    const row = s.rows.find((r) => r.year === s.why.year);
    const S = s.smaller.toUpperCase();
    expect(s.why.moved).toBeCloseTo(Math.max(0, row.together['draw' + S] - row.own['draw' + S]), 6);
    expect(s.why.saving).toBeCloseTo(row.saving, 6);
    expect(s.why.net).toBeCloseTo(net(row.together), 6);
    const words = householdWhyWords(v.why, HOUSEHOLD.split);
    expect(words).not.toMatch(/£0\b/);
    expect(words).not.toMatch(/\{\w+\}/);
  });
});

describe('the headline\'s saving is the sum of the year table\'s column, over the years it saves', () => {
  for (const need of [null, 45000, 60000]) {
    it(`need ${need == null ? 'none (the plans as written)' : need}: total = Σ "Tax saved"; both tax totals are the columns\' sums`, () => {
      const s = split(ALEX, SAM, { need });
      const v = splitView(s, null, s.names, { dismissed: false, lockedNames: [] }, 'write');
      // what a reader adds up: the rows as the page prints them (walk of the built planner: the headline was a pound off them)
      const num = (t) => +String(t).replace(/[£,]/g, '').replace('−', '-');
      const gbp = (n) => (n < 0 ? '−' : '') + '£' + Math.abs(Math.round(n)).toLocaleString('en-GB');
      // (7.21.0) a folded row is one year's figures for each of its `count` years
      expect(v.yearsTotal.saving).toBe(gbp(v.years.reduce((a, r) => a + num(r.saving) * r.count, 0)));
      if (v.headline) expect((v.headline.cost ? '−' : '') + v.headline.total).toBe(v.yearsTotal.saving);
      expect(gbp(num(v.yearsTotal.taxOwn) - num(v.yearsTotal.taxTogether))).toBe(v.yearsTotal.saving);
      expect(v.tax.until).toEqual({ own: v.yearsTotal.taxOwn, together: v.yearsTotal.taxTogether });
      for (const r of v.years) expect(gbp(num(r.taxOwn) - num(r.taxTogether))).toBe(r.saving);
      if (v.headline) expect(v.headline.first).toBe(v.years.find((r) => r.year === v.headline.firstYear).saving);
      // the unrounded count stays within a pound a year of it
      expect(Math.abs(s.years.reduce((a, r) => a + r.saving, 0) - num(v.yearsTotal.saving))).toBeLessThanOrEqual(s.years.length);
      expect(s.years.reduce((a, r) => a + tax(r.own), 0)).toBeCloseTo(s.tax.whole.own, 6);
      expect(s.years.reduce((a, r) => a + tax(r.together), 0)).toBeCloseTo(s.tax.whole.together, 6);
      // each year: what each draws adds up to the household's draw, both ways; the money that comes anyway is the same both ways
      for (const r of s.years) {
        expect(r.own.drawA + r.own.isaA + r.own.drawB + r.own.isaB).toBeGreaterThanOrEqual(0);
        expect(net(r.together)).toBeCloseTo(net(r.own), 0);
      }
    });
  }
  it('swapping which plan is "this plan" gives the same saving and the same years, each person\'s figures on their own side', () => {
    const ab = split(ALEX, SAM, { need: 50000 }), ba = householdDrawSplit({ settings: SAM, name: 'Sam' }, { settings: ALEX, name: 'Alex' }, { now: NOW, need: 50000 });
    expect(ba.saving.whole).toBeCloseTo(ab.saving.whole, 4);
    for (let i = 0; i < ab.years.length; i++) {
      expect(ba.years[i].together.taxA).toBeCloseTo(ab.years[i].together.taxB, 4);
      expect(ba.years[i].own.netB).toBeCloseTo(ab.years[i].own.netA, 4);
    }
  });
  it('with no need, each plan drawing for itself is that plan as written, year by year (a household of one is the plan alone)', () => {
    const s = split(ALEX, SAM);
    for (let y = 0; y < 10; y++) expect(s.schedules.own.a[y]).toBeCloseTo(targetForYear(ALEX, y), 6);
  });
});

// ---- the need, kept once for the pair -----------------------------------------------------------------------------------
const PLAN = (id, name, settings, household = {}) => ({ id, planDetails: { name }, stressTool: { settings }, decisionTool: { settings: {} }, household });
const A = () => PLAN('AlexPlan1', 'Alex', ALEX, { partnerScenarioId: 'SamPlan2' });
const B = () => PLAN('SamPlan2', 'Sam', SAM);

describe('the household\'s need: one figure, kept once, read either way; keeping it changes no plan\'s income', () => {
  it('kept on one plan, it is read from either side', () => {
    const a = A(), b = B();
    a.household.need = { amount: 48000, partnerScenarioId: 'SamPlan2' };
    expect(storedNeedOf(a, b)).toEqual({ amount: 48000, on: 'mine' });
    expect(storedNeedOf(b, a)).toEqual({ amount: 48000, on: 'theirs' });
    // a figure kept for another pair is not this pair's
    expect(storedNeedOf(b, PLAN('Other3', 'Kim', SAM))).toBe(null);
  });
  it('keeping it writes household.need on this plan and clears the partner\'s copy for the pair; nothing else, and only declared paths', () => {
    const a = A(), b = B();
    b.household.need = { amount: 51000, partnerScenarioId: 'AlexPlan1' };
    const p = needPatches(a, b, 47000);
    expect(p.ok).toBe(true);
    expect(p.writes).toEqual([
      { planId: 'AlexPlan1', patch: { 'household.need': { amount: 47000, partnerScenarioId: 'SamPlan2' } }, previous: { 'household.need': undefined } },
      { planId: 'SamPlan2', patch: { 'household.need': null }, previous: { 'household.need': { amount: 51000, partnerScenarioId: 'AlexPlan1' } } }
    ]);
    for (const w of p.writes) for (const k of Object.keys(w.patch)) expect(HOUSEHOLD_WRITES).toContain(k);
    const clear = needPatches(b, a, null);
    expect(clear.writes.map((w) => w.patch)).toEqual([{ 'household.need': null }]);
  });
  it('typing a need and clearing it leaves both stored plans byte for byte; the box starts from the figure kept', () => {
    const a = A(), b = B();
    a.household.need = { amount: 48000, partnerScenarioId: 'SamPlan2' };
    const before = JSON.stringify([a, b]);
    const entries = [{ plan: a }, { plan: b }];
    const typed = householdOf(entries, 'AlexPlan1', { today: '2026-10-17', typed: { 'need.amount': '52,000' } });
    expect(typed.need.typed).toBe('£52,000');
    expect(typed.need.dirty).toBe(true);
    expect(typed.need.canKeep).toBe(true);
    expect(typed.run.need).toBe(52000);
    const cleared = householdOf(entries, 'AlexPlan1', { today: '2026-10-17', typed: { 'need.amount': '' } });
    expect(cleared.run.need).toBe(null);
    expect(cleared.need.canClear).toBe(true);
    const shown = householdOf(entries, 'AlexPlan1', { today: '2026-10-17' });
    expect(shown.fields.find((f) => f.path === 'need.amount').shown).toBe('48000');
    expect(shown.run.need).toBe(48000);
    expect(shown.need.dirty).toBe(false);
    expect(JSON.stringify([a, b])).toBe(before);
  });
  it('with nothing kept, it starts from what the two plans as written pay — the figure the check\'s baseline says', () => {
    const entries = [{ plan: A() }, { plan: B() }];
    const v = householdOf(entries, 'AlexPlan1', { today: '2026-10-17' });
    expect(v.need.from).toBe('written');
    const s = householdDrawSplit({ settings: v.need && checkHousehold(A(), B(), {}, { today: '2026-10-17' }) && A().stressTool.settings, name: 'Alex' }, { settings: SAM, name: 'Sam' }, { now: new Date(2026, 9, 17, 12) });
    expect(v.need.written).toBe('£' + Math.round(s.baseline.written).toLocaleString('en-GB'));
  });
});

describe('finding 25 / 34: the full view\'s Household tab has the need box, and what it says before the check is true', () => {
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  const tab = html.slice(html.indexOf('id="household-content"'), html.indexOf('id="review-content"'));
  it('the tab has a place for the need, and never claims "your plan is already set up" before anything is checked', () => {
    expect(tab).toContain('id="hhNeed"');
    expect(tab).not.toMatch(/already set up/i);
    expect(tab).not.toMatch(/Stress Tester/);
  });
  it('the need section says where the figure starts from, with the box and the buttons, in the simple view\'s words', () => {
    const v = householdOf([{ plan: A() }, { plan: B() }], 'AlexPlan1', { today: '2026-10-17', typed: { 'need.amount': '50000' } });
    const h = needSectionHtml(v.need, { boxValue: '50000' });
    expect(h).toContain(HOUSEHOLD.sections.need);
    expect(h).toContain('id="hhNeedAmount"');
    expect(h).toContain('Keep £50,000 as what you need');
    expect(h).toContain(HOUSEHOLD.need.changesNone.replace(/“/g, '“'));
  });
  it('every control the tab draws for the need and the split speaks the handler grammar', () => {
    const v = householdOf([{ plan: A() }, { plan: B() }], 'AlexPlan1', { today: '2026-10-17', typed: { 'need.amount': '50000' } });
    const kept = A(); kept.household.need = { amount: 48000, partnerScenarioId: 'SamPlan2' };
    const v2 = householdOf([{ plan: kept }, { plan: B() }], 'AlexPlan1', { today: '2026-10-17', typed: { 'need.amount': '50000' } });
    const all = needSectionHtml(v.need) + needSectionHtml(v2.need) + splitSectionHtml({ split: split(ALEX, SAM, { need: 50000 }), fig: null });
    const handlers = [...all.matchAll(/data-on-[a-z]+="([^"]*)"/g)].map((m) => m[1]);
    expect(handlers).toEqual(expect.arrayContaining(['typeHouseholdNeed()', 'keepHouseholdNeed()', 'clearHouseholdNeed()', 'rerunHouseholdSplit()', 'useHouseholdSplit()', 'keepHouseholdAsIs()']));
    for (const h of handlers) expect(() => parse(h), h).not.toThrow();
  });
});

describe('the page says what each part reads (walk of the built planner, 7.20.0)', () => {
  it('"nothing to move" with a need typed says it is at that need, not "as the two plans are written"', () => {
    const w = noSplitWords({ unchanged: true, need: 50000, names: { a: 'Alex', b: 'Sam' }, smaller: 'b', limitDefaulted: false, fast: null, saving: { year: 0 } });
    expect(w.id).toBe('unchangedAt');
    expect(w.slots.need).toBe('£50,000');
    expect(HOUSEHOLD.split.unchangedAt.replace('{need}', w.slots.need)).not.toMatch(/as the two plans are written/i);
    expect(noSplitWords({ unchanged: false, need: null, names: { a: 'Alex', b: 'Sam' }, smaller: 'b', fast: null, saving: { year: 0 } }).id).toBe('none');
  });
  it('the year table and the need say which figures are before tax: the table is the plans as written', () => {
    expect(HOUSEHOLD.detail.timeline.note).toMatch(/before tax/);
    expect(HOUSEHOLD.need.lead).not.toMatch(/Everything below/);
  });
  it('"What to do about it" in the full view is the simple view\'s sentence: no old tool name, nothing instructed', () => {
    const html = whatToDoHtml({ jointSuccess: 0.5, successA: 0.5, successB: 0.99, pooled: null }, 'Alex', 'Sam');
    expect(html).not.toMatch(/Stress Tester|re-run/);
    expect(html).toContain('You can open that plan');
  });
});

describe('a split that saves at first and comes to more tax over the years says so (walk of the built planner, 7.20.0)', () => {
  // the browser test's couple (corpus 09 and 10, made up): Alex's pots four times over at £70,000 a year, Sam's halved
  const read = (f) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', f + '.json'), 'utf8'));
  const alex = read('09-couple-a'), sam = read('10-couple-b');
  const a = alex.stressTool.settings; a.equityMin *= 4; a.bondMin *= 4; a.cashTarget *= 4; a.baseSalary = 70000;
  const b = sam.stressTool.settings; b.equityMin = Math.round(b.equityMin / 2); b.bondMin = Math.round(b.bondMin / 2); b.cashTarget = Math.round(b.cashTarget / 2);
  const acc = sam.accumulationTool && sam.accumulationTool.settings;
  if (acc && typeof acc.potNow === 'number') acc.potNow = Math.round(acc.potNow / 3);
  const when = new Date('2026-09-30T08:00:00.000Z');
  const sp = householdDrawSplit({ settings: effectiveStressSettings(alex, { now: when }), name: 'Alex' }, { settings: effectiveStressSettings(sam, { now: when }), name: 'Sam' }, { now: when });
  const v = splitView(sp, null, sp.names, { dismissed: false, lockedNames: [] }, 'write');
  it('the headline never calls a net cost a saving: the total under "Tax saved" carries its minus, and the sentence says more tax', () => {
    const total = sp.years.reduce((t, r) => t + Math.round(r.own.taxA) + Math.round(r.own.taxB) - Math.round(r.together.taxA) - Math.round(r.together.taxB), 0);
    if (total < 0) {
      expect(v.headline.key).toBe('headlineCost');
      expect(v.yearsTotal.saving.startsWith('−£')).toBe(true);
      const words = HOUSEHOLD.split[v.headline.key].replace(/\{(\w+)\}/g, (m, k) => v.headline[k]);
      expect(words).toMatch(/more in tax between you/);
      expect(words).not.toMatch(/saves £[\d,]+ in tax from/);
    } else {
      expect(v.headline.key).toMatch(/^headline(One)?$/);
    }
    for (const r of v.years) expect(r.saving).toMatch(/^−?£[\d,]+$/);
  });
});
