/**
 * Putting a FACT right on a locked plan, without unlocking it: one dated, logged write.
 *
 * A locked plan freezes what the person chose (their income, their start, their way of drawing). It also froze facts they did
 * not choose: when a final-salary pension is paid and how much, the State Pension forecast, the lump sums they expect, other
 * income. Facts go wrong or change; a page that states one the person knows is false makes every other figure doubtful. So a
 * fact, and only a fact, may be put right under the lock, in ONE write that carries its own log entry — the same pattern as the
 * way of drawing and the mix (WayChange.js), with its own list of keys and its own log.
 *
 * The kinds, pinned (tests/factChange.test.js), each with its Stress settings keys:
 *   finalSalary   dbAmount, dbStartYear (the plan year the engines read), dbStartAge (what was asked), dbIndexation, and
 *                 dbInPayment: "already being paid" — true with dbStartYear 0 and dbStartAge the plan's start age. The engines
 *                 read the year as they always did, so no figure is worked out differently; the flag changes words only.
 *                 Absent means what it always meant.
 *   statePension  statePension (a year), spWeeklyAmount, spStartDate, and the year key a plan with no date reads (statePensionYear)
 *   lumpSums      windfalls (money expected later)
 *   otherIncome   other, extraIncomes
 * Nothing else is a fact: the income steps and shape, the start and every timing key, the length, the way and the mix, the
 * pots, tax-free cash, the ISA's policy and the charges stay locked exactly as before.
 *
 * The log (`factLog`, a root list): one entry a change, `{ at, kind, was, now }`, where `was` is the kind's keys as stored and
 * `now` what the write leaves (factOf). Entries are never edited or removed. `was` must be the plan as stored when the write is
 * made, so a tab that loaded the plan earlier cannot put an old value back. An entry counts only under the lock it was made
 * under (WayChange.countsUnderLock, the same rule). The plan document is a snapshot and is never written by a change.
 *
 * Pure: no storage, no DOM, no clock (the moment arrives as `at`).
 */
import { text, logOf, logWriteOf, countsUnderLock, LOG_ROOT } from './WayChange.js';

export const FACT_LOG = 'factLog';
export const FACT_KINDS = Object.freeze({
  finalSalary: Object.freeze(['dbAmount', 'dbStartYear', 'dbStartAge', 'dbIndexation', 'dbInPayment']),
  statePension: Object.freeze(['statePension', 'spWeeklyAmount', 'spStartDate', 'statePensionYear']),
  lumpSums: Object.freeze(['windfalls']),
  otherIncome: Object.freeze(['other', 'extraIncomes'])
});
export const KIND_ORDER = Object.freeze(['finalSalary', 'statePension', 'lumpSums', 'otherIncome']);
export const FACT_KEYS = Object.freeze(KIND_ORDER.flatMap((k) => FACT_KINDS[k]));
/** The keys a write that adds a fact entry may carry beside the entry: the Stress settings, and the stamp every save carries. */
export const FACT_WRITE_KEYS = Object.freeze(['stressTool.settings', FACT_LOG, 'lastModified']);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isKind = (k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(FACT_KINDS, k);

/** The plan's log of facts put right, oldest first. [] when it has none. */
export function factLogOf(plan) { return logOf(plan, FACT_LOG); }

/** The entries that count under the plan's lock as it stands (WayChange.countsUnderLock), oldest first. */
export function lockFactLogOf(plan) { return factLogOf(plan).filter((e) => countsUnderLock(plan, e)); }

/** A kind's keys as the Stress settings hold them (a key the settings do not hold is left out). */
export function factOf(stress, kind) {
  const s = isObj(stress) ? stress : {};
  const out = {};
  for (const k of FACT_KINDS[kind] || []) if (s[k] !== undefined) out[k] = copy(s[k]);
  return out;
}

/** Is the final-salary pension read as already being paid? The flag, with the year the engines read at the plan's start. */
export function dbInPaymentOf(stress) {
  const s = isObj(stress) ? stress : {};
  return s.dbInPayment === true && +s.dbAmount > 0 && !(+s.dbStartYear > 0);
}

/** The values a kind's `now` may hold: anything a box can give, and "already being paid" only with the year at the start. */
function nowProblem(kind, now) {
  if (kind === 'finalSalary') {
    if (now.dbInPayment !== undefined && typeof now.dbInPayment !== 'boolean') return 'inPayment';
    if (now.dbInPayment === true && +now.dbStartYear > 0) return 'inPayment';
    if (now.dbAmount !== undefined && !(Number.isFinite(+now.dbAmount) && +now.dbAmount >= 0)) return 'amount';
  }
  if (kind === 'lumpSums' && now.windfalls !== undefined && now.windfalls !== null && !Array.isArray(now.windfalls)) return 'list';
  if (kind === 'otherIncome' && now.extraIncomes !== undefined && now.extraIncomes !== null && !Array.isArray(now.extraIncomes)) return 'list';
  return null;
}

/**
 * Is `entry` the log of exactly this change? `before`/`after` are the Stress settings as stored and as the write leaves them.
 * When it is: the Stress keys the write may change (`also`, the kind's keys). Otherwise `ok` false and nothing is let through.
 * @returns {{ ok: boolean, why?: string, also: string[] }}
 */
export function loggedFactOf({ before, after, entry }) {
  const no = (why) => ({ ok: false, why, also: [] });
  if (!isObj(entry) || typeof entry.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(entry.at)) return no('when');
  if (!isKind(entry.kind)) return no('kind');
  const was = factOf(before, entry.kind), now = factOf(after, entry.kind);
  if (text(entry.was) !== text(was)) return no('was');          // a tab that loaded the plan before a change
  if (text(entry.now) !== text(now)) return no('now');
  if (text(was) === text(now)) return no('nothing');
  const bad = nowProblem(entry.kind, now);
  if (bad) return no(bad);
  return { ok: true, also: [...FACT_KINDS[entry.kind]] };
}

/**
 * The fact log as a write leaves it, for the guard (LockedPlanGuard.lockedPlanWriteRefusal): `bad` the names refused (an entry
 * edited, removed or more than one added; one added to a plan not locked or closed; any key beyond the settings and the log
 * riding along with it; a change of the way of drawing in the same write), `entry` the one entry added (null when none).
 * @returns {{ bad: string[]|null, entry: object|null }}
 */
export function factLogWriteOf(plan, data, { locked = false, closed = false } = {}) {
  const w = logWriteOf(plan, data, { locked, closed, root: FACT_LOG });
  if (w.bad || !w.entry) return w;
  const extra = Object.keys(data).filter((k) => !FACT_WRITE_KEYS.includes(k)).sort();
  if (extra.length) return { bad: [FACT_LOG, ...extra], entry: null };
  if (Object.prototype.hasOwnProperty.call(data, LOG_ROOT)) return { bad: [FACT_LOG, LOG_ROOT], entry: null };
  return w;
}

/** The guard's second half: the entry checked against the settings before and after the write (loggedFactOf), or null. */
export function factChangeOf(w, before, after) {
  return w && w.entry ? loggedFactOf({ before, after, entry: w.entry }) : null;
}

// ---- building the one write ----------------------------------------------------------------------------------------------

/**
 * The plan's Stress settings with a kind's keys set to `values` (a key given as undefined, or left out of `values`, keeps the
 * stored value; a key given as null is removed, except where null is the value a box writes). Only the kind's own keys are read
 * from `values`.
 */
export function stressAfterFact(stress, kind, values) {
  const next = isObj(stress) ? copy(stress) : {};
  const v = isObj(values) ? values : {};
  for (const k of FACT_KINDS[kind] || []) {
    if (!Object.prototype.hasOwnProperty.call(v, k) || v[k] === undefined) continue;
    if (v[k] === null && !NULL_KEEPS.has(k)) delete next[k];
    else next[k] = copy(v[k]);
  }
  return next;
}
/** Keys the settings form itself writes as null (a State Pension with no date): kept as null, never removed. */
const NULL_KEEPS = new Set(['spStartDate']);

/**
 * The one write (saveScenario's map), on the plan with its settings AS STORED (ScenarioRepository.getActiveScenarioAsStored):
 * the Stress settings whole and the fact log with one entry more. Nothing else: no plan document, no strategy, no Decision key.
 * `values`: the kind's keys as the form gives them (stressAfterFact). `defaults`: what a plan with no Stress settings saved reads.
 * @returns {{ ok: boolean, why?: string, patch: object, entry: object|null, stressAfter: object|null }}
 */
export function factChangePatch(plan, { kind, values, at, defaults = null } = {}) {
  const no = (why) => ({ ok: false, why, patch: {}, entry: null, stressAfter: null });
  if (!plan || !isObj(plan)) return no('notHere');
  if (!isKind(kind)) return no('kind');
  if (typeof at !== 'string') return no('when');
  const stored = isObj(plan.stressTool && plan.stressTool.settings) ? plan.stressTool.settings : (defaults || {});
  const after = stressAfterFact(stored, kind, values);
  const was = factOf(stored, kind), now = factOf(after, kind);
  if (text(was) === text(now)) return no('nothing');
  const bad = nowProblem(kind, now);
  if (bad) return no(bad);
  const entry = { at, kind, was, now };
  return { ok: true, patch: { 'stressTool.settings': after, [FACT_LOG]: [...factLogOf(plan).map(copy), entry] }, entry, stressAfter: after };
}

// ---- reading the log for the pages ---------------------------------------------------------------------------------------

/**
 * The facts put right under the lock as it stands after `since` (an ISO moment: the plan document's own day, so a document
 * written again after a change — WayChange — already carries it), newest first: { at, day ('YYYY-MM-DD'), kind, was, now }.
 */
export function factChangesSince(plan, since = null) {
  const from = since ? Date.parse(since) : NaN;
  return lockFactLogOf(plan)
    .filter((e) => !Number.isFinite(from) || Date.parse(e.at) > from)
    .map((e) => ({ at: e.at, day: String(e.at).slice(0, 10), kind: e.kind, was: e.was || {}, now: e.now || {} }))
    .reverse();
}

/**
 * Does the plan document still say this kind of fact as the plan holds it now? False when one of that kind was put right under
 * the lock after the document was written (its day: `changedAt`, written again with a change of the way, else `lockedAt`):
 * a reader that takes a locked plan's figures from its document then reads the plan's own settings for that kind.
 */
export function factPutRightSinceDocument(plan, kind) {
  const doc = plan && isObj(plan.planDocument) ? plan.planDocument : null;
  if (!doc) return false;
  return factChangesSince(plan, doc.changedAt || doc.lockedAt || null).some((e) => e.kind === kind);
}
