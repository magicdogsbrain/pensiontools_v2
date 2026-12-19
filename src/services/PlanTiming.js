/**
 * Plan timing — WHEN the plan starts, in one place.
 *
 * Until v6.4.0 the Stress tester had no retirement date: the first tax year was never saved and
 * fell back to "the calendar year after today", so every plan silently re-anchored each 1 January,
 * and the Decision tool used five different year-0 conventions (a hard-coded 2026, the first tax
 * year set up, "today", the income shape's age, the Stress fallback). This module derives ONE saved
 * anchor — `firstTaxYear`, meaning the tax year starting 6 April of that year — from the user's age
 * today and retirement status, and every engine and the Decision tool read it.
 *
 * Year 0 is the tax year the plan's income starts — for someone who has stopped work, the tax year they stopped in
 * (6.51.0, research/plan-start.md §1–3), or the tax year they pick the plan up from: never later (7.4.0). `stoppedWork`, the
 * month work stopped or stops, past or future, is the person's own fact and is kept apart from year 0. Until 7.4.0 a retiree
 * with no saved year and no stop month derived NEXT April, and the months until it belonged to no plan year; nobody retired
 * has months before their plan, so with nothing saved the plan starts in the stop's tax year, or this one. A plan saved
 * the old way, with a later year, keeps it as saved: a draft is read from the earlier year until its next Save
 * (PlanMove.laterDraftOf), and a locked plan is offered the move of its start (PlanMove.startLaterOf).
 *
 * Age convention (matches the ladder and the State Pension maths already in the app): a plan year's
 * "age" is the age REACHED during that tax year, i.e. the age on 5 April at its end. Someone born
 * 3 March 1975 is "53" in 2027/28 and their State Pension (3 March 2042) lands in 2041/42 =
 * plan year 14 = startAge + 14.
 *
 * Pure: `now` is injectable everywhere so results are date-stable in tests.
 */
import { parseStatePensionDate } from '../utils/StatePensionUtils.js';
import { taxKeyYear } from '../utils/DateUtils.js';
import { spanText } from '../reading/format.js';
import { projectAccumulation, contributionBreakdown } from './AccumulationEngine.js';
import { chargesPctOf } from './Charges.js';
import { isaGrowthOf, cashProjectionRate } from './IsaGrowth.js';
import { isaFundsDecide } from './IsaFunds.js';
import { potScaleOf, sippTodayOf } from './PotsAtRetirement.js';
import { INFLATION_DEFAULTS } from '../constants.js';
import { DECISION_ASSUMED_CPI } from './InflationModel.js';
import { planToAgeOf } from './AgeConvention.js';
import { lastDayBeforeChange, accessAgeFromAgeBeforeChange, pensionOpensSentence } from './PensionAge.js';
import { bornsGivingSpDate } from '../answers/shared/household.js';
export { pensionOpensPieces, pensionOpensSentence } from './PensionAge.js';

const MS_PER_DAY = 24 * 3600 * 1000;

/** Calendar year Y of the tax year (6 April Y – 5 April Y+1) containing `d`. */
export function taxYearStartOf(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return (dt.getMonth() > 3 || (dt.getMonth() === 3 && dt.getDate() >= 6)) ? dt.getFullYear() : dt.getFullYear() - 1;
}
/**
 * When a plan first takes from the pension, in words (7.39.0): its month ("August 2032", `opensOn`); a reading stored before
 * 7.39.0 holds only the tax year, said as one ("2031/32").
 */
export function opensWhenWords(o) {
  if (o && o.opensOn && Number.isFinite(+o.opensOn.year) && Number.isFinite(+o.opensOn.month)) return MONTH_NAMES[+o.opensOn.month] + ' ' + o.opensOn.year;
  return o && Number.isFinite(+o.opensTaxYear) ? taxYearLabel(+o.opensTaxYear) : '';
}
/** '2027/28' */
export function taxYearLabel(Y) { return Y + '/' + String(Y + 1).slice(2); }
/** '27/28' — the Decision tool's key format. */
export function taxYearKey(Y) { return String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0'); }
/**
 * '27/28' → 2027 (also accepts '2027/28'). (F1d) A two-digit key is read by `near`, the year of a date it belongs with
 * (today's when none): DateUtils.taxKeyYear, every year from 1990/91 to 2120/21 read right, never 20xx guessed.
 */
export function yearOfTaxKey(key, near) {
  return taxKeyYear(key, near);
}

/**
 * The steps' prices year: the ONE tax year whose prices a plan's income steps are in — and with them every figure of its
 * settings the engines read as the money of the run's first year (other income, a final-salary pension, lump sums).
 *  - Locked: the tax year of the lock, or the plan's first tax year when the plan starts later than the lock (a plan locked
 *    before it starts reads as it always did). The lock writes it (`stepsPricesYear` in the Decision settings: the lock's tax
 *    year when it is later than the plan's first, stepsPricesYearToWrite); with none stored it is read from the lock's own
 *    date (`lockedAt`) by the same rule (a lock in the first tax year, or one made before it was written); a lock with
 *    neither, from the plan's first tax year.
 *  - Unlocked: the current tax year (`now`'s), or the plan's first tax year when that is later.
 * A figure in the steps' prices is said in a later tax year's money by the rise in prices from this year to that one
 * (priceRiseBetween). The plan's ages, which step is in force and the spending profile's fall by plan year count from the
 * plan's first tax year, never from this year.
 * @param {object} decisionSettings  { locked, lockedAt, stepsPricesYear } (the plan's Decision settings)
 * @param {number} firstTaxYear  the plan's first tax year (decisionAnchorYear)
 * @returns {number|null}  null when the first tax year is not known
 */
export function stepsPricesYearOf(decisionSettings, firstTaxYear, now = new Date()) {
  const fty = Math.round(+firstTaxYear);
  if (!(fty > 0)) return null;
  const d = decisionSettings || {};
  let at = null;
  if (d.locked) {
    const stored = d.stepsPricesYear != null && Number.isFinite(+d.stepsPricesYear) && +d.stepsPricesYear > 0 ? Math.round(+d.stepsPricesYear) : null;
    at = stored != null ? stored : lockTaxYearOf(d.lockedAt);
  } else {
    const t = now instanceof Date ? now : new Date(now);
    at = Number.isFinite(t.getTime()) ? taxYearStartOf(t) : null;
  }
  return at != null && at > fty ? at : fty;
}

/** The tax year a lock was made in (its stored date), or null when it has none that reads. */
function lockTaxYearOf(lockedAt) {
  if (!lockedAt) return null;
  const d = new Date(lockedAt);
  return Number.isFinite(d.getTime()) ? taxYearStartOf(d) : null;
}

/**
 * What a lock made on `now` writes as the steps' prices year (stepsPricesYearOf): the lock's tax year when it is later than the
 * plan's first, else null (a plan locked in its first tax year or before it starts reads its first tax year, as it always
 * did, and has nothing written). A lock writes it whenever it is not null or a year is stored to replace, so a plan unlocked
 * and locked again never keeps an earlier lock's year.
 */
export function stepsPricesYearToWrite(firstTaxYear, now = new Date()) {
  const fty = Math.round(+firstTaxYear);
  const Y = taxYearStartOf(now instanceof Date ? now : new Date(now));
  return fty > 0 && Y > fty ? Y : null;
}

/**
 * The rise in prices from tax year `fromYear`'s to tax year `toYear`'s: the ONE chain every raise of a plan's figure to a tax
 * year's money goes through. Each tax year from `fromYear` to the one before `toYear` adds the price rise entered for it in
 * the Decision tool's set-up (`taxYears['26/27'].cpi`), else the assumption (a blank or 0 reads as not entered). 1 for
 * `toYear` at or before `fromYear`: a figure is never taken down to an earlier year's money.
 * @param {object|null} taxYears  the Decision tool's tax years ({ '26/27': { cpi } })
 * @param {number} [assumed]  the rise assumed for a year with none entered (the Decision tool's 4%)
 * @returns {{ factor: number, years: { taxYear: string, cpi: number, entered: boolean }[] }}
 */
export function priceRiseBetween(fromYear, toYear, taxYears = null, assumed = DECISION_ASSUMED_CPI) {
  const out = { factor: 1, years: [] };
  const from = Math.round(+fromYear), to = Math.round(+toYear);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return out;
  const T = taxYears && typeof taxYears === 'object' ? taxYears : {};
  const a = +assumed > 0 ? +assumed : DECISION_ASSUMED_CPI;
  for (let Y = from; Y < to; Y++) {
    const key = taxYearKey(Y);
    const entered = +(T[key] && T[key].cpi) || 0;
    const cpi = entered || a;
    out.factor *= 1 + cpi;
    out.years.push({ taxYear: key, cpi, entered: !!entered });
  }
  return out;
}

/**
 * The month a plan's figures are said to be in ("at March 2030 prices"): the month of the lock when the steps' prices year is
 * a later tax year than the plan's first and the lock falls in it, else April of the steps' prices year. 'YYYY-MM', or null
 * when the year is not known. The one label every page names the steps' prices by (PlanDocument.pricesMonthKeyOf,
 * src/reading/planPrices.js planPricesOf).
 */
export function pricesMonthOf(firstTaxYear, pricesYear, lockedAt = null) {
  const fty = Math.round(+firstTaxYear), Y = Math.round(+pricesYear);
  if (!(Y > 2000)) return null;
  if (Y > fty && lockedAt && /^\d{4}-\d{2}/.test(String(lockedAt)) && lockTaxYearOf(lockedAt) === Y) return String(lockedAt).slice(0, 7);
  return Y + '-04';
}

/**
 * Signed plan year of a tax year relative to the anchor. Negative = still saving (a saver's months before their stop).
 * `x` may be a 'YY/YY' key, a 'YYYY-MM' / 'YYYY-MM-DD' string, a Date, or a calendar year number.
 */
export function planYearOf(x, firstTaxYear) {
  let Y;
  if (typeof x === 'number') Y = x;
  else if (x instanceof Date) Y = taxYearStartOf(x);
  else if (typeof x === 'string' && x.includes('/')) Y = yearOfTaxKey(x);   // (F1d) by today's year, never the plan's first (a saver's is decades on)
  else if (typeof x === 'string') { const [y, m] = x.split('-').map(Number); Y = m >= 4 ? y : y - 1; }
  else return NaN;
  return Y - (+firstTaxYear);
}

/**
 * The month work stopped, or stops (`stoppedWork`, 6.51.0): 'YYYY-MM', or null when the plan does not say (every plan
 * saved before 6.51.0) or the value is not a month. A plan that never says when work stopped behaves exactly as before.
 */
export function stoppedWorkOf(settings) {
  const v = settings && settings.stoppedWork;
  const m = /^(\d{4})-(\d{1,2})$/.exec(typeof v === 'string' ? v.trim() : '');
  return m && +m[2] >= 1 && +m[2] <= 12 ? m[1] + '-' + String(+m[2]).padStart(2, '0') : null;
}
/** The tax year of a 'YYYY-MM' month, as a record's month is counted (April is the first month of its tax year). */
export function taxYearOfMonth(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return m >= 4 ? y : y - 1;
}
/**
 * The months a plan's first tax year has (7.12.0: year 0 pays for the months it has), counted in whole months:
 *  - a plan still to start (timing mode 'future') whose stop month falls after April in its first tax year: from the stop
 *    month to March (November → 5);
 *  - a retired plan run from year 0: from the month its pots belong to — the month a locked plan's position says
 *    (`position.monthsIntoYear`: recorded at the lock, or the month it was locked: PlanFromToday.lockedPotsAsOf), else this
 *    month while year 0 is this tax year — to March (September → 7). The months of the year already gone were paid before
 *    the pots were counted;
 *  - 12 otherwise. A plan whose year 0 is behind it runs its current year the same way, from the month of its pots' day to
 *    March (stressTest.planFromSettings: one axis for the current plan year).
 */
export function year0MonthsOf(timing, position = null) {
  if (timing && timing.mode === 'retired') {
    const at = position && position.monthsIntoYear != null && !(+position.elapsedYears > 0) ? +position.monthsIntoYear : null;
    if (at == null && timing.planYearNow !== 0) return 12;
    const gone = at != null ? at : +timing.monthsIntoYear;
    return 12 - Math.max(0, Math.min(11, Math.round(gone || 0)));
  }
  const ym = timing && timing.mode === 'future' ? String(timing.startMonth || '') : '';
  if (!/^\d{4}-\d{2}$/.test(ym) || taxYearOfMonth(ym) !== +timing.firstTaxYear) return 12;
  const m = +ym.slice(5, 7);
  return m >= 4 ? 16 - m : 4 - m;
}
/**
 * (F1b) The payments the run's first tax year has: ONE reader for every run (the Stress tester, From here, the Review, the plan
 * document, the lock's pricing, and through them This period). They run from the later of the month the pots belong to
 * (`fromPots`: the months of that tax year paid before the pots were counted, as year0MonthsOf or the run's position gives
 * them) and the first month the plan pays: the month work stops when the plan says one in that tax year (a person who stops
 * in March has one payment of that tax year, March). A plan that stops in a later tax year pays nothing in this one only
 * through its own timing (year0MonthsOf); here it is left whole. Whole months, 1–12.
 * @param {object} settings  the plan's settings (`stoppedWork`)
 * @param {number} taxYear   the run's first tax year (2026 is 2026/27)
 * @param {number} fromPots  the months the year has from the pots' month (12 a whole year)
 */
export function firstYearPaymentsOf(settings, taxYear, fromPots) {
  const n = Math.max(1, Math.min(12, Math.round(+fromPots || 12)));
  const stop = stoppedWorkOf(settings);
  if (!stop || !(+taxYear > 0) || taxYearOfMonth(stop) !== +taxYear) return n;
  const m = +stop.slice(5, 7);
  return Math.min(n, m >= 4 ? 16 - m : 4 - m);
}
/**
 * (F1b) Has work stopped by `now`, as the plan's timing reads it? A plan that has stopped (timing mode 'retired', or one with
 * no age), and a plan still to start whose stop month is this month or behind it (a person at the stop who has not yet said
 * so: `retired` still false). The lock's refusal says "when you stop" only while this is false (PlanCommit.lockFitOf).
 */
export function workStoppedOf(settings, now = new Date()) {
  const t = deriveTiming(settings || {}, now);
  return t.mode !== 'future' || !(+t.monthsToStop > 0);
}

/** 'YYYY-MM' of `now`'s local month. */
export function monthKeyOf(now = new Date()) { return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0'); }
/** Has work stopped by `now`? A stop in the current month has: the person is not saving any more. */
export function hasStopped(ym, now = new Date()) { return !!ym && ym <= monthKeyOf(now); }
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 'October 2023' for '2023-10'. */
export function monthName(ym) { const [y, m] = String(ym).split('-').map(Number); return MONTH_NAMES[m - 1] + ' ' + y; }

/**
 * The date an age was recorded on. `currentAgeAsOf` is saved as 'YYYY-MM-DD', a LOCAL calendar day: it is read as
 * local midnight (as parseStatePensionDate reads the State Pension date). `new Date('YYYY-MM-DD')` would be midnight
 * UTC, which west of Greenwich is the evening BEFORE — so a birthday on the day the age was recorded counted as a new
 * birthday and the person was a year older from then on (found 1 Oct 2026 in America/New_York: every plan made from a
 * V7 answer started a tax year early). Anything else (an ISO time) is read as it always was.
 */
function dayOf(x) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof x === 'string' ? x.trim() : '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(x);
}

/**
 * (one birthday) The birth date the published State Pension timetable turns into the plan's State Pension date `sp`
 * (answers/shared/household.js bornsGivingSpDate, the law's own table), PROVIDED it agrees with the age given on the day it was
 * given; null when none does (no age, no day it was given, or a date typed that is not the timetable's). For most people that is
 * the State Pension date's own day and month; for someone born in a year the timetable moves the age by months (66 and 1 to 11
 * months, or 67 and 1 to 11 months) it is that many months before it.
 */
function bornByTimetable(s, sp) {
  const a = Math.floor(+s.currentAge || 0);
  if (!(a > 0) || !s.currentAgeAsOf) return null;
  const asOf = dayOf(s.currentAgeAsOf);
  if (!Number.isFinite(asOf.getTime())) return null;
  const iso = sp.getFullYear() + '-' + String(sp.getMonth() + 1).padStart(2, '0') + '-' + String(sp.getDate()).padStart(2, '0');
  for (const b of bornsGivingSpDate(iso)) {
    const had = asOf.getMonth() + 1 > b.month || (asOf.getMonth() + 1 === b.month && asOf.getDate() >= b.day);
    if (asOf.getFullYear() - b.year - (had ? 0 : 1) === a) return new Date(b.year, b.month - 1, b.day);
  }
  return null;
}

/**
 * The plan's birthday, month and day: ONE reader for every page (every age in a tax year, the pension's opening month, the State
 * Pension's age by law and the age on its date). A plan stores no date of birth: with a State Pension date and an age, the
 * birthday the published timetable turns into that date (bornByTimetable), else the State Pension date's own day and month;
 * with no State Pension date, the day the age was given; else today.
 */
export function birthdayOf(settings, now = new Date()) {
  const s = settings || {};
  const sp = s.spStartDate ? parseStatePensionDate(s.spStartDate) : null;
  if (sp) { const b = bornByTimetable(s, sp) || sp; return { month: b.getMonth(), day: b.getDate(), source: 'sp' }; }
  if (s.currentAgeAsOf) { const t = dayOf(s.currentAgeAsOf); if (Number.isFinite(t.getTime())) return { month: t.getMonth(), day: t.getDate(), source: 'asOf' }; }
  return { month: now.getMonth(), day: now.getDate(), source: 'today' };
}

/**
 * (one birthday) The plan's date of birth as the plan counts it: its birthday (birthdayOf) in the year that makes the person the
 * age given on the day it was given (else today). { year, month (1 to 12), day }, the shape the State Pension timetable reads;
 * null without an age.
 */
export function bornOf(settings, now = new Date()) {
  const s = settings || {};
  const a = Math.floor(+s.currentAge || 0);
  if (!(a > 0)) return null;
  let asOf = s.currentAgeAsOf ? dayOf(s.currentAgeAsOf) : now;
  if (!Number.isFinite(asOf.getTime())) asOf = now;
  const bd = birthdayOf(s, now);
  const had = asOf.getMonth() > bd.month || (asOf.getMonth() === bd.month && asOf.getDate() >= bd.day);
  return { year: asOf.getFullYear() - a - (had ? 0 : 1), month: bd.month + 1, day: bd.day };
}

function birthdaysBetween(from, to, bd) {   // birthdays in (from, to]
  let n = 0;
  for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
    const b = new Date(y, bd.month, bd.day);
    if (b.getTime() > from.getTime() && b.getTime() <= to.getTime()) n++;
  }
  return n;
}

/** Whole-years age on `date`, from the recorded age today. Null when no age is recorded. */
export function ageOnDate(settings, date, now = new Date()) {
  const s = settings || {};
  const a = Math.floor(+s.currentAge || 0);
  if (!(a > 0)) return null;
  let asOf = s.currentAgeAsOf ? dayOf(s.currentAgeAsOf) : now;
  if (!Number.isFinite(asOf.getTime())) asOf = now;
  const bd = birthdayOf(s, now);
  const d = date instanceof Date ? date : new Date(date);
  return d.getTime() >= asOf.getTime() ? a + birthdaysBetween(asOf, d, bd) : a - birthdaysBetween(d, asOf, bd);
}

/**
 * (F1b) ONE age when the plan's settings and the Budget tool each give one: the age with the later "as of" day wins (each is
 * then read on any day through ageOnDate). When either has no day, the higher age is kept, as every plan has read until now.
 * `apart` says when the two do not fit each other: the earlier age, rolled on to the later one's day through ageOnDate, is not
 * the later age (with the birthday known from the State Pension date; without it, one birthday either way of the anniversary
 * of the earlier day is allowed). Settings says so in one line, naming both (ui/ageApart.js).
 * @param {object} plan    the plan's settings ({ currentAge, currentAgeAsOf, spStartDate })
 * @param {object|null} budget  the Budget tool's ages when a person gave them ({ currentAge, currentAgeAsOf }), else null
 * @returns {{ from: 'plan'|'budget', currentAge: number|null, currentAgeAsOf: string|null,
 *   apart: null | { plan: { age, asOf }, budget: { age, asOf } } }}
 */
export function ageSourceOf(plan, budget, now = new Date()) {
  const p = plan || {};
  const own = { from: 'plan', currentAge: +p.currentAge > 0 ? +p.currentAge : null, currentAgeAsOf: p.currentAgeAsOf || null, apart: null };
  const b = budget && +budget.currentAge > 0 ? budget : null;
  if (!b) return own;
  const bAsOf = b.currentAgeAsOf || null;
  const pDay = own.currentAge && own.currentAgeAsOf ? dayOf(own.currentAgeAsOf) : null;
  const bDay = bAsOf ? dayOf(bAsOf) : null;
  const dated = pDay && bDay && Number.isFinite(pDay.getTime()) && Number.isFinite(bDay.getTime());
  const budgetWins = dated ? bDay.getTime() > pDay.getTime() : +b.currentAge > (own.currentAge || 0);
  const out = budgetWins ? { from: 'budget', currentAge: +b.currentAge, currentAgeAsOf: bAsOf || own.currentAgeAsOf, apart: null } : own;
  if (!dated || +b.currentAge === own.currentAge && bAsOf === own.currentAgeAsOf) return out;
  const [early, late, lateDay] = bDay.getTime() > pDay.getTime()
    ? [{ ...p }, { age: +b.currentAge }, bDay] : [{ ...p, currentAge: +b.currentAge, currentAgeAsOf: bAsOf }, { age: own.currentAge }, pDay];
  const rolled = ageOnDate(early, lateDay, now);
  const exact = birthdayOf(early, now).source === 'sp';
  const fits = rolled != null && (late.age === rolled || (!exact && late.age === rolled + 1));
  if (!fits) out.apart = { plan: { age: own.currentAge, asOf: own.currentAgeAsOf }, budget: { age: +b.currentAge, asOf: bAsOf } };
  return out;
}

/** Age reached during tax year Y (age on 5 April Y+1). */
export function ageInTaxYear(settings, Y, now = new Date()) {
  return ageOnDate(settings, new Date(Y + 1, 3, 5), now);
}

/** The tax year in which the person reaches `age` (inverse of ageInTaxYear). */
export function taxYearOfAge(settings, age, now = new Date()) {
  const Y0 = taxYearStartOf(now);
  const a0 = ageInTaxYear(settings, Y0, now);
  if (a0 == null) return null;
  return Y0 + (Math.round(+age) - a0);
}

/** Months from `now` until 6 April of `firstTaxYear` (0 when already started). */
export function monthsUntilStart(firstTaxYear, now = new Date()) {
  const start = new Date(+firstTaxYear, 3, 6);
  return Math.max(0, Math.round((start.getTime() - now.getTime()) / (30.44 * MS_PER_DAY)));
}
/** Months from `now` until the first of a 'YYYY-MM' month (0 when passed). */
export function monthsUntilMonth(ym, now = new Date()) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return 0;
  return Math.max(0, (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth()));
}
/** The 'YYYY-MM' the person reaches `age` — the birthday month, from the recorded age and the birthday. */
export function retirementMonth(settings, age, now = new Date()) {
  const s = settings || {};
  const a = ageOnDate(s, now, now);
  if (a == null) return null;
  const bd = birthdayOf(s, now);
  // The next birthday from today is age a+1: find the year in which the birthday makes them `age`.
  const thisYearBd = new Date(now.getFullYear(), bd.month, bd.day);
  const nextBdYear = thisYearBd.getTime() > now.getTime() ? now.getFullYear() : now.getFullYear() + 1;   // birthday that makes them a+1
  const year = nextBdYear + (Math.round(+age) - (a + 1));
  return year + '-' + String(bd.month + 1).padStart(2, '0');
}

/**
 * The tax year of a month work stopped in, as far as today can tell (7.4.0): taxYearOfMonth, but never later than this tax
 * year. A stop month of April, read on 1 to 5 April, can only be a stop in the tax year ending on the 5th — a stop on or
 * after the 6th has not come yet — so it is read as this tax year, never the next one, for those few days.
 */
export function stopTaxYearSoFar(stop, now = new Date()) {
  return Math.min(taxYearOfMonth(stop), taxYearStartOf(now));
}

/**
 * Back-fill the timing fields on a plan saved before v6.4.0. Pure and idempotent; the repository
 * runs it on load and the result is persisted on the next save (like the spending migration).
 * Without an age today the plan stays in legacy mode (deriveTiming: this tax year, 7.4.0) — nothing to derive from.
 */
export function migrateTiming(settings, budget = null, now = new Date()) {
  const s = settings || {};
  if (typeof s.retired === 'boolean' && +s.firstTaxYear > 0) return s;
  if (!(+s.currentAge > 0)) return s;
  const thisTY = taxYearStartOf(now);
  const shape = +s.shapeAgeNow || 57;
  // Before 6.4.0 every plan implicitly started NEXT April. A start age clearly beyond that (a pre-retiree) becomes "retire
  // at that age"; anyone else is retired, and from 7.4.0 starts in this tax year, or the stop's (never later: nobody
  // retired has months before their plan).
  const atShape = taxYearOfAge(s, shape, now);
  const inferredFuture = atShape > thisTY + 1;   // a start age clearly ahead beats any "retired" flag
  const stop = stoppedWorkOf(s);
  const retired = s.retired === true ? true : s.retired === false ? false
    : stop ? hasStopped(stop, now)                // the month work stopped (6.51.0) says it outright
    : inferredFuture ? false
    : (budget && typeof budget.retired === 'boolean') ? budget.retired
    : true;
  // A start year that is already SAVED is kept as it is, even once it has passed (6.13.5): only a year derived
  // here, from today's date, may be pulled forward. Someone who says when they stopped work starts in that tax year
  // (6.51.0) — a year that may well have passed, and is not pulled forward: it is when their plan's income started. With
  // no month, a retiree starts in this tax year (7.4.0; it was next April); a derived year already gone becomes this one.
  const fromStop = retired && stop && hasStopped(stop, now) ? stopTaxYearSoFar(stop, now) : null;
  let fty = +s.firstTaxYear > 0 ? +s.firstTaxYear : fromStop != null ? fromStop : retired ? thisTY : (!retired && stop && !hasStopped(stop, now) ? taxYearOfMonth(stop) : taxYearOfAge(s, +s.retireAge || shape, now));
  if (!(+s.firstTaxYear > 0) && fromStop == null && !(fty >= thisTY)) fty = thisTY;
  return { ...s, firstTaxYear: fty, retired, retireAge: retired ? null : (+s.retireAge || shape) };
}

/** 'YYYY-MM-DD' of a Date's LOCAL calendar day (the format `currentAgeAsOf` is saved in). */
function localDay(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

/**
 * The timing fields that are written into the saved plan the FIRST time they are derived, and never derived
 * again (6.13.5). Until then a plan saved before 6.4.0 — and a locked one can never be re-saved from its form —
 * had its start re-derived from today's date on every load, so on 6 April (or 1 January, with no age recorded)
 * it moved a year and every figure with it.
 *  - firstTaxYear, retired, retireAge: what migrateTiming back-fills. (A "retire at an age" plan keeps deriving
 *    its year from that age and the age today — that is its saved anchor — so its year is not pinned.)
 *  - currentAgeAsOf: an age with no date was read as "this age today" for ever, so the person never got older
 *    and the start age crept up a year every year.
 *  - legacyFirstTaxYear: a plan with no age at all started "the calendar year after today" (this tax year from 7.4.0). That year is pinned
 *    under its own name: `firstTaxYear` on such a plan would also re-anchor the Decision tool's recorded years
 *    and switch the State Pension to tax-year counting, and a pin must not change any figure on the day it lands.
 */
export const TIMING_PIN_KEYS = ['firstTaxYear', 'retired', 'retireAge', 'currentAgeAsOf', 'legacyFirstTaxYear'];

/**
 * The age a plan runs to (7.12.0, one end-age rule): the age reached in the last tax year it pays — "to 93" = to the 93rd
 * birthday — from the start age as the timing derives it (deriveTiming's shapeAgeNow, never a stale stored copy) plus its
 * years. Null without a length. Every page that says how long a plan is tested or runs reads this (About, the Stress
 * settings' timing line, the household's "tested until"); a locked document's own figures go through planToAgeOf too.
 */
export function planEndAgeOf(settings, now = new Date()) {
  const s = settings || {};
  const years = +s.duration;
  if (!(years > 0)) return null;
  let t = null;
  try { t = deriveTiming(s, now); } catch (e) { t = null; }
  const start = t && Number.isFinite(+t.shapeAgeNow) ? +t.shapeAgeNow : (s.shapeAgeNow !== '' && Number.isFinite(+s.shapeAgeNow) ? +s.shapeAgeNow : null);
  return start == null ? null : planToAgeOf(start, years);
}

/**
 * (7.44.0) The age in a plan's first tax year that every test counts from: for a plan with an age, the age worked out from it
 * (deriveTiming's shapeAgeNow: the age reached in that tax year, from the age as given, its day and the birthday the plan
 * knows), never the stored copy `shapeAgeNow`, which goes stale when a State Pension date is added or changed without saving
 * Settings, when an age is folded in with a later day, and on a locked plan. A plan with no age keeps its own (else 57). The
 * stored copy is still written as before (older code and exports read it); it is no longer a source for a plan with an age.
 */
export function runStartAgeOf(settings, now = new Date()) {
  const s = settings || {};
  const own = +s.shapeAgeNow || 57;
  if (!(+s.currentAge > 0)) return own;
  let t = null;
  try { t = deriveTiming(s, now instanceof Date ? now : now != null ? new Date(now) : undefined); } catch { t = null; }
  return t && +t.shapeAgeNow > 0 ? +t.shapeAgeNow : own;
}

/** (7.44.0) The settings a test runs on, with the first year's age the worked-out one (runStartAgeOf): the same object when it is already so. */
export function withRunAge(settings, now = new Date()) {
  const s = settings || {};
  if (!(+s.currentAge > 0)) return settings;
  const age = runStartAgeOf(s, now);
  return +s.shapeAgeNow === age ? settings : { ...s, shapeAgeNow: age };
}

/** migrateTiming plus the two pins it does not make (the age's date, the no-age start year). Pure, idempotent. */
export function pinTiming(settings, budget = null, now = new Date()) {
  const m = migrateTiming(settings, budget, now);
  if (+m.currentAge > 0) return m.currentAgeAsOf ? m : { ...m, currentAgeAsOf: localDay(now) };
  if (+m.firstTaxYear > 0 || +m.legacyFirstTaxYear > 0) return m;
  return { ...m, legacyFirstTaxYear: taxYearStartOf(now) };   // this tax year (7.4.0; it was the calendar year after today)
}

/**
 * What the load path must write back: the pinned fields of `loaded` (the settings after pinTiming) that the
 * stored settings do not already hold. Null when there is nothing to write — every load after the first.
 * Only a key the stored settings do not hold (absent, or null) is ever written (6.53.0): a pin fills in, it never
 * changes what is saved — and on a locked plan the guard lets a pin key through only when it is absent
 * (LockedPlanGuard). Until then a retiree's saved `retireAge` with no saved year 0 was written over with null.
 */
export function timingPinPatch(stored, loaded) {
  const s = stored || {}, l = loaded || {};
  const patch = {};
  for (const k of TIMING_PIN_KEYS) {
    if (k === 'firstTaxYear' && l.retired === false) continue;   // derived from retireAge + the dated age, which ARE pinned
    if (k === 'currentAgeAsOf' && (+s.currentAge || 0) !== (+l.currentAge || 0)) continue;   // the age is the Budget's, folded in on load: its date belongs there
    if (s[k] != null) continue;   // already saved: a pin never writes over it
    if (l[k] === undefined || (l[k] ?? null) === (s[k] ?? null)) continue;
    patch[k] = l[k];
  }
  return Object.keys(patch).length ? patch : null;
}

/**
 * The plan's timing, derived from saved settings.
 *
 * Where today stands in the plan (research/plan-start.md §1, §3; 6.50.0), derived here and never saved:
 *  - `planYearNow`: today's plan year, signed — the tax year today is in less year 0. Negative before the plan's income
 *    starts (still working, or stopped and waiting), 0 in year 0, N in year N.
 *  - `elapsedYears`: max(0, planYearNow) — the plan years already lived before the current one. The engines are handed the
 *    plan as seen from today (PlanFromToday.js): the steps, ages, State Pension year and duration shifted by it. 0 for
 *    every plan whose year 0 is this tax year or later, and then nothing moves.
 *  - `monthsIntoYear`: whole calendar months of the current plan year already gone (April 0 … March 11, as a Decision
 *    record counts them), 0 before the start.
 * @returns {{ mode: 'retired'|'future'|'legacy', firstTaxYear: number, shapeAgeNow: number,
 *   currentAge: number|null, retireAge: number|null, yearsToStart: number, monthsToStop?: number,
 *   startOptions: number[], potScale: { sipp: number, isa: number },
 *   planYearNow: number, elapsedYears: number, monthsIntoYear: number }}
 */
export function deriveTiming(settings, now = new Date()) {
  const s = migrateTiming(settings || {}, null, now);
  const thisTY = taxYearStartOf(now);
  const base = { currentAge: null, retireAge: null, potScale: { sipp: 1, isa: 1 }, startOptions: [thisTY] };
  if (!(+s.currentAge > 0)) {
    // No age: the start pinned the first time the plan was loaded (6.13.5, `legacyFirstTaxYear`), so it does not move on
    // 1 January or 6 April; with none pinned, this tax year (7.4.0 — it was "the calendar year after today", a later start
    // than anyone retired has). A pin saved the old way, later than this tax year, is read as this tax year on a draft
    // (PlanMove.laterDraftOf); a locked plan keeps the year it was locked with.
    const firstTaxYear = +s.firstTaxYear > 0 ? +s.firstTaxYear : +s.legacyFirstTaxYear > 0 ? +s.legacyFirstTaxYear : thisTY;
    return { ...base, mode: 'legacy', firstTaxYear, shapeAgeNow: +s.shapeAgeNow || 57, yearsToStart: Math.max(0, firstTaxYear - thisTY), startMonth: firstTaxYear + '-04', ...positionOf(firstTaxYear, now) };
  }
  const currentAge = ageOnDate(s, now, now);
  // The month work stopped or stops (6.51.0), on the timing only when the plan says it: every plan saved before carries
  // nothing new, so its timing (and the plan document that spreads it) is what it was.
  const stop = stoppedWorkOf(s);
  const said = stop ? { stoppedWork: stop } : {};
  if (s.retired === false && +s.retireAge > 0) {
    // Stopping in a month that is still ahead: that month is when saving stops and the Decision tool opens, and the plan's
    // year 0 is its tax year (research/plan-start.md §2 A). Without one, the age decides, as before.
    const stopAhead = stop && !hasStopped(stop, now) ? stop : null;
    let firstTaxYear = stopAhead ? taxYearOfMonth(stopAhead) : taxYearOfAge(s, +s.retireAge, now);
    if (!(firstTaxYear >= thisTY)) firstTaxYear = thisTY;   // "retire at 55" at 56: the plan starts now
    const shapeAgeNow = ageInTaxYear(s, firstTaxYear, now);
    // The plan's YEARS are tax years (the ladder buys whole ones), but the person retires on a birthday:
    // that month is when saving stops and the Decision tool opens (6.10.3). Someone 59 in September with an
    // October birthday retiring at 61 has a 2027/28 plan year 0 and retires in October 2027, 13 months away.
    const startMonth = stopAhead || retirementMonth(s, +s.retireAge, now);
    return { ...base, mode: 'future', firstTaxYear, shapeAgeNow, currentAge, retireAge: +s.retireAge,
      yearsToStart: firstTaxYear - thisTY, startMonth, monthsToStop: monthsUntilMonth(startMonth, now), potScale: potScaleOf(s), ...positionOf(firstTaxYear, now), ...said };
  }
  // The saved start year is the plan's anchor for good (6.13.5). It used to be honoured only while it was this
  // tax year or later: a plan that started in 2027/28 jumped to 2029/30 on 6 April 2028, the day its second year
  // began — and one saved as "this tax year" jumped two years on its first 6 April. With nothing saved, someone who
  // says when they stopped work starts in that tax year (6.51.0), a past one included; else this tax year (7.4.0: never
  // next April — nobody retired has months before their plan).
  const fromStop = stop && hasStopped(stop, now) ? stopTaxYearSoFar(stop, now) : null;
  const firstTaxYear = +s.firstTaxYear > 0 ? +s.firstTaxYear : fromStop != null ? fromStop : thisTY;
  const startMonth = firstTaxYear + '-04';
  // The years a retiree may choose from (startYearChoices): the stop's tax year up to this one; else this one alone.
  const startOptions = fromStop != null && fromStop <= thisTY ? Array.from({ length: thisTY + 1 - fromStop }, (_, i) => fromStop + i) : base.startOptions;
  return { ...base, mode: 'retired', firstTaxYear, shapeAgeNow: ageInTaxYear(s, firstTaxYear, now), currentAge, startOptions,
    yearsToStart: Math.max(0, firstTaxYear - thisTY), startMonth, ...positionOf(firstTaxYear, now), ...said };
}

/**
 * Whole calendar months of the tax year containing the date `now` already gone: April 0 … March 11, and 1–5 April 11 —
 * those days still belong to the year before, as taxYearStartOf has it, so the plan year and its months agree. A record's
 * month ('YYYY-MM', the Decision tool's and the plan document's own count) has no day and counts all of April as 0: the
 * two differ only on those five days.
 */
export function taxYearMonthsGone(now = new Date()) {
  const m = now.getMonth();
  if (m === 3 && now.getDate() < 6) return 11;
  return (m + 9) % 12;
}

/** Today's place in a plan whose year 0 is `firstTaxYear` (see deriveTiming): planYearNow, elapsedYears, monthsIntoYear. */
function positionOf(firstTaxYear, now) {
  const planYearNow = taxYearStartOf(now) - (+firstTaxYear);
  return { planYearNow, elapsedYears: Math.max(0, planYearNow), monthsIntoYear: planYearNow >= 0 ? taxYearMonthsGone(now) : 0 };
}

// Today's SIPP-side pot, the pots-at-retirement scale and the ISA a run starts from live in ./PotsAtRetirement.js (a light
// module the Drawdown table and the household checks can import without this one's engines); kept here by name.
export { sippTodayOf, potScaleOf, isaAtRetirementOf } from './PotsAtRetirement.js';

/**
 * How the projections to retirement grow the ISA (the Timing block, the Saving tab's column, the age spin):
 *   { kind, payIns, fromFunds } — `kind` the growth line ('cash' | 'invested', or null: the line used before the choice);
 *   `payIns` whether what goes into ISAs and savings each month is paid in.
 *  - no choice (a plan locked before it): the line used before, nothing paid in;
 *  - the ISA funds in the list of funds to test decide (the runs follow them, and the choice is hidden behind their line):
 *    the line used before the choice too — never the hidden choice (review of 6.22.0: a shares ISA was projected as cash)
 *    — with the pay-ins;
 *  - otherwise the plan's choice, with the pay-ins.
 */
export function isaProjectionOf(settings) {
  const kind = isaGrowthOf(settings);
  const fromFunds = isaFundsDecide(settings);
  return { kind: fromFunds ? null : kind, payIns: !!kind, fromFunds };
}

/**
 * The ISA year by year to retirement (today's money; projectAccumulation's rows) by how the plan's ISA grows (6.22.0,
 * services/IsaGrowth.js; isaProjectionOf):
 *   - no choice (a plan locked before it): the FCA middle band less charges, nothing paid in — as before the choice;
 *   - the ISA funds in the list of funds to test decide: the same middle band (6.21.0's figure), with the pay-ins;
 *   - 'cash' ("Mostly cash"): the cash rule at the planner's 2.5% prices, 1.5% a year, less charges;
 *   - 'invested' ("Invested like my pension"): the pension's middle band, less charges.
 * With a choice, what goes into ISAs and savings each month (accumulation.isaMonthly) is paid in, rising with the
 * planner's "Raise contributions by" as the pension's payments do. The Timing block's ISA at retirement is the last row;
 * the Saving tab's "ISA and savings" line shows them all (src/ui/accumulationProjection.js), so the two agree.
 */
export function projectedIsaRows(stress, accumulation, years, isaToday, chargesPct = chargesPctOf(stress)) {
  const a = accumulation || {};
  const how = isaProjectionOf(stress);
  const isaMonthly = how.payIns && Number.isFinite(+a.isaMonthly) && +a.isaMonthly > 0 ? +a.isaMonthly : 0;
  return projectAccumulation({ currentAge: 0, retirementAge: years, potNow: isaToday, totalMonthly: isaMonthly, escalationPct: +a.escalationPct || 0, chargesPct,
    ...(how.kind === 'cash' ? { fixedNominal: cashProjectionRate(INFLATION_DEFAULTS.ASSUMED_CPI) } : {}) });
}
function projectedIsa(stress, a, years, isaToday, chargesPct) {
  const rows = projectedIsaRows(stress, a, years, isaToday, chargesPct);
  return rows[rows.length - 1];
}

/**
 * Projected pots at retirement in TODAY'S money, from the Saving tab's saved inputs
 * (contributions, escalation) at the FCA middle band, less the plan's fund and platform charges (stress.chargesPct,
 * 6.19.0; none on a plan without the setting). With no contributions saved the pots simply
 * grow at the middle band — the UI says so. The ISA follows the plan's ISA choice (6.22.0; projectedIsa).
 */
export function projectedPotAtRetirement(stress, accumulation, now = new Date()) {
  const t = deriveTiming(stress, now);
  const sippToday = sippTodayOf(stress), isaToday = +stress?.isaBalance || 0;
  if (t.mode !== 'future' || !(t.currentAge > 0)) return { sipp: sippToday, isa: isaToday, low: sippToday, high: sippToday, years: 0, source: 'none', hasContributions: false };
  const a = accumulation || {};
  let totalMonthly = 0;
  try {
    if (+a.netMonthly > 0 || +a.employerMonthly > 0) totalMonthly = contributionBreakdown({ netMonthly: +a.netMonthly || 0, salary: +a.salary || 0, schemeType: a.schemeType || 'ras', employerMonthly: +a.employerMonthly || 0 }).totalMonthly || 0;
  } catch (e) { totalMonthly = 0; }
  const years = Math.max(0, t.shapeAgeNow - t.currentAge);
  const chargesPct = chargesPctOf(stress);   // the plan's fund and platform charges come off the saving years too (6.19.0)
  const rows = projectAccumulation({ currentAge: 0, retirementAge: years, potNow: sippToday, totalMonthly, escalationPct: +a.escalationPct || 0, chargesPct });
  const last = rows[rows.length - 1];
  const isaLast = projectedIsa(stress, a, years, isaToday, chargesPct);
  return { sipp: Math.round(last.potMid), isa: Math.round(isaLast.potMid), low: Math.round(last.potLow), high: Math.round(last.potHigh), years, source: 'accumulation', hasContributions: totalMonthly > 0 };
}

/**
 * The Decision tool's plan year 0 — ONE rule for the monthly engine, the tax-year wizard, the cards
 * and "plan vs actual". Priority: the Decision settings' saved anchor (seeded from the Stress plan);
 * the Stress plan's derived start when it carries one; else the first tax year set up (a plan that
 * pre-dates 6.4.0 keeps the indices its history was recorded with); else the year being set up.
 */
export function decisionAnchorYear(decisionSettings, allTaxYears, currentTaxYearKey, stressSettings = null, now = new Date()) {
  const d = decisionSettings || {};
  if (+d.firstTaxYear > 0) return +d.firstTaxYear;
  if (stressSettings && (+stressSettings.firstTaxYear > 0 || +stressSettings.currentAge > 0)) return deriveTiming(stressSettings, now).firstTaxYear;
  // (F1d) no first tax year saved anywhere: the keys read by today's year (DateUtils.taxKeyYear)
  const near = taxYearStartOf(now);
  const keys = Object.keys(allTaxYears || {}).filter((k) => /^\d{2}\/\d{2}$/.test(k));
  if (keys.length) return Math.min(...keys.map((k) => yearOfTaxKey(k, near)));
  if (currentTaxYearKey) { const y = yearOfTaxKey(currentTaxYearKey, near); if (Number.isFinite(y)) return y; }
  return taxYearStartOf(now);
}

/**
 * One-line description for the Timing block and the plan document. Every plan that does not say when work stopped, in its
 * year 0 or before, reads exactly as it did. One that has started reads where it stands (6.51.0): "Plan started 6 April
 * 2023 (tax year 2023/24); today is plan year 3 of 30." — and, when it says so, when work stopped.
 */
export function describeTiming(t, settings, now = new Date()) {
  const s = settings || {};
  const start = new Date(t.firstTaxYear, 3, 6);
  // Months to the start: a saver's to their stop (monthsToStop); else to 6 April of year 0 — only a plan stored the old way,
  // with a later year 0, is ever ahead of it.
  const ahead = t.mode === 'future' ? (+t.monthsToStop || 0) : monthsUntilStart(t.firstTaxYear, now);
  const when = t.yearsToStart <= 0 && start.getTime() <= now.getTime() ? 'already running'
    : 'in ' + spanText(ahead);   // the one formatter's words (src/reading/format.js, step F1)
  const parts = [];
  const stop = t.stoppedWork || null;
  const yearNow = Number.isFinite(t.planYearNow) ? t.planYearNow : taxYearStartOf(now) - t.firstTaxYear;
  // Said as started (6.51.0): a plan a year or more in, or one that says when work stopped in its year 0 or later. Every
  // other plan in its year 0 reads as it always has ("already running"), and so does every plan document written of it.
  const started = t.mode !== 'future' && (yearNow > 0 || (!!stop && yearNow >= 0));
  if (t.mode === 'future' && t.startMonth) {
    const [y, m] = t.startMonth.split('-').map(Number);
    const mon = MONTH_NAMES[m - 1];
    // "You stop work" when the plan says the month (6.51.0), as the Timing block asks it; every plan before reads as it did
    parts.push((stop ? 'You stop work in ' : 'You retire in ') + mon + ' ' + y + ' at ' + t.retireAge + ', ' + spanText(ahead) + ' away; the plan\'s year 0 is tax year ' + taxYearLabel(t.firstTaxYear) + ' (from 6 April ' + t.firstTaxYear + ').');
  } else if (started) {
    // Started: where today stands in it, "plan year N of M" (the plan's own count of years, from its length).
    if (stop) parts.push('You stopped work in ' + monthName(stop) + '.');
    const of = +s.duration > 0 ? ' of ' + Math.round(+s.duration) : '';
    parts.push('Plan started 6 April ' + t.firstTaxYear + ' (tax year ' + taxYearLabel(t.firstTaxYear) + '); today is plan year ' + yearNow + of + '.');
  } else if (stop && hasStopped(stop, now)) {
    // Stopped, with a start saved in a later tax year (a plan stored before 6.51.0 took the next April): the facts only —
    // nobody retired has months before their plan, and a locked plan stored that way is asked to move its start.
    parts.push('You stopped work in ' + monthName(stop) + '. Plan starts 6 April ' + t.firstTaxYear + ' (tax year ' + taxYearLabel(t.firstTaxYear) + '), ' + when + '.');
  } else parts.push('Plan starts 6 April ' + t.firstTaxYear + ' (tax year ' + taxYearLabel(t.firstTaxYear) + '), ' + when + '.');
  parts.push('Income steps ' + (started ? 'started' : 'start') + ' at age ' + t.shapeAgeNow + '.');
  const access = stop ? pensionAccessWords(t, s, now) : '';
  if (access) parts.push(access);
  if (s.spStartDate) {
    const sp = parseStatePensionDate(s.spStartDate);
    // (step F2) the person's own date, in the words every place says it (src/reading/statePension.js spDayWords), then its tax year
    if (sp) { const y = taxYearStartOf(sp) - t.firstTaxYear; parts.push('State Pension from ' + sp.getDate() + ' ' + MONTH_NAMES[sp.getMonth()] + ' ' + sp.getFullYear() + ' (tax year ' + taxYearLabel(taxYearStartOf(sp)) + (y >= 0 ? ', plan year ' + y + ')' : started ? '; already paid when the plan started)' : t.mode === 'future' ? '; before you stop work)' : '; already being paid when the plan starts)') + '.'); }
  }
  if (+s.duration > 0) parts.push('Plan runs to age ' + planToAgeOf(t.shapeAgeNow, +s.duration) + '.');   // the one end age (AgeConvention.planToAgeOf)
  return parts.join(' ');
}

/**
 * A person's own minimum pension age (services/PensionAge.js, the one rule): 55 when they are 55 on 5 April 2028, 57
 * otherwise — read from their age on that day as the plan reckons it (ageOnDate). Null without an age.
 */
export function accessAgeOf(settings, now = new Date()) {
  return accessAgeFromAgeBeforeChange(ageOnDate(settings, lastDayBeforeChange(), now));
}

/**
 * When a person's pension can first pay, on one clock in months (7.39.0; until then whole tax years: the first tax year that
 * started with them at the age, ruling G/H, withdrawn). The law: from their birthday at their own minimum pension age
 * (accessAgeOf, services/PensionAge.js), the birthday the plan's own (birthdayOf: the State Pension date's day when known, else
 * the day the age was given). The engines count whole months of tax years (April the first), so the first month the
 * pension pays is the month the birthday falls in, whatever its day: that month's money can be taken on or after the
 * birthday (7.39.0, round 3: the first month that STARTED with the person at the age left a plan that stops in its birthday
 * month a month it could not pay). It depends on the birthday only, so it reads the same on every day; a person already at
 * the age today has an open pension today.
 *
 *   accessAge     the age
 *   opensOn       { year, month } the calendar month the pension first pays in (month 0 = January)
 *   opensTaxYear  the tax year that month falls in (at least `fromTaxYear`)
 *   opensMonth    its place in that tax year, April 0 to March 11 (0 when the pension is open from `fromTaxYear`'s start)
 *   closedMonths  the months from the start of `fromTaxYear` (its April) before the pension pays: 12 × the whole tax years
 *                 before opensTaxYear, plus opensMonth (0: open from the start)
 * Null without an age.
 * @returns {null | { accessAge: number, opensOn: { year: number, month: number }, opensTaxYear: number, opensMonth: number, closedMonths: number }}
 */
export function pensionOpensOf(settings, fromTaxYear, now = new Date()) {
  const accessAge = accessAgeOf(settings, now);
  if (accessAge == null || !Number.isFinite(+fromTaxYear)) return null;
  const bd = birthdayOf(settings, now);
  const asOf = settings && settings.currentAgeAsOf ? dayOf(settings.currentAgeAsOf) : now;
  const y0 = (Number.isFinite(asOf.getTime()) ? asOf : now).getFullYear();
  let day = null;
  for (let Y = y0 - 120; Y <= y0 + 120; Y++) {
    const d = new Date(Y, bd.month, bd.day);
    const a = ageOnDate(settings, d, now);
    if (a == null) return null;
    if (a >= accessAge) { day = d; break; }
  }
  if (!day) return null;
  // (7.39.0) the month the birthday falls in: that month's money can be taken on or after the birthday, so the month is open
  // (a plan that stops in its birthday month draws its first month from the pension)
  const cal = new Date(day.getFullYear(), day.getMonth(), 1);
  const tyOf = (c) => (c.getMonth() >= 3 ? c.getFullYear() : c.getFullYear() - 1);
  const from = +fromTaxYear;
  let opensTaxYear = tyOf(cal), opensMonth = (cal.getMonth() + 9) % 12;
  if (opensTaxYear < from) { opensTaxYear = from; opensMonth = 0; }
  return { accessAge, opensOn: { year: cal.getFullYear(), month: cal.getMonth() }, opensTaxYear, opensMonth, closedMonths: 12 * (opensTaxYear - from) + opensMonth };
}

/**
 * The months of tax year `from` already gone today (April 0): its months before the one we are in, when `from` is the tax year
 * we are in; 0 otherwise (a later year has none; a run from an earlier year replays its months, closed ones included).
 */
export function monthsGoneOf(from, now = new Date()) {
  return +from === taxYearStartOf(now) ? (now.getMonth() + 9) % 12 : 0;
}

/**
 * For a plan that says when work stopped (6.51.0, research/plan-start.md §8: "stopping before 55 (57 from April 2028)
 * and bridging on savings"): when the plan's income starts before the age the pension can first be drawn — 55 for someone
 * who reaches it before 6 April 2028, 57 for everyone else — one line naming that age and the tax year the plan first draws
 * the pension in (pensionOpensOf, the engines' own reading). From 7.4.1 the engines hold the pension back until then
 * (services/PensionLock.js), so the line says what the plan does. '' otherwise, and without an age to reckon from.
 */
function pensionAccessWords(t, s, now) {
  if (!(+s.currentAge > 0) || !(t.shapeAgeNow > 0)) return '';
  const o = pensionOpensOf(s, t.firstTaxYear, now);
  if (!o || !(o.closedMonths > 0)) return '';
  return pensionOpensSentence(o);
}


/**
 * Does this plan start before the age a pension can usually first be taken (7.4.0)? 55 for someone who is 55 before
 * 6 April 2028, 57 for everyone else (accessAgeOf, services/PensionAge.js). The year the plan draws from first, seen from
 * today — its year 0, or this tax year once that has passed — is reached at an age below it, and the plan has a pension
 * pot. From 7.4.1 every engine holds the pension back until then and pays those years from the other savings
 * (services/PensionLock.js), so both apps say what the plan does beside its draws. Null otherwise, and without an age.
 * @returns {null | { age: number, taxYear: number, opensTaxYear: number }}  the access age, the tax year the plan's income is
 *   first drawn in, and the tax year it first takes from the pension
 */
export function earlyPensionDrawOf(settings, now = new Date()) {
  const s = settings || {};
  let t = null; try { t = deriveTiming(s, now); } catch { t = null; }
  if (!t || t.mode === 'legacy' || !(+s.currentAge > 0)) return null;
  let pot = 0; try { pot = sippTodayOf(s); } catch { pot = 0; }
  if (!(pot > 0) && !(+(s.potAtRetirement && s.potAtRetirement.sipp) > 0)) return null;
  const firstDrawn = Math.max(+t.firstTaxYear, taxYearStartOf(now));
  const o = pensionOpensOf(s, firstDrawn, now);   // the engines' own reading of when the pension opens
  // (7.39.0) closed only for months still to come: a person at the age today has an open pension today
  return o && o.closedMonths > monthsGoneOf(firstDrawn, now) ? { age: o.accessAge, taxYear: firstDrawn, opensTaxYear: o.opensTaxYear, opensOn: o.opensOn } : null;
}

/** The words for earlyPensionDrawOf, in both apps: what the plan does until the pension can be taken (ruling G). */
export function earlyPensionDrawWords(e) {
  return pensionOpensSentence({ accessAge: e.age, opensTaxYear: e.opensTaxYear, opensOn: e.opensOn });
}

/**
 * A DRAFT whose start year has passed (decided in 6.15.0: "offer to update it to today; no automatic
 * deletion"). Since 6.13.5 a saved start year is never moved, so a plan drafted for 2027/28 and opened in 2029
 * reads as "already running" although nothing was ever committed. Pure; the screen decides what to do with it.
 *
 *  - Locked plans are never stale: their start year is the plan of record (null).
 *  - Nor is a plan with months already recorded in the Decision tool (an unlocked plan keeps its records): it
 *    really is running, and moving its year 0 later would leave its recorded months outside the plan.
 *  - Already retired (or no age recorded): stale when the saved year is before the current tax year.
 *  - Retiring later at an age: the year is derived from that age, so the plan is stale once the tax year in
 *    which the age is reached has passed.
 *  - "Leave it" is remembered per saved year in `staleDraftDismissedFor`: no second offer for that year.
 * The suggestion is always the current tax year ("start now").
 *
 * @returns {null | { savedYear: number, savedLabel: string, suggestedYear: number, suggestedLabel: string, mode: 'retired'|'future'|'legacy' }}
 */
export function staleDraft(settings, { locked = false, hasRecords = false, now = new Date() } = {}) {
  if (locked || hasRecords) return null;
  const s = settings || {};
  const thisTY = taxYearStartOf(now);
  const hasAge = +s.currentAge > 0;
  const stop = stoppedWorkOf(s);
  let savedYear = 0, mode = 'retired';
  if (hasAge && s.retired === false && +s.retireAge > 0) { mode = 'future'; savedYear = (stop ? taxYearOfMonth(stop) : taxYearOfAge(s, +s.retireAge, now)) || 0; }
  else if (+s.firstTaxYear > 0) {
    savedYear = +s.firstTaxYear; if (!hasAge) mode = 'legacy';
    // Stopped work, and the plan's income started that tax year or later (6.51.0): the plan is running, not out of date —
    // its start is when the money began, and has passed because it has. The offer stays for a retiree who has not said
    // when work stopped, and for a start before the stop.
    if (s.retired === true && stop && hasStopped(stop, now) && savedYear >= taxYearOfMonth(stop)) return null;
  }
  else if (!hasAge && +s.legacyFirstTaxYear > 0) { mode = 'legacy'; savedYear = +s.legacyFirstTaxYear; }
  if (!(savedYear > 0) || savedYear >= thisTY) return null;
  if (+s.staleDraftDismissedFor === savedYear) return null;
  return { savedYear, savedLabel: taxYearLabel(savedYear), suggestedYear: thisTY, suggestedLabel: taxYearLabel(thisTY), mode };
}

/** The banner's one sentence. */
export function staleDraftMessage(sd) {
  return 'This plan was set to start in ' + sd.savedLabel + ', which has passed. Update it to start now (' + sd.suggestedLabel + ')?';
}

/**
 * The start-year drop-down's options: this tax year, plus — so the control is never blank — a saved (or currently chosen)
 * year that is not offered, labelled "2027/28 (saved)". For someone who has said when they stopped work (6.51.0): the tax
 * year they stopped and every year from it to this one, the stop's year named ("2023/24 — the year you stopped work").
 * A later year is never offered (7.3.3): a retired person's plan starts in the tax year they stopped or the one they pick
 * it up from — nobody retired has months before their plan. The timing's own range ends at this tax year (7.4.0); a year
 * saved before outside it is shown "(saved)".
 * @returns {{ year: number, label: string, saved: boolean }[]} in year order
 */
export function startYearChoices(timing, savedYear = null) {
  const all = (timing && timing.startOptions) || [];
  const opts = all.slice();
  const extra = [...new Set([+savedYear, +(timing && timing.firstTaxYear)].filter((Y) => Y > 0 && !opts.includes(Y)))];
  const n = opts.length;
  const stopYear = timing && timing.mode === 'retired' && timing.stoppedWork ? taxYearOfMonth(timing.stoppedWork) : null;
  const labelOf = (Y, i) => {
    const when = i === n - 1 ? 'this tax year' : null;
    if (Y === stopYear) return taxYearLabel(Y) + ' — the year you stopped work' + (when ? ' (' + when + ')' : '');
    return when ? when + ' — pick up from here — ' + taxYearLabel(Y) : taxYearLabel(Y);
  };
  const out = opts.map((Y, i) => ({ year: Y, label: labelOf(Y, i), saved: false }));
  // "(saved)" only for a year really saved (7.3.3): a year in the range that is the plan's start for now is not.
  if (timing && timing.mode !== 'future') for (const Y of extra) { const isSaved = Y === +savedYear; out.push({ year: Y, label: taxYearLabel(Y) + (isSaved ? ' (saved)' : ''), saved: isSaved }); }
  return out.sort((a, b) => a.year - b.year);
}
