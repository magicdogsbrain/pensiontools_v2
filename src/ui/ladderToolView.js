/**
 * Tools (7.23.0): "Price a gilt ladder" — what a set income for set tax years costs today at one yield, through the
 * planner's own schedule view (ladderScheduleView.exampleScheduleHtml: the same table, the same sum, LadderYield.scheduleCost).
 * No gilt is named, no price is shown and no amount to order is worked out; a year after the last gilt in issue is said, not
 * priced. Pure: HTML strings.
 *
 *   LADDER_WORDS
 *   ladderFormHtml({ where, basis, yields, todayIso, values })   the boxes
 *   ladderYieldLine(rises, yields)                                which yield the box starts at, and where it came from
 *   ladderPricedHtml({ rows, y, rises, amount, typed })          the cost today, at half a point either side, a row a year
 */
import { exampleScheduleHtml, yieldFromWords } from './ladderScheduleView.js';
import { LADDER_YIELD_ASSUMPTION, yieldWords, isYield } from '../services/LadderYield.js';
import { taxYearsOffered, ladderCostOf, ladderYieldFor, OLDEST } from '../answers/plan/bought.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const ty = (Y) => Y + '/' + String(Y + 1).slice(2);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : String(iso || ''); };
const pctBox = (y) => (isYield(y) ? String(Math.round(y * 10000) / 100) : '');

export const LADDER_WORDS = Object.freeze({
  amount: 'Amount a year (£)',
  amountHint: { cpi: 'In today’s money: each year’s amount rises with prices.', level: 'In pounds: the same sum every year, worn down by rising prices.' },
  from: 'First tax year',
  to: 'Last tax year',
  rises: 'How it pays',
  cpi: 'Rising with prices',
  level: 'Fixed in pounds',
  yieldPct: 'Yield (% a year)',
  firstNote: 'This tax year’s money is needed now, so the first year offered is next tax year.',
  press: 'Price it',
  what: 'Held to each year’s end, a ladder pays what it says whatever markets do; sold early, it is worth what the market pays that day, which the planner does not follow.',
  beyond: '{from}{to} come after {last}, the last year a gilt in issue runs to on {asOf}, so they are not priced here.',
  trialPriced: 'Your plan is tested with the years that are priced.'
});

/** Which yield the box starts at, and where it came from (the plan's own, or the planner's dated assumption). */
export function ladderYieldLine(rises, yields) {
  const ys = yields || {};
  if (rises === 'level') {
    const own = ys.cashFrom === 'plan';
    return 'Your plan’s yield for a fixed ladder: ' + yieldWords(isYield(ys.cash) ? ys.cash : LADDER_YIELD_ASSUMPTION.cash, 2) + ' a year in pounds ('
      + (own ? 'your plan’s own' : 'our assumption, set by hand on ' + dayWords(LADDER_YIELD_ASSUMPTION.asOf) + ' from ' + LADDER_YIELD_ASSUMPTION.source) + '). You can type another.';
  }
  return 'Your plan’s yield for a ladder that rises with prices: ' + yieldWords(isYield(ys.real) ? ys.real : LADDER_YIELD_ASSUMPTION.real, 2) + ' a year above prices (' + yieldFromWords(ys) + '). You can type another.';
}

/** The boxes. `basis` the plan's (null: no plan), for the ages beside the years; `yields` the plan's or the assumption's. */
export function ladderFormHtml({ where, basis = null, yields = null, todayIso, values = {} }) {
  const W = LADDER_WORDS;
  const id = (k) => where + '-ladder-' + k;
  const rises = values.rises === 'level' ? 'level' : 'cpi';
  const ageAt = (Y) => (basis && Number.isFinite(basis.startAge) && Number.isFinite(basis.runFirstTaxYear) ? basis.startAge + (Y - basis.runFirstTaxYear) : null);
  // with a plan, the years to the oldest age a plan may run to; with none, to a few years past the last gilt in issue
  const all = taxYearsOffered(todayIso);
  const years = all.filter((Y) => ageAt(Y) == null || ageAt(Y) <= OLDEST).length ? all.filter((Y) => ageAt(Y) == null || ageAt(Y) <= OLDEST) : all.slice(0, 1);
  const from = years.includes(+values.fromTaxYear) ? +values.fromTaxYear : years[0];
  const to = years.includes(+values.toTaxYear) ? +values.toTaxYear : years[Math.min(9, years.length - 1)];
  const opts = (sel) => years.map((Y) => '<option value="' + Y + '"' + (Y === sel ? ' selected' : '') + '>' + ty(Y) + (ageAt(Y) != null ? ' (age ' + ageAt(Y) + ')' : '') + '</option>').join('');
  const y = values.yieldPct != null && values.yieldPct !== '' ? values.yieldPct : pctBox(ladderYieldFor(rises, yields).y);
  return '<div class="form-grid" data-ladder-form="1">'
    + '<div class="form-group"><label for="' + id('amount') + '">' + esc(W.amount) + '</label><input type="text" inputmode="decimal" id="' + id('amount') + '" name="amount" value="' + esc(values.amount ?? '') + '" autocomplete="off"></div>'
    + '<div class="form-group"><label for="' + id('rises') + '">' + esc(W.rises) + '</label><select id="' + id('rises') + '" name="rises" data-on-change="toolsLadderRises(this)">'
    + ['cpi', 'level'].map((k) => '<option value="' + k + '"' + (k === rises ? ' selected' : '') + '>' + esc(W[k]) + '</option>').join('') + '</select></div>'
    + '<div class="form-group"><label for="' + id('fromTaxYear') + '">' + esc(W.from) + '</label><select id="' + id('fromTaxYear') + '" name="fromTaxYear">' + opts(from) + '</select></div>'
    + '<div class="form-group"><label for="' + id('toTaxYear') + '">' + esc(W.to) + '</label><select id="' + id('toTaxYear') + '" name="toTaxYear">' + opts(to) + '</select></div>'
    + '<div class="form-group"><label for="' + id('yieldPct') + '">' + esc(W.yieldPct) + '</label><input type="text" inputmode="decimal" id="' + id('yieldPct') + '" name="yieldPct" value="' + esc(y) + '" autocomplete="off"></div>'
    + '</div>'
    + '<p class="hint" data-ladder-hint="1" style="margin:4px 0 8px;">' + esc(W.amountHint[rises] + ' ' + ladderYieldLine(rises, yields) + ' ' + W.firstNote) + '</p>'
    + '<div class="row-flex" style="gap:8px;align-items:center;"><button type="button" data-testid="tools-ladder-work" data-on-click="workToolLadder(this)">' + esc(W.press) + '</button><span class="hint" data-tools-status="ladder" role="status" aria-live="polite"></span></div>';
}

/** The cost today, at half a point either side, and a row a year through the schedule view; the years not priced said. */
export function ladderPricedHtml({ rows, y, rises, amount }) {
  const W = LADDER_WORDS;
  const priced = rows.filter((r) => r.priced), later = rows.filter((r) => !r.priced);
  const c = ladderCostOf(rows, y);
  let h = '<div data-testid="tools-ladder-priced">';
  if (priced.length) {
    const first = priced[0].taxYear, last = priced[priced.length - 1].taxYear;
    const kind = rises === 'level' ? 'fixed' : 'rising';
    h += '<p style="margin:0 0 6px;" data-testid="tools-ladder-cost">' + esc(gbp(amount) + ' a year ' + (rises === 'level' ? 'in pounds' : 'in today’s money, rising with prices,') + ' for ' + priced.length + (priced.length === 1 ? ' tax year' : ' tax years') + ', ' + ty(first) + (last !== first ? ' to ' + ty(last) : '')
      + ', costs about ' + gbp(c.cost) + ' today at ' + yieldWords(y, 2) + ' a year' + (rises === 'level' ? '' : ' above prices') + '; at ' + yieldWords(y - 0.005, 2) + ', ' + gbp(c.lower.cost) + '; at ' + yieldWords(y + 0.005, 2) + ', ' + gbp(c.higher.cost) + '. A lower yield costs more.') + '</p>';
    h += exampleScheduleHtml(priced, { y, open: true, away: true, kind, summary: 'A row a year: how far away, and what that year costs today' });
  }
  if (later.length) {
    const a = later[0].taxYear, b = later[later.length - 1].taxYear;
    h += '<p class="hint" data-testid="tools-ladder-beyond" style="margin:6px 0 0;">' + esc(W.beyond.replace('{from}', ty(a)).replace('{to}', b !== a ? ' to ' + ty(b) : '').replace('{last}', LADDER_YIELD_ASSUMPTION.lastLinkerYear).replace('{asOf}', dayWords(LADDER_YIELD_ASSUMPTION.asOf))
      + (priced.length ? ' ' + W.trialPriced : '')) + '</p>';
  }
  return h + '</div>';
}
