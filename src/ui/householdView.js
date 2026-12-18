/**
 * The Household tab's results, as HTML from data (6.25.0; research/household-draw-split.md §4, usability audit §5
 * decision 5 option (a)). Pure: strings in, strings out — index.html's inline script only gathers the data and calls
 * these (it may only shrink: tests/v7/shellRatchet.test.js). The handlers named in data-on-click live in index.html.
 *
 *  - splitSectionHtml: the headline at the top of the tab ("Drawing together saves about £X a year in tax…"), the
 *    cost to the smaller pot, the two-column table ("As the two plans are written" / "Paid as a couple, tax first",
 *    household-draw-split.md 9.1), the closing line, the 2028 and ladder notes, the limit controls (the default limit
 *    shown as chosen; "None" is the fast split, 9.2) and the three choices (Use this split / Make copies / Keep things as they are).
 *  - verdictSectionHtml: the household verdict first (when one plan falls short the other pays), each plan's own reading second.
 *  - the timeline, what's-left, what-to-do, survivor and care sections, moved here from the inline script unchanged in
 *    substance.
 */

import { isOnCourse, onCourseAlertClass, jointVerdictHtml } from '../services/OnCourse.js';
import { markFact, markWithin, fillHtml, tableAttr, cellAttr } from '../reading/mark.js';
import { TABLES } from '../reading/facts.js';
import { WAY } from '../v7/copy/way.js';
import { futuresOutOfTen, pctBesideWords } from '../services/OneAnswer.js';
import { noSplitWords } from '../services/HouseholdDraw.js';
import { HOUSEHOLD } from '../v7/copy/household.js';
import { planEndAgeOf } from '../services/PlanTiming.js';
import { householdStartsOf, startsSlotsOf } from '../services/HouseholdStarts.js';
import { todayOf } from '../reading/clock.js';
import { householdVerdictOf, householdYearsOf, householdLeftOf, splitView, splitYearCell } from '../answers/plan/household.js';
import { taxYearStartOf } from '../services/PlanTiming.js';
import { CHECK_DEFAULTS as D } from '../answers/plan/household.js';   // the survivor and care checks' one set of starting figures (step F6)
import { householdSlotMarks, householdRowFact, HOUSEHOLD_LEAD_FINDS, householdWhyWords } from '../reading/sentenceMarks.js';   // the survivor and care checks' one set of starting figures (step F6)

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const gbp = (n) => '£' + Math.round(+n || 0).toLocaleString('en-GB');
/** The limit's choices in the simple view's words (copy fields 'limit.kind'): the full view's "none" is no limit, the fast split. */
const LIMIT_WORDS = HOUSEHOLD.fields['limit.kind'].options;
const fill = (text, slots) => String(text || '').replace(/\{(\w+)\}/g, (m, k) => (slots && slots[k] != null ? String(slots[k]) : m));
// In words (6.33.0): the whole count said "10 in 10" from 95% and "9 in 10" from 85% — the words do not.
const inTen = (share) => futuresOutOfTen(+share || 0).words.replace(/^in /, '');
/** The age a plan is tested until: the one end age (PlanTiming.planEndAgeOf), or null. */
const endAgeOf = (s, now) => (s ? planEndAgeOf(s, now) : null);

/**
 * The household verdict in words, pooled first, in the simple view's sentences (7.12.0): until when each plan is tested,
 * and — when one plan fell short and the other paid — whose plan, in that person's ages. `o`: { ownName, pName, setA, setB, lasts } (`lasts`: runHousehold's, the household's own figure).
 */
export function householdVerdictHtml(r, o = {}) {
  const C = HOUSEHOLD.verdict;
  const names = { a: o.ownName || 'This plan', b: o.pName || 'Partner' };
  const now = o.now instanceof Date ? o.now : new Date();
  // the one reader of the verdict's words (answers/plan/household.js householdVerdictOf), as the simple view says them (step F6)
  const v = householdVerdictOf({ combined: r, lasts: o.lasts || null }, names, o.offsets || null, { a: endAgeOf(o.setA, now), b: endAgeOf(o.setB, now) });
  if (!v) return '';
  let s = '<strong>' + esc(C.head[v.head]) + '.</strong> ' + fillHtml(C.headline, { words: v.words }, { words: 'household.chance' });
  if (v.tested) s += ' ' + fillHtml(C[v.tested.key], v.tested, householdSlotMarks('tested', v.tested, names.a));
  if (v.pooled) {
    s += ' ' + esc(C.pooled);
    for (const x of v.covered) s += ' ' + fillHtml(C[x.key], x, householdSlotMarks('covered', x, names.a));
  } else {
    s += ' ' + jointVerdictHtml(v.share);
  }
  return s;
}

/** The line under the verdict's table: each plan's way of drawing, in the simple view's words (step F6). */
export function waysNoteHtml({ sids, ownName, pName, shifted = false }) {
  const C = HOUSEHOLD.verdict;
  const slots = { wayA: WAY.names[sids.a] || sids.a, wayB: WAY.names[sids.b] || sids.b, a: ownName, b: pName };
  return '<p class="hint" style="margin:6px 0 0;">' + fillHtml(C.ways, slots, householdSlotMarks('ways', slots, ownName)) + (shifted ? ' ' + esc(C.shifted) : '') + '</p>';
}

/**
 * The verdict section: the household first, then each plan on its own and the two as separate plans.
 * @param {{ r: object, ownName: string, pName: string, stratNote?: string, startsNote?: string, setA?: object, setB?: object }} o
 */
export function verdictSectionHtml({ r, ownName, pName, stratNote = '', startsNote = '', opensNote = '', setA = null, setB = null, offsets = null, now = null, lasts = null, need = null }) {
  const C = HOUSEHOLD.verdict;
  const names = { a: ownName, b: pName };
  const v = householdVerdictOf({ combined: r, lasts }, names, offsets, { a: endAgeOf(setA, now || todayOf()), b: endAgeOf(setB, now || todayOf()) }, need);
  const share = v ? v.share : (r.pooled ? r.pooled.success : r.jointSuccess);
  let html = '<div class="settings-section"><div class="section-title">The verdict</div>';
  html += '<div class="alert ' + onCourseAlertClass(share) + '" style="font-size:15px;" id="hhHouseholdVerdict">' + householdVerdictHtml(r, { ownName, pName, setA, setB, offsets, now: now || todayOf(), lasts }) + '</div>';
  // each plan on its own and both: the simple view's rows, the chance of each marked (household.#.chance)
  const cell = (x) => '<strong>' + esc(String(x.words).replace(/^in /, '')) + '</strong>' + (x.id === 'household' ? '' : ' <span class="hint">(' + markFact(householdRowFact(x.id), esc(x.pct + '%')) + ')</span>');
  html += '<table><tbody>'
    + (v ? v.rows : []).map((x) => { const slots = { name: x.name || '', age: x.to || '' }; return '<tr data-row="' + esc(x.id) + '"><td>' + fillHtml(x.to && C.rowsTo[x.id] ? C.rowsTo[x.id] : C.rows[x.id], slots, householdSlotMarks('row', slots, ownName)) + '</td><td>' + cell(x) + '</td></tr>'; }).join('')
    + '</tbody></table>' + (v ? '<p class="hint" id="hhCounts" style="margin:6px 0 0;">' + esc(C.counts[v.counts] + (v.need ? ' ' + fill(C.counts.need, { need: v.need }) : '')) + '</p>' : '') + stratNote + (startsNote ? '<p class="hint" id="hhStartsNote" style="margin:6px 0 0;">' + esc(startsNote) + '</p>' : '');
  // what the check starts from (7.12.0): the simple view's sentence, from the same settings, its figures marked
  const st = setA && setB ? startsSlotsOf(householdStartsOf(setA, setB, names, offsets || {}, now || todayOf())) : null;
  if (st) html += '<p class="hint" id="hhStarts" style="margin:6px 0 0;">' + fillHtml(C.starts[st.key], st, householdSlotMarks('starts', st, ownName)) + '</p>';
  // (the note list, E) the month each pension not yet open opens (HouseholdDraw.pensionOpensNote): the count counts it
  if (opensNote) html += '<p class="hint" id="hhOpensNote" style="margin:6px 0 0;">' + esc(opensNote) + '</p>';
  html += '<p style="font-size:12px;color:var(--text-muted);margin-top:6px;">' + esc(C.same) + '</p></div>';
  return html;
}

/**
 * Where the money comes from, year by year (householdIncomeTimeline rows), in the simple view's words and column order
 * (7.12.0): the year as a calendar year, what the pots must find second, a plan past its last age said to have ended. The rows
 * and their figures are the one reader's (householdYearsOf; step F6), the cells marked as the table household.years.
 */
export function timelineSectionHtml(rows, ownName, pName, thisYear) {
  const T = HOUSEHOLD.detail.timeline;
  const years = householdYearsOf(rows, thisYear);
  let html = '<div class="settings-section"><div class="section-title">Where the money comes from, year by year</div>';
  const lastWaiting = years.filter((row) => row.beforeStatePension).pop();
  if (lastWaiting) {
    html += '<div class="alert alert-info" id="hhWaitingNote">' + esc(fill(T.waiting, { year: lastWaiting.year })) + '</div>';
  }
  // the simple view's column words, as written (not in capitals: a plan's name is shown as it is spelt, step F6)
  const th = (k, name) => '<th style="text-transform:none;">' + (name == null ? esc(T.columns[k]) : fillHtml(T.columns[k], { name }, householdSlotMarks('column', { name }, ownName))) + '</th>';
  html += '<div style="overflow-x:auto;"><table id="hhTimeline"' + tableAttr(TABLES.HOUSEHOLD_YEARS) + '><thead><tr>' + th('year') + th('ages') + th('draw') + th('a', ownName) + th('b', pName) + th('sp') + th('other') + '</tr></thead><tbody>';
  const need = (working, ended, v, before = false, months = null) => (working ? '<span class="hint">' + esc(T.working) + '</span>' : before ? '<span class="hint">' + esc(T.before) + '</span>' : ended ? '<span class="hint">' + esc(T.ended) + '</span>' : esc(months ? fill(T.months, { need: v, months, s: months === '1' ? '' : 's' }) : v));
  const td = (row, col, inner) => '<td' + cellAttr(row.year, col) + '>' + inner + '</td>';
  for (const row of years.filter((x) => x.shown)) {
    html += '<tr data-year="' + esc(row.year) + '"><td>' + esc(row.year) + '</td><td>' + esc(row.ages) + '</td>' + td(row, 'draw', '<strong>' + esc(row.draw) + '</strong>') + td(row, 'a', need(row.workingA, row.endedA, row.needA, row.beforeA, row.monthsA)) + td(row, 'b', need(row.workingB, row.endedB, row.needB, row.beforeB, row.monthsB))
      + td(row, 'sp', esc(row.sp)) + td(row, 'other', esc(row.other)) + '</tr>';
  }
  html += '</tbody></table></div>'
    + '<p style="font-size:11px;color:var(--text-muted);margin-top:6px;">' + esc(T.note) + '</p></div>';
  return html;
}

/** What you'd have left, combined (the potFan): every fifth year, the one reader's (householdLeftOf; step F6), marked as household.left. */
export function wealthSectionHtml(potFan, thisYear, taxYear0 = null) {
  const L = HOUSEHOLD.detail.left;   // the simple view's title, words and columns (step F6)
  let html = '<div class="settings-section"><div class="section-title">' + esc(L.title) + '</div><p class="hint">' + esc(L.lead) + '</p>';
  html += '<div style="overflow-x:auto;"><table' + tableAttr(TABLES.HOUSEHOLD_LEFT) + '><thead><tr>' + ['year', 'p10', 'p50', 'p90'].map((c) => '<th>' + esc(L.columns[c]) + '</th>').join('') + '</tr></thead><tbody>';
  for (const f of householdLeftOf(potFan, thisYear, taxYear0)) {
    html += '<tr><td>' + esc(f.year) + '</td>' + ['p10', 'p50', 'p90'].map((c) => '<td' + cellAttr(f.year, c) + '>' + esc(f[c]) + '</td>').join('') + '</tr>';
  }
  html += '</tbody></table></div></div>';
  return html;
}

/** What to do about it, when the household is not on course. */
export function whatToDoHtml(r, ownName, pName) {
  const share = r.pooled ? r.pooled.success : r.jointSuccess;
  if (isOnCourse(share)) return '';
  const weakName = r.successA <= r.successB ? ownName : pName;
  const weakPct = Math.min(r.successA, r.successB);
  // (7.20.0) the simple view's sentence
  return '<div class="settings-section"><div class="section-title">What to do about it</div>'
    + '<p style="font-size:13px;" id="hhWhatToDo">' + esc(fill(HOUSEHOLD.verdict.whatToDo, { name: weakName, pct: pctBesideWords(weakPct).replace(/%$/, '') })) + '</p></div>';
}

/**
 * The survivor and care one-shot checks (opt-in controls). (7.21.0) The survivor's boxes are the simple view's, in ages and in
 * its words (household.js boxesOf / HOUSEHOLD.fields), read by the same reader (householdTabUi.js runSurvivorUI: householdOf);
 * `boxes`: the starting text of each (boxesOf), when the tab has it.
 */
export function survivorCareHtml(ownName, pName, boxes = null) {
  const a = esc(ownName), b = esc(pName);
  const F = HOUSEHOLD.fields;
  const bx = boxes || {};
  const label = (path, inner) => '<label class="hint" style="display:flex;flex-direction:column;gap:2px;max-width:220px;">' + esc(F[path].label) + inner + '</label>';
  const box = (path, id, width) => label(path, '<input type="text" inputmode="numeric" id="' + id + '" data-path="' + path + '" value="' + esc(bx[path] != null ? bx[path] : '') + '" style="width:' + width + 'px;">');
  return '<div class="settings-section" id="hhSurvivorSection"><div class="section-title">' + esc(HOUSEHOLD.sections.survivor) + '</div>'
    // the opening words and their figures are the simple view's, marked where they say them (HOUSEHOLD_LEAD_FINDS; step F6)
    + '<p style="font-size:13px;">' + markWithin(esc(HOUSEHOLD.survivor.lead), HOUSEHOLD_LEAD_FINDS.survivor) + '</p>'
    + '<div class="row-flex" style="font-size:13px;flex-wrap:wrap;">'
    + label('survivor.who', '<select id="hhSurvWho" data-path="survivor.who" style="min-width:150px;"><option value="a"' + (bx['survivor.who'] === 'b' ? '' : ' selected') + '>' + a + '</option><option value="b"' + (bx['survivor.who'] === 'b' ? ' selected' : '') + '>' + b + '</option></select>')
    + box('survivor.atAge', 'hhSurvAtAge', 80)
    + box('survivor.spendPct', 'hhSurvSpendPct', 80)
    + box('survivor.dbPct', 'hhSurvDbPct', 80)
    + box('survivor.spPassed', 'hhSurvSpPassed', 110)
    + '<button type="button" class="risk-btn" style="padding:8px 14px;align-self:flex-end;" id="hhSurvButton" data-on-click="runSurvivorUI()">' + esc(HOUSEHOLD.survivor.button) + '</button></div>'
    + '<p class="hint" style="font-size:12px;margin:4px 0 0;">' + esc(F['survivor.spPassed'].help) + '</p>'
    + '<div id="hhSurvivorResult" style="margin-top:8px;"></div></div>'
    + '<div class="settings-section"><div class="section-title">What if one of you needs care?</div>'
    + '<p style="font-size:13px;">' + markWithin(esc(HOUSEHOLD.care.lead), HOUSEHOLD_LEAD_FINDS.care) + '</p>'
    + '<div class="row-flex" style="font-size:13px;">'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Who needs care<select id="hhCareWho" style="min-width:150px;"><option value="A">' + a + '</option><option value="B">' + b + '</option></select></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">From (years from now)<input type="number" id="hhCareStart" value="' + D.careInYears + '" min="0" max="40" style="width:80px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">For (years)<input type="number" id="hhCareYears" value="' + D.careYears + '" min="1" max="15" style="width:80px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Cost (£ a year after tax, today\'s money)<input type="number" id="hhCareCost" value="' + D.careCost + '" step="5000" style="width:110px;"></label>'
    + '<button type="button" class="risk-btn" style="padding:8px 14px;align-self:flex-end;" data-on-click="runCareUI()">Run care check</button></div>'
    + '<div id="hhCareResult" style="margin-top:8px;"></div></div>';
}

/**
 * (7.21.0) "After you both", the simple view's section in its words (household.js estateView): the boxes (`boxes`: their text,
 * from the tab's reading; typing repaints only the figures, #hhEstateBody), "Keep these figures" / "Clear the figures kept",
 * and the figures. `e`: the view; `names`: { a, b }.
 */
export function estateSectionHtml(e, names, boxes = {}) {
  if (!e) return '';
  const E = HOUSEHOLD.estate, F = HOUSEHOLD.fields;
  const bx = boxes || {};
  const lab = (path, inner, slots) => '<label class="hint" style="display:flex;flex-direction:column;gap:2px;max-width:240px;">' + esc(fill(F[path].label, slots || {})) + inner + '</label>';
  const yesNo = (path, id) => lab(path, '<select id="' + id + '" data-path="' + path + '" data-on-change="typeHouseholdEstate()">' + ['no', 'yes'].map((v) => '<option value="' + v + '"' + ((bx[path] || 'no') === v ? ' selected' : '') + '>' + esc(F[path].options[v]) + '</option>').join('') + '</select>');
  const box = (path, id, slots) => lab(path, '<input type="text" inputmode="numeric" id="' + id + '" data-path="' + path + '" value="' + esc(bx[path] != null ? bx[path] : '') + '" data-on-input="typeHouseholdEstate()" style="width:130px;">', slots);
  return '<div class="settings-section" id="hhEstate"><div class="section-title">' + esc(HOUSEHOLD.sections.estate) + '</div>'
    + '<p style="font-size:13px;">' + esc(fill(E.lead, { date: e.ruleDate })) + '</p>'
    + '<div class="row-flex" style="font-size:13px;flex-wrap:wrap;">'
    + yesNo('estate.married', 'hhEstMarried') + box('estate.home', 'hhEstHome') + yesNo('estate.homeToChildren', 'hhEstHomeToChildren')
    + box('estate.other', 'hhEstOther') + box('estate.sumToLeave', 'hhEstSum') + box('estate.atAge', 'hhEstAtAge', { a: names.a, b: names.b })
    + '</div><div id="hhEstateBody">' + estateBodyHtml(e) + '</div></div>';
}

/** (7.21.0) The figures of "After you both" and its buttons, repainted as the boxes are typed in. */
export function estateBodyHtml(e) {
  const E = HOUSEHOLD.estate;
  const p = (t, attr) => '<p style="font-size:13px;margin:6px 0 0;"' + (attr || '') + '>' + esc(t) + '</p>';
  const note = (t, attr) => '<p class="hint" style="font-size:12px;margin:4px 0 0;"' + (attr || '') + '>' + esc(t) + '</p>';
  const th = (t) => '<th scope="col">' + esc(t) + '</th>';
  const td = (t) => '<td>' + esc(t) + '</td>';
  let h = '';
  if (e.kept && !e.dirty) h += p(E.kept, ' id="hhEstKept"');
  if (e.dirty) h += note(E.typed, ' id="hhEstTyped"');
  if (e.canKeep || e.canClear) {
    h += '<div class="row-flex" style="margin-top:6px;">'
      + (e.canKeep ? '<button type="button" class="risk-btn" id="hhEstKeep" data-on-click="keepHouseholdEstate()">' + esc(E.keep) + '</button>' : '')
      + (e.canClear ? '<button type="button" class="risk-btn secondary" id="hhEstClear" data-on-click="clearHouseholdEstate()">' + esc(E.clear) + '</button>' : '') + '</div>';
  }
  if (!e.ran) h += note(E.notRun, ' id="hhEstNotRun"');
  else {
    h += '<div style="font-size:14px;font-weight:600;margin:10px 0 2px;">' + esc(E.leftTitle) + '</div>' + note(E.leftLead)
      + '<div style="overflow-x:auto;"><table class="data-table" id="hhEstLeft" style="font-size:12px;"><thead><tr>' + ['year', 'ages', 'low', 'middle', 'high'].map((k) => th(E.cols[k])).join('') + '</tr></thead><tbody>'
      + e.left.map((x) => '<tr>' + td(x.atEnd ? fill(E.atEnd, x) : x.year) + td((x.ageA ?? E.ended) + ' / ' + (x.ageB ?? E.ended)) + td(x.low) + td(x.middle) + td(x.high) + '</tr>').join('') + '</tbody></table></div>'
      + (e.sum ? p(fill(E.sum, e.sum), ' id="hhEstSumLine"') : '')
      + '<div style="font-size:14px;font-weight:600;margin:10px 0 2px;">' + esc(E.taxTitle) + '</div>'
      + '<div style="overflow-x:auto;"><table class="data-table" id="hhEstTax" style="font-size:12px;"><thead><tr>' + ['when', 'estateBad', 'taxBad', 'estateMiddle', 'taxMiddle', 'estateGood', 'taxGood'].map((k) => th(E.taxCols[k])).join('') + '</tr></thead><tbody>'
      + e.rows.map((x) => '<tr>' + td(fill(E.when, x)) + td(x.bad.estate) + td(x.bad.tax) + td(x.middle.estate) + td(x.middle.tax) + td(x.good.estate) + td(x.good.tax) + '</tr>').join('') + '</tbody></table></div>'
      + e.notes.map((k) => note(E[k], ' data-line="estate.' + k + '"')).join('');
  }
  return h + p(E.leftOutTitle) + '<ul style="font-size:13px;margin:4px 0 0 18px;padding:0;" id="hhEstLeftOut">' + e.leftOut.map((k) => '<li>' + esc(E.leftOut[k]) + '</li>').join('') + '</ul>'
    + note(E.rules) + '<p class="hint" style="font-size:12px;margin:4px 0 0;overflow-wrap:anywhere;" id="hhEstSources">' + esc(fill(E.sources, { date: e.ruleDate }) + ' ' + e.sources.join(' ')) + '</p>';
}

/** "lasts in 9 futures out of 10" for one result of the one test (OneAnswer), or why it could not run. */
const lastsWords = (x) => (x && x.a ? 'lasts ' + futuresOutOfTen(x.a.share).words : 'could not be tested (' + esc((x && x.reason) || 'not affordable as configured') + ')');

/**
 * (7.21.0) The survivor's result, counted future by future, in the simple view's words from the one view (household.js
 * survivorResultView; HouseholdScreen's SurvivorResult draws the same): the headline beside the household's chance with both
 * alive, the futures that fall short and when, what passes on, what the one who is left has and lives on a year, and a death
 * every five years for each of you.
 */
export function survivorResultHtml(r) {
  const Q = HOUSEHOLD.survivor, Y = Q.years, Dd = Q.deaths;
  if (!r) return '';
  if (!r.affordable) return '<div class="alert alert-warning" id="hhSurvivorVerdict">' + esc(fill(Q.unaffordable, { deceased: r.deceased, reason: r.reason ? fill(HOUSEHOLD.verdict.reasonWas, { reason: r.reason }) : '' })) + '</div>';
  if (r.before) return '<div class="alert alert-warning" id="hhSurvivorVerdict">' + esc(fill(Q.before, r)) + '</div>';
  if (r.cannot) return '<div class="alert alert-warning" id="hhSurvivorVerdict">' + esc(fill(Q.cannot, r)) + '</div>';
  const p = (t, id) => '<p style="font-size:13px;margin:6px 0 0;"' + (id ? ' data-line="' + id + '"' : '') + '>' + esc(t) + '</p>';
  const li = (t, id) => '<li data-line="' + id + '">' + esc(t) + '</li>';
  const share = Number.isFinite(r.share) ? r.share : 0;   // the survivor's count, on the household's one bar
  let html = '<div class="alert ' + onCourseAlertClass(share) + '" id="hhSurvivorVerdict">' + esc(fill(r.weighted ? Q.headlineWeighted : Q.headline, r)) + '</div>'
    + p(r.short ? fill(Q.short, { ...r.short, n: r.n, survivor: r.survivor }) : fill(Q.shortNone, { n: r.n, survivor: r.survivor, toAge: r.toAge }), 'survivor.short')
    + p(fill(r.inherit.one ? Q.inheritOne : Q.inherit, { ...r.inherit, deceased: r.deceased, survivor: r.survivor }), 'survivor.inherit')
    + p(fill(Q.hasTitle, { survivor: r.survivor }))
    + '<ul style="font-size:13px;margin:4px 0 0 18px;padding:0;" id="hhSurvivorHas">'
    + li(fill(Q.rows.savings, { survivor: r.survivor }), 'survivor.savings')
    + (r.has && r.has.pension ? li(fill(Q.rows.pension, { deceased: r.deceased, ...r.has.pension }), 'survivor.pension') : '')
    + (r.has && r.has.statePension ? li(fill(r.has.statePension.paid ? Q.rows.statePensionPaid : Q.rows.statePension, { survivor: r.survivor, ...r.has.statePension }), 'survivor.statePension') : '')
    + (r.has && r.has.passed ? li(fill(Q.rows.passed, { deceased: r.deceased, amount: r.has.passed }), 'survivor.passed') : '')
    + '</ul>'
    + (r.spending ? p(fill(r.spending.need ? Q.rows.spendNeed : Q.rows.spend, { survivor: r.survivor, ...r.spending }), 'survivor.spend') : '');
  if (r.years.length) {
    const cols = ['year', 'age', 'statePension', 'finalSalary', 'other', 'fromPots', 'total'];
    html += '<div style="overflow-x:auto;"><table class="data-table" id="hhSurvivorYears" style="font-size:12px;margin-top:8px;"><caption style="text-align:left;font-weight:600;">' + esc(fill(Y.title, { survivor: r.survivor })) + '</caption><thead><tr>'
      + cols.map((k) => '<th scope="col">' + esc(fill(Y.cols[k], { survivor: r.survivor })) + '</th>').join('') + '</tr></thead><tbody>'
      + r.years.map((x) => '<tr' + (x.tightest ? ' data-tightest="yes"' : '') + '><td>' + esc(x.tightest ? fill(Y.tightest, { year: x.year }) : x.year) + '</td><td>' + esc(x.age) + '</td><td>' + esc(x.statePension) + '</td><td>' + esc(x.finalSalary) + '</td><td>' + esc(x.other) + '</td><td>' + esc(x.fromPots) + '</td><td>' + esc(x.total) + '</td></tr>').join('')
      + '</tbody></table></div><p class="hint" style="font-size:12px;margin:4px 0 0;">' + esc(r.stands ? Y.lead : Y.leadFirst) + '</p>';
  }
  if (r.table.length) {
    const cell = (c) => esc(c.kind === 'cell' ? fill(Dd.cell, c) : c.kind === 'before' ? fill(Dd.before, c) : fill(Dd.cannot, c));
    html += '<div style="font-size:14px;font-weight:600;margin:10px 0 2px;">' + esc(Dd.title) + '</div><p style="font-size:13px;margin:0 0 4px;">' + esc(fill(Dd.lead, { n: r.n })) + '</p>'
      + '<div style="overflow-x:auto;"><table class="data-table" id="hhSurvivorDeaths" style="font-size:12px;"><thead><tr><th scope="col">' + esc(Dd.cols.when) + '</th><th scope="col">' + esc(fill(Dd.cols.a, { a: r.deceasedA })) + '</th><th scope="col">' + esc(fill(Dd.cols.b, { b: r.deceasedB })) + '</th></tr></thead><tbody>'
      + r.table.map((t) => '<tr data-years="' + esc(t.years) + '"><td>' + esc(fill(Dd.inYears, t)) + '</td><td data-head="' + esc(t.a.head || '') + '">' + cell(t.a) + '</td><td data-head="' + esc(t.b.head || '') + '">' + cell(t.b) + '</td></tr>').join('')
      + '</tbody></table></div>';
  }
  return html + '<p style="font-size:11px;color:var(--text-muted);">' + esc(fill(Q.note, { deceased: r.deceased, survivor: r.survivor, n: r.n })) + '</p>';
}

/**
 * The care check's result (HouseholdService.runCareCheck): the household verdict first (when one plan falls short the other
 * pays, 6.25.0), with care and without, then both plans each lasting on its own.
 */
export function careResultHtml({ res, name, years, startIn, annualCost }) {
  if (!res || !res.affordable) return '<div class="alert alert-warning">The plans could not be tested as configured' + (res && res.reason ? ' — ' + esc(res.reason) : '') + '.</div>';
  const shareOf = (c) => (c ? (c.pooled ? c.pooled.success : c.jointSuccess) : 0);   // pooled first (6.25.0)
  const withIt = shareOf(res.care), without = shareOf(res.baseline);
  return '<div class="alert ' + onCourseAlertClass(withIt) + '" id="hhCareVerdict">With ' + esc(name) + ' needing care from ' + startIn + ' year' + (startIn === 1 ? '' : 's') + ' from now for ' + years + ' year' + (years === 1 ? '' : 's')
    + ' (' + gbp(annualCost) + ' a year after tax, ' + gbp(res.totalCareCost) + ' in all, today\'s money): <strong>the household\'s money lasts ' + esc(futuresOutOfTen(withIt).words) + '</strong> — '
    + esc(futuresOutOfTen(without).words) + ' without care.</div>'
    + '<p class="hint">' + (res.care.pooled ? 'When one plan falls short, the other pays that share. ' : '') + 'Both plans each lasting on its own: ' + inTen(res.care.jointSuccess) + ' with care, ' + inTen(res.baseline.jointSuccess) + ' without. '
    + 'A stress check, not advice. The cost is added in full on top of normal spending, as a one-off cost of ' + gbp(res.totalCareGross) + ' before tax in all; no means-testing modelled.</p>';
}

/** One budget for the household (decision 5): which plan's budget it is, and the offer to share it. */
export function budgetShareHtml({ ownName, pName, sharedFrom, sharedTo }) {
  let line, button = '';
  if (sharedFrom) {
    line = 'The household\'s budget is <strong>' + esc(pName) + '</strong>\'s: this plan reads the same budget lines, with its own share of who pays.';
    button = '<button type="button" class="risk-btn" style="padding:5px 12px;font-size:13px;" data-on-click="stopSharingHouseholdBudget()">Keep a separate budget on this plan</button>';
  } else if (sharedTo) {
    line = 'This plan\'s budget is the household\'s: <strong>' + esc(pName) + '</strong>\'s plan reads the same budget lines, with its own share of who pays.';
    button = '<button type="button" class="risk-btn" style="padding:5px 12px;font-size:13px;" data-on-click="stopSharingHouseholdBudget(true)">Give ' + esc(pName) + ' a separate budget</button>';
  } else {
    line = 'Each plan has its own budget at the moment. A couple is one household: share this plan\'s budget and <strong>' + esc(pName) + '</strong>\'s plan reads the same lines, with "who pays" still its own.';
    button = '<button type="button" class="risk-btn" style="padding:5px 12px;font-size:13px;" data-on-click="shareHouseholdBudget()">Share this plan\'s budget with ' + esc(pName) + '</button>';
  }
  return '<div class="settings-section" id="hhBudgetShare"><div class="section-title">One budget for the household</div><p style="font-size:13px;margin:0 0 8px;">' + line + '</p>' + button + '</div>';
}

/**
 * The split section (household-draw-split.md §4; 7.20.0): the simple view's reading (household.js splitView) in the same words —
 * the baseline, the headline (the sum of the year table's last column, over the years it saves), why it saves, the cost, the
 * summary table, every year's draws and tax, the choices. `fig` is null until the runs are in: the table says "…" for its figures.
 * @param {{ split: object, fig: object|null, mode: 'write'|'copies', locked?: string[], running?: boolean }} o
 */
export function splitSectionHtml({ split, fig = null, mode = 'write', locked = [], running = false }) {
  const S = HOUSEHOLD.split;
  const nm = split.names;
  const s = splitView(split, fig, nm, { dismissed: false, lockedNames: locked }, mode);
  let html = '';
  if (s.baseline) html += '<p style="font-size:14px;margin:0 0 8px;" id="hhSplitBaseline">' + esc(fill(s.baseline.typed ? S.baselineTyped : S.baseline, s.baseline)) + '</p>';
  html += '<div class="alert alert-info" id="hhSplitHeadline" style="font-size:15px;line-height:1.5;margin-bottom:8px;"><strong>' + esc(s.headline ? fill(S[s.headline.key], s.headline) : '') + '</strong>'
    + (s.why ? '<br><span style="font-size:13px;" id="hhSplitWhy">' + esc(householdWhyWords(s.why, S)) + '</span>' : '') + '</div>';
  html += '<p style="font-size:14px;margin:0 0 10px;" id="hhSplitCost">' + esc(s.cost ? fill(s.cost.isCost ? S.cost : S.costNone, { small: s.smallerName, together: s.cost.together, own: s.cost.own, untilAge: s.untilAge }) : fill(S.costShort, { small: s.smallerName })) + '</p>';
  const dots = (w, k) => (w ? esc(w[k]) : '…');
  html += '<div style="overflow-x:auto;"><table id="hhSplitTable"><thead><tr><th></th><th>' + esc(s.typed ? fill(S.columns.ownAt, { need: s.need }) : S.columns.own) + '</th><th>' + esc(S.columns.together) + '</th></tr></thead><tbody>'
    + '<tr><td>' + esc(fill(S.rows.taxYear, { year: s.tax.firstYear ? s.tax.firstYear.year : '' })) + '</td><td>' + (s.tax.firstYear ? esc(s.tax.firstYear.own) : '—') + '</td><td>' + (s.tax.firstYear ? esc(s.tax.firstYear.together) : '—') + '</td></tr>'
    + '<tr><td>' + esc(S.rows.taxUntil) + '</td><td>' + (s.yearsTotal ? esc(s.yearsTotal.taxOwn) : '—') + '</td><td>' + (s.yearsTotal ? esc(s.yearsTotal.taxTogether) : '—') + '</td></tr>'
    + '<tr><td>' + esc(fill(S.rows.potA, { name: nm.a, ages: s.ages })) + '</td><td>' + dots(s.own, 'a') + '</td><td>' + dots(s.together, 'a') + '</td></tr>'
    + '<tr><td>' + esc(fill(S.rows.potB, { name: nm.b, ages: s.ages })) + '</td><td>' + dots(s.own, 'b') + '</td><td>' + dots(s.together, 'b') + '</td></tr>'
    + '<tr><td>' + esc(S.rows.lasts) + '</td><td>' + dots(s.own, 'lasts') + '</td><td>' + dots(s.together, 'lasts') + '</td></tr>'
    + '<tr><td>' + esc(fill(S.rows.left, { name: nm.a })) + '</td><td>' + dots(s.own, 'left') + '</td><td>' + dots(s.together, 'left') + '</td></tr>'
    + '</tbody></table></div>';
  html += splitYearsHtml(s, nm);
  if (s.madeOf) html += '<p style="font-size:14px;margin:10px 0 6px;" id="hhSplitMadeOf">' + esc(fill(s.madeOf.none ? S.madeOfNone : S.madeOf, { small: s.smallerName, pays: s.madeOf.pays, own: s.madeOf.own, moved: s.madeOf.moved }) + (s.madeOf.stops ? ' ' + fill(S.madeOfStops, { big: s.biggerName, stops: s.madeOf.stops }) : '')) + '</p>';
  html += '<p style="font-size:14px;margin:10px 0 6px;">' + esc(s.betterOff ? fill(S.closing, { small: s.smallerName, amount: s.betterOff.amount, better: s.betterOff.better ? S.better.yes : S.better.no }) : fill(S.closingShort, { small: s.smallerName })) + ' <strong>' + esc(S.choice) + '</strong></p>';
  // (7.21.0) drawing the smaller pension faster, when it would save more: the simple view's line and button, the same words
  if (s.fast) html += fastLineHtml(s);
  if (s.note2028) html += '<div class="alert alert-warning" style="font-size:13px;">' + esc(s.note2028) + '</div>';
  if (s.ladderNote) html += '<p class="hint" style="margin:6px 0;">' + esc(s.ladderNote) + '</p>';
  html += '<p class="hint" style="margin:6px 0;">' + esc(S.figures) + (running ? ' ' + esc(HOUSEHOLD.verdict.working) : '') + '</p>';
  html += limitControlsHtml(split);
  html += '<div class="row-flex" style="margin-top:12px;gap:10px;">'
    + '<button type="button" data-on-click="useHouseholdSplit()" id="hhUseSplit">' + esc(mode === 'copies' ? S.useCopies : S.use) + '</button>'
    + '<button type="button" class="risk-btn" data-on-click="keepHouseholdAsIs()" id="hhKeepAsIs">' + esc(S.keep) + '</button></div>';
  if (mode === 'copies') html += '<p class="hint" style="margin:6px 0 0;">' + esc(fill(S.lockedNote, { names: locked.join(' and '), is: locked.length > 1 ? S.areTwo : S.isOne })) + '</p>';
  return '<div class="settings-section" id="hhSplitSection"><div class="section-title">' + esc(HOUSEHOLD.sections.split) + '</div>\n' + html + '</div>';
}

/**
 * (7.21.0) "Draw …'s pension faster" (household.js splitView `fast`): the simple view's sentence and its button. Until 7.21.0 the
 * full view said it only when the comparison did not apply.
 */
export function fastLineHtml(s) {
  const S = HOUSEHOLD.split;
  if (!s || !s.fast) return '';
  const words = fill(s.fast.goneAt ? S.fast : S.fastNoAge, { small: s.smallerName, more: s.fast.more, until: fill(S.fastUntil[s.fast.until.kind], { amount: s.fast.until.amount }), untilAge: s.untilAge, age: s.fast.goneAt });
  return '<div class="alert alert-info" id="hhSplitFast" style="font-size:13px;"><p style="margin:0 0 6px;">' + esc(words) + '</p>'
    + '<button type="button" class="risk-btn" id="hhDrawFaster" data-on-click="drawHouseholdFaster()">' + esc(S.fastButton) + '</button></div>';
}

/** (7.20.0) Who draws what, year by year: the simple view's table (household.js splitView `years`), the same cells. */
export function splitYearsHtml(s, nm) {
  const Y = HOUSEHOLD.split.years;
  if (!s.years || !s.years.length) return '';
  const P = (x) => esc(x.same ? x.own : fill(Y.pair, x));
  const own = s.typed ? Y.ownShortAt : Y.ownShort;
  const th = (t) => '<th style="text-transform:none;">' + esc(t) + '</th>';
  let html = '<div class="section-title" style="margin-top:12px;">' + esc(Y.title) + '</div><p class="hint">' + esc(fill(Y.lead, { own: s.typed ? Y.leadOwnAt : Y.leadOwn })) + '</p>';
  html += '<div style="overflow-x:auto;"><table id="hhSplitYears"><thead><tr>' + th(Y.columns.year) + th(Y.columns.ages) + th(fill(Y.columns.drawA, { name: nm.a })) + th(fill(Y.columns.drawB, { name: nm.b }))
    + th(fill(Y.columns.taxA, { name: nm.a })) + th(fill(Y.columns.taxB, { name: nm.b })) + th(fill(Y.columns.taxOwn, { own })) + th(Y.columns.taxTogether) + th(Y.columns.saving) + '</tr></thead><tbody>';
  for (const r of s.years) {
    html += '<tr data-year="' + esc(r.year) + '"' + (r.folded ? ' data-count="' + r.count + '"' : '') + '><td>' + esc(splitYearCell(r, Y)) + '</td><td>' + esc(r.ages) + '</td><td>' + (r.activeA ? P(r.drawA) : esc(Y.notDrawing)) + '</td><td>' + (r.activeB ? P(r.drawB) : esc(Y.notDrawing)) + '</td>'
      + '<td>' + P(r.taxA) + '</td><td>' + P(r.taxB) + '</td><td>' + esc(r.taxOwn) + '</td><td>' + esc(r.taxTogether) + '</td><td>' + esc(r.saving) + '</td></tr>';
  }
  const t = s.yearsTotal;
  if (t) html += '<tr data-year="total"><td><strong>' + esc(Y.total) + '</strong></td><td></td><td>' + P(t.drawA) + '</td><td>' + P(t.drawB) + '</td><td>' + P(t.taxA) + '</td><td>' + P(t.taxB) + '</td><td>' + esc(t.taxOwn) + '</td><td>' + esc(t.taxTogether) + '</td><td><strong>' + esc(t.saving) + '</strong></td></tr>';
  return html + '</tbody></table></div>';
}

/**
 * (7.20.0) What the two of you need (household.js needView): where it starts from, what is kept, the box and the two buttons —
 * the simple view's section in its words. The handlers (typeHouseholdNeed, keepHouseholdNeed, clearHouseholdNeed) are
 * householdTabUi.js's.
 */
export function needSectionHtml(n, { boxValue = '' } = {}) {
  const N = HOUSEHOLD.need, Fd = HOUSEHOLD.fields['need.amount'];
  if (!n) return '';
  return '<div class="settings-section" id="hhNeedSection"><div class="section-title">' + esc(HOUSEHOLD.sections.need) + '</div>'
    + '<p class="hint">' + esc(N.lead) + '</p>'
    + '<div id="hhNeedLines">' + needLinesHtml(n) + '</div>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;max-width:320px;">' + esc(Fd.label)
    + '<input type="text" inputmode="decimal" id="hhNeedAmount" value="' + esc(boxValue) + '" data-on-input="typeHouseholdNeed()" style="max-width:160px;"></label>'
    + '<p class="hint" style="margin:2px 0 0;">' + esc(Fd.help) + '</p>'
    + '<div id="hhNeedButtons">' + needButtonsHtml(n) + '</div>'
    + '<p class="hint" style="margin:6px 0 0;">' + esc(N.years + ' ' + N.changesNone) + '</p></div>';
}
/** The lines above the box: where the need starts from, what is kept, what is typed and not kept, a problem with the box. */
export function needLinesHtml(n) {
  const N = HOUSEHOLD.need;
  const start = n.from === 'budget' || (n.budget && n.typed == null) ? fill(N.budget, { budget: n.budget }) : n.written ? fill(N.written, { written: n.written, year: n.year }) : N.writtenNone;
  return '<p style="font-size:13px;margin:0 0 4px;" id="hhNeedStart">' + esc(start) + '</p>'
    + (n.kept ? '<p style="font-size:13px;margin:0 0 4px;" id="hhNeedKept">' + esc(fill(N.kept, { need: n.kept })) + '</p>' : '')
    + (n.dirty && n.typed ? '<p class="hint" style="margin:0 0 4px;" id="hhNeedTyped">' + esc(fill(N.typed, { need: n.typed })) + '</p>' : '')
    + (n.error ? '<p class="hint" style="margin:0 0 4px;color:var(--danger,#b91c1c);" id="hhNeedError">' + esc(HOUSEHOLD.errors['need.amount'][n.error] || '') + '</p>' : '');
}
/** "Keep … as what you need" and "Clear the figure kept", when they apply. */
export function needButtonsHtml(n) {
  const N = HOUSEHOLD.need;
  return (n.canKeep || n.canClear ? '<div class="row-flex" style="gap:10px;margin-top:6px;">'
    + (n.canKeep ? '<button type="button" id="hhNeedKeep" data-on-click="keepHouseholdNeed()">' + esc(fill(N.keep, { need: n.typed })) + '</button>' : '')
    + (n.canClear ? '<button type="button" class="risk-btn" id="hhNeedClear" data-on-click="clearHouseholdNeed()">' + esc(N.clear) + '</button>' : '')
    + '</div>' : '');
}

/** The limit controls (household-draw-split.md 9.2): the default keeps the smaller pot until its State Pension age and shows as such; "None" is the fast split. */
function limitControlsHtml(split) {
  const nm = split.names, small = split.smaller;
  const lim = split.limit || {};
  const smallP = split.profiles[small];
  return '<div class="row-flex" style="font-size:13px;align-items:flex-end;margin-top:8px;">'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">' + esc(fill(HOUSEHOLD.split.limit.title, { small: nm[small] })) + '<select id="hhLimitKind" style="min-width:220px;">'
    + '<option value="none"' + (lim.kind === 'none' ? ' selected' : '') + '>' + esc(LIMIT_WORDS.fast) + '</option>'
    + '<option value="untilAge"' + (lim.kind === 'untilAge' ? ' selected' : '') + '>' + esc(LIMIT_WORDS.untilAge) + '</option>'
    + '<option value="keepAtLeast"' + (lim.kind === 'keepAtLeast' ? ' selected' : '') + '>' + esc(LIMIT_WORDS.keepAtLeast) + '</option></select></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Until age<input type="number" id="hhLimitAge" value="' + (lim.age || smallP.spAge || 67) + '" min="55" max="100" style="width:80px;"></label>'
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">Keep at least (£)<input type="number" id="hhLimitAmount" value="' + (lim.amount || 0) + '" step="10000" min="0" style="width:120px;"></label>'
    + '<button type="button" class="risk-btn" style="padding:8px 14px;" data-on-click="rerunHouseholdSplit()">' + esc(HOUSEHOLD.verdict.rerun) + '</button></div>';
}

/**
 * When the comparison does not apply (7.12.0): "nothing to move" said once, in the simple view's words (HouseholdDraw.noSplitWords).
 * When drawing the smaller pension faster would save enough to show (household-draw-split.md 9.2): what it would do, from the
 * count alone, and the limit controls so that "None" can be chosen. Otherwise the sentence alone: no limit changes the answer.
 */
export function splitNoneHtml({ split }) {
  const w = noSplitWords(split);
  const nm = split.names, small = split.smaller;
  const line = esc(fill(HOUSEHOLD.split[w.id], { ...w.slots, small: nm[small] }));
  // (7.20.0) the simple view's sentence, figure for figure; (7.21.0) with its button, as there
  const fast = w.fast ? fastLineHtml(splitView(split, null, nm, { dismissed: false, lockedNames: [] }, 'write')) : '';
  return '<div class="settings-section" id="hhSplitSection"><div class="section-title">Who draws what: drawing together, tax first</div>\n<p style="font-size:14px;margin:0 0 6px;" id="hhSplitNone">' + line + '</p>' + fast + (w.fast ? limitControlsHtml(split) : '') + '</div>';
}

/** When the person chose to keep things as they are: one line, with the way back. */
export function splitDismissedHtml() {
  return '<p class="hint" id="hhSplitDismissed" style="margin:0 0 10px;">You chose to keep things as they are: each of you draws for your own plan. <button type="button" data-on-click="showHouseholdSplitAgain()" style="background:none;border:none;padding:0;font:inherit;color:var(--primary,#6366f1);text-decoration:underline;cursor:pointer;">Show the drawing-together comparison again</button>.</p>';
}

/** The Budget tab's one line when the budget is the household's (decision 5): '' when it is this plan's alone. */
export function budgetSharedLineHtml({ sharedFromName, sharedToNames }) {
  if (sharedFromName) return 'This is your household\'s budget, shared with <strong>' + esc(sharedFromName) + '</strong>: the lines are the same on both plans; your share of who pays is this plan\'s own.';
  if (sharedToNames && sharedToNames.length) return 'This is your household\'s budget, shared with <strong>' + sharedToNames.map(esc).join('</strong> and <strong>') + '</strong>: the lines are the same on both plans; who pays is each plan\'s own.';
  return '';
}

/** The confirm's words for "Use this split" (HouseholdSplitApply.splitChanges). */
export function splitConfirmHtml(changes, mode) {
  const lines = changes.map((c) => '<li><strong>' + esc(c.name) + '</strong>: ' + (c.changed ? esc(c.from) + ' → ' + esc(c.to) : 'unchanged (' + esc(c.from) + ')') + '</li>').join('');
  const head = mode === 'copies'
    ? 'Make a copy of each plan with the split as its income shape? Your plans stay exactly as they are; the copies are unlocked drafts, linked to each other.'
    : 'Write the split into both plans as their income shape? You can undo this straight afterwards.';
  return head + '<ul style="margin:8px 0 0 18px;padding:0;font-size:13px;line-height:1.6;">' + lines + '</ul>';
}

/** A plan the household check cannot test yet (7.12.0): by name, with what is missing (the simple view's own words). */
export function householdNotSetWords(name, missing) {
  const P = HOUSEHOLD.partner;
  const t = missing === 'income' ? P.notSetIncome : missing === 'pot' ? P.notSetPot : P.notSet;
  return t.replace('{name}', name || 'Your partner’s plan');
}
