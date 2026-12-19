/**
 * (7.45.0) The year figures a plan keeps at its lock (the plan of record, History's "plan" column) read the years before a pension
 * opens as the one count pays them, through the year table's own reader (src/reading/yearTable.js closedPaidOf), never the
 * record's own older reading of them (its own growth on the money outside the pension, its own charges). A plan already locked
 * keeps the rows it was locked with.
 *
 * Alex (tests/helpers/alexFromStop.js) stopped work at 52 and draws on Pots & Valves; his pension opens in September 2031, his
 * £42,000 ISA pays the years before it as far as it goes. The count holds the ISA at its value in today's money and spends £6,811
 * (December to March 2026/27), £20,434 (2027/28) and £14,755 (2028/29, all that is left) of it. The record counts prices at 4% a
 * year (PLAN_OF_RECORD_CPI): 2027/28 is £20,434 × 1.04 = £21,251, with £36,596 left at its start ((£42,000 − £6,811) × 1.04);
 * 2028/29 is £14,755 × 1.04² = £15,959. Before, the record grew the ISA its own way and said £21,151, £36,244 and £15,546.
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { alexStopDraft, ALEX_STOP_OPEN, ALEX_STOP_TODAY } from './helpers/alexFromStop.js';
import { asRead, lockOn, JO_FILE, JO_OPEN } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { yearTablesOf, closedPaidOf } from '../src/reading/yearTable.js';
import { PLAN_OF_RECORD_CPI, planOfRecordFor, seedDecisionFromStress } from '../src/services/PlanCommit.js';
import { recordClosedPaid, recordPartYear } from '../src/services/PlanLock.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';

const now = ALEX_STOP_OPEN;
const plan = asRead(alexStopDraft(), now);
const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: (s) => enginePlanOf({ settings: s, now: now.toISOString() }) });
const p = enginePlanOf({ settings: T.settings, now: now.toISOString() });
const table = yearTablesOf({ settings: T.settings, strategyId: 'pots-and-valves', p, now, prices: PLAN_OF_RECORD_CPI }).schedule;
const rows = lockOn(plan, now, ALEX_STOP_TODAY).decisionTool.planOfRecord.drawdown;
const pick = (r) => ({ pension: r.sippDraw ?? r.pension, isa: r.isaDraw ?? r.isa, isaLeft: r.isaBalance ?? r.isaLeft, tax: r.tax, spendable: r.spendable });

describe('Alex, locked with years before his pension opens: the kept rows are the count’s', () => {
  it('the years before the pension opens (2026/27 to 2030/31) equal the year table’s, at the record’s prices', () => {
    for (let y = 0; y <= 4; y++) expect(pick(rows[y]), 'year ' + y).toEqual(pick(table[y]));
  });
  it('the figures, worked by hand: 2027/28 £21,251 from the ISA with £36,596 at its start; 2028/29 £15,959, all that is left', () => {
    expect(pick(rows[1])).toEqual({ pension: 0, isa: 21251, isaLeft: 36596, tax: 0, spendable: 21251 });
    expect(pick(rows[2])).toEqual({ pension: 0, isa: 15959, isaLeft: 15959, tax: 0, spendable: 15959 });
    expect(pick(rows[3])).toEqual({ pension: 0, isa: 0, isaLeft: 0, tax: 0, spendable: 0 });
    expect(Math.round(20434 * 1.04)).toBe(21251);
    expect(Math.round((42000 - 6811.33) * 1.04)).toBe(36596);
    expect(Math.round(14754.67 * 1.04 * 1.04)).toBe(15959);
  });
  it('a lock made by a first record (PlanLock.buildPlanOfRecord) reads the same count: one reader', () => {
    const ss = effectiveStressSettings(plan, { now });
    expect(recordClosedPaid(ss, now)).toEqual(closedPaidOf(enginePlanOf({ settings: ss, now: now.toISOString() })));
    const por = planOfRecordFor(seedDecisionFromStress(ss, plan.decisionTool.settings), now, { stress: ss, ...recordPartYear(ss, now), closedPaid: recordClosedPaid(ss, now) });
    for (let y = 0; y <= 4; y++) expect(pick(por.drawdown[y]), 'year ' + y).toEqual(pick(rows[y]));
  });
  it('without the count to hand, the record reads those years as before', () => {
    const ss = effectiveStressSettings(plan, { now });
    const por = planOfRecordFor(seedDecisionFromStress(ss, plan.decisionTool.settings), now, { stress: ss, ...recordPartYear(ss, now) });
    expect(pick(por.drawdown[1])).toEqual({ pension: 0, isa: 21151, isaLeft: 36244, tax: 0, spendable: 21151 });
  });
});

describe('a plan already locked keeps the rows it was locked with', () => {
  it('Jo’s stored plan of record is read as stored: nothing is rewritten', () => {
    const raw = JSON.parse(readFileSync(JO_FILE, 'utf8'));
    const before = JSON.stringify(raw.decisionTool.planOfRecord);
    const read = upgradeScenario(raw, { now: JO_OPEN }).scenario;
    effectiveStressSettings(read, { now: JO_OPEN });
    expect(JSON.stringify(read.decisionTool.planOfRecord)).toBe(before);
  });
});

describe('the old projection nobody read is gone', () => {
  it('src/app.js no longer runs the year-by-year schedule on its own, and the page no longer imports it', () => {
    expect(readFileSync('src/app.js', 'utf8')).not.toMatch(/getDrawdownProjection\s*\(/);
    expect(readFileSync('index.html', 'utf8')).not.toContain('getDrawdownProjection');
  });
});
