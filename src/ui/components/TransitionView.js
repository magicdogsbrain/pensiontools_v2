/**
 * Transition tool — HTML. Pure: inputs in, HTML out.
 *
 * Two cards. "What you hold" edits the plan's holdings record (`scenario.holdings`, 6.12) — the ONLY ledger
 * the Transition tool reads; the Stress tester's fund list is a strategy input, never holdings. Below it, the
 * transition itself: the status (complete / progress / before the plan's income starts), the rotation watch when the strategy has one,
 * then the Buy / Sell / Already held / Left alone tables and the schedule.
 *
 * Inline handlers are plain calls with literal or `this.value` arguments (the no-eval grammar in
 * src/ui/inlineHandlers.js): no arrows, no optional chaining. The shell defines pasteHoldings, saveHoldingsUI,
 * importHoldingsFromStress, dismissHoldingsOffer, updHolding, removeHolding, addHoldingLine.
 */
import { esc } from './ReleaseNotesView.js';
import { CATEGORY_CHOICES, needsCategory, isGiltLine } from '../../services/HoldingsPaste.js';
import { SUB_ASSET_PROFILES, FUND_TAG_MAP } from '../../services/SubAssetModel.js';
import { sayGapLine } from '../../answers/plan/gaps.js';
import { GAPS } from '../../v7/copy/gaps.js';
import { sayKeep } from '../../answers/plan/keepTest.js';
import { KEEPTEST } from '../../v7/copy/keepTest.js';
import { MOVE } from '../../v7/copy/move.js';
import { REVIEW } from '../../v7/copy/review.js';
import { heldLadderHtml } from './HeldLadderView.js';
import { heldSummaryView } from '../../answers/plan/held.js';
import { HELD } from '../../v7/copy/held.js';
import { PLAN } from '../../v7/copy/plan.js';
import { markWithin, markFact, tableAttr, cellAttr, fillHtml } from '../../reading/mark.js';
import { GILTS_HELD_FIND, MOVE_MONEY_FINDS, PLAN_MIX_SLOTS, HELD_MIX_SLOTS, HELD_PENSION_MIX_SLOTS, BUCKET_LINE_MARKS } from '../../reading/sentenceMarks.js';
import { holdingsTotalsOf, heldMixOf } from '../../reading/holdings.js';
import { HOLD } from '../../v7/copy/hold.js';
import { mixWords } from '../../answers/plan/hold.js';
import { proportions } from '../../services/Holdings.js';
import { normaliseHoldings } from '../../services/HoldingsRecord.js';
import { TABLES } from '../../reading/facts.js';
import { moveStatusOf, sayMoveStatus, payingOf, outsideRowsOf, moveTotalsOf, cashRowsOf, fillMove } from '../../answers/plan/moveWords.js';

const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const units = (u) => (u == null ? '' : Math.round(u).toLocaleString('en-GB'));
function table(head, rows) {
  if (!rows.length) return '';
  return '<div class="table-scroll-container"><table><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}
const monthWordsLong = (ym) => { const [y, m] = String(ym).split('-').map(Number); return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1] + ' ' + y; };
const monthName = (ym) => { const [y, m] = String(ym).split('-').map(Number); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] + ' ' + y; };
const dateGB = (iso) => { const d = new Date(String(iso) + 'T00:00:00Z'); return Number.isNaN(d.getTime()) ? String(iso || '') : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };

export const HOLDING_WRAPPERS = ['SIPP', 'ISA', 'GIA', 'CASH'];
const SOURCE_TEXT = { typed: 'typed in', paste: 'pasted from your platform', imported: 'taken from the Stress tester\'s fund list' };
const valued = (l) => l && ((+l.value || 0) > 0 || (+l.units || 0) > 0);
const numAttr = (v) => (v == null || v === '' || !Number.isFinite(+v) ? '' : String(+v));

/**
 * What a placed line is, in a word or two. A line nothing places counts as shares as it is (7.12.0 round 3, Holdings.placedLines):
 * its choice says so and can change it, and is never needed for it to count.
 */
function whatItIsHtml(i, L) {
  if (needsCategory(L)) {
    return '<select data-on-change="updHolding(' + i + ',\'subClass\',this.value)" style="width:auto;" title="What is it? (optional)" aria-label="What is it? (optional)"><option value="" selected>Shares, as counted now</option>'
      + CATEGORY_CHOICES.filter((c) => c.subClass).map((c) => '<option value="' + c.subClass + '">' + esc(c.label) + '</option>').join('') + '</select>';
  }
  if (String(L.wrapper || '').toUpperCase() === 'CASH') return '<span class="hint">Bank cash</span>';
  if (isGiltLine(L)) return '<span class="hint">Gilt</span>';
  if (L.kind === 'cash' && !L.subClass) return '<span class="hint">Cash</span>';
  const key = L.subClass || FUND_TAG_MAP[String(L.ticker || '').toUpperCase()];
  const prof = key ? SUB_ASSET_PROFILES[key] : null;
  const bucket = prof ? { shares: 'Shares', bonds: 'Bonds', cash: 'Cash', diversifiers: 'Gold and trend' }[prof.bucket] : null;
  return '<span class="hint">' + esc(bucket || 'Fund') + '</span>';
}

/** Wrapper <select> for a row (or the add row when `i` is null). */
function wrapperSelect(i, current) {
  const attr = i == null ? ' id="hlWrapper"' : ' data-on-change="updHolding(' + i + ',\'wrapper\',this.value)"';
  return '<select' + attr + ' style="width:auto;">' + HOLDING_WRAPPERS.map((w) => '<option value="' + w + '"' + (String(current || 'SIPP').toUpperCase() === w ? ' selected' : '') + '>' + w + '</option>').join('') + '</select>';
}

const taxYearWords = (Y) => Y + '/' + String(+Y + 1).slice(2);
/**
 * "Keep this" on one line (7.6.0): not kept, standing in for some tax years (typed as "2027/28, 2028/29"), or kept by
 * choice (counted toward the gaps, or not). Each change is one save of the record (the shell's keepHolding / keepHoldingYears).
 * It sits under the line's wrapper, in the first column, so a phone finds it without scrolling the table sideways. "Stands in" saves
 * nothing until a year is typed in its box — never a year the page picks, never one worked out from when a gilt matures.
 * Living on a ladder (7.12.0, `keep.held`): no "Keep this" — on a pension line that is neither one of the plan's gilts nor cash
 * (`keep.at`), one optional box for the tax years the person sets it against, empty unless they set some (keepHoldingFor).
 */
function keepCellHtml(i, L, keep) {
  if (keep.held) {
    if (!keep.at.has(i)) return '';
    const k = L && L.keep && L.keep.as === 'rung' && Array.isArray(L.keep.taxYears) ? L.keep.taxYears : [];
    const years = k.map(taxYearWords).join(', ');
    return '<label class="hint" style="display:block;margin-top:4px;">' + esc(HELD.forYearsLabel) + '<br><input type="text" value="' + esc(years) + '" placeholder="' + esc(HELD.forYearsPlaceholder) + '" style="width:150px;" data-on-change="keepHoldingFor(' + i + ',this.value)"></label>'
      + (years ? '<span class="hint" style="display:block;">' + esc(HELD.forYears.replace('{years}', years)) + '</span>' : '')
      + '<span class="hint" style="display:block;">' + esc(keep.help || HELD.forYearsHelp) + '</span>';
  }
  const k = L && L.keep;
  const cur = !k ? '' : k.as === 'rung' ? 'rung' : k.fundsGaps ? 'mineGaps' : 'mine';
  const opts = [['', 'Not kept'], ...(keep.ladder ? [['rung', 'Stands in for some years']] : []), ['mine', 'Kept by choice'], ['mineGaps', keep.ladder ? GAPS.keep.byChoiceGaps.replace(/\.$/, '') : GAPS.keep.byChoicePlan.replace(/\.$/, '')]];
  // 7.12.0 round 3 (walker 5, decision 8): "Stands in" never fills a year by itself — the choice saves nothing, and the years box
  // (shown beside the choice by CSS, .keep-cell:has(option[value=rung]:checked)) starts empty until the person types a year
  let h = '<span class="keep-cell"><label class="hint" style="display:block;margin-top:4px;">Keep this <select data-on-change="keepHolding(' + i + ',this.value,0)" style="width:auto;" aria-label="Keep this">' + opts.map((o) => '<option value="' + o[0] + '"' + (o[0] === cur ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>';
  if (keep.ladder) h += '<label class="hint keep-years" style="margin-top:4px;">' + esc(GAPS.keep.yearsTyped) + '<br><input type="text" value="' + esc(cur === 'rung' ? (k.taxYears || []).map(taxYearWords).join(', ') : '') + '" placeholder="e.g. 2028/29" style="width:150px;" aria-label="' + esc(GAPS.keep.years) + '" data-on-change="keepHoldingYears(' + i + ',this.value)"></label>';
  return h + '</span>';
}

/** Money expected later (7.6.0): each item with Remove, and the add row (the shell's addExpected / removeExpected). */
function expectedHtml(expected) {
  const E = GAPS.expected;
  const list = Array.isArray(expected) ? expected : [];
  let h = '<div class="section-title" style="margin-top:10px;">' + esc(E.title) + '</div><p class="hint">' + esc(E.lead) + '</p>';
  if (!list.length) h += '<p class="hint">' + esc(E.none) + '</p>';
  else h += '<ul style="font-size:13px;line-height:1.6;">' + list.map((e) => '<li>' + esc((e.label || E.unnamed) + ': ' + gbp(e.amount) + (e.by ? ', expected by ' + monthName(e.by) : '') + '.') + ' <button type="button" class="risk-btn" data-on-click="removeExpected(\'' + esc(e.id) + '\')">Remove</button></li>').join('') + '</ul>';
  h += '<div class="row-flex" style="gap:8px;align-items:flex-end;flex-wrap:wrap;">'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">' + esc(E.fields.label) + '<input type="text" id="hlExpLabel" style="min-width:160px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">' + esc(E.fields.amount) + '<input type="number" id="hlExpAmount" step="any" style="width:120px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">' + esc(E.fields.by) + '<input type="month" id="hlExpBy" style="width:150px;"></label>'
    + '<button type="button" class="risk-btn" data-on-click="addExpected()">' + esc(E.add) + '</button></div>';
  return h;
}

/**
 * "What is covered, year by year" (7.6.0): the same reading and the same sentences as V7 (answers/plan/gaps.js gapsView,
 * filled with src/v7/copy/gaps.js), as a table and a list. Nothing when there is nothing to read (gapsOf's null rule).
 */
export function gapsHtml(gaps) {
  if (!gaps) return '';
  const G = GAPS;
  // a plan drawn from a pot has no years bought ahead: what is kept and expected, with no year by year (as V7 says it)
  // 7.11.1: a reading of what is held beyond the plan's own says so in its lead (gapsView `lead`)
  let h = '<div class="section-title" style="margin-top:12px;">' + esc(gaps.ladder ? G.title : G.titlePot) + '</div><p class="hint">' + esc(gaps.ladder ? G[gaps.lead || 'lead'] : G.leadPot) + '</p>';
  h += '<ul style="font-size:13px;line-height:1.6;" id="transitionGaps">' + gaps.lines.map((l) => '<li data-line="' + esc(l.id) + '">' + esc(sayGapLine(l, G)) + '</li>').join('') + '</ul>';
  if (gaps.ladder && gaps.rows.length) {
    const held = (r) => (r.parts.length ? r.parts.map((p) => (p.kind === 'standIn' ? p.label + ' ' + p.amount : G.heldParts[p.kind] + ' ' + p.amount)).join(', ') : G.none) + (r.toBuy ? ' · ' + G.heldParts.toBuy.replace('{amount}', r.toBuy) : '');
    h += table([G.columns.year, G.columns.need, G.columns.held, G.columns.gap], gaps.rows.map((r) => [esc(r.thisYear ? G.thisYear.replace('{year}', r.year).replace('{months}', r.monthsLeft).replace('{s}', r.monthsLeft === '1' ? '' : 's') : r.year), esc(r.need), esc(held(r)), esc(r.gap || G.none)]));
  }
  return h;
}

/**
 * "Test what you keep against your plan" and "I accept this risk" (7.7.0): the same reading and the same words as V7
 * (answers/plan/keepTest.js keepTestOf, filled with src/v7/copy/keepTest.js). The test runs only on the button; the agreement
 * is one save after the confirm on the page. Nothing when the plan keeps nothing.
 */
export function keepTestHtml(v) {
  if (!v) return '';
  const K = KEEPTEST;
  const say = (p) => esc(sayKeep(p, K));
  const run = v.run || { status: 'idle' };
  const r = v.result;
  const can = !v.closed;
  let h = '<div id="transitionKeepTest" data-status="' + esc(v.status) + '"><div class="section-title" style="margin-top:12px;">' + esc(K.title) + '</div><p class="hint">' + esc(K.lead) + '</p>';
  if (v.line) h += '<p class="' + (v.status === 'agreed' ? 'hint' : 'alert alert-info') + '" id="transitionKeepLine" data-status="' + esc(v.status) + '">' + say(v.line) + '</p>';
  if (v.keeps) h += '<p class="hint">' + esc(K.how) + '</p>';
  if (can && v.keeps) h += '<div class="row-flex" style="gap:8px;"><button type="button" class="risk-btn" id="keepTestRun" data-on-click="runKeepTest()"' + (run.status === 'working' ? ' disabled' : '') + '>' + esc(r ? K.again : K.run) + '</button></div>';
  if (run.status === 'working') h += '<p class="hint" role="status">' + esc(K.running) + '</p>';
  if (run.status === 'failed') h += '<p class="alert alert-warning">' + esc(K.failed) + '</p>';
  if (r) {
    const cell = (side, row) => (!side ? '—' : row === 'lasts' ? esc(K.lasts.replace('{words}', side.words)) : say(side.bad));
    const heads = [K.columns.what, K.columns.locked, K.columns.held, ...(r.without ? [K.columns.without] : [])];
    h += '<div id="keepTestResult">' + table(heads.map(esc), ['lasts', 'bad'].map((row) => [esc(K.rows[row]), cell(r.locked, row), cell(r.held, row), ...(r.without ? [cell(r.without, row)] : [])]));
    if (r.firstShort) h += '<p class="hint">' + say(r.firstShort) + '</p>';
    if (r.shock.length) h += '<div class="section-title" style="margin-top:8px;font-size:13px;">' + esc(K.shockTitle) + '</div>' + r.shock.map((x) => '<p class="hint" data-shock="' + esc(x.id) + '">' + say(x) + '</p>').join('');
    if (r.single) h += '<p class="alert alert-warning">' + say(r.single) + '</p>';
    h += '</div>';
  }
  if (can && v.canAccept && !v.confirmOpen) h += '<div class="row-flex" style="gap:8px;"><button type="button" id="keepTestAccept" data-on-click="askKeepRisk()">' + esc(K.accept) + '</button></div>';
  if (can && v.canAccept && v.confirmOpen) h += '<div class="alert alert-info" id="keepTestConfirm"><p style="margin:0 0 6px;">' + esc(K.acceptLead) + '</p><div class="row-flex" style="gap:8px;"><button type="button" id="keepTestConfirmYes" data-on-click="acceptKeepRisk()">' + esc(K.acceptYes) + '</button><button type="button" class="risk-btn" data-on-click="cancelKeepRisk()">' + esc(K.acceptNo) + '</button></div></div>';
  if (v.agreed) h += '<p class="hint" id="keepTestAgreedOn">' + esc(K.agreedOn.replace('{date}', v.agreed.on)) + '</p>';
  if (can && v.canWithdraw) h += '<div class="row-flex" style="gap:8px;"><button type="button" class="risk-btn" id="keepTestWithdraw" data-on-click="withdrawKeepRisk()">' + esc(K.withdraw) + '</button></div>';
  // Undo the last agreement or withdraw (one save of the list as it was), while nothing else has changed it
  if (can && v.undo) h += '<div class="row-flex" style="gap:8px;"><button type="button" class="risk-btn" id="keepTestUndo" data-undo="' + esc(v.undo.id) + '" data-on-click="undoKeepRisk()">' + esc(K.undo) + '</button></div>';
  return h + '</div>';
}

/**
 * "This is how I want to hold it" (7.12.0), from V7's reading (moveOf's `sayHeld` / `saidHeld`, through transitionHeld): offered
 * while Moving with buys to make, with its confirm; once said, the day, the gilts not bought in full, and "Take this back".
 */
export function sayHeldHtml(held) {
  if (!held) return '';
  const S = MOVE.sayHeld, H = MOVE.held;
  if (held.saidHeld) {
    const x = held.saidHeld;
    return '<div id="transitionSaidHeld"><p><strong>' + esc(fillMove(H.agreed, x)) + '</strong></p>'
      + (x.notFull ? '<p>' + esc(fillMove(x.notFull.n === '1' ? H.notFullOne : H.notFull, x.notFull)) + '</p>' : '')
      + (x.withdrawable ? '<div class="row-flex" style="gap:8px;"><button type="button" class="risk-btn" id="takeBackSayHeld" data-on-click="takeBackSayHeld()">' + esc(H.takeBack) + '</button></div>' : '') + '</div>';
  }
  if (!held.sayHeld) return '';
  let h = '<div id="transitionSayHeld" style="margin-top:8px;"><p><strong>' + esc(S.title) + '</strong> ' + esc(S.lead) + '</p>';
  if (held.sayHeldOpen) h += '<div class="alert alert-info"><p style="margin:0 0 6px;">' + esc(S.confirm) + '</p><div class="row-flex" style="gap:8px;"><button type="button" id="sayHeldYes" data-on-click="sayHeldFull()">' + esc(S.yes) + '</button><button type="button" class="risk-btn" data-on-click="cancelSayHeld()">' + esc(S.no) + '</button></div></div>';
  else h += '<div class="row-flex" style="gap:8px;"><button type="button" class="risk-btn" id="askSayHeld" data-on-click="askSayHeld()">' + esc(S.button) + '</button></div>';
  return h + '</div>';
}

/**
 * Paying for it (7.12.0, a ladder): the same reading and words as V7's move page (answers/plan/moveWords.js payingOf and
 * outsideRowsOf, filled with src/v7/copy/move.js): what pays for the buys, and what is held that the plan does not use. "Say
 * which years it is for" goes to the line's "Keep this" on What you hold, above.
 */
export function payingHtml(R) {
  if (!R || (!R.paying && !(R.outside && R.outside.length))) return '';
  const P = MOVE.paying, O = MOVE.outside;
  let h = '<div class="section-title" style="margin-top:10px;">' + esc(P.title) + '</div>';
  if (R.paying) { const slots = R.paying.slots; h += '<p id="transitionPaying">' + markWithin(esc(R.paying.ids.map((id) => fillMove(P[id], slots)).join(' ')), MOVE_MONEY_FINDS) + '</p>'; }
  const note = (n) => {
    if (!n) return '';
    if (n.id === 'gilt' || n.id === 'giltReal') return esc(fillMove(O.notes[n.id], n.slots)) + ' ' + esc(O.notes.sellOr) + ' <a href="#holdingsCard">' + esc(O.notes.sayYears) + '</a>.' + (n.cashYear ? ' ' + esc(fillMove(O.notes.cashYear, n.slots)) : '');
    return esc(fillMove(O.notes[n.id], n.slots));
  };
  if (R.outside && R.outside.length) h += '<div class="section-title" style="margin-top:8px;font-size:13px;">' + esc(O.title) + '</div>'
    + table([O.columns.what, O.columns.value, O.columns.note], R.outside.map((r) => [esc(r.label) + (r.ticker ? ' <span class="hint">' + esc(r.ticker) + '</span>' : ''), esc(r.value), note(r.note)]));
  return h;
}

/**
 * "Your plan's mix" as what is held (7.11.1): Living on it, or Moving once what is held was accepted, the tab is never a move.
 * A pot plan's: the same reading as V7 (answers/plan/move.js heldInfo, through keepHoldingsUi.transitionHeld), filled with the
 * same words (src/v7/copy/move.js MOVE.held): the mix held against the plan's, and where it can be tested (Your review, in the
 * simple view). A ladder's is HeldLadderView.js (7.12.0). Never a Buy or Sell, a tick or a schedule.
 */
export function heldInfoHtml(I) {
  if (!I) return '';
  const H = MOVE.held;
  const fill = (t, slots) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => (slots && slots[k] != null ? String(slots[k]) : m));
  let h = '';
  if (I.agreed) h += '<p><strong>' + esc(fill(H.agreed, I.agreed)) + '</strong></p>';
  if (I.noRecord) h += '<p class="hint">' + esc(H.noRecord) + '</p>';
  // each bucket's two figures marked (mix.heldPension.#, mix.plan.#), as the simple view marks them
  if (I.buckets) h += '<div class="section-title" style="margin-top:10px;">' + esc(H.mixTitle) + '</div><ul style="font-size:13px;line-height:1.6;">' + I.buckets.map((b) => '<li>' + fillHtml(H.bucket[b.bucket], b, BUCKET_LINE_MARKS[b.bucket]) + '</li>').join('') + '</ul>';
  for (const name of I.unknown || []) h += '<p class="hint">' + esc(fill(H.unknown, { name })) + '</p>';
  // (7.13.0) the review is the question app's page, which is being retired: the planner no longer links to it
  return h;
}

/**
 * A saver waiting for the move window (step F6): the simple view's reading and words (answers/plan/move.js moveOf `waiting`,
 * through keepHoldingsUi.transitionHeld; src/v7/copy/move.js MOVE.waiting) — where new money goes, the two mixes, when the move
 * starts. No list to buy or sell before the window opens: the schedule runs over the window (TransitionPlanner.sequence).
 */
export function waitingHtml(w, moveWindow = null) {
  if (!w) return '';
  const S = MOVE.waiting;
  let h = '<div id="transitionWaiting"><p><strong>' + esc(w.opens ? fillMove(S.line, { years: w.yearsToStart, opens: w.opens }) : fillMove(S.lineSoon, { years: w.yearsToStart })) + '</strong></p>';
  h += w.newMoney ? '<p>' + esc(fillMove(S.newMoney, { parts: w.newMoney.parts.map((p) => fillMove(S.newMoneyPart, p)).join(', '), monthly: w.newMoney.monthly })) + '</p>' : '<p class="hint">' + esc(S.newMoneyNone) + '</p>';
  // the plan's mix (mix.plan.#), marked as the simple view marks it: each figure once, through its slot
  if (w.planMix) h += '<p>' + esc(S.planMix).replace(/\{(shares|bonds|cash)\}/g, (m, b) => markFact(PLAN_MIX_SLOTS[b], esc(String(w.planMix[b])))) + '</p>';
  // what the pension holds, as a mix (mix.heldPension.#: src/reading/holdings.js heldMixOf `pension`), marked as the simple view marks it
  if (w.held && w.held.pcts) h += '<p>' + fillHtml(S.heldMix, w.held.pcts, HELD_PENSION_MIX_SLOTS) + '</p>';
  if (w.startsAround) h += '<p class="hint">' + esc(fillMove(S.starts, { when: w.startsAround })) + '</p>';
  // the window's length (step F6; R8): the simple view's review choice, in its words and through its one write (setMoveWindow,
  // review.js phaseChoicePatch 'window'). A longer window is an earlier start: nothing is moved before the window opens.
  if (moveWindow && moveWindow.years) {
    const M = REVIEW.moveWindow, n = moveWindow.years;
    h += '<p class="hint" id="transitionWindow"><label>' + esc(M.title) + ': <select id="trMoveWindow" data-on-change="setMoveWindow(this.value)">'
      + Object.keys(M.options).map((k) => '<option value="' + k + '"' + (+k === n ? ' selected' : '') + '>' + esc(M.options[k]) + '</option>').join('') + '</select></label> ' + esc(S.longerWindow) + '</p>';
  }
  return h + '</div>';
}

const groupedUnits = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/**
 * The order sheet with its bought column (step F6, lead4.md D19), in a move or while a saver waits: the document's rungs as the
 * simple view's move page draws them
 * (answers/plan/move.js moveOf `sheet`, read from the page's one diff by src/reading/holdings.js sheetOf), the same cells marked
 * (table 'ladder'). Living on a ladder it is not drawn here: the plan's gilts beside what is held is the one table (7.12.0).
 */
export function sheetHtml(held) {
  if (!held || !held.ladder || !Array.isArray(held.sheet) || !held.sheet.length) return '';
  const S = MOVE.sheet;
  const asHeld = held.mode === 'held';
  const gated = !!held.spGate;
  const bought = (r) => (r.bought ? S.bought[r.bought] || r.bought : '—');
  let h = '<div id="transitionSheet"><div class="section-title" style="margin-top:12px;">' + esc(S.title) + '</div>';
  if (gated) h += '<div class="alert alert-warning">' + esc(fillMove(S.gate, held.spGate)) + ' ' + esc(S.gateHeld) + '</div>';
  h += '<p class="hint">' + esc(fillMove(asHeld ? S.leadHeld : S.lead, { date: held.pricedOn || '' })) + '</p>';
  if (!asHeld) h += '<p class="hint">' + esc(S.order) + '</p>';   // living on it (R9): what the plan holds, never an order to give
  const units = (r) => {
    if (gated) return esc(S.withheld);
    if (!r.nominal) return '—';
    // a rung part bought, in a move: what is still to buy (the Buy table's figure), with what is held of the plan's units
    if (!asHeld && r.part && r.part.toBuy > 0) return '<strong>' + groupedUnits(r.part.toBuy) + '</strong><br><span class="hint">' + esc(fillMove(S.lots, { lots: groupedUnits(Math.round(r.part.toBuy / 100)) })) + '<br>' + esc(fillMove(S.partHeld, { held: groupedUnits(r.part.heldUnits), plan: groupedUnits(r.nominal) })) + '</span>';
    return '<strong' + cellAttr(r.tidm, 'units') + '>' + groupedUnits(r.nominal) + '</strong><br><span class="hint">' + esc(fillMove(S.lots, { lots: groupedUnits(Math.round(+r.nominal / 100)) })) + '</span>';
  };
  const head = [S.columns.n, asHeld ? S.gilt : S.columns.buy, S.columns.bought, S.columns.code, S.columns.sedol, S.columns.matures, S.columns.pays, S.columns.years, asHeld ? S.units : S.columns.units, S.columns.price, S.columns.cost];
  h += '<div class="table-scroll-container"><table' + tableAttr(TABLES.LADDER) + '><thead><tr>' + head.map((x) => '<th>' + esc(x) + '</th>').join('') + '</tr></thead><tbody>'
    + held.sheet.map((r) => '<tr data-rung="' + esc(String(r.n)) + '" data-bought="' + esc(r.bought || '') + '"><td>' + esc(String(r.n)) + '</td><td>' + esc(r.name) + '</td><td>' + esc(bought(r)) + '</td><td>' + esc(r.tidm) + '</td><td>' + esc(r.sedol) + '</td>'
      + '<td' + cellAttr(r.tidm, 'matures') + '>' + esc(r.matures) + '</td><td' + cellAttr(r.tidm, 'pays') + '>' + esc(r.pays) + '</td><td>' + esc(r.taxYears.join(', ')) + (r.taxYears.length > 1 ? ' ' + esc(S.surplus) : '') + '</td>'
      + '<td>' + units(r) + '</td><td>' + (gated ? esc(S.withheld) : esc(r.cleanPrice || '—')) + '</td><td>' + (gated ? esc(S.withheld) : '<span' + cellAttr(r.tidm, 'cost') + '>' + esc(r.cost) + '</span>') + '</td></tr>').join('')
    + '</tbody></table></div></div>';
  return h;
}

/**
 * The "What you hold" card: the holdings record as an editable table (no import from the Stress
 * tester's fund list as a starting point, and the paste / save buttons.
 * @param {{ holdings?: { updatedAt, source, offerDismissed, lines: [], expected? }, offer?: { taggedFunds: [] }|null, keep?: { ladder: boolean }|null }} a
 *   keep — 7.6.0: set on a plan with a plan document: each line gets "Keep this", and money expected later is listed. Living on a
 *   ladder (7.12.0) it is { held: true, at, summary }: the gilts held and the cash years in "Your plan's mix"'s words, and the
 *   one optional box on the lines `at` names
 */
/**
 * (holdings as held) A line's own boxes on Moving's list: the pension account it is in (a label of the person's own, when they
 * have more than one) and, for a line that is not a gilt or cash, how the test counts it (HoldingsRecord.COUNT_AS).
 */
function asHeldCells(i, L, A) {
  const acc = String(L.wrapper || 'SIPP').toUpperCase() === 'SIPP' ? '<input type="text" value="' + esc(L.account || '') + '" placeholder="Pension" style="width:120px;" aria-label="Which pension account" data-on-change="updHolding(' + i + ',\'account\',this.value)">' : '';
  const counted = !A.gilts.has(i) && L.kind !== 'cash' && String(L.wrapper || '').toUpperCase() !== 'CASH'
    ? '<select style="width:auto;" aria-label="Counted as" data-on-change="updHolding(' + i + ',\'countAs\',this.value)"><option value=""' + (L.countAs ? '' : ' selected') + '>As its kind</option>' + A.countAs.map((k) => '<option value="' + k + '"' + (L.countAs === k ? ' selected' : '') + '>' + esc(A.words[k]) + '</option>').join('') + '</select>' : '';
  return [acc, counted];
}

export function holdingsCardHtml({ holdings = null, offer = null, keep = null, asHeld = null } = {}) {
  const rec = holdings || {};
  const lines = Array.isArray(rec.lines) ? rec.lines : [];
  let h = '<div class="card" id="holdingsCard"><h2>What you hold</h2>';   // the shell scrolls here from "what you hold" links elsewhere
  h += '<p class="hint">Your actual holdings, by wrapper — what this tab, the Saving tab and the plan document read. Not the funds a strategy is tested on.'
    + (rec.updatedAt ? ' Recorded ' + esc(dateGB(rec.updatedAt)) + (SOURCE_TEXT[rec.source] ? ', ' + esc(SOURCE_TEXT[rec.source]) : '') + '.' : '') + '</p>';
  // No offer to copy the Stress tester's fund list (6.13.1): that list is the portfolio a strategy is TESTED on and is
  // never a candidate for what you hold — even as a question. The record starts empty; paste or type it.
  if (!lines.length) h += '<p class="hint">Nothing recorded yet — paste from your platform or add lines.</p>';
  // living on a ladder (7.12.0): the way to "Your plan's mix". It is on this same tab, below, and says the gilts held and
  // what the cash years need; this card does not say them a second time
  if (keep && keep.held && keep.summary) {
    h += '<div id="holdingsHeldSummary"><p class="hint">' + esc(HELD.holdCounts) + ' <a href="#heldLadder">' + esc(HELD.holdLinkMix) + '</a></p></div>';
  }
  if (lines.length) {
    const rows = lines.map((l, i) => {
      const L = l || {};
      return [
        // "Keep this" (7.6.0) under the wrapper, in the first column: a phone sees it without scrolling the table sideways
        wrapperSelect(i, L.wrapper) + (keep ? keepCellHtml(i, L, keep) : ''),
        '<input type="text" value="' + esc(L.ticker || '') + '" placeholder="Ticker / gilt code" style="width:110px;" data-on-change="updHolding(' + i + ',\'ticker\',this.value)">',
        '<input type="text" value="' + esc(L.name || '') + '" placeholder="Name" style="min-width:160px;" data-on-change="updHolding(' + i + ',\'name\',this.value)">',
        '<input type="number" step="any" value="' + numAttr(L.units) + '" placeholder="units" style="width:110px;" data-on-change="updHolding(' + i + ',\'units\',this.value)">',
        '<input type="number" step="any" value="' + numAttr(L.value) + '" placeholder="£" style="width:120px;" data-on-change="updHolding(' + i + ',\'value\',this.value)">',
        whatItIsHtml(i, L),
        ...(asHeld ? asHeldCells(i, L, asHeld) : []),
        '<button type="button" class="risk-btn" title="Remove this line" data-on-click="removeHolding(' + i + ')">Remove</button>'
      ];
    });
    h += table(['Wrapper', 'Ticker / gilt code', 'Name', 'Units', 'Value', 'What it is', ...(asHeld ? ['Account', 'Counted as'] : []), ''], rows);
    // the record's totals and the mix held: one reader each (src/reading/holdings.js; step F6), as the simple view's What you hold says them
    const sum = holdingsTotalsOf({ holdings: rec }), byW = sum.byWrapper;
    h += '<p class="hint" style="margin-top:6px;">Total ' + markFact('holdings.total', gbp(sum.total)) + ' — ' + HOLDING_WRAPPERS.filter((w) => byW[w] > 0).map((w) => w + ' ' + markFact('holdings.' + w.toLowerCase(), gbp(byW[w]))).join(' · ') + '. Units matter for gilts (the nominal); value is enough for a fund.</p>';
    h += heldMixLineHtml(rec, { id: 'holdingsMix' });
    // What you hold counts every line, as it is (7.12.0 round 3); a pot plan's move still leaves a line nothing places out of
    // its figures until the person says what it is, and says so (6.23); on a ladder the move counts the money whatever it is
    const unplaced = keep && (keep.ladder || keep.held) ? [] : lines.filter((l) => l && needsCategory(l) && (+l.value || 0) > 0);
    const n = unplaced.length;
    if (n) h += '<p class="hint" style="color:var(--warning);">' + esc('We could not tell what ' + n + ' line' + (n === 1 ? ' holds' : 's hold') + ' (' + gbp(unplaced.reduce((t, l) => t + (+l.value || 0), 0)) + '), so ' + (n === 1 ? 'it is' : 'they are') + ' left out of the mix figures until you say what ' + (n === 1 ? 'it' : 'each') + ' is.') + '</p>';
    // The row inputs fire on CHANGE (commit), never on input: the shell persists each commit without re-rendering on every keystroke.
    h += '<p class="hint">Edits save when you leave the box; Remove and Paste save at once.</p>';
  }
  // Inline add row: the shell reads these ids in addHoldingLine()
  h += '<div class="section-title" style="margin-top:10px;">Add a line</div>'
    + '<div class="row-flex" style="gap:8px;align-items:flex-end;flex-wrap:wrap;">'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Ticker or gilt code<input type="text" id="hlTicker" placeholder="VWRP, TR30…" style="width:120px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Name<input type="text" id="hlName" placeholder="optional" style="min-width:160px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Wrapper' + wrapperSelect(null, 'SIPP') + '</label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Value £<input type="number" id="hlValue" step="any" placeholder="0" style="width:120px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Units<input type="number" id="hlUnits" step="any" placeholder="gilts" style="width:110px;"></label>'
    + '<button type="button" class="risk-btn" data-on-click="addHoldingLine()">Add line</button></div>';
  h += '<div class="row-flex" style="margin-top:10px;gap:8px;"><button type="button" class="risk-btn" data-on-click="pasteHoldings()">Paste from my platform</button>'
    + '<button type="button" data-on-click="saveHoldingsUI()">Save</button></div>';
  if (keep) h += expectedHtml(rec.expected);
  h += '</div>';
  return h;
}

/**
 * @param {object} a { stage, doc, target, diff, seq, prog, done, holdings, offer, rotation, complete, ledgerCount, startLabel }
 *   holdings — the plan's holdings record { version, updatedAt, source, offerDismissed, lines };
 *   offer    — { taggedFunds } when the record is empty but the Stress tester has a fund list (the one-time question);
 *   rotation — rotationStatus() result (null unless the strategy is gilt-rotation);
 *   complete — overrides diff.complete when given.
 */
export function transitionHtml(a) {
  const { stage, doc, target, diff, seq, prog, done = {}, holdings = null, offer = null, rotation = null, startLabel = '', gaps = null, keepTest = null, held = null } = a || {};
  // 7.11.1: Living on it, or Moving once what is held was accepted, the tab says what is held, never a move (transitionHeld);
  // on a ladder (7.12.0) it is "Your plan's mix" alone: no gaps, no keep test, no lists of what is kept, no second footer
  const asHeld = !!(held && held.mode === 'held' && held.heldInfo);
  const heldLadder = asHeld && !!held.heldView;
  // totals only on a pot plan (7.12.0, the moving brief S4): nothing listed, so no buys, sales or shortfall worked out against nothing
  const totalsOnly = !!(held && held.totalsOnly);
  // a saver waiting for the move window (step F6): the simple view's page — where new money goes, the two mixes, when the move
  // starts — and no list to buy or sell before the window opens
  const waiting = !!(held && held.mode === 'waiting' && held.waiting);
  const lines = holdings && Array.isArray(holdings.lines) ? holdings.lines : [];
  const ledgerCount = a && a.ledgerCount != null ? a.ledgerCount : lines.filter(valued).length;
  // (i) What you hold — the record, always editable, whether or not there is a plan document yet; "Keep this" (7.6.0) once
  // there is a plan document to keep against
  // the tax years "stands in" can name: from this one (or the plan's first) for twelve years at most — as V7 offers them
  const keep = heldLadder ? { held: true, at: new Set((held.heldInfo.lines || []).filter((x) => x.kind === 'gilt').map((x) => x.at)), summary: heldSummaryView(held.heldInfo) } : doc && target && target.kind !== 'none' ? (() => {
    if (target.kind !== 'ladder') return { ladder: false, years: [] };
    const p = doc.strategy && doc.strategy.r && doc.strategy.r.plan;
    const first = Math.max(+target.thisTaxYear || 0, +(p && p.firstTaxYear) || +target.firstTaxYear || 0);
    const last = Math.min(+(p && p.lastTaxYear) > 0 ? +p.lastTaxYear : first + 11, first + 11);
    const years = []; for (let Y = first; Y <= last && first > 2000; Y++) years.push(Y);
    return { ladder: true, years };
  })() : null;
  // living on a ladder (7.12.0 round 3): the tab opens on the reading; What you hold, the form to change it, is below it
  const holdCard = holdingsCardHtml({ holdings, offer, keep });
  let h = heldLadder ? '' : holdCard;
  h += '<div class="card">';
  h += asHeld ? '<h2>' + esc(PLAN.steps.move.short) + '</h2>' : '<h2>Transition — from what you hold to the plan</h2>';
  if (!doc || !target || target.kind === 'none' || !diff || !prog) {
    h += '<p>The transition tool works from the <strong>plan document</strong>: the order sheet for a gilt ladder, or the target mix for a pot strategy. Lock the plan (Stress tester → Settings → Lock plan) and come back.</p></div>';
    return h;
  }
  const complete = a && typeof a.complete === 'boolean' ? a.complete : !!diff.complete;
  const ladder = target.kind === 'ladder';
  // the move's readings (7.12.0): V7's, through transitionHeld, so both views say the same words; else read from this diff
  const R = held && !asHeld && held.status ? held : { status: moveStatusOf(target, diff, prog), pace: null, paying: payingOf(diff, { newMoney: seq ? seq.totals.contributions : 0 }), outside: outsideRowsOf(diff), ladderTotals: moveTotalsOf(diff), cash: cashRowsOf(target, diff) };
  if (heldLadder) h += heldLadderHtml(held.heldView);
  else if (asHeld) h += '<p class="hint">' + esc(MOVE.held.lead) + '</p>' + heldInfoHtml(held.heldInfo);
  else h += '<p class="hint">' + esc(MOVE.lead) + '</p><p class="hint">' + (ladder ? esc(MOVE.target.ladder + ' ' + (target.note || '')) : 'Target: a pot strategy — the year-0 mix in pounds. ' + esc(target.note || '')) + '</p>';
  // "This is how I want to hold it" (7.12.0): the same words and the same one write as V7's move page
  h += sayHeldHtml(held);
  // (ii) Status
  if (asHeld) { /* what is held is said above: no status in moves, no cash to hold */ } else if (complete) {
    h += '<div class="alert alert-success"><strong>' + (target.kind === 'ladder' ? 'Complete — nothing to do.</strong> ' + (diff.standIn || diff.kept ? 'Every rung is held, or covered by what you chose to keep.' : 'Every rung the plan still needs is held.') : 'Complete — the target mix is held.</strong>')
      + (rotation && rotation.applies ? ' Only the rotation watch below remains.' : '') + '</div>';
  } else {
    const tone = prog.held >= 98 ? 'alert-success' : prog.held >= 50 ? 'alert-info' : 'alert-warning';
    // the move's one status sentence (7.12.0, moveWords.moveStatusOf), as the home tile and V7's move page say it; the pace and
    // when to buy on a ladder; a pot plan keeps when its plan starts and its window opens
    const when = ladder || totalsOnly ? '' : ' ' + esc(seq && seq.startPassed ? 'The plan has been paying since tax year ' + startLabel + '; the schedule is spread over the next ' + seq.months + ' months.'
      : (startLabel ? 'The plan’s first tax year is ' + startLabel + '. ' : '') + (seq && seq.opensAt ? 'Your move window opens in ' + monthWordsLong(seq.opensAt) + '; nothing to do before then.' : seq ? 'The buying is spread over the next ' + seq.months + ' month' + (seq.months === 1 ? '' : 's') + '.' : ''));
    h += '<div class="alert ' + tone + '" id="transitionStatus"><strong>' + markWithin(esc(sayMoveStatus(R.status, MOVE)), [[GILTS_HELD_FIND, 'gilts.held'], ...MOVE_MONEY_FINDS]) + '</strong>' + when
      + (R.pace ? '<br>' + esc(fillMove(R.pace.months === '1' ? MOVE.status.paceOne : MOVE.status.pace, R.pace)) : '')
      + (ladder ? '<br>' + esc(MOVE.status.timing) : '') + '</div>';
  }
  if (waiting) h += waitingHtml(held.waiting, held.window);
  if (!asHeld && !totalsOnly && !waiting && R.cash && R.cash.rows.length) {
    // the cash to hold now (7.12.0, S2): V7's reading and words — what each year needs beside the cash to hold for it, and the
    // years what is kept pays in part or in full
    const C = MOVE.cash;
    h += '<div class="section-title" style="margin-top:10px;">' + esc(C.title) + '</div><p class="hint">' + esc(C.lead) + '</p>'
      + table([C.columns.what, C.columns.need, C.columns.amount], [...R.cash.rows.map((r) => [esc(fillMove(C.rows[r.id], r)), esc(r.gap ? fillMove(C.besideNeed, r) : r.need || '—'), esc(r.amount || '—')]),
        ['<strong>' + esc(C.total) + '</strong>', '', '<strong>' + esc(R.cash.target) + '</strong>'], [esc(C.held), '', esc(R.cash.held)], [esc(R.cash.spare != null ? C.spare : C.short), '', esc(R.cash.spare != null ? R.cash.spare : R.cash.short)]])
      + (R.cash.over ? '<p class="hint">' + esc(C.over) + '</p>' : '');
  }
  if (!asHeld && !totalsOnly && !waiting && !ledgerCount && !ladder) h += '<div class="alert alert-warning">Nothing recorded under <strong>What you hold</strong> yet — everything below reads as "to buy". Paste from your platform or add lines above and this page updates.</div>';
  // The plan is running: cash is being spent, so it is reported, not diffed
  if (!asHeld && diff.cashInfo) {
    const ci = diff.cashInfo;
    h += '<p class="hint">Cash: <strong>' + gbp(ci.held) + '</strong> held' + (ci.yearsLeft && ci.yearsLeft.length ? ' against about ' + gbp(ci.target) + ' for the cash years still ahead (' + ci.yearsLeft.map((y) => esc(String(y)) + '/' + esc(String(y + 1).slice(2))).join(', ') + ') — being spent as the plan intends, so it is not a move.' : '; no cash years left — it is your spending float, not a target.') + '</p>';
  }
  if (!heldLadder) {
    if (Array.isArray(target.paid) && target.paid.length) h += '<p class="hint">Already paid: ' + target.paid.map((p) => esc(p.label) + (p.ticker ? ' (' + esc(p.ticker) + ')' : '')).join(', ') + ' — matured rungs, no longer targets.</p>';
    if (Array.isArray(diff.matured) && diff.matured.length) h += '<p class="hint">Still on your record but matured: ' + diff.matured.map((m) => esc(m.label) + ' — ' + esc(m.why)).join('; ') + '.</p>';
    // The rotation fired: the block it sold is off the target, and a line still carrying one of those rungs is stale
    if (Array.isArray(target.sold) && target.sold.length) h += '<p class="hint">Sold by the rotation: ' + target.sold.map((p) => esc(p.label) + (p.ticker ? ' (' + esc(p.ticker) + ')' : '')).join(', ') + ' — no longer targets; the fund the proceeds bought is kept.</p>';
    if (Array.isArray(diff.sold) && diff.sold.length) h += '<p class="hint">Still on your record but sold: ' + diff.sold.map((m) => esc(m.label) + ' — ' + esc(m.why)).join('; ') + '.</p>';
  }
  // (iii) Rotation watch
  if (rotation && rotation.applies) h += '<div class="alert ' + (rotation.state === 'fired' ? 'alert-warning' : 'alert-info') + '" style="margin-top:8px;"><strong>Rotation watch</strong> · ' + esc(rotation.text) + '</div>';

  if (!heldLadder && !waiting) {
    // (iv) The moves
    const tick = (item) => '<input type="checkbox" style="width:auto;"' + (done[item.key] ? ' checked' : '') + ' data-on-change="toggleTransitionDone(\'' + esc(item.key) + '\', this.checked)" title="Tick when the order is placed">';
    if (!asHeld && !totalsOnly && diff.buy.length) h += '<div class="section-title" style="margin-top:10px;">Buy</div>' + table(['Done', 'What', 'Units', 'Amount', 'Why'], diff.buy.map((b) => [tick(b), esc(b.label) + (b.ticker ? ' <span class="hint">' + esc(b.ticker) + (b.sedol ? ' · ' + esc(b.sedol) : '') + '</span>' : ''), units(b.units), gbp(b.amount), esc(b.why || '')]));
    if (!asHeld && !totalsOnly && !diff.funding && diff.sell.length) h += '<div class="section-title" style="margin-top:10px;">Sell</div>' + table(['Done', 'What', 'Units', 'Amount', 'Why'], diff.sell.map((s) => [tick(s), esc(s.label) + (s.ticker ? ' <span class="hint">' + esc(s.ticker) + '</span>' : ''), units(s.units), gbp(s.amount), esc(s.why || '')]));
    if (!asHeld) h += payingHtml(R);
    if (!asHeld && !totalsOnly && diff.hold.length) h += '<div class="section-title" style="margin-top:10px;">Already held</div>' + table(['What', 'Held', 'Target'], diff.hold.map((x) => [esc(x.label) + (x.ticker ? ' <span class="hint">' + esc(x.ticker) + '</span>' : ''), (x.heldUnits != null ? units(x.heldUnits) + ' units' : gbp(x.heldValue)) + (x.spare > 0 ? ' <span class="hint">(' + gbp(x.spare) + ' spare — kept, not a sale)</span>' : ''), x.units ? units(x.units) + ' units' : gbp(x.value)]));
    if (ledgerCount) h += '<p class="hint" style="margin-top:8px;">If a line under What you hold is not yours — a pasted statement can mis-read a code — remove it there and this page updates.</p>';
    // living on the plan (7.11.1): an ISA, taxable-account or bank line is outside the pension, never "left alone" by a move
    if (diff.keep.length && asHeld) h += '<div class="section-title" style="margin-top:10px;">' + esc(MOVE.held.outsideTitle) + '</div><ul style="font-size:13px;line-height:1.6;">' + diff.keep.map((k) => '<li>' + esc(MOVE.held.outsideOne.replace('{label}', k.ticker || k.name).replace('{wrapper}', k.wrapper).replace('{value}', gbp(k.value))) + '</li>').join('') + '</ul>';
    else if (diff.keep.length) h += '<p class="hint" style="margin-top:8px;">Left alone: ' + diff.keep.map((k) => esc(k.ticker || k.name) + ' (' + esc(k.wrapper) + ', ' + gbp(k.value) + ')').join(', ') + '.</p>';
    // 7.6.0: what you keep instead — never a sale
    if (Array.isArray(diff.standIn) && diff.standIn.length) h += '<div class="section-title" style="margin-top:10px;">' + esc(GAPS.move.standIn) + '</div><ul style="font-size:13px;line-height:1.6;">'
      + diff.standIn.map((x) => '<li>' + esc(GAPS.move.standInOne.replace('{label}', x.label || x.ticker).replace('{years}', x.taxYears.map(taxYearWords).join(', ')).replace('{pays}', gbp(x.pays))) + '</li>').join('')
      + (diff.covered || []).map((x) => '<li class="hint">' + esc(GAPS.move.covered.replace('{label}', x.label).replace('{years}', x.taxYears.map(taxYearWords).join(', '))) + '</li>').join('') + '</ul>';
    if (Array.isArray(diff.kept) && diff.kept.length) h += '<div class="section-title" style="margin-top:10px;">' + esc(GAPS.move.kept) + '</div><ul style="font-size:13px;line-height:1.6;">'
      + diff.kept.map((x) => '<li>' + esc(GAPS.move.keptOne.replace('{label}', x.label || x.ticker).replace('{wrapper}', x.wrapper).replace('{value}', gbp(x.value)).replace('{gaps}', x.fundsGaps ? (target.kind === 'ladder' ? GAPS.move.keptGaps : GAPS.move.keptPlan) : '')) + '</li>').join('') + '</ul>';
    h += gapsHtml(gaps);
    h += keepTestHtml(keepTest);   // 7.7.0: the plan's own test with what is kept, and "I accept this risk"
    if (!asHeld && !totalsOnly && !complete) h += R.ladderTotals ? '<p class="hint" id="transitionTotals">' + esc(fillMove(MOVE.lists[R.ladderTotals.id], R.ladderTotals.slots)) + '</p>'
      : '<p class="hint">Totals: buy ' + gbp(diff.totals.buyCost) + ' · sell ' + gbp(diff.totals.sellValue) + (diff.totals.shortfall ? ' · <strong>short by ' + gbp(diff.totals.shortfall) + '</strong> before contributions' : '') + '.</p>';
  }
  // Timeline
  if (waiting) { /* the schedule runs over the move window: nothing to do before it opens (the waiting lines say when) */ } else if (!asHeld && seq && seq.steps.length && ladder) {
    // a ladder (7.12.0): V7's words — one amount raised a date from what the plan does not use, then the buys
    const S = MOVE.schedule;
    h += '<div class="section-title" style="margin-top:12px;">' + esc(S.title) + '</div><p class="hint">' + esc(fillMove(S.leadLadder, { tranches: seq.tranches })) + '</p><ul style="font-size:13px;line-height:1.6;">'
      + seq.steps.map((st) => '<li>' + esc(st.action === 'raise' ? fillMove(S.raise, { when: monthWordsLong(st.when), amount: gbp(st.amount) }) : fillMove(S.step, { when: monthWordsLong(st.when), action: st.action === 'buy' ? S.buy : S.sell, label: st.label, units: st.units ? fillMove(S.units, { units: units(st.units) }) : '', amount: fillMove(S.amount, { amount: gbp(st.amount) }) })) + '</li>').join('') + '</ul>';
  } else if (!asHeld && !totalsOnly && seq && seq.steps.length) {
    h += '<div class="section-title" style="margin-top:12px;">When — a schedule to the start</div>'
      + '<p class="hint">' + esc(seq.note) + (target.kind === 'ladder' ? ' Cash years first, near rungs before far ones' : ' Bonds and cash first, then shares') + '; sales spread over ' + seq.tranches + ' tranche' + (seq.tranches === 1 ? '' : 's') + ' so no single month\'s price decides the outcome; new contributions are used before sales.</p>'
      + table(['When', 'Action', 'What', 'Units', 'Amount'], seq.steps.map((s) => [esc(monthName(s.when)), esc(s.action), esc(s.label) + (s.ticker ? ' <span class="hint">' + esc(s.ticker) + '</span>' : ''), units(s.units), gbp(s.amount)]));
  }
  // the order sheet with its bought column, for a locked ladder in every phase (step F6): as the simple view's move page draws it
  if (!heldLadder) h += sheetHtml(held);
  // Rules of the road
  if (!asHeld && !waiting) h += '<details style="margin-top:12px;"><summary class="hint" style="cursor:pointer;">Things the schedule assumes — check them against your own position</summary><ul style="font-size:13px;line-height:1.5;">'
    + (ladder ? '<li>' + esc(fillMove(MOVE.how.accountsLadder, { isa: MOVE.isa[(R && R.isa) || (target.isaIn ? 'in' : 'none')] })) + '</li>'
      : '<li><strong>Wrappers.</strong> The target mix lives in the SIPP. ISA and taxable holdings are left alone; if the plan needs money moved between wrappers, that is a contribution (SIPP room: the MPAA £10,000 once you have drawn flexibly; ISA £20,000 a year) — not a sale.</li>')
    + '<li><strong>Tax on sales.</strong> Inside a SIPP or ISA, none. In a taxable account, gains above the £3,000 exemption are taxable — gilts are exempt.</li>'
    + '<li><strong>Gilt units.</strong> Order gilts by units (the nominal), not by amount; the order sheet in the plan document carries SEDOLs. Prices and index ratios move daily; the pound figures here are indicative.</li>'
    + '<li><strong>Decision points.</strong> A planned sale (a house, a business) that funds part of the ladder is a date on the schedule, not a certainty — buy the near rungs first and leave the far ones until the money is real.</li>'
    + '</ul></details>';
  if (!heldLadder) h += '<p class="hint" style="margin-top:8px;">Illustration, not advice. Nothing here places an order.</p>';
  h += '</div>';
  if (heldLadder) h += holdCard;
  return h;
}

/**
 * The mix held, as one marked line (step F6): the one reader of the mix (heldMixOf) and of the total (holdingsTotalsOf), in the
 * simple view's words (HOLD.mix.line). The full view's What you hold card and its Saving tab both draw this; '' when
 * nothing with a value is held.
 */
export function heldMixLineHtml(rec, { id = '', cls = '', charge = false } = {}) {
  const mix = heldMixOf({ holdings: rec });
  if (!mix) return '';
  const sum = holdingsTotalsOf({ holdings: rec });
  // `charge`: the yearly charge, weighted, under it in the simple view's words (What you hold, answers/plan/hold.js mixWords)
  const w = charge ? mixWords(proportions(normaliseHoldings(rec).lines || []), rec) : null;
  return '<p' + (id ? ' id="' + esc(id) + '"' : '') + (cls ? ' class="' + esc(cls) + '"' : '') + '>' + esc(HOLD.mix.line).replace(/\{(shares|bonds|diversifiers|cash)\}/g, (m, b) => markFact(HELD_MIX_SLOTS[b], String(mix[b]))).replace('{total}', markFact('holdings.total', gbp(sum.total))) + '</p>'
    + (w ? '<p' + (cls ? ' class="' + esc(cls) + '"' : '') + ' style="margin:4px 0 0;">' + esc(HOLD.mix.charge.replace('{charge}', w.charge)) + '</p>' : '');
}
