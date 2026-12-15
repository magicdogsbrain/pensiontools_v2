/**
 * Pots & Valves and Buckets as held (engine lane P3): the pension's pots start from what is held, by class; a holding of the
 * person's own sits inside the shares pot, moved by its own yearly return from its own stream; a second pension held
 * elsewhere is more of the same classes. Made-up plans only (the fixture's draft; Kim's and Lee's figures below).
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';
import { heldPotsPlan } from '../../src/strategies/AsHeld.js';
import { normaliseHeld } from '../../src/services/AsHeldInput.js';
import { planFor } from '../../src/answers/plan/lastsRun.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { heldSettingsOf } from '../../src/answers/plan/keepTest.js';
import { simulate } from '../../src/services/SimulationEngine.js';

const TODAY = '2026-12-01';
const NOW = new Date(TODAY + 'T12:00:00');
const plan = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'plans', '02-pnv-draft.json'), 'utf8'));
const settings = effectiveStressSettings(plan, { now: NOW });
const base = { ...planFor(settings, NOW), mcRuns: 120, stride: 12 };
const FIGURES = ['affordable', 'ruin', 'worst12', 'terminal', 'cones', 'survivedMc', 'failAges', 'coverage', 'n', 'histWindows', 'cuts'];
const figures = (r) => Object.fromEntries([...FIGURES.map((k) => [k, r[k]]), ['failYear', r.futuresMc.failYear], ['terminals', r.futuresMc.terminal]]);
const asPlanned = (c) => ({ shares: c.equityStart, bonds: c.bondStart, cash: c.cashStart, ...(c.diversifierStart ? { diversifiers: c.diversifierStart } : {}) });

describe.each(['pots-and-valves', 'buckets-in-order'])('%s as held', (id) => {
  const way = stressTestStrategy(id, base);
  it('held as the plan has it: the way\'s own result, figure for figure', () => {
    const r = stressTestStrategy(id, { ...base, held: { outside: asPlanned(base.pnvCfg) } });
    expect(figures(r)).toEqual(figures(way));
    expect(r.asHeld).toBe(true);
    expect(r.assumes).toEqual(['potsStartAsHeld', 'isaAsPlanned']);
  });
  it('a holding of one\'s own with an amount of zero changes nothing at all', () => {
    const r = stressTestStrategy(id, { ...base, held: { outside: { ...asPlanned(base.pnvCfg), own: [{ amount: 0, preset: 'veryVolatile' }] } } });
    expect(figures(r)).toEqual(figures(way));
  });
  it('the run starts from what is held: year 0 is the pots held, the ISA and the taxable account, in every future', () => {
    const held = { shares: 300000, bonds: 100000, cash: 40000 };
    const q = heldPotsPlan(base, normaliseHeld({ outside: held }), null).p;
    expect([q.pnvCfg.equityStart, q.pnvCfg.bondStart, q.pnvCfg.cashStart]).toEqual([300000, 100000, 40000]);
    expect(q.pnvCfg.equityMin).toBe(base.pnvCfg.equityMin);   // the way's own floors stay as planned
    const r = stressTestStrategy(id, { ...base, held: { outside: held } });
    const y0 = 440000 + (base.pnvCfg.isaBalance || 0) + (base.pnvCfg.taxableStart || 0);
    for (const k of ['p10', 'p50', 'p90']) expect(r.cones.wealth[k][0]).toBeCloseTo(y0, 4);
  });
});

describe('a holding of one\'s own inside the shares pot', () => {
  const c = base.pnvCfg;
  const tenth = Math.round((c.equityStart + c.bondStart + c.cashStart) / 10);
  // Kim (made up): the plan's pots, with a tenth of the pension in a very volatile holding taken from the shares
  const held = (own) => ({ outside: { ...asPlanned(c), shares: c.equityStart - tenth, own: [own] } });
  it('its figures show: a very volatile tenth (swings of 75%, so its middle path wears away) lasts no better than the same money in shares, and leaves less in the middle future', () => {
    const shares = stressTestStrategy('pots-and-valves', base);
    const r = stressTestStrategy('pots-and-valves', { ...base, held: held({ amount: tenth, preset: 'veryVolatile' }) });
    expect(r.assumes).toEqual(expect.arrayContaining(['ownInSharesPot', 'ownByFigures']));
    expect(r.cones.wealth.p50[0]).toBeCloseTo(shares.cones.wealth.p50[0], 4);   // the same money at the start
    expect(100 - r.ruin.mc).toBeLessThanOrEqual(100 - shares.ruin.mc);
    expect(r.terminal.p50).toBeLessThan(shares.terminal.p50);
    // and a holding that keeps its real value, unlinked, swings the middle less than the shares it replaced
    const steady = stressTestStrategy('pots-and-valves', { ...base, held: held({ amount: tenth, growth: 0, swings: 0, link: 0 }) });
    expect(steady.terminal.p90 - steady.terminal.p10).toBeLessThan(shares.terminal.p90 - shares.terminal.p10);
  });
  it('the same input twice gives the same output', () => {
    const h = held({ amount: tenth, preset: 'singleCompany' });
    expect(JSON.stringify(stressTestStrategy('pots-and-valves', { ...base, held: h }))).toBe(JSON.stringify(stressTestStrategy('pots-and-valves', { ...base, held: h })));
  });
  it('in the engine: no growth and no swings keeps its real value; the shares beside it move with shares', () => {
    const years = 10, X = 100000;
    const cfg = { ...c, years, duration: years, baseSalary: 0, targetSchedule: null, other: 0, spWeeklyAmount: 0, dbAmount: 0, extraIncomes: [], windfalls: [], extraWithdrawals: [],
      isaBalance: 0, taxableStart: 0, chargesPct: undefined, equityGlide: undefined, equityStart: 2 * X, bondStart: 0, cashStart: 0, equityMin: 0, bondMin: 0, cashTarget: 0, diversifierStart: undefined,
      year0Months: undefined, pensionLockedMonths: 0, own: [{ amount: X, growth: 0, swings: 0, link: 0 }] };
    const returns = { equity: Object.fromEntries(Array.from({ length: years }, (_, y) => [y, 0.10])), inflation: Object.fromEntries(Array.from({ length: years }, (_, y) => [y, 0.02])),
      own: [Object.fromEntries(Array.from({ length: years }, (_, y) => [y, 0.02]))] };   // its real return 0: prices, nothing more
    const r = simulate(cfg, returns, 1);
    expect(r.finalEquity).toBeCloseTo(X * 1.02 ** years + X * 1.10 ** years, 0);
    const none = simulate({ ...cfg, own: undefined }, returns, 1);
    expect(none.finalEquity).toBeCloseTo(2 * X * 1.10 ** years, 0);
  });
});

describe('a second pension held elsewhere is more of the same classes: no engine change', () => {
  it('two pots listed apart run exactly as one pot with their classes summed', () => {
    // Lee (made up): one pension of shares and cash, another of shares and bonds
    const two = stressTestStrategy('pots-and-valves', { ...base, held: { outside: [{ shares: 250000, cash: 30000 }, { shares: 120000, bonds: 90000, own: [{ amount: 20000, preset: 'gold' }] }] } });
    const one = stressTestStrategy('pots-and-valves', { ...base, held: { outside: { shares: 370000, cash: 30000, bonds: 90000, own: [{ amount: 20000, preset: 'gold' }] } } });
    expect(figures(two)).toEqual(figures(one));
  });
  it('the keep test\'s reading of pension lines by class (heldSettingsOf, whole) starts the run from them, wherever each line is held', () => {
    const rec = { lines: [
      { wrapper: 'SIPP', name: 'A world shares fund', subClass: 'worldGrowth', value: 300000 },
      { wrapper: 'SIPP', name: 'A short bond fund', subClass: 'shortGilts', value: 80000 },
      { wrapper: 'SIPP', name: 'Cash at a second pension', subClass: 'cash', value: 40000 },
      { wrapper: 'SIPP', name: 'Shares at a second pension', subClass: 'worldGrowth', value: 100000 }
    ] };
    const s = heldSettingsOf(settings, rec, { withExpected: false, now: NOW, whole: true });
    const q = planFor(s, NOW);
    const total = q.pnvCfg.equityStart + q.pnvCfg.bondStart + q.pnvCfg.cashStart;
    expect(q.pnvCfg.equityStart / total).toBeCloseTo(400 / 520, 2);
    expect(q.pnvCfg.bondStart / total).toBeCloseTo(80 / 520, 2);
    expect(q.pnvCfg.cashStart / total).toBeCloseTo(40 / 520, 2);
  });
});
