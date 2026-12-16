/**
 * The test today's answer in words (7.29.0), the same on every page that prints it: the Review's own two lines ("From today's
 * figures, to age N: of 1,000 futures, …" and "That is X% of the futures, from age A to N, on …"), the sentence saying what is
 * tested (src/reading/testToday.js testTodayWords), or — when a way that buys its income cannot be bought from today's
 * figures — the one sentence of src/ui/fromHereUi.js fromHereCannotWords and no chance.
 *
 *   testTodayAnswerOf(T, one, { wayName })  → { cannot, lasts, sentence, hint, words, html }
 *       T     testTodayOf's result (a plan drawing); one: { p, r } of the one test run on T.settings
 *   testTodayHtml(T, one, { wayName })      the block, '' for a plan not drawing
 *
 * Pure: words only, nothing run, nothing written.
 */
import { fromHereOf } from '../services/FromHere.js';
import { lastsSentenceOf, lastsHintOf } from './reviewView.js';
import { fromHereCannotWords } from './fromHereUi.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function testTodayAnswerOf(T, one, { wayName = '' } = {}) {
  if (!T || !T.drawing) return null;
  const lasts = one && one.r ? fromHereOf(one.r, one.p) : null;
  const words = T.words || '';
  if (!lasts) {
    const cannot = fromHereCannotWords({ reason: one && one.r && one.r.reason, wayName });
    return { cannot, lasts: null, sentence: null, hint: null, words, html: '<div class="alert alert-warning" data-test-today="cannot"><p style="margin:0;">' + esc(cannot) + '</p>' + (words ? '<p class="hint" style="margin:6px 0 0;">' + esc(words) + '</p>' : '') + '</div>' };
  }
  const rv = { lasts, phase: 'drawing', lastsFrom: T.start ? T.start.from : '' };
  const sentence = lastsSentenceOf(rv), hint = lastsHintOf(rv);
  return {
    cannot: null, lasts, sentence, hint, words,
    html: '<div class="alert alert-info" data-test-today="1"><p style="margin:0;"><strong data-test-today-count="1">' + esc(sentence) + '</strong></p><p class="hint" style="margin:6px 0 0;">' + esc(hint) + '</p>'
      + (words ? '<p class="hint" style="margin:6px 0 0;" data-test-today-words="1">' + esc(words) + '</p>' : '') + '</div>'
  };
}

export function testTodayHtml(T, one, o = {}) {
  const a = testTodayAnswerOf(T, one, o);
  return a ? a.html : '';
}
