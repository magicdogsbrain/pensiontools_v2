/**
 * This period (7.18.0, the plan's 7.1): on the Decision Tool's entry page, for a plan being drawn on, what has changed since
 * the record before, where you stand, and what you can do. Every figure is the Review's own (services/Review.js reviewBaseOf
 * for what needs no run, src/ui/periodRuns.js for the runs the two pages share); this file only says which of them each row of
 * "What you can do" reads. Pure: no storage, no engine, no clock.
 *
 *   periodShown(base)                  is the block for this plan: one being drawn on, with at least one record
 *   cutRuleOf(settings)                the way of drawing's own cut rule with its size ({ pct, months, deeperMonths }), else null
 *   periodRowsOf(tp)                   the rows of "What you can do": [{ id, f, month, chance, ... }] in the order shown
 *
 * Words: tell, never instruct; nothing is chosen for the person.
 */
import { FAMILY, cutsValuesOf } from '../answers/plan/lasts.js';
import { monthAt, SPEND_LESS } from './Review.js';

/** The block shows for a plan being drawn on that has a record: never for a plan still saving, closed or new. */
export function periodShown(base) {
  return !!(base && base.phase === 'drawing' && base.hasRecords);
}

/**
 * The way of drawing's own cut rule, as the plan states it (answers/plan/lasts.js cutsValuesOf, the words "Income cuts: in a
 * slump, after 3 months in a row below the plan's line, income is cut by 20%"): only for a way that cuts (Pots & Valves,
 * Buckets in order) with its cuts on and a size above nothing. A way that buys its income, or one with cuts off, has none.
 */
export function cutRuleOf(settings) {
  const s = settings || {};
  if (!FAMILY.includes(s.strategyId || 'pots-and-valves')) return null;
  const v = cutsValuesOf(s);
  if (v.cutsOn !== 'yes' || !(v.cutPct > 0) || v.cutPct >= 100) return null;
  return { pct: v.cutPct, months: v.cutAfterMonths, deeperMonths: v.deeperAfterMonths };
}

/**
 * The rows, each read off the points already run (points: [{ f, chance }], the shares of the plan's income tried) and the
 * levels (Review levelsOf). A row whose run has not finished has chance null. `tp`: { base, points, levels, noRise, cut, lasts }.
 *   plan     the plan's own amount (f 1)
 *   norise   this year's rise skipped and not caught up (f = noRise.f)
 *   less     10% less
 *   cut      the way's own cut at its stated size, when it has one and it is not 10% (that row is the 10% one)
 *   level    the most each level pays (one row for a test with one future: the levels are all the same figure)
 */
export function periodRowsOf(tp) {
  const pts = Array.isArray(tp && tp.points) ? tp.points : [];
  const chanceAt = (f) => { const p = f == null ? null : pts.find((x) => Math.abs(x.f - f) < 1e-9); return p ? p.chance : null; };
  const month = (f) => (f == null ? null : monthAt(tp.base && tp.base.pays, f));
  const rows = [];
  rows.push({ id: 'plan', f: 1, month: month(1), chance: tp.lasts ? tp.lasts.chance : null });
  if (tp.noRise) rows.push({ id: 'norise', f: tp.noRise.f, month: month(tp.noRise.f), chance: chanceAt(tp.noRise.f), noRise: tp.noRise });
  const cut = tp.cut || null;
  const cutIsTen = !!(cut && Math.abs(cut.pct - 10) < 1e-9);
  rows.push({ id: 'less', f: SPEND_LESS, month: month(SPEND_LESS), chance: chanceAt(SPEND_LESS), cut: cutIsTen ? cut : null });
  if (cut && !cutIsTen) { const f = Math.round((1 - cut.pct / 100) * 10000) / 10000; rows.push({ id: 'cut', f, month: month(f), chance: chanceAt(f), cut }); }
  const one = !!(tp.lasts && tp.lasts.futures === 1);
  const levels = Array.isArray(tp.levels) ? (one ? tp.levels.slice(0, 1) : tp.levels) : [];
  for (const lv of levels) {
    const done = lv.f != null || !!lv.below;
    rows.push({ id: 'level', level: lv, one, f: lv.f, month: lv.f != null ? month(lv.f) : null, chance: lv.f != null ? chanceAt(lv.f) : null, done });
  }
  return rows;
}
