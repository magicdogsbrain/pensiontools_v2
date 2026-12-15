/**
 * 7.19.0 — the logged change of a locked plan's way of drawing or mix, signed in, through the REAL repositories and
 * FirestoreService with Firestore replaced by an in-memory one (the harness of lockedPlanStore.test.js). Both guards are
 * asked: the save function (against the plan as this tab loaded it) and the store (against the plan as stored, read just
 * before the write); they give the same answer on each case. Made-up plans only (corpus 13: Pat, a locked full ladder
 * with recorded months; 02: a draft; 18: a closed plan).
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

import { invalidateScenarioCache, getActiveScenarioAsync, getActiveScenarioAsStored, saveActiveWayChange, setActiveStrategy } from '../src/storage/ScenarioRepository.js';
import { getStressSettingsAsync, saveStressSettings, invalidateStressCache, timingPinSettled } from '../src/storage/StressRepository.js';
import { getDecisionSettingsAsync, decisionSettingsChecksum, invalidateCache as invalidateDecisionCache } from '../src/storage/DecisionRepository.js';
import { PLAN_LOCKED_CODE } from '../src/services/LockedPlanGuard.js';
import { saveScenario } from '../src/firebase/FirestoreService.js';
import { wayChangePatch, mixOfChoice, wayOf, logOf, latestChangeOf, LOG_ROOT } from '../src/services/WayChange.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';   // a plan of an older shape as the account holds it once brought up to date (7.25.0)

const PATH = 'users/u1/scenarios/p1';
const fixture = (name) => { const { id, ...p } = JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')); return p; };
const fresh = () => { invalidateScenarioCache(); invalidateStressCache(); invalidateDecisionCache(); };
const storedPlan = () => fs.clone(fs.state.docs.get(PATH));
const writesTo = () => fs.state.calls.filter((c) => c.path === PATH && (c.op === 'updateDoc' || c.op === 'setDoc'));
const AT = '2026-12-13T12:00:00.000Z';
const LATER = '2027-01-20T12:00:00.000Z';

async function open(plan) {
  fs.state.docs = new Map([[PATH, upToDateSeed({ ...plan, isActive: true })]]);
  fs.state.calls = []; fs.state.failGetDoc = false;
  fresh();
  await getActiveScenarioAsync(); await getStressSettingsAsync(); await getDecisionSettingsAsync(); await timingPinSettled();
  fs.state.calls = [];
}
/** What a change may never move: the records, the tax years, the Decision settings and their checksum, the lock's date. */
const kept = (p) => ({ history: JSON.stringify(p.decisionTool.history), taxYears: JSON.stringify(p.decisionTool.taxYears), decision: JSON.stringify(p.decisionTool.settings), checksum: decisionSettingsChecksum(p.decisionTool.settings), lockedAt: p.decisionTool.settings.lockedAt, planOfRecord: JSON.stringify(p.decisionTool.planOfRecord) });
/** The plan as this tab loaded it, and the change built on it (the page's own builder). */
async function changeOnTab(o) { const asLoaded = await getActiveScenarioAsStored(); return wayChangePatch(asLoaded, { ...o, defaults: getDefaultStressSettings() }); }
/** The store's answer to a write, asked directly (as a write from another tab or device would be). */
async function storeSays(data) { const before = JSON.stringify(storedPlan()); try { await saveScenario('p1', data); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? 'refused' : 'error ' + e.message; } finally { fs.state.docs.set(PATH, JSON.parse(before)); } }
/** The save function's own answer, against the plan as this tab loaded it (a refusal the store had to make is not its own). */
async function tabSays(data) { const before = JSON.stringify(storedPlan()); try { await saveActiveWayChange(data); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? (e.fromStore ? 'refused by the store only' : 'refused') : 'error ' + e.message; } finally { fs.state.docs.set(PATH, JSON.parse(before)); fresh(); await getActiveScenarioAsync(); } }

beforeEach(() => { fs.state.docs = new Map(); fs.state.calls = []; fs.state.failGetDoc = false; fresh(); });

describe('signed in: a locked plan with recorded months changes its way of drawing', () => {
  it('the stored plan has the new way, one log entry and untouched records; read again, it is the same', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const before = storedPlan();
    const w = await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT });
    expect(w.ok).toBe(true);
    await saveActiveWayChange(w.patch);
    expect(writesTo().length).toBe(1);
    const after = storedPlan();
    expect(after.stressTool.settings.strategyId).toBe('pots-and-valves');
    expect(after.strategy.id).toBe('pots-and-valves');
    expect(logOf(after)).toHaveLength(1);
    expect(kept(after)).toEqual(kept(before));
    // read again (another tab, a reload): the same
    fresh();
    const again = await getActiveScenarioAsync();
    expect(again.stressTool.settings.strategyId).toBe('pots-and-valves');
    expect(logOf(again)).toEqual(logOf(after));
    expect((await getStressSettingsAsync()).strategyId).toBe('pots-and-valves');
  });

  it('a second page that loaded the plan before the change tries to save the old way: refused, nothing written', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const oldCopy = await getActiveScenarioAsStored();
    // this page changes the way; the other page (oldCopy) is not told
    const w = await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT });
    await saveActiveWayChange(w.patch);
    const stored = storedPlan();
    fs.state.calls = [];
    // the other page: its whole Stress settings as it loaded them (the old way) …
    expect(await storeSays({ 'stressTool.settings': oldCopy.stressTool.settings })).toBe('refused');
    // … a strategy switch from its copy …
    expect(await storeSays({ strategy: oldCopy.strategy })).toBe('refused');
    // … or a change it builds on its copy (to buckets, "was" the ladder it still thinks is there)
    const stale = wayChangePatch(oldCopy, { to: { strategyId: 'buckets-in-order' }, at: LATER, defaults: getDefaultStressSettings() });
    expect(stale.ok).toBe(true);
    expect(await storeSays(stale.patch)).toBe('refused');
    expect(writesTo().length).toBe(0);
    expect(JSON.stringify(storedPlan())).toBe(JSON.stringify(stored));
  });

  it('a tab whose copy is old, through its own save function: its check passes on its copy, the store refuses in words', async () => {
    await open(fixture('13-stopped-drawing-since'));
    // another device changes the way first
    const other = wayChangePatch(storedPlan(), { to: { strategyId: 'pots-and-valves' }, at: AT, defaults: getDefaultStressSettings() });
    await saveScenario('p1', other.patch);
    fs.state.calls = [];
    const stale = await changeOnTab({ to: { strategyId: 'buckets-in-order' }, at: LATER });
    const err = await saveActiveWayChange(stale.patch).then(() => null, (e) => e);
    expect(err && err.code).toBe(PLAN_LOCKED_CODE);
    expect(err.fromStore).toBe(true);
    expect(err.message).toMatch(/locked/);
    expect(writesTo().length).toBe(0);
    expect(storedPlan().stressTool.settings.strategyId).toBe('pots-and-valves');
  });

  it('"Change it back": two entries, and the way, dials and mix as they were', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const before = storedPlan();
    await saveActiveWayChange((await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch);
    const back = await changeOnTab({ back: latestChangeOf(await getActiveScenarioAsStored()).was, at: LATER });
    await saveActiveWayChange(back.patch);
    const after = storedPlan();
    expect(logOf(after)).toHaveLength(2);
    expect(wayOf(after.stressTool.settings)).toEqual(wayOf(before.stressTool.settings));
    expect(kept(after)).toEqual(kept(before));
  });
});

describe('the plan document written again in the same write', () => {
  it('the change with its document (the one before archived): written; the lock\'s date and the records stay', async () => {
    await open(fixture('13-stopped-drawing-since'));
    const before = storedPlan();
    const w = await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT });
    const doc = { ...before.planDocument, strategy: { ...before.planDocument.strategy, id: 'pots-and-valves' }, createdAt: AT, changedAt: AT };
    const patch = { ...w.patch, planDocument: doc, planDocumentArchive: [...(before.planDocumentArchive || []), { ...before.planDocument, archivedAt: AT }] };
    expect(await storeSays(patch)).toBe('written');
    await saveActiveWayChange(patch);
    const after = storedPlan();
    expect(after.planDocument.changedAt).toBe(AT);
    expect(after.planDocument.lockedAt).toBe(before.planDocument.lockedAt);
    expect(after.planDocumentArchive.length).toBe((before.planDocumentArchive || []).length + 1);
    expect(kept(after)).toEqual(kept(before));
  });
});

describe('both guards give the same answer', () => {
  const cases = [
    ['the logged change of the way', 'written', async () => (await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch],
    ['the logged change of the mix', 'written', async () => (await changeOnTab({ mix: mixOfChoice((await getActiveScenarioAsStored()).stressTool.settings, { level: 'balanced' }), at: AT })).patch],
    ['the same change with no log entry', 'refused', async () => { const { [LOG_ROOT]: _x, ...p } = (await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch; return p; }],
    ['an entry whose "what it was" is not what is stored', 'refused', async () => { const w = (await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch; return { ...w, [LOG_ROOT]: [{ ...w[LOG_ROOT][0], was: { ...w[LOG_ROOT][0].was, strategyId: 'buckets-in-order' } }] }; }],
    ['any other setting in the same write', 'refused', async () => { const w = (await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch; return { ...w, 'stressTool.settings': { ...w['stressTool.settings'], duration: 40 } }; }],
    ['two entries at once', 'refused', async () => { const w = (await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch; return { ...w, [LOG_ROOT]: [w[LOG_ROOT][0], w[LOG_ROOT][0]] }; }]
  ];
  for (const [name, want, build] of cases) {
    it(name + ': ' + want + ' by both', async () => {
      await open(fixture('13-stopped-drawing-since'));
      const data = await build();
      const store = await storeSays(data);
      const tab = await tabSays(data);
      expect(store).toBe(want);
      expect(tab).toBe(want);
    });
  }

  it('an earlier entry edited or removed: refused by both', async () => {
    await open(fixture('13-stopped-drawing-since'));
    await saveActiveWayChange((await changeOnTab({ to: { strategyId: 'pots-and-valves' }, at: AT })).patch);
    fresh(); await getActiveScenarioAsync();
    const back = await changeOnTab({ back: latestChangeOf(await getActiveScenarioAsStored()).was, at: LATER });
    const edited = { ...back.patch, [LOG_ROOT]: [{ ...back.patch[LOG_ROOT][0], at: '2020-01-01T00:00:00.000Z' }, back.patch[LOG_ROOT][1]] };
    expect(await storeSays(edited)).toBe('refused');
    expect(await tabSays(edited)).toBe('refused');
    expect(await storeSays({ [LOG_ROOT]: [] })).toBe('refused');
    expect(await storeSays(back.patch)).toBe('written');
  });

  it('a closed plan: refused by both', async () => {
    await open(fixture('18-moved-to-new-plan'));
    const w = await changeOnTab({ to: { strategyId: 'buckets-in-order' }, at: AT });
    expect(await storeSays(w.patch)).toBe('refused');
    expect(await tabSays(w.patch)).toBe('refused');
  });

  it('an unlocked plan: written as before, with no log; a log entry is refused by both', async () => {
    await open(fixture('02-pnv-draft'));
    const w = await changeOnTab({ to: { strategyId: 'buckets-in-order' }, at: AT });
    expect(await storeSays(w.patch)).toBe('refused');
    expect(await tabSays(w.patch)).toBe('refused');
    await setActiveStrategy('buckets-in-order', {});
    await saveStressSettings({ strategyId: 'buckets-in-order' });
    expect(storedPlan().stressTool.settings.strategyId).toBe('buckets-in-order');
    expect(storedPlan()[LOG_ROOT]).toBeUndefined();
  });
});
