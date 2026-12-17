/**
 * 7.32.0: on a gilt ladder way, for a plan in its drawing years with a dated reading of the pension by kind, THE test today is
 * the test on what is held (src/reading/testToday.js `held`). Gilts held are set against the plan's ladder at the day's prices
 * (services/LadderAtDayPrices.js), so a move in gilt prices alone does not move the answer. Wherever the futures that fall
 * short are counted, how short is said too (FromHere.howShortOf, fromHereView.howShortWords).
 *
 *   1. gilt prices alone do not move the answer; with the day's yields moved, a record as far down counts as the ladder in full
 *   3. no page says "cannot be bought" when the plan is tested on what is held
 *   5. holdings that match the plan exactly: the plan's own result, figure for figure, and no block
 *   6. how short, to the pound, on hand-made runs; nothing new when nothing falls short
 *   7. reading saves nothing; the engine and stored versions do not move
 * (2, the pages agree, is in tests/testToday.test.js with Lee; 4, nothing else moves, in tests/heldIsTheAnswer.identity.test.js.)
 *
 * Lee (tests/helpers/leeHeld.js) is made up: a locked full ladder whose November record holds gilts, cash and shares. Every
 * person and figure here is made up.
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { JO_OPEN, asRead } from './helpers/joOneAnswer.js';
import { leePlan, leeWithNovember, LEE_NOVEMBER } from './helpers/leeHeld.js';
import { reviewPage } from './helpers/joHeld.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES, shortReportOf } from '../src/strategies/stressTest.js';
import { fromHereOf, howShortOf } from '../src/services/FromHere.js';
import { howShortWords } from '../src/ui/fromHereView.js';
import { installFromHere } from '../src/ui/fromHereUi.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { testTodayLeadHtml } from '../src/ui/components/PlanDocumentView.js';
import { ladderAtDayPricesOf, DAY_CURVE } from '../src/services/LadderAtDayPrices.js';
import { planAtDayOf, gapOf } from '../src/services/HeldAgainstPlan.js';
import { planHoldsWords } from '../src/ui/reviewView.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { namedStartRows } from '../src/services/NamedStarts.js';
import { historyTabHtml } from '../src/ui/oneAnswerView.js';
import { oneAnswer, pctText, RUIN_BARS } from '../src/services/OneAnswer.js';
import { heldCardHeadHtml, tryOnHeldOf, tryHeldLineHtml } from '../src/ui/heldPages.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';

const MC = 120, STRIDE = 24;
const NOW = JO_OPEN, TODAY_ISO = '2026-12-11';
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId, held ? { ...p, held } : p) }); };
const raw = (plan) => JSON.parse(JSON.stringify(plan));
const lee = () => leePlan();
const again = (plan) => asRead(raw(plan), NOW);

/** The test today and its answer, as the Stress tester and the plan document print it. */
function answerOf(plan, { curve } = {}) {
  const T = testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build, ...(curve ? { curve } : {}) });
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
  const q = (sel) => { const x = doc.querySelector(sel); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return { text: text(doc.getElementById('fromHereResults').innerHTML), howShort: q('[data-fh-how-short]'), note: doc.getElementById('fhStartNote').textContent };
}

/** What each page says of the answer: the count, what is left at the end and how short. */
async function pagesOf(plan) {
  const A = answerOf(plan);
  const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
  const F = await fromHerePage(plan);
  const rq = (sel) => { const x = R.doc.querySelector(sel); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return { ...A, R, F, review: { lasts: R.rv.lasts, howShort: rq('[data-rv-how-short]') }, lead: text(testTodayLeadHtml(A.a)) };
}

/** The gilts in Lee's November record. */
const giltsOf = (plan) => answerOf(plan).T.held.gilts.held;

/** The day's curve moved by one step in its yields, so the plan's ladder is worth `share` of what it is at the tool's prices. */
function curveWorth(T, share) {
  const B = T.held.V.basis;
  const valueAt = (d) => ladderAtDayPricesOf(B.ladder, B.lp, TODAY_ISO, { curve: { ...DAY_CURVE, curve: DAY_CURVE.curve.map((x) => ({ years: x.years, yield: x.yield + d })) } }).value;
  const base = valueAt(0);
  let lo = 0, hi = 5;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (valueAt(mid) > base * share) lo = mid; else hi = mid; }
  const d = (lo + hi) / 2;
  return { curve: { ...DAY_CURVE, asOf: 'moved', curve: DAY_CURVE.curve.map((x) => ({ years: x.years, yield: x.yield + d })) }, value: valueAt(d), base };
}

describe('Lee, the made-up plan: a locked full ladder whose record holds shares, tested on what is held', () => {
  it('drawing, on what is held, gilts within the margin of the ladder at the day\'s prices; the words say so', () => {
    const { T, a } = answerOf(lee());
    expect(T.drawing).toBe(true);
    expect(T.held && T.held.held).toBeTruthy();
    expect(T.held.said[0]).toBe('giltsAsPlanLadder');
    expect(T.held.gilts.at).toBe('day');
    expect(T.held.gilts.asOf).toBe(DAY_CURVE.asOf);
    expect(T.held.held.outside.shares).toBe(LEE_NOVEMBER.shares);
    expect(T.words).toBe('Tested on what you hold, from your record for November 2026: your gilts pay the years of your plan’s ladder as they were bought to, and your cash and shares pay the rest of the plan’s own income for the 29 years left, from age 63 to 92.');
    expect(a.sentence).toMatch(/^On what you hold today, to age 92: of 120 futures, /);
  }, 120_000);
});

describe('1. gilt prices alone do not move the answer', () => {
  it('two records 4% apart in their gilts, both within the margin: the same count, left at the end and shortfall words on every page', async () => {
    const plan = lee();
    const g = giltsOf(plan);
    const up = again(leeWithNovember(raw(plan), { gilts: Math.round(g * 1.04) }));
    const P0 = await pagesOf(plan), P1 = await pagesOf(up);
    expect(P1.T.held.said[0]).toBe('giltsAsPlanLadder');
    // the Stress tester and the plan document: the one answer, word for word
    expect(P1.a.sentence).toBe(P0.a.sentence);
    expect(P1.a.hint).toBe(P0.a.hint);
    expect(P1.a.howShort).toBe(P0.a.howShort);
    expect(P1.lead).toBe(P0.lead);
    // the Review: the same reading, its left at the end and its shortfall words
    for (const k of ['futures', 'full', 'short', 'chance', 'years', 'startAge', 'endAge', 'left', 'timing']) expect(P1.review.lasts[k], k).toEqual(P0.review.lasts[k]);
    expect(P1.review.howShort).toBe(P0.review.howShort);
    // From here as it opens: its count, what is left and how short
    expect(P1.F.howShort).toBe(P0.F.howShort);
    expect(P1.F.text.replace(/£[\d,]+ pension/g, '')).toBe(P0.F.text.replace(/£[\d,]+ pension/g, ''));
    // and the answer is that of the plan's own ladder: the same as the record at the ladder's value to the pound
    const exact = again(leeWithNovember(raw(plan), { gilts: Math.round(P0.T.held.gilts.plan) }));
    expect(answerOf(exact).lasts.full).toBe(P0.lasts.full);
  }, 600_000);

  it('the day\'s yields moved so the ladder is worth 15% less: a record 15% less counts as the ladder in full, one at half of that as half', () => {
    const plan = lee();
    const { T } = answerOf(plan);
    const M = curveWorth(T, 0.85);
    expect(M.value / M.base).toBeCloseTo(0.85, 4);
    const down = again(leeWithNovember(raw(plan), { gilts: Math.round(M.value) }));
    const D = answerOf(down, { curve: M.curve });
    expect(D.T.held.said[0]).toBe('giltsAsPlanLadder');
    expect(D.T.held.gilts.plan).toBeCloseTo(M.value, 0);
    expect(D.T.held.gilts.asOf).toBe('moved');
    // the ladder in full: the same count as the record at the ladder's value at the tool's own prices
    const atTool = answerOf(again(leeWithNovember(raw(plan), { gilts: Math.round(M.base) })));
    expect(D.lasts.full).toBe(atTool.lasts.full);
    expect(D.lasts.short).toBe(atTool.lasts.short);
    // half of that: half of each year of the ladder
    const half = again(leeWithNovember(raw(plan), { gilts: Math.round(M.value / 2) }));
    const H = answerOf(half, { curve: M.curve });
    expect(H.T.held.said[0]).toBe('giltsShareOfLadder');
    expect(H.T.held.ladderShare).toBeCloseTo(0.5, 2);
    expect(H.T.words).toContain('your gilts pay 50% of each year of your plan’s ladder');
    // at the tool's own prices the same record 15% less is short of the ladder, and is counted so
    const D0 = answerOf(down);
    expect(D0.T.held.said[0]).toBe('giltsShareOfLadder');
    expect(D0.T.held.ladderShare).toBeCloseTo(0.85, 2);
  }, 300_000);

  it('the line under "How what you hold was counted" says which value was used and the date of the tool\'s prices', async () => {
    const plan = again(leeWithNovember(raw(lee()), { gilts: 80000 }));   // far from the ladder: the block shows
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.rv.heldTest && R.rv.heldTest.state).toBe('done');
    expect(R.text).toMatch(/at the day’s prices \(the tool’s prices of 10 December 2026\)|10 December 2026/);
  }, 300_000);
});

describe('The Review\'s table sets the plan\'s gilts beside what is held like for like', () => {
  it('the plan\'s side at the day\'s prices: the same make-up, the ladder at what it is worth; one sum for the table and for "differs"', () => {
    const V = { plan: { amounts: { shares: 0, bonds: 147000, cash: 30000, other: 0 }, total: 177000, gilts: 147000, cash: 30000, left: 0, invested: false }, held: { amounts: { shares: 18000, bonds: 133500, cash: 22000, other: 0 }, total: 173500 } };
    const P = planAtDayOf(V, { value: 133400, asOf: '2026-12-10' });
    // the ladder at the day's value, the cash its cash years need, and what is left of the pension held over those two, as cash
    expect(P.amounts).toEqual({ shares: 0, bonds: 133400, cash: 30000 + (173500 - 133400 - 30000), other: 0 });
    expect(P).toMatchObject({ gilts: 133400, cash: 30000, left: 10100, at: 'day', asOf: '2026-12-10', total: 173500 });
    expect(gapOf(V.held, P)).toBe(18100);   // the cash: 40,100 against 22,000
    // a way that invests what is left keeps it as shares; a pension short of the ladder and its cash has nothing left over
    expect(planAtDayOf({ ...V, plan: { ...V.plan, invested: true } }, { value: 133400 }).amounts).toEqual({ shares: 10100, bonds: 133400, cash: 30000, other: 0 });
    expect(planAtDayOf(V, { value: 150000 })).toMatchObject({ left: 0, total: 180000 });
    // nothing to value it with: no day-priced side, and the page shows the plan's own (7.27.0)
    expect(planAtDayOf(V, null)).toBe(null);
    expect(planAtDayOf(V, { value: 0 })).toBe(null);
  });

  it('Lee, far from the ladder: the table\'s plan column is the day-priced side, its gilts the figure the counting line gives, and the words say so', async () => {
    const plan = again(leeWithNovember(raw(lee()), { gilts: 80000 }));
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    const V = R.rv.heldVsPlan, P = V.planDay;
    expect(P && P.at).toBe('day');
    // (F1b) read on 11 December, the tool's prices are the day before's: said as the latest it holds, with their date
    expect(R.text).toContain('is worth at the latest gilt prices we hold (10 December 2026), £' + Math.round(P.gilts).toLocaleString('en-GB') + ',');   // the one value: the counting line's and the table's
    expect(P.gilts).not.toBe(V.plan.gilts);                // not the plan's cost at its own yield
    const cell = (k, i) => R.doc.querySelector('[data-rv-held-row="' + k + '"]').children[i].textContent.replace(/[^0-9]/g, '');
    expect(cell('bonds', 1)).toBe(String(Math.round(P.amounts.bonds)));
    expect(cell('bonds', 2)).toBe(String(Math.round(V.held.amounts.bonds)));
    expect(cell('cash', 1)).toBe(String(Math.round(P.amounts.cash)));
    expect(text(planHoldsWords(P))).toMatch(/its gilts, £[\d,]+ at the day’s gilt prices \(the real-yield curve of 10 December 2026\)/);
    expect(R.text).toMatch(/its gilts, £[\d,]+ at the latest gilt prices we hold \(10 December 2026\)/);
    expect(R.text).toContain('Its gilts are counted at those prices, as a platform shows yours, so a move in gilt prices alone shows no difference here.');
    expect(R.text).not.toContain('holds its gilts at its yield');
    // a plan with no day-priced side keeps 7.27.0's words
    expect(planHoldsWords(V.plan)).toContain('its gilts at its yield, ');
  }, 300_000);
});

describe('History\'s named starts on what is held', () => {
  it('each real start replays what Lee holds: never bought again, said in plain words', () => {
    const { T, one } = answerOf(lee());
    const p = { ...build(T.settings), held: T.held.held };
    const rows = namedStartRows(T.settings.strategyId, p);
    const ran = rows.filter((x) => !x.tooShort);
    expect(ran.length).toBeGreaterThan(0);
    for (const x of ran) expect(x.kind).toBe('held');
    const h = text(historyTabHtml({ strategyId: T.settings.strategyId, name: 'Full index-linked gilt ladder', a: oneAnswer(one.r, one.p), rows }));
    expect(h).toMatch(/what you hold (paid every year in full|ran short from \d+)/);
    expect(h).not.toMatch(/bought by contract|undefined|NaN/);
    expect(one.r.asHeld).toBe(true);
  }, 120_000);
});

describe('The Stress tester\'s card and Try a strategy on what is held', () => {
  it('the card says nothing is bought again; a try on what is held unless the way or the pots change', () => {
    const { T, one } = answerOf(lee());
    const head = text(heldCardHeadHtml(one.r, { pctText, RUIN_BARS }));
    expect(head).toMatch(/^Tested on what you hold: nothing is bought again\./);
    expect(head).toMatch(/of 1,470 real histories|of [\d,]+ real histories/);
    expect(head).not.toMatch(/bought today|no uncertainty|undefined|NaN/);
    expect(heldCardHeadHtml({ ...one.r, asHeld: false }, { pctText, RUIN_BARS })).toBeNull();
    expect(tryOnHeldOf(T, [{ id: 'income' }]).onHeld).toBe(true);
    expect(tryOnHeldOf(T, [{ id: 'income' }]).extra.held).toBe(T.held.held);
    for (const id of ['way', 'pot', 'isa', 'isaPolicy']) expect(tryOnHeldOf(T, [{ id }])).toEqual({ onHeld: false, extra: {} });
    const esc = (x) => x;
    expect(tryHeldLineHtml(T, true, { esc, potsNote: 'P' })).toContain(T.words);
    expect(tryHeldLineHtml(T, false, { esc, potsNote: 'P' })).toBe('<p class="hint" data-try-from-pots="1">P</p>');
    expect(tryHeldLineHtml({ ...T, held: null }, true, { esc, potsNote: 'P' })).toBe('');
  }, 120_000);
});

describe('3. no page says "cannot be bought" when the plan is tested on what is held', () => {
  it('Lee as recorded, and Lee with an income the pension could not buy again today: a count on every page, never "cannot be bought"', async () => {
    const big = raw(lee());
    const ss = big.stressTool.settings;
    ss.incomeSteps = ss.incomeSteps.map((x) => ({ ...x, amount: x.amount * 2 }));
    ss.baseSalary = ss.incomeSteps[0].amount;
    ss.targetSchedule = (ss.targetSchedule || []).map((v) => (v == null ? v : v * 2));
    for (const plan of [lee(), again(big)]) {
      const P = await pagesOf(plan);
      expect(P.T.held).toBeTruthy();
      expect(P.lasts).not.toBeNull();
      const words = [P.R.text, P.F.text, text(P.a.html), P.lead].join(' | ');
      expect(words).not.toMatch(/cannot be bought|not affordable|lower the income/i);
      expect(P.R.text).toContain(P.a.sentence);
    }
  }, 600_000);
});

describe('5. holdings that match the plan exactly', () => {
  it('the plan\'s own result figure for figure (the way\'s own input), and no block', async () => {
    const plan = lee();
    const { T } = answerOf(plan);
    // the record that holds what the run from today's figures holds: its gilts and the rest in cash, the total unchanged
    const p = build(T.settings);
    const rp = stressTestStrategy(T.settings.strategyId, p).plan;
    const total = T.held.V.held.total;
    const gilts = Math.round(rp.giltsCost);
    const exact = again(leeWithNovember(raw(plan), { gilts, cash: total - gilts, shares: 0 }));
    const E = answerOf(exact);
    expect(E.T.held.said).toEqual(['asPlanHolds']);
    expect(E.T.held.differs).toBe(false);
    const own = run(E.T.settings);
    expect(E.one.r.ruin).toEqual(own.r.ruin);
    expect(fromHereOf(E.one.r, E.one.p)).toEqual(fromHereOf(own.r, own.p));
    const R = await reviewPage(exact, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.rv.heldTest == null || !R.rv.heldTest.held).toBe(true);
    expect(R.doc.querySelector('[data-rv-held-test]')).toBeNull();
  }, 300_000);
});

describe('6. how short, in today\'s money, on hand-made runs', () => {
  const need = () => 10000;
  const walk = (short) => ({ short });
  it('flat futures, one bad year: the one future short says the year, the pounds and the share, to the pound', () => {
    const rep = shortReportOf([walk([0, 0, 0, 0, 0]), walk([0, 0, 2500, 0, 0]), walk([0, 0, 0, 0, 0])], need, 5);
    expect(rep).toEqual({ shortBy: [null, [0, 0, 2500, 0, 0], null], asked: [10000, 10000, 10000, 10000, 10000] });
    const d = { futures: 3, howShort: howShortOf({ futuresMc: rep }, { runFirstTaxYear: 2026 }) };
    expect(howShortWords(d)).toBe('The one future that falls short is short only in 2028/29, by £2,500 (about a quarter of that year’s income from the pension); every other year is paid in full.');
  });
  it('some paid in full again, some short to the end: each group, its tax years and its middle future', () => {
    const rep = shortReportOf([walk([0, 0, 0, 0, 0]), walk([0, 0, 2500, 0, 0]), walk([0, 1000, 0, 3000, 0]), walk([0, 0, 0, 4000, 6000])], need, 5);
    const d = { futures: 4, howShort: howShortOf({ futuresMc: rep }, { runFirstTaxYear: 2026 }) };
    expect(howShortWords(d)).toBe('Of the 3 futures that fall short, 2 are short in some years between 2027/28 and 2029/30 and then paid in full again to the end: £2,500 in all in the middle one (about a quarter of the income from the pension in the one year it is short).'
      + ' 1 first falls short in 2029/30 and stays short to the end: about £5,000 a year is not paid (about half of the income from the pension in those years).');
  });
  it('a run with nothing short says nothing new', () => {
    expect(shortReportOf([walk([0, 0, 0]), walk([0.4, 0, 0])], need, 3)).toEqual({});
    expect(howShortOf({ futuresMc: {} }, { runFirstTaxYear: 2026 })).toBeNull();
    expect(howShortWords({ futures: 2, howShort: null })).toBe('');
  });
  it('the engine reports it for a ladder run: the futures short and the need each year, today\'s money', () => {
    const { one, lasts } = answerOf(lee());
    const f = one.r.futuresMc;
    if (lasts.short > 0) {
      expect(f.shortBy.filter(Boolean).length).toBe(lasts.short);
      expect(f.asked.length).toBe(lasts.years);
      expect(lasts.howShort).not.toBeNull();
    } else expect(lasts.howShort).toBeNull();
  }, 120_000);
});

describe('7. reading saves nothing; nothing stored moves', () => {
  it('Lee as stored is byte for byte the same after every page read and run', async () => {
    const plan = lee();
    const before = JSON.stringify(plan);
    await pagesOf(plan);
    expect(JSON.stringify(plan)).toBe(before);
  }, 300_000);
  it('the engine and the saved-plan versions do not move', () => {
    expect(ENGINE_VERSION).toBe('6.43.0');   // 6.43.0 came with 7.34.0 (src/strategies/version.js), not with this change
    expect(SCHEMA_VERSION).toBe(4);
  });
});
