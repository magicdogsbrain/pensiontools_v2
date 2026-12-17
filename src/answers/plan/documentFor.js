/**
 * The plan document as the planner builds it, and the archives it is kept in — the parts the lock's writes (lock.js) and the
 * move of a locked plan's start (moveStart.js) share. Lifted out of lock.js (6.53.0), so the move does not reach the lock's
 * writer, which only the one write file may (tests/v7/boundaries.test.js). Pure: the run arrives as data.
 *
 *   documentFor(plan, { now, run, entries, lockedAt, lockedBy })   index.html buildPlanDocumentNow on the run's p and r
 *   archived(list, current, at)                                    an archive with one more entry (the last ten kept)
 *   shapeRefsOf(plan, entries)                                     the budget's essentials and total a year before tax
 */
import { effectiveStressSettings } from '../../services/PlanReading.js';
import { buildPlanDocument } from '../../services/PlanDocument.js';
import { lockRunSettingsOf, pricedOf } from '../../reading/lockFromToday.js';
import { budgetSharedFromOf, sharedBudgetView } from '../../services/PlanCommit.js';
import { summariseBudget, grossUpAnnual, defaultBudget } from '../../services/BudgetModel.js';
import { normaliseHoldings, emptyHoldings } from '../../services/HoldingsRecord.js';
import { shownPlanNameOn } from '../../services/PlanName.js';

/** How many past versions an archive keeps (ScenarioRepository.archivePlanDocument / archivePlanOfRecord: the last nine kept plus the one archived). */
export const ARCHIVE_KEEP = 10;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The name a plan is shown by (services/PlanName.js, 7.12.0): the person's own, else one that follows its present figures. */
const nameOf = (plan, when) => shownPlanNameOn(plan, when);
/** What the planner hands the document builder (ScenarioRepository.getActiveAccumulation, getActiveHoldings). */
const accumulationOf = (plan) => (plan && plan.accumulationTool && plan.accumulationTool.settings) || {};
const holdingsOf = (plan) => (plan && plan.holdings && typeof plan.holdings === 'object' ? normaliseHoldings(plan.holdings) : emptyHoldings());

/**
 * The budget's figures the plan document carries (index.html _shapeRefs): essentials and the all-in total, each a year
 * before tax, only when the budget has a line above zero; the household's shared budget read as the planner reads it
 * (ScenarioRepository.getActiveBudget: the partner's lines, this plan's own side).
 * @returns {{ essentials: number, budgetGross: number }}
 */
export function shapeRefsOf(plan, entries = []) {
  const own = (plan && plan.budgetTool && isObj(plan.budgetTool.settings)) ? plan.budgetTool.settings : defaultBudget();
  const from = budgetSharedFromOf(plan);
  let b = own;
  if (from) {
    const src = (entries || []).find((e) => e && e.plan && String(e.plan.id) === from);
    const theirs = src && src.plan.budgetTool && isObj(src.plan.budgetTool.settings) ? src.plan.budgetTool.settings : null;
    if (theirs) b = sharedBudgetView(theirs, own, from);
  }
  b = { ...defaultBudget(), ...(b || {}) };
  if (!(Array.isArray(b.lines) ? b.lines : []).some((l) => l && +l.annual > 0)) return { essentials: 0, budgetGross: 0 };
  const sm = summariseBudget(b);
  return { essentials: Math.round(grossUpAnnual(sm.essentialAnnualNet || 0)), budgetGross: Math.round(grossUpAnnual(sm.allInComfortableAnnual || 0)) };
}

/** The plan document, built as index.html buildPlanDocumentNow builds it, from the worker's run. */
export function documentFor(plan, { now, run, entries, lockedAt, lockedBy }) {
  // (7.32.0) a lock priced from its day (the run says so, lastsRun.js runForDocument): the document is written from the same copy
  // the run was made on, and says what it priced (`priced`, src/reading/lockFromToday.js); every other document as before
  const fromToday = !!(run && run.basis && run.basis.fromToday);
  const L = fromToday ? lockRunSettingsOf(plan, { now }) : null;
  const settings = L && L.fromToday ? withOwnDials(L.settings, effectiveStressSettings(plan, { now })) : effectiveStressSettings(plan, { now });
  const refs = shapeRefsOf(plan, entries);
  return buildPlanDocument({
    planName: nameOf(plan, now) || 'My plan',
    holdings: holdingsOf(plan),
    settings,
    p: run.p, r: run.r,
    lockedAt: lockedAt || null, lockedBy,
    budgetGross: refs.budgetGross, essentials: refs.essentials,
    journey: Array.isArray(plan.journey) ? plan.journey : [],
    accumulation: accumulationOf(plan),
    now,
    savingPath: run.savingPath,
    // 7.8.0: the definition it was tested under, worked out in the run before the result was trimmed (absent while not weighing)
    success: run.success || null,
    potsSource: potsSourceOf(plan, settings),
    ...(fromToday ? { priced: pricedOf(plan, { now, p: run.p }) } : {}),
    // a lock tested on what is held (the run says so: lastsRun.js runForDocument): what was held and both counts, as run
    ...(fromToday && run.heldAtLock && typeof run.heldAtLock === 'object' ? { heldAtLock: run.heldAtLock } : {})
  });
}

/**
 * Where the pots a document is priced on came from (7.26.0; PlanDocument `pots.from` / `pots.asOf`): what is held today, as
 * the settings were read (PlanReading.withHeldPots `potsFrom`); on a locked plan written again, the source its last document
 * gave while its pots are still those; else the figures typed into the plan ('plan'). None for a plan still saving (its
 * document is priced on the pots at the stop).
 */
/**
 * (7.32.0) The way's dials as the plan's own: the copy the test today makes pins the pension and ISA it was tested on
 * (`sippTotal`, `isaTotal`) in every way's dials, as its runs need; the document keeps them only on a way that pins its pots
 * itself (its own dials carry them), and then at the figures the lock was priced on. The run is the same either way.
 */
function withOwnDials(today, own) {
  const ownP = isObj(own && own.strategyParams) ? own.strategyParams : {};
  const p = { ...(isObj(today.strategyParams) ? today.strategyParams : {}) };
  for (const k of ['sippTotal', 'isaTotal']) if (!(k in ownP)) delete p[k];
  return { ...today, strategyParams: p };
}

export function potsSourceOf(plan, settings) {
  const s = settings || {};
  if (isObj(s.potsFrom) && s.potsFrom.from) return { from: s.potsFrom.from, asOf: s.potsFrom.asOf || null };
  if (s.retired === false) return null;
  const prev = plan && isObj(plan.planDocument) && isObj(plan.planDocument.pots) ? plan.planDocument.pots : null;
  const locked = !!(plan && plan.decisionTool && isObj(plan.decisionTool.settings) && plan.decisionTool.settings.locked);
  const pension = Math.round((+s.equityMin || 0) + (+s.bondMin || 0) + (+s.cashTarget || 0) + (+s.diversifierStart || 0));
  const pinned = isObj(s.strategyParams) && +s.strategyParams.sippTotal > 0 ? Math.round(+s.strategyParams.sippTotal) : null;
  if (locked && prev && prev.from && (pension === Math.round(+prev.sipp) || pinned === Math.round(+prev.sipp))) return { from: prev.from, asOf: prev.asOf || null };
  return { from: 'plan', asOf: null };
}

/** The archive of a document or a record with one more entry: the last nine kept, the current one dated (the repository's slice(-9) + push). */
export function archived(list, current, at) {
  const kept = Array.isArray(list) ? list.slice(-(ARCHIVE_KEEP - 1)) : [];
  return current ? [...kept, { ...current, archivedAt: at }] : kept;
}
