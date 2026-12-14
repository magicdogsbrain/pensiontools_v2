/**
 * "How much risk for how long" (7.22.0; answers/plan/riskLengthRun.js): the plan's own test run again with only the share in
 * shares while drawing and the years drawn changed, a grid of how often the money lasts the whole time. One set of words and
 * one runner, in one of two places: on the Saving tab for a plan still saving, beside "Which mix lasts best?" (Stress tester →
 * Will it last?, "Compare allocations") for a plan drawing; the other place says where it is and links to it. One press works the grid in the engine
 * worker, a row at a time, each row painted as it comes; a row not yet worked says so. Kept while the page is open; nothing is
 * saved.
 *
 *   installRiskLength(win, doc, { runInWorker, readPlan })   window.loadRiskLength(where), workRiskLength(where), openRiskLength(where)
 *   riskGridHtml(state), riskOwnWords(state)                 the grid as it stands, and the sentence under it
 *   RISK_LENGTH_WORDS                                        the page's words
 */
import { savedNumbersOf } from '../answers/plan/fourNumbersRun.js';
import { mixReads } from '../answers/plan/riskLength.js';
import { STRATEGY_NAME } from '../services/MonthDecision.js';   // the ways' names, equal to the registry's (tests/monthDecision.test.js)
import { futuresWords } from './fourNumbersView.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pc = (x) => Math.round((x || 0) * 100);
const pct1 = (w) => (isNum(w) ? Math.round(w * 1000) / 10 + '%' : '');

export const RISK_LENGTH_WORDS = Object.freeze({
  intro: 'Your plan’s own test, run again with only two things changed: how much of your pension is in shares while you draw on it, and how many years you draw for. Each cell says how often the money lasts the whole time, in the futures tried. None of these is chosen for you, and nothing here is saved.',
  introSaving: 'Your saving years stay as your plan has them; only the mix while you draw and the years you draw for change.',
  introLadder: 'Your way of drawing ({way}) buys a ladder or a floor and counts the part left invested as all in shares, so the share in shares cannot be changed here. The row is your plan as it is, for different lengths.',
  press: 'Work out the grid',
  pressAgain: 'Work it out again',
  notYet: 'Not worked out yet',
  working: 'Working…',
  failed: 'Could not be worked out',
  unbought: 'cannot be bought with your pots',
  cutMany: 'In {n} of the {of} futures tried, your plan paid less than planned in some years.',
  cutOne: 'Your plan paid less than planned in some years.',
  cutCounts: 'This grid counts only the money running out, so a year paid short still counts as lasting.',
  yours: 'your plan',
  corner: 'In shares while you draw',
  lengthsHead: 'Years you draw for',
  notes: 'Every future is counted to the last year of each length, as the line under “Will it last?” counts it. The share in shares is the pension’s split while you draw: shares, then the rest in bonds and cash as your plan splits them.',
  elsewhereSaving: 'Your plan is still saving, so this grid is on the Saving tab, below your mix while saving.',
  elsewhereDrawing: 'Your plan is drawing, so this grid is on Stress tester → Will it last?, below “Compare allocations”.',
  openSaving: 'Open it on the Saving tab',
  openDrawing: 'Open it on Will it last?'
});

const lengthHead = (c, startAge) => c.years + ' years' + (isNum(startAge) && startAge > 0 ? ' (to ' + Math.round(startAge + c.years) + ')' : '');
const shareHead = (r, reads) => (reads ? pc(r.share) + '% in shares' : 'Your plan as it is');

/** The grid as it stands. `st`: { grid: gridFor's result, cells: { [shareIndex]: { working } | { ok, cells: [...] } } }. */
export function riskGridHtml(st) {
  const W = RISK_LENGTH_WORDS;
  const g = st.grid;
  const head = '<tr><th scope="col" style="text-align:left;padding:6px 8px;">' + esc(W.corner) + '</th>'
    + g.cols.map((c) => '<th scope="col" style="text-align:left;padding:6px 8px;">' + esc(lengthHead(c, g.startAge)) + (c.own ? '<br><em style="font-weight:normal;">(' + esc(W.yours) + ')</em>' : '') + '</th>').join('') + '</tr>';
  const body = g.rows.map((r, i) => {
    const row = st.cells && st.cells[i];
    const cell = (c, k) => {
      const mine = r.own && c.own;
      const style = 'padding:6px 8px;border-top:1px solid var(--border);vertical-align:top;' + (mine ? 'font-weight:600;' : '');
      let inner;
      if (!row) inner = '<span class="hint">' + esc(W.notYet) + '</span>';
      else if (row.working) inner = '<span class="hint">' + esc(W.working) + '</span>';
      else if (!row.ok || !row.cells[k]) inner = '<span class="hint">' + esc(W.failed) + '</span>';
      else {
        const x = row.cells[k];
        inner = !x.affordable ? esc(W.unbought) : 'Lasts in ' + esc(futuresWords(x.chance)) + ' <span class="hint">(' + esc(pct1(x.chance)) + ')</span>';
      }
      return '<td data-cell="' + i + '-' + k + '"' + (mine ? ' data-own="1"' : '') + ' style="' + style + '">' + inner + (mine ? ' <em>(' + esc(W.yours) + ')</em>' : '') + '</td>';
    };
    return '<tr data-share="' + pc(r.share) + '"><th scope="row" style="text-align:left;padding:6px 8px;border-top:1px solid var(--border);">' + esc(shareHead(r, g.mixReads)) + (r.own && g.mixReads ? '<br><em style="font-weight:normal;">(' + esc(W.yours) + ')</em>' : '') + '</th>' + g.cols.map(cell).join('') + '</tr>';
  }).join('');
  return '<div class="table-scroll-container"><table data-testid="riskGrid" style="border-collapse:collapse;width:100%;font-size:13px;"><caption class="hint" style="text-align:left;caption-side:top;padding:0 0 4px;">' + esc(W.lengthsHead) + ' →</caption><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
}

/** The sentence under the grid: the plan's own row and column in plain words, no judgement (empty until they are worked). */
export function riskOwnWords(st) {
  const g = st.grid;
  const ri = g.rows.findIndex((r) => r.own);
  const ci = g.cols.findIndex((c) => c.own);
  const row = st.cells && st.cells[ri];
  if (ri < 0 || ci < 0 || !row || !row.ok) return '';
  // every cell the sentence names; one whose count of futures another named cell shares carries its percentage too, so
  // two figures that round to the same count are told apart
  const named = [...row.cells];
  if (g.mixReads && g.rows.length > 1) for (const i of [0, g.rows.length - 1]) if (st.cells && st.cells[i] && st.cells[i].ok) named.push(st.cells[i].cells[ci]);
  const counts = named.filter((x) => x && x.affordable).map((x) => futuresWords(x.chance));
  const shared = (x) => counts.filter((w) => w === futuresWords(x.chance)).length > 1 && named.some((y) => y && y !== x && y.affordable && futuresWords(y.chance) === futuresWords(x.chance) && pct1(y.chance) !== pct1(x.chance));
  const said = (x) => (!x ? 'not worked out' : !x.affordable ? 'it cannot be bought with your pots' : 'the money lasts in ' + futuresWords(x.chance) + (shared(x) ? ' (' + pct1(x.chance) + ')' : ''));
  const L = g.cols[ci];
  const toAge = (c) => (isNum(g.startAge) && g.startAge > 0 ? ', to ' + Math.round(g.startAge + c.years) : '');
  let s = (g.mixReads ? 'Your plan holds ' + pc(g.rows[ri].share) + '% in shares while you draw and' : 'Your plan') + ' draws for ' + L.years + ' years' + toAge(L) + ': ' + said(row.cells[ci]) + '.';
  const others = g.cols.map((c, k) => ({ c, k })).filter((o) => o.k !== ci);
  if (others.length) s += ' The same plan ' + others.map((o) => 'for ' + o.c.years + ' years' + toAge(o.c) + ': ' + said(row.cells[o.k]).replace(/^the money /, '').replace(/^it /, '')).join('; ') + '.';
  if (g.mixReads && g.rows.length > 1) {
    const col = g.rows.map((r, i) => ({ r, x: st.cells && st.cells[i] && st.cells[i].ok ? st.cells[i].cells[ci] : null })).filter((o) => o.x);
    if (col.length === g.rows.length) {
      const lo = col[0], hi = col[col.length - 1];
      s += ' Over ' + L.years + ' years, ' + pc(lo.r.share) + '% in shares: ' + said(lo.x).replace(/^the money /, '').replace(/^it /, '') + '; ' + pc(hi.r.share) + '% in shares: ' + said(hi.x).replace(/^the money /, '').replace(/^it /, '') + '.';
    }
  }
  // the plan's own cell: years paid short are counted as lasting here (the Saving tab's "how sure" counts them as falling
  // short, so the two can differ widely for a plan that stops before its pension can be drawn)
  const own = row.cells[ci];
  const cut = own && own.affordable && own.cut && own.cut.n > 0 ? own.cut : null;
  if (cut) s += ' ' + (cut.of > 1 ? RISK_LENGTH_WORDS.cutMany.replace('{n}', Number(cut.n).toLocaleString('en-GB')).replace('{of}', Number(cut.of).toLocaleString('en-GB')) : RISK_LENGTH_WORDS.cutOne) + ' ' + RISK_LENGTH_WORDS.cutCounts;
  return s;
}

/** Whether a plan is still saving, as the Saving tab reads it (the four numbers: "notSaving" is the one plan that is not). */
const savingOf = (r) => { try { return savedNumbersOf(r.plan, { today: r.today, plans: r.plans }).why !== 'notSaving'; } catch { return false; } };
const keyOf = (r) => { const t = JSON.stringify(r.plan || null); let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0; return (r.plan && r.plan.id) + ':' + r.today + ':' + h.toString(36) + ':' + t.length; };
const HOLDERS = { saving: 'riskLengthSaving', stress: 'riskLengthStress' };

export function installRiskLength(win, doc, { runInWorker, readPlan }) {
  const $ = (id) => doc.getElementById(id);
  const kept = new Map();   // plan key → { grid, cells } worked while the page is open
  let run = 0;

  /** Where the grid lives for this plan: the Saving tab for a plan still saving, else the Stress tester. */
  const homeOf = (r) => (savingOf(r) ? 'saving' : 'stress');

  win.loadRiskLength = async function (where) {
    const el = $(HOLDERS[where]);
    if (!el) return;
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan) { el.innerHTML = ''; return; }
    const home = homeOf(r);
    if (home !== where) {
      const other = home === 'saving' ? 'saving' : 'stress';
      el.innerHTML = '<p class="hint" style="margin:0;" data-testid="riskElsewhere">' + esc(home === 'saving' ? RISK_LENGTH_WORDS.elsewhereSaving : RISK_LENGTH_WORDS.elsewhereDrawing)
        + ' <button type="button" class="risk-btn" style="padding:1px 8px;font-size:12px;" data-on-click="openRiskLength(\'' + other + '\')">' + esc(home === 'saving' ? RISK_LENGTH_WORDS.openSaving : RISK_LENGTH_WORDS.openDrawing) + '</button></p>';
      return;
    }
    const ss = (r.plan.stressTool && r.plan.stressTool.settings) || {};
    const reads = mixReads({ strategyId: ss.strategyId || 'pots-and-valves' });
    const done = kept.get(keyOf(r));
    const way = STRATEGY_NAME[ss.strategyId] || ss.strategyId || '';
    el.innerHTML = '<p class="hint" style="margin:0 0 8px;">' + esc(RISK_LENGTH_WORDS.intro) + (home === 'saving' ? ' ' + esc(RISK_LENGTH_WORDS.introSaving) : '') + '</p>'
      + (reads ? '' : '<p style="margin:0 0 8px;" data-testid="riskLadder">' + esc(RISK_LENGTH_WORDS.introLadder.replace('{way}', way)) + '</p>')
      + '<div class="row-flex" style="gap:8px;align-items:center;"><button type="button" data-testid="riskRun-' + where + '" data-on-click="workRiskLength(\'' + where + '\')">' + esc(done ? RISK_LENGTH_WORDS.pressAgain : RISK_LENGTH_WORDS.press) + '</button><span id="riskStatus-' + where + '" class="hint" role="status" aria-live="polite"></span></div>'
      + '<div id="riskGrid-' + where + '" style="margin-top:10px;">' + (done ? riskGridHtml(done) : '') + '</div>'
      + '<p class="hint" style="margin:8px 0 0;" data-testid="riskOwn-' + where + '">' + (done ? esc(riskOwnWords(done)) : '') + '</p>'
      + '<p class="hint" style="margin:6px 0 0;font-size:12px;">' + esc(RISK_LENGTH_WORDS.notes) + '</p>';
  };

  /** One press: the grid's shape, then each row (a share in shares across every length), painted as it comes. */
  win.workRiskLength = async function (where) {
    const mine = ++run;
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan || mine !== run) return;
    const say = (t) => { const el = $('riskStatus-' + where); if (el) el.textContent = t || ''; };
    const paint = (st) => {
      const g = $('riskGrid-' + where); if (g) g.innerHTML = riskGridHtml(st);
      const o = doc.querySelector('[data-testid="riskOwn-' + where + '"]'); if (o) o.textContent = riskOwnWords(st);
    };
    say(RISK_LENGTH_WORDS.working);
    let grid = null;
    try { grid = await runInWorker('riskLength', { plan: r.plan, today: r.today }); } catch { grid = null; }
    if (mine !== run) return;
    if (!grid || !grid.ok) { say(RISK_LENGTH_WORDS.failed); return; }
    const st = { grid, cells: {} };
    paint(st);
    for (let i = 0; i < grid.rows.length; i++) {
      if (mine !== run) return;
      say('Working out the grid: row ' + (i + 1) + ' of ' + grid.rows.length);
      st.cells[i] = { working: true };
      paint(st);
      const row = grid.rows[i];
      let res = null;
      try { res = await runInWorker('riskLength', { plan: r.plan, today: r.today, cells: grid.cols.map((c) => ({ share: row.share, years: c.years, own: row.own })) }); } catch { res = null; }
      if (mine !== run) return;
      st.cells[i] = res && Array.isArray(res.cells) ? { ok: true, cells: res.cells } : { ok: false };
      paint(st);
    }
    kept.set(keyOf(r), st);
    say('');
    const btn = doc.querySelector('[data-testid="riskRun-' + where + '"]'); if (btn) btn.textContent = RISK_LENGTH_WORDS.pressAgain;
  };

  /** The link from the other place: the tab (and sub-page) the grid is on, scrolled to it. */
  win.openRiskLength = function (where) {
    if (where === 'stress') {
      if (typeof win.switchToTab === 'function') win.switchToTab('stress');
      const sub = doc.querySelector('.sub-tab[data-stresstab="montecarlo"]'); if (sub) sub.click();
    } else if (typeof win.switchToTab === 'function') win.switchToTab('accumulation');
    const card = $(where === 'stress' ? 'riskLengthStressCard' : 'riskLengthSavingCard');
    if (card && card.scrollIntoView) win.setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  };
}
