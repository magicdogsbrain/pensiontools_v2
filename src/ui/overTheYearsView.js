/**
 * Over the years on the page (7.18.0, Decision Tool → History): a picture of the pots at each record, stacked by where they
 * are held, with a mark where the way of drawing changed, and a table with a row per tax year. From services/OverTheYears.js
 * only: read from the records, no test run. Fits a narrow screen (the picture scales, the table scrolls) and never relies on
 * colour alone (each layer has its own pattern, named in the key, and every bar's figures are in a table under the picture).
 *
 *   overTheYearsHtml(o, { names })   o: overTheYearsOf(history); names: strategy id → name
 */
import { monthWords } from '../services/Review.js';
import { changeLineOf } from './wayChangeView.js';
import { TAKEN_LABELS } from '../reading/takenThisYear.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const pounds = (v) => (v == null ? '' : (v < 0 ? '−' : '') + '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB'));
const signed = (v) => (v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + '£' + Math.round(Math.abs(v)).toLocaleString('en-GB'));
const short = (v) => (v >= 1e6 ? '£' + (Math.round(v / 1e5) / 10).toLocaleString('en-GB') + 'm' : v >= 1e3 ? '£' + Math.round(v / 1e3).toLocaleString('en-GB') + 'k' : '£' + Math.round(v));
const monthCount = (n) => n + (n === 1 ? ' month' : ' months');
const p = (text, attrs = '') => '<p' + attrs + '>' + esc(text) + '</p>';

/** The layers, bottom to top: each with its words, colour and pattern (so the picture reads without colour). */
export const LAYERS = Object.freeze([
  { key: 'equity', words: 'Pension: shares', fill: '#2f6fb0', pattern: 'solid' },
  { key: 'bond', words: 'Pension: bonds', fill: '#7fa8d6', pattern: 'hatch' },
  { key: 'cash', words: 'Pension: cash', fill: '#c9d6e3', pattern: 'dots' },
  { key: 'isa', words: 'ISA', fill: '#3d8b5a', pattern: 'cross' },
  { key: 'gia', words: 'Taxable account', fill: '#b98a2e', pattern: 'vert' }
]);

function patternDefs() {
  const d = (id, fill, inner) => '<pattern id="oty-' + id + '" patternUnits="userSpaceOnUse" width="6" height="6"><rect width="6" height="6" fill="' + fill + '"/>' + inner + '</pattern>';
  return '<defs>'
    + d('hatch', '#7fa8d6', '<path d="M0,6 L6,0" stroke="#1d3d5e" stroke-width="1"/>')
    + d('dots', '#c9d6e3', '<circle cx="3" cy="3" r="1.1" fill="#3a4a5a"/>')
    + d('cross', '#3d8b5a', '<path d="M0,0 L6,6 M6,0 L0,6" stroke="#e8f3ec" stroke-width="0.9"/>')
    + d('vert', '#b98a2e', '<path d="M3,0 L3,6" stroke="#4a3810" stroke-width="1.2"/>')
    + '</defs>';
}
const fillOf = (L) => (L.pattern === 'solid' ? L.fill : 'url(#oty-' + L.pattern + ')');

/** The layers a picture shows: the pension's three always, the ISA and taxable account when any record holds them. */
const layersOf = (entries) => LAYERS.filter((L) => ['equity', 'bond', 'cash'].includes(L.key) || entries.some((e) => (e[L.key] || 0) > 0));

function pictureHtml(o, names) {
  const E = o.entries;
  const layers = layersOf(E);
  const W = 640, H = 240, left = 52, right = 8, top = 12, bottom = 28;
  const plotW = W - left - right, plotH = H - top - bottom;
  const totals = E.map((e) => layers.reduce((t, L) => t + Math.max(0, e[L.key] || 0), 0));
  const max = Math.max(1, ...totals);
  const step = (() => { const raw = max / 4; const mag = Math.pow(10, Math.floor(Math.log10(raw))); const n = raw / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag; })();
  const top0 = Math.ceil(max / step) * step;
  const y = (v) => top + plotH - (v / top0) * plotH;
  const slot = plotW / E.length;
  const bw = Math.max(1.5, Math.min(36, slot * 0.72));
  let g = '';
  for (let v = 0; v <= top0 + 1e-6; v += step) g += '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="#ccc" stroke-width="0.6"/><text x="' + (left - 4) + '" y="' + (y(v) + 4).toFixed(1) + '" font-size="10" text-anchor="end" fill="currentColor">' + esc(short(v)) + '</text>';
  let bars = '';
  E.forEach((e, i) => {
    const x = left + slot * i + (slot - bw) / 2;
    let acc = 0;
    for (const L of layers) {
      const v = Math.max(0, e[L.key] || 0);
      if (v <= 0) continue;
      const y1 = y(acc + v), y0 = y(acc);
      bars += '<rect x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0.5, y0 - y1).toFixed(1) + '" fill="' + fillOf(L) + '" stroke="#fff" stroke-width="0.3"><title>' + esc(monthWords(e.month) + ', ' + L.words + ': ' + pounds(v)) + '</title></rect>';
      acc += v;
    }
  });
  // the way of drawing changed: a dashed line before the first record under the new way; a change the plan's log keeps
  // (7.19.0) the same, named for what changed
  let marks = '';
  const allMarks = [...o.changes.map((c) => ({ at: c.at, label: 'way changed' })), ...(o.logged || []).map((c) => ({ at: c.at, label: c.way && c.mix ? 'way and mix changed' : c.way ? 'way changed' : 'mix changed' }))];
  for (const c of allMarks) {
    const x = Math.min(left + slot * c.at, W - right - 1);
    marks += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + top + '" y2="' + (top + plotH) + '" stroke="currentColor" stroke-width="1.4" stroke-dasharray="4 3"/><text x="' + (x > W - 90 ? x - 3 : x + 3).toFixed(1) + '" y="' + (top + 10) + '" font-size="10" text-anchor="' + (x > W - 90 ? 'end' : 'start') + '" fill="currentColor">' + esc(c.label) + '</text>';
  }
  // the month under the first, the last and a few between
  const every = Math.max(1, Math.ceil(E.length / 5));
  let labels = '';
  E.forEach((e, i) => { if (i % every === 0 || i === E.length - 1) { if (i !== E.length - 1 && E.length - 1 - i < every / 2) return; labels += '<text x="' + (left + slot * i + slot / 2).toFixed(1) + '" y="' + (H - 10) + '" font-size="10" text-anchor="middle" fill="currentColor">' + esc(shortMonth(e.month)) + '</text>'; } });
  const desc = 'Your pots at each of your ' + E.length + ' records, from ' + monthWords(E[0].month) + ' to ' + monthWords(E[E.length - 1].month) + ', stacked by where they are held.';
  const svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(desc) + '" style="max-width:100%;height:auto;display:block;">' + patternDefs() + g + bars + marks + labels + '</svg>';
  const key = '<ul class="oty-key">' + layers.map((L) => '<li><svg width="14" height="14" aria-hidden="true"><rect width="14" height="14" fill="' + fillOf(L) + '" stroke="#555" stroke-width="0.6"/></svg> ' + esc(L.words) + '</li>').join('')
    + (allMarks.length ? '<li><svg width="14" height="14" aria-hidden="true"><line x1="7" x2="7" y1="0" y2="14" stroke="currentColor" stroke-width="1.4" stroke-dasharray="4 3"/></svg> ' + ((o.logged || []).some((c) => c.mix) ? 'The way of drawing or your mix changed' : 'The way of drawing changed') + '</li>' : '') + '</ul>';
  const loggedWords = loggedHtml(o, names);
  const changeWords = o.changes.map((c) => 'From your record for ' + monthWords(c.month) + ' the way of drawing is ' + (names[c.to] || 'another way') + ' (before it, ' + (names[c.from] || 'another way') + ').');
  const head = ['Record', ...layers.map((L) => L.words), 'Total'];
  const rows = E.map((e, i) => '<tr><td>' + esc(monthWords(e.month) + (e.months.length > 1 ? ' (with ' + monthsAfter(e.months.length - 1) + ')' : '')) + '</td>' + layers.map((L) => '<td>' + esc(e[L.key] == null ? '—' : pounds(e[L.key])) + '</td>').join('') + '<td>' + esc(pounds(totals[i])) + '</td></tr>');
  const figures = '<details class="oty-figures"><summary>The figures in the picture</summary><div class="rv-tablewrap"><table class="rv-table"><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div></details>';
  return '<div class="rv-chart oty-chart">' + svg + '</div>' + key + changeWords.map((t) => p(t, ' class="hint" data-oty-change="1"')).join('') + loggedWords + figures;
}

/** The changes the plan's log keeps (7.19.0), newest first, in words: '' when none. */
function loggedHtml(o, names) {
  const logged = (o.logged || []).slice().reverse();
  // a change counts under the lock it was made under (WayChange.countsUnderLock): those made before the plan was last
  // unlocked are listed apart, as what they are
  const now = logged.filter((c) => c.current !== false), before = logged.filter((c) => c.current === false);
  const list = (cs, attrs) => '<ul class="hint"' + attrs + '>' + cs.map((c) => '<li>' + esc(changeLineOf(c, names)) + '</li>').join('') + '</ul>';
  return (now.length ? '<p class="hint" data-oty-logged="1">' + esc(now.length === 1 ? 'The change made since the plan was locked:' : 'The changes made since the plan was locked, newest first:') + '</p>' + list(now, ' data-oty-logged-list="1"') : '')
    + (before.length ? '<p class="hint" data-oty-logged-before="1">' + esc(before.length === 1 ? 'A change made before the plan was last unlocked:' : 'Changes made before the plan was last unlocked, newest first:') + '</p>' + list(before, ' data-oty-logged-before-list="1"') : '');
}

/** The months recorded at once after a record's own: "the month after it", "the 3 months after it". */
const monthsAfter = (n) => (n === 1 ? 'the month after it' : 'the ' + n + ' months after it');

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortMonth = (s) => { const m = /^(\d{4})-(\d{2})/.exec(String(s || '')); return m ? MON[+m[2] - 1] + ' ' + m[1].slice(2) : ''; };

/** The pots a row compares, in words: "your pension", "your pension and ISA". */
const keysWords = (keys) => { const w = keys.map((k) => (k === 'pension' ? 'pension' : k === 'isa' ? 'ISA' : 'taxable account')); return 'your ' + (w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0]); };

function rowSpanWords(r) {
  const aprilToApril = r.from.slice(5, 7) === '04' && r.to && r.to === (r.taxYear + 1) + '-04';
  if (r.open) return (r.from === r.recordedTo ? monthWords(r.from) : 'From ' + monthWords(r.from) + ' to ' + monthWords(r.recordedTo)) + ', the months recorded';
  if (aprilToApril) return null;
  return 'From ' + monthWords(r.from) + ' to ' + monthWords(r.to) + ' (' + r.months + (r.months === 1 ? ' month' : ' months') + ')';
}

function tableHtml(o) {
  const rows = o.rows;
  const anyIsa = rows.some((r) => r.keys.length > 1);
  const body = rows.map((r) => {
    const sp = rowSpanWords(r);
    const inv = r.investments != null ? signed(r.investments) : '—';
    return '<tr data-oty-row="' + esc(r.label) + '"><td><strong>' + esc(r.label) + '</strong>' + (sp ? '<br><span class="hint">' + esc(sp) + '</span>' : '') + (anyIsa ? '<br><span class="hint">' + esc(keysWords(r.keys)) + '</span>' : '') + '</td>'
      + '<td>' + esc(pounds(r.start)) + '</td><td>' + esc(r.end == null ? '—' : pounds(r.end)) + '</td><td>' + esc(pounds(r.taken)) + '</td><td>' + esc(inv) + '</td><td>' + esc(pounds(r.income)) + '</td></tr>';
  }).join('');
  const notes = [];
  notes.push('Each tax year runs from its first record to the first record after it ends, so every month is counted once. Pots are as you recorded them, not adjusted for prices. From your pots is what left the pots before tax (your pension, and any ISA or ordinary investment account you drew on); income is what reached you after tax, as recorded.');
  notes.push('What the investments did is the change in the pots with what was taken put back, after charges. Your records keep what was taken out, not money paid in, so anything you paid in is counted in that figure.');
  const withGaps = rows.filter((r) => !r.open && r.gaps.length);
  if (withGaps.length) notes.push('A dash under what the investments did means a month between had no record, so what was taken that month is not known' + (withGaps.length === 1 ? ' (' + withGaps[0].label + ': ' + withGaps[0].gaps.map(monthWords).join(', ') + ').' : '.'));
  if (rows.some((r) => r.open)) notes.push('The latest tax year has no record after it yet, so it has no end figure and no split: what left your pots and its income are for the months recorded' + (rows.find((r) => r.open).gaps.length ? ', with ' + monthCount(rows.find((r) => r.open).gaps.length) + ' unrecorded.' : '.'));
  return '<div class="rv-tablewrap"><table class="rv-table oty-table" data-oty-table="1"><thead><tr><th>Tax year</th><th>Pots at start</th><th>Pots at end</th><th>' + esc(TAKEN_LABELS.potsColumn) + '</th><th>What the investments did</th><th>Income after tax</th></tr></thead><tbody>' + body + '</tbody></table></div>'
    + notes.map((t) => p(t, ' class="hint"')).join('');
}

export function overTheYearsHtml(o, { names = {} } = {}) {
  if (!o || !o.entries.length) return '';
  const head = '<h3>Over the years</h3>';
  const first = o.first, latest = o.latest;
  if (o.entries.length === 1) {
    return '<div class="card oty-card" data-over-the-years="1">' + head + p('You have one record so far (' + monthWords(first.month) + (first.months.length > 1 ? ' and ' + monthsAfter(first.months.length - 1) + ', recorded at once' : '') + '), so there is nothing to compare yet. As you record more, your pots at each record and each tax year\'s figures will show here.', ' class="rv-lead" data-oty-one="1"') + loggedHtml(o, names) + '</div>';
  }
  const keys = ['pension', ...['isa', 'gia'].filter((k) => first[k] != null && latest[k] != null)];
  const tot = (e) => keys.reduce((t, k) => t + (k === 'pension' ? e.pension : e[k] || 0), 0);
  const lead = 'From your first record (' + monthWords(first.month) + ') to your latest (' + monthWords(latest.month) + '), ' + keysWords(keys) + ' went from ' + pounds(tot(first)) + ' to ' + pounds(tot(latest)) + ', as recorded.';
  return '<div class="card oty-card" data-over-the-years="1">' + head + p(lead, ' class="rv-lead" data-oty-lead="1"') + pictureHtml(o, names) + '<h4>Each tax year</h4>' + tableHtml(o) + '</div>';
}
