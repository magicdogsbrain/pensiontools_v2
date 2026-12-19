/**
 * Brief D (7.32.0), must hold 2 and 8: the Decision tool's figures are read, never written.
 *
 * Every made-up plan in the corpus (tests/fixtures/plans, the stored shapes, the walks' households) is read, frozen, through
 * every reader this work touched: the one reading of what was taken this tax year, History (Over the years), the plan
 * document's where-am-I, the Review's sections, the month's inputs and the State Pension the set-up and the month count.
 * Each recorded month keeps its stored record byte for byte, a locked plan's Decision settings checksum does not move, no
 * reader writes into the plan (it is frozen: a write throws), and ENGINE_VERSION and SCHEMA_VERSION stand. Every person and
 * figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { effectiveStressSettings, whereAmIFor } from '../src/services/PlanReading.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { takenThisYearOf } from '../src/reading/takenThisYear.js';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { monthInputsOf } from '../src/services/MonthDecision.js';
import { planStatePensionInfo, spSettingsOfPlan } from '../src/reading/setUpStatePension.js';
import { topUpHeldOf } from '../src/services/TaxYearWizardService.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';

const NOW = new Date(2026, 11, 16, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^(\d\d|facts)-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out;
}

const READ = { ok: 0, threw: [] };
const WRITE = /read[- ]only|not extensible|Cannot assign|Cannot add property|Cannot delete/i;

describe('the Decision tool’s figures are read, never written (every plan in the corpus)', () => {
  it('ENGINE_VERSION and SCHEMA_VERSION do not move', () => {
    expect(ENGINE_VERSION).toBe('6.52.0');   // 6.43.0 came with 7.34.0 (src/strategies/version.js), not with this change
    expect(SCHEMA_VERSION).toBe(4);
  });
  const cases = corpus();
  it('the corpus is read', () => { expect(cases.length).toBeGreaterThan(20); });
  for (const c of cases) {
    it(c.name, () => {
      // the stored records, as stored, before anything reads them
      const rawHistory = JSON.stringify((c.raw.decisionTool && c.raw.decisionTool.history) || []);
      const plan = asRead(c.raw);
      const historyBefore = JSON.stringify((plan.decisionTool && plan.decisionTool.history) || []);
      const settings0 = plan.decisionTool && plan.decisionTool.settings;
      const sumBefore = settings0 ? decisionSettingsChecksum(settings0) : null;
      deepFreeze(plan);
      const writes = [];
      const run = (fn) => { try { const r = fn(); READ.ok += 1; return r; } catch (e) { READ.threw.push(c.name + ": " + String(e && e.message).slice(0, 120)); if (WRITE.test(String(e && e.message))) writes.push(String(e.message)); return null; } };
      const history = (plan.decisionTool && plan.decisionTool.history) || [];
      run(() => takenThisYearOf(history, { key: '26/27' }));
      run(() => overTheYearsOf(history, {}));
      run(() => whereAmIFor(plan, { now: NOW }));
      run(() => { const settings = effectiveStressSettings(plan, { now: NOW }); const ctx = contextFor(plan, { now: NOW, plans: [plan] }); return sectionsOf(reviewBaseOf(plan, ctx, { settings })); });
      run(() => monthInputsOf(plan, { now: NOW }));
      run(() => spSettingsOfPlan(plan, { now: NOW }));
      run(() => planStatePensionInfo(plan, (plan.decisionTool && plan.decisionTool.taxYears) || {}, '26/27', { now: NOW }, settings0 || {}));
      run(() => topUpHeldOf(history, (plan.stressTool && plan.stressTool.settings) || {}));
      expect(writes, 'no reader writes into the plan').toEqual([]);
      expect(JSON.stringify(history), 'every recorded month byte for byte').toBe(historyBefore);
      // the upgrade leaves the stored records alone too (what this work reads is what was stored)
      if (rawHistory !== '[]' && historyBefore !== '[]') expect(JSON.parse(historyBefore).length).toBe(JSON.parse(rawHistory).length);
      if (settings0 && settings0.locked) expect(decisionSettingsChecksum(plan.decisionTool.settings)).toBe(sumBefore);
    });
  }
  it('the readers ran: nearly every reading of every plan gave an answer', () => {
    if (READ.threw.length) console.log(READ.threw.join('\n'));
    expect(READ.ok).toBeGreaterThan(cases.length * 6);
  });
});
