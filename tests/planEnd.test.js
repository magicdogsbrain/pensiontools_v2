/**
 * A plan read at the end of its years (made-up Sam, tests/helpers/samRelock.js: from 60 in 2026/27, here for 28 years, so it
 * runs to age 88 and its last tax year is 2053/54). Every figure is invented.
 *
 * One reader of the years left (PlanFromToday.yearsLeftOf): read in its last tax year the plan has one year left and that year
 * is tested, from 87 to 88; from the tax year it reaches 88 (2054/55) and after, it has none left, and every page says so once,
 * with no count, no chart and no year the plan does not have. Before this, a run seen from today never had fewer than one year,
 * so at 88 every page tested a year from 88 to 89 and said the money "lasts to 89".
 */
import { describe, it, expect } from 'vitest';
import { samDraft, samPlan } from './helpers/samRelock.js';
import { readingsOf } from './helpers/pageReadings.js';
import { at, asRead } from './helpers/joOneAnswer.js';
import { yearsLeftOf, runYearsOf } from '../src/services/PlanFromToday.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { runStressRow } from '../src/answers/plan/stressPanelRun.js';

const LAST_YEAR = new Date(2053, 5, 15, 12);   // 2053/54, the plan's last tax year (age 87 in the plan's count)
const AT_END = new Date(2054, 5, 15, 12);      // 2054/55: the plan has reached 88, the age it runs to
const PAST = new Date(2055, 5, 15, 12);        // a year on
const ENDED = 'Your plan runs to age 88, and its last tax year, 2053/54, is behind you: it has no years left, so there is nothing left to test.';
const count = (t, x) => String(t || '').split(x).length - 1;
const YEARS = 28;
/** Sam's plan for 28 years (its schedule cut to them). */
const shorter = (p) => { const s = p.stressTool.settings; s.duration = YEARS; s.targetSchedule = s.targetSchedule.slice(0, YEARS); return p; };
// (7.44.0) Sam here is 59 on 1 April 2026, so 60 in 2026/27 (a birthday in May): the first year's age the plan saved is the one
// worked out from his age, and every age below is counted from it
const AGE = 59;
const draft = (day, way) => asRead(shorter(samDraft({ way, currentAge: AGE })), day);
const readOn = (plan, day) => at(day, () => readingsOf(plan, day));

describe('the years left: one reader', () => {
  it('a plan of 30 years has one left in its 30th year, none at the end and none after; a run is never of no years', () => {
    expect([yearsLeftOf(30, 0), yearsLeftOf(30, 29), yearsLeftOf(30, 30), yearsLeftOf(30, 31)]).toEqual([30, 1, 0, 0]);
    expect([runYearsOf(0), runYearsOf(1), runYearsOf(12)]).toEqual([1, 1, 12]);
  });

  it('the test today says when the plan has no years left (unlocked, from today)', () => {
    const T = (day) => { const p = draft(day, 'pots-and-valves'); return at(day, () => testTodayOf(p, contextFor(p, { now: day }))); };
    const a = T(LAST_YEAR), b = T(AT_END), c = T(PAST);
    expect([a.drawing, !!a.ended, a.start.yearsLeft, a.start.startAge, a.start.endAge]).toEqual([true, false, 1, 87, 88]);
    expect([b.drawing, b.ended, b.start.yearsLeft, b.words]).toEqual([true, true, 0, ENDED]);
    expect([c.ended, c.start.yearsLeft, c.words]).toEqual([true, 0, ENDED]);
  });
});

describe.each(['pots-and-valves', 'full-il-gilt'])('Sam on %s, unlocked', (way) => {
  it('in the last tax year: that one year is tested, from 87 to 88, and no page names 89', async () => {
    const R = await readOn(draft(LAST_YEAR, way), LAST_YEAR);
    for (const k of ['review', 'stress', 'lead']) {
      expect(R[k], k).toMatch(/from age 87 to 88/i);
      expect(R[k], k).not.toMatch(/\b89\b/);
    }
    expect(R.fromHere.boxes.years).toBe('1');
  });

  it.each([['at 88, the age it runs to', AT_END], ['a year past it', PAST]])('%s: every page says once that nothing is left, with no count', async (label, day) => {
    const R = await readOn(draft(day, way), day);
    for (const k of ['review', 'stress', 'lead']) {
      expect(count(R[k], ENDED), k).toBe(1);
      expect(R[k], k).not.toMatch(/futures|lasts to|tested to|Age 9\d/);
    }
    expect(R.opening).toBe('');
    // (the helper's own ladder reading runs the engine itself; on the page the one test runs nothing: the browser spec reads it)
    expect(R.fromHere.boxes.note).toBe(ENDED);
    expect(R.fromHere.boxes.years).toBe('0');
    expect(R.fromHere.result).toBe('');   // the boxes' test is not run; the line above them says it, once
  });

  it('Try the bad years runs nothing at the end', () => {
    const p = draft(AT_END, way);
    const r = at(AT_END, () => runStressRow(p, { today: '2054-06-15', row: 'asPlanned', fromToday: true }));
    expect([r.na, r.runs]).toEqual(['ended', 0]);
  });
});

describe('Sam locked, every year set up and recorded (the whole 30 years: to age 90, its last tax year 2055/56)', () => {
  const ENDED_30 = 'Your plan runs to age 90, and its last tax year, 2055/56, is behind you: it has no years left, so there is nothing left to test.';
  it('at 90 the locked plan says it once too; in its last tax year it tests that year', async () => {
    const lastDay = new Date(2055, 5, 15, 12), endDay = new Date(2056, 5, 15, 12);
    const L = await readOn(samPlan(lastDay, { way: 'pots-and-valves', relock: null, currentAge: AGE }), lastDay);
    expect(L.stress).toMatch(/from age 89 to 90/i);
    expect(L.stress).not.toMatch(/to age (?!90\b)\d+/);
    const E = await readOn(samPlan(endDay, { way: 'pots-and-valves', relock: null, currentAge: AGE }), endDay);
    for (const k of ['review', 'stress', 'lead']) {
      expect(count(E[k], ENDED_30), k).toBe(1);
      expect(E[k], k).not.toMatch(/futures|lasts to|tested to/);
    }
  }, 300000);
});
