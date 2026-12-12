/**
 * The yield a plan's ladder is priced on, as read (7.15.0; services/LadderYield.js). A plan holds its own yields
 * (`ladderRealYield`, `ladderCashYield`), else reads the dated assumption. A plan saved before 7.15.0 whose way buys a
 * ladder holds neither: it is read with the ONE yield at which its ladder costs what it did on the last prices we used
 * (services/LadderYieldFromPrices.js), marked `ladderYieldFrom: 'cost'`, so no figure moves without the person acting. That
 * reading is in memory; the plan's next save of its settings writes it (ladderYieldPinPatch), as the plan's start is.
 *
 *   needsKeptYield(settings)              true for such a plan
 *   withLadderYield(settings, { now })    the settings with the yield that keeps the ladder's cost (others as given)
 *   ladderYieldPinPatch(stored, read, patch)  the keys the next save writes: the yield found; or, when the save switches a
 *                                         plan with no ladder to a way that buys one, the mark that it reads the assumption
 *                                         (never a kept cost); null otherwise, and when the plan already holds either
 */
import { planFromSettings } from '../strategies/stressTest.js';
import { simulationConfigFromSettings } from '../services/SimulationConfig.js';
import { yieldKeepingCost } from '../services/LadderYieldFromPrices.js';
import { isYield, usesLadder } from '../services/LadderYield.js';

export function needsKeptYield(settings) {
  const s = settings && typeof settings === 'object' ? settings : null;
  return !!s && !isYield(s.ladderRealYield) && !s.ladderYieldFrom && usesLadder(s.strategyId);
}

const kept = new Map();   // settings (as text) + day → the yield found (or null)

export function withLadderYield(settings, { now = new Date() } = {}) {
  if (!needsKeptYield(settings)) return settings;
  const day = (now instanceof Date ? now : new Date(now)).toISOString().slice(0, 10);
  const key = day + '|' + JSON.stringify(settings);
  let y;
  if (kept.has(key)) y = kept.get(key);
  else {
    try {
      const at = now instanceof Date ? now : new Date(now);
      const p = planFromSettings(settings, simulationConfigFromSettings({}, settings, at), { startAge: +settings.shapeAgeNow || 57, now: at });
      y = yieldKeepingCost(settings.strategyId, p, { todayIso: day });
    } catch (e) { y = null; }
    y = isYield(y) ? Math.round(y * 1e7) / 1e7 : null;
    if (kept.size > 200) kept.clear();
    kept.set(key, y);
  }
  return y == null ? settings : { ...settings, ladderRealYield: y, ladderYieldFrom: 'cost' };
}

export function ladderYieldPinPatch(stored, read, patch = {}) {
  const s = stored && typeof stored === 'object' ? stored : {};
  if (isYield(s.ladderRealYield) || s.ladderYieldFrom) return null;
  const r = read && typeof read === 'object' ? read : {};
  if (isYield(r.ladderRealYield) && r.ladderYieldFrom === 'cost') return { ladderRealYield: r.ladderRealYield, ladderYieldFrom: 'cost' };
  // a way that buys a ladder chosen now, on a plan that had none: it starts from the assumption (never a kept cost)
  const p = patch && typeof patch === 'object' ? patch : {};
  if (p.strategyId && usesLadder(p.strategyId) && !usesLadder(r.strategyId)) return { ladderYieldFrom: 'assumption' };
  return null;
}
