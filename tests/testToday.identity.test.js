/**
 * The test today (7.29.0): nothing moves for a plan not yet drawing.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) read on one day, each on its own
 * (no other plan beside it), through the pages 7.29.0 touches: the Review's words, the Stress tester's opening paragraph, the
 * plan document (its "Where you are" and its year by year), the ladder's table, From here as it opens and its first test, the
 * grid "How much risk for how long", the Tools' reading of the plan, the simple view's page and the opening page's next step.
 * tests/fixtures/testToday-before.json holds what 7.28.1's code (commit 646d2018) gave for each, as a digest of each reading
 * (written by this file with UPDATE_TODAY_BEFORE=1 on that tree): the figures stay in the fixtures they are read from.
 *
 *   - a plan not yet drawing (still saving, its first day ahead, closed, or with nothing to run on): every reading identical,
 *     but the ladder's table where named in DOC_MOVED below, with why;
 *   - a plan in its drawing years: tested from today, so its readings may move (tests/testToday.test.js holds what they say).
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
import { effectiveStressSettings, whereAmIFor } from '../src/services/PlanReading.js';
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
import { planDocumentHtml, whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { ladderScheduleHtml } from '../src/ui/ladderScheduleView.js';
import { gridFor } from '../src/answers/plan/riskLengthRun.js';
import { boughtBasis } from '../src/answers/plan/boughtRun.js';
import { planPage } from '../src/answers/plan/read.js';
import { homeBannerOf } from '../src/ui/homeBannerUi.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';
import { bannerAsBefore } from './helpers/headlineBefore.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const TODAY = '2026-12-11';
const MC = 60, STRIDE = 36;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const safe = async (fn) => { try { return await fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };

/** Every made-up plan under tests/ (as tests/heldToday.identity.test.js gathers them). */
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
    runInWorker: async (type, payload) => { const p = build(payload.settings); return plainRun({ p, r: stressTestStrategy(payload.settings.strategyId, p) }); },
    refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
  });
  await win.resetFromHereUI();
  const v = (id) => doc.getElementById(id).value;
  const boxes = { pot: v('fhPot'), isa: v('fhIsa'), years: v('fhYears'), amount: v('fhAmount'), mode: v('fhIncomeMode'), note: doc.getElementById('fhStartNote').textContent };
  await win.runFromHereUI();
  return { boxes, result: text(doc.getElementById('fromHereResults').innerHTML) };
}

/**
 * The Review's text with what the releases after 7.29.0 add to it taken out, each held to its own rule elsewhere: the quiet
 * links to the facts card on a locked plan ("Not right? You can put it right.", src/ui/factReviewView.js;
 * (7.32.0) the link "Not right? You can say what you hold." to the card on Settings is taken out the same way (tests/heldSay.test.js).
 * tests/factsUnderLock.identity.test.js) and the two closed lines on a gilt ladder way ("What you take from your pension",
 * "Try a sale after a fall": [data-rv-take], [data-rv-try]; tests/whatYouTake.identity.slow.test.js).
 */
function unlinkedText(html) {
  const d = new JSDOM('<div id="b">' + String(html || '').replace(/\s*<a [^>]*data-(?:fact|held)-link[^>]*>[^<]*<\/a>/g, '').replace(/<p class="rv-noprint rv-fact-link"[^>]*>\s*<\/p>/g, '') + '</div>').window.document;
  d.querySelectorAll('[data-rv-take], [data-rv-try]').forEach((x) => x.remove());
  return d.getElementById('b').textContent.replace(/\s+/g, ' ');
}

/** Every reading of one plan, read alone, on NOW. */
export async function readingsOf(plan) {
  const ctx = contextFor(plan, { now: NOW });
  const s = await safe(() => effectiveStressSettings(plan, { now: NOW }));
  const doc = plan.planDocument || null;
  return {
    review: await safe(async () => unlinkedText((await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE })).html)),
    stressWords: await safe(() => text(startSummaryHtml(s, { locked: isLocked(plan), atStop: potAtStop(plan, ctx), sp: statePensionOf(plan, ctx), now: NOW, lockedPots: isLocked(plan) && doc ? doc.pots : null }))),
    doc: doc ? await safe(() => text(planDocumentHtml(doc, { whereAmI: whereAmIHtml(whereAmIFor(plan, { now: NOW })) }))) : null,
    ladder: doc && doc.strategy && doc.strategy.r && doc.strategy.r.plan ? await safe(() => text(ladderScheduleHtml(doc.strategy.r.plan))) : null,
    fromHere: await safe(() => fromHereOpened(plan)),
    grid: await safe(() => gridFor(plan, { today: TODAY })),
    bought: await safe(() => boughtBasis(plan, { today: TODAY })),
    page: await safe(() => { const pg = planPage([{ plan }], plan.id, 'plan', { today: TODAY }); return pg.found ? { lockedShort: pg.lockedShort, stageKey: pg.stageKey } : null; }),
    // (F2) the walk-through's ✕ now puts it away for good: put back as it was, so the rest of the headline is checked as before
    banner: await safe(() => bannerAsBefore(homeBannerOf([{ plan }], plan.id, { today: TODAY })))
  };
}

const FIXTURE = 'tests/fixtures/testToday-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

if (process.env.UPDATE_TODAY_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan', async () => {
      const out = {};
      for (const c of CASES) out[c.name] = digestsOf(await readingsOf(c.plan));
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 900_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  const TODAY_READER = '../src/reading/' + 'testToday.js';   // not on 7.28.1's tree, where this file writes the digests
  const { testTodayOf } = await import(/* @vite-ignore */ TODAY_READER);
  const drawing = (plan) => { try { return testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build }).drawing; } catch { return false; } };

  /**
   * A plan not yet drawing whose plan document reads differently, each with why: the document's year by year now accounts for
   * the rotation's later years, and a ladder's table adds up to its price. Only the readings named may move.
   */
  const PRICE_ROW = 'its ladder was priced by an earlier version with a small sum in its price that no year carries: the table now shows it on a row of its own, so "Total today" is the price every sentence says';
  // (7.32.0, the Decision tool's figures) what was taken this tax year said under its one label, "Income this tax year
  // before tax", with what it is made of (src/reading/takenThisYear.js): the words of the Review and the plan document move, not their figures
  const TAKEN = 'the Review and the plan document\'s "Where you are" say what was taken this tax year as "Income this tax year before tax", with what it is made of; the figures are the same';
  const SETUP = 'the Review says which figure of the month this tax year was set up at is from the pension before tax and which after tax';
  const POTS_TESTED = 'the plan document of a way that holds pots says the pots it was tested on, not priced on; its Strategy section names no shopping list; its saving section says the pot it was locked with, not "today"';
  // (F1b) the Review's header says the stage the plan's chip says: every plan still saving
  const withStage = (m) => { for (const n of F1B.STAGE_SAVERS) m[n] = m[n] ? { why: m[n].why + '; ' + F1B.STAGE, readings: [...new Set([...m[n].readings, 'review'])] } : { why: F1B.STAGE, readings: ['review'] }; return m; };
  const DOC_MOVED = Object.freeze(withStage({
    'corpus 20-locked-start-after-stop.json': { why: PRICE_ROW + '; ' + TAKEN, readings: ['ladder', 'review', 'doc'] },
    'stored locked-ladder-before-kept-yield.json': { why: PRICE_ROW + '; ' + TAKEN, readings: ['ladder', 'review', 'doc'] },
    'corpus 18-moved-to-new-plan.json': { why: TAKEN, readings: ['review', 'doc'] },
    'corpus 19-back-to-work.json': { why: TAKEN, readings: ['review', 'doc'] },
    'stored closed.json': { why: TAKEN, readings: ['review', 'doc'] },
    // (F2) the Review's line for the month this tax year was set up at says which figure is from the pension before tax and
    // which after tax; the figures are the same
    'corpus 06-pre-6.4-no-timing.json': { why: SETUP, readings: ['review'] },
    'corpus 08-dotted-keys.json': { why: SETUP, readings: ['review'] },
    'stored locked-before-charges.json': { why: SETUP, readings: ['review'] },
    // (the lock on what is held, round 2) a Pots & Valves saver's document: its pots are "tested on" (nothing is priced on a
    // way that holds pots), its Strategy section names no shopping list it does not show, and its saving section says the pot
    // it was written with "when the plan was locked", not "today"; words only, nothing stored moves
    'corpus 05-saver-committed.json': { why: POTS_TESTED, readings: ['doc'] },
    'stored saver-from-answer.json': { why: POTS_TESTED, readings: ['doc'] }
  }));

  describe('the corpus', () => {
    it('every plan here was read on 7.28.1 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
    it('it holds plans not yet drawing and plans in their drawing years', () => {
      const n = CASES.filter((c) => drawing(c.plan)).length;
      expect(n).toBeGreaterThanOrEqual(5);
      expect(CASES.length - n).toBeGreaterThanOrEqual(5);
    });
  });

  /** (F2) What moves on a plan whose months to the stop are not whole years (tests/helpers/partYearMoves.js): built on the pot at the stop. */
  const PY_MOVES = ['review', 'stressWords', 'fromHere'];
  describe('a plan not yet drawing reads exactly as 7.28.1 read it, on every page this release touches', () => {
    for (const c of CASES) {
      if (drawing(c.plan)) continue;
      it(c.name + (DOC_MOVED[c.name] ? ' (moves: ' + DOC_MOVED[c.name].why + ')' : ''), async () => {
        const now = digestsOf(await readingsOf(c.plan));
        const was = { ...BEFORE[c.name] };
        if (DOC_MOVED[c.name]) for (const k of DOC_MOVED[c.name].readings) { expect(now[k], k + ' moves').not.toBe(was[k]); was[k] = now[k]; }
        // (F2) a saver whose months to the stop are not whole years: only what is built on the pot at the stop moves
        if (partYearOf(c.plan, NOW)) { onlyStopPotMoves(expect, now, was, PY_MOVES); return; }
        expect(now).toEqual(was);
      }, 300_000);
    }
  });
}
