/**
 * A lump sum expected in a year an amount kept as what is taken covers (the gilt ladder ways, tested on what is held).
 *
 * The plan's own years take a lump sum off the need of the year it arrives (services/PlanNeed.js applyWindfallsToNeed). With an
 * amount kept, the years it covers are that amount, not the plan's: until now the lump's part of those years simply went, and
 * the money was counted in nobody's pocket. It is now money held from the year it arrives (strategies/AsHeld.js lumpsHeldOf),
 * cash outside the ladder that keeps its value, read by the one walk every page reads.
 *
 * Kim is made up (tests/helpers/kimHeld.js): £1,900 a month kept, the same in pounds, until the end of 2029/30, and £12,000
 * expected in 2028/29. Pots & Valves (made up, from the plan corpus's draft) places a lump sum itself. Every figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { reviewPage } from './helpers/joHeld.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf, lastsInputOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { stressTestStrategy, heldYearsWalk, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { lumpsHeldOf } from '../src/strategies/AsHeld.js';
import { windfallUsedOf, applyWindfallsToNeed } from '../src/services/PlanNeed.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { heldYearsHtml, heldYearsText } from '../src/ui/heldYearsView.js';
import { takeCountedLines } from '../src/ui/reviewView.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { chancePct } from '../src/services/OneAnswer.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { installFromHere } from '../src/ui/fromHereUi.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { planFor } from '../src/answers/plan/lastsRun.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';

const MC = 60, STRIDE = 36, NOW = KIM_OPEN;
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId, held ? { ...p, held } : p) }); };
const words = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const TAKE = { monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' };
const LUMP = { label: 'Lump sum', year: 2, amount: 12000, wrapper: 'cash' };   // plan year 2 = 2028/29 (the plan's first is 2026/27)
const withLump = (pl, lumps = [LUMP]) => ({ ...pl, stressTool: { ...pl.stressTool, settings: { ...pl.stressTool.settings, windfalls: lumps } } });
const KIM = kimPlan();
const KIMT = { ...KIM, takingNow: TAKE };

function readOf(plan) {
  const T = testTodayOf(plan, contextFor(plan, { now: NOW }), { planOf: build });
  const one = run(T.settings, runWithHeld(T).held || null);
  const Y = heldYearsOf({ plan, T, planOf: build, r: one.r });
  return { T, one, Y, d: fromHereOf(one.r, one.p) };
}

describe('what a lump sum paid of each year, read back once (PlanNeed.windfallUsedOf)', () => {
  it('is applyWindfallsToNeed’s own figure, from the two arrays a plan carries', () => {
    const W = [0, 10000, 0, 0, 3000], need = [5000, 6000, 3000, 1000, 2000];
    const { usedByYear, carryByYear } = applyWindfallsToNeed(need, W);
    expect(windfallUsedOf({ windfallByYear: W, windfallCarryByYear: carryByYear })).toEqual(usedByYear);
    expect(usedByYear).toEqual([0, 6000, 3000, 1000, 2000]);
  });
  it('none without a lump sum, and none where the plan’s pension is closed for some years (its carry holds the ISA too)', () => {
    expect(windfallUsedOf({ windfallByYear: [0, 0], windfallCarryByYear: null })).toBeNull();
    expect(windfallUsedOf({ windfallByYear: [0, 5], windfallCarryByYear: [0, 0], pensionLock: { years: 1 } })).toBeNull();
  });
});

describe('lumpsHeldOf: by hand', () => {
  // £10,000 arrives in year 1; the plan spends £6,000 of it on year 1, £3,000 on year 2 and £1,000 on year 3; £3,000 more in year 4
  const W = [0, 10000, 0, 0, 3000];
  const { carryByYear } = applyWindfallsToNeed([5000, 6000, 3000, 1000, 2000], W);
  const p = { windfallByYear: W, windfallCarryByYear: carryByYear };
  it('an amount kept for years 0 to 2: the £9,000 the plan spent in those years is held from year 1; the £1,000 of year 3 stays with year 3', () => {
    const L = lumpsHeldOf(p, 3, 10);
    expect(L.byYear).toEqual([0, 9000, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(L.lumps).toEqual([{ y: 1, amount: 9000 }]);
  });
  it('kept for every year: each lump held whole from the year it arrives', () => {
    expect(lumpsHeldOf(p, 10, 10).lumps).toEqual([{ y: 1, amount: 10000 }, { y: 4, amount: 2000 }]);
  });
  it('nothing kept, or a lump only after the years kept: nothing', () => {
    expect(lumpsHeldOf(p, 0, 10)).toBeNull();
    expect(lumpsHeldOf(p, 1, 10)).toBeNull();
  });
});

describe('Kim: £1,900 a month kept until 2029/30 and £12,000 expected in 2028/29', () => {
  const A = readOf(KIMT), B = readOf(withLump(KIMT)), N = readOf(withLump(KIM));
  it('the count is not the same with and without the £12,000 (on the base it was)', () => {
    expect(B.d.full).toBeGreaterThan(A.d.full);
    expect(B.one.r.assumes).toContain('lumpInDrawYearsAsCash');
    expect(A.one.r.assumes).not.toContain('lumpInDrawYearsAsCash');
  });
  it('the year table: 2028/29 says the £12,000 arrives, and it pays £12,000 of what selling paid (by hand: £18,832 less £12,000)', () => {
    const a = A.Y.rows.find((r) => r.Y === 2028), b = B.Y.rows.find((r) => r.Y === 2028);
    expect(b.need).toBeCloseTo(a.need, 6);
    expect(b.arrives).toBeCloseTo(12000, 6);
    expect(b.fromLump).toBeCloseTo(12000, 6);
    expect(Math.round(a.soldTotal)).toBe(18832);
    expect(b.soldTotal).toBeCloseTo(a.soldTotal - 12000, 6);
    // the years before it read as they did; the table's words
    for (const Yr of [2026, 2027]) expect(heldYearsText(B.Y).find((t) => t.startsWith(Yr + '/'))).toBe(heldYearsText(A.Y).find((t) => t.startsWith(Yr + '/')));
    expect(heldYearsText(B.Y).find((t) => t.startsWith('2028/'))).toBe('2028/29: £21,701 — gilts £2,869; expected £12,000; selling other holdings £6,832');
    const html = words(heldYearsHtml(B.Y));
    expect(html).toContain('£12,000 you expect this year is counted as cash you hold from the start of the year.');
    expect(html).toContain('£12,000 of it from the money you expect');
  });
  it('the “Before …” sentence counts it beside what is held today', () => {
    const t = words(heldYearsHtml(B.Y));
    expect(t).toContain('£21,758 is left to come from selling your other holdings, which are worth £31,533 today, and the £12,000 you expect in 2028/29: £21,775 more than that. If prices only keep pace with inflation, these pay it, before charges.');
    expect(words(heldYearsHtml(A.Y))).toContain('£21,758 is left to come from selling your other holdings, which are worth £31,533 today: £9,775 more than that.');
  });
  it('the cash reconciles: held + expected + what the gilts pay above their years = what pays years + what is left', () => {
    const T = B.Y.totals, S = B.Y.start, E = B.Y.end;
    // (the note list, A) and what the short gilt pays above its worth today, in the year it is paid
    expect(S.cash + T.arrives + T.carriedOn + T.cashArrives).toBeCloseTo(T.fromCash + T.fromCarried + T.fromLump + E.cash, 4);
    expect(words(heldYearsHtml(B.Y))).toMatch(/Cash: £[\d,]+ held, £12,000 you expect in the years what you take covers, £349 a short gilt pays above what it is worth today, and £[\d,]+ your gilts pay above/);
  });
  it('the Review says how it was counted', () => {
    const lines = takeCountedLines({ assumes: [], take: { assumes: B.one.r.assumes, said: { monthly: 1900, rises: 'none', untilTaxYear: 2029 } } });
    expect(lines.find((l) => l.k === 'lumpInDrawYearsAsCash').text).toBe('A lump sum you expect in a year your amount covers is counted as cash you hold from that year.');
  });
  it('with no amount kept nothing moves: the lump is taken off the plan’s year as before', () => {
    const plain = readOf(KIM);
    expect(N.one.r.assumes).not.toContain('lumpInDrawYearsAsCash');
    expect(N.Y.rows.find((r) => r.Y === 2028).need).toBeCloseTo(plain.Y.rows.find((r) => r.Y === 2028).need - 12000, 6);
    expect(N.Y.totals.arrives).toBe(0);
  });
  // (the money held for later years) the plan's year after the years kept needs less, so a future whose years before it were paid
  // early from later years has more left for them: never fewer pay in full (before, those futures fell short in the years kept,
  // before the lump's year, and the count did not move)
  it('a lump expected after the years kept (2031/32) is taken off the plan’s year’s need, as before: never fewer futures pay in full', () => {
    const late = readOf(withLump(KIMT, [{ ...LUMP, year: 5 }]));
    expect(late.one.r.assumes).not.toContain('lumpInDrawYearsAsCash');
    expect(late.Y.totals.arrives).toBe(0);
    expect(late.d.full).toBeGreaterThanOrEqual(A.d.full);
  });
});

describe('the four pages give one count (Kim, the amount kept and the lump expected)', () => {
  it('the Stress tester, From here, the Review and the year table’s walk', async () => {
    // a smaller lump, so the count is neither none nor every future
    const plan = withLump(KIMT, [{ ...LUMP, amount: 4000 }]);
    const { T, one, Y, d } = readOf(plan);
    expect(d.full).toBeGreaterThan(readOf(KIMT).d.full);
    expect(d.full).toBeLessThan(d.futures);
    // the Stress tester's answer: its count is From here's reading of the one run
    const a = testTodayAnswerOf(T, one, { wayName: '' });
    expect(words(a.html)).toContain('That is ' + chancePct(d.chance) + ' of the futures');
    // the Review
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.rv.lasts.full + ' of ' + R.rv.lasts.futures).toBe(d.full + ' of ' + d.futures);
    // From here as it opens
    const dom = new JSDOM('<p id="fhStartNote"></p><select id="fhStrategy"></select><input id="fhPot"><input id="fhIsa"><input id="fhYears"><input id="fhAmount">'
      + '<select id="fhIncomeMode"><option value="flat">flat</option><option value="steps">steps</option></select><div id="fhAmountWrap"></div><div id="fromHereResults"></div><div id="fromHereLadder"></div>');
    const win = dom.window, doc = win.document;
    const fhRuns = [];
    installFromHere(win, doc, {
      flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], contextFor, todayOf: () => NOW, dayKeyOf, lastsInputOf,
      strategyPlanFor: build, tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, stressTestStrategy, names: STRATEGY_NAMES,
      runInWorker: async (type, payload) => { const x = run(payload.settings, payload.held || null); fhRuns.push(x); return x; },
      refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
    });
    await win.resetFromHereUI();
    await win.runFromHereUI();
    // its first run is the boxes as filled, on what is held (the rows after it try other amounts)
    const F = fromHereOf(fhRuns[0].r, fhRuns[0].p);
    expect(F.full + ' of ' + F.futures).toBe(d.full + ' of ' + d.futures);
    expect(words(doc.getElementById('fromHereResults').innerHTML)).toContain(chancePct(d.chance));
    // the year table: its futures that fall short are the count's, and its walk is the test's own context (the lump in it)
    expect(Y.shortFutures).toBe(d.futures - d.full);
    const W = heldYearsWalk(T.settings.strategyId, { ...build(T.settings), held: runWithHeld(T).held });
    expect(W.years.find((t) => t.Y === 2028).arrives).toBeCloseTo(4000, 6);
  }, 900_000);
});

describe('Pots & Valves with an amount kept places a lump sum itself, and counts it', () => {
  const NOWP = new Date('2026-12-01T12:00:00');
  const fx = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'plans', '02-pnv-draft.json'), 'utf8'));
  const fp = planFor(effectiveStressSettings(fx, { now: NOWP }), NOWP);
  const P = (windfalls) => ({ ...fp, mcRuns: 120, stride: 12, spAnnual: 0, otherIncomeByYear: fp.otherIncomeByYear.map(() => 0),
    pnvCfg: { ...fp.pnvCfg, baseSalary: 24000, targetSchedule: Array.from({ length: fp.durationYears + 1 }, () => 24000), spWeeklyAmount: 0, other: 0, dbAmount: 0, extraIncomes: [], windfalls,
      extraWithdrawals: [], isaBalance: 0, taxableStart: 0, disableProtection: true, bandFillRecycle: false, spendingProfile: 'flat', accessMethod: 'drawdown', pensionLockedMonths: 0 } });
  const held = { outside: { shares: 150000, bonds: 60000, cash: 20000 } };
  const pd = { monthly: 3500, rises: 'prices', untilTaxYear: (fp.runFirstTaxYear || fp.firstTaxYear) + 6 };
  it('fewer futures fall short in the years kept with £40,000 expected in the third, whatever it is held in', () => {
    const none = stressTestStrategy('pots-and-valves', { ...P([]), held, pensionDraw: pd });
    for (const wrapper of ['cash', 'pension', 'isa']) {
      const r = stressTestStrategy('pots-and-valves', { ...P([{ year: 2, amount: 40000, wrapper }]), held, pensionDraw: pd });
      expect(r.asHeld, wrapper).toBe(true);
      expect(r.drawShort.futures, wrapper).toBeLessThan(none.drawShort.futures / 2);
    }
  });
});
