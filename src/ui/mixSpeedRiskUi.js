/**
 * "Your mix: speed and risk" on the Saving tab (7.22.0; answers/plan/mixSpeedRisk.js): one press works the table in the
 * engine worker, a row at a time (the four numbers' own job), first the pension when you stop and how sure, then the earliest
 * age; the choice under the table works it again on another path. Nothing is saved by looking.
 *
 * "Save in this mix" on the three level rows (fix round): the one stored key the mix while saving is read from first
 * (phases.saving.strategy.level, SavingPath.storedSavingLevelOf), written by the simple view's own choice on "Your review"
 * (review.js phaseChoicePatch part 'saving.level', Phases.phasesPatch) through the planner's save of `phases`
 * (ScenarioRepository.saveActivePhases) — the same route as the Moving tab's "Start moving". Allowed wherever the simple view
 * allows it (a locked plan too; a closed plan, the example plan or a plan past saving refused, in words). After it, "Go back"
 * puts the phases back as they were before the press, as the simple view's Undo does — offered only while the stored phases
 * are still as the press left them (another choice made since would be undone with it). Neither view clears a level any other
 * way: all in shares and a plan's own mix have no stored form, so their rows carry no button.
 *
 *   installMixSpeedRisk(win, doc, { runInWorker, readPlan, scenario, persistPhases, afterSave, toast, today })
 *       window.loadMixSpeedRisk, workMixSpeedRisk, setMixSpeedPath, saveMixLevel(level), undoMixLevel()
 *   mixSpeedTableHtml(state), mixReadingWords(state)           the table as it stands, and the sentence under it
 *   MIX_SPEED_WORDS                                            the page's words
 */
import { ownMixOf, rowsOf, pathsOf, mixSpeedJobsOf, rowFigures } from '../answers/plan/mixSpeedRisk.js';
import { futuresWords, LEVEL_WORDS } from './fourNumbersView.js';
import { phaseChoicePatch } from '../answers/plan/review.js';
import { REVIEW } from '../v7/copy/review.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// one text for a stored value whatever order its keys come back in (a signed-in plan's come back sorted)
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v));
const phasesText = (sc) => canon(sc && sc.phases && typeof sc.phases === 'object' ? sc.phases : {});
/** A pot to the nearest £1,000 (to £100 under £10,000), as the four numbers say a range. */
const potWords = (v) => { const a = Math.abs(+v || 0); const step = a < 10000 ? 100 : 1000; return '£' + (Math.round(a / step) * step).toLocaleString('en-GB'); };
const pct = (w) => (isNum(w) ? Math.round(w * 1000) / 10 + '%' : '');
const whole = (x) => Math.round((x || 0) * 100);
const yearsWords = (n) => (n === 1 ? 'one year' : n + ' years');

export const MIX_SPEED_WORDS = Object.freeze({
  intro: 'Your plan with only the mix you save in changed, everything else as your plan has it, on the same futures: what happened in the futures tried. None of these is chosen for you, and looking saves nothing.',
  notSaving: 'This table is for the years before you stop. This plan has stopped, or has no age to stop at: "About you and when" on Stress tester → Settings sets one.',
  noAim: 'Add what you want to spend a year (Stress tester → Settings, "Your income shape") and this table can be worked out.',
  press: 'Work out the table',
  pressAgain: 'Work it out again',
  notYet: 'Not worked out yet',
  working: 'Working…',
  failed: 'Could not be worked out on this plan',
  pathLabel: 'Start moving to your plan’s mix while drawing',
  pathHint: 'Choosing a path works the table again for it. Your plan keeps its own path; this changes nothing in it.',
  rows: { cautious: 'Cautious', balanced: 'Balanced', adventurous: 'Adventurous', allShares: 'All in shares', own: 'Your plan’s own mix' },
  yours: 'your plan',
  head: { mix: 'Mix while saving', pots: 'Your pension when you stop', chance: 'How sure: your whole plan lasts', stop: 'Earliest age you could stop' },
  potsSub: 'a poor future (the worst 1 in 10), the middle, a good one (the best 1 in 10)',
  chanceSub: 'stopping, spending and paying in as your plan has it',
  noStop: 'none up to 75',
  save: 'Save in this mix',
  saved: 'Saved: your plan now saves in the {level} mix.',
  back: 'Go back to my plan’s own mix',
  backTo: 'Go back to {level}',
  backDone: 'Put back as it was.',
  backGone: 'Your plan’s choices have changed since, so nothing was put back.',
  noSave: 'A mix cannot be saved on this plan here: {why}',
  notes: 'Today’s money. Your pension when you stop is before any tax-free cash. How sure is counted by how long people live, as the four numbers count it. The earliest age keeps what you pay in and what you spend as they are.',
  mixFrom: {
    level: 'Your plan saves in the {level} mix, a level chosen for the years before you stop. “Save in this mix” on another level row changes it.',
    holdings: 'Your plan saves in the mix you hold, as you agreed it on the Moving tab. “Save in this mix” on a level row would put that level in its place.',
    kept: 'Your plan saves in the mix kept from the answer it was made from. “Save in this mix” on a level row would put that level in its place.',
    plan: 'Your plan saves in its own split, from Stress tester → Settings. “Save in this mix” on a level row would put that level in its place.'
  }
});

const LEVEL_NAMES = { cautious: 'Cautious', balanced: 'Balanced', adventurous: 'Adventurous' };

/** A mix in words: "30% shares, 45% bonds, 25% cash" (classes with nothing in them left out). */
export function mixWords(m) {
  const parts = [['equity', 'shares'], ['bond', 'bonds'], ['cash', 'cash']].filter(([k]) => whole(m[k]) > 0).map(([k, w]) => whole(m[k]) + '% ' + w);
  return parts.length ? parts.join(', ') : 'nothing in it';
}

/** The path in words, for the choice. */
export function pathWords(p) {
  return (p.years === 0 ? 'None: keep the saving mix to the stop' : yearsWords(p.years) + ' before you stop') + (p.own ? ' (' + MIX_SPEED_WORDS.yours + ')' : '');
}

/** The table as it stands. `state`: { rows, figures: { [id]: { chance?, stop? } }, level, canSave }: `canSave` draws "Save in this mix" on the level rows not marked as the plan's. */
export function mixSpeedTableHtml(st) {
  const W = MIX_SPEED_WORDS;
  const L = LEVEL_WORDS[st.level] || LEVEL_WORDS.balanced;
  const cell = (inner, label) => '<td data-label="' + esc(label) + '" style="padding:6px 8px;border-top:1px solid var(--border);vertical-align:top;">' + inner + '</td>';
  const notYet = '<span class="hint">' + esc(W.notYet) + '</span>';
  let h = '<div class="table-scroll-container"><table data-testid="mixSpeedTable" style="border-collapse:collapse;width:100%;font-size:13px;"><thead><tr>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.mix) + '</th>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.pots) + '<br><span class="hint" style="font-weight:normal;">' + esc(W.potsSub) + '</span></th>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.chance) + '<br><span class="hint" style="font-weight:normal;">' + esc(W.chanceSub) + '</span></th>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.stop) + '<br><span class="hint" style="font-weight:normal;">' + esc('sure in ' + L.need + ' futures of 20') + '</span></th>'
    + '</tr></thead><tbody>';
  for (const r of st.rows) {
    const f = (st.figures && st.figures[r.id]) || {};
    const c = f.chance, s = f.stop;
    const saveBtn = st.canSave && !r.own && LEVEL_NAMES[r.id] ? '<br><button type="button" class="risk-btn" style="padding:2px 10px;font-size:12px;margin-top:4px;" data-testid="msSave-' + esc(r.id) + '" data-on-click="saveMixLevel(\'' + esc(r.id) + '\')">' + esc(W.save) + '</button>' : '';
    const mix = '<strong>' + esc(W.rows[r.id] || r.id) + '</strong>' + (r.own ? ' <em>(' + esc(W.yours) + ')</em>' : '') + '<br><span class="hint">' + esc(mixWords(r.mix)) + '</span>' + saveBtn;
    const pots = !c ? notYet : c.working ? '<span class="hint">' + esc(W.working) + '</span>' : !c.ok || !c.pots ? '<span class="hint">' + esc(W.failed) + '</span>'
      : 'Poor ' + esc(potWords(c.pots.poor)) + '<br>Middle ' + esc(potWords(c.pots.middle)) + '<br>Good ' + esc(potWords(c.pots.good));
    const chance = !c ? notYet : c.working ? '<span class="hint">' + esc(W.working) + '</span>' : !c.ok || !isNum(c.chance) ? '<span class="hint">' + esc(W.failed) + '</span>'
      : esc('in ' + futuresWords(c.chance)) + ' <span class="hint">(' + esc(pct(c.chance)) + ')</span>';
    const stop = !s ? notYet : s.working ? '<span class="hint">' + esc(W.working) + '</span>' : !s.ok ? '<span class="hint">' + esc(W.failed) + '</span>'
      : s.stop && isNum(s.stop.age) ? '<strong>' + esc(String(s.stop.age)) + '</strong>' : esc(W.noStop);
    h += '<tr data-row="' + esc(r.id) + '"' + (r.own ? ' data-own="1"' : '') + '>' + cell(mix, W.head.mix) + cell(pots, W.head.pots) + cell(chance, W.head.chance) + cell(stop, W.head.stop) + '</tr>';
  }
  return h + '</tbody></table></div>';
}

/**
 * The sentence under the table, read from the figures shown (no judgement): from the row with the fewest shares to the one
 * with the most, what the middle pot, the poor pot and the earliest age do; how sure, said once when it is the same in every
 * row. Empty until every row's pots and how sure are worked.
 */
export function mixReadingWords(st) {
  const rows = [...st.rows].sort((a, b) => (a.mix.equity || 0) - (b.mix.equity || 0));
  const f = (r) => (st.figures && st.figures[r.id]) || {};
  if (rows.length < 2 || !rows.every((r) => f(r).chance && f(r).chance.ok && f(r).chance.pots)) return '';
  const lo = rows[0], hi = rows[rows.length - 1];
  const name = (r) => (MIX_SPEED_WORDS.rows[r.id] || r.id) + ' (' + whole(r.mix.equity) + '% in shares)';
  const move = (a, b, words) => (words(a) === words(b) ? 'stays at ' + words(a) : 'goes from ' + words(a) + ' to ' + words(b));
  const c = (r) => f(r).chance;
  let s = 'From ' + name(lo) + ' to ' + name(hi) + ': the middle pot ' + move(c(lo).pots.middle, c(hi).pots.middle, potWords)
    + '; the poor pot ' + move(c(lo).pots.poor, c(hi).pots.poor, potWords);
  const ages = rows.map((r) => f(r).stop);
  if (ages.every((x) => x && x.ok)) {
    const ageWords = (x) => (x.stop && isNum(x.stop.age) ? String(x.stop.age) : MIX_SPEED_WORDS.noStop);
    s += '; the earliest age ' + move(ages[0], ages[ages.length - 1], ageWords);
  }
  s += '.';
  const counts = rows.map((r) => futuresWords(c(r).chance));
  const sure = rows.map((r, i) => counts[i] + ' (' + pct(c(r).chance) + ')');
  if (new Set(sure).size === 1) s += ' How sure your whole plan is stays the same in every row, in ' + sure[0] + ': in the futures tried it does not move with the mix you save in.';
  else if (new Set(counts).size === 1) s += ' How sure stays at ' + counts[0] + ' in every row: ' + pct(c(lo).chance) + ' with the fewest shares, ' + pct(c(hi).chance) + ' with the most.';
  else s += ' How sure goes from ' + sure[0] + ' to ' + sure[sure.length - 1] + '.';
  return s;
}

/** The choice of path (data-on-change speaks the page's handler grammar: src/ui/inlineHandlers.js). */
export function pathChoiceHtml(paths, years) {
  return '<div class="form-group" style="max-width:360px;margin-top:10px;"><label for="msPath">' + esc(MIX_SPEED_WORDS.pathLabel) + '</label><select id="msPath" data-testid="msPath" data-on-change="setMixSpeedPath(this.value)">'
    + paths.map((p) => '<option value="' + p.years + '"' + (p.years === years ? ' selected' : '') + '>' + esc(pathWords(p)) + '</option>').join('') + '</select>'
    + '<p class="hint" style="margin:4px 0 0;">' + esc(MIX_SPEED_WORDS.pathHint) + '</p></div>';
}

/** Where the mix while saving is set, in words. */
export function mixFromWords(own) {
  const t = MIX_SPEED_WORDS.mixFrom[own && own.from] || MIX_SPEED_WORDS.mixFrom.plan;
  return t.replace('{level}', LEVEL_NAMES[own && own.level] || '');
}

/** The key the figures are kept under while the page is open: the plan as read, and the path. */
const keyOf = (plan, years) => JSON.stringify([plan && plan.id, years, hashOf(JSON.stringify(plan || null))]);
function hashOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36) + ':' + text.length;
}

export function installMixSpeedRisk(win, doc, { runInWorker, readPlan, scenario = null, persistPhases = null, afterSave = async () => {}, toast = () => {}, today = () => undefined, nowIso = () => undefined }) {
  const $ = (id) => doc.getElementById(id);
  const kept = new Map();       // key → { figures } worked while the page is open
  let years = null;             // the path chosen here (null: the plan's own)
  let run = 0;                  // the run under way (a newer press or choice ends an older one's painting)
  let view = null;              // { plan, plans, today, own, rows, paths, key, years, canSave, why }
  let carry = null;             // after "Save in this mix": the figures worked, for the same plan and path (the rows are the same plans)
  let undo = null;              // after "Save in this mix": { planId, previous phases, level before } — "Go back"

  const stateOf = (figures) => ({ rows: view.rows, figures, level: view.own.numbers ? view.own.numbers.level : 'balanced', canSave: view.canSave });
  const paint = (figures) => {
    const el = $('msTable'); if (el) el.innerHTML = mixSpeedTableHtml(stateOf(figures));
    const r = $('msReading'); if (r) r.textContent = mixReadingWords(stateOf(figures));
  };
  const say = (t) => { const el = $('msStatus'); if (el) el.textContent = t || ''; };

  /** Whether the simple view's own choice would take a level on this plan (review.js phaseChoicePatch), and why not. */
  async function savable() {
    if (!scenario || !persistPhases) return { ok: false, why: null };
    let sc = null;
    try { sc = await scenario(); } catch { sc = null; }
    if (!sc) return { ok: false, why: null };
    const p = phaseChoicePatch(sc, 'saving.level', 'balanced', { at: nowIso(), today: today() });
    return p.ok ? { ok: true, sc } : { ok: false, why: REVIEW.problems[p.problem] || REVIEW.problems.failed, sc };
  }

  win.loadMixSpeedRisk = async function () {
    const el = $('mixSpeedBody');
    if (!el) return;
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan) { el.innerHTML = '<p class="hint">' + esc(MIX_SPEED_WORDS.notSaving) + '</p>'; view = null; return; }
    const own = ownMixOf(r.plan, { today: r.today, plans: r.plans });
    if (!own.ok) { el.innerHTML = '<p class="hint" data-testid="msNotSaving">' + esc(own.why === 'noAim' ? MIX_SPEED_WORDS.noAim : MIX_SPEED_WORDS.notSaving) + '</p>'; view = null; return; }
    if (view && view.plan && view.plan.id !== r.plan.id) { years = null; undo = null; }   // another plan: its own path again
    const paths = pathsOf(own);
    const y = years == null ? own.moveYears : years;
    const key = keyOf(r.plan, y);
    const can = await savable();
    view = { plan: r.plan, plans: r.plans, today: r.today, own, rows: rowsOf(own), paths, key, years: y, canSave: can.ok };
    if (!kept.get(key) && carry && carry.planId === String(r.plan.id) && carry.years === y) {
      // the level rows and all in shares are the same plans after a level is saved (each row sets its own mix while saving)
      const figures = {};
      for (const row of view.rows) if (carry.figures[row.id]) figures[row.id] = carry.figures[row.id];
      if (view.rows.every((row) => figures[row.id])) kept.set(key, { figures });
    }
    carry = null;
    const done = kept.get(key);
    // "Go back" only while the plan's choices are still as the press left them: a choice made since (when to start moving,
    // say) would be put back with it, so the offer ends there
    if (undo && !(undo.planId === String(r.plan.id) && can.sc && phasesText(can.sc) === undo.written)) undo = null;
    const backable = !!undo;
    el.innerHTML = '<p class="hint" style="margin:0 0 8px;">' + esc(MIX_SPEED_WORDS.intro) + '</p>'
      + '<div class="row-flex" style="gap:8px;align-items:center;"><button type="button" data-testid="msRun" data-on-click="workMixSpeedRisk()">' + esc(done ? MIX_SPEED_WORDS.pressAgain : MIX_SPEED_WORDS.press) + '</button><span id="msStatus" class="hint" role="status" aria-live="polite"></span></div>'
      + '<div id="msTable" style="margin-top:10px;"></div>'
      + '<p class="hint" style="margin:8px 0 0;" id="msReading" data-testid="msReading"></p>'
      + (backable ? '<p style="margin:8px 0 0;"><button type="button" class="risk-btn" data-testid="msBack" data-on-click="undoMixLevel()">' + esc(undo.before ? MIX_SPEED_WORDS.backTo.replace('{level}', LEVEL_NAMES[undo.before]) : MIX_SPEED_WORDS.back) + '</button></p>' : '')
      + pathChoiceHtml(paths, y)
      + '<p class="hint" style="margin:10px 0 0;" data-testid="msMixFrom">' + esc(mixFromWords(own)) + (can.ok || !can.why ? '' : ' ' + esc(MIX_SPEED_WORDS.noSave.replace('{why}', can.why))) + '</p>'
      + '<p class="hint" style="margin:6px 0 0;font-size:12px;">' + esc(MIX_SPEED_WORDS.notes) + '</p>';
    paint(done ? done.figures : {});
  };

  /** One press: the pots and how sure for every row, then the earliest age for every row; each row painted as it comes. */
  win.workMixSpeedRisk = async function () {
    const mine = ++run;
    await win.loadMixSpeedRisk();   // the plan as it stands now (the tab's boxes saved first: readPlan)
    if (!view || mine !== run) return;
    const v = view;
    const figures = {};
    const alive = () => mine === run;
    for (const ask of ['chance', 'stop']) {
      const jobs = mixSpeedJobsOf({ plan: v.plan, plans: v.plans, today: v.today, years: v.years, ask });
      for (let i = 0; i < jobs.length; i++) {
        if (!alive()) return;
        const j = jobs[i];
        say((ask === 'chance' ? 'Working out your pension when you stop and how sure: ' : 'Working out the earliest ages: ') + (i + 1) + ' of ' + jobs.length);
        figures[j.id] = { ...(figures[j.id] || {}), [ask]: { working: true } };
        paint(figures);
        let res = null;
        try { res = await runInWorker('fourNumbers', j.job); } catch { res = null; }
        if (!alive()) return;
        const f = res && res.ok ? rowFigures(res.answer) : { ok: false };
        figures[j.id] = { ...(figures[j.id] || {}), [ask]: f };
        paint(figures);
      }
    }
    if (!alive()) return;
    kept.set(v.key, { figures });
    say('');
    const btn = doc.querySelector('[data-testid="msRun"]'); if (btn) btn.textContent = MIX_SPEED_WORDS.pressAgain;
  };

  /** Another path: the table worked again for it (nothing saved). */
  win.setMixSpeedPath = async function (value) {
    const y = Math.round(+value);
    if (!Number.isInteger(y) || y < 0 || y > 15) return;
    years = y;
    run++;   // a table under way for the path before stops painting
    await win.loadMixSpeedRisk();
    if (view && !kept.get(view.key)) await win.workMixSpeedRisk();
    else if (view) { const el = doc.getElementById('msPath'); if (el) el.focus(); }
  };

  /** "Save in this mix": the one key, by the simple view's own choice and the planner's save of `phases`; then the tab repaints. */
  win.saveMixLevel = async function (level) {
    if (!LEVEL_NAMES[level] || !scenario || !persistPhases) return;
    try {
      const sc = await scenario();
      if (!sc) return;
      const p = phaseChoicePatch(sc, 'saving.level', level, { at: nowIso(), today: today() });
      if (!p.ok) { toast(REVIEW.problems[p.problem] || REVIEW.problems.failed, 'error'); return; }
      const before = sc.phases && sc.phases.saving && sc.phases.saving.strategy && LEVEL_NAMES[sc.phases.saving.strategy.level] ? sc.phases.saving.strategy.level : null;
      const done = view && kept.get(view.key);
      run++;
      const wrote = await persistPhases(p.patch.phases);
      undo = { planId: String(sc.id), previous: sc.phases === undefined ? undefined : JSON.parse(JSON.stringify(sc.phases)), before, written: phasesText({ phases: wrote && typeof wrote === 'object' ? wrote : p.patch.phases }) };
      if (done && view) carry = { planId: String(sc.id), years: view.years, figures: done.figures };
      toast(MIX_SPEED_WORDS.saved.replace('{level}', LEVEL_NAMES[level]), 'success');
    } catch (e) { toast(REVIEW.problems.failed, 'error'); return; }
    await afterSave();
  };

  /** "Go back": the phases as they were before the press, as the simple view's Undo puts them back. */
  win.undoMixLevel = async function () {
    if (!undo || !persistPhases) return;
    const u = undo;
    try {
      const sc = await scenario();
      if (!sc || String(sc.id) !== u.planId) { undo = null; return; }
      if (phasesText(sc) !== u.written) { undo = null; toast(MIX_SPEED_WORDS.backGone, 'error'); await win.loadMixSpeedRisk(); return; }
      const done = view && kept.get(view.key);
      run++;
      await persistPhases(u.previous === undefined ? {} : u.previous);
      undo = null;
      if (done && view) carry = { planId: u.planId, years: view.years, figures: done.figures };
      toast(MIX_SPEED_WORDS.backDone, 'success');
    } catch (e) { toast(REVIEW.problems.failed, 'error'); return; }
    await afterSave();
  };
}
