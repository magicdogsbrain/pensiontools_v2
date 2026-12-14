/**
 * The Household tab's survivor and care checks through each plan's OWN strategy's one test (household sweep, Oct 2026).
 * (7.21.0) The survivor check counts future by future: what the deceased's plan has left at the death, in each sampled
 * future, passes to the one who is left on the same markets (HouseholdService.survivorFuturesOf).
 * Until then both ran the Pots & Valves engine directly on each plan's equity/bond/cash, whatever its strategy: a gilt
 * ladder + rotation was said to leave about twice what its own test leaves — a growth portfolio's median, the pension's
 * and the ISA's medians summed from different futures, raised into nominal pounds beside today's spending.
 *
 * Small Monte Carlo counts (the arithmetic is the engines' own); the clock is pinned.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { stressTestStrategy, planFromSettings } from '../src/strategies/stressTest.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { runSurvivorCheck, runCareCheck, careRowsFor, scheduleOf, startOffset, combineHouseholdStrategies, survivorFuturesOf, survivorPlanFor, heldIsaOf } from '../src/services/HouseholdService.js';
import { householdDrawSplit } from '../src/services/HouseholdDraw.js';
import { grossToNet } from '../src/services/TaxCalculator.js';
import { survivorResultHtml, careResultHtml } from '../src/ui/householdView.js';
import { survivorResultView } from '../src/answers/plan/household.js';
import { takenOfTarget } from '../src/services/BeforeTax.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';

const NOW = new Date('2026-10-17T10:00:00Z');
const fixture = (n) => JSON.parse(readFileSync('tests/fixtures/plans/' + n, 'utf8')).stressTool.settings;
const BASE = fixture('20-locked-start-after-stop.json');
/** A ladder on a rotation: the later-start fixture's ladder, its own pots as the pots, its ISA held aside (what this test is about). */
const ladder = (strategyId) => ({ ...BASE, strategyId, isaDrawdownStrategy: 'hold', strategyParams: { ...BASE.strategyParams, sippTotal: 0, isaTotal: 0 } });
const pnv = fixture('09-couple-a.json');            // a Pots & Valves corpus plan (Alex)
const pnvDb = fixture('12-lumpy-db-gia.json');      // a Pots & Valves corpus plan with a final-salary pension (Sam)

const planOf = (st) => ({ ...planFromSettings(st, simulationConfigFromSettings({}, st), { startAge: +st.shapeAgeNow || 57, now: NOW }), mcRuns: 120, stride: 24 });
const test = (st, cfg, id) => { const p = planOf(st); return { r: stressTestStrategy(id, p), p }; };
const own = (st) => test(st, null, st.strategyId);

/** A made-up result of the one test: the per-future read-out (terminal, failYear, unpaid), `paths` the sampled wealth by run year. */
const fake = ({ paths = null, survived, terminal, failYear, unpaid = null, years = 10 }) => ({ r: { affordable: true, survivedMc: survived, samples: { wealth: paths || survived.map(() => [0]) }, cones: { wealth: { p50: (paths || [[0]])[0], p10: (paths || [[0]])[0] } },
  futuresMc: { terminal, failYear, ...(unpaid ? { unpaid } : {}) } }, p: { startAge: 60, durationYears: years } });
const flat = (n, v) => Array.from({ length: n }, () => v);

describe('survivor, future by future (7.21.0): the money of the one who dies stays invested as their plan has it', () => {
  it('worked by hand: what the plan would have drawn from the death and what it has at its end pay what the one left falls short; no tax on top', () => {
    // two futures; the deceased dies in run year 2 of a ten-year plan drawing 4,000 a year: it would have drawn 8 × 4,000 = 32,000
    // more (future 0, it lasted, 10,000 at its end) or 3 × 4,000 = 12,000 to its fail year 5 (future 1, nothing at its end)
    const D = fake({ survived: [true, false], terminal: [10000, 0], failYear: [null, 5] });
    // the one left: cut in year 6 in both, needing 10,000 a year to year 9: 40,000 to find
    const X = fake({ survived: [false, false], terminal: [0, 0], failYear: [6, 6] });
    const out = survivorFuturesOf({ D, X, dRun: 2, needD: flat(10, 4000), needX: flat(10, 10000), startAgeX: 70 });
    // future 0: 32,000 + 10,000 = 42,000 ≥ 40,000 (no quarter on top: the 40,000 is already before tax) → comes through
    // future 1: 12,000 < 40,000 → falls short; 12,000 pays year 6 (10,000) and not 7: short at 70 + 7 = 77
    expect(out).toMatchObject({ n: 2, ok: 1, short: { n: 1, median: 77, earliest: 77 } });
  });

  it('(b) a deceased with no pot and no pensions: the count is the one left\'s own run\'s', () => {
    const D = fake({ survived: [true, true, true, true], terminal: [0, 0, 0, 0], failYear: [null, null, null, null] });
    const X = fake({ survived: [true, false, true, false], terminal: [5000, 0, 0, 0], failYear: [null, 3, null, 8] });
    const out = survivorFuturesOf({ D, X, dRun: 2, needD: flat(10, 0), needX: flat(10, 9000), startAgeX: 70 });
    expect(out.ok).toBe(X.r.survivedMc.filter(Boolean).length);
  });

  it('(c) more for the deceased\'s plan to pay never lowers the count; more for the one left to find never raises it', () => {
    const X = fake({ survived: [false, false, false, true], terminal: [0, 0, 0, 1], failYear: [4, 6, 8, null] });
    const D = (t) => fake({ survived: [true, true, true, true], terminal: t, failYear: [null, null, null, null] });
    const counts = [0, 20000, 40000, 80000].map((t) => survivorFuturesOf({ D: D(flat(4, t)), X, dRun: 2, needD: flat(10, 1000), needX: flat(10, 10000), startAgeX: 70 }).ok);
    for (let k = 1; k < counts.length; k++) expect(counts[k]).toBeGreaterThanOrEqual(counts[k - 1]);
    const finds = [5000, 10000, 15000].map((v) => survivorFuturesOf({ D: D(flat(4, 30000)), X, dRun: 2, needD: flat(10, 1000), needX: flat(10, v), startAgeX: 70 }).ok);
    for (let k = 1; k < finds.length; k++) expect(finds[k]).toBeLessThanOrEqual(finds[k - 1]);
  });

  it('(d) a death after the deceased\'s plan ends counts only what that plan had at its end, never its draws', () => {
    const D = fake({ survived: [true], terminal: [30000], failYear: [null], years: 5 });
    const X = (need) => fake({ survived: [false], terminal: [0], failYear: [7], years: 10 });
    expect(survivorFuturesOf({ D, X: X(), dRun: 7, needD: flat(10, 50000), needX: flat(10, 10000), startAgeX: 70 }).ok).toBe(1);   // 3 × 10,000 = 30,000 ≤ 30,000
    expect(survivorFuturesOf({ D, X: X(), dRun: 7, needD: flat(10, 50000), needX: flat(10, 10001), startAgeX: 70 }).ok).toBe(0);
  });

  it('(e) the age it falls short at: the one left\'s plan stops at year t and what is inherited pays two more years: t + 2', () => {
    const D = fake({ survived: [true], terminal: [25000], failYear: [null] });
    const X = fake({ survived: [false], terminal: [0], failYear: [6] });
    const out = survivorFuturesOf({ D, X, dRun: 2, needD: flat(10, 0), needX: flat(10, 10000), startAgeX: 70 });
    expect(out.short).toEqual({ n: 1, median: 78, earliest: 78 });   // 70 + 6 + 2
  });

  it('a lean-year cut says what it left unpaid: that, and no more, is what the inherited money must find', () => {
    const Xu = fake({ survived: [false], terminal: [0], failYear: [4], unpaid: [8000] });
    const D = (t) => fake({ survived: [true], terminal: [t], failYear: [null] });
    expect(survivorFuturesOf({ D: D(7999), X: Xu, dRun: 2, needD: flat(10, 0), needX: flat(10, 5000), startAgeX: 70 }).ok).toBe(0);
    expect(survivorFuturesOf({ D: D(8000), X: Xu, dRun: 2, needD: flat(10, 0), needX: flat(10, 5000), startAgeX: 70 }).ok).toBe(1);
  });

  it('what is inherited at the death, shown: the sampled paths (worst 1 in 10, middle, best 1 in 10); a plan without them, its one figure', () => {
    const D = fake({ paths: [[0, 0, 100000], [0, 0, 40000], [0, 0, 5000], [0, 0, 0]], survived: [true, true, true, true], terminal: [1, 1, 1, 1], failYear: [null, null, null, null] });
    const X = fake({ survived: [true, true, true, true], terminal: [0, 0, 0, 0], failYear: [null, null, null, null] });
    expect(survivorFuturesOf({ D, X, dRun: 2, needD: flat(10, 0), needX: flat(10, 0), startAgeX: 70 }).inherit).toEqual({ p10: 0, p50: 40000, p90: 100000 });
    const one = fake({ paths: [[0, 0, 60000]], survived: [true], terminal: [0], failYear: [null] });
    expect(survivorFuturesOf({ D: one, X, dRun: 2, needD: flat(10, 0), needX: flat(10, 0), heldD: 500, startAgeX: 70 }).inherit).toEqual({ one: 60500 });
  });
});

describe('survivor (a): one of you holds nearly all the money and the one left spends 70%: a death does not leave them worse off than the household', () => {
  // made up: Alex holds nearly all the money, Sam very little
  // the settings as the app reads a saved plan (PlanReading.effectiveStressSettings)
  const eff = (st, id) => effectiveStressSettings({ id, schemaVersion: 3, stressTool: { settings: st } }, { now: NOW });
  const big0 = { configured: true, incomeShape: 'level', strategyId: 'pots-and-valves', spWeeklyAmount: 221.2, dbAmount: 0, dbStartYear: 0, retired: true, currentAge: 62, currentAgeAsOf: '2026-02-01', firstTaxYear: 2026,
    duration: 33, baseSalary: 56000, spStartDate: '2031-02-01', equityMin: 820000, bondMin: 270000, cashTarget: 50000, isaBalance: 30000, chargesPct: 0.5, isaGrowth: 'cash', shapeAgeNow: 63 };
  const small0 = { ...big0, currentAge: 61, currentAgeAsOf: '2026-07-01', duration: 34, baseSalary: 6500, spStartDate: '2032-07-01', equityMin: 30000, bondMin: 9000, cashTarget: 4000, isaBalance: 2000, shapeAgeNow: 61 };
  const big = eff(big0, 'BigA'), small = eff(small0, 'SmallB');
  it('the survivor\'s count is not below the household\'s with both alive (the pooled count), for a death of either in 5 years', () => {
    for (const who of ['a', 'b']) {
      const res = runSurvivorCheck({ setA: big, setB: small, who, deathYear: 5, spendFraction: 0.7, dbSurvivorPct: 0.5, now: NOW }, test);
      expect(res.affordable).toBe(true);
      expect(res.survivor.ok / res.survivor.n, who).toBeGreaterThanOrEqual(res.both.success);
    }
  }, 240000);
  it('(c) a bigger pot for the deceased never lowers the count; a bigger spending share never raises it', () => {
    const bigger = eff({ ...big0, equityMin: big0.equityMin * 1.5 }, 'BigA');
    const at = (setA, f) => runSurvivorCheck({ setA, setB: small, who: 'a', deathYear: 10, spendFraction: f, dbSurvivorPct: 0.5, now: NOW }, test).survivor.ok;
    expect(at(bigger, 0.7)).toBeGreaterThanOrEqual(at(big, 0.7));
    const smallerD = (f) => runSurvivorCheck({ setA: small, setB: big, who: 'a', deathYear: 10, spendFraction: f, dbSurvivorPct: 0.5, now: NOW }, test).survivor.ok;
    expect(smallerD(0.9)).toBeLessThanOrEqual(smallerD(0.6));
  }, 480000);
});

describe('survivor: the plans each test runs (7.21.0)', () => {
  const sv = { ...pnv, strategyId: 'pots-and-valves' }, dc = { ...pnvDb, strategyId: 'pots-and-valves' };
  it('both plans run as passed: no single plan\'s sum changes; the survivor\'s plan after the death keeps their own State Pension and gets none of the other\'s unless typed', () => {
    const seen = [];
    const t = (st, cfg, id) => { seen.push(st); return test(st, cfg, id); };
    const res = runSurvivorCheck({ setA: dc, setB: sv, who: 'a', deathYear: 5, dbSurvivorPct: 0.5, now: NOW }, t);
    expect(res.affordable).toBe(true);
    expect(seen[0]).toBe(dc);   // the two plans exactly as handed in
    expect(seen[1]).toBe(sv);
    const X = seen[2];
    for (const k of ['spStartDate', 'spWeeklyAmount', 'statePension', 'statePensionYear']) expect(X[k]).toEqual(sv[k]);
    expect(X.extraIncomes.some((e) => /State Pension/.test(e.label))).toBe(false);
    expect(X.windfalls).toEqual(sv.windfalls || []);   // what passes on is counted future by future, never a windfall of one figure
    expect(X.extraIncomes.find((e) => e.label === 'Survivor\'s pension').annual).toBe(Math.round(dc.dbAmount * 0.5));
    // typed: a State Pension passed on, from the year of the death
    const typed = survivorPlanFor({ survivorSettings: sv, deceasedSettings: dc, deathYear: 5, spPassed: 2400, now: NOW });
    expect(typed.X.extraIncomes.find((e) => e.label === 'State Pension passed on')).toMatchObject({ annual: 2400, startYear: typed.survivorYear, indexation: 'cpi' });
    expect(typed.years[0].other).toBe((+sv.other || 0) + 2400);
  }, 120000);

  it('with a need kept, the one who is left spends the share of it, grossed up on their own bands', () => {
    const p = survivorPlanFor({ survivorSettings: sv, deceasedSettings: dc, deathYear: 5, spendFraction: 0.7, need: 40000, now: NOW });
    const g = p.X.targetSchedule[p.survivorYear];
    expect(grossToNet(g, 12570, 50270, 125140)).toBeCloseTo(28000, -1);
    expect(p.X.targetSchedule.slice(0, p.survivorYear)).toEqual(scheduleOf(sv).slice(0, p.survivorYear));
  });

  it('a ladder dies: what passes on is its own test\'s sampled wealth at the death plus the ISA it holds aside, each future', () => {
    const dl = ladder('gilt-rotation');
    const needs = householdDrawSplit({ settings: dl, name: 'Jo' }, { settings: pnv, name: 'Pat' }, { now: NOW }).needs.own;
    const res = runSurvivorCheck({ setA: dl, setB: pnv, who: 'a', deathYear: 8, needs, now: NOW }, test);
    const D = own(dl);
    const y = 8 - startOffset(dl, NOW) - (D.p.yearOffset > 0 ? D.p.yearOffset : 0);
    const held = heldIsaOf(D.p, 'gilt-rotation');
    expect(held).toBeGreaterThan(0);
    const vals = D.r.samples.wealth.map((w) => Math.max(0, w[y]) + held).sort((a, b) => a - b);
    expect(res.survivor.inherit.p50).toBeCloseTo(vals[Math.floor(vals.length / 2)], 6);
    expect(res.survivor.n).toBe(120);   // every future of the test counted (planOf: 120 here), not the sampled paths
    // the household with both alive: the pooled count the household check makes on the two plans
    const B = own(pnv);
    const both = combineHouseholdStrategies(D.r, B.r, { needA: needs.a, needB: needs.b, startAgeA: D.p.startAge, startAgeB: B.p.startAge, heldA: held, heldB: 0, yearOffsetA: D.p.yearOffset > 0 ? D.p.yearOffset : 0, yearOffsetB: B.p.yearOffset > 0 ? B.p.yearOffset : 0 });
    expect(res.both).toEqual({ runs: both.runs, success: both.pooled.success });
  }, 180000);

  it('a death before the deceased\'s plan begins is not counted, and says so', () => {
    const later = { ...pnv, retired: false, currentAge: 50, shapeAgeNow: 60, firstTaxYear: undefined };
    const res = runSurvivorCheck({ setA: later, setB: pnvDb, who: 'a', deathYear: 2, now: NOW }, test);
    expect(startOffset(later, NOW)).toBeGreaterThan(2);
    expect(res.before).toBe(true);
    expect(res.survivor).toBe(null);
    expect(survivorResultView({ ...res, who: 'a', atAge: 52, basis: { runs: 2 } }, { a: 'Jo', b: 'Pat' }).before).toBe(true);
  }, 120000);
});

describe('care: the cost through the planner\'s one-off cost key, each plan through its own test, pooled first', () => {
  it('the care rows: a year before tax on top of that year\'s figure, today\'s money, one per care year', () => {
    const rows = careRowsFor(pnv, { fromYear: 4, years: 3, annualCost: 60000 });
    expect(rows.map((r) => r.year)).toEqual([4, 5, 6]);
    for (const r of rows) {
      expect(r.indexation).toBe('cpi');
      const g = scheduleOf(pnv)[r.year];
      const net = (x) => grossToNet(x, 12570, 50270, 125140);
      expect(net(g + r.amount) - net(g)).toBeGreaterThan(60000 - 30);
      expect(net(g + r.amount) - net(g)).toBeLessThan(60000 + 30);
    }
  });

  for (const [label, A, B, who] of [['gilt-rotation', ladder('gilt-rotation'), pnv, 'B'], ['full-il-gilt', ladder('full-il-gilt'), pnv, 'B'], ['pots-and-valves', pnv, ladder('gilt-rotation'), 'A']]) {
    it(label + ' household, care for the Pots & Valves partner: the pooled verdict from combineHouseholdStrategies on each plan\'s own test', () => {
      const split = householdDrawSplit({ settings: A, name: 'Alex' }, { settings: B, name: 'Sam' }, { now: NOW });
      const res = runCareCheck({ setA: A, setB: B, who, startYear: 8, years: 3, annualCost: 90000, needs: split.needs.own, now: NOW }, test);
      expect(res.affordable).toBe(true);
      const rA = own(A), rB = own(B), rC = own(res.settings);
      expect(res.settings.extraWithdrawals.slice(-res.rows.length)).toEqual(res.rows);
      const base = combineHouseholdStrategies(rA.r, rB.r, { needA: split.needs.own.a, needB: split.needs.own.b, startAgeA: rA.p.startAge, startAgeB: rB.p.startAge });
      expect(res.baseline.jointSuccess).toBe(base.jointSuccess);
      expect(res.baseline.pooled).toEqual(base.pooled);
      const careR = who === 'A' ? [rC.r, rB.r] : [rA.r, rC.r];
      expect(res.care.jointSuccess).toBe(combineHouseholdStrategies(careR[0], careR[1]).jointSuccess);
      expect(res.care.pooled).toBeTruthy();
      expect(res.care.pooled.success).toBeLessThanOrEqual(res.baseline.pooled.success + 1e-12);
      expect(res.totalCareCost).toBe(270000);
      const html = careResultHtml({ res, name: who === 'A' ? 'Alex' : 'Sam', years: 3, startIn: 8, annualCost: 90000 });
      expect(html).toMatch(/the household's money lasts in .* without care/);
      expect(html).toMatch(/a year after tax, £270,000 in all, today's money/);
    }, 180000);
  }
});


describe('the survivor result says what the one left has (7.12.0; 7.21.0 future by future)', async () => {
  const { kimSettings, samSettings } = await import('./fixtures/kimAndSam.js');
  const KNOW = new Date(2026, 10, 16, 12);
  const testK = (st, cfg, id) => { const p = { ...planFromSettings(st, simulationConfigFromSettings({}, st, KNOW), { startAge: +st.shapeAgeNow || 57, now: KNOW }), mcRuns: 60, stride: 12 }; return { r: stressTestStrategy(id, p), p }; };
  const run = (dbSurvivorPct) => runSurvivorCheck({ setA: kimSettings(), setB: samSettings(), who: 'a', deathYear: 10, spendFraction: 0.7, dbSurvivorPct, now: KNOW }, testK);
  it('Kim dies in 10 years, half the final-salary pension paid on: £6,000 × 50% = £3,000 a year; Sam\'s own State Pension £221.20 × 52 = £11,502 from 67 (63 + 4); tested to 63 + 32 = 95', () => {
    const r = run(0.5);
    expect(r.has.pension.annual).toBe(3000);
    expect(r.has.statePension).toMatchObject({ annual: 11502, fromAge: 67, paid: false });
    expect(r.survivor.toAge).toBe(95);
    // what Sam spends: 70% of both after tax (allowance £12,570, 20% above it), grossed back up on Sam's own bands
    const net = (g) => 12570 + (g - 12570) * 0.8;   // 28,000 → 24,914; 16,000 → 15,314
    const share = 0.7 * (net(28000) + net(16000));   // 28,159.60
    expect(Math.abs(r.spending.net - share)).toBeLessThanOrEqual(1);
    const g = Math.round((share - 12570) / 0.8 + 12570);   // 32,057, as the engines hold it
    // before tax as taken (ruling Z1): with the income that comes anyway that year
    const y0 = r.years[0];
    expect(y0.total).toBe(Math.max(takenOfTarget(g, samSettings(), { fixed: y0.statePension + y0.finalSalary + y0.other }), y0.statePension + y0.finalSalary + y0.other));
    expect(y0.finalSalary).toBe(3000);
    expect(y0.statePension).toBeCloseTo(11502.4, 6);
    expect(y0.fromPots).toBe(Math.max(0, y0.total - y0.statePension - y0.finalSalary - y0.other));
  }, 120000);
  it('with the box at 0, no final-salary line', () => {
    expect(run(0).has.pension).toBe(null);
  }, 120000);
  it('the words, both views: the result view drawn by the full view in the simple view\'s sentences', () => {
    const r = run(0.5);
    const v = survivorResultView({ ...r, who: 'a', atAge: 76, spendPct: 70, dbPct: 50, ages: { a: 66, b: 61 }, basis: { runs: 3 } }, { a: 'Kim', b: 'Sam' });
    const html = survivorResultHtml(v);
    expect(html).toMatch(/If Kim dies at 76, Sam’s money lasts until Sam is 95 in/);
    expect(html).toMatch(/What Sam inherits from Kim at the death: £[\d,]+ in the middle future/);
    expect(html).not.toMatch(/nominal|middling case|bad-case inheritance/);
  }, 120000);
});

describe('"the pots pay the most" only when that year really stands out (7.21.0)', () => {
  const yr = (y, fromPots) => ({ y, taxYear: 2030 + y, age: 70 + y, statePension: 10000, finalSalary: 0, other: 0, fromPots, total: 10000 + fromPots });
  const view = (pots) => survivorResultView({
    affordable: true, who: 'a', atAge: 70, deathYear: 5, both: { success: 0.9 }, years: pots.map((p, i) => yr(i, p)),
    survivor: { n: 1000, ok: 900, toAge: 95, short: null, inherit: { p10: 1, p50: 2, p90: 3 } }, basis: { runs: 3 }
  }, { a: 'Alex', b: 'Sam' });
  it('a year a pound or so above the rest is not named', () => {
    const v = view([30000, 30000, 30000, 29999, 29990, 29900]);
    expect(v.stands).toBe(false);
    expect(v.years.some((x) => x.tightest)).toBe(false);
  });
  it('a later year well above a typical one is named, and added after the first years', () => {
    const v = view([20000, 20000, 20000, 20000, 26000, 20000]);
    expect(v.stands).toBe(true);
    expect(v.years.length).toBe(4);
    expect(v.years[3].tightest).toBe(true);
  });
  it('a first year level with the next is not named, however high', () => {
    const v = view([30000, 30000, 10000, 10000, 10000]);
    expect(v.stands).toBe(false);
  });
});
