/**
 * One entry a month (the one-entry round): what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat
 * (tests/helpers/patHeld.js) with and without the list, and Kim (tests/helpers/kimHeld.js), read on one day through every
 * page the test today reaches (tests/helpers/pageReadings.js). tests/fixtures/oneEntry-before.json holds what the code before
 * this change gave for each (main at 7.36.0, with Kim's November record as it is here), as a digest of each reading (written
 * by this file with UPDATE_ONE_ENTRY_BEFORE=1 on that tree).
 *
 * Only what is named moves (MOVES): every other plan reads exactly as before.
 * Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
import { withRunAgeMoves } from './helpers/runAgeMoves.js';
// (the join with the one clock) the digests before were written on main at 7.36.0, before the one clock's moves: the State
// Pension's first-year share by its weeks to 5 April and the State Pension in a tax year in that year's money, each put back
// as it was counted (tests/helpers/spShareAsBefore.js, spMoneyAsBefore.js), so this test proves only the one entry's moves;
// the one clock's are held to tests/oneClock.identity.test.js and tests/oneClock/spInYearMoney.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spMoneyAsBefore.js')).spMoneyAsBefore((await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig())));
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { readingsOf as readingsNow } from './helpers/pageReadings.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';
// (one clock) the sentences that now tell where they asked, and the Review's line on what its step counts, put back as they were
const readingsOf = async (plan, now) => toldAsBefore(await readingsNow(plan, now));
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { STEPS_PRICES_MOVES } from './helpers/stepsPricesMoves.js';
import { PAT_SHORT_GILT_MOVES, KIM_SHORT_GILT_MOVES, withShortGilt } from './helpers/shortGiltMoves.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;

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
  return out;
}

const FIXTURE = 'tests/fixtures/oneEntry-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The readings that move, by plan, each with why. */
const PAID_AHEAD = 'its newest record was made with “this month’s payment has already been made”: the cash its plan holds for this tax year’s months is counted for the months from that record’s month (three, not four), as the test counts them';
/** Moved again by the round after this one (the form and what you take): proven there, plan by plan (tests/formTake.identity.slow.test.js). */
const CASH_WORDS = 'the round after this one: how it was counted says “the years before your first gilt pays, which your plan set cash aside for”, where it said “the years your plan pays from its cash”';
const LIST_WORTH_738 = '(7.38.0) the ladder years her list holds are worth what its gilts are worth today, so a sale on a fall sells them for that: what is left at the end and how short a future that sold falls (tests/lumpAndLeft.identity.slow.test.js)';
export const MOVES = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day: their Review alone moves
  ...STEPS_PRICES_MOVES,
  'corpus 03-gilt-ladder-locked.json': { review: CASH_WORDS },
  'corpus 13-stopped-drawing-since.json': { review: CASH_WORDS },
  'walk households-a.json locked 0': { review: CASH_WORDS },
  'walk households-b.json ladder 1': { review: CASH_WORDS },
  'pat without the list': { review: PAID_AHEAD },
  'pat with the list': withShortGilt({ review: PAID_AHEAD, ladder: 'the round after this one: a gilt ending before the first rung year is said to count “after the years before your first gilt pays”' }, PAT_SHORT_GILT_MOVES),
  kim: withShortGilt({ stress: LIST_WORTH_738, lead: LIST_WORTH_738, fromHere: LIST_WORTH_738, review: PAID_AHEAD + '; ' + LIST_WORTH_738 + '; and “At your record for November 2026” reads that record with no list (the list was saved after it), so the short gilt in its cash is counted once' }, KIM_SHORT_GILT_MOVES)
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

if (process.env.UPDATE_ONE_ENTRY_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan', async () => {
      const out = {};
      for (const c of CASES) out[c.name] = digestsOf(await readingsOf(c.plan, c.now));
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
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
