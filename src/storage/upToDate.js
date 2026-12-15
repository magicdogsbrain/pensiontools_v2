/**
 * "Bring your plans up to date" (7.25.0): the one page a signed-in person sees before anything else when any of their saved
 * plans is below a step of the chain that asks (./migrations.js `ask`). Both views read it from this module — the full view
 * (src/ui/upToDatePage.js, through firebase/FirestoreService.js) and the simple view (src/v7/effects/planSource.js and
 * planWrite.js, drawn by src/v7/screens/UpToDateScreen.jsx) — with the same words (src/v7/copy/upToDate.js), and both write
 * through the same two pure functions below, so what is written, and what the store accepts, is one rule. One of the pure
 * files the simple view may reach under src/storage (tests/v7/boundaries.test.js).
 *
 *   upToDateOf(raws, { now, today })   the page's reading from the plans AS STORED: { ask, plans: [{ id, name, lines, problem }],
 *                                      says }. `ask` is true when at least one plan below an asking step can be brought up to
 *                                      date; a plan whose upgrade fails is named with what happened, left as stored and
 *                                      opens as it does today (it never asks on its own)
 *   needsUpToDate(raw)                 the plan as stored is below an asking step and can be brought up to date (the store
 *                                      refuses every other write of it until then)
 *   upToDateWhole(raw, { now })        the WHOLE document to write for one stored plan: { ok, skip, whole, problem } —
 *                                      skip when it needs nothing (already brought up to date, by another tab or device);
 *                                      problem 'read' when its upgrade fails (nothing written). `lastModified` stays as stored:
 *                                      nothing the person did changed, so no "changed on" line and no list order moves
 *   upToDateRefusal(raw, whole)        the guard on that write: null when `whole` is exactly what the chain writes for the
 *                                      stored plan (worked out again from the plan as stored, at the moment `whole` states);
 *                                      else the reason it is refused. Nothing else may ride on this write
 *   upToDateFile(raws, { version, now })   "Download these plans as they are": ONE file, the plans exactly as stored (identity
 *                                      stripped), in the shape of the account page's "Download everything"
 *   upToDateFileName(now)              'pensiontools-plans-as-saved-<YYYY-MM-DD>.json' (the local day)
 *   upToDateResultOf(outcomes, plans)  after the press: { done, failed: [{ id, name, problem, again }] } — problem 'read' |
 *                                      'write' | 'refused' (the words: src/v7/copy/upToDate.js whyOf); again: offered again
 *   upToDateCount(outcomes)            how many plans the press left up to date
 *
 * Pure: no browser storage, no Firebase, no clock (the day and the moment are handed in).
 */
import { upgradeScenario } from '../firebase/scenarioMigration.js';
import { MIGRATIONS, needsAsk } from './migrations.js';
import { isNewerSchema, SCHEMA_VERSION } from './schema.js';
import { statedLines } from './stated.js';
import { stripIdentity } from '../services/PlanExport.js';
import { shownPlanNameOn } from '../services/PlanName.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The plan as stored is below an asking step and its upgrade does not fail: the store refuses every other write of it until then. */
export function needsUpToDate(raw, { now } = {}) {
  if (!isObj(raw) || isNewerSchema(raw) || !needsAsk(raw)) return false;
  try { return !upgradeScenario(raw, now === undefined ? {} : { now }).error; } catch { return false; }
}

/** What the asking steps say, once each, for plans stored at these versions. */
function saysFor(versions) {
  const low = Math.min(...versions);
  return MIGRATIONS.filter((m) => m.ask && m.to > low && m.to <= SCHEMA_VERSION).map((m) => m.says);
}

const versionOf = (raw) => (Number.isInteger(raw && raw.schemaVersion) && raw.schemaVersion >= 0 ? raw.schemaVersion : 0);

/** The page's reading (see the header). `raws` are the plans as stored, each with its id. */
export function upToDateOf(raws, { now, today = null } = {}) {
  const plans = [];
  const versions = [];
  for (const raw of Array.isArray(raws) ? raws : []) {
    if (!isObj(raw) || raw.id == null || isNewerSchema(raw) || !needsAsk(raw)) continue;
    let u;
    try { u = upgradeScenario(raw, { now }); } catch (e) { u = { error: e }; }
    const named = u && isObj(u.scenario) ? u.scenario : raw;
    const name = shownPlanNameOn(named, today || now) || 'A plan with no name';
    if (u.error) { plans.push({ id: String(raw.id), name, lines: [], problem: 'read' }); continue; }
    versions.push(versionOf(raw));
    plans.push({ id: String(raw.id), name, lines: statedLines(u.scenario), problem: null });
  }
  const ask = plans.some((p) => !p.problem);
  return { ask, plans: ask ? plans : [], says: ask ? saysFor(versions) : [] };
}

/** The whole document to write for one stored plan (see the header). */
export function upToDateWhole(raw, { now } = {}) {
  if (!isObj(raw)) return { ok: false, skip: false, whole: null, problem: 'read' };
  if (isNewerSchema(raw) || !needsAsk(raw)) return { ok: true, skip: true, whole: null, problem: null };
  let u;
  try { u = upgradeScenario(raw, { now }); } catch (e) { u = { error: e }; }
  if (u.error || !isObj(u.scenario)) return { ok: false, skip: false, whole: null, problem: 'read' };
  const { id, ...whole } = u.scenario;
  if (raw.lastModified !== undefined) whole.lastModified = raw.lastModified; else delete whole.lastModified;
  return { ok: true, skip: false, whole, problem: null };
}

/** Deep equality of two stored documents (plain JSON values; key order ignored). */
function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
  }
  return Number.isNaN(a) && Number.isNaN(b);
}

/** The guard on the up-to-date write (see the header): null when allowed, else why not. */
export function upToDateRefusal(raw, whole) {
  if (!isObj(raw) || !isObj(whole)) return 'nothing to compare';
  if (isNewerSchema(raw) || !needsAsk(raw)) return 'the plan as stored needs nothing';
  if (whole.schemaVersion !== SCHEMA_VERSION) return 'not brought all the way up';
  const at = isObj(whole.stated) && typeof whole.stated.at === 'string' ? whole.stated.at : null;
  if (!at || Number.isNaN(new Date(at).getTime())) return 'no moment stated';
  const expected = upToDateWhole(raw, { now: new Date(at) });
  if (!expected.ok || expected.skip) return 'the plan as stored cannot be brought up to date';
  return same(expected.whole, whole) ? null : 'not exactly what bringing it up to date writes';
}

/** 'pensiontools-plans-as-saved-<YYYY-MM-DD>.json', the date the LOCAL day. */
export function upToDateFileName(now) {
  const d = now instanceof Date ? now : new Date(now);
  const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return 'pensiontools-plans-as-saved-' + day + '.json';
}

/** The file's text: the plans exactly as stored, identity stripped, in "Download everything"'s shape (no profile). */
export function upToDateFile(raws, { version, now }) {
  const at = now instanceof Date ? now : new Date(now);
  return JSON.stringify({ app: 'PensionTools', version, exportedAt: at.toISOString(), plans: (Array.isArray(raws) ? raws : []).filter(isObj).map((p) => stripIdentity(p)), profile: null }, null, 1);
}

/**
 * After the press: `outcomes` { [planId]: 'written' | 'skipped' | 'read' | 'write' | 'refused' }, `plans` the page's plans.
 * done: every plan that could be is up to date; failed: each plan left as stored, and why.
 */
export function upToDateResultOf(outcomes, plans) {
  const o = isObj(outcomes) ? outcomes : {};
  const failed = [];
  for (const p of Array.isArray(plans) ? plans : []) {
    const r = p.problem === 'read' ? 'read' : o[p.id];
    if (r === 'read' || r === 'write' || r === 'refused') failed.push({ id: p.id, name: p.name, problem: r, again: r === 'write' });
  }
  return { done: failed.every((f) => !f.again), failed };
}

/** How many plans the press left up to date (written now, or found so already). */
export const upToDateCount = (outcomes) => Object.values(isObj(outcomes) ? outcomes : {}).filter((r) => r === 'written' || r === 'skipped').length;
