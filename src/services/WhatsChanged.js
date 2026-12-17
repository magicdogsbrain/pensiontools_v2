/**
 * What has changed (7.14.0, the Review; the plan's 7.5): read from the person's own records and dates only. No market feed,
 * no engine, no storage, no clock of its own (`today` comes in). Pure.
 *
 *   potEntriesOf(history)              the dated pot figures of the Decision records, oldest first: a batch (the same pots
 *                                      saved under consecutive months: a quarter or a year recorded at once) is ONE entry,
 *                                      dated from its first month (DrawingPot.decisionPotRecordOf's rule); each entry has
 *                                      { month, pension, isa|null, gia|null, months: [the months it covers], equity, bond,
 *                                      cash (the pension's three parts), strategyId (the way of drawing it was recorded under) }
 *   takenOf(rec, keys)                 what one month's record took out of the pots before tax: from the pension, the ISA
 *                                      and the taxable account, less what went back into the ISA from the pension; with
 *                                      `keys`, only from the pots counted (7.18.0)
 *   potMoveOf({ from, to, taken, paidIn })  the move of the pots split in two: { moved, taken, paidIn, investments } where
 *                                      moved = to − from and investments = moved + taken − paidIn (what the investments did
 *                                      is what is left of the move once the money taken out and paid in is put back)
 *   betweenOf(history, from, to, keys) the money taken in the months [from.month, to.month) and the months in that span with
 *                                      no record (`gaps`): a split is only said when there are none
 *   pricesBetween(fromYm, toYm, { taxYears, assumed })  the rise in prices over the months, from the price rise the person
 *                                      entered for each tax year (the Decision tool's tax-year set-ups), else the plan's own
 *                                      assumption: { factor, pct, entered (months on an entered figure), months }
 *   comingUpOf(items, { today, dismissed })  the next twelve months: the dated items falling after today and no later than
 *                                      the same day a year on, in date order, without those put away for good
 *                                      (`dismissed`: tasks.dismissed's keys); each item keeps its own words
 *   comingUpKeyOf(item)                the key an item is put away under (tasks.js taskKeyOf: 'review.<kind>@<date>')
 */
import { recordPensionOf } from './DrawingPot.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const pad = (n) => String(n).padStart(2, '0');
const ymOf = (s) => { const m = /^(\d{4})-(\d{2})/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2] } : null; };
const ymKey = (p) => p.y + '-' + pad(p.m);
const addMonths = (s, n) => { const p = ymOf(s); if (!p) return null; const t = p.y * 12 + (p.m - 1) + n; return Math.floor(t / 12) + '-' + pad((t % 12) + 1); };
const monthsFrom = (a, b) => { const x = ymOf(a), y = ymOf(b); return x && y ? (y.y - x.y) * 12 + (y.m - x.m) : null; };

/** The pension of a record: the one rule (DrawingPot.recordPensionOf), a contract way's other holdings and a sleeve's gold and trend in it. */
const pensionOf = (r) => recordPensionOf(r);
const samePots = (a, b) => ['equity', 'bond', 'cash'].every((k) => Math.abs((+a[k] || 0) - (+b[k] || 0)) < 0.5);

export function potEntriesOf(history) {
  const recs = (Array.isArray(history) ? history : []).filter((h) => h && ymOf(h.date)).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const out = [];
  for (const r of recs) {
    const m = ymKey(ymOf(r.date));
    const last = out[out.length - 1];
    // a batch: the same pots in the month straight after the entry's last month, never a month filled in later (MonthFill)
    if (last && r.filledIn !== true && last.rec.filledIn !== true && samePots(last.rec, r) && monthsFrom(last.months[last.months.length - 1], m) === 1) {
      last.months.push(m); last.recs.push(r);
      continue;
    }
    out.push({ month: m, rec: r, recs: [r], months: [m], pension: Math.round(pensionOf(r)), isa: num(r.isaBalance), gia: num(r.gia),
      equity: Math.round(+r.equity || 0), bond: Math.round(+r.bond || 0), cash: Math.round(+r.cash || 0), strategyId: r.strategyId || null });
  }
  return out.map(({ rec, ...e }) => e);
}

/**
 * (7.18.0) The months one record covers: a record saved for several months at once (a quarter or a year) is the same pots
 * and the same draws in consecutive months of one tax year. `recs` oldest first; `i` the record's index (the last by default).
 * Returns ['YYYY-MM', …], first to last, ending with that record's month.
 */
export function recordMonthsOf(recs, i = null) {
  const R = Array.isArray(recs) ? recs : [];
  const k = i == null ? R.length - 1 : i;
  const last = R[k];
  if (!last || !ymOf(last.date)) return [];
  const same = (a, b, keys) => keys.every((x) => Math.abs((num(a[x]) || 0) - (num(b[x]) || 0)) < 0.005);
  const months = [ymKey(ymOf(last.date))];
  for (let j = k - 1; j >= 0; j--) {
    const r = R[j];
    if (!r || !ymOf(r.date) || monthsFrom(ymKey(ymOf(r.date)), months[0]) !== 1 || r.taxYear !== last.taxYear
      || !same(r, last, ['equity', 'bond', 'cash']) || !same(r, last, ['sipp', 'isa', 'giaDraw', 'state', 'other'])) break;
    months.unshift(ymKey(ymOf(r.date)));
  }
  return months;
}

/**
 * What one record took out of the pots before tax (a month's draw from the pension, the ISA and the taxable account). With
 * `keys` (the pots counted at both ends: 'pension', 'isa', 'gia'), only what left those pots: an ISA draw is not counted when
 * the ISA's balance is not, and money moved from the pension into the ISA is taken out of the pension unless the ISA is counted.
 */
export function takenOf(rec, keys = null) {
  if (!rec) return 0;
  const has = (k) => !keys || keys.includes(k);
  const out = (has('pension') ? num(rec.sipp) || 0 : 0) + (has('isa') ? num(rec.isa) || 0 : 0) + (has('gia') ? num(rec.giaDraw) || 0 : 0)
    - (has('pension') && has('isa') ? num(rec.recycleNet) || 0 : 0);
  return Math.max(0, out);
}

/** The pots' move split in two. */
export function potMoveOf({ from, to, taken = 0, paidIn = 0 } = {}) {
  const f = num(from), t = num(to);
  if (f == null || t == null) return null;
  const moved = t - f;
  return { from: f, to: t, moved, taken: +taken || 0, paidIn: +paidIn || 0, investments: moved + (+taken || 0) - (+paidIn || 0) };
}

/**
 * The money taken in the months from `from` up to (not including) `to` ('YYYY-MM'), and the months with no record. The month
 * before a record made with "this month's payment has already been made" (its `paidAhead` mark: the record is dated a month on)
 * is recorded by it, never a gap: the person said its payment was made, and it is counted at that record's monthly figure.
 */
export function betweenOf(history, from, to, keys = null) {
  const recs = (Array.isArray(history) ? history : []).filter((h) => h && ymOf(h.date));
  const byMonth = new Map();
  for (const r of recs) { const m = ymKey(ymOf(r.date)); if (!byMonth.has(m)) byMonth.set(m, r); }
  const n = monthsFrom(from, to);
  if (n == null || n < 0) return { taken: 0, months: 0, gaps: [] };
  let taken = 0;
  const gaps = [];
  for (let i = 0; i < n; i++) {
    const m = addMonths(from, i);
    const r = byMonth.get(m);
    const after = r ? null : byMonth.get(addMonths(from, i + 1));
    if (r) taken += takenOf(r, keys);
    else if (after && after.paidAhead === true) taken += takenOf(after, keys);
    else gaps.push(m);
  }
  return { taken: Math.round(taken), months: n, gaps };
}

/** The tax year a month falls in, as the Decision tool keys it ('26/27'): April starts the year. */
const taxYearKeyOfMonth = (s) => { const p = ymOf(s); if (!p) return null; const a = p.m >= 4 ? p.y : p.y - 1; return pad(a % 100) + '/' + pad((a + 1) % 100); };

/** The rise in prices over the months from `fromYm` to `toYm`, a twelfth of each tax year's price rise a month. */
export function pricesBetween(fromYm, toYm, { taxYears = null, assumed = 0.04 } = {}) {
  const n = monthsFrom(fromYm, toYm);
  if (n == null || n <= 0) return { factor: 1, pct: 0, entered: 0, months: 0 };
  const T = taxYears && typeof taxYears === 'object' ? taxYears : {};
  let factor = 1, entered = 0;
  for (let i = 0; i < n; i++) {
    const key = taxYearKeyOfMonth(addMonths(fromYm, i));
    const e = num(T[key] && T[key].cpi);
    const cpi = e != null && e > 0 ? e : assumed;
    if (e != null && e > 0) entered += 1;
    factor *= Math.pow(1 + cpi, 1 / 12);
  }
  return { factor, pct: (factor - 1) * 100, entered, months: n };
}

/** 'YYYY-MM-DD' (a month alone reads as its 1st). */
const dayOfItem = (on) => { const s = String(on || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : /^\d{4}-\d{2}$/.test(s) ? s + '-01' : null; };

/** The key an item is put away under: 'review.<kind>@<date>' (answers/plan/schema.js TASK_KEY). */
export const comingUpKeyOf = (item) => 'review.' + String(item.kind).replace(/[^A-Za-z]/g, '') + '@' + String(item.on).slice(0, 10);

/**
 * The next twelve months. `items`: [{ kind, on: 'YYYY-MM-DD'|'YYYY-MM', ...anything the words need }]; `today`: 'YYYY-MM-DD';
 * `dismissed`: an object whose keys are the items put away. One item per kind and date.
 */
export function comingUpOf(items, { today, dismissed = {} } = {}) {
  const t = dayOfItem(today);
  if (!t) return [];
  const end = (+t.slice(0, 4) + 1) + t.slice(4);
  const seen = new Set();
  const out = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || !it.kind) continue;
    const d = dayOfItem(it.on);
    if (!d || !(d > t) || d > end) continue;
    const item = { ...it, on: d };
    const key = comingUpKeyOf(item);
    if (seen.has(key) || (dismissed && Object.prototype.hasOwnProperty.call(dismissed, key))) continue;
    seen.add(key);
    out.push({ ...item, key });
  }
  return out.sort((a, b) => a.on.localeCompare(b.on) || String(a.kind).localeCompare(String(b.kind)));
}
