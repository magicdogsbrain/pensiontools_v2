/**
 * This round (the year's income said truly on every way of drawing): what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both pot ways and from the
 * stop (locked; and with a large ISA on Pots & Valves and on a gilt ladder, his pension opening part-way through 2031/32), Pat
 * with and without the list, Kim as she is and with what she takes kept, Jo with and without what she takes kept and Jo on
 * Gilt ladder + rotation with a lump sum expected, and Pat at the end of her plan, each read on its day through every page the
 * test today reaches (tests/helpers/pageReadings.js), its plan document as drawn, and the one reader of the plan's month for
 * this tax year and the six after it (src/reading/planMonth.js planMonthOfYear, with the lead the set-up says and the sentence
 * of where a year's income comes from). tests/fixtures/incomeAndAge-before.json holds what the code before this change gave
 * (63857fd3, 7.42.0), as a digest of each reading (written by this file with UPDATE_INCOME_AND_AGE_BEFORE=1 on a copy of that
 * tree). Only what is named moves (MOVES): no count, chance or pot. Every person and figure is made up.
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
import { alexStopLocked, alexStopPlan, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';
import { patEndedPlan } from './helpers/patEnded.js';
import { planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { planMonthOfYear, restOfYearOf } from '../src/reading/planMonth.js';
import { setUpLeadOf } from '../src/reading/takeFromPension.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version and app version, which its pages say: read as the
// base's (engine 6.49.0, app 7.42.0)
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.49.0)').split('engine ' + ENGINE_VERSION).join('engine 6.49.0')
  .split('v' + ENGINE_VERSION + ' (app v').join('v6.49.0 (app v').split('v' + VERSION).join('v7.42.0'));
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };

const r0 = (v) => (Number.isFinite(+v) && v !== null ? Math.round(+v) : null);
/** The one reader of the plan's month for this tax year and the six after it: the figures every way has, and the words. */
function monthsOf(plan, now) {
  const Y0 = now.getMonth() > 3 || (now.getMonth() === 3 && now.getDate() >= 6) ? now.getFullYear() : now.getFullYear() - 1;
  const today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const out = [];
  for (let Y = Y0; Y <= Y0 + 6; Y++) {
    const P = safe(() => planMonthOfYear(plan, Y, { now }));
    const R = P && !P.threw ? safe(() => restOfYearOf(P)) : null;
    const L = safe(() => setUpLeadOf(plan, Y, { today }));
    out.push({ Y, P: P && !P.threw ? { monthly: r0(P.monthly), all: r0(P.all), other: r0(P.other), sp: r0(P.sp), lump: r0(P.lump) } : P, rest: R && R.words ? R.words : null, lead: L });
  }
  return out;
}

async function readingsOf(plan, now) {
  const r = await readingsNow(plan, now);
  return stamp({ ...r, document: plan.planDocument ? safe(() => textOf(planDocumentHtml(plan.planDocument, {}))) : null, months: monthsOf(plan, now) });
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
  out.push({ name: 'alex from the stop, a large ISA, Pots & Valves', plan: alexStopPlan({ isa: 400000 }), now: ALEX_STOP_OPEN });
  out.push({ name: 'alex from the stop, a large ISA, gilt ladder', plan: alexStopPlan({ isa: 400000, way: 'full-il-gilt' }), now: ALEX_STOP_OPEN });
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

const FIXTURE = 'tests/fixtures/incomeAndAge-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The readings that move, by plan, each with why: on these plans the one reader of the plan's month alone (no page's count,
 * chance, pot or words move):
 *  - (1) in the tax year a pension opens part-way, the year's income in all is counted once, and the months before it opens are
 *    said as paid from money outside the pension (or as what nothing pays), never as other income;
 *  - (2) every way reads the one test's own plan (an unlocked plan too, which had no figure before); a way that shares the year
 *    between the pension and the ISA says the year's income before tax and a month after tax and how it takes it, with no month
 *    from the pension; never its plan document's row.
 */
const MONTHS = '(1, 2) the plan’s month by the one reader: the year’s income once, and a month from the pension only where the plan fixes one';
const MONTHS_MOVE = Object.freeze([
  'corpus 01-fresh-default.json',
  'corpus 02-pnv-draft.json',
  'corpus 04-buckets-running.json',
  'corpus 06-pre-6.4-no-timing.json',
  'corpus 08-dotted-keys.json',
  'corpus 09-couple-a.json',
  'corpus 10-couple-b.json',
  'corpus 11-guest-demo.json',
  'corpus 12-lumpy-db-gia.json',
  'corpus 18-moved-to-new-plan-next.json',
  'corpus 18-moved-to-new-plan.json',
  'corpus 19-back-to-work-saving.json',
  'corpus 19-back-to-work.json',
  'stored closed.json',
  'stored linked-a.json',
  'stored linked-b.json',
  'stored locked-before-charges.json',
  'stored locked-with-months.json',
  'stored open-pots-and-valves.json',
  'stored saved-list.json',
  'stored successor.json',
  'walk households-a.json same 0',
  'walk households-a.json same 1',
  'walk households-a.json apart 0',
  'walk households-a.json apart 1',
  'walk households-a.json finalsalary 0',
  'walk households-a.json finalsalary 1',
  'walk households-a.json bigsmall 0',
  'walk households-a.json bigsmall 1',
  'walk households-a.json locked 1',
  'walk households-a.json unmarried 0',
  'walk households-a.json unmarried 1',
  'walk households-a.json home 0',
  'walk households-a.json home 1',
  'walk households-a.json single 0',
  'walk households-b.json oneDrawing 0',
  'walk households-b.json oneDrawing 1',
  'walk households-b.json ladder 0',
  'walk households-b.json large 0',
  'walk savers.json large3 0',
  'alex pots-and-valves',
  'alex buckets-in-order',
  'alex from the stop, locked',
  'alex from the stop, a large ISA, Pots & Valves',
  'alex from the stop, a large ISA, gilt ladder'
]);
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(withRunAgeMoves(Object.freeze(Object.fromEntries(MONTHS_MOVE.map((n) => [n, { months: MONTHS }]))), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat in her plan’s last tax year": ["review", "stress", "opening", "lead", "fromHere"], "pat past her plan’s last tax year": ["review", "stress", "lead", "fromHere"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['kim', 'kim, what she takes kept']);

if (process.env.UPDATE_INCOME_AND_AGE_BEFORE === '1' || process.env.INCOME_AND_AGE_RAW) {
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_INCOME_AND_AGE_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.INCOME_AND_AGE_RAW) writeFileSync(process.env.INCOME_AND_AGE_RAW, JSON.stringify(raw, null, 1) + '\n');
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
