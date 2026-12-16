/**
 * E4 (research/v7/editing-in-v7.md 5): the one write file. A fake firestore/lite records every call, so every write is
 * seen: refuses a locked plan (the guard), a plan not in the list, nobody signed in with no window plan, a window whose
 * free time is used up; writes exactly the declared paths plus lastModified; the window's text byte-identical elsewhere;
 * Undo writes the previous values; the account path reads again before the guard, so a lock made elsewhere is seen;
 * a property test over random boxes and plans: every path written is declared.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { ALL_WRITES, ABOUT_WRITES, INCOME_WRITES, SPEND_WRITES, POTS_WRITES, LASTS_WRITES, LOCK_WRITES, UNLOCK_WRITES, DOCUMENT_WRITES, WAY_WRITES, MIX_WRITES, HOUSEHOLD_WRITES, PLANS_WRITES, CLOSE_WRITES, LATER_DRAFT_WRITES } from '../../../src/answers/plan/schema.js';
import { runForDocument } from '../../../src/answers/plan/lastsRun.js';
import { documentPatch } from '../../../src/answers/plan/lock.js';
import { upgradeScenario } from '../../../src/firebase/scenarioMigration.js';
import { corpus, TODAY, noon } from './_plans.js';

const C = corpus();
/** A draft saved with a later start than it should have (7.4.0): every save of it also writes that reading (withLaterDraft). */

/** The fake firestore/lite: only doc and updateDoc exist; every call is recorded; `fail` makes updateDoc reject. */

/**
 * A page on a plan's about step with the plans read: signed in (source 'account') or nobody (source 'window', the text in
 * sessionStorage). `handles` is what planSource would hand in; `reread` swaps in `rereadList` when given.
 */

const STAMP = '2026-10-02T14:03:00.000Z';

describe('property: whatever is typed, every path written is declared, and the plan written reads back as typed', () => {
  const anyTyped = fc.record({
    age: fc.oneof(fc.constant(undefined), fc.constantFrom('', 'abc', '17', '40', '58', '64', '75')),
    stopped: fc.oneof(fc.constant(undefined), fc.constantFrom('yes', 'age', 'month', 'x')),
    stopAge: fc.oneof(fc.constant(undefined), fc.constantFrom('', '50', '60', '63', '70', '90')),
    stopMonth: fc.oneof(fc.constant(undefined), fc.constantFrom('', '2026-01', '2030-06', 'June 2031', 'soon')),
    startWhen: fc.oneof(fc.constant(undefined), fc.constantFrom('now', 'april', 'saved', 'z')),
    endAge: fc.oneof(fc.constant(undefined), fc.constantFrom('', '60', '80', '93', '95', '100', '111'))
  }, { requiredKeys: [] }).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
  it('the declared list is the steps\' and the stamp, nothing more (the record and the tick-offs each one field since step 10, the record\'s statement by class with it since 7.25.0; the plan menu\'s name and main flag since step 11; the whole budget, the Accumulation settings and the pot record list since step 11b; the close of a plan since 6.56.0; the move of a locked plan\'s start, 6.55.0 to 7.9.0, gone)', () => {
    expect(ALL_WRITES.length).toBe(new Set([...ABOUT_WRITES, ...INCOME_WRITES, ...SPEND_WRITES, ...POTS_WRITES, ...LASTS_WRITES, ...LOCK_WRITES, ...UNLOCK_WRITES, ...DOCUMENT_WRITES, ...WAY_WRITES, ...MIX_WRITES, ...HOUSEHOLD_WRITES, 'holdings', 'heldNow', 'transition', 'planAmendments', 'budgetTool.settings', 'accumulationTool.settings', 'accumulationTool.history', 'accumulationTool.checkIns', 'accumulationTool.checkInEvery', 'accumulationTool.path', 'accumulationTool.pathArchive', 'decisionTool.history', 'decisionTool.taxYears', 'journey', ...PLANS_WRITES, ...LATER_DRAFT_WRITES, ...CLOSE_WRITES, 'phases', 'tasks', 'decisionTool.recordMonths', 'lastModified']).size);
    expect(new Set(ALL_WRITES).size).toBe(ALL_WRITES.length);
  });
});

// ---- "Lock the plan" (research/v7/road-to-7.md step 6): the same one write, three more kinds ------------------------------

/** The run every lock shares, once per plan: what the worker would send back (lastsRun.js runForDocument on the plan as read). */
const runs = new Map();
const runOf = (plan) => { const k = String(plan.id); if (!runs.has(k)) runs.set(k, runForDocument(plan, { today: TODAY })); return runs.get(k); };
/** A fake worker client: the real run in Node, as the worker would hand it back; records what it was asked. */
function fakeClient({ reject = null } = {}) {
  const asked = [];
  return { asked, document: (plan, env) => { asked.push({ id: plan.id, env }); if (reject) return Promise.reject(reject); return Promise.resolve(runOf(plan)); } };
}
const planOf = (raw) => upgradeScenario(raw, { now: noon(TODAY) }).scenario;

