/**
 * The plan document's words for what was held when it was locked (src/reading/heldAtLock.js `heldAtLock`). A document with the
 * block leads its Strategy section with the count on what was held — the count the Review, the Stress tester and From here gave
 * that day — then the count if what was held were what the plan holds; its list of gilts is the plan's ladder and what it costs
 * at the plan's yield, then what was held against it, in the words the Review and Moving say the same fact in. Nothing was bought
 * by locking, and the words never say so. Pure: HTML strings from the stored document; nothing run, nothing written.
 *
 *   heldAtLockOn(doc)              the block, or null (a document without it reads exactly as it did)
 *   heldLeadHtml(doc)              the two counts, labelled, the held one first
 *   heldLadderHtml(doc, { yields })  the plan's ladder, year by year, and what was held against it
 *   heldKindsHtml(doc)             what the pension held on the day, by kind (section 3)
 *   heldCountSentence(doc)         the held count in one sentence (the count part is the pages' own: countSentenceOf)
 *   planCountSentence(doc)         the count if what was held were what the plan holds
 *   heldShareSentence(doc)         how much of the plan's ladder was held, and what holding all of it would take
 *   heldCardWords(head)            the strategy card's opening words on such a document (index.html strategyResultCard)
 *   heldGuaranteeSaid(text)        the card's "Income guaranteed to age" on such a document
 *   heldUnaffordableWords(r)       the card's words when the plan's ladder cost more than the pension at the plan's yield
 */
import { countSentenceOf, howShortWords } from './fromHereView.js';
import { lastsHintOf, giltsValuedWords, heldCountedLines } from './reviewView.js';
import { potsFromWords } from '../reading/potsFrom.js';
import { dayText } from '../reading/format.js';
import { ladderScheduleHtml } from './ladderScheduleView.js';
import { CLASS_WORDS } from '../services/MovingByClass.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const gbp = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const yrs = (n) => n + (n === 1 ? ' year' : ' years');

export const heldAtLockOn = (doc) => (doc && isObj(doc.heldAtLock) && isObj(doc.heldAtLock.result) ? doc.heldAtLock : null);
const dayOf = (B, doc) => dayText(B.on || String((doc && doc.lockedAt) || '').slice(0, 10)) || '';
/** Where what was held was read, in the words every page says it: "from your record for November 2026". */
const fromOf = (B) => (B.reading && B.reading.from ? potsFromWords(B.reading).said : '');

/** The held count: "Tested on what you held on 14 December 2026, to age 92: of 1,000 futures, 983 pay in full for all 28 years; 17 fall short." */
export function heldCountSentence(doc) {
  const B = heldAtLockOn(doc);
  if (!B) return '';
  const d = B.result;
  const lead = 'Tested on what you held on ' + dayOf(B, doc);
  if (d.futures === 1) return d.short ? lead + ', the plan falls short at age ' + d.timing.ages.earliest + ', before ' + d.endAge + '.' : lead + ', the plan pays in full for all ' + yrs(d.years) + ', to age ' + d.endAge + '.';
  return lead + ', to age ' + d.endAge + ': ' + countSentenceOf(d).replace(/^Of/, 'of');
}

/** What holding the whole of the plan's ladder would have taken beside what was held, in pounds ('' when held in full or not known). */
function toHoldAllWords(B) {
  const L = B && isObj(B.ladder) ? B.ladder : null;
  const G = L && isObj(L.gilts) ? L.gilts : null;
  if (!G || !(+L.toHoldAll >= 0.5)) return '';
  return 'holding all of your plan’s ladder would take about ' + gbp(L.toHoldAll) + ' more in gilts than you held, ' + (G.at === 'day' ? 'at the day’s gilt prices' : 'at your plan’s yield');
}

/** The plan's ladder held in full, but costing more than the pension at the plan's yield: both, in pounds ('' otherwise). */
function heldAllWords(B, doc) {
  const L = doc && doc.strategy && doc.strategy.r && isObj(doc.strategy.r.plan) ? doc.strategy.r.plan : null;
  const over = L && Number.isFinite(+L.spare) && +L.spare < 0 ? -(+L.spare) : 0;
  if (!(over >= 0.5)) return '';
  const all = B.ladder && +B.ladder.share >= 1 && B.ladder.gilts ? '; you held all of it, ' + (B.ladder.gilts.at === 'day' ? 'at the day’s gilt prices' : 'at your plan’s yield') : '';
  return 'at your plan’s yield its ladder costs ' + gbp(L.total) + ', ' + gbp(over) + ' more than the ' + gbp(+L.total - over) + ' it was tested on' + all;
}

/**
 * The count if what was held were what the plan holds: the Review's row "If you held what your plan holds" on the lock's day
 * (src/reading/heldAtLock.js `planResult`). Where the plan's ladder cost more than the pension, the count is on its holdings as
 * it sets them out, and what holding all of the ladder would take is said beside it in pounds. '' with no count.
 */
export function planCountSentence(doc) {
  const B = heldAtLockOn(doc);
  if (!B) return '';
  const d = isObj(B.planResult) ? B.planResult : null;
  if (!d) return '';
  const lead = 'If you held what your plan holds';
  const more = B.planAs === 'prescribed' ? toHoldAllWords(B) || heldAllWords(B, doc) : '';
  // one future beside a count of many (nothing held would move with markets): said as the Review says it, every future the same
  const many = d.futures === 1 && +(B.result && B.result.futures) > 1 ? +B.result.futures : 0;
  const one = many ? lead + ', nothing would move with markets, so all ' + many.toLocaleString('en-GB') + ' futures would be the same: the plan would' : lead + ', the plan would';
  const s = d.futures === 1
    ? (d.short ? one + ' fall short at age ' + d.timing.ages.earliest + ', before ' + d.endAge : one + ' pay in full for all ' + yrs(d.years) + ', to age ' + d.endAge) + '.'
    : lead + ', to age ' + d.endAge + ': ' + countSentenceOf(d).replace(/^Of/, 'of');
  return more ? s.replace(/\.$/, '') + '; ' + more + '.' : s;
}

/** The two counts, labelled, the one on what was held first (the Strategy section's opening). */
export function heldLeadHtml(doc) {
  const B = heldAtLockOn(doc);
  if (!B) return '';
  const d = B.result;
  const hint = lastsHintOf({ lasts: d, phase: 'drawing', lastsFrom: 'what you held' });   // where it was read is said with the ladder
  const hs = howShortWords(d);
  return '<div class="alert alert-info" data-held-at-lock="1"><p style="margin:0;"><strong data-held-at-lock-count="1">' + esc(heldCountSentence(doc)) + '</strong></p>'
    + '<p class="hint" style="margin:6px 0 0;">' + esc(hint) + '</p>'
    + (hs ? '<p style="margin:6px 0 0;" data-held-at-lock-how-short="1">' + esc(hs) + '</p>' : '')
    + (planCountSentence(doc) ? '<p style="margin:8px 0 0;" data-held-at-lock-plan="1">' + esc(planCountSentence(doc)) + '</p>' : '') + '</div>';
}

/** How much of the plan's ladder was held, at the measure the gilts were set against it, and what holding all of it would take. */
export function heldShareSentence(doc) {
  const B = heldAtLockOn(doc);
  const L = B && isObj(B.ladder) ? B.ladder : null;
  const G = L && isObj(L.gilts) ? L.gilts : null;
  if (!G) return '';
  const at = G.at === 'day' ? 'at those prices' : 'at your plan’s yield';
  if (L.share == null) return '';   // counted rung by rung from what was typed on Moving: the counted lines say so
  if (L.share >= 1) return 'That is all of your plan’s ladder.';
  if (!(G.held >= 0.5)) return 'You held no gilts, so none of your plan’s ladder was held; holding all of it would take about ' + gbp(L.toHoldAll) + ' in gilts, ' + at + '.';
  const p = Math.round(L.share * 100);
  return 'That is ' + p + '% of your plan’s ladder, so each of its years was counted as paying ' + p + '%; holding all of it would take about ' + gbp(L.toHoldAll) + ' more in gilts, ' + at + '.';
}

/** The plan's ladder, year by year, at the plan's yield, then what was held against it (the list of gilts on such a document). */
export function heldLadderHtml(doc, { yields = null } = {}) {
  const B = heldAtLockOn(doc);
  const plan = doc && doc.strategy && doc.strategy.r && isObj(doc.strategy.r.plan) ? doc.strategy.r.plan : null;
  if (!B || !plan) return '';
  const day = dayOf(B, doc);
  let h = '<div data-held-at-lock-ladder="1">';
  h += ladderScheduleHtml(plan, { yields, on: day, title: 'Your plan’s ladder, year by year', planWords: true, lockedNote: esc('What your plan’s ladder costs at your plan’s yield, worked out on ' + day + '. Nothing was bought by locking the plan.') });
  const G = B.ladder && B.ladder.gilts;
  const from = fromOf(B);
  h += '<div class="section-title" style="font-size:13px;margin-top:10px;">What you held against it</div>';
  h += '<p data-held-against="1">' + esc('On ' + day + ' your pension held ' + gbp(B.byKind && B.byKind.bonds) + ' in gilts and bonds' + (from ? ', ' + from : '') + '.') + '</p>';
  if (G && !(B.counted && Array.isArray(B.counted.said) && B.counted.said.includes('rungsTyped'))) h += '<p data-held-valued="1">' + esc(giltsValuedWords(G, B.on || null)) + '</p>';
  const share = heldShareSentence(doc);
  if (share) h += '<p data-held-share="1">' + esc(share) + '</p>';
  const C = B.counted || {};
  const own = +(C.outside && C.outside.own) || 0;
  const T = { said: C.said || [], assumes: C.assumes || [], ladderShare: B.ladder ? B.ladder.share : null, gilts: G || null, cashYears: !!C.cashYears, otherAs: C.otherAs || 'gold', outside: { ...(C.outside || {}), own: own > 0 ? [{ amount: own }] : [] } };
  // the Review's lines for how what is held is counted, but for the two this list has said already (what the gilts were set
  // against, and the share of the ladder: the Review's says "costs today", which a document read later must not)
  const lines = heldCountedLines(T, B.on || null).filter((x) => x.k !== 'giltsValuedAt' && x.k !== 'giltsShareOfLadder');
  if (lines.length) h += '<div class="section-title" style="font-size:13px;margin-top:10px;">How what you held was counted</div><ul data-held-counted="1">' + lines.map((x) => '<li>' + esc(x.text) + '</li>').join('') + '</ul>';
  return h + '</div>';
}

/** What the pension held on the day, by kind (section 3 of such a document). */
export function heldKindsHtml(doc) {
  const B = heldAtLockOn(doc);
  if (!B || !isObj(B.byKind)) return '';
  const rows = ['shares', 'bonds', 'cash', 'other'].filter((k) => +B.byKind[k] >= 0.5).map((k) => '<tr><td>' + esc(CLASS_WORDS[k] || k) + '</td><td>' + gbp(B.byKind[k]) + '</td></tr>');
  const from = fromOf(B);
  return '<div class="section-title" style="font-size:13px;margin-top:10px;">What your pension held on ' + esc(dayOf(B, doc)) + '</div>'
    + '<div class="table-scroll-container"><table data-held-kinds="1"><thead><tr><th>Kind</th><th>Value</th></tr></thead><tbody>' + rows.join('') + '<tr><td><strong>Total</strong></td><td><strong>' + gbp(B.total) + '</strong></td></tr></tbody></table></div>'
    + '<p class="hint">' + esc((from ? from.replace(/^./, (c) => c.toUpperCase()) + '. ' : '') + 'The plan was tested on this, and on what your plan holds.') + '</p>';
}

/**
 * The strategy card's opening words on a document that records what was held (index.html strategyResultCard `heldAtLock`): the
 * card's own words, but for the plan's ladder said as what the plan holds and what it costs at the plan's yield, never as bought
 * on the lock's day. Words for any other way come back as they were.
 */
export function heldCardWords(head) {
  if (typeof head !== 'string') return head;
  let h = head;
  let n = 0;
  const swap = (re, to) => { h = h.replace(re, (...m) => { n++; return typeof to === 'function' ? to(...m) : to; }); };
  // the gilt ladder
  swap(/<strong>Every year of your income is bought today<\/strong> — /, '<strong>If you held what your plan holds, every year of your income would be paid by its ladder</strong>: ');
  swap(/ index-linked gilts \((£[\d,]+)\), each maturing/, (m, c) => ' index-linked gilts (' + c + ' at your plan’s yield), each maturing');
  // the rotation
  swap(/ Every year is bought today \((£[\d,]+)\); /, (m, c) => ' If you held what your plan holds, every year would be paid by its ladder (' + c + ' at your plan’s yield); ');
  swap(/ \((£[\d,]+) today, covering /, (m, c) => ' (' + c + ' at your plan’s yield, covering ');
  if (!n) return head;
  const at = h.indexOf('<br><strong>The only rule');
  const said = ' Nothing was bought by locking the plan.';
  return at > 0 ? h.slice(0, at) + said + h.slice(at) : h + said;
}

/** "92 by contract (every year bought today)" → "92 by contract, if you held all of your plan’s ladder". */
export const heldGuaranteeSaid = (t) => (typeof t === 'string' ? t.replace(/\s*\(every year bought today\)$/, ', if you held all of your plan’s ladder') : t);

/** The card's words when the plan's ladder cost more than what was held: the plan's own test was not run; no instruction. */
export function heldUnaffordableWords(r) {
  const why = r && r.reason ? String(r.reason).replace(/\.$/, '') : 'it costs more than the pension';
  return 'Your plan’s ladder at your plan’s yield: ' + why + '. The counts on what you held, and if you held what your plan holds, are above; your plan’s ladder is listed below them.';
}
