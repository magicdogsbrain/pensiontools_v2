/**
 * The count a way's page on Strategies leads with (the note list, D): the one count's own words, the ones the Stress tester's
 * From here and the Review say for the same run (src/ui/fromHereView.js countSentenceOf on services/FromHere.js fromHereOf), so a
 * plan whose only years not paid in full are before a pension opens reads "none pays in full …, as none pays the years before
 * your pension opens in full", with which years and how much (closedShortWords), never "ran out": the money did not run out, a
 * year was not paid in full. Then the real histories, in the same words ("fall short").
 *
 *   strategyCountLeadHtml(r, p, { hist, failAge, esc }) → HTML sentences, each ending with a full stop; null when the run gives no
 *     count (the page then says what it said before)
 *     `hist` the share of the real histories that fall short, as the page writes a share; `failAge` the age the worst tenth of
 *     the futures that fall short do so by (said only where they are not the years before a pension opens)
 *
 * Pure: HTML strings.
 */
import { fromHereOf } from '../services/FromHere.js';
import { countSentenceOf, closedShortWords } from './fromHereView.js';

const escOf = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function strategyCountLeadHtml(r, p, { hist = null, failAge = null, esc = escOf } = {}) {
  let d = null;
  try { d = r && p ? fromHereOf(r, p) : null; } catch { d = null; }
  if (!d || !(d.futures > 0)) return null;
  const by = !d.closedShort && failAge > 0 && d.short > 0 ? '; the worst tenth of the futures that fall short do so by ' + Math.round(failAge) : '';
  return '<strong>' + esc(countSentenceOf(d)) + '</strong>' + (d.closedShort ? ' ' + esc(closedShortWords(d)) : '')
    + (hist != null ? ' In the real histories, ' + esc(hist) + ' fall short' + by + '.' : by ? ' ' + esc(by.slice(2, 3).toUpperCase() + by.slice(3)) + '.' : '');
}
