/**
 * The shape lock (7.25.0): what a plan looks like as STORED — every path and the type at it, never a value — for plans made
 * and changed through the app's own writers, compared with the shape committed for this SCHEMA_VERSION
 * (tests/fixtures/stored/shape-v<N>.json). And the stored fixtures (tests/fixtures/stored/v0 … v<N>): made-up plans as each
 * schema version stored them, of each kind, each brought up the chain.
 *
 * When the shape test fails, something now stores a path or a type that plans of this version do not have. If that is
 * meant: add a step to src/storage/migrations.js (with `ask` and `says`), its entry in src/storage/stated.js INVENTORY when
 * it replaces a reading, fixtures for the new version under tests/fixtures/stored, raise SCHEMA_VERSION, then write the new
 * shape file with  UPDATE_SHAPE=1 npx vitest run tests/storedShape.test.js  and commit it (RELEASING.md "Saved-plan schema
 * version"). If it is not meant, the writer that added it is the fault.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { SCHEMA_VERSION } from '../src/storage/schema.js';
import { migrateScenario } from '../src/storage/migrations.js';
import { normalizeScenario, upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { getDefaultScenario } from '../src/services/PlanFromSeed.js';
import { lockPatch } from '../src/answers/plan/lock.js';
import { runForDocument } from '../src/answers/plan/lastsRun.js';
import { linkPatch } from '../src/answers/plan/household.js';
import { holdPatch } from '../src/answers/plan/hold.js';
import { applyPatch } from '../src/answers/plan/about.js';
import { successorOf, closeWrite } from '../src/services/PlanClose.js';
import { upToDateWhole } from '../src/storage/upToDate.js';
import { takingPatchOf, takingRemovePatch } from '../src/services/TakingNow.js';
import { statedHeldPatch } from '../src/services/HeldToday.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';

const STORED = join(process.cwd(), 'tests', 'fixtures', 'stored');
const SHAPE_FILE = join(STORED, 'shape-v' + SCHEMA_VERSION + '.json');
const DAY = new Date(2026, 11, 15, 12);
const TODAY = '2026-12-15';
const read = (v, kind) => JSON.parse(readFileSync(join(STORED, 'v' + v, kind + '.json'), 'utf8'));
const kindsAt = (v) => readdirSync(join(STORED, 'v' + v)).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();
const bytes = (v) => (v === undefined ? 'undefined' : JSON.stringify(v));
/** As written: the document a store would hold (no id inside it, as both views write). */
const asStored = (plan) => { const { id, ...rest } = JSON.parse(JSON.stringify(plan)); return rest; };

/** Every path of a stored document and the types found there; a key that names a thing (an id, a tax year, a date) is '*'. */
function shapeOf(doc, out = new Map(), path = '') {
  const add = (p, t) => { if (!out.has(p)) out.set(p, new Set()); out.get(p).add(t); };
  const t = doc === null ? 'null' : Array.isArray(doc) ? 'array' : typeof doc;
  add(path || '.', t);
  if (t === 'array') for (const x of doc) shapeOf(x, out, path + '[]');
  else if (t === 'object') for (const [k, v] of Object.entries(doc)) shapeOf(v, out, (path ? path + '.' : '') + (/^\d|[^A-Za-z0-9_]/.test(k) ? '*' : k));
  return out;
}
const plainShape = (m) => Object.fromEntries([...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([p, s]) => [p, [...s].sort()]));

/** The canonical made-up plans, made and changed by the app's own writers (both views'), as each would be stored. */
function canonicalPlans() {
  const out = {};
  const up = (raw) => upgradeScenario(raw, { now: DAY }).scenario;
  // made: a new plan (the full view's createScenario and the simple view's create both bring it up the chain first)
  const fresh = up({ id: 'ShapeNewAlex01', ...getDefaultScenario('Alex — a new plan', '', ['stress', 'decision'], DAY) });
  out.created = fresh;
  // every stored kind brought up to date by the page's own write
  for (const kind of kindsAt(0).concat(['closed', 'successor'])) { const v = kind === 'closed' || kind === 'successor' ? 3 : 0; const raw = read(v, kind); out['upToDate.' + kind] = { id: raw.id, ...upToDateWhole(raw, { now: DAY }).whole }; }
  // the lock (both views' lock: answers/plan/lock.js lockPatch, after the plan's own run)
  const draft = out['upToDate.open-pots-and-valves'];
  const lock = lockPatch(draft, { now: DAY, run: runForDocument(draft, { today: TODAY }) });
  expect(lock.ok, 'the lock of the open plan').toBe(true);
  out.locked = applyPatch(draft, lock.patch);
  // what you hold: a line added (the record and its statement by class)
  const held = holdPatch(fresh, { kind: 'add', line: { wrapper: 'SIPP', name: 'A global shares fund', value: 25000 } }, { today: TODAY });
  expect(held.ok, 'a line added').toBe(true);
  out.holding = applyPatch(fresh, held.patch);
  // the household link
  out.linked = applyPatch(fresh, linkPatch(fresh, out['upToDate.linked-b'].id).patch);
  // close and carry on: the closed plan's write and the plan made to carry on
  const running = out['upToDate.locked-with-months'];
  out.closedNow = applyPatch(running, closeWrite(running, { month: '2026-11', nextPlanId: 'ShapeNextJo0002', now: DAY }));
  out.carriedOn = up({ ...successorOf(running, { month: '2026-11', name: 'Jo — carried on', now: DAY }), id: 'ShapeNextJo0002' });
  // what you take from your pension (7.30.0), kept beside a locked plan and then stopped (services/TakingNow.js, the patches
  // ScenarioRepository.saveActiveTakingNow / removeActiveTakingNow write): an optional key, absent = nothing said, so no step
  const kept = takingPatchOf({ monthly: '1,800', rises: 'none', untilTaxYear: 2028 }, { today: TODAY, now: DAY, thisTaxYear: 2026, lastTaxYear: 2050 });
  expect(kept.ok, 'what you take, kept').toBe(true);
  out.takingKept = applyPatch(running, kept.patch);
  out.takingStopped = applyPatch(out.takingKept, takingRemovePatch());
  // (7.32.0) what you hold today, said on a locked plan (HeldToday.statedHeldPatch, the patch ScenarioRepository.saveActiveHeldStated
  // writes): the statement's optional `lastRecord`; and a plan in its drawing years locked again from the day, its document's
  // optional `priced` (src/reading/lockFromToday.js), with what its records show was taken. Optional keys, absent = nothing said
  const said = statedHeldPatch(running, { shares: '200000', bonds: '150000', cash: '30000', isa: '20000' }, { now: DAY, settings: effectiveStressSettings(running, { now: DAY }) });
  expect(said.ok, 'what you hold, said on a locked plan').toBe(true);
  out.heldSaid = applyPatch(running, said.patch);
  // (a plan unlocked keeps its records; its unlock's own archive paths are not this release's, so the lock is taken off by hand)
  const ds = { ...running.decisionTool.settings, locked: false };
  delete ds.lockedAt; delete ds.lockedBy;
  const open = { ...running, decisionTool: { ...running.decisionTool, settings: ds } };
  const relock = lockPatch(open, { now: DAY, run: runForDocument(open, { today: TODAY }) });
  expect(relock.ok, 'locked again from the day').toBe(true);
  out.lockedFromTheDay = applyPatch(open, relock.patch);
  return out;
}

describe('the shape lock: what a plan looks like as stored at this version', () => {
  it('every path and type the app\'s writers store is in the committed shape file, and nothing the file holds has gone', () => {
    const all = new Map();
    for (const plan of Object.values(canonicalPlans())) shapeOf(asStored(plan), all);
    for (const kind of kindsAt(SCHEMA_VERSION)) shapeOf(asStored(read(SCHEMA_VERSION, kind)), all);
    const shape = { schemaVersion: SCHEMA_VERSION, paths: plainShape(all) };
    if (process.env.UPDATE_SHAPE === '1') writeFileSync(SHAPE_FILE, JSON.stringify(shape, null, 1) + '\n');
    expect(existsSync(SHAPE_FILE), 'no shape file for version ' + SCHEMA_VERSION + ': write it with UPDATE_SHAPE=1 npx vitest run tests/storedShape.test.js').toBe(true);
    const want = JSON.parse(readFileSync(SHAPE_FILE, 'utf8'));
    expect(want.schemaVersion).toBe(SCHEMA_VERSION);
    const added = Object.keys(shape.paths).filter((p) => !(p in want.paths) || bytes(shape.paths[p]) !== bytes(want.paths[p]));
    const gone = Object.keys(want.paths).filter((p) => !(p in shape.paths));
    const say = 'The stored shape of a plan changed (see the header of tests/storedShape.test.js for what to do). New or changed: ' + added.slice(0, 20).join(', ') + ' — gone: ' + gone.slice(0, 20).join(', ');
    expect({ added, gone }, say).toEqual({ added: [], gone: [] });
  }, 120_000);
});

describe('the stored fixtures: every kind as each version stored it, brought up the chain', () => {
  for (let v = 0; v <= SCHEMA_VERSION; v++) {
    for (const kind of kindsAt(v)) {
      it('v' + v + ' ' + kind + ': upgrades without error to this version; locked settings and every record byte for byte; idempotent; the same plan as the newest fixture of its kind', () => {
        const raw = read(v, kind);
        expect(raw.schemaVersion ?? 0).toBe(v);
        const u = upgradeScenario(raw, { now: DAY });
        expect(u.error).toBeNull();
        const p = u.scenario;
        expect(p.schemaVersion).toBe(SCHEMA_VERSION);
        const locked = !!(raw.decisionTool && raw.decisionTool.settings && raw.decisionTool.settings.locked);
        if (locked && v >= 3) expect(bytes(p.stressTool && p.stressTool.settings)).toBe(bytes(raw.stressTool && raw.stressTool.settings));
        if (locked) expect(bytes(p.decisionTool.settings)).toBe(bytes(normalizeScenario(raw).scenario.decisionTool.settings));
        for (const k of ['history', 'planOfRecord', 'planOfRecordArchive', 'taxYears']) expect(bytes(p.decisionTool && p.decisionTool[k]), k).toBe(bytes(normalizeScenario(raw).scenario.decisionTool && normalizeScenario(raw).scenario.decisionTool[k]));
        for (const k of ['planDocument', 'planDocumentArchive', 'planAmendments', 'phases', 'tasks']) expect(bytes(p[k]), k).toBe(bytes(normalizeScenario(raw).scenario[k]));
        expect(migrateScenario(p, { now: new Date(2031, 5, 1) }).changed).toBe(false);
        expect(p).toEqual(read(SCHEMA_VERSION, kind));
      });
    }
  }
});
