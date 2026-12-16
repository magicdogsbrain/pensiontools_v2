/**
 * A fact put right on a locked plan, signed in, through the REAL repositories and FirestoreService with Firestore replaced by an
 * in-memory one (the harness of tests/wayChangeStore.test.js). Both guards are asked: the save function (against the plan as
 * this tab loaded it) and the store (against the plan as stored, read just before the write). Made-up plans only (Jo, a locked
 * gilt ladder with rotation; 02, a draft; 18, a closed plan).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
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

import { invalidateScenarioCache, getActiveScenarioAsync, getActiveScenarioAsStored, saveActiveFactChange } from '../src/storage/ScenarioRepository.js';
import { getStressSettingsAsync, invalidateStressCache, timingPinSettled } from '../src/storage/StressRepository.js';
import { getDecisionSettingsAsync, decisionSettingsChecksum, invalidateCache as invalidateDecisionCache } from '../src/storage/DecisionRepository.js';
import { PLAN_LOCKED_CODE } from '../src/services/LockedPlanGuard.js';
import { saveScenario } from '../src/firebase/FirestoreService.js';
import { factChangePatch, factLogOf, FACT_LOG } from '../src/services/FactChange.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';

const PATH = 'users/u1/scenarios/p1';
const fixture = (name) => { const { id, ...p } = JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')); return p; };
const fresh = () => { invalidateScenarioCache(); invalidateStressCache(); invalidateDecisionCache(); };
const storedPlan = () => fs.clone(fs.state.docs.get(PATH));
const writesTo = () => fs.state.calls.filter((c) => c.path === PATH && (c.op === 'updateDoc' || c.op === 'setDoc'));
const AT = '2026-12-14T12:00:00.000Z';
const LATER = '2026-12-20T12:00:00.000Z';
const PAID = { dbAmount: 4080, dbStartYear: 0, dbStartAge: 63, dbIndexation: 'lpi5', dbInPayment: true };

async function open(plan) {
  fs.state.docs = new Map([[PATH, upToDateSeed({ ...plan, isActive: true })]]);
  fs.state.calls = []; fs.state.failGetDoc = false;
  fresh();
  await getActiveScenarioAsync(); await getStressSettingsAsync(); await getDecisionSettingsAsync(); await timingPinSettled();
  fs.state.calls = [];
}
const kept = (p) => ({ history: JSON.stringify(p.decisionTool.history), taxYears: JSON.stringify(p.decisionTool.taxYears), decision: JSON.stringify(p.decisionTool.settings), checksum: decisionSettingsChecksum(p.decisionTool.settings), planOfRecord: JSON.stringify(p.decisionTool.planOfRecord), planDocument: JSON.stringify(p.planDocument), strategy: JSON.stringify(p.strategy) });
async function changeOnTab(kind, values, at = AT) { const asLoaded = await getActiveScenarioAsStored(); return factChangePatch(asLoaded, { kind, values, at, defaults: getDefaultStressSettings() }); }
async function storeSays(data) { const before = JSON.stringify(storedPlan()); try { await saveScenario('p1', data); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? 'refused' : 'error ' + e.message; } finally { fs.state.docs.set(PATH, JSON.parse(before)); } }
async function tabSays(data) { const before = JSON.stringify(storedPlan()); try { await saveActiveFactChange(data); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? (e.fromStore ? 'refused by the store only' : 'refused') : 'error ' + e.message; } finally { fs.state.docs.set(PATH, JSON.parse(before)); fresh(); await getActiveScenarioAsync(); } }

beforeEach(() => { fs.state.docs = new Map(); fs.state.calls = []; fs.state.failGetDoc = false; fresh(); });

describe('signed in: Jo says her final-salary pension is already being paid', () => {
  it('ONE write: the stored plan has the fact and one entry; records, Decision settings, plan document and strategy untouched', async () => {
    await open(fixture('facts-jo-final-salary'));
    const before = storedPlan();
    const w = await changeOnTab('finalSalary', PAID);
    expect(w.ok).toBe(true);
    await saveActiveFactChange(w.patch);
    expect(writesTo().length).toBe(1);
    expect(Object.keys(writesTo()[0].data).filter((k) => k !== 'lastModified').sort()).toEqual(['factLog', 'stressTool.settings']);
    const after = storedPlan();
    expect(after.stressTool.settings.dbInPayment).toBe(true);
    expect(after.stressTool.settings.dbStartYear).toBe(0);
    expect(factLogOf(after)).toHaveLength(1);
    expect(kept(after)).toEqual(kept(before));
    fresh();
    expect((await getStressSettingsAsync()).dbInPayment).toBe(true);
  });

  it('a page that loaded the plan before the change cannot put the old value back', async () => {
    await open(fixture('facts-jo-final-salary'));
    const oldCopy = await getActiveScenarioAsStored();
    await saveActiveFactChange((await changeOnTab('finalSalary', PAID)).patch);
    const stored = storedPlan();
    fs.state.calls = [];
    expect(await storeSays({ 'stressTool.settings': oldCopy.stressTool.settings })).toBe('refused');
    const stale = factChangePatch(oldCopy, { kind: 'finalSalary', values: { dbAmount: 5000 }, at: LATER, defaults: getDefaultStressSettings() });
    expect(await storeSays(stale.patch)).toBe('refused');
    expect(writesTo().length).toBe(0);
    expect(JSON.stringify(storedPlan())).toBe(JSON.stringify(stored));
  });

  it('the tab and the store refuse alike: no entry, two kinds, a key riding along, an edited entry', async () => {
    await open(fixture('facts-jo-final-salary'));
    const w = await changeOnTab('finalSalary', PAID);
    const { [FACT_LOG]: _l, ...noLog } = w.patch;
    const two = { ...w.patch, 'stressTool.settings': { ...w.patch['stressTool.settings'], spWeeklyAmount: 240 } };
    const along = { ...w.patch, planDocument: { note: 'x' } };
    for (const data of [noLog, two, along]) {
      expect(await storeSays(data)).toBe('refused');
    }
    for (const data of [two, along]) expect(await tabSays(data)).toBe('refused');
    expect(await tabSays(noLog)).toBe('refused');
    await saveActiveFactChange(w.patch);
    expect(await storeSays({ [FACT_LOG]: [] })).toBe('refused');
    expect(await storeSays({ [FACT_LOG]: [{ ...factLogOf(storedPlan())[0], now: {} }] })).toBe('refused');
  });

  it('a plan not locked: no entry is written (its settings form saves the boxes as ever); a closed plan: refused', async () => {
    await open(fixture('02-pnv-draft'));
    const w = await changeOnTab('otherIncome', { other: 1500 });
    expect(w.ok).toBe(true);
    expect(await tabSays(w.patch)).toBe('refused');
    expect(await storeSays(w.patch)).toBe('refused');
    expect(await storeSays({ 'stressTool.settings': { ...storedPlan().stressTool.settings, other: 1500 } })).toBe('written');
    await open(fixture('18-moved-to-new-plan'));
    const c = await changeOnTab('otherIncome', { other: 1500 });
    expect(await tabSays(c.patch)).toBe('refused');
    expect(await storeSays(c.patch)).toBe('refused');
  });
});
