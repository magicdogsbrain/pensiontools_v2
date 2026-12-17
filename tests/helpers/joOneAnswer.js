/**
 * Jo, made up for 7.29.0 (one answer on every page). Every figure is invented.
 *
 * Jo is 63, stopped work at the end of March 2026 and draws on the gilt ladder with rotation. Her plan's first tax year is
 * 2026/27. She locked it on 14 September 2026 on her pots as they were that day, recorded October and November, and opens
 * her pages on 11 December 2026. A final-salary pension is in payment; a lump sum is expected in a few years.
 *
 *   buildJo()          the plan, made through the app's own lock and month code (writes nothing)
 *   JO_FILE            tests/fixtures/one-answer/jo-locked-part-year.json, the plan as built (the tests read it)
 *   joPlan()           the fixture, read and brought up to date on JO_OPEN
 *   JO_OPEN, JO_TODAY  the day Jo opens her pages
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
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const JO_LOCK = new Date(2026, 8, 14, 12, 0, 0);
export const JO_LOCK_DAY = '2026-09-14';
export const JO_OPEN = new Date(2026, 11, 11, 12, 0, 0);
export const JO_TODAY = '2026-12-11';
export const JO_FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'jo-locked-part-year.json');

const at = (now, fn) => { vi.useFakeTimers({ toFake: ['Date'], now }); try { return fn(); } finally { vi.useRealTimers(); } };
const asRead = (raw, now) => upgradeScenario(upToDateSeed(raw, now), { now }).scenario;
const read = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));

/** Jo's plan before the lock: a saved plan's shape (fixture 13's), with Jo's own figures. */
export function joDraft(o = {}) {
  const { pension = JO_POTS.pension, isa = JO_POTS.isa, stopped = null } = o;
  const p = read('13-stopped-drawing-since');
  p.id = 'JoOneAnswer729'; p.name = 'Jo'; p.planDetails = { ...p.planDetails, name: 'Jo’s plan', description: 'Stopped work in March 2026' }; p.isActive = true;
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const steps = [{ fromAge: 63, amount: 27800 }, { fromAge: 72, amount: 24000 }, { fromAge: 82, amount: 21000 }];
  const s = {
    ...p.stressTool.settings,
    currentAge: 63, currentAgeAsOf: '2026-09-10', shapeAgeNow: 63, retired: true, retireAge: null, firstTaxYear: 2026,
    duration: 29, equityMin: pension.equity, bondMin: pension.bond, cashTarget: pension.cash, isaBalance: isa,
    baseSalary: steps[0].amount, incomeShape: 'phases', incomeSteps: steps,
    spStartDate: '9 June 2029', spWeeklyAmount: 221.2,
    dbAmount: 5400, dbStartYear: 0, dbIndexation: 'lpi5',
    windfalls: [{ label: 'Money from a relative', amount: 30000, year: 3, wrapper: 'cash' }],
    strategyId: 'gilt-rotation', strategyParams: { cashYears: o.cashYears ?? 2, sippTotal: pension.equity + pension.bond + pension.cash, isaTotal: isa }
  };
  delete s.legacyFirstTaxYear; delete s.stoppedWork;
  if (stopped) s.stoppedWork = stopped;
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 63, duration: 29, baseSalary: steps[0].amount });
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2026 };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = [];
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  return p;
}

/** The lock from the Stress settings on the day (answers/plan/lock.js), as joHeld.js locks. */
function lockOn(plan, now, today) {
  return at(now, () => {
    const run = runForDocument(plan, { today });
    const P = lockPatch(plan, { now, run, entries: [] });
    if (!P.ok) throw new Error('the lock was refused: ' + JSON.stringify(P.errors || P.reason || P));
    return applyPatch(plan, P.patch);
  });
}

/** A month recorded from the platform view, as the Decision tool's Calculate and Save keep it. */
function withMonth(plan, typed, { now, month, paidAhead = false }) {   // `paidAhead`: "this month's payment has already been made" (the record dated a month on)
  return at(now, () => {
    const I = monthInputsOf(plan, { now });
    const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: false, byKind: true });
    if (split.problem) throw new Error(split.problem);
    const entered = enteredBlock('platform', typed, split);
    const key = '26/27';
    const taxYears = I.taxYears && I.taxYears[key] ? I.taxYears : { ...(I.taxYears || {}), [key]: { ...defaultTaxYearConfig(), startMonth: 4 } };
    const d = decideMonth(I, month, { equity: split.equity, bond: split.bond, cash: split.cash, isa: typed.isa || 0, ...(typed.isaTyped != null ? { isaTyped: typed.isaTyped } : {}), diversifier: split.diversifier, gia: 0 }, { entered, taxYears, byKind: true, paidAhead });
    const record = recordOf(d, I.settings);
    const h = Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
    return { ...plan, decisionTool: { ...plan.decisionTool, history: [...h.filter((r) => r.date !== record.date), record] } };
  });
}

/** The pots Jo typed on the day she locked (her pension by kind, and her ISA). */
export const JO_POTS = Object.freeze({ pension: Object.freeze({ equity: 22000, bond: 131000, cash: 24000 }), isa: 9000 });

export function buildJo(o = {}) {
  const pension = o.pension || JO_POTS.pension;
  const total = pension.equity + pension.bond + pension.cash;
  let p = lockOn(asRead(joDraft(o), JO_LOCK), JO_LOCK, JO_LOCK_DAY);
  p = withMonth(p, { total: total - 2900, cash: pension.cash - 1900, isa: (o.isa ?? JO_POTS.isa) + 40 }, { now: new Date(2026, 9, 29, 12, 0, 0), month: '2026-10' });
  p = withMonth(p, { total: total - 5600, cash: pension.cash - 3800, isa: (o.isa ?? JO_POTS.isa) + 90 }, { now: new Date(2026, 10, 27, 12, 0, 0), month: '2026-11' });
  return p;
}

export function joPlan() { return asRead(JSON.parse(readFileSync(JO_FILE, 'utf8')), JO_OPEN); }
export { at, asRead, lockOn, withMonth as recordMonth };
