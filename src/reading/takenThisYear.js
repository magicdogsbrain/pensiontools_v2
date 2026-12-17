/**
 * What has been taken this tax year (7.32.0): ONE reader, from the records, for every page that says it — Monthly Entry,
 * History ("Over the years"), the plan document's "Where you are" and the Review's "Where you are now". Each figure has one
 * meaning and one label (TAKEN_LABELS), and no two figures share a label:
 *
 *   pension          what the pension paid out before tax (the records' `sipp`)
 *   isa, gia         what the ISAs and the ordinary investment account gave (the records' `isa`, `giaDraw`)
 *   recycled         pension money paid back into an ISA to fill the 20% band (`recycleNet`): it moved between two pots
 *   pots             what left the pots: pension + isa + gia − recycled              "From your pots this tax year"
 *   other            other income and the State Pension (the records' `other` and `state`)
 *   income           pots + other                                                   "Income this tax year before tax"
 *
 *   takenThisYearOf(records, { key | year, before? }) → { key, year, label, months, n, pension, isa, gia, recycled, pots,
 *       statePension, otherIncome, other, income }
 *     the records of one tax year ('26/27', or the year it begins), each month once (the first record of a month, as History
 *     reads them); `before` ('YYYY-MM'): only the months before it ("before this month"). Summed to the penny and
 *     rounded only where a page says it, so the pension before this month and this month's add up to the year's.
 *   incomeWords(t)   "Income this tax year before tax: £22,560 (£21,600 from your pots and £960 of other income)."
 *   potsWords(t)     "From your pots this tax year: £21,600 (£20,000 from your pension and £1,600 from your ISAs)."
 *
 * Pure: no storage, no clock (the month arrives as `before`). Nothing is written.
 */
import { taxKeyYear } from '../utils/DateUtils.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? 0 : +v);
const pence = (v) => Math.round(num(v) * 100);   // each month to the penny, as stored; the figures are rounded only where they are said
const YM = /^(\d{4})-(\d{2})/;
const pad = (n) => String(n).padStart(2, '0');

/** The labels, one a figure (Monthly Entry, History, the plan document and the Review say these and no others for them). */
export const TAKEN_LABELS = Object.freeze({
  pensionBefore: 'From your pension this tax year, before this month',
  pots: 'From your pots this tax year',
  potsColumn: 'From your pots',
  income: 'Income this tax year before tax'
});

/** The tax year a month falls in, by the year it begins (April starts it). */
export function taxYearOfMonth(ym) {
  const m = YM.exec(String(ym || ''));
  return m ? (+m[2] >= 4 ? +m[1] : +m[1] - 1) : null;
}
/** 2026 → '26/27' (the Decision tool's key). */
export const keyOfYear = (y) => pad(y % 100) + '/' + pad((y + 1) % 100);
/** '26/27' or '2026/27' → 2026, read by `near` (F1d, DateUtils.taxKeyYear: never 20xx guessed); null when not a key. */
const yearOfKey = (k, near) => { const Y = taxKeyYear(k, near); return Number.isFinite(Y) ? Y : null; };
/** The newest record's year: the year a key of these records is read by (today's when there are none). */
const newestYearOf = (records) => { let y; for (const h of Array.isArray(records) ? records : []) { const v = h && typeof h.date === 'string' ? +h.date.slice(0, 4) : NaN; if (v > 0 && !(v <= y)) y = v; } return y; };

/**
 * The tax year's records, each month once, in date order. A record's tax year is its month's (never its stored `taxYear`
 * alone: a record of a month always belongs to that month's tax year).
 */
function recordsOfYear(records, Y, before) {
  const list = (Array.isArray(records) ? records : []).filter((h) => h && typeof h === 'object' && YM.test(String(h.date || '')))
    .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const seen = new Set();
  const out = [];
  for (const h of list) {
    const m = String(h.date).slice(0, 7);
    if (taxYearOfMonth(m) !== Y || seen.has(m)) continue;
    if (before && m >= before) continue;
    seen.add(m);
    out.push(h);
  }
  return out;
}

export function takenThisYearOf(records, { key = null, year = null, before = null } = {}) {
  const b = typeof before === 'string' && /^\d{4}-\d{2}$/.test(before) ? before : null;
  const Y = year != null ? +year : yearOfKey(key, b ? +b.slice(0, 4) : newestYearOf(records));
  const recs = Number.isFinite(Y) ? recordsOfYear(records, Y, b) : [];
  let pension = 0, isa = 0, gia = 0, recycled = 0, sp = 0, oth = 0;
  for (const h of recs) {
    pension += pence(h.sipp); isa += pence(h.isa); gia += pence(h.giaDraw); recycled += pence(h.recycleNet);
    sp += pence(h.state); oth += pence(h.other);
  }
  const pots = Math.max(0, pension + isa + gia - recycled);
  const P = (v) => v / 100;   // to the penny, so before this month + this month = the year exactly
  return {
    key: Number.isFinite(Y) ? keyOfYear(Y) : null,
    year: Number.isFinite(Y) ? Y + '/' + pad((Y + 1) % 100) : null,
    months: recs.map((h) => String(h.date).slice(0, 7)),
    n: recs.length,
    pension: P(pension), isa: P(isa), gia: P(gia), recycled: P(recycled),
    pots: P(pots),
    statePension: P(sp), otherIncome: P(oth), other: P(sp + oth),
    income: P(pots + sp + oth)
  };
}

const pounds = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const andList = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1] : xs[0] || '');

/** The income sentence's figures in words, without the label: "£22,560 (£21,600 from your pots and £960 of other income)". */
export function incomeFigureWords(t) {
  if (!t) return '';
  if (!(t.other > 0)) return pounds(t.income) + ', all from your pots';
  if (!(t.pots > 0)) return pounds(t.income) + ', all of it other income';
  return pounds(t.income) + ' (' + pounds(t.pots) + ' from your pots and ' + pounds(t.other) + ' of other income)';
}

/** "Income this tax year before tax: £22,560 (£21,600 from your pots and £960 of other income)." */
export function incomeWords(t) {
  return t ? TAKEN_LABELS.income + ': ' + incomeFigureWords(t) + '.' : '';
}

/** "From your pots this tax year: £21,600 (£20,000 from your pension and £1,600 from your ISAs)." With only the pension, no brackets. */
export function potsWords(t) {
  if (!t) return '';
  const parts = [];
  if (t.pension > 0) parts.push(pounds(t.pension) + ' from your pension');
  if (t.isa > 0) parts.push(pounds(t.isa) + ' from your ISAs');
  if (t.gia > 0) parts.push(pounds(t.gia) + ' from your ordinary investment account');
  const back = t.recycled > 0 ? ', less ' + pounds(t.recycled) + ' paid back into your ISA' : '';
  return TAKEN_LABELS.pots + ': ' + pounds(t.pots) + (parts.length > 1 || back ? ' (' + andList(parts) + back + ')' : '') + '.';
}
