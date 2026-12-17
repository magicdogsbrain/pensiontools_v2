/**
 * The State Pension's start for a plan (F1c): ONE reader of its age and its first day, from the plan's settings, for every
 * page and every test of the plan — the runs (SimulationConfig, PlanNeed, PlanFromToday, HouseholdService), the words
 * (answers/plan/income.js savedIncome, reading/statePension.js) and the Decision tool (reading/setUpStatePension.js).
 *
 *   spStartOf(settings, now) → {
 *     age       the age the plan counts it from, whole years: the plan year's age (the age reached in the tax year) its day
 *               falls in (null when nothing says)
 *     months    (F1d) the months past `years` the law's age has (66 and 9 months: years 66, months 9); 0 otherwise
 *     years     the whole years of the age it is counted from (the law's years for the law's; else `age`)
 *     ageWords  the age in words: "66 and 9 months" where there are months, else "67"
 *     lawAge    the State Pension age for the person's age as the law stands (answers/shared/household.js statePensionAge on
 *               the birth date the plan's count of age implies: its whole years); lawMonths its months; lawWords in words;
 *               null with no age recorded
 *     from      'date'   the person's own date (saved with a weekly amount: the date the runs count from)
 *               'typed'  an age the person gave (the plan year `statePensionYear`, not the planner's old default 12)
 *               'law'    nothing of their own for the age: the law's for their age
 *               'usual'  no age recorded: 67, as before (the law cannot be read without an age)
 *     day       'YYYY-MM-DD': the saved date; else the day the plan's own count of the person's age reaches it (the
 *               birthday falls on the day the age was recorded, PlanTiming.ageOnDate's rule), the law's months on from
 *               that birthday where the law's age has months; null with no age recorded
 *     dayFrom   'saved' | 'age' | null
 *     year      the plan year it starts in: the one its day falls in (IncomeSchedule.defaultSpYear: age − the plan's start
 *               age), or the typed plan year; null for a saved date (the date's tax year decides it)
 *     lower     true when a typed age is lower than the law's for the person's age, months counted (said, never changed)
 *   }
 *   withSpDay(settings, now)   the settings the runs read: a State Pension with no date saved counted from its day, through
 *                              the route a saved date takes (spStartDate with a weekly amount: StatePensionUtils
 *                              spSimConfigFromSettings, spTaxYearFirstRatio, PlanTiming.year0SpMonthsOf), so its first tax year
 *                              counts from that day and not from 6 April, in the pounds the runs count with no date (the
 *                              yearly `statePension`). The settings themselves when a date is saved, when there is no State
 *                              Pension, no age recorded or no first tax year, or when the day is before the plan's first tax
 *                              year (paid already: every year whole, as before). Never saved: read only.
 *
 *   spPlanYearsOf(settings, now)  (F1d) the State Pension a plan year counts, as the plan's test counts it (withSpDay, then the
 *                              route a saved date takes): { startYear, annual, firstRatio, paidNow } — the plan year it starts
 *                              in, the yearly amount, the share of its first tax year it is paid for, and whether it is
 *                              already being paid on `now`. For every page that counts a plan year's State Pension outside
 *                              the run (Household, the floor of income that comes anyway, the strategies' own ages).
 *   spInPlanYear(sp, y)        that reading in plan year `y`: nothing before it starts, its first year's share, the whole after
 *   spYearlyOf(settings)       (F1d) the ONE yearly amount the runs and the words count: { yearly, weekly, from, differs }.
 *                              With a date saved: the weekly figure × 52 (the date's route has always counted it). With none:
 *                              the yearly figure saved (`statePension`, what the runs have always counted with no date);
 *                              where that is missing and a weekly figure is held, the weekly × 52 (before, the runs counted
 *                              no State Pension at all while the words said the weekly × 52). `differs`: a weekly figure held
 *                              that does not make the yearly one counted, said on the page.
 *
 * Pure: the day arrives as `now` (only for an age recorded with no date, which is taken as today's, as ageOnDate takes it).
 */
import { bornFromAge, statePensionAge } from '../answers/shared/household.js';
import { addYears } from '../answers/shared/rules.js';
import { parseStatePensionDate, spSimConfigFromSettings, spTaxYearFirstRatio } from '../utils/StatePensionUtils.js';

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

/**
 * (F1d) The State Pension age as the law stands for a person `age` on `asOf`, in years and months (household.js
 * statePensionAge on the birth date the plan's count of age implies: the birthday falls on `asOf`); null without an age.
 */
export function lawSpAgeOf(age, asOf) {
  const a = Math.floor(+age || 0);
  if (!(a > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(asOf || ''))) return null;
  const law = statePensionAge(bornFromAge(a, asOf));
  return { years: law.years, months: law.months || 0 };
}

/** 'YYYY-MM-DD' moved on `n` whole months (the day kept, or the month's last where it has fewer days). */
export function addMonthsIso(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const t = y * 12 + (m - 1) + Math.round(+n || 0);
  const Y = Math.floor(t / 12), M = t - Y * 12 + 1;
  const last = new Date(Date.UTC(Y, M, 0)).getUTCDate();
  return String(Y).padStart(4, '0') + '-' + pad(M) + '-' + pad(Math.min(d, last));
}

/** "66 and 9 months", "67 and 1 month", "68". */
export function spAgeWords(years, months = 0) {
  if (!(+years > 0)) return '';
  const m = Math.round(+months || 0);
  return m > 0 ? years + ' and ' + m + (m === 1 ? ' month' : ' months') : String(years);
}

/** The tax year a 'YYYY-MM-DD' falls in (6 April starts it). */
const taxYearOfIso = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return m > 4 || (m === 4 && d >= 6) ? y : y - 1; };

/**
 * (F1d) The day a person reaches the law's State Pension age by the plan's count of their age: the birthday the plan takes
 * (`asOf`) at the law's years, moved on by its months. null without an age.
 */
export function lawSpDayOf(age, asOf) {
  const law = lawSpAgeOf(age, asOf);
  if (!law) return null;
  const at = addYears(asOf, law.years - Math.floor(+age));
  return law.months > 0 ? addMonthsIso(at, law.months) : at;
}

/**
 * (7.36.0) The age on a day by the plan's count of the person's age (the birthday falls on the day the age was recorded, as
 * spStartOf and lawSpDayOf count it), in years and months: { years, months, words } ("65 and 8 months", "67"); null with no
 * age recorded or no day. The age a saved State Pension date is said with, on every page: the age on that day, never the age
 * reached in its tax year. Words only: no run reads it.
 */
export function spAgeOnDayOf(settings, day, now = new Date()) {
  const s = settings || {};
  const a = Math.floor(+s.currentAge || 0);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  const asOf = a > 0 ? asOfOf(s, now) : null;
  if (!m || !asOf) return null;
  const born = bornFromAge(a, asOf);
  const total = (+m[1] - born.year) * 12 + (+m[2] - born.month) - (+m[3] < born.day ? 1 : 0);
  if (!(total > 0)) return null;
  const years = Math.floor(total / 12), months = total - years * 12;
  return { years, months, words: spAgeWords(years, months) };
}

export function spStartOf(settings, now = new Date()) {
  const s = settings || {};
  const ageRec = Math.floor(+s.currentAge || 0);
  const asOf = ageRec > 0 ? asOfOf(s, now) : null;
  const law = ageRec > 0 && asOf ? lawSpAgeOf(ageRec, asOf) : null;
  const lawFacts = law ? { lawAge: law.years, lawMonths: law.months, lawWords: spAgeWords(law.years, law.months) } : { lawAge: null, lawMonths: 0, lawWords: '' };
  const start = +s.shapeAgeNow > 0 ? Math.round(+s.shapeAgeNow) : null;
  const saved = savedDayOf(s);
  const dayOfAge = (age) => (ageRec > 0 && asOf && age != null ? addYears(asOf, age - ageRec) : null);
  const whole = (age) => ({ age, years: age, months: 0, ageWords: age != null ? spAgeWords(age) : '' });
  if (saved) return { ...whole(null), ...lawFacts, from: 'date', day: saved, dayFrom: 'saved', year: null, lower: false };
  const typed = typedYearOf(s);
  if (typed != null) {
    const age = start != null ? start + typed : null;
    const lower = age != null && law != null && age * 12 < law.years * 12 + law.months;
    return { ...whole(age), ...lawFacts, from: 'typed', day: dayOfAge(age), dayFrom: dayOfAge(age) ? 'age' : null, year: typed, lower };
  }
  if (law != null) {
    // (F1d) the law's own day: its months on from the birthday at its years; the plan year it starts in is the one that day
    // falls in (the age reached in that tax year: one more than its years where the months carry it past 5 April)
    const at = dayOfAge(law.years);
    const day = law.months > 0 ? addMonthsIso(at, law.months) : at;
    const age = law.years + (taxYearOfIso(day) - taxYearOfIso(at));
    return { age, years: law.years, months: law.months, ageWords: spAgeWords(law.years, law.months), ...lawFacts, from: 'law', day, dayFrom: 'age', year: start != null ? Math.max(0, age - start) : null, lower: false };
  }
  // no age recorded: the planner's old rule (IncomeSchedule.defaultSpYear), exactly as it was
  const year = start != null ? Math.max(0, USUAL_SP_AGE - start) : (s.statePensionYear ?? 999);
  return { ...whole(start != null ? USUAL_SP_AGE : null), ...lawFacts, from: 'usual', day: null, dayFrom: null, year, lower: false };
}

export function withSpDay(settings, now = new Date()) {
  const s = settings || {};
  if (!(+s.firstTaxYear > 0) || savedDayOf(s)) return settings;
  // the yearly figure the runs count with no date saved (SimulationConfig's own fallback, `statePension`), the same pounds:
  // x / 52 × 52 is x for every figure held to the penny
  // (F1d) the one amount (spYearlyOf): with only a weekly figure held, its year, never nothing
  const yearly = spYearlyOf(s).yearly;
  if (!(yearly > 0)) return settings;
  const st = spStartOf(s, now);
  if (st.dayFrom !== 'age' || !st.day) return settings;
  // paid before the plan's first tax year: every year of the plan counts it whole, as before
  if (st.day < (+s.firstTaxYear) + '-04-06') return settings;
  return { ...s, spStartDate: st.day, spWeeklyAmount: yearly / 52 };
}

/**
 * (F1d) The State Pension a plan year counts, as the plan's test counts it: { startYear, annual, firstRatio, paidNow }
 * (HouseholdService.spFor's reading, lifted here so every page that counts a plan year's State Pension reads one answer).
 */
export function spPlanYearsOf(settings0, now = new Date()) {
  // the plan's own State Pension as its test counts it: with no date saved, from its day (withSpDay)
  const settings = settings0 ? withSpDay(settings0, now) : settings0;
  if (!settings) return { startYear: Infinity, annual: 0 };
  const cfg = spSimConfigFromSettings(settings, now);
  // (F1d) already being paid on `now`: by its day — the saved date, else the day the plan's count of the person's age reaches
  // its age (spStartOf), so one with no date saved that began before the plan's first tax year is paid now too
  const st = settings.spStartDate ? null : spStartOf(settings, now);
  const dayText = settings.spStartDate || (st && st.dayFrom === 'age' ? st.day : null);
  const d = dayText ? parseStatePensionDate(String(dayText)) : null;
  const paidNow = !!d && d.getTime() <= now.getTime();
  // `firstRatio`: the share paid in the tax year it starts, in whole months, as each plan's own pages count it
  if (cfg) { const r = paidNow ? 1 : spTaxYearFirstRatio(settings); return { startYear: cfg.spStartYear, annual: cfg.spWeeklyAmount * 52, paidNow, firstRatio: r == null ? 1 : r }; }
  // the same fallback as the simulation config (no date to count from): the plan year the age gives it
  const yearly = spYearlyOf(settings).yearly;   // (F1d) the one amount
  if (yearly > 0) return { startYear: spStartOf({ ...settings, spStartDate: null }, now).year, annual: yearly, ...(paidNow ? { paidNow: true, firstRatio: 1 } : {}) };
  return { startYear: Infinity, annual: 0 };
}

/**
 * (F1d) The one yearly State Pension amount every run and every page counts (see the header): { yearly, weekly, from, differs }.
 * from: 'weekly' | 'yearly' | 'none'. With no date the yearly figure saved wins where there is one — the runs have always
 * counted it, and every save writes it from the weekly box; a weekly figure that does not make it is said beside it (`differs`).
 */
export function spYearlyOf(settings) {
  const s = settings || {};
  const wk = +s.spWeeklyAmount > 0 ? +s.spWeeklyAmount : 0;
  const yr = +s.statePension > 0 ? +s.statePension : 0;
  if (wk > 0 && savedDayOf(s)) return { yearly: wk * 52, weekly: wk, from: 'weekly', differs: false };
  if (yr > 0) return { yearly: yr, weekly: wk > 0 ? wk : null, from: 'yearly', differs: wk > 0 && Math.abs(wk * 52 - yr) > 0.01 };
  if (wk > 0) return { yearly: wk * 52, weekly: wk, from: 'weekly', differs: false };
  return { yearly: 0, weekly: null, from: 'none', differs: false };
}

/** (F1d) A State Pension in a plan year: nothing before it starts, its first-year share in the year it starts, the whole after. */
export function spInPlanYear(sp, y) {
  if (!sp || !(sp.annual > 0)) return 0;
  if (sp.paidNow) return sp.annual;
  if (y < sp.startYear) return 0;
  return y === sp.startYear ? sp.annual * (sp.firstRatio ?? 1) : sp.annual;
}

/**
 * (F1d) The age "Gilts to State Pension, then shares" buys its gilts to when none was chosen: the State Pension's age as the run
 * counts it (startAge + its plan year), or, with none to come (already paid, or none), ten years on — never past the plan's
 * last year, never before its second (compareRunner's own rule; the planner's box and the Decision tool read this one).
 */
export function bridgeAgeDefaultOf({ startAge, spStartYear, durationYears }) {
  const a = Math.round(+startAge || 0), n = Math.max(2, Math.round(+durationYears || 35));
  const sp = Number.isFinite(+spStartYear) && spStartYear != null && +spStartYear > 0 ? a + Math.round(+spStartYear) : a + Math.min(10, n - 1);
  return Math.max(a + 1, Math.min(sp, a + n - 1));
}
