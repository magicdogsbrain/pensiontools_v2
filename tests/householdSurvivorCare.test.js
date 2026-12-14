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
import { runSurvivorCheck, runCareCheck, careRowsFor, scheduleOf, startOffset, combineHouseholdStrategies, survivorFuturesOf, survivorPlanFor, heldIsaOf, POOLED_TAX_UPLIFT } from '../src/services/HouseholdService.js';
import { householdDrawSplit } from '../src/services/HouseholdDraw.js';
import { grossToNet } from '../src/services/TaxCalculator.js';
import { survivorResultHtml, careResultHtml } from '../src/ui/householdView.js';
import { survivorResultView } from '../src/answers/plan/household.js';
import { takenOfTarget } from '../src/services/BeforeTax.js';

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

/** A made-up result of the one test: `paths` the sampled wealth by run year (one per future), the per-future read-out. */
const fake = ({ paths, survived, terminal, failYear, unpaid = null }) => ({ r: { affordable: true, survivedMc: survived, samples: { wealth: paths }, cones: { wealth: { p50: paths[0], p10: paths[0] } },
  futuresMc: { terminal, failYear, ...(unpaid ? { unpaid } : {}) } }, p: { startAge: 60 } });

describe('survivor, future by future (7.21.0): what passes on in each future pays what that future falls short', () => {
  // four futures; the deceased dies in run year 2; the survivor's plan from 70 (startAgeX 70), its need 10,000 a year
  const D = fake({ paths: [[300, 200, 100000, 90000], [300, 200, 40000, 0], [300, 200, 5000, 0], [300, 200, 0, 0]], survived: [true, false, false, false], terminal: [80000, 0, 0, 0], failYear: [null, 3, 3, 1] });
  const needX = Array.from({ length: 10 }, () => 10000);
  const needD = Array.from({ length: 10 }, () => 4000);
  // the survivor's own plan: lasts in futures 0 and 2 (with 20,000 left in 0), cut in year 6 in future 1, year 8 in future 3
  const X = fake({ paths: [[1], [1], [1], [1]], survived: [true, false, true, false], terminal: [20000, 0, 0, 0], failYear: [null, 6, null, 8] });
  const out = survivorFuturesOf({ D, X, dRun: 2, needD, offD: 0, needX, offX: 0, heldD: 0, startAgeX: 70, survivorYearOfD: (fy) => fy });
  const U = POOLED_TAX_UPLIFT;

  it('worked by hand: futures 0 and 2 come through; 1 falls short at 79 (40,000 passed on against 50,000 to find); 3 falls short at 78', () => {
    // future 0: X lasted, D lasted to the death: nothing to find
    // future 1: X cut in year 6 with no "unpaid": it must find years 6–9 (4 × 10,000) × 1.25 = 50,000; it has 40,000 → short.
    //           The 40,000 pays years 6, 7, 8 (12,500 each = 37,500) and not 9: short at 70 + 9 = 79
    // future 2: X lasted; D cut in year 3, after the death: nothing to find → comes through with 5,000 passed on
    // future 3: D cut in year 1, before the death: it must find year 1 of its need (4,000 × 1.25 = 5,000), and X cut in year 8
    //           (2 × 10,000 × 1.25 = 25,000); it has 0 → short. 0 − 5,000 pays nothing: short at 70 + 8 = 78
    expect(out.n).toBe(4);
    expect(out.ok).toBe(2);
    expect(out.short).toEqual({ n: 2, median: 79, earliest: 78 });
    expect(4 * 10000 * U).toBe(50000);
    // what passes on: 100,000, 40,000, 5,000, 0 — the worst 1 in 10 of four is the lowest, the middle the third lowest
    expect(out.inherit).toEqual({ p10: 0, p50: 40000, p90: 100000 });
  });

  it('more passed on never means fewer futures that come through; a death after the deceased\'s plan ends passes what it had left at its end', () => {
    const richer = fake({ paths: D.r.samples.wealth.map((w) => w.map((v) => v + 100000)), survived: D.r.survivedMc, terminal: D.r.futuresMc.terminal, failYear: D.r.futuresMc.failYear });
    expect(survivorFuturesOf({ D: richer, X, dRun: 2, needD, needX, startAgeX: 70 }).ok).toBeGreaterThanOrEqual(out.ok);
    const late = survivorFuturesOf({ D, X, dRun: 9, needD, needX, startAgeX: 70 });
    expect(late.inherit.p90).toBe(80000);   // future 0's end
    // a held ISA passes on beside the run's wealth, in every future
    expect(survivorFuturesOf({ D, X, dRun: 2, needD, needX, heldD: 7000, startAgeX: 70 }).inherit.p10).toBe(7000);
  });

  it('a lean-year cut says what it left unpaid: that, a quarter higher, is what the money passed on must find', () => {
    const Xu = fake({ paths: [[1]], survived: [false], terminal: [0], failYear: [4], unpaid: [8000] });
    const Dz = fake({ paths: [[0, 0, 9999]], survived: [true], terminal: [0], failYear: [null] });
    expect(survivorFuturesOf({ D: Dz, X: Xu, dRun: 2, needD, needX, startAgeX: 70 }).ok).toBe(0);   // 8,000 × 1.25 = 10,000 > 9,999
    const Dy = fake({ paths: [[0, 0, 10000]], survived: [true], terminal: [0], failYear: [null] });
    expect(survivorFuturesOf({ D: Dy, X: Xu, dRun: 2, needD, needX, startAgeX: 70 }).ok).toBe(1);
  });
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
    expect(res.survivor.n).toBe(D.r.samples.wealth.length);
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
