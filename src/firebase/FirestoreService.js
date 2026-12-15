/**
 * Firestore Data Service
 *
 * Handles all database operations with Firebase Firestore
 * Data structure:
 *   users/{userId}/
 *     - profile (document)
 *     - scenarios/{scenarioId} (documents) - named scenarios with all tool data
 *       Each scenario contains:
 *         planDetails: { name, description }
 *         enabledTools: ["stress", "decision"]
 *         decisionTool: { settings, history, taxYears }
 *         stressTool: { settings }
 */

import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, addDoc, writeBatch, query, where, runTransaction } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './config.js';
import { getCurrentUser , isGuest } from './AuthService.js';
import { normalizeScenario, upgradeScenario } from './scenarioMigration.js';
import { isNewerSchema, PlanNewerThanAppError, PLAN_NEWER_EVENT } from '../storage/schema.js';
import { PlanLockedError, isPlanLockedError, writeNeedsGuard, lockedPlanWriteRefusal } from '../services/LockedPlanGuard.js';
import { getDefaultStressSettings } from '../storage/stressDefaults.js';
import { ExamplePlanError, examplePlanWriteRefusal } from '../services/GuestPlans.js';
import { needsUpToDate, upToDateWhole, upToDateRefusal, upToDateOf } from '../storage/upToDate.js';
import { todayOf } from '../reading/clock.js';

/** The moment every upgrade in memory is made at (7.25.0): the day at noon, as the readers read it, so two reads the same day agree. */
const upgradeDay = () => ({ now: todayOf() });

/**
 * A save of a signed-in plan that is still below a step of the chain that asks (7.25.0, storage/upToDate.js): refused,
 * nothing written, until the person brings their plans up to date (the page both views show first). Code 'plan-needs-update'.
 */
export class PlanNeedsUpdateError extends Error {
  constructor(scenarioId) {
    super('This plan has to be brought up to date before it can be changed.');
    this.name = 'PlanNeedsUpdateError';
    this.code = 'plan-needs-update';
    this.scenarioId = scenarioId;
  }
}

/**
 * Get current user's document path
 * @param {string} subCollection - Subcollection name under user
 * @param {string} docId - Document ID within the subcollection
 * @returns {DocumentReference|null}
 */
function getUserDoc(subCollection, docId = 'settings') {
  const user = getCurrentUser();
  if (!user || !db) return null;
  return doc(db, 'users', user.uid, subCollection, docId);
}

/**
 * Get current user's subcollection reference
 * @param {string} collectionName - Collection name
 * @returns {CollectionReference|null}
 */
function getUserCollection(collectionName) {
  const user = getCurrentUser();
  if (!user || !db) return null;
  return collection(db, 'users', user.uid, collectionName);
}

// ============================================================================
// SCENARIOS
// ============================================================================

// ---- Schema version bookkeeping (6.15.0) -------------------------------------------------------------
// Which plans this session has seen to be NEWER than this code (a tab left open across a deploy), and which
// could not be upgraded. Kept here, by id, and never on the plan object: a flag on the object could be copied
// into a duplicate and saved.
const newerPlanIds = new Set();
const upgradeErrors = new Map();

function flagNewer(scenarioId) {
  const first = !newerPlanIds.has(scenarioId);
  newerPlanIds.add(scenarioId);
  if (first) {
    try { if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(PLAN_NEWER_EVENT, { detail: { scenarioId } })); }
    catch (e) { /* no window (tests, node): the flag is still readable */ }
  }
}
/** Record what an upgrade found out about a plan; returns the plan the app should use. */
function noteUpgrade(id, u) {
  if (u.newer) flagNewer(id); else newerPlanIds.delete(id);
  if (u.error) { upgradeErrors.set(id, u.error); console.error('Plan ' + id + ' could not be upgraded (schema ' + u.from + '); it is left as saved and opened as it is:', u.error); }
  else upgradeErrors.delete(id);
  return u.scenario;
}

/** True when this plan was saved by a newer version of the app than this code: every save of it is refused. */
export function isScenarioNewerThanApp(scenarioId) { return newerPlanIds.has(scenarioId); }
/** The error from this plan's last upgrade attempt, or null. The plan was left as saved and opened as it is. */
export function scenarioUpgradeError(scenarioId) { return upgradeErrors.get(scenarioId) || null; }
/** Switching the active plan touches one root flag that no schema change moves; it is the one write still allowed. */
const onlyActiveFlag = (data) => { const k = Object.keys(data || {}); return k.length === 1 && k[0] === 'isActive'; };

/**
 * Upgrade a raw scenario doc — normalise it (phantom dot-notation / legacy fields) and move it up the schema chain
 * (src/storage/migrations.js) — in memory. Opening a plan writes nothing (7.12.0): the upgraded document is stored with
 * the person's own next save of the plan (saveScenario writes it whole then, which also purges phantom top-level fields).
 * Every step is pure and idempotent, so a plan read again before then is upgraded again to the same thing.
 * @param {object} raw - Raw scenario data including `id`
 * @returns {object} The scenario the app should use (with id)
 */
function upgradedForReading(raw) {
  return noteUpgrade(raw.id, upgradeScenario(raw, upgradeDay()));
}

/** The guest store, upgraded in memory as a signed-in read is (nothing written back: 7.12.0). */
function guestUpgraded() {
  return guestList().map((raw) => (!raw || typeof raw !== 'object' ? raw : upgradedForReading(raw)));
}

/**
 * The document a save writes when the stored plan still needs its upgrade (7.12.0): the stored plan upgraded, with the
 * save's own fields folded on (dotted keys as nested paths, normalizeScenario), as one whole document. Null when the
 * stored plan needs nothing, cannot be upgraded or is newer than this code: the save then writes only its own fields.
 */
export function upgradedForSave(storedRaw, data, stampAt = null) {
  if (!storedRaw || typeof storedRaw !== 'object') return null;
  const u = upgradeScenario(storedRaw, upgradeDay());
  if (!u.write) return null;
  const { id, ...up } = u.scenario;
  const whole = normalizeScenario({ ...up, ...data, ...(stampAt ? { lastModified: stampAt } : {}) }).scenario;
  delete whole.id;
  return whole;
}

/**
 * The lock, against the plan AS STORED (6.20.2). The repositories check this tab's copy of the plan; a tab or device
 * that loaded it before it was locked elsewhere (the first month recorded on a phone, a desktop tab left open) still
 * thinks it is a draft. So the plan as stored, read just before the write, is read as a load reads it (normalised and
 * upgraded) and the same rules applied (services/LockedPlanGuard.js): a write that would change a locked plan's Stress
 * or Decision settings, beyond the named bookkeeping, or its strategy, is refused with PlanLockedError (fromStore) and
 * nothing is written. The close (6.56.0, services/PlanClosed.js) is checked the same way: its two keys once, and on a plan
 * the store holds as closed, nothing the close froze (its months after the close among them). Writes that touch none of
 * those are not checked (no extra work for records, the journey, …).
 */
function refuseIfStoredLocked(storedRaw, data) {
  if (!storedRaw || !writeNeedsGuard(storedRaw, data)) return;
  const keys = lockedPlanWriteRefusal(upgradeScenario(storedRaw, upgradeDay()).scenario, data, getDefaultStressSettings());
  if (keys) throw new PlanLockedError(keys, { fromStore: true, closed: storedRaw.closedAt != null });
}

/**
 * A plan about to be CREATED (a new plan, a duplicate, a guest plan handed into an account, a demo import)
 * is written in today's shape: a hand-off stash has no expiry, so a plan stashed under an old version can
 * arrive here long after. If it cannot be upgraded it is created as it is and upgraded on a later load.
 */
function readyToCreate(data) {
  if (!data || typeof data !== 'object') return data;
  return upgradeScenario(data, upgradeDay()).scenario;
}

/**
 * Load all scenarios for current user
 * @returns {Promise<object[]>} Array of scenario objects with id
 */

// ---- Guest store: scenarios for a guest session live in sessionStorage (this tab only) ----
// Kept as TEXT, never as objects the app holds (6.20.2): every read parses a fresh copy and every save stores one, as a
// signed-in read from Firestore always did. Until then the store handed out its own objects (a shallow copy of each
// plan), so a change made to a loaded plan in memory — the Budget's age folded into the Stress copy on load — became the
// stored plan's, was written by the next unrelated save, and was carried into the account by the sign-in hand-off.
const GUEST_KEY = 'pt_guest_scenarios';
let guestText = null;   // the store as last saved by this tab; sessionStorage holds the same (unless it refused it)
function parseList(text) { try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function guestRead() { try { return parseList(sessionStorage.getItem(GUEST_KEY)); } catch (e) { return []; } }
function guestList() { return guestText != null ? parseList(guestText) : guestRead(); }
function guestSave(list) {
  const text = JSON.stringify(list);
  guestText = text;
  try { sessionStorage.setItem(GUEST_KEY, text); } catch (e) { /* quota / private mode: kept in memory only */ }
}
export function clearGuestData() { guestText = null; try { sessionStorage.removeItem(GUEST_KEY); } catch (e) { /* ignore */ } }
export function guestHasData() { return guestList().length > 0; }
/** A copy of the guest's plans — for the hand-off into an account when they sign in. */
export function guestSnapshot() { return guestList(); }

export async function loadAllScenarios() {
  if (isGuest()) return guestUpgraded();   // fresh copies: the store is text
  if (!isFirebaseConfigured()) return [];

  const collRef = getUserCollection('scenarios');
  if (!collRef) return [];

  // A read the store refuses (offline, rules, quota) THROWS: "could not read" is never answered as an account with no
  // plans, which would offer the first-plan wizard, fill the boxes with the factory settings, or delete nothing and
  // call it done (lead4.md D1). Callers that only need "plans or none" catch it themselves.
  const querySnapshot = await getDocs(collRef);
  const rawScenarios = [];
  querySnapshot.forEach((docSnap) => {
    rawScenarios.push({ id: docSnap.id, ...docSnap.data() });
  });
  // Normalise (and repair in Firestore) any phantom/legacy documents.
  return rawScenarios.map((raw) => upgradedForReading(raw));
}

/**
 * Load a single scenario by ID
 * @param {string} scenarioId - Scenario document ID
 * @returns {Promise<object|null>}
 */
export async function loadScenario(scenarioId) {
  if (isGuest()) return guestUpgraded().find((y) => y.id === scenarioId) || null;
  if (!isFirebaseConfigured()) return null;

  const docRef = getUserDoc('scenarios', scenarioId);
  if (!docRef) return null;

  try {
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return upgradedForReading({ id: docSnap.id, ...docSnap.data() });
    }
    return null;
  } catch (error) {
    console.error('Error loading scenario:', error);
    return null;
  }
}

/**
 * Save/update a scenario.
 *
 * Uses updateDoc so that dot-notation keys (e.g. 'decisionTool.settings') are
 * correctly interpreted as NESTED field paths. Firestore's setDoc(..., {merge})
 * does NOT split dotted keys — it would create literal top-level fields named
 * "decisionTool.settings", which is the bug this replaces. The scenario document
 * always exists before this is called (created via createScenario/addDoc).
 *
 * Newer-than-code guard (6.15.0): a tab left open across a deploy still runs the OLD code, and would write
 * old-shape settings over a plan a newer version has already upgraded. So before every write the STORED
 * plan's schemaVersion is read; if it is greater than this code's, nothing is written and a
 * PlanNewerThanAppError is thrown (code 'plan-newer-than-app'; isScenarioNewerThanApp(id) is true from then
 * on, and the window event 'pt:plan-newer-than-app' fires once). The one exception is a write of the
 * `isActive` flag alone, so the person can still switch to another plan.
 *
 * Locked-plan guard (6.20.2): the same read refuses a write that would change a LOCKED plan's settings or strategy
 * (refuseIfStoredLocked: PlanLockedError, code 'plan-locked', nothing written, never retried). A failed read lets the
 * write go ahead as before; the repositories' own check, against the plan as this tab loaded it, has already passed.
 *
 * The stamp (7.10.0): every write sets `lastModified`, except one made with `{ stamp: false }` — a to-do put off or done on
 * the home (ScenarioRepository.saveActivePlanTasks, schema.js TASK_WRITES), which must not spoil an open run's key, reorder
 * "Your plans" or change a "changed on" line. Guest and signed-in alike leave `lastModified` as stored then.
 *
 * @param {string} scenarioId - Scenario document ID
 * @param {object} data - Scenario data (may use dot-notation keys for nested updates)
 * @param {{ stamp?: boolean }} [o] - `stamp: false` leaves `lastModified` as stored
 * @returns {Promise<void>}
 */
export async function saveScenario(scenarioId, data, { stamp = true } = {}) {
  const guarded = !onlyActiveFlag(data);
  if (guarded && newerPlanIds.has(scenarioId)) throw new PlanNewerThanAppError(scenarioId);
  // Guest: the same dot-notation keys updateDoc would read as NESTED paths are folded onto them (normalizeScenario), so a
  // guest plan never grows literal "decisionTool.settings" fields that hide the real edits (6.13.0).
  if (isGuest()) { const list = guestList(); const i = list.findIndex((y) => y.id === scenarioId); if (i >= 0) { if (guarded && isNewerSchema(list[i])) { flagNewer(scenarioId); throw new PlanNewerThanAppError(scenarioId); } if (examplePlanWriteRefusal(list[i], data)) throw new ExamplePlanError(); refuseIfStoredLocked(list[i], data); const at = stamp ? new Date().toISOString() : null; const whole = upgradedForSave(list[i], data, at); list[i] = whole ? { id: scenarioId, ...whole } : normalizeScenario({ ...list[i], ...data, ...(at ? { lastModified: at } : {}) }).scenario; guestSave(list); } return; }
  if (!isFirebaseConfigured()) return;

  const docRef = getUserDoc('scenarios', scenarioId);
  if (!docRef) return;

  // A write that never settles (a stalled WebChannel) used to leave every Save / wizard Confirm on
  // "Saving…" for ever. Bound it, retry once, then fail loudly so the caller can show an error.
  const write = async () => {
    if (guarded) {
      // A failed version READ (offline, a stalled channel) must not block the save: treat it as "not newer" and
      // let the write go ahead as it did before 6.15.0. Only a plan actually seen to be newer is refused.
      let stored = null; try { stored = await getDoc(docRef); } catch (e) { stored = null; }
      if (stored && stored.exists() && isNewerSchema(stored.data())) { flagNewer(scenarioId); throw new PlanNewerThanAppError(scenarioId); }
      // below a step that asks (7.25.0): nothing but the page's own write may touch it (no silent upgrade on save)
      if (stored && stored.exists() && needsUpToDate(stored.data())) throw new PlanNeedsUpdateError(scenarioId);
      if (stored && stored.exists()) refuseIfStoredLocked(stored.data(), data);
      // the plan as stored still needs a step that does not ask (nothing is written on opening, 7.12.0): this save writes it whole
      const whole = stored && stored.exists() ? upgradedForSave(stored.data(), data, stamp ? new Date().toISOString() : null) : null;
      if (whole) return setDoc(docRef, whole);
    }
    return updateDoc(docRef, stamp ? { ...data, lastModified: new Date().toISOString() } : { ...data });
  };
  try {
    await withTimeout(write(), WRITE_TIMEOUT_MS, 'Saving took too long');
  } catch (first) {
    if (first instanceof PlanNewerThanAppError || first instanceof PlanNeedsUpdateError || isPlanLockedError(first)) throw first;   // not a connection problem: never retried
    console.error('Error saving scenario (first attempt):', first);
    try { await withTimeout(write(), WRITE_TIMEOUT_MS, 'Saving took too long'); }
    catch (error) { console.error('Error saving scenario:', error); throw error; }
  }
}

// ---- Bringing plans up to date (7.25.0; storage/upToDate.js) -------------------------------------------------------

/**
 * The page's reading for the signed-in person's plans AS STORED: { ask, plans, says, raws } (raws: the stored documents of
 * the plans named, for "Download these plans as they are"). A guest is never asked (their plans are upgraded in memory and
 * live only in this window); nobody signed in, nothing to ask. A read the store refuses throws, as loadAllScenarios does.
 */
export async function plansToBringUpToDate({ now = new Date() } = {}) {
  const none = { ask: false, plans: [], says: [], raws: [] };
  if (isGuest() || !isFirebaseConfigured()) return none;
  const collRef = getUserCollection('scenarios');
  if (!collRef) return none;
  const snap = await getDocs(collRef);
  const raws = [];
  snap.forEach((d) => { raws.push({ id: d.id, ...d.data() }); });
  const r = upToDateOf(raws, { now });
  const named = new Set(r.plans.map((p) => p.id));
  return { ...r, raws: raws.filter((x) => named.has(String(x.id))) };
}

/**
 * "Bring my plans up to date": each plan named, in its own transaction — the plan read as stored, written WHOLE as the
 * chain makes it (upToDateWhole), past the guard (upToDateRefusal: exactly what the chain writes, nothing else; the lock and
 * the close are not asked, as this is the one write allowed on a locked or closed plan for exactly this) — so each plan is
 * either all new or untouched. A plan already brought up to date (another tab, another device, a press before the
 * connection dropped) is left alone. Returns { [planId]: 'written' | 'skipped' | 'read' | 'refused' | 'write' }.
 */
export async function bringPlansUpToDate(planIds, { now = new Date() } = {}) {
  const out = {};
  if (isGuest() || !isFirebaseConfigured() || !db) return out;
  for (const id of Array.isArray(planIds) ? planIds : []) {
    const ref = getUserDoc('scenarios', String(id));
    if (!ref) { out[id] = 'write'; continue; }
    try {
      out[id] = await withTimeout(runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return 'skipped';
        const raw = snap.data();
        const w = upToDateWhole(raw, { now });
        if (w.skip) return 'skipped';
        if (!w.ok) return 'read';
        if (upToDateRefusal(raw, w.whole)) return 'refused';
        tx.set(ref, w.whole);
        return 'written';
      }), WRITE_TIMEOUT_MS, 'Saving took too long');
    } catch (e) {
      console.error('Plan ' + id + ' was not brought up to date:', e);
      out[id] = 'write';
    }
  }
  return out;
}

const WRITE_TIMEOUT_MS = 20000;
function withTimeout(promise, ms, message) {
  let t;
  const timer = new Promise((_, reject) => { t = setTimeout(() => reject(new Error(message + ' (' + Math.round(ms / 1000) + 's) — check your connection and try again')), ms); });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}

/**
 * Create a new scenario
 * @param {object} data - Scenario data (name, description, enabledTools, settings)
 * @returns {Promise<string>} New scenario document ID
 */
export async function createScenario(data) {
  data = readyToCreate(data);
  if (isGuest()) { const id = 'guest-' + Math.random().toString(36).slice(2, 10); const list = guestList(); list.push({ ...data, id, createdAt: new Date().toISOString(), lastModified: new Date().toISOString() }); guestSave(list); return id; }
  if (!isFirebaseConfigured()) return null;

  const collRef = getUserCollection('scenarios');
  if (!collRef) return null;

  try {
    const docRef = await addDoc(collRef, {
      ...data,
      createdAt: new Date().toISOString(),
      lastModified: new Date().toISOString()
    });
    return docRef.id;
  } catch (error) {
    console.error('Error creating scenario:', error);
    throw error;
  }
}

/**
 * Delete a scenario
 * @param {string} scenarioId - Scenario document ID
 * @returns {Promise<void>}
 */
export async function deleteScenarioDoc(scenarioId) {
  if (isGuest()) { guestSave(guestList().filter((y) => y.id !== scenarioId)); return; }
  if (!isFirebaseConfigured()) return;

  const docRef = getUserDoc('scenarios', scenarioId);
  if (!docRef) return;

  try {
    await deleteDoc(docRef);
  } catch (error) {
    console.error('Error deleting scenario:', error);
    throw error;
  }
}

/**
 * Set a scenario as active (and unset all others)
 * @param {string} scenarioId - Scenario to make active
 * @returns {Promise<void>}
 */
export async function setActiveScenarioDoc(scenarioId) {
  if (isGuest()) { guestSave(guestList().map((y) => ({ ...y, isActive: y.id === scenarioId }))); return; }
  if (!isFirebaseConfigured()) return;

  const user = getCurrentUser();
  if (!user || !db) return;

  try {
    // Load all scenarios to find which ones need updating
    const scenarios = await loadAllScenarios();
    const batch = writeBatch(db);

    for (const scenario of scenarios) {
      const ref = doc(db, 'users', user.uid, 'scenarios', scenario.id);
      if (scenario.id === scenarioId) {
        batch.update(ref, { isActive: true });
      } else if (scenario.isActive) {
        batch.update(ref, { isActive: false });
      }
    }

    await batch.commit();
  } catch (error) {
    console.error('Error setting active scenario:', error);
    throw error;
  }
  // the plan opened is the plan last open (7.12.0): either view lands on it next time (ScenarioRepository.openingPlanOf)
  if (scenarioId) await saveUserProfile({ lastLocation: { planId: scenarioId, step: null } });
}

// ============================================================================
// USER PROFILE
// ============================================================================

/**
 * Load user profile from Firestore
 * @returns {Promise<object|null>}
 */
export async function loadUserProfile() {
  if (isGuest()) return null;
  if (!isFirebaseConfigured()) return null;

  const docRef = getUserDoc('profile');
  if (!docRef) return null;

  try {
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data();
    }
    return null;
  } catch (error) {
    console.error('Error loading user profile:', error);
    return null;
  }
}

/**
 * Save user profile to Firestore
 * @param {object} data - Profile data
 * @returns {Promise<void>}
 */
export async function saveUserProfile(data) {
  if (isGuest()) return;
  if (!isFirebaseConfigured()) return;

  const docRef = getUserDoc('profile');
  if (!docRef) return;

  try {
    await setDoc(docRef, {
      ...data,
      lastModified: new Date().toISOString()
    }, { merge: true });
  } catch (error) {
    // Preferences only (e.g. the last release note seen): never let a failed write take the app down.
    console.error('Error saving user profile:', error);
  }
}

// ============================================================================
// COMPLETE DATA WIPE
// ============================================================================

/**
 * Wipe ALL user data (nuclear option)
 * History is inside scenario documents, so deleting scenarios removes everything.
 * @returns {Promise<void>}
 */
export async function wipeAllUserData() {
  if (isGuest()) { clearGuestData(); return; }
  if (!isFirebaseConfigured()) return;

  const user = getCurrentUser();
  if (!user || !db) return;

  try {
    // Delete all scenarios (history lives inside them)
    const scenarios = await loadAllScenarios();
    const batch = writeBatch(db);

    for (const scenario of scenarios) {
      batch.delete(doc(db, 'users', user.uid, 'scenarios', scenario.id));
    }

    // Delete profile
    batch.delete(doc(db, 'users', user.uid, 'profile', 'settings'));

    // The only personal data outside users/{uid}: the fund-suggestion queue rows this user filed
    // (they carry the uid). Right to erasure means they go too (security audit H2).
    try {
      const q = query(collection(db, 'fundSuggestions'), where('uid', '==', user.uid));
      const snap = await getDocs(q);
      snap.forEach((d) => batch.delete(d.ref));
    } catch (e) { /* older rules may not permit the read; the account deletion still proceeds */ }

    await batch.commit();

    console.log('All user data wiped successfully');
  } catch (error) {
    console.error('Error wiping user data:', error);
    throw error;
  }
}

// ============================================================================
// DATA SYNC UTILITIES
// ============================================================================

/**
 * Check if user has any data in Firestore. Rejects when the plans cannot be read (never false for "could not tell").
 * @returns {Promise<boolean>}
 */
export async function hasCloudData() {
  if (isGuest()) return guestHasData();
  if (!isFirebaseConfigured()) return false;

  const scenarios = await loadAllScenarios();
  return scenarios.length > 0;
}

/**
 * Get last sync timestamp from the active scenario
 * @returns {Promise<string|null>}
 */
export async function getLastSyncTime() {
  if (!isFirebaseConfigured()) return null;

  const scenarios = await loadAllScenarios();
  const active = scenarios.find(s => s.isActive);
  return active?.lastModified || null;
}
