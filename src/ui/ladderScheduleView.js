/**
 * A gilt ladder on screen, as income by year (7.15.0): the years, what each takes from the pot in today's money, how it is
 * paid (cash set aside, or a rung — "an index-linked gilt ending in or just before the year the money is needed"), and
 * what it costs today at the plan's ONE yield, with the cost at half a point lower and higher beside it. No gilt is named,
 * no price is shown and no amount to order is worked out; the public list of gilts in issue is linked. Pure: HTML strings.
 *
 *   ladderRowsOfPlan(plan)                         the rows of a built ladder (buildGiltLadder, or a plan document's)
 *   ladderScheduleHtml(plan, { yields, ... })      the table for a built ladder
 *   exampleScheduleHtml(rows, { y, caption })      a bought way's rungs (k years away), costed at the plan's yield
 *   yieldLineHtml(yields)                          the one line that says which yield and where it came from
 *   ladderCostedWords(yields)                      the strategy card's line on how rungs are costed (plain text)
 *   runHasRungs(r)                                 whether a way's run holds or buys any rung (the line above is said only then)
 */
import { scheduleCost, yieldWords, RUNG_KIND_WORDS, GILTS_IN_ISSUE_URL, LADDER_YIELD_ASSUMPTION, rungKeyOf } from '../services/LadderYield.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const ty = (Y) => Y + '/' + String(Y + 1).slice(2);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : String(iso || ''); };

/** The words for where a plan's yield came from. */
export function yieldFromWords(yields) {
  const y = yields || {};
  if (y.realFrom === 'cost') return 'the yield that keeps your ladder’s cost where it was on the last gilt prices we used, not what gilts pay today';
  if (y.realFrom === 'plan') return 'your plan’s own';
  return 'our assumption, set by hand on ' + dayWords(LADDER_YIELD_ASSUMPTION.asOf) + ' from the Bank of England’s published yield curves';
}

/**
 * The strategy card's line on how a ladder's rungs are costed, as its schedule costs them: at one yield for every year (no
 * curve), the plan's, and where that yield came from. Plain text.
 */
export function ladderCostedWords(yields) {
  const y = yields || {};
  if (!(typeof y.real === 'number' && Number.isFinite(y.real))) return 'Ladder rungs are costed at one yield for every year.';
  return 'Ladder rungs are costed at one yield for every year, ' + yieldWords(y.real, 2) + ' a year above inflation (' + yieldFromWords(y) + ').';
}

/**
 * (7.36.0) Whether a way's run holds or buys any index-linked rung, read from its own result: a ladder way tested on what is
 * held, the ladder years held; the full ladder (and with rotation), its gilts; a floor bought by contract, its cost; the gilts to
 * the State Pension, a year beyond its cash years; Ladder & Ratchet buys rungs as it goes. Pots & Valves and Buckets in order:
 * none. The strategy card says how rungs are costed only where this is true.
 */
export function runHasRungs(r) {
  if (!r) return false;
  const sg = r.signature || {};
  if (r.asHeld && r.held && Number.isFinite(+r.held.ladderYears)) return +r.held.ladderYears > 0;
  switch (r.strategyId) {
    case 'full-il-gilt': case 'gilt-rotation': return +sg.orders > 0 || +sg.giltsCost > 0;
    case 'ladder-and-ratchet': return true;
    case 'bridge-and-engine': return +sg.B > (+sg.cashYears || 0);
    case 'floor-to-age': return +sg.A > 0 && +sg.floorCost > 0;
    case 'floor-the-schedule': case 'floor-and-flex': return +sg.floorCost > 0;
    default: return false;
  }
}

/** "Priced at 2.0% a year above inflation (our assumption, set by hand on …)." */
export function yieldLineHtml(yields) {
  const y = yields || {};
  return 'Priced at <strong>' + esc(yieldWords(y.real, 2)) + ' a year above inflation</strong> (' + esc(yieldFromWords(y)) + '). You can change it in Settings, under “Gilt ladder yield”.';
}

/**
 * The rows of a built ladder: each tax year with its age, what it takes from the pot, how it is paid and what that costs
 * today. A ladder locked before 7.15.0 bought some gilts for two years: each year carries its share of the gilt's cost.
 */
export function ladderRowsOfPlan(plan) {
  if (!plan || !Array.isArray(plan.years)) return [];
  const byKey = new Map((plan.orders || []).map((o) => [rungKeyOf(o), o]));
  const lastHeld = (plan.years || []).filter((y) => y.held && y.matures).map((y) => String(y.matures).slice(0, 4))[0] || null;
  return plan.years.map((yr) => {
    const kind = yr.from === 'cash' ? 'cash' : yr.from === 'none' ? 'none' : 'rung';
    const o = kind === 'rung' ? byKey.get(yr.from) : null;
    const cost = kind === 'cash' ? (+yr.cost || +yr.need || 0) : o ? (+o.cost || 0) * ((+yr.need || 0) / Math.max(1, +o.pays || 0)) : 0;
    return { Y: +yr.Y, age: yr.age, need: +yr.need || 0, sp: +yr.sp || 0, gross: +yr.gross || 0, kind, ends: kind === 'rung' ? (yr.matures || null) : null, held: !!yr.held, cost, lastHeld };
  });
}

const paidByWords = (r, plan = false) => r.kind === 'cash' ? (plan ? 'The plan sets cash aside' : 'Cash set aside')
  : r.kind === 'none' ? 'Not covered'
    : !(r.need > 0) ? 'Nothing needed from the pot'
      : (plan ? 'The plan’s rung, ending by ' : 'A rung ending by ') + esc(dayWords(r.ends || (r.Y + '-03-31'))) + (r.held ? ' <span class="hint">(no index-linked gilt runs later: held until the year)</span>' : '');

/** (holdings as held) The title the plan's own ladder carries wherever what is held is shown beside it, or the test is on it. */
export const PLAN_LADDER_TITLE = 'Your plan’s ladder, year by year';
export const PLAN_LADDER_LEAD = 'What your plan sets out: the years it sets cash aside for, and a rung for each later year, costed at one yield. It is the plan’s, not a list of what you hold.';

/**
 * The table for a built ladder. `yields` is the plan's (LadderYield.ladderYieldsOf); a ladder built from one yield is also
 * costed at half a point lower and higher. A ladder locked before 7.15.0 shows its years and costs as locked. `on`: the day
 * the costs were worked out, in words, on a page read later (a plan document): its cost is said on that day, never "today".
 */
export function ladderScheduleHtml(plan, { yields = null, title = 'Your ladder, year by year', lockedNote = '', on = '', planWords = false, planLead = false } = {}) {
  const rows = ladderRowsOfPlan(plan);
  if (!rows.length) return '';
  const fromYield = plan && Number.isFinite(+plan.realYield);
  const y = fromYield ? +plan.realYield : null;
  // (holdings as held) `planWords`: the plan's own ladder, said as the plan's, never as what is held
  let h = '<div class="section-title" style="font-size:13px;margin-top:10px;">' + esc(planWords && title === 'Your ladder, year by year' ? PLAN_LADDER_TITLE : title) + '</div>';
  if (planLead) h += '<p class="hint" data-plan-ladder-lead="1">' + esc(PLAN_LADDER_LEAD) + '</p>';
  if (lockedNote) h += '<p class="hint">' + lockedNote + '</p>';
  h += '<div class="table-scroll-container"><table><thead><tr><th>Tax year</th><th>Age</th><th>From the pot <span class="hint">(today’s money)</span></th><th>Paid by</th><th>' + (on ? 'Cost on ' + esc(on) : 'Cost today') + '</th></tr></thead><tbody>';
  for (const r of rows) {
    h += '<tr><td>' + ty(r.Y) + '</td><td>' + esc(r.age) + '</td><td>' + gbp(r.need) + (r.gross - r.need > 1 ? ' <span class="hint">+ State Pension ' + gbp(r.gross - r.need) + '</span>' : '') + '</td><td>' + paidByWords(r, planWords) + '</td><td>' + gbp(r.cost) + '</td></tr>';
  }
  // (7.29.0) the total is the ladder's own price (plan.total, the figure every sentence about the ladder says): a ladder priced
  // before 7.15.0 can hold a small sum in its price that no year carries, said on a row of its own so the column adds up
  const sum = rows.reduce((t, r) => t + r.cost, 0);
  const priced = plan && Number.isFinite(+plan.total) && +plan.total > 0 ? +plan.total : sum;
  if (Math.abs(priced - sum) >= 1) h += '<tr data-row="priceRest"><td colspan="4">Also in the price, not tied to one year</td><td>' + gbp(priced - sum) + '</td></tr>';
  h += '<tr><td colspan="4"><strong>' + (on ? 'Total on ' + esc(on) : 'Total today') + '</strong></td><td><strong>' + gbp(priced) + '</strong></td></tr></tbody></table></div>';
  if (fromYield) {
    // the same rungs at half a point either side: each rung's years away read back from its cost at the plan's yield
    const at = (y2) => rows.reduce((t, r) => {
      if (r.kind !== 'rung' || !(r.need > 0) || !(r.cost > 0)) return t + r.cost;
      const years = Math.abs(y) > 1e-9 ? Math.log(r.need / r.cost) / Math.log(1 + y) : 0;
      return t + r.need * Math.pow(1 + y2, -years);
    }, 0);
    h += '<p class="hint" style="margin-top:6px;">At ' + esc(yieldWords(y - 0.005, 2)) + ' it would cost ' + gbp(at(y - 0.005)) + '; at ' + esc(yieldWords(y + 0.005, 2)) + ', ' + gbp(at(y + 0.005)) + '. A lower yield costs more.</p>';
    if (yields) h += '<p class="hint">' + yieldLineHtml(yields) + '</p>';
  }
  h += kindNoteHtml();
  return h;
}

/** What a rung is, where the list of gilts is, and that this is an illustration. */
export function kindNoteHtml(kind = 'rising') {
  return '<p class="hint">Each rung is ' + esc(RUNG_KIND_WORDS[kind] || RUNG_KIND_WORDS.rising) + '. Its cost is what it pays divided by (1 + the yield) for each year until it ends. We name no gilt and work out no amount to buy: the gilts in issue are on the UK Debt Management Office’s <a href="' + GILTS_IN_ISSUE_URL + '" target="_blank" rel="noopener">public list</a>. An illustration, not advice.</p>';
}

/**
 * A bought way's rungs (a base ladder, a floor), one a year, `rows` = [{ yearsAway, amount, taxYear?, age? }], costed at `y`.
 * The Tools tab's ladder (7.23.0) shows the same table open (`open`), with how far away each year is (`away`), its age when
 * known, and the words for a fixed ladder (`kind` 'fixed': its amounts are pounds, not today's money); every other caller's
 * table is as it was.
 */
export function exampleScheduleHtml(rows, { y = LADDER_YIELD_ASSUMPTION.real, yields = null, caption = '', open = false, away = false, kind = 'rising', summary = 'These rungs year by year, and what they cost at your yield (illustration only)' } = {}) {
  const list = (rows || []).filter((r) => r && Number.isFinite(+r.amount));
  if (!list.length) return '';
  const total = scheduleCost(list, y);
  const ages = away && list.some((r) => r.age != null);
  let h = '<details' + (open ? ' open' : '') + ' style="margin-top:10px;"><summary class="hint" style="cursor:pointer;">' + esc(summary) + '</summary>';
  if (caption) h += '<p class="hint" style="margin:8px 0;">' + esc(caption) + '</p>';
  h += '<div class="table-scroll-container"><table><thead><tr><th>Year</th>' + (ages ? '<th>Age</th>' : '') + (away ? '<th>Years away</th>' : '') + '<th>Pays <span class="hint">(' + (kind === 'fixed' ? 'pounds' : 'today’s money') + ')</span></th><th>Cost today</th></tr></thead><tbody>';
  for (const r of list) {
    h += '<tr><td>' + (r.taxYear ? ty(r.taxYear) : 'Year ' + esc(r.yearsAway)) + '</td>' + (ages ? '<td>' + esc(r.age ?? '') + '</td>' : '')
      + (away ? '<td>' + esc((Math.round(Math.max(0, +r.yearsAway || 0) * 10) / 10).toLocaleString('en-GB')) + '</td>' : '')
      + '<td>' + gbp(r.amount) + '</td><td>' + gbp(r.amount * Math.pow(1 + y, -Math.max(0, +r.yearsAway || 0))) + '</td></tr>';
  }
  h += '<tr><td colspan="' + (2 + (ages ? 1 : 0) + (away ? 1 : 0)) + '"><strong>Total today</strong></td><td><strong>' + gbp(total) + '</strong></td></tr></tbody></table></div>';
  h += '<p class="hint">At ' + esc(yieldWords(y - 0.005, 2)) + ' they would cost ' + gbp(scheduleCost(list, y - 0.005)) + '; at ' + esc(yieldWords(y + 0.005, 2)) + ', ' + gbp(scheduleCost(list, y + 0.005)) + '.' + (yields ? ' ' + yieldLineHtml(yields) : '') + '</p>';
  h += kindNoteHtml(kind) + '</details>';
  return h;
}

/**
 * The rungs a rotation would sell, by year (7.15.0: no units, no codes, no prices): the ages and tax years each pays, the
 * income it gives up and what it is worth (a ladder locked before 7.15.0 at its prices at lock, else its cost at the yield).
 */
export function rotationBlockHtml(orders, { title = 'The block the rule sells' } = {}) {
  const list = Array.isArray(orders) ? orders.filter((o) => o && +o.pays > 0) : [];
  if (!list.length) return '';
  const worth = (o) => (o.cleanPrice != null ? o.pays * o.cleanPrice / 100 : (+o.cost || 0));
  let h = '<div class="section-title" style="font-size:13px;margin-top:10px;">' + esc(title) + '</div><div class="table-scroll-container"><table><thead><tr><th>For tax years</th><th>Income given up <span class="hint">(today’s money)</span></th><th>Worth about</th></tr></thead><tbody>';
  for (const o of list) h += '<tr><td>' + (o.taxYears || []).map(ty).join(', ') + '</td><td>' + gbp(o.pays) + '</td><td>' + gbp(worth(o)) + '</td></tr>';
  h += '<tr><td><strong>Total</strong></td><td><strong>' + gbp(list.reduce((t, o) => t + (+o.pays || 0), 0)) + '</strong></td><td><strong>' + gbp(list.reduce((t, o) => t + worth(o), 0)) + '</strong></td></tr></tbody></table></div>';
  h += '<p class="hint" style="margin-top:6px;">Every rung not listed stays. What a sale would fetch depends on prices on the day; we follow none. An illustration, not advice.</p>';
  return h;
}

/**
 * The worked example on Strategies → Gilt ladders explained: £`amount` a year for `years` years, rising with prices (priced
 * at the real yield) or fixed (at the cash yield), at the yield typed or the assumption.
 */
export function giltExplainerHtml({ amount = 10000, years = 10, kind = 'real', yieldPct = '' } = {}) {
  const a = Math.max(0, +amount || 0), n = Math.max(1, Math.min(40, Math.round(+years || 10)));
  const fixed = kind === 'nominal';
  const typed = String(yieldPct).trim() !== '' && Number.isFinite(+yieldPct) ? +yieldPct / 100 : null;
  const y = typed != null ? typed : fixed ? LADDER_YIELD_ASSUMPTION.cash : LADDER_YIELD_ASSUMPTION.real;
  const rows = Array.from({ length: n }, (_, i) => ({ yearsAway: i + 1, amount: a }));
  const total = scheduleCost(rows, y);
  let h = '<div class="alert alert-info" style="font-size:13px;"><strong>Example:</strong> ' + gbp(a) + ' a year for ' + n + ' years would cost about <strong>' + gbp(total) + '</strong> today at '
    + esc(yieldWords(y, 2)) + (fixed ? ' a year' : ' a year above inflation') + (typed == null ? ' (our assumption, set by hand on ' + esc(dayWords(LADDER_YIELD_ASSUMPTION.asOf)) + ')' : '') + '. '
    + (fixed ? 'Each year’s ' + gbp(a) + ' is a fixed sum: rising prices wear it down.' : 'Each year’s ' + gbp(a) + ' is in today’s money: it rises with prices.')
    + ' At half a point lower it would cost ' + gbp(scheduleCost(rows, y - 0.005)) + '; at half a point higher, ' + gbp(scheduleCost(rows, y + 0.005)) + '.</div>';
  h += '<div class="table-scroll-container"><table><thead><tr><th>Year</th><th>Pays</th><th>Cost today</th></tr></thead><tbody>';
  for (const r of rows) h += '<tr><td>' + r.yearsAway + '</td><td>' + gbp(r.amount) + '</td><td>' + gbp(r.amount * Math.pow(1 + y, -r.yearsAway)) + '</td></tr>';
  h += '<tr><td colspan="2"><strong>Total today</strong></td><td><strong>' + gbp(total) + '</strong></td></tr></tbody></table></div>';
  h += kindNoteHtml(fixed ? 'fixed' : 'rising');
  return h;
}

/** The Assumptions page's rows for ladders: `row(key, value, note)` is the page's own row maker. */
export function assumptionsLadderRows(row) {
  const A = LADDER_YIELD_ASSUMPTION;
  return [
    row('Yield for a ladder that rises with prices', yieldWords(A.real, 1) + ' a year above inflation, set by hand on ' + esc(dayWords(A.asOf)), 'From ' + esc(A.source) + ': a little under the real curve at ten to thirty years, to stay on the cautious side. Your plan can hold its own: Settings, under “Gilt ladder yield”.'),
    row('Yield for a fixed ladder', yieldWords(A.cash, 1) + ' a year in pounds, set by hand on ' + esc(dayWords(A.asOf)), 'For amounts that do not rise with prices (conventional gilts, or cash held to the year).'),
    row('How a rung is costed', 'What it pays ÷ (1 + yield) for each year until it ends', 'One yield for every year: no curve, no gilt prices, no dealing costs or spreads (a lower yield allows for those). A year beyond ' + A.lastLinkerYear + ', the last index-linked gilt in issue on that date, is bought with that one and held.'),
    row('A plan saved before 7.15.0', 'Given the one yield at which its ladder cost what it did on the last gilt prices we used', 'So its figures did not move; it is shown beside the plan’s ladder and can be changed.'),
    row('Nothing fetched', 'No gilt list, no prices, no share index', 'Which gilts to buy, if any, is your decision or your adviser’s: the gilts in issue are on the UK Debt Management Office’s <a href="' + GILTS_IN_ISSUE_URL + '" target="_blank" rel="noopener">public list</a>.')
  ];
}
