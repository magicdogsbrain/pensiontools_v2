/**
 * ONE ladder yield a plan (fix round, 7.15.0; reading/ladderYield.js). The kept yield is worked out only for a plan's
 * SAVED way, where its settings are read (PlanReading.effectiveStressSettings); every what-if of another way reads that
 * same yield, and a plan whose saved way buys no ladder, or a plan made in 7.15.0 or later, reads the assumption.
 * Made-up plans from the corpus fixtures; no gilt is named.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { compareAll } from '../src/strategies/compareRunner.js';
import { ladderYieldPinPatch, withLadderYield } from '../src/reading/ladderYield.js';
import { LADDER_YIELD_ASSUMPTION, KEPT_YIELD_MADE_BEFORE } from '../src/services/LadderYield.js';

const NOW = new Date('2026-12-12T12:00:00Z');
const raw = (n) => JSON.parse(readFileSync(join(__dirname, 'fixtures', 'plans', n + '.json'), 'utf8'));
const read = (plan) => upgradeScenario(plan, { now: NOW }).scenario;
const planOf = (settings) => enginePlanOf({ settings, now: NOW.toISOString() });
const fullCost = (settings) => { const r = stressTestStrategy('full-il-gilt', planOf({ ...settings, strategyId: 'full-il-gilt' })); return r.plan.total; };

describe('a plan whose saved way buys no ladder: every ladder way at the assumption', () => {
  // Pat, retired, on Pots & Valves (fixture 12), never had a ladder
  const plan = read(raw('12-lumpy-db-gia'));
  const eff = effectiveStressSettings(plan, { now: NOW });
  it('the plan reads no kept yield', () => {
    expect(eff.strategyId).toBe('pots-and-valves');
    expect(eff.ladderYieldFrom).toBeUndefined();
    expect(eff.ladderRealYield).toBeUndefined();
    expect(eff.ladderYieldKeep).toBeUndefined();
  });
  it('the full ladder costs the same on its page, in the compare, in Try a strategy and after the switch is saved', () => {
    // its strategy page: the plan's settings, the way tried (index.html giltLadder page: { ...settings, strategyId })
    const page = fullCost(eff);
    // the compare: one engine plan from the saved settings, all nine ways on it
    const p = planOf(eff);
    expect(p.ladderYield).toBe(LADDER_YIELD_ASSUMPTION.real);
    const all = compareAll(p, ['full-il-gilt']);
    const inCompare = all.strategies['full-il-gilt'].plan.total;
    // Try a strategy: the plan's settings with the way swapped
    const tried = stressTestStrategy('full-il-gilt', planOf({ ...eff, strategyId: 'full-il-gilt' })).plan.total;
    // after the switch is saved: the stored settings with the way and the save's mark (ladderYieldPinPatch)
    const pin = ladderYieldPinPatch(plan.stressTool.settings, withLadderYield(eff, { now: NOW }), { strategyId: 'full-il-gilt' });
    expect(pin).toEqual({ ladderYieldFrom: 'assumption' });
    const saved = { ...plan, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, strategyId: 'full-il-gilt', ...pin } } };
    const after = fullCost(effectiveStressSettings(saved, { now: NOW }));
    expect(inCompare).toBeCloseTo(page, 6);
    expect(tried).toBeCloseTo(page, 6);
    expect(after).toBeCloseTo(page, 6);
  });
});

describe('a plan saved before with the full ladder: its own test unmoved; what-ifs at its one kept yield', () => {
  // Alex's full ladder (fixture 03) as a draft: no lock, no document
  const draft = raw('03-gilt-ladder-locked');
  draft.decisionTool.settings = { ...draft.decisionTool.settings, locked: false };
  delete draft.decisionTool.settings.lockedAt; delete draft.planDocument; draft.decisionTool.history = [];
  const plan = read(draft);
  const eff = effectiveStressSettings(plan, { now: NOW });
  const kept = withLadderYield(eff, { now: NOW });
  it('is marked with its saved way where it is read, and reads one kept yield for it', () => {
    expect(eff.ladderYieldKeep).toBe('full-il-gilt');
    expect(kept.ladderYieldFrom).toBe('cost');
    expect(kept.ladderRealYield).toBeGreaterThan(-0.05);
  });
  it('a what-if of Ladder & Ratchet is priced at that same yield, before and after the pin is written', () => {
    const before = planOf({ ...eff, strategyId: 'ladder-and-ratchet' });
    expect(before.ladderYield).toBe(kept.ladderRealYield);
    const pin = ladderYieldPinPatch(plan.stressTool.settings, kept, {});
    expect(pin).toEqual({ ladderRealYield: kept.ladderRealYield, ladderYieldFrom: 'cost' });
    const saved = { ...plan, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, ...pin } } };
    const eff2 = effectiveStressSettings(saved, { now: NOW });
    expect(eff2.ladderYieldKeep).toBeUndefined();
    expect(planOf({ ...eff2, strategyId: 'ladder-and-ratchet' }).ladderYield).toBe(kept.ladderRealYield);
    // and its own test reads the same before and after
    expect(fullCost(eff2)).toBeCloseTo(fullCost(eff), 6);
  });
});

describe('a plan made in 7.15.0 or later with a ladder way', () => {
  it('reads the assumption: it never had a ladder cost to keep', () => {
    const draft = raw('03-gilt-ladder-locked');
    draft.decisionTool.settings = { ...draft.decisionTool.settings, locked: false };
    delete draft.decisionTool.settings.lockedAt; delete draft.planDocument; draft.decisionTool.history = [];
    draft.createdAt = KEPT_YIELD_MADE_BEFORE + 'T10:00:00.000Z';
    const eff = effectiveStressSettings(read(draft), { now: NOW });
    expect(eff.ladderRealYield).toBeUndefined();
    expect(eff.ladderYieldKeep).toBeUndefined();
    expect(planOf(eff).ladderYield).toBe(LADDER_YIELD_ASSUMPTION.real);
  });
});
