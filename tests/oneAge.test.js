/**
 * One age when the Budget tool and the plan disagree (F1b, item 3). Every person and figure here is made up.
 *
 * The plan's settings and the Budget page each keep an age with the day it was given. Until now the higher age won
 * (PlanReading's load), so a Budget age typed long ago could outvote the age the plan was given last week, and the plan read
 * a person a year or more older than they had just said. The rule now (PlanTiming.ageSourceOf): the age with the later "as of"
 * day wins, read on any day through PlanTiming.ageOnDate; with a day missing on either, the higher, as before. Where the two
 * do not fit each other, Settings says so in one line naming both (src/ui/ageApart.js).
 *
 * Lee (Jo's plan, tests/helpers/joOneAnswer.js) has a State Pension date of 9 June 2029, so her birthday is 9 June.
 */
import { describe, it, expect } from 'vitest';
import { joDraft, asRead, at } from './helpers/joOneAnswer.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { ageSourceOf, ageOnDate, deriveTiming } from '../src/services/PlanTiming.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { ageApartWords } from '../src/ui/ageApart.js';

const NOW = new Date(2026, 11, 14, 12, 0, 0);

/** Lee's plan with the plan's age and the Budget page's age as given, each with its day. */
function lee(planAge, planAsOf, budgetAge, budgetAsOf) {
  const d = joDraft();
  d.stressTool.settings.currentAge = planAge;
  if (planAsOf) d.stressTool.settings.currentAgeAsOf = planAsOf; else delete d.stressTool.settings.currentAgeAsOf;
  d.budgetTool = { ...(d.budgetTool || {}), settings: { ...((d.budgetTool && d.budgetTool.settings) || {}), currentAge: budgetAge, retirementAge: 63, agesSetByUser: true, ...(budgetAsOf ? { currentAgeAsOf: budgetAsOf } : {}) } };
  if (!budgetAsOf && d.budgetTool.settings.currentAgeAsOf) delete d.budgetTool.settings.currentAgeAsOf;
  return asRead(d, NOW);
}
const ageRead = (plan) => at(NOW, () => {
  const s = effectiveStressSettings(plan, { now: NOW });
  const life = lifeTimelineOf(plan, { now: NOW, settings: s });
  const today = (life.marks || life.events || life.items || []).find((x) => x && x.kind === 'today');
  return { age: ageOnDate(s, NOW, NOW), timing: deriveTiming(s, NOW).currentAge, life: today ? today.age : null };
});

describe('the age with the later day wins', () => {
  it('the plan’s age given last week beats a higher Budget age typed two years ago that does not fit it', () => {
    const plan = lee(63, '2026-12-07', 66, '2024-10-01');
    expect(ageRead(plan)).toEqual({ age: 63, timing: 63, life: 63 });
    expect(ageApartWords(plan, { now: NOW })).toBe('Two ages are given that do not fit each other: 63 here (given on 7 December 2026) and 66 on the Budget page (given on 1 October 2024). The plan uses 63, the one given later. You can change either so they agree.');
  });
  it('a Budget age given later wins over the plan’s, even when it is lower', () => {
    const plan = lee(64, '2025-01-10', 63, '2026-11-30');
    expect(ageRead(plan)).toEqual({ age: 63, timing: 63, life: 63 });
    expect(ageApartWords(plan, { now: NOW })).toContain('The plan uses 63, the one given later.');
  });
  it('two ages that fit (one given before a birthday, one after): the later is used and nothing is said', () => {
    const plan = lee(62, '2026-03-01', 63, '2026-07-01');
    expect(ageRead(plan).age).toBe(63);
    expect(ageApartWords(plan, { now: NOW })).toBe('');
  });
  it('reads as before when either age has no day: the higher', () => {
    expect(ageSourceOf({ currentAge: 61 }, { currentAge: 63, currentAgeAsOf: '2026-01-01' }, NOW)).toMatchObject({ from: 'budget', currentAge: 63, apart: null });
    expect(ageSourceOf({ currentAge: 63, currentAgeAsOf: '2026-01-01' }, { currentAge: 61 }, NOW)).toMatchObject({ from: 'plan', currentAge: 63, apart: null });
  });
});
