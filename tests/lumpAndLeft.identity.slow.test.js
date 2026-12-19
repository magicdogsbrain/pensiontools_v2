/**
 * A lump sum expected in the years an amount kept covers, and the first year's "left": what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat with and
 * without the list, Kim (tests/helpers/kimHeld.js) as she is, with what she takes kept, and with a lump sum expected (with and
 * without what she takes kept), and Jo (tests/helpers/joTake.js) with and without what she takes kept and with a lump sum in its
 * years, read on one day through every page the test today reaches (tests/helpers/pageReadings.js).
 * tests/fixtures/lumpAndLeft-before.json holds what the code before this change gave for each (cda76689, 7.37.0), as a digest of
 * each reading (written by this file with UPDATE_LUMP_LEFT_BEFORE=1 on that tree). Only what is named moves (MOVES). Every person
 * and figure is made up.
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
// digests were written under 6.45.0, so that stamp is read as it was then (a release's bump is not a change to a reading)
const readingsOf = async (plan, now) => JSON.parse(JSON.stringify(await readingsNow(plan, now)).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.45.0)')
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
const KIM_TAKE = Object.freeze({ monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' });
/** A lump sum expected in a plan year (the plan's first tax year + year), cash. */
const withLump = (pl, year, amount) => ({ ...pl, stressTool: { ...pl.stressTool, settings: { ...pl.stressTool.settings, windfalls: [{ label: 'Lump sum', year, amount, wrapper: 'cash' }] } } });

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
  out.push({ name: 'kim, a lump sum, nothing kept', plan: withLump(kimPlan(), 2, 12000), now: KIM_OPEN });
  out.push({ name: 'kim, what she takes kept, a lump sum in its years', plan: withLump({ ...kimPlan(), takingNow: { ...KIM_TAKE } }, 2, 12000), now: KIM_OPEN });
  out.push({ name: 'kim, what she takes kept, a lump sum after its years', plan: withLump({ ...kimPlan(), takingNow: { ...KIM_TAKE } }, 5, 12000), now: KIM_OPEN });
  out.push({ name: 'jo, nothing kept', plan: joTakePlan({ kept: false }), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept', plan: joTakePlan(), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept, a lump sum in its years', plan: withLump(joTakePlan(), 1, 20000), now: JO_TAKE_NOW });
  out.push({ name: 'alex pots-and-valves, a lump sum', plan: withLump(alexPlan('pots-and-valves'), 2, 20000), now: NOW });
  return out;
}

const FIXTURE = 'tests/fixtures/lumpAndLeft-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The readings that move, by plan, each with why. */
const LUMP_KEPT = 'the lump sum expected in a year what she takes covers is counted as cash she holds from that year (it was counted nowhere): the count, what is left and how short';
// (item B) Kim's plan is the ladder with rotation and holds a list: her ladder years are now worth what the listed gilts are worth
// today (less than the way's rungs would cost), so a sale on a fall sells them for less. What is left at the end moves, how short
// a future that sold falls, and with what she takes kept one future more falls short (47 of 60 paid in full, now 46). Pat's list
// sells nothing in these futures: nothing of hers moves. No plan without a list moves.
const LIST_WORTH = 'the ladder years her list holds are worth what its gilts are worth today, not what the way’s rungs would cost: a sale on a fall sells them for that, so what is left at the end and how short a future that sold falls move';
const LIST_WORTH_COUNT = LIST_WORTH + '; one future more falls short (47 of 60 paid in full, now 46)';
export const MOVES = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day: their Review alone moves
  ...STEPS_PRICES_MOVES,
  kim: withShortGilt({ stress: LIST_WORTH, lead: LIST_WORTH, fromHere: LIST_WORTH, review: LIST_WORTH }, KIM_SHORT_GILT_MOVES),
  'kim, a lump sum, nothing kept': withShortGilt({ stress: LIST_WORTH, lead: LIST_WORTH, fromHere: LIST_WORTH, review: LIST_WORTH }, KIM_SHORT_GILT_MOVES),
  'kim, what she takes kept': { stress: LIST_WORTH_COUNT, lead: LIST_WORTH_COUNT, fromHere: LIST_WORTH_COUNT, review: LIST_WORTH_COUNT, ladder: 'the count of the futures that fall short under it, 13 then 14' },
  'kim, what she takes kept, a lump sum after its years': { stress: LIST_WORTH_COUNT, lead: LIST_WORTH_COUNT, fromHere: LIST_WORTH_COUNT, review: LIST_WORTH_COUNT, ladder: 'the count of the futures that fall short under it' },
  // (and item B, as Kim's other readings)
  'kim, what she takes kept, a lump sum in its years': { stress: LUMP_KEPT, lead: LUMP_KEPT, fromHere: LUMP_KEPT, review: LUMP_KEPT + '; “How it was counted” says so', ladder: LUMP_KEPT + '; its year says it arrives, the “Before …” sentence counts it beside what is held' },
  // (the Review's own correction in this release: with what she takes kept, the count on it is the answer and the plan's amounts
  // are the other side, so the sentence under the table reads "If you took what your plan sets out, …"; it named what she takes)
  'jo, what she takes kept': { review: 'the sentence under the table names the other side as taking what the plan sets out (it named what she takes, which is the answer above it)' },
  // (every year of Jo's is paid with or without it, so her count does not move: what is left at the end does, by the £20,000)
  'jo, what she takes kept, a lump sum in its years': { fromHere: 'what is left at the end, by the lump sum (it was counted nowhere)', review: 'what is left at the end on what she holds, by the lump sum; “How it was counted” says so', ladder: 'its year says the lump sum arrives, counted as cash she holds from then; the cash reconciles with it' },
  // (the note list, A) tests/helpers/shortGiltMoves.js
  'pat with the list': PAT_SHORT_GILT_MOVES
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

if (process.env.UPDATE_LUMP_LEFT_BEFORE === '1') {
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
