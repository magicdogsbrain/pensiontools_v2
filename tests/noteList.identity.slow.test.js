/**
 * The note list's five pieces (a short gilt at its worth today; the set-up says the plan's month from the pension; small words in
 * a plan's last year and for one with none left; the Strategies pages' count; the Household tab's pension opening): what moves and
 * what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat with and
 * without the list, Kim as she is and with what she takes kept, Jo with and without what she takes kept, Sam locked once and
 * locked again, and Pat at the end of her plan (tests/helpers/patEnded.js: in its last tax year, in it with her plan's ages a
 * year behind her own, and past it), each read on its day through every page the test today reaches (tests/helpers/pageReadings.js)
 * and through the tax year's set-up (what it suggests and stores for the tax year in progress, and This period's reading of the
 * year as set up: src/reading/thisYear.js). tests/fixtures/noteList-before.json holds what the code before this change gave for
 * each (ae848c4e, 7.40.0), as a digest of each reading (written by this file with UPDATE_NOTE_LIST_BEFORE=1 on that tree). Only
 * what is named moves (MOVES). Every person and figure is made up.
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
import { patEndedPlan } from './helpers/patEnded.js';
import { wizardDataFrom, suggestedIncomeFor, setUpConfigOf } from '../src/services/TaxYearSetUp.js';
import { planStatePensionInfo } from '../src/reading/setUpStatePension.js';
import { storedStressSettings } from '../src/services/PlanReading.js';
import { monthInputsOf } from '../src/services/MonthDecision.js';
import { thisTaxYearOf } from '../src/reading/thisYear.js';
import { getTaxYearFromDate } from '../src/services/legacyDecision.js';
import { PAT_SHORT_GILT_MOVES, KIM_SHORT_GILT_MOVES } from './helpers/shortGiltMoves.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version, which its Review says ("Plan locked … (engine …)"): the
// digests were written under 6.48.0, so that stamp is read as it was then (a release's bump is not a change to a reading)
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.48.0)'));
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const ym = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

/** The tax year's set-up for the tax year in progress, opened on the day's month: what it suggests and what it would store. */
function setUpOf(plan, now) {
  const key = getTaxYearFromDate(ym(now));
  const I = monthInputsOf(plan, { now });
  const ctx = wizardDataFrom(ym(now), { settings: I.settings, stressSettings: storedStressSettings(plan), existingConfig: {}, allTaxYears: I.taxYears, statePensionInfo: planStatePensionInfo(plan, I.taxYears, key, { now }, I.settings), now, history: I.history });
  const suggestion = suggestedIncomeFor(ctx, null);
  const inputs = { pa: ctx.defaults.pa, brl: ctx.defaults.brl, hrl: ctx.defaults.hrl, cpi: ctx.defaults.cpi, other: ctx.defaults.other, cgtExemptionUsed: 0, grossIncomeToDate: 0, taxPaidToDate: null, confirmedSalary: suggestion, isaSavingsAllocation: 0, isTaxEfficient: true, taxEfficiencyChoice: 'efficient' };
  const { planLead, takingNow, topUpPlanHeld, planSpYearly, ...shown } = ctx;   // (said only: read by none of what is stored)
  return { ctx: shown, suggestion, config: setUpConfigOf(ctx, inputs) };
}

async function readingsOf(plan, now) {
  const r = await readingsNow(plan, now);
  return stamp({ ...r, setUp: safe(() => setUpOf(plan, now)), thisYear: safe(() => thisTaxYearOf(plan, { now })) });
}

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const KIM_TAKE = Object.freeze({ monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' });
const day = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0);
const SAME_YEAR = new Date(2026, 8, 20, 12, 0, 0);
/** Pat in her plan's last tax year with the plan's ages a year behind her own (the plan from 63, she is 90 on the day). */
function patAgesBehind() {
  const p = patEndedPlan({ years: 27, currentAgeAsOf: '2026-11-01' });
  p.stressTool.settings = { ...p.stressTool.settings, shapeAgeNow: 63, incomeSteps: [{ fromAge: 63, amount: 20000 }] };
  return p;
}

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
  for (const d of [day(2028, 4, 25)]) out.push({ name: 'sam locked once, ' + d.toISOString().slice(0, 10), plan: samPlan(d, { relock: null }), now: d });
  for (const d of [day(2027, 4, 25)]) out.push({ name: 'sam locked again in its first tax year, ' + d.toISOString().slice(0, 10), plan: samPlan(d, { relock: SAME_YEAR }), now: d });
  for (const d of [day(2030, 4, 25)]) out.push({ name: 'sam locked again four years in, ' + d.toISOString().slice(0, 10), plan: samPlan(d), now: d });
  out.push({ name: 'pat in her plan’s last tax year', plan: patEndedPlan({ years: 27 }), now: NOW });
  out.push({ name: 'pat in her plan’s last tax year, its ages a year behind hers', plan: patAgesBehind(), now: NOW });
  out.push({ name: 'pat past her plan’s last tax year', plan: patEndedPlan(), now: NOW });
  out.push({ name: 'pat past her plan’s last tax year, gilt ladder', plan: patEndedPlan({ way: 'full-il-gilt' }), now: NOW });
  return out;
}

const FIXTURE = 'tests/fixtures/noteList-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The readings that move, by plan, each with why. */
// (C) one year left: "On average the 1 year is paid in full" (it said "all 1 year are"), and From here's "the 1 year paid in full"
const ONE_YEAR = '(the note list, C) one year left said as one: “On average the 1 year is paid in full” (it said “all 1 year are”)';
const ONE_YEAR_MOVES = Object.freeze({ review: ONE_YEAR, stress: ONE_YEAR, lead: ONE_YEAR, fromHere: ONE_YEAR + '; “the 1 year paid in full” (it said “all 1 year”)' });
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(withRunAgeMoves(Object.freeze({
  // (A) tests/helpers/shortGiltMoves.js: the short gilt counted with the cash at what it is worth today
  'pat with the list': PAT_SHORT_GILT_MOVES,
  kim: KIM_SHORT_GILT_MOVES,
  'kim, what she takes kept': KIM_SHORT_GILT_MOVES,
  'pat in her plan’s last tax year': ONE_YEAR_MOVES,
  'pat in her plan’s last tax year, its ages a year behind hers': ONE_YEAR_MOVES
  // (B) nothing the set-up suggests or stores, and nothing This period reads of a year set up, moves for any plan here
}), {"pat without the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat with the list": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "pat in her plan’s last tax year": ["review", "stress", "opening", "lead", "fromHere"], "pat past her plan’s last tax year": ["review", "stress", "lead", "fromHere"], "pat in her plan’s last tax year, its ages a year behind hers": ["review", "stress", "opening", "lead", "fromHere"], "pat past her plan’s last tax year, gilt ladder": ["review", "stress", "lead", "fromHere", "ladder"], "sam locked once, 2028-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again in its first tax year, 2027-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"], "sam locked again four years in, 2030-04-25": ["review", "stress", "opening", "lead", "fromHere", "ladder"]}), onePerPlan(SP_WORDS_PLANS, ['review']));

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['kim', 'kim, what she takes kept']);

if (process.env.UPDATE_NOTE_LIST_BEFORE === '1' || process.env.NOTE_LIST_RAW) {
  // the digests of this tree; with NOTE_LIST_RAW (a file outside the repository), the readings themselves, to read what moved
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_NOTE_LIST_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.NOTE_LIST_RAW) writeFileSync(process.env.NOTE_LIST_RAW, JSON.stringify(raw, null, 1) + '\n');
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
