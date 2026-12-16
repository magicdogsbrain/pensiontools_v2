/**
 * 7.30.0 — what you take from your pension, kept and removed signed in, through the REAL repositories and FirestoreService
 * with Firestore replaced by an in-memory one (the harness of lockedPlanStore.test.js). The one key and nothing with it, on a
 * locked plan too; nothing on a closed plan. Both guards are asked: the tab's (against the plan as this tab loaded it) and the
 * store's (against the plan as stored, read just before the write); they give the same answer on each case. The guest store
 * asks the same store guard (FirestoreService.refuseIfStoredLocked). Made-up plans only (corpus 13: Pat, a locked full
 * ladder with recorded months; 02: a draft; 18: a closed plan).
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

import { invalidateScenarioCache, getActiveScenarioAsync, getActiveScenarioAsStored, saveActiveTakingNow, removeActiveTakingNow } from '../src/storage/ScenarioRepository.js';
import { getStressSettingsAsync, invalidateStressCache, timingPinSettled } from '../src/storage/StressRepository.js';
import { getDecisionSettingsAsync, decisionSettingsChecksum, invalidateCache as invalidateDecisionCache } from '../src/storage/DecisionRepository.js';
import { PLAN_LOCKED_CODE, takingTabRefusal } from '../src/services/LockedPlanGuard.js';
import { saveScenario } from '../src/firebase/FirestoreService.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';

const PATH = 'users/u1/scenarios/p1';
const fixture = (name) => { const { id, ...p } = JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')); return p; };
const fresh = () => { invalidateScenarioCache(); invalidateStressCache(); invalidateDecisionCache(); };
const storedPlan = () => fs.clone(fs.state.docs.get(PATH));
const writesTo = () => fs.state.calls.filter((c) => c.path === PATH && (c.op === 'updateDoc' || c.op === 'setDoc'));
const NOW = new Date('2026-12-16T12:00:00.000Z');
const YEARS = { thisTaxYear: 2026, lastTaxYear: 2050 };
const SAID = { monthly: '1,800', rises: 'none', untilTaxYear: 2028 };

async function open(plan) {
  fs.state.docs = new Map([[PATH, upToDateSeed({ ...plan, isActive: true })]]);
  fs.state.calls = []; fs.state.failGetDoc = false;
  fresh();
  await getActiveScenarioAsync(); await getStressSettingsAsync(); await getDecisionSettingsAsync(); await timingPinSettled();
  fs.state.calls = [];
}
/** Everything but `takingNow` and the stamp, as text: what keeping or stopping may never move. */
const rest = (p) => { const { takingNow, lastModified, ...o } = p; return JSON.stringify(o); };
async function storeSays(data) { const before = JSON.stringify(storedPlan()); try { await saveScenario('p1', data); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? 'refused' : 'error ' + e.message; } finally { fs.state.docs.set(PATH, JSON.parse(before)); } }
async function tabSays(data) { return takingTabRefusal(await getActiveScenarioAsStored(), data) ? 'refused' : 'written'; }

beforeEach(() => { fs.state.docs = new Map(); fs.state.calls = []; fs.state.failGetDoc = false; fresh(); });

describe('signed in: what you take, kept beside a locked plan', () => {
  it('Keep writes the one key (and the stamp); Stop writes null; the records, the settings, the checksum, the document do not move', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const before = storedPlan();
    expect(before.decisionTool.settings.locked).toBe(true);
    const w = await saveActiveTakingNow(SAID, { years: YEARS, now: NOW });
    expect(w).toEqual({ ok: true, takingNow: { monthly: 1800, rises: 'none', untilTaxYear: 2028, saidOn: '2026-12-16', writtenAt: NOW.toISOString() } });
    expect(writesTo()).toHaveLength(1);
    expect(Object.keys(writesTo()[0].data).sort()).toEqual(['lastModified', 'takingNow']);
    const kept = storedPlan();
    expect(kept.takingNow).toEqual(w.takingNow);
    expect(rest(kept)).toBe(rest(before));
    expect(decisionSettingsChecksum(kept.decisionTool.settings)).toBe(decisionSettingsChecksum(before.decisionTool.settings));
    fresh();
    expect((await getActiveScenarioAsync()).takingNow).toEqual(w.takingNow);   // read again, the same
    fs.state.calls = [];
    expect(await removeActiveTakingNow()).toEqual({ ok: true });
    expect(Object.keys(writesTo()[0].data).sort()).toEqual(['lastModified', 'takingNow']);
    expect(storedPlan().takingNow).toBe(null);
    expect(rest(storedPlan())).toBe(rest(before));
  });
  it('a figure refused writes nothing', async () => {
    await open(fixture('13-stopped-drawing-since'));
    expect(await saveActiveTakingNow({ monthly: '0', untilTaxYear: 2028 }, { years: YEARS, now: NOW })).toEqual({ ok: false, problems: { monthly: 'zero' } });
    expect(await saveActiveTakingNow({ monthly: '100', untilTaxYear: 2051 }, { years: YEARS, now: NOW })).toEqual({ ok: false, problems: { until: 'outside' } });
    expect(writesTo()).toHaveLength(0);
  });
  it('the tab and the store refuse the same writes: anything with it, a part of it; they accept it alone', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const T = { monthly: 1800, rises: 'none', untilTaxYear: 2028, saidOn: '2026-12-16', writtenAt: NOW.toISOString() };
    for (const [data, want] of [
      [{ takingNow: T }, 'written'], [{ takingNow: null }, 'written'],
      [{ takingNow: T, 'stressTool.settings.baseSalary': 1 }, 'refused'], [{ takingNow: T, heldNow: null }, 'refused'],
      [{ takingNow: T, 'decisionTool.settings.locked': false }, 'refused'], [{ 'takingNow.monthly': 1 }, 'refused']
    ]) {
      expect(await storeSays(data), 'store ' + JSON.stringify(data)).toBe(want);
      expect(await tabSays(data), 'tab ' + JSON.stringify(data)).toBe(want);
    }
  });
  it('a closed plan: refused by both, nothing written', async () => {
    await open(fixture('18-moved-to-new-plan'));
    const T = { monthly: 1800, rises: 'none', untilTaxYear: 2028, saidOn: '2026-12-16', writtenAt: NOW.toISOString() };
    expect(await storeSays({ takingNow: T })).toBe('refused');
    expect(await tabSays({ takingNow: T })).toBe('refused');
    await expect(saveActiveTakingNow(SAID, { years: YEARS, now: NOW })).rejects.toMatchObject({ code: PLAN_LOCKED_CODE });
    expect(writesTo()).toHaveLength(0);
  });
  it('a plan not locked: written the same way', async () => {
    await open(fixture('02-pnv-draft'));
    const before = storedPlan();
    await saveActiveTakingNow(SAID, { years: YEARS, now: NOW });
    expect(storedPlan().takingNow.monthly).toBe(1800);
    expect(rest(storedPlan())).toBe(rest(before));
  });
});
