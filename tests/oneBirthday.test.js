/**
 * One birthday: a plan's ages, its State Pension age by law and the age said on its State Pension date are all counted from one
 * birthday (PlanTiming.birthdayOf / bornOf). Every person and figure is made up; the dates are worked by hand in the helpers.
 */
import { describe, it, expect } from 'vitest';
import { birthdayOf, bornOf, ageInTaxYear, ageOnDate } from '../src/services/PlanTiming.js';
import { spStartOf, spAgeOnDayOf, spAgeSaidOf } from '../src/services/StatePensionStart.js';
import { bornsGivingSpDate } from '../src/answers/shared/household.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { samBornPlan, SAM_BORN_OPEN } from './helpers/samBirthday.js';
import { robinPlan, ROBIN_OPEN } from './helpers/robinAge.js';

const lifeSpWords = (plan, now) => {
  const L = lifeTimelineOf(plan, { now, settings: effectiveStressSettings(plan, { now }) });
  return (JSON.stringify(L).match(/Your State Pension starts at [^:]*/) || [null])[0];
};

describe('a State Pension date the timetable moves by months (Sam, born 15 January 1961)', () => {
  const s = { currentAge: 65, currentAgeAsOf: '2026-12-01', spStartDate: '15 November 2027' };
  it('the birthday is the one the timetable turns into the State Pension date', () => {
    expect(birthdayOf(s, SAM_BORN_OPEN)).toEqual({ month: 0, day: 15, source: 'sp' });
    expect(bornOf(s, SAM_BORN_OPEN)).toEqual({ year: 1961, month: 1, day: 15 });
  });
  it('every age is counted from it', () => {
    expect(ageInTaxYear(s, 2026, SAM_BORN_OPEN)).toBe(66);   // 5 April 2027: the birthday on 15 January 2027 is behind
    expect(ageInTaxYear(s, 2027, SAM_BORN_OPEN)).toBe(67);
    expect(ageOnDate(s, new Date(2027, 10, 15), SAM_BORN_OPEN)).toBe(66);
  });
  it('the State Pension age by law and the age on its date say the same thing', () => {
    const st = spStartOf({ ...s, spWeeklyAmount: 225 }, SAM_BORN_OPEN);
    expect([st.lawAge, st.lawMonths, st.lawWords]).toEqual([66, 10, '66 and 10 months']);
    expect(spAgeOnDayOf(s, '2027-11-15', SAM_BORN_OPEN)).toEqual({ years: 66, months: 10, words: '66 and 10 months' });
    expect(spAgeSaidOf({ ...s, spWeeklyAmount: 225 }, SAM_BORN_OPEN)).toBe('66 and 10 months');
  });
  it('the life line says it with the day', () => {
    const p = samBornPlan();
    expect(lifeSpWords(p, SAM_BORN_OPEN)).toBe('Your State Pension starts at 66 and 10 months (15 November 2027)');
  });
});

describe('a date typed that is not the timetable’s keeps the State Pension date’s day and month (Robin)', () => {
  it('the birthday is 10 January, and the age on the date is said from it', () => {
    const s = effectiveStressSettings(robinPlan(), { now: ROBIN_OPEN });
    expect(birthdayOf(s, ROBIN_OPEN)).toMatchObject({ month: 0, day: 10 });
    expect(bornOf(s, ROBIN_OPEN)).toEqual({ year: 1966, month: 1, day: 10 });
    // was "67 and 4 months", counted from 10 September, the day the age was given, while every age in the plan reads 10 January
    expect(spAgeSaidOf(s, ROBIN_OPEN)).toBe('68');
    expect(lifeSpWords(robinPlan(), ROBIN_OPEN)).toBe('Your State Pension starts at 68 (10 January 2034)');
    expect(spStartOf(s, ROBIN_OPEN).lawWords).toBe('67');
  });
});

describe('the timetable, turned round (the law’s own table, answers/shared/household.js)', () => {
  it('a date in a year of months: the one birth date it comes from', () => {
    expect(bornsGivingSpDate('2027-11-15')).toEqual([{ year: 1961, month: 1, day: 15 }]);   // 66 and 10 months
    expect(bornsGivingSpDate('2044-11-20')).toEqual([{ year: 1977, month: 7, day: 20 }]);   // 67 and 4 months
  });
  it('a date on a birthday at 67: that birthday 67 years before', () => {
    expect(bornsGivingSpDate('2034-01-10')).toEqual([{ year: 1967, month: 1, day: 10 }]);
  });
  it('a date the timetable gives nobody: none', () => {
    expect(bornsGivingSpDate('2027-12-20')).toEqual([]);   // 66 and 10 months reaches 5 December, 66 and 11 months starts on 6 January
  });
});

describe('everyone else reads as before', () => {
  it('a State Pension date on the birthday: its day and month', () => {
    const s = { currentAge: 52, currentAgeAsOf: '2026-09-10', spStartDate: '10 September 2041' };
    expect(birthdayOf(s)).toEqual({ month: 8, day: 10, source: 'sp' });
    expect(bornOf(s)).toEqual({ year: 1974, month: 9, day: 10 });
  });
  it('no State Pension date: the day the age was given', () => {
    const s = { currentAge: 60, currentAgeAsOf: '2026-03-02' };
    expect(birthdayOf(s)).toEqual({ month: 2, day: 2, source: 'asOf' });
    expect(bornOf(s)).toEqual({ year: 1966, month: 3, day: 2 });
  });
  it('a State Pension date with no day the age was given: its day and month', () => {
    expect(birthdayOf({ currentAge: 65, spStartDate: '15 November 2027' })).toMatchObject({ month: 10, day: 15 });
  });
  it('no age: no date of birth', () => { expect(bornOf({ spStartDate: '15 November 2027' })).toBeNull(); });
});
