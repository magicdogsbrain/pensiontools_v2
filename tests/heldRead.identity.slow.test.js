/**
 * The read-through of what is held (Kim, tests/helpers/kimHeld.js): what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat
 * (tests/helpers/patHeld.js) with and without the list, and Kim, read on one day through every page the test today reaches
 * (tests/helpers/pageReadings.js). tests/fixtures/heldRead-before.json holds what the code before this change (56e70414) gave
 * for each, as a digest of each reading (written by this file with UPDATE_HELD_READ_BEFORE=1 on that tree).
 *
 * Every plan reads as before, bar the plans in MOVES, each with why, and the plans in REVIEW_WORDS, whose Review alone moves, in
 * words only (tests/kimHeld.test.js section 4 holds the words). Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share by its weeks to 5 April and the State Pension in a tax year in that
// year's money move these readings on plans with a State Pension starting in them: each put back as it was counted
// (tests/helpers/spShareAsBefore.js, spMoneyAsBefore.js), so this test holds what it held; the moves themselves are held to
// tests/oneClock.identity.test.js and tests/oneClock/spInYearMoney.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spMoneyAsBefore.js')).spMoneyAsBefore((await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig())));
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { readingsOf as readingsNow } from './helpers/pageReadings.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';
// (7.36.0) the sentences that now tell where they asked, and the Review's line on what its step counts, put back as they were
const readingsOf = async (plan, now) => toldAsBefore(await readingsNow(plan, now));
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { STEPS_PRICES_PLANS, STEPS_PRICES_WHY } from './helpers/stepsPricesMoves.js';
import { withOneBirthdayWords, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';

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

const FIXTURE = 'tests/fixtures/heldRead-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The plans that move, each with why. */
const PAID_AHEAD = 'its newest record was made with “this month’s payment has already been made” (dated a month on): the months of this tax year its pots still pay are counted from that record’s month, not from today’s, and the month before that record is said as recorded';
const MARGIN = 'every bond its list holds is a gilt on the public list, and the record’s bonds are within the margin of them: the difference is a platform’s prices against ours, not bonds outside the ladder';
export const MOVES = Object.freeze({
  kim: 'made up for this change: every one of its shapes (an ISA kept aside with a newer figure recorded, a record made paid ahead, the years before the first gilt not all paid, a platform’s prices, a fixed-interest gilt ending this tax year)',
  'pat with the list': PAID_AHEAD + '; ' + MARGIN,
  'pat without the list': PAID_AHEAD
});
/**
 * The plans whose Review alone moves, in words only (every other reading as before): a list holding gilts says the prices its
 * gilts are at; a record's bonds beyond the list's gilts by more than the margin are said as counted as bonds outside the
 * ladder (counted so before too, unsaid).
 */
const SAID = 'its Review says, under the list it shows, the gilt prices its gilts are at (the day of the prices we hold), and that the record’s bonds beyond the list’s gilts are counted as bonds outside the ladder: words only, every figure as before';
export const REVIEW_WORDS = withOneBirthdayWords(Object.freeze({
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day
  ...Object.fromEntries(STEPS_PRICES_PLANS.map((n) => [n, STEPS_PRICES_WHY])),
  'corpus 03-gilt-ladder-locked.json': SAID,
  'corpus 13-stopped-drawing-since.json': SAID,
  'walk households-a.json locked 0': SAID,
  'walk households-b.json ladder 1': SAID
}), SP_WORDS_PLANS);

if (process.env.UPDATE_HELD_READ_BEFORE === '1') {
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
  describe('every plan not named reads as before, every reading', () => {
    for (const c of CASES) {
      if (MOVES[c.name]) continue;
      const words = REVIEW_WORDS[c.name];
      it(c.name + (words ? ' (its Review moves: ' + words + ')' : ''), async () => {
        const now = digestsOf(await readingsOf(c.plan, c.now));
        for (const k of Object.keys(now)) {
          if (words && k === 'review') expect(now[k], c.name + ' review').not.toBe(BEFORE[c.name][k]);
          else expect(now[k], c.name + ' ' + k).toBe(BEFORE[c.name][k]);
        }
      }, 300_000);
    }
  });
  describe('the plans named move, and say why', () => {
    for (const c of CASES) {
      if (!MOVES[c.name]) continue;
      it(c.name + ' (moves: ' + MOVES[c.name] + ')', async () => {
        const now = digestsOf(await readingsOf(c.plan, c.now));
        expect(Object.keys(now).some((k) => now[k] !== BEFORE[c.name][k])).toBe(true);
      }, 300_000);
    }
  });
}
