/**
 * A gilt ladder as income by year, priced from ONE yield (7.15.0): hand-worked costs, the yield that keeps a saved plan's
 * ladder cost, and a locked ladder plan's period figures unchanged. Made-up plans and a made-up price list only.
 */
import { pricesForTaxYear } from '../src/reading/planPrices.js';
import { planMonthOfYear as ladderMonthOfYear } from '../src/reading/planMonth.js';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scheduleCost, costBand, solveYield, ladderYieldsOf, LADDER_YIELD_ASSUMPTION, usesLadder, yearsBetween, ladderYieldMarkOf, KEPT_YIELD_MADE_BEFORE } from '../src/services/LadderYield.js';
import { buildGiltLadder } from '../src/strategies/GiltLadderPlan.js';
import { yieldKeepingCost, oldLadderCost } from '../src/services/LadderYieldFromPrices.js';
import { planFromSettings, stressTestStrategy, ladderInputsOf } from '../src/strategies/stressTest.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { deriveCompareConfigs } from '../src/strategies/compareRunner.js';
import { withLadderYield, ladderYieldPinPatch, needsKeptYield } from '../src/reading/ladderYield.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { copyOf } from '../src/services/PlanCopy.js';

const NOW = new Date('2026-12-12T10:00:00Z');
const TODAY = '2026-12-12';

// a made-up list of index-linked gilts (no names, no codes): one maturing each March, priced off a 2% curve, plus a curve
const PRICES = {
  curve_as_of: '2026-12-10',
  gilts: Array.from({ length: 40 }, (_, i) => { const y = 2027 + i; const t = yearsBetween(TODAY, y + '-03-01'); return { maturity: y + '-03-01', cleanPrice: 100 * Math.pow(1.02 + 0.0002 * i, -t), type: 'il3' }; }),
  realCurve: [{ years: 1, yield: 0.010 }, { years: 5, yield: 0.015 }, { years: 10, yield: 0.020 }, { years: 30, yield: 0.024 }]
};

/** Alex: 62, retired, a pension of £600,000, £30,000 a year from 62, State Pension £11,500 from 67 (made up). */
const ALEX = {
  configured: true, strategyId: 'full-il-gilt', retired: true, currentAge: 62, currentAgeAsOf: TODAY, shapeAgeNow: 62, firstTaxYear: 2027,
  equityMin: 600000, bondMin: 0, cashTarget: 0, isaBalance: 0, duration: 30, baseSalary: 30000, incomeShape: 'flat',
  spStartDate: '1 June 2031', spWeeklyAmount: 221, pa: 12570, brl: 50270, hrl: 125140, taxMode: 'inflates', chargesPct: 0.5
};
const planOf = (s) => planFromSettings(s, simulationConfigFromSettings({}, s, NOW), { startAge: +s.shapeAgeNow || 57, now: NOW });

describe('one yield: hand-worked costs', () => {
  it('a schedule costs the sum of each year divided by (1 + yield) to the power of the years away', () => {
    const rows = [{ yearsAway: 1, amount: 1000 }, { yearsAway: 2, amount: 1000 }, { yearsAway: 3, amount: 1000 }];
    expect(scheduleCost(rows, 0.02)).toBeCloseTo(1000 / 1.02 + 1000 / 1.0404 + 1000 / 1.061208, 6);
    expect(scheduleCost(rows, 0)).toBe(3000);
    const band = costBand(rows, 0.02);
    expect(band.lower.cost).toBeGreaterThan(band.cost);
    expect(band.higher.cost).toBeLessThan(band.cost);
    expect(band.lower.yield).toBeCloseTo(0.015, 9);
  });
  it('the yield found from a cost gives that cost back', () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ yearsAway: i + 1, amount: 20000 }));
    const y = solveYield((v) => scheduleCost(rows, v), scheduleCost(rows, 0.0137));
    expect(y).toBeCloseTo(0.0137, 7);
    expect(solveYield((v) => scheduleCost(rows, v), -5)).toBeNull();
  });
  it('a rung of the full ladder costs what it pays divided by (1 + yield) for its years, from the April before the ladder\'s first year to the March before its own', () => {
    const inp = ladderInputsOf({ ...planOf(ALEX), todayIso: TODAY });
    const plan = buildGiltLadder({ ...inp, realYield: 0.02 });
    const rung = plan.orders.find((o) => o.taxYears[0] === 2035);
    expect(rung.matures).toBe('2035-03-31');
    const from = (plan.firstTaxYear - 1) + '-04-06';
    expect(rung.cost).toBeCloseTo(rung.pays * Math.pow(1.02, -yearsBetween(from, '2035-03-31')), 6);
    // the same ladder read on another day costs the same (a plan in its year 0 or before)
    expect(buildGiltLadder({ ...inp, realYield: 0.02, todayIso: '2027-02-01' }).total).toBe(plan.total);
    expect(plan.orders.every((o) => !o.tidm && !o.name && !('nominal' in o))).toBe(true);   // no gilt named, no amount to order
    expect(plan.total).toBeCloseTo(plan.cash + plan.orders.reduce((t, o) => t + o.cost, 0), 6);
  });
  it('a plan reads its own yields, else the dated assumption', () => {
    expect(ladderYieldsOf({})).toMatchObject({ real: LADDER_YIELD_ASSUMPTION.real, cash: LADDER_YIELD_ASSUMPTION.cash, realFrom: 'assumption' });
    expect(ladderYieldsOf({ ladderRealYield: 0.011 })).toMatchObject({ real: 0.011, realFrom: 'plan' });
    expect(ladderYieldsOf({ ladderRealYield: 0.011, ladderYieldFrom: 'cost' }).realFrom).toBe('cost');
    expect(planOf({ ...ALEX, ladderRealYield: 0.011 }).ladderYield).toBe(0.011);
    expect(usesLadder('pots-and-valves')).toBe(false);
  });
});

describe('a saved ladder plan keeps its cost', () => {
  it('the full ladder: the yield found makes the ladder cost what it did on the last prices', () => {
    const p = planOf(ALEX);
    const y = yieldKeepingCost('full-il-gilt', p, { todayIso: TODAY, prices: PRICES });
    const old = oldLadderCost('full-il-gilt', p, { todayIso: TODAY, prices: PRICES });
    const now = buildGiltLadder({ ...ladderInputsOf({ ...p, todayIso: TODAY }), realYield: y }).total;
    expect(Math.abs(now - old)).toBeLessThan(1);
  });
  it('a bought way: the yield found makes its ladder or floor cost what it did on the curve', () => {
    for (const [id, field] of [['ladder-and-ratchet', 'baseLadderCost'], ['floor-the-schedule', 'fsFloorCost'], ['bridge-and-engine', 'beCost'], ['floor-to-age', 'faFloorCost']]) {
      const p = planOf({ ...ALEX, strategyId: id });
      const y = yieldKeepingCost(id, p, { todayIso: TODAY, prices: PRICES });
      const old = oldLadderCost(id, p, { todayIso: TODAY, prices: PRICES });
      expect(Math.abs(deriveCompareConfigs({ ...p, yieldForYear: () => y })[field] - old)).toBeLessThan(1);
    }
  });
  it('a plan with a ladder and no yield of its own is marked where it is read, priced from the mark; the next save writes it; a plan with one is left alone', () => {
    const saved = { createdAt: '2026-06-01T09:00:00.000Z', stressTool: { settings: ALEX } };
    expect(needsKeptYield(ALEX)).toBe(false);                    // no mark: nothing is worked out downstream
    const marked = ladderYieldMarkOf(saved, ALEX);
    expect(marked.ladderYieldKeep).toBe('full-il-gilt');
    expect(needsKeptYield(marked)).toBe(true);
    const read = withLadderYield(marked, { now: NOW });
    expect(read.ladderYieldFrom).toBe('cost');
    expect(read.ladderRealYield).toBeGreaterThan(0);
    expect(ladderYieldPinPatch(ALEX, read)).toEqual({ ladderRealYield: read.ladderRealYield, ladderYieldFrom: 'cost' });
    expect(ladderYieldMarkOf(saved, { ...ALEX, ladderRealYield: 0.01 }).ladderYieldKeep).toBeUndefined();
    // a what-if of another way from the marked settings reads the saved way's one yield
    expect(withLadderYield({ ...marked, strategyId: 'ladder-and-ratchet' }, { now: NOW }).ladderRealYield).toBe(read.ladderRealYield);
    const pnv = { ...ALEX, strategyId: 'pots-and-valves' };
    expect(ladderYieldMarkOf({ stressTool: { settings: pnv } }, pnv).ladderYieldKeep).toBeUndefined();
    expect(withLadderYield(pnv, { now: NOW })).toBe(pnv);
    expect(ladderYieldPinPatch(pnv, pnv, { strategyId: 'full-il-gilt' })).toEqual({ ladderYieldFrom: 'assumption' });
    expect(ladderYieldPinPatch(pnv, pnv, { baseSalary: 1 })).toBeNull();
    // a plan made in 7.15.0 or later is never marked
    expect(ladderYieldMarkOf({ ...saved, createdAt: KEPT_YIELD_MADE_BEFORE + 'T08:00:00.000Z' }, ALEX).ladderYieldKeep).toBeUndefined();
  });
  it('a copy of a ladder plan made before 7.15.0 is read as its original is: the same mark, the same yield, the same cost', () => {
    const LATER = new Date('2027-02-03T10:00:00Z');
    const saved = { id: 'a', createdAt: '2026-06-01T09:00:00.000Z', lastModified: '2026-11-01T09:00:00.000Z', planDetails: { name: 'Alex' }, stressTool: { settings: ALEX } };
    const stored = (copy, at) => ({ ...copy, id: 'b', createdAt: at.toISOString(), lastModified: at.toISOString() });   // as the store stamps it
    const copy = stored(copyOf(saved, 'Alex (copy)', { now: LATER }), LATER);
    expect(copy.madeAt).toBe(saved.createdAt);
    const a = withLadderYield(ladderYieldMarkOf(saved, saved.stressTool.settings), { now: LATER });
    const b = withLadderYield(ladderYieldMarkOf(copy, copy.stressTool.settings), { now: LATER });
    expect(b.ladderYieldFrom).toBe('cost');
    expect(b.ladderRealYield).toBe(a.ladderRealYield);
    // a copy of the copy keeps the first plan's day
    const again = stored(copyOf(copy, 'Alex (copy 2)', { now: LATER }), LATER);
    expect(again.madeAt).toBe(saved.createdAt);
    expect(ladderYieldMarkOf(again, again.stressTool.settings).ladderYieldKeep).toBe('full-il-gilt');
    // a copy of a plan made in 7.15.0 or later reads the assumption, as that plan does
    const fresh = { ...saved, createdAt: KEPT_YIELD_MADE_BEFORE + 'T08:00:00.000Z' };
    const freshCopy = stored(copyOf(fresh, 'New (copy)', { now: LATER }), LATER);
    expect(ladderYieldMarkOf(freshCopy, freshCopy.stressTool.settings).ladderYieldKeep).toBeUndefined();
    // a plan with no day of its own carries none
    const { createdAt: _none, ...undated } = saved;
    expect('madeAt' in copyOf(undated, 'Undated (copy)', { now: LATER })).toBe(false);
  });
  it('the full ladder\'s result is the same at the yield found as on the last prices: what is left over and every year paid', () => {
    const read = withLadderYield(ladderYieldMarkOf({ stressTool: { settings: ALEX } }, ALEX), { now: NOW });
    const r = stressTestStrategy('full-il-gilt', planOf(read));
    expect(r.affordable).toBe(true);
    expect(r.ruin.mc).toBe(0);
    expect(r.plan.realYield).toBe(read.ladderRealYield);
  });
});

describe('a locked ladder plan with recorded months gives the same period figures as 7.14.0', () => {
  const ROOT = join(__dirname, '..');
  const BEFORE = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/ladderYield/locked-period-7140.json'), 'utf8'));
  const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x)));
  for (const f of ['03-gilt-ladder-locked.json', '20-locked-start-after-stop.json']) {
    for (const iso of ['2026-12-12T10:00:00Z', '2027-05-15T10:00:00Z', '2028-02-10T10:00:00Z']) {
      it(f + ' on ' + iso.slice(0, 10), () => {
        const sc = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/plans', f), 'utf8'));
        expect(sc.decisionTool.settings.locked).toBe(true);
        expect(sc.decisionTool.history.length).toBeGreaterThan(0);
        const now = new Date(iso);
        const w = whereAmIFor(sc, { now });
        const I = monthInputsOf(sc, { now });
        let d; try { d = decideMonth(I, iso.slice(0, 7), { equity: 300000, bond: 100000, cash: 40000, isa: 0, diversifier: 0, gia: 0, giaBasis: null }); } catch (e) { d = { error: e.message }; }
        // the three fields a 7.15.0 decision adds for its record (the gold and trend pot as typed, the way and the plan's mix:
        // models/Decision.js byClass) are new, not period figures: left out of the comparison
        const { diversifier: _dv, planStrategyId: _ps, planMix: _pm, ...month } = d;
        // (7.32.0) the parts of what was taken this tax year, beside the same figures (src/reading/takenThisYear.js), are new,
        // not period figures: left out of the comparison, and they add up to the figure compared
        const inc = w && w.incomeThisYear;
        const { pension: _p, isa: _i, gia: _g, recycled: _r, pots: _po, other: _o, income: _in, ...was } = inc || {};
        if (inc && inc.income != null) expect(Math.round(inc.income)).toBe(inc.drawn);
        const where = inc ? { ...w, incomeThisYear: was } : w;
        // (F1b) the plan's month is said in the tax year's money, with its labels (src/reading/planPrices.js): the ladder's
        // sentence and its figure move by the prices since the plan's figures were set, and nothing else does
        const was0 = BEFORE[f + ' ' + iso];
        const got = strip({ where, month: { ...month, strategyOverlay: d.strategyOverlay || null } });
        const words = (x) => { const c = JSON.parse(JSON.stringify(x)); if (c.where && c.where.ladder) { delete c.where.ladder.instruction; delete c.where.ladder.monthly; } if (c.month && c.month.strategyOverlay) delete c.month.strategyOverlay.note; return c; };
        expect(words(got)).toEqual(words(was0));
        if (was0.where && was0.where.ladder && was0.where.ladder.monthly > 0) {
          const Y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
          // (7.36.0) the plan's month is the year over its twelve payments, the one figure History and the Review say
          // (planPrices.ladderMonthOfYear); 7.14.0 spread what was left of the year over the months left when months of the
          // year had no record (here 2027/28 read in May and February, with no month of it recorded)
          const recorded = (sc.decisionTool.history || []).some((h) => { const m = String(h.date).slice(0, 7); return m >= Y + '-04' && m < iso.slice(0, 7); });
          const unrecordedBefore = iso.slice(0, 7) > Y + '-04' && !recorded;
          if (unrecordedBefore) expect(got.where.ladder.monthly).toBeCloseTo(ladderMonthOfYear(sc, Y).monthly, 1);
          else expect(got.where.ladder.monthly).toBeCloseTo(was0.where.ladder.monthly * pricesForTaxYear(sc, Y), 1);
          expect(got.where.ladder.instruction).toMatch(/^The plan pays £[\d,]+ a month before tax from your pension/);
        }
      });
    }
  }
});
