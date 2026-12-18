/**
 * Sam, made up for the round "a plan locked again keeps its steps' worth". Every figure is invented; this Sam is not the Sam
 * of tests/helpers/samMove.js or of the walks.
 *
 * Sam stopped work in March 2026 at 60 and draws on the full index-linked gilt ladder (or, `way`, another way). The plan's
 * first tax year is 2026/27: one income step of £24,000 a year before tax (every pound taxed: the tax-free cash was taken
 * before), to age 90. Sam locked it on 14 April 2026 and set each tax year up in April on the plan's own figure, entering a
 * different price rise for each (3% for 2026/27, 5% for 2027/28, 2% for 2028/29, 6% for 2029/30, 4% for 2030/31, 1.5% for
 * 2031/32), recording May of each. On 20 March 2030 (tax year 2029/30, the plan's fourth tax year after its first) Sam
 * unlocked it, set the step to £27,000 a year and locked it again that day.
 *
 *   SAM_RISES                      the price rise entered for each tax year
 *   samDraft({ way, currentAge })  the plan before the first lock (a saved plan's shape: fixture 13's); `currentAge` the age on
 *                                  1 April 2026 (60; 59 makes the saved first year's age, 60, the one worked out from it: 7.44.0)
 *   samFirstLocked({ way })        locked on 14 April 2026, 2026/27 to 2029/30 set up and May of each recorded
 *   samRelocked({ way })           unlocked and locked again on 20 March 2030 with the step at £27,000
 *   samSetUp(plan, key, now)       a tax year set up in April on the plan's own figure (answers/plan/month.js taxYearPatch),
 *                                  the price rise entered as SAM_RISES says
 *   samRecord(plan, month, now)    a month recorded as the plan sets it out (the Decision tool's own month)
 *   samOn(day)                     the plan as read on a day: relocked, every April up to it set up, each May recorded
 *   samPlan(day, { way, relock, step })  the same with the day of the second lock (null: never locked again) and its step
 *   SAM_FIRST_LOCK, SAM_UNLOCK, SAM_RELOCK
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, asRead, lockOn } from './joOneAnswer.js';
import { unlockPatch, applyPatch } from '../../src/answers/plan/lock.js';
import { taxYearPatch } from '../../src/answers/plan/month.js';
import { monthInputsOf, decideMonth, recordOf } from '../../src/services/MonthDecision.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';

export const SAM_FIRST_LOCK = new Date(2026, 3, 14, 12, 0, 0);
export const SAM_UNLOCK = new Date(2030, 2, 20, 9, 0, 0);
export const SAM_RELOCK = new Date(2030, 2, 20, 12, 0, 0);
export const SAM_STEP = 24000, SAM_STEP_AGAIN = 27000;
export const SAM_POTS = Object.freeze({ bond: 640000, cash: 60000 });
/** The price rise entered for each tax year ('26/27' the rise from 2026/27 to 2027/28, as the chain reads it). */
export const SAM_RISES = Object.freeze({ '26/27': 0.03, '27/28': 0.05, '28/29': 0.02, '29/30': 0.06, '30/31': 0.04, '31/32': 0.015 });
const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const read = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
const keyOf = (Y) => String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');

function withSteps(s, amount) {
  const steps = [{ fromAge: 60, amount }];
  s.baseSalary = amount; s.incomeShape = 'phases'; s.incomeSteps = steps;
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 60, duration: 30, baseSalary: amount });
  return s;
}

export function samDraft({ way = 'full-il-gilt', currentAge = 60 } = {}) {
  const p = read('13-stopped-drawing-since');
  p.id = 'SamRelockSteps'; p.name = 'Sam'; p.planDetails = { ...p.planDetails, name: 'Sam’s plan', description: 'Stopped work in March 2026' }; p.isActive = true;
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const s = {
    ...p.stressTool.settings,
    currentAge, currentAgeAsOf: '2026-04-01', shapeAgeNow: 60, retired: true, retireAge: null, firstTaxYear: 2026, stoppedWork: '2026-03',
    duration: 30, equityMin: way === 'pots-and-valves' ? 300000 : 0, bondMin: way === 'pots-and-valves' ? 340000 : SAM_POTS.bond, cashTarget: SAM_POTS.cash, diversifierStart: 0,
    isaBalance: 0, taxableStart: 0, accessMethod: 'drawdown',
    spStartDate: '10 May 2033', spWeeklyAmount: 230, statePension: 0, dbAmount: 0, windfalls: [], extraIncomes: [], extraWithdrawals: [],
    strategyId: way, strategyParams: way === 'pots-and-valves' ? {} : { cashYears: 2, sippTotal: SAM_POTS.bond + SAM_POTS.cash, isaTotal: 0 }
  };
  delete s.legacyFirstTaxYear;
  withSteps(s, SAM_STEP);
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2026, accessMethod: 'drawdown' };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = [];
  p.decisionTool.taxYears = {};
  return p;
}

export function samSetUp(plan, key, now) {
  return at(now, () => {
    const rise = SAM_RISES[key];
    const month = dayOf(now).slice(0, 7);
    const P = taxYearPatch(plan, { 'mo.month': month, ...(rise != null ? { 'ty.cpi': String(rise * 100) } : {}) }, { today: dayOf(now) });
    if (!P.ok) throw new Error('Sam’s set-up of ' + key + ' was refused: ' + P.problem);
    return asRead(applyPatch(plan, P.patch), now);
  });
}

export function samRecord(plan, month, now) {
  return at(now, () => {
    const I = monthInputsOf(plan, { now });
    const h = Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
    const last = h.length ? h[h.length - 1] : null;
    const bond = last ? +last.bond : +plan.stressTool.settings.bondMin, cash = last ? +last.cash : +plan.stressTool.settings.cashTarget, equity = last ? +last.equity || 0 : +plan.stressTool.settings.equityMin || 0;
    const d = decideMonth(I, month, { equity, bond, cash, isa: 0, diversifier: 0, gia: 0 }, { taxYears: I.taxYears });
    const record = recordOf(d, I.settings);
    return asRead({ ...plan, decisionTool: { ...plan.decisionTool, history: [...h.filter((r) => r.date !== record.date), record] } }, now);
  });
}

const april = (Y) => new Date(Y, 3, 20, 12, 0, 0), may = (Y) => new Date(Y, 4, 20, 12, 0, 0);

/** Unlocked three hours before `when`, the step set to `step`, and locked again at `when`. */
function lockedAgain(plan, when, step) {
  const off = new Date(when.getTime() - 3 * 3600 * 1000);
  const U = at(off, () => unlockPatch(plan, { now: off }));
  if (!U.ok) throw new Error('Sam’s unlock was refused');
  let p = asRead(applyPatch(plan, U.patch), off);
  p = { ...p, stressTool: { ...p.stressTool, settings: withSteps({ ...p.stressTool.settings }, step) } };
  return asRead(lockOn(asRead(p, when), when, dayOf(when)), when);
}

/**
 * Sam's plan as read on `day`: locked on 14 April 2026, each April up to the day set up and each May recorded, and — `relock`,
 * a day, or null for none — unlocked and locked again that day with the step at `step`.
 */
export function samPlan(day, { way = 'full-il-gilt', relock = SAM_RELOCK, step = SAM_STEP_AGAIN, currentAge = 60 } = {}) {
  let p = asRead(lockOn(asRead(samDraft({ way, currentAge }), SAM_FIRST_LOCK), SAM_FIRST_LOCK, dayOf(SAM_FIRST_LOCK)), SAM_FIRST_LOCK);
  let again = !relock;
  for (let Y = 2026; april(Y) <= day; Y++) {
    if (!again && relock < april(Y)) { p = lockedAgain(p, relock, step); again = true; }
    p = samSetUp(p, keyOf(Y), april(Y));
    if (!again && relock < may(Y) && relock <= day) { p = lockedAgain(p, relock, step); again = true; }
    if (may(Y) <= day) p = samRecord(p, Y + '-05', may(Y));
  }
  if (!again && relock <= day) p = lockedAgain(p, relock, step);
  return asRead(p, day);
}

export function samFirstLocked({ way = 'full-il-gilt' } = {}) {
  return samPlan(may(2029), { way, relock: null });
}

export function samRelocked({ way = 'full-il-gilt', step = SAM_STEP_AGAIN } = {}) {
  return samPlan(SAM_RELOCK, { way, step });
}

/** Relocked, then every April from 2030 up to `day` set up and each May recorded (the day itself not recorded past it). */
export function samOn(day, { way = 'full-il-gilt' } = {}) {
  return samPlan(day, { way });
}
