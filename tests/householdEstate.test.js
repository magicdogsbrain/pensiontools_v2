/**
 * "After you both" on "Your household" (7.21.0), both views, for Kim and Sam (fictional; tests/fixtures/kimAndSam.js) with a
 * made-up household run: the combined money a constant £100,000 / £200,000 / £300,000 (bad / middle / good) every year, and
 * ten futures' end values. Worked by hand:
 *   Kim is 66, Kim's plan ends at 95; Sam is 61, Sam's plan (from 63) ends at 95. The second death is looked at when Kim is 85
 *   (ten years before Kim's last age: 2045/46), when Kim is 95 (2055/56) and when Sam is 95 (past the run's last year, 2056/57).
 *   Not married, a £300,000 home not going to children, £500,000 of other money: the middle estate 200,000 + 300,000 + 500,000
 *   = £1,000,000; one nil-rate band, no residence band: 40% of 675,000 = £270,000. The bad estate £900,000: 40% of 575,000 =
 *   £230,000. The good estate £1,100,000: 40% of 775,000 = £310,000.
 *   Married, the home going to children: bands 650,000 + 300,000 (the residence bands, never more than the £300,000 home) =
 *   £950,000: 40% of 50,000 = £20,000 on the middle estate, 40% of 150,000 = £60,000 on the good one, none on the bad.
 */
import { describe, it, expect } from 'vitest';
import { h, render } from 'preact';
import { JSDOM } from 'jsdom';
import { App } from '../src/v7/App.jsx';
import { reduce } from '../src/v7/state/reduce.js';
import { initialState } from '../src/v7/state/initial.js';
import { A } from '../src/v7/state/actions.js';
import { parse } from '../src/v7/router/routes.js';
import { viewFor, upgradedList } from '../src/v7/effects/planSource.js';
import { pairKeyOf, householdOf, estatePatches, storedEstateOf, ESTATE_PATHS } from '../src/answers/plan/household.js';
import { HOUSEHOLD_WRITES } from '../src/answers/plan/schema.js';
import { estateSectionHtml, estateBodyHtml } from '../src/ui/householdView.js';
import { parse as parseHandler } from '../src/ui/inlineHandlers.js';
import { HOUSEHOLD } from '../src/v7/copy/household.js';
import { kimAndSam, KIM_AND_SAM_TODAY, KIM_ID, SAM_ID } from './fixtures/kimAndSam.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';
import { noon } from './v7/plan/_plans.js';

const T = 'plan.household';
const NOW = noon(KIM_AND_SAM_TODAY);
const E = HOUSEHOLD.estate;
const fill = (t, x) => String(t).replace(/\{(\w+)\}/g, (m, k) => (x && x[k] != null ? String(x[k]) : m));
/** A made-up household run in the run's shape, with the real year table (as householdKimSam.test.js makes one). */
function runOf(list) {
  const a = list.find((e) => e.plan.id === KIM_ID).plan, b = list.find((e) => e.plan.id === SAM_ID).plan;
  const timeline = householdIncomeTimeline(effectiveStressSettings(a, { now: NOW }), effectiveStressSettings(b, { now: NOW }), null, NOW);
  const sched = (n, v) => Array.from({ length: n }, () => v);
  const combined = { runs: 1000, jointSuccess: 0.93, successA: 0.97, successB: 0.95, pooled: { success: 0.96, coveredByA: 0, coveredByB: 0, shortA: { n: 0, median: null, earliest: null }, shortB: { n: 0, median: null, earliest: null } },
    potFan: Array.from({ length: 31 }, (_, y) => ({ year: y, p10: 100000, p50: 200000, p90: 300000 })), ends: ENDS };
  const split = { names: { a: 'Kim', b: 'Sam' }, smaller: 'b', larger: 'a', untilAge: 67, untilC: 4, applies: false, unchanged: true, limit: null, limitDefaulted: true, fingerprint: 'fp',
    saving: { year: 0, until: 0, whole: 0 }, tax: { firstYear: null, until: { own: 1, together: 1 }, whole: { own: 1, together: 1 } }, pots: { a: 280000, b: 160000 }, unused: {}, note2028: '', ladderNote: '', steps: { a: [], b: [] },
    schedules: { own: { a: sched(30, 28000), b: sched(33, 16000) }, together: { a: sched(30, 28000), b: sched(33, 16000) } }, needs: { own: { a: sched(30, 1), b: sched(33, 1) }, together: { a: sched(30, 1), b: sched(33, 1) } } };
  return { ok: true, names: { a: 'Kim', b: 'Sam' }, offsets: { a: 0, b: 2 }, split, own: { combined, rA: { affordable: true }, rB: { affordable: true } }, together: null, fig: null, timeline, basis: { today: KIM_AND_SAM_TODAY, engine: 'one-test', runs: 2 } };
}
const ENDS = [0, 50000, 100000, 150000, 200000, 250000, 300000, 350000, 400000, 450000];

function page(typed = {}, { edit = null } = {}) {
  const { kim, sam } = kimAndSam();
  if (edit) edit(kim, sam);
  let state = initialState({ today: KIM_AND_SAM_TODAY, build: 'test' });
  const step = (a) => { state = reduce(state, a); state = reduce(state, { type: A.PLANS_VIEW, view: viewFor(state) }); };
  state = reduce(state, { type: A.ROUTE_SET, route: parse('#/plan/' + KIM_ID + '/household') });
  state = reduce(state, { type: A.SESSION_SET, session: { kind: 'in', email: 'a@b.c' } });
  const list = upgradedList([kim, sam], NOW);
  step({ type: A.PLANS_SET, list, source: 'account', readAt: '14:03' });
  const plan = list.find((e) => e.plan.id === KIM_ID).plan, partner = list.find((e) => e.plan.id === SAM_ID).plan;
  const key = pairKeyOf(plan, partner);
  const run = runOf(list);
  step({ type: A.HH_RUN, key, limit: null });
  step({ type: A.HH_DONE, key, limit: null, result: run, ms: 1200 });
  for (const [path, value] of Object.entries(typed)) step({ type: A.PLAN_EDIT, planId: KIM_ID, path, value });
  const root = document.createElement('div');
  render(h(App, { state, dispatch: () => {} }), root);
  return { root, state, list, run, V: householdOf(list, KIM_ID, { today: KIM_AND_SAM_TODAY, typed, H: { key, status: 'done', limit: null, need: null, result: run, ms: 1, survivor: null, care: null, pick: null } }) };
}
const rowsOf = (table) => [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent));

describe('"After you both": a rough inheritance tax figure at the second death, worked by hand', () => {
  const typed = { 'estate.home': '300,000', 'estate.other': '500,000', 'estate.sumToLeave': '200,000' };
  it('three ages: Kim at 85, Kim at 95, Sam at 95; the middle and bad estates and their tax', () => {
    const { root } = page(typed);
    const rows = rowsOf(root.querySelector(`[data-testid="${T}.estate.tax"]`));
    expect(rows).toEqual([
      ['2045/46, when Kim is 85', '£900,000', '£230,000', '£1,000,000', '£270,000', '£1,100,000', '£310,000'],
      ['2055/56, when Kim is 95', '£900,000', '£230,000', '£1,000,000', '£270,000', '£1,100,000', '£310,000'],
      ['2056/57, when Sam is 95', '£900,000', '£230,000', '£1,000,000', '£270,000', '£1,100,000', '£310,000']
    ]);
    expect(root.querySelector('[data-line="estate.notMarried"]').textContent).toBe(E.notMarried);
    expect(root.querySelector('[data-line="estate.home"]').textContent).toBe(E.home);
  });
  it('married, the home going to children: two of each band, the residence bands no more than the home; the rule date and what it leaves out are said', () => {
    const { root, V } = page({ ...typed, 'estate.married': 'yes', 'estate.homeToChildren': 'yes' });
    expect(rowsOf(root.querySelector(`[data-testid="${T}.estate.tax"]`))[0].slice(1)).toEqual(['£900,000', '£0', '£1,000,000', '£20,000', '£1,100,000', '£60,000']);
    expect(root.querySelector('[data-line="estate.married"]').textContent).toContain('spouse or civil partner');
    const text = root.querySelector(`[data-testid="${T}.estate"]`).textContent;
    expect(text).toContain(fill(E.lead, { date: V.estate.ruleDate }));
    expect(text).toContain('14 December 2026');
    for (const k of ['gifts', 'trusts', 'charity', 'reliefs', 'abroad']) expect(text).toContain(E.leftOut[k]);
    expect(text.replace(fill(E.lead, { date: V.estate.ruleDate }), "")).not.toMatch(/you should|you could|avoid|reduce your|lower your tax|to pay less|save tax/i);
  });
  it('nothing typed: the pots alone, and it says so', () => {
    const { root } = page({});
    expect(root.querySelector('[data-line="estate.potsOnly"]').textContent).toBe(E.potsOnly);
    expect(rowsOf(root.querySelector(`[data-testid="${T}.estate.tax"]`))[0].slice(1)).toEqual(['£100,000', '£0', '£200,000', '£0', '£300,000', '£0']);
  });
  it('what is typically left, every five years and when both plans end; the sum to leave counted over the futures', () => {
    const { root } = page(typed);
    const left = rowsOf(root.querySelector(`[data-testid="${T}.estate.left"]`));
    expect(left[0]).toEqual(['2031/32', '71 / 66', '£100,000', '£200,000', '£300,000']);
    expect(left[left.length - 1][0]).toBe('2056/57: both plans end');
    // Kim's plan ends at 95 (2055/56): a year later the row says so, never an age past it
    expect(left[left.length - 1][1]).toMatch(/^plan ended \/ \d+$/);
    expect(root.querySelector(`[data-testid="${T}.estate.sum"]`).textContent).toBe('In 6 of the 10 futures counted, the two of you leave at least £200,000 when both plans end.');
  });
});

describe('"After you both": kept like the household\'s need', () => {
  it('typing makes nothing kept; "Keep these figures" writes household.estate on this plan and nothing else; read from either plan; clearing removes it', () => {
    const { V, list } = page({ 'estate.home': '300,000' });
    expect(V.estate.dirty).toBe(true);
    expect(V.estate.canKeep).toBe(true);
    expect(V.estate.kept).toBe(false);
    const kim = list.find((e) => e.plan.id === KIM_ID).plan, sam = list.find((e) => e.plan.id === SAM_ID).plan;
    const p = estatePatches(kim, sam, V.run.estate);
    expect(p.writes).toHaveLength(1);
    expect(Object.keys(p.writes[0].patch)).toEqual(['household.estate']);
    expect(HOUSEHOLD_WRITES).toContain('household.estate');
    const kept = { ...kim, household: { ...(kim.household || {}), estate: p.writes[0].patch['household.estate'] } };
    expect(storedEstateOf(kept, sam)).toMatchObject({ on: 'mine', estate: { home: 300000 } });
    expect(storedEstateOf(sam, kept)).toMatchObject({ on: 'theirs', estate: { home: 300000 } });
    // kept on Sam's plan, then cleared from Kim's page: Sam's copy for the pair goes
    const onSam = { ...sam, household: { ...(sam.household || {}), estate: { home: 1, partnerScenarioId: KIM_ID } } };
    const clear = estatePatches(kim, onSam, null);
    expect(clear.writes.map((w) => [w.planId, w.patch['household.estate']])).toEqual([[SAM_ID, null]]);
  });
  it('the boxes start from the figures kept', () => {
    const { V } = page({}, { edit: (kim, sam) => { kim.household = { ...(kim.household || {}), estate: { married: 'yes', home: 250000, homeToChildren: 'yes', other: null, sumToLeave: 90000, atAge: 80, partnerScenarioId: SAM_ID } }; void sam; } });
    const shown = Object.fromEntries(V.fields.filter((f) => ESTATE_PATHS.includes(f.path)).map((f) => [f.path, f.shown]));
    expect(shown).toEqual({ 'estate.married': 'yes', 'estate.home': '250000', 'estate.homeToChildren': 'yes', 'estate.other': '', 'estate.sumToLeave': '90000', 'estate.atAge': '80' });
    expect(V.estate).toMatchObject({ kept: true, dirty: false, canKeep: false, canClear: true });
  });
});

describe('"After you both" in the full view: the simple view\'s figures and words; its controls speak the page\'s handler grammar', () => {
  it('the same rows and sentences, from the same view', () => {
    const { V, root } = page({ 'estate.home': '300,000', 'estate.other': '500,000' });
    const d = new JSDOM('<body>' + estateSectionHtml(V.estate, V.names, Object.fromEntries(V.fields.map((f) => [f.path, f.shown]))) + '</body>').window.document;
    expect(rowsOf(d.getElementById('hhEstTax'))).toEqual(rowsOf(root.querySelector(`[data-testid="${T}.estate.tax"]`)));
    expect(rowsOf(d.getElementById('hhEstLeft'))).toEqual(rowsOf(root.querySelector(`[data-testid="${T}.estate.left"]`)));
    expect(d.querySelector('[data-line="estate.notMarried"]').textContent).toBe(E.notMarried);
    expect(d.getElementById('hhEstHome').value).toBe('300,000');
    for (const el of d.querySelectorAll('[data-on-click],[data-on-input],[data-on-change]')) {
      for (const attr of ['data-on-click', 'data-on-input', 'data-on-change']) if (el.hasAttribute(attr)) expect(() => parseHandler(el.getAttribute(attr)), el.getAttribute(attr)).not.toThrow();
    }
    const names = [...d.querySelectorAll('[data-on-click],[data-on-input],[data-on-change]')].map((el) => el.getAttribute('data-on-click') || el.getAttribute('data-on-input') || el.getAttribute('data-on-change'));
    expect(new Set(names)).toEqual(new Set(['typeHouseholdEstate()', 'keepHouseholdEstate()']));
    expect(estateBodyHtml({ ...V.estate, canKeep: false, canClear: true })).toContain('data-on-click="clearHouseholdEstate()"');
  });
});
