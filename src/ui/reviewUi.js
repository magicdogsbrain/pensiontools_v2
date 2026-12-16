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
import { fromHereSettingsOf, fromHereOf, FROM_HERE_STEPS } from '../services/FromHere.js';
import { reviewBaseOf, noRiseOf, LONGER_YEARS, SPEND_LESS, SPEND_MORE, SAVER_MORE_MONTHLY } from '../services/Review.js';
import { effectiveStressSettings } from '../services/PlanReading.js';
import { contextFor } from '../reading/context.js';
import { lastsInputOf } from '../reading/gather.js';
import { reviewRunsOf, runnersOf, chanceAtOf, lockCompareOf, changeCompareOf, recordBeforeOf, levelsOf, AMOUNT_STEPS, lastsFromWords } from './periodRuns.js';
import { tryStartOf } from '../reading/tryStart.js';
import { incomeStepsOf } from '../reading/income.js';
import { dayKeyOf } from '../reading/clock.js';
import { missingWords } from './draftPlanLine.js';
import { incomeLayersRows } from './incomeLayersGraphic.js';
import { reviewHtml, levelsWorking, noRiseWords } from './reviewView.js';
import { entriesOf } from './homeBannerUi.js';
import { saverVerdictOf } from '../answers/plan/saving.js';
import { SAVER_ENV } from './saverAnswerUi.js';
import { householdVerdictHtml } from './householdView.js';
import { householdNamesOf } from '../answers/plan/householdRun.js';
import { FALL_AT_START, LOWER_RETURNS_PCT, PRICES_FASTER } from '../answers/plan/stressPanel.js';
import { lifeTimelineOf } from '../services/LifeTimeline.js';
import { heldVsPlanFor } from './heldVsPlan.js';
import { heldTestInputOf, heldTestOf, runHeldTest, heldLastsOf, takeBasisOf, takeDrawOf, prescribedOf, runSide, blockOf, TRY_FALLS, TRY_FROM } from './heldTest.js';
import { OTHER_AS, OTHER_AS_DEFAULT } from '../services/HeldForTest.js';
import { takingCheckOf, takingShapeOf } from '../services/TakingNow.js';
import { PLAN_LOCKED_CODE, PLAN_CLOSED_MESSAGE } from '../services/LockedPlanGuard.js';
import { takeKeptNote, TAKE_STOPPED, TAKE_SAVE_FAILED, TAKE_WORKING, FALL_WORKING } from './reviewView.js';

/** (7.30.0) A keep or a stop that did not go through, in plain words: a closed plan says so; anything else, never the error's text. */
const takeFailedWords = (e) => (e && e.code === PLAN_LOCKED_CODE && e.closed ? PLAN_CLOSED_MESSAGE : TAKE_SAVE_FAILED);
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plainOf = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/\s+/g, ' ').trim();

/** The From here box and settings the Review runs (src/ui/periodRuns.js, shared with This period on the Decision Tool). */
export { reviewRunsOf };

/** Where today's figures come from, said beside the chance. */

export function installReview(win, doc, deps) {
  const d = deps || {};
  const $ = (id) => doc.getElementById(id);
  let rv = null;
  let token = null;
  // (7.28.0) what the test on what is held needs to run again with another choice for other holdings (in memory only)
  let heldCtx = null;
  let heldAsk = 0;
  // (7.30.0) what is asked of the block beyond what is held: what is taken (kept, or tested and not kept) and a try (in memory)
  let ask = { otherAs: OTHER_AS_DEFAULT, take: null, sale: null };
  let sideRuns = new Map();
  /** What is typed in the take form and the try, and whether they are open, kept across a repaint (the page repaints as runs return). */
  const keepTyped = () => {
    if (!rv) return;
    const v = (id) => { const x = $(id); return x ? x.value : undefined; };
    if (rv.take && $('rvTakeBox')) {
      rv.take.open = !!$('rvTakeBox').open;
      if ($('rvTakeMonthly')) rv.take.draft = { monthly: v('rvTakeMonthly'), rises: v('rvTakeRises'), until: v('rvTakeUntil') };
    }
    if (rv.tryFall && $('rvTryBox')) {
      rv.tryFall.open = !!$('rvTryBox').open;
      if ($('rvTryFall')) rv.tryFall.draft = { fall: v('rvTryFall'), from: v('rvTryFrom'), years: v('rvTryYears') };
    }
  };
  const paint = () => {
    const el = $('reviewBody');
    if (!el || !rv) return;
    keepTyped();
    const a = doc.activeElement;
    const focus = a && a.id && el.contains(a) ? { id: a.id, start: a.selectionStart, end: a.selectionEnd } : null;
    el.innerHTML = reviewHtml(rv);
    if (focus) { const b = $(focus.id); if (b) { try { b.focus(); if (focus.start != null && typeof b.setSelectionRange === 'function') b.setSelectionRange(focus.start, focus.end); } catch { /* not a text box */ } } }
  };

  const { run, runRow } = runnersOf(d);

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

  /**
   * (7.28.0) The test on what is held, run (again) in the engine worker on the page's own copy from today's figures, `held`
   * added; the plan's side is the page's own result. A later ask wins; nothing is saved.
   */
  /** (7.30.0) A row's run, once per input on this page (a later choice that needs the same run reads it again). */
  const sideOf = (H, spec) => {
    const key = JSON.stringify(spec);
    if (!sideRuns.has(key)) sideRuns.set(key, runSide(d.runInWorker, H.c, spec).catch((e) => { sideRuns.delete(key); throw e; }));
    return sideRuns.get(key);
  };
  const runHeld = async (otherAs = ask.otherAs) => {
    ask.otherAs = otherAs;
    const H = heldCtx;
    if (!H || !rv) return;
    const my = ++heldAsk;
    const input = heldTestInputOf(H.plan, { heldVsPlan: rv.heldVsPlan, settings: H.settings, phase: H.phase, otherAs, runPlan: H.runPlan });
    const differs = !!(input && input.held);
    const take = ask.take, sale = ask.sale;
    // nothing differs, nothing taken, no try: no block, no job (as 7.28.0)
    if (!differs && !take && !sale) { rv.heldTest = input && input.no ? { state: 'no', no: input.no } : undefined; paint(); return; }
    const was = rv.heldTest;
    const newSale = !!sale && !(was && was.fall && JSON.stringify(was.fall.sale) === JSON.stringify(sale));
    const workingText = differs && !(was && was.state === 'done' && was.held) ? undefined : newSale ? FALL_WORKING : take ? TAKE_WORKING : sale ? FALL_WORKING : undefined;
    rv.heldTest = was && was.state === 'done' ? { ...was, rerunning: true, workingText, takeAsked: !!take, fallAsked: !!sale } : { state: 'working', workingText, takeAsked: !!take, fallAsked: !!sale };
    paint();
    let heldT = null;
    if (differs) {
      try {
        // (7.30.0) run once per input while the take row or the try is asked (they need it beside them); a choice of how
        // other holdings are counted runs again, as 7.28.0
        const hk = 'held:' + JSON.stringify(input.held);
        const res = await (take || sale ? (sideRuns.get(hk) || (sideRuns.set(hk, runHeldTest(d.runInWorker, H.c, input).catch((e) => { sideRuns.delete(hk); throw e; })), sideRuns.get(hk))) : runHeldTest(d.runInWorker, H.c, input).then((r) => { sideRuns.set(hk, Promise.resolve(r)); return r; }));
        if (my !== heldAsk || heldCtx !== H) return;
        const heldLasts = heldLastsOf(res);
        if (!heldLasts) throw new Error('the test on what you hold gave no result');
        heldT = heldTestOf({ lasts: rv.lasts, heldLasts, input, otherAs, assumes: res.r.assumes, firstTaxYear: H.firstTaxYear, hasOther: !!(input.held.outside.own && input.held.outside.own.length) });
      } catch (e) {
        if (my !== heldAsk || heldCtx !== H) return;
        console.warn('review: the test on what you hold', e);
        rv.heldTest = { state: 'failed' };
        paint();
        return;
      }
    }
    // what is taken and the try: each its own row; if the worker cannot run one, the page says nothing new for it
    const B = H.basis;
    const base = differs ? input.held : null;
    const draw = take && B ? takeDrawOf(take, B.factor) : null;
    let K = null, Fa = null;
    if (draw) {
      try { K = { run: await sideOf(H, { held: base, pensionDraw: draw }), said: take, planMonthly: B.planMonthly, factor: B.factor, planFirstTaxYear: H.planFirstTaxYear }; }
      catch (e) { console.warn('review: the test of what you take', e); K = null; }
    }
    if (sale && B) {
      try { Fa = { run: await sideOf(H, { held: { ...(base || H.prescribed), sale }, pensionDraw: K ? draw : null }), sale, rotation: H.settings.strategyId === 'gilt-rotation' }; }
      catch (e) { console.warn('review: the try of a sale after a fall', e); Fa = null; }
    }
    if (my !== heldAsk || heldCtx !== H) return;
    rv.heldTest = !heldT && !K && !Fa ? { state: 'failed', takeAsked: !!take, fallAsked: !!sale } : blockOf({ heldT, lasts: rv.lasts, take: K, fall: Fa, firstTaxYear: H.firstTaxYear, outside: H.prescribed ? H.prescribed.outside : null });
    paint();
  };
  /** The choice of how other holdings are counted: the rows run again; nothing is saved. */
  win.reviewOtherAs = (k) => { if (OTHER_AS.includes(k) && heldCtx) return runHeld(k); return undefined; };

  // ---- 7.30.0: what you take from your pension, and a sale after a fall -----------------------------------------------------
  /** What is typed in the take form, checked against the tax years it may name. */
  const takeTyped = () => {
    keepTyped();
    const D = (rv && rv.take && rv.take.draft) || {};
    const B = heldCtx && heldCtx.basis;
    return takingCheckOf({ monthly: D.monthly, rises: D.rises, untilTaxYear: D.until }, B ? { thisTaxYear: B.thisTaxYear, lastTaxYear: B.lastTaxYear } : {});
  };
  /** "Test this": the rows run with what is typed; nothing is saved. */
  win.reviewTakeTest = () => {
    if (!rv || !rv.take || !heldCtx) return undefined;
    const c = takeTyped();
    if (!c.ok) { rv.take.problems = c.problems; paint(); return undefined; }
    rv.take.problems = null; rv.take.note = null; rv.take.testing = true;
    ask.take = c.said;
    return runHeld();
  };
  /** "Keep this as what I take": written beside the plan (ScenarioRepository.saveActiveTakingNow), then tested. */
  win.reviewTakeKeep = async () => {
    if (!rv || !rv.take || !heldCtx || typeof d.saveTakingNow !== 'function') return;
    const c = takeTyped();
    if (!c.ok) { rv.take.problems = c.problems; paint(); return; }
    rv.take.problems = null;
    const B = heldCtx.basis;
    try {
      const res = await d.saveTakingNow(c.said, { years: { thisTaxYear: B.thisTaxYear, lastTaxYear: B.lastTaxYear } });
      if (!res || !res.ok) { rv.take.problems = (res && res.problems) || null; paint(); return; }
      const kept = takingShapeOf(res.takingNow);
      rv.take.kept = kept; rv.take.mode = 'kept'; rv.take.testing = false; rv.take.open = true;
      rv.take.note = kept ? takeKeptNote(kept.saidOn) : null;
      ask.take = kept ? { monthly: kept.monthly, rises: kept.rises, untilTaxYear: kept.untilTaxYear } : c.said;
    } catch (e) {
      rv.take.note = takeFailedWords(e);
      paint();
      return;
    }
    // the note is said once, by the kept view's own line: not twice
    rv.take.note = null;
    await runHeld();
  };
  /** "Change": the form again, with what is kept in it. */
  win.reviewTakeChange = () => {
    if (!rv || !rv.take || !rv.take.kept) return;
    const k = rv.take.kept;
    rv.take.mode = 'form'; rv.take.open = true; rv.take.note = null;
    rv.take.draft = { monthly: String(k.monthly), rises: k.rises, until: String(k.untilTaxYear) };
    paint();
  };
  /** "Stop using this": what is kept removed (ScenarioRepository.removeActiveTakingNow), the take row gone. */
  win.reviewTakeStop = async () => {
    if (!rv || !rv.take || typeof d.removeTakingNow !== 'function') return;
    try { await d.removeTakingNow(); }
    catch (e) { rv.take.note = takeFailedWords(e); paint(); return; }
    const B = heldCtx && heldCtx.basis;
    rv.take.kept = null; rv.take.mode = 'form'; rv.take.testing = false; rv.take.problems = null;
    rv.take.draft = { monthly: B ? B.fill : '', rises: 'prices', until: B ? String(B.thisTaxYear) : '' };
    rv.take.note = TAKE_STOPPED;
    ask.take = null;
    await runHeld();
  };
  /** "Try it": a sale after a fall, as a try: in memory only, gone when the page is left. */
  win.reviewTryFall = () => {
    if (!rv || !rv.tryFall || !heldCtx) return undefined;
    keepTyped();
    const D = rv.tryFall.draft || {};
    const fall = +D.fall, lastYears = +D.years, from = D.from === 'start' ? 'start' : 'high';
    if (!TRY_FALLS.includes(fall) || !rv.tryFall.years.includes(lastYears)) return undefined;
    ask.sale = { from, fall, lastYears };
    return runHeld();
  };

  win.loadReviewUI = async function () {
    const el = $('reviewBody');
    if (!el) return;
    const my = {}; token = my;
    heldCtx = null;
    ask = { otherAs: OTHER_AS_DEFAULT, take: null, sale: null };
    sideRuns = new Map();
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
      rv = { ...base, names, stepsWords, timeline, lastsState: 'working', lastsFrom: lastsFromWords(start, s), ladder, levels: levelsWorking(), hurts: [], choices: [], compare: null, saverWanted };
      // (7.27.0) a way that pays by contract, drawing: what is held against what the plan holds today (no run of the test; a
      // plan not locked reads the ladder its own settings would buy, as the Decision tool does). Shown only when they differ.
      try { rv.heldVsPlan = heldVsPlanFor(sc, { now: ctx.now, settings: s, phase: base.phase, strategyPlanFor: d.strategyPlanFor, stressTestStrategy: d.stressTestStrategy }); } catch (e) { console.warn('review: held against the plan', e); rv.heldVsPlan = null; }
      if (rv.heldVsPlan && rv.heldVsPlan.differs && rv.band) rv.band = { ...rv.band, heldDiffers: true };
      // (7.28.0) a gilt ladder plan whose record says otherwise: the test on what is held runs once the page's own is back
      const heldFirst = (() => { try { return heldTestInputOf(sc, { heldVsPlan: rv.heldVsPlan, settings: s, phase: base.phase }); } catch { return null; } })();
      if (heldFirst && heldFirst.held) rv.heldTest = { state: 'working' };
      else if (heldFirst && heldFirst.no) rv.heldTest = { state: 'no', no: heldFirst.no };
      paint();

      // 4: the one test from today's figures, the plan's own steps for the years left
      const one = await run(c);
      if (!alive()) return;
      const lasts = fromHereOf(one.r, one.p);
      if (!lasts) { rv.lastsState = 'failed'; rv.lastsWhy = (one.r && one.r.reason) || 'The test could not run on these figures.'; rv.ladder = null; rv.levels = null; if (rv.heldTest && rv.heldTest.state === 'working') rv.heldTest = { state: 'failed' }; paint(); return; }
      rv.lasts = lasts; rv.lastsState = 'done';
      // a plan still saving: the pots its drawing years start from, read off the run's own plan (never worked out again here)
      if (base.phase === 'saving' && one.p) rv.lastsStart = { total: Math.round((+one.p.pot || 0) + (+one.p.isa || 0)), lives: !!one.p.stopLives };
      let layers = []; try { layers = incomeLayersRows(one.r, one.p); } catch { layers = []; }
      rv.outcomes = { wealth: one.r.cones && one.r.cones.wealth, startAge: lasts.startAge, layers };
      ladder.find((x) => x.pc === 0).chance = lasts.chance;
      // (7.30.0) a gilt ladder plan in its drawing years: what you take (the form; kept and in force, tested) and the try
      let basis = null;
      try { basis = takeBasisOf({ plan: sc, settings: s, phase: base.phase, today, runP: one.p, runR: one.r, pays: rv.pays, heldLadder: heldFirst && heldFirst.held ? heldFirst.held.ladder : null }); } catch (e) { console.warn('review: what you take', e); basis = null; }
      if (basis) {
        const k = basis.kept;
        rv.take = { years: basis.years, kept: k, mode: k ? 'kept' : 'form', open: !!k, draft: { monthly: basis.fill, rises: 'prices', until: String(basis.thisTaxYear) }, problems: null, note: null, testing: false };
        if (k) ask.take = { monthly: k.monthly, rises: k.rises, untilTaxYear: k.untilTaxYear };
        if (basis.tryYears.length) rv.tryFall = { years: basis.tryYears, falls: [...TRY_FALLS], from: [...TRY_FROM], draft: null, open: false };
      }
      // (7.28.0) the test on what is held: the same run, `held` added, in the worker; the plan's side is `lasts` itself
      if ((heldFirst && heldFirst.held) || basis) {
        heldCtx = { plan: sc, settings: s, phase: base.phase, c, runPlan: one.p, firstTaxYear: Math.round(+(one.p.runFirstTaxYear || one.p.firstTaxYear) || 0), planFirstTaxYear: Math.round(+one.p.firstTaxYear || 0) || null, basis, prescribed: basis ? prescribedOf(one.r, one.p) : null };
        if ((heldFirst && heldFirst.held) || ask.take) runHeld(OTHER_AS_DEFAULT);   // not awaited: the page's other runs go on; the worker takes the jobs in turn
      }
      // the same figure when the plan was locked (its document's own test, from its starting figures)
      rv.compare = { lock: lockCompareOf(sc), change: changeCompareOf(sc), record: null };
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
      const chanceAt = chanceAtOf(points, run, c);
      // 5: other amounts (−10%, +10%, −20%, +20%), as "From here" runs them in "the plan's own steps"
      for (const pc of AMOUNT_STEPS) {
        const ch = await chanceAt(1 + pc / 100);
        if (!alive()) return;
        ladder.find((x) => x.pc === pc).chance = ch; paint();
      }
      // 7: what each choice does — 10% less, 10% more (the ladder's own rows) and no rise this year
      const noRise = noRiseOf(sc, today);
      const fNoRise = noRise.f;
      // a plan still saving draws nothing yet: its rows run on the drawing years, from the stop, and "no rise this year" is not one
      const saving = base.phase === 'saving';
      const fromWhen = saving ? 'from when you stop work' : 'from today';
      rv.choices = [
        { id: 'less', title: 'Spending 10% less', what: 'Every year\'s income 10% lower, ' + fromWhen + '.', base: lasts.chance, chance: points.find((x) => Math.abs(x.f - SPEND_LESS) < 1e-9)?.chance ?? null },
        ...(saving ? [] : [{ id: 'norise', title: 'No rise this year', what: noRiseWords(noRise), base: lasts.chance, chance: null }]),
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
      if (lockedOut) rv.hurtsNote = rv.heldVsPlan && rv.heldVsPlan.differs ? 'Your locked plan’s gilts were bought at the day’s prices and pay fixed sums, so the market rows are not tried on it. What you hold is not those gilts alone, and these rows do not try it.' : 'A locked ladder\'s gilts were bought at the day\'s prices and pay fixed sums, so the market rows are not tried on it.';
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
      try {
        const rec = await recordBeforeOf(sc, plans, box, run);
        if (!alive()) return;
        if (rec) { rv.compare.record = rec; paint(); }
      } catch (e) { console.warn('review: the record before', e); }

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
      const levels = await levelsOf(points, chanceAt, { alive, onStep: (lv) => { rv.levels = lv; paint(); } });
      if (!levels) return;
    } catch (e) {
      if (!alive()) return;
      console.error('Review error:', e);
      el.innerHTML = '<div class="alert alert-warning">' + esc('The Review could not be read: ' + (e && e.message ? e.message : e)) + '</div>';
    }
  };
  // a test hook: the review as data
  win._reviewState = () => rv;
}

