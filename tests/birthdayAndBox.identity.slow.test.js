/**
 * This round (one birthday; the ladder card in the tax year a pension opens part-way; the box for what you take, the same on
 * every way): what moves and what does not.
 *
 * Every made-up plan of tests/ageEverywhere.identity.slow.test.js (the plan corpus, the stored shapes, the walks' households and
 * the made-up people of the earlier rounds), and this round's made-up people (Sam, born in a year the State Pension timetable
 * moves the age by months; Jo on a gilt ladder in the tax year the pension opens part-way), each read on its day through the
 * same pages as that file (tests/helpers/pageReadings.js, the plan document, the one reader of the plan's month, the Pots &
 * Valves year table, every step of the plan's pages, the Household tab, the life line, the year figures kept from a lock), and,
 * new here, This period's card: what is taken this tax year by the one reader (takeOfYear) with the income step said on a gilt
 * ladder's card (ui/takeBox.js takeStepHtml), and the ladder's position (LadderPosition.ladderPosition, with the month's context
 * and the records) on a gilt ladder; and the box for what you take on This period (ui/takeBox.js takeBoxOf on takeLeadFor's
 * answer, what a sum £137 above it offers, and what "from now on" would keep). tests/fixtures/birthdayAndBox-before.json holds what the code before this change gave
 * (ad6abef1, 7.45.0), as a digest of each reading (written by this file with UPDATE_BIRTHDAY_AND_BOX_BEFORE=1 on a `git archive`
 * copy of that tree, with this file and this round's helpers copied in). Only what is named moves (MOVES). Every person and
 * figure is made up.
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
import { takeOfYear, takeLeadWords } from '../src/reading/takeFromPension.js';
import { takeStepHtml, takeBoxOf, takeChoiceOf, keepOfChoice } from '../src/ui/takeBox.js';
import * as PM from '../src/reading/planMonth.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { ladderMonthContextOf } from '../src/reading/planMonth.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { samBornPlan, SAM_BORN_OPEN } from './helpers/samBirthday.js';
import { joLadderPlan, JO_LADDER_BEFORE, JO_LADDER_AFTER } from './helpers/joLadderOpens.js';
import { withLaterYearsMoves } from './helpers/laterYearsMoves.js';

// a plan locked inside this test is stamped with today's engine version and app version, which its pages say: read as the
// base's (engine 6.51.0, app 7.45.0), in every form the document prints them
const stamp = (x) => JSON.parse(JSON.stringify(x).split('(engine ' + ENGINE_VERSION + ')').join('(engine 6.51.0)').split('engine ' + ENGINE_VERSION).join('engine 6.51.0')
  .split('v' + ENGINE_VERSION + ' (app v').join('v6.51.0 (app v').split('v' + VERSION).join('v7.45.0'));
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

const FIXTURE = 'tests/fixtures/birthdayAndBox-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The readings that move, by plan, each with why.
 *
 * (1) One birthday (PlanTiming.birthdayOf / bornOf, the one reader; StatePensionStart reads it). Before, the State Pension's
 * words ("the age on its day", the age by law) counted the birthday as the day the age was given, while every age in the plan
 * counted it from the State Pension date. On every plan whose State Pension date is not on the day its age was given, the age
 * said on that date moves to the age every other line of the plan counts:
 *  - (SP_WORDS) the Review's life line and the life line ("Your State Pension starts at 66 and 7 months (14 March 2032)" is now
 *    "… at 67 (14 March 2032)" on fixture 02; "… has been paid since …" likewise), and Settings' income line's `ageWords`. Words
 *    only: no count, no figure, no other page moves.
 *  - (SP_SAVER) the same, and on a plan still saving, the State Pension age the quick saving answer is handed ("67 and 9
 *    months" is now 68 on fixture 05: the age on 22 February 2046 by the plan's birthday), so the Saving tab's answer counts the
 *    State Pension from the day every test of the plan counts it from, on the Saving tab, "Are you paying in enough?" and
 *    "How long it lasts" (the stored answer is filed under the inputs, so it is worked out again once).
 *  - (SP_PAST) Pat past her plan's last tax year: the life line and the income line only (no Review there).
 *  - (BORN) Sam, born 15 January 1961 (tests/helpers/samBirthday.js): the timetable turns that birth date into the State
 *    Pension date saved, 15 November 2027 (66 and 10 months), so the birthday is 15 January, not 15 November: Sam is 66 in
 *    2026/27, not 65. Every age on every page moves on one (the year table and the spending chart, the test's "from age 66 to
 *    96" and "to age 96", the plan's steps from 66, the Household estate's age), the age on the State Pension date is "66 and
 *    10 months" (was "65 and 11 months") and the plan is tested to 96 (30 years from 66; was 95). The count does not move: of 60
 *    futures every one pays in full for all 30 years, before and after, and the pounds left at the end are the same.
 */
// (2) The tax year a pension opens part-way, on a gilt ladder (tests/ladderOpens.test.js, hand-worked): This period's card says
// the year from the pension as the one reader gives it. On 15 June 2027 Jo's ladder owed £20,000 (£2,000 × the ten months to
// come) "for the 10 months to 5 April 2028"; now £12,000, six payments of £2,000 "for the 6 months from October 2027 to 5 April
// 2028", the four before paid from money outside the pension (£8,000); the cash years' need with it; the income step "from your
// pension £14,400 + from money outside your pension before it opens £9,600 a year" (it said £24,000 from the pension). In
// November, the pension open, nothing moves; nor on any plan whose pension is open all year.
const OPENS = { card: '(2) the tax year the pension opens part-way: the ladder’s year from the pension over the months it is open, and the income step in pounds for the months, each with its months' };
const STEP_KEYS = STEPS.map((x) => 'step ' + (x || 'home'));
const SP = '(1) one birthday: the State Pension’s age on its day is counted from the birthday every age in the plan reads';
const SP_WORDS = { review: SP, life: SP, lifeOwn: SP, 'step income': SP };
const SP_SAVER = { ...SP_WORDS, 'step home': SP, 'step lasts': SP, 'step saving': SP };
const SP_PAST = { life: SP, lifeOwn: SP, 'step income': SP };
const BORN_WHY = '(1) one birthday: the timetable’s birth date gives Sam a January birthday, so every age moves on one';
const BORN = Object.fromEntries(['review', 'stress', 'opening', 'fromHere', 'lead', 'table', 'life', 'lifeOwn', ...STEP_KEYS].map((k) => [k, BORN_WHY]));
// (3) the box for what you take, after a person uses it (src/ui/takeBox.js; tests/takeBoxCounts.test.js): on a way whose one test
// does not count a sum kept (every way but the two gilt ladders), a sum typed is this period's record only, in one line, and
// "from now on" keeps nothing; on a way that does not fix the month (every way but the gilt ladders and the scheduled floor) the
// tax year's set-up or the plan's figure is said beside the box, never filled in. Plans on a gilt ladder: as before
const BOX = '(3) the box: on a way whose test does not count a sum kept, a sum typed is this period’s record only, in one line; on a way that does not fix the month, the box is left empty';
const BOX_MOVED = [
  'corpus 01-fresh-default.json',
  'corpus 02-pnv-draft.json',
  'corpus 04-buckets-running.json',
  'corpus 06-pre-6.4-no-timing.json',
  'corpus 08-dotted-keys.json',
  'corpus 09-couple-a.json',
  'corpus 11-guest-demo.json',
  'corpus 12-lumpy-db-gia.json',
  'corpus 18-moved-to-new-plan-next.json',
  'corpus 18-moved-to-new-plan.json',
  'corpus 19-back-to-work.json',
  'stored closed.json',
  'stored linked-a.json',
  'stored locked-before-charges.json',
  'stored locked-with-months.json',
  'stored open-pots-and-valves.json',
  'stored saved-list.json',
  'stored successor.json',
  'walk households-a.json same 0',
  'walk households-a.json same 1',
  'walk households-a.json apart 0',
  'walk households-a.json finalsalary 0',
  'walk households-a.json finalsalary 1',
  'walk households-a.json bigsmall 0',
  'walk households-a.json bigsmall 1',
  'walk households-a.json unmarried 0',
  'walk households-a.json home 0',
  'walk households-a.json home 1',
  'walk households-a.json single 0',
  'walk households-b.json oneDrawing 1',
  'alex pots-and-valves',
  'alex buckets-in-order',
  'alex from the stop, a taxable account and an ISA, Pots & Valves',
  'robin, the State Pension date as saved',
  'robin, the State Pension date put right after the age was saved',
  'robin and lee, robin’s plan',
  'robin and lee, lee’s plan',
  'sam, born in a year the timetable moves the State Pension age by months'
];
const withBox = (moves) => Object.freeze(Object.fromEntries([...new Set([...Object.keys(moves), ...BOX_MOVED])].map((k) => [k, BOX_MOVED.includes(k) ? { ...(moves[k] || {}), box: BOX } : moves[k]])));
const MOVES_BEFORE_LATER_YEARS = withBox({
  'jo on a gilt ladder, June of the tax year the pension opens in October': OPENS,
  'corpus 02-pnv-draft.json': SP_WORDS,
  'corpus 03-gilt-ladder-locked.json': SP_WORDS,
  'corpus 04-buckets-running.json': SP_WORDS,
  'corpus 05-saver-committed.json': SP_SAVER,
  'corpus 07-pre-6.13-flat-params.json': SP_WORDS,
  'corpus 09-couple-a.json': SP_WORDS,
  'corpus 10-couple-b.json': SP_SAVER,
  'corpus 12-lumpy-db-gia.json': SP_WORDS,
  'corpus 13-stopped-drawing-since.json': SP_WORDS,
  'corpus 18-moved-to-new-plan-next.json': SP_WORDS,
  'corpus 18-moved-to-new-plan.json': SP_WORDS,
  'corpus 19-back-to-work-saving.json': SP_SAVER,
  'corpus 19-back-to-work.json': SP_WORDS,
  'corpus 20-locked-start-after-stop.json': SP_WORDS,
  'stored closed.json': SP_WORDS,
  'stored linked-a.json': SP_WORDS,
  'stored linked-b.json': SP_SAVER,
  'stored locked-ladder-before-kept-yield.json': SP_WORDS,
  'stored locked-with-months.json': SP_WORDS,
  'stored open-pots-and-valves.json': SP_WORDS,
  'stored saved-list.json': SP_WORDS,
  'stored saver-from-answer.json': SP_SAVER,
  'stored successor.json': SP_WORDS,
  'walk households-a.json locked 0': SP_WORDS,
  'walk households-a.json locked 1': SP_SAVER,
  'walk households-b.json ladder 0': SP_SAVER,
  'walk households-b.json ladder 1': SP_WORDS,
  'alex pots-and-valves': SP_WORDS,
  'alex buckets-in-order': SP_WORDS,
  'pat without the list': SP_WORDS,
  'pat with the list': SP_WORDS,
  'jo, nothing kept': SP_WORDS,
  'jo, what she takes kept': SP_WORDS,
  'jo on the rotation, a lump sum expected': SP_WORDS,
  'pat in her plan’s last tax year': SP_WORDS,
  'pat past her plan’s last tax year': SP_PAST,
  'robin, the State Pension date put right after the age was saved': SP_WORDS,
  'sam locked once, 2028-04-25': SP_WORDS,
  'sam locked again, 2031-04-25': SP_WORDS,
  'robin and lee, robin’s plan': SP_WORDS,
  'sam, born in a year the timetable moves the State Pension age by months': BORN,
});

// (later years: tests/helpers/laterYearsMoves.js) Pat with the list and Kim on what they hold: a year their own money cannot pay is
// paid from the ladder years held for later, and a sold year's surplus is counted once after a sale; read exactly in
// tests/laterYearsMoney.identity.slow.test.js
export const MOVES = withLaterYearsMoves(MOVES_BEFORE_LATER_YEARS, ['pat with the list', 'kim', 'kim, what she takes kept']);

if (process.env.UPDATE_BIRTHDAY_AND_BOX_BEFORE === '1' || process.env.BIRTHDAY_AND_BOX_RAW) {
  describe('writing the readings of this tree', () => {
    it('every plan', async () => {
      const out = {}, raw = {};
      for (const c of CASES) { const r = await readingsOf(c.plan, c.now, c.partner || null); out[c.name] = digestsOf(r); raw[c.name] = r; }
      if (process.env.UPDATE_BIRTHDAY_AND_BOX_BEFORE === '1') writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
      if (process.env.BIRTHDAY_AND_BOX_RAW) writeFileSync(process.env.BIRTHDAY_AND_BOX_RAW, JSON.stringify(raw, null, 1) + '\n');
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
