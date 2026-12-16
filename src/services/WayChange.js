/**
 * Changing the way of drawing or the mix on a LOCKED plan (7.19.0): one dated, logged write.
 *
 * A locked plan's settings are frozen (LockedPlanGuard.js): records depend on them. Two things a person living on a pension
 * changes over the years without changing their plan are let through, and only through ONE write that carries its own log
 * entry: how the money is drawn (the way of drawing: its id and its own dials) and how it is split between shares, bonds,
 * cash and other (the mix). Everything else the lock holds stays held; no record is touched.
 *
 * The keys, pinned (tests/wayChangeKeys.test.js):
 *   WAY_KEYS  the Stress settings that say the way of drawing: `strategyId`, `strategyParams` (its own dials, and the pots a
 *             way that buys income is priced on: those may only take a value the plan already carried, below) and
 *             `strategyState` (each way's put-away inputs, StrategyState.js); with them the root `strategy` block, the copy
 *             ScenarioRepository.setActiveStrategy writes.
 *   MIX_KEYS  the Stress settings that say how the money is split: the four amounts `equityMin`, `bondMin`, `cashTarget`,
 *             `diversifierStart` (their total is the pension and may not move), the sub-class weights `subAsset`, the
 *             sleeve's flag `diversifiers`, `allocMode`, and the glide between them, `equityGlideEnabled` and `glideEndgame`.
 *   And, only with a change to a way that buys a ladder on a plan that never had one and holds no yield, the mark that its
 *   ladder reads the dated assumption (`ladderYieldFrom: 'assumption'`, as any save of such a switch writes:
 *   reading/ladderYield.js ladderYieldPinPatch), so it is never priced on a cost it never had.
 *
 * The log (`strategyLog`, a root list): one entry a change, `{ at, was, now, back?, tested? }`, where `was` and `now` are
 * wayOf(): the way, its dials and the mix. Entries are never edited or removed. `was` must be the plan as stored when the
 * write is made, so a tab that loaded the plan before a change cannot put the old way back by saving (logWriteOf).
 *
 * Pure: no storage, no DOM, no clock (the moment arrives as `at`).
 */
import { switchPatch } from './PlanCommit.js';
import { stashStrategy, cleanParams, SHARED_KEYS, POTS_AND_VALVES } from './StrategyState.js';
import { usesLadder, isYield } from './LadderYield.js';
import { mixFromLevel, levelOfMix } from './GlidepathService.js';
import { ENGINE_VERSION } from '../strategies/version.js';

export const LOG_ROOT = 'strategyLog';
export const WAY_KEYS = Object.freeze(['strategyId', 'strategyParams', 'strategyState']);
export const POT_KEYS = Object.freeze(['equityMin', 'bondMin', 'cashTarget', 'diversifierStart']);
export const MIX_KEYS = Object.freeze([...POT_KEYS, 'subAsset', 'diversifiers', 'allocMode', 'equityGlideEnabled', 'glideEndgame']);
export const CHANGE_KEYS = Object.freeze([...WAY_KEYS, ...MIX_KEYS]);
export const LADDER_PIN = Object.freeze({ key: 'ladderYieldFrom', value: 'assumption' });

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (isObj(v)) return Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = sortKeys(v[k]); return o; }, {});
  return v;
}
/** Text for a value: key order does not count, undefined is "absent" (LockedPlanGuard's reading). */
export const text = (v) => (v === undefined ? '<absent>' : JSON.stringify(sortKeys(v)));

/** The plan's log of changes, oldest first (a copy of nothing: read only). [] when it has none. `root`: another log kept the
 * same way (FactChange.js FACT_LOG). */
export function logOf(plan, root = LOG_ROOT) {
  const l = plan && plan[root];
  return Array.isArray(l) ? l.filter((e) => isObj(e)) : [];
}

/**
 * Does an entry count under the plan's lock as it stands? An entry belongs to the lock it was made under, and counts — for
 * the month, for "it was locked with", for the latest-change row and for "Change it back" — only while that lock holds (the log of
 * facts put right, FactChange.js, is read by the same rule): on a
 * plan that is not locked, none does; on a locked plan, those made after its last unlock (`unlockedAt`, which every unlock
 * writes), all of them on a plan never unlocked. A plan said to have been unlocked with no day of it kept counts those made
 * on or after the day it was locked. The log itself is never cut (the guard reads it whole): older entries stay as history.
 */
export function countsUnderLock(plan, entry) {
  const ds = plan && plan.decisionTool && isObj(plan.decisionTool.settings) ? plan.decisionTool.settings : null;
  if (!ds || !ds.locked || !isObj(entry)) return false;
  const at = Date.parse(entry.at);
  if (!Number.isFinite(at)) return false;
  if (ds.unlockedAt) { const un = Date.parse(ds.unlockedAt); return Number.isFinite(un) && at > un; }
  if (!((+ds.unlockCount || 0) > 0)) return true;
  const from = Date.parse(ds.lockedAt);
  return Number.isFinite(from) && at >= from;
}

/** The entries that count under the plan's lock as it stands (countsUnderLock), oldest first. [] when none do. */
export function lockLogOf(plan) {
  return logOf(plan).filter((e) => countsUnderLock(plan, e));
}

/** The way of drawing, its dials and the mix, as a log entry keeps them. */
export function wayOf(stress) {
  const s = isObj(stress) ? stress : {};
  const mix = {};
  for (const k of MIX_KEYS) if (s[k] !== undefined) mix[k] = copy(s[k]);
  return { strategyId: s.strategyId || POTS_AND_VALVES, strategyParams: isObj(s.strategyParams) ? copy(s.strategyParams) : {}, mix };
}

/** The pension the four amounts add up to. */
export const potTotalOf = (o) => POT_KEYS.reduce((t, k) => t + (Number.isFinite(+(o && o[k])) ? +o[k] : 0), 0);

export const wayChanged = (a, b) => !!a && !!b && (a.strategyId !== b.strategyId || text(a.strategyParams) !== text(b.strategyParams));
export const mixChanged = (a, b) => !!a && !!b && text(a.mix) !== text(b.mix);

/** Does a write reach the log (`root`: another log kept the same way)? */
export function writeTouchesLog(data, root = LOG_ROOT) {
  return !!data && typeof data === 'object' && Object.keys(data).some((k) => k === root || k.startsWith(root + '.'));
}

/**
 * The log as a write leaves it, against the plan as read (`plan`): `bad` when the write edits or removes an earlier entry,
 * adds more than one, writes a part of it, or adds one to a plan that is not locked or is closed; `entry` the one entry
 * added (null when none). Nothing is checked of the entry itself here (loggedChangeOf does that).
 * @returns {{ bad: string[]|null, entry: object|null }}
 */
export function logWriteOf(plan, data, { locked = false, closed = false, root = LOG_ROOT } = {}) {
  if (!writeTouchesLog(data, root)) return { bad: null, entry: null };
  if (Object.keys(data).some((k) => k.startsWith(root + '.'))) return { bad: [root], entry: null };
  const prev = logOf(plan, root);
  const raw = data[root];
  const next = Array.isArray(raw) ? raw : [];
  if (next.length < prev.length || prev.some((e, i) => text(e) !== text(next[i]))) return { bad: [root], entry: null };
  const added = next.length - prev.length;
  if (added === 0) return { bad: null, entry: null };
  if (added > 1 || closed || !locked || !isObj(next[next.length - 1])) return { bad: [root], entry: null };
  return { bad: null, entry: next[next.length - 1] };
}

/**
 * Is `entry` the log of exactly this change? `before`/`after` are the Stress settings as stored and as the write leaves them
 * (a plan with none: what it reads, the defaults), `strategyAfter` the root strategy block as the write leaves it, `prev` the
 * log before the write. When it is, the Stress keys the write may change beyond the lock's own bookkeeping (`also`), and
 * that the strategy block may change. Otherwise `ok` false and nothing more is let through.
 * @returns {{ ok: boolean, why?: string, also: string[], strategy: boolean }}
 */
export function loggedChangeOf({ before, after, strategyAfter, entry, prev = [] }) {
  const no = (why) => ({ ok: false, why, also: [], strategy: false });
  if (!isObj(entry) || typeof entry.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(entry.at)) return no('when');
  const was = wayOf(before), now = wayOf(after);
  if (text(entry.was) !== text(was)) return no('was');          // a tab that loaded the plan before a change
  if (text(entry.now) !== text(now)) return no('now');
  if (!wayChanged(was, now) && !mixChanged(was, now)) return no('nothing');
  if (Math.abs(potTotalOf(after) - potTotalOf(before)) > 0.5) return no('pot');
  // the pots a way that buys income is priced on are the plan's pension: only a value the plan already carried
  const seen = (k) => new Set([before, ...prev.flatMap((e) => [e && e.was, e && e.now])].map((x) => (x && isObj(x.strategyParams) ? x.strategyParams[k] : undefined)).filter((v) => v !== undefined).map(text));
  for (const k of SHARED_KEYS) { const v = now.strategyParams[k]; if (v !== undefined && !seen(k).has(text(v))) return no('pot'); }
  const st = isObj(strategyAfter) ? strategyAfter : {};
  if (st.id !== now.strategyId || text(isObj(st.params) ? st.params : {}) !== text(now.strategyParams)) return no('strategy');
  const also = [...CHANGE_KEYS];
  if (ladderPinAllowed(before, after)) also.push(LADDER_PIN.key);
  return { ok: true, also, strategy: true };
}

/** The ladder's mark (LADDER_PIN) as a logged change may write it: only to a way that buys a ladder, on a plan with neither yield nor mark. */
function ladderPinAllowed(before, after) {
  const b = isObj(before) ? before : {}, a = isObj(after) ? after : {};
  return a[LADDER_PIN.key] === LADDER_PIN.value && !isYield(b.ladderRealYield) && !b[LADDER_PIN.key] && usesLadder(a.strategyId) && !usesLadder(b.strategyId || POTS_AND_VALVES);
}

// ---- building the one write ----------------------------------------------------------------------------------------------

/**
 * The mix a choice gives on the pension the plan holds (the total never moves): a risk level (`level`: cautious, balanced,
 * adventurous) with or without the sleeve of other kinds (`sleeve`), or the split as it is; and the bond tent on or off
 * (`tent`). Returns the MIX_KEYS values (a key the plan does not hold and the choice does not set is left out).
 */
export function mixOfChoice(stress, { level = null, sleeve = null, tent = null } = {}) {
  const s = isObj(stress) ? stress : {};
  const pot = potTotalOf(s);
  const out = wayOf(s).mix;
  if (level) {
    const sleeveOn = sleeve == null ? (+s.diversifierStart || 0) > 0 : !!sleeve;
    const m = mixFromLevel(pot, level, { diversifiers: sleeveOn });
    // the remainder of the rounding goes to the largest amount, so the pension adds up to what it was, to the pound
    const keys = sleeveOn ? POT_KEYS : POT_KEYS.slice(0, 3);
    const diff = Math.round(pot) - keys.reduce((t, k) => t + (+m[k] || 0), 0);
    if (diff) { const big = keys.reduce((a, k) => ((+m[k] || 0) > (+m[a] || 0) ? k : a), keys[0]); m[big] = (+m[big] || 0) + diff; }
    out.equityMin = m.equityMin; out.bondMin = m.bondMin; out.cashTarget = m.cashTarget;
    // a key the plan does not hold is set only when the level needs it, so choosing the level it already has changes nothing
    if (sleeveOn) { out.diversifierStart = m.diversifierStart; out.subAsset = {}; }
    else { if (out.diversifierStart !== undefined) out.diversifierStart = 0; if (out.subAsset != null) out.subAsset = null; }
    if (out.diversifiers !== undefined) out.diversifiers = sleeveOn;
    // a split once read from a list of funds becomes a level (the list itself is kept as stored, unread)
    const fromFunds = out.allocMode === 'funds' || (out.allocMode === undefined && Array.isArray(s.taggedFunds) && s.taggedFunds.length > 0);
    if (fromFunds || (out.allocMode !== undefined && out.allocMode !== 'risk')) out.allocMode = 'risk';
    // a funds list's endgame belongs to that list: a level is held as it is, the tent rising to it
    if (out.glideEndgame != null) out.glideEndgame = null;
  }
  if (tent != null) out.equityGlideEnabled = !!tent;
  return out;
}

/** The level a mix reads as (GlidepathService.levelOfMix): { key, custom, shares: { shares, bonds, other, cash } in whole percent }. */
export function mixWordsOf(mix) {
  const m = isObj(mix) ? mix : {};
  const L = levelOfMix(m);
  const pot = potTotalOf(m);
  const pc = (v) => (pot > 0 ? Math.round((+v || 0) / pot * 100) : 0);
  return { key: L.key, custom: L.custom, pot: Math.round(pot), shares: { shares: pc(m.equityMin), bonds: pc(m.bondMin), other: pc(m.diversifierStart), cash: pc(m.cashTarget) }, tent: !!m.equityGlideEnabled };
}

/**
 * The plan's Stress settings after a change (pure). `to`: { strategyId, dials?, extraParams? } for a change of way, as the
 * planner's switch builds it (PlanCommit.switchPatch: the way's own dials restored and put away), keeping the plan's mix as
 * it is (a restored list of funds or its pots never ride along) and the pots a way that buys income is priced on as the
 * plan carries them now; `mix`: MIX_KEYS values (mixOfChoice) for a change of mix; `back`: a log entry's `was`, put back
 * exactly (Change it back). `firstWay`: the way the plan was locked with (the first entry's `was`), for the ladder's mark.
 */
export function stressAfterChange(stress, { to = null, mix = null, back = null, at = null, firstWay = null } = {}) {
  const s = isObj(stress) ? copy(stress) : {};
  const curId = s.strategyId || POTS_AND_VALVES;
  let next = { ...s };
  if (back) {
    if (back.strategyId !== curId) next = stashStrategy(next, curId, { savedAt: at ? at.slice(0, 10) : null });
    next.strategyId = back.strategyId;
    next.strategyParams = copy(back.strategyParams || {});
    for (const k of MIX_KEYS) { if (back.mix && back.mix[k] !== undefined) next[k] = copy(back.mix[k]); else delete next[k]; }
  } else {
    if (to && to.strategyId) {
      const sp = switchPatch(s, to.strategyId, to.dials || {}, { savedAt: at ? at.slice(0, 10) : null, extraParams: to.extraParams || {} });
      const params = cleanParams(to.strategyId, sp.strategyParams);
      for (const k of SHARED_KEYS) { const v = isObj(s.strategyParams) ? s.strategyParams[k] : undefined; if (v !== undefined && to.strategyId !== POTS_AND_VALVES) params[k] = v; else delete params[k]; }
      next.strategyId = to.strategyId;
      next.strategyParams = params;
      next.strategyState = sp.settings.strategyState;
    }
    if (mix) for (const k of MIX_KEYS) { if (mix[k] !== undefined) next[k] = copy(mix[k]); }
  }
  // a way that buys a ladder chosen on a plan that never had one: it reads the dated assumption, never a kept cost
  const lockedWith = (firstWay && firstWay.strategyId) || curId;
  if (!isYield(s.ladderRealYield) && !s[LADDER_PIN.key] && usesLadder(next.strategyId) && !usesLadder(curId) && !usesLadder(lockedWith)) next[LADDER_PIN.key] = LADDER_PIN.value;
  return next;
}

/**
 * The one write (saveScenario's map), on the plan with its settings AS STORED (ScenarioRepository.getActiveScenarioAsStored):
 * the Stress settings whole, the root strategy block, and the log with one entry more. `defaults`: what a plan with no
 * Stress settings saved reads. `tested`: the two counts the person saw before pressing (kept with the entry, for the pages
 * that set a count beside the one on the day of the change). The plan document is not built here (it needs a run): the
 * caller adds it (lock.js documentPatch on the plan as this write leaves it).
 * @returns {{ ok: boolean, why?: string, patch: object, entry: object|null, stressAfter: object|null }}
 */
export function wayChangePatch(plan, { to = null, mix = null, back = null, at, defaults = null, tested = null } = {}) {
  const no = (why) => ({ ok: false, why, patch: {}, entry: null, stressAfter: null });
  if (!plan || !isObj(plan)) return no('notHere');
  if (typeof at !== 'string') return no('when');
  const stored = isObj(plan.stressTool && plan.stressTool.settings) ? plan.stressTool.settings : (defaults || {});
  const log = logOf(plan);
  const after = stressAfterChange(stored, { to, mix, back, at, firstWay: log.length ? log[0].was : null });
  const was = wayOf(stored), now = wayOf(after);
  if (!wayChanged(was, now) && !mixChanged(was, now)) return no('nothing');
  if (Math.abs(potTotalOf(after) - potTotalOf(stored)) > 0.5) return no('pot');
  const entry = { at, was, now, ...(back ? { back: true } : {}), ...(tested ? { tested: copy(tested) } : {}) };
  const strategy = { id: now.strategyId, params: copy(now.strategyParams), lockedAt: at, engineVersion: ENGINE_VERSION };
  return { ok: true, patch: { 'stressTool.settings': after, strategy, [LOG_ROOT]: [...log.map(copy), entry] }, entry, stressAfter: after };
}

/** The latest change under the lock as it stands, and what "Change it back" puts back (its `was`); null when none counts. */
export function latestChangeOf(plan) {
  const log = lockLogOf(plan);
  return log.length ? log[log.length - 1] : null;
}

// ---- the month after a change (MonthDecision.decideMonth) ----------------------------------------------------------------

/**
 * The Decision settings a month is worked out on, after a logged change (7.19.0). A locked plan's Decision copy is frozen
 * (its checksum marks every record "under these settings"), so it is never written; the month reads, on a copy, the way and
 * the mix the latest entry says, where they differ from those the plan was locked with: the four amounts in the latest
 * mix's proportions of the pension the copy holds, its weights, sleeve and glide, and the way's id and dials. A plan with
 * no log, or one changed and changed back, gets its Decision settings exactly as given (the same object); so does a plan whose
 * entries were made under an earlier lock, or one not locked (countsUnderLock).
 */
export function monthDecisionSettings(decisionSettings, plan) {
  const log = lockLogOf(plan);
  if (!log.length || !isObj(decisionSettings)) return decisionSettings;
  const first = log[0].was || {}, latest = log[log.length - 1].now || {};
  let out = null;
  if (text(first.mix) !== text(latest.mix) && isObj(latest.mix)) {
    out = { ...decisionSettings };
    const dTotal = potTotalOf(decisionSettings), nTotal = potTotalOf(latest.mix);
    if (dTotal > 0 && nTotal > 0) {
      const keys = POT_KEYS.filter((k) => latest.mix[k] !== undefined);
      for (const k of keys) out[k] = Math.round(dTotal * (+latest.mix[k] || 0) / nTotal);
      const diff = Math.round(dTotal) - keys.reduce((t, k) => t + out[k], 0);
      if (diff && keys.length) { const big = keys.reduce((a, k) => (out[k] > out[a] ? k : a), keys[0]); out[big] += diff; }
    }
    for (const k of MIX_KEYS.filter((x) => !POT_KEYS.includes(x))) { if (latest.mix[k] !== undefined) out[k] = copy(latest.mix[k]); else delete out[k]; }
  }
  if (wayChanged(first, latest)) {
    out = out || { ...decisionSettings };
    out.strategyId = latest.strategyId;
    out.strategyParams = copy(latest.strategyParams || {});
  }
  return out || decisionSettings;
}

// ---- reading the log for the pages ---------------------------------------------------------------------------------------

/**
 * The changes, newest first, for the pages (the plan document, History's Over the years): { at, day ('YYYY-MM-DD'), month
 * ('YYYY-MM'), way: { from, to } | null, mix: { from, to } (mixWordsOf) | null, back, tested, current }; `current` when it
 * counts under the lock as it stands (countsUnderLock), false for one made under an earlier lock.
 */
export function changesOf(plan) {
  return logOf(plan).map((e) => ({
    at: e.at, day: String(e.at || '').slice(0, 10), month: String(e.at || '').slice(0, 7),
    way: wayChanged(e.was, e.now) ? { from: e.was.strategyId, to: e.now.strategyId, dialsOnly: e.was.strategyId === e.now.strategyId } : null,
    mix: mixChanged(e.was, e.now) ? { from: mixWordsOf(e.was.mix), to: mixWordsOf(e.now.mix) } : null,
    back: e.back === true, tested: isObj(e.tested) ? e.tested : null, current: countsUnderLock(plan, e)
  })).reverse();
}
