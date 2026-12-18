/**
 * The gold and trend a month record keeps are part of the pension (DrawingPot.recordPensionOf): nothing else moves.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) and Alex (tests/helpers/alexPots.js,
 * on both ways) read on one day, each on its own, through every page that says the pension or the test from today: the
 * Review's words, This period, the Stress tester's answer and its opening paragraph, the plan document's today lead, From here
 * as it opens and its first test, the where-you-are strip's pot words, the Living-on-it boxes, the pots a close carries, and the
 * readings under them (what is held today, the pots as last recorded, the records' pension figures).
 * tests/fixtures/sleeveInPension-before.json holds what the join before this change gave for each (rel/7350 at 977398b8), as a
 * digest of each reading, with whether any of its words said "1 pay" or "1 fall" (written by this file with
 * UPDATE_SLEEVE_BEFORE=1 on that tree): the figures stay in the fixtures they are read from.
 *
 *   - a plan with no gold and trend in its records, tested from today on the plan's own figures, whose counts never come to
 *     one future: every reading identical;
 *   - the plans named in MOVES, each with why, and only the readings it names. Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share as it was counted when these were written (whole months; the one
// count's moves are held to tests/oneClock.identity.test.js)
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { spDayAgeAsBefore } from './helpers/spDayAgeAsBefore.js';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { reviewPage } from './helpers/joHeld.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';   // (7.36.0) the Review's and the strip's new words, put back
import { thisPeriodPage } from './helpers/thisPeriodPage.js';
import { alexPlan } from './helpers/alexPots.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { statePensionOf } from '../src/reading/statePension.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { installFromHere } from '../src/ui/fromHereUi.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { testTodayLeadHtml, whereAmIPotText } from '../src/ui/components/PlanDocumentView.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { whereAmIFor, potsAsRecordedFor, historyAscending } from '../src/services/PlanReading.js';
import { heldTodayOf } from '../src/services/HeldToday.js';
import { potEntriesOf } from '../src/services/WhatsChanged.js';
import { reviewBoxesOf } from '../src/answers/plan/review.js';
import { closePotsOf } from '../src/services/PlanClose.js';
import { STEPS_PRICES_PLANS, STEPS_PRICES_WHY } from './helpers/stepsPricesMoves.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const TODAY = '2026-12-11';
const MC = 60, STRIDE = 36;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const safe = async (fn) => { try { return await fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const build = (s, now = NOW) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null, now = NOW) => { const p = build(s, now); return plainRun({ p, r: stressTestStrategy(s.strategyId || 'pots-and-valves', held ? { ...p, held } : p) }); };
const textOf = (html) => new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document.getElementById('b').textContent.replace(/\s+/g, ' ').trim();

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, plan: asRead(read(join(plans, f))) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, plan: asRead({ id: f.replace(/\.json$/, ''), ...read(join(v4, f)) }) });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, plan: asRead(p) }); });
  }
  out.push({ name: 'alex pots-and-valves', plan: alexPlan('pots-and-valves') });
  out.push({ name: 'alex buckets-in-order', plan: alexPlan('buckets-in-order') });
  return out;
}

async function fromHereOpened(plan) {
  const dom = new JSDOM('<p id="fhStartNote"></p><select id="fhStrategy"></select><input id="fhPot"><input id="fhIsa"><input id="fhYears"><input id="fhAmount">'
    + '<select id="fhIncomeMode"><option value="flat">flat</option><option value="steps">steps</option></select><div id="fhAmountWrap"></div><div id="fromHereResults"></div><div id="fromHereLadder"></div>');
  const win = dom.window, doc = win.document;
  installFromHere(win, doc, {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], contextFor, todayOf: () => NOW, dayKeyOf, lastsInputOf,
    strategyPlanFor: build, tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, stressTestStrategy, names: STRATEGY_NAMES,
    runInWorker: async (type, payload) => run(payload.settings, payload.held || null),
    refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
  });
  await win.resetFromHereUI();
  const v = (id) => doc.getElementById(id).value;
  const boxes = { pot: v('fhPot'), isa: v('fhIsa'), years: v('fhYears'), amount: v('fhAmount'), mode: v('fhIncomeMode'), note: doc.getElementById('fhStartNote').textContent };
  await win.runFromHereUI();
  return { boxes, result: textOf(doc.getElementById('fromHereResults').innerHTML) };
}

/** Every reading of one plan, read alone, on NOW. */
async function readingsOf(plan) {
  const ctx = contextFor(plan, { now: NOW });
  const T = await safe(() => testTodayOf(plan, ctx, { planOf: build }));
  const drawing = !!(T && T.drawing);
  const doc = plan.planDocument || null;
  const answer = drawing ? await safe(() => testTodayAnswerOf(T, run(T.settings, runWithHeld(T).held || null), { wayName: '' })) : null;
  const s = (() => { try { return lastsInputOf(plan, ctx).settings; } catch { return null; } })();
  return {
    review: await safe(async () => toldAsBefore(textOf((await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE })).html))),
    // (the one-entry round) the block's heading is "Where you stand" now the form is "This period": read as the name it had on the join
    thisPeriod: await safe(async () => { const t = (await thisPeriodPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE })).text; return typeof t === 'string' ? t.replace(/^Where you stand/, 'This period') : t; }),
    stress: answer && !answer.threw ? textOf(answer.html) : answer,
    opening: drawing ? await safe(() => textOf(startSummaryHtml(T.settings, { locked: isLocked(plan), atStop: potAtStop(plan, ctx), sp: statePensionOf(plan, ctx), now: NOW, lockedPots: isLocked(plan) && doc ? doc.pots : null, today: T }))) : null,
    lead: answer && !answer.threw ? textOf(testTodayLeadHtml(answer)) : null,
    fromHere: await safe(() => fromHereOpened(plan)),
    strip: await safe(() => { const w = whereAmIFor(plan, { now: NOW }); return w && w.pot ? toldAsBefore(textOf(whereAmIPotText(w.pot))) : null; }),
    boxes: await safe(() => reviewBoxesOf(plan, { today: TODAY })),
    close: await safe(() => closePotsOf(plan)),
    held: await safe(() => heldTodayOf(plan, { settings: s })),
    recorded: await safe(() => potsAsRecordedFor(plan, { now: NOW })),
    entries: await safe(() => potEntriesOf(historyAscending(plan)))
  };
}

const FIXTURE = 'tests/fixtures/sleeveInPension-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const ONE = /\b1 (pay|fall)\b/;
const wordsOf = (r) => JSON.stringify([r.review, r.thisPeriod, r.stress, r.lead, r.fromHere]);
const digestsOf = (r) => ({ ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)])), one: ONE.test(wordsOf(r)) });

/** Every reading this change can move on a plan whose records keep gold and trend. */
const SLEEVE = Object.freeze(['review', 'thisPeriod', 'stress', 'opening', 'lead', 'fromHere', 'strip', 'boxes', 'close', 'held', 'recorded', 'entries']);

const SLEEVE_WHY = 'a Pots & Valves or Buckets plan whose month records keep gold and trend beside the shares, bonds and cash: the pension now counts them (it was short by them), so every page, and its test from today, says the whole pension';
const ALEX_WHY = SLEEVE_WHY + '; and Alex’s first tax year is now set up as the planner sets it up (the plan’s own first income step, £27,800, not a figure carried from another plan with a year of prices laid on it)';
const ONE_WHY = 'a count of one future is now said as one ("1 pays in full", "1 falls short"), where the join said "1 pay", "1 fall"';
const HELD_WHY = 'tested from today on what is held: This period now reads the one test today (src/reading/testToday.js), on what is held as the Review is, so its count is the Review’s';

/**
 * The plans that move, each with why and which readings (only those may move, and at least one does). A plan moved for a count
 * of one future said the words "1 pay"/"1 fall" on the join (`one`); one moved for This period is tested on what is held.
 */
// (7.36.0, not-fixed item 1, held to tests/planMonthOneFigure.test.js and tests/knownList.identity.test.js)
const MONTH_7360_WHY = 'a gilt ladder with months of this tax year gone by with no record: the Review’s strip says the plan’s month as the year over its twelve payments';
const LISTED_WHY = 'its own list holds gilts, each now counted for the years it pays';
const SP_PAID_WHY = 'a State Pension already being paid is said "has been paid since" on the Review’s life line, with the age it started';
export const MOVES = Object.freeze({
  'alex pots-and-valves': { why: ALEX_WHY, readings: SLEEVE, sleeve: true },
  'alex buckets-in-order': { why: ALEX_WHY, readings: SLEEVE, sleeve: true },
  'walk households-a.json same 0': { why: ONE_WHY, readings: ['review', 'stress', 'lead', 'fromHere'], one: true },
  'walk households-a.json same 1': { why: ONE_WHY, readings: ['review', 'stress', 'lead', 'fromHere'], one: true },
  'walk households-a.json unmarried 1': { why: ONE_WHY, readings: ['review', 'fromHere'], one: true },
  'walk savers.json onCourse 0': { why: ONE_WHY, readings: ['review', 'fromHere'], one: true },
  'corpus 03-gilt-ladder-locked.json': { why: HELD_WHY + '; and (a later change of the same release, held to tests/heldList.identity.slow.test.js) ' + LISTED_WHY, readings: ['thisPeriod', 'review', 'stress', 'opening', 'lead', 'fromHere'], held: true },
  'corpus 13-stopped-drawing-since.json': { why: HELD_WHY + '; ' + MONTH_7360_WHY + '; and (a later change of the same release, held to tests/heldList.identity.slow.test.js) ' + LISTED_WHY, readings: ['thisPeriod', 'review', 'stress', 'opening', 'lead', 'fromHere'], held: true },
  'walk households-a.json locked 0': { why: HELD_WHY + '; ' + MONTH_7360_WHY + '; and (a later change of the same release, held to tests/heldList.identity.slow.test.js) ' + LISTED_WHY, readings: ['thisPeriod', 'review', 'stress', 'opening', 'lead', 'fromHere'], held: true },
  'walk households-b.json ladder 1': { why: HELD_WHY + '; ' + MONTH_7360_WHY + '; and (a later change of the same release, held to tests/heldList.identity.slow.test.js) ' + LISTED_WHY, readings: ['thisPeriod', 'review', 'stress', 'opening', 'lead', 'fromHere'], held: true },
  // moved by a later change of the same release (held to tests/knownList.identity.test.js): the Review's life line
  'walk households-a.json apart 0': { why: SP_PAID_WHY, readings: ['review'] },
  'walk households-a.json unmarried 0': { why: SP_PAID_WHY, readings: ['review'] },
  'walk households-a.json single 0': { why: SP_PAID_WHY, readings: ['review'] },
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day
  ...Object.fromEntries(STEPS_PRICES_PLANS.map((n) => [n, { why: STEPS_PRICES_WHY, readings: ['review'] }]))
});

if (process.env.UPDATE_SLEEVE_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan', async () => {
      const out = {};
      for (const c of CASES) out[c.name] = digestsOf(await readingsOf(c.plan));
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 3_600_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  const onHeld = (plan) => { try { return !!testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build }).held; } catch { return false; } };
  const sleeveRecords = (plan) => (plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : []).some((h) => h && h.byClass && +h.byClass.other > 0 && !['full-il-gilt', 'gilt-rotation', 'floor-the-schedule'].includes(h.strategyId));

  describe('the corpus', () => {
    it('every plan here was read on the join too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  });

  describe('a plan reads as on the join, but for what this change names', () => {
    for (const c of CASES) {
      const named = MOVES[c.name];
      it(c.name + (named ? ' (moves: ' + named.why + ')' : ''), async () => {
        const was = BEFORE[c.name];
        // (7.36.0, not-fixed item 3) a saved State Pension date's age on its day said as the join said it (words only)
        const now = digestsOf(spDayAgeAsBefore(c.plan, NOW)(await readingsOf(c.plan)));
        if (named && named.sleeve) expect(sleeveRecords(c.plan), 'its records keep gold and trend').toBe(true);
        if (named && named.one) expect(was.one, 'the join said "1 pay" or "1 fall"').toBe(true);
        if (named && named.held) expect(onHeld(c.plan), 'tested on what is held').toBe(true);
        const moved = Object.keys(now).filter((k) => k !== 'one' && now[k] !== was[k]);
        expect(moved.filter((k) => !(named ? named.readings : []).includes(k)), 'readings that moved and are not named').toEqual([]);
        if (named) expect(moved.length, 'a named plan moves').toBeGreaterThan(0);
        expect(now.one, 'no count of one future is said "1 pay" or "1 fall"').toBe(false);
      }, 300_000);
    }
  });
}
