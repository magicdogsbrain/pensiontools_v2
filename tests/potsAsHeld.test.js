/**
 * Pots & Valves and Buckets in order tested on what is held: for a plan in its drawing years with a dated reading of the pension by
 * kind that differs from the plan's own pots, THE test today is the test on what is held (src/reading/testToday.js `held`), the
 * pension's pots started as held (services/HeldForTest.js, the engine's strategies/AsHeld.js heldPotsPlan), and every page gives
 * that one count: the Review, the Stress tester, From here, the plan document's today lead and (7.35.0) This period on the
 * Decision tool's page.
 *
 *   1. the mapping: each kind, each way of counting other holdings, gilts as bonds, the margin
 *   2. holdings that match the plan's pots: the plan's own result, figure for figure, and no block
 *   3. more shares (and other holdings) than the plan: a different count, the same on all four pages
 *   4. more cash than the plan: a different count, the same on all four pages
 *   5. no dated reading by kind, or still saving: exactly as before
 *   6. the Review's block on a pot way: its rows, its words, the choice of how other holdings are counted
 *   7. History's real starts, the weighted figure and the cuts follow what is held
 *   8. reading saves nothing; the engine and stored versions do not move
 * (Nothing else moves: tests/potsAsHeld.identity.test.js.)
 *
 * Alex (tests/helpers/alexPots.js) is made up: Pots & Valves (and the same on Buckets in order), locked, October recorded much as
 * the plan holds, November with far more in shares and in gold and trend than the plan's pots. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { JO_OPEN, asRead } from './helpers/joOneAnswer.js';
import { alexPlan, alexWithNovember, ALEX_NOVEMBER } from './helpers/alexPots.js';
import { reviewPage } from './helpers/joHeld.js';
import { thisPeriodPage } from './helpers/thisPeriodPage.js';
import { testTodayOf, runWithHeld, testTodayWords } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { statePensionOf } from '../src/reading/statePension.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { countSentenceOf } from '../src/ui/fromHereView.js';
import { installFromHere, FROM_HERE_HELD_NOTE_POTS, FROM_HERE_POTS_NOTE_POTS, FROM_HERE_POTS_NOTE } from '../src/ui/fromHereUi.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { testTodayLeadHtml } from '../src/ui/components/PlanDocumentView.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { heldForTestOf, heldPotsAmountsOf, OTHER_AS } from '../src/services/HeldForTest.js';
import { HELD_MARGIN } from '../src/services/HeldAgainstPlan.js';
import { HELD_REASONS } from '../src/services/AsHeldInput.js';
import { POTS_COUNTED, OTHER_AS_WORDS_POTS, potsPlanHoldsWords } from '../src/ui/reviewView.js';
import { tryHeldLineHtml } from '../src/ui/heldPages.js';
import { namedStartRows } from '../src/services/NamedStarts.js';
import { chanceRunOf } from '../src/answers/plan/lastsRun.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';
import { readFileSync } from 'node:fs';

const MC = 120, STRIDE = 24;
const NOW = JO_OPEN;
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId || 'pots-and-valves', held ? { ...p, held } : p) }); };
const raw = (plan) => JSON.parse(JSON.stringify(plan));
const again = (plan) => asRead(raw(plan), NOW);
const ctxOf = (plan) => contextFor(plan, { now: NOW });
const T_of = (plan) => testTodayOf(plan, ctxOf(plan), { planOf: build });

/** The test today and its answer, as the Stress tester and the plan document print it. */
function answerOf(plan) {
  const T = T_of(plan);
  const one = run(T.settings, runWithHeld(T).held || null);
  return { T, one, a: testTodayAnswerOf(T, one, { wayName: '' }), lasts: fromHereOf(one.r, one.p) };
}

/** From here installed on one made-up page, as it opens. */
async function fromHerePage(plan) {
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
  await win.runFromHereUI();
  return { text: text(doc.getElementById('fromHereResults').innerHTML), note: doc.getElementById('fhStartNote').textContent, win, doc };
}

/** Every page's reading of the one answer: the Stress tester's, the plan document's lead, the Review's, From here's and This period's. */
async function pagesOf(plan) {
  const A = answerOf(plan);
  const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
  const F = await fromHerePage(plan);
  const TP = await thisPeriodPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
  return { ...A, R, F, TP, lead: text(testTodayLeadHtml(A.a)) };
}

/** The one count each page gives: "N of M". */
function countsOf(P) {
  const L = P.lasts;
  const count = (d) => d.full + ' of ' + d.futures;
  expect(P.a.sentence).toContain(countSentenceOf(L).replace(/^Of/, 'of'));                 // the Stress tester
  expect(P.lead).toContain(P.a.sentence);                                                    // the plan document's today lead
  expect(P.R.text).toContain(P.a.sentence);                                                  // the Review leads with the same words
  expect(P.F.text).toContain(countSentenceOf(L));                                            // From here as it opens
  if (P.TP) expect(P.TP.text).toContain(P.a.sentence);                                       // This period (7.35.0)
  return { stress: count(L), review: count(P.R.rv.lasts), lead: P.lead, fromHere: P.F.text.includes(countSentenceOf(L)), ...(P.TP ? { thisPeriod: count(P.TP.tp.lasts) } : {}) };
}

/** A reading of what is held, dated, by class (as HeldToday.heldTodayOf gives it). */
const reading = (byClass, o = {}) => ({ dated: true, from: o.from || 'typed', asOf: '2026-12-01', pension: { value: byClass.shares + byClass.bonds + byClass.cash + (o.from === 'record' ? 0 : byClass.other), from: o.from || 'typed', asOf: '2026-12-01', byClass }, isa: null, gia: null, diversifiers: o.diversifiers ? { value: o.diversifiers, from: 'typed', asOf: '2026-12-01' } : null });
const PLAN = Object.freeze({ shares: 120000, bonds: 60000, cash: 20000, other: 0 });

describe('1. the mapping: the pension\'s pots as held, by class', () => {
  it('shares, bonds and cash as held; the ISA as planned; the two sides and the widest gap', () => {
    const x = heldForTestOf({ strategyId: 'pots-and-valves', held: reading({ shares: 150000, bonds: 30000, cash: 20000, other: 0 }), planHolds: PLAN, phase: 'drawing', isa: 9000 });
    expect(x.held).toEqual({ ladder: [], outside: { shares: 150000, bonds: 30000, cash: 20000 } });
    expect(x.said).toEqual(['potsAsHeld', 'giltsAsBonds', 'isaAsPlanned']);
    expect(x.pots).toEqual({ held: { shares: 150000, bonds: 30000, cash: 20000, other: 0 }, plan: PLAN, total: 200000, planTotal: 200000, gap: 30000, margin: HELD_MARGIN * 200000, differs: true });
    expect(x.way).toBe('pots-and-valves');
  });
  it('gilts held are bonds: there is no ladder on these ways', () => {
    const x = heldForTestOf({ strategyId: 'buckets-in-order', held: reading({ shares: 100000, bonds: 80000, cash: 20000, other: 0 }), planHolds: PLAN, phase: 'drawing' });
    expect(x.held.outside.bonds).toBe(80000);
    expect(x.held.ladder).toEqual([]);
    expect(x.said).toContain('giltsAsBonds');
    expect(x.said).not.toContain('isaAsPlanned');   // no ISA, no taxable account
    // no bonds held: nothing said of them
    expect(heldForTestOf({ strategyId: 'pots-and-valves', held: reading({ shares: 180000, bonds: 0, cash: 20000, other: 0 }), planHolds: PLAN }).said).toEqual(['potsAsHeld']);
  });
  it('other holdings: the diversifiers pot by default, a holding of one\'s own in the shares pot on the other choices', () => {
    const held = reading({ shares: 120000, bonds: 40000, cash: 20000, other: 20000 });
    const gold = heldForTestOf({ strategyId: 'pots-and-valves', held, planHolds: PLAN });
    expect(gold.held.outside).toEqual({ shares: 120000, bonds: 40000, cash: 20000, diversifiers: 20000 });
    expect(gold.said).toContain('otherAsDiversifiers');
    for (const k of OTHER_AS.filter((x) => x !== 'gold')) {
      const own = heldForTestOf({ strategyId: 'pots-and-valves', held, planHolds: PLAN, otherAs: k });
      expect(own.held.outside).toEqual({ shares: 120000, bonds: 40000, cash: 20000, own: [{ amount: 20000, preset: k }] });
      expect(own.said).toContain({ singleCompany: 'otherAsSingleCompany', veryVolatile: 'otherAsVeryVolatile' }[k]);
    }
    // a choice the Review does not offer reads as the default
    expect(heldForTestOf({ strategyId: 'pots-and-valves', held, planHolds: PLAN, otherAs: 'nonsense' }).held.outside.diversifiers).toBe(20000);
  });
  it('a month record on a plan with a sleeve: the gold and trend What you hold says sit beside it are its other holdings', () => {
    const r = reading({ shares: 120000, bonds: 40000, cash: 20000, other: 5000 }, { from: 'record', diversifiers: 14000 });
    expect(heldPotsAmountsOf(r)).toEqual({ shares: 120000, bonds: 40000, cash: 20000, other: 14000 });
    // a statement keeps them in its own "other"
    expect(heldPotsAmountsOf(reading({ shares: 120000, bonds: 40000, cash: 20000, other: 5000 }, { diversifiers: 14000 })).other).toBe(5000);
  });
  it('the margin: a twentieth of the pension, in any one class', () => {
    const base = { shares: 120000, bonds: 60000, cash: 20000, other: 0 };
    const at = (d) => heldForTestOf({ strategyId: 'pots-and-valves', held: reading({ ...base, shares: base.shares + d, cash: base.cash - d }), planHolds: PLAN }).pots.differs;
    expect(at(10000)).toBe(false);    // £10,000 apart in shares and in cash, a twentieth of £200,000
    expect(at(10001)).toBe(true);
    expect(at(0)).toBe(false);
  });
  it('nothing to map: no reading by class, still saving, no plan, another way; the ladder ways as before', () => {
    const held = reading({ shares: 150000, bonds: 30000, cash: 20000, other: 0 });
    expect(heldForTestOf({ strategyId: 'pots-and-valves', held: { dated: true, pension: { value: 200000 } }, planHolds: PLAN })).toEqual({ no: HELD_REASONS.noHeld });
    expect(heldForTestOf({ strategyId: 'pots-and-valves', held: { ...held, dated: false }, planHolds: PLAN })).toEqual({ no: HELD_REASONS.noHeld });
    expect(heldForTestOf({ strategyId: 'pots-and-valves', held, planHolds: PLAN, phase: 'saving' })).toEqual({ no: HELD_REASONS.saving });
    expect(heldForTestOf({ strategyId: 'buckets-in-order', held, planHolds: null })).toEqual({ no: HELD_REASONS.noPlan });
    for (const w of ['ladder-and-ratchet', 'floor-and-flex', 'bridge-and-engine', 'floor-the-schedule', 'floor-to-age']) expect(heldForTestOf({ strategyId: w, held, planHolds: PLAN })).toEqual({ no: HELD_REASONS.wayNotHeld });
    expect(heldForTestOf({ strategyId: 'full-il-gilt', held, planHolds: PLAN })).toEqual({ no: HELD_REASONS.noPlan });   // a ladder way needs its ladder
  });
  it('the engine reads it as the pots held: what it assumes, and a holding of one\'s own in the shares pot', () => {
    const { T } = answerOf(alexPlan());
    const p = build(T.settings);
    const r = stressTestStrategy('pots-and-valves', { ...p, held: T.held.held });
    expect(r.asHeld).toBe(true);
    expect(r.assumes).toEqual(['potsStartAsHeld', 'isaAsPlanned']);
    const own = heldForTestOf({ strategyId: 'pots-and-valves', held: reading({ shares: 120000, bonds: 40000, cash: 20000, other: 20000 }), planHolds: PLAN, otherAs: 'singleCompany' });
    expect(stressTestStrategy('pots-and-valves', { ...p, held: own.held }).assumes).toEqual(['potsStartAsHeld', 'isaAsPlanned', 'ownInSharesPot', 'ownByFigures']);
  }, 120_000);
});

describe('2. holdings that match the plan\'s pots', () => {
  // November recorded much as October was: within a twentieth of the pension of the plan's pots in every class
  const match = () => again(alexWithNovember(raw(alexPlan()), { total: 211800, cash: 24000, bonds: 61500, diversifiers: 9000 }));
  it('the plan\'s own test today, figure for figure: no `held`, the plan\'s own words', () => {
    const plan = match();
    const T = T_of(plan);
    expect(T.drawing).toBe(true);
    expect(T.held).toBeNull();
    expect(T.heldNo).toBeNull();
    expect(T.words).toBe(testTodayWords(T.start));
    expect(T.words).toMatch(/^Tested from today’s figures: the pension from your record for November 2026/);
    // the mapping says it does not differ
    const x = heldForTestOf({ strategyId: 'pots-and-valves', held: { dated: true, pension: { from: 'record', asOf: '2026-11', value: 202800, byClass: { shares: 117300, bonds: 61500, cash: 24000, other: 9000 } } }, planHolds: (() => { const c = build(T.settings).pnvCfg; return { shares: c.equityStart, bonds: c.bondStart, cash: c.cashStart, other: c.diversifierStart }; })() });
    expect(x.pots.differs).toBe(false);
    const { one } = answerOf(plan);
    expect(one.r.asHeld).toBeUndefined();
    expect(fromHereOf(one.r, one.p)).toEqual(fromHereOf(run(T.settings).r, run(T.settings).p));
  }, 120_000);
  it('no block on the Review, and its count is the plan\'s own', async () => {
    const plan = match();
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.rv.onHeld).toBe(false);
    expect(R.rv.heldVsPlan).toBeNull();
    expect(R.doc.querySelector('[data-rv-held]')).toBeNull();
    expect(R.doc.querySelector('[data-rv-held-test]')).toBeNull();
    const own = run(T_of(plan).settings);
    expect(R.rv.lasts.full).toBe(fromHereOf(own.r, own.p).full);
  }, 300_000);
});

describe('3. Alex holds more shares and more gold and trend than the plan: one count on every page', () => {
  for (const way of ['pots-and-valves', 'buckets-in-order']) {
    it(way + ': on what is held; the same count on the Review, the Stress tester, From here and the plan document; not the plan\'s own', async () => {
      const plan = alexPlan(way);
      const P = await pagesOf(plan);
      expect(P.T.drawing).toBe(true);
      expect(P.T.held && P.T.held.pots && P.T.held.differs).toBe(true);
      expect(P.T.held.held.outside).toEqual({ shares: ALEX_NOVEMBER.total - ALEX_NOVEMBER.cash - ALEX_NOVEMBER.bonds - ALEX_NOVEMBER.diversifiers, bonds: ALEX_NOVEMBER.bonds, cash: ALEX_NOVEMBER.cash, diversifiers: ALEX_NOVEMBER.diversifiers });
      expect(P.T.words).toBe('Tested on what you hold, from your record for November 2026: your pension’s shares, bonds, cash and other holdings as you hold them, drawn by your plan’s own rules for the plan’s own income for the 29 years left, from age 63 to 92.');
      expect(P.a.sentence).toMatch(/^On what you hold today, to age 92: of 120 futures, /);
      const C = countsOf(P);
      expect(C.review).toBe(C.stress);
      expect(C.thisPeriod).toBe(C.stress);
      expect(C.fromHere).toBe(true);
      // the Review's row "As you hold it" is that count; "If you held what your plan holds" is the plan's own test today
      const own = run(P.T.settings);
      const ownLasts = fromHereOf(own.r, own.p);
      const cell = (k) => P.R.doc.querySelector('[data-rv-held-test-row="' + k + '"]').children[1].textContent;
      expect(cell('held')).toMatch(new RegExp('^' + P.lasts.full + ' of 120 '));
      expect(cell('plan')).toMatch(new RegExp('^' + ownLasts.full + ' of 120 '));
      // the two rows are two tests: the count or what is left differs (the pots start differently, on the same whole pension)
      const row = (k) => P.R.doc.querySelector('[data-rv-held-test-row="' + k + '"]').textContent;
      expect(row('held').slice(row('held').indexOf(' of 120 '))).not.toBe(row('plan').slice(row('plan').indexOf(' of 120 ')));
      // From here says what its boxes test, as filled
      expect(P.F.note).toContain(FROM_HERE_HELD_NOTE_POTS);
    }, 600_000);
  }
});

describe('4. more cash than the plan', () => {
  it('Alex with most of the pension in cash: on what is held, a different count from the plan\'s, the same on every page', async () => {
    const plan = again(alexWithNovember(raw(alexPlan()), { total: 213400, cash: 110000, bonds: 30000, diversifiers: 9000 }));
    const P = await pagesOf(plan);
    expect(P.T.held && P.T.held.pots.held.cash).toBe(110000);
    expect(P.T.held.pots.plan.cash).toBeLessThan(30000);
    const C = countsOf(P);
    expect(C.review).toBe(C.stress);
    expect(C.thisPeriod).toBe(C.stress);
    const own = run(P.T.settings);
    expect(P.lasts.full).not.toBe(fromHereOf(own.r, own.p).full);
  }, 600_000);
});

describe('5. no dated reading by kind, or still saving: exactly as before', () => {
  it('Alex with no month recorded: the plan\'s own test today, its own words', () => {
    const p = raw(alexPlan());
    p.decisionTool.history = [];
    const T = T_of(again(p));
    expect(T.drawing).toBe(true);
    expect(T.held).toBeNull();
    expect(T.words).toBe(testTodayWords(T.start));
  }, 120_000);
  it('a plan still saving, and one not yet started: no `held`', () => {
    for (const f of ['05-saver-committed', '02-pnv-draft']) {
      const plan = asRead(JSON.parse(readFileSync('tests/fixtures/plans/' + f + '.json', 'utf8')), NOW);
      const T = T_of(plan);
      expect(T.held, f).toBeNull();
    }
  }, 120_000);
});

describe('6. the Review\'s block on a pot way', () => {
  it('the table by class in pounds, the plan\'s side in words, how what is held was counted; nothing of a ladder', async () => {
    const plan = alexPlan();
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    const V = R.rv.heldVsPlan;
    expect(V.pots).toBe(true);
    const cell = (k, i) => R.doc.querySelector('[data-rv-held-row="' + k + '"]').children[i].textContent.replace(/[^0-9]/g, '');
    for (const k of ['shares', 'bonds', 'cash', 'other']) {
      expect(cell(k, 1)).toBe(String(Math.round(V.plan.amounts[k])));
      expect(cell(k, 2)).toBe(String(Math.round(V.held.amounts[k])));
    }
    expect(R.text).toContain(potsPlanHoldsWords(V.plan));
    const counted = [...R.doc.querySelectorAll('[data-rv-counted]')].map((x) => x.textContent);
    expect(counted).toEqual([POTS_COUNTED.potsAsHeld, POTS_COUNTED.giltsAsBonds, POTS_COUNTED.otherAsDiversifiers, POTS_COUNTED.isaAsPlanned]);
    // the choice of how other holdings are counted, in this way's words
    const buttons = [...R.doc.querySelectorAll('[data-rv-otheras]')].map((b) => b.textContent);
    expect(buttons).toEqual(OTHER_AS.map((k) => OTHER_AS_WORDS_POTS[k]));
    expect(R.text).not.toMatch(/rung|gilts pay|bought again|run-up|bridge|you should/i);
    expect(R.text.match(/ladder/g)).toEqual(['ladder']);   // only to say there is none
    expect(R.text).toContain('The rest of this page is worked out on what you hold.');
  }, 300_000);
  it('Buckets in order says its own order', async () => {
    const R = await reviewPage(alexPlan('buckets-in-order'), { now: NOW, mcRuns: MC, stride: STRIDE });
    expect([...R.doc.querySelectorAll('[data-rv-counted]')][0].textContent).toBe(POTS_COUNTED.potsAsHeldBuckets);
  }, 300_000);
  it('other holdings counted like one company\'s shares: in the shares pot, said so, and a different count', async () => {
    const R = await reviewPage(alexPlan(), { now: NOW, mcRuns: MC, stride: STRIDE });
    const first = JSON.parse(JSON.stringify(R.rv.heldTest));
    const before = first.held.full;
    await R.win.reviewOtherAs('singleCompany');
    const { settle } = await import('./helpers/joHeld.js');
    await settle(R.win);
    const T = R.win._reviewState().heldTest;
    expect(T.otherAs).toBe('singleCompany');
    expect(T.outside.own).toEqual([{ amount: ALEX_NOVEMBER.diversifiers, preset: 'singleCompany' }]);
    const doc = R.win.document;
    const counted = [...doc.querySelectorAll('[data-rv-counted]')].map((x) => x.textContent);
    expect(counted).toContain('Other holdings are counted like one company’s shares. ' + POTS_COUNTED.ownInSharesPot);
    expect(T.held.left).not.toEqual(first.held.left);   // the row as held, against the first choice's
    expect(before).toBeGreaterThan(0);
  }, 300_000);
  it('the opening paragraph and Try a strategy say the pots start as held', () => {
    const plan = alexPlan();
    const T = T_of(plan);
    const s = text(startSummaryHtml(T.settings, { locked: true, atStop: potAtStop(plan, ctxOf(plan)), sp: statePensionOf(plan, ctxOf(plan)), now: NOW, lockedPots: plan.planDocument.pots, today: T }));
    expect(s).toContain('Starting balances are what you hold, from your record for November 2026, not your Settings split: Equity £150,400 · Bond £30,000 · Diversifiers £21,000 · Cash £12,000.');
    expect(s.startsWith(T.words)).toBe(true);
    const esc = (x) => x;
    expect(tryHeldLineHtml(T, false, { esc, potsNote: FROM_HERE_POTS_NOTE })).toContain(FROM_HERE_POTS_NOTE_POTS);
    expect(tryHeldLineHtml(T, true, { esc, potsNote: FROM_HERE_POTS_NOTE })).toContain(T.words);
  }, 120_000);
});

describe('7. History, the weighted figure and the cuts follow what is held', () => {
  it('each real start replays the pots as held', () => {
    const { T } = answerOf(alexPlan());
    const p = build(T.settings);
    const held = namedStartRows('pots-and-valves', { ...p, held: T.held.held });
    const own = namedStartRows('pots-and-valves', p);
    expect(held.filter((x) => x.available).length).toBeGreaterThan(0);
    for (const x of held) expect(x.kind).toBe('pnv');
    expect(held.map((x) => x.terminal)).not.toEqual(own.map((x) => x.terminal));
  }, 120_000);
  it('the weighted run follows on from the pots as held', () => {
    const plan = alexPlan();
    const { T } = answerOf(plan);
    const p = build(T.settings);
    const r = stressTestStrategy('pots-and-valves', { ...p, held: T.held.held });
    const o = chanceRunOf(plan, { settings: T.settings, strategyId: 'pots-and-valves', p: { ...p, held: T.held.held }, r, now: NOW });
    expect(o && o.rW && o.rW.asHeld).toBe(true);
    const o0 = chanceRunOf(plan, { settings: T.settings, strategyId: 'pots-and-valves', p, r: stressTestStrategy('pots-and-valves', p), now: NOW });
    expect(o0.rW.asHeld).toBeUndefined();
  }, 120_000);
});

describe('8. reading saves nothing; nothing stored moves', () => {
  it('Alex as stored is byte for byte the same after every page read and run', async () => {
    const plan = alexPlan();
    const before = JSON.stringify(plan);
    await pagesOf(plan);
    expect(JSON.stringify(plan)).toBe(before);
  }, 300_000);
  it('the engine and the saved-plan versions do not move', () => {
    expect(ENGINE_VERSION).toBe('6.51.0');
    expect(SCHEMA_VERSION).toBe(4);
  });
});
