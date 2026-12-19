/**
 * This round (the year table before a pension opens; the cards in the one count's words; the age the test counts from): what
 * moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) and the made-up people of the earlier
 * rounds (as tests/incomeAndAge.identity.slow.test.js reads them), with Alex from the stop with an ISA that pays every year before
 * his pension opens and with a taxable account beside his ISA, and Robin (tests/helpers/robinAge.js) with the State Pension date as
 * saved and as put right after the age was saved, each read on its day through every page the test today reaches
 * (tests/helpers/pageReadings.js), its plan document as drawn, the one reader of the plan's month for this tax year and the six
 * after it, and the Pots & Valves year table as the Stress tester's Drawdown page draws it (src/reading/yearTable.js).
 * tests/fixtures/tableCardsAge-before.json holds what the code before this change gave (ab415b95, 7.43.0), as a digest of each
 * reading (written by this file with UPDATE_TABLE_CARDS_AGE_BEFORE=1 on a `git archive` copy of that tree). Only what is named
 * moves (MOVES). Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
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
import { alexStopDraft } from './helpers/alexFromStop.js';
import { robinPlan, ROBIN_OPEN, ROBIN_SAVED_SP } from './helpers/robinAge.js';
import { asRead as asReadOn } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { yearTablesOf, yearTablesText } from '../src/reading/yearTable.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version and app version, which its pages say: read as the
// base's (engine 6.49.0, app 7.43.0)
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.49.0)').split('engine ' + ENGINE_VERSION).join('engine 6.49.0')
  .split('v' + ENGINE_VERSION + ' (app v').join('v6.49.0 (app v').split('v' + VERSION).join('v7.43.0'));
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

/** The Pots & Valves year table as the Stress tester's Drawdown page draws it for the test today (index.html planYearTables). */
function tableOf(plan, now) {
  const T = safe(() => testTodayOf(plan, contextFor(plan, { now }), { planOf: (s) => enginePlanOf({ settings: s, now: now.toISOString() }) }));
  if (!T || T.threw || (T.drawing && T.ended)) return T && T.threw ? T : null;
  const sid = T.settings.strategyId || 'pots-and-valves';
  if (sid !== 'pots-and-valves') return null;
  return safe(() => { const p = enginePlanOf({ settings: T.settings, now: now.toISOString() }); const x = yearTablesText(yearTablesOf({ settings: T.settings, strategyId: sid, p, now })); return { rows: x.rows.map((r) => r.cells), floors: x.floorRows.map((r) => r.cells), closed: x.closed || null }; });
}

async function readingsOf(plan, now) {
  const r = await readingsNow(plan, now);
  return stamp({ ...r, document: plan.planDocument ? safe(() => textOf(planDocumentHtml(plan.planDocument, {}))) : null, months: monthsOf(plan, now), table: tableOf(plan, now) });
}
const alexWith = ({ isa, taxable = 0 }) => { const d = alexStopDraft({ isa }); d.stressTool.settings.taxableStart = taxable; return asReadOn(d, ALEX_STOP_OPEN); };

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
  out.push({ name: 'alex from the stop, an ISA that pays every closed year, Pots & Valves', plan: alexWith({ isa: 98000 }), now: ALEX_STOP_OPEN });
  out.push({ name: 'alex from the stop, a taxable account and an ISA, Pots & Valves', plan: alexWith({ isa: 60000, taxable: 40000 }), now: ALEX_STOP_OPEN });
  out.push({ name: 'robin, the State Pension date as saved', plan: robinPlan({ spStartDate: ROBIN_SAVED_SP }), now: ROBIN_OPEN });
  out.push({ name: 'robin, the State Pension date put right after the age was saved', plan: robinPlan(), now: ROBIN_OPEN });
  return out;
}

const FIXTURE = 'tests/fixtures/tableCardsAge-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The readings that move, by plan, each with why:
 *  - (1) the year table's years before the pension opens are paid as the count pays them (p.pensionLock: the money outside the
 *    pension held at its value in today's money), the money the count carries goes into the year the pension opens, and the
 *    table says so in one sentence. No page's count, chance, pot or words move.
 */
const TABLE = '(1) the year table: the years before the pension opens as the count pays them, and the sentence that says so';
/**
 *  - (3) the age the test counts from is the one worked out from the plan's age (PlanTiming.runStartAgeOf), never the stored
 *    copy, on the plans whose stored copy is stale (and on no other): Pat is 64 on 10 September 2026 and, by her State Pension
 *    date (14 March 2029, at 67), born on 14 March 1962, so she reaches 65 in 2026/27, her plan's first tax year; the stored copy
 *    says 64. Every age the pages say moves on by one ("from age 64 to 92" is now "from age 65 to 93", Pat at the end of her plan
 *    "runs to age 90" now "91"), with the ladder's ages; the counts do not move (59 of 60, 60 of 60), while the figures that
 *    hang on an age move with it (the rotation's later years: what is left in a poor run, what is not paid when it is short).
 *    Robin, whose State Pension date was put right after the age was saved, reads 61 to 97 (was 60 to 96).
 */
const AGE = '(3) the age the test counts from: the worked-out age, never a stale stored copy';
const AGE_READINGS = (keys) => Object.fromEntries(keys.map((k) => [k, AGE]));
/**
 *  - (7.45.0) on Pots & Valves and Buckets in order, a year the plan needs nothing from the pension (a lump sum, the State
 *    Pension and other income, or the money outside the pension before it opens pay it) has its income line, as any other
 *    year, where before it had none, ending "Pots & Valves takes nothing from your pension this year" (tests/sharesYear.test.js,
 *    tests/ageEverywhere.identity.slow.test.js). Words only: no count, table or other reading moves with it.
 */
const NOTHING_FROM_PENSION = '(7.45.0) a year the pots pay nothing of has its income line';
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(Object.freeze({
  'alex from the stop, locked': { table: TABLE },
  'alex from the stop, a large ISA, Pots & Valves': { table: TABLE, months: NOTHING_FROM_PENSION },
  'alex from the stop, an ISA that pays every closed year, Pots & Valves': { table: TABLE, months: NOTHING_FROM_PENSION },
  'alex from the stop, a taxable account and an ISA, Pots & Valves': { table: TABLE, months: NOTHING_FROM_PENSION },
  'corpus 12-lumpy-db-gia.json': { months: NOTHING_FROM_PENSION },
  'stored saved-list.json': { months: NOTHING_FROM_PENSION },
  'walk households-a.json bigsmall 1': { months: NOTHING_FROM_PENSION },
  'alex pots-and-valves': { months: NOTHING_FROM_PENSION },
  'alex buckets-in-order': { months: NOTHING_FROM_PENSION },
  'pat without the list': AGE_READINGS(['review', 'stress', 'opening', 'lead', 'fromHere', 'ladder']),
  'pat with the list': AGE_READINGS(['review', 'stress', 'opening', 'lead', 'fromHere', 'ladder']),
  'pat in her plan’s last tax year': AGE_READINGS(['review', 'stress', 'opening', 'lead', 'fromHere', 'table']),
  'pat past her plan’s last tax year': AGE_READINGS(['review', 'stress', 'lead', 'fromHere']),
  'robin, the State Pension date put right after the age was saved': AGE_READINGS(['review', 'stress', 'opening', 'lead', 'fromHere', 'table'])
}), onePerPlan(SP_WORDS_PLANS, ['review']));

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['kim', 'kim, what she takes kept']);

if (process.env.UPDATE_TABLE_CARDS_AGE_BEFORE === '1' || process.env.TABLE_CARDS_AGE_RAW) {
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_TABLE_CARDS_AGE_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.TABLE_CARDS_AGE_RAW) writeFileSync(process.env.TABLE_CARDS_AGE_RAW, JSON.stringify(raw, null, 1) + '\n');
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
