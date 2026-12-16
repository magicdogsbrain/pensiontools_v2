/**
 * "Your plan with this bought" (7.23.0, answers/plan/bought.js and boughtRun.js): the plan's own test on its own settings,
 * beside the same test with the pension's pots lower by what leaves it and an income added that the engine taxes as pension
 * income. Fictional plans only: the committed test corpus (02 drawing by Pots & Valves, every pound taxed; 01 a fresh plan
 * taking a quarter of each payment tax-free; 04 drawing in buckets, locked; 05 a saver; 03 a locked ladder) brought up to
 * date in memory.
 *
 *  - no cost and no income is the plan's own test, figure for figure ("Will it last?"'s count, what is left, the cuts);
 *  - for the same cost, more income never lasts less often; for the same income, a higher cost never lasts more often;
 *  - with flat futures and shares returning exactly the ladder's yield, a ladder bought at its price leaves what is left at
 *    the end where it was, but for the engine's own timing (worked below), and its cost is scheduleCost's;
 *  - the tax-free part that leaves with the cost, by hand, within the limit;
 *  - a plan still saving, a ladder way and a plan taking its quarter for some years only are not run, each with its reason;
 *  - working a trial on an open plan and a locked one leaves the stored plan byte for byte; the same trial twice, the same.
 */
import { describe, it, expect } from 'vitest';
import { boughtSettings, taxFreeOf, pensionOf, ladderRowsOf, ladderCostOf, TAX_FREE_LIMIT, ANNUITY_LABEL, TAX_FREE_LABEL } from '../src/answers/plan/bought.js';
import { boughtBasis, runBought, purchaseOf } from '../src/answers/plan/boughtRun.js';
import { planFor, oneTestRun } from '../src/answers/plan/lastsRun.js';
import { oneAnswer } from '../src/services/OneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { countAgeHtml } from '../src/ui/oneAnswerView.js';
import { scheduleCost } from '../src/services/LadderYield.js';
import { getStrategy } from '../src/strategies/registry.js';
import { corpus, entryOf } from './v7/plan/_plans.js';
import { testTodayOf } from '../src/reading/testToday.js';

const DAY = '2026-12-14';
const raw = corpus();
const planOf = (k, day = DAY) => entryOf(raw[k], day).plan;
const drawing = planOf('02-pnv-draft');     // every pound taxed ('drawdown')
const fresh = planOf('01-fresh-default');   // a quarter of each payment tax-free ('ufpls')
const buckets = planOf('04-buckets-running');   // locked
const saver = planOf('05-saver-committed');
const ladder = planOf('03-gilt-ladder-locked');
const quote = (cost, annual, rises = 'level') => ({ kind: 'quote', cost, annual, rises });

function own(plan, day = DAY) {
  const ctx = contextFor(plan, { today: day });
  // (7.29.0) the plan's own test is the test today (src/reading/testToday.js): a plan in its drawing years from today's figures
  const s = testTodayOf(plan, ctx).settings;
  return { now: ctx.now, s };
}

describe('no cost and no income is the plan\'s own test, figure for figure', () => {
  for (const [name, plan] of [['drawing by Pots & Valves', drawing], ['a fresh plan, a quarter tax-free', fresh], ['buckets, locked', buckets]]) {
    it(name, () => {
      const { now, s } = own(plan);
      expect(boughtSettings(s, { cost: 0, taxFree: 0, income: null })).toBe(s);   // the settings themselves, untouched
      const asIs = runBought(plan, { today: DAY });
      expect(asIs.ok).toBe(true);
      const { p, r } = oneTestRun(s, now);
      const a = oneAnswer(r, p);
      const f = asIs.figures;
      expect([f.chancePct, f.futures, f.bad, f.mid, f.good]).toEqual([a.chancePct, Math.round(a.futures), a.badCaseLeft, a.typicalLeft, a.goodCaseLeft]);
      const cutN = a.cuts.cutN > 0 && (a.cuts.typicalCutTotal > 0 || a.cuts.worstCutTotal > 0) ? a.cuts.cutN : 0;
      expect(f.cut.n).toBe(cutN);
      // the line the full view says under "Will it last?"
      const line = countAgeHtml(r, p).replace(/<[^>]+>/g, '').trim();
      expect(line.startsWith('If you live to ' + f.toAge), line).toBe(true);
    }, 120000);
  }
});

describe('more income never lasts less often; a higher cost never lasts more often', () => {
  for (const [name, plan] of [['every pound taxed', drawing], ['a quarter tax-free', fresh]]) {
    it(name + ': £100,000 paying £4,000, £6,000, £8,000; £6,000 a year costing £80,000, £100,000, £120,000', () => {
      const chance = (t) => { const x = runBought(plan, { today: DAY, trial: t }); expect(x.ok, JSON.stringify(x.why)).toBe(true); return x.figures.chancePct; };
      const byIncome = [4000, 6000, 8000].map((a) => chance(quote(100000, a)));
      for (let k = 1; k < byIncome.length; k++) expect(byIncome[k]).toBeGreaterThanOrEqual(byIncome[k - 1]);
      const byCost = [80000, 100000, 120000].map((c) => chance(quote(c, 6000)));
      for (let k = 1; k < byCost.length; k++) expect(byCost[k]).toBeLessThanOrEqual(byCost[k - 1]);
    }, 240000);
  }
});

describe('a ladder bought at its price, in flat futures where shares return exactly its yield', () => {
  // The plan drawing by Pots & Valves seen on 6 April 2027, the first day of a tax year, all its pension in shares, every
  // pound taxed, no charges and no cuts; every year shares return 2% above prices and prices rise 2.5%. A ladder paying
  // £10,000 a year in today's money for tax years 2028/29 to 2037/38 is priced at 2% (scheduleCost: each year's £10,000
  // ÷ 1.02 for each year from today to the 31 March before it). The engine pays the income in twelve equal parts through
  // each year, in pounds fixed for that year (its prices step each April), so each year's money leaves the pot on average
  // 6.5 months after the rung was priced to be in hand, at 4.55% a year in pounds (1.02 × 1.025): 1.0455^(6.5/12) =
  // 1.0244, so the side with the ladder is short by 2.4% of the cost, carried to the end at 2% a year. Within 0.3 points.
  it('what is left at the end moves by the engine\'s timing alone, and the cost is scheduleCost\'s', () => {
    const D = '2027-04-06';
    const plan = planOf('02-pnv-draft', D);
    const { now, s } = own(plan, D);
    const base = { ...s, strategyId: 'pots-and-valves', equityMin: 700000, bondMin: 0, cashTarget: 0, diversifierStart: 0, accessMethod: 'drawdown', disableProtection: true, chargesPct: 0 };
    const b = boughtBasis(plan, { today: D });
    const rows = ladderRowsOf({ amount: 10000, fromTaxYear: 2028, toTaxYear: 2037, todayIso: D });
    const y = 0.02, i = 0.025;
    const C = ladderCostOf(rows, y).cost;
    expect(C).toBe(scheduleCost(rows, y));
    const made = purchaseOf({ kind: 'ladder', amount: 10000, rises: 'cpi', fromTaxYear: 2028, toTaxYear: 2037, yieldPct: 2 }, { ...b, access: 'drawdown' }, base, D);
    expect(made.purchase.cost).toBe(C);
    expect(made.purchase.taxFree).toBe(0);
    const s1 = boughtSettings(base, made.purchase);
    const eng = getStrategy('pots-and-valves').engine;
    const run = (st) => {
      const p = planFor(st, now); const N = p.durationYears; const ret = { equity: {}, inflation: {} };
      for (let k = 0; k < N + 2; k++) { ret.equity[k] = (1 + y) * (1 + i) - 1; ret.inflation[k] = i; }
      return { N, r: eng.simulate({ ...p.pnvCfg, years: N }, ret, 1) };
    };
    const a = run(base), c = run(s1);
    expect(a.r.failed || c.r.failed).toBe(false);
    const moved = (c.r.finalReal - a.r.finalReal) / (C * Math.pow(1 + y, a.N));
    expect(Math.abs(moved - (-0.024)), String(moved)).toBeLessThan(0.003);
  });
});

describe('the tax-free part that leaves with the cost', () => {
  it('every pound taxed: none; a quarter tax-free: a third of the cost, within the limit (worked by hand)', () => {
    expect(taxFreeOf({ access: 'drawdown', cost: 100000, pension: 500000 })).toBe(0);
    // £100,000 from £500,000: a third of the cost, £33,333.33 (a quarter of the £133,333.33 that leaves)
    expect(taxFreeOf({ access: 'ufpls', cost: 100000, pension: 500000 })).toBeCloseTo(100000 / 3, 6);
    // £300,000 from £1,200,000: (4 × 268,275 − 1,200,000 + 300,000) ÷ 3 = £57,700; the £842,300 left takes its quarter,
    // £210,575, so £57,700 + £210,575 = £268,275, the limit
    expect(TAX_FREE_LIMIT).toBe(268275);
    const T = taxFreeOf({ access: 'ufpls', cost: 300000, pension: 1200000 });
    expect(T).toBeCloseTo(57700, 6);
    expect(T + (1200000 - 300000 - T) / 4).toBeCloseTo(TAX_FREE_LIMIT, 6);
    expect(taxFreeOf({ access: 'ufpls', cost: 100000, pension: 5000000 })).toBe(0);
  });
  it('the settings: pots lower in proportion, the income a row the engine taxes, the tax-free part cash arriving now', () => {
    const s = { equityMin: 300000, bondMin: 150000, cashTarget: 50000, diversifierStart: 0, extraIncomes: [{ label: 'x', startYear: 0, annual: 1000, indexation: 'level' }], windfalls: [] };
    const out = boughtSettings(s, { cost: 100000, taxFree: 100000 / 3, taxFreeYear: 0, income: { annual: 6000, rises: 'cpi', startYear: 0 } });
    // what leaves: £133,333.33 of £500,000, so each pot × 0.7333…
    expect([out.equityMin, out.bondMin, out.cashTarget]).toEqual([220000, 110000, 36667]);
    expect(out.extraIncomes).toEqual([s.extraIncomes[0], { label: ANNUITY_LABEL, startYear: 0, annual: 6000, indexation: 'cpi' }]);
    expect(out.windfalls).toEqual([{ label: TAX_FREE_LABEL, year: 0, amount: 33333, wrapper: 'cash', mix: { equity: 0.6, bond: 0.3, cash: 0.1 } }]);
    expect(s.extraIncomes.length).toBe(1);   // the settings given are never changed
    expect(() => boughtSettings(s, { cost: 600000, income: null })).toThrow();
    expect(pensionOf(s)).toBe(500000);
  });
});

describe('the plans that are not run, each with its reason', () => {
  it('a saver, a ladder way, a plan taking a quarter for some years only, a cost above the pension', () => {
    expect(boughtBasis(saver, { today: DAY })).toMatchObject({ runs: false, why: 'saving' });
    expect(boughtBasis(ladder, { today: DAY })).toMatchObject({ runs: false, why: 'way', way: 'Full index-linked gilt ladder' });
    const phased = JSON.parse(JSON.stringify(fresh));
    Object.assign(phased.stressTool.settings, { accessMethod: 'ufpls', ufplsYears: 5, ufplsThenPcls: false });
    expect(boughtBasis(phased, { today: DAY })).toMatchObject({ runs: false, why: 'phased' });
    expect(runBought(saver, { today: DAY, trial: quote(100000, 6000) })).toMatchObject({ ok: false, why: 'saving' });
    expect(runBought(drawing, { today: DAY, trial: quote(5000000, 200000) })).toMatchObject({ ok: false, why: 'tooDear' });
    expect(boughtBasis(drawing, { today: DAY })).toMatchObject({ runs: true, why: null, access: 'drawdown' });
    expect(boughtBasis(fresh, { today: DAY })).toMatchObject({ runs: true, access: 'ufpls' });
  });
});

describe('nothing is written; the same trial gives the same figures', () => {
  it('an open plan and a locked one, byte for byte, worked twice', () => {
    for (const plan of [drawing, buckets]) {
      const before = JSON.stringify(plan);
      const one = runBought(plan, { today: DAY, trial: quote(100000, 6000, 'cpi') });
      const two = runBought(plan, { today: DAY, trial: quote(100000, 6000, 'cpi') });
      runBought(plan, { today: DAY, trial: { kind: 'ladder', amount: 8000, rises: 'cpi', fromTaxYear: 2027, toTaxYear: 2034 } });
      runBought(plan, { today: DAY });
      boughtBasis(plan, { today: DAY });
      expect(JSON.stringify(plan)).toBe(before);
      expect(two).toEqual(one);
    }
  }, 120000);
});
