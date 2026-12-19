/**
 * What pays each year, as held, on screen (holdings as held): the one table (src/reading/heldYears.js) on the Stress tester and on
 * Moving. It tells what is held and what the test found; it names no gilt or fund to buy and works out no order. Pure: HTML.
 *
 *   heldYearsHtml(Y, { moving, typedYears })  the table, the lines under it and what it reconciles to; `moving` adds the box for
 *                                            a rung's own figure ("Your rung will pay", the existing saveFunded handler)
 *   heldYearsSection(Y, planLadderHtml)      the Stress tester's section: the table, then the plan's own ladder under its own
 *                                            title (ladderScheduleView.js with `planWords`), so the plan's template is never
 *                                            shown as what is held
 *   stressLadderHtml(r, { heldYears, yields }) the Stress tester's ladder section for a run: on what is held, heldYearsSection with
 *                                            the plan's ladder in the plan's words; else the plan's ladder as before
 *   heldYearsText(Y)                          the table's rows as plain words, for the tests and the plan's checks
 */
import { ladderScheduleHtml } from './ladderScheduleView.js';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = (v) => '£' + Math.round(Math.max(0, +v || 0)).toLocaleString('en-GB');
const ty = (Y) => Y + '/' + String(Y + 1).slice(2);
const has = (v) => (+v || 0) >= 0.5;
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');

export const HELD_YEARS_TITLE = 'What you hold, year by year';
export const HELD_YEARS_LEAD = 'Each tax year left, in today’s money: what your plan takes from your pension that year, and what pays it from what you hold, if prices only kept pace with inflation (shares and other holdings after charges). A gilt’s interest counts in the year it is paid; what it repays counts for the first tax year that starts after it ends, and what it repays above that year’s need is kept as cash for the years after. The chance on this page is worked out on the same holdings over every future.';

const SOLD_WORDS = { bonds: 'bonds', own: 'other holdings', shares: 'shares' };

/**
 * The lead over the table. With what is taken said and kept (heldYearsOf's `take`), the years it covers are what is taken
 * and the years after the plan's, and the lead says so; with nothing kept, HELD_YEARS_LEAD as it is.
 */
export function heldYearsLead(Y) {
  const K = Y && Y.take;
  if (!K || !(K.monthly > 0)) return HELD_YEARS_LEAD;
  const until = K.untilTaxYear + '/' + String((K.untilTaxYear + 1) % 100).padStart(2, '0');
  const said = 'what you take from your pension until ' + until + ' (' + gbp(K.monthly) + ' a month, ' + (K.rises === 'none' ? 'the same in pounds, so a little less each year in today’s money' : 'rising with prices') + ') and what your plan takes after that';
  return HELD_YEARS_LEAD.replace('what your plan takes from your pension that year', said);
}

/** Who pays a year, in words: "Your gilts", "Money your gilts paid earlier", "Your cash", "Selling …". */
function soldWords(sold) {
  return Object.keys(SOLD_WORDS).filter((k) => has(sold[k])).map((k) => SOLD_WORDS[k] + ' ' + gbp(sold[k])).join(', ');
}

/** The year's gilts, in words: each one, what it pays and how (interest or what it repays). */
function giltsCellHtml(r) {
  if (!r.gilts.length) return '—';
  const shown = r.gilts.filter((g) => has(g.amount));
  let h = gbp(r.byGilts);
  // what a gilt repays, by name; interest, summed (one line, however many gilts pay it)
  const interest = shown.filter((g) => g.kind === 'interest');
  const parts = shown.filter((g) => g.kind !== 'interest').map((g) => esc(g.name) + ': ' + gbp(g.amount) + (g.kind === 'redeemed' ? ' repaid' : ''));
  if (interest.length) parts.push('interest ' + gbp(interest.reduce((t, g) => t + g.amount, 0)) + (interest.length > 1 ? ' from ' + interest.length + ' gilts' : ' from ' + esc(interest[0].name)));
  const detail = parts.join('; ');
  if (detail) h += ' <span class="hint" style="display:block;">' + detail + '</span>';
  if (has(r.carriedOn)) h += ' <span class="hint" style="display:block;">' + gbp(r.carriedOn) + ' above this year’s need is kept as cash for later years</span>';
  if (has(r.madeGood)) h += ' <span class="hint" style="display:block;">' + gbp(r.madeGood) + ' of what they pay makes good money taken early for an earlier year</span>';
  return h;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };

/** A lump sum expected in a year what is taken covers (heldYearsOf's `arrives`): held as cash from the start of its year. */
function arrivesWords(r) {
  return has(r.arrives) ? gbp(r.arrives) + ' you expect this year is counted as cash you hold from the start of the year.' : '';
}

/** What the cash pays of a year (the cash held, and a lump sum expected held as cash), and what of it the lump sum pays. */
function cashCellHtml(r) {
  const all = (+r.fromCash || 0) + (+r.fromLump || 0);
  if (!has(all)) return '—';
  return gbp(all) + (has(r.fromLump) ? ' <span class="hint" style="display:block;">' + gbp(r.fromLump) + ' of it from the money you expect</span>' : '');
}

/** One sentence for a gilt that ends before the plan's first rung year: its repayment counts from that year. */
function endsHereWords(r) {
  if (!r.endsHere.length) return '';
  return r.endsHere.map((e) => esc(e.name) + ' ends ' + esc(dayWords(e.ends)) + ', before your plan’s first rung year: what it repays counts from this year, after the years before your first gilt pays.').join(' ');
}

/** What a gilt counted with the cash for the cash years pays in this row's year above what it is worth today (heldYearsOf's
 * `cashGiltPays`): it comes into the cash that year. */
function cashGiltPaysWords(r) {
  if (!Array.isArray(r.cashGiltPays) || !r.cashGiltPays.length) return '';
  return r.cashGiltPays.map((g) => gbp(g.amount) + ' of what ' + esc(g.name) + ' pays this year, its interest and what it repays above what it is worth today, comes into your cash this year.').join(' ');
}

/** A fixed-interest gilt counted with the cash for the cash years, ending in this row's year: what pays before the day it ends. */
function cashGiltWords(r) {
  if (!Array.isArray(r.cashGiltEnds) || !r.cashGiltEnds.length) return '';
  return r.cashGiltEnds.map((g) => esc(g.name) + ' is counted with your cash for these years; it ends on ' + esc(dayWords(g.ends)) + ', and payments before that day come from what else you hold.').join(' ');
}

/**
 * (the form and what you take) Under a plan document's as-written table, where it marks cash years: the plan set cash aside
 * for them, and what pays them from what is held, in the figures of the table above ("What you hold, year by year"). '' when
 * the years before the first gilt pays are paid from cash held alone (a plan that holds its cash years in cash reads as before).
 */
export function cashAsideWords(Y) {
  const N = Y && Y.near;
  if (!N || !has(N.need)) return '';
  // a short gilt is said at what it is worth today, the figure the test starts from (heldYearsOf near.shortGiltWorth)
  const short = N.shortGiltWorth != null ? +N.shortGiltWorth || 0 : +N.shortGilt || 0;
  if (!has(N.selling) && !has(N.short) && !has(short)) return '';
  const cash = Y.youHold && Number.isFinite(+Y.youHold.cash) ? +Y.youHold.cash : Math.max(0, (+(Y.start && Y.start.cash) || 0) - short);
  return 'Your plan set cash aside for these years. You hold ' + gbp(cash) + ' in cash' + (has(short) ? ' and ' + gbp(short) + ' in a gilt that ends before then' : '')
    + (has(N.selling) || has(N.short) ? '; the rest is paid by selling what else you hold: the table above.' : ': the table above.');
}

/** The sentence under a row whose year sells something: which futures first fall short there ("Will it last?"'s count). */
function soldSentence(Y, years) {
  if (!years.length || !Y.shortFutures || !(Y.futures > 0) || typeof Y.firstShortIn !== 'function') return '';
  const n = Y.firstShortIn(years);
  const fs = (k) => (k === 1 ? 'falls' : 'fall');
  if (Y.shortFutures === 1) return 'The one future in ' + n0(Y.futures) + ' that falls short ' + (n === 1 ? 'first falls short in a year that sells something.' : 'first falls short in a year that sells nothing.');
  return 'Of the ' + n0(Y.shortFutures) + ' futures in ' + n0(Y.futures) + ' that fall short, ' + n0(n) + ' first ' + fs(n) + ' short in a year that sells something.';
}

export function heldYearsHtml(Y, { moving = false, typedYears = null } = {}) {
  if (!Y || !Array.isArray(Y.rows) || !Y.rows.length) return '';
  const typed = typedYears && typeof typedYears === 'object' ? typedYears : {};
  // the column for money held for later years, only where some year is paid from it
  const L = has(Y.totals && Y.totals.fromLater);
  const cols = (moving ? 8 : 7) + (L ? 1 : 0);
  let h = '<div data-held-years="1"><div class="section-title" style="font-size:13px;margin-top:10px;">' + esc(HELD_YEARS_TITLE) + '</div>';
  h += '<p class="hint" style="margin:0 0 6px;">' + esc(heldYearsLead(Y)) + '</p>';
  if (Y.assumed) h += '<p data-held-years-assumed="1" style="margin:0 0 6px;">' + esc('Your gilts are counted from a total, as if they were your plan’s ladder: which years they pay is assumed, not known. A list of what you hold, line by line, on Moving, is counted gilt by gilt in its place.') + '</p>';
  h += '<div class="table-scroll-container"><table><thead><tr><th>Tax year</th><th>Age</th><th>From your pension</th><th>Paid by your gilts that year</th><th>From money your gilts paid earlier</th><th>From your cash</th><th>From selling</th>' + (L ? '<th>From money held for later years</th>' : '') + '<th>Not paid</th>' + (moving ? '<th>Your rung will pay</th>' : '') + '</tr></thead><tbody>';
  for (const r of Y.rows) {
    const part = r.months > 0 && r.months < 12 ? ' <span class="hint">(' + r.months + ' months)</span>' : '';
    const sold = soldWords(r.sold);
    h += '<tr data-held-year="' + r.Y + '"' + (r.funded ? ' data-funded="1"' : '') + '><td>' + ty(r.Y) + part + '</td><td>' + esc(r.age) + '</td><td>' + gbp(r.need) + '</td><td>' + giltsCellHtml(r) + '</td>'
      + '<td>' + (has(r.fromCarried) ? gbp(r.fromCarried) : '—') + '</td><td>' + cashCellHtml(r) + '</td><td>' + (sold || '—') + '</td>' + (L ? '<td>' + (has(r.fromLater) ? gbp(r.fromLater) : '—') + '</td>' : '') + '<td>' + (has(r.short) ? gbp(r.short) : '—') + '</td>'
      + (moving ? '<td><input type="number" min="0" step="100" style="max-width:110px;" aria-label="What your rung for ' + ty(r.Y) + ' will pay" value="' + (+typed[r.Y] > 0 ? Math.round(+typed[r.Y]) : '') + '" data-on-change="saveFunded(' + r.Y + ', this.value)"></td>' : '') + '</tr>';
    const note = [arrivesWords(r), endsHereWords(r), cashGiltWords(r), cashGiltPaysWords(r)].filter(Boolean).join(' ');
    if (note) h += '<tr class="hint"><td></td><td colspan="' + cols + '">' + note + '</td></tr>';
  }
  const T = Y.totals;
  h += '<tr><td colspan="2"><strong>All the years</strong></td><td><strong>' + gbp(T.need) + '</strong></td><td><strong>' + gbp(T.byGilts) + '</strong></td><td><strong>' + gbp(T.fromCarried) + '</strong></td><td><strong>' + gbp(T.fromCash + (+T.fromLump || 0)) + '</strong></td><td><strong>' + gbp(T.bonds + T.own + T.shares) + '</strong></td>' + (L ? '<td><strong>' + gbp(T.fromLater) + '</strong></td>' : '') + '<td><strong>' + (has(T.short) ? gbp(T.short) : '—') + '</strong></td>' + (moving ? '<td></td>' : '') + '</tr>';
  h += '</tbody></table></div>';
  // the years that sell something, and what the test found there
  const sells = Y.rows.filter((r) => has(r.soldTotal)).map((r) => r.Y);
  const funded = Y.rows.filter((r) => r.funded).length;
  h += '<p style="margin-top:8px;" data-held-years-count="1"><strong>' + funded + ' of ' + Y.rows.length + ' years are paid by your gilts, money they paid earlier' + (Y.typed ? ', a rung you typed' : '') + ' or your cash.</strong>'
    + (sells.length ? ' ' + esc(sells.length === 1 ? ty(sells[0]) + ' is' : sells.length + ' years (' + sells.map(ty).join(', ') + ') are') + ' paid in part by selling ' + esc(soldKinds(Y.rows)) + '.' : ' No year needs anything sold.')
    + esc(laterYearsWords(Y)) + '</p>';
  h += nearHtml(Y.near, Y.later);
  const said = soldSentence(Y, sells);
  if (said) h += '<p data-held-years-futures="1">' + esc(said) + '</p>';
  h += reconcileHtml(Y);
  return h + '</div>';
}

/**
 * (H) The years before the first gilt year, plain, each figure the table's own and in this order: what the plan takes; what cash
 * (a short gilt's money among it) and the gilts' interest pay; what is left to come from selling other holdings (the
 * difference); what those are worth today; the gap, more or less, with charges named once; and, when less, that the chance
 * above is the test of whether they rise enough. An ISA the plan keeps aside is said as not counted in this.
 */
function nearHtml(N, LY = null) {
  if (!N || !has(N.need)) return '';
  const span = N.from === N.to ? ty(N.from) : ty(N.from) + ' to ' + ty(N.to);
  // whose amounts these years are (heldYearsOf near.take): what is taken and kept, the plan's, or both
  const who = N.take === 'all' ? 'you take ' : N.take === 'some' ? 'you take, and then your plan takes, ' : 'your plan takes ';
  let t = 'Before ' + ty(N.firstGiltYear) + ', the first year one of your gilts repays, ' + who + gbp(N.need) + ' from your pension (' + span + '). ';
  const paid = [];
  if (has(N.cash)) paid.push('your cash ' + gbp(N.cash) + (has(N.shortGilt) ? ' (with ' + gbp(N.shortGilt) + ' from a short gilt that ends before then)' : ''));
  if (has(N.interest)) paid.push('your gilts’ interest ' + gbp(N.interest));
  const pays = N.cash + N.interest;
  t += paid.length ? 'Of that, ' + paid.join(' and ') + ' pay ' + gbp(pays) + '. ' : 'You hold no cash for it and your gilts pay nothing of it. ';
  const left = Math.max(0, N.need - pays);
  if (has(left)) {
    // a lump sum expected in these years, held as cash from its year (heldYearsOf near.expected): counted beside what can be sold
    const E = Array.isArray(N.expected) ? N.expected.filter((e) => has(e.amount)) : [];
    const exp = E.reduce((a, e) => a + e.amount, 0);
    const gap = N.worth + exp - left;
    t += gbp(left) + ' is left to come from selling your other holdings, which are worth ' + gbp(N.worth) + ' today'
      + (E.length ? ', and ' + E.map((e) => 'the ' + gbp(e.amount) + ' you expect in ' + ty(e.Y)).join(' and ') : '')
      + ': ' + (Math.abs(gap) < 0.5 ? 'the same as that.' : gbp(Math.abs(gap)) + (gap > 0 ? ' more than that.' : ' less than that.'));
    // charges: named once. Where they are not all sold, what is sold for these years is what is left, before charges; where they
    // are, what charges took of them is the table's own (what they are worth less what was sold), and the rest is not paid
    // (money held for later years) what nothing else pays is taken early from the ladder years held for later; what is not paid is
    // only what nothing held can pay; and what taking it early leaves short later, and from when (heldYearsOf `later`)
    if (has(N.fromLater)) t += ' If prices only keep pace with inflation, ' + gbp(N.fromLater) + ' of it is taken early from money held for later years' + (has(N.short) ? ' and ' + gbp(N.short) + ' is not paid' : '') + (has(N.worth - N.selling) ? ' (charges take ' + gbp(N.worth - N.selling) + ' of what is sold)' : '') + '. ' + laterLeavesWords(LY) + ' The chance above is the test of whether they rise enough.';
    else if (has(N.short)) t += ' If prices only keep pace with inflation, ' + gbp(N.short) + ' of it is not paid' + (has(N.worth - N.selling) ? ' (charges take ' + gbp(N.worth - N.selling) + ' of what is sold)' : '') + '; the chance above is the test of whether they rise enough.';
    else if (gap < -0.5) t += ' The chance above is the test of whether they rise enough.';
    else t += ' If prices only keep pace with inflation, ' + (E.length ? 'these pay' : 'they pay') + ' it, before charges.';
  } else t += 'Nothing is left to come from selling.';
  if (has(N.isaAside)) t += ' Your ISA, ' + gbp(N.isaAside) + ', is kept aside by your plan and is not counted in this.';
  return '<p data-held-years-near="1">' + esc(t) + '</p>';
}

/** What taking money early from later years leaves unpaid in the years after, and from when, in one sentence. */
function laterLeavesWords(LY) {
  if (!LY) return '';
  return LY.first && has(LY.short) ? 'That leaves less for the later years: ' + gbp(LY.short) + ' of them is not paid, from ' + ty(LY.first.Y) + ' (age ' + LY.first.age + ').' : 'That leaves less for the later years, and they are still paid in full.';
}

/**
 * The years paid in part from money held for later years (heldYearsOf `later`), said after the count of years paid, with what
 * it leaves unpaid later when the lines about the years before the first gilt do not say it. '' when no year takes from them.
 */
function laterYearsWords(Y) {
  const LY = Y.later;
  if (!LY || !LY.years.length) return '';
  const ys = LY.years;
  const s = ' ' + (ys.length === 1 ? ty(ys[0]) + ' is' : ys.length + ' years (' + ys.map(ty).join(', ') + ') are') + ' paid in part from money held for later years, taken early.';
  return Y.near && has(Y.near.fromLater) ? s : s + ' ' + laterLeavesWords(LY);
}

/** The kinds sold over the years, in words. */
function soldKinds(rows) {
  const k = Object.keys(SOLD_WORDS).filter((x) => rows.some((r) => has(r.sold[x]))).map((x) => SOLD_WORDS[x]);
  return k.length <= 1 ? (k[0] || 'nothing') : k.slice(0, -1).join(', ') + ' and ' + k[k.length - 1];
}

/** What the table starts from and ends with, by kind: each kind held = what it pays + what charges take + what is left. */
function reconcileHtml(Y) {
  const S = Y.start, E = Y.end || {}, T = Y.totals, C = Y.charges || { shares: 0, own: 0 };
  const lines = [];
  // a short gilt's rest is said as the total said less the worth said (heldGilts.restSaidOf), as the gilt's own line below says them
  const X = +T.arrives || 0, G = Array.isArray(Y.forCash) && Y.forCash.length && Y.forCash.every((g) => g.said) ? Y.forCash.reduce((t, g) => t + g.said.all, 0) : +T.cashArrives || 0;
  if (has(S.cash) || has(T.carriedOn) || has(X) || has(G)) lines.push('Cash: ' + gbp(S.cash) + ' held, ' + (has(X) ? gbp(X) + ' you expect in the years what you take covers, ' : '') + (has(G) ? gbp(G) + ' a short gilt pays above what it is worth today, ' : '') + 'and ' + gbp(T.carriedOn) + ' your gilts pay above their years’ need; ' + gbp(T.fromCash + T.fromCarried + (+T.fromLump || 0)) + ' of it pays years above, ' + gbp(E.cash) + ' is left at the end.');
  if (has(T.fromLater)) lines.push('Money held for later years: ' + gbp(T.fromLater) + ' taken early for the years above; ' + gbp(T.madeGood) + ' of what your gilts pay in later years makes it good' + (has(T.madeGood - T.fromLater) ? ', with the ' + gbp(T.madeGood - T.fromLater) + ' they would have earned in the meantime' : '') + '.');
  if (has(S.bonds)) lines.push('Bonds outside the ladder: ' + gbp(S.bonds) + ' held; ' + gbp(T.bonds) + ' sold for the years above, ' + gbp(E.bonds) + ' left at the end.');
  if (has(S.own)) lines.push('Other holdings: ' + gbp(S.own) + ' held; ' + gbp(T.own) + ' sold, ' + gbp(C.own) + ' in charges, ' + gbp(E.own) + ' left at the end.');
  if (has(S.shares)) lines.push('Shares: ' + gbp(S.shares) + ' held; ' + gbp(T.shares) + ' sold, ' + gbp(C.shares) + ' in charges, ' + gbp(E.shares) + ' left at the end.');
  for (const g of Y.forCash || []) lines.push(g.name + ' is a fixed-interest gilt ending before your plan’s first rung year: it is counted with your cash for these years at what it is worth today, ' + gbp(g.start != null ? g.start : g.amount) + ', in the cash above' + (has(g.amount - (g.start != null ? g.start : g.amount)) ? ', and pays ' + gbp(g.amount) + ' in all with its interest, the rest coming into your cash in the year it is paid' : '') + '; it ends on ' + dayWords(g.ends) + ', and payments before that day come from what else you hold.');
  if (Y.list) lines.push('Your gilts on your list are worth ' + gbp(Y.list.valueCounted) + ' today and pay ' + gbp(T.byGilts + T.carriedOn + (+T.madeGood || 0) - (+Y.list.valueBeyond || 0)) + ' over these years, in today’s money' + (has(Y.list.valueBeyond) ? '; ' + gbp(Y.list.valueBeyond) + ' more of them, ending after your plan, counts in its last year as money left at the end' : '') + (has(Y.list.valueOutside) ? '; ' + gbp(Y.list.valueOutside) + ' more is counted with the bonds outside the ladder' : '') + '.');
  if (Y.isa && has(Y.isa.amount)) lines.push(Y.isa.in === 'list' ? 'Your ISA (' + gbp(Y.isa.amount) + ') is in the holdings above, held as your list holds it.' : 'Your ISA (' + gbp(Y.isa.amount) + ') is in the ' + (Y.isa.in === 'shares' ? 'shares' : 'cash') + ' above, as your plan has it.');
  if (!lines.length) return '';
  return '<ul class="hint" data-held-years-sums="1" style="margin:4px 0 0 18px;">' + lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>';
}

/** The Stress tester's section (see the header). */
export function heldYearsSection(Y, planLadderHtml = '') {
  const t = heldYearsHtml(Y);
  return (t || '') + (planLadderHtml ? '<details style="margin-top:10px;" data-plan-ladder="1"><summary class="hint" style="cursor:pointer;">Your plan’s ladder, year by year: what your plan sets out, not what you hold</summary>' + planLadderHtml + '</details>' : '');
}

/** The rows as words (tests and checks): "2027/28: £27,300 — gilts £11,806; cash £10,200; selling bonds £5,294". */
export function heldYearsText(Y) {
  if (!Y || !Array.isArray(Y.rows)) return [];
  return Y.rows.map((r) => ty(r.Y) + ': ' + gbp(r.need) + ' — ' + [has(r.byGilts) ? 'gilts ' + gbp(r.byGilts) : '', has(r.fromCarried) ? 'carried ' + gbp(r.fromCarried) : '', has(r.fromCash) ? 'cash ' + gbp(r.fromCash) : '', has(r.fromLump) ? 'expected ' + gbp(r.fromLump) : '', has(r.soldTotal) ? 'selling ' + soldWords(r.sold) : '', has(r.fromLater) ? 'from later years ' + gbp(r.fromLater) : '', has(r.short) ? 'not paid ' + gbp(r.short) : ''].filter(Boolean).join('; '));
}

/** The Stress tester's ladder section for a run (see the header): the shell adds the State Pension alert before it. */
export function stressLadderHtml(r, { heldYears = null, yields = null } = {}) {
  if (!r || !r.plan) return '';
  if (r.asHeld) return heldYearsSection(heldYears, ladderScheduleHtml(r.plan, { yields, planWords: true, planLead: true }));
  return ladderScheduleHtml(r.plan, { yields });
}
