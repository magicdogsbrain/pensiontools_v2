/**
 * Tools (7.23.0): "I've been quoted an annuity" and, beside it, the words both tools share for "your plan with this bought"
 * (answers/plan/boughtRun.js). Pure: HTML strings. Tell, never instruct; nothing here says whether to buy. Today's money,
 * after tax unless a line says before tax.
 *
 *   BOUGHT_WORDS, QUOTE_WORDS                  the words
 *   quoteFormHtml({ where, basis, values })    the quote's boxes (an age box only with no plan)
 *   quoteFactsHtml(facts, { sexes })           the quote in plain terms, no plan needed (bought.js quoteFactsOf)
 *   quoteFactListHtml()                        what is true of every annuity, with the public pages that say so
 *   sidesHtml(asIs, bought)                    the two sides as a small table, and the sentence that reads them
 *   sidesSentence(asIs, bought)                that sentence alone
 *   taxFreeSentence(access, took)              how the tax-free part is counted, in one sentence (`took`: what a trial took, once worked)
 *   whyNotSentence(why, basis, extra)          why the plan is not run, in one sentence
 *   wherePlanTypedHtml()                       where the two changes are typed, to make them part of a plan
 */
import { leftText, pctText, CHANCE_BARS } from '../services/OneAnswer.js';
import { PRICES, OLDEST } from '../answers/plan/bought.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');
const pricesPct = (p = PRICES) => (Math.round(p * 1000) / 10) + '%';

/** Public pages only, opened in a new tab; nothing about the person is sent. */
export const MONEYHELPER_COMPARE_URL = 'https://comparison.moneyhelper.org.uk/en/tools/annuities';
export const MONEYHELPER_ANNUITIES_URL = 'https://www.moneyhelper.org.uk/en/pensions-and-retirement/taking-your-pension/guaranteed-retirement-income-annuities-explained';
const link = (url, text) => '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text) + '</a>';

export const BOUGHT_WORDS = Object.freeze({
  asIs: 'Your plan as it is',
  bought: 'With this bought',
  tableNote: 'Your plan’s own test, on the same futures, with only this changed. Today’s money, after tax. Nothing is saved.',
  working: 'Working out your plan as it is (1 of 2)…',
  workingBought: 'Working out your plan with this bought (2 of 2)…',
  failed: 'This could not be worked out.',
  noPlan: 'With a plan open in the planner, this also shows your plan with it bought, beside your plan as it is.',
  unread: 'Your plan could not be read, so it is not tested here.',
  taxFreeUfpls: 'Your plan takes a quarter of each payment from your pension tax-free, so here the money for the purchase takes its quarter with it: what leaves your pension is the cost and a third more (less near the tax-free limit), and that third is tax-free cash that goes where your plan puts any lump sum, this year’s ISA allowance first unless your ISA is held, then a taxable account.',
  taxFreeUfplsNone: 'Your plan takes a quarter of each payment from your pension tax-free, up to the tax-free limit. What is left in your pension after this purchase can still take the whole of that limit, so here only the cost leaves your pension and no tax-free cash goes with it.',
  taxFreeDrawdown: 'Your plan counts every pound it draws from your pension as taxable, so here the cost leaves your pension and no tax-free cash goes with it.',
  firstRow: '“The money lasts” counts your pots. In a future where they run out, what was bought still pays in the years it covers: the rows “Income whatever markets do” show what arrives then.',
  firstRowCut: '“Income paid in full” counts what your pots could pay. In a future where it was not, what was bought still pays in the years it covers: the rows “Income whatever markets do” show what arrives then.',
  why: {
    saving: 'Your plan is still saving (it starts drawing in {year}), so a purchase made today is not tested in it here; the sums above need no plan.',
    way: 'Your way of drawing ({way}) already buys a ladder or a floor, so a purchase on top of it is not tested here; the sums above need no plan.',
    phased: 'Your plan takes a quarter of each payment tax-free for its first years only, so which part of the cost would be tax-free cannot be said, and it is not tested here; the sums above need no plan.',
    noPots: 'Your plan holds no pension to buy from, so it is not tested here.',
    tooDear: 'That would take {total} from your pension, which holds {pension}, so it is not tested here.',
    nothingPriced: 'Every year asked for is after the last gilt in issue, so nothing is priced and your plan is not tested with it.',
    boxes: 'A box above needs a figure in range.'
  },
  whereTyped: 'Nothing here changes your plan. To make a purchase part of it, the pots are typed in Stress tester → Settings under “Your allocation”, and the income under “Income streams & lump sums”.'
});

export const QUOTE_WORDS = Object.freeze({
  cost: 'What it costs (£)',
  annual: 'What it pays a year, before tax (£)',
  rises: 'How it rises',
  level: 'Level: the same pounds every year',
  cpi: 'Rising with prices',
  age: 'Your age today',
  ageHint: 'Used for the pay-back age and the life tables. Optional.',
  fixedNote: 'A quote that rises by a fixed percentage a year cannot be tested here: the planner has no income that rises that way.',
  startsNow: 'It starts paying now.',
  press: 'Work it out',
  pressAgain: 'Work it out again',
  planAge: 'Your age today, from your plan: {age}. It starts paying now.'
});

const sexWord = (s) => (s === 'm' ? 'men' : 'women');

/** The quote's boxes. `where` keeps the tab's ids apart from the dialog's; `basis` the plan's (null: no plan). */
export function quoteFormHtml({ where, basis = null, values = {} }) {
  const W = QUOTE_WORDS;
  const id = (k) => where + '-quote-' + k;
  const v = (k) => (values[k] == null ? '' : esc(values[k]));
  const box = (k, label, extra = '') => '<div class="form-group"><label for="' + id(k) + '">' + esc(label) + '</label><input type="text" inputmode="decimal" id="' + id(k) + '" name="' + k + '" value="' + v(k) + '" autocomplete="off"' + extra + '></div>';
  const rises = values.rises === 'cpi' ? 'cpi' : 'level';
  let h = '<div class="form-grid" data-quote-form="1">' + box('cost', W.cost) + box('annual', W.annual)
    + '<div class="form-group"><label for="' + id('rises') + '">' + esc(W.rises) + '</label><select id="' + id('rises') + '" name="rises">'
    + ['level', 'cpi'].map((k) => '<option value="' + k + '"' + (k === rises ? ' selected' : '') + '>' + esc(W[k]) + '</option>').join('') + '</select></div>';
  if (!basis) h += box('age', W.age);
  h += '</div>';
  const lead = basis && isNum(basis.ageNow) ? W.planAge.replace('{age}', basis.ageNow) : basis ? W.startsNow : W.ageHint + ' ' + W.startsNow;
  h += '<p class="hint" style="margin:4px 0 8px;">' + esc(lead + ' ' + W.fixedNote) + '</p>';
  h += '<div class="row-flex" style="gap:8px;align-items:center;"><button type="button" data-testid="tools-quote-work" data-on-click="workToolQuote(this)">' + esc(W.press) + '</button><span class="hint" data-tools-status="quote" role="status" aria-live="polite"></span></div>';
  return h;
}

/** Of 20 people the age today, about how many live to the pay-back age: the plan's person, or a man and a woman. */
function aliveWords(facts, ageNow) {
  if (!facts.payback || !isNum(facts.payback.age) || !facts.alive.length) return '';
  const to = facts.payback.age;
  if (facts.alive.length === 1) return 'Of 20 ' + sexWord(facts.alive[0].sex) + ' aged ' + ageNow + ' today, about ' + facts.alive[0].of20 + ' live to ' + to + ' (the planner’s life tables).';
  const [a, b] = facts.alive;
  return 'Of 20 ' + sexWord(a.sex) + ' aged ' + ageNow + ' today, about ' + a.of20 + ' live to ' + to + '; of 20 ' + sexWord(b.sex) + ', about ' + b.of20 + ' (the planner’s life tables; no sex is given, so both are shown).';
}

/** The quote in plain terms, before tax. `ageNow` the age the sums used (null: none given). */
export function quoteFactsHtml(facts, { ageNow = null } = {}) {
  const f = facts;
  const lines = [];
  lines.push('For ' + gbp(f.cost) + ' it pays ' + gbp(f.annual) + ' a year before tax: ' + gbp(f.per100k) + ' a year for each £100,000 it costs.');
  const counted = f.rises === 'level'
    ? 'Counted in today’s money, with prices rising ' + pricesPct(f.prices) + ' a year (the planner’s own assumption), what it pays'
    : 'Rising with prices, what it pays, in today’s money,';
  if (f.payback) lines.push(counted + ' adds up to what it costs after ' + f.payback.years + (f.payback.years === 1 ? ' year' : ' years') + (isNum(f.payback.age) ? ', at age ' + f.payback.age : '') + '.');
  else if (f.never) lines.push(counted + ' never adds up to what it costs, however long it pays.');
  else lines.push(counted + ' does not add up to what it costs by age ' + OLDEST + '.');
  const alive = aliveWords(f, ageNow);
  if (alive) lines.push(alive);
  if (f.worth) lines.push('Paid in the same pounds every year, a year of it buys what ' + gbp(f.worth[10]) + ' buys today after 10 years, and what ' + gbp(f.worth[20]) + ' buys today after 20 years (prices rising ' + pricesPct(f.prices) + ' a year).');
  else lines.push('Rising with prices, a year of it buys after 10 years and after 20 years what ' + gbp(f.annual) + ' buys today.');
  return '<div data-testid="tools-quote-facts"><div class="section-title" style="font-size:13px;">The quote, before tax</div><ul style="margin:4px 0 0 18px;">' + lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul></div>';
}

/** What is true of every annuity, each with the public page that says so. */
export function quoteFactListHtml() {
  return '<div data-testid="tools-quote-true" style="margin-top:10px;"><div class="section-title" style="font-size:13px;">True of every annuity</div><ul style="margin:4px 0 0 18px;">'
    + '<li>Once its cooling-off time (usually 30 days) is over, an annuity cannot be cancelled: it cannot be changed or cashed in (' + link(MONEYHELPER_ANNUITIES_URL, 'MoneyHelper on annuities') + ').</li>'
    + '<li>Quotes differ between providers, and with your health and way of life: ' + link(MONEYHELPER_COMPARE_URL, 'MoneyHelper’s annuity comparison tool') + ' shows quotes from across the market.</li>'
    + '<li>An annuity on your life alone stops when you die: unless it carries a guarantee period or value protection, nothing of what it cost is passed on. Your plan’s test counts every future to its last year, as for someone who lives that long.</li>'
    + '<li>A quote that carries on paying a partner after you die is tested here for your own lifetime only.</li>'
    + '</ul></div>';
}

const lastsLabel = (f) => (f.kind === 'cut' ? 'Income paid in full to ' : 'The money lasts to ') + f.toAge;
const lastsValue = (f) => 'in ' + n0(f.lastN) + ' of ' + n0(f.futures) + ' futures (' + pctText(f.chancePct, 1, CHANCE_BARS) + ')';
const cutValue = (f) => n0(f.cut.n) + ' of ' + n0(f.cut.of) + (f.cut.n > 0 && f.cut.perYear > 0 ? ', typically ' + gbp(f.cut.perYear) + ' a year' : '');

/** The rows of the two sides: [label, as it is, with it bought]. */
function rowsOf(asIs, res) {
  const a = asIs, b = res.figures;
  const rows = [
    [lastsLabel(a), lastsValue(a), lastsValue(b)],
    ['Left at ' + a.toAge + ' in a poor future (1 in 10 end with less)', leftText(a.bad), leftText(b.bad)],
    ['Left at ' + a.toAge + ' in a middle future', leftText(a.mid), leftText(b.mid)],
    ['Left at ' + a.toAge + ' in a good future (1 in 10 end with more)', leftText(a.good), leftText(b.good)],
    ['Futures in which income was cut', cutValue(a), cutValue(b)]
  ];
  const before = new Map((res.floorAsIs || []).map((x) => [x.k, x.net]));
  for (const x of b.floor) rows.push(['Income whatever markets do at ' + x.age + ', a year after tax', gbp(before.get(x.k) || 0), gbp(x.net)]);
  const t = res.took;
  rows.push(['Leaves your pension now', '—', gbp(t.total) + (t.taxFree > 0 ? ' (' + gbp(t.cost) + ' buys it, ' + gbp(t.taxFree) + ' is tax-free cash)' : '')]);
  return rows;
}

/** The sentence that reads the two sides: the figures side by side, no judgement. */
export function sidesSentence(asIs, res) {
  const a = asIs, b = res.figures;
  const what = a.kind === 'cut' ? 'your income is paid in full to ' + a.toAge : 'the money lasts to ' + a.toAge;
  const pair = (x, y) => (x === y ? x + ' on both sides' : x + ' rather than ' + y);
  // a count the same on both sides says so after its noun ("in 980 of 1,000 futures on both sides")
  const count = (x, y, noun) => (x === y ? x + noun + ' on both sides' : x + ' rather than ' + y + noun);
  let s = 'With this bought, ' + what + ' in ' + count(n0(b.lastN), n0(a.lastN), ' of ' + n0(a.futures) + ' futures');
  if (b.lastN === a.lastN && b.chancePct !== a.chancePct) s += ' (' + pctText(b.chancePct, 1, CHANCE_BARS) + ' rather than ' + pctText(a.chancePct, 1, CHANCE_BARS) + ')';
  s += '; a poor future leaves ' + pair(leftText(b.bad), leftText(a.bad)) + ', a middle one ' + pair(leftText(b.mid), leftText(a.mid)) + ' and a good one ' + pair(leftText(b.good), leftText(a.good));
  s += '; income was cut in ' + count(n0(b.cut.n), n0(a.cut.n), ' futures');
  const before = new Map((res.floorAsIs || []).map((x) => [x.k, x.net]));
  const fl = b.floor.filter((x) => (before.get(x.k) || 0) !== x.net);
  if (fl.length) {
    const ends = fl.length > 1 ? [fl[0], fl[fl.length - 1]] : [fl[0]];
    s += '; income whatever markets do is ' + ends.map((x) => gbp(x.net) + ' a year rather than ' + gbp(before.get(x.k) || 0) + ' at ' + x.age).join(', and ');
  }
  return s + '.';
}

/** The two sides as a small table, and the sentence that reads them. */
export function sidesHtml(asIs, res) {
  const W = BOUGHT_WORDS;
  const th = (t) => '<th scope="col" style="text-align:left;padding:6px 8px;">' + esc(t) + '</th>';
  const body = rowsOf(asIs, res).map((r) => '<tr><th scope="row" style="text-align:left;padding:6px 8px;border-top:1px solid var(--border);font-weight:normal;">' + esc(r[0]) + '</th>'
    + '<td style="padding:6px 8px;border-top:1px solid var(--border);">' + esc(r[1]) + '</td><td style="padding:6px 8px;border-top:1px solid var(--border);">' + esc(r[2]) + '</td></tr>').join('');
  return '<div class="table-scroll-container"><table data-testid="tools-sides" style="border-collapse:collapse;width:100%;font-size:13px;"><caption class="hint" style="text-align:left;caption-side:top;padding:0 0 4px;">' + esc(W.tableNote) + '</caption>'
    + '<thead><tr><th></th>' + th(W.asIs) + th(W.bought) + '</tr></thead><tbody>' + body + '</tbody></table></div>'
    + '<p data-testid="tools-sides-words" style="margin:8px 0 0;">' + esc(sidesSentence(asIs, res)) + '</p>'
    + '<p class="hint" data-testid="tools-first-row" style="margin:6px 0 0;">' + esc(asIs.kind === 'cut' ? W.firstRowCut : W.firstRow) + '</p>';
}

/** How the tax-free part is counted, in one sentence. A pension large enough that the purchase carries no tax-free cash (bought.js taxFreeOf gives none) says so. */
export const taxFreeSentence = (access, took = null) => (access !== 'ufpls' ? BOUGHT_WORDS.taxFreeDrawdown : took && took.cost > 0 && !(took.taxFree > 0) ? BOUGHT_WORDS.taxFreeUfplsNone : BOUGHT_WORDS.taxFreeUfpls);

/** Why the plan is not run, in one sentence. */
export function whyNotSentence(why, basis = {}, extra = {}) {
  const w = BOUGHT_WORDS.why[why];
  if (!w) return BOUGHT_WORDS.failed;
  return w.replace('{year}', basis && isNum(basis.firstTaxYear) ? basis.firstTaxYear + '/' + String(basis.firstTaxYear + 1).slice(2) : 'a later year')
    .replace('{way}', (basis && basis.way) || '').replace('{total}', gbp(extra.total)).replace('{pension}', gbp(basis && basis.pension));
}

export const wherePlanTypedHtml = () => '<p class="hint" data-testid="tools-where-typed" style="margin:8px 0 0;">' + esc(BOUGHT_WORDS.whereTyped) + '</p>';
