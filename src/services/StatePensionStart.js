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
 *               the plan's one date of birth, PlanTiming.bornOf: its whole years); lawMonths its months; lawWords in words;
 *               null with no age recorded
 *     from      'date'   the person's own date (saved with a weekly amount: the date the runs count from)
 *               'typed'  an age the person gave (the plan year `statePensionYear`, not the planner's old default 12)
 *               'law'    nothing of their own for the age: the law's for their age
 *               'usual'  no age recorded: 67, as before (the law cannot be read without an age)
 *     day       'YYYY-MM-DD': the saved date; else the day the plan's own count of the person's age reaches it (the plan's
 *               one birthday, PlanTiming.birthdayOf: with no date saved, the day the age was recorded), the law's months on
 *               from that birthday where the law's age has months; null with no age recorded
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
import { bornOf } from './PlanTiming.js';
import { addYears } from '../answers/shared/rules.js';
import { parseStatePensionDate, spSimConfigFromSettings, spTaxYearFirstRatio, spShareOfYear } from '../utils/StatePensionUtils.js';
// (7.36.0, one clock) the one count of a first year's share, for every reader that imports the State Pension's hub
export { spShareOfYear, spTaxYearFirstRatio } from '../utils/StatePensionUtils.js';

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
 * (F1d) The State Pension age as the law stands for a person known by age alone, `age` on `asOf`, in years and months
 * (household.js statePensionAge, the birthday taken as `asOf`); null without an age. A plan's own reads its date of birth
 * (PlanTiming.bornOf: spStartOf).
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

/**
 * (7.36.0, one clock) The State Pension age as the law stands for a person known by age alone on `today` (the birthday taken
 * as today, lawSpAgeOf): { years, months, words, at, firstWholeAge } — `at` the age in years with its months as a fraction
 * (for "is it paid by then?"), `firstWholeAge` the first whole age it is being paid at (66 and 9 months: 67). Every quick
 * answer reads this, never a whole-year rounding of its own. null without an age or a day.
 */
export function spLawOf(age, today) {
  const law = lawSpAgeOf(age, today);
  if (!law) return null;
  return { years: law.years, months: law.months, words: spAgeWords(law.years, law.months), at: law.years + law.months / 12, firstWholeAge: law.years + (law.months > 0 ? 1 : 0) };
}

/**
 * (7.36.0, one clock) A State Pension on the quick answers' grid of whole years counted from a birthday (a person known by
 * age, the birthday taken as `today`): its start age { years, months } read as the year of the run it starts in and that
 * year's share, counted the one way (spShareOfYear: its weeks from its day to the year's last day over 52).
 *   → { startAge (the age it starts at, whole years), months, words, startYear (from the run's start, never before it), share,
 *       inPayment (paid already when the run starts: every year whole) }
 * `ageToday` the person's age today, `ageAtStart` their age at the run's year 0.
 */
export function spOnAgeGrid(start, { ageToday, ageAtStart, today }) {
  const years = Math.round(+(start && start.years) || 0), months = Math.max(0, Math.round(+(start && start.months) || 0));
  const words = spAgeWords(years, months);
  if (years * 12 + months <= ageAtStart * 12) return { startAge: years, months, words, startYear: 0, share: 1, inPayment: true };
  let share = 1;
  if (months > 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) {
    // the birthday that year of age begins on (the birthday taken as today), the day its months reach, the day before the next
    const from = addYears(today, years - ageToday);
    const [y, m, d] = addMonthsIso(from, months).split('-').map(Number);
    const [Y, M, D] = from.split('-').map(Number);
    share = spShareOfYear(new Date(y, m - 1, d), new Date(Y + 1, M - 1, D - 1));
  }
  return { startAge: years, months, words, startYear: Math.max(0, years - ageAtStart), share, inPayment: false };
}

/**
 * (7.36.0, one clock) The State Pension date a plan kept from an answer holds, for an age { years, months } on the answers' age
 * grid (the birthday taken as `today`, the person `ageToday` on it): the birthday of the first whole age it is paid at, and
 * that age. A saved plan reckons every age from its State Pension date (PlanTiming.birthdayOf), so the date it keeps must be
 * a birthday: the day the law's months reach would move every age in the plan. An age with months is so kept from the next
 * birthday, up to 11 months after the answer counted it (a stored birthday would let the plan hold the day itself).
 * @returns {{ fromAge: number, fromDate: string }}
 */
export function spKeptDayOf(start, { ageToday, today }) {
  const years = Math.round(+(start && start.years) || 0), months = Math.max(0, Math.round(+(start && start.months) || 0));
  const fromAge = years + (months > 0 ? 1 : 0);
  return { fromAge, fromDate: addYears(today, fromAge - ageToday) };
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
 * (7.36.0) The age on a day by the plan's count of the person's age (its one birthday, PlanTiming.bornOf, as spStartOf counts
 * it), in years and months: { years, months, words } ("65 and 8 months", "67"); null with no
 * age recorded or no day. The age a saved State Pension date is said with, on every page: the age on that day, never the age
 * reached in its tax year. Words only: no run reads it.
 */
export function spAgeOnDayOf(settings, day, now = new Date()) {
  const s = settings || {};
  const a = Math.floor(+s.currentAge || 0);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  const asOf = a > 0 ? asOfOf(s, now) : null;
  if (!m || !asOf) return null;
  // (one birthday) the plan's own date of birth (PlanTiming.bornOf), the one every age in the plan is counted from
  const born = bornOf(s, now);
  const total = (+m[1] - born.year) * 12 + (+m[2] - born.month) - (+m[3] < born.day ? 1 : 0);
  if (!(total > 0)) return null;
  const years = Math.floor(total / 12), months = total - years * 12;
  return { years, months, words: spAgeWords(years, months) };
}

/**
 * (7.36.0, one clock) The age a plan's State Pension is said to start at, beside a line whose figure the plan's years count
 * (the strategy card's "Guaranteed", the one answer's "until your State Pension starts at …"): with a date saved and not yet
 * reached, the age on that day (spAgeOnDayOf, as Settings, the life line, the quick saving answer and the Review say it);
 * with none saved, the law's age with its months (spStartOf) where it has months. null when it is being paid on `now` or no
 * other words are due. Words only, made where they are said: never stored on a run's plan or in a plan document.
 */
export function spAgeSaidOf(settings, now = new Date()) {
  const s = settings || {};
  const at = now instanceof Date ? now : new Date(now);
  const saved = savedDayOf(s);
  if (saved) {
    if (Number.isFinite(at.getTime()) && saved <= isoOf(at)) return null;
    const a = spAgeOnDayOf(s, saved, at);
    return a ? a.words : null;
  }
  const st = spStartOf(s, at);
  return st && st.months > 0 && st.ageWords ? st.ageWords : null;
}

export function spStartOf(settings, now = new Date()) {
  const s = settings || {};
  const ageRec = Math.floor(+s.currentAge || 0);
  const asOf = ageRec > 0 ? asOfOf(s, now) : null;
  // (one birthday) the plan's own date of birth (PlanTiming.bornOf): the law's age and every day of an age are counted from it
  const born = ageRec > 0 && asOf ? bornOf(s, now) : null;
  const lawYM = born ? statePensionAge(born) : null;
  const law = lawYM ? { years: lawYM.years, months: lawYM.months || 0 } : null;
  const lawFacts = law ? { lawAge: law.years, lawMonths: law.months, lawWords: spAgeWords(law.years, law.months) } : { lawAge: null, lawMonths: 0, lawWords: '' };
  const start = +s.shapeAgeNow > 0 ? Math.round(+s.shapeAgeNow) : null;
  const saved = savedDayOf(s);
  const bornIso = born ? String(born.year).padStart(4, '0') + '-' + pad(born.month) + '-' + pad(born.day) : null;
  const dayOfAge = (age) => (bornIso && age != null ? addYears(bornIso, age) : null);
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
  // `firstRatio`: the share paid in the tax year it starts (7.36.0, one clock: its weeks to 5 April, the config's own share —
  // the whole year when it began before the plan's first tax year), whether or not it is being paid today: the year it began
  // in is paid from its day, as the plan's own test counts it, never a whole year because the day is now behind us
  if (cfg) return { startYear: cfg.spStartYear, annual: cfg.spWeeklyAmount * 52, paidNow, firstRatio: cfg.spFirstYearRatio ?? 1 };
  // the same fallback as the simulation config (no date to count from): the plan year the age gives it
  const yearly = spYearlyOf(settings).yearly;   // (F1d) the one amount
  if (yearly > 0) return { startYear: spStartOf({ ...settings, spStartDate: null }, now).year, annual: yearly, ...(paidNow ? { paidNow: true, firstRatio: 1 } : {}) };
  return { startYear: Infinity, annual: 0 };
}

/** (7.36.0, one clock) The tax year a plan's saved State Pension date falls in (6 April starts it); null with no date. */
export function spTaxYearOf(settings) {
  const d = settings && settings.spStartDate ? parseStatePensionDate(String(settings.spStartDate)) : null;
  return d && Number.isFinite(d.getTime()) ? (d.getMonth() > 3 || (d.getMonth() === 3 && d.getDate() >= 6) ? d.getFullYear() : d.getFullYear() - 1) : null;
}

/** True when the plan's State Pension (by date) was already being paid before tax year `taxYear`: a run from then counts a whole year of it. */
export function spPaidBefore(settings, taxYear) {
  const ty = spTaxYearOf(settings);
  return ty != null && ty < taxYear;
}

/**
 * (7.36.0, one clock) The month ('YYYY-MM') the plan's State Pension is first paid in, as the plan's test counts its day
 * (withSpDay: a saved date, else the day the plan's count of the person's age reaches its age); null when there is none to
 * count from. A month view (the Decision tool's month, its plan overlay) says the State Pension from this month on, as
 * statePensionInfoFor's `startYm` does.
 */
export function spStartMonthOf(settings, now = new Date()) {
  const sd = settings ? withSpDay(settings, now) : null;
  const d = sd && sd.spStartDate && +sd.spWeeklyAmount > 0 ? parseStatePensionDate(String(sd.spStartDate)) : null;
  return d && Number.isFinite(d.getTime()) ? d.getFullYear() + '-' + pad(d.getMonth() + 1) : null;
}

/**
 * (7.36.0, one clock) The share of the State Pension's first tax year a run that starts in tax year `fromTaxYear` counts: the
 * whole year when it began in an earlier tax year (the year it began in is behind the run), else its weeks to 5 April
 * (spTaxYearFirstRatio). null with no date. Every run and every reading of "the first year" asks this.
 */
export function spFirstShareFrom(settings, fromTaxYear) {
  const r = spTaxYearFirstRatio(settings);
  if (r == null) return null;
  return spPaidBefore(settings, fromTaxYear) ? 1 : r;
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

/**
 * (F1d) A State Pension in a plan year: nothing before it starts, its first-year share in the year it starts, the whole after.
 * (7.36.0, one clock) The same for every plan year, a year already lived included (HouseholdDraw's own rule for those is gone);
 * one being paid today with no year to start from is paid whole.
 */
export function spInPlanYear(sp, y) {
  if (!sp || !(sp.annual > 0)) return 0;
  if (sp.paidNow && !Number.isFinite(sp.startYear)) return sp.annual;
  // a year before the plan's first, of one being paid today that began before the plan (its year 0 whole): paid; one that
  // begins in a plan year: nothing before it
  if (y < sp.startYear) return sp.paidNow && sp.startYear <= 0 && (sp.firstRatio ?? 1) >= 1 ? sp.annual : 0;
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
