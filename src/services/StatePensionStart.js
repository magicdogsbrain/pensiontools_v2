/**
 * The State Pension's start for a plan (F1c): ONE reader of its age and its first day, from the plan's settings, for every
 * page and every test of the plan — the runs (SimulationConfig, PlanNeed, PlanFromToday, HouseholdService), the words
 * (answers/plan/income.js savedIncome, reading/statePension.js) and the Decision tool (reading/setUpStatePension.js).
 *
 *   spStartOf(settings, now) → {
 *     age       the age the plan counts it from, whole years (null when nothing says)
 *     lawAge    the State Pension age for the person's age as the law stands (answers/shared/household.js
 *               wholeStatePensionAge: known by age alone, the later age where their year of birth straddles a step); null
 *               with no age recorded
 *     from      'date'   the person's own date (saved with a weekly amount: the date the runs count from)
 *               'typed'  an age the person gave (the plan year `statePensionYear`, not the planner's old default 12)
 *               'law'    nothing of their own for the age: the law's for their age
 *               'usual'  no age recorded: 67, as before (the law cannot be read without an age)
 *     day       'YYYY-MM-DD': the saved date; else the day the plan's own count of the person's age reaches `age` (the
 *               birthday falls on the day the age was recorded, PlanTiming.ageOnDate's rule); null with no age recorded
 *     dayFrom   'saved' | 'age' | null
 *     year      the plan year it starts in by the age (IncomeSchedule.defaultSpYear: age − the plan's start age), or the
 *               typed plan year; null for a saved date (the date's tax year decides it)
 *     lower     true when a typed age is lower than the law's for the person's age (said, never changed)
 *   }
 *   withSpDay(settings, now)   the settings the runs read: a State Pension with no date saved counted from its day, through
 *                              the route a saved date takes (spStartDate with a weekly amount: StatePensionUtils
 *                              spSimConfigFromSettings, spTaxYearFirstRatio, PlanTiming.year0SpMonthsOf), so its first tax year
 *                              counts from that day and not from 6 April, in the pounds the runs count with no date (the
 *                              yearly `statePension`). The settings themselves when a date is saved, when there is no State
 *                              Pension, no age recorded or no first tax year, or when the day is before the plan's first tax
 *                              year (paid already: every year whole, as before). Never saved: read only.
 *
 * Pure: the day arrives as `now` (only for an age recorded with no date, which is taken as today's, as ageOnDate takes it).
 */
import { bornFromAge, wholeStatePensionAge } from '../answers/shared/household.js';
import { addYears } from '../answers/shared/rules.js';
import { parseStatePensionDate } from '../utils/StatePensionUtils.js';

/** The age the planner counted the State Pension from before a recorded age could tell the law's (and still does without one). */
export const USUAL_SP_AGE = 67;
/** The plan year the planner wrote for "the usual age" (stressDefaults): never an age anyone typed. */
const DEFAULT_SP_YEAR = 12;

const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const finite = (v) => v != null && v !== '' && Number.isFinite(+v);

/** The day the age was recorded ('YYYY-MM-DD'): its own, else today's (ageOnDate's rule). */
function asOfOf(s, now) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(s.currentAgeAsOf || ''));
  if (m) return m[1];
  return now instanceof Date && Number.isFinite(now.getTime()) ? isoOf(now) : null;   // the clock arrives as `now`, never read here
}

/** The saved date the runs count from: a date that reads, with a weekly amount (spSimConfigFromSettings's own test). */
function savedDayOf(s) {
  if (!s.spStartDate || !(+s.spWeeklyAmount > 0)) return null;
  const d = parseStatePensionDate(String(s.spStartDate));
  return d && Number.isFinite(d.getTime()) ? isoOf(d) : null;
}

/** The plan year a person typed (statePensionYear), or null when it is the planner's default or absent. */
function typedYearOf(s) {
  if (s.statePensionYear == null || s.statePensionYear === DEFAULT_SP_YEAR || !finite(s.statePensionYear)) return null;
  return +s.statePensionYear;
}

/** The State Pension age as the law stands for a person `age` on `asOf` (whole years; null without an age). */
export function lawSpAgeOf(age, asOf) {
  const a = Math.floor(+age || 0);
  if (!(a > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(asOf || ''))) return null;
  return wholeStatePensionAge(bornFromAge(a, asOf));
}

export function spStartOf(settings, now = new Date()) {
  const s = settings || {};
  const ageRec = Math.floor(+s.currentAge || 0);
  const asOf = ageRec > 0 ? asOfOf(s, now) : null;
  const lawAge = ageRec > 0 && asOf ? lawSpAgeOf(ageRec, asOf) : null;
  const start = +s.shapeAgeNow > 0 ? Math.round(+s.shapeAgeNow) : null;
  const saved = savedDayOf(s);
  const dayOfAge = (age) => (ageRec > 0 && asOf && age != null ? addYears(asOf, age - ageRec) : null);
  if (saved) return { age: null, lawAge, from: 'date', day: saved, dayFrom: 'saved', year: null, lower: false };
  const typed = typedYearOf(s);
  if (typed != null) {
    const age = start != null ? start + typed : null;
    return { age, lawAge, from: 'typed', day: dayOfAge(age), dayFrom: dayOfAge(age) ? 'age' : null, year: typed, lower: age != null && lawAge != null && age < lawAge };
  }
  if (lawAge != null) {
    return { age: lawAge, lawAge, from: 'law', day: dayOfAge(lawAge), dayFrom: 'age', year: start != null ? Math.max(0, lawAge - start) : null, lower: false };
  }
  // no age recorded: the planner's old rule (IncomeSchedule.defaultSpYear), exactly as it was
  const year = start != null ? Math.max(0, USUAL_SP_AGE - start) : (s.statePensionYear ?? 999);
  return { age: start != null ? USUAL_SP_AGE : null, lawAge: null, from: 'usual', day: null, dayFrom: null, year, lower: false };
}

export function withSpDay(settings, now = new Date()) {
  const s = settings || {};
  if (!(+s.firstTaxYear > 0) || savedDayOf(s)) return settings;
  // the yearly figure the runs count with no date saved (SimulationConfig's own fallback, `statePension`), the same pounds:
  // x / 52 × 52 is x for every figure held to the penny
  const yearly = +s.statePension > 0 ? +s.statePension : 0;
  if (!(yearly > 0)) return settings;
  const st = spStartOf(s, now);
  if (st.dayFrom !== 'age' || !st.day) return settings;
  // paid before the plan's first tax year: every year of the plan counts it whole, as before
  if (st.day < (+s.firstTaxYear) + '-04-06') return settings;
  return { ...s, spStartDate: st.day, spWeeklyAmount: yearly / 52 };
}
