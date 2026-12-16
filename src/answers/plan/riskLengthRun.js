/**
 * "How much risk for how long" (7.22.0): the runs, in the engine worker (job 'riskLength'). The plan's own test, one run a
 * cell: lastsRun.js oneTestRun (planFor, the one builder of the engine's plan, then stressTestStrategy) on the plan's
 * effective settings with only the share in shares and the years drawn changed (riskLength.js cellSettings). For a plan still saving those settings
 * are the joined run the plan's own test is (the saving years as the plan has them, PotsAtStop); only the mix while drawing
 * and the length change.
 *
 *   gridFor(plan, { today })  → { ok, mixReads, rows, cols, ownShare, ownYears, startAge, lived, strategyId, retired }
 *                               the grid's shape (no run)
 *   runRiskLength(plan, { today, cells, onProgress })
 *       → { cells: [{ share, years, own, affordable, chance, toAge, cut }], basis }
 *         cut: { n, of } when income went unpaid in n of the futures (years paid short are not the money running out), else null
 *         chance: how often the money lasts the whole length, every future counted to the last year (100 − ruin.mc, the count
 *         the full view's "Will it last?" says under its opening: "If you live to N, the money lasts that long in …"); toAge:
 *         the age that is (planToAgeOf, as that line says it); affordable false: the way cannot be bought with the pots
 *
 * (A second reading, the spending a year that lasts at the plan's level in each cell, was weighed and left out: the levers'
 * search takes seven runs a cell, a minute and a half or more for a grid.)
 *
 * Nothing is reimplemented and nothing is written: the plan is read, never changed. Plain data out.
 */
import { contextFor } from '../../reading/context.js';
import { testTodayOf } from '../../reading/testToday.js';
import { planFor, oneTestRun } from './lastsRun.js';
import { planToAgeOf } from '../../services/AgeConvention.js';
import { gridOf, cellSettings, shareOf, ownLengthOf, mixReads } from './riskLength.js';

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));

function settingsOf(plan, today) {
  // (7.29.0) the test today (src/reading/testToday.js): a plan drawing from today's figures and the years left, as every page
  const ctx = contextFor(plan, { today });
  return { now: ctx.now, settings: testTodayOf(plan, ctx).settings };
}

/** One run of the plan's own test on these settings: whether it can be bought, how often it lasts, to what age. */
function runOne(settings, now) {
  const { p, r } = oneTestRun(settings, now);
  const toAge = planToAgeOf(+p.startAge || 0, +p.durationYears || 0);
  if (!r || !r.affordable || !r.ruin) return { affordable: false, chance: null, toAge, cut: null };
  // income that went unpaid in a future that did not run out is a cut, not a failure, in this count ("Will it last?" says
  // the same under "Income cuts"; answers/plan/lasts.js realCut): how many futures had one, for the sentence under the grid
  const c = r.cuts;
  const cut = c && c.futures > 0 && c.cutN > 0 && (c.typicalCutTotal > 0 || c.worstCutTotal > 0) ? { n: +c.cutN, of: +c.futures } : null;
  return { affordable: true, chance: Math.max(0, Math.min(1, 1 - (+r.ruin.mc || 0) / 100)), toAge, cut };
}

export function gridFor(plan, { today }) {
  const { now, settings } = settingsOf(plan, today);
  const p = planFor(settings, now);
  const lived = p.yearOffset > 0 ? p.yearOffset : 0;
  const startAge = (+p.startAge || 0) - lived;   // the age the plan's first year of drawing starts at (PlanNeed.js yearZeroAge)
  const g = gridOf(settings, { lived, startAge });
  return plain({ ok: true, mixReads: g.mixReads, rows: g.rows, cols: g.cols, ownShare: shareOf(settings), ownYears: ownLengthOf(settings), startAge, lived, strategyId: settings.strategyId || 'pots-and-valves', retired: settings.retired !== false });
}

/**
 * @param {object} plan
 * @param {{ today: string, cells: Array<{ share: number, years: number, own?: boolean }>, onProgress?: Function }} o
 *   `own` on a cell: the plan's own share (its floors untouched)
 */
export function runRiskLength(plan, { today, cells = [], onProgress = null } = {}) {
  const { now, settings } = settingsOf(plan, today);
  const tell = (i, n) => { if (typeof onProgress === 'function') onProgress(i, n); };
  const reads = mixReads(settings);
  const out = cells.map((c, i) => {
    tell(i, cells.length);
    const own = !!c.own || !reads;
    return { share: c.share, years: c.years, own: !!c.own, ...runOne(cellSettings(settings, c.share, c.years, { own }), now) };
  });
  tell(cells.length, cells.length);
  return plain({ cells: out, basis: { today, engine: 'one-test', runs: out.length } });
}
