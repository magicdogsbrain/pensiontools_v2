/**
 * The runs the Review (7.14.0) and This period on the Decision Tool (7.18.0) share, so the two pages give the same figure for the
 * same plan on the same day: the one test from today's figures through the engine worker, the chance at other shares of the
 * plan's income, the same figure at the lock and at the record before the latest, and the most each level of sureness pays.
 * Every run is one the planner already makes (the worker's `strategy` job on the What-if copy reviewRunsOf builds); nothing
 * here works out a figure of its own, and nothing is saved.
 *
 *   runnersOf(d)                         { run(settings, extra), runRow(plan, today, row, settings) }: the worker, else inline
 *   chanceAtOf(points, run, c)           the chance at a share f of the plan's income, each share run once (points: [{ f, chance }])
 *   AMOUNT_STEPS                         the shares the Review tries before it looks for the levels: −10%, +10%, −20%, +20%
 *   lockCompareOf(sc)                    the figure the plan was locked with (atLockOf its document): { chance, on, one } or null
 *   changeCompareOf(sc)                  the figure on the day of the latest change of the way or the mix: { chance, on, one } or null
 *   recordBeforeOf(sc, plans, box, run)  the same test from the record before the latest, its pots and its day: { chance, month } or null
 *   levelsOf(points, chanceAt, o)        Careful, Balanced and Bold: the most of the plan's income each pays in full (Review.levelSearch)
 */
import { potsFromWords } from '../reading/potsFrom.js';
import { fromHereOf, fromHereSettingsOf, fromHereStartOf, scaleIncomeOf } from '../services/FromHere.js';
import { headlineChanceOf, futureCountOf } from '../services/FutureTiming.js';
import { latestChangeOf } from '../services/WayChange.js';
import { levelSearch } from '../services/Review.js';
import { potEntriesOf } from '../services/WhatsChanged.js';
import { historyAscending } from '../services/PlanReading.js';
import { contextFor } from '../reading/context.js';
import { lastsInputOf, enginePlanOf } from '../reading/gather.js';
import { levelsWorking } from './reviewView.js';

/** Where today's figures come from, in words (tryPotFromRecord gives the month in words): the latest record, what you hold, or the plan's own figures. */
export const lastsFromWords = (start, settings = null) => (start && start.rec ? (start.rec.pension.source === 'hold' ? 'what you hold (' + start.rec.pension.month + ')' : 'your record for ' + start.rec.pension.month)
  // (7.26.0) a plan that has stopped and is not locked, read from what is held (PlanReading.withHeldPots): said where from
  : settings && settings.potsFrom && settings.potsFrom.from ? 'what you hold, ' + potsFromWords(settings.potsFrom).said : 'the plan\'s own figures');

/** The other amounts the Review runs, in its order, as shares of the plan's income changed (percent). */
export const AMOUNT_STEPS = Object.freeze([-10, 10, -20, 20]);

/**
 * The From here box and settings the Review runs: today's figures, the years left, the plan's own steps. `start` is
 * tryStartOf's; `planOf(settings)` builds the engine's plan on the day (FromHere.fromHereStartOf, as the From here tab).
 */
export function reviewRunsOf(s, start, planOf) {
  const at = fromHereStartOf(s, start, planOf);
  const box = { way: s.strategyId || 'pots-and-valves', pot: start && start.pot != null ? +start.pot : 0, isa: start ? +start.isa || 0 : 0, years: Math.max(1, Math.min(45, Math.round(+at.yearsLeft || 1))), lived: at.lived, mode: 'steps', today: at.today };
  return { box, settings: fromHereSettingsOf(s, box) };
}

export function runnersOf(d) {
  const run = async (settings, extra = {}) => {
    try { return await d.runInWorker('strategy', { settings, strategyId: settings.strategyId, essentialsAnnual: undefined, ...extra }); }
    catch (e) {
      console.warn('engine worker unavailable, running inline', e);
      const p = extra.now ? enginePlanOf({ settings, now: extra.now }) : d.strategyPlanFor(settings);
      return { p, r: d.stressTestStrategy(settings.strategyId, p) };
    }
  };
  const runRow = async (plan, today, row, settings) => {
    try { return await d.runInWorker('stressRow', { plan, today, row, settings, weighted: false }); }
    catch (e) { const m = await import('../answers/plan/stressPanelRun.js'); return m.runStressRow(plan, { today, row, settings, weighted: false }); }
  };
  return { run, runRow };
}

/** The chance at a share `f` of the plan's income, on the copy `c`; a share already run is read back, never run twice. */
export function chanceAtOf(points, run, c) {
  return async (f) => {
    const hit = points.find((x) => Math.abs(x.f - f) < 1e-9);
    if (hit) return hit.chance;
    const res = await run(scaleIncomeOf(c, f));
    const dd = fromHereOf(res.r, res.p);
    const ch = dd ? dd.chance : 0;
    points.push({ f, chance: ch });
    return ch;
  };
}

const isLockedPlan = (sc) => !!(sc && sc.decisionTool && sc.decisionTool.settings && sc.decisionTool.settings.locked);

/**
 * The figure the plan was locked with, from a plan document: the one carried from the lock (`atLock`, kept by a document
 * written again after a change of the way of drawing or the mix, 7.19.0), else the document's own test, from its starting
 * figures. { chance, on, one } or null.
 */
export function atLockOf(doc) {
  if (!doc || typeof doc !== 'object') return null;
  if (doc.atLock && Number.isFinite(+doc.atLock.chance)) return { chance: +doc.atLock.chance, on: String(doc.atLock.on || '').slice(0, 10), one: !!doc.atLock.one };
  const r = doc.strategy && doc.strategy.r;
  return r && r.ruin ? { chance: headlineChanceOf(r), on: String(doc.lockedAt || '').slice(0, 10), one: futureCountOf(r) === 1 } : null;
}

/** The same figure when the plan was locked (atLockOf its document). Null on a plan not locked. */
export function lockCompareOf(sc) {
  return isLockedPlan(sc) ? atLockOf(sc.planDocument) : null;
}

/**
 * The figure on the day of the latest change of the way of drawing or the mix (7.19.0): the test from that day's figures with
 * the change, as the step showed it before "Change it" was pressed (kept with the log entry). { chance, on, one } or null.
 */
export function changeCompareOf(sc) {
  const last = isLockedPlan(sc) ? latestChangeOf(sc) : null;
  const t = last && last.tested && last.tested.now;
  return t && Number.isFinite(+t.chance) ? { chance: +t.chance, on: String(last.at || '').slice(0, 10), one: !!t.one } : null;
}

/**
 * The same figure at the record before the latest (today's figures are the latest), from that record's pots and day. Only on
 * a locked plan with two records or more (an unlocked plan's test starts from its own figures, not its records). Null else,
 * or when the run gives nothing.
 */
export async function recordBeforeOf(sc, plans, box, run) {
  const entries = potEntriesOf(historyAscending(sc));
  if (!isLockedPlan(sc) || entries.length < 2) return null;
  const e0 = entries[entries.length - 2];
  const then = new Date(+e0.month.slice(0, 4), +e0.month.slice(5, 7) - 1, 15, 12, 0, 0, 0);
  const ctx0 = contextFor(sc, { now: then, plans });
  const s0 = lastsInputOf(sc, ctx0).settings;
  const r0 = reviewRunsOf(s0, { pot: e0.pension, isa: e0.isa != null ? e0.isa : box.isa, rec: { pension: { month: e0.month } } }, (x) => enginePlanOf({ settings: x, now: then.toISOString() }));
  const res = await run(r0.settings, { now: then.toISOString() });
  const dd = fromHereOf(res.r, res.p);
  return dd ? { chance: dd.chance, month: e0.month } : null;
}

/**
 * The most the plan's income can be at each level of sureness: a halving search over the points already run (so the answer
 * depends only on which shares were run before it: both pages run the same ones first). `onStep(levels)` after each level;
 * `alive()` false stops it. Returns the levels, or null when stopped.
 */
export async function levelsOf(points, chanceAt, { alive = () => true, onStep = null } = {}) {
  const levels = levelsWorking();
  if (onStep) onStep(levels);
  for (const lv of levels) {
    for (let k = 0; k < 10; k++) {
      const step = levelSearch(points, lv.need);
      if (step.done) { lv.f = step.f; lv.below = !!step.below; lv.above = !!step.above; break; }
      await chanceAt(step.next);
      if (!alive()) return null;
    }
    if (lv.f == null && !lv.below) { const st = levelSearch(points, lv.need, { tol: 0.1 }); lv.f = st.done ? st.f : null; lv.below = !!st.below; }
    // what the search shows: the share found reaches the level, and the next share tried above it does not (7.18.0)
    if (lv.f != null && !lv.above) { const up = points.filter((x) => x.f > lv.f + 1e-9 && x.chance < lv.need * 5 - 1e-9).map((x) => x.f); lv.fail = up.length ? Math.min(...up) : null; }
    if (onStep) onStep(levels);
  }
  return levels;
}
