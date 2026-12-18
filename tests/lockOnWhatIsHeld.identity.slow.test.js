/**
 * A lock records and tests what is held (tests/lockOnWhatIsHeld.test.js): nothing else moves.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households, and the made-up people whose
 * records say what they hold by kind: Lee, Jo, Kim) is locked on one day, each on its own, as the Stress settings' button
 * locks it (answers/plan/lock.js lockPatch on lastsRun.js runForDocument); a plan already locked is unlocked first, as a
 * person would. tests/fixtures/lockOnWhatIsHeld-main.json holds what main wrote for each (2f7f7408, 7.34.0): a digest of the
 * document and of the whole lock write, or the refusal, with whether the plan was tested on what is held that day (written
 * by this file with UPDATE_LOCK_HELD=1 on that tree).
 *
 *   - a plan the test today does not test on what is held (not drawing, still saving, no dated reading by kind, a way not
 *     tested as held): the document and the whole write byte for byte as main's, a refusal the same refusal;
 *   - a plan tested on what is held: its document carries `heldAtLock`; with that block taken out, the document and the whole
 *     write are main's. A plan main refused because its ladder cost more than the pension at the day's figures is now locked
 *     (NOW_LOCKED names each, and why).
 * The app's own version stamps are read as one, so a release alone moves no digest. Every person and figure is made up.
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
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { VERSION } from '../src/constants.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';

const LOCK = new Date(2026, 11, 14, 12, 0, 0);
const UNLOCK = new Date(2026, 11, 14, 9, 0, 0);
const TODAY = '2026-12-14';
const FIXTURE = 'tests/fixtures/lockOnWhatIsHeld-main.json';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw, now) => upgradeScenario(upToDateSeed(raw, now), { now }).scenario;
// the stamps a document carries are read as one: a release (or an engine stamp) alone moves no digest
const stamped = (x) => JSON.stringify(x === undefined ? null : x).split('"appVersion":"' + VERSION + '"').join('"appVersion":"*"')
  .split('"engineVersion":"' + ENGINE_VERSION + '"').join('"engineVersion":"*"');
const sha = (x) => createHash('sha256').update(stamped(x)).digest('hex').slice(0, 16);
/** The document with the new block taken out (none on main). */
const withoutHeld = (doc) => { if (!doc || typeof doc !== 'object') return doc; const { heldAtLock, ...rest } = doc; return rest; };

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x) || /^lock-kim-.*\.json$/.test(x) || /^facts-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  const one = 'tests/fixtures/one-answer';
  // Alex (Pots & Valves, Buckets in order) came in beside this test, not from main: not in the fixture main wrote; a lock on
  // what Alex holds is tested in tests/sleeveInPension.test.js (unlocked and locked again the same day)
  for (const f of readdirSync(one)) if (!f.startsWith('alex-')) out.push({ name: 'one-answer ' + f, raw: read(join(one, f)) });
  return out;
}

/**
 * The plans main refused for a ladder that cost more than the pension at the day's figures, now locked because what is held
 * is counted, and why.
 */
export const NOW_LOCKED = Object.freeze({
  'corpus lock-kim-december-short.json': 'she said she holds £500,000 in gilts, more than her plan’s ladder for the years left is worth at the day’s prices; main refused because the ladder, costed at the plan’s own yield, came to more than her pension'
});

/**
 * Plans a later change of the same release moved, and why: their lock is still held to "not on what is held, no block, a
 * document written", and their figures to that change's own identity test (tests/knownList.identity.test.js).
 */
const RISE = 'still saving, stopping part-way through a year, with a yearly rise in what goes in of its own: the rise now steps on the plan’s own years (answers/shared/saving.js riseYearOf), so the pot its lock tests moves';
/**
 * (7.36.0, one clock) The plan whose plan of record (the lock's write, outside the document) moves: with no State Pension date
 * saved, the record counts it from the day the plan's test counts it from (as tests/planFromToday.identity.test.js names it).
 * Its document is the same, byte for byte.
 */
const ONE_CLOCK_RECORD = Object.freeze({ 'corpus 08-dotted-keys.json': 'the plan of record counts its State Pension (no date saved) from the day the plan\'s test counts it from' });
/**
 * (7.44.0) The lock tests from the first year's age worked out from the plan's age, never a stale stored copy: Kim is 64 on
 * 1 April 2026 with a State Pension date of 20 November 2028 (a birthday in November), so she reaches 65 in 2026/27, the plan's
 * first tax year, while the stored copy says 64. The document and what the lock writes carry the run on 65 (every age on by one);
 * whether the lock tests what is held is as on main (tests/helpers/runAgeMoves.js).
 */
const RUN_AGE_LOCK = Object.freeze({ 'corpus lock-kim-december.json': 'the lock’s run counts from 65, the age worked out from hers (the stored copy said 64)' });
export const MOVED_SINCE = Object.freeze({
  'corpus 05-saver-committed.json': RISE,
  'stored saver-from-answer.json': RISE
});

/** The plan unlocked as a person would (when locked), then locked on LOCK: tested on what is held, and the digests. */
function lockedOnce(raw) {
  try {
    let plan = asRead(raw, UNLOCK);
    if (plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked) {
      const U = at(UNLOCK, () => unlockPatch(plan, { now: UNLOCK }));
      if (!U.ok) return { skipped: 'unlock ' + JSON.stringify(U.errors) };
      plan = asRead(applyPatch(plan, U.patch), UNLOCK);
    }
    plan = asRead(plan, LOCK);
    const held = at(LOCK, () => { try { const T = testTodayOf(plan, contextFor(plan, { now: LOCK })); return !!(T && T.drawing && T.held); } catch { return false; } });
    return at(LOCK, () => {
      const run = runForDocument(plan, { today: TODAY });
      const P = lockPatch(plan, { now: LOCK, run, entries: [] });
      if (!P.ok) return { held, refused: P.errors && P.errors.plan, fit: sha(P.fit || null) };
      const doc = P.patch.planDocument;
      // (the steps' prices year, PlanTiming.stepsPricesYearToWrite) a lock after the plan's first tax year writes that tax year
      // beside the flags, a path main did not have: read apart (tests/relockSteps.test.js), the rest of the write as main's
      const { 'decisionTool.settings.stepsPricesYear': pricesYear, ...rest } = P.patch;
      if (pricesYear !== undefined && pricesYear !== 2026) throw new Error('the steps’ prices year written is ' + pricesYear);
      return { held, block: !!(doc && doc.heldAtLock), doc: sha(withoutHeld(doc)), write: sha({ ...rest, planDocument: withoutHeld(doc) }) };
    });
  } catch (e) { return { threw: String(e && e.message) }; }
}

const CASES = corpus();

if (process.env.UPDATE_LOCK_HELD === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan, locked on the day', () => {
      const out = {};
      for (const c of CASES) { const x = lockedOnce(c.raw); delete x.block; out[c.name] = x; }
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 900_000);
  });
} else {
  const MAIN = existsSync(FIXTURE) ? read(FIXTURE) : {};
  describe('a lock writes what main wrote, but for what is held', () => {
    it('every plan here was locked on main too', () => { expect(Object.keys(MAIN).sort()).toEqual(CASES.map((c) => c.name).sort()); });
    it('the corpus holds plans tested on what is held, and plans that are not', () => {
      const vals = Object.values(MAIN);
      expect(vals.filter((v) => v.held === true).length).toBeGreaterThanOrEqual(4);
      expect(vals.filter((v) => v.held === false && v.doc).length).toBeGreaterThanOrEqual(10);
    });
    for (const c of CASES) {
      const why = NOW_LOCKED[c.name];
      it(c.name + (why ? ' (now locked: ' + why + ')' : '') + (MOVED_SINCE[c.name] ? ' (moved since: ' + MOVED_SINCE[c.name] + ')' : '') + (ONE_CLOCK_RECORD[c.name] ? ' (moves: ' + ONE_CLOCK_RECORD[c.name] + ')' : ''), () => {
        const was = MAIN[c.name];
        const now = lockedOnce(c.raw);
        expect(now.held, 'tested on what is held, as on main').toBe(was.held);
        if (MOVED_SINCE[c.name]) { expect(was.held).toBe(false); expect(now.block || false, 'no block').toBe(false); expect(!!now.doc, 'a document is written, as on main').toBe(!!was.doc); expect(now.refused || null).toBe(was.refused || null); return; }
        if (!was.held && ONE_CLOCK_RECORD[c.name]) { const { block, write, ...same } = now; const { write: w0, ...same0 } = was; expect(block || false, 'no block').toBe(false); expect(same).toEqual(same0); expect(write).not.toBe(w0); return; }
        if (!was.held) { const { block, ...same } = now; expect(block || false, 'no block').toBe(false); expect(same).toEqual(was); return; }
        if (why) { expect(was.refused).toBe('unaffordable'); expect(now.block).toBe(true); expect(now.doc).toBeTruthy(); return; }
        expect(now.block, 'the document carries what was held').toBe(!!was.doc);
        const { block, ...rest } = now;
        if (RUN_AGE_LOCK[c.name]) { const { doc, write, ...same } = rest; const { doc: d0, write: w0, ...same0 } = was; expect(same).toEqual(same0); expect([doc !== d0, write !== w0], RUN_AGE_LOCK[c.name]).toEqual([true, true]); return; }
        expect(rest).toEqual(was);
      }, 120_000);
    }
  });
}
