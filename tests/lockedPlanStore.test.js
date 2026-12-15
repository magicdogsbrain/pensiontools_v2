/**
 * 6.20.2 (review) — the lock is checked against the plan AS STORED, signed in.
 *
 * The repositories check a tab's own copy of the plan, taken when it loaded. A tab or device that loaded the plan before
 * it was locked elsewhere (the first month recorded on the phone; a desktop tab left open) still thinks it is a draft.
 * FirestoreService.saveScenario already reads the stored plan before every write (the newer-version check, 6.15.0); the
 * same read now refuses a change to a locked plan's Stress or Decision settings or its strategy, whoever sends it.
 *
 * The REAL FirestoreService and repositories, with Firestore itself replaced by an in-memory one that records every call.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

const fs = vi.hoisted(() => {
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const state = { docs: new Map(), calls: [], failGetDoc: false };
  const setPath = (obj, path, value) => { const parts = path.split('.'); let cur = obj; for (let i = 0; i < parts.length - 1; i++) { if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {}; cur = cur[parts[i]]; } cur[parts[parts.length - 1]] = value; };
  const snap = (path) => ({ id: path.split('/').pop(), exists: () => state.docs.has(path), data: () => clone(state.docs.get(path)) });
  const api = {
    doc: (db, ...segs) => ({ path: segs.join('/') }),
    collection: (db, ...segs) => ({ path: segs.join('/') }),
    getDoc: async (ref) => { state.calls.push({ op: 'getDoc', path: ref.path }); if (state.failGetDoc) throw new Error('offline'); return snap(ref.path); },
    getDocs: async (coll) => { const found = [...state.docs.keys()].filter((k) => k.startsWith(coll.path + '/') && !k.slice(coll.path.length + 1).includes('/')); return { forEach: (fn) => found.forEach((k) => fn(snap(k))) }; },
    setDoc: async (ref, data) => { state.calls.push({ op: 'setDoc', path: ref.path, data: clone(data) }); state.docs.set(ref.path, clone(data)); },
    updateDoc: async (ref, data) => { state.calls.push({ op: 'updateDoc', path: ref.path, data: clone(data) }); if (!state.docs.has(ref.path)) throw new Error('not-found'); const cur = clone(state.docs.get(ref.path)); for (const [k, v] of Object.entries(data)) setPath(cur, k, clone(v)); state.docs.set(ref.path, cur); },
    addDoc: async () => { throw new Error('not used'); },
    deleteDoc: async (ref) => { state.docs.delete(ref.path); },
    writeBatch: () => { const ops = []; return { update: (ref, data) => ops.push(() => api.updateDoc(ref, data)), delete: (ref) => ops.push(() => api.deleteDoc(ref)), commit: async () => { for (const o of ops) await o(); } }; },
    query: (c) => c, where: () => null
  };
  return { state, api, clone };
});
vi.mock('firebase/firestore', () => fs.api);
vi.mock('../src/firebase/config.js', () => ({ db: {}, auth: null, app: null, default: {}, isFirebaseConfigured: () => true }));
vi.mock('../src/firebase/AuthService.js', () => {
  const user = { uid: 'u1', email: 'someone@example.invalid', emailVerified: true };
  return {
    getCurrentUser: () => user, isLoggedIn: () => true, isGuest: () => false, onAuthStateChange: () => () => {},
    enterGuestMode: () => user, leaveGuestMode: () => {}, initAuthStateListener: () => {}
  };
});

import { invalidateScenarioCache, getActiveScenarioAsync, activePlanLocked, setActiveStrategy, saveActiveJourney, archivePlanDocument, archivePlanOfRecord, saveActivePlanDocument } from '../src/storage/ScenarioRepository.js';
import { getStressSettingsAsync, saveStressSettings, invalidateStressCache, timingPinSettled } from '../src/storage/StressRepository.js';
import { getDecisionSettingsAsync, saveDecisionSettings, saveTaxYearConfig, decisionSettingsChecksum, invalidateCache as invalidateDecisionCache } from '../src/storage/DecisionRepository.js';
import { unlockPlan, lockPlanIfNeeded } from '../src/services/PlanLock.js';
import { budgetSpendingPatch } from '../src/services/BudgetToPlan.js';
import { defaultBudget } from '../src/services/BudgetModel.js';
import { PLAN_LOCKED_CODE, PLAN_LOCKED_MESSAGE } from '../src/services/LockedPlanGuard.js';
import { saveScenario } from '../src/firebase/FirestoreService.js';
import { TIMING_PIN_KEYS } from '../src/services/PlanTiming.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';   // a plan of an older shape as the account holds it once brought up to date (7.25.0)

const PATH = 'users/u1/scenarios/p1';
const fixture = (name) => { const { id, ...p } = JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')); return p; };
const fresh = () => { invalidateScenarioCache(); invalidateStressCache(); invalidateDecisionCache(); };
const storedPlan = () => fs.clone(fs.state.docs.get(PATH));
const frozen = () => { const p = storedPlan(); return { stress: JSON.stringify(p.stressTool && p.stressTool.settings), decision: JSON.stringify(p.decisionTool.settings), checksum: decisionSettingsChecksum(p.decisionTool.settings), strategy: JSON.stringify(p.strategy), history: JSON.stringify(p.decisionTool.history), taxYears: JSON.stringify(p.decisionTool.taxYears) }; };
const writesTo = () => fs.state.calls.filter((c) => c.path === PATH && (c.op === 'updateDoc' || c.op === 'setDoc'));

/** Open a plan as the app does on load (upgrade write-back, the timing pin), signed in. */
async function open(plan) {
  fs.state.docs = new Map([[PATH, upToDateSeed({ ...plan, isActive: true })]]);
  fs.state.calls = []; fs.state.failGetDoc = false;
  fresh();
  await getActiveScenarioAsync(); await getStressSettingsAsync(); await getDecisionSettingsAsync(); await timingPinSettled();
}

/** Another device records the first month: the stored plan is locked; this tab's copy is not told. */
function lockElsewhere() {
  const p = storedPlan();
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: true, lockedAt: '2026-10-02T07:30:00.000Z', lockedBy: 'first monthly entry' };
  p.decisionTool.history = [...(p.decisionTool.history || []), { date: '2026-10', taxYear: '26/27', sipp: 900000, settingsChecksum: decisionSettingsChecksum(p.decisionTool.settings) }];
  fs.state.docs.set(PATH, upToDateSeed(p));
  fs.state.calls = [];
}

beforeEach(() => { fs.state.docs = new Map(); fs.state.calls = []; fs.state.failGetDoc = false; fresh(); });

describe('signed in: a tab that loaded the plan before it was locked on another device', () => {
  it('Budget → "Use £X a month as my spending": refused by the stored plan, no write sent, not retried', async () => {
    await open(fixture('02-pnv-draft'));
    expect(await activePlanLocked()).toBe(false);
    lockElsewhere();
    const before = frozen();
    const st = await getStressSettingsAsync();
    const budget = { ...defaultBudget(61, 61), lines: [{ id: 'a', label: 'Food', annual: 7200, tier: 'essential' }] };
    const patch = budgetSpendingPatch(budget, st, 39000);
    await expect(saveStressSettings(patch)).rejects.toMatchObject({ code: PLAN_LOCKED_CODE, message: PLAN_LOCKED_MESSAGE });
    expect(writesTo()).toEqual([]);
    expect(fs.state.calls.filter((c) => c.op === 'getDoc' && c.path === PATH).length).toBe(1);   // a refusal is not a connection problem
    await expect(saveDecisionSettings({ baseSalary: 39000 })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    expect(writesTo()).toEqual([]);
    expect(frozen()).toEqual(before);
    expect(await activePlanLocked()).toBe(true);   // the tab dropped its old copy and reads the plan as stored
  });

  it('the reviewer\'s case: one figure saved from the old copy — refused; the stored figure stays', async () => {
    await open(fixture('02-pnv-draft'));
    lockElsewhere();
    const before = frozen();
    await expect(saveStressSettings({ baseSalary: 77777 })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    expect(storedPlan().stressTool.settings.baseSalary).not.toBe(77777);
    expect(frozen()).toEqual(before);
  });

  it('the strategy switch from the old copy: not written', async () => {
    await open(fixture('02-pnv-draft'));
    lockElsewhere();
    const before = frozen();
    await expect(setActiveStrategy('floor-and-flex', {})).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    expect(writesTo()).toEqual([]);
    expect(frozen()).toEqual(before);
  });

  it('a tax-year save from the old copy: the settings it carries would lift the lock — nothing is written, the lock stays', async () => {
    await open(fixture('02-pnv-draft'));
    lockElsewhere();
    const before = frozen();
    await expect(saveTaxYearConfig('27/28', { cpi: 0.031 })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    expect(writesTo()).toEqual([]);
    expect(storedPlan().decisionTool.settings.locked).toBe(true);
    expect(frozen()).toEqual(before);
  });

  it('writes that are not settings still go from that tab (the journey)', async () => {
    await open(fixture('02-pnv-draft'));
    lockElsewhere();
    const before = frozen();
    await saveActiveJourney([{ stage: 'drafting', label: 'x', at: '2026-10-02T00:00:00.000Z' }]);
    expect(writesTo().length).toBe(1);
    expect(frozen()).toEqual(before);
  });

  it('a failed read of the stored plan (offline) does not block a draft\'s save: the tab\'s own check stands, as before', async () => {
    await open(fixture('02-pnv-draft'));
    fs.state.failGetDoc = true;
    await saveStressSettings({ baseSalary: 12345 });
    expect(storedPlan().stressTool.settings.baseSalary).toBe(12345);
  });
});

describe('signed in: a closed plan (6.56.0) keeps its plan document and plan vs actual', () => {
  // A review of 6.56.0: the unlock archived the plan of record and the document first, and only its settings write was
  // refused — so pressing Unlock on a closed plan cleared both and then said it could not unlock.
  it('the unlock is refused before anything is written; the document, its versions and the plan of record stay', async () => {
    await open(fixture('18-moved-to-new-plan'));
    const doc = JSON.stringify(storedPlan().planDocument), por = JSON.stringify(storedPlan().decisionTool.planOfRecord);
    expect(JSON.parse(doc)).toBeTruthy(); expect(JSON.parse(por)).toBeTruthy();
    fs.state.calls = [];
    await expect(unlockPlan()).rejects.toMatchObject({ code: PLAN_LOCKED_CODE, closed: true });
    expect(writesTo()).toEqual([]);
    expect(JSON.stringify(storedPlan().planDocument)).toBe(doc);
    expect(JSON.stringify(storedPlan().decisionTool.planOfRecord)).toBe(por);
    expect(storedPlan().decisionTool.settings.locked).toBe(true);
  });
  it('the store refuses each of the unlock\'s archives and a new plan document on their own, from any route', async () => {
    await open(fixture('18-moved-to-new-plan'));
    const doc = JSON.stringify(storedPlan().planDocument);
    await expect(archivePlanDocument()).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    await expect(archivePlanOfRecord()).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    await expect(saveActivePlanDocument({ ...storedPlan().planDocument, createdAt: '2026-11-05T10:00:00.000Z' })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    expect(writesTo()).toEqual([]);
    expect(JSON.stringify(storedPlan().planDocument)).toBe(doc);
  });
});

describe('signed in: the bookkeeping a locked plan still makes passes the stored plan\'s check', () => {
  it('the plan\'s start read on load (nothing written: 7.12.0) passes the stored plan\'s check with the next save, on a locked plan with no Stress settings saved (it reads the defaults)', async () => {
    const plan = fixture('05-saver-committed');
    delete plan.stressTool;
    await open(plan);
    expect(storedPlan().stressTool).toBeUndefined();             // opening wrote nothing
    await saveStressSettings({});                                // the person's next save of the settings
    const saved = storedPlan().stressTool && storedPlan().stressTool.settings;
    expect(saved && typeof saved.retired).toBe('boolean');
    expect(storedPlan().decisionTool.settings.locked).toBe(true);
    const pinOnly = Object.keys(saved).filter((k) => saved[k] !== null && TIMING_PIN_KEYS.includes(k));
    expect(pinOnly.length).toBeGreaterThan(0);
  });

  it('the unlock, then the draft saves again', async () => {
    await open(fixture('05-saver-committed'));
    expect(await activePlanLocked()).toBe(true);
    await unlockPlan();
    expect(storedPlan().decisionTool.settings.locked).toBe(false);
    expect(storedPlan().decisionTool.settings.unlockCount).toBe(1);
    await saveStressSettings({ equityMin: 111000 });
    expect(storedPlan().stressTool.settings.equityMin).toBe(111000);
  });

  it('a recorded month\'s tax-year save on the locked plan, from a tab that knows it is locked', async () => {
    await open(fixture('05-saver-committed'));
    const before = frozen();
    await saveTaxYearConfig('27/28', { cpi: 0.031 });
    expect(storedPlan().decisionTool.taxYears['27/28'].cpi).toBe(0.031);
    expect({ ...frozen(), taxYears: null }).toEqual({ ...before, taxYears: null });
  });
});

describe('signed in: where a plan\'s pots belong is said on the copy in memory, never saved (6.50.0, PlanFromToday.js)', () => {
  // Fixture 13 (Alex, fictional): year 0 2024/25, locked in its year 0; read on 30 September 2026, its plan year 2.
  const NOW = new Date('2026-09-30T11:00:00.000Z');
  const alex = () => fixture('13-stopped-drawing-since');
  /** The same plan locked again in its plan year 2, five months in: the document its lock made says so. */
  const relocked = () => { const p = alex(); return { ...p, planDocument: { ...p.planDocument, pots: { ...p.planDocument.pots, asOfPlanYear: 2 }, timing: { ...p.planDocument.timing, planYearNow: 2, elapsedYears: 2, monthsIntoYear: 5 } } }; };
  const draft = () => { const p = alex(); return { ...p, decisionTool: { ...p.decisionTool, settings: { ...p.decisionTool.settings, locked: false } } }; };
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); });
  afterEach(() => { vi.useRealTimers(); });

  it('locked in its year 0: year 0 from the lock\'s month (it runs from year 0); locked in its year 2: that day; a draft past its year 0: today', async () => {
    // 7.12.0, the lead's ruling B: Alex was locked on 12 November 2024, in year 0 (2024/25), with no position recorded: its
    // pots are that day's, so year 0 pays from November (7 months of 2024/25 gone). Nothing is shifted (elapsedYears 0).
    await open(alex());
    expect((await getStressSettingsAsync()).potsAsOf).toEqual({ elapsedYears: 0, monthsIntoYear: 7 });
    await open(relocked());
    expect((await getStressSettingsAsync()).potsAsOf).toEqual({ elapsedYears: 2, monthsIntoYear: 5 });
    await open(draft());
    expect((await getStressSettingsAsync()).potsAsOf).toBe('today');
    await open(fixture('02-pnv-draft'));
    expect((await getStressSettingsAsync()).potsAsOf).toBe('today');   // 7.4.0: 02 says it stopped in June 2026, in its year 0
    await open(fixture('05-saver-committed'));
    expect((await getStressSettingsAsync()).potsAsOf).toBeUndefined();
  });

  it('a draft\'s save writes what was asked and never the position; the copy in memory keeps it', async () => {
    await open(draft());
    await saveStressSettings({ baseSalary: 27000 });
    const stored = storedPlan().stressTool.settings;
    expect(stored.baseSalary).toBe(27000);
    expect('potsAsOf' in stored).toBe(false);
    expect((await getStressSettingsAsync()).potsAsOf).toBe('today');
  });

  it('a save that moves year 0 behind today (the month work stopped, 6.51.0): the copy in memory is seen from today at once — the lock after it records that', async () => {
    const before = fixture('13-stopped-drawing-since');
    const nextApril = { ...before, decisionTool: { ...before.decisionTool, settings: { ...before.decisionTool.settings, locked: false } }, stressTool: { ...before.stressTool, settings: { ...before.stressTool.settings, firstTaxYear: 2027 } } };
    delete nextApril.planDocument;
    await open(nextApril);
    expect((await getStressSettingsAsync()).potsAsOf).toBeUndefined();          // year 0 next April: nothing lived
    await saveStressSettings({ stoppedWork: '2024-10', firstTaxYear: 2024 });
    expect((await getStressSettingsAsync()).potsAsOf).toBe('today');            // without a reload: the planner's lock reads this copy
    expect('potsAsOf' in storedPlan().stressTool.settings).toBe(false);
    await saveStressSettings({ firstTaxYear: 2027 });
    expect((await getStressSettingsAsync()).potsAsOf).toBeUndefined();          // and back
  });

  it('the first monthly record\'s lock (no document) records where the pots stood beside its flag; read back on load (6.51.0)', async () => {
    // A review of 6.51.0: working the position out from the lock's date would move plans locked under an earlier version.
    // The lock records it instead — and records nothing for a plan in its year 0 or before, as every lock until now.
    await open({ ...draft(), planDocument: null });
    const sumBefore = decisionSettingsChecksum(await getDecisionSettingsAsync());
    expect(await lockPlanIfNeeded('first monthly entry')).toBe(true);
    const ds = storedPlan().decisionTool.settings;
    expect(ds).toMatchObject({ locked: true, lockedBy: 'first monthly entry', lockedPosition: { elapsedYears: 2, monthsIntoYear: 5 } });
    expect(decisionSettingsChecksum(ds)).toBe(sumBefore);       // the lock's bookkeeping: no record reads as under other settings
    fresh(); await getActiveScenarioAsync();
    expect((await getStressSettingsAsync()).potsAsOf).toEqual({ elapsedYears: 2, monthsIntoYear: 5 });
    // unlocked, made to start next April, and locked again: the earlier position goes
    await unlockPlan();
    await saveStressSettings({ firstTaxYear: 2027 });
    expect(await lockPlanIfNeeded('first monthly entry')).toBe(true);
    expect(storedPlan().decisionTool.settings.lockedPosition).toBeNull();
    fresh(); await getActiveScenarioAsync();
    expect((await getStressSettingsAsync()).potsAsOf).toBeUndefined();
  });

  it('unlocked in this tab: a draft again, seen from today from then on, and nothing of it saved', async () => {
    await open(relocked());
    await unlockPlan();
    expect((await getStressSettingsAsync()).potsAsOf).toBe('today');
    expect('potsAsOf' in storedPlan().stressTool.settings).toBe(false);
  });
});

/**
 * 7.10.0 (spec-7100 §1.2): a to-do put off on the home writes `tasks` and nothing else — no stamp (`{ stamp: false }`), so an
 * open run's key, the order of "Your plans" and a "changed on" line stay as they were. Every other write is stamped as before.
 * The store refuses `phases` on a plan with a close, and never the dismissals of a plan lived on until it closes.
 */
describe('signed in: the stamp, and the phases on a plan with a close (7.10.0)', () => {
  const TASKS = { of: 'x', dismissed: { 'month.record@2026-10': { at: '2026-10-02T12:00:00.000Z', until: '2026-11' } } };
  it('{ stamp: false } leaves lastModified as stored: one updateDoc of exactly the data handed in', async () => {
    fs.state.docs = new Map([[PATH, upToDateSeed({ ...fixture('13-stopped-drawing-since'), lastModified: '2026-09-30T08:00:00.000Z' })]]);
    fs.state.calls = [];
    await saveScenario('p1', { tasks: TASKS }, { stamp: false });
    const w = writesTo();
    expect(w).toHaveLength(1);
    expect(w[0].data).toEqual({ tasks: TASKS });
    expect(storedPlan().lastModified).toBe('2026-09-30T08:00:00.000Z');
    // without the option: stamped, as every write always was
    await saveScenario('p1', { journey: [] });
    expect(Object.keys(writesTo()[1].data).sort()).toEqual(['journey', 'lastModified']);
    expect(storedPlan().lastModified).not.toBe('2026-09-30T08:00:00.000Z');
  });
  it('the store refuses `phases` on a closed plan and on one closing ahead, and lets the closing plan\'s dismissals through', async () => {
    fs.state.docs = new Map([[PATH, upToDateSeed(fixture('18-moved-to-new-plan'))]]);
    fs.state.calls = [];
    await expect(saveScenario('p1', { phases: { review: { every: 'month' } } })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE, keys: ['phases'] });
    expect(writesTo()).toHaveLength(0);
    fs.state.docs = new Map([[PATH, upToDateSeed({ ...fixture('13-stopped-drawing-since'), closedAt: '2099-12', nextPlanId: 'NextPlanAlex' })]]);
    await expect(saveScenario('p1', { phases: { review: { every: 'month' } } })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE, keys: ['phases'] });
    await saveScenario('p1', { tasks: TASKS }, { stamp: false });
    expect(storedPlan().tasks).toEqual(TASKS);
  });
});
