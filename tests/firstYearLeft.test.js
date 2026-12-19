/**
 * On a test of what is held, what is left at the start can never read more than what is held today.
 *
 * The years a person's list of gilts pays were valued as the way values its own rungs: from what the way's rung for that year
 * would cost, rising to what it pays. Where the listed gilts are worth less today than the way's rungs would cost, the first
 * year's "left" read more than the list holds. Now each year a listed gilt pays is worth its share of the gilt's value today
 * (shared across the years it pays by what it pays in each: src/reading/heldGilts.js `worth`), rising from there to what it pays
 * (strategies/AsHeld.js heldLadderPlan). A plan with no list keeps the way's own figures, object for object.
 *
 * Kim is made up (tests/helpers/kimHeld.js), and so is the small ladder worked by hand below. Every figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { heldLadderPlan } from '../src/strategies/AsHeld.js';
import { normaliseHeld } from '../src/services/AsHeldInput.js';
import { ladderWealthByYear, yearsToMaturity } from '../src/strategies/GiltLadderPlan.js';
import { heldLadderByYearOf } from '../src/reading/heldGilts.js';
import { yearTablesOf } from '../src/reading/yearTable.js';
import { fromHereOf } from '../src/services/FromHere.js';

const MC = 60, STRIDE = 36, NOW = KIM_OPEN;
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };

describe('by hand: a three-year ladder, a list worth less today than the way’s rungs would cost', () => {
  // the way: 2026/27 from its cash, 2027/28 and 2028/29 from a rung each paying £10,000 (costing £9,800 and £9,600)
  const plan = {
    firstTaxYear: 2026, spare: 0,
    years: [{ Y: 2026, from: 'cash', need: 5000, cost: 5000, age: 65 }, { Y: 2027, from: 'r27', need: 10000, cost: 0, age: 66 }, { Y: 2028, from: 'r28', need: 10000, cost: 0, age: 67 }],
    orders: [{ tidm: 'r27', pays: 10000, cost: 9800, matures: '2027-03-22', taxYears: [2027] }, { tidm: 'r28', pays: 10000, cost: 9600, matures: '2028-03-22', taxYears: [2028] }]
  };
  // the list's two gilts pay the same years, and are worth £9,300 and £9,000 today: £18,300 in all
  const listed = { ladder: [{ year: 2027, pays: 10000, worth: 9300 }, { year: 2028, pays: 10000, worth: 9000 }] };
  it('valued as the way values its rungs (as before), the start reads £19,400: £1,100 more than the list holds', () => {
    const { plan: hp } = heldLadderPlan(plan, normaliseHeld({ ladder: listed.ladder.map(({ year, pays }) => ({ year, pays })) }));
    expect(ladderWealthByYear(hp, 3)[0]).toBe(19400);
  });
  it('at the list’s worth, the start is £18,300, what the list holds; each gilt then rises at the yield its price implies to what it pays', () => {
    const { plan: hp, atListWorth } = heldLadderPlan(plan, normaliseHeld(listed));
    expect(atListWorth).toBe(true);
    const w = ladderWealthByYear(hp, 3);
    expect(w[0]).toBeCloseTo(18300, 6);
    const [o27, o28] = hp.orders;
    expect(o27.cost).toBeCloseTo(9300, 6);
    expect(o28.cost).toBeCloseTo(9000, 6);
    // by hand: £9,300 rises to £10,000 over its years to maturity T, so a year on it is 9,300 × (10,000 / 9,300)^(1/T)
    const T27 = yearsToMaturity(o27, 2026), T28 = yearsToMaturity(o28, 2026);
    const at = (worth, t, T) => worth * Math.pow(10000 / worth, Math.min(t, T) / T);
    expect(w[1]).toBeCloseTo(at(9300, 1, T27) + at(9000, 1, T28), 6);
    // 2027/28 paid its £10,000: what is left is the 2028/29 gilt, risen a year more, never above what it pays
    expect(w[2]).toBeCloseTo(at(9000, 2, T28), 6);
    expect(w[2]).toBeLessThanOrEqual(10000);
    expect(w[3]).toBe(0);
  });
  it('a cash year a listed gilt pays is worth its share of the gilt today', () => {
    const { plan: hp } = heldLadderPlan(plan, normaliseHeld({ ladder: [{ year: 2026, pays: 5000, worth: 4900 }, ...listed.ladder] }));
    expect(ladderWealthByYear(hp, 3)[0]).toBeCloseTo(4900 + 18300, 6);
  });
  it('a gilt paying two years is shared across them by what it pays in each', () => {
    const rows = heldLadderByYearOf([{ status: 'counted', name: 'A gilt', index: 0, valueToday: 9000, from: [{ year: 2027, amount: 1000, kind: 'interest' }, { year: 2028, amount: 9000, kind: 'redeemed' }] }]);
    expect(rows.map((r) => [r.year, r.pays, r.worth])).toEqual([[2027, 1000, 900], [2028, 9000, 8100]]);
  });
  it('with no list (no worth given) the way’s own rows and rungs, object for object', () => {
    const r = heldLadderPlan(plan, normaliseHeld({ ladder: [{ year: 2026, pays: 5000 }, { year: 2027, pays: 10000 }, { year: 2028, pays: 10000 }] }));
    expect(r.atListWorth).toBe(false);
    r.plan.years.forEach((y, i) => expect(y).toBe(plan.years[i]));
    r.plan.orders.forEach((o, i) => expect(o).toBe(plan.orders[i]));
  });
});

describe('Kim: the first year’s “left” is what the list holds today', () => {
  const KIM = kimPlan();
  const T = testTodayOf(KIM, contextFor(KIM, { now: NOW }), { planOf: build });
  const held = runWithHeld(T).held;
  const p = build(T.settings);
  const r = plainRun(stressTestStrategy(T.settings.strategyId, { ...p, held }));
  const L = T.held.list;
  const O = held.outside, outside0 = O.cash + (O.bonds || 0) + O.shares + (O.own || []).reduce((t, h) => t + h.amount, 0);
  it('the list’s gilts at their value today and the money outside the ladder: £569,641, and £569,991 with what the short gilt pays above its worth in that year (the note list, A; on the base before 7.37.0 it read £609,289)', () => {
    expect(Math.round(L.valueCounted + outside0)).toBe(569641);
    // the run's first year counts what the short gilt pays above its worth today, paid in that year (£349.79)
    const in0 = (held.cashArrives || []).filter((a) => a.year === 2026).reduce((t, a) => t + a.amount, 0);
    expect(in0).toBeCloseTo(349.79, 2);
    expect(r.cones.wealth.p50[0]).toBeCloseTo(L.valueCounted + outside0 + in0, 4);
    const yt = yearTablesOf({ settings: T.settings, strategyId: T.settings.strategyId, p, r });
    expect(yt.own[0].leftMid).toBe(569991);   // the first year's row, with the £350 paid in it
    expect(r.assumes).toContain('ladderAtListWorth');
    expect(r.assumes).not.toContain('ladderPricedAsWay');
  });
  it('the held ladder the test is given carries each year’s worth; together they are the list’s counted gilts', () => {
    const H = normaliseHeld(held);
    expect(H.ladder.every((x) => x.worth > 0)).toBe(true);
    expect(H.ladder.reduce((t, x) => t + x.worth, 0)).toBeCloseTo(L.valueCounted, 4);
  });
  // (the money held for later years) a year its own money cannot pay is paid from the ladder years held for later, at what they
  // are worth: valued at the list's worth (less than the way's cost for them here), less can be taken early, so the count on the
  // list's worth is never better than valued as the way values its rungs (before, the count did not read the gilts' worth at all)
  it('on the full ladder (no sale) the gilts held are worth what the list holds, and what can be taken early from them with it', () => {
    const S = { ...T.settings, strategyId: 'full-il-gilt' };
    const q = build(S);
    const noWorth = { ...held, ladder: held.ladder.map(({ year, pays }) => ({ year, pays })) };
    const a = plainRun(stressTestStrategy('full-il-gilt', { ...q, held }));
    const b = plainRun(stressTestStrategy('full-il-gilt', { ...q, held: noWorth }));
    const da = fromHereOf(a, q), db = fromHereOf(b, q);
    expect(a.cones.wealth.p50[0]).toBeLessThan(b.cones.wealth.p50[0]);
    expect(a.futuresMc.laterUsed).toBeGreaterThan(0);
    expect(da.full).toBeLessThanOrEqual(db.full);
    a.futuresMc.failYear.forEach((y, i) => { const yb = b.futuresMc.failYear[i]; if (yb != null) expect(y).not.toBe(null); if (y != null && yb != null) expect(y).toBeLessThanOrEqual(yb); });
  });
});
