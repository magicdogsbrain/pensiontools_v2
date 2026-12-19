/**
 * This round (the way cards' and the compare table's words, a short gilt's rest said as the total said less the worth said, Try a
 * strategy's years from one, Try the bad years with no years left, a gilt ladder plan's lump sum said once): what moves and what
 * does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both pot ways and from the
 * stop, Pat with and without the list, Kim as she is and with what she takes kept, Jo with and without what she takes kept and
 * Jo locked on Gilt ladder + rotation with a lump sum expected, and Pat at the end of her plan, each read on its day through every
 * page the test today reaches (tests/helpers/pageReadings.js) and through its plan document as drawn
 * (src/ui/components/PlanDocumentView.js planDocumentHtml). tests/fixtures/potsOneFigure-before.json holds what the code before
 * this change gave for each (b74fc554, 7.41.0), as a digest of each reading (written by this file with
 * UPDATE_POTS_ONE_FIGURE_BEFORE=1 on a copy of that tree). Only what is named moves (MOVES). Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { withRunAgeMoves } from './helpers/runAgeMoves.js';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { readingsOf as readingsNow, textOf } from './helpers/pageReadings.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { VERSION } from '../src/constants.js';
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { joTakePlan, JO_TAKE_NOW } from './helpers/joTake.js';
import { joPlan, JO_OPEN } from './helpers/joOneAnswer.js';
import { alexStopLocked, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';
import { patEndedPlan } from './helpers/patEnded.js';
import { planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version and app version, which its pages say: read as the
// base's (engine 6.49.0, app 7.41.0)
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.49.0)').split('engine ' + ENGINE_VERSION).join('engine 6.49.0')
  .split('v' + ENGINE_VERSION + ' (app v').join('v6.49.0 (app v').split('v' + VERSION).join('v7.41.0'));
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };

async function readingsOf(plan, now) {
  const r = await readingsNow(plan, now);
  return stamp({ ...r, document: plan.planDocument ? safe(() => textOf(planDocumentHtml(plan.planDocument, {}))) : null });
}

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
  out.push({ name: 'alex from the stop, locked', plan: alexStopLocked(), now: ALEX_STOP_OPEN });
  out.push({ name: 'pat without the list', plan: patWithoutList(), now: PAT_OPEN });
  out.push({ name: 'pat with the list', plan: patPlan(), now: PAT_OPEN });
  out.push({ name: 'kim', plan: kimPlan(), now: KIM_OPEN });
  out.push({ name: 'kim, what she takes kept', plan: { ...kimPlan(), takingNow: { ...KIM_TAKE } }, now: KIM_OPEN });
  out.push({ name: 'jo, nothing kept', plan: joTakePlan({ kept: false }), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept', plan: joTakePlan(), now: JO_TAKE_NOW });
  out.push({ name: 'jo on the rotation, a lump sum expected', plan: joPlan(), now: JO_OPEN });
  out.push({ name: 'pat in her plan’s last tax year', plan: patEndedPlan({ years: 27 }), now: NOW });
  out.push({ name: 'pat past her plan’s last tax year', plan: patEndedPlan(), now: NOW });
  return out;
}

const FIXTURE = 'tests/fixtures/potsOneFigure-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The readings that move, by plan, each with why. */
const KIM_REST = '(C) the short gilt’s rest said as the total said less the worth said: £349 a short gilt pays above what it is worth today, on its row and in the cash line (it said £350 beside £20,994 worth today and £21,343 in all)';
const JO_LUMP = '(C) the plan document says once, under its table, how a gilt ladder plan counts a lump sum expected later: as cash that keeps pace with prices from the year it arrives, whatever account it arrives in';
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  kim: { ladder: KIM_REST },
  'kim, what she takes kept': { ladder: KIM_REST },
  'jo on the rotation, a lump sum expected': { document: JO_LUMP }
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat in her plan’s last tax year": ["review", "stress", "opening", "lead", "fromHere"], "pat past her plan’s last tax year": ["review", "stress", "lead", "fromHere"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['kim', 'kim, what she takes kept']);

if (process.env.UPDATE_POTS_ONE_FIGURE_BEFORE === '1' || process.env.POTS_ONE_FIGURE_RAW) {
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_POTS_ONE_FIGURE_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.POTS_ONE_FIGURE_RAW) writeFileSync(process.env.POTS_ONE_FIGURE_RAW, JSON.stringify(raw, null, 1) + '\n');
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
