/**
 * The pension a plan being drawn holds now (lead4.md D3; step F1): the rule the pension today reads
 * (services/PensionToday.js pensionTodayOf). Where you are, the Review and every test from today's figures read the pots as
 * last recorded (7.25.1, below: PlanDocument.potsAsRecorded): dated candidates, the newest dated figure winning, with What you
 * hold read from the plan's own statement (`heldNow`) where it has one. Where both read the same record and list they name
 * the same pension.
 *
 *   drawingPensionOf({ history, holdings, diversifiers }) → null | {
 *     source  'record' (the newest month record's equity + bond + cash) | 'holdings' (the SIPP lines under What you hold)
 *     pension that figure
 *     asOf    the record's month ('YYYY-MM', dated from a batch's first month) or the holdings' date
 *     found   { rec, idx, recs } of the record read (null when What you hold is read)
 *   }
 *   What you hold wins whenever it is newer than the record (as new, for a plan holding diversifiers the record does not
 *   keep). Null when neither says a pension.
 *
 *   decisionPotRecordOf(history), wrapperFigure(holdings, wrapper), diversifierFigure(holdings), monthOf(x), monthsBetween(a, b)
 *
 *   The pots as last recorded (7.25.1; PlanDocument.potsAsRecorded) are read from DATED CANDIDATES by one rule:
 *   monthRecordCandidates(history), heldCandidate({ held, holdings }) → { from, asOf, parts }; newestPart(candidates, key, tieTo)
 *
 * Pure: no storage, no clock.
 */
import { proportions as holdingsProportions } from './Holdings.js';
import { holdingsLines, normaliseWrapper, numOrNull } from './HoldingsRecord.js';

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
    return { source: 'record', pension: (+rec.equity || 0) + (+rec.bond || 0) + (+rec.cash || 0), asOf: String(rec.date).slice(0, 7), found };
  }
  if (sipp && sipp.value > 0) return { source: 'holdings', pension: sipp.value, asOf: sipp.asOf, found: null };
  return null;
}

// ---- the pots as last recorded (7.25.1): dated candidates, the newest dated figure wins ----------------------------------

/**
 * The month records as candidates for the pots as last recorded: the pot record (decisionPotRecordOf: the newest, dated from
 * a batch's first month) with its pension (equity + bond + cash, and its amounts by class where it holds them) and its taxable
 * account (its own start-of-month balance; else £0 when the record before said it was drawn to nothing, as the Decision tool
 * does not write a £0 balance); and the newest record that holds a typed ISA, with that ISA.
 * @returns {Array<{ from: 'record', asOf: 'YYYY-MM', parts: object }>}
 */
export function monthRecordCandidates(history) {
  const out = [];
  const found = decisionPotRecordOf(history);
  if (found) {
    const rec = found.rec;
    const parts = { pension: { value: (+rec.equity || 0) + (+rec.bond || 0) + (+rec.cash || 0), ...(rec.byClass && typeof rec.byClass === 'object' ? { byClass: { ...rec.byClass } } : {}) } };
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
    if (pension > 0) { parts.pension = { value: pension, byClass: { ...held.pension }, ...dated('SIPP') }; parts.diversifiers = { value: +held.pension.other || 0, ...dated('SIPP') }; }
    if (held.isa && typeof held.isa === 'object') parts.isa = { value: classSum(held.isa), ...dated('ISA') };
    if (held.taxable && typeof held.taxable === 'object') parts.gia = { value: classSum(held.taxable), ...dated('GIA') };
    return Object.keys(parts).length ? { from: 'holdings', asOf, parts } : null;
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
 * one). Two of the same month: the one from `tieTo` ('record' | 'holdings'). → { from, asOf, value, part } or null.
 */
export function newestPart(candidates, key, tieTo) {
  const monthKey = (x) => { const m = monthOf(x); return m ? m.y * 12 + m.m : -Infinity; };
  let best = null, bestAt = -Infinity;
  for (const c of candidates || []) {
    const part = c && c.parts && c.parts[key];
    if (!part) continue;
    const asOf = part.asOf !== undefined ? part.asOf : c.asOf;
    const at = monthKey(asOf);
    if (!best || at > bestAt || (at === bestAt && c.from === tieTo && best.from !== tieTo)) { best = { from: c.from, asOf, value: part.value, part }; bestAt = at; }
  }
  return best;
}
