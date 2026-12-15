/**
 * The test as planned and as held, in one call (engine lane P6: answers/plan/asHeldRun.js and the engine worker's 'asHeld'
 * job): the plan's own test from today as the way prescribes and on what is held, the same futures on both sides; a way
 * that cannot run as held says why with a reason key. Made-up plans only (the parity fixtures).
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
vi.mock('../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { FIXTURES, PARITY_DAY } from '../../e2e/parity/fixtures/plans.js';
import { upgradeScenario } from '../../src/firebase/scenarioMigration.js';
import { jobPayload } from '../../src/workers/engineClient.js';
import { runAsHeld } from '../../src/answers/plan/asHeldRun.js';
import { oneTestRun } from '../../src/answers/plan/lastsRun.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { contextFor } from '../../src/reading/context.js';
import { prescribedHeldOf } from '../../src/strategies/AsHeld.js';
import { HELD_REASONS } from '../../src/services/AsHeldInput.js';

const noon = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const NOW = noon(PARITY_DAY);
const planOf = (key) => {
  const f = FIXTURES.find((x) => x.key === key);
  const raw = f.plans().find((p) => p.id === f.subject);
  return upgradeScenario(JSON.parse(JSON.stringify(raw)), { now: NOW }).scenario;
};
const withWay = (plan, strategyId, mc = 120) => {
  const c = JSON.parse(JSON.stringify(plan));
  c.stressTool = { ...(c.stressTool || {}), settings: { ...((c.stressTool && c.stressTool.settings) || {}), strategyId, mcRuns: mc } };
  c.strategy = strategyId;
  return c;
};
const runOf = (plan) => { const now = contextFor(plan, { today: PARITY_DAY }).now; const s = effectiveStressSettings(plan, { now }); return { now, s, ...oneTestRun(s, now) }; };

describe.each(['full-il-gilt', 'gilt-rotation'])('%s: held as prescribed, the two figures are the same', (way) => {
  const plan = withWay(planOf('retired-locked-ladder'), way);
  const { p, r } = runOf(plan);
  it('both sides agree, figure for figure, and the result has its shape', () => {
    const out = runAsHeld(plan, { today: PARITY_DAY, held: prescribedHeldOf(r.plan, p) });
    expect(out.ok).toBe(true);
    expect(out.held).toEqual(out.planned);
    expect(Object.keys(out.planned).sort()).toEqual(['affordable', 'chancePct', 'coverage', 'failYears', 'futures', 'left', 'share']);
    expect(Object.keys(out.planned.left)).toEqual(['p10', 'p50', 'p90']);
    expect(out.basis).toMatchObject({ strategyId: way, years: p.durationYears });
    expect(out.assumes).toContain('ladderPricedAsWay');
  });
  it('the first four years\' money in shares instead: the held figure is no better, and the fail years are tax years within the plan', () => {
    const held = prescribedHeldOf(r.plan, p);
    const four = held.ladder.slice(0, 4).reduce((a, x) => a + x.pays, 0);
    const out = runAsHeld(plan, { today: PARITY_DAY, held: { ladder: held.ladder.slice(4), outside: { ...held.outside, shares: (held.outside.shares || 0) + four } } });
    expect(out.held.chancePct).toBeLessThanOrEqual(out.planned.chancePct);
    for (const f of out.held.failYears) { expect(f.taxYear).toBeGreaterThanOrEqual(out.basis.runFirstTaxYear); expect(f.taxYear).toBeLessThan(out.basis.runFirstTaxYear + out.basis.years); }
    expect(out.held.failYears.reduce((a, f) => a + f.n, 0)).toBe(Math.round(out.held.futures * (100 - out.held.chancePct) / 100));
  });
});

describe('either side alone', () => {
  const plan = withWay(planOf('retired-draft'), 'pots-and-valves');
  it('a way whose ladder the pot cannot buy: the planned side says so, the held side still runs on what is held', () => {
    const l = withWay(planOf('retired-draft'), 'full-il-gilt');
    const out = runAsHeld(l, { today: PARITY_DAY, held: { outside: { shares: 200000, cash: 50000 } } });
    expect(out.ok).toBe(true);
    expect(out.planned).toEqual({ affordable: false });
    expect(out.held.affordable).toBe(true);
    expect(out.held.chancePct).toBeLessThan(100);
  });
  it('a fixed draw in pounds for four years: drawShort names the years in tax years', () => {
    const { p } = runOf(plan);
    const first = p.runFirstTaxYear || p.firstTaxYear;
    const out = runAsHeld(plan, { today: PARITY_DAY, pensionDraw: { monthly: 4000, rises: 'none', untilTaxYear: first + 3 } });
    expect(out.ok).toBe(true);
    expect(out.drawShort).toMatchObject({ years: 4 });
    expect(out.assumes).toEqual(expect.arrayContaining(['drawInPounds', 'drawLevelByFuture']));
    for (const f of out.drawShort.firstYears) expect(f.taxYear).toBeLessThanOrEqual(first + 3);
  });
});

describe('what cannot run as held says why, never a guess', () => {
  it.each([
    ['a way that buys as it goes', () => withWay(planOf('retired-draft'), 'ladder-and-ratchet'), { outside: { cash: 1000 } }, HELD_REASONS.wayNotHeld],
    ['a saver', () => planOf('saver-draft'), { outside: { cash: 1000 } }, HELD_REASONS.saving],
    ['nothing said', () => withWay(planOf('retired-draft'), 'pots-and-valves'), { outside: {} }, HELD_REASONS.noHeld],
    ['no plan', () => null, { outside: { cash: 1 } }, HELD_REASONS.noPlan]
  ])('%s', (_, make, held, reason) => {
    const out = runAsHeld(make(), { today: PARITY_DAY, held });
    expect(out.ok).toBe(false);
    expect(out.reason).toBe(reason);
    expect(out.held).toBeUndefined();
  });
});

describe('the engine worker\'s job', () => {
  let handle;
  const posted = [];
  beforeAll(async () => {
    globalThis.self = { postMessage: (m) => posted.push(m) };
    await import('../../src/workers/engineWorker.js');
    handle = globalThis.self.onmessage;
  });
  it('runs in the worker, tells its progress, and carries the caller\'s ask back (a later call wins)', async () => {
    const plan = withWay(planOf('retired-draft'), 'pots-and-valves', 60);
    posted.length = 0;
    await handle({ data: { id: 7, type: 'asHeld', payload: jobPayload({ plan, today: PARITY_DAY, held: { outside: { shares: 300000, cash: 20000, own: [{ amount: 30000, preset: 'veryVolatile' }] } }, ask: 3, now: NOW }) } });
    const progress = posted.filter((m) => m.id === 7 && m.progress);
    const done = posted.find((m) => m.id === 7 && !m.progress);
    expect(done.error).toBeUndefined();
    expect(progress.map((m) => m.progress.i)).toEqual([0, 1, 2]);
    expect(done.result.ok).toBe(true);
    expect(done.result.ask).toBe(3);
    expect(done.result.held.futures).toBe(done.result.planned.futures);
    expect(done.result).toEqual(expect.objectContaining({ strategyId: 'pots-and-valves', assumes: expect.arrayContaining(['potsStartAsHeld', 'ownInSharesPot']) }));
  });
});
