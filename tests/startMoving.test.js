/**
 * "Start moving N years before you stop" (7.17.0): ONE saved setting (the plan's `phases.moving.window`). The saving test
 * reads it (SavingPath), the four numbers and the saver's verdict read it (answers/plan/saverInputs.js → B's savingPlan),
 * and the Moving page's path is the same. At ten years (the figure a plan starts with) every figure is today's to the last
 * digit; at none the saving mix holds to the stop. Made-up people only: Kim, 42, kept from an answer as
 * tests/v7/plan/fourNumbers.test.js keeps her (her saving mix differs from her drawing one).
 */
import { describe, it, expect } from 'vitest';
import { mixByYearOf } from '../src/answers/shared/saving.js';
import { stopPotsByLife } from '../src/services/SavingPath.js';
import { saverInputsOf } from '../src/answers/plan/saverInputs.js';
import { withWindow, pathWaysOf, pathCompareJobsOf } from '../src/answers/plan/mixPathCompare.js';
import { pathCompareHtml, pathWayHead } from '../src/ui/mixPathUi.js';
import { answerB as answerOnEnv } from '../src/answers/b/answer.js';
import * as planPath from '../src/answers/keep/planPath.js';
/** B's answer with the plan path at hand (as the planner's quick questions give it). */
const answerB = (inputs, env) => answerOnEnv(inputs, env && env.planPath ? env : { ...(env || {}), planPath });
import * as planPath from '../src/answers/keep/planPath.js';
import { buildPlanSeed } from '../src/answers/keep/planSeed.js';
import { seedToScenario } from '../src/services/PlanFromSeed.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { noon } from './v7/plan/_plans.js';
import { moveYearsOf, windowChosenOf } from '../src/services/Phases.js';

const S = { equity: 0.9, bond: 0.1, cash: 0 }, D = { equity: 0.4, bond: 0.4, cash: 0.2 };
const ON = '2026-11-16';
function keptPlan(inputs, { id = 'Plan01' } = {}) {
  const result = answerB(inputs, { today: ON, futures: 100, seed: 0, detail: 'answer' });
  const seed = buildPlanSeed({ source: 'b', result, env: { today: ON, appVersion: 'test' }, name: 'A plan', createdAt: ON + 'T10:00:00.000Z' });
  const made = seedToScenario(seed, ON).yours;
  made.id = id;
  return upgradeScenario(JSON.parse(JSON.stringify(made)), { now: noon(ON) }).scenario;
}
const KIM = { household: 'single', you: { pot: 300000, age: 42, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 1000 } },
  stop: { age: 60 }, spend: { kind: 'amount', amount: 2400 }, endAge: 95, savings: 120000, savingRisk: 'adventurous', risk: 'cautious' };

describe('the mix path takes the length', () => {
  it('at none the saving mix holds every year to the stop', () => {
    for (const y of mixByYearOf(18, S, D, 0)) expect(y).toEqual(S);
  });
  it('at ten it is the path the test always had (the default)', () => {
    expect(mixByYearOf(18, S, D, 10)).toEqual(mixByYearOf(18, S, D));
  });
  it('a longer start moves earlier: the first year off the saving mix is S − N + 1', () => {
    for (const n of [1, 5, 10, 15]) {
      const p = mixByYearOf(18, S, D, n);
      const first = p.findIndex((m) => m.equity !== S.equity);
      expect(first).toBe(18 - n + 1 < 18 ? 18 - n + 1 : -1);   // the year S − N is still the saving mix (the step starts from it); one year: the move lands at the stop
    }
  });
});

describe('the saving lives: ten years is today to the last digit', () => {
  const core = { years: 12, potNow: 50000, isaNow: 10000, totalMonthly: 400, isaMonthly: 100, escalation: null, isaEscalation: 0.025, chargesPct: 0.5, isaGrowth: null, isaReturn: 0.03, fundsMix: null, mixes: { saving: S, drawing: D } };
  it('a core with ten years chosen gives every life the same pots as one with none chosen', () => {
    const a = stopPotsByLife(core, 50), b = stopPotsByLife({ ...core, slideYears: 10 }, 50);
    expect(Array.from(b.pension)).toEqual(Array.from(a.pension));
    expect(Array.from(b.savings)).toEqual(Array.from(a.savings));
  });
  it('and the length reaches the sum: none gives other pots', () => {
    const a = stopPotsByLife(core, 50), c = stopPotsByLife({ ...core, slideYears: 0 }, 50);
    expect(Array.from(c.pension)).not.toEqual(Array.from(a.pension));
  });
});

describe('the four numbers read the one setting', () => {
  const plan = keptPlan(KIM, { id: 'KimW' });
  it('a plan that never chose: no length handed on (B\'s own ten), and the page reads ten', () => {
    expect(windowChosenOf(plan)).toBe(false);
    expect(moveYearsOf(plan)).toBe(10);
    expect(saverInputsOf(plan, { today: ON }).env.slideYears).toBeUndefined();
  });
  it('chosen: the length is handed to B; ten chosen is the same answer as never chosen, to the last digit', () => {
    const p10 = withWindow(plan, 10), p0 = withWindow(plan, 0);
    expect(saverInputsOf(p10, { today: ON }).env.slideYears).toBe(10);
    expect(saverInputsOf(p0, { today: ON }).env.slideYears).toBe(0);
    const run = (p) => { const r = saverInputsOf(p, { today: ON }); return answerB(r.inputs, { today: ON, futures: 60, seed: 0, trace: false, detail: 'answer', planPath, ...r.env }); };
    const base = run(plan), ten = run(p10), none = run(p0);
    expect(ten.potAtStop.now).toEqual(base.potAtStop.now);
    expect(ten.chance.weighted).toBe(base.chance.weighted);
    // and it reaches the sum: shares to the stop give a wider spread of pots than moving over ten years
    expect(none.potAtStop.now).not.toEqual(base.potAtStop.now);
  }, 120000);
  it('the comparison: this path, half as many years, the saving mix kept; a copy each, the plan never written', () => {
    const before = JSON.stringify(plan);
    expect(pathWaysOf(10).map((w) => [w.id, w.years])).toEqual([['thisPath', 10], ['half', 5], ['keep', 0]]);
    expect(pathWaysOf(1).map((w) => [w.id, w.years])).toEqual([['thisPath', 1], ['keep', 0]]);
    expect(pathWaysOf(0).map((w) => [w.id, w.years])).toEqual([['thisPath', 0], ['tenYears', 10], ['half', 5]]);
    const jobs = pathCompareJobsOf({ plan, plans: [plan], today: ON, years: 10 });
    expect(jobs.map((j) => moveYearsOf(j.job.plan))).toEqual([10, 5, 0]);
    expect(JSON.stringify(plan)).toBe(before);
    const html = pathCompareHtml([{ id: 'thisPath', years: 10, b: { chance: 0.71, potAtStop: { careful: 300000, middling: 420000, good: 600000 } } }]);
    expect(html).toContain('your pension when you stop £300,000 in a poor case (1 in 10), £420,000 in a middling one');
    expect(html).toContain('(71%)');
    expect(pathWayHead({ id: 'keep' })).toBe('Keeping your saving mix to the stop');
  });
});
