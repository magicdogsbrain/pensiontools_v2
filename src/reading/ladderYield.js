/**
 * The yield a plan's ladder is priced on, as read (7.15.0; services/LadderYield.js). A plan holds its own yields
 * (`ladderRealYield`, `ladderCashYield`), else reads the dated assumption. A plan saved before 7.15.0 whose way buys a
 * ladder holds neither: it is read with the ONE yield at which its ladder costs what it did on the last prices we used
 * (services/LadderYieldFromPrices.js), marked `ladderYieldFrom: 'cost'`, so no figure moves without the person acting. That
 * reading is in memory; the plan's next save of its settings writes it (ladderYieldPinPatch), as the plan's start is.
 *
 * ONE yield a plan (fix round, 7.15.0). Where a plan's settings are read (PlanReading.effectiveStressSettings), a plan
 * made before 7.15.0 whose SAVED way buys a ladder and holds no yield is marked with that way (`ladderYieldKeep`,
 * services/LadderYield.js ladderYieldMarkOf: engine-free, in memory only). The yield is worked out here, for that saved way
 * only, whatever way the settings now name: so every what-if of another way built from those settings reads the same one
 * yield, and a plan with no mark (a saved way that buys no ladder, or a plan made in 7.15.0 or later) reads the assumption.
 *
 *   needsKeptYield(settings)              true for marked settings with no yield of their own and no other mark
 *   withLadderYield(settings, { now })    the settings with the yield that keeps the saved way's ladder cost (others as given)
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
  return !!s && !isYield(s.ladderRealYield) && !s.ladderYieldFrom && usesLadder(s.ladderYieldKeep);
}

const kept = new Map();   // settings (as text) + day → the yield found (or null)

export function withLadderYield(settings, { now = new Date() } = {}) {
  if (!needsKeptYield(settings)) return settings;
  const day = (now instanceof Date ? now : new Date(now)).toISOString().slice(0, 10);
  // the SAVED way's ladder, whatever way these settings name (a what-if reads the plan's one yield)
  const saved = { ...settings, strategyId: settings.ladderYieldKeep };
  const key = day + '|' + JSON.stringify(saved);
  let y;
  if (kept.has(key)) y = kept.get(key);
  else {
    try {
      const at = now instanceof Date ? now : new Date(now);
      const p = planFromSettings(saved, simulationConfigFromSettings({}, saved, at), { startAge: +saved.shapeAgeNow || 57, now: at });
      y = yieldKeepingCost(saved.strategyId, p, { todayIso: day });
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
