/**
 * This period on the page (7.18.0): the block on the Decision Tool's entry page, from services/ThisPeriod.js and the Review's own
 * data and words (src/ui/reviewView.js), so the same fact reads the same in both places. Pure: HTML strings.
 *
 *   thisPeriodHtml(tp)     the block: What has changed, Where you stand, What you can do, and a link to the Review
 *   periodRowWords(row, tp) the words of one row of "What you can do": { title, what, month, chance }
 *
 * Words: tell, never instruct; nothing is chosen for the person. "Falls short", never "fails".
 */
import { monthWords, dayWords } from '../services/Review.js';
import { periodRowsOf } from '../services/ThisPeriod.js';
import { spanWords, bandWords, figuresLead, lastsSentenceOf, lastsHintOf, directionTableOf, oneFuture, chanceText, noRiseWords, levelShareWords } from './reviewView.js';
import { closedShortWords, cannotRowWords } from './fromHereView.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const p = (text, attrs = '') => '<p' + attrs + '>' + esc(text) + '</p>';
const working = (text) => '<p class="hint rv-working" role="status">' + esc(text) + '</p>';
/** The latest record in words: its month, or its months when the same pots were saved for several (a quarter or a year at once). */
const latestWords = (tp) => { const m = tp.latestMonths || []; return m.length > 1 ? monthWords(m[0]) + ' to ' + monthWords(m[m.length - 1]) + ' (the same pots each month)' : monthWords(tp.latest); };
const part = (id, title, html) => '<div class="tp-part" data-tp="' + id + '"><h3>' + esc(title) + '</h3>' + html + '</div>';

/** A record's months in words: "November 2026", or "April 2026 to March 2027" for one saved for several months at once. */
export const recordMonthsWords = (months) => (months.length > 1 ? monthWords(months[0]) + ' to ' + monthWords(months[months.length - 1]) : monthWords(months[0]));
const tookName = (t) => 'your record for ' + recordMonthsWords(t.months);
const aMonth = (t) => (t.months.length > 1 ? ' a month' : '');

/** One row of "What you can do", in words: { title, what, before, after, chance }. */
export function periodRowWords(row, tp) {
  const one = oneFuture(tp);
  const share = (f) => Math.round(f * 100) + '% of your plan\'s amount';
  const money = (v, over = false) => (v != null ? (over ? 'over ' : '') + pounds(v) : '—');
  const before = money(row.before), after = money(row.after);
  // (7.32.0) an amount that cannot be bought: the words the Review and From here say, never "0%"
  const chance = row.chance == null ? (row.id === 'level' && row.level && row.level.below ? '—' : '…') : row.cannot ? cannotRowWords(row.cannot) : chanceText(tp, row.chance);
  const base = { before, after, chance };
  switch (row.id) {
    case 'plan': return { ...base, title: 'Your plan\'s amount, as it stands', what: 'The income your plan sets out this tax year.' + (row.took ? ' ' + tookName(row.took).replace(/^./, (c) => c.toUpperCase()) + ' took this amount' + aMonth(row.took) + '.' : '') };
    case 'setUp': {
      const u = row.setUp;
      const reused = Math.abs(row.f - u.share) > 1e-9;
      return { ...base, title: 'What you set this year up to take', what: 'You set this tax year up ' + (u.onTake ? 'on what you take' : 'on a figure of your own') + ': ' + Math.round(u.share * 100) + '% of what your plan sets out (' + pounds(u.before) + ' of ' + pounds(u.plan) + ' a month before tax).' + (row.took ? ' ' + tookName(row.took).replace(/^./, (c) => c.toUpperCase()) + ' took this amount' + aMonth(row.took) + '.' : '') + ' The chance is for that share kept up every year' + (reused ? ' (the run at ' + Math.round(row.f * 100) + '%, within 1% of it)' : '') + '.' };
    }
    case 'took': {
      const t = row.took;
      const reused = Math.abs(row.f - t.share) > 1e-9;
      return { ...base, title: 'What ' + tookName(t) + ' took' + (t.months.length > 1 ? ', a month' : ''), what: Math.round(t.share * 100) + '% of what your plan set out for that month (' + pounds(t.before) + ' of ' + pounds(t.plan) + ' before tax), with ' + pounds(t.after) + ' reaching you after tax, as recorded. The chance is for that share kept up every year' + (reused ? ' (the run at ' + Math.round(row.f * 100) + '%, within 1% of it)' : '') + '.' };
    }
    case 'typed': {
      const t = row.typed;
      const until = Number.isFinite(+t.untilTaxYear) ? ' until 5 April ' + (+t.untilTaxYear + 1) + ', then your plan’s amounts' : '';
      return { ...base, ...(t.cannot ? { chance: t.cannot } : {}), title: 'What you typed: ' + pounds(t.monthly) + ' a month from your pension', what: 'The same test on what you hold, with ' + pounds(t.monthly) + ' a month before tax taken from your pension' + (t.rises === 'none' ? ', the same in pounds,' : '') + until + '. Nothing is saved until you save the month.' };
    }
    case 'norise': return { ...base, title: 'This year\'s rise skipped', what: noRiseWords(row.noRise) };
    case 'less': return { ...base, title: '10% less', what: 'Every year\'s income 10% lower, from today' + (row.cut ? ': the size of your plan\'s own cut in a slump (' + cutWords(row.cut) + ').' : '.') };
    case 'cut': return { ...base, title: 'Your plan\'s own cut, ' + row.cut.pct + '% less', what: 'Every year\'s income ' + row.cut.pct + '% lower, from today: the full size of the cut your plan makes in a slump (' + cutWords(row.cut) + '). Here it is kept up every year, not only while a slump lasts.' };
    case 'level': {
      const lv = row.level;
      const head = one ? 'The most today\'s figures pay in full' : 'The most at ' + lv.name + ' (' + lv.need + ' futures in 20 paid in full)';
      if (!row.done) return { title: head, what: 'Working…', before: '…', after: '…', chance: '…' };
      if (lv.below) return { title: head, what: one ? 'Today\'s figures do not pay even half your plan\'s amount in full.' : 'Not reached, even at half your plan\'s amount.', before: '—', after: '—', chance: '—' };
      const vs = Math.abs(lv.f - 1) < 0.005 ? 'about the same as your plan\'s amount' : lv.f > 1 ? 'more than your plan\'s amount' : 'less than your plan\'s amount';
      if (lv.above) return { ...base, before: money(row.before, true), after: money(row.after, true), title: head, what: 'More than one and a half times your plan\'s amount: ' + vs + '. ' + levelShareWords(lv, 'your plan\'s amount', { one }) };
      return { ...base, title: head, what: 'Up to ' + share(lv.f) + ': ' + vs + '. ' + levelShareWords(lv, 'your plan\'s amount', { one }) };
    }
    default: return { ...base, title: '', what: '' };
  }
}

/** The rule as the plan states it: "after 3 months in a row below the plan's line it cuts 10% for 12 months, then 20% if the slump lasts". */
function cutWords(c) {
  const after = 'after ' + c.months + (c.months === 1 ? ' month' : ' months') + ' in a row below the plan\'s line it cuts ';
  return after + (c.deeperMonths > 0 ? Math.round(c.pct / 2) + '% for ' + c.deeperMonths + ' months, then ' + c.pct + '% if the slump lasts' : c.pct + '%');
}

function changedPart(tp) {
  const B = tp.base;
  const C = (B && B.changed) || {};
  let h = '';
  if (C.record && C.record.move) {
    const L = spanWords(C.record, 'Between your records for ' + monthWords(C.record.from) + ' and ' + monthWords(C.record.to));
    h += p(L[0], ' class="rv-lead" data-tp-moved="1"') + L.slice(1).map((t) => p(t)).join('');
  } else if (tp.entries === 1) {
    h += p('This is your first record' + (tp.latest ? ' (' + latestWords(tp) + ')' : '') + ', so there is nothing before it to compare with yet.', ' class="rv-lead" data-tp-first="1"');
  }
  const list = (B && B.comingUp) || [];
  if (list.length) h += p(list.length === 1 ? 'In the next twelve months, one date from your plan:' : 'In the next twelve months, ' + list.length + ' dates from your plan:') + '<ul class="rv-list" data-tp-coming="1">' + list.map((it) => '<li><strong>' + esc(dayWords(it.on)) + '.</strong> ' + esc(it.text) + '</li>').join('') + '</ul>';
  else h += p('Nothing from your plan is dated in the next twelve months.');
  return part('changed', 'What has changed', h);
}

function standPart(tp) {
  let h = '';
  if (tp.lastsState === 'failed') h += p(tp.lastsWhy || 'The test could not run on these figures.', ' class="rv-lead"');
  else if (!tp.lasts) h += working('Running the test from today\'s figures…');
  else {
    h += p(lastsSentenceOf(tp), ' class="rv-lead" data-tp-lasts="1"');
    if (tp.lasts.closedShort) h += p(closedShortWords(tp.lasts), ' class="notice" data-tp-closed-short="1"');
    h += p(lastsHintOf(tp), ' class="hint"');
    h += directionTableOf(tp);
    if (tp.entries === 1) h += p('With one record there is no record before this one to set the figure against.', ' class="hint"');
    else if (tp.base && tp.base.locked && !(tp.compare && tp.compare.record) && tp.compare && tp.compare.recordState === 'working') h += working('Running the same test from your record before…');
  }
  const F = figuresLead(tp.base || {});
  if (F) h += p(F, ' data-tp-figures="1"');
  const bw = bandWords(tp.base && tp.base.band);
  if (bw) h += p(bw, ' data-tp-band="' + esc(tp.base.band.where || tp.base.band.verdict) + '"');
  return part('stand', 'Where you stand', h);
}

function canDoPart(tp) {
  if (tp.lastsState === 'failed') return '';
  const rows = periodRowsOf(tp);
  const one = oneFuture(tp);
  const end = tp.lasts ? tp.lasts.endAge : null;
  let h = p('Each row is the same test from today\'s figures with your income changed, and what that does to ' + (one ? 'whether it is paid in full' : 'the chance of being paid in full') + (end != null ? ' to ' + end : '') + '. None is chosen for you: you can keep your plan\'s amount or take another.', ' class="rv-lead"');
  h += '<div class="rv-tablewrap"><table class="rv-table tp-table" data-tp-rows="1"><thead><tr><th>If you took</th><th>A month before tax</th><th>A month after tax</th><th>' + (one ? 'Paid in full?' : 'Chance') + '</th></tr></thead><tbody>'
    + rows.map((r) => { const w = periodRowWords(r, tp); return '<tr data-tp-row="' + esc(r.id === 'level' ? 'level-' + r.level.key : r.id) + '"><td><strong>' + esc(w.title) + '</strong><br><span class="hint">' + esc(w.what) + '</span></td><td>' + esc(w.before) + '</td><td>' + esc(w.after) + '</td><td>' + esc(w.chance) + '</td></tr>'; }).join('')
    + '</tbody></table></div>';
  const Y = tp.base && tp.base.pays && tp.base.pays.year;
  const notes = [];
  if (Y) {
    notes.push('A month is in this tax year\'s money (' + Y.label + '): your plan\'s step for this tax year' + (Y.own ? ', raised with prices as the Decision Tool\'s set-up raises it (you set the year up on a figure of your own), taxed on the bands it was set up with' : Y.setUp ? ' as this tax year was set up on the Decision Tool, taxed on the bands it was set up with' : ', moved up by each tax year\'s price rise since the plan\'s first, taxed on the plan\'s own bands') + '. A record\'s figures are as recorded.');
    if (Y.setUp && Y.payments < 12 && Y.from) notes.push('This tax year pays ' + Y.payments + ' months from ' + monthWords(Y.from) + ', so less tax is due on it than on a full year: a month after tax here is at a full year\'s rate, and your records show what reached you.');
  }
  if (notes.length) h += p(notes.join(' '), ' class="hint" data-tp-money="1"');
  const todo = rows.filter((r) => r.chance == null && !(r.id === 'level' && r.level && r.level.below)).length;
  if (tp.lasts && todo) h += working('Working: ' + (rows.length - todo) + ' of ' + rows.length + ' rows done…');
  return part('cando', 'What you can do', h);
}

export function thisPeriodHtml(tp) {
  if (!tp || !tp.base) return '';
  const head = '<div class="tp-head"><h2>Where you stand</h2><p class="hint">' + esc('Read from ' + (tp.latest ? 'your record for ' + latestWords(tp) : 'your records') + ' and your plan on ' + dayWords(tp.base.today) + '. Nothing here is saved, and the month\'s own figures are not changed by it.') + '</p></div>';
  const link = '<p class="rv-go rv-noprint"><a href="#" data-on-click="reviewGo(\'review\',\'\'); return false;">The whole picture, on the Review &rarr;</a></p>';
  return '<div class="card tp-card" data-this-period="1">' + head + changedPart(tp) + standPart(tp) + canDoPart(tp) + link + '</div>';
}
