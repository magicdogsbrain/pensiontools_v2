/**
 * "Your mix: speed and risk" on the Saving tab (7.22.0; answers/plan/mixSpeedRisk.js): one press works the table in the
 * engine worker, a row at a time (the four numbers' own job), first the pension when you stop and how sure, then the earliest
 * age; the choice under the table works it again on another path. Nothing is saved by looking: no write is made here.
 * The planner has no single control on the Saving tab that sets the mix while saving, so no row offers to use its mix: the
 * page says where that mix is set instead.
 *
 *   installMixSpeedRisk(win, doc, { runInWorker, readPlan })   window.loadMixSpeedRisk, workMixSpeedRisk, setMixSpeedPath
 *   mixSpeedTableHtml(state)                                   the table as it stands (rows not yet worked say so)
 *   MIX_SPEED_WORDS                                            the page's words
 */
import { ownMixOf, rowsOf, pathsOf, mixSpeedJobsOf, rowFigures } from '../answers/plan/mixSpeedRisk.js';
import { futuresWords, LEVEL_WORDS } from './fourNumbersView.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** A pot to the nearest £1,000 (to £100 under £10,000), as the four numbers say a range. */
const potWords = (v) => { const a = Math.abs(+v || 0); const step = a < 10000 ? 100 : 1000; return '£' + (Math.round(a / step) * step).toLocaleString('en-GB'); };
const pct = (w) => (isNum(w) ? Math.round(w * 1000) / 10 + '%' : '');
const whole = (x) => Math.round((x || 0) * 100);
const yearsWords = (n) => (n === 1 ? 'one year' : n + ' years');

export const MIX_SPEED_WORDS = Object.freeze({
  intro: 'Your plan with only the mix you save in changed, everything else as your plan has it, on the same futures: what happened in the futures tried. None of these is chosen for you, and nothing here is saved.',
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
  notes: 'Today’s money. Your pension when you stop is before any tax-free cash. How sure is counted by how long people live, as the four numbers count it. The earliest age keeps what you pay in and what you spend as they are.',
  mixFrom: {
    level: 'Your plan saves at the level chosen under “While you save” on “Your review” in the simple view ({level}). That is where it changes.',
    holdings: 'Your plan saves in the mix you hold, as you agreed it on the Moving tab. A level chosen under “While you save” on “Your review” in the simple view would take its place.',
    kept: 'Your plan saves in the mix kept from the answer it was made from. A level chosen under “While you save” on “Your review” in the simple view would take its place.',
    plan: 'Your plan saves in its own mix, the split in Stress tester → Settings. A level chosen under “While you save” on “Your review” in the simple view would take its place.'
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

/** The table as it stands. `state`: { rows, figures: { [id]: { chance?, stop? } }, level, working }. */
export function mixSpeedTableHtml(st) {
  const W = MIX_SPEED_WORDS;
  const L = LEVEL_WORDS[st.level] || LEVEL_WORDS.balanced;
  const cell = (inner, label) => '<td data-label="' + esc(label) + '" style="padding:6px 8px;border-top:1px solid var(--border);vertical-align:top;">' + inner + '</td>';
  const notYet = '<span class="hint">' + esc(W.notYet) + '</span>';
  let h = '<div class="table-scroll-container"><table data-testid="mixSpeedTable" style="border-collapse:collapse;width:100%;font-size:13px;"><thead><tr>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.mix) + '</th>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.pots) + '<br><span class="hint" style="font-weight:normal;">' + esc(W.potsSub) + '</span></th>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.chance) + '<br><span class="hint" style="font-weight:normal;">' + esc(W.chanceSub) + '</span></th>'
    + '<th style="text-align:left;padding:6px 8px;">' + esc(W.head.stop) + '<br><span class="hint" style="font-weight:normal;">' + esc('at ' + L.name + ' (' + L.need + ' futures of 20)') + '</span></th>'
    + '</tr></thead><tbody>';
  for (const r of st.rows) {
    const f = (st.figures && st.figures[r.id]) || {};
    const c = f.chance, s = f.stop;
    const mix = '<strong>' + esc(W.rows[r.id] || r.id) + '</strong>' + (r.own ? ' <em>(' + esc(W.yours) + ')</em>' : '') + '<br><span class="hint">' + esc(mixWords(r.mix)) + '</span>';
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

export function installMixSpeedRisk(win, doc, { runInWorker, readPlan }) {
  const $ = (id) => doc.getElementById(id);
  const kept = new Map();       // key → { figures } worked while the page is open
  let years = null;             // the path chosen here (null: the plan's own)
  let run = 0;                  // the run under way (a newer press or choice ends an older one's painting)
  let view = null;              // { plan, plans, today, own, rows, paths, key }

  const paintTable = (st) => { const el = $('msTable'); if (el) el.innerHTML = mixSpeedTableHtml(st); };
  const say = (t) => { const el = $('msStatus'); if (el) el.textContent = t || ''; };

  win.loadMixSpeedRisk = async function () {
    const el = $('mixSpeedBody');
    if (!el) return;
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan) { el.innerHTML = '<p class="hint">' + esc(MIX_SPEED_WORDS.notSaving) + '</p>'; view = null; return; }
    const own = ownMixOf(r.plan, { today: r.today, plans: r.plans });
    if (!own.ok) { el.innerHTML = '<p class="hint" data-testid="msNotSaving">' + esc(own.why === 'noAim' ? MIX_SPEED_WORDS.noAim : MIX_SPEED_WORDS.notSaving) + '</p>'; view = null; return; }
    if (view && view.plan && view.plan.id !== r.plan.id) years = null;   // another plan: its own path again
    const paths = pathsOf(own);
    const y = years == null ? own.moveYears : years;
    const key = keyOf(r.plan, y);
    view = { plan: r.plan, plans: r.plans, today: r.today, own, rows: rowsOf(own), paths, key, years: y };
    const done = kept.get(key);
    el.innerHTML = '<p class="hint" style="margin:0 0 8px;">' + esc(MIX_SPEED_WORDS.intro) + '</p>'
      + '<div class="row-flex" style="gap:8px;align-items:center;"><button type="button" data-testid="msRun" data-on-click="workMixSpeedRisk()">' + esc(done ? MIX_SPEED_WORDS.pressAgain : MIX_SPEED_WORDS.press) + '</button><span id="msStatus" class="hint" role="status" aria-live="polite"></span></div>'
      + '<div id="msTable" style="margin-top:10px;"></div>'
      + pathChoiceHtml(paths, y)
      + '<p class="hint" style="margin:10px 0 0;" data-testid="msMixFrom">' + esc(mixFromWords(own)) + ' Nothing here is saved.</p>'
      + '<p class="hint" style="margin:6px 0 0;font-size:12px;">' + esc(MIX_SPEED_WORDS.notes) + '</p>';
    paintTable({ rows: view.rows, figures: done ? done.figures : {}, level: own.numbers ? own.numbers.level : 'balanced' });
  };

  /** One press: the pots and how sure for every row, then the earliest age for every row; each row painted as it comes. */
  win.workMixSpeedRisk = async function () {
    const mine = ++run;
    await win.loadMixSpeedRisk();   // the plan as it stands now (the tab's boxes saved first: readPlan)
    if (!view || mine !== run) return;
    const v = view;
    const level = v.own.numbers ? v.own.numbers.level : 'balanced';
    const figures = {};
    const st = () => ({ rows: v.rows, figures, level });
    const alive = () => mine === run;
    for (const ask of ['chance', 'stop']) {
      const jobs = mixSpeedJobsOf({ plan: v.plan, plans: v.plans, today: v.today, years: v.years, ask });
      for (let i = 0; i < jobs.length; i++) {
        if (!alive()) return;
        const j = jobs[i];
        say((ask === 'chance' ? 'Working out your pension when you stop and how sure: ' : 'Working out the earliest ages: ') + (i + 1) + ' of ' + jobs.length);
        figures[j.id] = { ...(figures[j.id] || {}), [ask]: { working: true } };
        paintTable(st());
        let res = null;
        try { res = await runInWorker('fourNumbers', j.job); } catch { res = null; }
        if (!alive()) return;
        const f = res && res.ok ? rowFigures(res.answer) : { ok: false };
        figures[j.id] = { ...(figures[j.id] || {}), [ask]: f };
        paintTable(st());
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
}
