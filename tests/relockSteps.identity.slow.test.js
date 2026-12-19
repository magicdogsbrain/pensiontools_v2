/**
 * A plan's steps are in the prices of one tax year (PlanTiming.stepsPricesYearOf): what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat with and
 * without the list, Kim (tests/helpers/kimHeld.js) as she is and with what she takes kept, Jo (tests/helpers/joTake.js) with and
 * without what she takes kept, and Sam (tests/helpers/samRelock.js): locked once and never again, locked again in the tax year
 * the plan began, and locked again four tax years in (on the gilt ladder and on Pots & Valves), each read on its day through
 * every page the test today reaches (tests/helpers/pageReadings.js).
 * tests/fixtures/relockSteps-before.json holds what the code before this change gave for each (4f4e166a, 7.39.0), as a digest of
 * each reading (written by this file with UPDATE_RELOCK_STEPS_BEFORE=1 on that tree). Only what is named moves (MOVES). Every
 * person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { withRunAgeMoves } from './helpers/runAgeMoves.js';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { readingsOf as readingsNow } from './helpers/pageReadings.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { joTakePlan, JO_TAKE_NOW } from './helpers/joTake.js';
import { samPlan } from './helpers/samRelock.js';
import { PAT_SHORT_GILT_MOVES, KIM_SHORT_GILT_MOVES, withShortGilt } from './helpers/shortGiltMoves.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version, which its Review says ("Plan locked … (engine …)"): the
// digests were written under 6.47.0, so that stamp is read as it was then (a release's bump is not a change to a reading)
const readingsOf = async (plan, now) => JSON.parse(JSON.stringify(await readingsNow(plan, now)).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.47.0)'));

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const KIM_TAKE = Object.freeze({ monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' });
const day = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0);
const SAME_YEAR = new Date(2026, 8, 20, 12, 0, 0);   // locked again on 20 September 2026, in 2026/27, the tax year the plan began

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, plan: asRead(read(join(plans, f))), now: NOW });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, plan: asRead({ id: f.replace(/\.json$/, ''), ...read(join(v4, f)) }), now: NOW });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, plan: asRead(p), now: NOW }); });
  }
  out.push({ name: 'alex pots-and-valves', plan: alexPlan('pots-and-valves'), now: NOW });
  out.push({ name: 'alex buckets-in-order', plan: alexPlan('buckets-in-order'), now: NOW });
  out.push({ name: 'pat without the list', plan: patWithoutList(), now: PAT_OPEN });
  out.push({ name: 'pat with the list', plan: patPlan(), now: PAT_OPEN });
  out.push({ name: 'kim', plan: kimPlan(), now: KIM_OPEN });
  out.push({ name: 'kim, what she takes kept', plan: { ...kimPlan(), takingNow: { ...KIM_TAKE } }, now: KIM_OPEN });
  out.push({ name: 'jo, nothing kept', plan: joTakePlan({ kept: false }), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept', plan: joTakePlan(), now: JO_TAKE_NOW });
  // Sam: locked once (rule 4: never moves), locked again in the tax year the plan began (rule 4: never moves), locked again
  // four tax years in (the plans this change is for)
  for (const d of [day(2028, 4, 25), day(2031, 4, 25)]) out.push({ name: 'sam locked once, ' + d.toISOString().slice(0, 10), plan: samPlan(d, { relock: null }), now: d });
  for (const d of [day(2027, 4, 25), day(2029, 4, 25)]) out.push({ name: 'sam locked again in its first tax year, ' + d.toISOString().slice(0, 10), plan: samPlan(d, { relock: SAME_YEAR }), now: d });
  for (const d of [day(2030, 3, 20), day(2030, 4, 25), day(2031, 4, 25)]) out.push({ name: 'sam locked again four years in, ' + d.toISOString().slice(0, 10), plan: samPlan(d), now: d });
  for (const d of [day(2030, 4, 25)]) out.push({ name: 'sam pots-and-valves locked again four years in, ' + d.toISOString().slice(0, 10), plan: samPlan(d, { way: 'pots-and-valves' }), now: d });
  return out;
}

const FIXTURE = 'tests/fixtures/relockSteps-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The readings that move, by plan, each with why. */
// an unlocked plan whose first tax year is behind it (2025/26, read in 2026/27): its steps are in this tax year's prices, as the
// test today counts them from today; the Review named them "at April 2025 prices" and said this year's sums a year of prices
// higher (the 4% assumed for 2025/26) than the test counted. Its count, its chance and every other page do not move.
const UNLOCKED_LATER = 'the plan’s figures are said at April 2026 prices, and this year’s sums in its "What you can take out" rows are no longer raised by the 4% assumed for 2025/26, which the test today never counted';
// Sam, locked again in 2029/30: the step was typed in 2029/30's prices; the Review raised it again from 2026/27 (× 1.10313)
const RELOCKED = 'this tax year’s sums are the step raised from 2029/30, the tax year it was locked again in, not from the plan’s first (2026/27): £28,620 for 2030/31, £29,765 for 2031/32 (they were £31,572 and £32,834), the year as set up with them';
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  'corpus 18-moved-to-new-plan-next.json': { review: UNLOCKED_LATER },
  'stored successor.json': { review: UNLOCKED_LATER },
  'sam locked again four years in, 2030-03-20': { review: 'the plan now says £27,000 for 2029/30, the step as typed (it said £29,785, the step raised again from 2026/27)' },
  'sam locked again four years in, 2030-04-25': { review: RELOCKED },
  'sam locked again four years in, 2031-04-25': { review: RELOCKED },
  'sam pots-and-valves locked again four years in, 2030-04-25': { review: RELOCKED },
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'pat with the list': PAT_SHORT_GILT_MOVES,
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'kim': KIM_SHORT_GILT_MOVES,
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'kim, what she takes kept': KIM_SHORT_GILT_MOVES
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked once, 2028-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked once, 2031-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again in its first tax year, 2027-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again in its first tax year, 2029-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again four years in, 2030-03-20": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again four years in, 2030-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again four years in, 2031-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam pots-and-valves locked again four years in, 2030-04-25": ["review", "stress", "opening", "lead", "fromHere"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['kim', 'kim, what she takes kept']);

if (process.env.UPDATE_RELOCK_STEPS_BEFORE === '1' || process.env.RELOCK_STEPS_RAW) {
  // the digests of this tree; with RELOCK_STEPS_RAW (a file outside the repository), the readings themselves, to read what moved
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_RELOCK_STEPS_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.RELOCK_STEPS_RAW) writeFileSync(process.env.RELOCK_STEPS_RAW, JSON.stringify(raw, null, 1) + '\n');
    }, 3_600_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  describe('the corpus', () => {
    it('every plan here was read before this change too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  });
  describe('every reading is as before, bar the ones named', () => {
    for (const c of CASES) {
      it(c.name, async () => {
        const now = digestsOf(await readingsOf(c.plan, c.now));
        const b = BEFORE[c.name];
        const moved = Object.keys(now).filter((k) => now[k] !== b[k]).sort();
        expect(moved, c.name).toEqual(Object.keys((MOVES[c.name] || {})).sort());
      }, 300_000);
    }
  });
}
