/**
 * One reader of a listed gilt (src/reading/heldGilts.js) and the test's count of the list (services/HeldForTest.js): the year a
 * gilt's money counts for, a fixed-interest gilt as a gilt (E), no pound lost (B), each other line counted as said (C),
 * more than one pension account (D), an ISA counted from the list (G). Gilt names are from the public list; every person,
 * holding and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import bundled from '../src/data/giltsSnapshot.js';
import { heldListOf, isListedGilt } from '../src/reading/heldGilts.js';
import { standInPays } from '../src/services/TransitionPlanner.js';
import { heldForTestOf } from '../src/services/HeldForTest.js';

const TODAY = new Date(2026, 11, 14, 12, 0, 0);
const IL = bundled.gilts.filter((g) => g.type !== 'conventional' && Number.isFinite(+g.indexRatio) && +g.indexRatio > 0 && g.maturity > '2027-06-01');
const CONV = bundled.gilts.filter((g) => g.type === 'conventional' && g.maturity > '2027-06-01');
const sedolOf = (g) => (g.isin ? g.isin.slice(4, 11) : null);
const taxYearOf = (iso) => { const y = +iso.slice(0, 4), md = iso.slice(5, 10); return md >= '04-06' ? y : y - 1; };
const lineOf = (g, nominal, extra = {}) => ({ wrapper: 'SIPP', name: g.name, sedol: sedolOf(g), units: nominal, value: Math.round(nominal * +g.cleanPrice / 100 * (g.type === 'conventional' ? 1 : +g.indexRatio)), kind: 'gilt', asOf: '2026-12-01', ...extra });
const needsFrom = (Y0, Y1, v) => Object.fromEntries(Array.from({ length: Y1 - Y0 + 1 }, (_, i) => [Y0 + i, v]));
const sum = (xs) => xs.reduce((t, x) => t + x, 0);
// one gilt ending part-way through a tax year (not March or early April), index-linked, and one fixed-interest
const ilMid = IL.find((g) => !['03', '04'].includes(g.maturity.slice(5, 7)) && taxYearOf(g.maturity) <= 2045);
const convMid = CONV.find((g) => !['03', '04'].includes(g.maturity.slice(5, 7)) && taxYearOf(g.maturity) <= 2045);
const ilLong = IL.find((g) => g.maturity.startsWith('2062'));

describe('the year a gilt’s money counts for', () => {
  const Y = taxYearOf(ilMid.maturity);
  const opts = { today: TODAY, needs: needsFrom(2026, 2060, 9000), firstYear: 2026, lastYear: 2060, firstRung: 2028 };
  const L = heldListOf({ holdings: { lines: [lineOf(ilMid, 20000)] } }, opts);
  const g = L.gilts[0];
  it('a gilt on the public list ending within the plan is counted for what it pays', () => {
    expect(g.status).toBe('counted');
    expect(g.type).toBe('indexLinked');
  });
  it('what it repays counts for the first tax year that starts after it ends, all of it (the engine carries what is above that year’s need forward)', () => {
    const red = g.from.filter((f) => f.kind === 'redeemed');
    expect(red.map((f) => f.year)).toEqual([Y + 1]);
    expect(g.countsFor).toEqual({ year: Y + 1, why: 'after' });
  });
  it('one ending in March counts for the tax year starting that April; August and November for the next tax year after', () => {
    for (const g0 of IL.filter((x) => ['03', '08', '11'].includes(x.maturity.slice(5, 7)) && x.maturity < '2045').slice(0, 6)) {
      const G = heldListOf({ holdings: { lines: [lineOf(g0, 10000)] } }, opts).gilts[0];
      expect(G.countsFor.year, g0.name).toBe(taxYearOf(g0.maturity) + 1);
    }
  });
  it('never for a year the plan pays from its cash years: an index-linked gilt ending before the first rung year counts for it', () => {
    const early = IL.find((x) => taxYearOf(x.maturity) + 1 < 2030 && x.maturity > '2027-01-01');
    const G = heldListOf({ holdings: { lines: [lineOf(early, 10000)] } }, { ...opts, firstRung: 2030 }).gilts[0];
    expect(G.countsFor).toEqual({ year: 2030, why: 'firstRung' });
    expect(G.from.filter((f) => f.kind === 'redeemed').map((f) => f.year)).toEqual([2030]);
  });
  it('a fixed-interest gilt ending before the first rung year is money for the cash years, every pound of it', () => {
    const early = CONV.find((x) => taxYearOf(x.maturity) + 1 < 2030 && x.maturity > '2027-06-01');
    const Lc = heldListOf({ holdings: { lines: [lineOf(early, 10000)] } }, { ...opts, firstRung: 2030 });
    const G = Lc.gilts[0];
    expect(G.status).toBe('cashYears');
    const P = standInPays(lineOf(early, 10000), { today: TODAY, schedule: true });
    expect(G.cash).toBeCloseTo(sum(P.payments.map((x) => x.amount)), 2);
    expect(Lc.cashYears).toBeCloseTo(G.cash, 2);
    expect(Lc.rows).toEqual([]);
    expect(Lc.valueOutside).toBeCloseTo(0, 6);
  });
  it('no pound is lost: what the reader counts is what the gilt pays (TransitionPlanner.standInPays)', () => {
    const P = standInPays(lineOf(ilMid, 20000), { today: TODAY, schedule: true });
    const all = sum(P.payments.map((x) => x.amount));
    expect(sum(g.from.map((f) => f.amount))).toBeCloseTo(all, 2);
    expect(sum(L.rows.map((r) => r.pays))).toBeCloseTo(all, 2);
  });
  it('interest counts in the tax year it is paid (this tax year’s carried into the next)', () => {
    const P = standInPays(lineOf(ilMid, 20000), { today: TODAY, schedule: true });
    const byYear = {};
    for (const x of P.payments.filter((x) => x.kind === 'interest')) { const ty = Math.max(2027, taxYearOf(x.on)); byYear[ty] = (byYear[ty] || 0) + x.amount; }
    for (const [ty, v] of Object.entries(byYear)) expect(sum(g.from.filter((f) => f.kind === 'interest' && f.year === +ty).map((f) => f.amount))).toBeCloseTo(v, 2);
  });
  it('where the person said which tax years it is for, what it repays is spread over those years', () => {
    const L2 = heldListOf({ holdings: { lines: [lineOf(ilMid, 20000, { keep: { as: 'rung', taxYears: [Y + 1, Y + 2] } })] } }, opts);
    const red = L2.gilts[0].from.filter((f) => f.kind === 'redeemed');
    expect(red.map((f) => f.year).sort()).toEqual([Y + 1, Y + 2]);
  });
});

describe('a fixed-interest gilt is a gilt, not cash (E)', () => {
  const L = heldListOf({ holdings: { lines: [lineOf(convMid, 10000, { kind: 'cash' })] } }, { today: TODAY, needs: needsFrom(2026, 2060, 9000), firstYear: 2026, lastYear: 2060 });
  it('counted for the years it pays, in today’s money', () => {
    expect(isListedGilt(lineOf(convMid, 10000, { kind: 'cash' }))).toBe(true);
    expect(L.gilts[0]).toMatchObject({ status: 'counted', type: 'conventional' });
    expect(L.others.cash).toBe(0);
    const P = standInPays(lineOf(convMid, 10000), { today: TODAY, schedule: true });
    expect(sum(L.gilts[0].from.map((f) => f.amount))).toBeCloseTo(sum(P.payments.map((x) => x.amount)), 2);
  });
});

describe('gilts not counted year by year are counted at their value (B)', () => {
  const lines = [lineOf(ilMid, 20000), lineOf(ilLong, 5000), { wrapper: 'SIPP', name: 'A gilt nobody lists 2031', kind: 'gilt', units: 3000, value: 3100, asOf: '2026-12-01' }];
  const L = heldListOf({ holdings: { lines } }, { today: TODAY, needs: needsFrom(2026, 2050, 9000), firstYear: 2026, lastYear: 2050 });
  it('a gilt ending after the plan counts in its last year (valueBeyond); one not on the public list with the bonds outside the ladder', () => {
    expect(L.gilts.map((g) => g.status)).toEqual(['counted', 'beyond', 'unmatched']);
    expect(L.valueBeyond).toBeCloseTo(L.gilts[1].valueToday, 2);
    expect(L.valueOutside).toBeCloseTo(L.gilts[2].valueToday, 2);
    expect(L.valueGilts).toBeCloseTo(L.valueCounted + L.valueOutside + L.valueBeyond, 2);
  });
});

describe('the test counts the list (HeldForTest)', () => {
  const lp = { taxYear: 2026, cashYears: { need: 0 } };
  const ladder = { years: Array.from({ length: 20 }, (_, i) => ({ Y: 2027 + i, from: 'rung', need: 9000 })) };
  const planHolds = { gilts: 150000, cash: 0, shares: 50000 };
  const base = { strategyId: 'full-il-gilt', planHolds, ladder, lp, phase: 'drawing', lastYear: 2046 };
  const L = heldListOf({ holdings: { lines: [lineOf(ilMid, 20000), lineOf(ilLong, 5000),
    { wrapper: 'SIPP', name: 'A world shares fund', kind: 'fund', subClass: 'worldGrowth', value: 40000 },
    { wrapper: 'SIPP', account: 'Second pension', name: 'One company’s shares', kind: 'fund', countAs: 'singleCompany', value: 12000 },
    { wrapper: 'ISA', name: 'Another company’s shares', kind: 'fund', countAs: 'singleCompany', value: 4000 }] } },
  { today: TODAY, needs: needsFrom(2026, 2046, 9000), firstYear: 2026, lastYear: 2046 });
  const held = (bonds) => ({ dated: true, pension: { byClass: { shares: 40000, bonds, cash: 3000, other: 0 } } });

  it('bonds outside the ladder: the list’s gilts not counted year by year, and the record’s bonds beyond the list, never below nil', () => {
    const over = L.valueGilts + 8000;
    const H = heldForTestOf({ ...base, held: held(over), list: L });
    expect(H.said).toContain('giltsFromList');
    expect(H.held.outside.bonds).toBeCloseTo(L.valueOutside + 8000, 2);
    const under = heldForTestOf({ ...base, held: held(L.valueGilts - 5000), list: L });
    expect(under.held.outside.bonds || 0).toBeCloseTo(L.valueOutside, 2);   // nil: the gilt ending after the plan is in its last year
  });
  it('a list whose gilts are worth more than the record’s bonds by more than the margin says so, with both figures', () => {
    const H = heldForTestOf({ ...base, held: held(5000), list: L });
    expect(H.said).toContain('giltsListOverRecord');
    expect(H.fromList).toMatchObject({ recordBonds: 5000 });
    expect(H.fromList.valueGilts).toBeCloseTo(L.valueGilts, 2);
  });
  it('each line not a gilt is counted as the person said, every pension account as the pension (C, D)', () => {
    const H = heldForTestOf({ ...base, held: { dated: true, pension: { byClass: { shares: 40000, bonds: L.valueGilts, cash: 3000, other: 12000 } } }, list: L });
    expect(H.said).toContain('countedAsSaid');
    expect(H.held.outside.own).toEqual([{ amount: 12000, preset: 'singleCompany' }]);
    expect(H.held.outside.shares).toBe(40000);
    expect(L.accounts).toContain('Second pension');
  });
  it('an ISA on the list is counted from the list, not the plan’s figure (G)', () => {
    const H = heldForTestOf({ ...base, held: held(L.valueGilts), list: L, isa: 9000 });
    expect(H.said).toContain('isaFromList');
    expect(H.said).not.toContain('isaAsPlanned');
    // the ISA's amount is the one reading's (9,000 here), held as the list holds it (all one company's shares)
    expect(H.isaFromList).toEqual({ amount: 9000, list: 4000, plan: 9000 });
    expect(H.held.outside.own).toEqual([{ amount: 40000 * 12000 / 52000, preset: 'singleCompany' }, { amount: 9000, preset: 'singleCompany' }]);
  });
  it('the ladder is the list’s years within the plan; every pound of the list is in the ladder or outside it (B)', () => {
    const H = heldForTestOf({ ...base, held: held(L.valueGilts), list: L });
    const inLadder = sum(H.held.ladder.map((r) => r.pays));
    const counted = sum(L.rows.filter((r) => r.year > 2026).map((r) => r.pays));
    // what they pay after the plan, and the gilts ending after it, count in its last year: never spent before
    expect(inLadder).toBeCloseTo(counted + L.valueBeyond, 2);
    expect(H.held.ladder.find((r) => r.year === 2046).pays).toBeGreaterThanOrEqual(L.valueBeyond);
  });
  it('a typed rung replaces its own year alone: every other year of the list is still counted (B)', () => {
    const plain = heldForTestOf({ ...base, held: held(L.valueGilts), list: L });
    const Y = plain.held.ladder[0].year;
    const typed = heldForTestOf({ ...base, held: held(L.valueGilts), list: L, funded: { [Y]: 1234 } });
    expect(typed.said[0]).toBe('rungsTyped');
    expect(typed.held.ladder.find((r) => r.year === Y).pays).toBe(1234);
    expect(typed.held.ladder.filter((r) => r.year !== Y)).toEqual(plain.held.ladder.filter((r) => r.year !== Y));
    expect(typed.held.outside).toEqual(plain.held.outside);
  });
  it('no list: the count is as before', () => {
    const a = heldForTestOf({ ...base, held: held(150000) });
    const b = heldForTestOf({ ...base, held: held(150000), list: null });
    expect(b).toEqual(a);
    expect(a.said).not.toContain('giltsFromList');
  });
});
