/**
 * Pat (tests/helpers/patHeld.js), made up from scratch: a gilt ladder with rotation, locked, whose own list of holdings names
 * real gilts from the public list, a world shares fund, a little cash, one company's shares in a second pension account and
 * one company's shares in the ISA. The list is what every page shows and what the test counts (holdings as held):
 *   1. the list as Pat holds it: the cases it is built to hold
 *   2. the test counts it: each gilt for the years it pays, the rest with the money outside the ladder, the ISA from the list
 *   3. one table of what pays each year as held, reconciled to the pound with what the test starts from and ends with
 *   4. no page says what Pat holds is the plan's cash, or that a year is paid when it is not
 *   5. one count: the Review, the Stress tester, the plan document's lead, From here, This period, and a lock made today
 *   6. Pat without the list: the count as before (the pages' words: tests/heldList.identity.slow.test.js)
 * Every person and figure here is made up.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { buildPat, PAT_FILE, patPlan, patWithoutList, patLines, PAT_OPEN, PAT_ISA_LINE, PAT_POTS, PAT_DECEMBER } from './helpers/patHeld.js';
import { at, asRead } from './helpers/joOneAnswer.js';
import { buildAsStamped } from './helpers/fixtureStamp.js';
import { reviewPage } from './helpers/joHeld.js';
import { thisPeriodPage } from './helpers/thisPeriodPage.js';
import { lockKim } from './helpers/kimLock.js';
import { unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { installFromHere } from '../src/ui/fromHereUi.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { testTodayLeadHtml } from '../src/ui/components/PlanDocumentView.js';
import { countSentenceOf } from '../src/ui/fromHereView.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { heldYearsHtml, stressLadderHtml, heldYearsText } from '../src/ui/heldYearsView.js';
import { heldListHtml, heldListFoldedHtml } from '../src/ui/heldListView.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';

const MC = 120, STRIDE = 24;
const NOW = PAT_OPEN;
const text = (html) => new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document.getElementById('b').textContent.replace(/\s+/g, ' ').trim();
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const buildOn = (now) => (s) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const build = buildOn(NOW);
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId, held ? { ...p, held } : p) }); };
const sum = (xs) => xs.reduce((t, x) => t + (+x || 0), 0);
const T_of = (plan) => testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build });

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
  return { text: text(doc.getElementById('fromHereResults').innerHTML) };
}

const PAT = patPlan();
const T = T_of(PAT);
const ONE = run(T.settings, runWithHeld(T).held || null);
const Y = heldYearsOf({ plan: PAT, T, planOf: build, r: ONE.r });
const L = T.held.list;
const rowOf = (y) => Y.rows.find((r) => r.Y === y);
const F0 = 2026;   // the tax year Pat opens the pages in

describe('0. the fixture', () => {
  it('is what the app’s own lock and month code make of Pat (PAT_WRITE=1 writes it again)', async () => {
    // (7.36.0, one clock) the fixture was locked when the State Pension's first-year share was counted in whole months: it is
    // built again with that count put back (tests/helpers/spShareAsBefore.js), as it keeps the version it was locked under
    vi.resetModules();
    vi.doMock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
    // (7.44.0) and with the first year's age counted from the stored copy (64), as it was locked under (tests/helpers/runAgeAsBefore.js)
    vi.doMock('../src/services/PlanTiming.js', async (orig) => (await import('./helpers/runAgeAsBefore.js')).runAgeAsBefore(await orig()));
    const built = JSON.stringify((await import('./helpers/patHeld.js')).buildPat(), null, 1) + '\n';
    vi.doUnmock('../src/utils/StatePensionUtils.js');
    vi.doUnmock('../src/services/PlanTiming.js');
    vi.resetModules();
    if (process.env.PAT_WRITE === '1') writeFileSync(PAT_FILE, built);
    const fixture = JSON.parse(readFileSync(PAT_FILE, 'utf8'));
    expect(buildAsStamped(JSON.parse(built), fixture)).toEqual(fixture);   // the fixture keeps the version it was locked under
  });
});

describe('1. Pat’s list holds the cases it is built to hold', () => {
  const { three, gap, conventional } = patLines(PAT);
  const firstRung = L.firstRung;
  const g = (pred) => L.gilts.find(pred);
  it('a gilt ending in the March before the last cash year counts for the first rung year, and pays the one after from what it carries', () => {
    const G = g((x) => x.ends.slice(5, 7) === '03' && +x.ends.slice(0, 4) === firstRung - 1);
    expect(G).toBeTruthy();
    expect(G.countsFor).toEqual({ year: firstRung, why: 'firstRung' });
    expect(rowOf(firstRung).carriedOn).toBeGreaterThan(0);
    expect(rowOf(firstRung + 1).fromCarried).toBeGreaterThan(rowOf(firstRung + 1).need * 0.8);
  });
  it('gilts ending in August and in November each count for the tax year that starts after they end', () => {
    for (const m of ['08', '11']) {
      const G = g((x) => x.status === 'counted' && x.ends.slice(5, 7) === m);
      expect(G, m).toBeTruthy();
      expect(G.countsFor.year).toBe(+G.ends.slice(0, 4) + 1);
    }
  });
  it('one gilt is sized for three years: it pays its own and carries the money for the two after', () => {
    expect(rowOf(three[0]).carriedOn).toBeGreaterThan(rowOf(three[1]).need + rowOf(three[2]).need * 0.9);
    for (const y of three.slice(1)) { expect(rowOf(y).funded).toBe(true); expect(rowOf(y).fromCarried).toBeGreaterThan(rowOf(y).need * 0.9); }
  });
  it('three years with no gilt and too little carried into them: a true gap, paid by selling shares', () => {
    for (const y of gap.slice(1)) { expect(rowOf(y).funded).toBe(false); expect(rowOf(y).sold.shares).toBeGreaterThan(0); }
  });
  it('a fixed-interest gilt in a rung year is a gilt; one ending before the first rung year is money for the cash years', () => {
    expect(g((x) => x.status === 'counted' && x.type === 'conventional').countsFor.year).toBe(conventional);
    expect(g((x) => x.status === 'cashYears').type).toBe('conventional');
    expect(T.held.said).toContain('giltsForCashYears');
  });
  it('a second pension account, and its line counted as one company’s shares', () => {
    expect(L.accounts).toEqual(['Second pension']);
    expect(T.held.said).toContain('countedAsSaid');
  });
});

describe('2. the test counts the list', () => {
  it('its gilts from the list, the rest outside the ladder, every pound accounted for', () => {
    expect(T.drawing).toBe(true);
    expect(T.held.said[0]).toBe('giltsFromList');
    const F = T.held.fromList;
    // what the list's gilts pay within the plan is the ladder; what they pay after it, and those not counted year by year, are
    // bonds outside the ladder; the record's bonds beyond the list's gilts too
    // ... and the gilts ending after the plan count in its last year, money left at the end, never spent before (H)
    const ladder = sum(T.held.held.ladder.map((r) => r.pays));
    const fromRows = sum(L.rows.filter((r) => r.year > F0).map((r) => r.pays));
    expect(ladder).toBeCloseTo(fromRows + F.valueBeyond, 6);
    expect(F.valueBeyond).toBeGreaterThan(0);
    // (the record's bonds above the list's gilts within the margin, every bond on the list a gilt: a platform's prices, not bonds)
    expect(T.held.held.outside.bonds || 0).toBeCloseTo(F.valueOutside + Math.max(0, F.recordBonds - F.valueGilts) - (F.atOtherPrices || 0), 6);
  });
  it('the ISA: the one figure every page says (December’s record, newer than the list), held as the list holds it; less than the plan’s figure (G, H)', () => {
    expect(T.held.said).toContain('isaFromList');
    expect(T.held.said).not.toContain('isaAsPlanned');
    expect(T.held.isaFromList).toEqual({ amount: PAT_DECEMBER.isa, list: PAT_ISA_LINE, plan: PAT_POTS.isa });
    expect(T.held.held.outside.own).toContainEqual({ amount: PAT_DECEMBER.isa, preset: 'singleCompany' });
    expect(PAT_DECEMBER.isa).toBeLessThan(PAT_POTS.isa);
  });
});

describe('3. one table of what pays each year as held, reconciled to the pound', () => {
  it('each row: its need is paid by its gilts, money carried, cash, selling, or not paid', () => {
    for (const r of Y.rows) expect(r.byGilts + r.fromCarried + r.fromCash + r.soldTotal + r.short, String(r.Y)).toBeCloseTo(r.need, 6);
  });
  it('each kind held: what it starts at is what it pays, what charges take and what is left', () => {
    const S = Y.start, E = Y.end, Tt = Y.totals, C = Y.charges;
    // (the note list, A) what a short gilt pays above its worth today comes into the cash in the year it is paid
    expect(S.cash + Tt.carriedOn + Tt.cashArrives).toBeCloseTo(Tt.fromCash + Tt.fromCarried + E.cash, 2);
    expect(S.bonds).toBeCloseTo(Tt.bonds + E.bonds, 2);
    expect(S.shares).toBeCloseTo(Tt.shares + C.shares + E.shares, 2);
    expect(S.own).toBeCloseTo(Tt.own + C.own + E.own, 2);
  });
  it('the table’s gilts are the list’s, and what it starts from is what the test starts from', () => {
    const within = sum(L.rows.filter((r) => r.year > F0).map((r) => r.pays)) + T.held.fromList.valueBeyond;
    expect(Y.totals.byGilts + Y.totals.carriedOn).toBeCloseTo(within, 2);
    const O = T.held.held.outside;
    expect(Y.start.cash).toBeCloseTo(O.cash, 6);
    expect(Y.start.bonds).toBeCloseTo(O.bonds, 6);
    expect(Y.start.shares).toBeCloseTo(O.shares, 6);
    expect(Y.start.own).toBeCloseTo(sum(O.own.map((o) => o.amount)), 6);
  });
  it('what the test starts from adds up to the list’s gilts and the record’s other classes (B)', () => {
    const F = T.held.fromList;
    const pen = T.held.V.held.amounts;   // the Review's "You hold" column
    // gilts: counted year by year (their value today), outside the ladder, for the cash years; the rest of the record's bonds
    expect(F.valueCounted + F.valueOutside + F.valueForCash + F.valueBeyond).toBeCloseTo(F.valueGilts, 6);
    expect(Y.recon.gilts).toBeCloseTo(0, 6);
    expect(Y.recon.cash).toBeCloseTo(0, 6);
    expect(Y.recon.sharesAndOther).toBeCloseTo(0, 6);
    expect(pen).toBeTruthy();
  });
  it('a year a larger earlier gilt covers shows the money carried', () => {
    const { three } = patLines(PAT);
    const h = heldYearsHtml(Y);
    const row = new JSDOM(h).window.document.querySelector('[data-held-year="' + three[1] + '"]');
    expect(row.getAttribute('data-funded')).toBe('1');
    expect(heldYearsText(Y).find((t) => t.startsWith(three[1] + '/'))).toMatch(/carried £/);
  });
});

describe('3b. the years before the first gilt year, plain (H)', () => {
  it('what they need, what cash and the gilts pay, what is left to come from selling beside what can be sold today', () => {
    const N = Y.near;
    expect(N.firstGiltYear).toBe(L.firstRung);
    expect(N.cash + N.interest + N.selling + N.short).toBeCloseTo(N.need, 2);
    const t = text(heldYearsHtml(Y));
    expect(t).toContain('the first year one of your gilts repays, your plan takes £' + Math.round(N.need).toLocaleString('en-GB'));
    expect(t).toContain('is left to come from selling your other holdings, which are worth £' + Math.round(N.worth).toLocaleString('en-GB') + ' today');
    expect(t).not.toMatch(/\byou should\b|\bsell your\b/i);
  });
});

describe('4. no page says what Pat holds is the plan’s cash, or that a year is paid when it is not', () => {
  const NOT = [/Cash set aside/, /your plan’s cash years/i];
  it('the Stress tester’s ladder section: what Pat holds, year by year; the plan’s ladder under its own title', () => {
    const t = text(stressLadderHtml(ONE.r, { heldYears: Y }));
    expect(t).toContain('What you hold, year by year');
    expect(t).toContain('Your plan’s ladder, year by year');
    for (const re of NOT) expect(t).not.toMatch(re);
  });
  it('Moving: the years as held and the list, by account', () => {
    const t = text(heldYearsHtml(Y, { moving: true }) + heldListHtml(PAT.holdings, L, { locked: true }));
    for (const re of NOT) expect(t).not.toMatch(re);
    expect(t).toContain('Second pension');
    expect(t).toContain('ISA');
    const funded = Y.rows.filter((r) => r.funded).length;
    expect(funded).toBeLessThan(Y.rows.length);
    expect(t).toContain(funded + ' of ' + Y.rows.length + ' years are paid by your gilts');
    expect(t).not.toMatch(new RegExp('\\b' + Y.rows.length + ' of ' + Y.rows.length + ' years'));
  });
  it('the Review: counted from the list, said so; its list folded beside what you hold', async () => {
    const R = await reviewPage(PAT, { now: NOW, mcRuns: MC, stride: STRIDE });
    for (const re of NOT) expect(R.text).not.toMatch(re);
    expect(R.text).toContain('Your gilts are counted from your list');
    expect(R.text).toContain('Your ISA, £' + PAT_DECEMBER.isa.toLocaleString('en-GB') + ' (your latest figure; your list says £' + PAT_ISA_LINE.toLocaleString('en-GB') + '), is counted as your list holds it');
    // (H) one ISA, one record: the table, the line by class, and the test read December's record (dated January 2027)
    expect(R.text).toContain('ISA£' + PAT_DECEMBER.isa.toLocaleString('en-GB') + 'January 2027');
    expect(R.text).toContain('Your pension by class in January 2027: shares £' + PAT_DECEMBER.shares.toLocaleString('en-GB'));
    expect(R.text).not.toContain('Other holdings are counted like gold');
    expect(R.doc.querySelector('[data-rv-held-list]')).toBeTruthy();
    expect(text(heldListFoldedHtml(L, PAT.holdings))).toContain('Your list on Moving');
  }, 300_000);
});

describe('5. one count on every page', () => {
  it('the Review, the Stress tester, the plan document’s lead, From here and This period', async () => {
    const lasts = fromHereOf(ONE.r, ONE.p);
    const a = testTodayAnswerOf(T, ONE, { wayName: '' });
    const R = await reviewPage(PAT, { now: NOW, mcRuns: MC, stride: STRIDE });
    const F = await fromHerePage(PAT);
    const TP = await thisPeriodPage(PAT, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(a.sentence).toContain(countSentenceOf(lasts).replace(/^Of/, 'of'));
    expect(text(testTodayLeadHtml(a))).toContain(a.sentence);
    expect(R.text).toContain(a.sentence);
    expect(F.text).toContain(countSentenceOf(lasts));
    expect(TP.text).toContain(a.sentence);
    expect(R.rv.lasts.full + ' of ' + R.rv.lasts.futures).toBe(lasts.full + ' of ' + lasts.futures);
    // the table's futures sentence is that count's
    if (Y.shortFutures) expect(Y.shortFutures).toBe(lasts.futures - lasts.full);
  }, 600_000);
  it('a lock made today records that count', () => {
    const un = new Date(NOW.getTime() - 3 * 3600 * 1000);
    const U = at(un, () => unlockPatch(PAT, { now: un }));
    expect(U.ok).toBe(true);
    const open = asRead(applyPatch(PAT, U.patch), NOW);
    const Tu = testTodayOf(open, contextFor(open, { now: NOW }));
    const p = enginePlanOf({ settings: Tu.run, now: NOW.toISOString() });
    const day = fromHereOf(stressTestStrategy(Tu.run.strategyId, { ...p, held: Tu.held.held }), p);
    const Lk = lockKim(open, NOW);
    expect(Lk.P.ok).toBe(true);
    const B = Lk.plan.planDocument.heldAtLock;
    expect(B.counted.said).toEqual(Tu.held.said);
    for (const k of ['futures', 'full', 'chance']) expect(B.result[k], k).toBe(day[k]);
  }, 600_000);
});

describe('6. Pat without the list', () => {
  it('the count from the record’s totals, as before: nothing from a list', () => {
    const W = T_of(patWithoutList());
    expect(W.held.said).not.toContain('giltsFromList');
    expect(W.held.said).not.toContain('isaFromList');
    expect(W.held.fromList).toBeUndefined();
    const Yw = heldYearsOf({ plan: patWithoutList(), T: W, planOf: build });
    expect(Yw.assumed).toBe(true);
    expect(text(heldYearsHtml(Yw))).toContain('which years they pay is assumed');
  });
  it('the engine and the stored shape do not move', () => {
    expect(ENGINE_VERSION).toBe('6.53.0');
    expect(SCHEMA_VERSION).toBe(4);
  });
});
