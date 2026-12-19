/**
 * Reading a saved plan the way the planner reads it, without the repositories (research/v7/your-plan.md 2.1, 4.2).
 *
 * The planner works a plan's life stage out on its EFFECTIVE Stress settings — the stored copy after the defaults are
 * merged under it, old field names are renamed, the old "declining" profile is folded into steps, the Budget's newer age
 * is folded in, and the plan's start is pinned (index.html refreshLifeStage; StressRepository.loadStressDBAsync and
 * migrateStressDB). Until 6.26 those steps lived in the repository, whose load path also WRITES the start pin. They are
 * here now, as one pure function both apps call: the repository (which still writes the pin) and the preview (which
 * never writes anything).
 *
 *   getDefaultStressDB()                       the defaults merged UNDER every stored plan on load (never the charge)
 *   migrateStressSettings(db)                  the load-time migration of one Stress db ({ settings, budget, … })
 *   effectiveStressSettings(scenario, { now }) the settings the planner's stage, where-am-I and transition page read
 *   planStage(scenario, { now })               deriveStage on those settings
 *   whereAmIInputs(scenario, { now })          exactly what the planner's whereAmINow gathers
 *   whereAmIFor(scenario, { now })             whereAmI on the plan document, or null without one
 *   potsAsRecordedFor(scenario, { now })       the pots as last recorded, with or without a plan document (7.25.1)
 *   moveInputs(scenario, { now })              the Transition page's target, diff and progress
 *   thisMonth(now)                             'YYYY-MM': the month This period opens on
 *
 * Pure: no storage, no DOM, no clock of its own (`now` is handed in; it defaults to the clock only for the planner's
 * own callers, as the repositories always have).
 */
import { DRAWDOWN_DEFAULTS, TAX_DEFAULTS, SIMULATION_DEFAULTS } from '../constants.js';
import { getDefaultStressSettings } from '../storage/stressDefaults.js';
import { smileToSteps, compileSteps } from './IncomeSchedule.js';
import { pinTiming, planYearOf, ageSourceOf, withRunAge } from './PlanTiming.js';
import { budgetAgesKnown, defaultBudget } from './BudgetModel.js';
import { DEFAULT_CHARGES_PCT } from './Charges.js';
import { DEFAULT_ISA_GROWTH } from './IsaGrowth.js';
import { isLockedSettings } from './LockedPlanGuard.js';
import { deriveStage } from './LifeStage.js';
import { whereAmI, buildTargetMix, CONTRACT_STRATEGIES, potsAsRecorded, measureDocOf } from './PlanDocument.js';
import { documentLadder, ladderPosition, startsOnOf } from './LadderPosition.js';
import { ladderMonthContextOf } from '../reading/planMonth.js';
import { targetHoldings, diffHoldings, progress, yearNeedsOf } from './TransitionPlanner.js';
import { normaliseHoldings } from './HoldingsRecord.js';
import { potsAsOfFor, withoutPotsAsOf, lockedPotsAsOf, potsDayOf } from './PlanFromToday.js';
import { readDayOf } from './PlanClosed.js';
import { laterDraftOf, withLockedStart } from './PlanMove.js';
import { potsAtStopOf } from './PotsAtStop.js';
import { planHasFigures } from './PlanFigures.js';
import { isaTodayOf, pensionTodayOf } from './PensionToday.js';
import { heldTodayOf, heldPotsOf } from './HeldToday.js';
import { sippTodayOf } from './PotsAtRetirement.js';
import { accessMethodOf } from '../reading/access.js';
import { thisTaxYearOf, yearAgainstPlanOf } from '../reading/thisYear.js';
import { ladderYieldMarkOf } from './LadderYield.js';
import { heldNowOf, statedOf, isStatedPlan, statedLockHolds, noteFallback, readStatedOf, READ_MARK, ABSENT_KEYS, LADDER_KEYS, TIMING_KEYS, DECLINING_STRESS_KEYS, OURS_DEFAULT_KEYS } from '../storage/stated.js';

/**
 * Default stress database structure.
 * It is merged UNDER every stored plan on load (migrateStressSettings), so it never carries the fund and platform charge
 * (6.19.0): a locked plan from before charges must keep reading none, which every engine takes as 0%.
 */
export function getDefaultStressDB() {
  return {
    settings: {
      // Fund minimums
      equityMin: DRAWDOWN_DEFAULTS.EQUITY_MIN,
      bondMin: DRAWDOWN_DEFAULTS.BOND_MIN,
      cashTarget: DRAWDOWN_DEFAULTS.CASH_TARGET,
      duration: DRAWDOWN_DEFAULTS.DURATION_YEARS,

      // Income
      baseSalary: DRAWDOWN_DEFAULTS.BASE_SALARY,
      other: 0,
      statePension: 12000,
      statePensionYear: 12,

      // Tax
      pa: TAX_DEFAULTS.PERSONAL_ALLOWANCE,
      brl: TAX_DEFAULTS.BASIC_RATE_LIMIT,
      hrl: TAX_DEFAULTS.HIGHER_RATE_LIMIT,
      taxMode: 'inflates',

      // Protection
      protectionMult: SIMULATION_DEFAULTS.PROTECTION_MULTIPLIER,
      consecutiveLimit: DRAWDOWN_DEFAULTS.CONSECUTIVE_LIMIT,
      disableProtection: false,

      // HODL (emergency reserve)
      hodlEnabled: SIMULATION_DEFAULTS.HODL_ENABLED,
      hodlValue: SIMULATION_DEFAULTS.HODL_VALUE,

      // Spending profile ('flat' default; 'declining' = spending drifts down with age)
      spendingProfile: 'flat',
      // Rising-equity glidepath / bond tent (opt-in)
      equityGlideEnabled: false,
      // Diversifiers sleeve (gold + trend/macro), opt-in — 0 = off (legacy 3-bucket)
      diversifierStart: 0,
      // Tagged fund holdings (from "Build from my funds"), reused across tabs
      taggedFunds: []
    },
    lastModified: null,
    checksum: null
  };
}

/**
 * Migrates old database formats to current version (StressRepository.migrateStressDB until 6.26, unchanged).
 * @param {{ settings?: object, budget?: object|null, lastModified?: *, checksum?: * }} db
 * @param {Date} [now]
 * @param {{ beforePin?: (settings: object) => object }} [o]  applied to the merged settings just before the timing is
 *   derived and pinned: a locked plan's own start (PlanMove.withLockedStart, 7.4.0), filled where the pin used to add it
 * @returns {object} Migrated database
 */
export function migrateStressSettings(db, now = new Date(), { beforePin = null, stated = null, bakeOut = null } = {}) {
  const migrated = { ...getDefaultStressDB() };
  // (7.25.0) what a plan brought up to date states (storage/stated.js): the defaults it was tested with, laid over the code's
  // and under what it saved, the same values the merge gave at the moment of the upgrade
  const st = stated && typeof stated === 'object' ? stated : null;

  // Merge settings
  if (db.settings) {
    migrated.settings = { ...migrated.settings, ...(st ? st.defaults : {}), ...db.settings };

    // Migrate old field names
    if (db.settings.pacwMin !== undefined && db.settings.equityMin === undefined) {
      migrated.settings.equityMin = db.settings.pacwMin;
    }
    if (db.settings.cgtMin !== undefined && db.settings.bondMin === undefined) {
      migrated.settings.bondMin = db.settings.cgtMin;
    }
    if (db.settings.csh2Target !== undefined && db.settings.cashTarget === undefined) {
      migrated.settings.cashTarget = db.settings.csh2Target;
    }

    // Ensure HODL fields exist
    if (migrated.settings.hodlEnabled === undefined) {
      migrated.settings.hodlEnabled = false;
    }
    if (migrated.settings.hodlValue === undefined) {
      migrated.settings.hodlValue = 25000;
    }
  }

  // The separate "Declining with age" spending profile (v6.2.0 and earlier) is now expressed on the
  // income steps themselves (per-step decline / glide). Bake it in once so the compiled schedule is
  // identical and the plan stops carrying a multiplier nothing shows any more.
  const ms = migrated.settings;
  if (ms.spendingProfile === 'declining' && st && st.bake) {
    // (7.25.0) the bake as the plan states it (stated.stress), written once at the upgrade: not worked out again
    for (const k of DECLINING_STRESS_KEYS) if (k in st.bake) ms[k] = copy(st.bake[k]);
  } else if (ms.spendingProfile === 'declining') {
    if (st && st.count) noteFallback('decliningStress');
    const ageNow = +ms.shapeAgeNow || 57;
    const steps = (ms.incomeShape === 'phases' && Array.isArray(ms.incomeSteps) && ms.incomeSteps.length) ? ms.incomeSteps : [{ fromAge: ageNow, amount: +ms.baseSalary || 0 }];
    ms.incomeShape = 'phases';
    ms.incomeSteps = smileToSteps(steps, ageNow);
    ms.shapeAgeNow = ageNow;
    ms.targetSchedule = compileSteps(ms, ageNow);
    ms.spendingProfile = 'flat';
    ms.spendingMigratedFrom = 'declining';
    if (typeof bakeOut === 'function') bakeOut(Object.fromEntries(DECLINING_STRESS_KEYS.map((k) => [k, copy(ms[k])])));
  }
  // (7.25.0) the plan's start as a plan brought up to date states it, where the stored settings hold none: filled here, in the
  // order the pin below would have added it, so the pin finds it and works nothing out from today
  if (st && st.pin) for (const k of st.pinOrder || Object.keys(st.pin)) if (k in st.pin && ms[k] == null) ms[k] = copy(st.pin[k]);
  // 6.4.0: the plan's start (first tax year, retired / retire-at-age) is saved rather than implied by
  // today's date. Derived once from the age today + the income shape's start age; written back by the planner's load
  // path the first time (6.13.5 — StressRepository.loadStressDBAsync), never by the preview.
  if (typeof beforePin === 'function') migrated.settings = beforePin(migrated.settings);
  migrated.settings = pinTiming(migrated.settings, db.budget || null, now);

  migrated.lastModified = db.lastModified;
  migrated.checksum = db.checksum;

  return migrated;
}

const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isLockedScenario = (scenario) => !!(scenario && scenario.decisionTool && isLockedSettings(scenario.decisionTool.settings));

/**
 * The Stress settings a plan has saved, as the planner's readers hand them out (ScenarioRepository.getActiveStressSettings):
 * the defaults, with the default charge and "Mostly cash" only when the plan is not locked, for a plan with none.
 */
export function storedStressSettings(scenario) {
  const s = scenario && scenario.stressTool && scenario.stressTool.settings;
  if (s && typeof s === 'object') return copy(s);
  if (scenario && !isLockedScenario(scenario)) return { ...getDefaultStressSettings(), chargesPct: DEFAULT_CHARGES_PCT, isaGrowth: DEFAULT_ISA_GROWTH };
  // a locked plan with none saved (7.25.0): what it states it has been tested with, over the code's defaults
  const fill = statedStressFill(scenario, undefined).defaults;
  return { ...getDefaultStressSettings(), ...fill };
}

/**
 * What a plan states for the Stress reading (storage/stated.js), split by where each value enters it, as text-free copies:
 *   defaults  the defaults it was tested with, for every key it never saved (laid under the stored settings)
 *   pin       the plan's start, for each start key the stored settings hold as absent or null
 *   bake      the "Declining with age" rewrite
 * A plan not yet brought up to date states nothing: `count` is then true, and every reader that infers in its place counts it.
 */
export function statedStressFill(scenario, raw) {
  const st = statedOf(scenario, 'stress');
  const stored = raw && typeof raw === 'object' ? raw : {};
  const defaults = {}, pin = {}, bake = {};
  const holds = statedLockHolds(scenario);
  for (const [k, v] of Object.entries(st)) {
    if (ABSENT_KEYS.includes(k) || LADDER_KEYS.includes(k)) continue;
    if (TIMING_KEYS.includes(k)) { if (stored[k] == null) pin[k] = copy(v); continue; }
    if (!holds) continue;   // the rest hold while the plan stays under the lock it was brought up to date with (stated.statedLockHolds)
    if (DECLINING_STRESS_KEYS.includes(k) && st.spendingMigratedFrom === 'declining') { bake[k] = copy(v); continue; }
    if (!(k in stored)) defaults[k] = copy(v);   // the defaults it was tested with
  }
  const order = scenario && scenario.stated && Array.isArray(scenario.stated.pinOrder) ? scenario.stated.pinOrder.filter((k) => k in pin) : null;
  return { defaults, pin, pinOrder: order, bake: Object.keys(bake).length ? bake : null, count: !isStatedPlan(scenario) };
}

/**
 * The settings the planner's stage, where-am-I strip and transition page read (StressRepository.loadStressDBAsync +
 * migrateStressDB, in memory). The plan is not changed.
 * A plan whose pots belong to a later plan year than its year 0 carries `potsAsOf` (6.50.0, PlanFromToday.potsAsOfFor): a
 * draft whose year 0 is behind it, 'today'; a locked plan, where it stood when its pots were frozen — so every engine runs
 * it from there, and a locked plan as committed whatever the day. So does a plan that says when work stopped whose pots
 * are its year 0's, after that year's April (6.51.0: nothing is shifted; its ladder sets no cash aside). Never saved.
 * @param {object} scenario  a saved plan, upgraded (scenarioMigration.upgradeScenario)
 * @param {{ now?: Date }} [o]
 */
export function effectiveStressSettings(scenario, { now = new Date(), env = {}, asTyped = false } = {}) {
  let out = migratedStressSettings(scenario, now);
  // how the tax-free part is taken (lead4.md D6; src/reading/access.js): the plan's choice, else the one default rule — the
  // same for every route, whichever door made the plan
  const storedSs = scenario && scenario.stressTool && scenario.stressTool.settings && typeof scenario.stressTool.settings === 'object' ? scenario.stressTool.settings : {};
  // (a locked plan with nothing stored keeps reading what it was locked on: the key is left as it is)
  if (!isLockedScenario(scenario)) out = { ...out, accessMethod: accessMethodOf(storedSs) };
  // A retired draft saved with a later start than it should have (7.4.0, PlanMove.laterDraftOf) is read from the tax year
  // work stopped, or this one, every figure counted from year 0 keeping its age and tax year: written only by its next Save.
  const later = laterDraftOf(scenario, out, now);
  if (later) out = later.settings;
  // (7.26.0) `asTyped`: the plan's own pots as typed, never what is held laid over them — for the one reader that compares
  // what is held with the plan's own mix (settingsMoveInputs); every other reader takes what is held
  out = withDerivedPots(scenario, out, now, env, { asTyped });
  const potsAsOf = potsAsOfFor(scenario, out, now);
  if (potsAsOf) out = { ...out, potsAsOf };
  // (7.25.0) the values whose old reading was an absent key, as the plan states them: one read-only mark (storage/stated.js
  // READ_MARK), never the settings key itself, so every word reads as it did; stripped before any save (withoutPotsAsOf)
  const mark = readStatedOf(scenario, storedSs);
  if (mark) out = { ...out, [READ_MARK]: mark };
  else if (!isStatedPlan(scenario) && isLockedScenario(scenario)) countAbsentFallbacks(storedSs);
  // the plan's ONE ladder yield (7.15.0): a saved ladder plan made before 7.15.0 is marked with its saved way, and the yield
  // that keeps that way's cost is worked out from the mark (reading/ladderYield.js); every what-if built from these settings
  // carries the mark and so reads that same yield
  // (7.45.0) the age in the plan's first tax year is the one worked out from the plan's age (PlanTiming.withRunAge), never a
  // stale stored copy: carried here, where every page reads a plan's settings, so no reader needs its own call. Read-only: a
  // Save writes only the keys a person changed (src/ui/settingsChanged.js), and a locked plan writes nothing
  return withRunAge(ladderYieldMarkOf(scenario, out), now);
}

/**
 * The settings as read, for a screen (lead4.md D1): effectiveStressSettings, or — when the plan cannot be read — empty
 * settings that say so (`readFault`), never the settings as stored or the factory ones in their place. Both views then say
 * the same plain words (src/reading/readFault.js READ_FAULT_WORDS).
 */
export function settingsForScreen(scenario, { now = new Date() } = {}) {
  try { return effectiveStressSettings(scenario, { now }); } catch (e) { return { readFault: true }; }
}

/**
 * The pots when you stop, as read (7.12.0; services/PotsAtStop.js), in memory only: a plan still saving and not locked
 * reads them worked out from its own facts, never a stored figure (lead4.md D4); a locked plan reads the figure its plan
 * document was locked with; anything else as stored. Nothing is written.
 */
export function withDerivedPots(scenario, settings, now = new Date(), env = {}, { asTyped = false } = {}) {
  const s = withPensionToday(scenario, settings || {}, now);
  // (7.26.0) a plan that has stopped and is not locked: what is held today (withHeldPots)
  if (s.retired !== false) return isLockedScenario(scenario) || asTyped ? s : withHeldPots(scenario, s);
  if (isLockedScenario(scenario)) {
    const doc = scenario && scenario.planDocument;
    const locked = doc && doc.pots && doc.pots.potAtRetirement;
    return locked && typeof locked === 'object' ? { ...s, potAtRetirement: { ...locked } } : s;
  }
  // (7.26.2) on a way that buys its income, the way's own totals follow the pension today and the pots are laid as it
  // (withSaverTotals), before the pots at the stop are worked out, so every page that works them out again from these
  // settings comes to the same figure
  const laid = asTyped ? s : withSaverTotals(scenario, s, now);
  let worked = null;
  try { worked = potsAtStopOf(scenario, laid, { now, env }); } catch (e) { worked = null; }
  // one model (lead4.md D4; step F1): an unlocked plan's pots at the stop are the worked ones, never a stored figure (the
  // answer's, a typed one, a projection once saved) — with none worked out (no age), none
  if (!(worked && worked.source === 'worked')) return { ...s, potAtRetirement: null };
  const { rows, sippLow, sippHigh, ...pots } = worked;   // the band is the reading's (src/reading/atStop.js), not the settings'
  return { ...laid, potAtRetirement: pots };
}

/** The ways that draw from a split of their own (PlanDocument.POT_STRATEGIES): their pots are scaled, never a bought total. */
const SPLIT_WAYS = ['pots-and-valves', 'buckets-in-order'];

/**
 * (7.26.2) Settings on a way that keeps totals of its own (strategyParams.sippTotal: a way that buys its income), not Pots &
 * Valves or Buckets. On a plan still saving and not locked, withSaverTotals lays them as the pension today with the pots, and a
 * lock writes those pots and totals down (answers/plan/lock.js), as it writes what is held for a plan that has stopped.
 */
export function hasOwnTotals(s) {
  const sp = s && s.strategyParams && typeof s.strategyParams === 'object' ? s.strategyParams : null;
  return !!sp && !SPLIT_WAYS.includes(s.strategyId || 'pots-and-valves') && +sp.sippTotal > 0;
}

/**
 * A plan still saving and not locked, on a way that buys its income (7.26.2), in memory only. The way's own totals
 * (strategyParams.sippTotal and isaTotal, saved on the day the way was chosen) follow the pension and ISA today, the figures
 * its pots at the stop are worked out from (PensionToday.pensionTodayOf, isaTodayOf, as services/SaverFacts.js reads them);
 * and its pots are laid as that pension today, split as stored (potsAs, as the pension box already shows them:
 * src/reading/money.js pensionBoxOf). Every reader that turns a pinned total into the pot at the stop scales it by the pots at
 * the stop over the pots (PotsAtRetirement.potScaleOf), so a total and the pots on one footing come to the "Pots when you
 * stop" every page names. Until 7.26.2 the pots were the figures typed into the plan, which a saver is never asked to type
 * again, while the total was the pension today on the day the way was chosen: the pot at the stop was the one multiplied by
 * the other's growth. A Pots & Valves or Buckets plan, a way with no total of its own, or a plan whose pension today is not
 * known: as it was.
 */
function withSaverTotals(scenario, s, now) {
  if (!hasOwnTotals(s)) return s;
  const sp = s.strategyParams;
  let t = null;
  try { t = pensionTodayOf(scenario, { now, settings: s }); } catch (e) { t = null; }
  const today = t && t.from !== 'none' && Number.isFinite(+t.value) ? +t.value : NaN;
  if (!(today > 0)) return s;
  const out = Math.round(sippTodayOf(s)) === Math.round(today) ? { ...s } : potsAs(s, today);
  let isa = null;
  try { isa = isaTodayOf(scenario, { now, settings: s, today: t }).value; } catch (e) { isa = null; }
  if (isa != null && Number.isFinite(+isa) && Math.round(+isa) !== Math.round(+s.isaBalance || 0)) out.isaBalance = Math.max(0, Math.round(+isa));
  const params = { ...sp, sippTotal: Math.round(sippTodayOf(out)) };
  if (sp.isaTotal != null) params.isaTotal = Math.max(0, Math.round(+out.isaBalance || 0));
  out.strategyParams = params;
  return out;
}

/**
 * What is held today laid over a plan's pots (7.26.0), in memory only: a plan that has stopped and is not locked, with a dated
 * figure (services/HeldToday.js heldTodayOf: the newest of a month record, a saving record, a check-in, What you hold, a
 * statement typed into the plan), has its pots read as that figure — by class where the source holds classes, otherwise split
 * in the plan's own shares (potsAs) — with its ISA, its taxable account and a bought way's own totals. The settings carry
 * `potsFrom` ({ from, asOf }: where the pots came from and their day), read-only and stripped before any save
 * (PlanFromToday.withoutPotsAsOf); the pots' day is that figure's (PlanFromToday.potsAsOfFor). Every reader downstream (the
 * Stress tester, Try, the lock's run, its Decision seed and plan document, the household) then reads the same figure. With no
 * dated figure the settings are returned as they are: the figures typed into the plan.
 */
export function withHeldPots(scenario, s) {
  let held = null;
  try { held = heldTodayOf(scenario, { settings: s }); } catch (e) { held = null; }
  if (!held || !held.dated) return s;
  const { potsNotSet: _none, ...laid } = heldPotsOf(s, held, { potsAs });
  return { ...laid, potsFrom: { from: held.from, asOf: held.asOf } };
}

/**
 * A plan's income when nobody has given one: said so (`incomeNotSet`, stripped before any save). The stored figure is left as
 * it is; every reader that must never use it as the person's reads the mark (the full view's form, Try a strategy, the
 * saver's aim, the tests' "nothing to run on", the household check).
 */
const INCOME_NOT_SET = Object.freeze({ incomeNotSet: true });

/**
 * A plan with no figures (PlanFigures.planHasFigures: straight from the full view's wizard, its pots the defaults) reads no
 * default as a figure (7.12.0): neither its income (none, `incomeNotSet`) nor its pots. When a pension today is known elsewhere (services/PensionToday.js: a pot record, What you
 * hold, the pot saved with what you pay in), its pots are that pension, split as stored; with none known, `potsNotSet`
 * says so (in memory only, stripped before any save like `potsAsOf`), so the full view shows the boxes empty. A plan with
 * figures, or locked, is read as stored.
 */
export function withPensionToday(scenario, settings, now = new Date()) {
  if (!scenario) return settings || {};
  if (planHasFigures(scenario)) return settings || {};
  // (7.12.0, decision 2) its income is the default too: marked, never read as the person's. In memory only, like `potsNotSet`.
  const s = { ...(settings || {}), ...INCOME_NOT_SET };
  const known = pensionTodayOf(scenario, { now, settings: s });
  if (known.value == null) return { ...s, potsNotSet: true };
  return potsAs(s, known.value);
}

/** The settings' pension pots made `value`, split as stored (all in shares when none is stored). Also the pension box's split
 * (src/reading/money.js pensionBoxOf). */
export function potsAs(s, value) {
  const parts = ['bondMin', 'cashTarget', 'diversifierStart'];
  const total = sippTodayOf(s);
  const v = Math.max(0, Math.round(value));
  if (!(total > 0)) return { ...s, equityMin: v, bondMin: 0, cashTarget: 0, diversifierStart: 0 };
  const out = { ...s };
  let rest = v;
  for (const k of parts) { out[k] = Math.round(v * (+s[k] || 0) / total); rest -= out[k]; }
  out.equityMin = rest;
  return out;
}

/**
 * A draft read from an earlier start than it saved (PlanMove.laterDraftOf on the effective settings before it): the move
 * of its year 0 and the settings before and after it, or null. The Save that writes it (answers/plan/moveStart.js
 * laterDraftPatch) and the words that say it once read this.
 * @returns {null | { from, to, years, stopMonth, legacy, settings, before }}
 */
export function laterDraftReading(scenario, { now = new Date() } = {}) {
  const before = migratedStressSettings(scenario, now);
  const later = laterDraftOf(scenario, before, now);
  return later ? { ...later, before } : null;
}

/** The stored Stress settings with the load-time migrations (and the Budget's newer age) in memory, as the planner loads them. */
function migratedStressSettings(scenario, now, { bakeOut = null } = {}) {
  const stressSettings = storedStressSettings(scenario);
  // "Age today" is given on the Budget page too: only an age a person gave counts (budgetAgesKnown, 6.13.5). (F1b) One rule,
  // PlanTiming.ageSourceOf: the age with the later "as of" day wins (until now the higher age won, so the life line could
  // say one age and the test beside it another); with a day missing on either, the higher, as before.
  const b = (scenario && scenario.budgetTool && scenario.budgetTool.settings) || defaultBudget();
  if (b && budgetAgesKnown(b)) {
    const A = ageSourceOf(stressSettings, b, now);
    if (A.from === 'budget') {
      stressSettings.currentAge = A.currentAge;
      stressSettings.currentAgeAsOf = A.currentAgeAsOf || null;
    }
  }
  // A locked plan that never saved its year 0 keeps the year it was locked with (7.4.0, PlanMove.withLockedStart), filled
  // where the pin used to add it, so every other key keeps its place.
  // (7.25.0) a plan brought up to date states its start (stated.stress): filled where the stored settings hold none, so the
  // pin below finds it there and works nothing out from today
  const raw = scenario && scenario.stressTool && scenario.stressTool.settings && typeof scenario.stressTool.settings === 'object' ? scenario.stressTool.settings : null;
  const fill = statedStressFill(scenario, raw);
  const beforePin = (s) => withLockedStart(scenario, s, now);
  const lockedNoStart = fill.count && isLockedScenario(scenario);
  const before = fill.count ? copy(stressSettings) : null;
  // Re-derived on every read, from the lock alone: a copy that once carried it and was saved by mistake decides nothing.
  const out = withoutPotsAsOf(migrateStressSettings({ settings: stressSettings, budget: b || null, lastModified: null, checksum: null }, now, { beforePin, bakeOut, stated: { defaults: raw ? fill.defaults : {}, bake: fill.bake, pin: fill.pin, pinOrder: fill.pinOrder, count: fill.count } }).settings);
  if (fill.count) countReadFallbacks(scenario, raw, before, out, lockedNoStart);
  return out;
}

/** The settings as the planner loads them before anything about today is laid on (exported for the chain's step 4). */
export function loadedStressSettings(scenario, now = new Date(), o = {}) { return migratedStressSettings(scenario, now, o); }

/** Count what the read inferred for a plan not yet brought up to date (storage/stated.js noteFallback). */
function countReadFallbacks(scenario, raw, before, out, locked) {
  if (isLockedScenario(scenario) && TIMING_KEYS.some((k) => (raw ? raw[k] == null : true) && out[k] != null && JSON.stringify(out[k]) !== JSON.stringify(before[k] ?? null))) noteFallback('timingPin');
  if (locked) {
    const base = raw ? getDefaultStressDB().settings : getDefaultStressSettings();
    if (Object.keys(base).some((k) => !OURS_DEFAULT_KEYS.includes(k) && !TIMING_KEYS.includes(k) && !(raw && k in raw))) noteFallback('settingsDefaults');
  }
}

/** The absent keys a locked plan not yet brought up to date is read by (storage/stated.js ABSENT_KEYS), counted. */
function countAbsentFallbacks(stored) {
  const s = stored || {};
  if (s.chargesPct === undefined) noteFallback('charges');
  if (s.isaGrowth === undefined) { noteFallback('isaGrowth'); if (s.isaReturn === undefined) noteFallback('isaReturn'); }
  if (s.accessMethod === undefined) noteFallback('accessMethod');
  if (['protectionEscalateMonths', 'recoveryBuffer', 'dbIndexation', 'giaTaxBand', 'bedAndIsa'].some((k) => s[k] === undefined)) noteFallback('engineDefaults');
}

/** deriveStage on the effective settings, as the planner's refreshLifeStage does. */
export function planStage(scenario, { now = new Date() } = {}) {
  const sc = scenario || {};
  const ss = effectiveStressSettings(sc, { now });
  return deriveStage({ ...sc, stressTool: { ...(sc.stressTool || {}), settings: ss } }, now);
}

/** 'YYYY-MM' of `now`, local: the month This period opens on. */
export function thisMonth(now = new Date()) {
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
}

/** The Decision history ascending by date, at most `limit` (the planner's getHistoryAsync({ sortDesc: false, limit: 500 })). */
export function historyAscending(scenario, limit = 500) {
  const h = Array.isArray(scenario && scenario.decisionTool && scenario.decisionTool.history) ? scenario.decisionTool.history : [];
  return h.filter((x) => x && typeof x === 'object').slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).slice(-limit);
}

/**
 * What you hold, for the pots as last recorded (7.25.1): the plan's dated statement (`heldNow`, storage/stated.js) on a plan
 * brought up to date — null when it states none; undefined on a plan not yet brought up to date, whose saved list is read
 * as before (DrawingPot.heldCandidate).
 */
const heldOf = (sc) => (isStatedPlan(sc) ? heldNowOf(sc) : undefined);

/**
 * Exactly what the planner's whereAmINow gathers (index.html): the history ascending (at most 500), the ladder from the
 * plan document only (never rebuilt at today's prices), the saver's pot records when the document holds a path, what you
 * hold (the saved list, and the plan's statement of it: heldOf), and the tax years' set-ups.
 */
export function whereAmIInputs(scenario, { now = new Date() } = {}) {
  const sc = scenario || {};
  const doc = sc.planDocument || null;
  const history = historyAscending(sc);
  let ladderPos = null;
  if (doc && doc.strategy && doc.strategy.contract) {
    const plan = documentLadder(doc, doc.strategy.id || null);
    // a first year begun before the pots' day is paid over twelve months from it, as the planner's reading does (6.51.0)
    const potsDay = potsDayOf({ potsAsOf: lockedPotsAsOf(sc) }, { lockedAt: doc.lockedAt || null, now });
    // year 0 pays for the months it has: from the month work stops (startsOnOf, the document's timing)
    // (F1b) the month in this tax year's money with its labels (src/reading/planMonth.js), as the Decision tool says it
    let month = null; try { month = ladderMonthContextOf(sc, now.getMonth() >= 3 && !(now.getMonth() === 3 && now.getDate() < 6) ? now.getFullYear() : now.getFullYear() - 1, { now }); } catch { month = null; }
    ladderPos = plan ? ladderPosition(plan, { today: now, potsDay, records: history, startsOn: startsOnOf(doc.timing), ...(month ? { month } : {}) }) : null;   // the months recorded this tax year (7.12.0)
  }
  const accHistory = doc && doc.accumulation && Array.isArray(sc.accumulationTool && sc.accumulationTool.history) ? sc.accumulationTool.history : [];
  const holdings = normaliseHoldings(sc.holdings);
  const taxYears = (sc.decisionTool && sc.decisionTool.taxYears) || null;
  return { today: now, history, ladderPos, accHistory, holdings, held: heldOf(sc), taxYears, ladderInDocument: !!(doc && documentLadder(doc, doc.strategy && doc.strategy.id || null)) };
}

/**
 * whereAmI on the plan document, with the inputs above; null when the plan has no document. A closed plan (PlanClosed.js)
 * is read as at the end of its last month (readDayOf): where it stood when it closed, not where it would be today.
 */
export function whereAmIFor(scenario, { now = new Date() } = {}) {
  const doc = scenario && scenario.planDocument;
  if (!doc) return null;
  const day = readDayOf(scenario, now);
  const { ladderInDocument, ...inputs } = whereAmIInputs(scenario, { now: day });
  const w = whereAmI(doc, inputs);
  // (F1) this tax year set up on the person's own figure (src/reading/thisYear.js): what the months said is what they set the
  // year up to take, read against what the plan sets out — so no page calls it the plan's
  if (w && w.incomeThisYear && !w.beforeStart) {
    const y = parseInt(String(w.incomeThisYear.taxYear || w.taxYear || ''), 10);
    const key = Number.isFinite(y) ? String(y % 100).padStart(2, '0') + '/' + String((y + 1) % 100).padStart(2, '0') : null;
    let own = null; try { own = key ? yearAgainstPlanOf(thisTaxYearOf(scenario, { now: day }, { key })) : null; } catch { own = null; }
    if (own) w.incomeThisYear.own = own;
  }
  return w;
}

/**
 * The pots as last recorded (7.25.1), with or without a plan document: PlanDocument.potsAsRecorded on the same inputs
 * whereAmIFor hands whereAmI (the records ascending, What you hold, the day — a closed plan's last day), so with a document
 * its parts are whereAmI's pot parts, figure for figure. Which accounts count is read from the document, else from the
 * plan's settings as a document would be written from them (PlanDocument.measureDocOf). Pure; nothing is written.
 * `beforeStart`: a plan that retires later, still before its first tax year — its pots are read by the saver's own readers
 * (services/PensionToday.js), and its tests grow them to the stop, so the drawing pages do not start from this reading.
 * @returns {{ source: 'record'|'holdings'|null, asOf, at, pension, parts, missing, measure, beforeStart: boolean, document: boolean }}
 */
export function potsAsRecordedFor(scenario, { now = new Date() } = {}) {
  const sc = scenario || {};
  const day = readDayOf(sc, now);
  const doc = sc.planDocument && sc.planDocument.timing ? sc.planDocument : null;
  const of = doc || measureDocOf(effectiveStressSettings(sc, { now: day }), day);
  const reading = potsAsRecorded(of, { today: day, history: historyAscending(sc), holdings: normaliseHoldings(sc.holdings), held: heldOf(sc) });
  const beforeStart = of.timing.mode === 'future' && planYearOf(day, +of.timing.firstTaxYear) < 0;
  return { ...reading, beforeStart, document: !!doc };
}

/**
 * The Transition page's inputs (index.html loadTransitionUI): the target from the plan document with the live strategy
 * dials, what you hold against it, and the tick-offs.
 * `roles` (7.11.1): the diff also carries each line's part (TransitionPlanner.diffHoldings `roles`), for the reading of what
 * is covered (answers/plan/gaps.js); no other caller asks.
 * `fromSettings` (7.10.0): on a plan with no document, a target built in memory from the effective settings — their
 * year-0 mix (PlanDocument.buildTargetMix) on the pension money in play today, no rungs — so the review and the home's
 * drift line can read an unlocked plan too. Never stored. An unlocked ladder has no rungs to read: its target is 'none'
 * (`ladderLater`). Only the review reader and the home's drift line pass it; every other caller reads as before.
 * @returns {{ target, diff, prog, fromSettings?: true, ladderLater?: true }|null}  null without a plan document (and
 *   without `fromSettings`)
 */
// `planMoney` (7.12.0): { pension, isa, from } — the plan's own money when nothing is listed in its accounts, for a ladder's
// "Paying for it". Read here from the one pension-today reader (planMoneyOf) unless the caller gives it.
export function moveInputs(scenario, { now = new Date(), fromSettings = false, roles = false, planMoney = null } = {}) {
  const sc = scenario || {};
  const doc = sc.planDocument || null;
  if (!doc) return fromSettings ? settingsMoveInputs(sc, { now }) : null;
  const ss = effectiveStressSettings(sc, { now });
  const target = targetHoldings(doc, { today: now, params: ss.strategyParams || null });
  if (!planMoney) planMoney = planMoneyOf(sc, { now, settings: ss });
  const rec = normaliseHoldings(sc.holdings);
  // the document's needs by year and today: read only when the record keeps something (7.6.0); each line's part only when
  // asked (7.11.1, `roles`: the reading of what is covered) — every other caller's diff is as before
  const diff = diffHoldings(rec.lines || [], target, { needs: yearNeedsOf(doc), today: now, asOf: rec.updatedAt || null, ...(roles ? { roles: true } : {}), ...(planMoney ? { planMoney } : {}) });
  const done = (sc.transition && sc.transition.done) || {};
  const prog = progress(diff, done);
  return { target, diff, prog, strategyParams: ss.strategyParams || null };
}

/** Where a pension today came from (src/reading/money.js pensionFromWords says it): a record, a check-in, What you hold, else the plan's own figure. */
const MONEY_FROM = { checkIn: 'checkIn', record: 'record', holdings: 'holdings' };

/**
 * The plan's own money for the move when nothing is listed (7.12.0, the moving brief D3): the one pension today
 * (services/PensionToday.js pensionTodayOf: a check-in, the newest pot record, What you hold, the saved pot, the plan's own
 * pension total) with the ISA beside it (the record's, else the plan's), or null when no pension is known; `asOf` the month
 * of the record, check-in or list it was read from (lead4.md R4). Pure.
 * @returns {{ pension: number, isa: number, from: 'plan'|'checkIn'|'record'|'holdings', asOf: string|null }|null}
 */
export function planMoneyOf(scenario, { now = new Date(), settings = null } = {}) {
  const ss = settings || effectiveStressSettings(scenario, { now });
  const t = pensionTodayOf(scenario, { now, settings: ss });
  if (!(t && t.value > 0)) return null;
  const isa = isaTodayOf(scenario, { now, settings: ss, today: t }).value;   // the one ISA-today rule (lead4.md D3)
  const from = MONEY_FROM[t.from] || 'plan';
  return { pension: t.value, isa, from, asOf: from !== 'plan' && t.asOf ? String(t.asOf).slice(0, 7) : null };
}

/** moveInputs on an unlocked plan (no document): the settings' own year-0 mix, in memory only (see moveInputs). */
function settingsMoveInputs(sc, { now }) {
  // the plan's own mix, as typed: what is held is compared with it (7.26.0: never with itself, laid over the pots)
  const ss = effectiveStressSettings(sc, { now, asTyped: true });
  const strategyParams = ss.strategyParams || null;
  const none = { kind: 'none', lines: [], paid: [], sold: [], rotated: false, cash: null, running: false, thisTaxYear: null, firstTaxYear: null, note: 'The ladder\'s years show once the plan is locked.' };
  if (CONTRACT_STRATEGIES.includes(ss.strategyId)) return { target: none, diff: null, prog: null, strategyParams, fromSettings: true, ladderLater: true };
  const mix = buildTargetMix(ss, Math.max(1, Math.round(+ss.duration || 1)));
  const allocation = { equityMin: +ss.equityMin || 0, bondMin: +ss.bondMin || 0, cashTarget: +ss.cashTarget || 0, diversifierStart: +ss.diversifierStart || 0 };
  const pot = allocation.equityMin + allocation.bondMin + allocation.cashTarget + allocation.diversifierStart;
  if (!mix.length || !(pot > 0)) return null;
  const target = targetHoldings({ targetMix: [mix[0]], pots: { sipp: pot, allocation } }, { today: now, params: strategyParams });
  const rec = normaliseHoldings(sc.holdings);
  const diff = diffHoldings(rec.lines || [], target, { today: now });
  return { target, diff, prog: progress(diff, {}), strategyParams, fromSettings: true };
}
