/**
 * Every page's reading of one plan on one day, as text (holdings as held): the Review, the Stress tester's answer and opening
 * paragraph, the plan document's today lead, From here as it opens and its first test (as tests/potsAsHeld.identity.test.js
 * reads them), and the Stress tester's ladder section (src/ui/heldYearsView.js stressLadderHtml where it exists; before it, the
 * plan's ladder year by year, as the shell gave it). Made-up plans only.
 */
import { JSDOM } from 'jsdom';
import { reviewPage } from './joHeld.js';
import { contextFor } from '../../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../../src/reading/gather.js';
import { tryStartOf } from '../../src/reading/tryStart.js';
import { potAtStop } from '../../src/reading/atStop.js';
import { statePensionOf } from '../../src/reading/statePension.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../../src/reading/tryIncome.js';
import { dayKeyOf } from '../../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../../src/strategies/stressTest.js';
import { installFromHere } from '../../src/ui/fromHereUi.js';
import { startSummaryHtml } from '../../src/ui/startingPotsWords.js';
import { testTodayAnswerOf } from '../../src/ui/testTodayView.js';
import { testTodayLeadHtml } from '../../src/ui/components/PlanDocumentView.js';
import { testTodayOf, runWithHeld } from '../../src/reading/testToday.js';
import { ladderScheduleHtml } from '../../src/ui/ladderScheduleView.js';

export const MC = 60, STRIDE = 36;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const safe = async (fn) => { try { return await fn(); } catch (e) { return { threw: String(e && e.message) }; } };
export const textOf = (html) => new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document.getElementById('b').textContent.replace(/\s+/g, ' ').trim();
export const buildOn = (now) => (s) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const runOn = (now) => (s, held = null) => { const p = buildOn(now)(s); return plainRun({ p, r: stressTestStrategy(s.strategyId || 'pots-and-valves', held ? { ...p, held } : p) }); };

// the newer modules, where this tree has them (the digests of the tree before were written without them)
let NEW = null;
async function newer() {
  if (NEW) return NEW;
  const at = (f) => new URL('../../src/' + f, import.meta.url).href;   // read by name, so a tree without them still loads this file
  try { const [a, b] = await Promise.all([import(/* @vite-ignore */ at('ui/heldYearsView.js')), import(/* @vite-ignore */ at('reading/heldYears.js'))]); NEW = { stressLadderHtml: a.stressLadderHtml, heldYearsOf: b.heldYearsOf }; } catch { NEW = {}; }
  return NEW;
}

async function fromHereOpened(plan, now) {
  const dom = new JSDOM('<p id="fhStartNote"></p><select id="fhStrategy"></select><input id="fhPot"><input id="fhIsa"><input id="fhYears"><input id="fhAmount">'
    + '<select id="fhIncomeMode"><option value="flat">flat</option><option value="steps">steps</option></select><div id="fhAmountWrap"></div><div id="fromHereResults"></div><div id="fromHereLadder"></div>');
  const win = dom.window, doc = win.document;
  installFromHere(win, doc, {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], contextFor, todayOf: () => now, dayKeyOf, lastsInputOf,
    strategyPlanFor: buildOn(now), tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, stressTestStrategy, names: STRATEGY_NAMES,
    runInWorker: async (type, payload) => runOn(now)(payload.settings, payload.held || null),
    refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
  });
  await win.resetFromHereUI();
  const v = (id) => doc.getElementById(id).value;
  const boxes = { pot: v('fhPot'), isa: v('fhIsa'), years: v('fhYears'), amount: v('fhAmount'), mode: v('fhIncomeMode'), note: doc.getElementById('fhStartNote').textContent };
  await win.runFromHereUI();
  return { boxes, result: textOf(doc.getElementById('fromHereResults').innerHTML) };
}

/** The Stress tester's ladder section for the test today's run (see the header); null where the way holds no ladder. */
async function ladderOf(T, run) {
  const r = run && run.r;
  if (!r || !r.plan || !['full-il-gilt', 'gilt-rotation'].includes(T.settings.strategyId)) return null;
  const yields = run.p ? { real: run.p.ladderYield, realFrom: run.p.ladderYieldFrom } : null;
  const N = await newer();
  if (!N.stressLadderHtml) return textOf(ladderScheduleHtml(r.plan, { yields }));
  return textOf(N.stressLadderHtml(r, { yields, heldYears: r.asHeld && T.held ? N.heldYearsOf({ plan: T.plan || null, T, planOf: buildOn(T.now), r }) : null }));
}

/** Every reading of one plan, read alone, on `now`. */
export async function readingsOf(plan, now) {
  const ctx = contextFor(plan, { now });
  const T = await safe(() => testTodayOf(plan, ctx, { planOf: buildOn(now) }));
  const drawing = !!(T && T.drawing);
  const doc = plan.planDocument || null;
  const run = drawing ? await safe(() => runOn(now)(T.settings, runWithHeld(T).held || null)) : null;
  const answer = drawing && run && !run.threw ? await safe(() => testTodayAnswerOf(T, run, { wayName: '' })) : run;
  return {
    review: await safe(async () => textOf((await reviewPage(plan, { now, mcRuns: MC, stride: STRIDE })).html)),
    stress: answer && !answer.threw ? textOf(answer.html) : answer,
    opening: drawing ? await safe(() => textOf(startSummaryHtml(T.settings, { locked: isLocked(plan), atStop: potAtStop(plan, ctx), sp: statePensionOf(plan, ctx), now, lockedPots: isLocked(plan) && doc ? doc.pots : null, today: T }))) : null,
    lead: answer && !answer.threw ? textOf(testTodayLeadHtml(answer)) : null,
    fromHere: await safe(() => fromHereOpened(plan, now)),
    ladder: drawing && run && !run.threw ? await safe(() => ladderOf({ ...T, plan, now }, run)) : null
  };
}
