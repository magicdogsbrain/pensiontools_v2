/**
 * Plan lock — ONE notion, one word.
 *
 * A plan is "locked" when recorded data (monthly decisions, set-up tax years) depends on its
 * settings, or when the user commits it from the Stress tester's Settings page (6.5.0) — the same
 * lock either way: it is set automatically by the first such record, or by the user pressing "Lock
 * plan", never by pressing Save. Locked, the Stress settings and the Decision settings are frozen and
 * the strategy can only be changed after an unlock. Unlocking is always allowed; it re-baselines the
 * plan of record, archives the plan document, and leaves earlier entries in place, marked as recorded
 * under previous settings. The strategy choice lives in scenario.strategy.
 */
import {
  getDecisionSettingsAsync, saveDecisionSettings, getHistoryAsync, getAllTaxYearsAsync, decisionSettingsChecksum
} from '../storage/DecisionRepository.js';
import { getActivePlanOfRecord, saveActivePlanOfRecord, archivePlanOfRecord, archivePlanDocument, getActiveScenarioAsync } from '../storage/ScenarioRepository.js';
import { planOfRecordFor, PLAN_OF_RECORD_CPI } from './PlanCommit.js';
import { forgetLockedPosition, getStressSettingsAsync, saveStressSettings } from '../storage/StressRepository.js';
import { TYPED_POT_KEYS } from './HeldToday.js';
import { planNeedOf } from './PlanNeed.js';
import { enginePlanOf } from '../reading/gather.js';
import { closedPaidOf } from '../reading/yearTable.js';
import { taxKeyYear } from '../utils/DateUtils.js';
import { simulationConfigFromSettings } from './SimulationConfig.js';
import { partYearOf } from './PaidYear.js';
import { lockPositionOf } from './PlanFromToday.js';
import { decisionAnchorYear, stepsPricesYearToWrite } from './PlanTiming.js';
import { isClosedPlan } from './PlanClosed.js';
import { PlanLockedError } from './LockedPlanGuard.js';

export { PLAN_OF_RECORD_CPI };

/**
 * A frozen projection of the current Decision settings — the yardstick "plan vs actual" uses. The body is
 * PlanCommit.planOfRecordFor (6.38.0: the preview's lock builds the same record, byte for byte); this reads the settings
 * when none are given and hands in the clock.
 */
export async function buildPlanOfRecord(settings) {
  const s = settings || await getDecisionSettingsAsync();
  // the plan's Stress settings hold the person's age: the years the pension is closed draw nothing on the record (7.4.1)
  let stress = null; try { stress = await getStressSettingsAsync(); } catch { stress = null; }
  const now = new Date();
  return planOfRecordFor(s, now, { stress, ...recordPartYear(stress, now), closedPaid: recordClosedPaid(stress, now) });   // its first year for the months it has (below)
}

/**
 * (7.45.0) The years before the pension opens as the one count pays them, for the record (PlanCommit.planOfRecordFor
 * `closedPaid`): reading/yearTable.js closedPaidOf, the year table's one reader, on the one test's plan built from the plan's
 * Stress settings (reading/gather.js enginePlanOf), as the lock from the Stress tester hands it from its run. Null without them.
 */
export function recordClosedPaid(stress, now = new Date()) {
  if (!stress || typeof stress !== 'object') return null;
  try { return closedPaidOf(enginePlanOf({ settings: stress, now: now.toISOString() })); } catch { return null; }
}

/**
 * The run's first year for the months it has, as the plan's one test reads it (PlanNeed.planNeedOf on the plan's Stress
 * settings, the first half of planFromSettings: from the month work stops, or the month of the pots' day, to March), for the
 * record (PlanCommit.planOfRecordFor `partYear`). {} without the Stress settings or for a whole year.
 */
export function recordPartYear(stress, now = new Date()) {
  if (!stress || typeof stress !== 'object') return {};
  try {
    const n = planNeedOf(stress, simulationConfigFromSettings({}, stress, now), { now, startAge: +stress.shapeAgeNow || 57 });
    return partYearOf({ year0Months: n.y0, spFirstYearRatioTaxYear: n.spFirstYearRatioTaxYear }, { fromToday: true });
  } catch { return {}; }
}

/** What depends on the settings right now. Pure facts; the unlock modal is built from this. */
export async function planDependents() {
  const [settings, hist, taxYears, por] = await Promise.all([
    getDecisionSettingsAsync(), getHistoryAsync({ limit: 1000 }), getAllTaxYearsAsync(), getActivePlanOfRecord()
  ]);
  const cur = decisionSettingsChecksum(settings);
  const list = Array.isArray(hist) ? hist : [];
  // Entries can only be "under previous settings" once the plan has been unlocked and re-saved.
  // Until then every entry belongs to these settings (older stamps used an order-sensitive hash).
  const everUnlocked = (settings.unlockCount || 0) > 0;
  const isPrev = (h) => everUnlocked && h.settingsChecksum !== undefined && h.settingsChecksum !== cur;
  const under = list.filter((h) => !isPrev(h));
  const previous = list.filter(isPrev);
  const dates = under.map((h) => h.date).sort();
  // (F1d) in the order of the years they are (DateUtils.taxKeyYear, by today's year), not their two digits
  const setupYears = Object.entries(taxYears || {}).filter(([, ty]) => ty && ty.yearSetupComplete).map(([k]) => k).sort((a, b) => taxKeyYear(a) - taxKeyYear(b));
  return {
    locked: !!settings.locked,
    entriesUnderCurrent: under.length, entriesUnderPrevious: previous.length,
    firstDate: dates[0] || null, lastDate: dates[dates.length - 1] || null,
    taxYearsSetUp: setupYears,
    planOfRecordAt: por?.savedAt || null,
    unlockedBefore: !!settings.unlockedAt, unlockCount: settings.unlockCount || 0
  };
}

export async function planHasRecords() {
  const d = await planDependents();
  return d.entriesUnderCurrent > 0 || d.entriesUnderPrevious > 0 || d.taxYearsSetUp.length > 0;
}

/**
 * Called after the first record lands. Locks a draft and freezes the plan of record if missing.
 *
 * Where the pots stood is recorded with the flag (6.51.0, PlanFromToday.lockPositionOf): this lock writes no plan document,
 * and a draft's pots may belong to a plan year already begun (year 0 in an earlier tax year can be saved), so the plan is
 * read from that position on every later day (lockedPotsAsOf). `null` when they belong to its year 0 or before — every lock
 * until now — and it is written either way, so a plan unlocked and locked again never keeps the position of an earlier lock.
 */
export async function lockPlanIfNeeded(reason = 'record') {
  const settings = await getDecisionSettingsAsync();
  if (settings.locked) return false;
  const por = await getActivePlanOfRecord();
  if (!por) { try { await saveActivePlanOfRecord(await buildPlanOfRecord(settings)); } catch (e) { console.warn('Plan-of-record snapshot failed (non-fatal):', e); } }
  const now = new Date();
  let lockedPosition = null;
  try { lockedPosition = lockPositionOf(await getStressSettingsAsync(), now, await getActiveScenarioAsync()); } catch (e) { lockedPosition = null; }
  // (7.26.0) a plan that has stopped reads its pots from what is held while it is not locked (PlanReading.withHeldPots); a
  // locked plan reads its own, so they are written down before the flag, as the lock with a document writes them (lock.js)
  try {
    const ss = await getStressSettingsAsync();
    if (ss && ss.potsFrom) {
      const patch = {};
      for (const k of [...TYPED_POT_KEYS, 'strategyParams']) if (ss[k] !== undefined) patch[k] = ss[k];
      if (Object.keys(patch).length) await saveStressSettings(patch);
    }
  } catch (e) { console.warn('Writing the pots held with the lock failed (non-fatal):', e); }
  // the steps' prices year (PlanTiming.stepsPricesYearOf): the lock's tax year when it is later than the plan's first, else null
  // (written only when there is a year, or one to replace: lock.js lockPatch's rule)
  let prices = {};
  try {
    const year = stepsPricesYearToWrite(decisionAnchorYear(settings, await getAllTaxYearsAsync(), null, await getStressSettingsAsync(), now), now);
    if (year != null || settings.stepsPricesYear != null) prices = { stepsPricesYear: year };
  } catch (e) { prices = settings.stepsPricesYear != null ? { stepsPricesYear: null } : {}; }
  await saveDecisionSettings({ locked: true, lockedAt: now.toISOString(), lockedBy: reason, lockedPosition, ...prices });
  return true;
}

/**
 * Unlock: archive the plan of record, clear the flag. Entries stay; their checksum no longer
 * matches once settings change, and the History tab shows them as "under previous settings".
 * A closed plan (6.56.0, PlanClosed.js) is never unlocked: refused before anything is archived, so its plan document and
 * plan vs actual stay as they were at the close (the store refuses each of those writes too).
 */
export async function unlockPlan() {
  const sc = await getActiveScenarioAsync();
  if (isClosedPlan(sc)) throw new PlanLockedError([], { closed: true });
  await archivePlanOfRecord();
  try { await archivePlanDocument(); } catch (e) { console.warn('Plan document archive failed (non-fatal):', e); }
  const s = await getDecisionSettingsAsync();
  await saveDecisionSettings({ locked: false, unlockedAt: new Date().toISOString(), unlockCount: (s.unlockCount || 0) + 1 });
  forgetLockedPosition(sc);   // a draft again: its runs are seen from today (PlanFromToday.js)
}
