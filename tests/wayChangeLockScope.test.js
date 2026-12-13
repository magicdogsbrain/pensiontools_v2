/**
 * 7.19.0 — a logged change of the way of drawing or the mix counts only while the lock it was made under holds
 * (services/WayChange.js countsUnderLock). After an unlock, on a plan that is not locked, and on a draft copy, no earlier entry
 * may steer the month, the "locked with" sentence, the latest-change row or "Change it back"; a copy made with its records
 * keeps the log and its months follow the change. Made-up plans only (corpus 04: a locked buckets plan).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { wayChangePatch, mixOfChoice, monthDecisionSettings, latestChangeOf, changesOf, countsUnderLock, logOf, LOG_ROOT } from '../src/services/WayChange.js';
import { unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { copyOf } from '../src/services/PlanCopy.js';
import { changeCompareOf } from '../src/ui/periodRuns.js';
import { wayChangesListHtml } from '../src/ui/wayChangeView.js';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { overTheYearsHtml } from '../src/ui/overTheYearsView.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf } from '../src/reading/gather.js';
import { STRATEGY_NAMES } from '../src/strategies/stressTest.js';

const NOW = new Date(2026, 9, 20, 12);
const load = (name) => upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')), { now: NOW }).scenario;
const POTS = { equity: 380000, bond: 150000, cash: 60000 };
const month = (plan, ym = '2026-10') => { const I = monthInputsOf(plan, { now: NOW }); return recordOf(decideMonth(I, ym, POTS), I.settings); };
const withoutLog = (plan) => { const p = JSON.parse(JSON.stringify(plan)); delete p[LOG_ROOT]; return p; };
const tested = (chance) => ({ was: { chance: 90, one: false }, now: { chance, one: false }, from: 'your record for September 2026' });
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const tot = (s) => s.equityMin + s.bondMin + s.cashTarget + (s.diversifierStart || 0);

// locked on buckets (A); a logged change to pots and valves (B); unlocked; switched to floor to age (C), no entry; locked again
const base = load('04-buckets-running');
const toB = wayChangePatch(base, { to: { strategyId: 'pots-and-valves' }, at: '2026-10-01T12:00:00.000Z', tested: tested(88) });
const onB = applyPatch(base, toB.patch);
const unlocked = applyPatch(onB, unlockPatch(onB, { now: new Date('2026-10-05T12:00:00.000Z') }).patch);
const cStress = wayChangePatch(base, { to: { strategyId: 'floor-to-age' }, at: '2026-10-06T12:00:00.000Z' }).stressAfter;
const relocked = (() => {
  const p = JSON.parse(JSON.stringify(unlocked));
  p.stressTool.settings = { ...cStress };
  p.decisionTool.settings = { ...p.decisionTool.settings, strategyId: cStress.strategyId, strategyParams: JSON.parse(JSON.stringify(cStress.strategyParams || {})),
    locked: true, lockedAt: '2026-10-08T12:00:00.000Z', lockedBy: 'locked in PensionTools' };
  return p;
})();

describe('unlocked and locked again: the entry made under the earlier lock says nothing of this one', () => {
  it('the setup is as described: the log keeps the old entry, the plan draws by C', () => {
    expect(logOf(relocked)).toHaveLength(1);
    expect(relocked.decisionTool.settings.unlockedAt).toBe('2026-10-05T12:00:00.000Z');
    expect(relocked.decisionTool.settings.strategyId).toBe('floor-to-age');
    expect(countsUnderLock(relocked, logOf(relocked)[0])).toBe(false);
  });

  it('the month is worked out on the plan\'s own Decision settings (the same object as with no log), and is the month it would be with no log', () => {
    const ds = relocked.decisionTool.settings;
    expect(monthDecisionSettings(ds, relocked)).toBe(ds);
    expect(month(relocked)).toEqual(month(withoutLog(relocked)));
    expect(month(relocked).strategyId).toBe('floor-to-age');
  });

  it('no reader speaks from the old entry: no latest change, no change row, no "Change it back", no "locked with"', () => {
    expect(latestChangeOf(relocked)).toBeNull();
    expect(changeCompareOf(relocked)).toBeNull();
    expect(wayChangesListHtml(relocked, { names: STRATEGY_NAMES, lockedOn: relocked.decisionTool.settings.lockedAt })).toBe('');
    const ctx = contextFor(relocked, { now: NOW, plans: [relocked] });
    const rb = reviewBaseOf(relocked, ctx, { settings: lastsInputOf(relocked, ctx).settings });
    expect((rb.changed.plan || []).filter((c) => c.id === 'strategy' || c.id === 'mix')).toEqual([]);
  });

  it('Over the years lists the old change as made before the plan was last unlocked, never as since the plan was locked', () => {
    const c = changesOf(relocked);
    expect(c.map((x) => x.current)).toEqual([false]);
    const html = textOf(overTheYearsHtml(overTheYearsOf(relocked.decisionTool.history, { log: c }), { names: STRATEGY_NAMES }));
    expect(html).toContain('A change made before the plan was last unlocked:');
    expect(html).not.toMatch(/since the plan was locked/);
  });

  describe('then a logged change after the second lock', () => {
    const w = wayChangePatch(relocked, { mix: mixOfChoice(relocked.stressTool.settings, { level: 'cautious' }), at: '2026-10-12T12:00:00.000Z', tested: tested(93) });
    const after = applyPatch(relocked, w.patch);

    it('the month reads from the way and the mix at that lock: the way stays C, the mix is the new one', () => {
      expect(w.ok).toBe(true);
      const ds = after.decisionTool.settings;
      const used = monthDecisionSettings(ds, after);
      expect(used).not.toBe(ds);
      expect(used.strategyId).toBe('floor-to-age');
      expect(used.strategyParams).toEqual(ds.strategyParams);
      expect(tot(used)).toBe(Math.round(tot(ds)));
      expect(used.equityMin / tot(used)).toBeCloseTo(0.30, 2);
      expect(month(after).strategyId).toBe('floor-to-age');
    });

    it('the readers speak from the new entry only', () => {
      expect(latestChangeOf(after).at).toBe('2026-10-12T12:00:00.000Z');
      expect(changeCompareOf(after)).toEqual({ chance: 93, on: '2026-10-12', one: false });
      expect(changesOf(after).map((x) => x.current)).toEqual([true, false]);
      const list = wayChangesListHtml(after, { names: STRATEGY_NAMES, lockedOn: after.decisionTool.settings.lockedAt });
      expect((list.match(/<li>/g) || []).length).toBe(1);
      expect(textOf(list)).toContain('Changes since the plan was locked (8 October 2026)');
      expect(textOf(list)).not.toContain(STRATEGY_NAMES['pots-and-valves']);
      const ctx = contextFor(after, { now: NOW, plans: [after] });
      const rb = reviewBaseOf(after, ctx, { settings: lastsInputOf(after, ctx).settings });
      expect((rb.changed.plan || []).filter((c) => c.id === 'strategy')).toEqual([]);
      expect((rb.changed.plan || []).filter((c) => c.id === 'mix').map((c) => c.on)).toEqual(['2026-10-12']);
    });
  });
});

describe('a plan that is not locked, carrying a log', () => {
  it('no entry counts: the month, the change row and "Change it back" ignore it', () => {
    const ds = unlocked.decisionTool.settings;
    expect(logOf(unlocked)).toHaveLength(1);
    expect(monthDecisionSettings(ds, unlocked)).toBe(ds);
    expect(latestChangeOf(unlocked)).toBeNull();
    expect(changeCompareOf(unlocked)).toBeNull();
    expect(wayChangesListHtml(unlocked, {})).toBe('');
  });
});

describe('copies', () => {
  it('a draft copy (no records) carries no log', () => {
    const bare = JSON.parse(JSON.stringify(onB)); bare.decisionTool.taxYears = {};   // nothing recorded: a draft
    const draft = copyOf(bare, 'Draft', { carryHistory: false, now: NOW });
    expect(draft.decisionTool.settings.locked).toBe(false);
    expect(LOG_ROOT in draft).toBe(false);
    expect(monthDecisionSettings(draft.decisionTool.settings, draft)).toBe(draft.decisionTool.settings);
  });

  it('a copy with records after a change keeps the log, and its month follows the change', () => {
    const kept = copyOf(onB, 'Kept', { carryHistory: true, now: NOW });
    expect(kept.decisionTool.settings.locked).toBe(true);
    expect(logOf(kept)).toEqual(logOf(onB));
    expect(JSON.stringify(kept.decisionTool.history)).toBe(JSON.stringify(onB.decisionTool.history));
    const used = monthDecisionSettings(kept.decisionTool.settings, kept);
    expect(used.strategyId).toBe('pots-and-valves');
    expect(month(kept).strategyId).toBe('pots-and-valves');
    expect(month(kept)).toEqual(month(onB));
  });

  it('a copy with records of a plan unlocked since its change counts none of it', () => {
    const kept = copyOf(unlocked, 'Kept', { carryHistory: true, now: NOW });
    expect(kept.decisionTool.settings.locked).toBe(true);
    expect(monthDecisionSettings(kept.decisionTool.settings, kept)).toBe(kept.decisionTool.settings);
    expect(latestChangeOf(kept)).toBeNull();
  });
});
