/**
 * Moving by class and by year (7.15.0, services/MovingByClass.js and ui/movingByClassView.js), worked by hand. Made-up
 * people and made-up lines; no fund, company or gilt is named.
 */
import { describe, it, expect } from 'vitest';
import { heldListByClass, mixTodayOf, movedBy, pathOf, stepThisYear, driftOf, ladderFunding, fundingOrders, movingOf, windowOfPlan } from '../src/services/MovingByClass.js';
import { movingHtml, heldListCsv } from '../src/ui/movingByClassView.js';
import { WINDOW, windowYearsOf } from '../src/services/Phases.js';
import { mixByYearOf } from '../src/answers/shared/saving.js';
import { decisionToHistory } from '../src/models/Decision.js';

const ALEX_LIST = {
  version: 1, updatedAt: '2026-10-01', source: 'typed', offerDismissed: false,
  lines: [
    { wrapper: 'SIPP', name: 'Shares fund one', ticker: null, sedol: null, units: null, value: 60000, subClass: 'worldGrowth', kind: 'fund', asOf: '2026-09-30' },
    { wrapper: 'SIPP', name: 'Bond fund one', ticker: null, sedol: null, units: null, value: 25000, subClass: 'shortGilts', kind: 'fund', asOf: null },
    { wrapper: 'SIPP', name: 'Gold fund', ticker: null, sedol: null, units: null, value: 5000, subClass: 'gold', kind: 'fund', asOf: null },
    { wrapper: 'SIPP', name: 'Money market line', ticker: null, sedol: null, units: null, value: 10000, subClass: 'moneyMarket', kind: 'cash', asOf: null },
    { wrapper: 'ISA', name: 'Shares fund two', ticker: null, sedol: null, units: null, value: 20000, subClass: 'ukEquityIncome', kind: 'fund', asOf: null },
    { wrapper: 'SIPP', name: 'Unknown line', ticker: null, sedol: null, units: null, value: 0, subClass: null, kind: 'fund', asOf: null }
  ]
};

describe('a made-up list summed into classes', () => {
  it('sums each line into its class: the pension lines, and every line', () => {
    const b = heldListByClass(ALEX_LIST);
    // by hand: pension shares 60,000; bonds 25,000; other (gold) 5,000; cash 10,000. The ISA's 20,000 is in all, not the pension.
    expect(b.pension).toEqual({ shares: 60000, bonds: 25000, cash: 10000, other: 5000 });
    expect(b.all).toEqual({ shares: 80000, bonds: 25000, cash: 10000, other: 5000 });
    expect(b.lines).toBe(5);   // the line worth nothing is not counted
    expect(b.asOf).toBe('2026-09-30');
  });
  it('fills the mix today only when nothing newer says it: typed, then a record, then the list, then the plan', () => {
    const plan = { holdings: ALEX_LIST, stressTool: { settings: { equityMin: 1, bondMin: 1, cashTarget: 1 } } };
    expect(mixTodayOf(plan).source).toBe('list');
    expect(mixTodayOf(plan).total).toBe(100000);
    const withRecord = { ...plan, decisionTool: { history: [{ date: '2026-11', equity: 50000, bond: 30000, cash: 20000, byClass: { shares: 50000, bonds: 30000, cash: 20000, other: 0 } }] } };
    expect(mixTodayOf(withRecord).source).toBe('record');
    const typed = { ...withRecord, transition: { mixToday: { shares: 1000, bonds: 0, cash: 0, other: 0, asOf: '2026-12-01' } } };
    expect(mixTodayOf(typed).source).toBe('typed');
    expect(mixTodayOf({ stressTool: plan.stressTool }).source).toBe('plan');
  });
  it('downloads the saved list as the person saved it, one row a line', () => {
    const csv = heldListCsv(ALEX_LIST).trim().split('\n');
    expect(csv[0]).toBe('wrapper,name,ticker,sedol,units,value,subClass,kind,asOf');
    expect(csv).toHaveLength(7);
    expect(csv[1]).toBe('SIPP,Shares fund one,,,,60000,worldGrowth,fund,2026-09-30');
  });
});

describe('one moving window', () => {
  it('is 0 to 15 years: the mix moves over 10 until chosen (a saver is placed Moving 3 years out); 0 is a choice, not a fall-back', () => {
    expect(WINDOW).toEqual({ min: 0, max: 15, def: 3, moveDef: 10, widen: 5 });
    expect(windowYearsOf({})).toBe(3);
    expect(windowOfPlan({})).toBe(10);
    expect(windowYearsOf({ phases: { moving: { window: { years: 0, at: '2026-12-01' } } } })).toBe(0);
    expect(windowOfPlan({ phases: { moving: { window: { years: 7, at: '2026-12-01' } } } })).toBe(7);
  });
  it('the saving test slides over the same years', () => {
    const saving = { equity: 0.8, bond: 0.2, cash: 0 }, drawing = { equity: 0.4, bond: 0.4, cash: 0.2 };
    // by hand: 10 saving years, a 4-year slide: years 0-5 the saving mix, then (y-6)/4 of the way
    const m = mixByYearOf(10, saving, drawing, 4);
    expect(m[5]).toEqual(saving);
    expect(m[8].equity).toBeCloseTo(0.8 - 0.4 * 0.5, 10);
    // no window given: the test's own 10 years, as before
    expect(mixByYearOf(10, saving, drawing)[0]).toEqual(saving);
    expect(mixByYearOf(10, saving, drawing)[5].equity).toBeCloseTo(0.6, 10);
  });
});

describe('the path, the step and the drift', () => {
  it('moves none before the window, a straight line through it, all at the stop', () => {
    expect(movedBy(1, 12, 10)).toBe(0);       // 11 years left at the end of year 1: before the window
    expect(movedBy(4, 12, 10)).toBeCloseTo(0.2, 10);   // 8 left: 2 of 10 years in
    expect(movedBy(12, 12, 10)).toBe(1);
    expect(movedBy(1, 3, 0)).toBe(0);         // no window: all at once at the stop
    const p = pathOf({ from: { shares: 0.8, bonds: 0.2, cash: 0, other: 0 }, target: { shares: 0.4, bonds: 0.4, cash: 0.2, other: 0 }, yearsToStop: 5, window: 4 });
    expect(p.now.shares).toBeCloseTo(0.8, 10);
    expect(p.years[0].mix.shares).toBeCloseTo(0.8, 10);          // 4 left at the end of year 1: the window just opens
    expect(p.years[1].mix.shares).toBeCloseTo(0.8 - 0.4 * 0.25, 10);
    expect(p.years[4].mix).toEqual({ shares: 0.4, bonds: 0.4, cash: 0.2, other: 0 });
  });
  it('uses new money before selling anything', () => {
    // by hand: £100,000 at 70/20/10, aim 60/30/10, £10,000 coming in → total 110,000; aims 66,000 / 33,000 / 11,000.
    // Bonds are 13,000 short and cash 1,000: the 10,000 goes 13/14 and 1/14; what is still short (4,000 in all) is taken from shares.
    const s = stepThisYear({ amounts: { shares: 70000, bonds: 20000, cash: 10000, other: 0 }, aim: { shares: 0.6, bonds: 0.3, cash: 0.1, other: 0 }, newMoney: 10000 });
    const r = Object.fromEntries(s.rows.map((x) => [x.cls, x]));
    expect(r.bonds.fromNewMoney).toBeCloseTo(10000 * 13 / 14, 6);
    expect(r.cash.fromNewMoney).toBeCloseTo(10000 / 14, 6);
    expect(r.shares.sold).toBeCloseTo(4000, 6);
    expect(r.shares.after).toBeCloseTo(66000, 6);
    expect(r.bonds.after).toBeCloseTo(33000, 6);
    expect(r.cash.after).toBeCloseTo(11000, 6);
    // enough new money: nothing is sold
    const t = stepThisYear({ amounts: { shares: 70000, bonds: 20000, cash: 10000, other: 0 }, aim: { shares: 0.6, bonds: 0.3, cash: 0.1, other: 0 }, newMoney: 40000 });
    expect(t.sold).toBe(0);
  });
  it('says how far each class is from the path, in points', () => {
    const d = driftOf({ shares: 0.66, bonds: 0.24, cash: 0.1, other: 0 }, { shares: 0.6, bonds: 0.3, cash: 0.1, other: 0 });
    expect(d.by.shares).toBeCloseTo(6, 10);
    expect(d.by.bonds).toBeCloseTo(-6, 10);
    expect(Math.abs(d.largest)).toBeCloseTo(6, 10);
  });
});

describe('a ladder by year: funded, gaps and three orders of buying', () => {
  const rows = [{ Y: 2028, need: 20000, yearsAway: 1 }, { Y: 2029, need: 20000, yearsAway: 2 }, { Y: 2030, need: 20000, yearsAway: 3 }];
  it('ticks a year funded when what it will pay covers it, and costs the gaps at the one yield', () => {
    const f = ladderFunding(rows, { 2028: 20000, 2030: 5000 }, { y: 0.02 });
    expect(f.fundedYears).toEqual([2028]);
    expect(f.gapYears).toEqual([2029, 2030]);
    // by hand: 20,000 / 1.02^2 + 15,000 / 1.02^3
    expect(f.gapCost).toBeCloseTo(20000 / 1.02 ** 2 + 15000 / 1.02 ** 3, 6);
  });
  it('nearest first, spread evenly, all at once', () => {
    const f = ladderFunding(rows, {}, { y: 0 });
    const o = fundingOrders(f.rows, 30000);
    expect(o.nearest).toEqual([{ Y: 2028, share: 1 }, { Y: 2029, share: 0.5 }]);
    expect(o.even.share).toBeCloseTo(0.5, 10);
    expect(o.allAtOnce).toEqual({ cost: 60000, covered: false });
  });
});

describe('the page', () => {
  it('names no fund and reads the plan by class, for a saver with a list and for someone already drawing', () => {
    const saver = { holdings: ALEX_LIST, stressTool: { settings: { equityMin: 300000, bondMin: 150000, cashTarget: 50000, stopMonth: '2034-04' } }, transition: { newMoney: 6000 } };
    const M = movingOf(saver, { now: new Date('2026-12-12T12:00:00') });
    const html = movingHtml(M, { listed: heldListByClass(ALEX_LIST) });
    expect(html).toContain('The mix today');
    expect(html).toContain('Download my saved list');
    for (const l of ALEX_LIST.lines) expect(html).not.toContain(l.name);
    expect(html).not.toMatch(/you should|run-up/i);
    const keeping = movingHtml(movingOf({ ...saver, transition: { keepMix: { at: '2026-12-01' } } }, { now: new Date('2026-12-12T12:00:00') }));
    expect(keeping).toContain('You chose to keep your mix as it is');
    expect(keeping).not.toContain('Moved out');
  });
});

describe('a record keeps the amounts by class, the way and the mix', () => {
  const base = { date: '2026-11', taxYear: 2026, equity: 50000, bond: 30000, cash: 20000, sippDraw: 0, totalIncome: 0 };
  it('is added to a new record', () => {
    const r = decisionToHistory({ ...base, diversifier: 4000, planStrategyId: 'pots-and-valves', planMix: { shares: 0.5, bonds: 0.3, cash: 0.2, other: 0 } });
    expect(r.byClass).toEqual({ shares: 50000, bonds: 30000, cash: 20000, other: 4000 });
    expect(r.strategyId).toBe('pots-and-valves');
    expect(r.mix).toEqual({ shares: 0.5, bonds: 0.3, cash: 0.2, other: 0 });
  });
  it('is absent from a record made the old way', () => {
    const r = decisionToHistory(base);
    expect(r.byClass).toBeUndefined();
    expect(r.mix).toBeUndefined();
  });
});

describe('movingOf: a plan that has stopped work without saying when', () => {
  it('reads as stopped, so the path is the plan\'s mix itself', async () => {
    const { movingOf } = await import('../src/services/MovingByClass.js');
    const { deriveTiming } = await import('../src/services/PlanTiming.js');
    const now = new Date('2026-09-30T08:00:00Z');
    const settings = { currentAge: 64, firstTaxYear: 2026, shapeAgeNow: 64, equityPct: 60, bondPct: 30, cashPct: 10 };
    expect(deriveTiming(settings, now).mode).toBe('retired');
    const M = movingOf({ stressTool: { settings } }, { now, settings });
    expect(M.stop).toBe(null);
    expect(M.stopped).toBe(true);
  });
});

// ---- the fix round: the plan's mix is what the plan's way really holds ----
import { boughtMixAtStop, readsSplit, investsPart } from '../src/services/MovingByClass.js';
import { LADDER_STRATEGY_IDS } from '../src/services/LadderYield.js';

const NOW = new Date('2026-12-12T12:00:00');
// Kim has stopped work (aged 66, drawing since this tax year); Jo is 50 and stops in April 2034
const STOPPED = { currentAge: 66, firstTaxYear: 2026, shapeAgeNow: 66 };
const SAVING = { currentAge: 50, retired: false, retireAge: 58, firstTaxYear: 2034, shapeAgeNow: 58 };
const SPLIT = { equityMin: 120000, bondMin: 270000, cashTarget: 40000 };   // 28% / 63% / 9%, the split in Settings
// a ladder holder's pension, all bonds and cash, read from a record
const LADDER_RECORD = { decisionTool: { history: [{ date: '2026-11', equity: 0, bond: 380000, cash: 50000 }] } };

describe('the plan\'s mix, by what the way holds', () => {
  it('two ways read the split; the seven that buy a ladder or floor do not', () => {
    expect(readsSplit('pots-and-valves')).toBe(true);
    expect(readsSplit('buckets-in-order')).toBe(true);
    expect(readsSplit(undefined)).toBe(true);
    for (const id of LADDER_STRATEGY_IDS) expect(readsSplit(id)).toBe(false);
    expect(LADDER_STRATEGY_IDS.length).toBe(7);
  });

  it('Pots & Valves, stopped: the split is the target, as built', () => {
    const M = movingOf({ ...LADDER_RECORD, stressTool: { settings: { ...STOPPED, ...SPLIT, strategyId: 'pots-and-valves' } } }, { now: NOW, settings: { ...STOPPED, ...SPLIT, strategyId: 'pots-and-valves' } });
    expect(M.stopped).toBe(true);
    expect(Math.round(M.target.bonds * 100)).toBe(63);
    expect(M.step).not.toBe(null);
  });

  it('a full ladder, stopped: no plan\'s mix, no path, no step, no keep; one paragraph', () => {
    const settings = { ...STOPPED, ...SPLIT, strategyId: 'full-il-gilt' };
    const M = movingOf({ ...LADDER_RECORD, stressTool: { settings } }, { now: NOW, settings });
    expect([M.target, M.path, M.step, M.keep]).toEqual([null, null, null, null]);
    const html = movingHtml(M);
    expect(html).toContain('Your plan pays from a ladder held to its end dates, so this page sets no mix to move to and works out nothing to sell.');
    expect(html).not.toContain('Your plan’s mix</th>');
    expect(html).not.toContain('This year’s step');
    expect(html).not.toContain('I’ll keep my mix to the stop');
    expect(html).not.toContain('Start moving … before you stop');
    expect(html).not.toContain('invested is tested in shares');   // the full ladder keeps its left-over unless set to shares
  });

  it('Ladder & Ratchet, stopped: the paragraph adds that the invested part is tested in shares', () => {
    const settings = { ...STOPPED, ...SPLIT, strategyId: 'ladder-and-ratchet' };
    const html = movingHtml(movingOf({ ...LADDER_RECORD, stressTool: { settings } }, { now: NOW, settings }));
    expect(html).toContain('The part your plan keeps invested is tested in shares, whatever the split in Settings.');
  });

  it('no ladder way ever shows a step moving money out of bonds for a person who has stopped', () => {
    for (const strategyId of LADDER_STRATEGY_IDS) {
      for (const transition of [{}, { newMoney: 0 }, { keepMix: { at: '2026-12-01' } }, { mixToday: { shares: 10000, bonds: 300000, cash: 20000, other: 0 } }]) {
        const settings = { ...STOPPED, ...SPLIT, strategyId };
        const M = movingOf({ ...LADDER_RECORD, transition, stressTool: { settings } }, { now: NOW, settings, bought: { pot: 430000, cost: 300000, cash: 40000 } });
        expect(M.step, strategyId).toBe(null);
        expect(movingHtml(M), strategyId).not.toContain('Moved out');
      }
    }
  });

  it('a saver on the full ladder: the target is what the ladder holds at the stop, from its own figures', () => {
    // by hand: pot at the stop 500,000; the ladder costs 380,000 of which the cash years 60,000; left 120,000, kept (cash)
    //   bonds 320,000 = 64%; cash 60,000 + 120,000 = 180,000 = 36%; shares 0
    const B = boughtMixAtStop({ strategyId: 'full-il-gilt', pot: 500000, cost: 380000, cash: 60000 });
    expect(B.amounts).toEqual({ shares: 0, bonds: 320000, cash: 180000, other: 0 });
    expect(B.shares.bonds).toBeCloseTo(0.64, 10);
    // the left-over set to shares: 120,000 = 24% shares
    expect(boughtMixAtStop({ strategyId: 'full-il-gilt', pot: 500000, cost: 380000, cash: 60000, spareInvested: true }).shares.shares).toBeCloseTo(0.24, 10);
    const settings = { ...SAVING, ...SPLIT, strategyId: 'full-il-gilt' };
    const M = movingOf({ stressTool: { settings } }, { now: NOW, settings, bought: { pot: 500000, cost: 380000, cash: 60000, affordable: true } });
    expect(M.targetFrom).toBe('bought');
    expect(M.target.bonds).toBeCloseTo(0.64, 10);
    expect(M.path).not.toBe(null);
    const html = movingHtml(M);
    expect(html).toContain('Your plan at the stop');
    expect(html).toContain('At the stop the test buys, out of the £500,000 pot your plan projects (the middle one): the ladder or floor at its cost at your plan’s yield, £320,000 (bonds); its cash years, £60,000 (cash); the £120,000 left kept (cash).');
  });

  it('a saver on Floor & Flex: the floor is bonds, the rest is shares', () => {
    // by hand: pot 400,000, floor 150,000: bonds 37.5%, shares 62.5%
    const B = boughtMixAtStop({ strategyId: 'floor-and-flex', pot: 400000, cost: 150000 });
    expect(B.shares.bonds).toBeCloseTo(0.375, 10);
    expect(B.shares.shares).toBeCloseTo(0.625, 10);
    expect(investsPart('floor-and-flex')).toBe(true);
    expect(investsPart('full-il-gilt')).toBe(false);
  });

  it('a saver whose way costs more than the pot projected: no target, path or step; what it buys and what it costs', () => {
    const settings = { ...SAVING, ...SPLIT, strategyId: 'full-il-gilt' };
    const M = movingOf({ stressTool: { settings } }, { now: NOW, settings, bought: { pot: 300000, cost: 380000, cash: 60000, affordable: false } });
    expect([M.target, M.path, M.step]).toEqual([null, null, null]);
    const html = movingHtml(M);
    expect(html).toContain('At the stop your plan buys a ladder or floor that costs about £380,000 at your plan’s yield, more than the £300,000 pot it projects (the middle one).');
    expect(html).not.toContain('This year’s step');
  });
});

describe('the ladder\'s years: money for rungs, a rung for every year, the cash years', () => {
  const ladder = { years: [{ Y: 2026, need: 20000, from: 'cash' }, { Y: 2027, need: 20000, from: 'cash' }, { Y: 2028, need: 20000, from: 'rung-2028', matures: '2028-03-31' }, { Y: 2029, need: 20000, from: 'rung-2029', matures: '2029-03-31' }] };
  const settings = { ...STOPPED, strategyId: 'full-il-gilt' };
  it('a person who has stopped can type money for rungs and see what it would fund', () => {
    const M = movingOf({ ...LADDER_RECORD, transition: { rungMoney: 19000 }, stressTool: { settings } }, { now: NOW, settings, ladder, yields: { real: 0.02 } });
    expect(M.rungMoneyFrom).toBe('typed');
    expect(M.funding.budget).toBe(19000);
    expect(M.funding.cashYears).toEqual([2026, 2027]);
    const html = movingHtml(M, { yields: { real: 0.02 } });
    expect(html).toContain('Money for rungs this year (£)');
    expect(html).toContain('What that would fund');
    expect(html).toContain('2026/27 to 2027/28 are the years before your first gilt pays: your plan set cash aside for them, so they are not in this table.');
    expect(html).toContain('The planner does not know which years your bonds cover until you say.');
    expect(html).toContain('I hold a rung for every year');
  });
  it('with nothing typed and no step, the box is empty and says how to use it', () => {
    const M = movingOf({ ...LADDER_RECORD, stressTool: { settings } }, { now: NOW, settings, ladder, yields: { real: 0.02 } });
    expect(M.rungMoney).toBe(null);
    expect(movingHtml(M, { yields: { real: 0.02 } })).toContain('Type an amount above to see which years it would fund.');
  });
});

describe('savers: the plan\'s own pay-in, and one mix the same as the other', () => {
  const settings = { ...SAVING, equityMin: 300000, bondMin: 150000, cashTarget: 50000, strategyId: 'pots-and-valves' };
  it('new money starts from the plan\'s own pay-in for a year and says so; typed wins, 0 included', () => {
    const M = movingOf({ stressTool: { settings } }, { now: NOW, settings, planPayIn: 9600 });
    expect([M.newMoney, M.newMoneyFrom]).toEqual([9600, 'plan']);
    expect(movingHtml(M)).toContain('Your plan’s own pay-in for a year, yours and your employer’s (£9,600), until you type another figure.');
    const T = movingOf({ stressTool: { settings }, transition: { newMoney: 0 } }, { now: NOW, settings, planPayIn: 9600 });
    expect([T.newMoney, T.newMoneyFrom]).toEqual([0, 'typed']);
  });
  it('no pay-in for someone who has stopped', () => {
    const s2 = { ...STOPPED, ...SPLIT };
    expect(movingOf({ ...LADDER_RECORD, stressTool: { settings: s2 } }, { now: NOW, settings: s2, planPayIn: 9600 }).newMoneyFrom).toBe(null);
  });
});

describe('a saver whose mix while saving is the plan\'s mix', () => {
  it('says so in one line and draws no table of identical rows', () => {
    // the split 60/30/10 is both the mix while saving (nothing else chosen) and the plan's mix
    const settings = { currentAge: 50, retired: false, retireAge: 58, firstTaxYear: 2034, shapeAgeNow: 58, equityMin: 300000, bondMin: 150000, cashTarget: 50000 };
    const M = movingOf({ stressTool: { settings } }, { now: new Date('2026-12-12T12:00:00'), settings });
    expect(M.sameMix).toBe(true);
    const html = movingHtml(M);
    expect(html).toContain('Your mix while saving and your plan’s mix are the same, so the path holds it every year.');
    expect(html).not.toContain('<th>End of year</th>');
  });
});
