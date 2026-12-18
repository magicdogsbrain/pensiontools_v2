/**
 * When the plan's income starts, in the planner (6.51.0, research/plan-start.md §1–3, §6): the month work stopped or stops
 * is asked beside the plan's start, a draft may start its income in the tax year work stopped however long ago, and every
 * page says where the plan stands. The planner's side of it lives here so index.html keeps one call for each:
 *
 *   installStopMonth(win, doc)            the Timing block's month box: its handlers, and the month as the form holds it
 *   stopMonthFromForm(doc, future, now)   'YYYY-MM' typed in the box when it fits the choice above it, else null
 *   paintStopMonth(doc, t, s, summary)    the box's label, and the summary's warning for a month that does not fit
 *   wizardStop(wizardData, ...)           the setup wizard's month: the timing it adds and the years it moves year 0 back
 *   wizardSettingsOf(wizardData, now)     the settings a plan made by the setup wizard stores: its timing through the one
 *                                         timing seed (PlanFromSeed.timingSettingsOf), nothing nobody gave (step F6, D2)
 *   recordBeforeStart(h, anchor)          is a Decision record before the plan's year 0 as it is now
 *   recordYearLabel(h, anchor)            "Year N", or "{Month YYYY} · tax year {TY}" for a month before year 0
 *   recordSourceWords(h, anchor, …)       where a ladder month was paid from, never the stamped words of an old start
 *   livedYearRowHtml(y, recs, plan, gbp)  plan vs actual for a year lived before the plan was locked: the draw only
 *   yearRowHtml(y, recs, plan, tyCfg, …)  plan vs actual's row for a plan year: lived, a part year, or a whole one
 *   firstSetUpPlanYear(taxYears, anchor)  plan vs actual's part year: the first plan year the tax-year wizard set up
 *   lockedStartHtml(o)                    a locked plan's start, under the Timing block's summary (6.53.0): "When did you
 *                                         stop work?" once, the month changeable, and (7.10.0) a start stored later said with
 *                                         how it changes (unlock, Timing, lock again: never moved under the lock)
 *   LOCKED_STOP_REFUSED                   why a month typed there is refused
 *   spCountOf(before, after)              the State Pension's tax year and its plan year before and after a move
 *   planVsActualWords(por, lockedAt, day) plan vs actual's heading and closing sentence: frozen at the lock, or written
 *                                         again when the start moved
 *
 * Pure, bar the two that read or write the page they are handed.
 */
import { stoppedWorkOf, hasStopped, ageOnDate, taxYearStartOf, planYearOf, taxYearLabel, monthName } from '../services/PlanTiming.js';
import { timingSettingsOf } from '../services/PlanFromSeed.js';
import { derivedSpDate } from '../answers/plan/income.js';
import { RULES, fullStatePensionYearly } from '../answers/shared/rules.js';
import { setUpIsOwn } from '../reading/thisYear.js';
import { assumedRisesWords } from '../reading/planPrices.js';
import { planMonthOfYear, ladderApartOf, restOfYearOf } from '../reading/planMonth.js';
import { sharesLeadPartsOf } from '../reading/takeFromPension.js';
import { todayOf } from '../reading/clock.js';
// The day of the run's pots, for the Decision tool's ladder month (index.html ladderPositionForPlan; LadderPosition potsDay).
export { potsDayOf } from '../services/PlanFromToday.js';

/** 'YYYY-MM' in the Timing block's month box when it fits the choice (a past or this month for "I have stopped work", a later one for "I will stop work"), else null. */
export function stopMonthFromForm(doc, future, now = new Date()) {
  const v = stoppedWorkOf({ stoppedWork: doc.getElementById('tmStopMonth')?.value || '' });
  if (!v) return null;
  return future === !hasStopped(v, now) ? v : null;
}

/** The age reached by the end of a 'YYYY-MM' month, from the Timing block's age box (the age the plan reckons with). */
function ageAtMonthEnd(doc, base, ym) {
  const [y, m] = ym.split('-').map(Number);
  return ageOnDate({ currentAge: +doc.getElementById('tmAge')?.value || 0, currentAgeAsOf: base.currentAgeAsOf, spStartDate: doc.getElementById('ssSpStartDate')?.value?.trim() || base.spStartDate }, new Date(y, m, 0));
}

/**
 * The month box's handlers, on `win` (the page's inline handlers call them by name). A month just typed for someone who has
 * stopped starts the plan's income in its tax year (`win._tmStartFromStop`, read by the form) until another year is chosen;
 * for a stop to come, the age box shows the age reached by that month's end; an age typed by hand that disagrees with the
 * month clears the month.
 */
export function installStopMonth(win, doc) {
  win._tmStartFromStop = false;
  const base = () => win._ssTimingBase || {};
  win.tmStopMonthChanged = function () {
    const future = !!doc.getElementById('tmFuture')?.checked;
    const v = stopMonthFromForm(doc, future);
    if (future && v) { const a = ageAtMonthEnd(doc, base(), v); if (a > 0) doc.getElementById('tmRetireAge').value = a; }
    win._tmStartFromStop = !future && !!v;
    return win.renderTiming();
  };
  win.tmRetireAgeTyped = function () {
    const v = stopMonthFromForm(doc, true);
    if (v && doc.getElementById('tmFuture')?.checked && ageAtMonthEnd(doc, base(), v) !== +doc.getElementById('tmRetireAge').value) doc.getElementById('tmStopMonth').value = '';
    return win.renderTiming();
  };
  win.tmStartYearChanged = function () { win._tmStartFromStop = false; return win.renderTiming(); };
}

/**
 * After the Timing block is derived: the month box's label follows the choice; a month that does not fit the choice is
 * said in front of the summary (never saved). Returns the summary.
 */
export function paintStopMonth(doc, t, s, summary) {
  const typed = stoppedWorkOf({ stoppedWork: doc.getElementById('tmStopMonth')?.value || '' });
  const label = doc.getElementById('tmStopLabel');
  if (label) label.textContent = t.mode === 'future' ? 'Or the month you stop work' : 'The month you stopped work';
  if (typed && !s.stoppedWork) return (t.mode === 'future' ? 'That month has passed: choose “I have stopped work” if you have. ' : 'That month is still ahead: choose “I will stop work” for a stop to come. ') + summary;
  return summary;
}

/**
 * The setup wizard's month work stopped or stops, when given and it fits "Already retired": the timing it adds (the month,
 * and for a stop to come the age reached by its end), and how many years year 0 moves back so the plan keeps its end age.
 * "Pick up from here" keeps writing this tax year whenever work stopped (research/plan-start.md §2 F).
 * @returns {{ extra: object, retireAge: number|null, movedBack: (timing) => number }}
 */
export function wizardStop(wizardData, { cur, retire, alreadyRetired, today, now = new Date() }) {
  const stop = stoppedWorkOf({ stoppedWork: wizardData && wizardData.stopMonth });
  const fits = !!stop && (alreadyRetired ? hasStopped(stop, now) : !hasStopped(stop, now));
  let retireAge = alreadyRetired ? null : retire;
  if (fits && !alreadyRetired && cur > 0) { const [y, m] = stop.split('-').map(Number); retireAge = ageOnDate({ currentAge: cur, currentAgeAsOf: today }, new Date(y, m, 0), now) || retire; }
  const moved = (timing) => (timing && alreadyRetired && fits && !wizardData.pickUp ? Math.max(0, taxYearStartOf(now) + 1 - timing.firstTaxYear) : 0);
  return { extra: fits ? { stoppedWork: stop } : {}, retireAge, movedBack: moved };
}

/** The plan's end age a plan made by the setup wizard runs to (its horizon: the wizard asks no end age). */
export const WIZARD_END_AGE = 95;

/**
 * The settings a plan made by the setup wizard stores (step F6; lead4.md D2, D20): its timing through the one timing seed a
 * plan made from an answer gets (PlanFromSeed.timingSettingsOf), on `now`'s day — the age given, dated; stopping at the age
 * or month given, else already stopped (from the month given, or this tax year on "pick up from here") — and the horizon to
 * WIZARD_END_AGE. Nothing nobody gave: no age typed stores no age, no start and no "already retired"; `configured` (figures
 * given) is never stored, since ages are not figures. Pure.
 * @returns {{ stressSettings: object, decisionSettings: object }}
 */
export function wizardSettingsOf(wizardData, now) {
  const d = wizardData || {};
  const retire = parseInt(d.retirementAge) || 60;
  const ageGiven = parseInt(d.currentAge) > 0 ? parseInt(d.currentAge) : null;
  const cur = ageGiven || retire;
  const duration = Math.max(5, WIZARD_END_AGE - Math.max(cur, retire));
  if (!ageGiven) return { stressSettings: { duration }, decisionSettings: { duration } };
  const day = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const alreadyRetired = !!d.retired || retire <= cur;
  const stop = wizardStop(d, { cur, retire, alreadyRetired, today: day, now });
  const { configured: _notFigures, ...timing } = timingSettingsOf({}, { ageToday: ageGiven, later: !alreadyRetired, ageAtStop: stop.retireAge, since: stop.extra.stoppedWork || null, pickUp: !!d.pickUp }, day);
  const years = duration + stop.movedBack(timing);   // a year 0 moved back keeps the plan's end age
  return { stressSettings: { duration: years, ...timing }, decisionSettings: { duration: years, firstTaxYear: timing.firstTaxYear } };
}

/**
 * The timing a partner's plan made on the full view's Household tab stores (step F6; lead4.md D2, D20): the setup wizard's own
 * (wizardSettingsOf, the one rule: a stop age at or below the age today, or "already stopped" ticked, is a plan for someone who
 * has stopped, starting this tax year; a stop age above it, stopping at that age in a month ahead), without the wizard's
 * horizon. Nothing nobody gave: no age gives no timing at all; an age with no stop age, not stopped, is refused ('noStop'),
 * never a stop age assumed — a plan stored with an age alone would read a stop age nobody gave, and one already past.
 * `ages` is their Budget's ages as the Timing block keeps them (index.html syncBudgetAgeFromTiming), or null. Pure.
 * @returns {{ ok: true, stressSettings: object, ages: null|{ currentAge, currentAgeAsOf, retired, retirementAge } } | { ok: false, problem: 'noStop' }}
 */
export function partnerPlanSettingsOf({ ageToday = null, stopAge = null, stopped = false } = {}, now) {
  const age = +ageToday > 0 ? Math.round(+ageToday) : null;
  if (!age) return { ok: true, stressSettings: {}, ages: null };
  const stop = +stopAge > 0 ? Math.round(+stopAge) : null;
  if (!stopped && !stop) return { ok: false, problem: 'noStop' };
  const { duration: _horizon, ...timing } = wizardSettingsOf({ currentAge: age, retirementAge: stop || '', retired: !!stopped }, now).stressSettings;
  const ages = { currentAge: timing.currentAge, currentAgeAsOf: timing.currentAgeAsOf, retired: timing.retired, retirementAge: timing.retired === false ? timing.retireAge : timing.shapeAgeNow };
  // (ruling Z5d) the State Pension every other place assumes: the full new amount, from the State Pension age by date of
  // birth, dated from the day the age was given (answers/plan/income.js derivedSpDate) — never the planner's £12,000 from 67
  const day = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const spStartDate = derivedSpDate(timing, day);
  const sp = spStartDate ? { statePension: fullStatePensionYearly(), spStartDate, spWeeklyAmount: RULES.fullStatePensionWeekly } : {};
  return { ok: true, stressSettings: { ...timing, ...sp }, ages };
}

/**
 * Is a saved Decision record before the plan's year 0 as it is now (`anchor`)? Only on a plan stored with its start later
 * than it should be. Read from the record's tax year alone (7.4.2): the mark older records were stamped with is not read,
 * since a plan whose year 0 moved back has months that were stamped as before the start and are plan months now.
 */
export function recordBeforeStart(h, anchor) {
  return anchor > 0 && !!h && !!h.taxYear && planYearOf(h.taxYear, anchor) < 0;
}

/**
 * "Year N" for a saved Decision record (6.4.2; 6.51.0). A month before year 0 — only on a plan stored with its start later
 * than it should be, which shows the move of its start as its to-do — is read by its month and tax year (7.3.3).
 */
export function recordYearLabel(h, anchor) {
  if (recordBeforeStart(h, anchor)) {
    const parts = [h && h.date ? monthName(String(h.date).slice(0, 7)) : '', h && /^\d\d\/\d\d$/.test(String(h.taxYear || '')) ? 'tax year 20' + h.taxYear : ''].filter(Boolean);
    const words = parts.join(' · ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  const y = anchor > 0 && h && h.taxYear ? planYearOf(h.taxYear, anchor) : ((h && h.yearNum) || 0);
  return 'Year ' + y;
}

/**
 * Where a gilt ladder's month was paid from, as the record says it — unless the record was stamped before the plan's year 0
 * and the plan's year 0 now says it is a plan month (its stamped words would name the old start), or its stamped words are
 * the old start's own ("SIPP cash (the plan's year 0 is …)", before 6.51.0): those are read in neutral words, as stored.
 */
export function recordSourceWords(h, anchor, before, otherwise) {
  const stale = !!h && ((h.bridgeYear === true && !recordBeforeStart(h, anchor)) || String(h.strategySource || '').startsWith('SIPP cash (the plan'));
  if (h && h.strategySource && !stale) return h.strategySource;
  return recordBeforeStart(h, anchor) ? before : otherwise;
}

/**
 * Plan vs actual's row for a year lived before the plan was locked (6.50.0): its draws against the plan's month its records
 * were worked out on (`planMonth`, ladderMonthsOf: the records' own standard draw — the plan they were recorded under, an
 * earlier one when the plan was locked again since); with none, no planned figure and the words that say why. Never this
 * plan's own figure: its figures are in the prices of the tax year it was locked in (PlanTiming.stepsPricesYearOf), and a
 * year lived before that was not lived under it. No tax or ISA yardstick, because the pots at that year's start were never
 * entered (research/plan-start.md §6, decision 7) — "—", never £0.
 */
export function livedYearRowHtml(y, recs, plan, gbp, planMonth = null) {
  void plan;
  const avg = recs.reduce((t, h) => t + (h.sipp || 0), 0) / recs.length;
  const pm = planMonth && planMonth.records && Number.isFinite(+planMonth.monthly) ? +planMonth.monthly : null;
  if (pm == null) {
    return '<tr><td>Year ' + y + ' <span class="hint">(' + recs.length + ' mo; lived before this plan was locked, so this plan sets out no figure for it)</span></td><td>—</td><td>' + gbp(Math.round(avg)) + '/mo</td><td>—</td><td>—</td><td>—</td></tr>';
  }
  const dd = avg - pm;
  return '<tr><td>Year ' + y + ' <span class="hint">(' + recs.length + ' mo; lived before this plan was locked: set against the plan\'s month when these months were recorded)</span></td><td>' + gbp(Math.round(pm)) + '/mo</td><td>' + gbp(Math.round(avg)) + '/mo <span class="hint">(' + (dd >= 0 || Math.round(Math.abs(dd)) === 0 ? '+' : '−') + gbp(Math.round(Math.abs(dd))) + ')</span></td><td>—</td><td>—</td><td>—</td></tr>';
}

/**
 * (7.36.0) Plan vs actual's row for a plan year after the plan's last (its length, `duration`): the plan sets out nothing for
 * it, so no planned figure, only what was taken. The yardstick ran a year on past the plan; that year was said as planned.
 */
export function afterPlanRowHtml(y, recs, gbp) {
  const avg = recs.reduce((t, h) => t + (h.sipp || 0), 0) / recs.length;
  return '<tr><td>Year ' + y + ' <span class="hint">(' + recs.length + ' mo; after your plan’s last year)</span></td><td>—</td><td>' + gbp(Math.round(avg)) + '/mo</td><td>—</td><td>—</td><td>—</td></tr>';
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * History's Plan vs actual: the plan's month for each plan year's records. This tax year and later ones: the one figure every
 * page says (src/reading/planMonth.js planMonthOfYear: the year's income less the State Pension and other income as the facts
 * stand today, over its months, in that year's money), with the line that says so, any rise assumed, and on a gilt ladder that
 * repays another sum the sentence that says so (planMonth.ladderApartOf). An earlier tax year reads as its records say: the
 * plan's month each was worked out on (the record's standard draw, `stdSipp`); with none, no month (the plan of record's draw).
 * `byYear`: { planYear: records }.
 * @returns {{ of: (y) => object|null, hint: string }}
 */
export function ladderMonthsOf(scenario, byYear, { now = null } = {}) {
  const day = now || todayOf();
  const thisY = day.getMonth() > 3 || (day.getMonth() === 3 && day.getDate() >= 6) ? day.getFullYear() : day.getFullYear() - 1;
  const by = {};
  const apart = [];
  const rest = [];
  // a year a way shares between the pension and the ISA: its income line (takeFromPension.sharesLeadPartsOf) in place of a month,
  // and how the way takes it, said once for the years together
  const shared = [];
  const rules = [];
  let words = null, earlier = false, fromRun = false, fixed = false;
  const assumed = new Set();
  let cpi = null;
  for (const [y, recs] of Object.entries(byYear || {})) {
    const k = String((recs && recs[0] && recs[0].taxYear) || ''), ty = /^\d{2}\/\d{2}$/.test(k) ? 2000 + parseInt(k.slice(0, 2), 10) : null;
    if (ty == null || !scenario) continue;
    if (ty < thisY) {
      // an earlier year: what its records were worked out on
      const std = (recs || []).map((r) => +(r && r.stdSipp)).filter((v) => Number.isFinite(v) && v > 0);
      if (std.length) { by[y] = { monthly: std.reduce((t, v) => t + v, 0) / std.length, other: null, records: true }; earlier = true; }
      continue;
    }
    let lm = null; try { lm = planMonthOfYear(scenario, ty, { now: day }); } catch (e) { lm = null; }
    if (!lm) continue;
    // History's row reads the income that comes in anyway a month (yearRowHtml's planMonth.other)
    by[y] = { ...lm, other: ((+lm.other || 0) + (+lm.sp || 0)) / 12 }; words = lm.words; fromRun = fromRun || !!lm.fromRun; (lm.assumed || []).forEach((a) => assumed.add(a)); if (lm.cpi > 0) cpi = lm.cpi;
    if (lm.shares) { const w = sharesLeadPartsOf(lm); shared.push(w.income + '.'); if (w.rule && !rules.includes(w.rule + '.')) rules.push(w.rule + '.'); } else fixed = true;
    // a gilt ladder that repays another sum than the plan takes that year: the sentence that says so
    let A = null; try { A = ladderApartOf(scenario, ty, { now: day, P: lm }); } catch (e) { A = null; }
    if (A) apart.push({ label: k ? '20' + k : '', words: A.words });
    // (known list, item A) a year a lump sum pays part of the step: where the rest comes from (its words name the year)
    const R = restOfYearOf(lm);
    if (R) rest.push(R.words);
  }
  const A = assumedRisesWords({ assumed: [...assumed].sort(), cpi });
  const head = !words ? '' : !fixed ? 'The plan\'s figures are ' + words + ', raised with the price rises entered for each tax year.' : fromRun ? 'The plan\'s month is what it takes from your pension before tax: the year\'s income less the State Pension and other income, as the facts stand today, in each tax year\'s money. The plan\'s figures are ' + words + ', raised with the price rises entered for each tax year.'
    : 'The plan\'s month is what it takes from your pension before tax, in each tax year\'s money: the plan\'s figures are ' + words + ', raised with the price rises entered for each tax year.';
  const hint = words || earlier ? '<p class="hint" style="margin:0 0 6px;">' + head + (A ? ' ' + esc(A) : '')
    + shared.concat(rules).map((w) => ' ' + esc(w)).join('') + apart.map((a) => ' ' + esc(a.words)).join('') + rest.map((w) => ' ' + esc(w)).join('')
    + (earlier ? (head ? ' ' : '') + 'A tax year before this one is set against the plan\'s month when its months were recorded.' : '') + '</p>' : '';
  return { of: (y) => by[y] || null, hint };
}

/**
 * Plan vs actual's row for plan year `y` (index.html renderPlanVsActual), against the plan of record's year `plan`: a year
 * lived before the plan was locked, the draw only (livedYearRowHtml); else the draw, the tax and the ISA. The first plan
 * year the tax-year wizard set up (`firstSetUpYear`) may be a part year, set up mid-year (`tyCfg`, its tax year's set-up:
 * `remainingMonths`): it is measured on its own months, not annualised — the wizard's expected tax over the months left
 * against the tax paid so far. It is "a 9-month first year" only when it is the plan's year 0: a plan whose year 0 is an
 * earlier tax year (6.51.0, or a start moved back under its lock, 6.53.0) has its part year later, in its own tax year.
 * `planMonth` (ladderMonthsOf): the plan's month from the pension before tax in the year's money, said in place of the
 * yardstick's draw.
 */
export function yearRowHtml(y, recs, plan, tyCfg, firstSetUpYear, gbp, planMonth = null) {
  if (plan.lived) return livedYearRowHtml(y, recs, plan, gbp, planMonth);
  const partialMonths = (y === firstSetUpYear && tyCfg && tyCfg.remainingMonths > 0 && tyCfg.remainingMonths < 12) ? tyCfg.remainingMonths : 0;
  const partialPlannedTax = partialMonths ? ((tyCfg.expectedMonthly?.sipp?.tax || 0) + (tyCfg.expectedMonthly?.other?.tax || 0) + (tyCfg.expectedMonthly?.statePension?.tax || 0)) * partialMonths : 0;
  const actAvgSipp = recs.reduce((t, h) => t + (h.sipp || 0), 0) / recs.length;
  const actTax = recs.reduce((t, h) => t + (h.taxPaidMonthly || h.monthlyTax || 0), 0);
  const lastIsaVal = recs[recs.length - 1].isaBalance ?? null;
  // a year of the record that pays for fewer than twelve months (its `months`, 7.12.0: the run's first year, PaidYear.js)
  // holds those months' draw and tax: a month of it is the draw over its months, as the month's own page asks
  const recMonths = plan.months > 0 && plan.months < 12 ? plan.months : 0;
  // the plan's month by the one reader (ladderMonthsOf: src/reading/planMonth.js, or an earlier year's records): the figure
  // This period and the Review say, never the yardstick's own model of the draw
  const planMonthly = planMonth && Number.isFinite(+planMonth.monthly) ? +planMonth.monthly : plan.sippDraw / (recMonths || 12);
  const drawDelta = actAvgSipp - planMonthly;
  const fmtD = (d) => (d >= 0 || Math.round(Math.abs(d)) === 0 ? '+' : '−') + gbp(Math.round(Math.abs(d)));   // under half a pound: none
  // (F1b) less from the pension in months when other income came in is said as that, never as a shortfall: the other income
  // (and State Pension) the records hold, a month; on a gilt ladder set beside the plan's own (planMonth.other), all income
  const actOther = recs.reduce((t, h) => t + (+h.other || 0) + (+h.state || 0), 0) / recs.length;
  const planOther = planMonth && planMonth.other != null && Number.isFinite(+planMonth.other) ? +planMonth.other : null;
  const lessWords = () => {
    const head = gbp(Math.round(-drawDelta)) + ' less from your pension; ' + gbp(Math.round(actOther)) + ' a month of other income came in';
    if (planOther == null) return head;
    const all = actAvgSipp + actOther - (planMonthly + planOther);
    return head + ', so ' + (Math.round(Math.abs(all)) === 0 ? 'all your income was as planned' : 'all your income was ' + gbp(Math.round(Math.abs(all))) + (all > 0 ? ' more' : ' less') + ' than planned');
  };
  const deltaWords = Math.round(drawDelta) < 0 && Math.round(actOther) > 0 ? lessWords() : fmtD(drawDelta);
  const shownMonths = partialMonths || recMonths;
  const part = shownMonths ? (y === 0 ? ' of a ' + shownMonths + '-month first year' : ' of the ' + shownMonths + ' months ' + (partialMonths ? 'set up for this tax year' : 'the plan pays this tax year'))
    : (y === firstSetUpYear && recs.length < 12 ? ' — partial year: planned figures are for a full year' : '');
  // (F1) a tax year set up on the person's own figure: the draw they set it up to take, named as theirs beside the plan's
  const own = setUpOwnDraw(tyCfg);
  // a way that shares the year between the pension and the money outside it (planMonth `shares`): the plan fixes the year's income,
  // not a month from the pension. Like with like is AFTER tax: the way works to the income after tax, and money from an ISA is
  // not taxed, so the records' pounds before tax are fewer than the plan's figure before tax on a year exactly as planned. So
  // the plan's month after tax (planMonth.afterMonthly) is set against all the income the records hold less the tax they hold.
  // Where the plan's month after tax is not known, the plan's figure before tax is shown as that and no difference is said.
  const shares = !!(planMonth && planMonth.shares && Number.isFinite(+planMonth.all));
  const planAfter = shares && +planMonth.afterMonthly > 0 ? +planMonth.afterMonthly : null;
  const actAll = shares ? recs.reduce((t, h) => t + (+h.sipp || 0) + (+h.isa || 0) + (+h.giaDraw || 0) + (+h.other || 0) + (+h.state || 0), 0) / recs.length : 0;
  const actAfter = actAll - actTax / recs.length;
  const ownWords = own != null ? '; you set this year up to take ' + gbp(Math.round(own)) + '/mo from your pension' : '';
  const planCell = !shares ? gbp(Math.round(planMonthly)) + '/mo'
    : planAfter != null ? gbp(Math.round(planAfter)) + '/mo <span class="hint">(all income, after tax)</span>'
      : gbp(Math.round(+planMonth.all / 12)) + '/mo <span class="hint">(all income, before tax)</span>';
  const actCell = !shares ? gbp(Math.round(actAvgSipp)) + '/mo <span class="hint">(' + deltaWords + ')' + (own != null ? '; you set this year up to take ' + gbp(Math.round(own)) + '/mo' : '') + '</span>'
    : planAfter != null ? gbp(Math.round(actAfter)) + '/mo <span class="hint">(all income, after tax, ' + fmtD(actAfter - planAfter) + ')' + ownWords + '</span>'
      : gbp(Math.round(actAll)) + '/mo <span class="hint">(all income, before tax)' + ownWords + '</span>';
  return '<tr><td>Year ' + y + ' <span class="hint">(' + recs.length + ' mo' + part + ')</span></td>'
    + '<td>' + planCell + '</td>'
    + '<td>' + actCell + '</td>'
    + (partialMonths
      ? '<td>' + gbp(Math.round(partialPlannedTax)) + '<span class="hint"> for ' + partialMonths + ' mo</span></td>'
        + '<td>' + gbp(Math.round(actTax)) + '<span class="hint"> so far (' + recs.length + ' mo)</span></td>'
      : recMonths
        ? '<td>' + gbp(Math.round(plan.tax)) + '<span class="hint"> for ' + recMonths + ' mo</span></td>'
          + '<td>' + gbp(Math.round(actTax * (recMonths / recs.length))) + '<span class="hint"> pace for ' + recMonths + ' mo</span></td>'
        : '<td>' + gbp(Math.round(plan.tax)) + '</td>'
          + '<td>' + gbp(Math.round(actTax * (12 / recs.length))) + '<span class="hint">/yr pace</span></td>')
    + '<td>' + gbp(Math.round(plan.isaBalance)) + (lastIsaVal != null ? ' <span class="hint">vs ' + gbp(Math.round(lastIsaVal)) + '</span>' : '') + '</td></tr>';
}

/**
 * (F1) The pension draw a month a tax year was set up to take when it was set up on the person's own figure ("Set this year up
 * on what I take", or a figure typed that is not the plan's own that day, `planSaid`): its expected pension a month; null for
 * a year set up on the plan's figure (or an older set-up that kept neither). The rule src/reading/thisYear.js reads.
 */
export function setUpOwnDraw(cfg) {
  if (!cfg || !cfg.yearSetupComplete) return null;
  const own = setUpIsOwn(cfg);
  const em = cfg.expectedMonthly && cfg.expectedMonthly.sipp ? +cfg.expectedMonthly.sipp.gross : NaN;
  return own && Number.isFinite(em) ? em : null;
}

/**
 * The first plan year the tax-year wizard set up (plan vs actual's part year, a mid-year start): year 0 for a plan set up
 * from its start; a later year for one whose year 0 was in an earlier tax year (6.51.0). 0 when none is set up.
 */
export function firstSetUpPlanYear(taxYears, anchor) {
  const ys = Object.keys(taxYears || {}).filter((k) => taxYears[k] && taxYears[k].yearSetupComplete).map((k) => (anchor > 0 ? planYearOf(k, anchor) : NaN)).filter((y) => Number.isFinite(y) && y >= 0);
  return ys.length ? Math.min(...ys) : 0;
}

// ---- A locked plan's start (6.53.0, research/plan-start.md §4 "Migration of existing plans") -----------------------------

/**
 * The month box a locked plan's line asks with, or changes the month with (the ids saveLockedStopMonth reads). A `row-flex`
 * row, so the box is drawn as the Timing block's own are, dark mode included.
 */
function stopMonthBox(value, label = 'The month you stopped work') {
  return '<div class="row-flex" style="align-items:flex-end;"><label class="hint" style="display:flex;flex-direction:column;gap:2px;">' + label + '<input type="month" id="tmLockedStopMonth" style="width:160px;"' + (value ? ' value="' + value + '"' : '') + '></label>'
    + '<button type="button" id="tmLockedStopSave" data-on-click="saveLockedStopMonth()">Save</button>';
}
/** A folded month box under `summary`. */
const foldedStopHtml = (id, summary, value, label) => '<details class="hint" id="' + id + '" style="margin-top:4px;"><summary>' + summary + '</summary><div style="margin-top:6px;">' + stopMonthBox(value, label) + '</div></div></details>';
/**
 * "Change the month you stopped work", folded: a month typed wrongly can be put right while the plan is locked. Its box is
 * "The right month": the frozen form above still shows the month saved, under "The month you stopped work".
 */
const changeStopHtml = (stopped) => (stopped ? foldedStopHtml('tmLockedStopChange', 'Change the month you stopped work', stopped, 'The right month') : '');
/** "Say when you stopped work", folded: after "Leave it" the question is not asked again, but the month can still be said. */
const laterStopHtml = () => foldedStopHtml('tmLockedStopLater', 'Say when you stopped work', null, 'The month you stopped work');

/**
 * The line under a LOCKED plan's Timing summary (the form above it is frozen; this line is not). `ask`: the plan does not
 * say when work stopped (PlanMove.stopAskOf) — the question, once, with Save and "Leave it" (remembered). `stopped`: the
 * month the plan says, which stays changeable ("Change the month you stopped work"). `left` (PlanMove.stopLeftOf): "Leave it"
 * was said and no month — the month can still be said ("Say when you stopped work"). `later` (7.10.0): the plan is stored
 * with a start later than this tax year (PlanMove.startLaterOf) — said, with how the start changes (unlock, change it under
 * Timing, lock again): a locked plan's start is no longer moved under its lock. '' for none of them. While the line asks
 * (`ask` or `left`), the Timing form's own month box, frozen and empty, is hidden (lockedStartUi.js), so one box asks.
 * @param {{ ask?: boolean, start?: number|null, stopped?: string|null, left?: boolean, later?: number|null }} o
 *   `start`: the plan's first tax year now; `later`: the later start's year, when there is one
 */
export function lockedStartHtml({ ask = false, start = null, stopped = null, left = false, later = null } = {}) {
  const laterLine = later > 0
    ? '<p class="hint" style="margin:0 0 6px;">Your plan is set to start in April ' + later + '. To change its start, unlock the plan (Settings), change the start under Timing, and lock it again.</p>'
    : '';
  if (!ask) return laterLine + (stopped ? changeStopHtml(stopped) : left ? laterStopHtml() : '');
  return '<p class="hint" style="margin:0 0 6px;"><strong>When did you stop work?</strong> The plan stays locked, and saying the month changes no figure by itself.'
    + (start > 0 && !(later > 0) ? ' Your plan is set to start in ' + taxYearLabel(start) + '.' : '') + '</p>'
    + stopMonthBox(null)
    + '<button type="button" class="secondary" id="tmLockedStopLeave" data-on-click="leaveLockedStopMonth()">Leave it</button></div>'
    + laterLine;
}

/** Why a month typed for a locked plan's stop is refused (about.js lockedStopAnswer's errors), in the planner's words. */
export const LOCKED_STOP_REFUSED = Object.freeze({
  required: 'Type the month you stopped work, like 2023-10.',
  notAMonth: 'Type the month you stopped work, like 2023-10.',
  'month-ahead': 'That month is still ahead: type the month you stopped, this one or an earlier one.',
  'too-early': 'That is before you were 16: check the year.'
});

/** The State Pension's start, before and after a move, in the plan's count of years (PlanMove.spCountOf, where it lives with the move's other facts). */
export { spCountOf } from '../services/PlanMove.js';

/**
 * Plan vs actual's heading and closing sentence (index.html renderPlanVsActual). Its yardstick, the plan of record, is
 * frozen when the plan is locked; a move of the plan's start (6.53.0 to 7.9.0) wrote it again (`rewrittenFor`), and then the
 * heading says when, beside the lock's own date, and the closing sentence why it moved.
 * @param {object} por  the plan of record
 * @param {string|null} lockedAt  the Decision settings' lock date
 * @param {(d: Date) => string} day  the page's date words
 */
export function planVsActualWords(por, lockedAt, day) {
  const cpi = (por.assumedCpi * 100).toFixed(0) + '% assumed CPI';
  const at = (v) => day(new Date(v));
  if (!por.rewrittenFor) {
    return { head: '— against the projection frozen when this plan was locked (' + at(por.savedAt) + ', ' + cpi + ')',
      foot: 'The plan of record never moves — that\'s its job. Your monthly recommendations always use your real fund values and entered CPI.' };
  }
  return { head: '— against the projection written again on ' + at(por.savedAt) + ', when the plan\'s ' + por.rewrittenFor + ' (the plan was locked ' + (lockedAt ? at(lockedAt) : 'earlier') + '; ' + cpi + ')',
    foot: 'The plan of record does not move: it was written again only when the plan\'s start moved, from your pots as they stood when you locked the plan. Your monthly recommendations always use your real fund values and entered CPI.' };
}
