/**
 * Kim, made up for 7.32.0 (a lock priced from the day it is made). Every figure is invented; this Kim is not the Kim of
 * tests/fixtures/kimAndSam.js.
 *
 * Kim is 64 and stopped work in April 2026. Her plan's first tax year is 2026/27; it draws on the full index-linked gilt ladder,
 * £24,000 a year before tax, to age 92. She locked it on 6 April 2026, recorded April to November, unlocked it on 14 December
 * 2026, said what she holds that morning, and locks it again at noon: four payments of 2026/27 are left (December to March).
 *
 *   kimBeforeLock({ pension })   her plan on 14 December, unlocked, read as the app reads it (months recorded, what she holds said)
 *   lockKim(plan, now)           the lock from the Stress settings (answers/plan/lock.js on lastsRun.js runForDocument): { P, run, plan }
 *   kimMonth(plan, typed, { now, month })   a month recorded from the platform view, as the Decision tool keeps it
 *   KIM_LOCK, KIM_TODAY          noon on 14 December 2026, and its day
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, asRead } from './joOneAnswer.js';
import { runForDocument } from '../../src/answers/plan/lastsRun.js';
import { lockPatch, unlockPatch, applyPatch } from '../../src/answers/plan/lock.js';
import { monthInputsOf, decideMonth, recordOf } from '../../src/services/MonthDecision.js';
import { splitFromPlatform, enteredBlock } from '../../src/services/MonthlyEntry.js';
import { defaultTaxYearConfig } from '../../src/models/TaxYear.js';
import { typedHeldPatch } from '../../src/services/HeldToday.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';

export const KIM_FIRST_LOCK = new Date(2026, 3, 6, 12, 0, 0);
export const KIM_UNLOCK = new Date(2026, 11, 14, 9, 0, 0);
export const KIM_SAID = new Date(2026, 11, 14, 10, 0, 0);
export const KIM_LOCK = new Date(2026, 11, 14, 12, 0, 0);
export const KIM_TODAY = '2026-12-14';
const read = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** Kim's plan before her first lock: a saved plan's shape (fixture 13's), with Kim's own figures. */
export function kimDraft({ pension = { bond: 560000, cash: 48000 } } = {}) {
  const p = read('13-stopped-drawing-since');
  p.id = 'KimLockFromTheDay732'; p.name = 'Kim'; p.planDetails = { ...p.planDetails, name: 'Kim’s plan', description: 'Stopped work in April 2026' }; p.isActive = true;
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const s = {
    ...p.stressTool.settings,
    currentAge: 64, currentAgeAsOf: '2026-04-01', shapeAgeNow: 64, retired: true, retireAge: null, firstTaxYear: 2026, stoppedWork: '2026-04',
    duration: 28, equityMin: 0, bondMin: pension.bond, cashTarget: pension.cash, diversifierStart: 0, isaBalance: 0, taxableStart: 0,
    baseSalary: 24000, incomeShape: 'phases', incomeSteps: [{ fromAge: 64, amount: 24000 }], spStartDate: '2028-11-20', spWeeklyAmount: 0, statePension: 0,
    dbAmount: 0, windfalls: [], extraIncomes: [], extraWithdrawals: [],
    strategyId: 'full-il-gilt', strategyParams: { cashYears: 2, sippTotal: pension.bond + pension.cash, isaTotal: 0 }
  };
  delete s.legacyFirstTaxYear;
  s.targetSchedule = Array(29).fill(24000);
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2026 };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = [];
  p.decisionTool.taxYears = {};
  return p;
}

export function lockKim(plan, now = KIM_LOCK) {
  return at(now, () => {
    const run = runForDocument(plan, { today: dayOf(now) });
    const P = lockPatch(plan, { now, run, entries: [] });
    return { P, run, plan: P.ok ? asRead(applyPatch(plan, P.patch), now) : plan };
  });
}

export function kimMonth(plan, typed, { now, month }) {
  return at(now, () => {
    const I = monthInputsOf(plan, { now });
    const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: false, byKind: true });
    if (split.problem) throw new Error(split.problem);
    const entered = enteredBlock('platform', typed, split);
    const key = '26/27';
    const taxYears = I.taxYears && I.taxYears[key] ? I.taxYears : { ...(I.taxYears || {}), [key]: { ...defaultTaxYearConfig(), startMonth: 4, yearSetupComplete: true, confirmedSalary: 24000 } }   // set up in April, as a person recording from April has;
    const d = decideMonth(I, month, { equity: split.equity, bond: split.bond, cash: split.cash, isa: typed.isa || 0, diversifier: split.diversifier, gia: 0 }, { entered, taxYears, byKind: true });
    const record = recordOf(d, I.settings);
    const h = Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
    return { plan: asRead({ ...plan, decisionTool: { ...plan.decisionTool, taxYears, history: [...h.filter((r) => r.date !== record.date), record] } }, now), record, decision: d };
  });
}

/**
 * Kim on the morning of 14 December: locked in April, April to November recorded (each month's pots after the month before's
 * payment), unlocked, and what her pension holds said that morning (`pension` { bonds, cash }), as the Settings pots write it.
 */
export function kimBeforeLock({ pension = { bonds: 518000, cash: 22000 } } = {}) {
  let { plan, P } = lockKim(asRead(kimDraft(), KIM_FIRST_LOCK), KIM_FIRST_LOCK);
  if (!P.ok) throw new Error('Kim’s first lock was refused: ' + JSON.stringify(P.errors));
  let total = 608000, cash = 48000;
  for (let m = 4; m <= 11; m++) {
    plan = kimMonth(plan, { total, cash, isa: 0 }, { now: new Date(2026, m - 1, 20, 12), month: '2026-' + String(m).padStart(2, '0') }).plan;
    total -= 2000; cash -= 2000;
  }
  const U = at(KIM_UNLOCK, () => unlockPatch(plan, { now: KIM_UNLOCK }));
  if (!U.ok) throw new Error('Kim’s unlock was refused');
  plan = asRead(applyPatch(plan, U.patch), KIM_UNLOCK);
  // what she holds, typed into Settings on a plan that has stopped and is not locked (7.26.0: HeldToday.typedHeldPatch)
  const typed = at(KIM_SAID, () => {
    const s = { ...effectiveStressSettings(plan, { now: KIM_SAID }), equityMin: 0, bondMin: pension.bonds, cashTarget: pension.cash, diversifierStart: 0 };
    return { s, patch: typedHeldPatch(plan, s, { now: KIM_SAID }) };
  });
  plan = asRead({ ...plan, ...typed.patch, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, bondMin: pension.bonds, cashTarget: pension.cash, equityMin: 0, strategyParams: { ...plan.stressTool.settings.strategyParams, sippTotal: pension.bonds + pension.cash } } } }, KIM_SAID);
  return plan;
}
