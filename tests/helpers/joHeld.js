/**
 * Made-up people for 7.28.0 (the Review tests what you hold beside what your plan holds). Every figure is invented.
 *
 *   joPlan()                 Jo, 63, the gilt ladder with rotation, locked on the corpus's clock (30 September 2026), drawing
 *   withMonth(plan, typed)   the September 2026 month recorded from the platform view by kind ({ total, cash, shares, other })
 *   samPlan()                Sam, the full gilt ladder, not locked, work stopped, a statement of what is held newer than any record
 *   patPlan()                Pat, the schedule bought up front ('floor-the-schedule'), locked, a month recorded with shares
 *   workerRun(settings, now, held)   the engine worker's 'strategy' job, in Node
 *   reviewPage(plan, o)      the Review installed on a made-up page with a fake worker running the real engine
 * Only modules 7.27.0 has too are imported here, so the identity test can run this file on that release's tree
 * (tests/helpers/joHeldSides.js reads the Review's sides with this release's modules).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';
import { upgradeScenario } from '../../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './upToDateSeed.js';
import { runForDocument } from '../../src/answers/plan/lastsRun.js';
import { lockPatch, applyPatch } from '../../src/answers/plan/lock.js';
import { monthInputsOf, decideMonth, recordOf } from '../../src/services/MonthDecision.js';
import { splitFromPlatform, enteredBlock } from '../../src/services/MonthlyEntry.js';
import { defaultTaxYearConfig } from '../../src/models/TaxYear.js';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { enginePlanOf } from '../../src/reading/gather.js';

export const JO_NOW = new Date(2026, 8, 30, 12, 0, 0);
export const JO_TODAY = '2026-09-30';
export const JO_MONTH = '2026-09';

const read = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
export const at = (now, fn) => { vi.useFakeTimers({ toFake: ['Date'], now }); try { return fn(); } finally { vi.useRealTimers(); } };
const asRead = (raw, now) => upgradeScenario(upToDateSeed(raw, now), { now }).scenario;

/** Jo's plan before the lock: stopped, drawing, on a ladder way, nothing recorded, 2026/27 set up. */
function joDraft(way = 'gilt-rotation') {
  const p = read('13-stopped-drawing-since');
  p.id = 'JoHeld728'; p.name = 'Jo'; p.planDetails.name = 'Jo’s plan'; p.isActive = true;
  p.stressTool.settings.strategyId = way;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey; delete p.strategy;
  p.decisionTool.history = [];
  delete p.holdings; delete p.heldNow;
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  return p;
}

/** The plan locked on the day, as the lock from the Stress settings writes it (answers/plan/lock.js). */
export function lockOn(plan, now = JO_NOW, today = JO_TODAY) {
  return at(now, () => {
    const run = runForDocument(plan, { today });
    const P = lockPatch(plan, { now, run, entries: [] });
    if (!P.ok) throw new Error('the lock was refused: ' + JSON.stringify(P.errors || P.reason || P));
    return applyPatch(plan, P.patch);
  });
}

export function joPlan(way = 'gilt-rotation') { return lockOn(asRead(joDraft(way), JO_NOW)); }

/** The month recorded from the platform view by kind, as the Decision tool's Calculate and Save keep it. */
export function withMonth(plan, typed, { now = JO_NOW, month = JO_MONTH } = {}) {
  return at(now, () => {
    const I = monthInputsOf(plan, { now });
    const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: false, byKind: true });
    if (split.problem) throw new Error(split.problem);
    const entered = enteredBlock('platform', typed, split);
    const key = '26/27';
    const taxYears = I.taxYears && I.taxYears[key] ? I.taxYears : { ...(I.taxYears || {}), [key]: { ...defaultTaxYearConfig(), startMonth: 4 } };
    const d = decideMonth(I, month, { equity: split.equity, bond: split.bond, cash: split.cash, isa: 0, diversifier: split.diversifier, gia: 0 }, { entered, taxYears, byKind: true });
    const record = recordOf(d, I.settings);
    const h = Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
    return { ...plan, decisionTool: { ...plan.decisionTool, history: [...h.filter((r) => r.date !== record.date), record] } };
  });
}

/** Sam: the full gilt ladder, not locked, work stopped; a statement of what is held, newer than any record. */
export function samPlan(pension = { shares: 90000, bonds: 240000, cash: 30000, other: 0 }, asOf = '2026-09-20') {
  const p = joDraft('full-il-gilt');
  p.id = 'SamHeld728'; p.name = 'Sam'; p.planDetails.name = 'Sam’s plan';
  p.heldNow = { from: 'typed', asOf, pension };
  return asRead(p, JO_NOW);
}

/** Pat: the schedule bought up front, locked, a month with shares recorded. */
export function patPlan() {
  return withMonth(lockOn(asRead({ ...joDraft('floor-the-schedule'), id: 'PatHeld728', name: 'Pat', planDetails: { name: 'Pat’s plan' } }, JO_NOW)), { total: 430000, cash: 20000, shares: 150000 });
}

/** The page's own run as the engine worker runs it (engineWorker 'strategy': enginePlanOf on the day, then the one test). */
export function workerRun(settings, now, held = null) {
  const p = enginePlanOf({ settings, now: now.toISOString() });
  const q = held ? { ...p, held } : p;
  return { p, r: stressTestStrategy(settings.strategyId, q) };
}

/**
 * The Review installed on one made-up page (src/ui/reviewUi.js), with a fake engine worker that runs what the real one runs
 * for the jobs the Review posts: 'strategy' (enginePlanOf on the job's day, `held` laid on the plan when given, the one
 * test), 'stressRow' (not tried here). `mcRuns` (optional) fewer futures for speed, on every run alike. Every job is kept.
 * Returns { win, doc, rv, text, jobs, done } once every run, the test on what is held included, is back.
 */
export async function reviewPage(plan, { now = JO_NOW, mcRuns = null, stride = null, saves = null, failHeld = false } = {}) {
  const { JSDOM } = await import('jsdom');
  const { installReview } = await import('../../src/ui/reviewUi.js');
  const dom = new JSDOM('<div id="reviewBody"></div>');
  const win = dom.window, doc = win.document;
  const jobs = [];
  const runInWorker = async (type, payload) => {
    jobs.push({ type, held: payload && payload.held ? payload.held : null, pensionDraw: payload && payload.pensionDraw ? payload.pensionDraw : null, settings: payload && payload.settings ? JSON.stringify(payload.settings) : null });
    if (type === 'stressRow') return { na: true };
    if (type !== 'strategy') throw new Error('not in this test: ' + type);
    if (failHeld && (payload.held || payload.pensionDraw)) throw new Error('the worker could not run it');
    const p = enginePlanOf({ settings: payload.settings, now: (payload.now || now.toISOString()) });
    if (mcRuns) p.mcRuns = mcRuns;
    if (stride) p.stride = stride;
    // as engineWorker's 'strategy' job: `held` and (7.30.0) `pensionDraw` laid on the engine's plan
    const q = payload.held || payload.pensionDraw ? { ...p, ...(payload.held ? { held: payload.held } : {}), ...(payload.pensionDraw ? { pensionDraw: payload.pensionDraw } : {}) } : p;
    return JSON.parse(JSON.stringify({ p, r: stressTestStrategy(payload.strategyId, q) }, (k, v) => (typeof v === 'function' ? undefined : v)));
  };
  const deps = {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], todayOf: () => now,
    strategyPlanFor: (s) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); if (mcRuns) p.mcRuns = mcRuns; if (stride) p.stride = stride; return p; },
    runInWorker, stressTestStrategy, names: {}, switchToTab: () => {}, showToast: () => {}, ...(saves || {})
  };
  installReview(win, doc, deps);
  vi.useFakeTimers({ toFake: ['Date'], now });
  try {
    await win.loadReviewUI();
    await settle(win);
  } finally { vi.useRealTimers(); }
  return { win, doc, rv: win._reviewState(), text: doc.getElementById('reviewBody').textContent.replace(/\s+/g, ' '), html: doc.getElementById('reviewBody').innerHTML, jobs };
}

/** Wait until the test on what is held is no longer out (the Review does not wait for it). */
export async function settle(win) {
  for (let i = 0; i < 2000; i++) {
    const rv = win._reviewState();
    const T = rv && rv.heldTest;
    if (!T || (T.state !== 'working' && !T.rerunning)) return;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error('the test on what is held never came back');
}
