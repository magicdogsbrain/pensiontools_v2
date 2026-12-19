/**
 * The form and what you take: what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat with and
 * without the list, Kim (tests/helpers/kimHeld.js), and Jo with and without what she takes kept (tests/helpers/joTake.js), read
 * on one day through every page the test today reaches (tests/helpers/pageReadings.js). tests/fixtures/formTake-before.json
 * holds what the code before this change gave for each (f0670804), as a digest of each reading (written by this file with
 * UPDATE_FORM_TAKE_BEFORE=1 on that tree). Only what is named moves (MOVES). Every person and figure is made up.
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
// digests were written under 6.44.0, so that stamp is read as it was then (a release's bump is not a change to a reading)
const readingsOf = async (plan, now) => JSON.parse(JSON.stringify(await readingsNow(plan, now)).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.44.0)')
  // (7.39.0) the Review's sentence on the income step names the form you record on as the page does, "This period" (it said
  // "Monthly Entry", a name the page no longer has): a name put right, read here as it was
  .split('History and This period say').join('History and Monthly Entry say'));
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { joTakePlan, JO_TAKE_NOW } from './helpers/joTake.js';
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
  out.push({ name: 'jo, nothing kept', plan: joTakePlan({ kept: false }), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept', plan: joTakePlan(), now: JO_TAKE_NOW });
  return out;
}

const FIXTURE = 'tests/fixtures/formTake-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The readings that move, by plan, each with why. */
const CASH_WORDS = 'how it was counted says “the years before your first gilt pays, which your plan set cash aside for”, where it said “the years your plan pays from its cash”';
const LIST_WORDS = 'a short gilt on the list is “counted with your cash for the years before your first gilt pays”, where it said “for the cash years”';
const LIST_WORTH_738 = '(7.38.0) the ladder years her list holds are worth what its gilts are worth today, so a sale on a fall sells them for that: what is left at the end and how short a future that sold falls (tests/lumpAndLeft.identity.slow.test.js)';
export const MOVES = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day: their Review alone moves
  ...STEPS_PRICES_MOVES,
  'corpus 03-gilt-ladder-locked.json': { review: CASH_WORDS },
  'corpus 13-stopped-drawing-since.json': { review: CASH_WORDS },
  'walk households-a.json locked 0': { review: CASH_WORDS },
  'walk households-b.json ladder 1': { review: CASH_WORDS },
  'pat without the list': { review: CASH_WORDS },
  'pat with the list': withShortGilt({ review: CASH_WORDS + '; ' + LIST_WORDS + '; the first rung year “your plan set cash aside for the years before it”', ladder: 'a gilt ending before the first rung year: “what it repays counts from this year, after the years before your first gilt pays”' }, PAT_SHORT_GILT_MOVES),
  kim: withShortGilt({ stress: LIST_WORTH_738, lead: LIST_WORTH_738, fromHere: LIST_WORTH_738, review: CASH_WORDS + '; ' + LIST_WORDS + '; ' + LIST_WORTH_738 }, KIM_SHORT_GILT_MOVES),
  'jo, what she takes kept': { ladder: '(7.37.0) “What you hold, year by year” counts what she takes for the years it covers and the plan’s amounts after, as the count above it does, and its lead says so; its years were the plan’s amounts', review: 'the take kept: the one sentence of the count, then “In this tax year, before tax, your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income): the row …”' }
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

if (process.env.UPDATE_FORM_TAKE_BEFORE === '1') {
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
