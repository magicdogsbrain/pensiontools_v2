/**
 * "From here" (7.13.0): what the page says about the years left, from services/FromHere.js's data. Pure: HTML strings.
 *
 *   fromHereHtml(d)                    the answer: the count, when futures fell short, the years paid, the still-going
 *                                      line, what is left, real history
 *   fromHereLadderHtml(rows, { done }) the five amounts and the chance at each (filled in as the runs finish)
 *   fromHereTryRowsOf(tries)           "What you can try" as data: each try's own reading in the table's five columns
 *   fromHereTryHtml(rows, { done })    that table (filled in as the runs finish)
 *
 * Charts never rely on colour alone: every bar and line has its words beside it.
 */
import { pctText, CHANCE_BARS, leftText, chancePct } from '../services/OneAnswer.js';
import { barChartSvg, lineChartSvg } from './lineChart.js';
import { money } from '../reading/format.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');
const d1 = (v) => (Math.round((+v || 0) * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });
/** "1 year" / "2.5 years" (F9: never "1 years"). */
const yearsOf = (v) => { const t = d1(v); return t + (t === '1' ? ' year' : ' years'); };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymWords = (ym) => { const m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
const yrs = (n) => n0(n) + (Math.round(n) === 1 ? ' year' : ' years');

/**
 * "19.4 of the 20 years": when any future falls short, as many decimals as it takes for the figure to differ from the full
 * length (28.97 of the 29 years, never "29 of the 29"); when none does, "all 20 years".
 */
/**
 * (the note list, C) "all 20 years", and one year as one: "the 1 year". ONE helper for the words every page says a whole run's
 * years with ("pays in full for …"): the Review, From here and the held count read it.
 */
export const allYearsWords = (n) => (Math.round(+n) === 1 ? 'the 1 year' : 'all ' + yrs(n));

export function yearsPaidWords(d) {
  const N = d.years;
  if (!d.short) return allYearsWords(N);
  const v = Number.isFinite(+d.yearsPaidExact) ? +d.yearsPaidExact : +d.yearsPaid;
  for (let dp = 1; dp <= 4; dp++) {
    const f = Math.pow(10, dp), x = Math.round(v * f) / f;   // the fewest decimals at which it is not the full length
    if (x < N) return x.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) + ' of the ' + yrs(N);
  }
  return 'just under ' + N + ' of the ' + yrs(N);
}

/**
 * The one sentence: "Of 1,000 futures, 873 pay in full for all 20 years; 127 fall short." (7.36.0, 7.39.0) A plan whose years
 * before the pension opens leave income unpaid (`closedShort`) pays no future in full, and its count says so (stressTest
 * closedYearsCount): then, leaving those years aside, how many the way's own test pays to the end from the pension and how
 * many fall short later (`aside`, FromHere). closedShortWords says which years and how much.
 */
export function countSentenceOf(d) {
  const later = laterWords(d);
  return countOnlyOf(d) + (later ? ' ' + later : '');
}

function countOnlyOf(d) {
  const all = allYearsWords(d.years);
  if (d.closedShort) {
    const A = d.aside || null;
    const head = 'Of ' + n0(d.futures) + ' futures, none pays in full for ' + all + ', as none pays the years before your pension opens in full.';
    if (!A) return head;
    const kept = !A.short ? 'every one keeps' : !A.full ? 'none keeps' : n0(A.full) + (A.full === 1 ? ' keeps' : ' keep');
    return head + ' Leaving those years aside, ' + kept + ' paying from your pension to the end' + (A.short ? '; ' + n0(A.short) + (A.short === 1 ? ' falls' : ' fall') + ' short later' : '') + '.';
  }
  if (!d.short) return 'Of ' + n0(d.futures) + ' futures, every one pays in full for ' + all + '.';
  if (!d.full) return 'Of ' + n0(d.futures) + ' futures, none pays in full for ' + all + '; every one falls short.';
  // one future is said as one: "1 pays in full", "1 falls short"
  return 'Of ' + n0(d.futures) + ' futures, ' + n0(d.full) + (d.full === 1 ? ' pays' : ' pay') + ' in full for ' + all + '; ' + n0(d.short) + (d.short === 1 ? ' falls' : ' fall') + ' short.';
}

/**
 * A test with one future (a way of drawing that pays fixed sums): the plan pays in full or falls short, in ONE set of words for
 * every page that says it ("the plan pays in full for all 28 years, to age 92." / "the plan falls short at age 88, before 92."),
 * then, where a year's own money ran short and money held for later years paid it, the one sentence that says so (laterWords).
 * Each page puts its own lead before it ("From these figures", "On what you hold today", …).
 */
export function oneFutureWords(d) {
  const s = d.short ? 'the plan falls short at age ' + d.timing.ages.earliest + ', before ' + d.endAge + '.' : 'the plan pays in full for ' + allYearsWords(d.years) + ', to age ' + d.endAge + '.';
  const later = laterWords(d);
  return s + (later ? ' ' + later : '');
}

const LATER_PAID = 'a year’s own money ran short and money held for later years paid it';
const LATER_TAIL = 'The test counts that year as paid; it leaves less for the later years.';
/**
 * (a gilt ladder tested on what is held) After the count, ONE sentence where a year's own money ran short and money held for later
 * years paid it (FromHere.laterOf, `d.later`): of the futures that pay in full, how many, the first age and the most taken early
 * in the middle one; where none that pays in full did, of those that fall short. '' when no future did. Said once, here, for
 * every page that gives the count (countSentenceOf, oneFutureWords).
 */
export function laterWords(d) {
  const L = d && d.later;
  if (!L || !L.full || !L.short) return '';
  const G = L.full.n > 0 ? L.full : L.short.n > 0 ? L.short : null;
  if (!G) return '';
  const pays = G === L.full;
  const at = (one) => (one ? 'at age ' + G.firstAge + ', ' + poundsOf(G.peak) + ' at most' : 'first at age ' + G.firstAge + ', ' + poundsOf(G.peak) + ' at most in the middle one');
  if (d.futures === 1) {
    return pays ? 'At age ' + G.firstAge + ' ' + LATER_PAID + ', ' + poundsOf(G.peak) + ' at most. ' + LATER_TAIL
      : 'From age ' + G.firstAge + ' ' + LATER_PAID + ', ' + poundsOf(G.peak) + ' at most, until a year nothing held could pay.';
  }
  // who: the group, said as the count says it ("that pay in full", "that fall short"; on a plan whose years before the pension
  // opens are short, "that keep paying from your pension")
  const F = G.of, k = G.n;
  const what = pays ? (L.aside ? (F === 1 ? 'keeps paying from your pension' : 'keep paying from your pension') : (F === 1 ? 'pays in full' : 'pay in full')) : (F === 1 ? 'falls short' : 'fall short');
  const whole = F === d.futures;
  const lead = k === F
    ? (F === 1 ? 'In the one that ' + what : whole ? (F === 2 ? 'In both' : 'In every one') : (F === 2 ? 'In both that ' : 'In all ' + n0(F) + ' that ') + what)
    : 'In ' + n0(k) + ' of ' + (whole ? 'them' : 'the ' + n0(F) + ' that ' + what);
  return pays ? lead + ', ' + LATER_PAID + ': ' + at(k === 1) + '. ' + LATER_TAIL
    : lead + ', ' + LATER_PAID + ' until a year nothing held could pay: ' + at(k === 1) + '.';
}

/**
 * Beside the count, for a plan whose closed years leave income unpaid: the one sentence (PensionLock.closedYearsWords, carried
 * as `closedShort.words`): which tax years are not paid in full, by about how much a month, and when the plan first takes from
 * the pension. '' otherwise.
 */
export function closedShortWords(d) {
  const c = d && d.closedShort;
  return c && c.words ? c.words : '';
}

/**
 * (7.26.2) When the futures that fell short did so, said once for the Review and "From here" (`d`: FromHere.fromHereOf). On a
 * plan still saving whose way is bought at the stop, the futures whose own pots when work stops cannot buy it are said apart
 * (`timing.bought`, FutureTiming.boughtShortOf): they never draw from the way, so they are not said to have lasted 0 years,
 * nor counted in "half of them" or in the average. `review`: the Review's own lead ("When they fall short: …").
 */
export function shortTimingWords(d, { review = false } = {}) {
  const t = d.timing;
  // (7.39.0) years before the pension opens that are short: every future first falls short in the first of them, alike
  if (d.closedShort && d.short === d.futures && t.earliest === t.middle) {
    return (review ? 'When they fall short: every one' : 'Every one') + ' first falls short at age ' + t.ages.earliest + ', the first year before your pension opens that your other savings cannot pay in full.';
  }
  const b = t && t.bought;
  if (!b) {
    return (review ? 'When they fall short: the earliest at age ' + t.ages.earliest + '; ' : 'The earliest fell short at age ' + t.ages.earliest + '; ')
      + 'half of them had fallen short by age ' + t.ages.middle + '. The futures that fell short lasted ' + yearsOf(t.meanLasted) + ' on average.';
  }
  const cannot = (review ? 'When they fall short: in ' + n0(b.cannot) + ' of them' : 'In ' + n0(b.cannot) + ' of the futures that fell short')
    + ', the pots when work stops are not enough to buy this way of drawing, so nothing is bought and ' + (b.cannot === 1 ? 'it counts' : 'they count') + ' as short from the start, at ' + d.startAge + '.';
  const later = b.short > 0
    ? ' The other ' + n0(b.short) + ' bought it and fell short later: the earliest at age ' + b.ages.earliest + '; half of them had fallen short by age ' + b.ages.middle + '. They lasted ' + yearsOf(b.meanLasted) + ' on average.'
    : ' Every future whose pots buy it pays in full.';
  return cannot + later;
}

const taxYearText = (Y) => Y + '/' + String(Y + 1).slice(2);
const poundsOf = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const SHARE_WORDS = [[0.1, 'a tenth'], [0.2, 'a fifth'], [0.25, 'a quarter'], [1 / 3, 'a third'], [0.5, 'half'], [2 / 3, 'two thirds'], [0.75, 'three quarters']];
/** A share in plain words: "about a quarter", "about 37%", "all", "under 1%". */
export function shareWords(x) {
  const v = Math.max(0, +x || 0);
  if (v >= 0.995) return 'all';
  if (v < 0.01) return 'under 1%';
  const near = SHARE_WORDS.find(([f]) => Math.abs(v - f) <= 0.015);
  return 'about ' + (near ? near[1] : Math.round(v * 100) + '%');
}
const between = (y) => (y.from === y.to ? 'in ' + taxYearText(y.from) : 'between ' + taxYearText(y.from) + ' and ' + taxYearText(y.to));

/** One group's words: those paid in full again (`back`), or those that stay short (`stay`). `who` leads it ("120 are"). */
function backWords(g, who, one) {
  const m = g.middle;
  const inOne = one || g.n === 1 ? '' : ' in the middle one';
  if (g.only != null) return who.lead + ' short only in ' + taxYearText(g.only) + ', by ' + poundsOf(m.total) + inOne + ' (' + shareWords(m.asked > 0 ? m.total / m.asked : 0) + ' of that year’s income from the pension); every other year is paid in full.';
  const yrs = m.years === 1 ? 'the one year it is short' : 'the ' + m.years + ' years it is short';
  return who.lead + ' short in some years ' + between(g.years) + ' and then paid in full again to the end: ' + poundsOf(m.total) + ' in all' + inOne + ' (' + shareWords(m.asked > 0 ? m.total / m.asked : 0) + ' of the income from the pension in ' + yrs + ').';
}
function stayWords(g, who, one) {
  const m = g.middle;
  const each = m.years > 0 ? m.total / m.years : 0;
  return who.first + ' ' + between(g.years) + ' and ' + who.stay + ' short to the end: ' + (one || g.n === 1 ? '' : 'in the middle one, ') + 'about ' + poundsOf(each) + ' a year is not paid (' + shareWords(m.asked > 0 ? m.total / m.asked : 0) + ' of the income from the pension in those years).';
}

/**
 * (7.32.0) How short the futures that fall short are, in today's money, from the run's own figures (FromHere.howShortOf): the
 * ones short in some years and then paid in full again, apart from the ones that run short and stay short. '' when the run does
 * not report it, or none falls short. Said once for the Review, From here and the Stress tester.
 */
export function howShortWords(d) {
  const H = d && d.howShort;
  if (!H || (!H.back && !H.stay)) return '';
  if (d.futures === 1) {
    if (H.back) return backWords(H.back, { lead: 'It is' }, true);
    return stayWords(H.stay, { first: 'It first falls short', stay: 'stays' }, true);
  }
  const S = (H.back ? H.back.n : 0) + (H.stay ? H.stay.n : 0);
  const both = H.back && H.stay;
  const are = (n) => (n === 1 ? 'is' : 'are');
  const parts = [];
  // (7.35.0) on a way bought at the stop, the futures that bought it and fell short later (shortTimingWords says them, and the
  // ones that could not buy it, beside this): the two make the count of the futures that fall short
  const B = d.timing && d.timing.bought;
  const intro = B
    ? (S === 1 ? 'The one future that bought it and fell short later ' : 'Of the ' + n0(S) + ' futures that bought it and fell short later, ')
    : (S === 1 ? 'The one future that falls short ' : 'Of the ' + n0(S) + ' futures that fall short, ');
  const all = S === 2 ? 'both' : 'all';
  if (H.back) {
    const lead = S === 1 ? intro + 'is' : intro + (both ? n0(H.back.n) + ' ' + are(H.back.n) : all + ' are');
    parts.push(backWords(H.back, { lead }, S === 1));
  }
  if (H.stay) {
    const n = H.stay.n;
    const first = both ? n0(n) + (n === 1 ? ' first falls short' : ' first fall short') : S === 1 ? intro + 'first falls short' : intro + all + ' first fall short';
    parts.push(stayWords(H.stay, { first, stay: n === 1 ? 'stays' : 'stay' }, S === 1));
  }
  return parts.join(' ');
}

const section = (title, body) => '<div style="margin-top:14px;"><div class="section-title" style="font-size:13px;">' + esc(title) + '</div>' + body + '</div>';

/**
 * A test with one future (a way of drawing that pays fixed sums, as a gilt ladder; 7.14.0, the Review's words): paid in full
 * or not, never "1 futures" or a share of them.
 */
function oneFutureHtml(d) {
  const sentence = 'From these figures ' + oneFutureWords(d);
  let h = '<p style="font-size:16px;margin:4px 0 6px;" data-fh-count="1"><strong>' + esc(sentence) + '</strong></p>';
  if (d.closedShort) h += '<p class="notice" style="margin:4px 0;" data-fh-closed-short="1">' + esc(closedShortWords(d)) + '</p>';
  { const hs = howShortWords(d); if (hs) h += '<p style="margin:0 0 6px;" data-fh-how-short="1">' + esc(hs) + '</p>'; }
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
  h += '<p class="hint" style="margin:0;">That is ' + chancePct(d.chance) + ' of the futures, from age ' + d.startAge + ' to ' + d.endAge + '.</p>';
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
      + (howShortWords(d) ? '<p style="margin:0 0 4px;" data-fh-how-short="1">' + esc(howShortWords(d)) + '</p>' : '')
      + '<div class="machine-scroll" data-fh-bars="1">' + svg + '</div>');
  }
  // 3: the years paid
  h += section('Years paid in full', '<p style="margin:0;" data-fh-years="1"><strong>' + esc(yearsPaidWords(d)) + '</strong> paid in full, on average across the futures (' + pctText(d.coverage) + ' of the years funded).</p>');
  // 4: still going
  const sg = lineChartSvg(d.stillGoing, { pct: true, valueFmt: (v) => chancePct(v), xLabel: (i) => 'Age ' + age(i),
    tip: (v, i) => 'Age ' + age(i) + ': ' + chancePct(v) + ' of futures still going', label: 'Chance your plan is still going, year by year' });
  h += section('Chance your plan is still going, year by year', '<p class="hint" style="margin:0 0 4px;">100% today, ' + chancePct(d.chance) + ' at age ' + d.endAge + '.</p><div class="machine-scroll" data-fh-still="1">' + sg + '</div>');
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

/** "Working: 2 of 5 runs done…", the one line every table of runs on this page fills in with (`attr`: the table's own mark). */
const workingHtml = (done, total, attr = 'data-fh-working') => (done < total ? '<p class="hint" style="margin:0 0 4px;" ' + attr + '="1">Working: ' + done + ' of ' + total + ' runs done…</p>' : '');

// ---- "What you can try" (a gilt ladder tested on what is held, where a year falls short or used money held for later years) ----
export const TRY_HEADING = 'What you can try';
export const TRY_LINE = 'The same test with one thing changed in each row. Nothing here is a recommendation and nothing is saved: each row shows what that change would do on these figures.';
export const TRY_COLUMNS = Object.freeze(['What is tried', 'Pays every year', 'First falls short', 'Left at the end (middle)', 'What it costs']);
/** Each row's "What it costs", by kind (the take-less rows' own words are made from the run: tryLessCostWords). */
export const TRY_COST = Object.freeze({
  asIs: '—',
  sale: 'What is sold is never bought back. Shares can fall further, and a gilt sold before it ends can fetch more or less than counted.',
  keep: 'No shares are bought after a fall, so nothing can grow back that way.',
  isa: 'Nothing is kept aside: the ISA is spent with the rest.',
  lessNone: 'No year needed it.'
});
/** The shares less a take-less row tries, in the table's order. */
export const TRY_LESS_SHARES = Object.freeze([0.05, 0.1, 0.15]);

/**
 * A row's label. `t` = { kind: 'asIs' | 'less' | 'sale' | 'keep' | 'isa', share (less), age, fall (sale: the age the years sold
 * come after and the fall, as the run used them; the age '…' until its run is back), isa (the ISA kept aside, pounds) }.
 */
export function tryLabelOf(t) {
  if (t.kind === 'asIs') return 'As it is';
  if (t.kind === 'less') return 'Take up to ' + Math.round(+t.share * 100) + '% less in a year whose own money runs short';
  if (t.kind === 'sale') return 'Sell the gilts for the years after age ' + (t.age != null ? t.age : '…') + ' into shares after a fall of ' + Math.round(+t.fall) + '%';
  if (t.kind === 'keep') return 'Keep every gilt: no sale after a fall';
  if (t.kind === 'isa') return 'Count the ISA your plan keeps aside (' + money(t.isa) + ')';
  return '';
}

/** A take-less row's "What it costs", from its own reading's `less` (FromHere.lessOf): the middle future of those that used it. */
export function tryLessCostWords(d) {
  const L = d && d.less;
  if (!L || !(L.n > 0)) return TRY_COST.lessNone;
  const what = n0(L.years) + (L.years === 1 ? ' year' : ' years') + ' at a lower amount: ' + poundsOf(L.total) + ' less in all.';
  return d.futures === 1 ? what.charAt(0).toUpperCase() + what.slice(1) : 'In the middle future that uses it, ' + what;
}

/**
 * The rows of "What you can try", as data (pure): each try's own reading (FromHere.fromHereOf of its run, the one reader of every
 * count: `d`; undefined while its run is working; null with `cannot` when it gave no answer) said in the table's five columns.
 *   tries [{ kind, share?, age?, fall?, isa?, d, cannot? }]  →  [{ kind, key, label, bold, working, pays, first, left, cost }]
 */
export function fromHereTryRowsOf(tries) {
  return (Array.isArray(tries) ? tries : []).map((t) => {
    const key = t.kind === 'less' ? 'less-' + Math.round(+t.share * 100) : t.kind;
    const row = { kind: t.kind, key, label: tryLabelOf(t), bold: t.kind === 'asIs', working: t.d === undefined };
    if (row.working) return { ...row, pays: '…', first: '…', left: '…', cost: '…' };
    const d = t.d;
    if (!d) return { ...row, pays: cannotRowWords(t.cannot), first: '—', left: '—', cost: '—' };
    const earliest = d.short && d.timing && d.timing.ages ? d.timing.ages.earliest : null;
    const pays = d.futures === 1 ? (d.short ? 'No, short from age ' + earliest : 'Yes') : n0(d.full) + ' of ' + n0(d.futures) + (d.futures === 1 ? ' future' : ' futures');
    const cost = t.kind === 'less' ? tryLessCostWords(d) : TRY_COST[t.kind] || '—';
    return { ...row, pays, first: d.short && earliest != null ? 'Age ' + earliest : '—', left: d.left ? leftText(d.left.middle) : '—', cost };
  });
}

/** The table of "What you can try" (`rows`: fromHereTryRowsOf), filled in as the runs finish. */
export function fromHereTryHtml(rows, { done = 0, total = 0 } = {}) {
  if (!Array.isArray(rows) || !rows.length) return '';
  return '<div style="margin-top:14px;" data-fh-try-table="1"><div class="section-title" style="font-size:13px;">' + esc(TRY_HEADING) + '</div>'
    + '<p class="hint" style="margin:0 0 4px;" data-fh-try-line="1">' + esc(TRY_LINE) + '</p>' + workingHtml(done, total, 'data-fh-try-working')
    + '<div class="table-scroll-container"><table><thead><tr>' + TRY_COLUMNS.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map((r) => '<tr' + (r.bold ? ' style="font-weight:700;"' : '') + ' data-fh-try="' + esc(r.key) + '">' + [r.label, r.pays, r.first, r.left, r.cost].map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')
    + '</tbody></table></div></div>';
}

/**
 * The five amounts and the chance each pays in full for the whole stretch. `rows`: [{ pc, amount, chance|null }] in the
 * ladder's order; a row still running has chance null; a row whose run gave no answer carries `cannot` and says so in words,
 * never 0%. `amountWords(row)` says the amount (a year after tax, or the steps scaled).
 */
export function fromHereLadderHtml(rows, { done = 0, total = 5, amountWords = (r) => money(r.amount) + ' a year', one = false } = {}) {
  if (!Array.isArray(rows) || !rows.length) return '';
  const working = workingHtml(done, total);
  return '<div style="margin-top:14px;"><div class="section-title" style="font-size:13px;">Other amounts, the same test</div>' + working
    + '<div class="table-scroll-container"><table><thead><tr><th>Amount</th><th>' + (one ? 'Paid in full?' : 'Chance of being paid in full for every year') + '</th></tr></thead><tbody>'
    + rows.map((r) => '<tr' + (r.pc === 0 ? ' style="font-weight:700;"' : '') + ' data-fh-row="' + r.pc + '"><td>' + esc(amountWords(r)) + (r.pc === 0 ? ' (as asked)' : ' (' + (r.pc > 0 ? '+' : '') + r.pc + '%)') + '</td><td>' + (r.chance == null ? '…' : r.cannot ? esc(cannotRowWords(r.cannot)) : one ? (r.chance >= 99.95 ? 'Paid in full' : 'Falls short') : chancePct(r.chance)) + '</td></tr>').join('')
    + '</tbody></table></div></div>';
}
