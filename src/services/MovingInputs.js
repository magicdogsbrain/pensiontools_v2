/**
 * The two figures the Transition tab (7.15.0, services/MovingByClass.js movingOf) needs from outside its pure reading:
 *
 *   boughtForMoving(strategyId, p, { saving })   a way that buys a ladder or floor, for a plan still saving: what it costs at
 *                                                the stop and the pot it is bought from, from its own test on the engine plan
 *                                                `p` (the plan's middle pot at the stop, its own yield): { pot, cost, cash,
 *                                                spareInvested, affordable }, or null; `spareInvested` whatever the stage
 *   planPayInOf(plan, settings, { now })         the plan's own pay-in for a year, the person's and the employer's as they
 *                                                land (SaverFacts), or null when not saving
 *   pensionNowOf(plan, { now })                  (F2) the pension today as the Review's "Where you are now" reads it
 *                                                (reading/money.js pensionToday, on the plan's own context): { value, from, asOf }
 *   movingReadsOf(plan, settings, { now, ladder })  (F2) the readings the tab shares with the Review and the plan document,
 *                                                each null when it cannot be read: { pensionNow, payIn, contractYears,
 *                                                heldGilts } (payIn: src/reading/payInNow.js payInThisYearOf; contractYears: the
 *                                                years the locked plan's document pays by contract, PlanDocumentView
 *                                                contractYearsOf; heldGilts: the gilts held against the plan's, as the Review's
 *                                                "what you hold against your plan" reads them, src/ui/heldVsPlan.js)
 */
import { stressTestStrategy, boughtCostOf, rotationCutAgeOf } from '../strategies/stressTest.js';
import { enginePlanOf } from '../reading/gather.js';
import { usesLadder } from './LadderYield.js';
import { payInThisYearOf } from '../reading/payInNow.js';
import { pensionToday } from '../reading/money.js';
import { contextFor } from '../reading/context.js';
import { contractYearsOf } from '../ui/components/PlanDocumentView.js';
import { heldVsPlanFor } from '../ui/heldVsPlan.js';
import { CONTRACT_IDS } from './ContractWays.js';

export function boughtForMoving(strategyId, p, { saving = false } = {}) {
  if (!usesLadder(strategyId) || !p) return { bought: null, spareInvested: false };
  const spareInvested = !!(p.params && p.params.spareGrowth);
  if (!saving) return { bought: null, spareInvested };
  const r = stressTestStrategy(strategyId, { ...p, mcRuns: 40 });
  const pot = (+p.pot || 0) + (p.isaHold ? 0 : (+p.isa || 0));
  // affordable: the way's own cost (stressTest BOUGHT_COST); not: the full ladder's total, else the pot and its shortfall
  const cost = r && r.affordable ? boughtCostOf(strategyId, r, r.configs) : (r && r.plan && +r.plan.total) || (r && Number.isFinite(+r.shortfall) ? pot + +r.shortfall : null);
  const cash = r && r.plan && Number.isFinite(+r.plan.cash) ? +r.plan.cash : 0;
  // (7.26.1) a plan whose middle pot at the stop cannot buy it is run at the least pot that does (stressTest middleBuys): the
  // middle pot still does not buy it, as before
  return { bought: cost > 0 ? { pot, cost, cash, spareInvested, affordable: !!(r && r.affordable && r.middleBuys !== false) } : null, spareInvested };
}

export function planPayInOf(plan, settings, { now = new Date() } = {}) {
  // (F2) the one reader of what goes in this year, as the Review and the Saving tab read it
  const r = payInThisYearOf(plan, settings, { now });
  return r ? Math.round(r.monthly * 12) : null;
}

export function pensionNowOf(plan, { now = new Date() } = {}) {
  return pensionToday(plan, contextFor(plan, { now }));
}

export function movingReadsOf(plan, settings, { now = new Date(), ladder = null } = {}) {
  let pensionNow = null, payIn = null, contractYears = null, heldGilts = null, rotation = null;
  try { pensionNow = pensionNowOf(plan, { now }); } catch { pensionNow = null; }
  try { payIn = payInThisYearOf(plan, settings, { now }); } catch { payIn = null; }
  const sid = settings && settings.strategyId;
  if (ladder && CONTRACT_IDS.includes(sid)) {
    // a locked plan's ladder is its document's: the years its table pays by contract
    const doc = plan && plan.planDocument && plan.planDocument.strategy && plan.planDocument.strategy.id === sid ? plan.planDocument : null;
    try { contractYears = doc ? contractYearsOf(doc) : null; } catch { contractYears = null; }
    // (known list, item B) a ladder with rotation and no plan document: which years after the cut the rungs pay is known only
    // from the plan's test, which this page does not run; the cut age and the fall that sells the rungs are the plan's own
    // (stressTest.rotationCutAgeOf, the one rule its test uses), read from the plan as the engine builds it, with no run
    if (!doc && sid === 'gilt-rotation') {
      try {
        const p = enginePlanOf({ settings, now: now.toISOString() });
        rotation = { cutAge: rotationCutAgeOf(p), trigger: p.params && +p.params.rotateTrigger > 0 ? +p.params.rotateTrigger : 30 };
      } catch { rotation = null; }
    }
    try {
      const V = heldVsPlanFor(plan, { now, settings, ladder });
      heldGilts = V ? { held: V.held.amounts.bonds, plan: V.plan.gilts, margin: V.margin, from: V.held.from, asOf: V.held.asOf } : null;
    } catch { heldGilts = null; }
  }
  return { pensionNow, payIn, contractYears, heldGilts, ...(rotation ? { rotation } : {}) };
}
