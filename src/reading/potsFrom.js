/**
 * Where the pots a plan is priced on came from, in words (7.26.0): ONE function, so the plan document, the Stress tester's
 * starting balances, the Settings pension box, the simple view's pots page and the Review say the same thing in the same
 * words. Pure: no storage, no clock (`now` is handed in).
 *
 *   potsFromWords({ from, asOf }, { now }) → { said, stale, line }
 *     said   'from your record for March 2057' (a month recorded, or a saving record), 'from your check-in on 4 March 2057',
 *            'from what you said you hold on 4 March 2057' (What you hold, or a figure typed with its day), or 'the figures
 *            typed into this plan' (nothing dated: from 'plan', or no source)
 *     stale  true when the figure is more than three months older than `now` (the rule whereAmI's `stale` uses)
 *     line   one plain sentence for a stale figure, telling, never instructing: it is still used, its month is said, and newer
 *            figures can be given; '' otherwise
 *   pricedOnWords(source, { now }) → the said words with the stale line after them, for a sentence that ends in a full stop
 *
 * `from` is HeldToday.heldTodayOf's (and a plan document's `pots.from`): 'record' | 'saving' | 'checkIn' | 'holdings' | 'typed'
 * | 'plan'. `asOf` 'YYYY-MM' or 'YYYY-MM-DD'.
 */
import { monthText, dayText } from './format.js';

const STALE_MONTHS = 3;

const monthIndex = (x) => { const m = /^(\d{4})-(\d{2})/.exec(String(x || '')); return m ? +m[1] * 12 + (+m[2] - 1) : null; };
const dayOrMonth = (x) => (/^\d{4}-\d{2}-\d{2}/.test(String(x || '')) ? dayText(String(x).slice(0, 10)) : monthText(x));

export const TYPED_WORDS = 'the figures typed into this plan';

export function potsFromWords(source, { now = null } = {}) {
  const src = source && typeof source === 'object' ? source : {};
  const from = src.from || 'plan';
  const asOf = src.asOf || null;
  const when = asOf ? dayOrMonth(asOf) : '';
  let said;
  if (!when || from === 'plan') said = TYPED_WORDS;
  else if (from === 'record' || from === 'saving') said = 'from your record for ' + monthText(asOf);
  else if (from === 'checkIn') said = 'from your check-in on ' + when;
  else said = 'from what you said you hold on ' + when;
  const a = monthIndex(asOf), b = now instanceof Date && Number.isFinite(now.getTime()) ? now.getFullYear() * 12 + now.getMonth() : null;
  const stale = said !== TYPED_WORDS && a != null && b != null && b - a > STALE_MONTHS;
  const line = stale ? 'That figure is from ' + monthText(asOf) + ' and is still used; you can give newer figures at any time, and the plan reads the newest.' : '';
  return { said, stale, line };
}

export function pricedOnWords(source, { now = null } = {}) {
  const w = potsFromWords(source, { now });
  return w.said + (w.line ? '. ' + w.line.replace(/\.$/, '') : '');
}
