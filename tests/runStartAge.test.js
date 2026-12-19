/**
 * (7.44.0) The age the test counts from: for a plan with an age, the age worked out from it (PlanTiming.runStartAgeOf, the one
 * reader), never the stored copy `shapeAgeNow`. Every test's settings carry it (reading/gather.js lastsInputOf, the one place the
 * run's settings are built), the engine's plan is built on it (gather.enginePlanOf), and the Review, From here and the Stress
 * tester say one age. A plan with no age keeps its own.
 *
 * Robin (tests/helpers/robinAge.js, made up): 60 on 10 September 2026; the plan was saved with a State Pension date of 10 September
 * 2033 (60 on 5 April 2027), then the date was put right to 10 January 2034 without saving Settings: Robin turns 61 on 10 January
 * 2027, in 2026/27, the plan's first tax year, so its first year's age is 61 while the stored copy still says 60. Pat
 * (tests/helpers/patHeld.js, made up): 64 on 10 September 2026, State Pension on 14 March 2029 at 67, so born 14 March 1962 and 65
 * in 2026/27; the stored copy says 64. Every figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { robinPlan, ROBIN_OPEN, ROBIN_SAVED_SP } from './helpers/robinAge.js';
import { patPlan, PAT_OPEN } from './helpers/patHeld.js';
import { readingsOf } from './helpers/pageReadings.js';
import { runStartAgeOf, withRunAge } from '../src/services/PlanTiming.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';

describe('the one reader of the first year’s age', () => {
  it('Robin: the stored copy is 60, the worked-out age 61; as saved, both 60', () => {
    const s = robinPlan().stressTool.settings;
    expect(s.shapeAgeNow).toBe(60);
    expect(runStartAgeOf(s, ROBIN_OPEN)).toBe(61);
    expect(runStartAgeOf(robinPlan({ spStartDate: ROBIN_SAVED_SP }).stressTool.settings, ROBIN_OPEN)).toBe(60);
  });
  it('Pat: the stored copy is 64, the worked-out age 65 (born 14 March 1962: 65 on 14 March 2027, in 2026/27)', () => {
    const s = patPlan().stressTool.settings;
    expect(s.shapeAgeNow).toBe(64);
    expect(runStartAgeOf(s, PAT_OPEN)).toBe(65);
  });
  it('a plan with no age keeps its own, else 57', () => {
    expect(runStartAgeOf({ shapeAgeNow: 63 }, ROBIN_OPEN)).toBe(63);
    expect(runStartAgeOf({}, ROBIN_OPEN)).toBe(57);
    const s = { shapeAgeNow: 63 };
    expect(withRunAge(s, ROBIN_OPEN)).toBe(s);
  });
  it('every test’s settings and the engine’s plan count from the worked-out age; the stored plan is not changed', () => {
    const plan = robinPlan();
    const input = lastsInputOf(plan, contextFor(plan, { now: ROBIN_OPEN }));
    expect(input.settings.shapeAgeNow).toBe(61);
    const p = enginePlanOf(input);
    expect([p.startAge, p.shapeAgeNow]).toEqual([61, 61]);
    expect(plan.stressTool.settings.shapeAgeNow).toBe(60);
  });
  it('the engine’s plan is the same whether its settings were read for the pages or handed as stored (the stale copy never reaches its State Pension year)', () => {
    const plan = robinPlan();
    const input = lastsInputOf(plan, contextFor(plan, { now: ROBIN_OPEN }));
    const asRead = enginePlanOf(input);
    const asStored = enginePlanOf({ ...input, settings: { ...input.settings, shapeAgeNow: 60 } });
    expect([asStored.startAge, asStored.shapeAgeNow]).toEqual([61, 61]);
    expect(JSON.stringify(asStored)).toBe(JSON.stringify(asRead));
  });
});

describe('Robin, the State Pension date put right after the age was saved: one age on every page', () => {
  it('the Review, From here and the Stress tester say from 61 to 97 (before: 60 to 96)', async () => {
    const r = await readingsOf(robinPlan(), ROBIN_OPEN);
    expect(r.stress).toMatch(/^From today's figures, to age 97: of 60 futures, .* from age 61 to 97, on the plan's own figures\./);
    expect(r.review).toContain('From today\'s figures your money lasts to 97');
    expect(r.review).toContain('from age 61 to 97');
    expect(r.fromHere.boxes.note).toBe('The pots start from your plan. From age 61, the plan has 36 years left, to age 97.');
    expect(r.fromHere.result).toContain('from age 61 to 97');
    for (const t of [r.stress, r.review, r.fromHere.result, r.opening]) expect(t).not.toMatch(/from age 60|to age 96/);
  }, 120_000);
});
