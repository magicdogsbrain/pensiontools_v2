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

import { invalidateScenarioCache, getActiveScenarioAsync, getActiveScenarioAsStored, saveActiveHeldStated, saveActiveHoldings } from '../src/storage/ScenarioRepository.js';
import { getStressSettingsAsync, invalidateStressCache, timingPinSettled } from '../src/storage/StressRepository.js';
import { getDecisionSettingsAsync, decisionSettingsChecksum, invalidateCache as invalidateDecisionCache } from '../src/storage/DecisionRepository.js';
import { PLAN_LOCKED_CODE, heldTabRefusal } from '../src/services/LockedPlanGuard.js';
import { saveScenario } from '../src/firebase/FirestoreService.js';
import { heldTodayOf, statedHeldPatch, heldSayCheckOf } from '../src/services/HeldToday.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';

/**
 * 7.32.0 — what you hold today, said on a locked plan, signed in, through the REAL repositories and FirestoreService with
 * Firestore replaced by an in-memory one (the harness of takingNowStore.test.js). The statement and the stamp, nothing else, on a
 * locked plan; nothing on a closed plan; anything with it refused by the tab and the store alike. Made-up plans only (corpus 13:
 * Pat, a locked full ladder with recorded months; 02: a draft; 18: a closed plan).
 */
const PATH = 'users/u1/scenarios/p1';
const fixture = (name) => { const { id, ...p } = JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')); return p; };
const fresh = () => { invalidateScenarioCache(); invalidateStressCache(); invalidateDecisionCache(); };
const storedPlan = () => fs.clone(fs.state.docs.get(PATH));
const writesTo = () => fs.state.calls.filter((c) => c.path === PATH && (c.op === 'updateDoc' || c.op === 'setDoc'));
const NOW = new Date(2026, 11, 14, 12, 0, 0);
const SAID = { cash: '18,000', bonds: '210000', shares: '46000', other: '', isa: '9000', taxable: '' };

async function open(plan) {
  fs.state.docs = new Map([[PATH, upToDateSeed({ ...plan, isActive: true })]]);
  fs.state.calls = []; fs.state.failGetDoc = false;
  fresh();
  await getActiveScenarioAsync(); await getStressSettingsAsync(); await getDecisionSettingsAsync(); await timingPinSettled();
  fs.state.calls = [];
}
const rest = (p) => { const { heldNow, lastModified, ...o } = p; return JSON.stringify(o); };
async function storeSays(data) { const before = JSON.stringify(storedPlan()); try { await saveScenario('p1', data); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? 'refused' : 'error ' + e.message; } finally { fs.state.docs.set(PATH, JSON.parse(before)); } }
async function tabSays(data) { return heldTabRefusal(await getActiveScenarioAsStored(), data) ? 'refused' : 'written'; }

beforeEach(() => { fs.state.docs = new Map(); fs.state.calls = []; fs.state.failGetDoc = false; fresh(); });

describe('signed in: what you hold today, said on a locked plan', () => {
  it('one write of the statement and the stamp; the settings, checksum, records, tax years, document, archive and logs do not move', async () => {
    const p = fixture('13-stopped-drawing-since');
    p.strategyLog = [{ at: '2026-01-01T00:00:00.000Z', was: {}, now: {} }];
    p.factLog = [{ at: '2026-02-01T00:00:00.000Z', kind: 'otherIncome', was: {}, now: {} }];
    p.planDocumentArchive = [{ lockedAt: '2024-11-06T10:00:00.000Z', archivedAt: '2025-01-01T00:00:00.000Z' }];
    await open(p);
    const before = storedPlan();
    expect(before.decisionTool.settings.locked).toBe(true);
    const w = await saveActiveHeldStated(SAID, { now: NOW });
    expect(w.ok).toBe(true);
    expect(writesTo()).toHaveLength(1);
    expect(Object.keys(writesTo()[0].data).sort()).toEqual(['heldNow', 'lastModified']);
    const kept = storedPlan();
    expect(kept.heldNow).toEqual(w.heldNow);
    expect(kept.heldNow).toMatchObject({ asOf: '2026-12-14', from: 'typed', pension: { shares: 46000, bonds: 210000, cash: 18000, other: 0 }, lines: 0, ladderYears: null });
    expect(kept.heldNow.writtenAt).toBe(NOW.toISOString());
    expect(kept.heldNow.lastRecord).toMatch(/^\d{4}-\d{2}$/);   // the newest month recorded when it was said
    expect(rest(kept)).toBe(rest(before));
    for (const k of ['strategyLog', 'factLog', 'planDocument', 'planDocumentArchive']) expect(JSON.stringify(kept[k]), k).toBe(JSON.stringify(before[k]));
    for (const k of ['settings', 'history', 'taxYears', 'planOfRecord']) expect(JSON.stringify(kept.decisionTool[k]), k).toBe(JSON.stringify(before.decisionTool[k]));
    expect(JSON.stringify(kept.stressTool)).toBe(JSON.stringify(before.stressTool));
    expect(decisionSettingsChecksum(kept.decisionTool.settings)).toBe(decisionSettingsChecksum(before.decisionTool.settings));
    fresh();
    expect((await getActiveScenarioAsync()).heldNow).toEqual(w.heldNow);
  });
  it('boxes that are not figures write nothing', async () => {
    await open(fixture('13-stopped-drawing-since'));
    expect(await saveActiveHeldStated({ cash: 'abc', bonds: '1' }, { now: NOW })).toEqual({ ok: false, problems: { cash: 'notNumber' } });
    expect(await saveActiveHeldStated({ isa: '5000' }, { now: NOW })).toEqual({ ok: false, problems: { pension: 'nothing' } });
    expect(writesTo()).toHaveLength(0);
  });
  it('the tab and the store refuse the same writes: anything with it, a part of it; they accept it alone, and the saved list with its own statement', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const H = statedHeldPatch(await getActiveScenarioAsStored(), SAID, { now: NOW }).patch.heldNow;
    const listed = { ...H, from: 'saved-list', lines: 2 };
    for (const [data, want] of [
      [{ heldNow: H }, 'written'],
      [{ heldNow: H, 'stressTool.settings.baseSalary': 1 }, 'refused'], [{ heldNow: H, takingNow: null }, 'refused'],
      [{ heldNow: H, holdings: { lines: [] } }, 'refused'], [{ heldNow: H, 'decisionTool.history': [] }, 'refused'],
      [{ 'heldNow.pension': { shares: 1 } }, 'refused'],
      [{ holdings: { lines: [] }, heldNow: listed }, 'written'], [{ holdings: { lines: [] }, heldNow: null }, 'written']
    ]) {
      expect(await storeSays(data), 'store ' + JSON.stringify(Object.keys(data))).toBe(want);
      expect(await tabSays(data), 'tab ' + JSON.stringify(Object.keys(data))).toBe(want);
    }
  });
  it('a closed plan: refused by both, nothing written', async () => {
    await open(fixture('18-moved-to-new-plan'));
    const plan = await getActiveScenarioAsStored();
    const H = { asOf: '2026-12-14', writtenAt: NOW.toISOString(), from: 'typed', pension: { shares: 1, bonds: 1, cash: 1, other: 0 }, isa: null, taxable: null, all: { shares: 1, bonds: 1, cash: 1, other: 0 }, lines: 0, ladderYears: null, lastRecord: null };
    expect(await storeSays({ heldNow: H })).toBe('refused');
    expect(await tabSays({ heldNow: H })).toBe('refused');
    expect((await saveActiveHeldStated(SAID, { now: NOW })).ok).toBe(false);
    expect(writesTo()).toHaveLength(0);
    expect(plan.closedAt).toBeTruthy();
  });
  it('a plan not locked says what it holds through its Settings: this path writes nothing, and its own writers are as they were', async () => {
    await open(fixture('02-pnv-draft'));
    expect(await saveActiveHeldStated(SAID, { now: NOW })).toEqual({ ok: false, why: 'notLocked' });
    expect(writesTo()).toHaveLength(0);
    const H = statedHeldPatch({ ...(await getActiveScenarioAsStored()), decisionTool: { settings: { locked: true } } }, SAID, { now: NOW }).patch.heldNow;
    expect(await storeSays({ heldNow: H, 'stressTool.settings.baseSalary': 1 })).toBe('written');   // the Settings form's pots, as ever
  });
  it('the saved list edited on a locked plan still writes the list with its statement', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const rec = await saveActiveHoldings({ lines: [{ name: 'A fund', ticker: '', value: 1000, wrapper: 'SIPP', kind: 'equity' }] });
    expect(rec).toBeTruthy();
    expect(Object.keys(writesTo()[0].data).sort()).toEqual(['heldNow', 'holdings', 'lastModified']);
  });
});

describe('the newest dated figure wins', () => {
  it('said after a month recorded (the same month included), the statement is read; a later month recorded is read instead', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const plan = await getActiveScenarioAsStored();
    const lastMonth = [...plan.decisionTool.history].map((h) => String(h.date).slice(0, 7)).sort().pop();
    const [y, m] = lastMonth.split('-').map(Number);
    const inThatMonth = new Date(y, m - 1, 28, 12);
    const P = statedHeldPatch(plan, SAID, { now: inThatMonth });
    expect(P.patch.heldNow.lastRecord).toBe(lastMonth);
    const said = { ...plan, heldNow: P.patch.heldNow };
    const h1 = heldTodayOf(said, { settings: said.stressTool.settings });
    expect(h1.pension.from).toBe('typed');
    expect(h1.pension.value).toBe(274000);
    expect(h1.pension.asOf).toBe(P.patch.heldNow.asOf);
    // a month recorded after it: the record is read
    const later = JSON.parse(JSON.stringify(said));
    const last = later.decisionTool.history.find((h) => String(h.date).slice(0, 7) === lastMonth);
    const next = m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0');
    later.decisionTool.history.push({ ...last, date: next + '-15', cash: (+last.cash || 0) - 2000 });   // (a month with its own pots, not a batch)
    const h2 = heldTodayOf(later, { settings: later.stressTool.settings });
    expect(h2.pension.from).toBe('record');
    expect(h2.pension.asOf).toBe(next);
  });
  it('the boxes are checked as typed', () => {
    expect(heldSayCheckOf({ cash: '£1,000', bonds: '', shares: 0 })).toEqual({ ok: true, said: { cash: 1000, bonds: 0, shares: 0, other: 0, isa: 0, taxable: 0 } });
    expect(heldSayCheckOf({ cash: '-1' })).toEqual({ ok: false, problems: { cash: 'notNumber' } });
  });
});
