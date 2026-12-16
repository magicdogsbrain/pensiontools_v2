/**
 * What is held against what the plan holds today (7.27.0), gathered for a page: the Review and Moving. The plan's ladder is the
 * plan document's for a locked plan (never priced again), else the ladder its own settings would buy (the Decision tool's
 * draft, index.html ladderPositionForPlan); its place today (LadderPosition.ladderPosition, through the Decision overlay's
 * readers); the yield the plan keeps; what is held from the one reading (HeldToday.heldTodayOf). The sum is
 * services/HeldAgainstPlan.js's. A read: nothing is saved.
 *
 *   heldVsPlanFor(plan, { now, settings, phase, strategyPlanFor, stressTestStrategy, ladder? })
 *       → HeldAgainstPlan.heldAgainstPlanOf's reading, or null (not a contract way, not drawing, nothing to read); its `basis`
 *         (not enumerable, so the reading reads as before): { ladder, lp, reading } — the plan's ladder, its place today and the
 *         one reading of what is held, which the test on what is held maps from (src/ui/heldTest.js)
 */
import { CONTRACT_IDS } from '../services/ContractWays.js';
import { heldAgainstPlanOf } from '../services/HeldAgainstPlan.js';
import { heldTodayOf } from '../services/HeldToday.js';
import { ladderFromDocument, ladderFromPlan } from '../services/DecisionOverlay.js';
import { documentLadder } from '../services/LadderPosition.js';
import { ladderYieldsOf } from '../services/LadderYield.js';
import { withLadderYield } from '../reading/ladderYield.js';
import { todayOf } from '../reading/clock.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const pad = (n) => String(n).padStart(2, '0');

export function heldVsPlanFor(plan, { now, settings, phase = null, strategyPlanFor = null, stressTestStrategy = null, ladder = null } = {}) {
  const s = settings || {};
  const sid = s.strategyId;
  if (!plan || !CONTRACT_IDS.includes(sid) || (phase && phase !== 'drawing')) return null;
  const held = heldTodayOf(plan, { settings: s });
  if (!held || !held.dated || !held.pension || !held.pension.byClass) return null;
  const at = now instanceof Date ? now : todayOf();   // the one clock (src/reading/clock.js) when no day is given
  const ym = at.getFullYear() + '-' + pad(at.getMonth() + 1);
  const todayIso = ym + '-' + pad(at.getDate());
  const history = isObj(plan.decisionTool) && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
  const doc = isObj(plan.planDocument) ? plan.planDocument : null;
  let ladderPlan = ladder, place = null;
  if (doc && documentLadder(doc, sid)) {
    place = ladderFromDocument(doc, s, ym, at, history);
    ladderPlan = documentLadder(doc, sid);
  } else {
    if (!ladderPlan && typeof strategyPlanFor === 'function' && typeof stressTestStrategy === 'function') {
      const r = stressTestStrategy(sid === 'floor-the-schedule' ? 'floor-the-schedule' : 'full-il-gilt', { ...strategyPlanFor(s), mcRuns: 40 });
      ladderPlan = r && r.plan ? r.plan : null;
    }
    const ds = isObj(plan.decisionTool) && isObj(plan.decisionTool.settings) ? plan.decisionTool.settings : {};
    place = ladderPlan ? ladderFromPlan(ladderPlan, s, ym, at, history, ds.lockedAt || null) : null;
  }
  const lp = place && place.lp;
  if (!ladderPlan || !lp) return null;
  const y = ladderYieldsOf(withLadderYield(s, { now: at })).real;
  const spareInvested = !!(s.strategyParams && s.strategyParams.spareGrowth);
  const V = heldAgainstPlanOf({ held, strategyId: sid, ladder: ladderPlan, lp, y, todayIso, spareInvested });
  // (7.28.0) what the reading was made from, for the test on what is held (src/ui/heldTest.js): kept off the reading's own keys
  if (V) Object.defineProperty(V, 'basis', { value: { ladder: ladderPlan, lp, reading: held }, enumerable: false });
  return V;
}
