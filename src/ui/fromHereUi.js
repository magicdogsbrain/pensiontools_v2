/**
 * "From here" on the page (7.13.0, Stress Tester → From here; index.html wires it): the boxes filled from the plan, the
 * test run, the answer drawn, then the same test at the four other amounts one after another, and (a gilt ladder tested on what
 * is held, where a year falls short or used money held for later years) the same test with one thing changed in each row of
 * "What you can try". The copy of the settings is
 * made by services/FromHere.js and run by the worker's `strategy` job, as "Try a strategy" runs it; the answer's words are
 * ui/fromHereView.js's. Nothing is saved.
 *
 *   installFromHere(win, doc, deps)   window.resetFromHereUI, runFromHereUI, fromHereModeChanged, openFromHere
 *   fromHereStartWords(o)             the note over the boxes
 *   fromHereCannotWords(o)            what the page says when the way of drawing cannot buy the income in the boxes
 *
 * deps (the page's own): flushSettings, getActiveScenarioAsync, listScenariosAsync, contextFor, todayOf, dayKeyOf,
 * lastsInputOf, strategyPlanFor, tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, runInWorker, stressTestStrategy, names
 * (strategy id → name), refreshNumberOverlays, asWhatIf, switchToTab
 */
import { fromHereSettingsOf, fromHereOf, ladderStepsOf, scaleIncomeOf } from '../services/FromHere.js';
import { testTodayOf, heldInputOf } from '../reading/testToday.js';
import { fromHereHtml, fromHereLadderHtml, cannotOf, fromHereTryRowsOf, fromHereTryHtml, TRY_LESS_SHARES } from './fromHereView.js';
import { AS_HELD_LADDER_WAYS } from '../services/AsHeldInput.js';
import { taxYearOfDay } from '../services/TakingNow.js';
import { tryYearsOfferedOf, tryDefaultSaleOf } from './heldTest.js';
import { money, moneyK } from '../reading/format.js';
import { NO_YEARS_WORDS } from './tryBoxes.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * The note over the boxes: where the pots start, and — on a plan that has not stopped work — what the test does between
 * today and the stop (as Try a strategy says it): today's pension grown to the day work stops, then the years from there.
 */
export function fromHereStartWords({ rec = null, atStop = null, startAge, yearsLeft }) {
  const to = ', to age ' + (startAge + yearsLeft) + '.';
  if (rec) return 'The pension starts as last recorded (' + rec.pension.month + '). From age ' + startAge + ', the plan has ' + yearsLeft + ' years left' + to;
  if (atStop && +atStop.middle > 0) {
    return 'Your pension today is grown to the day work stops, at age ' + startAge + ' (in the middling case, about ' + moneyK(+atStop.middle) + '); then the test covers the ' + yearsLeft + ' years from that age' + to;
  }
  return 'The pots start from your plan. From age ' + startAge + ', the plan has ' + yearsLeft + ' years left' + to;
}

/**
 * (7.28.1; 7.29.0 the one sentence of every page) A way that buys its income at the start (a ladder, a floor, a schedule)
 * cannot run when the pension cannot buy it: the test hands back its reason ("it costs £X — £Y more than the pot") and no
 * result. Said whole, the same on From here, the Review, the Stress tester, Strategies and the plan document, so the figure is
 * not read as money the person must find and no chance is shown beside it: the reason, and what can be tried.
 */
export function fromHereCannotWords({ reason = '', wayName = '' } = {}) {
  const r = String(reason || '').trim().replace(/\.$/, '');
  if (!r) return 'The test could not run on these figures.';
  if (!/\bcosts?\b/.test(r)) return r.charAt(0).toUpperCase() + r.slice(1) + '.';
  return (wayName ? wayName + ' buys' : 'This way of drawing buys') + ' its income with the pension at the start. On these figures, '
    + r + '. So it cannot be bought, and there is no chance to show. You can try a lower income, fewer years or another way of drawing.';
}

/** (7.32.0) The words for a plan tested on what is held: the boxes as filled test what you hold; other pots or another way test a move. */
export const FROM_HERE_HELD_NOTE = 'As filled, the test runs on what you hold: your gilts pay the years they were bought for and the rest of what you hold pays the other years. With only the income or the years changed, it still does.';
export const FROM_HERE_POTS_NOTE = 'This tests moving to this today, from the pots in the boxes, not the gilts and other holdings you hold.';
/** The same two on Pots & Valves and Buckets in order tested on what is held (src/reading/testToday.js `held.pots`). */
export const FROM_HERE_HELD_NOTE_POTS = 'As filled, the test runs on what you hold: your pension’s pots start as you hold them, not split the way your plan splits them. With only the income or the years changed, it still does.';
export const FROM_HERE_POTS_NOTE_POTS = 'This tests moving to this today, from the pots in the boxes split the way your plan splits them, not as you hold them.';
/** The note for the test today `T`: a pot way's, else a gilt ladder's. */
export const fromHereHeldNoteOf = (T) => (T && T.held && T.held.pots ? FROM_HERE_HELD_NOTE_POTS : FROM_HERE_HELD_NOTE);
export const fromHerePotsNoteOf = (T) => (T && T.held && T.held.pots ? FROM_HERE_POTS_NOTE_POTS : FROM_HERE_POTS_NOTE);

export function installFromHere(win, doc, deps) {
  const d = deps || {};
  const $ = (id) => doc.getElementById(id);
  // the plan the boxes start from: its settings as its own test reads them, the years already behind, the years left
  async function base() {
    await win._marketReady; await d.flushSettings();
    const sc = await d.getActiveScenarioAsync().catch(() => null);
    if (!sc) throw new Error('Open a plan first.');
    const ctx = d.contextFor(sc, { now: d.todayOf() });
    // (7.29.0) the test today, the one reader every page uses (src/reading/testToday.js): the pots where "Try a strategy"
    // starts them (a locked plan's last record, a saver's pots today, else the plan's own); a record's pots are today's, so
    // the years are counted from today. The boxes as filled run the same copy the Review, the Stress tester and the plan
    // document read.
    const T = testTodayOf(sc, ctx, { planOf: d.strategyPlanFor });
    if (!T.box) throw new Error('The test could not run on these figures.');
    return { sc, ctx, s: T.base, start: T.tried, today: T.box.today, lived: T.box.lived, potsAt: T.box.potsAt || null, yearsLeft: T.box.years, startAge: T.start.startAge, T };
  }
  win.fromHereModeChanged = (v) => { const w = $('fhAmountWrap'); if (w) w.style.display = v === 'steps' ? 'none' : ''; };
  // (F7) a plan in its drawing years opens with the answer: the boxes as filled are the test today every page runs, so the page
  // runs it as it opens (and on "Reset to my plan"), with the sentence every page says of where its figures come from.
  // `{ run: false }`: the caller runs it itself (openFromHere).
  win.resetFromHereUI = async function (o = {}) {
    const note = $('fhStartNote');
    let b; try { b = await base(); } catch (e) { if (note) note.textContent = e.message; return; }
    win._fhBase = b; win._fhFilled = true;
    const sel = $('fhStrategy');
    if (sel && !sel.options.length) sel.innerHTML = Object.entries(d.names || {}).map(([id, n]) => '<option value="' + id + '">' + esc(n) + '</option>').join('');
    if (sel) sel.value = b.s.strategyId || 'pots-and-valves';
    const start = b.start;
    $('fhPot').value = start && start.pot != null ? start.pot : '';
    $('fhIsa').value = start ? start.isa : '';
    $('fhYears').value = b.yearsLeft;
    let inc = null; try { inc = d.tryIncomeStartOf(b.sc, b.ctx); } catch (e) { inc = null; }
    $('fhAmount').value = inc == null ? '' : Math.round(inc * 12);   // this year's step, a year after tax
    // (7.28.1) the boxes start from the plan, so the income is the plan's own, year by year: the first test here is then the
    // Review's "from today's figures". One amount for every year left stays a choice (it opened on it, and on a plan whose
    // income steps down a ladder for this year's amount in every year could not be bought, which read as a shortfall)
    $('fhIncomeMode').value = 'steps'; win.fromHereModeChanged('steps');
    let atStop = null; try { atStop = typeof d.potAtStop === 'function' ? d.potAtStop(b.sc, b.ctx) : null; } catch (e) { atStop = null; }
    // no years left (the plan has reached the age it runs to): the one sentence, said once, and the boxes' test is not run
    if (b.T && b.T.ended) { if (note) note.textContent = b.T.words; $('fromHereResults').innerHTML = ''; if (typeof d.refreshNumberOverlays === 'function') d.refreshNumberOverlays(); return; }
    if (note) note.textContent = fromHereStartWords({ rec: start && start.rec, atStop, startAge: b.startAge, yearsLeft: b.yearsLeft }) + (b.T && b.T.held && b.T.words ? ' ' + fromHereHeldNoteOf(b.T) : '');
    $('fromHereResults').innerHTML = '';
    if (typeof d.refreshNumberOverlays === 'function') d.refreshNumberOverlays();
    if (b.T && b.T.drawing && !(o && o.run === false)) await win.runFromHereUI();
  };
  // (7.14.0) `{ mode: 'steps' }`: the Review's link — the boxes from the plan, "the plan's own steps", and the test run, so the
  // page opens on the figure the Review read
  win.openFromHere = (o = {}) => {
    const steps = o && o.mode === 'steps';
    if (steps) win._fhFilled = true;   // the sub-tab's own fill is this one's, after the switch
    d.switchToTab('stress');
    win.setTimeout(async () => {
      const t = doc.querySelector('.sub-tab[data-stresstab="fromhere"]'); if (t && !t.classList.contains('active')) t.click(); win.scrollTo({ top: 0 });
      if (!steps) return;
      await win.resetFromHereUI({ run: false });
      const m = $('fhIncomeMode'); if (m) m.value = 'steps';
      win.fromHereModeChanged('steps');
      await win.runFromHereUI();
    }, 300);
  };
  /**
   * The rows of "What you can try" (src/ui/fromHereView.js says them): the page's own result as it is, then each one thing changed on
   * a copy of `held` (or, for the ISA, of the settings and the `held` read from them by the one reader of what is held,
   * src/reading/testToday.js heldInputOf). Nothing here is saved.
   */
  function triesOf({ b, box, held, data, r, p, settingsAt }) {
    const same = settingsAt(1);
    // "As it is": the page's own result, not run again
    const tries = [{ kind: 'asIs', d: data }, ...TRY_LESS_SHARES.map((share) => ({ kind: 'less', share, settings: same, held: { ...held, lessWhenShort: share } }))];
    if (box.way === 'gilt-rotation') tries.push({ kind: 'keep', settings: same, held: { ...held, noSale: true } });
    else {
      // the Review's own try on its own defaults (src/ui/heldTest.js), on the ladder years held after this tax year
      let sale = null; try { sale = tryDefaultSaleOf(tryYearsOfferedOf(r, held.ladder, taxYearOfDay(b.ctx && b.ctx.today))); } catch { sale = null; }
      if (sale) tries.push({ kind: 'sale', fall: sale.fall, settings: same, held: { ...held, sale } });
    }
    // the ISA the plan keeps aside, counted as the plan would count it if it were not kept aside
    if (p && p.isaHold && +p.isa > 0) {
      try {
        const settings = settingsAt(1, { isaPolicy: 'draw' });
        const H = heldInputOf(b.sc, b.ctx, { base: b.s, run: settings, build: d.strategyPlanFor });
        if (H && H.held) tries.push({ kind: 'isa', isa: Math.round(+p.isa), settings, held: held.pensionDraw ? { ...H.held, pensionDraw: held.pensionDraw } : H.held });
      } catch { /* the ISA cannot be read as held: no row */ }
    }
    return tries;
  }
  /** The place the table goes: above "Other amounts, the same test". */
  function tryBoxOf() {
    const lad = $('fromHereLadder');
    if (!lad || !lad.parentNode) return null;
    const el = doc.createElement('div');
    el.id = 'fromHereTry'; el.setAttribute('data-fh-try-box', '1');
    lad.parentNode.insertBefore(el, lad);
    return el;
  }
  // (7.32.0) `held`: the test today's, while the boxes keep its way and its pots (only the income or the years changed)
  const run = async (c, held = null) => {
    try { return await d.runInWorker('strategy', { settings: c, strategyId: c.strategyId, essentialsAnnual: undefined, ...(held ? { held } : {}) }); }
    catch (e) { console.warn('engine worker unavailable, running inline', e); const p = d.strategyPlanFor(c); return { p, r: d.stressTestStrategy(c.strategyId, held ? { ...p, held } : p) }; }
  };
  win.runFromHereUI = async function () {
    const out = $('fromHereResults');
    let b = win._fhBase;
    if (!b) { await win.resetFromHereUI(); b = win._fhBase; }
    if (!b) { out.innerHTML = '<div class="alert alert-info">Open a plan first.</div>'; return; }
    const val = (id) => +$(id).value || 0;
    const mode = $('fhIncomeMode').value === 'steps' ? 'steps' : 'flat';
    const box = { way: $('fhStrategy').value || 'pots-and-valves', pot: val('fhPot'), isa: val('fhIsa'), years: Math.max(1, Math.min(45, Math.round(val('fhYears')))), lived: b.lived, mode, today: b.today, ...(b.potsAt ? { potsAt: b.potsAt } : {}) };
    const amount = val('fhAmount');
    // no years in the box: nothing is run (it ran one year). A plan with no years left: the line above the boxes says its one
    // sentence (src/reading/testToday.js `ended`), said once, so nothing is shown here; else the one sentence "Try a strategy"
    // says too (src/ui/tryBoxes.js NO_YEARS_WORDS)
    if (!(Math.round(val('fhYears')) >= 1)) { out.innerHTML = b.T && b.T.ended ? '' : '<div class="alert alert-info" data-fh-no-years="1">' + esc(NO_YEARS_WORDS) + '</div>'; return; }
    if (!(box.pot + box.isa > 0)) { out.innerHTML = '<div class="alert alert-info">Put in the money you have today to test from.</div>'; return; }
    if (mode === 'flat' && !(amount > 0)) { out.innerHTML = '<div class="alert alert-info">Put in the amount a year you want to test, or choose the plan’s own steps.</div>'; return; }
    // a year after tax, as typed, to a year before tax on the plan's own bands (the way back "Try a strategy" uses)
    // (7.29.0) the plan's own steps at the plan's own amount are the copy itself, unrounded: the test today every page runs
    // `more`: one thing changed in the box (What you can try: the ISA counted, `isaPolicy`)
    const settingsAt = (f, more = null) => { const bx = more ? { ...box, ...more } : box; return mode === 'flat' ? fromHereSettingsOf(b.s, { ...bx, incomeYear: d.tryIncomeYearOf(amount * f / 12, b.sc, b.ctx) }) : f === 1 ? fromHereSettingsOf(b.s, bx) : scaleIncomeOf(fromHereSettingsOf(b.s, bx), f); };
    // (7.32.0) a plan tested on what is held: the boxes as filled (or with only the income or the years changed) stay on what is
    // held; another way or other pots test moving to them today, from the pots in the boxes, and say so
    const T = b.T || null;
    const onHeld = !!(T && T.held && T.box && box.way === (b.s.strategyId || 'pots-and-valves') && Math.abs(box.pot - (+T.box.pot || 0)) < 0.5 && Math.abs(box.isa - (+T.box.isa || 0)) < 0.5);
    const held = onHeld ? T.held.held : null;
    const whatIfNote = T && T.held && !onHeld ? '<p class="hint" data-fh-from-pots="1">' + esc(fromHerePotsNoteOf(T)) + '</p>' : '';
    // (F7) the boxes as filled run the test today: said with the one sentence every page gives of what it tests and from where
    const asFilled = !!(T && T.drawing && T.box && T.words && mode === 'steps' && box.way === (b.s.strategyId || 'pots-and-valves') && Math.abs(box.pot - (+T.box.pot || 0)) < 0.5 && Math.abs(box.isa - (+T.box.isa || 0)) < 0.5 && box.years === Math.round(+T.box.years || 0));
    const sourceNote = asFilled ? '<p class="hint" data-fh-source="1">' + esc(T.words) + '</p>' : '';
    const token = {}; win._fhRun = token;
    out.style.minHeight = (out.offsetHeight || 0) + 'px';
    out.innerHTML = '<div class="loading"><div class="spinner"></div>Running the test from here…</div>';
    await new Promise((r) => win.setTimeout(r, 30));
    try {
      const { p, r } = await run(settingsAt(1), held);
      if (win._fhRun !== token) return;
      const data = fromHereOf(r, p);
      out.style.minHeight = '';
      if (!data) { out.innerHTML = whatIfNote + '<div class="alert alert-warning" data-fh-cannot="1">' + esc(fromHereCannotWords({ reason: r && r.reason, wayName: (d.names || {})[box.way] || '' })) + '</div>'; return; }
      out.innerHTML = whatIfNote + d.asWhatIf(fromHereHtml(data)) + sourceNote;   // a what-if is never marked as the plan's figure
      const rows = ladderStepsOf(mode === 'flat' ? amount : 100).map((x) => ({ ...x, chance: x.pc === 0 ? data.chance : null }));
      const words = mode === 'flat' ? (row) => money(row.amount) + ' a year after tax' : () => 'Your plan’s own steps';
      const paint = (done) => { const lad = $('fromHereLadder'); if (lad) lad.innerHTML = fromHereLadderHtml(rows, { done, total: rows.length, amountWords: words, one: data.futures === 1 }); };
      // What you can try: on what is held, on a gilt ladder way, where some future falls short or used money held for later years
      const tries = onHeld && AS_HELD_LADDER_WAYS.includes(box.way) && (data.short > 0 || !!data.later) ? triesOf({ b, box, held, data, r, p, settingsAt }) : null;
      const tryBox = tries ? tryBoxOf() : null;
      const paintTry = () => { if (!tryBox) return; const shown = tries.filter((t) => !t.gone); tryBox.innerHTML = fromHereTryHtml(fromHereTryRowsOf(shown), { done: shown.filter((t) => t.d !== undefined).length, total: shown.length }); };
      paintTry();
      let done = 1; paint(done);
      for (const row of rows) {
        if (row.pc === 0) continue;
        const res = await run(settingsAt(row.factor), held);
        if (win._fhRun !== token) return;
        const dd = fromHereOf(res.r, res.p);
        row.chance = dd ? dd.chance : 0; if (!dd) row.cannot = cannotOf(res.r); done += 1; paint(done);
      }
      // each try is one more run of the same test on the same futures, with one thing changed; read by the one reader
      // (a try that cannot run says so in its row: the page's own answer stays)
      for (const t of tries || []) {
        if (t.d !== undefined) continue;
        let res = null;
        try { res = await run(t.settings, t.held); } catch (e) { console.warn('From here, what you can try:', e); res = null; }
        if (win._fhRun !== token) return;
        t.d = res ? fromHereOf(res.r, res.p) : null;
        if (!t.d) t.cannot = res ? cannotOf(res.r) : 'failed';
        // the sale's age and fall, as the run used them (its signature); a sale that sold nothing is not a row
        if (t.kind === 'sale' && t.d) {
          const sig = res.r.signature || {};
          if (sig.rotateCutAge != null && Number.isFinite(+sig.rotateCutAge)) { t.age = Math.round(+sig.rotateCutAge); t.fall = Math.round(+sig.rotateTrigger); }
          else t.gone = true;
        }
        paintTry();
      }
    } catch (e) { console.error('From here error:', e); out.innerHTML = '<div class="alert alert-danger">Could not run: ' + esc(e.message) + '</div>'; }
  };
}
