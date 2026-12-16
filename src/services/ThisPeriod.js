/**
 * This period (7.18.0, the plan's 7.1): on the Decision Tool's entry page, for a plan being drawn on, what has changed since
 * the record before, where you stand, and what you can do. Every figure is the Review's own (services/Review.js reviewBaseOf
 * for what needs no run, src/ui/periodRuns.js for the runs the two pages share); this file only says which of them each row of
 * "What you can do" reads. Pure: no storage, no engine, no clock.
 *
 *   periodShown(base)                  is the block for this plan: one being drawn on, with at least one record
 *   cutRuleOf(settings)                the way of drawing's own cut rule with its size ({ pct, months, deeperMonths }), else null
 *   tookOf(history, plan)              what the latest record took, a month, as a share of what the plan set out for that month
 *   periodRowsOf(tp)                   the rows of "What you can do": [{ id, f, before, after, chance, ... }] in the order shown
 *
 * Words: tell, never instruct; nothing is chosen for the person.
 */
import { FAMILY, cutsValuesOf } from '../answers/plan/lasts.js';
import { monthsAt, SPEND_LESS } from './Review.js';
import { yearPlanOf } from './YearPlan.js';
import { recordMonthsOf } from './WhatsChanged.js';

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

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

/**
 * What the latest record took, a month (7.18.0): its income before tax (from the pension, the ISA and the taxable account,
 * with the State Pension and other income it records) against what the plan's own rule set out for that month (the
 * pension before any cut, `stdSipp`, with the same ISA, taxable account, State Pension and other income: a cut in a slump
 * changes the pension alone). A record saved for several months at once (a quarter or a year: the same pots and the same
 * draws in consecutive months) is one record, named by the months it covers, and worked out a month. Null with no record,
 * or no figure for what the plan set out.
 * @returns {{ months: string[], before, after, tax, plan, share }|null}
 */
export function tookOf(history, plan = null) {
  const recs = (Array.isArray(history) ? history : []).filter((h) => h && /^\d{4}-\d{2}/.test(String(h.date))).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!recs.length) return null;
  const last = recs[recs.length - 1];
  const months = recordMonthsOf(recs);
  const fixed = (num(last.isa) || 0) + (num(last.giaDraw) || 0) + (num(last.state) || 0) + (num(last.other) || 0);
  const before = (num(last.sipp) || 0) + fixed;
  let planned = num(last.stdSipp) != null ? +last.stdSipp + fixed : null;
  if (planned == null && plan && last.taxYear) { const yp = yearPlanOf(plan, last.taxYear); planned = yp ? yp.perMonth + (num(last.isa) || 0) + (num(last.giaDraw) || 0) : null; }
  if (!(planned > 0) || !(before > 0)) return null;
  return { months, before: Math.round(before), after: Math.round(num(last.monthlyNet) || 0), tax: Math.round(num(last.monthlyTax) || 0), plan: Math.round(planned), share: Math.round((before / planned) * 10000) / 10000 };
}

/** The share a record took, against the shares already run: the run within 1% of it is reused (its f), else the share itself. */
export function tookShareOf(took, points) {
  if (!took) return null;
  const near = (points || []).filter((p) => Math.abs(p.f - took.share) <= 0.01 + 1e-9).sort((a, b) => Math.abs(a.f - took.share) - Math.abs(b.f - took.share))[0];
  return near ? near.f : took.share;
}

/** Did the record take the plan's amount (within 1%)? Then no row of its own: the first row says so. */
export const tookPlanAmount = (took) => !!took && Math.abs(took.share - 1) <= 0.01 + 1e-9;

/**
 * The rows, each read off the points already run (points: [{ f, chance }], the shares of the plan's income tried) and the
 * levels (Review levelsOf). A row whose run has not finished has chance null. `tp`: { base, points, levels, noRise, cut, lasts }.
 *   plan     the plan's own amount (f 1); `took` on it when the latest record took this amount (within 1%)
 *   took     what the latest record took, as a share of the plan's amount, kept up every year (tookOf; the run within 1%
 *            of it reused), when that is not the plan's amount
 *   norise   this year's rise skipped and not caught up (f = noRise.f)
 *   less     10% less
 *   cut      the way's own cut at its stated size, when it has one and it is not 10% (that row is the 10% one)
 *   level    the most each level pays (one row for a test with one future: the levels are all the same figure)
 */
export function periodRowsOf(tp) {
  const pts = Array.isArray(tp && tp.points) ? tp.points : [];
  const pointAt = (f) => (f == null ? null : pts.find((x) => Math.abs(x.f - f) < 1e-9) || null);
  const chanceAt = (f) => { const p = pointAt(f); return p ? p.chance : null; };
  // (7.32.0) an amount the way cannot buy (src/ui/periodRuns.js chanceAtOf marks the point): said so on its row, never "0%"
  const cannotAt = (f) => { const p = pointAt(f); return p && p.cannot ? { cannot: p.cannot } : {}; };
  const pays = tp.base && tp.base.pays;
  const money = (f) => (f == null ? { before: null, after: null } : monthsAt(pays, f));
  const rows = [];
  const took = tp.took || null;
  rows.push({ id: 'plan', f: 1, ...money(1), chance: tp.lasts ? tp.lasts.chance : null, took: tookPlanAmount(took) ? took : null });
  if (took && !tookPlanAmount(took)) { const f = tookShareOf(took, pts); rows.push({ id: 'took', f, took, before: took.before, after: took.after, chance: chanceAt(f), ...cannotAt(f) }); }
  if (tp.noRise) rows.push({ id: 'norise', f: tp.noRise.f, ...money(tp.noRise.f), chance: chanceAt(tp.noRise.f), ...cannotAt(tp.noRise.f), noRise: tp.noRise });
  const cut = tp.cut || null;
  const cutIsTen = !!(cut && Math.abs(cut.pct - 10) < 1e-9);
  rows.push({ id: 'less', f: SPEND_LESS, ...money(SPEND_LESS), chance: chanceAt(SPEND_LESS), ...cannotAt(SPEND_LESS), cut: cutIsTen ? cut : null });
  if (cut && !cutIsTen) { const f = Math.round((1 - cut.pct / 100) * 10000) / 10000; rows.push({ id: 'cut', f, ...money(f), chance: chanceAt(f), ...cannotAt(f), cut }); }
  const one = !!(tp.lasts && tp.lasts.futures === 1);
  const levels = Array.isArray(tp.levels) ? (one ? tp.levels.slice(0, 1) : tp.levels) : [];
  for (const lv of levels) {
    const done = lv.f != null || !!lv.below;
    rows.push({ id: 'level', level: lv, one, f: lv.f, ...money(lv.f), chance: lv.f != null ? chanceAt(lv.f) : null, ...(lv.f != null ? cannotAt(lv.f) : {}), done });
  }
  return rows;
}
