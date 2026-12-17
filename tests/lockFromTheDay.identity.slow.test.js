/**
 * A lock priced from the day it is made (7.32.0): nothing moves for a plan whose first day is the lock's day or ahead.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) is locked on one day, each on its
 * own, as the Stress settings' button locks it (answers/plan/lock.js lockPatch on lastsRun.js runForDocument); a plan already
 * locked is unlocked first (unlockPatch), as a person would. tests/fixtures/lockFromTheDay-before.json holds what the base commit
 * (088ecf77, 7.31.0) wrote for each, as a digest of the document and of the whole lock write, with whether the plan was in its
 * drawing years that day (written by this file with UPDATE_LOCK_BEFORE=1 on that tree).
 *
 *   - a plan not in its drawing years on the lock's day (still saving, its first day ahead or today): the document and the whole
 *     write byte for byte as before;
 *   - a plan in its drawing years: priced from the day, so its document may move (tests/lockFromTheDay.test.js holds what it says).
 *   (F1d, item 5) a plan whose State Pension has no date saved and no age (or no first tax year) to count a day from: its
 *   document's floor of income that comes anyway now holds it, from the plan year its runs count it from (SP_FLOOR_MOVED);
 *   with that layer taken back out, the document and the whole write are as before.
 * Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share as it was counted when these were written (whole months; the one
// count, its weeks to 5 April over 52, moves every lock with a State Pension still to come: tests/oneClock.identity.test.js)
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { at } from './helpers/joOneAnswer.js';
import { runForDocument } from '../src/answers/plan/lastsRun.js';
import { lockPatch, unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { drawingToday } from '../src/reading/drawingToday.js';
import { contextFor } from '../src/reading/context.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { VERSION } from '../src/constants.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';

const LOCK = new Date(2026, 11, 14, 12, 0, 0);
const UNLOCK = new Date(2026, 11, 14, 9, 0, 0);
const TODAY = '2026-12-14';
const FIXTURE = 'tests/fixtures/lockFromTheDay-before.json';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw, now) => upgradeScenario(upToDateSeed(raw, now), { now }).scenario;
// the document carries the version it was written by: read as the base commit's, so that a release alone moves no digest
const BASE_VERSION = '7.31.0';
// the engine version a lock stamps is a stamp too (6.43.0 came with 7.34.0): read as the base's, like the app's
const BASE_ENGINE = '6.42.0';
const asBase = (x) => JSON.stringify(x === undefined ? null : x).split('"appVersion":"' + VERSION + '"').join('"appVersion":"' + BASE_VERSION + '"')
  .split('"engineVersion":"' + ENGINE_VERSION + '"').join('"engineVersion":"' + BASE_ENGINE + '"');
const sha = (x) => createHash('sha256').update(asBase(x)).digest('hex').slice(0, 16);

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out;
}

/**
 * (7.36.0, one clock) The plan whose plan of record (the lock's write, outside the document) moves: with no State Pension date
 * saved, the record counts it from the day the plan's test counts it from (as tests/planFromToday.identity.test.js names it).
 * Its document is the same, byte for byte.
 */
const ONE_CLOCK_RECORD = Object.freeze({ 'corpus 08-dotted-keys.json': 'the plan of record counts its State Pension (no date saved) from the day the plan\'s test counts it from' });

/** (F1d, item 5) The plans whose document's floor now holds their State Pension (no day to count it from), and why. */
const SP_FLOOR_MOVED = Object.freeze({
  'corpus 01-fresh-default.json': 'the assumed £12,000 from plan year 12 now in the document\'s floor',
  'corpus 06-pre-6.4-no-timing.json': 'its £11,973 from plan year 9 now in the document\'s floor',
  'corpus 08-dotted-keys.json': 'the assumed £12,000 from plan year 12 now in the document\'s floor',
  'stored locked-before-charges.json': 'its £11,973 from plan year 9 now in the document\'s floor'
});
/** The document with its State Pension layer taken back out: the floor as it was before F1d. */
function withoutSpLayer(doc) {
  const L = doc && doc.layers;
  if (!L || !L.sp) return doc;
  const sp = L.sp;
  const floorVals = L.floorVals.map((v, y) => { const age = L.ageNow + y; return age >= sp.fromAge ? Math.round(v - sp.annual * (age === sp.fromAge ? sp.firstYearRatio : 1)) : v; });
  return { ...doc, layers: { ...L, sp: null, floorVals } };
}

/** The plan unlocked as a person would (when locked), then locked on LOCK: the digests of the document and the whole write. */
function lockedOnce(raw, { spLayerOut = false } = {}) {
  try {
    let plan = asRead(raw, UNLOCK);
    if (plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked) {
      const U = at(UNLOCK, () => unlockPatch(plan, { now: UNLOCK }));
      if (!U.ok) return { skipped: 'unlock ' + JSON.stringify(U.errors) };
      plan = asRead(applyPatch(plan, U.patch), UNLOCK);
    }
    plan = asRead(plan, LOCK);
    const drawing = at(LOCK, () => drawingToday(plan, contextFor(plan, { now: LOCK }), effectiveStressSettings(plan, { now: LOCK })));
    return at(LOCK, () => {
      const run = runForDocument(plan, { today: TODAY });
      const P = lockPatch(plan, { now: LOCK, run, entries: [] });
      if (!P.ok) return { drawing, refused: P.errors && P.errors.plan, fit: sha(P.fit || null) };
      if (spLayerOut) {
        const d = P.patch.planDocument;
        if (!(d && d.layers && d.layers.sp && d.layers.sp.annual > 0)) return { drawing, noSpLayer: true };
        const doc = withoutSpLayer(d);
        return { drawing, doc: sha(doc), write: sha({ ...P.patch, planDocument: doc }) };
      }
      return { drawing, doc: sha(P.patch.planDocument), write: sha(P.patch) };
    });
  } catch (e) { return { threw: String(e && e.message) }; }
}

const CASES = corpus();

/**
 * (F1b, one figure for an income step: tests/oneFigureForTheStep.test.js) Two plans not yet drawing, on Pots & Valves, whose
 * tax-free cash is still to take, so a quarter of each payment is tax-free: the run the document keeps now holds the income
 * step as taken (the smaller withdrawal that gives the plan's income after tax, which Pots & Valves already drew), with the
 * figure as held beside it and the tax-free share. Their test's result is as it was; only the run's stored inputs move.
 */
const STEP_AS_TAKEN = 'the run the document keeps holds the income step as taken, the figure as held beside it';
export const MOVED = Object.freeze({ 'corpus 06-pre-6.4-no-timing.json': STEP_AS_TAKEN, 'stored locked-before-charges.json': STEP_AS_TAKEN });

if (process.env.UPDATE_LOCK_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan, locked on the day', () => {
      const out = {};
      for (const c of CASES) out[c.name] = lockedOnce(c.raw);
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 900_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  describe('a lock on a plan whose first day is not behind it writes what it wrote before', () => {
    it('every plan here was locked on the base commit too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
    it('the corpus holds plans on both sides of the line', () => {
      const vals = Object.values(BEFORE);
      expect(vals.filter((v) => v.drawing === false && (v.doc || v.refused)).length).toBeGreaterThanOrEqual(5);
      expect(vals.filter((v) => v.drawing === true).length).toBeGreaterThanOrEqual(3);
    });
    for (const c of CASES) {
      // (F2) a saver whose months to the stop are not whole years: the document it locks holds the pot at the stop counted to the month
      const py = partYearOf(asRead(c.raw, LOCK), LOCK);
      const why = [MOVED[c.name], SP_FLOOR_MOVED[c.name], ONE_CLOCK_RECORD[c.name]].filter(Boolean).join('; ');
      it(c.name + (why ? ' (moves: ' + why + ')' : py ? ' (the document moves: ' + PART_YEAR + ')' : ''), () => {
        const was = BEFORE[c.name];
        const now = lockedOnce(c.raw, { spLayerOut: !!SP_FLOOR_MOVED[c.name] });
        if (!was || was.drawing !== false) { expect(now.drawing, 'drawing as on the base commit').toBe(was ? was.drawing : undefined); return; }
        if (MOVED[c.name]) { expect(now.drawing).toBe(was.drawing); expect(now.doc).not.toBe(was.doc); expect(now.write).not.toBe(was.write); return; }
        if (py) { expect(now.drawing).toBe(was.drawing); onlyStopPotMoves(expect, now, was, ['doc', 'write', 'fit']); return; }
        if (ONE_CLOCK_RECORD[c.name]) { const { write, ...same } = now; const { write: w0, ...same0 } = was; expect(same).toEqual(same0); expect(write).not.toBe(w0); return; }
        expect(now).toEqual(was);
      }, 120_000);
    }
  });
}
