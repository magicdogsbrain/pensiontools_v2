/**
 * (7.32.0) The planner's pages on a plan tested on what is held (src/reading/testToday.js `held`: a gilt ladder way in its
 * drawing years, with a dated reading of the pension by kind; Pots & Valves and Buckets in order where that reading differs
 * from the plan's pots), lifted out of index.html. Nothing is saved.
 *
 *   heldCardHeadHtml(r, { pctText, RUIN_BARS })   the result card's first lines for a ladder run on what is held: nothing is
 *                                                bought again; null for any other run (the card says what it said)
 *   ownWayHeldOf(T, settings, oneTest)            Strategies: the ranking's row for the plan's own way is the one test's own run
 *                                                (on what is held); `oneTest(settings)` is the page's one test. Returns
 *                                                (all) → all with that row in place; `all` as it is when the test is not on held
 *   heldOwnOf(c)                                 (id) → whether `id` is the plan's own way, tested on what is held (cmpRun's cache `c`)
 *   tryOnHeldOf(T, diffs)                        Try a strategy: { onHeld, extra } — the boxes as filled, or with only the income,
 *                                                the years or the cuts changed, run on what is held; another way or other pots do not
 *   tryHeldLineHtml(T, onHeld, { esc, potsNote }) the line above a try's result: the test today's words when on what is held, else
 *                                                that it tests moving to the pots in the boxes today; '' for a plan not on held
 */

import { FROM_HERE_POTS_NOTE_POTS } from './fromHereUi.js';

const LADDER_HELD = ['full-il-gilt', 'gilt-rotation'];

export function heldCardHeadHtml(r, { pctText, RUIN_BARS }) {
  if (!r || !r.asHeld || !r.held || !LADDER_HELD.includes(r.strategyId)) return null;
  const sg = r.signature || {}, rot = r.strategyId === 'gilt-rotation';
  const n = (v) => (+v || 0).toLocaleString('en-GB');
  return '<strong>Tested on what you hold: nothing is bought again.</strong> Your gilts pay the years of your plan\'s ladder as far as they reach; the rest of what you hold pays the other years, and any shares rise and fall with the futures. '
    + (rot && sg.rotateTrigger ? 'If shares ever close ' + Math.round(sg.rotateTrigger) + '% below their high, the rungs for the years above ' + sg.rotateCutAge + ' are sold and the money put in shares, as your plan sets out. ' : '')
    + 'Some years were not paid in full in <strong>' + pctText(r.ruin.mc, 1, RUIN_BARS) + ' of ' + n(r.n.mc) + ' futures</strong> and ' + pctText(r.ruin.hist, 1) + ' of ' + n(r.n.hist) + ' real histories.'
    + '<br><strong>The only rule:</strong> ' + (rot ? 'the ladder\'s March routine, plus one watch: are shares ' + Math.round(sg.rotateTrigger || 30) + '% below their high?' : 'a standing monthly withdrawal at the planned amount; each March, check twelve months of cash is there.');
}

export function ownWayHeldOf(T, settings, oneTest) {
  return async (all) => {
    if (!(T && T.drawing && T.held) || !all || !all.strategies) return all;
    const own = (settings && settings.strategyId) || 'pots-and-valves';
    try { const t = await oneTest(settings); if (t && t.r) return { ...all, strategies: { ...all.strategies, [own]: t.r } }; } catch (e) { console.warn('the own way on what is held', e); }
    return all;
  };
}

export const heldOwnOf = (c) => (id) => !!(c && c.T && c.T.held && id === ((c.settings && c.settings.strategyId) || 'pots-and-valves'));

const MOVES = ['way', 'pot', 'isa', 'isaPolicy'];
export function tryOnHeldOf(T, diffs) {
  const onHeld = !!(T && T.held && T.held.held && !(diffs || []).some((d) => MOVES.includes(d.id)));
  return { onHeld, extra: onHeld ? { held: T.held.held } : {} };
}

export function tryHeldLineHtml(T, onHeld, { esc, potsNote }) {
  if (!(T && T.held)) return '';
  // Pots & Valves and Buckets in order: other pots in the boxes are split the way the plan splits them (src/ui/fromHereUi.js)
  const note = T.held.pots ? FROM_HERE_POTS_NOTE_POTS : potsNote;
  return onHeld ? (T.words ? '<p class="hint" data-test-today-words="1">' + esc(T.words) + '</p>' : '') : '<p class="hint" data-try-from-pots="1">' + esc(note) + '</p>';
}
