/**
 * The stress test result as it was in October, on today's test (7.13.0; index.html strategyResultCard wires it in). Every
 * figure is read off the one result `r` the test made (src/services/FutureTiming.js for when futures fall short,
 * services/OneAnswer.js for the rest): nothing here runs or recomputes a test. Pure: HTML strings only.
 *
 *   resultHeadOf(r, p, o)                 { word, tone } — the title's word and its colour, agreeing with cardToneOf
 *   heroesHtml(r, p, o, { title })        "Will your money last? — <word>" and the two big figures: the plain chance the money
 *                                         lasts the whole plan, and the share of retirement years funded
 *   reconcileHtml(r, p, o)                one sentence that puts the plain count beside the weighted chance ('' unweighed)
 *   savingNoteHtml(r, p, o)               a plan still saving: where the big chance starts, and why the weighted one differs
 *   middleNoBuyHtml(r, p)                 a plan still saving whose middle pot at the stop cannot buy its way: how many futures' do
 *   whyShortHtml(r, p)                    "Why it might fall short" and "What you can try" ('' when no future falls short)
 *   tilesHtml(r, p)                       the worst future, typically left, futures where income was cut
 *   stillGoingHtml(r, p)                  "Chance your plan is still going, year by year"
 *   moreDetailHtml(r, p, { rows, after }) the closed "More detail": worst real periods, the full range left, the card's rows
 */
import { pctText, CHANCE_BARS, oneAnswer, leftText, worstStarts, chancePct } from '../services/OneAnswer.js';
import { cardToneOf, chanceVerdictOf, liveAnswerOf, VERDICT_TITLE } from './oneAnswerView.js';
import { chanceWords } from '../answers/shared/format.js';
import { planToAgeOf } from '../answers/shared/rules.js';
import { markFact } from '../reading/mark.js';
import { money, moneyK } from '../reading/format.js';
import { fromHereOf } from '../services/FromHere.js';
import { headlineChanceOf, futureCountOf, stillGoingOf, worstFutureOf, shortfallTimingOf, shortAgesOf, terminalRangeOf, boughtShortOf } from '../services/FutureTiming.js';
import { lineChartSvg } from './lineChart.js';
import { LASTS } from '../v7/copy/lasts.js';

/** "1 year" / "2.5 years": a figure of years to one decimal place, with its noun agreeing (F9: never "1 years"). */
export const yearsWords = (v) => { const t = (Math.round((+v || 0) * 10) / 10).toLocaleString('en-GB'); return t + (t === '1' ? ' year' : ' years'); };

const MIDDLE_NO_BUY = LASTS.rows.middleNoBuy;
const fill = (text, slots) => String(text || '').replace(/\{(\w+)\}/g, (m, k) => (slots && slots[k] != null ? String(slots[k]) : m));

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');
/** The page's "?" (index.html help): its pop-up is the page's own (data-tip). */
export const helpHtml = (text) => '<span class="hlp" tabindex="0" data-tip="' + esc(text) + '">?</span>';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const cutKind = (r) => !!(r && r.ruinLabel);
const flexKind = (r) => !!r && r.strategyId === 'floor-and-flex';
const planToAge = (p) => planToAgeOf(+p.startAge || 0, +p.durationYears || 0);
const yearsOf = (p) => Math.max(1, Math.round(+p.durationYears || 0));
/** A live block that weighs the futures by the life tables (the plan's own run, not a document, not a saving plan's other run). */
const weighed = (o) => !!(o && o.life && !o.definition);

/** The title's word and its tone: the verdict word the block uses when it has one, else words for the tone cardToneOf gives. */
export function resultHeadOf(r, p, o = {}) {
  const tone = cardToneOf(r, p, o).replace('alert-', '');
  const v = chanceVerdictOf(r, p, o);
  if (v) return { word: VERDICT_TITLE[v], tone, verdict: v };
  const cut = cutKind(r);
  const word = tone === 'success' ? (cut ? 'Likely to be paid in full' : 'Likely to last')
    : tone === 'warning' ? (cut ? 'Some risk of a cut' : 'Some risk of running out')
    : (cut ? 'A real risk of a cut' : 'A real risk of running out');
  return { word, tone, verdict: null };
}

/** The plain chance's words under its figure. */
function chanceSub(r, p) {
  const age = planToAge(p);
  if (flexKind(r)) return 'chance of no lean year to age ' + age + ' (the bills are bought by contract and always paid)';
  if (cutKind(r)) return 'chance the plan is paid in full, with no year cut, to age ' + age;
  return 'chance your money lasts the whole plan, to age ' + age;
}

/** The years covered, as the verdict block reads it. */
export const coverageOf = (r) => (r.coverage != null ? r.coverage : (r.failAges && r.failAges.length === 0 ? 100 : 100 - (+r.ruin.mc || 0)));

/**
 * The title line and the two big figures, in the verdict's colour. `title: false` (the plan document's small card) leaves
 * the title to the block under it. Not weighed and no document: the basis line too (the block before 7.8.0 said it).
 */
export function heroesHtml(r, p, o = {}, { title = true } = {}) {
  if (!r || !r.affordable || !r.ruin) return '';
  const { word, tone } = resultHeadOf(r, p, o);
  const futures = futureCountOf(r) || (r.n && r.n.mc) || 0;
  const chance = headlineChanceOf(r);
  const { verdict } = resultHeadOf(r, p, o);
  const head = title ? '<div class="verdict-title" data-result-title="1">' + (cutKind(r) ? 'Will you get what you planned? — ' : 'Will your money last? — ') + (verdict ? markFact('lasts.verdict', esc(word)) : esc(word)) + '</div>' : '';
  const chanceHelp = 'Out of ' + n0(futures) + ' simulated futures, the share in which ' + (cutKind(r) ? 'every year of the plan is paid in full' : 'the money never runs out') + ' before the plan ends at ' + planToAge(p) + '. Every future counts the same, whether or not you would live to see its last years. Higher is better.';
  const coverHelp = 'The average share of the plan\'s years your money pays for, across every simulated future. A plan that pays 34 of 35 years scores 97%, so a shortfall late on counts for less than one early on. It is capped at 100% and ignores money left over, and it is an average: the worst future is below.';
  const basis = !weighed(o) && !o.definition && title
    ? '<div class="verdict-basis">Based on ' + n0(futures) + ' simulated futures and ' + n0(r.n && r.n.hist) + ' real ' + yearsOf(p) + '-year stretches of market history (' + pctText(+r.ruin.hist || 0) + ' of the real stretches ' + (cutKind(r) ? 'were cut' : 'ran out') + '). Today\'s money.</div>'
    : '';
  return '<div class="verdict verdict-' + tone + '" data-result-heroes="1">' + head
    + '<div class="verdict-heroes">'
    + '<div data-plain-chance="' + chance + '"><span class="hero">' + chancePct(chance) + '</span><span class="hero-sub">' + esc(chanceSub(r, p)) + ' ' + helpHtml(chanceHelp) + '</span></div>'
    + '<div><span class="hero" style="font-size:30px;">' + markFact('lasts.coverage', pctText(coverageOf(r))) + '</span><span class="hero-sub">of retirement years funded ' + helpHtml(coverHelp) + '</span></div>'
    + '</div>' + basis + '</div>';
}

/**
 * The plain count and the weighted chance, side by side in one sentence: "873 of 1,000 futures pay in full to age 95.
 * Counting only the years you are likely to be alive, that is 17 times in 20." '' when the plan is not weighed, or when
 * the weighted chance is a saving plan's other run (its figure is not this run's).
 */
export function reconcileHtml(r, p, o = {}) {
  if (!r || !r.affordable || !weighed(o) || typeof o.savingChance === 'number') return '';
  let a = null;
  try { a = oneAnswer(r, p, o); } catch (e) { a = null; }
  if (!a || typeof a.weighted !== 'number') return '';
  const futures = futureCountOf(r) || (r.n && r.n.mc) || 0;
  const count = Math.round(futures * headlineChanceOf(r) / 100);
  return '<p class="hint" data-reconcile="1" style="margin:0 0 12px;">' + n0(count) + ' of ' + n0(futures) + ' futures pay in full to age ' + planToAge(p) + '. Counting only the years you are likely to be alive, that is ' + esc(chanceWords(a.weighted, typeof a.sumW === 'number' ? { sumW: a.sumW, n: a.n } : {})) + '.</p>';
}

/**
 * A plan still saving (7.13.0 fix round): the big chance starts from the middling pot on the day work stops; the weighted
 * chance below also counts the saving years. Said with both figures, right under the big ones: "The 82.5% starts from
 * £428,000, the middling pot on the day work stops. The chance below also counts the saving years, each future saving its
 * own pot, so the two can differ: counting them, the money lasts as long as you do 17 times in 20." '' for a plan already
 * drawing.
 */
export function savingNoteHtml(r, p, o = {}) {
  if (!r || !r.affordable || !weighed(o) || typeof o.savingChance !== 'number') return '';
  let a = null;
  try { a = liveAnswerOf(r, p, o); } catch (e) { a = null; }
  if (!a || a.chanceFrom !== 'saving' || typeof a.weighted !== 'number') return '';
  const pot = p && Number.isFinite(+p.pot) && +p.pot > 0 ? markFact('pot.atStop', esc(moneyK(+p.pot))) : 'the middling pot';
  // (F2) the weighted chance is said as a chance after "the money lasts as long as you do", never put where a figure goes: its
  // words can be a count of twentieths ("17 times in 20") or a phrase ("in every future we tried", "in none of …")
  return '<p class="hint" data-saving-note="1" style="margin:0 0 12px;">' + savingNoteWords(chancePct(headlineChanceOf(r)), pot, esc(chanceWords(a.weighted))) + '</p>';
}

/** The note's words (HTML pieces in, as escaped): the big figure, the pot it starts from, and the weighted chance's words. */
export function savingNoteWords(big, pot, chance) {
  return 'The ' + big + ' starts from ' + pot + ', the middling pot on the day work stops. The chance below also counts the saving years, each future saving its own pot, so the two can differ: counting them, the money lasts as long as you do ' + chance + '.';
}

/**
 * (7.26.1) A plan still saving on a way that buys its income, whose middle pot at the stop cannot buy it (OneAnswer
 * middleBuys): how many futures' pots do, said once under the big figures, in the words "Does it last?" uses. '' otherwise.
 */
export function middleNoBuyHtml(r, p) {
  if (!r || !r.affordable || r.middleBuys !== false) return '';
  const a = oneAnswer(r, p);
  if (!a || a.middleBuys !== false) return '';
  return '<p class="hint" data-line="middleNoBuy" style="margin:0 0 12px;">' + esc(fill(MIDDLE_NO_BUY, { buys: n0(a.livesBuy), n: n0(a.futures) })) + '</p>';
}

/** Why every future falls short where the only years not paid in full are those before a pension opens (which years and how
 * much are said once, in the count's head above the card: PensionLock.closedYearsWords). */
export const CLOSED_WHY = 'Your plan cannot take money from your pension before it opens, and in no future does the money outside your pension pay all of those years: they are short with money still in your pension.';

/** "Why it might fall short" and "What you can try", from when the futures fell short. '' when none did. */
export function whyShortHtml(r, p) {
  if (!r || !r.affordable) return '';
  const N = yearsOf(p);
  const t = shortfallTimingOf(r, N, +p.startAge || 0);
  if (!(t.short > 0)) return '';
  const cut = cutKind(r);
  const ages = shortAgesOf(r, t);
  // the one count's word: a future that fell short did not always run out of money (a year before a pension opens not paid in
  // full is short with money still in the pension); a way with its own true word keeps it (a lean year, a cut)
  const verb = flexKind(r) ? 'had a lean year' : cut ? 'were cut' : 'fell short';
  // where the only years not paid in full are those before a pension opens: what the one count says for the same run, and why
  // (services/FromHere.js fromHereOf, src/ui/fromHereView.js), never an age the money ran out by
  let d = null; try { d = fromHereOf(r, p); } catch { d = null; }
  if (d && d.closedShort) {
    const tries = ['a lower income for the years before your pension opens (Settings)', 'stopping work a year or two later', 'another way of drawing (Strategies)'];
    const A = d.aside || null;
    const later = A && A.short ? ' Leaving those years aside, ' + n0(A.short) + ' of ' + n0(d.futures) + (A.short === 1 ? ' future falls' : ' futures fall') + ' short later.' : '';
    return '<div class="callout" data-why-short="1" data-why="closed"><div class="callout-title">Why it might fall short</div><p>' + esc(CLOSED_WHY + later) + '</p>'
      + '<p class="lever"><strong>What you can try:</strong> you can test ' + tries.map(esc).join('; ') + '. Each changes the chance above; trying one never changes your plan until you save it.</p></div>';
  }
  // (7.26.1) a plan still saving whose way is bought at the stop: the futures whose own pots when work stops cannot buy it are
  // counted short from the stop, never a fall in markets while drawing. (7.26.2) Whether or not the middle pot buys it, and
  // said apart from the futures that bought it and fell short later (FutureTiming.boughtShortOf)
  const b = boughtShortOf(r, t, +p.startAge || 0);
  if (b && b.short === 0) {
    const tries = ['paying in more, or for longer, so the pots when work stops are larger (Saving)', 'stopping work a year or two later', 'another way of drawing (Strategies)'];
    return '<div class="callout" data-why-short="1" data-why="cannotBuy"><div class="callout-title">Why it might fall short</div><p>'
      + esc(n0(t.short) + ' of ' + n0(t.n) + ' futures fell short because their pots when work stops are not enough to buy this way of drawing, so they count as short from the start. In every future whose pots buy it, it pays the plan as bought.') + '</p>'
      + '<p class="lever"><strong>What you can try:</strong> you can test ' + tries.map(esc).join('; ') + '. Each changes the chance above; trying one never changes your plan until you save it.</p></div>';
  }
  if (b) {
    const later = n0(t.short) + ' of ' + n0(t.n) + ' futures fell short. In ' + n0(b.cannot) + ' of them the pots when work stops are not enough to buy this way of drawing, so they count as short from the start. '
      + 'The other ' + n0(b.short) + ' bought it and ' + verb + ' later: half of them before age ' + b.ages.middle + ', the earliest at ' + b.ages.earliest + ', after paying in full for '
      + yearsWords(b.meanLasted) + ' on average, of ' + N + '. '
      + (b.early ? 'Most of those fell short in the first half of the plan: a fall in markets in the early years did the damage before it had time to recover.'
        : 'Most of those fell short in the second half of the plan: a long life on money that was slowly worn down, rather than one early fall.');
    const tries = ['paying in more, or for longer, so the pots when work stops are larger (Saving)', 'stopping work a year or two later', (b.early ? 'a lower income for the first years' : 'an income that steps down with age') + ' (Settings)', 'another way of drawing (Strategies)'];
    return '<div class="callout" data-why-short="1" data-why="cannotBuyAndLater"><div class="callout-title">Why it might fall short</div><p>' + esc(later) + '</p>'
      + '<p class="lever"><strong>What you can try:</strong> you can test ' + tries.map(esc).join('; ') + '. Each changes the chance above; trying one never changes your plan until you save it.</p></div>';
  }
  let why = n0(t.short) + ' of ' + n0(t.n) + ' futures ' + verb + ' before the plan ended. Half of them had done so before age ' + ages.middle + '; the earliest at ' + ages.earliest + '. '
    + 'Those that fell short paid in full for ' + yearsWords(t.meanLasted) + ' on average, of ' + N + '. ';
  why += t.early
    ? 'Most fell short in the first half of the plan: a fall in markets in the early years, while the money was being drawn, did the damage before it had time to recover.'
    : 'Most fell short in the second half of the plan: a long life on money that was slowly worn down, rather than one early fall.';
  const tries = t.early
    ? ['a lower income for the first years, or more held in cash and bonds to ride out an early fall (Settings)', 'starting a year or two later', 'a different mix, or another strategy (Strategies)']
    : ['an income that steps down with age (Settings)', 'starting a year or two later', 'a different mix, or another strategy (Strategies)'];
  return '<div class="callout" data-why-short="1"><div class="callout-title">Why it might fall short</div><p>' + esc(why) + '</p>'
    + '<p class="lever"><strong>What you can try:</strong> you can test ' + tries.map(esc).join('; ') + '. Each changes the chance above; trying one never changes your plan until you save it.</p></div>';
}

/** The three tiles: the worst future, what is typically left, the futures where income was cut. */
export function tilesHtml(r, p) {
  if (!r || !r.affordable) return '';
  const N = yearsOf(p);
  const w = worstFutureOf(r, N);
  const a = oneAnswer(r, p);
  const futures = futureCountOf(r) || (r.n && r.n.mc) || 0;
  const lasted = cutKind(r) ? 'paid in full' : 'money lasted';
  let h = '<div class="keynums" data-result-tiles="1">'
    + '<div class="keynum" data-worst-years="' + w.years + '"><div class="kn-val">' + w.years + ' / ' + N + ' yrs</div><div class="kn-label">worst simulated future: ' + lasted + ' this long ' + helpHtml('The single unluckiest of the ' + n0(futures) + ' simulated futures, the true tail. In 9 futures of 10 it ' + (cutKind(r) ? 'was paid in full' : 'lasted') + ' at least ' + w.p10Years + ' years.') + '</div></div>';
  if (a) h += '<div class="keynum"><div class="kn-val">' + markFact('left.typically', leftText(a.typicalLeft)) + '</div><div class="kn-label">typically left at the end, today\'s money ' + helpHtml('The middle outcome for everything left at the end, in today\'s money. Futures that ran out count as £0, so this is not flattered by the lucky ones.') + '</div></div>';
  if (a && a.cuts) {
    const c = a.cuts;
    const cutN = c.cutN > 0 && (c.typicalCutTotal > 0 || c.worstCutTotal > 0) ? c.cutN : 0;   // as the Income cuts row reads it (oneAnswerView cutsRowHtml)
    h += '<div class="keynum" data-cut-futures="' + cutN + '"><div class="kn-val">' + n0(cutN) + ' of ' + n0(c.futures) + '</div><div class="kn-label">futures where income was cut ' + helpHtml('A cut is a tax year in which more than 1% of the planned income went unpaid and was never caught up. Trimming the draw in a slump and catching up later in the same year is not a cut.') + '</div></div>';
  }
  return h + '</div>';
}

/** "Chance your plan is still going, year by year": from 100% at the start to the headline chance at the end. */
export function stillGoingHtml(r, p) {
  if (!r || !r.affordable) return '';
  const N = yearsOf(p), start = +p.startAge || 0;
  const s = stillGoingOf(r, N);
  const svg = lineChartSvg(s, { pct: true, valueFmt: (v) => chancePct(v), xLabel: (i) => 'Age ' + (start + i),
    tip: (v, i) => 'Age ' + (start + i) + ': ' + chancePct(v) + ' of futures still ' + (cutKind(r) ? 'paid in full' : 'going'),
    label: 'Chance your plan is still going, year by year: 100% at age ' + start + ', ' + chancePct(s[N]) + ' at age ' + (start + N) });
  if (!svg) return '';
  return '<div style="margin-top:12px;" data-still-going="1"><div class="section-title" style="font-size:13px;">Chance your plan is still going, year by year</div><p class="hint" style="margin:0 0 4px;">The share of futures still ' + (cutKind(r) ? 'paying the plan in full' : 'with money left') + ' at the start of each year: 100% at the start, ' + chancePct(s[N]) + ' at the end. Where it dips is where plans tend to fall short; a late dip means most shortfalls come late.</p><div class="machine-scroll">' + svg + '</div></div>';
}

/** The worst real periods (the one test's own histories), worst first: start, what happened, what was left, the worst 12 months. */
export function worstPeriodsHtml(r, p, n = 10) {
  if (!r || !Array.isArray(r.histWindows) || !r.histWindows.length) return '';
  const rows = worstStarts(r.histWindows, n);
  const cut = cutKind(r);
  return '<div class="section-title" style="font-size:13px;margin-top:12px;">Worst real periods</div><p class="hint" style="margin:0 0 4px;">The ' + rows.length + ' worst of the ' + n0(r.histWindows.length) + ' real ' + yearsOf(p) + '-year stretches the test replayed, worst first. Nobody chooses to retire into the worst month in history; the test counts it all the same.</p>'
    + '<div class="table-scroll-container"><table data-worst-periods="1"><thead><tr><th>Retiring in</th><th>What happened</th><th>Left at the end</th><th>Worst 12 months</th></tr></thead><tbody>'
    + rows.map((w) => '<tr><td>' + esc(MONTHS[(w.month || 1) - 1] + ' ' + w.year) + '</td><td>' + (w.failed ? '<strong>' + (cut ? 'cut' : 'ran out') + (w.failAge != null ? ' at ' + Math.round(w.failAge) : '') + '</strong>' : 'lasted') + '</td><td>' + esc(leftText(+w.terminal || 0)) + '</td><td>' + esc(money(+w.worst12 || 0)) + '</td></tr>').join('')
    + '</tbody></table></div>';
}

/** Left at the end across the range: 5%, 10%, 25%, middle, 75%, 90%, 95%. */
export function terminalRangeHtml(r) {
  const t = terminalRangeOf(r);
  if (!t) return '';
  const cells = [['p5', 'unluckiest 5%'], ['p10', '10%'], ['p25', '25%'], ['p50', 'middle'], ['p75', '75%'], ['p90', '90%'], ['p95', 'luckiest 5%']].filter(([k]) => t[k] != null);
  return '<div class="section-title" style="font-size:13px;margin-top:12px;">Left at the end, all pots, across the futures (today\'s money)</div>'
    + '<div class="table-scroll-container"><table data-terminal-range="1"><thead><tr>' + cells.map(([, lab]) => '<th>' + esc(lab) + '</th>').join('') + '</tr></thead><tbody><tr>' + cells.map(([k]) => '<td>' + esc(leftText(t[k])) + '</td>').join('') + '</tr></tbody></table></div>';
}

/** The closed "More detail": the worst real periods, the range left, the card's own rows (`rows`), then `after` (the one test's paragraph). */
export function moreDetailHtml(r, p, { rows = '', after = '' } = {}) {
  return '<details style="margin-top:14px;" data-more-detail="1"><summary style="cursor:pointer;font-weight:600;color:var(--primary);">More detail: worst real periods and the full figures</summary><div style="margin-top:8px;">'
    + worstPeriodsHtml(r, p) + terminalRangeHtml(r)
    + (rows ? '<div class="table-scroll-container" style="margin-top:12px;"><table><tbody>' + rows + '</tbody></table></div>' : '')
    + after + '</div></details>';
}
