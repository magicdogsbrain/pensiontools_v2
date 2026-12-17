/**
 * The Transition tab (7.15.0): moving between mixes by class and by year, from MovingByClass.movingOf's reading. No fund,
 * share or gilt is named and nothing is said about what to hold or buy: the page says where the mix is, where the plan's
 * path is, what this year's step would be, and for a ladder which years are funded. Pure: HTML strings; the handlers it
 * names are index.html's (window.saveMixToday, clearMixToday, saveNewMoney, setMoveWindow, setKeepMix, saveFunded,
 * saveRungMoney, fillEveryRung, clearFunded, downloadHeldList).
 *
 *   movingHtml(M, { listed, yields, ladderKind, locked })
 */
import { CLASSES, CLASS_WORDS, WINDOW_LIMITS } from '../services/MovingByClass.js';
import { yieldWords, GILTS_IN_ISSUE_URL, discount } from '../services/LadderYield.js';
import { yieldFromWords } from './ladderScheduleView.js';
import { potsFromWords } from '../reading/potsFrom.js';
import { payInFromWords, payInBasisWords } from '../reading/payInNow.js';
import { heldYearsHtml } from './heldYearsView.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const pct = (v) => Math.round((+v || 0) * 100) + '%';
const ty = (Y) => Y + '/' + String(Y + 1).slice(2);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthWords = (ym) => { const m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
const yearsWords = (n) => (n === 1 ? 'one year' : n + ' years');

/** Where the mix today comes from, in words. */
export function mixSourceWords(today) {
  if (today.source === 'typed') return 'as you typed it' + (today.month ? ' in ' + monthWords(today.month) : '');
  if (today.source === 'record') return 'from your record for ' + monthWords(today.month);
  if (today.source === 'list') return 'from your saved list of investments, summed by class' + (today.month ? ' (' + monthWords(today.month) + ')' : '');
  // (F2) the pension today as the Review's "Where you are now" says it (src/ui/reviewView.js figuresLead)
  if (today.source === 'potRecord') return 'from your pot record' + (today.month ? ' for ' + monthWords(today.month) : '');
  if (today.source === 'entered') return 'as you entered it' + (today.month ? ' in ' + monthWords(today.month) : '');
  return 'your plan’s own starting figures (Settings)';
}

/** (F2) A figure that holds a total only, split where the plan's own path is now. */
export const SPLIT_WORDS = 'That figure is a total, so it is split here in the shares your plan’s path holds now: type the mix you have below to see it by class.';

function mixTodayHtml(M, { locked }) {
  const t = M.today;
  let h = '<div class="settings-section" id="mvToday"><div class="section-title">The mix today</div>';
  h += '<p class="hint" style="margin:0 0 8px;">Your pension by class, ' + esc(mixSourceWords(t)) + '. Today’s money.' + (t.split ? ' ' + esc(SPLIT_WORDS) : '') + '</p>';
  const tg = M.target;
  const head = M.targetFrom === 'bought' ? 'Your plan at the stop' : 'Your plan’s mix';
  h += '<div class="table-scroll-container"><table><thead><tr><th>Class</th><th>Today</th><th>Share</th>' + (tg ? '<th>' + head + '</th>' : '') + '</tr></thead><tbody>';
  for (const c of CLASSES) h += '<tr><td>' + CLASS_WORDS[c] + '</td><td>' + gbp(t.amounts[c]) + '</td><td>' + pct(t.shares[c]) + '</td>' + (tg ? '<td>' + pct(tg[c]) + '</td>' : '') + '</tr>';
  h += '<tr><td><strong>Total</strong></td><td><strong>' + gbp(t.total) + '</strong></td><td></td>' + (tg ? '<td></td>' : '') + '</tr></tbody></table></div>';
  if (M.boughtAt) h += '<p class="hint" style="margin:6px 0 0;">' + esc(boughtWords(M.boughtAt)) + '</p>';
  h += '<details style="margin-top:8px;"' + (t.source === 'plan' ? ' open' : '') + '><summary style="cursor:pointer;font-size:13px;">Type the mix you have today</summary>';
  h += '<p class="hint" style="margin:6px 0;">Four amounts from your provider’s summary: shares, bonds, cash and anything else (gold, property funds, commodities). A record of a month you save later is read in its place when it is newer.</p>';
  h += '<div class="form-grid">';
  for (const c of CLASSES) h += '<div class="form-group"><label for="mvType_' + c + '">' + CLASS_WORDS[c] + ' (£)</label><input type="number" min="0" step="100" id="mvType_' + c + '" value="' + (t.source === 'typed' ? Math.round(t.amounts[c]) : '') + '"></div>';
  h += '</div><div class="row-flex" style="gap:8px;margin-top:6px;"><button type="button" class="risk-btn" data-on-click="saveMixToday()">Save the mix today</button>';
  if (t.source === 'typed') h += '<button type="button" class="risk-btn" data-on-click="clearMixToday()">Clear what I typed</button>';
  h += '</div></details>';
  if (locked) h += '<p class="hint" style="margin-top:6px;">Your plan is locked: what you type here is a reading, not a change to the plan.</p>';
  return h + '</div>';
}

/** Where a ladder way's mix at the stop comes from, with the pounds. */
export function boughtWords(B) {
  const parts = ['the ladder or floor at its cost at your plan’s yield, ' + gbp(B.amounts.bonds) + ' (bonds)'];
  if (B.cash >= 0.5) parts.push('its cash years, ' + gbp(B.cash) + ' (cash)');
  if (B.left >= 0.5) parts.push('the ' + gbp(B.left) + ' left ' + (B.invested ? 'invested (shares)' : 'kept (cash)'));
  return 'At the stop the test buys, out of the ' + gbp(B.pot) + ' pot your plan projects (the middle one): ' + parts.join('; ') + '. Today’s money.';
}

/** A way that buys a ladder or floor, work stopped: one paragraph in place of the path, the step and keep-my-mix. */
function ladderStoppedHtml(M) {
  // (7.27.0) what is held differs from what the plan holds today (services/HeldAgainstPlan.js): the words speak of the plan
  const differs = !!(M.heldVsPlan && M.heldVsPlan.differs);
  let t = differs ? 'Your plan pays from a ladder it holds to its end dates, so this page sets no mix to move to and works out nothing to sell. The mix today above is what you hold, which differs from what your plan holds today: the Review sets the two side by side.'
    : 'Your plan pays from a ladder held to its end dates, so this page sets no mix to move to and works out nothing to sell.';
  if (M.investsPart) t += ' The part your plan keeps invested is tested in shares, whatever the split in Settings.';
  return '<div class="settings-section" id="mvPath"><div class="section-title">Your plan’s mix</div><p>' + t + '</p></div>';
}

/** A way that buys a ladder or floor, still saving, whose cost at the stop could not be set against the pot. */
function ladderNoTargetHtml(M) {
  const c = M.boughtCost;
  const t = c ? 'At the stop your plan buys a ladder or floor that costs about ' + gbp(c.cost) + ' at your plan’s yield' + (c.pot > 0 && c.cost > c.pot ? ', more than the ' + gbp(c.pot) + ' pot it projects (the middle one)' : '') + '. This page sets no mix to move to until that is worked out.'
    : 'At the stop your plan buys a ladder or floor. Its cost at your plan’s yield is worked out on the Stress tab; this page sets no mix to move to until then.';
  return '<div class="settings-section" id="mvPath"><div class="section-title">Your plan at the stop</div><p>' + esc(t) + '</p></div>';
}

function pathHtml(M) {
  let h = '<div class="settings-section" id="mvPath"><div class="section-title">The path of your mix</div>';
  if (M.stopped) {
    h += '<p>Work has stopped, so the path is your plan’s mix itself.</p>';
    return h + driftHtml(M) + '</div>';
  }
  const opts = [];
  for (let n = WINDOW_LIMITS.min; n <= WINDOW_LIMITS.max; n++) opts.push('<option value="' + n + '"' + (n === M.window ? ' selected' : '') + '>' + (n === 0 ? 'None: keep my saving mix to the stop' : yearsWords(n) + ' before') + '</option>');
  h += '<div class="form-group" style="max-width:340px;"><label for="mvWindow">Start moving … before you stop</label><select id="mvWindow" data-testid="mvWindow" data-on-change="setMoveWindow(this.value)"' + (M.locked ? ' disabled' : '') + '>' + opts.join('') + '</select></div>';
  h += '<p class="hint" style="margin:4px 0 8px;">' + (M.locked ? 'Your plan is locked, so this stays at ' + (M.window === 0 ? 'none' : yearsWords(M.window)) + ' until you unlock it; the comparison below still runs.' : M.windowChosen ? 'Your choice.' : 'Ten years unless you choose.') + (M.targetFrom === 'bought'
    ? ' One setting: the saving test moves the mix over the same years towards the split in Settings; at the stop it buys the ladder or floor from the whole pot.'
    : ' One setting: the saving test moves the mix over the same years, so the test and this path agree.') + '</p>';
  if (M.sameMix) {
    h += '<p>Your mix while saving and your plan’s mix are the same, so the path holds it every year.</p>';
  } else {
    const rows = M.path.years;
    const opens = rows.findIndex((r) => r.moved > 0);
    if (opens > 0) h += '<p class="hint">Until the move starts (' + yearsWords(opens) + ' from now) the path holds the mix while saving: ' + CLASSES.filter((c) => M.from[c] > 0).map((c) => CLASS_WORDS[c] + ' ' + pct(M.from[c])).join(', ') + '.</p>';
    const shown = rows.filter((r, i) => i === 0 || r.moved > 0).slice(0, WINDOW_LIMITS.max + 1);
    h += '<div class="table-scroll-container"><table><thead><tr><th>End of year</th>' + CLASSES.map((c) => '<th>' + CLASS_WORDS[c] + '</th>').join('') + '</tr></thead><tbody>';
    for (const r of shown) h += '<tr><td>' + (r.year === 1 ? 'This year' : 'Year ' + r.year) + '</td>' + CLASSES.map((c) => '<td>' + pct(r.mix[c]) + '</td>').join('') + '</tr>';
    h += '</tbody></table></div>';
  }
  if (!M.sameMix) h += compareBlockHtml();
  return h + driftHtml(M) + '</div>';
}

/** Three paths tested side by side (src/ui/mixPathUi.js runs them): none chosen. */
function compareBlockHtml() {
  return '<div style="margin-top:10px;" data-testid="mvCompare"><div class="section-title" style="font-size:14px;">Three paths side by side</div>'
    + '<p class="hint" style="margin:0 0 6px;">Your plan with only this one setting changed: on this path, starting half as many years before, and keeping your saving mix to the stop. For each, your pension when you stop and the chance your whole plan lasts.</p>'
    + '<button type="button" class="secondary" data-testid="mvCompareRun" data-on-click="comparePathWays()">Test the three</button>'
    + '<div id="mvCompareResult" style="margin-top:8px;" aria-live="polite"></div></div>';
}

/** Where today sits against the path now. */
function driftHtml(M) {
  if (!M.drift) return M.today && M.today.split ? '<p style="margin-top:8px;"><strong>Against the path today:</strong> not known, as the figure for your pension today is a total.</p>' : '';
  const off = CLASSES.filter((c) => Math.abs(M.drift.by[c]) >= 2);
  return '<p style="margin-top:8px;"><strong>Against the path today:</strong> ' + (off.length
    ? off.map((c) => CLASS_WORDS[c] + ' ' + Math.round(Math.abs(M.drift.by[c])) + ' points ' + (M.drift.by[c] > 0 ? 'above' : 'below')).join('; ') + '.'
    : 'within 2 points in every class.') + '</p>';
}

function stepHtml(M) {
  let h = '<div class="settings-section" id="mvStep"><div class="section-title">This year’s step</div>';
  if (M.keep) {
    h += '<p>You chose to keep your mix as it is' + (M.keep.at ? ' (' + esc(dayWords(M.keep.at)) + ')' : '') + '. Nothing is worked out to move, and the page does not ask again. The test still runs on your plan’s mix: Settings is where that changes.</p>';
    h += '<button type="button" class="risk-btn" data-on-click="setKeepMix(false)">Take this back</button>';
    return h + '</div>';
  }
  h += '<div class="form-group" style="max-width:320px;"><label for="mvNewMoney">New money going in this year (£)</label><input type="number" min="0" step="100" id="mvNewMoney" value="' + (M.newMoneyFrom ? Math.round(M.newMoney) : '') + '" data-on-change="saveNewMoney(this.value)"></div>';
  const forWhen = !M.stopped && M.payInMonths < 12 ? 'for the ' + (M.payInMonths === 1 ? 'one month' : M.payInMonths + ' months') + ' left before you stop' : 'for a year';
  // (F2) the plan's pay-in as the Review and the Saving tab say it (src/reading/payInNow.js): this year's a month, where from, which money
  const P = M.payInNow;
  const said = P ? ': ' + gbp(P.monthly) + ' a month ' + payInFromWords(P) + ', ' + payInBasisWords(P) : '';
  if (M.newMoneyFrom === 'plan') h += '<p class="hint" style="margin:0 0 6px;">' + esc('Your plan’s own pay-in ' + forWhen + ', yours and your employer’s (' + gbp(M.planPayIn) + said + '), until you type another figure.') + '</p>';
  else if (M.newMoneyFrom === 'typed' && M.planPayIn > 0) h += '<p class="hint" style="margin:0 0 6px;">' + esc('As you typed it. Your plan’s own pay-in ' + forWhen + ' is ' + gbp(M.planPayIn) + (P ? ' (' + said.slice(2) + ')' : '') + '; empty the box to use it.') + '</p>';
  const s = M.step;
  h += '<div class="table-scroll-container"><table><thead><tr><th>Class</th><th>Now</th><th>From new money</th><th>Moved in</th><th>Moved out</th><th>After</th></tr></thead><tbody>';
  for (const r of s.rows) h += '<tr><td>' + CLASS_WORDS[r.cls] + '</td><td>' + gbp(r.now) + '</td><td>' + (r.fromNewMoney >= 0.5 ? gbp(r.fromNewMoney) : '—') + '</td><td>' + (r.bought >= 0.5 ? gbp(r.bought) : '—') + '</td><td>' + (r.sold >= 0.5 ? gbp(r.sold) : '—') + '</td><td>' + gbp(r.after) + '</td></tr>';
  h += '</tbody></table></div>';
  h += '<p class="hint" style="margin-top:6px;">This takes the mix to where the path is at the end of this year. New money goes first to the classes below it; only what new money cannot cover is moved out of the classes above'
    + (s.sold >= 0.5 ? ' (' + gbp(s.sold) + ' this year)' : ' (nothing this year)') + '. Today’s money; costs and tax on a sale outside a pension are not counted here.</p>';
  // (F2) the choice of when to move is a choice before the stop: once work has stopped neither line is said
  if (M.stopped) { /* the step is to your plan's mix itself */ } else if (M.window === 0 && M.windowChosen) h += '<p class="hint">You chose to keep your saving mix to the stop (“Start moving” is none), so this year’s step only keeps it there. The move to your plan’s mix comes at the stop, all at once.</p>';
  else if (!M.locked) h += '<button type="button" class="risk-btn" data-on-click="setMoveWindow(0)">I’ll keep my mix to the stop</button> <span class="hint">(this sets “Start moving” to none; you can change it back above)</span>';
  return h + '</div>';
}

/**
 * (7.28.0) One line above the ladder's table when the one reading of what is held (HeldToday.heldTodayOf, set on the funding as
 * `heldGilts` by the page: { amount, from, asOf }) holds gilts and no rung is typed. '' otherwise. The table's sums do not change.
 */
export function heldGiltsLine(F) {
  // (F2) the gilts held, counted as the Review counts them (MovingByClass.heldSharesOf): what they pay is said with them
  const H = F && !F.typed ? F.held : null;
  if (H) {
    const said = H.from === 'record' || H.from === 'saving' ? 'Your record says you hold ' : 'Your figures say you hold ';
    const how = H.how === 'share' ? ' That is ' + Math.round(H.share * 100) + '% of what your plan’s ladder costs today, so each year here counts as ' + Math.round(H.share * 100) + '% paid, as the Review counts it.'
      : ' They are counted as your plan’s ladder: they pay the years it pays, as the Review counts them' + (H.how === 'over' ? ', and what they come to above its cost as bonds outside it.' : '.');
    return said + gbp(H.amount) + ' in gilts.' + how + ' Type what a rung will pay to count that instead.';
  }
  const G = F && !F.typed ? F.heldGilts : null;
  if (!G || !(+G.amount >= 0.5)) return '';
  const tail = ' This table counts a year as funded only where you type what its rung will pay.';
  if (G.from === 'record' || G.from === 'saving') return 'Your record says you hold ' + gbp(G.amount) + ' in gilts.' + tail;
  const w = potsFromWords({ from: G.from, asOf: G.asOf }).said;
  return (/^from what you said you hold on /.test(w) ? 'You said on ' + w.replace(/^from what you said you hold on /, '') + ' that you hold ' : 'Your figures say you hold ') + gbp(G.amount) + ' in gilts.' + tail;
}

/**
 * (known list, item B) The years after a rotation's cut age on a plan with no plan document: paid by their rungs unless the rotation
 * sells them after a fall, which only the plan's test can say; so they are not in the table or its totals. '' when there are none.
 */
export function rotatedWords(R, { table = true } = {}) {
  if (!R || !Array.isArray(R.years) || !R.years.length) return '';
  const a = Math.min(...R.years), b = Math.max(...R.years);
  const span = a === b ? ty(a) + ' is' : ty(a) + ' to ' + ty(b) + ' are';
  return 'After age ' + R.cutAge + ', ' + span + ' paid by the rung bought for each year unless shares fall ' + Math.round(R.trigger) + '% below their high: then the rotation sells those rungs for shares, and those years are paid from the shares instead. Your plan’s test says how often that happens'
    + (table ? '; ' + (a === b ? 'that year is' : 'those years are') + ' not in the table above or its totals.' : '.');
}

function fundingHtml(M, { yields, ladderKind }) {
  const F = M.funding;
  if (!F) {
    // (7.36.0) a ladder with rotation whose rung years all come after the cut age: no table to fill, the later years said
    const RO = rotatedWords(M.rotatedOnly, { table: false });
    if (RO) {
      const C = Array.isArray(M.rotatedOnly.cashYears) && M.rotatedOnly.cashYears.length ? M.rotatedOnly.cashYears : null;
      return '<div class="settings-section" id="mvLadder"><div class="section-title">Your ladder’s years</div>' + (C ? '<p class="hint" style="margin:0 0 8px;">' + (Math.min(...C) === Math.max(...C) ? ty(C[0]) + ' is the year before your first gilt pays: your plan set cash aside for it.' : ty(Math.min(...C)) + ' to ' + ty(Math.max(...C)) + ' are the years before your first gilt pays: your plan set cash aside for them.') + '</p>' : '') + '<p data-mv-rotated="1" style="margin:0 0 8px;">' + esc(RO) + '</p></div>';
    }
    if (!ladderKind) return '';
    return '<div class="settings-section" id="mvLadder"><div class="section-title">Your ladder’s years</div><p class="hint">' + esc(ladderKind) + '</p></div>';
  }
  let h = '<div class="settings-section" id="mvLadder"><div class="section-title">Your ladder’s years: funded and gaps</div>';
  h += '<p class="hint" style="margin:0 0 8px;">Each year is paid by an index-linked gilt ending in or just before it (the gilts in issue are on the <a href="' + GILTS_IN_ISSUE_URL + '" target="_blank" rel="noopener">UK Debt Management Office’s public list</a>). Type what the rung you have for a year will pay, in today’s money, and the year counts as funded. Gaps are costed at ' + esc(yieldWords(F.y, 1)) + ' a year above inflation (' + esc(yieldFromWords(yields || {})) + '). You can change it in Settings.</p>';
  if (F.cashYears && F.cashYears.length) {
    const a = Math.min(...F.cashYears), b = Math.max(...F.cashYears);
    h += '<p class="hint" style="margin:0 0 8px;">' + (a === b ? ty(a) + ' is the year before your first gilt pays: your plan set cash aside for it, so it is' : ty(a) + ' to ' + ty(b) + ' are the years before your first gilt pays: your plan set cash aside for them, so they are') + ' not in this table.</p>';
  }
  // (7.28.0) the reading holds gilts and no rung is typed: the table calls every year a gap, so say why, above it
  const HG = heldGiltsLine(F);
  if (HG) h += '<p data-mv-held-gilts="1" style="margin:0 0 8px;">' + esc(HG) + '</p>';
  h += '<div class="table-scroll-container"><table><thead><tr><th>Tax year</th><th>It pays <span class="hint">(today’s money)</span></th><th>Your rung will pay</th><th></th><th>Gap costs today</th></tr></thead><tbody>';
  for (const r of F.rows) {
    h += '<tr><td>' + ty(r.Y) + '</td><td>' + gbp(r.need) + '</td><td><input type="number" min="0" step="100" style="max-width:120px;" aria-label="What your rung for ' + ty(r.Y) + ' will pay" value="' + (F.typed && r.pays > 0 ? Math.round(r.pays) : '') + '" data-on-change="saveFunded(' + r.Y + ', this.value)"></td>'
      + '<td>' + (r.funded ? '<span style="color:var(--success,#15803d);">&#10003; funded</span>' : 'gap ' + gbp(r.gap)) + '</td><td>' + (r.funded ? '—' : gbp(r.gapCost)) + '</td></tr>';
  }
  const lo = F.rows.reduce((t, r) => t + (r.funded ? 0 : r.gap * discount(F.y - 0.005, r.yearsAway)), 0);
  const hi = F.rows.reduce((t, r) => t + (r.funded ? 0 : r.gap * discount(F.y + 0.005, r.yearsAway)), 0);
  h += '</tbody></table></div>';
  h += '<p style="margin-top:8px;"><strong>' + F.fundedYears.length + ' of ' + F.rows.length + ' years funded.</strong> ' + (F.gapYears.length ? 'The gaps cost about ' + gbp(F.gapCost) + ' today (' + gbp(hi) + ' at half a point higher, ' + gbp(lo) + ' at half a point lower).' : 'No gaps.') + '</p>';
  // (known list, item B) a ladder with rotation and no plan document: the years after the cut age, said apart, in no total above
  const RW = rotatedWords(F.rotated);
  if (RW) h += '<p data-mv-rotated="1" style="margin:0 0 8px;">' + esc(RW) + '</p>';
  h += '<p class="hint" style="margin:0 0 6px;">The planner does not know which years your bonds cover until you say.</p>';
  h += '<div class="row-flex" style="gap:8px;margin-bottom:8px;"><button type="button" class="risk-btn" data-on-click="fillEveryRung()">I hold a rung for every year</button>' + (F.typed ? '<button type="button" class="risk-btn" data-on-click="clearFunded()">Clear what I typed</button>' : '') + '</div>';
  if (F.gapYears.length) {
    const O = F.orders;
    h += '<div class="form-group" style="max-width:320px;margin-top:10px;"><label for="mvRungMoney">Money for rungs this year (£)</label><input type="number" min="0" step="100" id="mvRungMoney" value="' + (M.rungMoney != null ? Math.round(M.rungMoney) : '') + '" data-on-change="saveRungMoney(this.value)"></div>';
    if (M.rungMoneyFrom === 'step') h += '<p class="hint" style="margin:0 0 6px;">The bonds part of this year’s step, until you type another figure.</p>';
    h += '<div class="section-title" style="font-size:13px;margin-top:10px;">What that would fund</div>';
    if (!(F.budget >= 1)) h += '<p class="hint">Type an amount above to see which years it would fund.</p>';
    else {
      const near = O.nearest.map((x) => ty(x.Y) + (x.share < 0.999 ? ' (' + Math.round(x.share * 100) + '% of it)' : '')).join(', ');
      h += '<p class="hint" style="margin:0 0 6px;">' + gbp(F.budget) + ' for rungs. Three orders of buying, as arithmetic, not a recommendation:</p><ul style="margin:0 0 0 18px;">';
      h += '<li><strong>Nearest years first:</strong> ' + (near || 'none') + '.</li>';
      h += '<li><strong>Spread evenly:</strong> ' + Math.round(O.even.share * 100) + '% of each of the ' + O.even.years.length + ' years not funded.</li>';
      h += '<li><strong>All at once:</strong> the years not funded cost ' + gbp(O.allAtOnce.cost) + ' today; ' + (O.allAtOnce.covered ? 'that covers them.' : 'that covers ' + Math.round(Math.min(1, F.budget / Math.max(1, O.allAtOnce.cost)) * 100) + '% of it.') + '</li></ul>';
    }
  }
  return h + '</div>';
}

/**
 * (holdings as held) A ladder tested on what is held: the ladder's years are the one table of what pays each year as held
 * (src/reading/heldYears.js, the Stress tester's too). A year counts as paid only by a listed gilt, money one paid earlier, a
 * rung typed here, or cash held; the box beside each year is what its rung will pay, as typed (saveFunded).
 */
function heldFundingHtml(Y, typed) {
  let h = '<div class="settings-section" id="mvLadder"><div class="section-title">Your ladder’s years, as you hold them</div>';
  h += '<p class="hint" style="margin:0 0 8px;">' + esc('A year counts as paid only by a gilt you hold, money one paid earlier, a rung you typed or cash you hold; anything else is paid by selling, as the table says. You can type what a year’s rung will pay to count that for the year instead.') + '</p>';
  h += heldYearsHtml(Y, { moving: true, typedYears: typed || {} });
  if (typed && Object.keys(typed).length) h += '<div class="row-flex" style="gap:8px;margin-top:8px;"><button type="button" class="risk-btn" data-on-click="clearFunded()">Clear what I typed</button></div>';
  return h + '</div>';
}

function listedHtml(listed) {
  if (!listed) return '';
  return '<div class="settings-section" id="mvList"><div class="section-title">Your saved list of investments</div><p class="hint" style="margin:0 0 8px;">The planner now works by class, not by fund. The list you saved before (' + listed.lines + ' line' + (listed.lines === 1 ? '' : 's') + ') is kept as it was and is no longer shown or changed here; it is read only to fill the mix today when nothing newer says it.</p>'
    + '<button type="button" class="risk-btn" data-on-click="downloadHeldList()">Download my saved list (CSV)</button></div>';
}

/** (F2) Once work has stopped, what the tab is for now: never the path "before you stop". */
export const MOVING_STOPPED_WORDS = 'Work has stopped: your pension by class (shares, bonds, cash, other), what you hold against what your plan holds now, and what it would take to bring the two together.';

/**
 * The whole tab.
 * @param {object} M  MovingByClass.movingOf's reading
 * @param {{ listed?: object|null, yields?: object|null, ladderKind?: string|null, locked?: boolean }} o
 */
export function movingHtml(M, { listed = null, yields = null, ladderKind = null, locked = false, heldYears = null, heldList = null, typed = null } = {}) {
  let h = '<h2 style="margin-top:0;">Moving between mixes</h2>';
  h += '<p class="hint">' + esc(M.stopped ? MOVING_STOPPED_WORDS : 'Your pension by class (shares, bonds, cash, other), your plan’s mix, and the path between them before you stop.') + ' No fund, share or gilt is named: which ones, if any, is your decision.</p>';
  M = { ...M, locked: !!locked };
  const middle = !M.ladderWay ? pathHtml(M) + stepHtml(M) : M.stopped ? ladderStoppedHtml(M) : M.target ? pathHtml(M) + stepHtml(M) : ladderNoTargetHtml(M);
  // (holdings as held) on what is held: the ladder's years as held; the list itself in place of the old note about it
  h += mixTodayHtml(M, { locked }) + middle + (heldYears ? heldFundingHtml(heldYears, typed) : fundingHtml(M, { yields, ladderKind })) + (heldList != null ? heldList : listedHtml(listed));
  return h;
}

/** A saved line-by-line list as CSV text (the person's own download): one row a line, the columns as stored. */
export function heldListCsv(holdings) {
  const lines = holdings && Array.isArray(holdings.lines) ? holdings.lines : [];
  const cols = ['wrapper', 'name', 'ticker', 'sedol', 'units', 'value', 'subClass', 'kind', 'asOf'];
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...lines.map((l) => cols.map((c) => cell(l && l[c])).join(','))].join('\n') + '\n';
}
