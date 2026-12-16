/**
 * 7.28.0: on a gilt ladder plan, the Review tests what you hold beside what your plan holds. On the made-up people and the
 * corpus, through the real engine:
 *   1. held as the plan holds it gives the plan's result (the count exactly; what is left as the two readings of today allow)
 *   2. the plan's side is the page's own figure ("From today's figures"), exactly; the held side is that run with `held` added
 *   3. the run goes to the engine worker only; if it cannot run there, 7.27.0's sentence stays and nothing else is said
 *   4. the choice for other holdings runs the held side again; reading saves nothing
 *   5. the fall: less in cash and shares than the plan's cash years need, futures fall short inside those years, the tax year said
 * Every person and figure here is made up.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, withMonth, samPlan, patPlan, reviewPage, settle, workerRun, at, JO_NOW } from './helpers/joHeld.js';
import { reviewSides } from './helpers/joHeldSides.js';
import { variants, CORPUS_NOW } from './helpers/heldCorpus.js';
import { heldForTestOf } from '../src/services/HeldForTest.js';
import { heldSideOf } from '../src/ui/heldTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { HELD_PLAN_SENTENCE, HELD_REST_SENTENCE, HELD_CANNOT } from '../src/ui/reviewView.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';

const JO = { total: 430000, cash: 20000, shares: 150000 };
const LADDER_WAYS = ['full-il-gilt', 'gilt-rotation'];

/**
 * The plan's own holdings today fed to the mapping, and the held side run: { R, M, d } (d the held side's reading). The
 * difference in what is left the two readings of today make, to the pound (see the test below): the plan's own run buys its
 * ladder and cash years at its cost (`run.giltsCost + run.cash`; a plan in its first year priced from that year's start, cash
 * at prices less 1% and charged), the reading of what the plan holds today values its gilts from today at the plan's yield,
 * and the held side pays every year its ladder does not from cash that keeps its value.
 */
function heldAsPlan(plan, now) {
  const R = reviewSides(plan, { now, withHeld: false });
  const P = R.V.plan;
  const M = heldForTestOf({ strategyId: R.s.strategyId, held: { dated: true, pension: { byClass: P.amounts } }, planHolds: P, ladder: R.V.basis.ladder, lp: R.V.basis.lp, isa: R.one.p.isaHold ? 0 : R.one.p.isa, phase: R.base.phase });
  const h = at(now, () => workerRun(R.c, now, M.held));
  const d = fromHereOf(h.r, h.p);
  const run = R.one.r.plan;
  const runYears = new Set(run.years.map((y) => y.Y));
  const needs = run.years.reduce((t, y) => t + (+y.need || 0), 0);
  const pays = M.held.ladder.filter((r) => runYears.has(r.year)).reduce((t, r) => t + r.pays, 0);
  const delta = (run.giltsCost + run.cash - P.gilts) - needs + pays;
  return { R, M, d, delta };
}

describe('1. held as the plan holds it gives the plan\'s result', () => {
  it('Jo, on both ladder ways: the same count and the same years; what is left differs only by what the plan\'s cash years cost', () => {
    for (const way of LADDER_WAYS) {
      const { R, M, d, delta } = heldAsPlan(withMonth(joPlan(way), JO), JO_NOW);
      expect(M.said[0]).toBe('giltsAsPlanLadder');
      expect([d.futures, d.full, d.short]).toEqual([R.lasts.futures, R.lasts.full, R.lasts.short]);
      expect(d.timing.byYear).toEqual(R.lasts.timing.byYear);
      // locked today, the plan's gilts cost what the reading of today says; the one difference is its cash years' cost
      expect(Math.abs(R.one.r.plan.giltsCost - R.V.plan.gilts)).toBeLessThan(1);
      expect(delta).toBeCloseTo(R.one.r.plan.cash - R.V.plan.cash, 6);
      expect(delta).toBeGreaterThan(0); expect(delta).toBeLessThan(1000);
      for (const k of ['low', 'middle', 'high']) expect(d.left[k] - R.lasts.left[k], way + ' ' + k).toBeCloseTo(delta, 0);
    }
  }, 300000);

  it('Jo with the money left over kept in shares: the same count; what is left within half a percent (pinned)', () => {
    for (const way of LADDER_WAYS) {
      const q = JSON.parse(JSON.stringify(joPlan(way)));
      q.stressTool.settings.strategyParams = { ...q.stressTool.settings.strategyParams, spareGrowth: true };
      if (q.planDocument && q.planDocument.settings && q.planDocument.settings.strategyParams) q.planDocument.settings.strategyParams.spareGrowth = true;
      const { R, d } = heldAsPlan(withMonth(q, JO), JO_NOW);
      expect(R.V.plan.invested).toBe(true);
      // the plan grows its money left over in shares from the start; held, the cash years are paid from cash first and the
      // shares drawn only after it: the same futures, a little more left as held (under half a percent here)
      expect([d.futures, d.full]).toEqual([R.lasts.futures, R.lasts.full]);
      for (const k of ['low', 'middle', 'high']) { const rel = (d.left[k] - R.lasts.left[k]) / R.lasts.left[k]; expect(rel, way + ' ' + k).toBeGreaterThanOrEqual(0); expect(rel, way + ' ' + k).toBeLessThan(0.005); }
    }
  }, 300000);

  it('every drawing ladder plan in the corpus: the same count and years; what is left differs by the two readings of today, to the pound', () => {
    let seen = 0;
    for (const v of variants().filter((x) => LADDER_WAYS.includes(x.plan.stressTool.settings.strategyId))) {
      let R0;
      try { R0 = reviewSides(v.plan, { now: CORPUS_NOW, withHeld: false }); } catch { continue; }
      if (!R0.V || !LADDER_WAYS.includes(R0.s.strategyId) || !R0.lasts) continue;
      const { R, d, delta } = heldAsPlan(v.plan, CORPUS_NOW);
      seen++;
      expect([d.futures, d.full, d.short], v.name).toEqual([R.lasts.futures, R.lasts.full, R.lasts.short]);
      expect(d.timing.byYear, v.name).toEqual(R.lasts.timing.byYear);
      for (const k of ['low', 'middle', 'high']) expect(Math.abs(d.left[k] - R.lasts.left[k] - delta), v.name + ' ' + k).toBeLessThan(1);
    }
    expect(seen).toBeGreaterThanOrEqual(14);
  }, 900000);
});

describe('2. the plan\'s side is the page\'s own figure; the held side is that run with `held` added', () => {
  const people = () => [
    ['Jo', withMonth(joPlan(), JO), JO_NOW],
    ['Jo with other holdings', withMonth(joPlan(), { total: 430000, cash: 20000, shares: 120000, other: 30000 }), JO_NOW],
    ['Sam', samPlan(), JO_NOW]
  ];
  it('Jo and Sam: the plan\'s row is "From today\'s figures", exactly; the held side is one worker job on the same copy', async () => {
    for (const [name, plan, now] of people()) {
      const P = await reviewPage(plan, { now });
      const T = P.rv.heldTest;
      expect(T.state, name).toBe('done');
      // the page's own reading, and the same reading as an independent run of the page's own test from today
      const S = reviewSides(plan, { now });
      const first = S.one.p.runFirstTaxYear || S.one.p.firstTaxYear;
      expect(P.rv.lasts).toEqual(S.lasts);
      expect(T.plan, name).toEqual(heldSideOf(P.rv.lasts, first));
      expect(T.held).toEqual(heldSideOf(S.heldLasts, first));
      const held = P.jobs.filter((j) => j.held);
      expect(held.length, name).toBe(1);
      expect(held[0].type).toBe('strategy');
      expect(held[0].settings).toBe(P.jobs.find((j) => j.type === 'strategy' && !j.held).settings);   // the page's own copy
      expect(P.doc.querySelector('[data-rv="held"]').textContent).toContain(HELD_REST_SENTENCE);
      expect(P.doc.querySelector('[data-rv="held"]').textContent).not.toContain(HELD_PLAN_SENTENCE);
    }
  }, 600000);

  it('every drawing ladder plan in the corpus whose block shows: the plan\'s row is the page\'s own figure', async () => {
    let seen = 0;
    for (const v of variants().filter((x) => LADDER_WAYS.includes(x.plan.stressTool.settings.strategyId))) {
      let S;
      try { S = reviewSides(v.plan, { now: CORPUS_NOW }); } catch { continue; }
      if (!S.V || !S.V.differs || !S.M || !S.M.held) continue;
      const P = await reviewPage(v.plan, { now: CORPUS_NOW });
      seen++;
      expect(P.rv.heldTest.state, v.name).toBe('done');
      expect(P.rv.lasts, v.name).toEqual(S.lasts);
      const first = S.one.p.runFirstTaxYear || S.one.p.firstTaxYear;
      expect(P.rv.heldTest.plan, v.name).toEqual(heldSideOf(S.lasts, first));
      expect(P.rv.heldTest.held, v.name).toEqual(heldSideOf(S.heldLasts, first));
    }
    expect(seen).toBeGreaterThanOrEqual(11);
  }, 900000);
});

describe('3. the engine worker only', () => {
  it('when the worker cannot run it: 7.27.0\'s sentence stays, nothing else is said, nothing runs on the page', async () => {
    const P = await reviewPage(withMonth(joPlan(), JO), { failHeld: true });
    expect(P.rv.heldTest).toEqual({ state: 'failed' });
    const block = P.doc.querySelector('[data-rv="held"]').textContent;
    expect(block).toContain(HELD_PLAN_SENTENCE);
    expect(block).not.toContain(HELD_REST_SENTENCE);
    expect(block).not.toContain('Paid in full to');
    expect(P.rv.lastsState).toBe('done');   // the page's own test is untouched
  }, 300000);
  it('Pat, the schedule bought up front: its one sentence, no run', async () => {
    const P = await reviewPage(patPlan(), { mcRuns: 40, stride: 120 });
    expect(P.jobs.filter((j) => j.held)).toEqual([]);
    expect(P.text).toContain(HELD_CANNOT);
    expect(P.text.split(HELD_CANNOT).length).toBe(2);
  }, 300000);
});

describe('4. the choice for other holdings, and reading saves nothing', () => {
  it('the held side runs again on each choice; the plan\'s side does not move; the stored plan is byte for byte the same', async () => {
    const plan = withMonth(joPlan(), { total: 430000, cash: 20000, shares: 120000, other: 30000 });
    const before = JSON.stringify(plan);
    const sum = decisionSettingsChecksum(plan.decisionTool.settings);
    const P = await reviewPage(plan);
    expect(JSON.stringify(plan)).toBe(before);
    const first = P.rv.heldTest;
    expect(first.otherAs).toBe('gold');
    const jobs0 = P.jobs.length;
    const seen = {};
    for (const k of ['veryVolatile', 'singleCompany', 'gold']) {
      await P.win.reviewOtherAs(k);
      await settle(P.win);
      const T = P.win._reviewState().heldTest;
      expect(T.state).toBe('done');
      expect(T.otherAs).toBe(k);
      expect(T.plan).toEqual(first.plan);   // the plan's side is the page's own and does not run again
      expect(T.said).toContain({ gold: 'otherAsGold', singleCompany: 'otherAsSingleCompany', veryVolatile: 'otherAsVeryVolatile' }[k]);
      expect(P.doc.querySelector('[data-rv-otheras="' + k + '"]').getAttribute('aria-pressed')).toBe('true');
      seen[k] = T.held;
    }
    expect(P.jobs.length).toBe(jobs0 + 3);
    expect(P.jobs.slice(jobs0).every((j) => j.held && j.type === 'strategy')).toBe(true);
    expect(seen.gold).toEqual(first.held);   // back to gold: the first figure again
    expect(seen.veryVolatile).not.toEqual(seen.gold);
    expect(JSON.stringify(plan)).toBe(before);
    expect(decisionSettingsChecksum(plan.decisionTool.settings)).toBe(sum);
    P.win.reviewOtherAs('nonsense');   // not a choice: nothing runs
    expect(P.jobs.length).toBe(jobs0 + 3);
  }, 600000);
  it('copy as text carries the new lines; the buttons are not copied', async () => {
    const P = await reviewPage(withMonth(joPlan(), { total: 430000, cash: 20000, shares: 120000, other: 30000 }));
    let copied = '';
    Object.defineProperty(P.win, 'navigator', { value: { clipboard: { writeText: async (t) => { copied = t; } } }, configurable: true });
    await P.win.reviewCopy();
    expect(copied).toContain('As your plan holds it | ');
    expect(copied).toContain('As you hold it today | ');
    expect(copied).toContain('- Other holdings are counted like gold.');
    expect(copied).toContain(HELD_REST_SENTENCE);
    expect(copied).toMatch(/Held as you hold it, \d+ (more|fewer) futures? in 1,000 falls? short than as your plan holds it\.|Held as you hold it, the same number of futures pay in full\./);
    expect(copied).not.toContain('You can see it counted another way');
  }, 300000);
});

describe('5. the fall', () => {
  const lines = (P) => [...P.doc.querySelectorAll('[data-rv="held"] p')].map((x) => x.textContent);
  it('less in cash, shares and the ISA together than the plan\'s cash years need: futures first fall short inside them, the tax year named', async () => {
    // gilts £300,000 (within the margin of the plan's, so its ladder in full), cash £5,000, shares £15,000; the plan can still
    // buy its way from the pension and the ISA, so the plan's own test runs
    const plan = withMonth(joPlan(), { total: 320000, cash: 5000, shares: 15000 });
    const S = reviewSides(plan);
    expect(S.M.said[0]).toBe('giltsAsPlanLadder');
    expect(S.V.plan.cash).toBeGreaterThan(5000 + 15000 + S.one.p.isa);
    const P = await reviewPage(plan);
    const T = P.rv.heldTest;
    const cashYears = [2026, 2027];   // the plan's cash years from today (this year's payments to come, then 2027/28)
    expect(T.held.failYears.length).toBeGreaterThan(0);
    expect(cashYears).toContain(T.held.failYears[0].taxYear);
    expect(T.held.failYears.filter((x) => cashYears.includes(x.taxYear)).reduce((t, x) => t + x.n, 0)).toBeGreaterThan(T.held.futures / 2);
    expect(lines(P).some((t) => t.includes('first fall short in 2027/28') || t.includes('first falls short in 2027/28'))).toBe(true);
  }, 300000);
  it('Jo after a fall (cash and shares together less than the cash years need): some futures fall short in 2027/28, and the page says so', async () => {
    const P = await reviewPage(withMonth(joPlan(), { total: 314000, cash: 5000, shares: 25000 }));
    const T = P.rv.heldTest;
    expect(T.held.short).toBeGreaterThan(T.plan.short);
    expect(T.held.failYears[0].taxYear).toBe(2027);
    expect(lines(P).join(' ')).toMatch(/fall short in 2027\/28/);
    expect(P.doc.querySelector('[data-rv="short"]').textContent).toMatch(/As you hold it today, your plan pays in full in [\d,]+ of 1,000 futures; as your plan holds it, [\d,]+\./);
  }, 300000);
});
