/**
 * The Review on the page (7.14.0; index.html installs it the way it installs "From here"): the plan read, the page drawn at
 * once from what needs no run, then the runs one after another through the engine worker, each filling its section as it
 * finishes. Every run is a run the planner already makes: the worker's `strategy` job on a what-if copy of the plan's
 * settings (services/FromHere.js fromHereSettingsOf / scaleIncomeOf, the copy "From here" runs), its `stressRow` job (the
 * rows of "Try the bad years", on the same copy), its `saver` job (the Accumulation answer) and its `household` job. No new
 * engine arithmetic, and nothing is saved: the page only reads.
 *
 *   installReview(win, doc, deps)   window.loadReviewUI, reviewGo, reviewPrint, reviewCopy
 *   reviewRunsOf(s, p0, start)      the From here box and settings the Review runs (the same as From here in "the plan's own
 *                                   steps" mode, opened on the plan: tests/review.test.js holds the two together)
 *
 * deps (the page's own): flushSettings, getActiveScenarioAsync, listScenariosAsync, todayOf, strategyPlanFor, runInWorker,
 * stressTestStrategy, names (strategy id → name), switchToTab, showToast, saverRun(inputs, env)
 */
import { fromHereSettingsOf, fromHereOf, scaleIncomeOf, fromHereStartOf, FROM_HERE_STEPS } from '../services/FromHere.js';
import { headlineChanceOf } from '../services/FutureTiming.js';
import { reviewBaseOf, levelSearch, LONGER_YEARS, SPEND_LESS, SPEND_MORE, SAVER_MORE_MONTHLY } from '../services/Review.js';
import { potEntriesOf } from '../services/WhatsChanged.js';
import { historyAscending, effectiveStressSettings } from '../services/PlanReading.js';
import { DECISION_ASSUMED_CPI } from '../services/InflationModel.js';
import { contextFor } from '../reading/context.js';
import { lastsInputOf, enginePlanOf } from '../reading/gather.js';
import { tryStartOf } from '../reading/tryStart.js';
import { incomeStepsOf } from '../reading/income.js';
import { dayKeyOf } from '../reading/clock.js';
import { missingWords } from './draftPlanLine.js';
import { incomeLayersRows } from './incomeLayersGraphic.js';
import { reviewHtml, levelsWorking } from './reviewView.js';
import { entriesOf } from './homeBannerUi.js';
import { saverVerdictOf } from '../answers/plan/saving.js';
import { SAVER_ENV } from './saverAnswerUi.js';
import { householdVerdictHtml } from './householdView.js';
import { householdNamesOf } from '../answers/plan/householdRun.js';
import { FALL_AT_START, LOWER_RETURNS_PCT, PRICES_FASTER } from '../answers/plan/stressPanel.js';
import { lifeTimelineOf } from '../services/LifeTimeline.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plainOf = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/\s+/g, ' ').trim();

/**
 * The From here box and settings the Review runs: today's figures, the years left, the plan's own steps. `start` is
 * tryStartOf's; `planOf(settings)` builds the engine's plan on the day (FromHere.fromHereStartOf, as the From here tab).
 */
export function reviewRunsOf(s, start, planOf) {
  const at = fromHereStartOf(s, start, planOf);
  const box = { way: s.strategyId || 'pots-and-valves', pot: start && start.pot != null ? +start.pot : 0, isa: start ? +start.isa || 0 : 0, years: Math.max(1, Math.min(45, Math.round(+at.yearsLeft || 1))), lived: at.lived, mode: 'steps', today: at.today };
  return { box, settings: fromHereSettingsOf(s, box) };
}

/** Where today's figures come from, said beside the chance. */
const lastsFromWords = (start) => (start && start.rec ? 'your record for ' + start.rec.pension.month : 'the plan\'s own figures');

export function installReview(win, doc, deps) {
  const d = deps || {};
  const $ = (id) => doc.getElementById(id);
  let rv = null;
  let token = null;
  const paint = () => { const el = $('reviewBody'); if (el && rv) el.innerHTML = reviewHtml(rv); };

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

  win.reviewGo = (tab, sub) => {
    if (tab === 'stress' && sub === 'fromhere' && typeof win.openFromHere === 'function') { win.openFromHere({ mode: 'steps' }); return; }
    d.switchToTab(tab);
    if (!sub) { win.scrollTo({ top: 0 }); return; }
    win.setTimeout(() => {
      if (tab === 'strategies' && typeof win.showStrategyPage === 'function') { win.showStrategyPage(sub); win.scrollTo({ top: 0 }); return; }
      const sel = tab === 'decision' ? '.sub-tab[data-decisiontab="' + sub + '"]' : '.sub-tab[data-stresstab="' + sub + '"]';
      const t = doc.querySelector(sel);
      if (t && !t.classList.contains('active')) t.click();
      win.scrollTo({ top: 0 });
    }, 300);
  };
  win.reviewPrint = () => {
    const body = doc.body;
    const opened = [...doc.querySelectorAll('#reviewBody details:not([open])')];
    opened.forEach((x) => x.setAttribute('open', ''));
    body.classList.add('rv-print');
    const done = () => { body.classList.remove('rv-print'); opened.forEach((x) => x.removeAttribute('open')); win.removeEventListener('afterprint', done); };
    win.addEventListener('afterprint', done);
    try { win.print(); } catch (e) { done(); }
  };
  /** Every section's sentence and figures as plain text: the page's own words, without the charts, buttons and links. */
  win.reviewCopy = async () => {
    const el = $('reviewBody');
    if (!el) return;
    const copy = el.cloneNode(true);
    copy.querySelectorAll('svg, button, .rv-go, .rv-noprint, .rv-working').forEach((x) => x.remove());
    const lines = [];
    copy.querySelectorAll('h2, h3, p, li, tr, summary').forEach((x) => {
      if (x.closest('tr') && x.tagName !== 'TR') return;
      const t = x.tagName === 'TR' ? [...x.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ') : x.textContent.replace(/\s+/g, ' ').trim();
      if (!t) return;
      lines.push(x.tagName === 'H2' ? '\n' + t.toUpperCase() : x.tagName === 'LI' ? '- ' + t : t);
    });
    const text = lines.join('\n').trim() + '\n';
    try { await win.navigator.clipboard.writeText(text); if (d.showToast) d.showToast('The Review is copied as text.', 'success'); }
    catch (e) {
      // no clipboard (an old browser, or not allowed): the text in a box to copy by hand
      const box = doc.createElement('textarea'); box.value = text; box.setAttribute('readonly', ''); box.style.cssText = 'width:100%;height:240px;margin-top:10px;';
      el.prepend(box); box.select();
      if (d.showToast) d.showToast('Select the text in the box and copy it.', 'info');
    }
  };

  win.loadReviewUI = async function () {
    const el = $('reviewBody');
    if (!el) return;
    const my = {}; token = my;
    const alive = () => token === my;
    el.innerHTML = '<div class="loading"><div class="spinner"></div>Reading your plan…</div>';
    try {
      await win._marketReady; await d.flushSettings();
      const [sc, plans] = await Promise.all([d.getActiveScenarioAsync().catch(() => null), d.listScenariosAsync().catch(() => [])]);
      if (!alive()) return;
      if (!sc) { el.innerHTML = '<div class="alert alert-info">Open a plan first.</div>'; return; }
      const ctx = contextFor(sc, { now: d.todayOf(), plans });
      const today = ctx.today;
      const s = lastsInputOf(sc, ctx).settings;
      const names = d.names || {};
      const missing = missingWords(s);
      if (missing) { rv = { name: (sc.planDetails && sc.planDetails.name) || '', today, missing }; paint(); return; }
      // a plan still saving: what goes in each month, as the Accumulation answer reads it
      const entries = entriesOf(plans, ctx.now);
      const v = (() => { try { return saverVerdictOf(entries, sc.id, { today }); } catch { return null; } })();
      const base = reviewBaseOf(sc, ctx, { settings: s, saver: v && v.ok ? v.now : null, strategyName: names[s.strategyId || 'pots-and-valves'] || null });
      let steps = null; try { steps = incomeStepsOf(sc, ctx); } catch { steps = null; }
      const stepsWords = steps && Array.isArray(steps.steps) ? steps.steps.map((st) => (st.fromAge != null ? 'from age ' + st.fromAge + ': ' : '') + pounds(st.monthAfterTax) + ' a month after tax') : [];
      const start = tryStartOf(sc, { today: dayKeyOf(ctx.now) });
      const { box, settings: c } = reviewRunsOf(s, start, d.strategyPlanFor);
      const ladder = FROM_HERE_STEPS.map((pc) => ({ pc, chance: null }));
      const saverWanted = !!(v && v.ok && typeof d.saverRun === 'function');
      // the life timeline, compact (7.17.0): read from the plan where its test reads it; no run
      let timeline = null;
      try {
        const pp = ctx.partnerPlan ? ((plans || []).find((x) => x && x.id === ctx.partnerPlan.id) || ctx.partnerPlan) : null;
        timeline = lifeTimelineOf(sc, { now: ctx.now, settings: s, partner: pp ? { plan: pp, settings: effectiveStressSettings(pp, { now: ctx.now }) } : null });
      } catch (e) { console.warn('review: the timeline', e); timeline = null; }
      rv = { ...base, names, stepsWords, timeline, lastsState: 'working', lastsFrom: lastsFromWords(start), ladder, levels: levelsWorking(), hurts: [], choices: [], compare: null, saverWanted };
      paint();

      // 4: the one test from today's figures, the plan's own steps for the years left
      const one = await run(c);
      if (!alive()) return;
      const lasts = fromHereOf(one.r, one.p);
      if (!lasts) { rv.lastsState = 'failed'; rv.lastsWhy = (one.r && one.r.reason) || 'The test could not run on these figures.'; rv.ladder = null; rv.levels = null; paint(); return; }
      rv.lasts = lasts; rv.lastsState = 'done';
      // a plan still saving: the pots its drawing years start from, read off the run's own plan (never worked out again here)
      if (base.phase === 'saving' && one.p) rv.lastsStart = { total: Math.round((+one.p.pot || 0) + (+one.p.isa || 0)), lives: !!one.p.stopLives };
      let layers = []; try { layers = incomeLayersRows(one.r, one.p); } catch { layers = []; }
      rv.outcomes = { wealth: one.r.cones && one.r.cones.wealth, startAge: lasts.startAge, layers };
      ladder.find((x) => x.pc === 0).chance = lasts.chance;
      // the same figure when the plan was locked (its document's own test, from its starting figures)
      const docR = sc.planDocument && sc.planDocument.strategy && sc.planDocument.strategy.r;
      const isLockedPlan = !!(sc.decisionTool && sc.decisionTool.settings && sc.decisionTool.settings.locked);
      rv.compare = { lock: isLockedPlan && docR && docR.ruin ? { chance: headlineChanceOf(docR), on: String(sc.planDocument.lockedAt || '').slice(0, 10) } : null, record: null };
      paint();

      // 4: a plan still saving — the Accumulation answer (question B on the plan's figures), which leads In short and Will it last?
      let saverEnv = null, baseS = null;
      if (saverWanted) {
        try {
          saverEnv = { today, ...SAVER_ENV, ...(v.env || {}) };
          const result = await d.saverRun(v.inputs, saverEnv);
          if (!alive()) return;
          const w = result && result.verdict && typeof result.verdict.weighted === 'number' ? result.verdict.weighted : null;
          baseS = w == null ? null : (w <= 1 ? w * 100 : w);
          const n = v.notes || {};
          rv.saverTest = baseS == null ? null : { chance: baseS, band: result.verdict.band || null, aim: n.aimMonthly, age: n.stopAge };
        } catch (e) { console.warn('review: the saver run', e); rv.saverTest = null; }
        paint();
      }

      const points = [{ f: 1, chance: lasts.chance }];
      const chanceAt = async (f) => {
        const hit = points.find((x) => Math.abs(x.f - f) < 1e-9);
        if (hit) return hit.chance;
        const res = await run(scaleIncomeOf(c, f));
        const dd = fromHereOf(res.r, res.p);
        const ch = dd ? dd.chance : 0;
        points.push({ f, chance: ch });
        return ch;
      };
      // 5: other amounts (−10%, +10%, −20%, +20%), as "From here" runs them in "the plan's own steps"
      for (const pc of [-10, 10, -20, 20]) {
        const ch = await chanceAt(1 + pc / 100);
        if (!alive()) return;
        ladder.find((x) => x.pc === pc).chance = ch; paint();
      }
      // 7: what each choice does — 10% less, 10% more (the ladder's own rows) and no rise this year
      const thisTY = (() => { const k = sc.decisionTool && isObj(sc.decisionTool.taxYears) ? sc.decisionTool.taxYears : {}; const y = today.slice(5, 7) >= '04' ? +today.slice(0, 4) : +today.slice(0, 4) - 1; const key = String(y % 100).padStart(2, '0') + '/' + String((y + 1) % 100).padStart(2, '0'); return { cpi: +(k[key] && k[key].cpi) || 0, label: y + '/' + String((y + 1) % 100).padStart(2, '0') }; })();
      const cpi = thisTY.cpi > 0 ? thisTY.cpi : DECISION_ASSUMED_CPI;
      const fNoRise = Math.round((1 / (1 + cpi)) * 10000) / 10000;
      // a plan still saving draws nothing yet: its rows run on the drawing years, from the stop, and "no rise this year" is not one
      const saving = base.phase === 'saving';
      const fromWhen = saving ? 'from when you stop work' : 'from today';
      rv.choices = [
        { id: 'less', title: 'Spending 10% less', what: 'Every year\'s income 10% lower, ' + fromWhen + '.', base: lasts.chance, chance: points.find((x) => Math.abs(x.f - SPEND_LESS) < 1e-9)?.chance ?? null },
        ...(saving ? [] : [{ id: 'norise', title: 'No rise this year', what: 'Your income does not rise with prices this year, so every later year is about ' + (Math.round(cpi * 1000) / 10) + '% lower in today\'s money (' + (thisTY.cpi > 0 ? 'the price rise you entered for ' + thisTY.label : 'the plan\'s assumed ' + (Math.round(cpi * 1000) / 10) + '% a year') + ').', base: lasts.chance, chance: null }]),
        { id: 'more', title: 'Spending 10% more', what: 'Every year\'s income 10% higher, ' + fromWhen + '.', base: lasts.chance, chance: points.find((x) => Math.abs(x.f - SPEND_MORE) < 1e-9)?.chance ?? null }
      ];
      paint();
      if (!saving) {
        rv.choices.find((x) => x.id === 'norise').chance = await chanceAt(fNoRise);
        if (!alive()) return;
        paint();
      }

      // 7: what would hurt — the rows "Try the bad years" runs, on the same copy from today's figures; and five years longer
      const rowIds = ['asPlanned', 'fall', 'lower', 'prices'];
      const rowRes = {};
      for (const id of rowIds) {
        try { rowRes[id] = await runRow(sc, today, id, c); } catch (e) { rowRes[id] = { na: 'failed' }; }
        if (!alive()) return;
      }
      const asP = rowRes.asPlanned && rowRes.asPlanned.a ? rowRes.asPlanned.a.chancePct : null;
      const rowOf = (id, title, what) => { const r = rowRes[id]; return r && !r.na && r.a && asP != null ? { id, title, what, chance: r.a.chancePct, base: asP } : { id, title, what, na: (r && r.na) || 'failed' }; };
      rv.hurts = [
        rowOf('fall', 'A fall at the start', 'Shares lose at least ' + Math.round(FALL_AT_START * 100) + '% of their value, after rising prices, ' + (saving ? 'in the first year the money is drawn on.' : 'in the coming year.')),
        rowOf('lower', 'Lower returns', 'Everything held in funds and cash grows by ' + LOWER_RETURNS_PCT + '% a year less, after rising prices.'),
        rowOf('prices', 'Prices rising faster', 'Prices rise ' + Math.round(PRICES_FASTER * 100) + '% a year faster in every future; fixed sums and capped pensions fall behind.')
      ];
      const lockedOut = rv.hurts.some((x) => x.na === 'lockedLadder');
      if (lockedOut) rv.hurtsNote = 'A locked ladder\'s gilts were bought at the day\'s prices and pay fixed sums, so the market rows are not tried on it.';
      const longerYears = box.lived + box.years + LONGER_YEARS;
      const longer = { id: 'longer', title: 'Living five years longer', what: 'The money has to last to age ' + (lasts.endAge + LONGER_YEARS) + ' instead of ' + lasts.endAge + '.', base: lasts.chance, chance: null };
      if (longerYears <= 45) rv.hurts.push(longer); else longer.na = 'tooLong';
      paint();
      if (!longer.na) {
        const res = await run(fromHereSettingsOf(s, { ...box, years: box.years + LONGER_YEARS }));
        if (!alive()) return;
        const dd = fromHereOf(res.r, res.p);
        longer.chance = dd ? dd.chance : null; if (!dd) longer.na = 'failed';
        paint();
      }

      // 4: the same figure at the record before the latest (today's figures are the latest), from that record's pots and day
      const entriesRec = potEntriesOf(historyAscending(sc));
      if (isLockedPlan && entriesRec.length >= 2) {
        try {
          const e0 = entriesRec[entriesRec.length - 2];
          const then = new Date(+e0.month.slice(0, 4), +e0.month.slice(5, 7) - 1, 15, 12, 0, 0, 0);
          const ctx0 = contextFor(sc, { now: then, plans });
          const s0 = lastsInputOf(sc, ctx0).settings;
          const r0 = reviewRunsOf(s0, { pot: e0.pension, isa: e0.isa != null ? e0.isa : box.isa, rec: { pension: { month: e0.month } } }, (x) => enginePlanOf({ settings: x, now: then.toISOString() }));
          const res = await run(r0.settings, { now: then.toISOString() });
          if (!alive()) return;
          const dd = fromHereOf(res.r, res.p);
          if (dd) { rv.compare.record = { chance: dd.chance, month: e0.month }; paint(); }
        } catch (e) { console.warn('review: the record before', e); }
      }

      // 7: a plan still saving — two choices on its own test (working one more year, paying in more)
      if (saverWanted && baseS != null) {
        try {
          const env = saverEnv;
          {
            const pct = (x) => (x <= 1 ? x * 100 : x);
            const stopAge = v.inputs.stop && v.inputs.stop.age;
            const later = { group: 'saver', id: 'later', title: 'Working one more year', what: 'You stop work at ' + (stopAge + 1) + ' instead of ' + stopAge + '.', base: baseS, chance: null };
            const pay = v.inputs.you && v.inputs.you.payIn;
            const more = pay && (pay.kind === 'total' || pay.kind === 'split') ? { group: 'saver', id: 'payMore', title: 'Paying in ' + pounds(SAVER_MORE_MONTHLY) + ' a month more', what: pounds(SAVER_MORE_MONTHLY) + ' a month more into your pension until you stop.', base: baseS, chance: null } : null;
            rv.choices.push(later); if (more) rv.choices.push(more);
            paint();
            const r1 = await d.saverRun({ ...v.inputs, stop: { ...v.inputs.stop, age: stopAge + 1 } }, env);
            if (!alive()) return;
            later.chance = r1 && r1.verdict && typeof r1.verdict.weighted === 'number' ? pct(r1.verdict.weighted) : null; if (later.chance == null) later.na = 'failed';
            paint();
            if (more) {
              const payIn = pay.kind === 'total' ? { ...pay, total: (+pay.total || 0) + SAVER_MORE_MONTHLY } : { ...pay, own: (+pay.own || 0) + SAVER_MORE_MONTHLY };
              const r2 = await d.saverRun({ ...v.inputs, you: { ...v.inputs.you, payIn } }, env);
              if (!alive()) return;
              more.chance = r2 && r2.verdict && typeof r2.verdict.weighted === 'number' ? pct(r2.verdict.weighted) : null; if (more.chance == null) more.na = 'failed';
              paint();
            }
          }
        } catch (e) { console.warn('review: the saver run', e); }
      }

      // 4: a plan linked to a partner's — one line, the Household tab's own verdict
      if (ctx.partnerPlan) {
        try {
          const partner = (plans || []).find((x) => x && x.id === ctx.partnerPlan.id) || ctx.partnerPlan;
          const res = await d.runInWorker('household', { plan: sc, partner, today, limit: null });
          if (!alive()) return;
          if (res && res.ok) {
            const nm = householdNamesOf(sc, partner, ctx.now);
            const html = householdVerdictHtml(res.own.combined, { ownName: nm.a, pName: nm.b, setA: effectiveStressSettings(sc, { now: ctx.now }), setB: effectiveStressSettings(partner, { now: ctx.now }), offsets: res.offsets, now: ctx.now, lasts: res.lasts || null });
            const text = plainOf(html);
            if (text) { rv.household = { text }; paint(); }
          }
        } catch (e) { console.warn('review: the household check', e); }
      }

      // 5: the most the plan's income can be at each level of sureness (a halving search over the same copy)
      const levels = levelsWorking();
      rv.levels = levels; paint();
      for (const lv of levels) {
        for (let k = 0; k < 10; k++) {
          const step = levelSearch(points, lv.need);
          if (step.done) { lv.f = step.f; lv.below = !!step.below; lv.above = !!step.above; break; }
          await chanceAt(step.next);
          if (!alive()) return;
        }
        if (lv.f == null && !lv.below) { const st = levelSearch(points, lv.need, { tol: 0.1 }); lv.f = st.done ? st.f : null; lv.below = !!st.below; }
        paint();
      }
    } catch (e) {
      if (!alive()) return;
      console.error('Review error:', e);
      el.innerHTML = '<div class="alert alert-warning">' + esc('The Review could not be read: ' + (e && e.message ? e.message : e)) + '</div>';
    }
  };
  // a test hook: the review as data
  win._reviewState = () => rv;
}

