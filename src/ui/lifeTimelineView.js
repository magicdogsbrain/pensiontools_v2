/**
 * The life timeline drawn (7.17.0), from services/LifeTimeline.js lifeTimelineOf: one line of ages, what pays each year
 * above it, each stretch between two marks below it, and the same figures said in words under the picture. Pure: HTML
 * and SVG strings. It reads without colour (each source has its own fill pattern and a word in the key; every mark is
 * numbered and listed) and fits 390px (the drawing is 420 units wide and scales; nothing in it is needed to follow the
 * words below it).
 *
 *   timelineSvg(T, { id, compact })   the picture
 *   timelineKeyHtml(T, { id })        the key: each fill with its words
 *   timelineWordsHtml(T)              the marks, then each stretch, in words
 *   timelineHtml(T, { id, compact })  all three (compact: the Review's — the picture and the marks only)
 */
import { SOURCES, SOURCE_WORDS } from '../services/LifeTimeline.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const gbp = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const gbpK = (v) => { const x = Math.abs(+v || 0); return x >= 1000 ? '£' + Math.round(x / 1000) + 'k' : '£' + Math.round(x); };

/** Each source's fill: a colour and a pattern, so two sources never differ by colour alone. */
const FILL = Object.freeze({
  statePension: { color: '#64748b', pattern: 'solid' },
  finalSalary: { color: '#0d9488', pattern: 'dots' },
  other: { color: '#a16207', pattern: 'cross' },
  outside: { color: '#d97706', pattern: 'diag' },
  pension: { color: '#2563eb', pattern: 'solid' },
  short: { color: '#dc2626', pattern: 'back' },
  working: { color: '#94a3b8', pattern: 'horiz' },
  gone: { color: '#cbd5e1', pattern: 'diag' }
});

function patternsSvg(id) {
  const one = (key) => {
    const f = FILL[key];
    const pid = id + '-' + key;
    if (f.pattern === 'solid') return '';
    const lines = {
      diag: '<path d="M0,6 l6,-6" stroke="' + f.color + '" stroke-width="1.6"/>',
      back: '<path d="M0,0 l6,6" stroke="' + f.color + '" stroke-width="1.6"/>',
      horiz: '<path d="M0,3 h6" stroke="' + f.color + '" stroke-width="1.4"/>',
      cross: '<path d="M0,0 l6,6 M6,0 l-6,6" stroke="' + f.color + '" stroke-width="1"/>',
      dots: '<circle cx="3" cy="3" r="1.4" fill="' + f.color + '"/>'
    }[f.pattern];
    return '<pattern id="' + pid + '" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="' + f.color + '" opacity="0.25"/>' + lines + '</pattern>';
  };
  return '<defs>' + Object.keys(FILL).map(one).join('') + '</defs>';
}
const fillOf = (id, key) => (FILL[key].pattern === 'solid' ? FILL[key].color : 'url(#' + id + '-' + key + ')');

/** The marks numbered in order: { n, m }. Two marks in the same year share the line, not the number. */
export function numberedMarks(T) {
  return (T && Array.isArray(T.marks) ? T.marks : []).map((m, i) => ({ n: i + 1, m }));
}

export function timelineSvg(T, { id = 'lt', compact = false } = {}) {
  if (!T || !T.ok || !T.years.length) return '';
  const W = 420, padL = 36, padR = 10;
  
  const stack = Math.max(1, ...[...T.marks.reduce((m, x) => m.set(x.Y, (m.get(x.Y) || 0) + 1), new Map()).values()]);
  const top = 9 + stack * 14, axisY = top + (compact ? 84 : 120), barTop = top + 2;
  const ys = T.years;
  const Y0 = ys[0].Y, Y1 = Math.max(ys[ys.length - 1].Y + 1, ...T.marks.map((m) => m.Y));
  const span = Math.max(1, Y1 - Y0);
  const colW = (W - padL - padR) / span;
  const x = (Y) => padL + (Y - Y0) * colW;
  const totalOf = (y) => SOURCES.reduce((t, k) => t + (+y[k] || 0), 0) + (+y.short || 0);
  const maxV = Math.max(1, ...ys.filter((y) => y.phase === 'plan').map(totalOf));
  const h = (v) => (Math.max(0, v) / maxV) * (axisY - barTop - 4);
  let out = patternsSvg(id);
  // the bars: each plan year stacked by source; the working years and the years gone as a low band, no figure
  for (const y of ys) {
    const x0 = x(y.Y) + 0.4, w = Math.max(0.8, colW - 0.8);
    if (y.phase === 'working' || y.phase === 'gone' || y.phase === 'before') {
      const key = y.phase === 'gone' ? 'gone' : 'working';
      out += '<rect x="' + x0.toFixed(1) + '" y="' + (axisY - 14) + '" width="' + w.toFixed(1) + '" height="14" fill="' + fillOf(id, key) + '"/>';
      continue;
    }
    let base = axisY;
    for (const k of [...SOURCES, 'short']) {
      const v = +y[k] || 0;
      if (!(v > 0)) continue;
      const hh = h(v);
      base -= hh;
      out += '<rect x="' + x0.toFixed(1) + '" y="' + base.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + hh.toFixed(1) + '" fill="' + fillOf(id, k) + '"/>';
    }
  }
  // the scale: the largest year's total, and the line of ages
  out += '<text x="' + (padL - 4) + '" y="' + (barTop + 6) + '" text-anchor="end" font-size="9" fill="currentColor" opacity=".7">' + gbpK(maxV) + '</text>';
  out += '<line x1="' + padL + '" y1="' + axisY + '" x2="' + (W - padR) + '" y2="' + axisY + '" stroke="currentColor" stroke-width="1.2"/>';
  const step = span > 45 ? 10 : 5;
  for (let Y = Y0; Y <= Y1; Y++) {
    const yr = ys.find((q) => q.Y === Y);
    const age = yr ? yr.age : (ys[ys.length - 1].age + (Y - ys[ys.length - 1].Y));
    if (age % step !== 0) continue;
    out += '<line x1="' + x(Y).toFixed(1) + '" y1="' + axisY + '" x2="' + x(Y).toFixed(1) + '" y2="' + (axisY + 4) + '" stroke="currentColor"/><text x="' + x(Y).toFixed(1) + '" y="' + (axisY + 14) + '" text-anchor="middle" font-size="9" fill="currentColor">' + age + '</text>';
  }
  // the marks: a numbered line each (a partner's dashed), the numbers listed in words below
  const seen = new Map();
  for (const { n, m } of numberedMarks(T)) {
    const mx = x(m.Y) + (m.kind === 'end' ? 0 : 0.5);
    const k = seen.get(m.Y) || 0; seen.set(m.Y, k + 1);
    const by = 9 + k * 14;
    out += '<line x1="' + mx.toFixed(1) + '" y1="' + (by + 7) + '" x2="' + mx.toFixed(1) + '" y2="' + axisY + '" stroke="currentColor" stroke-width="0.8" ' + (m.who === 'partner' ? 'stroke-dasharray="2 2"' : 'stroke-dasharray="4 2"') + ' opacity=".8"/>';
    out += '<circle cx="' + mx.toFixed(1) + '" cy="' + by + '" r="6.5" fill="var(--card,#fff)" stroke="currentColor" stroke-width="0.9"/><text x="' + mx.toFixed(1) + '" y="' + (by + 3.2) + '" text-anchor="middle" font-size="9" font-weight="700" fill="var(--text,#111)">' + n + '</text>';
  }
  // below the line: each stretch with what it needs from the pots a year (full only)
  if (!compact) {
    T.stretches.forEach((st, i) => {
      const x0 = x(st.fromAt ?? st.fromY) + 1, x1 = x(st.toAt ?? st.toY) - 1, yb = axisY + 22 + (i % 2) * 18;
      out += '<path d="M' + x0.toFixed(1) + ',' + (yb - 4) + ' v4 H' + x1.toFixed(1) + ' v-4" fill="none" stroke="currentColor" stroke-width="0.8"/>';
      const label = String.fromCharCode(65 + i) + (x1 - x0 > 46 ? ' ' + gbpK(st.needYear) + '/yr' : '');
      out += '<text x="' + ((x0 + x1) / 2).toFixed(1) + '" y="' + (yb + 10) + '" text-anchor="middle" font-size="8.5" fill="currentColor">' + esc(label) + '</text>';
    });
  }
  const H = axisY + (compact ? 20 : 62);
  const label = 'Your life on one line, from age ' + ys[0].age + ' to ' + T.endAge + ': what pays each year, and the dates that matter. The same is said in words below.';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block;max-width:760px;height:auto;" role="img" aria-label="' + esc(label) + '">' + out + '</svg>';
}

/** The key: each fill shown is named in words. */
export function timelineKeyHtml(T, { id = 'lt' } = {}) {
  if (!T || !T.ok) return '';
  const present = (k) => T.years.some((y) => (k === 'working' ? y.phase === 'working' || y.phase === 'before' : k === 'gone' ? y.phase === 'gone' : y.phase === 'plan' && (+y[k] || 0) > 0));
  const words = { ...SOURCE_WORDS, short: 'Not paid: the money outside your pension runs short', working: T.saving ? 'Working (no figure: your earnings pay)' : 'Not counted in your plan yet', gone: 'Years gone' };
  const keys = ['working', 'gone', ...SOURCES, 'short'].filter(present);
  const sw = (k) => '<svg width="14" height="10" aria-hidden="true" style="vertical-align:middle;margin-right:4px;">' + patternsSvg(id + 'k') + '<rect width="14" height="10" fill="' + fillOf(id + 'k', k) + '" stroke="currentColor" stroke-width="0.4"/></svg>';
  return '<ul class="lt-key" style="list-style:none;padding:0;margin:6px 0;display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;">' + keys.map((k) => '<li>' + sw(k) + esc(words[k]) + '</li>').join('') + '</ul>';
}

const BOUND_WORDS = { today: 'today', yearStart: 'the start of this tax year', stop: 'stopping work', pensionOpens: 'your pension opening', finalSalary: 'your final-salary pension starting', statePension: 'your State Pension starting', end: 'the age your plan is tested to' };
/** A length in years and months: "8 years", "7 years and 4 months", "4 months". */
export const lengthWords = (months) => {
  const y = Math.floor(months / 12), m = Math.round(months - y * 12);
  const ys = y === 1 ? 'one year' : y + ' years', ms = m === 1 ? 'one month' : m + ' months';
  return y && m ? ys + ' and ' + ms : y ? ys : ms;
};
/** A stretch's end in words: "your pension opens (57)", else the age reached in that tax year. */
const boundWords = (b, age) => (b ? BOUND_WORDS[b.kind] + ' (' + b.age + ')' : String(age));

const avg = (st) => (st.even ? '' : 'on average ');
/** One stretch in words: who pays it, a year and in all. */
export function stretchWords(st, i, T) {
  const head = String.fromCharCode(65 + i) + '. From ' + boundWords(st.from, st.fromAge) + ' to ' + boundWords(st.to, st.toAge) + ', ' + lengthWords(st.months) + ': ';
  if (!(st.needAll > 0)) return head + 'what comes in anyway pays it all; nothing is needed from your pots.';
  if (st.closed) {
    let t = head + 'your pension is still closed, so ' + avg(st) + gbp(st.needYear) + ' a year (' + gbp(st.needAll) + ' in all) has to come from ISAs, savings and any lump sums.';
    if (st.short > 0) t += ' The money outside your pension runs short before it opens, so your plan cuts ' + gbp(st.short) + ' (before tax) from these years\' income.';
    return t;
  }
  return head + 'your pots pay ' + avg(st) + gbp(st.needYear) + ' a year (' + gbp(st.needAll) + ' in all)' + (st.comesAnyway > 0 ? ', on top of ' + gbp(st.comesYear != null ? st.comesYear : st.comesAnyway * 12 / st.months) + ' a year that comes in anyway' : '') + '.';
}

export function timelineWordsHtml(T, { compact = false } = {}) {
  if (!T || !T.ok) return '';
  let h = '<ol class="lt-marks" style="margin:6px 0 6px 20px;padding:0;">' + numberedMarks(T).map(({ m }) => '<li>' + esc(m.words) + '</li>').join('') + '</ol>';
  if (compact) return h;
  if (T.stretches.length) {
    h += '<p style="margin:8px 0 4px;"><strong>Each stretch, and what it needs from your pots</strong> (before tax, today\'s money, as your plan stands):</p>';
    h += '<ul style="margin:0 0 6px 20px;padding:0;">' + T.stretches.map((st, i) => '<li>' + esc(stretchWords(st, i, T)) + '</li>').join('') + '</ul>';
  }
  if (T.note2028) h += '<p class="hint">' + esc(T.note2028.words) + '</p>';
  return h;
}

export function timelineHtml(T, { id = 'lt', compact = false } = {}) {
  if (!T) return '';
  if (!T.ok) return '<p class="hint">' + esc(T.why === 'noLength' ? 'Your plan needs a length (Settings) before its life can be drawn on one line.' : 'Your plan needs your age (About you and when, in Settings) before its life can be drawn on one line.') + '</p>';
  return '<div class="lt" data-testid="lifeTimeline">' + timelineSvg(T, { id, compact }) + timelineKeyHtml(T, { id }) + timelineWordsHtml(T, { compact }) + '</div>';
}
