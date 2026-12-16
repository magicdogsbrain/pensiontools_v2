/**
 * One answer, one plan (7.29.0): the test today (src/reading/testToday.js) is the one reader every page takes its settings
 * from, so a plan in its drawing years gets the same answer from the Review ("From today's figures"), the Stress tester,
 * From here as it opens and the plan document's "Where you are" — the count, the percentage, the years and the age. A plan not
 * yet drawing is tested as before (tests/testToday.identity.test.js). Outside the Household tab no page reads another plan.
 *
 * Jo (tests/fixtures/one-answer/jo-locked-part-year.json, made up from scratch: tests/helpers/joOneAnswer.js) is a gilt ladder with
 * rotation, first tax year begun the April before, locked part-way through it on that day's pots, months recorded since, a
 * final-salary pension in payment and a lump sum expected; every plan of the corpus in its drawing years is read beside her.
 * The runs here are the engine's own, at fewer futures and fewer histories for speed, the same on every page alike.
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { joPlan, joDraft, JO_OPEN, JO_TODAY, asRead } from './helpers/joOneAnswer.js';
import { reviewPage } from './helpers/joHeld.js';
import { leePlan } from './helpers/leeHeld.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { testTodayOf, ladderBuysToday, runWithHeld } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { countSentenceOf } from '../src/ui/fromHereView.js';
import { installFromHere, fromHereCannotWords } from '../src/ui/fromHereUi.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { lockedShortTodayHtml, testTodayLeadHtml, planDocumentHtml, pricedWholeFirstYear, rotationRowsOf } from '../src/ui/components/PlanDocumentView.js';
import { ladderScheduleHtml } from '../src/ui/ladderScheduleView.js';
import { lockedShortOf } from '../src/services/PlanCommit.js';
import { planPage } from '../src/answers/plan/read.js';
import { gridFor } from '../src/answers/plan/riskLengthRun.js';
import { movingReadingOf } from '../src/services/MovingReading.js';
import { homeBannerOf } from '../src/ui/homeBannerUi.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { PLAN } from '../src/v7/copy/plan.js';

const MC = 120, STRIDE = 24;
const NOW = JO_OPEN, TODAY = JO_TODAY;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));

/** The engine's plan as every page's run builds it on the day, at this file's futures and histories. */
const build = (s, now = NOW) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
// (7.32.0) `held` laid on the engine's plan as the worker's 'strategy' job lays it: the test today of a ladder plan drawing with a
// reading by kind runs on what is held
const run = (s, now = NOW, held = null) => { const p = build(s, now); return plainRun({ p, r: stressTestStrategy(s.strategyId || 'pots-and-valves', held ? { ...p, held } : p) }); };

/** The corpus plans in their drawing years on the day (tests/fixtures/plans/NN-*.json), as the app reads them. */
function corpusDrawing(now = NOW) {
  const dir = 'tests/fixtures/plans';
  return readdirSync(dir).filter((f) => /^\d\d-.*\.json$/.test(f)).map((f) => ({ name: f, plan: upgradeScenario(upToDateSeed(read(join(dir, f)), now), { now }).scenario }))
    .filter((c) => { try { return testTodayOf(c.plan, contextFor(c.plan, { now }), { planOf: (s) => build(s, now) }).drawing; } catch { return false; } });
}

/** From here installed on one made-up page with the page's own deps; the boxes filled as it opens, then its test run. */
async function fromHerePage(plan, now = NOW) {
  const dom = new JSDOM('<p id="fhStartNote"></p><select id="fhStrategy"></select><input id="fhPot"><input id="fhIsa"><input id="fhYears"><input id="fhAmount">'
    + '<select id="fhIncomeMode"><option value="flat">flat</option><option value="steps">steps</option></select><div id="fhAmountWrap"></div><div id="fromHereResults"></div><div id="fromHereLadder"></div>');
  const win = dom.window, doc = win.document;
  const jobs = [], heldJobs = [];
  const deps = {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], contextFor, todayOf: () => now, dayKeyOf, lastsInputOf,
    strategyPlanFor: (s) => build(s, now), tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, stressTestStrategy, names: STRATEGY_NAMES,
    runInWorker: async (type, payload) => { jobs.push(JSON.stringify(payload.settings)); heldJobs.push(payload.held ? JSON.stringify(payload.held) : null); return run(payload.settings, now, payload.held || null); },
    refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
  };
  installFromHere(win, doc, deps);
  await win.resetFromHereUI();
  const boxes = { pot: doc.getElementById('fhPot').value, isa: doc.getElementById('fhIsa').value, years: doc.getElementById('fhYears').value, mode: doc.getElementById('fhIncomeMode').value, note: doc.getElementById('fhStartNote').textContent };
  await win.runFromHereUI();
  return { boxes, text: text(doc.getElementById('fromHereResults').innerHTML), jobs, heldJobs };
}

/** What every page should say for a plan: the test today, run once. */
function answerOf(plan, now = NOW) {
  const ctx = contextFor(plan, { now });
  const T = testTodayOf(plan, ctx, { planOf: (s) => build(s, now) });
  const one = run(T.settings, now, runWithHeld(T).held || null);
  return { T, one, a: testTodayAnswerOf(T, one, { wayName: '' }), lasts: fromHereOf(one.r, one.p) };
}

const JO = joPlan();
// (7.32.0) Lee: a locked full ladder, drawing, whose November record holds gilts, cash and shares (tests/helpers/leeHeld.js)
const LEE = leePlan();
const CORPUS = corpusDrawing();

describe('the test today: one reader', () => {
  it('Jo is in her drawing years; her test starts from her record for November 2026, the years left from today, her own income', () => {
    const { T } = answerOf(JO);
    expect(T.drawing).toBe(true);
    expect(T.start.rec && T.start.rec.pension.month).toMatch(/November 2026/);
    expect(T.start.today).toBe(true);
    expect(T.settings.potsAsOf).toBe('today');
    // (7.32.0) a gilt ladder drawing, with a record by kind: tested on what she holds, said in one sentence
    expect(T.held && T.held.held).toBeTruthy();
    expect(T.words).toMatch(/^Tested on what you hold, from your record for November 2026: /);
    expect(T.words).toContain('the plan’s own income for the ' + T.start.yearsLeft + ' years left, from age ' + T.start.startAge + ' to ' + T.start.endAge + '.');
  });
  it('the corpus has plans in their drawing years to read beside Jo', () => { expect(CORPUS.length).toBeGreaterThanOrEqual(3); });
  it('a plan not yet drawing is tested on its own reading, unchanged', () => {
    const saver = upgradeScenario(upToDateSeed(read('tests/fixtures/plans/05-saver-committed.json'), NOW), { now: NOW }).scenario;
    const ctx = contextFor(saver, { now: NOW });
    const T = testTodayOf(saver, ctx, { planOf: (s) => build(s) });
    expect(T.drawing).toBe(false);
    expect(T.settings).toEqual(lastsInputOf(saver, ctx).settings);
    expect(T.words).toBeNull();
  });
});

describe('the four agree: the Review, the Stress tester, From here as it opens and the plan document say the same count, percentage, years and age', () => {
  for (const c of [{ name: 'Jo', plan: JO }, { name: 'Lee', plan: LEE }, ...CORPUS]) {
    it(c.name, async () => {
      const { T, a, lasts } = answerOf(c.plan);
      expect(a, 'an answer from today').not.toBeNull();
      // a way that pays fixed sums has one future: paid in full to the age, or short from an age (fromHereView oneFutureHtml)
      const one = lasts && lasts.futures === 1;
      const said = !lasts ? [a.cannot] : one ? [(lasts.short ? 'falls short at age ' + lasts.timing.ages.earliest + ', before ' : 'pays in full for all ') + (lasts.short ? lasts.endAge : ''), 'From age ' + lasts.startAge + ' to ' + lasts.endAge]
        : [countSentenceOf(lasts).replace(/^Of /, ''), 'from age ' + lasts.startAge + ' to ' + lasts.endAge, String(lasts.endAge)];
      // (a) the Review "From today's figures": it runs the copy the test today hands it, and says the shared sentence
      const R = await reviewPage(c.plan, { now: NOW, mcRuns: MC, stride: STRIDE });
      const first = R.jobs.find((j) => j.type === 'strategy');
      expect(first.settings, 'the Review runs the test today').toBe(JSON.stringify(T.settings));
      expect(first.held ? JSON.stringify(first.held) : null, 'on what is held when the test today is').toBe(T.held ? JSON.stringify(T.held.held) : null);
      if (lasts) { expect(R.text).toContain(a.sentence); expect(R.text).toContain(a.hint); } else expect(R.text).toContain(a.cannot);
      // (b) the Stress tester: its one test (index.html oneTestFor) takes the test today's settings, and says the same words
      expect(INDEX_ONE_TEST).toMatch(/const T = sc \? testTodayOf\(sc, ctx, \{ planOf: strategyPlanFor \}\)/);
      expect(INDEX_ONE_TEST).toMatch(/settings = T\.settings;/);
      expect(text(a.html)).toContain(lasts ? a.sentence : a.cannot);
      // (c) From here as it opens: the boxes are the test today's, and its first test says the same figures
      const F = await fromHerePage(c.plan);
      expect(F.boxes.mode).toBe('steps');
      expect(+F.boxes.pot).toBe(T.box.pot);
      expect(+F.boxes.years).toBe(T.box.years);
      expect(JSON.parse(F.jobs[0]), 'From here runs the test today').toEqual(JSON.parse(JSON.stringify(T.settings)));
      expect(F.heldJobs[0], 'From here as it opens runs on what is held when the test today is').toBe(T.held ? JSON.stringify(T.held.held) : null);
      for (const s of said) expect(F.text).toContain(s);
      if (lasts && !one) expect(F.text).toContain('That is ' + a.hint.split('That is ')[1].split(' of the futures')[0] + ' of the futures');
      // (d) the plan document's "Where you are": the shared answer leads it; the "cost more than its pots" line never contradicts it
      const lead = text(testTodayLeadHtml(a));
      expect(lead).toContain(lasts ? a.sentence : a.cannot);
      if (c.plan.planDocument) {
        const ls = text(lockedShortTodayHtml(c.plan.planDocument, a));
        if (lasts) expect(ls).not.toMatch(/lower the income|unlock/i);
      }
      // the grid "How much risk for how long" runs the same copy: its own length is the test today's
      if (lasts) {
        const g = gridFor(c.plan, { today: TODAY });
        expect(g.ownYears).toBe(Math.min(45, Math.max(1, Math.round(+T.settings.duration))));
      }
    }, 300_000);
  }
});

const INDEX = readFileSync('index.html', 'utf8');
const INDEX_ONE_TEST = INDEX.slice(INDEX.indexOf('async function oneTestFor(settings)'), INDEX.indexOf('// The "without the cuts" twin'));

describe('the pages that run the one test read the test today', () => {
  it('Will it last?, History and Scenarios lead with the test today\'s answer; a way that cannot be bought says the one sentence and shows no card', () => {
    expect(INDEX).toMatch(/const head = t\.today \? testTodayHtml\(t\.today, t,/);
    expect(INDEX).toMatch(/if \(t\.today && !r\.affordable\) \{ target\.innerHTML = head; return; \}/);
    expect((INDEX.match(/if \(t\.today && !a\) \{ box\.innerHTML = testTodayHtml\(/g) || []).length).toBe(2);
  });
  it('the locked ladder note ("It is not re-priced") is never shown for a plan drawing: its ladder is today\'s', () => {
    expect(INDEX_ONE_TEST).toMatch(/const locked = T\.drawing \? null : await lockedPlanLadder\(settings\);/);
  });
  it('Strategies (the ranking, Compare and each way\'s own page) and Try a strategy run the test today for a plan drawing', () => {
    expect(INDEX).toMatch(/const input = T && T\.drawing \? \{ \.\.\.input0, settings: T\.settings \} : input0;/);
    expect((INDEX.match(/await strategySettingsAsync\(\)/g) || []).length).toBe(4);
    expect(INDEX).toMatch(/if \(T\) \{ const c = trySettingsOf\(T\.base, \{ \.\.\.b, income, years: T\.box\.lived \+ b\.years \}\);/);
  });
  it('Try the bad years and Compare allocations run from today in the full view (its engine worker); the simple view keeps its own reading', () => {
    const W = readFileSync('src/workers/engineWorker.js', 'utf8');
    expect(W).toMatch(/runStressRow\(payload\.plan, \{ today: payload\.today, row: payload\.row, fromToday: true, \.\.\.own \}\)/);
    expect(W).toMatch(/runMixCompare\(payload\.plan, \{ today: payload\.today, fromToday: true,/);
    expect(INDEX).toMatch(/runMixCompare\(sc, \{ today, fromToday: true \}\)/);
    expect(readFileSync('src/v7/effects/answerWorker.js', 'utf8')).not.toMatch(/fromToday/);
  });
  it('Try the bad years, As planned, on Jo from today: the same count as the test today\'s run', async () => {
    const { runStressRow } = await import('../src/answers/plan/stressPanelRun.js');
    const { runLasts } = await import('../src/answers/plan/lastsRun.js');
    const r = runStressRow(JO, { today: TODAY, row: 'asPlanned', fromToday: true, weighted: false });
    const own = runStressRow(JO, { today: TODAY, row: 'asPlanned', weighted: false });
    const T = testTodayOf(JO, contextFor(JO, { now: NOW }));
    const withToday = runStressRow(JO, { today: TODAY, row: 'asPlanned', settings: T.settings, weighted: false, ...runWithHeld(T) });
    expect(T.held).toBeTruthy();   // (7.32.0) Jo is tested on what she holds: the row from today runs on it too
    expect(r.a.share).toBe(withToday.a.share);
    expect(r.a.futures).toBe(withToday.a.futures);
    // the simple view's row is its "Does it last?", unchanged
    const lasts = runLasts(JO, { today: TODAY });
    if (lasts.a) expect(own.a.futures).toBe(lasts.a.futures);
  }, 300_000);
  it('the opening paragraph says the test today\'s words for a plan drawing', () => {
    expect(INDEX).toMatch(/startSummaryHtml\(T \? T\.settings : s, \{[^}]*today: T \}\)/);
  });
  it('the plan document fills "Where you are" from the one test, and skips the earlier-test line for a plan drawing', () => {
    expect(INDEX).toMatch(/if \(draws\) fillTestToday\(doc\); else earlierTestCheck\(doc\);/);
  });
});

describe('no page says "not affordable" while another gives a count', () => {
  it('Jo and every corpus plan drawing: the Review, From here and the plan document agree on whether the plan can be bought', async () => {
    for (const c of [{ name: 'Jo', plan: JO }, { name: 'Lee', plan: LEE }, ...CORPUS]) {
      const { a, lasts } = answerOf(c.plan);
      const F = await fromHerePage(c.plan);
      const words = [F.text, text(a.html), text(testTodayLeadHtml(a)), c.plan.planDocument ? text(lockedShortTodayHtml(c.plan.planDocument, a)) : ''].join(' | ');
      if (lasts) expect(words, c.name).not.toMatch(/not affordable|cannot be bought|lower the income/i);
      else { expect(words, c.name).toContain(a.cannot); expect(words, c.name).not.toMatch(/of 1,000 futures|of the futures/); }
    }
  }, 300_000);
  it('a way that cannot be bought from today\'s figures: the Review, From here and the plan document say the one sentence, and no count', async () => {
    // Jo with her income set far above what her pension can buy (in memory only: nothing is stored)
    const big = JSON.parse(JSON.stringify(JO));
    const ss = big.stressTool.settings;
    ss.incomeSteps = ss.incomeSteps.map((x) => ({ ...x, amount: x.amount * 3 }));
    ss.baseSalary = ss.incomeSteps[0].amount;
    ss.targetSchedule = (ss.targetSchedule || []).map((v) => (v == null ? v : v * 3));
    // (7.32.0) with no reading of the pension by kind (nothing recorded, no statement): the ladder is priced from today's
    // figures, as before. With her records it is tested on what she holds, and never "cannot be bought"
    // (tests/heldIsTheAnswer.test.js)
    big.decisionTool.history = []; delete big.heldNow;
    const { a, lasts } = answerOf(big);
    expect(lasts).toBeNull();
    expect(a.cannot).toMatch(/^This way of drawing buys its income with the pension at the start\. On these figures, .*costs .* more than the pot\. So it cannot be bought, and there is no chance to show\./);
    const R = await reviewPage(big, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.text).toContain(a.cannot);
    expect(R.text).not.toMatch(/of 1,000 futures|of 120 futures/);
    const F = await fromHerePage(big);
    expect(F.text).toContain(a.cannot.replace('This way of drawing buys', 'Gilt ladder + rotation buys'));
    expect(text(testTodayLeadHtml(a))).toContain(a.cannot);
  }, 300_000);
  it('an older document locked short of its ladder, whole first year priced: when today\'s test lasts, what is true, once; when it cannot, the document\'s own words', () => {
    const old = JSON.parse(JSON.stringify(JO.planDocument));
    // as a lock before 7.12.0 stored it: its first tax year priced whole (twelve months) and its ladder short of its pots
    delete old.strategy.p.year0Months;
    old.strategy.r = { ...old.strategy.r, affordable: false, plan: { ...old.strategy.r.plan, spare: -4200 } };
    expect(lockedShortOf(old)).toEqual({ short: 4200 });
    expect(pricedWholeFirstYear(old)).toBe(true);
    const { a } = answerOf(JO);
    expect(a.lasts).not.toBeNull();
    const lasts = text(lockedShortTodayHtml(old, a));
    expect(lasts).toBe('When this plan was locked, its gilt ladder was priced at £4,200 more than its pots, for the whole of its first tax year, though part of that year had already been drawn when the pots were read. ' + a.sentence);
    expect(lasts).not.toMatch(/unlock|lower the income/);
    const cannot = text(lockedShortTodayHtml(old, { cannot: fromHereCannotWords({ reason: 'it costs £190,000 — £4,000 more than the pot' }) }));
    expect(cannot).toBe(PLAN.lockedShort.replace('{short}', '£4,200'));
    // the document as stored is never rewritten: the page reads it
    const html = planDocumentHtml(old, { today: null });
    expect(html).toContain('id="pdLockedShortSlot"');
    expect(html).not.toContain('lower the income');
    expect(planDocumentHtml(old, {})).toContain('lower the income');   // a page that hands no test today in (an archived version) says it as before
    // the simple view's page follows the same rule: Jo's ladder can be bought from today, so the line is not said
    const withOld = { ...JO, planDocument: old };
    const page = planPage([{ plan: withOld }], withOld.id, 'plan', { today: TODAY });
    expect(page.lockedShort).toBeNull();
    expect(ladderBuysToday(withOld, contextFor(withOld, { now: NOW }))).toBe(true);
  });
});

describe('the plan document\'s year by year accounts for every year', () => {
  it('Jo\'s rotation years above the cut age: each year\'s rung is under "By contract", and the rule is said once', () => {
    const doc = JO.planDocument;
    const R = rotationRowsOf(doc);
    expect(R).not.toBeNull();
    const above = doc.timeline.filter((x) => x.age > doc.strategy.r.signature.rotateCutAge && /^rung-/.test(x.source));
    expect(above.length).toBeGreaterThan(5);
    for (const x of above) {
      expect(x.contract, 'as stored, the rung is in neither column').toBe(0);
      const y = R.row(x);
      expect(y.contract).toBeGreaterThan(0);
      expect(y.sp + y.other + y.contract + y.market + (y.lump || 0)).toBe(x.sp + x.other + x.contract + x.market + (x.lump || 0));
    }
    const html = text(planDocumentHtml(doc, { today: null }));
    expect(html).toContain('From age ' + (doc.strategy.r.signature.rotateCutAge + 1) + ', each later year is paid by the rung bought for it, shown under "By contract", unless shares fall 30% below their high');
  });
  it('a ladder\'s table adds up to the price every sentence says (a sum priced in no year is shown on its own row)', () => {
    const plan = JSON.parse(JSON.stringify(JO.planDocument.strategy.r.plan));
    const sum = Math.round(+plan.total);
    expect(text(ladderScheduleHtml(plan))).toContain('Total today £' + sum.toLocaleString('en-GB'));
    expect(text(ladderScheduleHtml(plan))).not.toContain('Also in the price');
    plan.total = +plan.total + 20;   // as an older ladder held it: a sum in its price that no year carries
    const t = text(ladderScheduleHtml(plan));
    expect(t).toContain('Also in the price, not tied to one year £20');
    expect(t).toContain('Total today £' + Math.round(plan.total).toLocaleString('en-GB'));
  });
});

describe('a plan on its first day, nothing recorded, pots as typed: the test today is the plan\'s own test from its start', () => {
  it('count for count', () => {
    const day = new Date(2026, 3, 6, 12, 0, 0);
    const raw = joDraft({ pension: { equity: 30000, bond: 150000, cash: 30000 } });
    raw.stressTool.settings.currentAgeAsOf = '2026-04-06';
    const plan = asRead(raw, day);
    const ctx = contextFor(plan, { now: day });
    const T = testTodayOf(plan, ctx, { planOf: (s) => build(s, day) });
    expect(T.drawing).toBe(true);
    expect(T.start.rec).toBeNull();
    const own = fromHereOf(run(T.base, day).r, run(T.base, day).p);
    const today = fromHereOf(run(T.settings, day).r, run(T.settings, day).p);
    expect(own).not.toBeNull();
    for (const k of ['futures', 'full', 'short', 'chance', 'years', 'startAge', 'endAge']) expect(today[k], k).toBe(own[k]);
  }, 120_000);
});

describe('one plan: outside the Household tab no page reads another', () => {
  const partner = (() => {
    const p = upgradeScenario(upToDateSeed(read('tests/fixtures/plans/10-couple-b.json'), NOW), { now: NOW }).scenario;
    return { ...p, id: 'SamOneAnswer729', household: { partnerScenarioId: JO.id } };
  })();
  const linked = { ...JO, household: { partnerScenarioId: partner.id } };
  it('the Review: the same words and the same runs, linked or not; no run is posted with the other plan\'s settings', async () => {
    const alone = await reviewPage(JO, { now: NOW, mcRuns: MC, stride: STRIDE });
    const R = await reviewPage(linked, { now: NOW, mcRuns: MC, stride: STRIDE, saves: { listScenariosAsync: async () => [linked, partner] } });
    expect(R.text).toBe(alone.text);
    expect(R.jobs.map((j) => j.settings)).toEqual(alone.jobs.map((j) => j.settings));
    const theirs = JSON.stringify(effectiveStressSettings(partner, { now: NOW }));
    expect(R.jobs.some((j) => j.settings === theirs)).toBe(false);
    expect(R.text).not.toMatch(/partner/i);
  }, 300_000);
  it('the context, the Moving timeline and the opening page\'s next step carry nothing of the other plan', () => {
    const ctx = contextFor(linked, { now: NOW, plans: [linked, partner] });
    expect(JSON.stringify(ctx)).not.toContain(partner.id);
    const s = effectiveStressSettings(linked, { now: NOW });
    const M = movingReadingOf(linked, { now: NOW, settings: s, plans: [linked, partner] });
    expect(M.T.marks.some((m) => m.who === 'partner')).toBe(false);
    expect(M.T.partner).toBeNull();
    const entries = [linked, partner].map((plan) => ({ plan }));
    const b = homeBannerOf(entries, linked.id, { today: TODAY });
    expect(JSON.stringify(b || null)).not.toContain(partner.id);
  });
  it('the Saving tab reads its plan alone: the line about the other plan is gone; Saving together is on Household', () => {
    const src = readFileSync('src/ui/saverAnswerUi.js', 'utf8');
    expect(src).not.toMatch(/savingTogetherOf|savingTabLineHtml/);
    expect(readFileSync('src/ui/householdTabUi.js', 'utf8')).toMatch(/partnerOf\(entries, plan\)/);
  });
});

describe('reading saves nothing', () => {
  it('Jo as stored is byte for byte the same after every page read and run; her settings, checksum and document do not move', async () => {
    const before = JSON.stringify(JO);
    answerOf(JO);
    await reviewPage(JO, { now: NOW, mcRuns: MC, stride: STRIDE });
    await fromHerePage(JO);
    planDocumentHtml(JO.planDocument, { today: null });
    gridFor(JO, { today: TODAY });
    planPage([{ plan: JO }], JO.id, 'plan', { today: TODAY });
    expect(JSON.stringify(JO)).toBe(before);
    expect(JO.decisionTool.settings.locked).toBe(true);
  }, 300_000);
});
