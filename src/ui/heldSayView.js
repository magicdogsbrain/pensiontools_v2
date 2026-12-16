/**
 * The card "What you hold today" on Stress tester → Settings, for a locked plan that has stopped and is not closed (7.32.0). Pure:
 * HTML strings. The installer is src/ui/heldSayUi.js; the write is ScenarioRepository.saveActiveHeldStated.
 *
 *   heldSayCardHtml({ plan, held, settings, open, draft, problem, saving, saved, ladderWay })
 *     held      HeldToday.heldTodayOf(plan, { settings }): what every page reads as held today
 *     open      the boxes shown (the person pressed "Say what you hold")
 *   heldReadingLine(held)   the one line saying what is held today and where from
 *   heldSayDraftOf(held, settings)   the boxes as they open: what is read today, by kind
 *   HELD_SAY_WORDS          every sentence the card can say
 *
 * It states facts and says where they came from; it never tells a person what to hold.
 */
import { potsFromWords, TYPED_WORDS } from '../reading/potsFrom.js';
import { dayText } from '../reading/format.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const gbp = (v) => '£' + Math.round(num(v)).toLocaleString('en-GB');
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export const HELD_SAY_WORDS = Object.freeze({
  title: 'What you hold today',
  intro: 'Your plan stays as you locked it. If what your pension holds has changed since you last recorded a month, or you have not recorded one, you can say what it holds today. This is a fact about today: it changes nothing in your plan, and the Review tests your plan on it.',
  button: 'Say what you hold',
  save: 'Keep this as what I hold today', cancel: 'Cancel', saving: 'Saving…',
  boxes: { cash: 'Cash in your pension (£)', bonds: 'Gilts and bonds in your pension (£)', shares: 'Shares in your pension (£)', other: 'Anything else in your pension (£)', isa: 'Your ISAs and savings (£)', taxable: 'Your taxable account (£)' },
  boxesHint: 'As your platform shows them today. Leave a box empty for £0.',
  none: 'Nothing with a date is held on this plan yet, so the plan reads the figures typed into it.',
  newer: 'You said what you hold on {day}. Your {record} is newer, so that is what every page reads.',
  savedOn: 'Kept: what you hold on {day}.',
  ladder: 'What each year of your ladder will pay is typed on Moving, year by year.',
  ladderLink: 'Go to Moving',
  problems: { notNumber: 'Type a figure of £0 or more.', nothing: 'Type what at least one part of your pension holds.' },
  stale: 'This plan has changed since this page read it, so nothing was saved. It is shown again as it is now.',
  closed: 'This plan is closed and is kept as it was.',
  failed: 'That could not be saved. Nothing has changed.'
});
const W = HELD_SAY_WORDS;

const KINDS = Object.freeze([['cash', 'cash'], ['bonds', 'gilts and bonds'], ['shares', 'shares'], ['other', 'other']]);

/** The one line: "Your pension holds £264,000: cash £18,000, gilts and bonds £210,000, shares £36,000, other £0. ISAs and savings £9,000. From your record for November 2026." */
export function heldReadingLine(held) {
  const H = held || {};
  if (!H.dated || !H.pension) return W.none;
  const c = isObj(H.pension.byClass) ? H.pension.byClass : null;
  let s = 'Your pension holds ' + gbp(H.pension.value) + (c ? ': ' + KINDS.map(([k, w]) => w + ' ' + gbp(c[k])).join(', ') : '') + '.';
  if (H.isa) s += ' ISAs and savings ' + gbp(H.isa.value) + '.';
  if (H.gia && num(H.gia.value) >= 0.5) s += ' Taxable account ' + gbp(H.gia.value) + '.';
  const w = potsFromWords({ from: H.pension.from, asOf: H.pension.asOf }).said;
  return s + ' ' + (w === TYPED_WORDS ? w : w.charAt(0).toUpperCase() + w.slice(1)) + '.';
}

/** A record of a later month read in place of a statement said on the plan: the sentence that says so, or ''. */
export function heldNewerLine(plan, held) {
  const st = plan && isObj(plan.heldNow) && plan.heldNow.from === 'typed' && typeof plan.heldNow.lastRecord !== 'undefined' ? plan.heldNow : null;
  const H = held || {};
  if (!st || !H.pension || H.pension.from !== 'record') return '';
  const day = dayText(String(st.asOf || '').slice(0, 10));
  return day ? W.newer.replace('{day}', day).replace('{record}', potsFromWords({ from: 'record', asOf: H.pension.asOf }).said.replace(/^from your /, '')) : '';
}

/** The boxes as they open: what every page reads as held today, by kind; the ISA and the taxable account as read. */
export function heldSayDraftOf(held, settings) {
  const H = held || {};
  const s = settings || {};
  const c = H.dated && H.pension && isObj(H.pension.byClass) ? H.pension.byClass : null;
  const v = (x) => String(Math.round(num(x)));
  const pension = c ? { cash: v(c.cash), bonds: v(c.bonds), shares: v(c.shares), other: v(c.other) }
    : { cash: v(s.cashTarget), bonds: v(s.bondMin), shares: v(s.equityMin), other: v(s.diversifierStart) };
  return { ...pension, isa: v(H.isa ? H.isa.value : s.isaBalance), taxable: v(H.gia ? H.gia.value : s.taxableStart) };
}

function boxHtml(k, d, problem) {
  const bad = problem && problem[k];
  return '<div class="form-group" style="max-width:260px;"><label for="hsBox_' + k + '">' + esc(W.boxes[k]) + '</label>'
    + '<input id="hsBox_' + k + '" data-held-box="' + k + '" type="number" min="0" step="100" inputmode="decimal" value="' + esc(d[k] ?? '') + '"' + (bad ? ' aria-invalid="true"' : '') + '>'
    + (bad ? '<p class="hint" role="alert" style="color:var(--danger,#ef4444);margin:4px 0 0;">' + esc(W.problems[bad] || W.failed) + '</p>' : '') + '</div>';
}

export function heldSayCardHtml(view) {
  const v = view || {};
  let h = '<div class="section-title">' + esc(W.title) + '</div><p class="hint" style="margin:0 0 8px;">' + esc(W.intro) + '</p>';
  if (v.saved && v.saved.day) h += '<p data-held-saved="1" role="status" style="margin:0 0 8px;">' + esc(W.savedOn.replace('{day}', dayText(v.saved.day))) + '</p>';
  h += '<p data-held-line="1" style="margin:0 0 6px;">' + esc(heldReadingLine(v.held)) + '</p>';
  const newer = heldNewerLine(v.plan, v.held);
  if (newer) h += '<p class="hint" data-held-newer="1" style="margin:0 0 6px;">' + esc(newer) + '</p>';
  if (!v.open) h += '<button type="button" class="secondary" data-on-click="heldSayOpen()" data-testid="heldSay.open">' + esc(W.button) + '</button>';
  else {
    const d = v.draft || {};
    const pr = v.problem && isObj(v.problem) ? v.problem : null;
    h += '<div class="held-say-form" data-held-form="1" style="padding:8px 0 4px;"><p class="hint" style="margin:0 0 6px;">' + esc(W.boxesHint) + '</p>'
      + '<div class="form-grid">' + ['cash', 'bonds', 'shares', 'other', 'isa', 'taxable'].map((k) => boxHtml(k, d, pr)).join('') + '</div>'
      + (pr && pr.pension ? '<p class="hint" role="alert" data-held-problem="1" style="color:var(--danger,#ef4444);margin:6px 0 0;">' + esc(W.problems[pr.pension]) + '</p>' : '')
      + (typeof v.problem === 'string' ? '<p class="hint" role="alert" data-held-problem="1" style="color:var(--danger,#ef4444);margin:6px 0 0;">' + esc(v.problem) + '</p>' : '')
      + '<div class="row-flex" style="margin-top:10px;gap:8px;"><button type="button" data-on-click="heldSaySave()" data-testid="heldSay.save"' + (v.saving ? ' disabled' : '') + '>' + esc(v.saving ? W.saving : W.save) + '</button>'
      + '<button type="button" class="secondary" data-on-click="heldSayCancel()"' + (v.saving ? ' disabled' : '') + '>' + esc(W.cancel) + '</button></div></div>';
  }
  if (v.ladderWay) h += '<p class="hint" data-held-ladder="1" style="margin:8px 0 0;">' + esc(W.ladder) + ' <a href="#" data-on-click="heldSayMoving(); return false;">' + esc(W.ladderLink) + '</a></p>';
  return h;
}
