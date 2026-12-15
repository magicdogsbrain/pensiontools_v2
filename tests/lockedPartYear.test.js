/**
 * 7.26.1: the day a plan is locked part-way through a tax year, four statements read true.
 *  B1  the plan document's figure and the locked plan's own test are one run (no "earlier test" note on the day): the lock
 *      writes how the tax-free part is taken as the draft read it, when the plan chose nothing (lock.js 1c, schema.js
 *      LOCK_AS_READ_WRITES), so the locked plan no longer reads the older default;
 *  B2  the guardrail line says a year's draw and a year's rate, not the part year's months called "a year";
 *  B3  the Review's income step says one figure before and after the lock;
 *  B4  a locked plan's Stress tester starting balances say the pots it was locked with, where from in the one wording
 *      (src/reading/potsFrom.js), and never "Edit them".
 * Alex is made up (e2e/fixtures/starts-from-held/alex.json): stopped, drawing, a record for November, locked in December.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { runForDocument } from '../src/answers/plan/lastsRun.js';
import { lockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { LOCK_AS_READ_WRITES } from '../src/answers/plan/schema.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { earlierTestNote, oneAnswer } from '../src/services/OneAnswer.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { whereAmI, guardrailOf } from '../src/services/PlanDocument.js';
import { whereAmIInputs } from '../src/services/PlanReading.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { STRESS } from '../src/v7/copy/stressPanel.js';

const NOW = new Date('2026-12-12T10:00:00.000Z');
const TODAY = '2026-12-12';
const at = (now, fn) => { vi.useFakeTimers({ toFake: ['Date'], now }); try { return fn(); } finally { vi.useRealTimers(); } };
const fill = (t, s) => String(t).replace(/\{(\w+)\}/g, (_, k) => s[k]);
const text = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function alex() {
  const raw = { ...JSON.parse(readFileSync('e2e/fixtures/starts-from-held/alex.json', 'utf8')), isActive: true };
  return upgradeScenario(JSON.parse(JSON.stringify(raw)), { now: NOW }).scenario;
}

/** Alex as a draft and as locked today, with the lock's document run and the locked plan's own test. */
function lockedToday() {
  const draft = alex();
  const run = at(NOW, () => runForDocument(draft, { today: TODAY }));
  const P = lockPatch(draft, { now: NOW, run, entries: [] });
  expect(P.ok).toBe(true);
  const locked = applyPatch(draft, P.patch);
  const input = lastsInputOf(locked, contextFor(locked, { now: NOW, plans: [locked] }));
  const p = at(NOW, () => enginePlanOf({ settings: input.settings, now: NOW.toISOString() }));
  const r = at(NOW, () => stressTestStrategy(input.settings.strategyId || 'pots-and-valves', p));
  return { draft, run, P, locked, live: { p, r } };
}

describe('7.26.1 a plan locked part-way through a tax year, on the day', () => {
  const L = lockedToday();

  it('Alex is locked part-way through the tax year, with nothing chosen for how the tax-free part is taken', () => {
    expect(L.run.p.year0Months).toBeGreaterThan(0);
    expect(L.run.p.year0Months).toBeLessThan(12);
    expect(L.draft.stressTool.settings.accessMethod).toBeUndefined();
  });

  it('B1: the lock writes how the tax-free part is taken as the draft read it, a declared field', () => {
    expect(LOCK_AS_READ_WRITES).toContain('stressTool.settings.accessMethod');
    expect(L.P.patch['stressTool.settings.accessMethod']).toBe('ufpls');
    expect(L.locked.stressTool.settings.accessMethod).toBe('ufpls');
  });

  it('B1: a plan that chose how it is taken keeps its choice, and the lock writes nothing for it', () => {
    const d = alex();
    d.stressTool.settings.accessMethod = 'drawdown';
    const run = at(NOW, () => runForDocument(d, { today: TODAY }));
    const P = lockPatch(d, { now: NOW, run, entries: [] });
    expect(P.ok).toBe(true);
    expect('stressTool.settings.accessMethod' in P.patch).toBe(false);
  });

  it('B1: the document\'s figure and the locked plan\'s test are one run: no "earlier test" note on the day', () => {
    const doc = oneAnswer(L.run.r, L.run.p), live = oneAnswer(L.live.r, L.live.p);
    expect(live.chancePct).toBe(doc.chancePct);
    expect(Math.round(live.typicalLeft)).toBe(Math.round(doc.typicalLeft));
    expect(earlierTestNote(L.P.patch.planDocument.strategy.r, L.live.r)).toBe('');
  });

  it('B2: the guardrail says a year\'s draw and a year\'s rate, the same rate the plan began at', () => {
    const doc = L.locked.planDocument;
    const { ladderInDocument, ...inputs } = whereAmIInputs(L.locked, { now: NOW });
    void ladderInDocument;
    const w = whereAmI(doc, inputs);
    const pot = doc.strategy.r.cones.wealth.p50[0];
    const g = guardrailOf(doc, { ...w, pot: { real: pot } });
    expect(g).not.toBe(null);
    expect(g.draw).toBe(22000);
    expect(g.rate).toBeCloseTo(22000 / pot, 6);
    expect(g.slots.pct).toBe(g.slots.startPct);
    expect(fill(STRESS.guardrail.within, g.slots)).toMatch(/^Your plan takes £22,000 a year from your pots/);
  });

  it('B3: the income step says one figure before tax, before the lock and after', () => {
    const before = incomeStepsOf(L.draft, contextFor(L.draft, { now: NOW, plans: [L.draft] })).steps;
    const after = incomeStepsOf(L.locked, contextFor(L.locked, { now: NOW, plans: [L.locked] })).steps;
    expect(after.map((s) => [s.stored, s.beforeTax, s.monthAfterTax])).toEqual(before.map((s) => [s.stored, s.beforeTax, s.monthAfterTax]));
  });

  it('B4: the Stress tester\'s starting balances say the pots the plan was locked with, where from, and never "Edit them"', () => {
    const s = { ...L.locked.stressTool.settings, retired: true };
    const t = text(startSummaryHtml(s, { locked: true, now: NOW, lockedPots: L.locked.planDocument.pots }));
    expect(t).toMatch(/^Starting balances are the pots your plan was locked with, from your record for November 2026: Equity £/);
    expect(t).not.toMatch(/Edit them/);
    // unlocked, the same settings say what they always said
    expect(text(startSummaryHtml({ ...s, potsFrom: undefined }, { locked: false, now: NOW }))).toMatch(/^Starting balances come from your Settings \(Fund Minimums\)/);
  });

  it('B4: a locked plan whose document says nothing dated says only that they are the pots it was locked with', () => {
    const s = { ...L.locked.stressTool.settings, retired: true };
    const t = text(startSummaryHtml(s, { locked: true, now: NOW, lockedPots: { from: 'plan' } }));
    expect(t).toMatch(/^Starting balances are the pots your plan was locked with: Equity £/);
    expect(text(startSummaryHtml(s, { locked: true, now: NOW }))).toMatch(/^Starting balances are the pots your plan was locked with: /);
  });

  it('B4: a locked ladder says it is bought from the pots the plan was locked with, where from', () => {
    const s = { ...L.locked.stressTool.settings, retired: true, strategyId: 'full-il-gilt' };
    const t = text(startSummaryHtml(s, { locked: true, now: NOW, lockedPots: { from: 'record', asOf: '2026-11' } }));
    expect(t).toMatch(/every run buys the ladder from £[\d,]+ — your pension, £[\d,]+ \(the pots your plan was locked with, from your record for November 2026\)/);
    expect(t).not.toMatch(/Settings<\/strong> fund boxes|Settings fund boxes/);
  });
});
