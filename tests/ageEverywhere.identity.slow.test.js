/**
 * This round (one age on every page: the settings as read carry the age worked out from the plan's age): what moves and what
 * does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) and the made-up people of the earlier
 * rounds, each read on its day through every page the test today reaches (tests/helpers/pageReadings.js), its plan document as
 * drawn, the one reader of the plan's month for this tax year and the six after it, the Pots & Valves year table, every step of
 * the plan's pages read without a run (tests/helpers/planReadings.js: the plan's home, the Review, Saving, Moving, the Household
 * page, This period, does it last, the pots, About, the income, the spending, the check-in, what is held, the budget, the way)
 * and, for a plan with a partner, the Household tab's year rows and its split (HouseholdService.householdIncomeTimeline,
 * HouseholdDraw.householdDrawSplit, on both plans' settings as read), and the life line (LifeTimeline.lifeTimelineOf on the settings
 * as read, and on the plan's own when none are handed in), and the year figures the plan keeps from its lock (the plan of record's
 * rows: as stored, or as a lock made in this file writes them). tests/fixtures/ageEverywhere-before.json holds what the
 * code before this change gave (9de99fb5, 7.44.0), as a digest of each reading (written by this file with
 * UPDATE_AGE_EVERYWHERE_BEFORE=1 on a `git archive` copy of that tree). Only what is named moves (MOVES). Every person and figure
 * is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { readingsOf as readingsNow, textOf } from './helpers/pageReadings.js';
import { planReadingsOf, STEPS } from './helpers/planReadings.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { VERSION } from '../src/constants.js';
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { kimBeforeLock, lockKim, KIM_LOCK } from './helpers/kimLock.js';
import { joTakePlan, JO_TAKE_NOW } from './helpers/joTake.js';
import { joPlan, JO_OPEN } from './helpers/joOneAnswer.js';
import { samPlan } from './helpers/samRelock.js';
import { alexStopLocked, alexStopPlan, ALEX_STOP_OPEN, alexStopDraft } from './helpers/alexFromStop.js';
import { patEndedPlan } from './helpers/patEnded.js';
import { planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { planMonthOfYear, restOfYearOf } from '../src/reading/planMonth.js';
import { setUpLeadOf } from '../src/reading/takeFromPension.js';
import { robinPlan, robinCouple, ROBIN_OPEN, ROBIN_SAVED_SP } from './helpers/robinAge.js';
import { asRead as asReadOn } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { yearTablesOf, yearTablesText } from '../src/reading/yearTable.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';
import { householdDrawSplit } from '../src/services/HouseholdDraw.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { withOneBirthdayMoves, onePerPlan, SP_WORDS_PLANS, SAVER_PLANS } from './helpers/oneBirthdayMoves.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version and app version, which its pages say: read as the
// base's (engine 6.50.0, app 7.44.0), in every form the document prints them
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.50.0)').split('engine ' + ENGINE_VERSION).join('engine 6.50.0')
  .split('v' + ENGINE_VERSION + ' (app v').join('v6.50.0 (app v').split('v' + VERSION).join('v7.44.0'));
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));

const r0 = (v) => (Number.isFinite(+v) && v !== null ? Math.round(+v) : null);
const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
/** The one reader of the plan's month for this tax year and the six after it: the figures every way has, and the words. */
function monthsOf(plan, now) {
  const Y0 = now.getMonth() > 3 || (now.getMonth() === 3 && now.getDate() >= 6) ? now.getFullYear() : now.getFullYear() - 1;
  const today = dayOf(now);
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

/** Every step of the plan's pages, read without a run (tests/helpers/planReadings.js), with the partner in the list. */
function stepsOf(plan, partner, now) {
  const list = [plan, ...(partner ? [partner] : [])].map((p) => ({ plan: p, newer: false, failed: false }));
  const out = {};
  for (const step of STEPS) out['step ' + (step || 'home')] = safe(() => plain(planReadingsOf(list, plan.id, step, { today: dayOf(now), source: 'account' })));
  return out;
}

/** The Household tab's year rows and its split, on both plans' settings as read. */
function householdOf(plan, partner, now) {
  if (!partner) return null;
  return safe(() => {
    const a = effectiveStressSettings(plan, { now }), b = effectiveStressSettings(partner, { now });
    const split = householdDrawSplit({ settings: a, name: 'A' }, { settings: b, name: 'B' }, { now });
    const { settings, ...rest } = split; void settings;
    return plain({ timeline: householdIncomeTimeline(a, b, null, now), split: rest });
  });
}

async function readingsOf(plan, now, partner = null) {
  const r = await readingsNow(plan, now);
  return stamp({ ...r, document: plan.planDocument ? safe(() => textOf(planDocumentHtml(plan.planDocument, {}))) : null, months: monthsOf(plan, now), table: tableOf(plan, now),
    ...stepsOf(plan, partner, now), household: householdOf(plan, partner, now),
    life: safe(() => plain(lifeTimelineOf(plan, { now, settings: effectiveStressSettings(plan, { now }) }))), lifeOwn: safe(() => plain(lifeTimelineOf(plan, { now }))),
    record: plain(plan.decisionTool && plan.decisionTool.planOfRecord ? plan.decisionTool.planOfRecord.drawdown : null) });
}
const alexWith = ({ isa, taxable = 0 }) => { const d = alexStopDraft({ isa }); d.stressTool.settings.taxableStart = taxable; return asReadOn(d, ALEX_STOP_OPEN); };

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const KIM_TAKE = Object.freeze({ monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' });

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  const byId = {};
  const raws = readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x)).map((f) => ({ f, plan: asRead(read(join(plans, f))) }));
  for (const x of raws) byId[x.plan.id] = x.plan;
  for (const x of raws) out.push({ name: 'corpus ' + x.f, plan: x.plan, now: NOW, partner: x.plan.household && x.plan.household.partnerScenarioId ? byId[x.plan.household.partnerScenarioId] || null : null });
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
  out.push({ name: 'kim locked again in December', plan: lockKim(kimBeforeLock()).plan, now: KIM_LOCK });
  out.push({ name: 'jo, nothing kept', plan: joTakePlan({ kept: false }), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept', plan: joTakePlan(), now: JO_TAKE_NOW });
  out.push({ name: 'jo on the rotation, a lump sum expected', plan: joPlan(), now: JO_OPEN });
  out.push({ name: 'pat in her plan’s last tax year', plan: patEndedPlan({ years: 27 }), now: NOW });
  out.push({ name: 'pat past her plan’s last tax year', plan: patEndedPlan(), now: NOW });
  out.push({ name: 'alex from the stop, an ISA that pays every closed year, Pots & Valves', plan: alexWith({ isa: 98000 }), now: ALEX_STOP_OPEN });
  out.push({ name: 'alex from the stop, a taxable account and an ISA, Pots & Valves', plan: alexWith({ isa: 60000, taxable: 40000 }), now: ALEX_STOP_OPEN });
  out.push({ name: 'robin, the State Pension date as saved', plan: robinPlan({ spStartDate: ROBIN_SAVED_SP }), now: ROBIN_OPEN });
  out.push({ name: 'robin, the State Pension date put right after the age was saved', plan: robinPlan(), now: ROBIN_OPEN });
  const SAM_ONCE = new Date(2028, 3, 25, 12), SAM_AGAIN = new Date(2031, 3, 25, 12);
  out.push({ name: 'sam locked once, 2028-04-25', plan: samPlan(SAM_ONCE, { relock: null }), now: SAM_ONCE });
  out.push({ name: 'sam locked again, 2031-04-25', plan: samPlan(SAM_AGAIN), now: SAM_AGAIN });
  const C = robinCouple();
  out.push({ name: 'robin and lee, robin’s plan', plan: C.robin, partner: C.lee, now: ROBIN_OPEN });
  out.push({ name: 'robin and lee, lee’s plan', plan: C.lee, partner: C.robin, now: ROBIN_OPEN });
  return out;
}

const FIXTURE = 'tests/fixtures/ageEverywhere-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The readings that move, by plan, each with why. Only the plans whose saved copy of the first year's age is a year behind the age
 * worked out from the plan's age move (Pat, 64 saved and 65 worked out; Pat at the end of her plan; Kim locked again in December,
 * 64 and 65; Robin with the State Pension date put right, 60 and 61; Sam, 60 and 61), and Lee's Household reading through Robin.
 * Every test already counted from the worked-out age (7.44.0), so no count, no Stress tester page, no From here, no plan document,
 * no plan's month and no year table moves. What moves is what read the saved copy:
 *  - (steps) the plan's pages read without a run: the length line says the age the test runs to ("36 years, to age 96" is now
 *    "36 years, to age 97" for Robin; Pat at the end of her plan, the age it runs to one on), and the listing of a State
 *    Pension with no date (a choice not set on these plans) names the tax year the runs would start it in from the worked-out age
 *    (Pat 2029/30 now 2028/29, the tax year her State Pension date falls in; Robin 2033/34 now 2032/33: 67 less 61); the Review's
 *    "Try the bad years" is filed under the settings as read, so its key moves and a row kept for these plans is run again once.
 *  - (life) the life line counts from the worked-out age: Pat 64 to 92 is now 65 to 93 ("Your plan is tested to 93."), Robin 61
 *    to 97, Kim 65 to 93, Sam from 61 (was 60), every stretch with them; with no settings handed in it reads the same (lifeOwn).
 *  - (household) on the Household tab Robin is 61 this tax year (was 60), every row's age with it, the State Pension at 68 (was
 *    67: 10 January 2034, the birthday the plan knows), the first income step from 61; the split's fingerprint with them (a
 *    "Keep things as they are" kept for this couple is asked again once). No pound moves.
 */
/**
 *  - (record) (3) a lock made in this file keeps the count's rows for the years before the pension opens (yearTable.js
 *    closedPaidOf, the year table's reader): Alex from the stop, locked on 14 September 2026, keeps 2027/28 £21,251 from his ISA
 *    with £36,596 at its start (was £21,151 and £36,244), and 2028/29 £15,959 (was £15,546). No other plan's kept rows move.
 */
const RECORD = '(3) a new lock keeps the count’s rows for the years before the pension opens';
/**
 *  - (months) (4) on Pots & Valves and Buckets in order, a year the plan needs nothing from the pension (a lump sum, the State
 *    Pension and other income, or the money outside the pension before it opens pay it) has its income line, as any other year,
 *    where before it had none: "Your plan’s income for 2029/30 is £31,271 a year before tax, £2,321 a month after tax (with
 *    £10,664 of State Pension, £6,074 of other income and £14,533 from a lump sum). Pots & Valves takes nothing from your pension
 *    this year" (Alex on Pots & Valves). Words only: no count and no other reading moves.
 */
const MONTHS = { months: '(4) a year the pots pay nothing of has its income line' };
const STEP_KEYS = STEPS.map((x) => 'step ' + (x || 'home'));
const AGE = '(1) the settings as read carry the worked-out age: what read the saved copy reads the age every test counts from';
const ageMoves = (extra = []) => Object.fromEntries([...STEP_KEYS, 'life', 'lifeOwn', ...extra].map((k) => [k, AGE]));
const MOVES_BEFORE_LATER_YEARS = withOneBirthdayMoves(Object.freeze({
  'pat without the list': ageMoves(),
  'pat with the list': ageMoves(),
  'kim locked again in December': ageMoves(),
  'pat in her plan’s last tax year': ageMoves(),
  'pat past her plan’s last tax year': ageMoves(),
  'robin, the State Pension date put right after the age was saved': ageMoves(),
  'sam locked once, 2028-04-25': ageMoves(),
  'sam locked again, 2031-04-25': ageMoves(),
  'robin and lee, robin’s plan': ageMoves(['household']),
  'robin and lee, lee’s plan': { household: AGE },
  'alex from the stop, locked': { record: RECORD },
  'corpus 12-lumpy-db-gia.json': MONTHS,
  'stored saved-list.json': MONTHS,
  'walk households-a.json bigsmall 1': MONTHS,
  'alex pots-and-valves': MONTHS,
  'alex buckets-in-order': MONTHS,
  'alex from the stop, a large ISA, Pots & Valves': MONTHS,
  'alex from the stop, an ISA that pays every closed year, Pots & Valves': MONTHS,
  'alex from the stop, a taxable account and an ISA, Pots & Valves': MONTHS
}), { ...onePerPlan(SP_WORDS_PLANS, ['review']), ...onePerPlan(SP_WORDS_PLANS.filter((n) => !/^(pat|robin|sam) /.test(n)), ['review', 'life', 'lifeOwn', 'step income']), ...onePerPlan(SAVER_PLANS, ['review', 'life', 'lifeOwn', 'step income', 'step home', 'step lasts', 'step saving']) });

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['pat with the list', 'kim', 'kim, what she takes kept']);

if (process.env.UPDATE_AGE_EVERYWHERE_BEFORE === '1' || process.env.AGE_EVERYWHERE_RAW) {
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now, c.partner || null); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_AGE_EVERYWHERE_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.AGE_EVERYWHERE_RAW) writeFileSync(process.env.AGE_EVERYWHERE_RAW, JSON.stringify(raw, null, 1) + '\n');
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
        const now = digestsOf(await readingsOf(c.plan, c.now, c.partner || null));
        const b = BEFORE[c.name];
        const moved = Object.keys(now).filter((k) => now[k] !== b[k]).sort();
        expect(moved, c.name).toEqual(Object.keys((MOVES[c.name] || {})).sort());
      }, 600_000);
    }
  });
}
