/**
 * A copy of a plan — the planner's duplicateScenario rules, lifted pure (research/v7/road-to-7.md step 11: "Your plans"
 * makes the copy itself, through V7's one create). The planner's ScenarioRepository.duplicateScenario is re-pointed at
 * this, so both apps make the same copy from the same plan.
 *
 *   copyOf(plan, name, { carryHistory, now }) → the plan document to create
 *     - the stored id and stamps left off (the store gives new ones); the name as given; never the open plan (isActive false);
 *     - the day the original was first made is carried as `madeAt` (7.15.0), so a copy of a plan made before a release is
 *       read as that plan is where the release keeps a figure for older plans (the ladder's kept yield);
 *     - the record of what is held travels with it (the copy is the same person), normalised to today's shape;
 *     - the copy starts as a draft: not locked, no plan of record, no plan document, no archives (the copy writes its own
 *       when it locks); without the records (`carryHistory: false`) the monthly history is emptied;
 *     - with records carried (a recorded month, or a tax year set up) the copy is depended on from the moment it exists:
 *       locked, dated `now`, lockedBy 'copied with records';
 *     - an UNLOCKED copy of a plan with no charges setting gets the original's effective charge written (0 for a plan
 *       locked before charges existed: 6.19.0 D7), and a plan with no "how the ISA grows" setting starts "Mostly cash"
 *       (6.22.0 D3); a locked copy is left as the original was;
 *     - a copy is the person's own plan: the example plan's read-only flag is never carried (the planner's Duplicate of
 *       the example used to make another read-only example — a correction in 6.44.0's note), and its description goes;
 *     - a copy is a new plan, linked to no other: the close's keys (services/PlanClosed.js — `closedAt` and `nextPlanId` of a
 *       closed plan, `previousPlanId` and `before` of the plan that carries one on) are never carried. A copy of a closed
 *       plan is not closed (only the close writes `closedAt`, once, with the two plans linked both ways), and a copy of the
 *       plan that carries one on does not refuse the months before its change-over;
 *     - the person's fact of money taken from a pension flexibly (`flexibleAccess`, services/FlexibleAccess.js) IS carried, as
 *       what is held is: it is the person's, not the plan's, and a copy of a saving plan still has the £10,000 limit to say;
 *     - what the person agreed to keep against the locked plan (7.7.0, `planAmendments`) is never carried: it was agreed
 *       against that plan's document, which a copy does not have;
 *     - of the phases (7.10.0, `phases`, services/Phases.js) a copy keeps the person's choices — the saving level, the move
 *       window, how often a review falls and the rule for off course — and `of`, never the Moving agreement, the reviews or
 *       the history: they belong to the plan they were made on (Phases.phasesForCopy). The stored dismissals (`tasks`) are
 *       never carried: a copy is a new plan with its own to-dos.
 *
 * Pure: no storage, no clock of its own (`now` comes in), the source never changed.
 */
import { normaliseHoldings } from './HoldingsRecord.js';
import { isChargesPct, chargesPctOf } from './Charges.js';
import { DEFAULT_ISA_GROWTH, isIsaGrowth } from './IsaGrowth.js';
import { CLOSE_KEYS, SUCCESSOR_KEYS } from './PlanClosed.js';
import { phasesForCopy } from './Phases.js';
import { decisionAnchorYear, stepsPricesYearOf } from './PlanTiming.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

/** Does the plan carry records: a recorded month, or a tax year set up? */
export function hasRecords(plan) {
  const d = plan && plan.decisionTool;
  if (!isObj(d)) return false;
  return (Array.isArray(d.history) && d.history.length > 0) || Object.values(isObj(d.taxYears) ? d.taxYears : {}).some((t) => t && t.yearSetupComplete);
}

/**
 * @param {object} source   the plan as read (normalised and upgraded)
 * @param {string} name     the copy's name (made unique by the caller)
 * @param {{ carryHistory?: boolean, now?: Date }} [o]
 * @returns {object} the plan document to create (no id, no createdAt, no lastModified)
 */
export function copyOf(source, name, { carryHistory = true, now } = {}) {
  if (!(now instanceof Date)) throw new Error('copyOf: the moment comes in as `now`');
  const { id, createdAt, lastModified, ...data } = JSON.parse(JSON.stringify(source));
  void id; void lastModified;
  // a copy is the same plan carried on: it keeps the day its original was first made (`madeAt`; a copy of a copy keeps the
  // first one's), so what a release keeps for the plans made before it is kept for their copies too (7.15.0: the ladder's
  // kept yield, services/LadderYield.js ladderYieldMarkOf)
  { const made = [data.madeAt, createdAt].find((v) => typeof v === 'string' && v); if (made) data.madeAt = made; else delete data.madeAt; }
  const wasExample = data.example === true;
  delete data.example;
  for (const key of [...CLOSE_KEYS, ...SUCCESSOR_KEYS]) delete data[key];
  data.planDetails = { ...(isObj(data.planDetails) ? data.planDetails : {}), name, ...(wasExample ? { description: '' } : {}) };
  data.isActive = false;
  if (data.holdings) data.holdings = normaliseHoldings(data.holdings);
  // what was agreed against the locked plan (7.7.0) belongs to that plan and its document: a copy has neither
  delete data.planAmendments;
  // the phases keep the person's choices only; the to-dos put off or done are the plan's own (7.10.0)
  delete data.tasks;
  if ('phases' in data) { const kept = phasesForCopy(data.phases); if (kept) data.phases = kept; else delete data.phases; }
  if (isObj(data.decisionTool)) {
    data.decisionTool = { ...data.decisionTool };
    data.decisionTool.settings = { ...(isObj(data.decisionTool.settings) ? data.decisionTool.settings : {}), locked: false };
    // the steps' prices year the copy's steps are in (PlanTiming.stepsPricesYearOf): the original's, read before its lock is
    // taken off, so a copy locked anew with records says its steps in the prices they were written in
    let pricesYear = null;
    try {
      const ods = isObj(source && source.decisionTool && source.decisionTool.settings) ? source.decisionTool.settings : {};
      const fty = decisionAnchorYear(ods, source.decisionTool && source.decisionTool.taxYears, null, source.stressTool && source.stressTool.settings, now);
      const y = stepsPricesYearOf(ods, fty, now);
      pricesYear = y != null && y > fty ? y : null;
    } catch (e) { pricesYear = null; }
    delete data.decisionTool.settings.lockedAt; delete data.decisionTool.settings.lockedBy; delete data.decisionTool.settings.stepsPricesYear;
    delete data.decisionTool.planOfRecord; delete data.decisionTool.planOfRecordArchive;
    delete data.planDocument; delete data.planDocumentArchive;
    if (!carryHistory) data.decisionTool.history = [];
    if (hasRecords(data)) {
      data.decisionTool.settings.locked = true;
      data.decisionTool.settings.lockedAt = now.toISOString();
      data.decisionTool.settings.lockedBy = 'copied with records';
      if (pricesYear != null) data.decisionTool.settings.stepsPricesYear = pricesYear;
    }
  }
  // the log of changes to the way of drawing and the mix (7.19.0, WayChange.js) belongs to the records it was made against:
  // a copy locked anew with them keeps it (their months read it, WayChange.countsUnderLock); a draft copy has none
  if (!isLocked(data)) { delete data.strategyLog; delete data.factLog; }   // (the facts put right under the lock, FactChange.js: the same)
  const copySt = isObj(data.stressTool) && isObj(data.stressTool.settings) ? data.stressTool.settings : null;
  if (copySt && !isLocked(data)) {
    const patch = { ...(isChargesPct(copySt.chargesPct) ? {} : { chargesPct: chargesPctOf(copySt) }), ...(isIsaGrowth(copySt.isaGrowth) ? {} : { isaGrowth: DEFAULT_ISA_GROWTH }) };
    if (Object.keys(patch).length) data.stressTool = { ...data.stressTool, settings: { ...copySt, ...patch } };
  }
  return data;
}
