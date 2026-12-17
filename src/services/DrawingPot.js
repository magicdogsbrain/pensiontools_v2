/**
 * The pension a plan being drawn holds now (lead4.md D3; step F1): the rule the pension today reads
 * (services/PensionToday.js pensionTodayOf). Where you are, the Review and every test from today's figures read the pots as
 * last recorded (7.25.1, below: PlanDocument.potsAsRecorded): dated candidates, the newest dated figure winning, with What you
 * hold read from the plan's own statement (`heldNow`) where it has one. Where both read the same record and list they name
 * the same pension.
 *
 *   drawingPensionOf({ history, holdings, diversifiers }) → null | {
 *     source  'record' (the newest month record's pension: recordPensionOf) | 'holdings' (the SIPP lines under What you hold)
 *     pension that figure
 *     asOf    the record's month ('YYYY-MM', dated from a batch's first month) or the holdings' date
 *     found   { rec, idx, recs } of the record read (null when What you hold is read)
 *   }
 *   What you hold wins whenever it is newer than the record (as new, for a plan holding diversifiers the record does not
 *   keep). Null when neither says a pension.
 *
 *   decisionPotRecordOf(history), wrapperFigure(holdings, wrapper), diversifierFigure(holdings), monthOf(x), monthsBetween(a, b)
 *
 *   recordPensionOf(rec)   THE pension of a month record: its shares, bonds and cash (equity + bond + cash), a contract way's
 *                          other holdings (inside its pension: ContractWays.contractOtherOf) and the gold and trend a record
 *                          keeps beside them on a way with a diversifier sleeve (recordSleeveOf). Every page and every test
 *                          from today reads a record's pension through it, so a change over time is between two totals that
 *                          both hold the sleeve.
 *   recordSleeveOf(rec)    the gold and trend a record keeps (7.15.0 on: its `byClass.other`) on a way that is not paid by
 *                          contract; 0 for a contract way's record and for a record that keeps none
 *
 *   The pots as last recorded (7.25.1; PlanDocument.potsAsRecorded) are read from DATED CANDIDATES by one rule:
 *   monthRecordCandidates(history), heldCandidate({ held, holdings }) → { from, asOf, parts }; newestPart(candidates, key, tieTo)
 *
 *   (7.26.0) What is held today (services/HeldToday.js heldTodayOf) adds three candidates: the newest saving record
 *   (savingRecordCandidate, `accumulationTool.history`), the newest check-in (checkInCandidate) and what a 7.26.0 lock was
 *   priced on (pricedCandidate, the document's `pots.from`/`asOf`). A statement typed into the plan (`heldNow.from: 'typed'`)
 *   is a candidate 'typed'. heldCandidatesOf gathers them; heldTiesOf gives the order a tie of months goes in when the two do
 *   not both say when they were written; heldDayOf the day a statement means (the list's saved day while the list is there).
 *
 * Pure: no storage, no clock.
 */
import { proportions as holdingsProportions } from './Holdings.js';
import { holdingsLines, normaliseWrapper, numOrNull } from './HoldingsRecord.js';
import { recordIsaOf } from './SaverReading.js';
import { contractOtherOf, contractRecord } from './ContractWays.js';

/** 'YYYY-MM' / 'YYYY-MM-DD' / a Date / { y, m } → { y, m } (m 1-based), or null. */
export function monthOf(x) {
  if (x instanceof Date) return Number.isFinite(x.getTime()) ? { y: x.getFullYear(), m: x.getMonth() + 1 } : null;
  if (x && typeof x === 'object') return Number.isInteger(x.y) && x.m >= 1 && x.m <= 12 ? { y: x.y, m: x.m } : null;
  const mm = /^(\d{4})-(\d{2})/.exec(String(x == null ? '' : x));
  return mm ? { y: +mm[1], m: +mm[2] } : null;
}
export const monthsBetween = (a, b) => (b.y * 12 + b.m) - (a.y * 12 + a.m);

/**
 * The record the pot comes from, and the month it was entered. A batch (quarterly or annual cadence) saves the same
 * values under each month it covers — some of them still ahead — so the values date from the batch's FIRST month:
 * walk back over consecutive months holding the same pots. Never onto a month filled in later (MonthFill): it carries a
 * later entry's pots by design, so a run of filled-in months is not a batch, and walking onto it dated the pension figure
 * to the first month filled in, months before it was entered.
 */
export function decisionPotRecordOf(history) {
  const recs = (history || []).filter((h) => h && monthOf(h.date)).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!recs.length) return null;
  const same = (a, b) => ['equity', 'bond', 'cash'].every((k) => Math.abs((+a[k] || 0) - (+b[k] || 0)) < 0.5);
  let i = recs.length - 1;
  while (i > 0 && recs[i - 1].filledIn !== true && same(recs[i - 1], recs[i]) && monthsBetween(monthOf(recs[i - 1].date), monthOf(recs[i].date)) === 1) i--;
  return { rec: recs[i], idx: i, recs };
}

/** Sum of the holdings lines in one wrapper with a value, and the date they stand at (the record's, else the latest line's). */
export function wrapperFigure(holdings, wrapper) {
  const lines = holdingsLines(holdings).filter((l) => l && normaliseWrapper(l.wrapper) === wrapper && numOrNull(l.value) != null);
  if (!lines.length) return null;
  const asOf = (holdings && !Array.isArray(holdings) && holdings.updatedAt) || lines.map((l) => l.asOf).filter(Boolean).sort().pop() || null;
  return { value: lines.reduce((t, l) => t + numOrNull(l.value), 0), asOf: asOf ? String(asOf).slice(0, 10) : null };
}

/** The diversifiers among the SIPP lines under What you hold (the tagger's bucket), and their date; null with no SIPP lines. */
export function diversifierFigure(holdings) {
  const sipp = wrapperFigure(holdings, 'SIPP');
  if (!sipp) return null;
  const lines = holdingsLines(holdings).filter((l) => l && normaliseWrapper(l.wrapper) === 'SIPP' && numOrNull(l.value) != null).map((l) => ({ ...l, value: numOrNull(l.value) }));
  return { value: holdingsProportions(lines).bucketValues.diversifiers || 0, asOf: sipp.asOf };
}

/**
 * The ISA of a plan being drawn (the same rule Where you are counts it by): What you hold when it is as new as the latest record
 * that carries a typed ISA (its month or later); else that typed ISA; else What you hold whatever its date; else null.
 * → null | { value, source: 'holdings' | 'record', asOf }
 */
export function drawingIsaOf({ history = null, holdings = null } = {}) {
  const isa = wrapperFigure(holdings, 'ISA');
  const recs = Array.isArray(history) ? history.filter((h) => h && h.date && numOrNull(h.isaBalance) != null) : [];
  const typed = recs.length ? recs.reduce((a, b) => (String(b.date) > String(a.date) ? b : a)) : null;
  const typedAt = typed ? String(typed.date).slice(0, 7) : null;
  const isaNewer = isa && (!typedAt || (monthOf(isa.asOf) != null && monthsBetween(monthOf(typedAt), monthOf(isa.asOf)) >= 0));
  if (isa && isaNewer) return { value: isa.value, source: 'holdings', asOf: isa.asOf };
  if (typed) return { value: +typed.isaBalance, source: 'record', asOf: typedAt };
  if (isa) return { value: isa.value, source: 'holdings', asOf: isa.asOf };
  return null;
}

/**
 * The gold and trend a month record keeps beside its shares, bonds and cash (7.15.0 on, models/Decision.js `byClass.other`): the
 * diversifier sleeve as typed, part of the pension. A contract way's record counts its other holdings itself (contractOtherOf);
 * a record made before 7.15.0, or one that keeps none, gives 0 (What you hold's figure beside it is then read, where there is one).
 */
export function recordSleeveOf(rec) {
  if (!rec || typeof rec !== 'object' || contractRecord(rec)) return 0;
  const v = rec.byClass && typeof rec.byClass === 'object' ? +rec.byClass.other : NaN;
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** THE pension of a month record: equity + bond + cash, a contract way's other holdings, and the record's own gold and trend. */
export function recordPensionOf(rec) {
  if (!rec || typeof rec !== 'object') return 0;
  return (+rec.equity || 0) + (+rec.bond || 0) + (+rec.cash || 0) + contractOtherOf(rec) + recordSleeveOf(rec);
}

export function drawingPensionOf({ history = null, holdings = null, diversifiers = false } = {}) {
  const found = decisionPotRecordOf(history);
  const sipp = wrapperFigure(holdings, 'SIPP');
  const sippMonth = sipp && sipp.value > 0 ? monthOf(sipp.asOf) : null;
  // What you hold wins whenever it is newer than the record (7.12.0: for every plan, not only one holding diversifiers, which
  // the record cannot carry — that plan takes it from the record's own month on, as before)
  const since = found && sippMonth != null ? monthsBetween(monthOf(found.rec.date), sippMonth) : null;
  const holdingsWhole = !!(sipp && sipp.value > 0) && (!found || (since != null && (diversifiers ? since >= 0 : since > 0)));
  if (found && !holdingsWhole) {
    const rec = found.rec;
    return { source: 'record', pension: recordPensionOf(rec), asOf: String(rec.date).slice(0, 7), found };
  }
  if (sipp && sipp.value > 0) return { source: 'holdings', pension: sipp.value, asOf: sipp.asOf, found: null };
  return null;
}

// ---- the pots as last recorded (7.25.1): dated candidates, the newest dated figure wins ----------------------------------

/**
 * The month records as candidates for the pots as last recorded: the pot record (decisionPotRecordOf: the newest, dated from
 * a batch's first month) with its pension (recordPensionOf, and its amounts by class where it holds them) and its taxable
 * account (its own start-of-month balance; else £0 when the record before said it was drawn to nothing, as the Decision tool
 * does not write a £0 balance); and the newest record that holds a typed ISA, with that ISA.
 * @returns {Array<{ from: 'record', asOf: 'YYYY-MM', parts: object }>}
 */
export function monthRecordCandidates(history) {
  const out = [];
  const found = decisionPotRecordOf(history);
  if (found) {
    const rec = found.rec;
    // (7.27.0) a contract way's record keeps its other holdings inside the pension (ContractWays.contractOtherOf): counted in it;
    // a record on a way with a sleeve keeps its gold and trend beside its shares, bonds and cash (recordSleeveOf), counted in it
    // too, as `sleeveIn` (the amount), so no reader adds What you hold's figure for them as well
    const otherIn = contractOtherOf(rec);
    const sleeveIn = recordSleeveOf(rec);
    const parts = { pension: { value: recordPensionOf(rec), ...(rec.byClass && typeof rec.byClass === 'object' ? { byClass: { ...rec.byClass } } : {}), ...(otherIn > 0 ? { otherIn: true } : {}), ...(sleeveIn > 0 ? { sleeveIn } : {}) } };
    if (numOrNull(rec.gia) != null) parts.gia = { value: +rec.gia };
    else {
      const prev = found.recs.slice(0, found.idx).reverse().find((h) => numOrNull(h.gia) != null);
      if (prev && numOrNull(prev.giaBalanceAfter) != null && +prev.giaBalanceAfter <= 1) parts.gia = { value: 0 };
    }
    out.push({ from: 'record', asOf: String(rec.date).slice(0, 7), parts });
  }
  const recs = Array.isArray(history) ? history.filter((h) => h && h.date && numOrNull(h.isaBalance) != null) : [];
  const typed = recs.length ? recs.reduce((a, b) => (String(b.date) > String(a.date) ? b : a)) : null;
  if (typed) out.push({ from: 'record', asOf: String(typed.date).slice(0, 7), parts: { isa: { value: +typed.isaBalance } } });
  return out;
}

const CLASS_KEYS = ['shares', 'bonds', 'cash', 'other'];
const classSum = (c) => CLASS_KEYS.reduce((t, k) => t + (Number.isFinite(+(c && c[k])) ? +c[k] : 0), 0);

/**
 * What you hold as a candidate: the plan's dated statement of what is held (`held`, storage/stated.js heldNowOf: its pension,
 * ISA and taxable account by class, its diversifiers the pension's "other"); for a plan not yet brought up to date (`held`
 * undefined) its saved list, each wrapper with its own date (wrapperFigure). The pension only when above £0; `diversifiers`
 * whenever the pension's lines are there (a plan holding diversifiers adds them to a record's pension). Null with nothing held.
 * The statement's figures are dated as every page has dated the saved list it was written from (the day the list was saved,
 * each wrapper's own: wrapperFigure), while that list is there; its own `asOf` (the latest day a line names) otherwise. The two
 * can differ by days, and a later date can win a month the earlier one ties: so nothing a page says moves (7.25.1).
 * @returns {null | { from: 'holdings', asOf, parts: object }}
 */
export function heldCandidate({ held = undefined, holdings = null } = {}) {
  if (held !== undefined) {
    if (!held || !held.pension || typeof held.pension !== 'object') return null;
    const asOf = held.asOf ? String(held.asOf).slice(0, 10) : null;
    const listed = held.from === 'saved-list';
    const dated = (w) => { const f = listed ? wrapperFigure(holdings, w) : null; return f && f.asOf ? { asOf: f.asOf } : {}; };
    const parts = {};
    const pension = classSum(held.pension);
    // (7.26.0) a statement typed says what the pension holds even when that is nothing; a saved list with no pension line does not
    if (pension > 0 || (held.from === 'typed' && held.asOf)) { parts.pension = { value: pension, byClass: { ...held.pension }, ...dated('SIPP') }; parts.diversifiers = { value: +held.pension.other || 0, ...dated('SIPP') }; }
    if (held.isa && typeof held.isa === 'object') parts.isa = { value: classSum(held.isa), ...dated('ISA') };
    if (held.taxable && typeof held.taxable === 'object') parts.gia = { value: classSum(held.taxable), ...dated('GIA') };
    // (7.26.0) a statement typed into the plan (Settings or the pots page on a plan that has stopped) says so, and when
    const typed = held.from === 'typed';
    const written = typeof held.writtenAt === 'string' && held.writtenAt ? { writtenAt: held.writtenAt } : {};
    // (7.32.0) a statement said on a locked plan keeps the newest month recorded when it was said (heldCandidatesOf reads it)
    const seen = typed && typeof held.lastRecord === 'string' && /^\d{4}-\d{2}$/.test(held.lastRecord) ? { lastRecord: held.lastRecord } : {};
    return Object.keys(parts).length ? { from: typed ? 'typed' : 'holdings', asOf, parts, ...written, ...seen } : null;
  }
  const parts = {};
  const sipp = wrapperFigure(holdings, 'SIPP');
  if (sipp && sipp.value > 0) parts.pension = { value: sipp.value, asOf: sipp.asOf };
  const div = diversifierFigure(holdings);
  if (div) parts.diversifiers = { value: div.value, asOf: div.asOf };
  for (const [key, w] of [['isa', 'ISA'], ['gia', 'GIA']]) { const f = wrapperFigure(holdings, w); if (f) parts[key] = { value: f.value, asOf: f.asOf }; }
  return Object.keys(parts).length ? { from: 'holdings', asOf: null, parts } : null;
}

/**
 * THE rule: of the candidates holding `key`, the newest dated figure wins (by month; a figure with no date loses to any dated
 * one). Two of the same month (7.26.0): when both say the moment they were written (`writtenAt`), the later; otherwise the one
 * first in `tieTo` (a `from`, or a list of them, earliest first; 7.25.1 gave one: 'record' | 'holdings').
 * → { from, asOf, value, part, writtenAt } or null.
 */
export function newestPart(candidates, key, tieTo) {
  const monthKey = (x) => { const m = monthOf(x); return m ? m.y * 12 + m.m : -Infinity; };
  const order = Array.isArray(tieTo) ? tieTo : [tieTo];
  const rank = (from) => { const i = order.indexOf(from); return i < 0 ? order.length : i; };
  const later = (c, best) => {
    if (c.writtenAt && best.writtenAt && c.writtenAt !== best.writtenAt) return String(c.writtenAt) > String(best.writtenAt);
    return rank(c.from) < rank(best.from);
  };
  let best = null, bestAt = -Infinity;
  for (const c of candidates || []) {
    const part = c && c.parts && c.parts[key];
    if (!part) continue;
    const asOf = part.asOf !== undefined ? part.asOf : c.asOf;
    const at = monthKey(asOf);
    const here = { from: c.from, asOf, value: part.value, part, writtenAt: c.writtenAt || null };
    if (!best || at > bestAt || (at === bestAt && later(here, best))) { best = here; bestAt = at; }
  }
  return best;
}

// ---- what is held today (7.26.0): the saver's records, the check-ins, a typed statement, what a lock was priced on --------

/**
 * The newest saving record (accumulationTool.history: the Saving tab's monthly pot, a check-in's pot and a pension typed while
 * saving all land here) as a candidate: its pension, and its ISA when one was typed (SaverReading.recordIsaOf). Its other
 * savings are not the taxable account, so it gives none. Null with no record of a pension.
 * @returns {null | { from: 'saving', asOf: 'YYYY-MM', writtenAt, parts }}
 */
export function savingRecordCandidate(accHistory) {
  const last = (Array.isArray(accHistory) ? accHistory : []).filter((r) => r && monthOf(r.date)).slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).pop() || null;
  if (!last) return null;
  const pension = numOrNull(last.sipp) != null ? numOrNull(last.sipp) : numOrNull(last.total);
  if (pension == null) return null;
  const parts = { pension: { value: pension } };
  const isa = recordIsaOf(last);
  if (isa != null) parts.isa = { value: isa };
  return { from: 'saving', asOf: String(last.date).slice(0, 7), writtenAt: typeof last.recordedAt === 'string' ? last.recordedAt : null, parts };
}

/**
 * The newest check-in (accumulationTool.checkIns, valid ones: a day and a pension) as a candidate: its pension and ISA, dated
 * by its day. Its "other" savings are not the taxable account. Null with none.
 * @returns {null | { from: 'checkIn', asOf: 'YYYY-MM-DD', writtenAt, parts }}
 */
export function checkInCandidate(checkIns) {
  const ok = (c) => c && typeof c === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(c.date)) && c.pot && typeof c.pot === 'object' && Number.isFinite(c.pot.pension);
  const last = (Array.isArray(checkIns) ? checkIns : []).filter(ok).slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).pop() || null;
  if (!last) return null;
  const parts = { pension: { value: +last.pot.pension } };
  if (Number.isFinite(last.pot.isa)) parts.isa = { value: +last.pot.isa };
  return { from: 'checkIn', asOf: String(last.date), writtenAt: typeof last.recordedAt === 'string' ? last.recordedAt : null, parts };
}

/**
 * What a plan document says it was priced on (7.26.0: `pots.from` and `pots.asOf`, written by a lock from now on) as a
 * candidate, dated by the figure it was priced on and written at the lock. Only a document that says a dated source: one
 * written before 7.26.0, or priced on figures typed into the plan, gives none.
 * Its `from` is the source the lock read ('record' | 'saving' | 'checkIn' | 'holdings'), so every page says the same words.
 * @returns {null | { from, asOf, writtenAt, parts, priced: true }}
 */
export function pricedCandidate(doc) {
  const P = doc && doc.pots && typeof doc.pots === 'object' ? doc.pots : null;
  if (!P || !P.from || P.from === 'plan' || !monthOf(P.asOf) || numOrNull(P.sipp) == null) return null;
  const parts = { pension: { value: +P.sipp } };
  if (numOrNull(P.isa) != null) parts.isa = { value: +P.isa };
  if (numOrNull(P.gia) != null) parts.gia = { value: +P.gia };
  return { from: String(P.from), asOf: String(P.asOf), writtenAt: typeof doc.lockedAt === 'string' ? doc.lockedAt : null, parts, priced: true };
}

/**
 * The day a statement of what is held means (7.26.0, settling 7.25.1's two days): while the saved list it was written from is
 * there, the day that list was saved (each wrapper's own: wrapperFigure), as every page has dated it; a statement with no list
 * behind it (typed, or the list since cleared), its own `asOf`. `wrapper` defaults to the pension's.
 */
export function heldDayOf(held, holdings, wrapper = 'SIPP') {
  if (!held || typeof held !== 'object') return null;
  if (held.from === 'saved-list') { const f = wrapperFigure(holdings, wrapper); if (f && f.asOf) return f.asOf; }
  return held.asOf ? String(held.asOf).slice(0, 10) : null;
}

/** The moment a record already there when a statement was said is read as written at: before any statement (an ISO moment sorts after it). */
const SAID_BEFORE = '0000';

/**
 * Every candidate for what is held (7.26.0), in one list: the month records (decisionTool.history), What you hold (`heldNow`:
 * heldCandidate's), and any more the caller has (the saving record, the check-in, what a lock was priced on). On a plan not
 * locked, `recordsWrittenBy` (the moment it was last unlocked) dates the month records as written by then: no month can be
 * recorded on a plan that is not locked, so a figure typed since wins a tie of months with them.
 */
export function heldCandidatesOf({ history = null, heldNow = null, more = [], recordsWrittenBy = null } = {}) {
  // (7.32.0; F1b, here for every reader) a statement said on a locked plan keeps the newest month recorded when it was said
  // (`lastRecord`): a record of that month or before was there already, so the statement, said after it, is the newer figure
  // even in the same month; a record of a later month is newer and is read instead (newestPart: the later `writtenAt` wins a tie)
  const seen = heldNow && heldNow.from === 'typed' && typeof heldNow.lastRecord === 'string' ? heldNow.lastRecord : null;
  const months = monthRecordCandidates(history).map((c) => (recordsWrittenBy ? { ...c, writtenAt: String(recordsWrittenBy) } : c))
    .map((c) => (seen && String(c.asOf || '').slice(0, 7) <= seen ? { ...c, writtenAt: SAID_BEFORE } : c));
  return [...months, ...(heldNow ? [heldNow] : []), ...(Array.isArray(more) ? more.filter(Boolean) : [])];
}

/**
 * The order a tie of months goes in, when the two do not both say when they were written (newestPart): for the pension and the
 * taxable account a month record first (What you hold first on a plan holding diversifiers, which a record does not keep, as
 * 7.25.1), then what a lock was priced on and a typed statement, then the saving record, the check-in and the saved list; for
 * the ISA What you hold first (as 7.25.1), then a typed statement, then the rest in the same order.
 */
export function heldTiesOf(diversifiers) {
  const recordTie = diversifiers ? ['holdings', 'typed', 'record', 'saving', 'checkIn'] : ['record', 'typed', 'saving', 'checkIn', 'holdings'];
  return { recordTie, isaTie: ['holdings', 'typed', 'record', 'saving', 'checkIn'] };
}
