/**
 * "Gilt ladder yield" in Stress tester → Settings (7.15.0): the plan's two yields, as percent a year — the one a ladder
 * that rises with prices is priced on (above inflation) and the one for fixed amounts (in pounds). Each box shows what the
 * runs use: the plan's own, the one given to a saved plan so its ladder keeps its cost, or the dated assumption; the line
 * under the boxes says which. Pure: settings in, field state and the keys to save out — index.html paints them.
 */
import { ladderYieldsOf, isYield, LADDER_YIELD_ASSUMPTION } from '../services/LadderYield.js';
import { withLadderYield } from '../reading/ladderYield.js';
import { yieldFromWords } from './ladderScheduleView.js';

const pct = (y) => String(Math.round(y * 10000) / 100);

/** What the boxes show for a plan (its settings as read; a saved ladder plan's kept yield worked out from its mark). */
export function ladderYieldFieldState(settings, { now } = {}) {
  const y = ladderYieldsOf(withLadderYield(settings || {}, now ? { now } : {}));
  return { real: pct(y.real), cash: pct(y.cash), realFrom: y.realFrom, hint: 'Real yield: ' + yieldFromWords(y) + '. Fixed: ' + (y.cashFrom === 'plan' ? 'your plan’s own.' : 'our assumption.') + ' A lower yield makes a ladder cost more.' };
}

/** Paint the two boxes and the line under them. */
export function paintLadderYieldField(doc, settings, { now } = {}) {
  const st = ladderYieldFieldState(settings, { now });
  const r = doc.getElementById('ssLadderRealYield'), c = doc.getElementById('ssLadderCashYield'), h = doc.getElementById('ssLadderYieldHint');
  if (r) r.value = st.real;
  if (c) c.value = st.cash;
  if (h) h.textContent = st.hint;
  return st;
}

const readPct = (v) => { const s = String(v == null ? '' : v).trim(); if (s === '' || !Number.isFinite(+s)) return null; const y = Math.round(+s * 100) / 10000; return isYield(y) ? y : null; };

/**
 * The keys a save writes from the boxes: a yield typed that differs from what the plan reads is the plan's own from then on
 * (`ladderYieldFrom: 'plan'`); an empty or unreadable box, or one left as it was, writes what the plan reads.
 */
export function ladderYieldForSave(doc, current, { now } = {}) {
  const read = ladderYieldsOf(withLadderYield(current || {}, now ? { now } : {}));
  const rBox = doc.getElementById('ssLadderRealYield'), cBox = doc.getElementById('ssLadderCashYield');
  const r = readPct(rBox && rBox.value), c = readPct(cBox && cBox.value);
  const out = {};
  if (r != null && Math.abs(r - read.real) > 1e-9) { out.ladderRealYield = r; out.ladderYieldFrom = 'plan'; }
  if (c != null && Math.abs(c - read.cash) > 1e-9) out.ladderCashYield = c;
  return out;
}

export { LADDER_YIELD_ASSUMPTION };
