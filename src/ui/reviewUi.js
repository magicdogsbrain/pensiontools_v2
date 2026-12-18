/**
 * The Review on the page (7.14.0; index.html installs it the way it installs "From here"): the plan read, the page drawn at
 * once from what needs no run, then the runs one after another through the engine worker, each filling its section as it
 * finishes. Every run is a run the planner already makes: the worker's `strategy` job on a what-if copy of the plan's
 * settings (services/FromHere.js fromHereSettingsOf / scaleIncomeOf, the copy "From here" runs), its `stressRow` job (the
 * rows of "Try the bad years", on the same copy) and its `saver` job (the Accumulation answer). No new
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
import { contextFor } from '../reading/context.js';
import { lastsInputOf } from '../reading/gather.js';
import { reviewRunsOf, runnersOf, chanceAtOf, lockCompareOf, changeCompareOf, recordBeforeOf, recordBeforeHeldOf, levelsOf, AMOUNT_STEPS, lastsFromWords } from './periodRuns.js';
import { testTodayOf, heldInputOf } from '../reading/testToday.js';
import { lastsFromOf } from './testTodayView.js';
import { fromHereCannotWords } from './fromHereUi.js';
import { incomeStepsOf } from '../reading/income.js';
import { missingWords } from './draftPlanLine.js';
import { incomeLayersRows } from './incomeLayersGraphic.js';
import { reviewHtml, levelsWorking, noRiseWords } from './reviewView.js';
import { entriesOf } from './homeBannerUi.js';
import { saverVerdictOf } from '../answers/plan/saving.js';
import { SAVER_ENV } from './saverAnswerUi.js';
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

  /** A note said after the page is read again (the one-entry round: "Stop using this" reads the page again). */
  let carryNote = null;
  /** (7.30.0) A row's run, once per input on this page (a later choice that needs the same run reads it again). */
  const sideOf = (H, spec) => {
    const key = JSON.stringify(spec);
    if (!sideRuns.has(key)) sideRuns.set(key, runSide(d.runInWorker, H.c, spec).catch((e) => { sideRuns.delete(key); throw e; }));
    return sideRuns.get(key);
  };
  /**
   * The block beside the answer (7.28.0; 7.32.0): the page's own result is the test on what is held; the row "If you held what
   * your plan holds" is the same copy run without `held`, in the engine worker. A later ask wins; nothing is saved.
   */
  const runHeld = async (otherAs = ask.otherAs) => {
    ask.otherAs = otherAs;
    const H = heldCtx;
    if (!H || !rv) return;
    const my = ++heldAsk;
    // (7.32.0) the page's own run is the test on what is held (the test today's `held`, other holdings counted as gold); a
    // choice of how other holdings are counted reads what is held again with that choice (a try, in memory)
    const T0 = H.T && H.T.held ? H.T.held : null;
    let input = null;
    if (T0) input = otherAs === OTHER_AS_DEFAULT ? T0 : (() => { try { return heldInputOf(H.plan, H.ctx, { base: H.settings, run: H.c, build: d.strategyPlanFor, otherAs }); } catch { return null; } })();
    const differs = !!(T0 && T0.differs && input && input.held);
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
        // the comparison: the same run without `held` (if what is held were what the plan holds), once per page; the held row is
        // the page's own run, or with another choice of how other holdings are counted, that run again (once per input)
        const runOnce = (key, fn) => { if (!sideRuns.has(key)) sideRuns.set(key, fn().catch((e) => { sideRuns.delete(key); throw e; })); return sideRuns.get(key); };
        // a plan whose ladder today's pots could not buy again: the plan's holdings exactly as it sets them out (prescribedOf)
        const planRes = await runOnce('plan', () => runSide(d.runInWorker, H.c, {}).catch((e) => {
          let pre = null; try { pre = prescribedOf(H.runR, H.runPlan); } catch { pre = null; }
          if (!pre) throw e;
          return runSide(d.runInWorker, H.c, { held: pre });
        }));
        if (my !== heldAsk || heldCtx !== H) return;
        const heldRes = input === T0 ? { r: H.runR, p: H.runPlan, lasts: rv.lasts } : await runOnce('held:' + JSON.stringify(input.held), () => runSide(d.runInWorker, H.c, { held: input.held }));
        if (my !== heldAsk || heldCtx !== H) return;
        const heldLasts = heldRes.lasts;
        if (!heldLasts) throw new Error('the test on what you hold gave no result');
        heldT = heldTestOf({ lasts: planRes.lasts, heldLasts, input, otherAs, assumes: heldRes.r.assumes, firstTaxYear: H.firstTaxYear, hasOther: !!(input.held.outside.own && input.held.outside.own.length) || +(input.held.outside.diversifiers || 0) > 0 });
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
    const base = input && input.held ? input.held : null;   // (7.32.0) the rows are on what is held whenever the page's test is
    const draw = take && B ? takeDrawOf(take, B.factor) : null;
    // (the one-entry round) a kept take is what the page's own test runs on (src/reading/testToday.js `take`): its row is then
    // the comparison, the same test on the plan's own amounts ("If you took what your plan sets out"); a take typed and tested,
    // not kept, is its own row as before. `noTake`: what is held without the take it carries
    const noTake = (h) => { if (!h || !h.pensionDraw) return h; const { pensionDraw, ...rest } = h; return rest; };
    const KT = H.T && H.T.take ? H.T.take.kept : null;
    const keptRuns = !!(KT && take && +KT.monthly === +take.monthly && KT.rises === take.rises && +KT.untilTaxYear === +take.untilTaxYear);
    let K = null, Fa = null;
    if (draw) {
      try { K = { run: await sideOf(H, keptRuns ? { held: noTake(base) } : { held: noTake(base), pensionDraw: draw }), said: take, planAmounts: keptRuns, ...(keptRuns && H.runR && H.runR.assumes ? { assumes: H.runR.assumes } : {}), planMonthly: B.planMonthly, ...(B.planWords ? { planWords: B.planWords } : {}), factor: B.factor, planFirstTaxYear: H.planFirstTaxYear, pricesWords: B.pricesWords || null, ...(B.apart ? { apart: B.apart } : {}) }; }
      catch (e) { console.warn('review: the test of what you take', e); K = null; }
    }
    if (sale && B) {
      try { Fa = { run: await sideOf(H, { held: { ...(keptRuns ? base : noTake(base) || H.prescribed), sale }, pensionDraw: K && !keptRuns ? draw : null }), sale, rotation: H.settings.strategyId === 'gilt-rotation' }; }
      catch (e) { console.warn('review: the try of a sale after a fall', e); Fa = null; }
    }
    if (my !== heldAsk || heldCtx !== H) return;
    rv.heldTest = !heldT && !K && !Fa ? { state: 'failed', takeAsked: !!take, fallAsked: !!sale } : blockOf({ heldT, lasts: rv.lasts, take: K, fall: Fa, firstTaxYear: H.firstTaxYear, outside: base ? base.outside : H.prescribed ? H.prescribed.outside : null, onHeld: !!T0 });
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
    // (the one-entry round) a kept take is what the page's own test runs on: the whole page is read again with it
    return win.loadReviewUI();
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
    // (the one-entry round) the page's own test no longer runs on it: the whole page is read again, the note kept
    carryNote = TAKE_STOPPED;
    return win.loadReviewUI();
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
      // (7.29.0) the test today: the one reader every page uses (src/reading/testToday.js), so the Stress tester, From here, the
      // plan document and this page give the same answer
      const T = testTodayOf(sc, ctx, { planOf: d.strategyPlanFor });
      // no years left (the plan has reached the age it runs to): the one sentence, and nothing is run
      if (T.drawing && T.ended) { rv = { name: (sc.planDetails && sc.planDetails.name) || '', today, ended: T.words }; paint(); return; }
      const start = T.tried;
      const { box, run: c } = T;
      // (7.32.0) a gilt ladder plan drawing, with a reading of the pension by kind: every run of this page is on what is held
      const Hd = T.held ? T.held.held : null;
      const runT = (x, extra = {}) => run(x, { ...(Hd ? { held: Hd } : {}), ...extra });
      const ladder = FROM_HERE_STEPS.map((pc) => ({ pc, chance: null }));
      const saverWanted = !!(v && v.ok && typeof d.saverRun === 'function');
      // the life timeline, compact (7.17.0): read from the plan where its test reads it; no run
      let timeline = null;
      // (7.29.0) this plan's own marks only: another plan's dates are read on the Household tab, never here
      try {
        timeline = lifeTimelineOf(sc, { now: ctx.now, settings: s });
      } catch (e) { console.warn('review: the timeline', e); timeline = null; }
      rv = { ...base, names, stepsWords, timeline, lastsState: 'working', lastsFrom: T.held ? lastsFromOf(T) : lastsFromWords(start, s), onHeld: !!T.held, ladder, levels: levelsWorking(), hurts: [], choices: [], compare: null, saverWanted, heldList: T.held && T.held.list ? T.held.list : null, holdings: sc && sc.holdings ? sc.holdings : null, isaFromList: T.held && T.held.isaFromList ? T.held.isaFromList : null };   // (holdings as held) the list the test counted
      // (7.27.0) a way that pays by contract, drawing: what is held against what the plan holds today (no run of the test; a
      // plan not locked reads the ladder its own settings would buy, as the Decision tool does). Shown only when they differ.
      // (7.32.0) on what is held: whether it differs reads the plan's gilts at the day's prices (testToday.heldInputOf)
      const heldV = (H) => { const v = { ...H.V, differs: !!H.differs, planDay: H.planDay || null }; Object.defineProperty(v, 'basis', { value: H.V.basis, enumerable: false }); return v; };
      try { rv.heldVsPlan = T.held ? heldV(T.held) : heldVsPlanFor(sc, { now: ctx.now, settings: s, phase: base.phase, strategyPlanFor: d.strategyPlanFor, stressTestStrategy: d.stressTestStrategy }); } catch (e) { console.warn('review: held against the plan', e); rv.heldVsPlan = null; }
      if (rv.heldVsPlan && rv.heldVsPlan.differs && rv.band) rv.band = { ...rv.band, heldDiffers: true };
      // (7.28.0) a gilt ladder plan whose record says otherwise: the test on what is held runs once the page's own is back
      // (7.32.0) the page's own run is on what is held (T.held); the block sets the plan's holdings beside it where they differ.
      // A way that cannot be tested on what is held says so, as 7.28.0
      const heldFirst = T.held ? (T.held.differs ? T.held : null) : (() => { try { const x = heldTestInputOf(sc, { heldVsPlan: rv.heldVsPlan, settings: s, phase: base.phase }); return x && x.held ? null : x; } catch { return null; } })();
      if (heldFirst && heldFirst.held) rv.heldTest = { state: 'working' };
      else if (heldFirst && heldFirst.no) rv.heldTest = { state: 'no', no: heldFirst.no };
      paint();

      // 4: the one test from today's figures, the plan's own steps for the years left
      const one = await runT(c);
      if (!alive()) return;
      const lasts = fromHereOf(one.r, one.p);
      if (!lasts) { rv.lastsState = 'failed'; rv.lastsWhy = fromHereCannotWords({ reason: one.r && one.r.reason, wayName: names[c.strategyId || 'pots-and-valves'] || '' }); rv.ladder = null; rv.levels = null; if (rv.heldTest && rv.heldTest.state === 'working') rv.heldTest = { state: 'failed' }; paint(); return; }
      rv.lasts = lasts; rv.lastsState = 'done';
      // a plan still saving: the pots its drawing years start from, read off the run's own plan (never worked out again here)
      if (base.phase === 'saving' && one.p) rv.lastsStart = { total: Math.round((+one.p.pot || 0) + (+one.p.isa || 0)), lives: !!one.p.stopLives };
      let layers = []; try { layers = incomeLayersRows(one.r, one.p); } catch { layers = []; }
      rv.outcomes = { wealth: one.r.cones && one.r.cones.wealth, startAge: lasts.startAge, layers };
      ladder.find((x) => x.pc === 0).chance = lasts.chance;
      // (7.30.0) a gilt ladder plan in its drawing years: what you take (the form; kept and in force, tested) and the try
      let basis = null;
      try { basis = takeBasisOf({ plan: sc, settings: s, phase: base.phase, today, runP: one.p, runR: one.r, pays: rv.pays, heldLadder: Hd ? Hd.ladder : null }); } catch (e) { console.warn('review: what you take', e); basis = null; }
      if (basis) {
        const k = basis.kept;
        rv.take = { years: basis.years, kept: k, mode: k ? 'kept' : 'form', open: !!k || !!carryNote, draft: { monthly: basis.fill, rises: 'prices', until: String(basis.thisTaxYear) }, problems: null, note: carryNote, testing: false };
        carryNote = null;
        if (k) ask.take = { monthly: k.monthly, rises: k.rises, untilTaxYear: k.untilTaxYear };
        if (basis.tryYears.length) rv.tryFall = { years: basis.tryYears, falls: [...TRY_FALLS], from: [...TRY_FROM], draft: null, open: false };
      }
      // (7.28.0) the test on what is held: the same run, `held` added, in the worker; the plan's side is `lasts` itself
      if ((heldFirst && heldFirst.held) || basis) {
        heldCtx = { plan: sc, ctx, T, runR: one.r, settings: s, phase: base.phase, c, runPlan: one.p, firstTaxYear: Math.round(+(one.p.runFirstTaxYear || one.p.firstTaxYear) || 0), planFirstTaxYear: Math.round(+one.p.firstTaxYear || 0) || null, basis, prescribed: basis ? prescribedOf(one.r, one.p) : null };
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
      const chanceAt = chanceAtOf(points, runT, c);
      // a share whose run gave no answer (the way cannot be bought at that amount): why, for its row's words
      const cannotAt = (f) => (points.find((x) => Math.abs(x.f - f) < 1e-9) || {}).cannot || null;
      const cannotKey = (f) => (cannotAt(f) ? { cannot: cannotAt(f) } : {});
      // 5: other amounts (−10%, +10%, −20%, +20%), as "From here" runs them in "the plan's own steps"
      for (const pc of AMOUNT_STEPS) {
        const ch = await chanceAt(1 + pc / 100);
        if (!alive()) return;
        const row = ladder.find((x) => x.pc === pc); row.chance = ch; if (cannotAt(1 + pc / 100)) row.cannot = cannotAt(1 + pc / 100);
        paint();
      }
      // 7: what each choice does — 10% less, 10% more (the ladder's own rows) and no rise this year
      const noRise = noRiseOf(sc, today);
      const fNoRise = noRise.f;
      // a plan still saving draws nothing yet: its rows run on the drawing years, from the stop, and "no rise this year" is not one
      const saving = base.phase === 'saving';
      const fromWhen = saving ? 'from when you stop work' : 'from today';
      rv.choices = [
        { id: 'less', title: 'Spending 10% less', what: 'Every year\'s income 10% lower, ' + fromWhen + '.', base: lasts.chance, chance: points.find((x) => Math.abs(x.f - SPEND_LESS) < 1e-9)?.chance ?? null, ...cannotKey(SPEND_LESS) },
        ...(saving ? [] : [{ id: 'norise', title: 'No rise this year', what: noRiseWords(noRise), base: lasts.chance, chance: null }]),
        { id: 'more', title: 'Spending 10% more', what: 'Every year\'s income 10% higher, ' + fromWhen + '.', base: lasts.chance, chance: points.find((x) => Math.abs(x.f - SPEND_MORE) < 1e-9)?.chance ?? null, ...cannotKey(SPEND_MORE) }
      ];
      paint();
      if (!saving) {
        { const nr = rv.choices.find((x) => x.id === 'norise'); nr.chance = await chanceAt(fNoRise); if (cannotAt(fNoRise)) nr.cannot = cannotAt(fNoRise); }
        if (!alive()) return;
        paint();
      }

      // 7: what would hurt — the rows "Try the bad years" runs, on the same copy from today's figures; and five years longer
      const rowIds = ['asPlanned', 'fall', 'lower', 'prices'];
      const rowRes = {};
      for (const id of rowIds) {
        try { rowRes[id] = await runRow(sc, today, id, c, Hd); } catch (e) { rowRes[id] = { na: 'failed' }; }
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
        const res = await runT(fromHereSettingsOf(s, { ...box, years: box.years + LONGER_YEARS }));
        if (!alive()) return;
        const dd = fromHereOf(res.r, res.p);
        longer.chance = dd ? dd.chance : null; if (!dd) longer.na = 'failed';
        paint();
      }

      // 4: the same figure at the record before the latest (today's figures are the latest), from that record's pots and day
      try {
        // on what is held: the test today as it ran on that record's day (on what was held then, or the plan's own where it matched)
        const rec = T.held ? await recordBeforeHeldOf(sc, plans, run) : await recordBeforeOf(sc, plans, box, run);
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

