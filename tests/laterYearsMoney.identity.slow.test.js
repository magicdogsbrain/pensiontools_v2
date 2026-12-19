/**
 * This round (a gilt ladder tested on what is held: a year whose own money runs short is paid from the money held for later
 * years; a sold year's surplus counted once after a sale on a fall): what moves and what does not.
 *
 * Every made-up plan of tests/birthdayAndBox.identity.slow.test.js (the plan corpus, the stored shapes, the walks' households and
 * the made-up people of the earlier rounds), each read on its day through the same pages as that file (tests/helpers/pageReadings.js:
 * the Review, the Stress tester's answer, its opening, the plan document's lead, From here and the Stress tester's ladder
 * section with "What you hold, year by year"; the plan document; the one reader of the plan's month; the Pots & Valves year table;
 * every step of the plan's pages; the Household tab; the life line; This period's card and the box for what you take).
 * tests/fixtures/laterYearsMoney-before.json holds what the code before this change gave (4b76591c, 7.46.0), as a digest of each
 * reading (written by this file with UPDATE_LATER_YEARS_BEFORE=1 on a `git archive` copy of that tree, with this file copied in).
 * Only what is named moves (MOVES). Every person and figure is made up.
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
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';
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
import { takeOfYear, takeLeadWords } from '../src/reading/takeFromPension.js';
import { takeStepHtml, takeBoxOf, takeChoiceOf, keepOfChoice } from '../src/ui/takeBox.js';
import * as PM from '../src/reading/planMonth.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { ladderMonthContextOf } from '../src/reading/planMonth.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { samBornPlan, SAM_BORN_OPEN } from './helpers/samBirthday.js';
import { joLadderPlan, JO_LADDER_BEFORE, JO_LADDER_AFTER } from './helpers/joLadderOpens.js';

// a plan locked inside this test is stamped with today's engine version and app version, which its pages say: read as the
// base's (engine 6.52.0, app 7.46.0), in every form the document prints them
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.52.0)').split('engine ' + ENGINE_VERSION).join('engine 6.52.0')
  .split('v' + ENGINE_VERSION + ' (app v').join('v6.52.0 (app v').split('v' + VERSION).join('v7.46.0'));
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

const LADDER_WAYS = ['full-il-gilt', 'gilt-rotation'];
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const textOfHtml = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
/** This period's card: what is taken this tax year (the one reader), the income step a ladder's card says, the ladder's position. */
function cardOf(plan, now) {
  const today = dayOf(now);
  const Y = now.getMonth() > 3 || (now.getMonth() === 3 && now.getDate() >= 6) ? now.getFullYear() : now.getFullYear() - 1;
  const t = safe(() => takeOfYear({ plan, today }));
  const g = (v) => '£' + Math.round(v).toLocaleString('en-GB');
  const step = t && !t.threw && t.planYear && Number.isFinite(+t.planYear.monthly) ? safe(() => textOfHtml(takeStepHtml(t, g))) : null;
  const sid = plan && plan.stressTool && plan.stressTool.settings && plan.stressTool.settings.strategyId;
  let ladder = null;
  if (LADDER_WAYS.includes(sid)) {
    ladder = safe(() => {
      const L = isLocked(plan) && plan.planDocument ? documentLadder(plan.planDocument, sid) : (() => {
        const build = (x) => enginePlanOf({ settings: x, now: now.toISOString() });
        const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: build });
        const r = stressTestStrategy('full-il-gilt', build(T.settings));
        return r && r.plan;
      })();
      if (!L) return null;
      const month = ladderMonthContextOf(plan, Y, { now });
      const history = plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
      return plain(ladderPosition(L, { today: now, ...(month ? { month } : {}), records: history }));
    });
  }
  return { take: plain(t), step, ladder };
}

/** The box for what you take, as src/ui/takeBoxUi.js fills it, and what a sum £137 above what it is filled with offers and keeps. */
function boxOf(plan, now) {
  return safe(() => {
    const t = takeOfYear({ plan, today: dayOf(now) });
    if (!t) return null;
    // (src/ui/takeBoxUi.js takeLeadFor) the way's facts where the tree has them (src/reading/planMonth.js wayOfPlan)
    const facts = typeof PM.wayOfPlan === 'function' ? PM.wayOfPlan(plan) : {};
    const lead = { taxYear: t.taxYear, ...takeLeadWords(t), planYear: t.planYear || null, monthly: t.monthly, from: t.from, kept: t.kept || null, lastTaxYear: 2060, ...facts };
    const box = takeBoxOf(lead);
    const other = String((box && box.value != null ? box.value : 0) + 137);
    // what the box says and does; the way's facts it carries (wayName, counts, tries: tests/takeBoxCounts.test.js) left out
    const said = box ? (({ wayName, counts, tries, ...rest }) => (void wayName, void counts, void tries, rest))(box) : null;
    return plain({ box: said, choice: box ? takeChoiceOf(box, other) : null, keep: box ? keepOfChoice(box, other, 'now') : null });
  });
}

async function readingsOf(plan, now, partner = null) {
  const r = await readingsNow(plan, now);
  return stamp({ ...r, document: plan.planDocument ? safe(() => textOf(planDocumentHtml(plan.planDocument, {}))) : null, months: monthsOf(plan, now), table: tableOf(plan, now),
    ...stepsOf(plan, partner, now), household: householdOf(plan, partner, now),
    life: safe(() => plain(lifeTimelineOf(plan, { now, settings: effectiveStressSettings(plan, { now }) }))), lifeOwn: safe(() => plain(lifeTimelineOf(plan, { now }))),
    record: plain(plan.decisionTool && plan.decisionTool.planOfRecord ? plan.decisionTool.planOfRecord.drawdown : null), card: cardOf(plan, now), box: boxOf(plan, now) });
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
  out.push({ name: 'sam, born in a year the timetable moves the State Pension age by months', plan: samBornPlan(), now: SAM_BORN_OPEN });
  out.push({ name: 'jo on a gilt ladder, June of the tax year the pension opens in October', plan: joLadderPlan(JO_LADDER_BEFORE), now: JO_LADDER_BEFORE });
  out.push({ name: 'jo on a gilt ladder, November of the tax year the pension opened in October', plan: joLadderPlan(JO_LADDER_AFTER), now: JO_LADDER_AFTER });
  return out;
}

const FIXTURE = 'tests/fixtures/laterYearsMoney-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The readings that move, by plan, each with why (read exactly on the base and on this tree; 60 futures, as these pages run them).
 * Only the plans on a gilt ladder way tested on what is held whose own money runs short in some year move. No other plan, no
 * plan document, no plan's month, no Pots & Valves table, no step, no Household reading, no This period card moves.
 *  - Pat with the list (the rotation, a sale on a fall): (0) alone, 56 of 60 pay in full (it was 59); with (1), 59 of 60 again:
 *    the one that falls short was short only in 2039/40 (£5,877); now it first falls short in 2049/50 and stays short (about
 *    £6,187 a year), and "In 3 of the 59 that pay in full, a year’s own money ran short and money held for later years paid it:
 *    first at age 81, £6,077 at most in the middle one. The test counts that year as paid; it leaves less for the later years."
 *    Real history: 5 of 1,482 stretches fall short (it was 16); the Review's sureness levels 105%/106%/110% of the plan's income
 *    (they were 102%/104%/108%) and its what-if rows; the ladder table's "first falls short in a year that sells nothing" (it said
 *    "something"). The plan's month, its document and what is left at the end in the middle future (£266,000) do not move.
 *  - Kim (the rotation; her years before her first gilt need more than her other holdings): 43 of 60 pay in full (it was 1),
 *    "In 42 of the 43 that pay in full, … first at age 61, £30,849 at most in the middle one."; the 17 that fall short first fall
 *    short between 2050/51 and 2057/58 (before, 59 fell short from 2027/28); real history 238 of 1,434 (it was 1,404); typically
 *    left at 92 £17,000 (it was £36,000); the Review's sureness levels and what-if rows; the table "What you hold, year by year"
 *    gains its column "From money held for later years" (2028/29, 2031/32, 2035/36, 2041/42), and under it the years before her
 *    first gilt say £26,239 "is taken early from money held for later years … That leaves less for the later years, and they are
 *    still paid in full." where it said that sum was not paid.
 *  - Kim, what she takes kept: 53 of 60 pay in full (it was 46), "In 20 of the 53 that pay in full, … first at age 62, £3,549 at
 *    most in the middle one."; the 7 that fall short first fall short between 2052/53 and 2057/58 (13 were short only in 2028/29);
 *    real history 16 of 1,434 (it was 256); the table's "0 first fall short in a year that sells something" (it was 13).
 *  - Pat without the list and Jo on the rotation: the count and every page but the Review stand; the Review's what-if rows with a
 *    higher income move, and Pat's sureness levels (Pat: "Spending 10% more" 80.0%, it was 68.3%, and 106%/108%/110% of the
 *    plan's income, they were 105%/105%/109%; Jo: 16.7%, it was 0%), as more of those futures are paid from money held for later
 *    years. Pat with the list's "Spending 10% more" is 71.7% (it was 60.0%).
 */
export const MOVES = Object.freeze(withLaterYearsMoves({}));

if (process.env.UPDATE_LATER_YEARS_BEFORE === '1' || process.env.LATER_YEARS_RAW) {
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now, c.partner || null); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_LATER_YEARS_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.LATER_YEARS_RAW) writeFileSync(process.env.LATER_YEARS_RAW, JSON.stringify(raw, null, 1) + '\n');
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
