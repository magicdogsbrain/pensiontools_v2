/**
 * The lock as a commit, and the unlock — the pure parts (6.38.0, "Lock the plan" in the preview: research/v7/road-to-7.md
 * step 6). Lifted, line for line, out of the repositories the preview may not reach (tests/v7/boundaries.test.js rule 3a):
 *
 *   from storage/ScenarioRepository.js   getDefaultDecisionSettings, seedDecisionFromStress, chargesPatchOnUnlock,
 *                                        unlockPatchesOf, budgetSharedFromOf, BUDGET_OWN_SIDE, ownSideOf, sharedBudgetView
 *   from storage/DecisionRepository.js   decisionSettingsChecksum
 *   from services/PlanLock.js            the body of buildPlanOfRecord, as planOfRecordFor(decisionSettings, now)
 *
 * The strategy switch (6.40.0, "How the money is taken" in the preview: research/v7/way-and-mix.md 6), lifted the same way
 * out of index.html — restoredParamsFor, the dial reading of useSpecStrategy (dialParams) and switchStressStrategy's patch
 * (switchPatch); the planner calls them, so V7's "Use this way of drawing" writes the fields the planner's switch writes.
 *
 * Each repository keeps its name as a re-export, so nothing the planner calls changes (the precedent:
 * services/SimulationConfig.js lifted out of StressRepository.js in 6.31.0).
 *
 * Pure: no storage, no DOM, no clock — the date arrives as `now`.
 */
import { DRAWDOWN_DEFAULTS, ISA_DEFAULTS } from '../constants.js';
import { deriveTiming, planYearOf } from './PlanTiming.js';
import { settingsAsSeenFromToday } from './PlanFromToday.js';
import { DEFAULT_CHARGES_PCT, isChargesPct } from './Charges.js';
import { DEFAULT_ISA_GROWTH, isIsaGrowth } from './IsaGrowth.js';
import { simpleHash } from '../utils/MathUtils.js';
import { generateDrawdownSchedule } from './DrawdownService.js';
import { pensionLockOf, closedMonthsIn } from './PensionLock.js';
import { withSpDay } from './StatePensionStart.js';
import { generateGlidepathSchedule } from './GlidepathService.js';
import { ENGINE_VERSION } from '../strategies/version.js';
import { switchStrategy, cleanParams, allowedKeys } from './StrategyState.js';
import { tagPortfolio, allocationFromTags } from './PortfolioTagger.js';

/**
 * Default decision settings for a new scenario
 */
/**
 * Whether the way of drawing can be paid for (7.12.0): one reading, from the run the lock already makes ({ p, r }). Null when
 * it can (`r.affordable` is not false, and a plan still saving's middle pot buys it: `r.middleBuys` is not false). A gilt ladder: what it costs, the pots it is paid from (the pension, and the ISA unless
 * it is held aside: stressTest.js availablePot) and how far short; any other way: its own shortfall and reason.
 * A lock tested on what is held (`run.heldAtLock`, src/reading/heldAtLock.js) is never refused for what the plan's ladder costs:
 * null whenever the plan's ladder is built (its years and rungs are there for the document's months).
 * @returns {null | { ladder: boolean, cost: number|null, pots: number|null, short: number|null, isa: boolean, reason: string|null }}
 */
export function lockFitOf(run, { stopped: stoppedNow = null } = {}) {
  const r = run && run.r;
  // a plan still saving whose middle pot at the stop cannot buy its way (7.26.1, stressTest middleBuys): its lives are counted,
  // each with its own pot, but the plan locks on the middle pot, so the lock refuses as it did, with what that pot is short
  const middle = !!r && r.middleBuys === false && Number.isFinite(+r.middleShort);
  if (!r || (r.affordable !== false && !middle)) return null;
  // a lock tested on what is held (lastsRun.runForDocument `heldAtLock`): what the plan's ladder costs at the day's figures is
  // not what was bought, and a move in gilt prices alone never reads as gilts missing; its document says how much of the ladder
  // is held and its count shows the risk. Refused only when the plan's own ladder cannot be built (no years for its months)
  if (run && run.heldAtLock && typeof run.heldAtLock === 'object' && heldLadderBuilt(r)) return null;
  const p = (run && run.p) || {};
  const isa = !p.isaHold && (+p.isa || 0) > 0;
  // (7.26.2) a plan whose work has stopped: its pots are what it has now, never "when you stop" (the words: plannerWords.js).
  // (F1b) whether work has stopped is the caller's, read on the day from the plan's settings (PlanTiming.workStoppedOf): the run's
  // timing mode alone called a person at the stop month, who has not yet said so, still working
  const stopped = (typeof stoppedNow === 'boolean' ? stoppedNow : typeof p.timingMode === 'string' && p.timingMode !== 'future') ? { stopped: true } : {};
  const plan = r.plan && typeof r.plan === 'object' ? r.plan : null;
  if (middle) {
    const short = Math.round(+r.middleShort);
    if (plan) { const cost = Math.round(+plan.total || 0); return { ladder: true, cost, pots: cost - short, short, isa, reason: null, ...stopped }; }
    return { ladder: false, cost: null, pots: null, short, isa, reason: r.middleReason || null };
  }
  if (plan) {
    const cost = Math.round(+plan.total || 0), short = Math.round(-(+plan.spare || 0));
    return { ladder: true, cost, pots: cost - short, short, isa, reason: null, ...stopped };
  }
  return { ladder: false, cost: null, pots: null, short: Number.isFinite(+r.shortfall) ? Math.round(+r.shortfall) : null, isa, reason: r.reason || null };
}

/** The plan's ladder as built by its run (r.plan): its years and its rungs, as the document's readers need them (LadderPosition.documentLadder). */
const heldLadderBuilt = (r) => !!(r && r.plan && typeof r.plan === 'object' && Array.isArray(r.plan.years) && r.plan.years.length && Array.isArray(r.plan.orders));

/**
 * A plan already locked when its gilt ladder cost more than its pots (7.12.0, an old document: strategy.r.affordable false):
 * { short } for the words at the top of its document, else null. Nothing stored changes. A document that records what was held
 * when it was locked (`heldAtLock`) says how much of the ladder was held instead, and its count on that: null.
 */
export function lockedShortOf(doc) {
  if (doc && doc.heldAtLock && typeof doc.heldAtLock === 'object') return null;
  const s = doc && doc.strategy;
  const fit = s && s.contract ? lockFitOf({ p: s.p || {}, r: s.r || null }) : null;
  return fit && fit.ladder && fit.short > 0 ? { short: fit.short } : null;
}

export function getDefaultDecisionSettings() {
  return {
    equityMin: DRAWDOWN_DEFAULTS.EQUITY_MIN,
    bondMin: DRAWDOWN_DEFAULTS.BOND_MIN,
    cashTarget: DRAWDOWN_DEFAULTS.CASH_TARGET,
    duration: DRAWDOWN_DEFAULTS.DURATION_YEARS,
    baseSalary: DRAWDOWN_DEFAULTS.BASE_SALARY,
    protectionFactor: DRAWDOWN_DEFAULTS.PROTECTION_FACTOR,
    recoveryBuffer: DRAWDOWN_DEFAULTS.RECOVERY_BUFFER,
    consecutiveLimit: DRAWDOWN_DEFAULTS.CONSECUTIVE_LIMIT,
    spStartDate: null,
    spWeeklyAmount: 0,
    statePension: 0,
    statePensionYear: 0,
    // ISA as a depleting pot (see design/settings-model.md). read by both engines.
    isaBalance: 0,
    isaReturn: ISA_DEFAULTS.RETURN,
    isaMin: ISA_DEFAULTS.MIN,
    isaDrawdownStrategy: ISA_DEFAULTS.DRAWDOWN_STRATEGY,
    // Taxable sleeve (GIA): an existing unwrapped account today, what it holds (drives the tax it
    // suffers — gilts are CGT-free), the holder's marginal rate, whether to bed-and-ISA £20k/yr,
    // and relevant UK earnings (sets the SIPP room for a windfall). Read by both engines.
    taxableStart: 0,
    taxableMix: 'equity',
    giaTaxBand: 'basic',
    bedAndIsa: true,
    relevantEarnings: 0
  };
}

/**
 * Seed DECISION settings from the Stress Tester's current settings — the reverse direction:
 * "I've found a plan that survives the stress tests; run the Decision Tool on these settings."
 * Converts the protection unit (Stress multiplier → Decision percent).
 * Does NOT set `locked` — the user still reviews and saves (which locks as usual).
 * @param {object} stressSettings
 * @param {object} [currentDecision={}] - existing Decision settings to overlay onto
 * @returns {object} new Decision settings
 */
/**
 * (F1c) The Decision copy with the plan's State Pension day when it holds no date of its own: the one the plan's test counts
 * from (StatePensionStart.withSpDay on the plan's Stress settings, which hold the person's age), so the yardstick counts the
 * State Pension from that day too, never from 6 April or not at all. The copy itself when it has a date or nothing says one.
 */
function spDayOfRecord(s, stress, now) {
  if (!stress || (s.spStartDate && +s.spWeeklyAmount > 0)) return s;
  const fty = +s.firstTaxYear > 0 ? +s.firstTaxYear : +stress.firstTaxYear;
  const sd = withSpDay({ ...stress, ...(fty > 0 ? { firstTaxYear: fty } : {}) }, now);
  if (!sd || sd === stress || !sd.spStartDate || stress.spStartDate === sd.spStartDate) return s;
  return { ...s, spStartDate: sd.spStartDate, spWeeklyAmount: sd.spWeeklyAmount };
}

/**
 * A key nobody gave (neither the Stress settings nor the Decision copy) is left out, never written as undefined: the store
 * refuses an undefined value, and a plan whose Settings were saved only where changed (step S) need not carry every key.
 */
const withoutUnset = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function seedDecisionFromStress(stressSettings, currentDecision = {}) {
  const s = stressSettings || {};
  return withoutUnset({
    ...getDefaultDecisionSettings(),
    ...currentDecision,
    equityMin: s.equityMin,
    bondMin: s.bondMin,
    cashTarget: s.cashTarget,
    duration: s.duration,
    baseSalary: s.baseSalary,
    spStartDate: s.spStartDate ?? currentDecision.spStartDate ?? null,
    spWeeklyAmount: s.spWeeklyAmount ?? currentDecision.spWeeklyAmount ?? 0,
    consecutiveLimit: s.consecutiveLimit ?? currentDecision.consecutiveLimit,
    recoveryBuffer: s.recoveryBuffer ?? currentDecision.recoveryBuffer,
    disableProtection: s.disableProtection ?? currentDecision.disableProtection ?? false,
    // protection unit: Stress multiplier → Decision percent (0.8 → 20)
    protectionEscalateMonths: s.protectionEscalateMonths ?? currentDecision.protectionEscalateMonths ?? 12,
    protectionFactor: s.protectionMult != null
      ? Math.round((1 - s.protectionMult) * 100)
      : currentDecision.protectionFactor,
    isaBalance: s.isaBalance ?? 0,
    isaReturn: s.isaReturn ?? ISA_DEFAULTS.RETURN,
    isaMin: s.isaMin ?? ISA_DEFAULTS.MIN,
    isaDrawdownStrategy: s.isaDrawdownStrategy ?? ISA_DEFAULTS.DRAWDOWN_STRATEGY,
    taggedFunds: (s.taggedFunds || []).map((f) => ({ ...f })),
    allocMode: s.allocMode ?? currentDecision.allocMode,
    subAsset: s.subAsset ?? null,
    diversifierStart: s.diversifierStart ?? 0,
    glideEndgame: s.glideEndgame ?? null,
    equityGlideEnabled: s.equityGlideEnabled ?? false,
    spendingProfile: s.spendingProfile ?? currentDecision.spendingProfile ?? 'flat',
    accessMethod: s.accessMethod ?? currentDecision.accessMethod ?? 'drawdown',
    ufplsYears: s.ufplsYears ?? currentDecision.ufplsYears ?? null,
    ufplsThenPcls: s.ufplsThenPcls ?? currentDecision.ufplsThenPcls ?? false,
    bandFillRecycle: s.bandFillRecycle ?? currentDecision.bandFillRecycle ?? false,
    // The plan's strategy travels with the copy. Without this the Decision tool runs pure
    // Pots & Valves against pot floors the user never chose for that strategy (see
    // research/rotation-plan-aug-2026.md, audit item D1).
    strategyId: s.strategyId ?? currentDecision.strategyId ?? 'pots-and-valves',
    strategyParams: s.strategyParams ? { ...s.strategyParams } : (currentDecision.strategyParams || {}),
    incomeShape: s.incomeShape ?? currentDecision.incomeShape ?? null,
    incomeSteps: Array.isArray(s.incomeSteps) ? s.incomeSteps.map((x) => ({ ...x })) : (currentDecision.incomeSteps || null),
    // (F1b) the income schedule the Stress settings hold (one figure a plan year), or none: the plan of record and History
    // read it before baseSalary, so a schedule left from an earlier lock would be read after a re-lock. With none on either
    // side the key is left unset, as before
    targetSchedule: Array.isArray(s.targetSchedule) && s.targetSchedule.length ? s.targetSchedule.map((v) => +v || 0)
      : (currentDecision.targetSchedule != null ? null : undefined),
    shapeAgeNow: s.shapeAgeNow ?? currentDecision.shapeAgeNow ?? null,
    // The plan's start (6.4.0): the Decision tool's plan year 0 is the Stress plan's first tax year,
    // derived from age today + retirement status. A legacy plan (no age today) leaves it unset and the
    // Decision tool falls back to the first tax year set up.
    firstTaxYear: (s.firstTaxYear > 0 || s.currentAge > 0) ? deriveTiming(s).firstTaxYear : (currentDecision.firstTaxYear ?? null),
    // Taxable sleeve (GIA) + the plan's windfalls: the Decision tool draws the sleeve before the
    // ISA, taxes it, and advises where each lump sum can legally go in its year. An explicit list
    // (like everything above) — a key missing here is silently dropped (audit item D1).
    taxableStart: s.taxableStart ?? currentDecision.taxableStart ?? 0,
    taxableMix: s.taxableMix ?? currentDecision.taxableMix ?? 'equity',
    giaTaxBand: s.giaTaxBand ?? currentDecision.giaTaxBand ?? 'basic',
    bedAndIsa: s.bedAndIsa ?? currentDecision.bedAndIsa ?? true,
    relevantEarnings: s.relevantEarnings ?? currentDecision.relevantEarnings ?? 0,
    windfalls: Array.isArray(s.windfalls) ? s.windfalls.map((w) => ({ ...w })) : (currentDecision.windfalls || []),
    configured: true,   // a full copy IS a configuration — routing can go straight to the tool
    seededFrom: 'stress'
  });
}

/**
 * Unlocking a plan that was locked before charges were added (6.19.0, D2): it then gets the default, as every unlocked
 * plan has, so its figures from now on take the charge off. Returns the Stress-settings patch to save, or null when the
 * plan already carries a valid charge (0 included). Pure.
 * @param {object} stressSettings
 * @returns {{ chargesPct: number }|null}
 */
export function chargesPatchOnUnlock(stressSettings) {
  return isChargesPct(stressSettings && stressSettings.chargesPct) ? null : { chargesPct: DEFAULT_CHARGES_PCT };
}

/**
 * Everything unlocking writes into a plan locked before a setting existed (6.22.0): the default charge (6.19.0, D2) and
 * "Mostly cash" for a plan with no choice of how its ISA grows (decision D4) — the defaults every unlocked plan has. One
 * Stress-settings patch, or null when the plan already carries both. Pure.
 * @returns {{ chargesPct?: number, isaGrowth?: string }|null}
 */
export function unlockPatchesOf(stressSettings) {
  const patch = { ...(chargesPatchOnUnlock(stressSettings) || {}), ...(isIsaGrowth(stressSettings && stressSettings.isaGrowth) ? {} : { isaGrowth: DEFAULT_ISA_GROWTH }) };
  return Object.keys(patch).length ? patch : null;
}

/** The plan whose budget this plan reads (budgetTool.sharedFrom), or null. */
export function budgetSharedFromOf(scenario) {
  const v = scenario?.budgetTool?.sharedFrom;
  return typeof v === 'string' && v && v !== scenario?.id ? v : null;
}
/** The fields of a budget that stay each plan's own when the budget is shared: who pays, and whose ages. */
export const BUDGET_OWN_SIDE = Object.freeze(['mySharePct', 'splitPhases', 'currentAge', 'retirementAge', 'retired', 'partnerAge', 'partnerRetirementAge', 'partnerRetired']);
/** A shared plan's own side of a budget: who pays and whose ages, nothing else (it holds no second copy of the lines). */
export function ownSideOf(budget) {
  const out = { sharedWithPartner: true };
  for (const k of BUDGET_OWN_SIDE) if (budget && budget[k] !== undefined) out[k] = budget[k];
  return out;
}
/** The household's budget as the partner's plan reads it: the lines are theirs, the side of who pays is ours. */
export function sharedBudgetView(theirs, own, from) {
  const out = { ...theirs, sharedWithPartner: true, sharedFrom: from };
  for (const k of BUDGET_OWN_SIDE) if (own && own[k] !== undefined) out[k] = own[k];
  if ((!own || own.mySharePct === undefined) && Number.isFinite(+theirs.mySharePct)) out.mySharePct = 100 - +theirs.mySharePct;
  return out;
}

// ---- One budget for the household (6.25.0), the pure parts (6.42.0: "Your household" in the preview, road-to-7.md step 9) ----
// Lifted out of ScenarioRepository.shareBudgetWith / stopSharingBudget, which call them.

/**
 * "Share this plan's budget": the write on the PARTNER's plan — it reads this plan's budget from now on, keeping only its
 * own side of who pays (its share starting as the complement of ours when it has none). Pure.
 * @returns {object} the saveScenario map for the partner's plan
 */
export function shareBudgetWrite(scenario, partner) {
  const mine = (scenario && scenario.budgetTool && scenario.budgetTool.settings) || {};
  const theirs = ownSideOf(partner && partner.budgetTool && partner.budgetTool.settings);
  if (theirs.mySharePct === undefined && Number.isFinite(+mine.mySharePct)) theirs.mySharePct = 100 - +mine.mySharePct;
  return { 'budgetTool.sharedFrom': scenario.id, 'budgetTool.settings': theirs };
}

/**
 * "Keep a separate budget": the write on the partner's plan — the pointer off, and its own copy of the lines as last read
 * (the household's lines with its own side of who pays; without a source, what it holds). Pure.
 * @param {object} partner   the plan that reads the household's budget
 * @param {object|null} source   the plan it reads from (budgetSharedFromOf(partner)), when it is at hand
 */
export function stopSharingWrite(partner, source) {
  const from = budgetSharedFromOf(partner);
  let copy = (partner && partner.budgetTool && partner.budgetTool.settings) || {};
  if (from && source && source.budgetTool && source.budgetTool.settings) { const { sharedFrom, ...view } = sharedBudgetView(source.budgetTool.settings, copy, from); void sharedFrom; copy = view; }
  return { 'budgetTool.sharedFrom': null, 'budgetTool.settings': copy };
}

/**
 * A budget saved on a plan that reads the household's (ScenarioRepository.saveActiveBudget, lifted 6.45.0 for the preview's
 * budget step): the lines and everything else go to the household's plan, laid over what it holds; this plan keeps only its
 * own side of who pays and its own ages. Pure.
 * @param {object} scenario   the plan that reads the household's budget
 * @param {object|null} source   the plan it reads from (budgetSharedFromOf(scenario)), when it is at hand
 * @param {object} budget   the budget as saved (BudgetModel.budgetToSave), the view this plan reads
 * @returns {{ holder: object|null, own: object }}   the household plan's settings (null without a source), and this plan's
 */
export function sharedBudgetWrites(scenario, source, budget) {
  const { sharedFrom, ...rest } = budget || {};
  void sharedFrom;
  const mine = ownSideOf({ ...((scenario && scenario.budgetTool && scenario.budgetTool.settings) || {}), ...rest });
  const shared = { ...rest };
  for (const k of BUDGET_OWN_SIDE) delete shared[k];
  delete shared.sharedWithPartner;
  const holder = source ? { ...((source.budgetTool && source.budgetTool.settings) || {}), ...shared } : null;
  return { holder, own: mine };
}

// ---- the Decision settings' checksum (storage/DecisionRepository.js) ---------------------------------------------------

function stableSort(v) {
  if (Array.isArray(v)) return v.map(stableSort);
  if (v && typeof v === 'object') return Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = stableSort(v[k]); return o; }, {});
  return v;
}

export function decisionSettingsChecksum(settings) {
  if (!settings) return '';
  // Lock bookkeeping is volatile: it must never move the checksum (an unlock alone would otherwise
  // mark every entry as "under previous settings"). The position a lock records (lockedPosition, 6.51.0) is the lock's, and so
  // is the steps' prices year it writes (stepsPricesYear, PlanTiming.stepsPricesYearOf).
  const { locked, lockedAt, lockedBy, unlockedAt, unlockCount, lockedPosition, stepsPricesYear, ...planDefining } = settings;
  // Key-order independent: Firestore hands objects back with keys in a different order from the
  // in-memory object they were saved from, and JSON.stringify would hash them differently.
  return simpleHash(stableSort(planDefining));
}

// ---- the plan of record (services/PlanLock.js buildPlanOfRecord) -----------------------------------------------------

export const PLAN_OF_RECORD_CPI = 0.04;   // decision-side assumed CPI: slightly pessimistic by design

/**
 * A frozen projection of the Decision settings — the yardstick "plan vs actual" uses. The body of PlanLock.buildPlanOfRecord,
 * with the clock handed in: PlanLock calls this with the settings it has read and `new Date()`.
 *
 * A plan locked after its year 0 (6.50.0, research/plan-start.md §3): the projection runs as seen from today — from the
 * current plan year, on the ISA entered today (PlanFromToday.settingsAsSeenFromToday) — and its rows keep their plan-year
 * index (`drawdown[y]` is plan year y): the years already lived are rows of the plan's own schedule, `{ year, lived: true,
 * sippDraw }` (the pot at their start was never entered, so they carry no tax or ISA yardstick). A plan locked in its year
 * 0 or before: exactly as before.
 *
 * The years the pension cannot yet be touched (7.4.1, services/PensionLock.js) draw nothing from it here either, as every
 * engine draws nothing: the Decision settings carry no age, so the closed years are read from the plan's Stress settings
 * (`stress`, which hold the person), counted from the plan's year 0. Without them, or with nothing closed: as before.
 * @param {object} s    the Decision settings (after the seed from the Stress settings, on a lock)
 * @param {Date} now
 * The run's first year pays for the months it has (7.12.0, services/PaidYear.js; ruling Z2): `partYear` (PaidYear
 * partYearOf of the one test's plan, from today: { year: 0, months, spFirstYearRatio }) makes the record's first row those
 * months' draw and tax, with `months`, so plan vs actual reads a month of it as the month's own page asks. Without it every
 * row is a whole year, as before.
 * (7.45.0) The years before the pension opens as the one count pays them (`closedPaid`: reading/yearTable.js closedPaidOf of the
 * one test's plan, the same reader the year table reads): from the run's first year, each closed year is paid what the count
 * pays it from the money outside the pension, held at its value in today's money, so the rows a NEW lock keeps for those years
 * are the count's, as the Stress tester's year table shows them. Without it (no test's plan to hand), the record's own older
 * reading of those years, as before. A plan already locked keeps the rows it was locked with: this runs only at a lock.
 * @param {{ stress?: object, partYear?: object, closedPaid?: object }} [opts]   the plan's Stress settings, for the years its
 *   pension is closed; the run's part first year; the count's closed years
 */
export function planOfRecordFor(s, now, { stress = null, partYear = null, closedPaid = null } = {}) {
  const assumedCpi = PLAN_OF_RECORD_CPI;
  const lived = +s.firstTaxYear > 0 ? Math.max(0, planYearOf(now, +s.firstTaxYear)) : 0;
  const run = settingsAsSeenFromToday(spDayOfRecord(s, stress, now), lived);
  // (7.39.0, one clock in months) the closed months from year 0's April: a year closed throughout draws nothing from the
  // pension, the year it opens in draws its open months' share (a lived row here; the run's rows in the schedule, below)
  const closedMonths = closedMonthsOfRecord(s, stress, now);
  const closedLock = closedMonths > 0 ? { closedMonths } : null;
  const schedOf = (y) => (1 - closedMonthsIn(closedLock, y) / 12) * (Array.isArray(s.targetSchedule) && s.targetSchedule.length ? (+s.targetSchedule[Math.min(y, s.targetSchedule.length - 1)] || 0) : (+s.baseSalary || 0));
  const livedRows = Array.from({ length: lived }, (_, y) => ({ year: y, lived: true, sippDraw: Math.round(schedOf(y)) }));
  // the count's closed years (closedPaid), its `from` a plan year: the schedule below starts at the years lived
  const cp = closedPaid && Array.isArray(closedPaid.spent) ? { ...closedPaid, from: Math.max(0, Math.round(+closedPaid.from || 0) - lived) } : null;
  return {
    savedAt: now.toISOString(),
    engineVersion: ENGINE_VERSION,
    assumedCpi,
    baseSalary: s.baseSalary,
    settingsChecksum: decisionSettingsChecksum(s),
    // Frozen bands by default: the Decision tool draws to the tax-year wizard's fixed BRL, so a plan of
    // record with inflating bands drifted above the actual draw every year (persona test B34).
    // No fund and platform charges on the yardstick (6.19.0, D6): it is built from the Decision settings, frozen at lock,
    // and "plan vs actual" reads it as it was — so 0 explicitly, whatever the settings carry.
    // the run's first year for the months it has (partYear, above): its row says how many (`months`)
    drawdown: [...livedRows, ...generateDrawdownSchedule({ ...run, taxMode: s.taxMode || 'frozen', pa: s.pa || 12570, brl: s.brl || 50270, hrl: s.hrl || 125140 }, run.duration || 35, assumedCpi, undefined, { chargesPct: 0, ...(closedMonths > 12 * lived ? { closedMonths: closedMonths - 12 * lived } : {}), ...(partYear ? { partYear } : {}), ...(cp ? { closedPaid: cp } : {}) })
      .map((r) => ({ year: r.year + lived, ...(r.months ? { months: r.months } : {}), sippDraw: Math.round(r.sippDraw), tax: Math.round(r.tax), isaDraw: Math.round(r.isaDraw), isaBalance: Math.round(r.isaBalance), spendable: Math.round(r.spendable) }))],
    // The pots' floors start from the pots the settings hold, which are those of the plan year the plan was locked in: the
    // years lived before it carry no floor (their pots were never entered), as the Decision tool reads them (legacyDecision
    // `potsYear`). A plan locked in its year 0 or before: exactly as before.
    glidepath: [...Array.from({ length: lived }, (_, y) => ({ year: y, lived: true })),
      ...generateGlidepathSchedule(run, assumedCpi).map((r) => ({ year: r.year + lived, totalMin: Math.round(r.totalMin) }))]
  };
}

/**
 * The months from year 0's April (the Decision settings' first tax year, else the Stress plan's own) in which the plan's
 * holder cannot yet take money from the pension (PensionLock.pensionLockOf on the Stress settings; 7.39.0, one clock in
 * months: until then whole tax years). 0 without them.
 */
function closedMonthsOfRecord(s, stress, now) {
  if (!stress || typeof stress !== 'object') return 0;
  try {
    const from = +s.firstTaxYear > 0 ? +s.firstTaxYear : deriveTiming(stress, now).firstTaxYear;
    const lock = pensionLockOf(stress, { now, fromTaxYear: from });
    return lock ? lock.closedMonths : 0;
  } catch { return 0; }
}

// ---- the strategy switch (index.html restoredParamsFor, useSpecStrategy, switchStressStrategy; 6.40.0) ------------------

/** The params a strategy page starts from: the active bag cleaned when it is this strategy's, else its stash, else nothing. */
export function restoredParamsFor(s, id) {
  if (s.strategyId === id) return cleanParams(id, s.strategyParams || {});
  return (s.strategyState && s.strategyState[id] && s.strategyState[id].strategyParams) ? { ...s.strategyState[id].strategyParams } : {};
}

/**
 * A strategy page's dial bag read as the switch reads it (index.html useSpecStrategy): every key the strategy may keep
 * (StrategyState.allowedKeys — the planner's page listed eleven by hand and so dropped the rotation's disarm years, the
 * ladder's trigger mode, the floor's age and the spare's growth: a correction, 6.40.0), `sleeveRatePct` as the sleeve's
 * rate, and the Pots & Valves family's cut dials (protectionOn, cutPct, consecutiveLimit) as the Stress keys they set.
 * @returns {{ params: object, patch: object }}
 */
export function dialParams(id, dials) {
  const d = dials && typeof dials === 'object' ? dials : {};
  const params = {};
  for (const k of allowedKeys(id)) if (d[k] != null) params[k] = d[k];
  if (d.sleeveRatePct != null) params.sleeveRate = d.sleeveRatePct / 100;
  const patch = {};
  if (d.protectionOn != null) patch.disableProtection = !d.protectionOn;
  if (d.cutPct != null) patch.protectionMult = 1 - d.cutPct / 100;
  if (d.consecutiveLimit != null) patch.consecutiveLimit = d.consecutiveLimit;
  return { params, patch };
}

/**
 * The strategy switch as ONE patch of the Stress settings (index.html switchStressStrategy, line for line): the outgoing
 * strategy stashed and this one's own inputs restored (StrategyState.switchStrategy), the dials on top (dialParams, then
 * `extraParams` as the planner's callers pass them), the params cleaned to the keys the strategy may keep; when the
 * restored "funds" list is the allocation the engine reads, the pots re-derived from it (the DOM-free twin of
 * rebuildCustomAllocFromFunds) unless the extra patch sets them; then the extra patch. Also the root `strategy` block as
 * ScenarioRepository.setActiveStrategy writes it, dated `at` (an ISO string; null when the caller writes none).
 * @param {object} settings   the Stress settings as read
 * @param {string} id         the strategy switched to
 * @param {object} [dials]    a strategy page's dial bag (dialParams)
 * @param {{ savedAt?: string|null, at?: string|null, extraParams?: object, extraPatch?: object }} [o]
 * @returns {{ settings: object, strategyParams: object, strategy: { id, params, lockedAt, engineVersion } }}
 */
export function switchPatch(settings, id, dials = {}, { savedAt = null, at = null, extraParams = {}, extraPatch = {} } = {}) {
  const s = settings || {};
  const cur = restoredParamsFor(s, id);
  const { params: dialled, patch: cutPatch } = dialParams(id, dials);
  const sw = switchStrategy(s, id, { savedAt });
  const strategyParams = cleanParams(id, { ...sw.strategyParams, ...cur, ...dialled, ...(extraParams || {}) });
  const patch = { ...cutPatch, ...(extraPatch || {}) };
  // A restored "funds" list IS the allocation the engine reads: re-derive equityMin/bondMin/cashTarget/subAsset
  // from it (DOM-free twin of rebuildCustomAllocFromFunds) so the run does not keep the outgoing strategy's pots.
  let allocPatch = {};
  const restoredList = (sw.taggedFunds || []).filter((f) => f && f.ticker && +f.value > 0);
  if (sw.allocMode === 'funds' && restoredList.length && !('equityMin' in patch)) {
    try { const t = tagPortfolio(restoredList); const a = allocationFromTags(t); allocPatch = { equityMin: a.equityStart, bondMin: a.bondStart, cashTarget: a.cashStart, diversifierStart: a.diversifierStart || 0, subAsset: a.subAsset || null, isaBalance: Math.round(t.isaTotal || 0) }; } catch (e) { allocPatch = {}; }
  }
  const out = { strategyId: id, strategyParams, strategyState: sw.strategyState, allocMode: sw.allocMode, taggedFunds: sw.taggedFunds, ...allocPatch, ...patch };
  return { settings: out, strategyParams, strategy: { id, params: { ...strategyParams }, lockedAt: at, engineVersion: ENGINE_VERSION } };
}
