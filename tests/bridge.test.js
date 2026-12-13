/**
 * The bridge years (7.17.0, services/Bridge.js, answers/plan/bridgeWays.js): what the years before a pension opens need,
 * what is on course to be outside the pension to pay them, the gap, and what a month more outside the pension would close
 * it. Made-up figures and people only:
 *   - by hand: three bridge years at £10,000, £18,000 or £24,000 outside, £1 a month adding £120 at the stop (ten years
 *     of a flat future)
 *   - Kim, 42 (as tests/v7/plan/fourNumbers.test.js keeps her): £300,000 in a pension, £120,000 in savings, £2,400 a month
 *     from 54, kept as a plan; and the same Kim spending £3,200 a month, then £2,600 from 72 and £2,000 from 82
 */
import { describe, it, expect } from 'vitest';
import { bridgeNeedOf, perPoundOf, BRIDGE_CASES } from '../src/services/Bridge.js';
import { spendLessUntilPlan, bridgeJobsOf, SPEND_LESS_SHARE } from '../src/answers/plan/bridgeWays.js';
import { savedSpend } from '../src/answers/plan/spend.js';
import { saverInputsOf } from '../src/answers/plan/saverInputs.js';
import { runWhatIf, prepare } from '../src/answers/plan/fourNumbers.js';
import { answerB } from './v7/b/_b.js';
import { answerA as answerAOnEnv } from '../src/answers/a/answer.js';
import * as planPath from '../src/answers/keep/planPath.js';
import { buildPlanSeed } from '../src/answers/keep/planSeed.js';
import { seedToScenario } from '../src/services/PlanFromSeed.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { noon } from './v7/plan/_plans.js';

describe('bridgeNeedOf, by hand', () => {
  const COSTS = [10000, 10000, 10000];

  it('one figure outside (someone who has stopped): need £30,000, £18,000 outside, a gap of £12,000; no pay-in to work out', () => {
    const b = bridgeNeedOf({ costs: COSTS, outside: 18000 });
    expect(b).toMatchObject({ years: 3, need: 30000, have: { poor: 18000, middling: 18000 }, gap: { poor: 12000, middling: 12000 }, surplus: { poor: 0, middling: 0 }, monthly: null });
  });

  it('more than enough outside: no gap, the surplus said', () => {
    const b = bridgeNeedOf({ costs: COSTS, outside: 34000 });
    expect(b.gap).toEqual({ poor: 0, middling: 0 });
    expect(b.surplus).toEqual({ poor: 4000, middling: 4000 });
  });

  it('by life, still saving: ten lives, eight at £24,000 and two poor at £18,000; £1 a month adds £120 at the stop', () => {
    // poor: what 9 lives in 10 have at least (the poorest one is the 1 in 10 let off), £18,000; middling: £24,000
    const outside = [18000, 18000, 24000, 24000, 24000, 24000, 24000, 24000, 24000, 24000];
    const perPound = new Array(10).fill(120);
    const b = bridgeNeedOf({ costs: COSTS, outside, perPound, payIn: { pension: 500, outside: 0 } });
    expect(b.have).toEqual({ poor: 18000, middling: 24000 });
    expect(b.gap).toEqual({ poor: 12000, middling: 6000 });
    // 9 lives in 10 reaching £30,000 takes one of the two poor lives: 12,000 ÷ 120 = £100 a month; half of them, a life at
    // £24,000: 6,000 ÷ 120 = £50
    expect(b.monthly.poor).toBe(100);
    expect(b.monthly.middling).toBe(50);
    // one poor life only: it is the 1 in 10 let off, so 9 in 10 need what the £24,000 lives need
    const one = bridgeNeedOf({ costs: COSTS, outside: [18000, ...new Array(9).fill(24000)], perPound });
    expect(one.have.poor).toBe(24000);
    expect(one.monthly).toEqual({ poor: 50, middling: 50 });
    expect(b.payIn).toEqual({ pension: 500, outside: 0 });
  });

  it('the pay-in is rounded up to the whole £10 that gets there: £12,000 ÷ 120 = £100; £12,001 needs £110', () => {
    const lives = new Array(10).fill(18000);
    expect(bridgeNeedOf({ costs: [30000], outside: lives, perPound: new Array(10).fill(120) }).monthly.poor).toBe(100);
    expect(bridgeNeedOf({ costs: [30001], outside: lives, perPound: new Array(10).fill(120) }).monthly.poor).toBe(110);
  });

  it('a gap nothing paid in can close (the stop is now: £1 a month adds nothing): no pay-in', () => {
    const b = bridgeNeedOf({ costs: COSTS, outside: new Array(10).fill(0), perPound: new Array(10).fill(0) });
    expect(b.monthly).toEqual({ poor: null, middling: null });
  });

  it('the cases are 1 in 10 and half', () => {
    expect(BRIDGE_CASES).toEqual({ poor: 0.9, middling: 0.5 });
  });
});

describe('bridgeNeedOf: rules that always hold', () => {
  const lives = Array.from({ length: 50 }, (_, i) => 5000 + 700 * i);
  const per = Array.from({ length: 50 }, (_, i) => 100 + i);
  it('a longer bridge never needs less, and never a smaller pay-in', () => {
    let last = null;
    for (let n = 0; n <= 10; n++) {
      const b = bridgeNeedOf({ costs: new Array(n).fill(9000), outside: lives, perPound: per });
      if (last) {
        expect(b.need).toBeGreaterThanOrEqual(last.need);
        expect(b.gap.poor).toBeGreaterThanOrEqual(last.gap.poor);
        expect(b.gap.middling).toBeGreaterThanOrEqual(last.gap.middling);
        if (b.monthly.poor !== null && last.monthly.poor !== null) expect(b.monthly.poor).toBeGreaterThanOrEqual(last.monthly.poor);
      }
      last = b;
    }
  });
  it('more outside the pension never widens the gap', () => {
    let last = null;
    for (let add = 0; add <= 40000; add += 5000) {
      const b = bridgeNeedOf({ costs: new Array(4).fill(9000), outside: lives.map((v) => v + add), perPound: per });
      if (last) {
        expect(b.gap.poor).toBeLessThanOrEqual(last.gap.poor);
        expect(b.gap.middling).toBeLessThanOrEqual(last.gap.middling);
        expect(b.monthly.poor).toBeLessThanOrEqual(last.monthly.poor);
      }
      last = b;
    }
  });
});

describe('perPoundOf: the lives the plan test draws', () => {
  it('on a flat future, £100 a month more into savings for ten years adds £12,000 at the stop: £120 a pound a month', () => {
    const core = { years: 10, potNow: 50000, isaNow: 20000, totalMonthly: 300, isaMonthly: 0, escalation: 0, isaEscalation: 0, chargesPct: 0, isaGrowth: null, isaReturn: 0, fundsMix: null, mixes: { saving: { equity: 0, bond: 0, cash: 1 }, drawing: { equity: 0, bond: 0, cash: 1 } } };
    const flat = () => ({ equity: {}, inflation: {} });
    const r = perPoundOf(core, 3, { futureReturns: flat });
    expect(r).not.toBeNull();
    for (let i = 0; i < 3; i++) {
      expect(r.perPound[i]).toBeCloseTo(120, 6);
      expect(r.outside[i]).toBeCloseTo(20000, 6);
    }
  });
});

// ---- the ways ------------------------------------------------------------------------------------------------------------
const ON = '2026-11-16';
function keptPlan(inputs, { id = 'Plan01' } = {}) {
  const result = answerB(inputs, { today: ON, futures: 100, seed: 0, detail: 'answer' });
  const seed = buildPlanSeed({ source: 'b', result, env: { today: ON, appVersion: 'test' }, name: 'A plan', createdAt: ON + 'T10:00:00.000Z' });
  const made = seedToScenario(seed, ON).yours;
  made.id = id;
  return upgradeScenario(JSON.parse(JSON.stringify(made)), { now: noon(ON) }).scenario;
}
const KIM = (spend, stop = 54) => ({ household: 'single', you: { pot: 300000, age: 42, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 1000 } },
  stop: { age: stop }, spend, endAge: 95, savings: 120000 });

describe('spending less until the pension opens: a copy, never saved', () => {
  it('Kim, stepped: each year before 57 is 90% of the plan\'s, the years from 57 are the plan\'s own', () => {
    const plan = keptPlan(KIM({ kind: 'amount', amount: 3200, steps: [{ fromAge: 72, perMonth: 2600 }, { fromAge: 82, perMonth: 2000 }] }), { id: 'KimL' });
    const before = JSON.stringify(plan);
    const r = spendLessUntilPlan(plan, 57, { today: ON });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(plan)).toBe(before);
    const was = savedSpend(plan, { today: ON }), now = savedSpend(r.plan, { today: ON });
    const y57 = 57 - was.ageNow;
    expect(y57).toBeGreaterThan(0);
    for (let y = 0; y < was.schedule.length; y++) {
      if (y < y57) expect(Math.abs(now.schedule[y] - SPEND_LESS_SHARE * was.schedule[y])).toBeLessThanOrEqual(1);
      else expect(now.schedule[y]).toBe(was.schedule[y]);
    }
  });

  it('no years before the pension opens: no copy', () => {
    const plan = keptPlan(KIM({ kind: 'amount', amount: 2400 }, 60), { id: 'KimN' });
    expect(spendLessUntilPlan(plan, 40, { today: ON }).ok).toBe(false);
  });

  it('the jobs: one a way, each asking the chance; part-time only with an amount typed', () => {
    const plan = keptPlan(KIM({ kind: 'amount', amount: 2400 }), { id: 'KimJ' });
    const ids = (j) => j.map((x) => x.id);
    expect(ids(bridgeJobsOf({ plan, plans: [plan], today: ON, bridgeYears: 3, openAge: 57 }))).toEqual(['asPlanned', 'oneMoreYear', 'spendLessUntilOpen', 'statePensionLater']);
    const all = bridgeJobsOf({ plan, plans: [plan], today: ON, bridgeYears: 3, partTimeYearly: 12000, openAge: 57 });
    expect(ids(all)).toEqual(['asPlanned', 'oneMoreYear', 'partTime', 'spendLessUntilOpen', 'statePensionLater']);
    expect(all.find((x) => x.id === 'partTime').job.whatIf).toEqual({ id: 'partTime', yearly: 12000, years: 3 });
    for (const x of all) expect(x.job.ask).toBe('chance');
    expect(all.find((x) => x.id === 'spendLessUntilOpen').job.plans[0]).not.toBe(plan);
  });
});

describe('the State Pension a year later, as a what-if: the lever\'s own answer', () => {
  it('Kim: the what-if\'s chance is the lever\'s, and lower than the plan as it stands', () => {
    const plan = keptPlan(KIM({ kind: 'amount', amount: 2400 }, 60), { id: 'KimSP' });
    const read = saverInputsOf(plan, { today: ON });
    const env = { today: ON, futures: 100, seed: 0, trace: false, detail: 'answer', planPath, ...read.env };
    const answerA = (i, e) => answerAOnEnv(i, e && e.planPath ? e : { ...(e || {}), planPath });
    const w = runWhatIf({ inputs: read.inputs, env, ask: 'chance', whatIf: { id: 'statePensionLater' } }, { answerA, answerB });
    const p = prepare({ inputs: read.inputs, env, lever: 'statePensionLater' });
    const lever = answerB(p.inputs, p.env).chance.weighted;
    const base = answerB(read.inputs, prepare({ inputs: read.inputs, env }).env).chance.weighted;
    expect(w.answer.b.chance).toBe(lever);
    expect(lever).toBeLessThan(base);
  }, 120000);
});
