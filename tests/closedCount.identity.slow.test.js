/**
 * (7.39.0) The count of the years before a pension opens: what moves and what does not.
 *
 * Every made-up plan under tests/ the lump-and-left identity test reads (the plan corpus, the stored shapes, the walks'
 * households, Alex on both ways, Pat, Kim and Jo), and Alex from the stop (tests/helpers/alexFromStop.js): his draft, locked,
 * on Buckets in order, and with an ISA that pays every year before his pension opens. Each read on one day through every page
 * the test today reaches (tests/helpers/pageReadings.js). tests/fixtures/closedCount-before.json holds what the code before
 * this change gave for each (ef4aa695, 7.38.0), as a digest of each reading (written by this file with
 * UPDATE_CLOSED_COUNT_BEFORE=1 on that tree). Only what is named moves (MOVES). Every person and figure is made up.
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
// a plan locked inside this test is stamped with today's engine version, which its Review says ("Plan locked … (engine …)"): the
// digests were written under 6.46.0, so that stamp is read as it was then (a release's bump is not a change to a reading)
const readingsOf = async (plan, now) => JSON.parse(JSON.stringify(await readingsNow(plan, now)).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.46.0)')
  // (7.39.0) the Review's sentence on the income step names the form you record on as the page does, "This period" (it said
  // "Monthly Entry", a name the page no longer has): a name put right, read here as it was
  .split('History and This period say').join('History and Monthly Entry say'));
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { joTakePlan, JO_TAKE_NOW } from './helpers/joTake.js';
import { alexStopPlan, alexStopLocked, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';
import { STEPS_PRICES_MOVES } from './helpers/stepsPricesMoves.js';
import { PAT_SHORT_GILT_MOVES, KIM_SHORT_GILT_MOVES, withShortGilt } from './helpers/shortGiltMoves.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const KIM_TAKE = Object.freeze({ monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' });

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
  out.push({ name: 'alex from the stop', plan: alexStopPlan(), now: ALEX_STOP_OPEN });
  out.push({ name: 'alex from the stop, locked', plan: alexStopLocked(), now: ALEX_STOP_OPEN });
  out.push({ name: 'alex from the stop, buckets-in-order', plan: alexStopPlan({ way: 'buckets-in-order' }), now: ALEX_STOP_OPEN });
  out.push({ name: 'alex from the stop, every closed year paid', plan: alexStopPlan({ isa: 400000 }), now: ALEX_STOP_OPEN });
  return out;
}

const FIXTURE = 'tests/fixtures/closedCount-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The readings that move, by plan, each with why. Only Alex from the stop has a year before his pension opens that his other
 * savings cannot pay (no plan in the corpus has one: the count there is as before); with his ISA paying every such year
 * nothing of his moves.
 */
const CLOSED = 'a year before the pension opens that is not paid is a year that falls short, in every future: the count is none of the futures (it counted the way\'s own count, 51 of 60 on his draft), the share 0%, every future first falls short in 2028/29 (at 54), the years paid in full leave those years out, and real history counts every stretch short';
const WHY_ONCE = 'the reason is said once, in one sentence: the tax years not paid, by how much a month on average, and the month the plan first takes from the pension (September 2031: one clock in months)';
const REVIEW = CLOSED + '; In short says "your plan pays in full … in none of 60 futures, as none pays the years before your pension opens in full"; the amounts at each level of sureness are not reached; ' + WHY_ONCE;
const ALEX_STOP_MOVES = { stress: CLOSED, lead: CLOSED, fromHere: CLOSED + '; ' + WHY_ONCE, review: REVIEW, opening: WHY_ONCE };
// (one clock in months) Alex is 57 on 10 September 2031: his plan takes from his pension from September 2031, the month of his
// birthday, not April 2032 (the first tax year that started with him 57). With his ISA paying every month before
// then, every future still pays in full; what moves is the month said, and what seven months more drawn from the pension and seven
// fewer from the ISA leave: the middle left at the end £765,000 → £726,000 (1 in 10 £278,000 → £281,000, good run £2,735,000 →
// £2,632,000), and the share of the plan's income the careful level allows
const OPENS_MONTH = 'the plan first takes from the pension in September 2031, the month of his 57th birthday, not April 2032: the sentence names the month';
const PAID_MOVES = { opening: OPENS_MONTH, review: OPENS_MONTH + '; seven months more from the pension and seven fewer from the ISA: the left at the end and the careful level\'s share move', fromHere: 'the left at the end moves (seven months more from the pension, seven fewer from the ISA)' };
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day: their Review alone moves
  ...STEPS_PRICES_MOVES,
  'alex from the stop, every closed year paid': PAID_MOVES,
  'alex from the stop': ALEX_STOP_MOVES,
  'alex from the stop, locked': ALEX_STOP_MOVES,
  'alex from the stop, buckets-in-order': ALEX_STOP_MOVES,
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'pat with the list': PAT_SHORT_GILT_MOVES,
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'kim': KIM_SHORT_GILT_MOVES,
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'kim, what she takes kept': KIM_SHORT_GILT_MOVES
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['kim', 'kim, what she takes kept']);

if (process.env.UPDATE_CLOSED_COUNT_BEFORE === '1') {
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
