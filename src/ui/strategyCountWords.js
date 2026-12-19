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
 *     the futures that fall short do so by (said only where they are not the years before a pension opens); `why` false leaves out
 *     the sentence of which years and how much where a page already says it once (the Stress tester's card, under its test-today
 *     head)
 *
 *   wayShortWords(r, p, { bought }) → the few words after a way's share in the compare table's "What can go wrong" cell, in the
 *     one count's word ("chance of falling short", never "running out"), with why where the only years not paid in full are
 *     those before a pension opens; `bought` a way whose income is bought adds "(bought)"; a lean year (the flexible floor) and
 *     a cut after an age (a floor to an age, a rotation) keep their own words, and no cut is said "after" an age it has not
 *
 *   chanceRowOf(r, p) → { label, hint }   (7.44.0) the Stress tester card's row of the chance: on a plan whose years before a
 *     pension opens are not paid in full, in the one count's words ("Chance of falling short", as none pays those years in full),
 *     never the engine's own label ("Chance the plan is cut", with its label beside it); else as before
 *   whenShortRowOf(r, p) → { label, text } | null   (7.44.0) the card's row of when: on such a plan, when the futures fall short
 *     in the one count's words (src/ui/fromHereView.js shortTimingWords); null otherwise (the card says what it said before)
 *   closedShortLeadHtml(r, p, opts) → HTML | null   (7.45.0) strategyCountLeadHtml, only on a plan whose years before a pension
 *     opens are not paid in full; null otherwise (the way keeps its own sentence). For a way whose own sentence says what ran out
 *     (Ladder & Ratchet: "the sleeve ran out before the horizon"), which is not what happened when those years are short
 *
 * The Stress tester's cards for Pots & Valves, Buckets in order and (7.44.0) the way that buys every year to an age and draws the
 * rest from what is invested lead with strategyCountLeadHtml too (index.html, `why` false: the head above the card says which
 * years once), so no card says "ran out of money" where a year was not paid in full.
 *
 * Pure: HTML strings.
 */
import { fromHereOf } from '../services/FromHere.js';
import { countSentenceOf, closedShortWords, shortTimingWords } from './fromHereView.js';

const escOf = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function strategyCountLeadHtml(r, p, { hist = null, failAge = null, esc = escOf, why = true } = {}) {
  let d = null;
  try { d = r && p ? fromHereOf(r, p) : null; } catch { d = null; }
  if (!d || !(d.futures > 0)) return null;
  const by = !d.closedShort && failAge > 0 && d.short > 0 ? '; the worst tenth of the futures that fall short do so by ' + Math.round(failAge) : '';
  return '<strong>' + esc(countSentenceOf(d)) + '</strong>' + (d.closedShort && why ? ' ' + esc(closedShortWords(d)) : '')
    + (hist != null ? ' In the real histories, ' + esc(hist) + ' fall short' + by + '.' : by ? ' ' + esc(by.slice(2, 3).toUpperCase() + by.slice(3)) + '.' : '');
}

export function wayShortWords(r, p, { bought = false } = {}) {
  // a way with its own true word keeps it: a lean year on the flexible floor; a cut after the age a floor or a rotation runs to
  if (r && r.strategyId === 'floor-and-flex') return 'chance of a lean year (>10% under the plan; bills always paid)';
  const cutAge = r && r.ruinLabel && r.signature ? (r.signature.floorToAge ?? r.signature.rotateCutAge) : null;
  if (cutAge != null) return 'chance of a cut after ' + cutAge;
  let d = null;
  try { d = r && p ? fromHereOf(r, p) : null; } catch { d = null; }
  return 'chance of falling short' + (bought ? ' (bought)' : '') + (d && d.closedShort ? ', as none pays the years before your pension opens in full' : '');
}

const countOf = (r, p) => { try { return r && p ? fromHereOf(r, p) : null; } catch { return null; } };

export function chanceRowOf(r, p) {
  const d = countOf(r, p);
  if (d && d.closedShort) return { label: 'Chance of falling short', hint: 'as none pays the years before your pension opens in full' };
  return r && r.ruinLabel ? { label: 'Chance the plan is cut', hint: r.ruinLabel } : { label: 'Chance of falling short', hint: null };
}

export function whenShortRowOf(r, p) {
  const d = countOf(r, p);
  if (!d || !d.closedShort || !(d.short > 0) || !d.timing) return null;
  let text = '';
  try { text = shortTimingWords(d); } catch { text = ''; }
  return text ? { label: 'When it fell short', text } : null;
}

export function closedShortLeadHtml(r, p, opts = {}) {
  const d = countOf(r, p);
  return d && d.closedShort ? strategyCountLeadHtml(r, p, opts) : null;
}
