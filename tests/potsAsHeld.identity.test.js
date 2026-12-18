/**
 * Pots & Valves and Buckets in order tested on what is held: nothing else moves.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) and Alex
 * (tests/helpers/alexPots.js, on both ways) read on one day, each on its own, through the pages the test today reaches: the
 * Review's words, the Stress tester's answer and its opening paragraph, the plan document's today lead, and From here as it
 * opens and its first test. tests/fixtures/potsAsHeld-before.json holds what the code before this change (main at 2f7f7408,
 * 7.34.0) gave for each, as a digest of each reading (written by this file with UPDATE_POTS_HELD_BEFORE=1 on that tree): the
 * figures stay in the fixtures they are read from.
 *
 *   - a plan whose test today is not on what is held: every reading identical. That is every plan on any other way, every
 *     plan still saving or not drawing, a Pots & Valves or Buckets plan with no dated reading of the pension by kind, and one
 *     whose holdings match its plan's pots within the margin;
 *   - the plans named in MOVES below, each with why: a Pots & Valves or Buckets plan in its drawing years whose dated reading by
 *     kind differs from the plan's pots. Its test today is now on what is held, said so on every page.
 * Every person and figure is made up.
 */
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
import { toldAsBefore } from './helpers/toldAsBefore.js';   // (7.36.0) the Review's and the strip's new words, put back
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
import { testTodayLeadHtml } from '../src/ui/components/PlanDocumentView.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { spDayAgeAsBefore } from './helpers/spDayAgeAsBefore.js';
import { STEPS_PRICES_PLANS, STEPS_PRICES_WHY } from './helpers/stepsPricesMoves.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const MC = 60, STRIDE = 36;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const safe = async (fn) => { try { return await fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId || 'pots-and-valves', held ? { ...p, held } : p) }); };
const textOf = (html) => new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document.getElementById('b').textContent.replace(/\s+/g, ' ').trim();

/** Every made-up plan under tests/ (as tests/heldIsTheAnswer.identity.test.js gathers them), and Alex on both ways. */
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
  return {
    review: await safe(async () => toldAsBefore(textOf((await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE })).html))),
    stress: answer && !answer.threw ? textOf(answer.html) : answer,
    opening: drawing ? await safe(() => textOf(startSummaryHtml(T.settings, { locked: isLocked(plan), atStop: potAtStop(plan, ctx), sp: statePensionOf(plan, ctx), now: NOW, lockedPots: isLocked(plan) && doc ? doc.pots : null, today: T }))) : null,
    lead: answer && !answer.threw ? textOf(testTodayLeadHtml(answer)) : null,
    fromHere: await safe(() => fromHereOpened(plan))
  };
}

const FIXTURE = 'tests/fixtures/potsAsHeld-before.json';
const CASES = corpus();
// a count of one future is said as one from 7.35.0 ("1 pays", "1 falls"): read as the tree these digests came from said it
const asBefore = (t) => t.replace(/\b1 pays\b/g, '1 pay').replace(/\b1 falls\b/g, '1 fall');
const sha = (x) => createHash('sha256').update(asBefore(JSON.stringify(x === undefined ? null : x))).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/**
 * The plans that move, each with why. Every one is a Pots & Valves or Buckets plan in its drawing years whose dated reading of
 * the pension by kind differs from its plan's pots by more than the margin in at least one kind: its test today is now on what
 * is held, and every page says so. Every other plan reads exactly as before.
 */
const HELD = 'drawing on Pots & Valves or Buckets in order, with a dated reading of the pension by kind that differs from the plan’s pots: its test today is now on what is held, and every page says so';
export const MOVES = Object.freeze({
  'alex pots-and-valves': HELD,
  'alex buckets-in-order': HELD
});

/**
 * Readings a later change of the same release moved, by plan, and why: every other reading of these plans is held as before,
 * and the moved one to that change's own identity test (tests/knownList.identity.test.js).
 */
const LISTED = 'a gilt ladder way on what is held whose own list holds gilts: each gilt is counted for the years it pays';
const SP_PAID = 'a State Pension already being paid is said "has been paid since" on the Review’s life line, with the age it started';
// (7.36.0, not-fixed item 1) a gilt ladder whose tax year has months gone by with no record: the plan's month on the Review's
// strip is the year over its twelve payments (tests/planMonthOneFigure.test.js, tests/knownList.identity.test.js)
const MONTH_7360 = 'a gilt ladder with months of this tax year gone by with no record: the strip says the plan’s month as the year over its twelve payments';
export const LATER = Object.freeze({
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day
  ...Object.fromEntries(STEPS_PRICES_PLANS.map((n) => [n, { readings: ['review'], why: STEPS_PRICES_WHY }])),
  'corpus 13-stopped-drawing-since.json': { readings: ['review'], why: MONTH_7360 },
  'walk households-a.json locked 0': { readings: ['review'], why: MONTH_7360 },
  'walk households-b.json ladder 1': { readings: ['review'], why: MONTH_7360 },
  'walk households-a.json apart 0': { readings: ['review'], why: SP_PAID },
  'walk households-a.json unmarried 0': { readings: ['review'], why: SP_PAID },
  'walk households-a.json single 0': { readings: ['review'], why: SP_PAID },
  // (holdings as held) a gilt ladder way on what is held whose list holds gilts: counted gilt by gilt
  // (tests/heldList.identity.slow.test.js names them, with why)
  'corpus 03-gilt-ladder-locked.json': { readings: ['review', 'stress', 'opening', 'lead', 'fromHere'], why: LISTED },
  'corpus 13-stopped-drawing-since.json': { readings: ['review', 'stress', 'opening', 'lead', 'fromHere'], why: LISTED },
  'walk households-a.json locked 0': { readings: ['review', 'stress', 'opening', 'lead', 'fromHere'], why: LISTED },
  'walk households-b.json ladder 1': { readings: ['review', 'stress', 'opening', 'lead', 'fromHere'], why: LISTED }
});
const without = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !keys.includes(k)));

if (process.env.UPDATE_POTS_HELD_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan', async () => {
      const out = {};
      for (const c of CASES) out[c.name] = digestsOf(await readingsOf(c.plan));
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 1_800_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  const onHeld = (plan) => { try { return !!testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build }).held; } catch { return false; } };

  describe('the corpus', () => {
    it('every plan here was read before this change too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
    it('the plans on what is held are exactly the ones named, and every one is on Pots & Valves or Buckets in order', () => {
      const held = CASES.filter((c) => onHeld(c.plan));
      const pots = held.filter((c) => ['pots-and-valves', 'buckets-in-order'].includes(lastsInputOf(c.plan, contextFor(c.plan, { now: NOW })).settings.strategyId || 'pots-and-valves')).map((c) => c.name).sort();
      expect(pots).toEqual(Object.keys(MOVES).sort());
    });
  });

  describe('a plan whose test today is not on what is held reads exactly as before', () => {
    for (const c of CASES) {
      if (MOVES[c.name]) continue;
      const later = LATER[c.name];
      it(c.name + (later ? ' (moved since, ' + later.readings.join(', ') + ': ' + later.why + ')' : ''), async () => {
        // (7.36.0, not-fixed item 3) a saved State Pension date's age said as the code before said it (tests/helpers/spDayAgeAsBefore.js)
        const now = digestsOf(spDayAgeAsBefore(c.plan, NOW)(await readingsOf(c.plan)));
        if (!later) { expect(now).toEqual(BEFORE[c.name]); return; }
        expect(without(now, later.readings)).toEqual(without(BEFORE[c.name], later.readings));
        expect(later.readings.every((k) => now[k] !== BEFORE[c.name][k]), 'a reading named as moved has moved').toBe(true);
      }, 300_000);
    }
  });

  describe('a plan tested on what is held moves, and says why', () => {
    for (const c of CASES) {
      if (!MOVES[c.name]) continue;
      it(c.name + ' (moves: ' + MOVES[c.name] + ')', async () => {
        const R = await readingsOf(c.plan);
        expect(R.stress).toMatch(/^On what you hold today/);
        expect(R.stress).toContain('Tested on what you hold');
        expect(R.lead).toBe(R.stress);
        const now = digestsOf(R);
        for (const k of ['stress', 'lead', 'review', 'opening']) expect(now[k], k).not.toBe(BEFORE[c.name][k]);
      }, 300_000);
    }
  });
}
