/**
 * (7.45.0) One age on every page: the settings as read (PlanReading.effectiveStressSettings, the one place a plan's settings are
 * read for the pages) carry the age in the plan's first tax year worked out from the plan's age (PlanTiming.withRunAge), so the
 * Household tab, the Review and the Stress tester read the same age, and nothing stored is written by reading.
 *
 * Robin (tests/helpers/robinAge.js) is 60 on 10 September 2026, a birthday on 10 January (the State Pension date, put right after
 * Settings were saved): 61 in 2026/27, the plan's first tax year, while the saved copy of that age still says 60. Lee, Robin's
 * partner, is 63 in 2026/27 and the saved copy says 63. Kim (tests/helpers/kimLock.js) is locked again on 14 December 2026.
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { robinCouple, robinPlan, ROBIN_OPEN } from './helpers/robinAge.js';
import { alexPlan } from './helpers/alexPots.js';
import { kimBeforeLock, lockKim, KIM_LOCK } from './helpers/kimLock.js';
import { readingsOf } from './helpers/pageReadings.js';
import { effectiveStressSettings, storedStressSettings } from '../src/services/PlanReading.js';
import { runStartAgeOf } from '../src/services/PlanTiming.js';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';
import { householdDrawSplit, personProfile } from '../src/services/HouseholdDraw.js';
import { pageAgeOf } from '../src/answers/plan/householdRun.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { decisionSettingsAsRead } from '../src/services/DraftDecision.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { stressSavePatch } from '../src/ui/settingsChanged.js';
import { lastsInputOf, waysInputOf } from '../src/reading/gather.js';
import { contextFor } from '../src/reading/context.js';

const now = ROBIN_OPEN;

describe('a plan whose saved first-year age is a year behind', () => {
  const plan = robinPlan();
  it('the settings as read carry the worked-out age (61), the plan as stored keeps its own (60)', () => {
    expect(plan.stressTool.settings.shapeAgeNow).toBe(60);
    expect(runStartAgeOf(plan.stressTool.settings, now)).toBe(61);
    expect(effectiveStressSettings(plan, { now }).shapeAgeNow).toBe(61);
    expect(storedStressSettings(plan).shapeAgeNow).toBe(60);
    expect(plan.stressTool.settings.shapeAgeNow).toBe(60);   // reading wrote nothing
  });
  it('the tests are handed the settings as read: no second call of their own', () => {
    const ctx = contextFor(plan, { now });
    expect(lastsInputOf(plan, ctx).settings.shapeAgeNow).toBe(61);
    expect(waysInputOf(plan, ctx).settings.shapeAgeNow).toBe(61);
  });
  it('a plan whose saved age is the worked-out one is read exactly as stored on that key', () => {
    const p = alexPlan('pots-and-valves');
    const s = effectiveStressSettings(p, { now });
    expect(s.shapeAgeNow).toBe(p.stressTool.settings.shapeAgeNow);
  });
});

describe('a couple, one with a stale saved age: one age on the Household tab, the Review and the Stress tester', () => {
  const C = robinCouple();
  const a = effectiveStressSettings(C.robin, { now }), b = effectiveStressSettings(C.lee, { now });
  it('the Household tab: the year rows, the draw split and the page’s ages say Robin is 61 and Lee 63 this tax year', () => {
    const rows = householdIncomeTimeline(a, b, null, now);
    expect([rows[0].ageA, rows[0].ageB]).toEqual([61, 63]);
    expect([rows[1].ageA, rows[1].ageB]).toEqual([62, 64]);
    const split = householdDrawSplit({ settings: a, name: 'Robin' }, { settings: b, name: 'Lee' }, { now });
    expect([split.profiles.a.startAge, split.profiles.b.startAge]).toEqual([61, 63]);
    expect(personProfile(a, { now }).startAge).toBe(61);
    expect([pageAgeOf(a, now), pageAgeOf(b, now)]).toEqual([61, 63]);
  });
  it('the life line counts from 61', () => {
    expect(lifeTimelineOf(C.robin, { now, settings: a }).startAge).toBe(61);
    // with no settings handed in, it reads the plan's own and still counts from the worked-out age
    expect(lifeTimelineOf(C.robin, { now }).startAge).toBe(61);
  });
  it('the Review and the Stress tester say the same years: from age 61 to 97', async () => {
    const r = await readingsOf(C.robin, now);
    expect(r.review).toContain('from age 61 to 97');
    expect(r.review).toContain('From age 61 to 97 (36 years)');
    expect(r.stress).toContain('from age 61 to 97');
    expect(r.fromHere.boxes.note).toBe('The pots start from your plan. From age 61, the plan has 36 years left, to age 97.');
    for (const t of [r.review, r.stress]) expect(t).not.toMatch(/from age 60 to 96/i);
  }, 120_000);
});

describe('a locked plan whose saved age is a year behind: reading changes nothing stored and fires no change check', () => {
  const plan = lockKim(kimBeforeLock()).plan;
  const stored = plan.stressTool.settings;
  const read = effectiveStressSettings(plan, { now: KIM_LOCK });
  it('the Decision settings as read are the stored copy, and their checksum is the one the plan of record was made with', () => {
    const ds = decisionSettingsAsRead(plan, { now: KIM_LOCK });
    expect(ds).toEqual(plan.decisionTool.settings);
    expect(decisionSettingsChecksum(ds)).toBe(plan.decisionTool.planOfRecord.settingsChecksum);
  });
  it('a Save compares the form with the form as filled: the age in the settings as read is never a change', () => {
    // the form is filled from the settings as read, and the Save writes only what differs from that filling
    const form = { ...read };
    expect(stressSavePatch({ base: { ...read }, form })).toEqual({});
  });
  it('the stored settings are as they were', () => {
    expect(read.shapeAgeNow).not.toBe(stored.shapeAgeNow);   // her saved copy is a year behind the age worked out from hers
    expect(read.shapeAgeNow).toBe(stored.shapeAgeNow + 1);
    expect(plan.stressTool.settings).toBe(stored);
    expect(effectiveStressSettings(plan, { now: KIM_LOCK }).shapeAgeNow).toBe(runStartAgeOf(stored, KIM_LOCK));
  });
});
