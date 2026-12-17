/**
 * The State Pension a plan counts (lead4.md D2, D6; step F2): ONE reader, given (plan, ctx), for both views — its amount (a
 * week and a year), the day it starts and the age then, or none — and ONE sentence for a State Pension nobody entered.
 *
 *   statePensionOf(plan, ctx) → {
 *     kind        'full' | 'forecast'   a weekly amount the person gave (the full new State Pension, or their forecast)
 *                 'assumed'             nothing entered: the runs count the plan's yearly figure from the age they put it at
 *                                       (IncomeSchedule.defaultSpYear) — said in both views, never hidden
 *                 'none'                the person said they have none: nothing is counted
 *     week, year  the amount (week null when only a yearly figure is held)
 *     startDate   the person's own date ('YYYY-MM-DD'), or null (an assumed one has none)
 *     startWords  the date as both views write it ("2 November 2053"), '' when none
 *     startAge    the age the runs start paying it (from the date; for an assumed one, the age the runs put it at)
 *     taxYear     the tax year it starts in (the year it falls in), or null
 *     assumed     true for 'assumed'
 *     (F1c, services/StatePensionStart.js, the one reader of its age and its first day)
 *     ageFrom     'date' | 'typed' (an age the plan was given) | 'law' (the law's for the person's age) | 'usual' (no age
 *                 recorded: 67) — null for none
 *     lawAge      the State Pension age for the person's age as the law stands, or null with no age recorded
 *     lower       an age typed that is lower than the law's (said on Settings and the Review, never changed)
 *     day         the day it is counted from: the saved date, else the day the plan's count of the person's age reaches
 *                 its age ('YYYY-MM-DD'), or null; dayWords the same in words; dayFrom 'saved' | 'age' | null
 *     paidBeforeStart  already being paid before the plan's first tax year
 *     (F1d) startMonths  the months past its whole years where the law's age has them (66 and 9 months), else 0;
 *     startAgeWords      the age in words: "66 and 9 months", else "67"; lawMonths, lawWords the law's age the same way
 *     (F1d) differs      with no date saved, a weekly figure held that does not make the yearly one the plan counts
 *                        (StatePensionStart.spYearlyOf: the yearly figure saved wins); weekYear the weekly figure's year
 *   }
 *   spAssumedHtml(sp) / spAssumedWords(sp)  "State Pension: we assumed £12,000 a year before tax from age 67, as none was
 *                                            entered." — the one sentence both views say beside the figure (the HTML with
 *                                            its amount and age marked; the words), with a "Change it" that goes to the
 *                                            State Pension's boxes; '' when not assumed
 *   spLowerWords(sp)                         an age typed lower than the law's, said once, plainly (F1c): "Your plan counts
 *                                            your State Pension from 67. As the law stands, people your age get it from 68.
 *                                            You can change it in Settings." — '' otherwise
 *   spLineHtml(plan, ctx)                 the State Pension the plan counts, in the simple income page's own line
 *                                            (income.js spLineOf), marked, with the week by the fact's one rule: the full
 *                                            view's line under its State Pension boxes
 *
 * Pure (the plan's settings are read once, by the simple view's income reading, on ctx's day).
 */
import { savedIncome, spLineOf, SP_AGE_WHY } from '../answers/plan/income.js';
import { parseStatePensionDate } from '../utils/StatePensionUtils.js';
import { formatFact } from './format.js';
import { dayKeyOf } from './clock.js';
import { markFact, unmarked } from './mark.js';
import { INCOME } from '../v7/copy/income.js';
import { slotFactsOf } from '../v7/components/facts.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A State Pension date as stored (the planner's "6 May 2040" or a seed's '2040-05-06') → 'YYYY-MM-DD', or null. */
export function spDayOf(text) {
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text));
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  const d = parseStatePensionDate(String(text));
  return d && Number.isFinite(d.getTime()) ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) : null;
}

/** 'YYYY-MM-DD' → "2 November 2053" (the words both views write a State Pension date in); '' when not a day. */
export function spDayWords(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  return m && +m[2] >= 1 && +m[2] <= 12 ? +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : '';
}

const todayOfCtx = (ctx) => (ctx && typeof ctx.today === 'string' ? ctx.today : dayKeyOf(ctx && ctx.now instanceof Date ? ctx.now : new Date()));

export function statePensionOf(plan, ctx = {}) {
  let sp = null;
  try { sp = savedIncome(plan, { today: todayOfCtx(ctx) }).sp; } catch { sp = null; }
  if (!sp) return { kind: 'none', week: null, year: 0, startDate: null, startWords: '', startAge: null, taxYear: null, assumed: false, ageFrom: null, lawAge: null, lower: false, day: null, dayWords: '', dayFrom: null, startMonths: 0, startAgeWords: '', lawMonths: 0, lawWords: '', differs: false, weekYear: null };
  const kind = sp.kind;
  const startDate = kind === 'none' || kind === 'assumed' ? null : spDayOf(sp.date);
  const none = kind === 'none';
  // (F1c) the day it is counted from: the saved date, else the day the plan's count of the person's age reaches its age
  const day = none ? null : startDate || (sp.day ? spDayOf(sp.day) : null);
  return {
    kind,
    week: num(sp.weekly),
    year: none ? 0 : num(sp.yearly) || 0,
    startDate,
    startWords: spDayWords(startDate),
    startAge: none ? null : num(sp.fromAge),
    taxYear: none ? null : num(sp.taxYear),
    assumed: kind === 'assumed',
    ageFrom: none ? null : (sp.ageFrom || null),
    lawAge: none ? null : num(sp.lawAge),
    lower: !none && sp.lower === true,
    day,
    dayWords: spDayWords(day),
    dayFrom: startDate ? 'saved' : day ? 'age' : null,
    paidBeforeStart: !none && sp.beforeStart === true,
    // (F1d) the law's months, where it has them: said, never rounded to a whole age
    startMonths: !none && !startDate && sp.months > 0 ? sp.months : 0,
    // (7.36.0) a saved date: the age on its day, in years and months where it has months (income.js spView), never the age
    // reached in its tax year
    startAgeWords: none ? '' : startDate && sp.ageWords ? sp.ageWords : !startDate && sp.months > 0 && sp.ageWords ? sp.ageWords : sp.fromAge != null ? String(sp.fromAge) : '',
    lawMonths: none ? 0 : sp.lawMonths || 0,
    lawWords: none ? '' : sp.lawWords || (sp.lawAge != null ? String(sp.lawAge) : ''),
    // (F1d) a weekly figure that does not make the yearly one counted: said beside it, never counted instead
    differs: !none && sp.differs === true,
    weekYear: !none && sp.differs === true ? num(sp.weeklyYearly) : null
  };
}

const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Words with {slots}, each slot that holds a fact drawn marked (the full view's HTML; the simple view's fillMarked). */
function fillHtml(text, slots, marks) {
  return esc(text).replace(/\{(\w+)\}/g, (m, k) => (k in slots && slots[k] != null ? (marks[k] ? markFact(marks[k], esc(slots[k])) : esc(slots[k])) : m));
}

/** The assumed State Pension's sentence (the simple view's INCOME.derived 'sp.assumed'), its amount and age marked; ''. */
/** (F1c) The lines that say where the age comes from and its day mark their amount and age as the lines they stand for do. */
const SP_DAY_FACTS = Object.freeze({ yearly: 'statePension.amount', age: 'statePension.age' });
const SP_DAY_LINES = new Set(['sp.assumedDay', 'sp.noDateUsual', 'sp.beforeNoDate']);
const spFactsOf = (id, slots) => (SP_DAY_LINES.has(id) ? SP_DAY_FACTS : slotFactsOf('income.' + id, slots));
export function spAssumedHtml(sp) {
  if (!sp || !sp.assumed) return '';
  // (F1c) with an age recorded: where its age comes from and the day it is counted from (answers/plan/income.js spLineOf)
  const why = SP_AGE_WHY[sp.ageFrom] || null;
  const dayLine = sp.startAge != null && why && sp.dayFrom === 'age' && sp.dayWords && !sp.paidBeforeStart;
  const id = sp.startAge == null ? 'sp.assumedNoAge' : dayLine ? 'sp.assumedDay' : 'sp.assumed';
  // (F1d) the law's age with its months, in words ("66 and 9 months"), where it has them
  const ageWords = sp.startMonths > 0 && sp.startAgeWords ? sp.startAgeWords : null;
  const slots = { yearly: formatFact('statePension.amount', sp.year), age: sp.startAge != null ? ageWords || formatFact('statePension.age', sp.startAge) : null, ...(id === 'sp.assumedDay' ? { why, day: sp.dayWords, reach: ageWords || String(sp.startAge) } : {}) };
  return fillHtml(INCOME.derived[id], slots, spFactsOf(id, slots));
}
export function spAssumedWords(sp) {
  return unmarked(spAssumedHtml(sp));
}
/**
 * (F1c) An age typed for a State Pension with no date saved that is lower than the law's for the person's age: said once,
 * plainly, and left as it is. '' otherwise.
 */
export function spLowerWords(sp) {
  if (!sp || !sp.lower || !(sp.startAge > 0) || !(sp.lawAge > 0)) return '';
  return 'Your plan counts your State Pension from ' + (sp.startAgeWords || sp.startAge) + '. As the law stands, people your age get it from ' + (sp.lawWords || sp.lawAge) + '. You can change it in Settings.';
}

export const SP_CHANGE_IT = 'Change it: choose the full amount, your forecast, or none.';
/** The week the plan counts, after the line, in the full view (the simple plan page says the week as its own figure). */
export const SP_WEEK_WORDS = 'That is {week} a week.';
/** (F1d) With no date saved, a weekly figure held that does not make the yearly one the plan counts: said, never hidden. */
// (7.36.0) a Save that changes nothing keeps the yearly figure the box shows, so the words say what changing a box does
export const SP_DIFFERS_WORDS = 'Your weekly figure, {week}, makes {weekYear} a year, but the plan counts the yearly figure saved with it, {year}, the figure Settings’ yearly box shows. With {weekYear} in that box, the plan counts the weekly one.';

/**
 * The State Pension the plan counts, as the full view says it under its State Pension boxes: the simple income page's own
 * line (answers/plan/income.js spLineOf over the plan as saved), its figures marked as the simple view marks them; when
 * assumed, "Change it"; when a weekly figure was given, the week by the fact's one rule. { html, assumed }; html '' when
 * the plan cannot be read.
 */
export function spLineHtml(plan, ctx = {}) {
  let saved = null;
  try { saved = savedIncome(plan, { today: todayOfCtx(ctx) }); } catch { saved = null; }
  if (!saved || !saved.sp) return '';
  const ln = spLineOf(saved.sp);
  let html = fillHtml(INCOME.derived[ln.id] || '', ln.slots, spFactsOf(ln.id, ln.slots));
  const sp = statePensionOf(plan, ctx);
  if (sp.assumed) html += ' ' + esc(SP_CHANGE_IT);
  else if (sp.differs && sp.week > 0) html += ' ' + fillHtml(SP_DIFFERS_WORDS, { week: formatFact('statePension.week', sp.week), weekYear: formatFact('statePension.amount', sp.weekYear), year: formatFact('statePension.amount', sp.year) }, { week: 'statePension.week', year: 'statePension.amount' });
  else if (sp.kind !== 'none' && sp.week > 0) html += ' ' + fillHtml(SP_WEEK_WORDS, { week: formatFact('statePension.week', sp.week) }, { week: 'statePension.week' });
  const lower = spLowerWords(sp);
  if (lower) html += ' ' + esc(lower);
  return html;
}
