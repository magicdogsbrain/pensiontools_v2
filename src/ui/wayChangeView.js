/**
 * The words and markup of a change to a locked plan's way of drawing or mix (7.19.0; the write is services/WayChange.js, the
 * step's behaviour src/ui/wayChangeUi.js). Pure: no storage, no DOM, no clock.
 *
 *   mixText(words)                       a mix in words: "Balanced: 50% shares, 40% bonds, 10% cash, with the bond tent"
 *   wayChangeStepHtml(st, { names })     the step on the page: what changes, what does not, the test as it is and with the change,
 *                                        "Change it" / "Leave it"; after the change: saved, from when, "Change it back"
 *   wayChangesListHtml(plan, { names, lockedOn })   the changes, newest first, with their dates (the plan document page)
 *   changeLineOf(c, names)               one change in words (the lists here and on History)
 *   WAY_CHANGE_WORDS                     the fixed words, in one place for the tests
 */
import { changesOf, latestChangeOf } from '../services/WayChange.js';
import { dayWords } from '../services/Review.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const pc = (v) => Math.round(+v || 0) + '%';
const LEVEL_WORDS = { cautious: 'Cautious', balanced: 'Balanced', adventurous: 'Adventurous' };

export const WAY_CHANGE_WORDS = Object.freeze({
  titleWay: 'Change the way of drawing',
  titleMix: 'Change your mix',
  titleBack: 'Change it back',
  stays: [
    'Your recorded months: every figure stays as you recorded it, and none is marked as recorded under other settings.',
    'The income the plan pays, its income steps and its dates.',
    'The day the plan was locked and the pots it was locked with.'
  ],
  doc: 'The plan document is written again with the change; the one before it is kept under its previous versions.',
  months: 'Months you record from now on are worked out with the change.',
  ok: 'Change it',
  leave: 'Leave it',
  back: 'Change it back',
  close: 'Close',
  working: 'Running the test…',
  saving: 'Saving the change and writing the plan document…',
  pickLevel: 'Risk level',
  pickSleeve: 'Diversifiers sleeve',
  pickTent: 'Bond tent',
  nothing: 'That is the plan as it is: choose something different to change.',
  closed: 'A closed plan is kept as it was: its way of drawing and its mix do not change.',
  unaffordable: 'This way of drawing cannot be paid for from the pots, so nothing was changed.',
  unaffordableNow: 'From today\'s figures this way of drawing cannot be paid for from the pots, so the plan cannot change to it as it stands.',
  noRun: 'The plan could not be worked out with the change, so nothing was changed.',
  stale: 'This plan was changed in another window or on another device after this page read it, so nothing was changed. The page now shows the plan as stored: you can look again and change it from there.',
  failed: 'The change could not be saved, so nothing was changed.'
});

/** A mix in words (WayChange.mixWordsOf's reading). */
export function mixText(w) {
  if (!w) return '';
  const parts = [pc(w.shares.shares) + ' shares', pc(w.shares.bonds) + ' bonds'];
  if (w.shares.other > 0) parts.push(pc(w.shares.other) + ' diversifiers');
  parts.push(pc(w.shares.cash) + ' cash');
  return (w.custom ? 'your own split' : (LEVEL_WORDS[w.key] || 'your own split')) + ': ' + parts.join(', ') + (w.tent ? ', with the bond tent' : '');
}

const nameOf = (names, id) => (names && names[id]) || id || 'another way';

/** One change in words. */
export function changeLineOf(c, names) {
  const bits = [];
  if (c.way && !c.way.dialsOnly) bits.push('the way of drawing ' + (c.back ? 'went back' : 'changed') + ' from ' + nameOf(names, c.way.from) + ' to ' + nameOf(names, c.way.to));
  else if (c.way) bits.push('the settings of ' + nameOf(names, c.way.to) + ' ' + (c.back ? 'went back' : 'changed'));
  if (c.mix) bits.push('your mix ' + (c.back ? 'went back' : 'changed') + ' from ' + mixText(c.mix.from) + ' to ' + mixText(c.mix.to));
  const s = bits.join('; and ');
  return dayWords(c.day) + ': ' + s + '.';
}

/** The changes made under the lock as it stands, newest first (the plan document page): '' when there are none. */
export function wayChangesListHtml(plan, { names = {}, lockedOn = null, closed = false } = {}) {
  const list = changesOf(plan).filter((c) => c.current);
  if (!list.length) return '';
  const last = latestChangeOf(plan);
  return '<div class="card" data-way-changes="1" style="margin-bottom:12px;"><h3 style="margin-top:0;">Changes since the plan was locked' + (lockedOn ? ' (' + esc(dayWords(lockedOn)) + ')' : '') + '</h3>'
    + '<ul data-way-change-list="1">' + list.map((c) => '<li>' + esc(changeLineOf(c, names)) + '</li>').join('') + '</ul>'
    + '<p class="hint">Each change applies from its day on. The months recorded before it stay as they were recorded. This document is the plan as it stands after the latest change; each one before it is kept under previous versions.</p>'
    + (last && !closed ? '<button type="button" class="risk-btn" data-on-click="wayChangeBack()">' + esc(WAY_CHANGE_WORDS.back) + '…</button>' : '')
    + '</div>';
}

/** A test's figure in a cell: a percentage, or for a test with one future, paid in full or where it falls short. */
function cellOf(t) {
  if (!t || t.state === 'working') return esc(WAY_CHANGE_WORDS.working);
  if (t.state === 'failed') return esc((t.unaffordable ? 'Cannot be paid for from the pots: ' : '') + (t.why || 'The test could not run on these figures.'));
  if (t.one) return t.short ? esc('Falls short at age ' + t.shortAge) : 'Paid in full';
  return esc(pc(t.chance)) + '<br><span class="hint">' + esc('of ' + t.futures.toLocaleString('en-GB') + ' futures paid in full') + '</span>';
}

function choiceHtml(st) {
  const c = st.choice || {};
  const lv = ['cautious', 'balanced', 'adventurous'].map((k) => '<label style="margin-right:12px;white-space:nowrap;"><input type="radio" name="wcLevel" value="' + k + '"' + (c.level === k ? ' checked' : '') + ' data-on-change="wayChangeMixPick()"> ' + esc(LEVEL_WORDS[k]) + '</label>').join('');
  return '<fieldset data-wc-choice="1" style="border:1px solid var(--border,#334155);border-radius:8px;padding:8px 10px;margin:0 0 12px;"><legend>' + esc(WAY_CHANGE_WORDS.pickLevel) + '</legend>' + lv
    + '<div style="margin-top:6px;"><label style="margin-right:12px;"><input type="checkbox" id="wcSleeve"' + (c.sleeve ? ' checked' : '') + ' data-on-change="wayChangeMixPick()"> ' + esc(WAY_CHANGE_WORDS.pickSleeve) + '</label>'
    + '<label><input type="checkbox" id="wcTent"' + (c.tent ? ' checked' : '') + ' data-on-change="wayChangeMixPick()"> ' + esc(WAY_CHANGE_WORDS.pickTent) + '</label></div></fieldset>';
}

/**
 * The step. `st`: { kind: 'way' | 'mix' | 'back', phase: 'ask' | 'saving' | 'done' | 'refused', wayFrom, wayTo (ids), wayDials
 * (the way stays, its settings change), mixFrom, mixTo (mixWordsOf), choice (the mix being chosen), nothing (no change chosen
 * yet), test: { was, now } (each { state, chance, futures, one, short, shortAge, why }), from (where today's figures come
 * from, in words), lockedOn, at (the day of a change made), why (a refusal, in words), backTo (the change "Change it back"
 * undoes: its day) }.
 */
export function wayChangeStepHtml(st, { names = {} } = {}) {
  const W = WAY_CHANGE_WORDS;
  const title = st.kind === 'mix' ? W.titleMix : st.kind === 'back' ? W.titleBack : W.titleWay;
  let h = '<h3 style="margin:0 0 10px;padding-left:20px;">' + esc(title) + '</h3>';
  if (st.phase === 'refused') {
    return h + '<p data-wc-refused="1">' + esc(st.why) + '</p><div style="display:flex;justify-content:flex-end;"><button type="button" class="risk-btn" data-on-click="wayChangeLeave()">' + esc(W.close) + '</button></div>';
  }
  if (st.phase === 'done') {
    const what = [];
    if (st.wayTo && (st.wayTo !== st.wayFrom || st.wayDials)) what.push('the plan draws by ' + nameOf(names, st.wayTo));
    if (st.mixTo && st.mixChanged) what.push('your mix is ' + mixText(st.mixTo));
    return h + '<p data-wc-done="1"><strong>' + esc('Saved. From ' + dayWords(st.at) + ', ' + what.join(', and ') + '.') + '</strong></p>'
      + '<p>Your recorded months are as they were. The change is listed with its date in the plan document, and on the History page under Over the years.</p>'
      + '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;"><button type="button" class="risk-btn" data-on-click="wayChangeBack()">' + esc(W.back) + '</button><button type="button" class="risk-btn" data-on-click="wayChangeLeave()">' + esc(W.close) + '</button></div>';
  }
  if (st.kind === 'mix') h += choiceHtml(st);
  // what changes
  const changes = [];
  const day = dayWords(st.today);
  if (st.wayTo && st.wayTo !== st.wayFrom) changes.push('The way of drawing becomes ' + nameOf(names, st.wayTo) + '. It is ' + nameOf(names, st.wayFrom) + ' now.');
  else if (st.wayDials) changes.push('The settings of ' + nameOf(names, st.wayTo) + ' change to the ones on its page.');
  if (st.mixChanged) changes.push('Your mix becomes ' + mixText(st.mixTo) + '. It is ' + mixText(st.mixFrom) + ' now.');
  if (st.kind === 'back' && st.backTo) changes.unshift('This puts back the plan as it was before the change on ' + dayWords(st.backTo) + '.');
  if (st.nothing) h += '<p data-wc-nothing="1">' + esc(W.nothing) + '</p>';
  else {
    h += '<p style="margin:0 0 4px;"><strong>' + esc('What changes, from today (' + day + ')') + '</strong></p><ul data-wc-changes="1" style="margin:0 0 10px;padding-left:20px;">' + [...changes, W.months, W.doc].map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>';
  }
  h += '<p style="margin:0 0 4px;"><strong>What does not change</strong></p><ul data-wc-stays="1" style="margin:0 0 10px;padding-left:20px;">' + W.stays.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>';
  // the test, as it is and with the change, side by side
  if (!st.nothing && st.test) {
    const one = st.test.was && st.test.now && st.test.was.one && st.test.now.one;
    h += '<div class="rv-tablewrap"><table class="rv-table" data-wc-test="1"><thead><tr><th>' + esc(one ? 'Paid in full?' : 'Chance of being paid in full') + '</th><th>As it is</th><th>With the change</th></tr></thead><tbody><tr><td>' + esc('From today\'s figures' + (st.endAge ? ', to age ' + st.endAge : '')) + '</td><td data-wc-was="1">' + cellOf(st.test.was) + '</td><td data-wc-now="1">' + cellOf(st.test.now) + '</td></tr></tbody></table></div>'
      + '<p class="hint" style="margin:4px 0 12px;">' + esc('Both from ' + (st.from || 'today\'s figures') + ', with the plan\'s own income for the years left: the test This period runs on the Decision Tool.' + ((st.test.was && st.test.was.one) || (st.test.now && st.test.now.one) ? ' A way of drawing that pays fixed sums has one future, not a range: it is paid in full or it falls short.' : '')) + '</p>';
  }
  // a way that cannot be paid for from today's figures is not offered (the write refuses one the plan's own figures cannot pay for)
  const cannot = !st.nothing && st.test && st.test.now && st.test.now.unaffordable;
  if (cannot) h += '<p data-wc-cannot="1">' + esc(W.unaffordableNow) + '</p>';
  const busy = st.phase === 'saving';
  h += busy ? '<p data-wc-saving="1">' + esc(W.saving) + '</p>' : '';
  h += '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;"><button type="button" class="risk-btn" data-on-click="wayChangeLeave()"' + (busy ? ' disabled' : '') + '>' + esc(W.leave) + '</button>'
    + (st.nothing || cannot ? '' : '<button type="button" class="risk-btn" id="wcGo" data-on-click="wayChangeGo()"' + (busy ? ' disabled' : '') + '>' + esc(st.kind === 'back' ? W.back : W.ok) + '</button>') + '</div>';
  return h;
}
