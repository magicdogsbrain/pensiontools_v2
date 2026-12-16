/**
 * "From here" (7.13.0): what the page says about the years left, from services/FromHere.js's data. Pure: HTML strings.
 *
 *   fromHereHtml(d)                    the answer: the count, when futures fell short, the years paid, the still-going
 *                                      line, what is left, real history
 *   fromHereLadderHtml(rows, { done }) the five amounts and the chance at each (filled in as the runs finish)
 *
 * Charts never rely on colour alone: every bar and line has its words beside it.
 */
import { pctText, CHANCE_BARS, leftText } from '../services/OneAnswer.js';
import { barChartSvg, lineChartSvg } from './lineChart.js';
import { money } from '../reading/format.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');
const d1 = (v) => (Math.round((+v || 0) * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymWords = (ym) => { const m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
const yrs = (n) => n0(n) + (Math.round(n) === 1 ? ' year' : ' years');

/**
 * "19.4 of the 20 years": when any future falls short, as many decimals as it takes for the figure to differ from the full
 * length (28.97 of the 29 years, never "29 of the 29"); when none does, "all 20 years".
 */
export function yearsPaidWords(d) {
  const N = d.years;
  if (!d.short) return 'all ' + yrs(N);
  const v = Number.isFinite(+d.yearsPaidExact) ? +d.yearsPaidExact : +d.yearsPaid;
  for (let dp = 1; dp <= 4; dp++) {
    const f = Math.pow(10, dp), x = Math.round(v * f) / f;   // the fewest decimals at which it is not the full length
    if (x < N) return x.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) + ' of the ' + N + ' years';
  }
  return 'just under ' + N + ' of the ' + N + ' years';
}

/** The one sentence: "Of 1,000 futures, 873 pay in full for all 20 years; 127 fall short." */
export function countSentenceOf(d) {
  const all = d.years === 1 ? 'the 1 year' : 'all ' + d.years + ' years';
  if (!d.short) return 'Of ' + n0(d.futures) + ' futures, every one pays in full for ' + all + '.';
  if (!d.full) return 'Of ' + n0(d.futures) + ' futures, none pays in full for ' + all + '; every one falls short.';
  return 'Of ' + n0(d.futures) + ' futures, ' + n0(d.full) + ' pay in full for ' + all + '; ' + n0(d.short) + ' fall short.';
}

/**
 * Beside the count, for a plan whose closed years leave income unpaid: how much a year and in which years (the plan home's
 * words), and that the count is of the pension not running out — so "paid in full" is never said of those years unread.
 */
export function closedShortWords(d) {
  const c = d && d.closedShort;
  if (!c) return '';
  return 'Before ' + c.age + ' your plan can’t take money from your pension, and your other savings run short by £' + Math.round(c.amount).toLocaleString('en-GB')
    + ' a year in ' + c.years + ': this count is of your pension not running out, so it does not count that unpaid income as falling short.';
}

/**
 * (7.26.2) When the futures that fell short did so, said once for the Review and "From here" (`d`: FromHere.fromHereOf). On a
 * plan still saving whose way is bought at the stop, the futures whose own pots when work stops cannot buy it are said apart
 * (`timing.bought`, FutureTiming.boughtShortOf): they never draw from the way, so they are not said to have lasted 0 years,
 * nor counted in "half of them" or in the average. `review`: the Review's own lead ("When they fall short: …").
 */
export function shortTimingWords(d, { review = false } = {}) {
  const t = d.timing;
  const b = t && t.bought;
  if (!b) {
    return (review ? 'When they fall short: the earliest at age ' + t.ages.earliest + '; ' : 'The earliest fell short at age ' + t.ages.earliest + '; ')
      + 'half of them had fallen short by age ' + t.ages.middle + '. The futures that fell short lasted ' + d1(t.meanLasted) + ' years on average.';
  }
  const cannot = (review ? 'When they fall short: in ' + n0(b.cannot) + ' of them' : 'In ' + n0(b.cannot) + ' of the futures that fell short')
    + ', the pots when work stops are not enough to buy this way of drawing, so nothing is bought and ' + (b.cannot === 1 ? 'it counts' : 'they count') + ' as short from the start, at ' + d.startAge + '.';
  const later = b.short > 0
    ? ' The other ' + n0(b.short) + ' bought it and fell short later: the earliest at age ' + b.ages.earliest + '; half of them had fallen short by age ' + b.ages.middle + '. They lasted ' + d1(b.meanLasted) + ' years on average.'
    : ' Every future whose pots buy it pays in full.';
  return cannot + later;
}

const section = (title, body) => '<div style="margin-top:14px;"><div class="section-title" style="font-size:13px;">' + esc(title) + '</div>' + body + '</div>';

/**
 * A test with one future (a way of drawing that pays fixed sums, as a gilt ladder; 7.14.0, the Review's words): paid in full
 * or not, never "1 futures" or a share of them.
 */
function oneFutureHtml(d) {
  const sentence = d.short ? 'From these figures the plan falls short at age ' + d.timing.ages.earliest + ', before ' + d.endAge + '.' : 'From these figures the plan pays in full for all ' + yrs(d.years) + ', to age ' + d.endAge + '.';
  let h = '<p style="font-size:16px;margin:4px 0 6px;" data-fh-count="1"><strong>' + esc(sentence) + '</strong></p>';
  if (d.closedShort) h += '<p class="notice" style="margin:4px 0;" data-fh-closed-short="1">' + esc(closedShortWords(d)) + '</p>';
  h += '<p class="hint" style="margin:0;" data-fh-one="1">This way of drawing pays fixed sums, so the test has one future, not a range: it is paid in full or it is not. From age ' + d.startAge + ' to ' + d.endAge + '.</p>';
  if (d.left) h += section('Left at the end, today\'s money', '<p style="margin:0;" data-fh-left="1">About ' + esc(leftText(d.left.middle)) + ' is left at ' + d.endAge + ' (the test has one future).</p>');
  return h;
}

export function fromHereHtml(d) {
  if (!d) return '';
  const age = (y) => d.startAge + y;
  let h = '<div class="card" data-from-here="1"><h2>From here: the next ' + yrs(d.years) + ' <span class="hint" style="font-weight:normal;font-size:13px;">— a what-if, nothing is saved</span></h2>';
  if (d.futures === 1) return h + oneFutureHtml(d) + '<div id="fromHereLadder" data-fh-ladder="1"></div></div>';
  h += '<p style="font-size:16px;margin:4px 0 6px;" data-fh-count="1"><strong>' + esc(countSentenceOf(d)) + '</strong></p>';
  if (d.closedShort) h += '<p class="notice" style="margin:4px 0;" data-fh-closed-short="1">' + esc(closedShortWords(d)) + '</p>';
  h += '<p class="hint" style="margin:0;">That is ' + pctText(d.chance, 1, CHANCE_BARS) + ' of the futures, from age ' + d.startAge + ' to ' + d.endAge + '.</p>';
  // 2: when the ones that fell short did so
  if (d.short > 0) {
    const t = d.timing;
    const marks = [{ at: t.earliest, word: 'earliest' }];
    if (t.middle !== t.earliest) marks.push({ at: t.middle, word: 'half by here' });
    const svg = barChartSvg(t.byYear, {
      xLabel: (i) => 'Age ' + age(i), marks,
      tip: (v, i) => n0(v) + (v === 1 ? ' future' : ' futures') + ' first fell short in the year from age ' + age(i),
      label: 'When the futures that fell short first did so, year by year'
    });
    h += section('When the ones that fell short did so',
      '<p class="hint" style="margin:0 0 4px;">Each bar counts the futures that first ' + (d.cut ? 'cut the income' : 'ran out') + ' in that year. ' + esc(shortTimingWords(d)) + '</p>'
      + '<div class="machine-scroll" data-fh-bars="1">' + svg + '</div>');
  }
  // 3: the years paid
  h += section('Years paid in full', '<p style="margin:0;" data-fh-years="1"><strong>' + esc(yearsPaidWords(d)) + '</strong> paid in full, on average across the futures (' + pctText(d.coverage) + ' of the years funded).</p>');
  // 4: still going
  const sg = lineChartSvg(d.stillGoing, { pct: true, valueFmt: (v) => pctText(v, 1, CHANCE_BARS), xLabel: (i) => 'Age ' + age(i),
    tip: (v, i) => 'Age ' + age(i) + ': ' + pctText(v, 1, CHANCE_BARS) + ' of futures still going', label: 'Chance your plan is still going, year by year' });
  h += section('Chance your plan is still going, year by year', '<p class="hint" style="margin:0 0 4px;">100% today, ' + pctText(d.chance, 1, CHANCE_BARS) + ' at age ' + d.endAge + '.</p><div class="machine-scroll" data-fh-still="1">' + sg + '</div>');
  // 5: left at the end
  if (d.left) {
    h += section('Left at the end, today\'s money', '<div class="keynums" data-fh-left="1">'
      + '<div class="keynum"><div class="kn-val">' + esc(leftText(d.left.low)) + '</div><div class="kn-label">low: 1 future in 10 ends with less</div></div>'
      + '<div class="keynum"><div class="kn-val">' + esc(leftText(d.left.middle)) + '</div><div class="kn-label">middle</div></div>'
      + '<div class="keynum"><div class="kn-val">' + esc(leftText(d.left.high)) + '</div><div class="kn-label">high: 1 future in 10 ends with more</div></div></div>');
  }
  // 6: real history
  if (d.history) {
    const hs = d.history;
    const range = hs.fromYm && hs.toYm ? ' (the market data runs from ' + ymWords(hs.fromYm) + ' to ' + ymWords(hs.toYm) + ')' : '';
    let p = 'Of the ' + n0(hs.stretches) + ' real ' + d.years + '-year stretches of market history' + range + ', ' + (hs.short ? n0(hs.short) + ' fell short' : 'none fell short') + '.';
    if (hs.worstYears.length) p += ' The worst starting years: ' + hs.worstYears.join(', ') + '.';
    h += section('In real history', '<p style="margin:0;" data-fh-history="1">' + esc(p) + '</p>');
  }
  h += '<div id="fromHereLadder" data-fh-ladder="1"></div>';
  return h + '</div>';
}

/**
 * Why a run gave no answer, for a row of a table: 'cost' when the way buys its income at the start and that costs more than
 * the pots (the engine's reason says what it costs), else 'failed'. A row then says so in words: it is never shown as 0%.
 */
export const cannotOf = (r) => (/\bcosts?\b/.test(String((r && r.reason) || '')) ? 'cost' : 'failed');
/** A row whose run gave no answer, in words. */
export const cannotRowWords = (why) => (why === 'cost' ? 'Cannot be bought on these figures' : 'Could not be tested');

/**
 * The five amounts and the chance each pays in full for the whole stretch. `rows`: [{ pc, amount, chance|null }] in the
 * ladder's order; a row still running has chance null; a row whose run gave no answer carries `cannot` and says so in words,
 * never 0%. `amountWords(row)` says the amount (a year after tax, or the steps scaled).
 */
export function fromHereLadderHtml(rows, { done = 0, total = 5, amountWords = (r) => money(r.amount) + ' a year', one = false } = {}) {
  if (!Array.isArray(rows) || !rows.length) return '';
  const working = done < total ? '<p class="hint" style="margin:0 0 4px;" data-fh-working="1">Working: ' + done + ' of ' + total + ' runs done…</p>' : '';
  return '<div style="margin-top:14px;"><div class="section-title" style="font-size:13px;">Other amounts, the same test</div>' + working
    + '<div class="table-scroll-container"><table><thead><tr><th>Amount</th><th>' + (one ? 'Paid in full?' : 'Chance of being paid in full for every year') + '</th></tr></thead><tbody>'
    + rows.map((r) => '<tr' + (r.pc === 0 ? ' style="font-weight:700;"' : '') + ' data-fh-row="' + r.pc + '"><td>' + esc(amountWords(r)) + (r.pc === 0 ? ' (as asked)' : ' (' + (r.pc > 0 ? '+' : '') + r.pc + '%)') + '</td><td>' + (r.chance == null ? '…' : r.cannot ? esc(cannotRowWords(r.cannot)) : one ? (r.chance >= 99.95 ? 'Paid in full' : 'Falls short') : pctText(r.chance, 1, CHANCE_BARS)) + '</td></tr>').join('')
    + '</tbody></table></div></div>';
}
