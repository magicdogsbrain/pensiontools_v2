/**
 * This period on the Decision Tool's entry page (7.18.0; index.html installs it as it installs the Review): drawn at once from
 * what needs no run (services/Review.js reviewBaseOf), then the runs one after another through the engine worker, each filling
 * its part as it finishes. The runs are the Review's own, in the Review's order up to the levels (src/ui/periodRuns.js), so
 * every figure is the figure the Review gives for the same plan on the same day: its test today is the one reader every page uses
 * (src/reading/testToday.js, 7.35.0), on what is held where the Review's is, and so is the record before. It reads only: nothing is saved, and the
 * month's own figures are never touched. The runs stop when the page is left (another tab, another plan) or drawn again.
 *
 *   installThisPeriod(win, doc, deps)   window.loadThisPeriodUI, window._thisPeriodState (a test hook), window._thisPeriodBand
 *
 * deps (the page's own): getActiveScenarioAsync, listScenariosAsync, todayOf, strategyPlanFor, runInWorker, stressTestStrategy,
 * names (strategy id → name), onPlan(plan) (told the plan read, before anything is drawn)
 */
import { fromHereOf } from '../services/FromHere.js';
import { reviewBaseOf, noRiseOf } from '../services/Review.js';
import { periodShown, cutRuleOf, tookOf, tookShareOf, tookPlanAmount, setUpTakeOf } from '../services/ThisPeriod.js';
import { potEntriesOf } from '../services/WhatsChanged.js';
import { historyAscending } from '../services/PlanReading.js';
import { contextFor } from '../reading/context.js';
import { lastsInputOf } from '../reading/gather.js';
import { testTodayOf } from '../reading/testToday.js';
import { getTaxYearFromDate } from '../services/legacyDecision.js';
import { missingWords } from './draftPlanLine.js';
import { thisPeriodHtml } from './thisPeriodView.js';
import { bandWords, levelsWorking } from './reviewView.js';
import { runnersOf, chanceAtOf, lockCompareOf, changeCompareOf, recordBeforeOf, recordBeforeHeldOf, levelsOf, AMOUNT_STEPS, lastsFromWords } from './periodRuns.js';
import { lastsFromOf } from './testTodayView.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function installThisPeriod(win, doc, deps) {
  const d = deps || {};
  const { run } = runnersOf(d);
  let tp = null;
  let token = null;
  const $ = (id) => doc.getElementById(id);
  const hide = (el) => { el.innerHTML = ''; el.hidden = true; };

  win.loadThisPeriodUI = async function () {
    const el = $('thisPeriod');
    if (!el) return;
    const my = {}; token = my;
    // stopped when drawn again, or when the page puts it away (another plan opened: window.stopThisPeriodUI)
    const alive = () => token === my;
    const paint = () => { if (token === my) { el.hidden = false; el.innerHTML = thisPeriodHtml(tp); } };
    try {
      await win._marketReady;
      const [sc, plans] = await Promise.all([d.getActiveScenarioAsync().catch(() => null), d.listScenariosAsync().catch(() => [])]);
      if (token !== my) return;
      win._thisPeriodBand = null;
      if (typeof d.onPlan === 'function') d.onPlan(sc);   // the plan open, for the month card's put-away notes
      if (!sc) { hide(el); return; }
      const ctx = contextFor(sc, { now: d.todayOf(), plans });
      const today = ctx.today;
      const s = lastsInputOf(sc, ctx).settings;
      if (missingWords(s)) { hide(el); return; }
      const names = d.names || {};
      const base = reviewBaseOf(sc, ctx, { settings: s, strategyName: names[s.strategyId || 'pots-and-valves'] || null });
      if (!periodShown(base)) { hide(el); return; }
      // the where-you-are strip on this page leaves out what this block says of the pots against the plan's range
      win._thisPeriodBand = bandWords(base.band) ? { id: sc.id } : null;
      const entries = potEntriesOf(historyAscending(sc));
      // the test today: the Review's own reader (src/reading/testToday.js), so this block and the Review give one count, on what
      // is held where the Review's is
      const T = testTodayOf(sc, ctx, { planOf: d.strategyPlanFor });
      const start = T.tried;
      const { box, run: c } = T;
      const Hd = T.held ? T.held.held : null;
      const runT = (x, extra = {}) => run(x, { ...(Hd ? { held: Hd } : {}), ...extra });
      const locked = !!base.locked;
      tp = {
        base, phase: base.phase, entries: entries.length, latest: entries.length ? entries[entries.length - 1].month : null, latestMonths: entries.length ? entries[entries.length - 1].months : [],
        lastsState: 'working', lastsFrom: T.held ? lastsFromOf(T) : lastsFromWords(start, s), onHeld: !!T.held,
        noRise: noRiseOf(sc, today), cut: cutRuleOf(s), took: tookOf(historyAscending(sc), sc), setUp: setUpTakeOf(sc, getTaxYearFromDate(String(today).slice(0, 7))), points: [], levels: levelsWorking(),
        compare: { lock: null, record: null, recordState: locked && entries.length >= 2 ? 'working' : null }
      };
      paint();

      // the one test from today's figures, the plan's own steps for the years left (the Review's first run)
      const one = await runT(c);
      if (!alive()) return;
      const lasts = fromHereOf(one.r, one.p);
      if (!lasts) { tp.lastsState = 'failed'; tp.lastsWhy = (one.r && one.r.reason) || 'The test could not run on these figures.'; paint(); return; }
      tp.lasts = lasts; tp.lastsState = 'done';
      tp.compare.lock = lockCompareOf(sc);
      tp.compare.change = changeCompareOf(sc);   // 7.19.0: the figure on the day of the latest change of the way or the mix
      const points = tp.points; points.push({ f: 1, chance: lasts.chance });
      paint();
      const chanceAt = chanceAtOf(points, runT, c);
      // the shares the Review runs before its levels, in its order: −10%, +10%, −20%, +20%, then this year's rise skipped
      for (const pc of AMOUNT_STEPS) { await chanceAt(1 + pc / 100); if (!alive()) return; paint(); }
      await chanceAt(tp.noRise.f); if (!alive()) return; paint();
      // the same figure at the record before the latest
      try { tp.compare.record = T.held ? await recordBeforeHeldOf(sc, plans, run) : await recordBeforeOf(sc, plans, box, run); } catch (e) { console.warn('this period: the record before', e); }
      if (!alive()) return;
      tp.compare.recordState = 'done'; paint();
      // the most each level pays (the Review's search over the same points)
      const levels = await levelsOf(points, chanceAt, { alive, onStep: (lv) => { tp.levels = lv; paint(); } });
      if (!levels) return;
      // the way's own cut at its stated size, run after the levels so it never moves them
      if (tp.cut) { await chanceAt(Math.round((1 - tp.cut.pct / 100) * 10000) / 10000); if (!alive()) return; paint(); }
      // what the latest record took, kept up every year: one more run, unless a share already run is within 1% of it
      // (F1) what this tax year was set up to take, when it is a figure of the person's own: one more run the same way
      if (tp.setUp) { await chanceAt(tookShareOf(tp.setUp, points)); if (!alive()) return; paint(); }
      if (tp.took && !tookPlanAmount(tp.took)) { await chanceAt(tookShareOf(tp.took, points)); if (!alive()) return; paint(); }
    } catch (e) {
      if (token !== my) return;
      console.error('This period error:', e);
      el.hidden = false;
      el.innerHTML = '<div class="alert alert-warning">' + esc('This period could not be read: ' + (e && e.message ? e.message : e)) + '</div>';
    }
  };
  win.stopThisPeriodUI = () => { token = null; tp = null; win._thisPeriodBand = null; if (typeof d.onPlan === 'function') d.onPlan(null); };
  win._thisPeriodState = () => tp;
}
