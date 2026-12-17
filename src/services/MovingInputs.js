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
 */
import { stressTestStrategy, boughtCostOf } from '../strategies/stressTest.js';
import { usesLadder } from './LadderYield.js';
import { saverFacts } from './SaverFacts.js';
import { pensionToday } from '../reading/money.js';
import { contextFor } from '../reading/context.js';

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
  const f = saverFacts(plan, settings, { now });
  return f && f.saving && f.payIn && +f.payIn.total > 0 ? Math.round(+f.payIn.total * 12) : null;
}

export function pensionNowOf(plan, { now = new Date() } = {}) {
  return pensionToday(plan, contextFor(plan, { now }));
}
