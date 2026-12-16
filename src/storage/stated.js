/**
 * What a stored plan says in its own fields (7.25.0): the inventory of every reading that took something from OUTSIDE the
 * plan's stored fields, and the stored values that replace those readings.
 *
 * Until 7.25.0 an older plan — a locked one above all — was read by inference: an absent key meant an old behaviour, the
 * day the plan was made decided how its ladder was costed (with the gilt price copy bundled in the app), a saved list of
 * funds was summed by class when nothing newer said what was held, and some values were worked out again on every load.
 * Step 4 of the chain (./migrations.js toV4) writes, once, the value each of those readings gives at the moment of the
 * upgrade, so no figure moves; from then on the readers take what the plan says first and the old inference is only the
 * fallback for a plan not yet brought up to date.
 *
 * WHERE THE VALUES LIVE. Beside the settings, never inside them:
 *   `stated`   { at, stress: { key: value }, decision: { key: value } }
 *              `at` is the moment of the upgrade (ISO). `stress` and `decision` hold the values the Stress and Decision
 *              readings used to infer, by the settings key they stand for. The settings maps themselves are not touched by
 *              step 4 on any plan: `decisionSettingsChecksum` (which ties every recorded month and the plan of record to the
 *              plan), the agreements' fingerprint over the stored Stress settings (answers/plan/stressPanel.js
 *              settingsHashOf) and "Keep things as they are" (HouseholdDraw.splitFingerprint, over the settings as read,
 *              which come out the same) all hash exactly what they hashed before. No stored record is re-stamped.
 *   `heldNow`  { asOf, writtenAt, from, pension, isa, taxable, all, lines, ladderYears } — what is held, by class
 *              (shares, bonds, cash, other), as a dated statement (HELD_SHAPE below). Written by step 4 from a saved
 *              list of funds, and by every later change of that list (answers/plan/hold.js holdPatch); a newer statement
 *              replaces it whole. `isa`, `taxable` and `ladderYears` are the room the next release grows into ("what I
 *              hold now, against the way of drawing I chose"): null until something states them.
 *
 * HOW A READER TAKES THEM (statedValue / readStatedOf below): the stored settings first, as ever; then `stated`; then, only
 * for a plan below STATED_FROM (not yet brought up to date), the old inference, counted (noteFallback). A plan at
 * STATED_FROM or above with nothing stated for an entry had nothing to state: it was created in today's shape, or the entry
 * did not apply when it was brought up to date, and the reader takes the entry's own neutral reading without inferring.
 *
 * In the settings as READ (PlanReading.effectiveStressSettings) the values whose old reading was an ABSENT key (the charge,
 * how the ISA grows, the fixed ISA rate, how the tax-free part is taken, the engine's own defaults) travel as one read-only
 * mark, `readStated`, never as the settings key itself: so every word that says "this plan was locked before …" reads as
 * it did, and the mark is stripped before any save (PlanFromToday.withoutPotsAsOf). Values whose old reading already put
 * the key into the settings as read (the defaults merged under them, the plan's start, the "Declining with age" bake) go
 * in where that reading put them, with the same values.
 *
 * Pure: no storage, no DOM, no clock.
 */

/** The step that first writes `stated` and `heldNow`. A plan at or above it is read from what it says. */
export const STATED_FROM = 4;
export const STATED_ROOT = 'stated';
export const HELD_ROOT = 'heldNow';
/** The read-only mark on the settings as read (never stored: PlanFromToday.withoutPotsAsOf strips it). */
export const READ_MARK = 'readStated';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const versionOf = (plan) => { const v = plan && typeof plan === 'object' ? plan.schemaVersion : undefined; return Number.isInteger(v) && v >= 0 ? v : 0; };

/** True when the plan has been brought up to date: what it says is read, and nothing is inferred for it. */
export const isStatedPlan = (plan) => versionOf(plan) >= STATED_FROM;

/** The plan's stated values by kind ('stress' | 'decision'): a map, {} when it states none. Never the stored object. */
export function statedOf(plan, kind) {
  const st = plan && isObj(plan[STATED_ROOT]) ? plan[STATED_ROOT] : null;
  const m = st && isObj(st[kind]) ? st[kind] : null;
  return m ? { ...m } : {};
}

/** The dated statement of what is held, or null. */
export function heldNowOf(plan) {
  const h = plan && isObj(plan[HELD_ROOT]) ? plan[HELD_ROOT] : null;
  return h && isObj(h.pension) ? h : null;
}

// ---- the fallback counter (test-only reading; counting costs nothing in the app) ----------------------------------------

const fallbacks = new Map();
let suspended = 0;
/** Record that a reader inferred entry `id` for a plan not yet brought up to date. */
export function noteFallback(id) { if (!suspended) fallbacks.set(id, (fallbacks.get(id) || 0) + 1); }
/** Every fallback taken since the last reset, by entry id. */
export function fallbackCounts() { return Object.fromEntries(fallbacks); }
export function fallbackTotal() { let n = 0; for (const v of fallbacks.values()) n += v; return n; }
export function resetFallbacks() { fallbacks.clear(); }
/** Run `fn` without counting (the upgrade itself reads the plan the old way, once, to find what to write). */
export function uncounted(fn) { suspended++; try { return fn(); } finally { suspended--; } }

/**
 * The mark the settings as read carry for the "absent key" entries (READ_MARK): the stated Stress values whose key the
 * stored settings do not hold. Null when there are none.
 */
export function readStatedOf(plan, storedSettings) {
  // written for a locked plan, read while it stays locked: unlocked, it is a draft again and follows the app (the unlock
  // writes the charge and how the ISA grows into its settings, PlanCommit.unlockPatchesOf)
  if (!statedLockHolds(plan)) return null;
  const st = statedOf(plan, 'stress');
  const s = isObj(storedSettings) ? storedSettings : {};
  const out = {};
  for (const k of ABSENT_KEYS) if (k in st && s[k] === undefined) out[k] = st[k];
  if ('isaReturn' in out && (s.isaGrowth === 'cash' || s.isaGrowth === 'invested')) delete out.isaReturn;
  return Object.keys(out).length ? out : null;
}

/** Locked: the planner's own flag (decisionTool.settings.locked). */
export function lockedPlan(plan) {
  const dt = plan && isObj(plan.decisionTool) ? plan.decisionTool : null;
  return !!(dt && isObj(dt.settings) && dt.settings.locked);
}

/** The lock's own date as stored (decisionTool.settings.lockedAt), as text; '' when it has none. */
export const lockDateOf = (plan) => { const ds = plan && isObj(plan.decisionTool) && isObj(plan.decisionTool.settings) ? plan.decisionTool.settings : null; return ds && ds.lockedAt != null ? String(ds.lockedAt) : ''; };

/**
 * Whether what a locked plan states it was tested with still holds: the plan is locked, by the lock it was brought up to date
 * under (`stated.lockedAt`). Unlocked, it is a draft and follows the app; locked again later, the new lock wrote what it was
 * tested with, and the old statement is not laid under it.
 */
export function statedLockHolds(plan) {
  if (!lockedPlan(plan)) return false;
  const st = plan && isObj(plan[STATED_ROOT]) ? plan[STATED_ROOT] : null;
  return !st || st.lockedAt === undefined || st.lockedAt === lockDateOf(plan);
}

/** A stated value carried by settings as read (READ_MARK), or undefined. */
export function markedValue(settings, key) {
  const m = settings && isObj(settings[READ_MARK]) ? settings[READ_MARK] : null;
  return m && key in m ? m[key] : undefined;
}

// ---- THE INVENTORY ---------------------------------------------------------------------------------------------------
//
// One entry for every reading that takes something from outside the plan's own stored fields. `kind`:
//   'absent'    an absent key read as an old behaviour or a default in code
//   'dayMade'   the day the plan was made
//   'list'      a saved list
//   'prices'    the gilt price copy bundled in the app
//   'everyLoad' worked out again on every load, stored only if the person happened to save
//   'renamed'   a renamed key read under its old name
// `stored`: the stored path that says it after the upgrade. `today`: what the reader gives (the value written). `since`:
// the release the reading dates from. `step`: the step that writes it (1–3 wrote theirs into the settings; 4 into
// `stated` / `heldNow` or, for a key outside both settings maps, the key itself). `applies`: which plans. `ours`: true for a
// value we maintain and date on the Assumptions page (it follows the app and is never written); `left`: not written in this
// release, with the reason.

/** The Stress keys whose old reading was an absent key, carried as READ_MARK (never into the settings key itself). */
export const ABSENT_KEYS = Object.freeze(['chargesPct', 'isaGrowth', 'isaReturn', 'accessMethod', 'protectionEscalateMonths', 'recoveryBuffer', 'dbIndexation', 'giaTaxBand', 'bedAndIsa']);
/** The value step 4 writes for "the ISA grows at the fixed rate" (no choice made: a plan locked before the choice). */
export const ISA_FIXED = 'fixed';
/** The defaults merged under a locked plan's Stress settings that are OURS (dated on the Assumptions page): never written. */
export const OURS_DEFAULT_KEYS = Object.freeze(['pa', 'brl', 'hrl', 'statePension', 'statePensionYear']);
/** The keys of the "Declining with age" rewrite of the Stress copy, and of the Decision copy. */
export const DECLINING_STRESS_KEYS = Object.freeze(['incomeShape', 'incomeSteps', 'shapeAgeNow', 'targetSchedule', 'spendingProfile', 'spendingMigratedFrom']);
export const DECLINING_DECISION_KEYS = Object.freeze(['targetSchedule', 'spendingProfile', 'spendingMigratedFrom']);
/** The ladder's kept yield, as stated: the saved way it keeps (null: none kept) and the yield (null: none found, the assumption is read). */
export const LADDER_KEYS = Object.freeze(['ladderYieldKeep', 'ladderRealYield']);

export const INVENTORY = Object.freeze([
  // ---- written by step 4 -------------------------------------------------------------------------------------------
  { id: 'charges', kind: 'absent', step: 4, since: '6.19.0', stored: 'stated.stress.chargesPct',
    applies: 'a locked plan with no charges setting', today: '0: no fund or platform charges (Charges.chargesPctOf)',
    reader: 'Charges.chargesPctOf, SimulationConfig' },
  { id: 'isaGrowth', kind: 'absent', step: 4, since: '6.22.0', stored: "stated.stress.isaGrowth ('fixed')",
    applies: 'a locked plan with no choice of how the ISA grows', today: 'no choice: the ISA grows at the fixed rate (IsaGrowth.isaGrowthOf → null)',
    reader: 'IsaGrowth.isaGrowthOf, SimulationConfig' },
  { id: 'isaReturn', kind: 'absent', step: 4, since: '6.22.0', stored: 'stated.stress.isaReturn',
    applies: 'a locked plan whose ISA grows at the fixed rate and that saved no rate', today: 'ISA_DEFAULTS.RETURN (3% a year), the engines\' `isaReturn ?? 3%`',
    reader: 'SimulationConfig (config.isaReturn)' },
  { id: 'accessMethod', kind: 'absent', step: 4, since: '7.12.0', stored: 'stated.stress.accessMethod',
    applies: 'a locked plan that saved no way of taking the tax-free part', today: "'drawdown': every pound taxed (reading/access.js accessMethodOf, SimulationConfig `|| 'drawdown'`)",
    reader: 'reading/access.js accessMethodOf, SimulationConfig' },
  { id: 'engineDefaults', kind: 'absent', step: 4, since: '6.x (each key\'s own)', stored: 'stated.stress.{protectionEscalateMonths, recoveryBuffer, dbIndexation, giaTaxBand, bedAndIsa}',
    applies: 'a locked plan that saved none of them', today: "12 months, DRAWDOWN_DEFAULTS.RECOVERY_BUFFER, 'lpi5', 'basic', true (SimulationConfig's fallbacks)",
    reader: 'SimulationConfig' },
  { id: 'settingsDefaults', kind: 'absent', step: 4, since: '6.x (the merge under stored settings)', stored: 'stated.stress.<each default key the plan never saved>',
    applies: 'a locked plan: every key of the defaults merged under its Stress settings (PlanReading.getDefaultStressDB; with no Stress settings saved, storage/stressDefaults.js) that it never saved, except ours',
    today: 'the default in code', reader: 'PlanReading.migrateStressSettings, storedStressSettings' },
  { id: 'ladderKeep', kind: 'dayMade', step: 4, since: '7.15.0', stored: 'stated.stress.ladderYieldKeep, stated.stress.ladderRealYield',
    applies: 'a plan whose saved way buys a ladder and that holds no yield of its own (any plan: the reading decided by its createdAt / madeAt)',
    today: 'the saved way, kept when the plan was made before KEPT_YIELD_MADE_BEFORE, else none (LadderYield.ladderYieldMarkOf)',
    reader: 'LadderYield.ladderYieldMarkOf' },
  { id: 'ladderYield', kind: 'prices', step: 4, since: '7.15.0', stored: 'stated.stress.ladderRealYield',
    applies: 'a plan with a kept ladder yield (above)', today: 'the one yield at which its ladder costs what it did on the gilt price copy bundled in the app, solved on every read (reading/ladderYield.js withLadderYield)',
    reader: 'reading/ladderYield.js withLadderYield' },
  { id: 'timingPin', kind: 'everyLoad', step: 4, since: '6.4.0 / 6.13.5 / 7.4.0', stored: 'stated.stress.{firstTaxYear, retired, retireAge, currentAgeAsOf, legacyFirstTaxYear}',
    applies: 'a locked plan whose start was never saved: worked out from its lock (PlanMove.withLockedStart) and the age (PlanTiming.pinTiming)',
    today: 'the start as read at the moment of the upgrade (PlanTiming.timingPinPatch)', reader: 'PlanReading.migratedStressSettings' },
  { id: 'decliningStress', kind: 'everyLoad', step: 4, since: '6.2.1', stored: 'stated.stress.{incomeShape, incomeSteps, shapeAgeNow, targetSchedule, spendingProfile, spendingMigratedFrom}',
    applies: "a plan whose Stress settings still say 'declining'", today: 'the old smile baked into the income steps on every load (PlanReading.migrateStressSettings)',
    reader: 'PlanReading.migrateStressSettings' },
  { id: 'decliningDecision', kind: 'everyLoad', step: 4, since: '6.2.1', stored: 'stated.decision.{targetSchedule, spendingProfile, spendingMigratedFrom}',
    applies: "a locked plan whose Decision settings still say 'declining'", today: 'the old smile baked into the saved schedule on every load (DecisionRepository.loadDecisionDBAsync)',
    reader: 'DecisionRepository.loadDecisionDBAsync' },
  { id: 'drawCadence', kind: 'renamed', step: 4, since: '6.23.0', stored: 'decisionTool.cadence',
    applies: 'a plan that keeps how often it draws only under its old name (decisionTool.settings.cadence)', today: 'the old key read in place of the new (DrawCadence.drawCadenceOf)',
    reader: 'DrawCadence' },
  { id: 'heldList', kind: 'list', step: 4, since: '7.15.0', stored: 'heldNow (pension, isa, taxable, all by class; asOf)',
    applies: 'a plan with a saved list of funds of any value', today: 'the list summed by class whenever nothing newer says what is held (MovingByClass.mixTodayOf, heldListByClass)',
    reader: 'MovingByClass.mixTodayOf' },
  // ---- written by the earlier steps, into the settings themselves --------------------------------------------------
  { id: 'strategyBlock', kind: 'everyLoad', step: 1, since: '6.15.0', stored: 'strategy', applies: 'a plan older than the strategy schema', today: 'the incumbent strategy dated from the plan' },
  { id: 'renamedStressKeys', kind: 'renamed', step: 1, since: '6.15.0', stored: 'stressTool.settings.{equityMin, bondMin, cashTarget}', applies: 'pacwMin / cgtMin / csh2Target', today: 'the old keys copied' },
  { id: 'flatParams', kind: 'renamed', step: 1, since: '6.15.0', stored: 'stressTool.settings.strategyState', applies: 'a pre-6.13.0 flat strategyParams bag', today: 'sorted per strategy' },
  { id: 'holdingsShape', kind: 'everyLoad', step: 1, since: '6.15.0', stored: 'holdings', applies: 'a holdings record not in today\'s shape', today: 'normalised' },
  { id: 'chargesUnlocked', kind: 'absent', step: 2, since: '6.19.0', stored: 'stressTool.settings.chargesPct', applies: 'an unlocked plan', today: '0.5% a year' },
  { id: 'isaGrowthUnlocked', kind: 'absent', step: 3, since: '6.22.0', stored: 'stressTool.settings.isaGrowth', applies: 'an unlocked plan', today: "'cash'" },
  { id: 'seededIsaStandIn', kind: 'everyLoad', step: 3, since: '6.22.0', stored: 'stressTool.settings.isaBalance', applies: 'an unlocked plan carrying the seed\'s stand-in ISA', today: '£0' },
  // ---- ours to maintain: follow the app, never written ---------------------------------------------------------------
  { id: 'taxBands', ours: true, kind: 'absent', since: '—', stored: null, applies: 'pa, brl, hrl merged under the settings (and the Decision readers\' `|| 12570` …)', today: "this tax year's rules", reason: "a tax year's rules are ours, dated on the Assumptions page" },
  { id: 'statePensionDefault', ours: true, kind: 'absent', since: '—', stored: null, applies: 'statePension, statePensionYear merged under the settings', today: 'the full new State Pension', reason: "the State Pension's amount is ours, and the reading says it assumed it" },
  { id: 'ladderAssumption', ours: true, kind: 'absent', since: '7.15.0', stored: null, applies: 'a ladder with no yield of its own and none kept', today: 'LADDER_YIELD_ASSUMPTION', reason: 'the ladder yield assumption is ours, dated on the Assumptions page, where the plan does not keep its own' },
  { id: 'marketAssumptions', ours: true, kind: 'absent', since: '—', stored: null, applies: 'returns, inflation, the cash model, the plan of record\'s CPI', today: 'the dated assumptions', reason: 'market assumptions are ours, dated on the Assumptions page' },
  // ---- left in this release, with the reason -------------------------------------------------------------------------
  { id: 'draftDefaults', left: 'drafts follow the app: an unlocked plan reads the defaults, the plan\'s start from today and the default way of taking the tax-free part until it is locked (the lock writes what it was tested with: answers/plan/lock.js)', kind: 'absent', since: '—', stored: null },
  { id: 'draftStart', left: 'a draft that never saved its start is read from today by design (it starts now until it is saved), and its own first save in the planner writes the start (StressRepository, 6.13.5); writing it here would stop a draft following today', kind: 'everyLoad', since: '6.4.0', stored: null },
  { id: 'laterDraft', left: 'a draft whose saved start is later than it should be is read from today by design and written by its own next Save (PlanMove.laterDraftOf); locked plans never are', kind: 'everyLoad', since: '7.4.0', stored: null },
  { id: 'lockedWords', left: 'the words "this plan was locked before charges / the choice were added" read the stored settings and the lock; they stay true after the upgrade and `stated` says the same fact; they move to `stated` when the fallbacks are removed', kind: 'absent', since: '6.19.0 / 6.22.0', stored: null },
  { id: 'heldListElsewhere', left: 'the pension today read from the saved list (PensionToday, SaverReading, Review), and the list shown by class on the plan document and the close: they show the list itself, a fact the person typed; the next release reads them from the statement', kind: 'list', since: '7.6.0 / 7.15.0', stored: null },
  { id: 'checkInCadence', left: 'a plan locked while saving that never chose how often it checks in is read as monthly from its pot records (answers/plan/checkIn.js legacy): it moves no figure of the test', kind: 'absent', since: '7.10.0', stored: null },
  { id: 'taxYearSetUpOn', left: 'a tax year set up before the set-up kept what the plan said is compared both ways (reading/thisYear.js): a record, never re-stamped', kind: 'absent', since: '7.12.0', stored: null },
  { id: 'dbStartAge', left: 'a final-salary start saved as a year only has its age read from the year and the start age, both stored', kind: 'everyLoad', since: '6.x', stored: null },
  { id: 'budgetAge', left: 'the Budget\'s newer age folded into the Stress copy is the plan\'s own stored field, read as it is', kind: 'everyLoad', since: '6.13.5', stored: null }
]);

export const inventoryEntry = (id) => INVENTORY.find((e) => e.id === id) || null;

// ---- what will be written, in the person's terms (the page that brings plans up to date) -----------------------------

const CADENCE_WORDS = Object.freeze({ monthly: 'every month', quarterly: 'every three months', annual: 'once a year' });
const pctWords = (v) => (Math.round(v * 1000) / 10).toFixed(1) + '%';
const taxYearWords = (y) => y + ' to ' + (y + 1);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** A stored day ('YYYY-MM-DD') as a person reads it ('4 March 2025'); '' when it is not one. */
export function dayWords(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof day === 'string' ? day : '');
  return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : '';
}

/**
 * The lines the page lists for one plan: what step 4 writes into it, in the person's terms, from its stated values (the plan
 * as it will be stored). Every line ends by saying it is read as it is today, so no figure moves.
 * @param {object} upgraded   the plan after the chain (holds `stated` / `heldNow`)
 * @returns {string[]}
 */
export function statedLines(upgraded) {
  const st = statedOf(upgraded, 'stress');
  const dc = statedOf(upgraded, 'decision');
  const out = [];
  const tested = ', as this plan has been tested since it was locked';
  if ('chargesPct' in st) out.push('Fund and platform charges: ' + (st.chargesPct > 0 ? pctWords(st.chargesPct) + ' a year' : 'none') + tested);
  if (st.isaGrowth === ISA_FIXED) out.push('How your ISAs and savings grow: a fixed ' + pctWords(typeof st.isaReturn === 'number' ? st.isaReturn : 0.03) + ' a year' + tested);
  if (st.accessMethod === 'drawdown') out.push('How the tax-free part of your pension is taken: every pound taxed (the tax-free part kept separate or already taken)' + tested);
  else if (st.accessMethod === 'ufpls') out.push('How the tax-free part of your pension is taken: a quarter of each payment tax-free' + tested);
  const defaults = Object.keys(st).filter((k) => !ABSENT_KEYS.includes(k) && !LADDER_KEYS.includes(k) && !DECLINING_STRESS_KEYS.includes(k) && !TIMING_KEYS.includes(k));
  if (defaults.length) out.push('Settings this plan never saved but has always been tested with, such as how much is cut in a bad year: kept at the values it has been tested with');
  if (st.ladderYieldKeep && typeof st.ladderRealYield === 'number') out.push('The yield your gilt ladder is costed at: ' + pctWords(st.ladderRealYield) + ' a year above inflation, the yield at which it costs what it did on the last gilt prices we used');
  const pinned = TIMING_KEYS.filter((k) => k in st);
  if (pinned.length) {
    const ty = typeof st.firstTaxYear === 'number' && st.firstTaxYear > 0 ? st.firstTaxYear : typeof st.legacyFirstTaxYear === 'number' && st.legacyFirstTaxYear > 0 ? st.legacyFirstTaxYear : null;
    out.push('When your plan starts: ' + (ty ? 'the ' + taxYearWords(ty) + ' tax year, ' : '') + 'as the plan reads it today, saved so it no longer depends on the day you open it');
  }
  if (st.spendingMigratedFrom === 'declining' || dc.spendingMigratedFrom === 'declining') out.push('Spending that falls with age: written into your income steps as the plan reads it today');
  const held = heldNowOf(upgraded);
  if (held) out.push('What you hold: your saved list of investments added up into shares, bonds, cash and other' + (dayWords(held.asOf) ? ', as at ' + dayWords(held.asOf) : ''));
  const wrote = upgraded && isObj(upgraded[STATED_ROOT]) && Array.isArray(upgraded[STATED_ROOT].wrote) ? upgraded[STATED_ROOT].wrote : [];
  if (wrote.includes('decisionTool.cadence')) out.push('How often you take money: ' + (CADENCE_WORDS[upgraded.decisionTool.cadence] || upgraded.decisionTool.cadence) + ', as you chose it, kept where the planner now looks for it');
  return out;
}

/** The timing keys step 4 may state (PlanTiming.TIMING_PIN_KEYS, repeated here so this module stays a leaf). */
export const TIMING_KEYS = Object.freeze(['firstTaxYear', 'retired', 'retireAge', 'currentAgeAsOf', 'legacyFirstTaxYear']);

/** The statement's shape (HELD_ROOT): what each field holds. Pinned by tests/stated.test.js against PlanTiming and the writers. */
export const HELD_SHAPE = Object.freeze({
  asOf: "'YYYY-MM-DD' | null — the day the figures are for",
  writtenAt: 'ISO — when the statement was written',
  from: "'saved-list' | 'typed' — where it came from: the saved list, or figures typed (7.26.0) or said on a locked plan (7.32.0)",
  pension: '{ shares, bonds, cash, other } pounds in pensions',
  isa: '{ shares, bonds, cash, other } | null — pounds in ISAs',
  taxable: '{ shares, bonds, cash, other } | null — pounds in taxable accounts',
  all: '{ shares, bonds, cash, other } — every line, every wrapper',
  lines: 'number — how many lines the list had',
  ladderYears: 'null — the ladder years funded (a later release)',
  lastRecord: "'YYYY-MM' | null, optional — on a statement said on a locked plan (7.32.0), the newest month recorded when it was said; absent on every other"
});
