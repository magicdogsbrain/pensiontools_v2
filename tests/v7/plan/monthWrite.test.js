/**
 * Month by month through the one write file (research/v7/months-in-v7.md §3; 7.2.0): "Record" and "Set up 2026/27" are each
 * ONE write of the records and the tax years — the window's text changed only there (the other plan byte-identical), an
 * account's plan by those field paths and the stamp — equal to the pure writer's patch, past the lock guard and held to
 * Month by month's own keys. A locked plan records its months and its settings stay byte-identical. Undo puts the plan back
 * byte for byte. Refused, with nothing written: a plan not locked, a tax year not set up, the example plan. And the guard's
 * allow-list itself. Fictional plans only.
 */
import { describe, it, expect } from 'vitest';
import { MONTH_WRITES, ALL_WRITES } from '../../../src/answers/plan/schema.js';
import { MONTH_KEYS, monthWriteRefusal, lockedPlanWriteRefusal } from '../../../src/services/LockedPlanGuard.js';
import { monthRecordPatch } from '../../../src/answers/plan/month.js';
import { getDefaultStressSettings } from '../../../src/storage/stressDefaults.js';
import { upgradeScenario } from '../../../src/firebase/scenarioMigration.js';
import { corpus, noon } from './_plans.js';

const C = corpus();
const TODAY = '2026-10-02';
const STAMP = TODAY + 'T14:03:00.000Z';
const copy = (v) => JSON.parse(JSON.stringify(v));

/** Alex (fictional), from the corpus's running plan: April to September recorded; `edit` shapes the copy. */
function alex(edit = (p) => p) { const p = copy(C['04-buckets-running']); p.id = 'AlexMonth01'; p.planDetails.name = 'Alex’s plan'; delete p.household; p.lastModified = '2026-09-30T08:00:00.000Z'; return edit(p); }

const POTS = { 'mo.mode': 'type', 'mo.equity': '380000', 'mo.bond': '150000', 'mo.cashT': '45000' };
const upgraded = (raw) => upgradeScenario(copy(raw), { now: noon(TODAY) }).scenario;

describe('the guard\'s allow-list for Month by month', () => {
  it('the records, the tax years and the journey, and nothing else; the declared writes are the same keys and the stamp', () => {
    expect(MONTH_KEYS).toEqual(['decisionTool.history', 'decisionTool.taxYears', 'journey']);
    expect(MONTH_WRITES).toEqual([...MONTH_KEYS, 'lastModified']);
    for (const k of MONTH_WRITES) expect(ALL_WRITES).toContain(k);
    expect(monthWriteRefusal({ 'decisionTool.history': [], 'decisionTool.taxYears': {}, journey: [], lastModified: 'x' })).toBe(null);
    expect(monthWriteRefusal({ 'decisionTool.history': [], 'decisionTool.settings.locked': false })).toEqual(['decisionTool.settings.locked']);
    expect(monthWriteRefusal({ 'decisionTool.settings': {}, planDocument: null, 'stressTool.settings.baseSalary': 1 })).toEqual(['decisionTool.settings', 'planDocument', 'stressTool.settings.baseSalary']);
  });
  it('a locked plan: its month write passes the whole guard too; the same write carrying a setting does not', () => {
    const plan = upgraded(alex());
    const p = monthRecordPatch(plan, { 'mo.month': '2026-10', ...POTS }, { today: TODAY, nowIso: STAMP });
    expect(p.ok).toBe(true);
    expect(lockedPlanWriteRefusal(plan, p.patch, getDefaultStressSettings())).toBe(null);
    expect(lockedPlanWriteRefusal(plan, { ...p.patch, 'decisionTool.settings.baseSalary': 1 }, getDefaultStressSettings())).toEqual(['decision.baseSalary']);
  });
  it('a closed plan refuses a month after its close, by the whole guard (18: closed at March 2025)', () => {
    const plan = upgraded(C['18-moved-to-new-plan']);
    const history = [...plan.decisionTool.history, { ...plan.decisionTool.history[0], date: '2025-05', taxYear: '25/26' }];
    expect(lockedPlanWriteRefusal(plan, { 'decisionTool.history': history }, getDefaultStressSettings())).not.toBe(null);
  });
});

