/**
 * A lock priced from the day it is made (7.32.0). A plan locked in its drawing years (its first tax year has begun: the test today,
 * src/reading/testToday.js drawingToday) is priced and tested on the same copy every page tests it on that day — today's pots, the
 * payments left in this tax year, the years left, the plan's own income for them (testTodayOf's `settings`) — so the lock, the
 * refusal of a way that cannot be bought and the document it writes give the answer every page gave the moment before. A plan whose
 * first day is the lock's day or ahead, and a plan already locked (a new version of its document, a change of its way), is run as
 * it always was, on its own settings (effectiveStressSettings): its document is byte for byte what it was.
 *
 *   lockRunSettingsOf(plan, { now })   → { settings, fromToday, held }   the settings the lock's run and its document are built on;
 *                                      `held`: the test today's `held` (testTodayOf) when the plan is tested on what is held
 *                                      that day, else absent — the lock then runs on what is held too (lastsRun.runForDocument)
 *   pricedOf(plan, { now, p })         → the document's `priced` record (below), from the run's plan `p`; null when not from today
 *   pricedWords(doc)                   → the sentence the document says it with; '' for a document without one ("Tested on"
 *                                        for a document that records what was held: src/reading/heldAtLock.js)
 *   pricedTableWords(doc)              → the line under the year-by-year table for its first year; ''
 *
 *   priced = { on: 'YYYY-MM-DD', taxYear: 2026, from: 'YYYY-MM', months: 4, yearsAfter: 27, cadence: 'monthly',
 *              taken?: { months: 8, amount: 16000 } }
 *     on          the lock's day
 *     taxYear     the tax year the run starts in (2026 is 2026/27)
 *     from        the first month the run pays: the month of the pots it is priced on
 *     months      the months of that tax year it pays for (from `from` to March); 12 for a whole year
 *     yearsAfter  the whole years after it
 *     cadence     how often money is taken (services/DrawCadence.js) on the day: "payments" are said for a monthly draw
 *     taken       what the months recorded in that tax year before the lock took from the pension before tax, a fact from the
 *                 records (their own `sipp`); absent when none is recorded — never guessed
 *
 * Pure: no storage, no DOM; the day comes in as `now`. Documents already written are never rewritten.
 */
import { effectiveStressSettings } from '../services/PlanReading.js';
import { contextFor } from './context.js';
import { testTodayOf } from './testToday.js';
import { monthsOf } from '../services/PaidYear.js';
import { cadenceOf } from '../services/DrawCadence.js';
import { isLockedSettings } from '../services/LockedPlanGuard.js';
import { dayText, monthText } from './format.js';
import { testedNotPriced } from '../services/PlanDocument.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const taxYearText = (Y) => Y + '/' + String(Y + 1).slice(2);

export function lockRunSettingsOf(plan, { now } = {}) {
  const at = now instanceof Date ? now : new Date(now);
  const own = () => ({ settings: effectiveStressSettings(plan, { now: at }), fromToday: false });
  if (!plan || isLockedSettings(plan.decisionTool && plan.decisionTool.settings)) return own();
  let T = null;
  try { T = testTodayOf(plan, contextFor(plan, { now: at })); } catch (e) { T = null; }
  if (!T || !T.drawing || !T.settings) return own();
  return { settings: T.settings, fromToday: true, ...(T.held && T.held.held ? { held: T.held } : {}) };
}

/** The months recorded in tax year `Y` ('26/27' as the records key it), and what they took from the pension before tax. */
function takenIn(plan, Y) {
  const key = pad(Y % 100) + '/' + pad((Y + 1) % 100);
  const recs = (plan && plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : []).filter((h) => isObj(h) && h.taxYear === key);
  if (!recs.length) return null;
  const amount = recs.reduce((t, h) => t + (Number.isFinite(+h.sipp) ? +h.sipp : 0), 0);
  return { months: new Set(recs.map((h) => String(h.date).slice(0, 7))).size, amount: Math.round(amount) };
}

export function pricedOf(plan, { now, p } = {}) {
  if (!p || !isObj(p)) return null;
  const at = now instanceof Date ? now : new Date(now);
  const Y = +p.runFirstTaxYear > 0 ? +p.runFirstTaxYear : +p.firstTaxYear;
  if (!(Y > 0)) return null;
  const months = monthsOf(p, 0);
  const idx = 3 + (12 - months);   // April is month 0 of a tax year
  const from = (Y + Math.floor(idx / 12)) + '-' + pad((idx % 12) + 1);
  const taken = takenIn(plan, Y);
  return {
    on: dayKey(at), taxYear: Y, from, months, yearsAfter: Math.max(0, Math.round(+p.durationYears || 0) - 1),
    cadence: cadenceOf(plan && plan.decisionTool), ...(taken ? { taken } : {})
  };
}

const lockMonthOf = (P) => String(P.on || '').slice(0, 7);
const paymentsWords = (P) => {
  const n = Math.round(+P.months || 0);
  if (P.cadence && P.cadence !== 'monthly') return (n === 1 ? 'the month' : 'the ' + n + ' months');
  return n === 1 ? 'the one payment' : 'the ' + n + ' payments';
};
const yearsAfterWords = (k) => (k === 1 ? 'the year after' : 'the ' + k + ' years after');

export function pricedWords(doc) {
  const P = doc && isObj(doc.priced) ? doc.priced : null;
  if (!P || !dayText(P.on)) return '';
  const ty = taxYearText(+P.taxYear);
  const after = yearsAfterWords(Math.round(+P.yearsAfter || 0));
  // a document that records what was held (src/reading/heldAtLock.js): tested on that day, never bought or priced as bought then
  // (and a way that holds no ladder: nothing is priced on pots; services/PlanDocument.js testedNotPriced)
  const verb = testedNotPriced(doc) ? 'Tested on ' : 'Priced on ';
  if (P.from === lockMonthOf(P)) return verb + dayText(P.on) + ' for ' + paymentsWords(P) + ' left in ' + ty + ' and ' + after + '.';
  // the pots it was priced on belong to an earlier month (a month's record, or what was said held, before the lock's month)
  return verb + dayText(P.on) + ', from ' + monthText(P.from) + ': ' + paymentsWords(P) + ' of ' + ty + (+P.months < 12 ? ' from then' : '') + ' and ' + after + '.';
}

export function pricedTableWords(doc) {
  const P = doc && isObj(doc.priced) ? doc.priced : null;
  if (!P || !(+P.months < 12)) return '';
  const ty = taxYearText(+P.taxYear);
  const end = 'March ' + (+P.taxYear + 1);
  let s = 'The first row is part of ' + ty + ': the ' + (+P.months === 1 ? 'month of ' + end : P.months + ' months from ' + monthText(P.from) + ' to ' + end) + '.';
  if (P.taken && +P.taken.months > 0) s += ' Before then, your records show £' + Math.round(+P.taken.amount || 0).toLocaleString('en-GB') + ' taken from your pension before tax in ' + ty + ', in the ' + (+P.taken.months === 1 ? 'one month' : P.taken.months + ' months') + ' recorded.';
  return s;
}
