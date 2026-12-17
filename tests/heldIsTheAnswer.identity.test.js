/**
 * The test today on what is held (7.32.0): nothing else moves.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) read on one day, each on its own,
 * through the pages this release touches: the Review's words, the Stress tester's answer and its opening paragraph, the plan
 * document's "Where you are", and From here as it opens and its first test. tests/fixtures/heldIsTheAnswer-before.json holds
 * what 7.31.0's code (commit 088ecf77) gave for each, as a digest of each reading (written by this file with
 * UPDATE_HELD_BEFORE=1 on that tree): the figures stay in the fixtures they are read from.
 *
 *   - a plan whose test today is not on what is held (not a gilt ladder way, not drawing, still saving, or no dated reading of
 *     the pension by kind): every reading identical;
 *   - a plan whose test today is on what is held: its readings may move, each named in MOVES below with why.
 * How short the futures that fall short are (a new sentence wherever they are counted) is taken out of the readings: it is
 * new on every plan whose way reports it, and tests/heldIsTheAnswer.test.js holds it to the pound.
 * Every person and figure is made up.
 */
import * as F1B from './helpers/oneFigureMoves.js';
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { reviewPage } from './helpers/joHeld.js';
import { takenWordsBefore } from './helpers/takenWordsBefore.js';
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
import { testTodayLeadHtml } from '../src/ui/components/PlanDocumentView.js';
import * as TT from '../src/reading/testToday.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const MC = 60, STRIDE = 36;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const safe = async (fn) => { try { return await fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
// on 7.31.0's tree there is no test on what is held: nothing is laid on the run
const heldOf = (T) => (typeof TT.runWithHeld === 'function' ? TT.runWithHeld(T).held || null : null);
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId || 'pots-and-valves', held ? { ...p, held } : p) }); };
/** Text with the how-short sentences (7.32.0) taken out. */
const HOW_SHORT = '[data-rv-how-short], [data-fh-how-short], [data-test-today-how-short]';
const textOf = (html) => { const d = new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document; d.querySelectorAll(HOW_SHORT).forEach((x) => x.remove()); return d.getElementById('b').textContent.replace(/\s+/g, ' ').trim(); };

/** Every made-up plan under tests/ (as tests/testToday.identity.test.js gathers them). */
function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out.map((x) => ({ ...x, plan: asRead(x.raw) }));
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
  // (F7) a plan drawing now opens on its answer, with the one sentence of where its figures come from after it: that sentence
  // is read apart (held to the test today's own words in tests/drawingYearsTrue.test.js), so the answer itself is compared
  const out = doc.getElementById('fromHereResults');
  const src = out.querySelector('[data-fh-source]');
  if (src) src.remove();
  return { boxes, result: textOf(out.innerHTML) };
}

/** Every reading of one plan, read alone, on NOW. */
export async function readingsOf(plan) {
  const ctx = contextFor(plan, { now: NOW });
  const T = await safe(() => TT.testTodayOf(plan, ctx, { planOf: build }));
  const drawing = !!(T && T.drawing);
  const doc = plan.planDocument || null;
  const answer = drawing ? await safe(() => testTodayAnswerOf(T, run(T.settings, heldOf(T)), { wayName: '' })) : null;
  return {
    // the line of what was taken this tax year back in its earlier words (tests/helpers/takenWordsBefore.js): only its words moved
    review: await safe(async () => takenWordsBefore(textOf((await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE })).html))),
    stress: answer && !answer.threw ? textOf(answer.html) : answer,
    opening: drawing ? await safe(() => textOf(startSummaryHtml(T.settings, { locked: isLocked(plan), atStop: potAtStop(plan, ctx), sp: statePensionOf(plan, ctx), now: NOW, lockedPots: isLocked(plan) && doc ? doc.pots : null, today: T }))) : null,
    lead: answer && !answer.threw ? textOf(testTodayLeadHtml(answer)) : null,
    fromHere: await safe(() => fromHereOpened(plan))
  };
}

const FIXTURE = 'tests/fixtures/heldIsTheAnswer-before.json';
const CASES = corpus();
// a count of one future is said as one from 7.35.0 ("1 pays", "1 falls"): read as the tree these digests came from said it
const asBefore = (t) => t.replace(/\b1 pays\b/g, '1 pay').replace(/\b1 falls\b/g, '1 fall');
const sha = (x) => createHash('sha256').update(asBefore(JSON.stringify(x === undefined ? null : x))).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

if (process.env.UPDATE_HELD_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan', async () => {
      const out = {};
      for (const c of CASES) out[c.name] = digestsOf(await readingsOf(c.plan));
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 1_800_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  const onHeld = (plan) => { try { return !!TT.testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build }).held; } catch { return false; } };

  /**
   * The plans whose test today is on what is held, each with why it moves: a gilt ladder way, drawing, with a dated reading
   * of the pension by kind (a record or a statement). Its answer is now the test on what is held, said so on every page.
   */
  const HELD = 'a gilt ladder way in its drawing years with a record of the pension by kind: its test today is now on what is held, and every page says so';
  const MOVES = Object.freeze(Object.fromEntries(CASES.filter((c) => onHeld(c.plan)).map((c) => [c.name, HELD])));

  describe('the corpus', () => {
    it('every plan here was read on 7.31.0 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
    it('the plans that move: every one is tested on what is held, and they are named', () => {
      // the list as this release reads it (printed so the report can name each)
      console.log('moves on what is held:\n' + Object.keys(MOVES).join('\n'));
      expect(Object.keys(MOVES).length).toBeGreaterThanOrEqual(1);
      expect(CASES.length - Object.keys(MOVES).length).toBeGreaterThanOrEqual(20);
    });
  });

  /**
   * Plans not tested on what is held whose Review reads differently, with the readings and why (the words a person reads put
   * right; every other reading of these plans, and every reading of every other plan, is as 7.31.0 read it).
   */
  const NAMED = {};
  const nameMove = (why, key, names) => { for (const n of names) { NAMED[n] = NAMED[n] || {}; NAMED[n][key] = NAMED[n][key] ? NAMED[n][key] + '; and ' + why : why; } };
  // (F2) the month this tax year was set up at, said with which figure is from the pension before tax and which after tax
  nameMove('the Review says which figure of the month this tax year was set up at is from the pension before tax and which after tax', 'review',
    ['corpus 03-gilt-ladder-locked.json', 'corpus 04-buckets-running.json', 'corpus 06-pre-6.4-no-timing.json', 'corpus 08-dotted-keys.json',
      'corpus 13-stopped-drawing-since.json', 'corpus 20-locked-start-after-stop.json', 'stored locked-before-charges.json',
      'stored locked-ladder-before-kept-yield.json', 'stored locked-with-months.json', 'walk households-a.json locked 0', 'walk households-b.json ladder 1']);
  // (F5) the stop said at the age on the last day of the month work stopped
  nameMove('the life line says the stop at the age on the last day of the month work stopped', 'review', ['corpus 12-lumpy-db-gia.json', 'stored saved-list.json']);
  // (F6) the final-salary pension said with its age, and as paid since then once its year has begun
  nameMove('the life line says the final-salary pension with its age, and as paid since then once its year has begun', 'review', ['walk households-a.json finalsalary 0', 'walk households-a.json home 0']);
  // (F9) what was taken said over the months it counts, named; what you take "the same in pounds each year"
  nameMove('"What has changed" names the months a taking is counted over', 'review',
    ['corpus 03-gilt-ladder-locked.json', 'corpus 04-buckets-running.json', 'corpus 06-pre-6.4-no-timing.json', 'corpus 08-dotted-keys.json',
      'corpus 13-stopped-drawing-since.json', 'corpus 18-moved-to-new-plan.json', 'corpus 19-back-to-work.json', 'corpus 20-locked-start-after-stop.json',
      'stored closed.json', 'stored locked-before-charges.json', 'stored locked-ladder-before-kept-yield.json', 'stored locked-with-months.json',
      'walk households-a.json locked 0', 'walk households-b.json ladder 1']);
  // (F1c) an age the plan was given and no date saved: its State Pension is counted from the day the plan's count of the
  // person's age reaches it, not from 6 April; the answer, From here and the Review move with it
  const SP_DAY = 'its State Pension (an age given, no date saved) is counted from the day the plan\'s count of the person\'s age reaches it, not from 6 April';
  for (const k of ['review', 'opening', 'fromHere']) nameMove(SP_DAY, k, ['corpus 11-guest-demo.json']);

  // (F1b) the income step names the prices it is in, in the same words on every page
  nameMove(F1B.PRICES, 'review', F1B.PRICES_ALL);
  // (F1b) a plan read as what is held, dated before today, is priced from today: the payments left in today's tax year
  nameMove(F1B.PAYMENTS, 'fromHere', F1B.PAYMENTS_HELD);
  // (F1b) the Review's header says the stage the plan's chip says
  nameMove(F1B.STAGE, 'review', F1B.STAGE_SAVERS);
  for (const k of ['lead', 'opening', 'stress']) nameMove(F1B.PAYMENTS, k, ['corpus 18-moved-to-new-plan-next.json', 'stored successor.json']);

  /** (F2) What moves on a plan whose months to the stop are not whole years (tests/helpers/partYearMoves.js): built on the pot at the stop. */
  const PY_MOVES = ['review', 'stressWords', 'fromHere'];
  describe('a plan whose test today is not on what is held reads exactly as 7.31.0 read it', () => {
    for (const c of CASES) {
      if (MOVES[c.name]) continue;
      const named = NAMED[c.name] || {};
      it(c.name + (Object.keys(named).length ? ' (moves: ' + Object.entries(named).map(([k, v]) => k + ', ' + v).join('; ') + ')' : ''), async () => {
        const now = digestsOf(await readingsOf(c.plan));
        const was = { ...BEFORE[c.name] };
        for (const k of Object.keys(named)) { expect(now[k], k + ' moves').not.toBe(was[k]); was[k] = now[k]; }
        // (F2) a saver whose months to the stop are not whole years: only what is built on the pot at the stop moves
        if (partYearOf(c.plan, NOW)) { onlyStopPotMoves(expect, now, was, PY_MOVES); return; }
        expect(now).toEqual(was);
      }, 300_000);
    }
  });

  describe('a plan tested on what is held moves, and says why', () => {
    for (const c of CASES) {
      if (!MOVES[c.name]) continue;
      it(c.name + ' (moves: ' + MOVES[c.name] + ')', async () => {
        const R = await readingsOf(c.plan);
        expect(R.stress).toMatch(/On what you hold today|Tested on what you hold/);
        expect(digestsOf(R).stress).not.toBe(BEFORE[c.name].stress);
      }, 300_000);
    }
  });
}
