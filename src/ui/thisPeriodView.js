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
import { spanWords, bandWords, figuresLead, lastsSentenceOf, lastsHintOf, directionTableOf, oneFuture, chanceText, noRiseWords } from './reviewView.js';
import { closedShortWords } from './fromHereView.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const p = (text, attrs = '') => '<p' + attrs + '>' + esc(text) + '</p>';
const working = (text) => '<p class="hint rv-working" role="status">' + esc(text) + '</p>';
/** The latest record in words: its month, or its months when the same pots were saved for several (a quarter or a year at once). */
const latestWords = (tp) => { const m = tp.latestMonths || []; return m.length > 1 ? monthWords(m[0]) + ' to ' + monthWords(m[m.length - 1]) + ' (the same pots each month)' : monthWords(tp.latest); };
const part = (id, title, html) => '<div class="tp-part" data-tp="' + id + '"><h3>' + esc(title) + '</h3>' + html + '</div>';

/** One row of "What you can do", in words. */
export function periodRowWords(row, tp) {
  const one = oneFuture(tp);
  const share = (f) => Math.round(f * 100) + '% of your plan\'s amount';
  const step = tp.base && tp.base.pays && tp.base.pays.started ? 'this year\'s step' : 'the first step';
  const monthText = row.month != null ? pounds(row.month) : '—';
  const chance = row.chance == null ? (row.id === 'level' && row.level && row.level.below ? '—' : '…') : chanceText(tp, row.chance);
  switch (row.id) {
    case 'plan': return { title: 'Your plan\'s amount, as it stands', what: 'The income your plan sets out, ' + step + '.', month: monthText, chance };
    case 'norise': return { title: 'This year\'s rise skipped', what: noRiseWords(row.noRise), month: monthText, chance };
    case 'less': return { title: '10% less', what: 'Every year\'s income 10% lower, from today' + (row.cut ? ': the size of your plan\'s own cut in a slump (' + cutWords(row.cut) + ').' : '.'), month: monthText, chance };
    case 'cut': return { title: 'Your plan\'s own cut, ' + row.cut.pct + '% less', what: 'Every year\'s income ' + row.cut.pct + '% lower, from today: the full size of the cut your plan makes in a slump (' + cutWords(row.cut) + '). Here it is kept up every year, not only while a slump lasts.', month: monthText, chance };
    case 'level': {
      const lv = row.level;
      const head = one ? 'The most today\'s figures pay in full' : 'The most at ' + lv.name + ' (' + lv.need + ' futures in 20 paid in full)';
      if (!row.done) return { title: head, what: 'Working…', month: '…', chance: '…' };
      if (lv.below) return { title: head, what: one ? 'Today\'s figures do not pay even half your plan\'s amount in full.' : 'Not reached, even at half your plan\'s amount.', month: '—', chance: '—' };
      const vs = Math.abs(lv.f - 1) < 0.005 ? 'about the same as your plan\'s amount' : lv.f > 1 ? 'more than your plan\'s amount' : 'less than your plan\'s amount';
      if (lv.above) return { title: head, what: 'More than one and a half times your plan\'s amount: ' + vs + '.', month: 'over ' + monthText, chance };
      return { title: head, what: 'Up to ' + share(lv.f) + ' (to the nearest 2%): ' + vs + '.', month: monthText, chance };
    }
    default: return { title: '', what: '', month: monthText, chance };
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
  h += '<div class="rv-tablewrap"><table class="rv-table tp-table" data-tp-rows="1"><thead><tr><th>If you took</th><th>A month after tax</th><th>' + (one ? 'Paid in full?' : 'Chance') + '</th></tr></thead><tbody>'
    + rows.map((r) => { const w = periodRowWords(r, tp); return '<tr data-tp-row="' + esc(r.id === 'level' ? 'level-' + r.level.key : r.id) + '"><td><strong>' + esc(w.title) + '</strong><br><span class="hint">' + esc(w.what) + '</span></td><td>' + esc(w.month) + '</td><td>' + esc(w.chance) + '</td></tr>'; }).join('')
    + '</tbody></table></div>';
  const P = tp.base && tp.base.pays;
  const notes = [];
  if (P && P.stored != null) notes.push('A month after tax is ' + (P.started ? 'this year\'s step' : 'the first step') + ' of your plan, on the plan\'s own tax bands' + (P.started && tp.base.firstTaxYearLabel ? ', in the prices of the plan\'s first year (' + tp.base.firstTaxYearLabel + ')' : ', in today\'s money') + '.');
  if (P && P.record && P.record.net > 0) notes.push('Your record for ' + monthWords(P.record.month) + ': ' + pounds(P.record.net) + ' reached you after tax.');
  if (notes.length) h += p(notes.join(' '), ' class="hint"');
  const todo = rows.filter((r) => r.chance == null && !(r.id === 'level' && r.level && r.level.below)).length;
  if (tp.lasts && todo) h += working('Working: ' + (rows.length - todo) + ' of ' + rows.length + ' rows done…');
  return part('cando', 'What you can do', h);
}

export function thisPeriodHtml(tp) {
  if (!tp || !tp.base) return '';
  const head = '<div class="tp-head"><h2>This period</h2><p class="hint">' + esc('Read from ' + (tp.latest ? 'your record for ' + latestWords(tp) : 'your records') + ' and your plan on ' + dayWords(tp.base.today) + '. Nothing here is saved, and the month\'s own figures are not changed by it.') + '</p></div>';
  const link = '<p class="rv-go rv-noprint"><a href="#" data-on-click="reviewGo(\'review\',\'\'); return false;">The whole picture, on the Review &rarr;</a></p>';
  return '<div class="card tp-card" data-this-period="1">' + head + changedPart(tp) + standPart(tp) + canDoPart(tp) + link + '</div>';
}
