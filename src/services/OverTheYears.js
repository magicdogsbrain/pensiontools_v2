/**
 * Over the years (7.18.0, Decision Tool → History): the pots at each record and a row per tax year, read from the records
 * only. No test is run, no market, no storage, no clock of its own. Pure.
 *
 *   overTheYearsOf(history, { log })  → { entries, changes, logged, rows, first, latest, gapNote } | null (no records)
 *     entries   the pots at each record, oldest first (WhatsChanged.potEntriesOf: a quarter or a year recorded at once is one
 *               entry, dated from its first month), each split by where it is held: the pension's shares, bonds and cash,
 *               the ISA and the taxable account (null where the record does not hold that figure)
 *     changes   where the way of drawing changed: [{ at (index of the entry recorded under the new way), from, to }]; only
 *               between two records that both name their way
 *     logged    the changes of the way of drawing or the mix the plan's log keeps (7.19.0), oldest first, each with `at` (the
 *               index of the first entry of its month or later; entries.length when there is none yet)
 *     rows      one per tax year a record starts in (April to March), oldest first:
 *               { taxYear: 2025 (the year it begins), label: '2025/26', from: 'YYYY-MM' (its first record), to: 'YYYY-MM' |
 *               null (the first record after the tax year; null while there is none yet), months (from → to), keys (the
 *               pots both ends hold: 'pension', 'isa', 'gia'), start, end | null, taken, income, investments | null,
 *               gaps: ['YYYY-MM', …] (months between with no record), open (no record after it yet), recordedTo (the last
 *               month an open row counts) }
 *     first, latest   the first and the latest entry
 *
 * The rules (the Review's, WhatsChanged.js):
 *   - a tax year's figures run from its first record to the first record after it ends: the money taken and the income are
 *     the records' in the months from the first up to (not including) that one, so each month is counted in one row only
 *   - the pots compared are those both ends hold; what was taken counts only what left those pots (takenOf with keys)
 *   - what the investments did = end − start + taken (potMoveOf), after charges; said only when no month between lacks a
 *     record (a month with no record has an unknown draw). Records keep what was taken out, not money paid in: any paid in
 *     is in this figure, and the page says so
 *   - an open year (no record after it yet): taken and income over the months recorded so far, its first record's month to
 *     its last, with no end figure and no split
 */
import { potEntriesOf, betweenOf, potMoveOf } from './WhatsChanged.js';
import { takenThisYearOf } from '../reading/takenThisYear.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const pad = (n) => String(n).padStart(2, '0');
const ymOf = (s) => { const m = /^(\d{4})-(\d{2})/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2] } : null; };
const ymKey = (p) => p.y + '-' + pad(p.m);
const addMonths = (s, n) => { const p = ymOf(s); if (!p) return null; const t = p.y * 12 + (p.m - 1) + n; return Math.floor(t / 12) + '-' + pad((t % 12) + 1); };
const monthsFrom = (a, b) => { const x = ymOf(a), y = ymOf(b); return x && y ? (y.y - x.y) * 12 + (y.m - x.m) : null; };
/** The tax year a month falls in, by the year it begins (April starts it). */
export const taxYearOfMonth = (s) => { const p = ymOf(s); return p ? (p.m >= 4 ? p.y : p.y - 1) : null; };
export const taxYearLabelOf = (y) => y + '/' + pad((y + 1) % 100);

/** The pots an entry holds, totalled over `keys`. */
const totalOf = (e, keys) => keys.reduce((t, k) => t + (k === 'pension' ? e.pension : (e[k] || 0)), 0);
const keysBoth = (a, b) => ['pension', ...['isa', 'gia'].filter((k) => a[k] != null && b[k] != null)];

/** The first record of each month (as betweenOf reads them). */
function byMonthOf(history) {
  const map = new Map();
  for (const r of history) { const p = ymOf(r && r.date); if (!p) continue; const m = ymKey(p); if (!map.has(m)) map.set(m, r); }
  return map;
}

/** The income after tax the records show in the months [from, from + n). */
function incomeOver(byMonth, from, n) {
  let t = 0;
  for (let i = 0; i < n; i++) { const r = byMonth.get(addMonths(from, i)); if (r) t += num(r.monthlyNet) || 0; }
  return Math.round(t);
}

/**
 * `log`: the plan's changes of the way of drawing and the mix (WayChange.changesOf, newest first; 7.19.0). Each is placed
 * before the first record of its month or later (at the end when none is yet), oldest first, as `logged`; a change the
 * records show that a logged one explains (the same ways, from and to) is not marked twice.
 */
export function overTheYearsOf(history, { log = [] } = {}) {
  const recs = (Array.isArray(history) ? history : []).filter((h) => h && ymOf(h.date)).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!recs.length) return null;
  const entries = potEntriesOf(recs);
  const byMonth = byMonthOf(recs);
  const lastMonth = ymKey(ymOf(recs[recs.length - 1].date));
  const changes = [];
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1].strategyId, b = entries[i].strategyId;
    if (a && b && a !== b) changes.push({ at: i, from: a, to: b, month: entries[i].month });
  }
  const logged = (Array.isArray(log) ? log : []).slice().reverse().filter((c) => c && (c.way || c.mix) && /^\d{4}-\d{2}/.test(String(c.month || '')))
    .map((c) => { const i = entries.findIndex((e) => e.month >= c.month); return { ...c, at: i < 0 ? entries.length : i }; });
  for (let j = changes.length - 1; j >= 0; j--) if (logged.some((c) => c.way && !c.way.dialsOnly && c.way.from === changes[j].from && c.way.to === changes[j].to)) changes.splice(j, 1);
  const rows = [];
  const years = [...new Set(entries.map((e) => taxYearOfMonth(e.month)))].sort((a, b) => a - b);
  for (const y of years) {
    const startI = entries.findIndex((e) => taxYearOfMonth(e.month) === y);
    const start = entries[startI];
    const nextApril = (y + 1) + '-04';
    const end = entries.find((e) => e.month >= nextApril) || null;
    if (end) {
      const keys = keysBoth(start, end);
      const b = betweenOf(recs, start.month, end.month, keys);
      const from = totalOf(start, keys), to = totalOf(end, keys);
      const move = potMoveOf({ from, to, taken: b.taken, paidIn: 0 });
      rows.push({ taxYear: y, label: taxYearLabelOf(y), from: start.month, to: end.month, months: b.months, keys, start: Math.round(from), end: Math.round(to),
        taken: b.taken, income: incomeOver(byMonth, start.month, b.months), investments: b.gaps.length ? null : Math.round(move.investments), gaps: b.gaps, open: false, recordedTo: null });
    } else {
      // no record after this tax year yet: what the months recorded so far show, its first record to its last
      const keys = ['pension', ...['isa', 'gia'].filter((k) => start[k] != null)];
      const n = monthsFrom(start.month, lastMonth) + 1;
      const b = betweenOf(recs, start.month, addMonths(lastMonth, 1), keys);
      // (7.32.0) what left the pots this tax year by the one reader every page says it with (src/reading/takenThisYear.js): every
      // pot drawn on, so the figure is the one the plan document and the Review say ("From your pots this tax year")
      const tt = takenThisYearOf(recs, { year: y });
      rows.push({ taxYear: y, label: taxYearLabelOf(y), from: start.month, to: null, months: n, keys, start: Math.round(totalOf(start, keys)), end: null,
        taken: tt.pots, income: incomeOver(byMonth, start.month, n), investments: null, gaps: b.gaps, open: true, recordedTo: lastMonth });
    }
  }
  return { entries, changes, logged, rows, first: entries[0], latest: entries[entries.length - 1] };
}
