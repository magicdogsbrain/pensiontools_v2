/**
 * What a stored plan says in its own fields (7.25.0; src/storage/stated.js, storage/migrations.js toV4).
 *
 *   - the inventory: every entry says what it is, where it is stored after the upgrade, what the reader gave and since when;
 *   - step 4 over the plan corpus: both settings maps, the plan document, its archives, the history, the plan of record,
 *     the agreements, the phases and the tasks byte for byte; every recorded month still ties to its plan (its checksum is
 *     the plan's, as before); the chain idempotent; a step that throws leaves the plan as stored;
 *   - the readers take what the plan says: the test-only counter of fallbacks stays at nought for every plan once brought up
 *     to date, across the reading, the test's config, the mix today, the Decision copy, the simple view's every page and the
 *     full view's review base — and counts for the same plans before (so the counter is seen to work);
 *   - nothing a person sees moves: the settings as read, the engine's config, the one test's result and every page's reading
 *     are the same before and after the upgrade, on the same day.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { SCHEMA_VERSION } from '../src/storage/schema.js';
import { MIGRATIONS, migrateScenario, needsAsk, askingStepAbove } from '../src/storage/migrations.js';
import { normalizeScenario, upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { INVENTORY, STATED_FROM, statedOf, heldNowOf, fallbackCounts, fallbackTotal, resetFallbacks, statedLines, dayWords, readStatedOf, ABSENT_KEYS } from '../src/storage/stated.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { settingsHashOf } from '../src/answers/plan/stressPanel.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { withLadderYield } from '../src/reading/ladderYield.js';
import { mixTodayOf } from '../src/services/MovingByClass.js';
import { decisionSettingsAsRead } from '../src/services/DraftDecision.js';
import { splitFingerprint } from '../src/services/HouseholdDraw.js';
import { withoutPotsAsOf } from '../src/services/PlanFromToday.js';
import { oneTestRun } from '../src/answers/plan/lastsRun.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { contextFor } from '../src/reading/context.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { initialState } from '../src/v7/state/initial.js';
import { reduce } from '../src/v7/state/reduce.js';
import { A } from '../src/v7/state/actions.js';
import { parse } from '../src/v7/router/routes.js';
import { viewFor } from '../src/v7/effects/planSource.js';

const DIR = join(process.cwd(), 'tests', 'fixtures', 'plans');
const FILES = readdirSync(DIR).filter((f) => /^\d\d-.*\.json$/.test(f)).sort();
const TODAY = '2026-12-15';
const NOW = new Date(2026, 11, 15, 12);
const raw = (f) => ({ id: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join(DIR, f), 'utf8')) });
const at = (f, target) => migrateScenario(normalizeScenario(raw(f)).scenario, { now: NOW, ...(target ? { target } : {}) }).scenario;
const bytes = (v) => (v === undefined ? 'undefined' : JSON.stringify(v));
const noMark = (s) => withoutPotsAsOf(s);
/** The reading before the upgrade (steps 1 to 3: every reader infers, as it did) and after it (step 4: every reader is told). */
const pair = (f) => ({ before: at(f, 3), after: at(f) });

describe('the inventory (src/storage/stated.js)', () => {
  it('every entry has an id, a kind and a date, and says what was done with it: written by a step, ours to maintain, or left with a reason', () => {
    const ids = new Set();
    for (const e of INVENTORY) {
      expect(typeof e.id === 'string' && e.id, JSON.stringify(e)).toBeTruthy();
      expect(ids.has(e.id), 'unique id ' + e.id).toBe(false); ids.add(e.id);
      expect(['absent', 'dayMade', 'list', 'prices', 'everyLoad', 'renamed'], e.id).toContain(e.kind);
      expect(typeof e.since, e.id).toBe('string');
      const ways = [Number.isInteger(e.step), e.ours === true, typeof e.left === 'string' && e.left.length > 20].filter(Boolean).length;
      expect(ways, e.id + ': exactly one of step / ours / left').toBe(1);
      if (Number.isInteger(e.step)) { expect(e.step).toBeGreaterThanOrEqual(1); expect(e.step).toBeLessThanOrEqual(SCHEMA_VERSION); expect(typeof e.stored, e.id).toBe('string'); expect(typeof e.today, e.id).toBe('string'); }
      if (e.ours) expect(typeof e.reason, e.id).toBe('string');
    }
  });
  it('the entries the test\'s own inputs depend on are written by step 4: absent keys, the day made, the saved list, the ladder\'s kept yield', () => {
    const byId = Object.fromEntries(INVENTORY.map((e) => [e.id, e]));
    for (const id of ['charges', 'isaGrowth', 'isaReturn', 'accessMethod', 'engineDefaults', 'settingsDefaults', 'ladderKeep', 'ladderYield', 'heldList', 'timingPin']) expect(byId[id] && byId[id].step, id).toBe(4);
    expect(STATED_FROM).toBe(4);
  });
  it('steps carry `ask` and `says`; step 4 asks, the earlier ones do not', () => {
    for (const m of MIGRATIONS) { expect(typeof m.ask, 'step ' + m.to).toBe('boolean'); expect(typeof m.says === 'string' && m.says.length > 20, 'step ' + m.to).toBe(true); }
    expect(MIGRATIONS.filter((m) => m.ask).map((m) => m.to)).toEqual([4]);
    for (const m of MIGRATIONS) for (const w of [/migration/i, /schema/i, /version \d/i, /\btab\b/i, /run-up/i, /bridge/i, /you should/i]) expect(w.test(m.says), 'step ' + m.to + ' says ' + w).toBe(false);
    expect(askingStepAbove(3).to).toBe(4);
    expect(askingStepAbove(0).to).toBe(4);
    expect(askingStepAbove(4)).toBeNull();
    expect(needsAsk({ schemaVersion: 2 })).toBe(true);
    expect(needsAsk({})).toBe(true);
    expect(needsAsk({ schemaVersion: SCHEMA_VERSION })).toBe(false);
    expect(needsAsk({ schemaVersion: SCHEMA_VERSION + 1 })).toBe(false);   // newer than this code: the newer-plan guard's, not this page's
  });
});

describe('step 4 over the plan corpus', () => {
  for (const f of FILES) {
    it(f + ': both settings maps and every record byte for byte; the plan states its entries beside them; every recorded month still ties', () => {
      const { before, after } = pair(f);
      expect(after.schemaVersion).toBe(SCHEMA_VERSION);
      expect(bytes(after.stressTool && after.stressTool.settings)).toBe(bytes(before.stressTool && before.stressTool.settings));
      expect(bytes(after.decisionTool && after.decisionTool.settings)).toBe(bytes(before.decisionTool && before.decisionTool.settings));
      for (const k of ['planDocument', 'planDocumentArchive', 'planAmendments', 'phases', 'tasks', 'holdings', 'strategy', 'strategyLog', 'factLog', 'household', 'budgetTool', 'accumulationTool', 'transition', 'journey']) expect(bytes(after[k]), k).toBe(bytes(before[k]));
      for (const k of ['history', 'taxYears', 'planOfRecord', 'planOfRecordArchive']) expect(bytes(after.decisionTool && after.decisionTool[k]), k).toBe(bytes(before.decisionTool && before.decisionTool[k]));
      // the checksum every recorded month and the plan of record are stamped with: unchanged, so each still ties as it did
      const sum = decisionSettingsChecksum(after.decisionTool.settings);
      expect(sum).toBe(decisionSettingsChecksum(before.decisionTool.settings));
      for (const h of after.decisionTool.history || []) if (h && h.settingsChecksum !== undefined) expect([h.settingsChecksum === sum, h.settingsChecksum === decisionSettingsChecksum(before.decisionTool.settings)]).toEqual([h.settingsChecksum === sum, h.settingsChecksum === sum]);
      // the agreements' fingerprint over the stored Stress settings, and "Keep things as they are" over the settings as read
      expect(settingsHashOf(after)).toBe(settingsHashOf(before));
      const ea = effectiveStressSettings(after, { now: NOW }), eb = effectiveStressSettings(before, { now: NOW });
      expect(splitFingerprint(ea, ea)).toBe(splitFingerprint(eb, eb));
      // the only roots added are the step's own
      expect(Object.keys(after).filter((k) => !(k in before)).filter((k) => k !== 'schemaVersion').every((k) => ['stated', 'heldNow'].includes(k))).toBe(true);
      expect(after.stated.at).toBe(NOW.toISOString());
    });
  }
  it('idempotent at every version: the chain run again on its own output, or on that output with its mark taken off, changes nothing', () => {
    for (const f of FILES) for (const target of [1, 2, 3, 4]) {
      const once = at(f, target);
      const again = migrateScenario(once, { now: new Date(2031, 0, 1), target });
      expect(again.changed, f + '@' + target).toBe(false);
      const { schemaVersion, ...unmarked } = JSON.parse(JSON.stringify(once));
      const re = migrateScenario({ ...unmarked, schemaVersion: target - 1 }, { now: NOW, target });
      expect(re.error, f + '@' + target).toBeNull();
      if (target === 4) expect(re.scenario, f).toEqual(once);   // (the mark itself is put back last: same fields, same values)
    }
  });
  it('a step that throws leaves the plan exactly as stored, and the read path asks for no write', () => {
    const input = normalizeScenario(raw('04-buckets-running.json')).scenario;
    const text = bytes(input);
    const bad = [...MIGRATIONS.slice(0, 3), { to: 4, name: 'bad', ask: true, says: 'x'.repeat(30), up: (s) => { s.stated = { at: 'x' }; throw new Error('boom'); } }];
    const m = migrateScenario(input, { now: NOW, migrations: bad });
    expect(m.error.message).toBe('boom');
    expect(m.scenario).toBe(input);
    expect(bytes(input)).toBe(text);
  });
  it('the runner refuses a step 4 that would add, change or remove any key of a locked plan\'s settings, or add a root it does not name', () => {
    const input = normalizeScenario(raw('04-buckets-running.json')).scenario;
    const v3 = at('04-buckets-running.json', 3);
    expect(v3.decisionTool.settings.locked).toBe(true);
    const step = (up, roots = ['stated', 'heldNow']) => [...MIGRATIONS.slice(0, 3), { to: 4, name: 'test', ask: true, says: 'x'.repeat(30), roots, up }];
    expect(migrateScenario(input, { now: NOW, migrations: step((s) => { s.stressTool.settings.chargesPct = 0; }) }).error.message).toMatch(/Stress settings of a locked plan/);
    expect(migrateScenario(input, { now: NOW, migrations: step((s) => { s.decisionTool.settings.somethingNew = 1; }) }).error.message).toMatch(/Decision settings of a locked plan/);
    expect(migrateScenario(input, { now: NOW, migrations: step((s) => { s.elsewhere = 1; }) }).error.message).toMatch(/added root key\(s\) its entry does not name: elsewhere/);
    expect(migrateScenario(input, { now: NOW, migrations: step((s) => { s.stated = {}; }) }).error).toBeNull();
  });
  it('what is written, plan by plan: a locked plan states its charge, its ISA, its way of taking the tax-free part and the defaults it was tested with; a ladder kept before 7.15.0 states its yield; a saved list states what is held', () => {
    const s = (f) => statedOf(at(f), 'stress');
    expect(s('04-buckets-running.json')).toMatchObject({ chargesPct: 0, isaGrowth: 'fixed' });
    expect(s('05-saver-committed.json')).toMatchObject({ chargesPct: 0, isaGrowth: 'fixed' });
    expect(s('06-pre-6.4-no-timing.json')).toMatchObject({ chargesPct: 0, isaGrowth: 'fixed', accessMethod: 'drawdown', spendingMigratedFrom: 'declining' });
    const ladder = s('03-gilt-ladder-locked.json');
    expect(ladder.ladderYieldKeep).toBe('full-il-gilt');
    expect(typeof ladder.ladderRealYield).toBe('number');
    expect(heldNowOf(at('03-gilt-ladder-locked.json'))).toMatchObject({ from: 'saved-list', isa: expect.anything(), ladderYears: null });
    // an unlocked plan states no default and no absent key: it is a draft, and follows the app
    for (const f of ['02-pnv-draft.json', '09-couple-a.json', '10-couple-b.json']) for (const k of [...ABSENT_KEYS, 'protectionMult', 'equityMin']) expect(k in s(f), f + ' ' + k).toBe(false);
  });
  it('what a locked plan states holds under the lock it was brought up to date with: unlocked, it is a draft and follows the app; locked again, the new lock\'s own settings are read', () => {
    const p = at('04-buckets-running.json');
    expect(p.stated.lockedAt).toBe(String(p.decisionTool.settings.lockedAt));
    expect(readStatedOf(p, p.stressTool.settings)).toMatchObject({ chargesPct: 0, isaGrowth: 'fixed' });
    const unlocked = JSON.parse(JSON.stringify(p)); unlocked.decisionTool.settings.locked = false;
    expect(readStatedOf(unlocked, unlocked.stressTool.settings)).toBeNull();
    const relocked = JSON.parse(JSON.stringify(p)); relocked.decisionTool.settings.lockedAt = '2027-05-01T10:00:00.000Z';
    expect(readStatedOf(relocked, relocked.stressTool.settings)).toBeNull();
    expect(effectiveStressSettings(relocked, { now: NOW }).readStated).toBeUndefined();
  });
  it('the page\'s lines for a plan are in the person\'s terms: no "tab", "migration", "schema" or "version"', () => {
    for (const f of FILES) for (const line of statedLines(at(f))) for (const w of [/\btab\b/i, /migration/i, /schema/i, /version/i, /run-up/i, /bridge/i, /you should/i, /undefined|NaN|null/]) expect(w.test(line), f + ': ' + line).toBe(false);
    expect(statedLines(at('04-buckets-running.json'))).toContain('Fund and platform charges: none, as this plan has been tested since it was locked');
    // a day is written as a person reads it, never as stored
    for (const f of FILES) for (const line of statedLines(at(f))) expect(/\d{4}-\d{2}-\d{2}/.test(line), f + ': ' + line).toBe(false);
    expect(dayWords('2025-03-04')).toBe('4 March 2025');
    expect(dayWords('soon')).toBe('');
  });
});

describe('the readers take what the plan says: the fallback counter', () => {
  beforeEach(() => resetFallbacks());
  /** Everything a plan is read by in this test file, once. */
  function readAll(plan) {
    const eff = effectiveStressSettings(plan, { now: NOW });
    const withY = withLadderYield(eff, { now: NOW });
    simulationConfigFromSettings({}, withY, NOW);
    mixTodayOf(plan, { settings: eff });
    decisionSettingsAsRead(plan, { now: NOW });
    readStatedOf(plan, plan.stressTool && plan.stressTool.settings);
    return withY;
  }
  it('a plan brought up to date is read without one fallback; the same plan before the upgrade takes them (the counter works)', () => {
    let before = 0;
    for (const f of FILES) {
      const { before: b, after: a } = pair(f);
      resetFallbacks(); readAll(a);
      expect(fallbackCounts(), f).toEqual({});
      resetFallbacks(); readAll(b); before += fallbackTotal();
    }
    expect(before).toBeGreaterThan(5);
  });
  it('the simple view\'s every page and the full view\'s review base, read for every plan brought up to date: no fallback', () => {
    for (const f of FILES) {
      const plan = at(f);
      resetFallbacks();
      for (const step of [null, 'review', 'saving', 'move', 'household', 'month', 'lasts', 'pots', 'about', 'income', 'spend', 'checkin', 'hold', 'budget', 'way']) viewOf([plan], plan.id, step);
      const ctx = contextFor(plan, { now: NOW, plans: [plan] });
      reviewBaseOf(plan, ctx, { settings: effectiveStressSettings(plan, { now: NOW }) });
      whereAmIFor(plan, { now: NOW });
      expect(fallbackCounts(), f).toEqual({});
    }
  });
});

/** The simple view's reading of a plan page, as the plan source makes it. */
function viewOf(plans, id, step) {
  let s = initialState({ today: TODAY, build: 'test' });
  s = reduce(s, { type: A.ROUTE_SET, route: parse('#/plan/' + id + (step ? '/' + step : '')) });
  s = reduce(s, { type: A.SESSION_SET, session: { kind: 'in', email: 'someone@example.com' } });
  s = reduce(s, { type: A.PLANS_SET, list: plans.map((plan) => ({ plan, newer: false, failed: false })), source: 'account', readAt: '10:00' });
  return viewFor(s);
}
/**
 * A reading as text, with the plans' own objects (which carry `stated` after the upgrade) left out — and the hash of the whole
 * stored plan the saving verdict's run is filed under in the page's memory (saverInputs.saverRunKey: any write to the plan
 * moves it, by design, and it is never stored), which is the one thing that names the plan's bytes rather than a figure.
 */
const text = (v) => JSON.stringify(v, (k, x) => (k === 'plan' || k === 'stated' || k === 'heldNow' || k === 'readStated' || k === 'schemaVersion' ? undefined
  : k === 'key' && typeof x === 'string' && x.startsWith('saver:') ? x.replace(/:[0-9a-z]+$/, '') : x));

describe('nothing a person sees moves (the same day, before and after the upgrade)', () => {
  for (const f of FILES) {
    it(f + ': the settings as read, the engine\'s config and the one test\'s result', () => {
      const { before, after } = pair(f);
      const a = withLadderYield(effectiveStressSettings(before, { now: NOW }), { now: NOW });
      const b = withLadderYield(effectiveStressSettings(after, { now: NOW }), { now: NOW });
      expect(bytes(noMark(b))).toBe(bytes(noMark(a)));
      expect(bytes(simulationConfigFromSettings({}, b, NOW))).toBe(bytes(simulationConfigFromSettings({}, a, NOW)));
      expect(bytes(mixTodayOf(after, { settings: b }))).toBe(bytes(mixTodayOf(before, { settings: a })));
      expect(bytes(decisionSettingsAsRead(after, { now: NOW }))).toBe(bytes(decisionSettingsAsRead(before, { now: NOW })));
      const ra = oneTestRun(a, NOW).r, rb = oneTestRun(b, NOW).r;
      expect(text(rb)).toBe(text(ra));
    });
    it(f + ': every page of the simple view, the review base and the plan document\'s reading, text for text', () => {
      const { before, after } = pair(f);
      for (const step of [null, 'review', 'saving', 'move', 'household', 'month', 'lasts', 'pots', 'about', 'income', 'spend', 'checkin', 'hold', 'budget', 'way']) {
        expect(text(viewOf([after], after.id, step)), f + ' ' + step).toBe(text(viewOf([before], before.id, step)));
      }
      const ctxA = contextFor(before, { now: NOW, plans: [before] }), ctxB = contextFor(after, { now: NOW, plans: [after] });
      expect(text(reviewBaseOf(after, ctxB, { settings: effectiveStressSettings(after, { now: NOW }) }))).toBe(text(reviewBaseOf(before, ctxA, { settings: effectiveStressSettings(before, { now: NOW }) })));
      expect(text(whereAmIFor(after, { now: NOW }))).toBe(text(whereAmIFor(before, { now: NOW })));
    });
  }
  // the made-up households and savers the walks of 7.21.0 to 7.24.0 read (tests/fixtures/stored/walk: plans as stored at
  // version 3, linked in pairs): each plan's settings, config and one test; every page; each pair's Household page
  const WALK = join(process.cwd(), 'tests', 'fixtures', 'stored', 'walk');
  for (const file of readdirSync(WALK).filter((f) => f.endsWith('.json')).sort()) {
    const groups = JSON.parse(readFileSync(join(WALK, file), 'utf8'));
    for (const [name, plans] of Object.entries(groups)) {
      it('walk ' + file + ' ' + name + ': settings, config, the one test and every page; the household page of each, text for text', () => {
        const up = (p, target) => migrateScenario(normalizeScenario(p).scenario, { now: NOW, ...(target ? { target } : {}) }).scenario;
        const before = plans.map((p) => up(p, 3)), after = plans.map((p) => up(p));
        before.forEach((b, i) => {
          const a = after[i];
          expect(a.schemaVersion, a.id).toBe(SCHEMA_VERSION);
          const x = withLadderYield(effectiveStressSettings(b, { now: NOW }), { now: NOW });
          const y = withLadderYield(effectiveStressSettings(a, { now: NOW }), { now: NOW });
          expect(bytes(noMark(y)), a.id).toBe(bytes(noMark(x)));
          expect(bytes(simulationConfigFromSettings({}, y, NOW)), a.id).toBe(bytes(simulationConfigFromSettings({}, x, NOW)));
          expect(bytes(decisionSettingsAsRead(a, { now: NOW })), a.id).toBe(bytes(decisionSettingsAsRead(b, { now: NOW })));
          expect(text(oneTestRun(y, NOW).r), a.id).toBe(text(oneTestRun(x, NOW).r));
          for (const step of [null, 'review', 'saving', 'move', 'household', 'month', 'lasts', 'pots', 'about', 'income', 'spend', 'checkin', 'hold', 'budget', 'way']) {
            expect(text(viewOf(after, a.id, step)), a.id + ' ' + step).toBe(text(viewOf(before, b.id, step)));
          }
          expect(text(whereAmIFor(a, { now: NOW })), a.id).toBe(text(whereAmIFor(b, { now: NOW })));
          if (a.decisionTool && a.decisionTool.settings) expect(decisionSettingsChecksum(a.decisionTool.settings), a.id).toBe(decisionSettingsChecksum(b.decisionTool.settings));
        });
      });
    }
  }
  it('two linked plans: the household page reads the same figures for each, before and after', () => {
    const A1 = pair('09-couple-a.json'), B1 = pair('10-couple-b.json');
    for (const id of [A1.before.id, B1.before.id]) expect(text(viewOf([A1.after, B1.after], id, 'household'))).toBe(text(viewOf([A1.before, B1.before], id, 'household')));
  });
});
