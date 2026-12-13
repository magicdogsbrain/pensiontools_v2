/**
 * 7.19.0 — what a logged change of the way of drawing or the mix does to a locked plan's months (services/WayChange.js,
 * MonthDecision.decideMonth). Rules that must always hold: no record changes, no figure and no label; no recorded month reads
 * as "recorded under previous settings" because of it; the lock's date does not move; a plan that changed nothing gets the
 * very month it got before; and from the change on the month's own sum follows the new way. Made-up plans only (corpus 13:
 * Pat, a locked full ladder drawing since 2024; 04: a locked buckets plan).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { wayChangePatch, mixOfChoice, monthDecisionSettings, latestChangeOf } from '../src/services/WayChange.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { applyPatch } from '../src/answers/plan/about.js';

const NOW = new Date(2026, 9, 15, 12);
const load = (name, extra = {}) => { const p = upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')), { now: NOW }).scenario; p.decisionTool.settings = { ...p.decisionTool.settings, ...extra }; return p; };
const POTS = { equity: 66000, bond: 301000, cash: 57500 };
const month = (plan, ym = '2026-10') => { const I = monthInputsOf(plan, { now: NOW }); return recordOf(decideMonth(I, ym, POTS), I.settings); };
/** "Recorded under previous settings", as History and the unlock read it (PlanLock.planDependents; index.html _histStale). */
const stale = (plan) => { const ds = plan.decisionTool.settings; const cur = decisionSettingsChecksum(ds); return (plan.decisionTool.history || []).filter((h) => (+ds.unlockCount || 0) > 0 && h.settingsChecksum !== undefined && h.settingsChecksum !== cur).map((h) => h.date); };

describe('a logged change on a locked plan with recorded months', () => {
  // as if unlocked once before and locked again: the case where a moved checksum would relabel every month
  const pat = load('13-stopped-drawing-since', { unlockCount: 1 });
  const change = wayChangePatch(pat, { to: { strategyId: 'pots-and-valves' }, at: '2026-10-15T12:00:00.000Z' });
  const after = applyPatch(pat, change.patch);

  it('leaves every record byte for byte as it was, the tax years, the Decision settings and the lock\'s date', () => {
    expect(JSON.stringify(after.decisionTool.history)).toBe(JSON.stringify(pat.decisionTool.history));
    expect(JSON.stringify(after.decisionTool.taxYears)).toBe(JSON.stringify(pat.decisionTool.taxYears));
    expect(JSON.stringify(after.decisionTool.settings)).toBe(JSON.stringify(pat.decisionTool.settings));
    expect(after.decisionTool.settings.lockedAt).toBe(pat.decisionTool.settings.lockedAt);
  });

  it('relabels no recorded month, and a month recorded after it is stamped as one of the plan\'s own', () => {
    expect(stale(after)).toEqual(stale(pat));
    const r = month(after, '2026-10');
    expect(r.settingsChecksum).toBe(decisionSettingsChecksum(pat.decisionTool.settings));
  });

  it('from the change on, the month follows the new way', () => {
    const was = month(pat);
    const now = month(after);
    expect(was.strategyId).toBe('full-il-gilt');
    expect(was.contract).toBe(true);
    expect(now.strategyId).toBe('pots-and-valves');
    expect(now.contract).toBeFalsy();
  });

  it('a plan that changed nothing gets the month it got before (the same object for its Decision settings)', () => {
    const plain = load('13-stopped-drawing-since');
    expect(monthDecisionSettings(plain.decisionTool.settings, plain)).toBe(plain.decisionTool.settings);
  });

  it('changed and changed back: the month is the one it was', () => {
    const back = applyPatch(after, wayChangePatch(after, { back: latestChangeOf(after).was, at: '2026-10-16T12:00:00.000Z' }).patch);
    expect(month(back)).toEqual(month(pat));
  });
});

describe('a change of the mix on a locked buckets plan', () => {
  const b = load('04-buckets-running');
  const w = wayChangePatch(b, { mix: mixOfChoice(b.stressTool.settings, { level: 'cautious' }), at: '2026-10-15T12:00:00.000Z' });
  const after = applyPatch(b, w.patch);

  it('the month reads the new split on the pension its Decision copy holds; the copy itself is not written', () => {
    const ds = b.decisionTool.settings;
    const used = monthDecisionSettings(ds, after);
    expect(used).not.toBe(ds);
    const tot = (s) => s.equityMin + s.bondMin + s.cashTarget + (s.diversifierStart || 0);
    expect(tot(used)).toBe(Math.round(tot(ds)));
    expect(used.equityMin / tot(used)).toBeCloseTo(0.30, 2);
    expect(JSON.stringify(after.decisionTool.settings)).toBe(JSON.stringify(ds));
  });

  it('the month\'s floors follow it', () => {
    const before = month(b), now = month(after);
    expect(now.adjEquity).not.toBe(before.adjEquity);
    expect(now.settingsChecksum).toBe(before.settingsChecksum);
  });
});
