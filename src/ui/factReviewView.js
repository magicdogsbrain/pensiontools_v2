/**
 * What the Review draws of the facts a locked plan can put right (services/FactReview.js reads them; src/ui/reviewView.js calls
 * these). Pure: HTML strings.
 *
 *   factLink(rv, kind)        the quiet link after a sentence that states a fact: "Not right? You can put it right." (a locked
 *                             plan that is not closed; '' otherwise). It opens the card on Stress tester → Settings.
 *   shortFactLink(rv, s)      the link after In short's sentence, when that sentence states a fact (its "Coming up" item)
 *   comingFactLink(rv, it)    the link after a "Coming up" item that states a fact
 *   timelineFactLink(rv)      the link after the line of ages, when it marks a fact
 *   factWhereHtml(rv)         "Where you are now": a final-salary pension already being paid, and the notice that the plan's own
 *                             records count other income the plan says has not started
 */
import { inPaymentWords, noticeWords } from '../services/FactReview.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const FACT_LINK_WORDS = 'Not right? You can put it right.';
/** The notice's own link: its sentence already says "you can put that right", so the link is the two words that do it. */
export const NOTICE_LINK_WORDS = 'Put it right';
/** The Review's "Coming up" kinds that state a fact, and the fact each one is. */
const COMING_KIND = Object.freeze({ finalSalary: 'finalSalary', statePension: 'statePension', lump: 'lumpSums' });
const MARK_KIND = Object.freeze({ finalSalary: 'finalSalary', statePension: 'statePension', lump: 'lumpSums' });

const linkHtml = (kind, words = FACT_LINK_WORDS) => ' <a href="#" class="rv-fact-link rv-noprint" data-fact-link="' + esc(kind) + '" data-on-click="openFactCard(\'' + esc(kind) + '\'); return false;">' + esc(words) + '</a>';

export function factLink(rv, kind) {
  if (!kind || !rv || !rv.facts || !rv.facts.canPutRight) return '';
  return linkHtml(kind);
}

export function comingFactLink(rv, it) { return it ? factLink(rv, COMING_KIND[it.kind]) : ''; }

export function shortFactLink(rv, s) {
  if (!s || s.id !== 'coming' || !Array.isArray(rv && rv.comingUp)) return '';
  return comingFactLink(rv, rv.comingUp.find((x) => x.kind !== 'taxYear'));
}

export function timelineFactLink(rv) {
  const marks = rv && rv.timeline && Array.isArray(rv.timeline.marks) ? rv.timeline.marks : [];
  const m = marks.find((x) => x && x.who === 'you' && MARK_KIND[x.kind]);
  const link = m ? factLink(rv, MARK_KIND[m.kind]) : '';
  return link ? '<p class="rv-noprint rv-fact-link" style="margin:4px 0 0;">' + link.trim() + '</p>' : '';
}

export function factWhereHtml(rv) {
  const F = rv && rv.facts;
  if (!F) return '';
  let h = '';
  if (F.inPayment) h += '<p data-rv-fs-paid="1">' + esc(inPaymentWords(F.inPayment.amount)) + factLink(rv, 'finalSalary') + '</p>';
  // (the notice is never given on a closed plan; on one not locked the link lands on the settings form's own boxes)
  if (F.notice) h += '<p data-rv-fact-notice="1">' + esc(noticeWords(F.notice)) + linkHtml('finalSalary', NOTICE_LINK_WORDS) + '</p>';
  return h;
}
