/**
 * Saved-plan migrations (6.15.0, V7 plan step 2): the ONE ordered chain a plan moves through, from the
 * `schemaVersion` it was saved with up to SCHEMA_VERSION (./schema.js).
 *
 * Rules for every step — migrateScenario enforces the ones marked (enforced):
 *  - pure and synchronous: no storage, no DOM; the clock is passed in (`now`), never read;
 *  - it is handed a deep COPY and may change it in place (or return a new object); the caller's object is
 *    never touched;
 *  - it PATCHES paths and keeps every key it does not know. It never rebuilds an object from a fixed key
 *    list — that is how a plan once lost its strategy, plan document and holdings for good
 *    (src/firebase/scenarioMigration.js header). No root key may disappear (enforced);
 *  - idempotent: running it on its own output changes nothing (a repeat, or two tabs at once, is harmless);
 *  - it never touches `planDocument`, `planDocumentArchive`, `decisionTool.planOfRecord`,
 *    `decisionTool.planOfRecordArchive` or `decisionTool.history` (enforced, byte for byte);
 *  - it never touches ANY key inside `decisionTool.settings` of a plan that is locked or has records
 *    (enforced, byte for byte): that map is hashed by decisionSettingsChecksum, and a moved checksum orphans
 *    the recorded months and the plan of record;
 *  - from step 2 on, it never touches ANY key inside `stressTool.settings` of a LOCKED plan (enforced, byte for
 *    byte, per step): the lock promises the plan's figures do not move (6.19.0, fund and platform charges);
 *  - from step 4 on, it never touches ANY key inside `stressTool.settings` or `decisionTool.settings` of a locked plan
 *    (enforced, byte for byte, per step — the Decision side already is for a plan with records), and the only root keys it
 *    may add are the ones its entry names in `roots` (enforced): step 4 adds `stated` and `heldNow` beside the settings,
 *    never inside them (storage/stated.js), so no checksum, fingerprint or recorded month moves;
 *  - a step that throws, or breaks a rule above, abandons the WHOLE chain: the caller gets the object it
 *    passed in, `error` set, `changed` false — the stored plan is left as it is and opens as it is.
 *
 * Every step says (7.25.0) whether it needs the person (`ask`: a signed-in person whose plans are below a step that asks sees
 * one page and brings them up to date with one press — storage/upToDate.js — and nothing writes such a step silently)
 * and what it does in plain words (`says`, for that page). There are no reverse steps: the way back is the copy the page
 * offers to download first (RELEASING.md, "Saved-plan schema version").
 *
 * Deliberately NOT in step 1 (each stayed the lazy reader it was until step 4 wrote it down, 7.25.0):
 *  - the plan's start / timing pin (PlanTiming.pinTiming): it is derived from today's date and from the
 *    Budget's age, so it cannot be a pure step whose result is the same either side of 6 April. It is read in
 *    memory on load (StressRepository.loadStressDBAsync) and stored with the person's next save of the settings (7.12.0);
 *    step 4 writes it beside the settings of a locked plan only (a draft starts now until it is saved: stated.js draftStart);
 *  - the "Declining with age" spending bake (Stress and Decision copies): it is computed on the settings
 *    merged over defaults with Math.pow, and the Decision copy is checksummed;
 *  - the merge of default Stress settings: a default is not something the person saved.
 */
import { SCHEMA_VERSION, schemaVersionOf } from './schema.js';
import { ENGINE_VERSION } from '../strategies/version.js';
import { sortLegacyParams } from '../services/StrategyState.js';
import { normaliseHoldings, HOLDINGS_VERSION } from '../services/HoldingsRecord.js';
import { isChargesPct, DEFAULT_CHARGES_PCT } from '../services/Charges.js';
import { isIsaGrowth, DEFAULT_ISA_GROWTH } from '../services/IsaGrowth.js';
import { lockDateOf, STATED_ROOT, HELD_ROOT, ISA_FIXED, OURS_DEFAULT_KEYS, TIMING_KEYS, DECLINING_STRESS_KEYS, uncounted } from './stated.js';
import { getDefaultStressDB, loadedStressSettings, effectiveStressSettings } from '../services/PlanReading.js';
import { getDefaultStressSettings } from './stressDefaults.js';
import { timingPinPatch } from '../services/PlanTiming.js';
import { heldStatementOf } from '../services/MovingByClass.js';
import { usesLadder, isYield } from '../services/LadderYield.js';
import { keptYieldFor } from '../services/LadderYieldFromPrices.js';
import { spendingSmileFactor } from '../services/SpendingModel.js';
import { CADENCES } from '../services/DrawCadence.js';
import { ISA_DEFAULTS, DRAWDOWN_DEFAULTS } from '../constants.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isPlain = (v) => { if (!isObj(v)) return false; const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };

/**
 * Deep copy of plain objects and arrays, key order kept (so an untouched sub-object stays byte-identical).
 * Anything else — a string, a number, null, a Firestore Timestamp, a Date — is carried as it is.
 */
export function deepCopy(v) {
  if (Array.isArray(v)) return v.map(deepCopy);
  if (isPlain(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = deepCopy(v[k]); return o; }
  return v;
}

const iso = (now) => {
  const d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};
const bytes = (v) => { const s = JSON.stringify(v); return s === undefined ? 'undefined' : s; };

/** Locked, or something has been recorded against it (a month, or a tax year set up) — PlanLock's own test. */
export function decisionSettingsFrozen(scenario) {
  const dt = scenario && isObj(scenario.decisionTool) ? scenario.decisionTool : null;
  if (!dt) return false;
  if (isObj(dt.settings) && dt.settings.locked) return true;
  if (Array.isArray(dt.history) && dt.history.length) return true;
  return isObj(dt.taxYears) && Object.values(dt.taxYears).some((t) => t && t.yearSetupComplete);
}

/** Locked — the planner's own test (index.html planIsLocked: `!!decisionTool.settings.locked`). Records alone do not count. */
export function planLocked(scenario) {
  const dt = scenario && isObj(scenario.decisionTool) ? scenario.decisionTool : null;
  return !!(dt && isObj(dt.settings) && dt.settings.locked);
}

/** From this step on, a LOCKED plan's Stress settings are byte-for-byte protected (6.19.0). Step 1 shipped before the rule. */
const LOCKED_STRESS_GUARD_FROM = 2;
const stressSettingsBytes = (s) => bytes(s && isObj(s.stressTool) ? s.stressTool.settings : undefined);
/** From this step on, a locked plan's Decision settings are byte-for-byte protected too, and a step adds only the root keys it names (7.25.0). */
const SETTINGS_GUARD_FROM = 4;
const decisionSettingsBytes = (s) => bytes(s && isObj(s.decisionTool) ? s.decisionTool.settings : undefined);

/** The parts of a plan no migration may change, as text. */
function protectedParts(scenario) {
  const s = scenario || {};
  const dt = isObj(s.decisionTool) ? s.decisionTool : {};
  const out = {
    planDocument: bytes(s.planDocument),
    planDocumentArchive: bytes(s.planDocumentArchive),
    // what the person agreed to keep against the locked plan (7.7.0): a record of their own, as the document is
    planAmendments: bytes(s.planAmendments),
    // the phases, the reviews and the stored dismissals (7.10.0): the person's own, written only by their presses
    phases: bytes(s.phases),
    tasks: bytes(s.tasks),
    'decisionTool.planOfRecord': bytes(dt.planOfRecord),
    'decisionTool.planOfRecordArchive': bytes(dt.planOfRecordArchive),
    'decisionTool.history': bytes(dt.history)
  };
  if (decisionSettingsFrozen(s)) out['decisionTool.settings'] = bytes(dt.settings);
  return out;
}

// ============================================================================
// THE CHAIN — append only. Never edit a step that has shipped: add the next one.
// ============================================================================

/**
 * 0 → 1 (6.15.0). No figure on any plan moves. It writes down, once, what was being worked out again on
 * every load and saved only if the person happened to press Save:
 *  - the strategy block of a plan older than the strategy schema (ScenarioRepository.ensureStrategyBlock gave
 *    it a new `lockedAt` on every load): dated from the plan's own createdAt / lastModified;
 *  - the three renamed Stress keys (pacwMin / cgtMin / csh2Target → equityMin / bondMin / cashTarget), the
 *    old keys kept beside them;
 *  - a pre-6.13.0 flat `strategyParams` bag sorted into per-strategy `strategyState` on the Stress settings
 *    (StrategyState.sortLegacyParams: the flat fields themselves are left exactly as they are);
 *  - a holdings record that is not in today's shape (a bare array of lines, or no version mark).
 * The Decision settings are not touched on any plan, locked or not.
 */
function toV1(s, { now }) {
  if (!isObj(s.strategy)) {
    const at = typeof s.createdAt === 'string' && s.createdAt ? s.createdAt : typeof s.lastModified === 'string' && s.lastModified ? s.lastModified : iso(now);
    s.strategy = { id: 'pots-and-valves', params: {}, lockedAt: at, engineVersion: ENGINE_VERSION };
  }
  const st = isObj(s.stressTool) && isObj(s.stressTool.settings) ? s.stressTool.settings : null;
  if (st) {
    for (const [oldKey, key] of [['pacwMin', 'equityMin'], ['cgtMin', 'bondMin'], ['csh2Target', 'cashTarget']]) {
      if (st[oldKey] !== undefined && st[key] === undefined) st[key] = st[oldKey];
    }
    const sorted = sortLegacyParams(st);
    if (sorted !== st && isObj(sorted.strategyState)) st.strategyState = deepCopy(sorted.strategyState);
  }
  const h = s.holdings;
  if (Array.isArray(h) || (isObj(h) && h.version !== HOLDINGS_VERSION)) {
    s.holdings = { ...(isObj(h) ? h : {}), ...normaliseHoldings(h) };   // unknown keys on the record are kept
  }
  return s;
}

/**
 * 1 → 2 (6.19.0). Fund and platform charges (research/charges-setting.md §4; our rule 3 of 1 Oct 2026). An
 * UNLOCKED plan is given the default, 0.5% a year, in its Stress settings (`chargesPct`, percent a year) — every figure
 * it shows then takes the charge off. A LOCKED plan is not touched at all: not a key of its Stress or Decision settings,
 * its plan document, its archives or its history. It has no setting, which every engine reads as 0, so it keeps its
 * figures until it is unlocked (unlock then writes the default — index.html unlockDecisionSettings).
 *  - "Locked" is the planner's own flag (decisionTool.settings.locked). A plan with records but no lock flag (one from
 *    before auto-lock, never locked) is unlocked here as it is on screen; charges are a projection input only, so its
 *    recorded months do not move.
 *  - A valid charge already saved (0 included) is kept; an invalid one is replaced by the default.
 *  - A plan with no Stress settings is left without them: the reader gives an unlocked one the default
 *    (ScenarioRepository.getActiveStressSettings). Creating a one-key settings map here would hide the defaults.
 * Only the Stress settings are written, so decisionSettingsChecksum cannot move on any plan.
 */
function toV2(s) {
  if (planLocked(s)) return s;
  const st = isObj(s.stressTool) && isObj(s.stressTool.settings) ? s.stressTool.settings : null;
  if (!st) return s;
  if (!isChargesPct(st.chargesPct)) st.chargesPct = DEFAULT_CHARGES_PCT;
  return s;
}

/**
 * 2 → 3 (6.22.0). How the ISA and savings grow (research/saver-lock-and-savings-growth.md §3.4; our decision (B)
 * of 2 Oct 2026). An UNLOCKED plan is given "Mostly cash" (`isaGrowth: 'cash'`) in its Stress settings — its ISA then grows
 * like the cash in its pension, by last year's rise in prices less 1%. A LOCKED plan is not touched at all (the runner
 * enforces it for the Stress settings): it has no setting, which every engine reads as today's fixed 3% a year, so it
 * keeps its figures until it is unlocked (unlock then writes 'cash' — ScenarioRepository.unlockPatchesOf).
 *  - A valid choice already saved is kept; anything else is replaced by 'cash'.
 *  - A plan with no Stress settings is left without them (the reader gives an unlocked one the default).
 *  - A plan whose list of funds to test holds ISA funds gets 'cash' too: those funds still decide its ISA (config.isaMix).
 *  - What goes into ISAs each month (accumulationTool.settings.isaMonthly) is not written: none means nothing paid in,
 *    which is what the plan said before.
 *  - A plan made from a V7 answer before 6.22.0 for someone with no savings today but savings at the stop carries the
 *    savings at the stop as today's ISA too (the seed's stand-in, Q10; review of 6.22.0). Untouched since, its ISA today is
 *    written as the answer's £0: with the choice, the runs start from the ISA at retirement, the very same figure
 *    (PlanTiming.isaAtRetirementOf), and a saver's path, the age spin and the Timing projection no longer start from
 *    savings the person does not hold (seededIsaStandIn).
 * Only the Stress settings are written, so decisionSettingsChecksum cannot move on any plan.
 */
function toV3(s) {
  if (planLocked(s)) return s;
  const st = isObj(s.stressTool) && isObj(s.stressTool.settings) ? s.stressTool.settings : null;
  if (!st) return s;
  if (!isIsaGrowth(st.isaGrowth)) st.isaGrowth = DEFAULT_ISA_GROWTH;
  if (seededIsaStandIn(s, st)) st.isaBalance = 0;
  return s;
}

/**
 * Whether a plan still carries the seed's stand-in ISA: made from a V7 answer whose person had £0 of savings today and
 * savings at the stop above £0, retiring later, its ISA at retirement still the answer's ('override', the savings at the
 * stop) and its ISA today that same figure. Anything changed since — the ISA box, the Timing block, the answer — is left.
 */
function seededIsaStandIn(s, st) {
  const person = isObj(s.fromAnswer) && Array.isArray(s.fromAnswer.people) && isObj(s.fromAnswer.people[0]) ? s.fromAnswer.people[0] : null;
  const sv = person && isObj(person.savings) ? person.savings : null;
  const atStop = sv && isObj(sv.atStop) && typeof sv.atStop.middling === 'number' ? sv.atStop.middling : NaN;
  const par = isObj(st.potAtRetirement) ? st.potAtRetirement : null;
  return !!sv && sv.today === 0 && atStop > 0 && st.retired === false && !!par && par.source === 'override'
    && par.isa === atStop && st.isaBalance === atStop;
}

/**
 * 3 → 4 (7.25.0). A plan says, in its own stored fields, everything its test and its pages read (storage/stated.js, the
 * inventory). For each entry that applies, the value today's reader gives, at the moment of the upgrade (`now`), written
 * BESIDE the settings: `stated` ({ at, stress, decision, wrote }) and, for a saved list of funds, `heldNow` (what is held,
 * by class, dated). No figure moves: every reader takes the stated value where it used to infer the same one. Neither
 * settings map is touched on any plan, so no checksum, agreement or recorded month moves. One key outside both maps is
 * written in place: how often money is taken, under its new name (`decisionTool.cadence`), when only the old one holds it.
 * Pure given `now`, idempotent (a plan that already states is left as it is), every key kept.
 */
function toV4(s, { now }) {
  if (isObj(s[STATED_ROOT])) return s;
  const at = iso(now);
  const day = new Date(at);
  const raw = isObj(s.stressTool) && isObj(s.stressTool.settings) ? s.stressTool.settings : null;
  const stored = raw || {};
  const locked = planLocked(s);
  const stress = {}, decision = {}, wrote = [];
  let pinOrder = null;
  uncounted(() => {
    // the plan as it is read today, the old way, once (nothing it reads is counted)
    let bake = null;
    const loaded = loadedStressSettings(s, day, { bakeOut: (b) => { bake = b; } });
    if (locked) {
      // the defaults it has been tested with: every key it never saved, except ours (tax bands, the State Pension)
      const base = raw ? getDefaultStressDB().settings : getDefaultStressSettings();
      for (const k of Object.keys(base)) if (!OURS_DEFAULT_KEYS.includes(k) && !TIMING_KEYS.includes(k) && !(k in stored)) stress[k] = deepCopy(base[k]);
      // the absent keys its engines read as an old behaviour or a default in code
      if (!isChargesPct(stored.chargesPct)) stress.chargesPct = 0;
      if (!isIsaGrowth(stored.isaGrowth)) {
        stress.isaGrowth = ISA_FIXED;
        if (stored.isaReturn === undefined && !('isaReturn' in stress)) stress.isaReturn = ISA_DEFAULTS.RETURN;
      }
      if (!['ufpls', 'drawdown'].includes(stored.accessMethod)) stress.accessMethod = 'drawdown';   // reading/access.js ACCESS_METHODS; locked: every pound taxed
      if (loaded.protectionEscalateMonths == null) stress.protectionEscalateMonths = 12;
      if (loaded.recoveryBuffer == null) stress.recoveryBuffer = DRAWDOWN_DEFAULTS.RECOVERY_BUFFER;
      if (!loaded.dbIndexation) stress.dbIndexation = 'lpi5';
      if (!loaded.giaTaxBand) stress.giaTaxBand = 'basic';
      if (loaded.bedAndIsa === undefined) stress.bedAndIsa = true;
      // the Decision copy's "Declining with age" rewrite, made on every load (DecisionRepository.loadDecisionDBAsync)
      const ds = isObj(s.decisionTool) && isObj(s.decisionTool.settings) ? s.decisionTool.settings : null;
      if (ds && ds.spendingProfile === 'declining') {
        if (Array.isArray(ds.targetSchedule) && ds.targetSchedule.length) decision.targetSchedule = ds.targetSchedule.map((v, y) => Math.round((+v || 0) * spendingSmileFactor(y, 'declining')));
        decision.spendingProfile = 'flat';
        decision.spendingMigratedFrom = 'declining';
      }
    }
    // a locked plan's start, worked out from its lock when it was never saved (a draft is read from today by design: stated.js draftStart)
    const pin = locked ? timingPinPatch(stored, loaded) : null;
    if (pin) {
      for (const [k, v] of Object.entries(pin)) stress[k] = deepCopy(v);
      pinOrder = Object.keys(loaded).filter((k) => k in pin);   // where the reading put them: filled in the same order
    }
    // the Stress copy's "Declining with age" rewrite, made on every load (locked: what it reads can no longer change; a draft
    // is worked out from its own saved figures as ever, which is the same arithmetic on the same figures)
    if (bake && locked) for (const k of DECLINING_STRESS_KEYS) stress[k] = deepCopy(bake[k]);
    // the ladder: whether it keeps a cost (the day the plan was made) and the yield that keeps it (the gilt price copy)
    if (raw) {
      const eff = effectiveStressSettings(s, { now: day });
      if (eff && usesLadder(eff.ladderYieldKeep) && !isYield(eff.ladderRealYield) && !eff.ladderYieldFrom) {
        stress.ladderYieldKeep = eff.ladderYieldKeep;
        stress.ladderRealYield = keptYieldFor({ ...eff, strategyId: eff.ladderYieldKeep }, day);
      }
    }
  });
  // how often money is taken: under its new name, when only the old one holds it (outside both settings maps)
  const dt = isObj(s.decisionTool) ? s.decisionTool : null;
  if (dt && !CADENCES.includes(dt.cadence) && isObj(dt.settings) && CADENCES.includes(dt.settings.cadence)) {
    s.decisionTool = { ...dt, cadence: dt.settings.cadence };
    wrote.push('decisionTool.cadence');
  }
  s[STATED_ROOT] = { at, ...(locked ? { lockedAt: lockDateOf(s) } : {}), stress, decision, wrote, ...(pinOrder ? { pinOrder } : {}) };
  const held = heldStatementOf(s.holdings, at);
  if (held) s[HELD_ROOT] = held;
  return s;
}

export const MIGRATIONS = [
  { to: 1, name: 'Version stamp; strategy block, renamed Stress keys, per-strategy settings and holdings shape written once', up: toV1,
    ask: false, says: 'Older settings are written in today\'s shape; nothing about the plan changes.' },
  { to: 2, name: 'Fund and platform charges: 0.5% a year written into every unlocked plan; locked plans untouched', up: toV2,
    ask: false, says: 'A plan that is not locked is given fund and platform charges of 0.5% a year.' },
  { to: 3, name: 'How ISAs and savings grow: "Mostly cash" written into every unlocked plan; locked plans untouched', up: toV3,
    ask: false, says: 'A plan that is not locked has its ISAs and savings grow like cash.' },
  { to: 4, name: 'What the plan is read by, written into the plan itself (storage/stated.js); no figure moves', up: toV4, ask: true, roots: [STATED_ROOT, HELD_ROOT],
    says: 'The planner has changed since these plans were last saved. Some of what each plan is tested with was worked out every time it was opened: from the day it was made, from defaults it never saved, from a saved list of investments. Bringing a plan up to date writes those values into the plan as they are today, so no figure moves.' }
];

/** The first step above `version` that needs the person, or null: the page that brings plans up to date is shown for it. */
export function askingStepAbove(version, migrations = MIGRATIONS) {
  return migrations.find((m) => m.to > version && m.ask) || null;
}

/** True when a stored plan (normalised or raw) is below a step that needs the person (and not newer than this code). */
export function needsAsk(plan, migrations = MIGRATIONS) {
  if (!isObj(plan)) return false;
  const v = schemaVersionOf(plan);
  return v <= SCHEMA_VERSION && !!askingStepAbove(v, migrations);
}

/**
 * Move a plan up the chain.
 * @param {object} raw - a NORMALISED scenario document (normalizeScenario runs first; `id` may be present)
 * @param {{ now?: Date|string, migrations?: Array, target?: number }} [opts] - `now` for the steps;
 *   `migrations` / `target` exist for the tests (a deliberately bad step, a longer chain)
 * @returns {{ scenario: object, from: number, to: number, changed: boolean, error: Error|null, newer: boolean }}
 *   `scenario` is `raw` itself when nothing changed, when the plan is newer than this code (`newer`), or
 *   when a step failed (`error`); otherwise a new object. `changed` means "write this back".
 */
export function migrateScenario(raw, { now = new Date(), migrations = MIGRATIONS, target = SCHEMA_VERSION } = {}) {
  const from = schemaVersionOf(raw);
  const same = { scenario: raw, from, to: from, changed: false, error: null, newer: false };
  if (!isObj(raw)) return same;
  if (from > target) return { ...same, newer: true };
  if (from === target) return same;
  try {
    const before = protectedParts(raw);
    let cur = deepCopy(raw);
    let at = from;
    for (const step of migrations) {
      if (!(step.to > at)) continue;
      if (step.to !== at + 1) throw new Error('Migration chain has a gap: no step from version ' + at + ' to ' + (at + 1));
      const lockedStress = step.to >= LOCKED_STRESS_GUARD_FROM && planLocked(cur) ? stressSettingsBytes(cur) : null;
      const lockedDecision = step.to >= SETTINGS_GUARD_FROM && planLocked(cur) ? decisionSettingsBytes(cur) : null;
      const rootsBefore = step.to >= SETTINGS_GUARD_FROM ? new Set(Object.keys(cur)) : null;
      const out = step.up(cur, { now });
      if (out !== undefined) cur = out;
      if (!isObj(cur)) throw new Error('Migration to version ' + step.to + ' did not return a plan');
      if (lockedStress !== null && stressSettingsBytes(cur) !== lockedStress) throw new Error('Migration to version ' + step.to + ' changed the Stress settings of a locked plan, which no migration may touch');
      if (lockedDecision !== null && decisionSettingsBytes(cur) !== lockedDecision) throw new Error('Migration to version ' + step.to + ' changed the Decision settings of a locked plan, which no migration may touch');
      if (rootsBefore) {
        const added = Object.keys(cur).filter((k) => !rootsBefore.has(k) && k !== 'schemaVersion' && !(step.roots || []).includes(k));
        if (added.length) throw new Error('Migration to version ' + step.to + ' added root key(s) its entry does not name: ' + added.join(', '));
      }
      cur.schemaVersion = step.to;
      at = step.to;
      if (at === target) break;
    }
    if (at !== target) throw new Error('Migration chain stops at version ' + at + ', short of ' + target);
    const lost = Object.keys(raw).filter((k) => !(k in cur));
    if (lost.length) throw new Error('Migration dropped root key(s): ' + lost.join(', '));
    const after = protectedParts(cur);
    for (const k of Object.keys(before)) if (after[k] !== before[k]) throw new Error('Migration changed ' + k + ', which no migration may touch');
    return { scenario: cur, from, to: at, changed: true, error: null, newer: false };
  } catch (e) {
    return { ...same, error: e instanceof Error ? e : new Error(String(e)) };
  }
}
