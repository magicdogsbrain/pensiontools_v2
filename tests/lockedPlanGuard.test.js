/**
 * 6.20.2 — the lock guard's rules (src/services/LockedPlanGuard.js): which keys a locked plan may still change, the
 * one-off "Declining with age" rewrite, the unlock, what a tax-year save writes as a locked plan's settings, and the
 * same rules read against the plan as stored (a write from a tab that loaded the plan before it was locked elsewhere).
 */
import { describe, it, expect } from 'vitest';
import {
  PLAN_LOCKED_CODE, PLAN_LOCKED_MESSAGE, PlanLockedError, isPlanLockedError, LOCKED_BOOKKEEPING, UNLOCK_KEYS, DECLINING_BAKE_KEYS,
  isLockedSettings, changedKeys, isDecliningBake, isUnlock, lockedWriteRefusal, lockedSettingsToWrite,
  writeTouchesLockedParts, lockedPartsAfter, lockedPlanWriteRefusal, phaseWriteRefusal, writeNeedsGuard
} from '../src/services/LockedPlanGuard.js';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { FROZEN_WHEN_CLOSED } from '../src/services/PlanClosed.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';
import { TIMING_PIN_KEYS } from '../src/services/PlanTiming.js';
import { spendingSmileFactor } from '../src/services/SpendingModel.js';
import { decisionSettingsChecksum } from '../src/storage/DecisionRepository.js';

describe('the refusal', () => {
  it('says it plainly, and where the unlock is', () => {
    expect(PLAN_LOCKED_MESSAGE).toBe('This plan is locked: unlock it in Stress tester → Settings to change it.');
    const e = new PlanLockedError(['baseSalary']);
    expect(e).toBeInstanceOf(Error);
    expect(e.message).toBe(PLAN_LOCKED_MESSAGE);
    expect(e.code).toBe(PLAN_LOCKED_CODE);
    expect(e.keys).toEqual(['baseSalary']);
    expect(isPlanLockedError(e)).toBe(true);
    expect(isPlanLockedError(new Error('x'))).toBe(false);
    expect(isPlanLockedError(null)).toBe(false);
    expect(e.fromStore).toBe(false);
    const s = new PlanLockedError(['decision.baseSalary'], { fromStore: true });
    expect(s.fromStore).toBe(true);
    expect(s.message).toBe(PLAN_LOCKED_MESSAGE);   // the same plain words, whoever refused it
  });
});

describe('the named bookkeeping keys', () => {
  it('Stress: the timing pin, the out-of-date-draft answer, and the month work stopped with its "Leave it" (6.53.0) — nothing that sets a figure', () => {
    expect(LOCKED_BOOKKEEPING.stress).toEqual([...TIMING_PIN_KEYS, 'staleDraftDismissedFor', 'stoppedWork', 'stopMonthLeft']);
  });
  it('Decision: nothing but the unlock itself — not even the OLD cadence key inside the settings (it is in the checksum; the preference lives outside, at decisionTool.cadence)', () => {
    expect(LOCKED_BOOKKEEPING.decision).toEqual([]);
    expect(UNLOCK_KEYS).toEqual(['locked', 'unlockedAt', 'unlockCount']);
    const s = { baseSalary: 40000, equityMin: 1 };
    expect(decisionSettingsChecksum({ ...s, cadence: 'quarterly' })).not.toBe(decisionSettingsChecksum(s));   // why cadence is refused
  });
  it('lock and unlock never move the settings checksum (the reason the unlock may be written)', () => {
    const s = { baseSalary: 40000, equityMin: 1 };
    const sum = decisionSettingsChecksum(s);
    expect(decisionSettingsChecksum({ ...s, locked: true, lockedAt: 'a', lockedBy: 'b', unlockedAt: 'c', unlockCount: 2 })).toBe(sum);
  });
  it('isLockedSettings reads the planner\'s own flag', () => {
    expect(isLockedSettings({ locked: true })).toBe(true);
    expect(isLockedSettings({ locked: false })).toBe(false);
    expect(isLockedSettings({})).toBe(false);
    expect(isLockedSettings(undefined)).toBe(false);
  });
});

describe('changedKeys', () => {
  it('finds added, removed and changed keys; key order inside a value does not count', () => {
    expect(changedKeys({ a: 1, b: { x: 1, y: 2 } }, { a: 1, b: { y: 2, x: 1 } })).toEqual([]);
    expect(changedKeys({ a: 1, b: 2 }, { a: 1, c: 3 })).toEqual(['b', 'c']);
    expect(changedKeys({ a: [1, 2] }, { a: [2, 1] })).toEqual(['a']);
    expect(changedKeys({ a: null }, {})).toEqual(['a']);       // null is a value; absent is not
    expect(changedKeys({ a: undefined }, {})).toEqual([]);     // undefined is absent
    expect(changedKeys(undefined, { a: 1 })).toEqual(['a']);
  });
});

describe('lockedWriteRefusal', () => {
  const stored = { baseSalary: 40000, equityMin: 300000, locked: true };
  it('an unlocked plan: everything goes', () => {
    expect(lockedWriteRefusal('stress', { locked: false, stored, next: { baseSalary: 1 } })).toBeNull();
    expect(lockedWriteRefusal('decision', { locked: false, stored, next: {} })).toBeNull();
  });
  it('a locked plan: the same settings again go (a tax-year save re-writes them)', () => {
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored } })).toBeNull();
  });
  it('a locked plan: a plan setting is refused, with the keys it would change', () => {
    expect(lockedWriteRefusal('stress', { locked: true, stored, next: { ...stored, baseSalary: 1, equityMin: 2 } })).toEqual(['baseSalary', 'equityMin']);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, cadence: 'annual', baseSalary: 1 } })).toEqual(['baseSalary', 'cadence']);
  });
  it('a locked plan: the old cadence key inside the settings is refused like any other Decision setting (the preference is decisionTool.cadence, tests/drawCadence.test.js)', () => {
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, cadence: 'quarterly' } })).toEqual(['cadence']);
  });
  it('a locked plan: a bookkeeping key alone goes; a Stress key is not a Decision one', () => {
    expect(lockedWriteRefusal('stress', { locked: true, stored, next: { ...stored, firstTaxYear: 2027, retired: true } })).toBeNull();
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, locked: false, unlockedAt: 't', unlockCount: 1 } })).toBeNull();
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, firstTaxYear: 2027 } })).toEqual(['firstTaxYear']);
    expect(lockedWriteRefusal('stress', { locked: true, stored, next: { ...stored, cadence: 'annual' } })).toEqual(['cadence']);
  });
  it('a locked plan: the whole settings map replaced by the defaults is refused', () => {
    expect(lockedWriteRefusal('stress', { locked: true, stored, next: { equityMin: 250000 } })).toEqual(['baseSalary', 'equityMin', 'locked']);
  });
});

describe('the unlock: the only way the lock\'s own record changes on a locked plan', () => {
  const stored = { baseSalary: 40000, locked: true, lockedAt: '2026-09-01', lockedBy: 'record', unlockCount: 1, unlockedAt: '2026-08-01' };
  it('is the flag off, dated, and counted one more (PlanLock.unlockPlan)', () => {
    const unlock = { ...stored, locked: false, unlockedAt: '2026-10-02', unlockCount: 2 };
    expect(isUnlock(stored, unlock)).toBe(true);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: unlock })).toBeNull();
  });
  it('a copy that simply says "not locked" is not an unlock: a tab that loaded the plan before it was locked must not unlock it by saving', () => {
    const stale = { baseSalary: 40000, locked: false };
    expect(isUnlock(stored, stale)).toBe(false);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: stale })).toEqual(['locked', 'lockedAt', 'lockedBy', 'unlockCount', 'unlockedAt']);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, locked: false } })).toEqual(['locked']);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, locked: false, unlockedAt: 'x', unlockCount: 1 } })).toEqual(['locked', 'unlockedAt']);
  });
  it('while it stays locked, when and why it was locked, and how often it was unlocked, do not move', () => {
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, lockedAt: 'later' } })).toEqual(['lockedAt']);
    const { lockedBy, ...noReason } = stored;
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: noReason })).toEqual(['lockedBy']);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: { ...stored, unlockCount: 0 } })).toEqual(['unlockCount']);
  });
});

describe('the old "Declining with age" rewrite of the Decision copy', () => {
  const stored = { locked: true, spendingProfile: 'declining', targetSchedule: [40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000] };
  const baked = { ...stored, spendingProfile: 'flat', spendingMigratedFrom: 'declining', targetSchedule: stored.targetSchedule.map((v, y) => Math.round(v * spendingSmileFactor(y, 'declining'))) };
  it('exactly that rewrite goes through on a locked plan', () => {
    expect(isDecliningBake(stored, baked)).toBe(true);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: baked })).toBeNull();
    expect(DECLINING_BAKE_KEYS).toEqual(['targetSchedule', 'spendingProfile', 'spendingMigratedFrom']);
  });
  it('anything else dressed as it is refused', () => {
    const other = { ...baked, targetSchedule: baked.targetSchedule.map((v) => v + 1) };
    expect(isDecliningBake(stored, other)).toBe(false);
    expect(lockedWriteRefusal('decision', { locked: true, stored, next: other })).toEqual(DECLINING_BAKE_KEYS.slice().sort());
    expect(isDecliningBake({ ...stored, spendingProfile: 'flat' }, baked)).toBe(false);
    expect(lockedWriteRefusal('stress', { locked: true, stored, next: baked })).not.toBeNull();   // a Decision rewrite only
  });
});

describe('lockedSettingsToWrite (a tax-year save on a locked plan)', () => {
  const stored = { locked: true, baseSalary: 40000, cadence: 'monthly', b: { x: 1 } };
  it('writes the settings as stored, takes only the allowed changes, and names what it left out', () => {
    const next = { ...stored, cadence: 'quarterly', baseSalary: 1, extra: 2 };
    const w = lockedSettingsToWrite('decision', stored, next);
    expect(w.settings).toEqual(stored);
    expect(w.dropped).toEqual(['baseSalary', 'cadence', 'extra']);
    expect(w.settings).not.toBe(stored);
    expect(stored.cadence).toBe('monthly');   // the stored copy is not touched
  });
  it('the unlock is taken; a copy that only says "not locked" is not (the lock stays as stored)', () => {
    expect(lockedSettingsToWrite('decision', { locked: true, lockedBy: 'x' }, { locked: false, lockedBy: 'x', unlockedAt: 't', unlockCount: 1 }).settings)
      .toEqual({ locked: false, lockedBy: 'x', unlockedAt: 't', unlockCount: 1 });
    const w = lockedSettingsToWrite('decision', { locked: true, lockedBy: 'x' }, { locked: false });
    expect(w.settings).toEqual({ locked: true, lockedBy: 'x' });
    expect(w.dropped).toEqual(['locked', 'lockedBy']);
  });
  it('an allowed Stress key removed is removed', () => {
    expect(lockedSettingsToWrite('stress', { a: 1, staleDraftDismissedFor: 'x' }, { a: 1 }).settings).toEqual({ a: 1 });
  });
});

describe('the same rules against the plan AS STORED (FirestoreService.saveScenario, 6.20.2)', () => {
  // A tab or device that loaded the plan before it was locked elsewhere still thinks it is a draft. The store reads the
  // stored plan before every write (it already did, for the newer-version check) and applies these rules to it.
  const DEFAULTS = { equityMin: 250000, baseSalary: 30000, retired: null, firstTaxYear: null };
  const plan = {
    stressTool: { settings: { equityMin: 300000, baseSalary: 40000, retired: true, firstTaxYear: 2026 } },
    decisionTool: { settings: { baseSalary: 40000, locked: true, lockedAt: 't', lockedBy: 'first monthly entry' }, history: [{ date: '2026-09' }], taxYears: {} },
    strategy: { id: 'pots-and-valves', params: {} },
    planDocument: { version: 1 }
  };
  const draft = { ...plan, decisionTool: { ...plan.decisionTool, settings: { baseSalary: 40000 } } };

  it('a write to the draw-cadence preference (decisionTool.cadence) touches no guarded part, locked or not', () => {
    expect(writeTouchesLockedParts({ 'decisionTool.cadence': 'annual' })).toBe(false);
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.cadence': 'annual' }, DEFAULTS)).toBeNull();
  });
  it('which writes touch the guarded parts: the two settings maps (whole, or a key inside) and the strategy', () => {
    for (const k of ['stressTool', 'stressTool.settings', 'stressTool.settings.baseSalary', 'decisionTool', 'decisionTool.settings', 'decisionTool.settings.cadence', 'strategy', 'strategy.params'])
      expect(writeTouchesLockedParts({ [k]: 1 }), k).toBe(true);
    for (const k of ['decisionTool.history', 'decisionTool.taxYears', 'decisionTool.planOfRecord', 'planDocument', 'planDocumentArchive', 'holdings', 'journey', 'isActive', 'budgetTool.settings', 'accumulationTool.history', 'stressToolX'])
      expect(writeTouchesLockedParts({ [k]: 1 }), k).toBe(false);
    expect(writeTouchesLockedParts(null)).toBe(false);
  });

  it('reads a write as Firestore\'s updateDoc does: a dotted key is a path, a value replaces what is at it', () => {
    const after = lockedPartsAfter(plan, { 'stressTool.settings.baseSalary': 1, 'decisionTool.settings': { a: 1 }, strategy: { id: 'x' } });
    expect(after.stress).toEqual({ ...plan.stressTool.settings, baseSalary: 1 });
    expect(after.decision).toEqual({ a: 1 });
    expect(after.strategy).toEqual({ id: 'x' });
    expect(plan.stressTool.settings.baseSalary).toBe(40000);   // the stored plan is not touched
    expect(lockedPartsAfter(plan, { stressTool: { other: 1 } }).stress).toBeUndefined();
  });

  it('an unlocked plan, or a write that touches nothing guarded: no refusal', () => {
    expect(lockedPlanWriteRefusal(draft, { 'stressTool.settings': { baseSalary: 1 } }, DEFAULTS)).toBeNull();
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.history': [], planDocument: null, holdings: {} }, DEFAULTS)).toBeNull();
  });

  it('a locked plan: every form of a settings or strategy change is refused, the keys named by part', () => {
    expect(lockedPlanWriteRefusal(plan, { 'stressTool.settings': { ...plan.stressTool.settings, baseSalary: 77777 } }, DEFAULTS)).toEqual(['stress.baseSalary']);
    expect(lockedPlanWriteRefusal(plan, { 'stressTool.settings.equityMin': 1 }, DEFAULTS)).toEqual(['stress.equityMin']);
    expect(lockedPlanWriteRefusal(plan, { stressTool: { settings: { ...plan.stressTool.settings, equityMin: 1 } } }, DEFAULTS)).toEqual(['stress.equityMin']);
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.settings': { ...plan.decisionTool.settings, cadence: 'quarterly' } }, DEFAULTS)).toEqual(['decision.cadence']);
    expect(lockedPlanWriteRefusal(plan, { decisionTool: { history: [] } }, DEFAULTS)).toContain('decision.locked');   // the settings wiped
    expect(lockedPlanWriteRefusal(plan, { strategy: { id: 'floor-and-flex', params: {} } }, DEFAULTS)).toEqual(['strategy']);
    expect(lockedPlanWriteRefusal(plan, { 'strategy.params': { x: 1 } }, DEFAULTS)).toEqual(['strategy']);
  });

  it('a tab that thinks the plan is a draft saves its copy of the settings: the lock is not lifted by it', () => {
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.settings': { baseSalary: 40000 } }, DEFAULTS)).toEqual(['decision.locked', 'decision.lockedAt', 'decision.lockedBy']);
  });

  it('a locked plan: the named bookkeeping still goes — the plan\'s start pinned, the unlock, the same settings again', () => {
    expect(lockedPlanWriteRefusal(plan, { 'stressTool.settings': { ...plan.stressTool.settings, retireAge: null, staleDraftDismissedFor: 'x' } }, DEFAULTS)).toBeNull();
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.settings': { ...plan.decisionTool.settings, locked: false, unlockedAt: 'now', unlockCount: 1 } }, DEFAULTS)).toBeNull();
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.settings': JSON.parse(JSON.stringify(plan.decisionTool.settings)) }, DEFAULTS)).toBeNull();
  });

  it('a locked plan with no Stress settings saved reads the defaults: the plan\'s start pinned onto them goes; a figure does not', () => {
    const noStress = { ...plan, stressTool: undefined };
    expect(lockedPlanWriteRefusal(noStress, { 'stressTool.settings': { ...DEFAULTS, retired: false, firstTaxYear: 2027 } }, DEFAULTS)).toBeNull();
    expect(lockedPlanWriteRefusal(noStress, { 'stressTool.settings': { ...DEFAULTS, baseSalary: 1 } }, DEFAULTS)).toEqual(['stress.baseSalary']);
    // with no defaults to hand, nothing but bookkeeping can be told apart: refused, the safe way round
    expect(lockedPlanWriteRefusal(noStress, { 'stressTool.settings': { ...DEFAULTS, firstTaxYear: 2027 } })).not.toBeNull();
  });
});

/**
 * 7.10.0 (spec-7100 §1.2): the phases and the stored dismissals. A plan with a close keeps its `phases` as they were (the
 * close freezes them, closing ahead included); its `tasks` are not part of the record a close keeps. How often months are
 * recorded is outside the Decision settings: writable on a locked plan and on a closed one.
 */
describe('the phases, the dismissals and how often months are recorded (7.10.0)', () => {
  const NOW = new Date(2026, 9, 2, 12);
  const read = (name) => upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')), { now: NOW }).scenario;
  const CLOSED = read('18-moved-to-new-plan');      // closed at the end of March 2025
  const LOCKED = read('13-stopped-drawing-since');  // locked, months recorded, no close
  const DEFAULTS = getDefaultStressSettings();
  const PHASES = { of: 'x', review: { every: 'quarter' } };
  const TASKS = { of: 'x', dismissed: { 'month.record@2026-10': { at: '2026-10-02T12:00:00.000Z', until: '2026-11' } } };
  it('the close freezes `phases` (and every other frozen root, compared whole); never `tasks`', () => {
    expect(FROZEN_WHEN_CLOSED).toEqual(['decisionTool', 'holdings', 'heldNow', 'transition', 'planDocument', 'planDocumentArchive', 'flexibleAccess', 'planAmendments', 'phases', 'takingNow']);   // takingNow: 7.30.0, what you take, kept as it was when the plan closed
    expect(lockedPlanWriteRefusal(CLOSED, { phases: PHASES }, DEFAULTS)).toEqual(['phases']);
    expect(lockedPlanWriteRefusal(CLOSED, { 'phases.review.every': 'month' }, DEFAULTS)).toEqual(['phases']);
    expect(lockedPlanWriteRefusal(CLOSED, { tasks: TASKS }, DEFAULTS)).toBe(null);
    expect(writeNeedsGuard(CLOSED, { phases: PHASES })).toBe(true);
    expect(writeNeedsGuard(CLOSED, { tasks: TASKS })).toBe(false);
    // the same phases written again change nothing, so nothing is refused (as every frozen root)
    expect(lockedPlanWriteRefusal({ ...CLOSED, phases: PHASES }, { phases: JSON.parse(JSON.stringify(PHASES)) }, DEFAULTS)).toBe(null);
    // a closing plan (its close still to come) keeps its phases too
    const closing = { ...LOCKED, closedAt: '2027-03', nextPlanId: 'NextPlanAlex' };
    expect(lockedPlanWriteRefusal(closing, { phases: PHASES }, DEFAULTS)).toEqual(['phases']);
    expect(lockedPlanWriteRefusal(closing, { tasks: TASKS }, DEFAULTS)).toBe(null);
  });
  it('a locked plan (no close): the phases, the dismissals and how often months are recorded all go — the lock freezes none', () => {
    expect(lockedPlanWriteRefusal(LOCKED, { phases: PHASES, lastModified: 'now' }, DEFAULTS)).toBe(null);
    expect(lockedPlanWriteRefusal(LOCKED, { tasks: TASKS }, DEFAULTS)).toBe(null);
    expect(lockedPlanWriteRefusal(LOCKED, { 'decisionTool.recordMonths': false, lastModified: 'now' }, DEFAULTS)).toBe(null);
    expect(writeTouchesLockedParts({ 'decisionTool.recordMonths': true })).toBe(false);
  });
  it('how often months are recorded stays writable on a closed plan; its months after the close do not', () => {
    expect(lockedPlanWriteRefusal(CLOSED, { 'decisionTool.recordMonths': false }, DEFAULTS)).toBe(null);
    expect(lockedPlanWriteRefusal(CLOSED, { 'decisionTool.recordMonths': true, 'decisionTool.history': [...CLOSED.decisionTool.history, { date: '2025-05-12T19:00:00.000Z', monthlyNet: 1 }] }, DEFAULTS)).toEqual(['decisionTool.history']);
  });
  it('the new app\'s own rule (phaseWriteRefusal): phases on a plan with a close, the example or a plan shown as saved; tasks once the close has passed', () => {
    const at = new Date(2026, 9, 2, 12);
    const closing = { ...LOCKED, closedAt: '2026-12', nextPlanId: 'NextPlanAlex' };
    expect(phaseWriteRefusal(LOCKED, { phases: PHASES, lastModified: 'x' }, { now: at })).toBe(null);
    expect(phaseWriteRefusal(LOCKED, { tasks: TASKS }, { now: at })).toBe(null);
    expect(phaseWriteRefusal(closing, { phases: PHASES }, { now: at })).toEqual(['phases']);
    expect(phaseWriteRefusal(closing, { tasks: TASKS }, { now: at })).toBe(null);                  // lived on until it closes
    expect(phaseWriteRefusal(closing, { tasks: TASKS }, { now: new Date(2027, 0, 5, 12) })).toEqual(['tasks']);
    expect(phaseWriteRefusal(CLOSED, { phases: PHASES, tasks: TASKS }, { now: at })).toEqual(['phases', 'tasks']);
    expect(phaseWriteRefusal({ ...LOCKED, example: true }, { tasks: TASKS, phases: PHASES }, { now: at })).toEqual(['phases', 'tasks']);
    expect(phaseWriteRefusal(LOCKED, { 'tasks.dismissed': {} }, { now: at, readonly: true })).toEqual(['tasks.dismissed']);
    // every other key is left to its own list and the guard
    expect(phaseWriteRefusal(CLOSED, { planAmendments: [], 'decisionTool.recordMonths': true }, { now: at })).toBe(null);
  });
});
