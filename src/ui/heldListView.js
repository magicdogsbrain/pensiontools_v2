/**
 * What you hold, line by line, on screen (holdings as held): the person's own list (`scenario.holdings`) shown again on Moving —
 * by account, each line's name, kind, class, nominal or units, value and date, each gilt with the tax years it pays (read by
 * src/reading/heldGilts.js) — and the Review's folded copy of it. Changing it is the existing paste and line edits (the shell's
 * pasteHoldings, updHolding, removeHolding, addHoldingLine, keepHoldingFor): the same on a locked plan, as it is what is held,
 * never the plan. No fund, share or gilt is suggested and no order is worked out. Pure: HTML strings.
 *
 *   heldListHtml(rec, L, { locked, dismissed })   Moving's section; `L` heldListOf's reading (or null), `rec` the list
 *   heldListFoldedHtml(L, rec)                     the Review's folded copy, with the way to Moving
 *   giltPaysWords(g)                               a gilt's years in words: "2031/32 (from September) and 2032/33"
 */
import { holdingsCardHtml } from './components/TransitionView.js';
import { COUNT_AS } from '../services/HoldingsRecord.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const ty = (Y) => Y + '/' + String(+Y + 1).slice(2);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');

export const HELD_LIST_TITLE = 'What you hold, line by line';
export const HELD_LIST_LEAD = 'Your own list of what you hold, by account. Where your plan is tested on what you hold, each gilt here is counted for what it pays and when; the record you keep each month still gives the totals for cash, shares and other holdings.';
export const HELD_LIST_NONE = 'You have no list of what you hold, line by line. A list lets the test count each gilt for the years it pays, rather than assume your gilts are your plan’s ladder. You can paste one from your platform or add lines.';
export const HELD_LIST_LOCKED = 'Your plan is locked. This list is what you hold, not the plan: changing it changes no setting of the plan.';
/** The words for how a line is counted (HoldingsRecord.COUNT_AS), as the choice offers them. */
export const COUNT_AS_CHOICE = Object.freeze({ shares: 'Like shares in the world as a whole', singleCompany: 'Like one company’s shares', veryVolatile: 'Very volatile', gold: 'Like gold' });
const KIND_WORDS = { gilt: 'Gilt', cash: 'Cash', fund: 'Fund' };
const BUCKET_WORDS = { shares: 'Shares', bonds: 'Bonds', cash: 'Cash', diversifiers: 'Gold and trend' };

/** A gilt's years in words (see the header). */
export function giltPaysWords(g) {
  if (!g) return '';
  if (g.status === 'beyond') return 'ends ' + dayWords(g.ends) + ', after your plan: counted at its value, money left at the end';
  if (g.status === 'ended') return 'ended ' + dayWords(g.ends) + ': counted at its value with your other bonds';
  if (g.status === 'unmatched') return 'not found on the public list of gilts: counted at its value with your other bonds';
  // counted with the cash for the cash years from the start of the test: the words say so, and what pays before it ends
  if (g.status === 'cashYears') return 'a fixed-interest gilt ending before your plan’s first rung year: counted with your cash for the years before your first gilt pays; it ends on ' + dayWords(g.ends) + ', and payments before that day come from what else you hold';
  const red = [...new Set((g.from || []).filter((f) => f.kind === 'redeemed').map((f) => f.year))];
  const yrs = red.map(ty);
  const which = yrs.length <= 1 ? (yrs[0] || '') : yrs.slice(0, -1).join(', ') + ' and ' + yrs[yrs.length - 1];
  const why = g.keptFor ? ' (the years you said)' : g.countsFor && g.countsFor.why === 'firstRung' ? ' (your plan’s first rung year: your plan set cash aside for the years before it)' : '';
  return 'ends ' + dayWords(g.ends) + '; what it repays counts for ' + which + why + ', and above that year’s need is kept as cash for the years after; its interest, in the years it is paid';
}

/** The list as a read-only table, by account. */
function listTableHtml(rec, L) {
  const lines = Array.isArray(rec && rec.lines) ? rec.lines : [];
  const gilts = new Map(((L && L.gilts) || []).map((g) => [g.index, g]));
  const others = new Map(((L && L.others && L.others.lines) || []).map((o) => [o.index, o]));
  const accountOf = (l) => (String((l && l.wrapper) || 'SIPP').toUpperCase() === 'SIPP' ? (l.account || 'Pension') : String(l.wrapper).toUpperCase());
  const order = [...new Set(lines.map(accountOf))];
  let h = '';
  for (const acc of order) {
    const rows = lines.map((l, i) => ({ l, i })).filter((x) => accountOf(x.l) === acc);
    const sum = rows.reduce((t, x) => t + (gilts.has(x.i) ? gilts.get(x.i).valueToday : Math.max(0, +x.l.value || 0)), 0);
    // its gilts are counted at the public list's prices, not the platform's: said with the total, so it is not read as a second
    // figure for the same pension beside a record's
    const atOurs = rows.some((x) => gilts.has(x.i) && gilts.get(x.i).nominal) && L && L.pricesAsOf ? ' (its gilts at the gilt prices we hold, ' + dayWords(L.pricesAsOf) + ')' : '';
    h += '<div class="section-title" style="font-size:13px;margin-top:8px;">' + esc(acc) + ' <span class="hint">' + gbp(sum) + esc(atOurs) + '</span></div>';
    h += '<div class="table-scroll-container"><table data-held-list-account="' + esc(acc) + '"><thead><tr><th>Name</th><th>Kind</th><th>Counted as</th><th>Nominal or units</th><th>Value</th><th>As of</th></tr></thead><tbody>';
    for (const { l, i } of rows) {
      const g = gilts.get(i), o = others.get(i);
      // one company's shares are a share, not a fund
      const kind = g ? (g.type === 'conventional' ? 'Gilt (fixed)' : g.type === 'indexLinked' ? 'Gilt (index-linked)' : 'Gilt') : l.kind !== 'cash' && l.countAs === 'singleCompany' ? 'Share' : KIND_WORDS[l.kind] || 'Fund';
      const as = g ? esc(giltPaysWords(g)) : o ? esc(o.countAs && COUNT_AS_CHOICE[o.countAs] ? COUNT_AS_CHOICE[o.countAs] + (o.said ? ' (you said)' : '') : BUCKET_WORDS[o.bucket] || '') : '';
      const value = g ? g.valueToday : +l.value || 0;
      h += '<tr data-held-line="' + i + '"><td>' + esc(l.name || l.ticker || '') + '</td><td>' + esc(kind) + '</td><td>' + as + '</td><td>' + (g && g.nominal ? n0(g.nominal) + ' nominal' : l.units != null ? n0(l.units) : '—') + '</td><td>' + gbp(value) + '</td><td>' + esc(dayWords(l.asOf) || '—') + '</td></tr>';
    }
    h += '</tbody></table></div>';
  }
  return h;
}

/** Moving's section (see the header). */
export function heldListHtml(rec, L, { locked = false } = {}) {
  const lines = Array.isArray(rec && rec.lines) ? rec.lines : [];
  let h = '<div class="settings-section" id="mvHeldList" data-held-list="1"><div class="section-title">' + esc(HELD_LIST_TITLE) + '</div>';
  if (!lines.length) {
    h += '<p class="hint" data-held-list-none="1">' + esc(HELD_LIST_NONE) + '</p>';
  } else {
    h += '<p class="hint" style="margin:0 0 6px;">' + esc(HELD_LIST_LEAD) + (rec.updatedAt ? ' Recorded ' + esc(dayWords(rec.updatedAt)) + '.' : '') + '</p>';
    if (L && L.gilts && L.gilts.length) h += '<p class="hint" style="margin:0 0 6px;">' + esc('A gilt pays its interest in the years it is paid. What it repays counts for the first tax year that starts after it ends, and never for a year before your plan’s first rung year, which your plan set cash aside for; what it repays above that year’s need is kept as cash for the years after. Where you said which tax years a gilt is for, it pays those.') + '</p>';
    h += listTableHtml(rec, L);
    if (L && L.accounts && L.accounts.length) h += '<p class="hint">' + esc('Every pension account here counts as your pension.') + '</p>';
  }
  if (locked) h += '<p class="hint">' + esc(HELD_LIST_LOCKED) + '</p>';
  // the existing editor: paste, a line's boxes, Remove, Add (the shell's handlers); a gilt's "For which tax years?" box
  const giltIdx = new Set(((L && L.gilts) || []).map((g) => g.index));
  h += '<details style="margin-top:8px;" data-held-list-edit="1"><summary style="cursor:pointer;font-size:13px;">' + (lines.length ? 'Change the list' : 'Add a list') + '</summary>'
    + holdingsCardHtml({ holdings: rec, keep: { held: true, at: giltIdx, summary: false, help: 'Leave it empty and it counts for the first tax year that starts after it ends.' }, asHeld: { countAs: COUNT_AS, words: COUNT_AS_CHOICE, gilts: giltIdx } }) + '</details>';
  return h + '</div>';
}

/** The Review's folded copy (see the header). '' with no list. */
export function heldListFoldedHtml(L, rec) {
  const lines = Array.isArray(rec && rec.lines) ? rec.lines : [];
  if (!lines.length) return '';
  return '<details class="rv-held-list" data-rv-held-list="1"><summary>Your list of what you hold (' + lines.length + ' line' + (lines.length === 1 ? '' : 's') + ')</summary>' + listTableHtml(rec, L)
    + '<p class="rv-noprint"><a href="#" data-on-click="openHeldList(); return false;">Your list on Moving, where it can be changed</a></p></details>';
}
