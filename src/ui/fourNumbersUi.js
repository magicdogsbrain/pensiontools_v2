/**
 * The four numbers at the top of the Saving tab (7.16.0): the plan's own figures in five boxes, the five questions, "Work
 * it out" in the engine worker (the `fourNumbers` job), the answer with what matters most, and "Use these in my plan".
 * Trying never saves and never makes a plan; only "Use these in my plan" writes, through the plan's own writes
 * (ScenarioRepository.saveActiveFourNumbers), and a locked plan refuses it in words and still shows the answer.
 *
 *   installFourNumbers(win, doc, deps)
 *     deps: { readPlan() → { plan, plans, today } | null, runInWorker, save(set) → { ok, problem?, written? },
 *             afterSave(), showToast }
 *   win.loadFourNumbers()   the boxes from the plan as read (no run)
 *   win.workFourNumbers()   the answer, then what matters most
 *   win.useFourNumbers()    the one write
 *   win.copyFourNumbers()   the answer as plain text
 */
import { savedNumbersOf } from '../answers/plan/fourNumbersRun.js';
import { numbersFormHtml, leversWorkingWords, answerHtml, answerText, ASK_ORDER, whatIfsHtml, whatIfResultHtml, NOT_MODELLED } from './fourNumbersView.js';
import { listScenariosAsync, getActiveScenarioId, saveActiveFourNumbers, getActiveScenarioAsStored, saveActivePhases } from '../storage/ScenarioRepository.js';
import { entriesOf as entriesOfPlans } from './homeBannerUi.js';
import { todayOf, dayKeyOf, momentOf } from '../reading/clock.js';
import { openQuickQuestion } from './quickQuestions.js';
import { installMixSpeedRisk } from './mixSpeedRiskUi.js';
import { installRiskLength } from './riskLengthUi.js';
import { installTools } from './toolsUi.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The box each ask works out (the others are fixed); lasts and chance work out none of the four. */
export const ASK_BOX = Object.freeze({ payIn: 'PayIn', stop: 'StopAge', spend: 'Spend', lasts: null, chance: null });

export const FOUR_WORDS = Object.freeze({
  intro: 'When you stop, what you spend, what you pay in, and how sure you want to be: fix the others and work one out. Trying figures here changes nothing in your plan until you press "Use these in my plan".',
  notSaving: 'The four numbers are for the years before you stop. This plan has stopped, or has no age to stop at: "About you and when" on Stress tester → Settings sets one.',
  noAim: 'Add what you want to spend a year (Stress tester → Settings, "Your income shape") and the four numbers can be worked out.',
  working: 'Working it out…',
  failed: 'This could not be worked out just now. Try again in a moment.',
  notThisOne: 'This question could not be worked out on this plan\'s figures. The other questions may still answer it.',
  whatIfNot: 'This what-if was not worked out: this plan\'s settings cannot take that change as they stand.',
  locked: 'This plan is locked, so nothing here is saved to it. The answer above is what these figures would give.',
  saved: 'Saved to your plan.',
  same: 'Your plan already has these figures.',
  problems: 'Some of these figures cannot go into the plan as they are: check the ages and amounts.',
  notSavingWrite: 'This plan is not still saving, so these figures are not saved to it.'
});

/** The numbers typed, read back: whole figures, blank boxes left out. */
export function typedNumbers(doc, prefix = 'fn') {
  const v = (id) => { const el = doc.getElementById(prefix + id); if (!el || String(el.value).trim() === '') return null; const n = Number(String(el.value).replace(/[£,\s]/g, '')); return Number.isFinite(n) ? n : null; };
  const lvEl = doc.getElementById(prefix + 'Level');
  const askEl = doc.querySelector('input[name="' + prefix + 'Ask"]:checked');
  return { stopAge: v('StopAge'), spend: v('Spend'), endAge: v('EndAge'), payIn: v('PayIn'), level: lvEl ? lvEl.value : 'balanced', ask: askEl ? askEl.value : 'chance' };
}

/** The set handed to the job: the boxes typed, less the one being worked out. */
export function setOf(typed) {
  const set = {};
  for (const k of ['stopAge', 'spend', 'endAge', 'payIn']) if (isNum(typed[k])) set[k] = typed[k];
  set.level = typed.level;
  if (typed.ask === 'payIn') delete set.payIn;
  if (typed.ask === 'stop') delete set.stopAge;
  if (typed.ask === 'spend') delete set.spend;
  return set;
}

/** The figure an answer worked out, for its box: the pay-in, the stop age or the amount a month. */
export function workedFigure(a) {
  if (!a) return null;
  if (a.ask === 'payIn' && a.payIn && isNum(a.payIn.total)) return Math.round(a.payIn.total);
  if (a.ask === 'stop' && a.stop && isNum(a.stop.age)) return a.stop.age;
  if (a.ask === 'spend' && a.spend && isNum(a.spend.monthly)) return Math.round(a.spend.monthly);
  return null;
}

export function installFourNumbers(win, doc, deps) {
  const P = 'fn';
  const $ = (id) => doc.getElementById(id);
  let token = null;
  let last = null;   // { answer, levers, set }

  const markAsk = () => {
    const ask = (doc.querySelector('input[name="' + P + 'Ask"]:checked') || {}).value || 'chance';
    for (const k of ASK_ORDER) { const id = ASK_BOX[k]; if (!id) continue; const el = $(P + id); if (el) { el.disabled = k === ask; el.title = k === ask ? 'Worked out when you press "Work it out"' : ''; } }
  };

  win.loadFourNumbers = async function () {
    const el = $('fourNumbersBody');
    if (!el) return;
    try {
      const r = await deps.readPlan();
      if (!r || !r.plan) { el.innerHTML = '<p class="hint">' + esc(FOUR_WORDS.notSaving) + '</p>'; return; }
      const s = savedNumbersOf(r.plan, { today: r.today, plans: r.plans });
      if (!s.ok) { el.innerHTML = '<p class="hint" data-testid="fnNotSaving">' + esc(s.why === 'noAim' ? FOUR_WORDS.noAim : FOUR_WORDS.notSaving) + '</p>'; return; }
      const ask = last && last.answer ? last.answer.ask : 'chance';
      el.innerHTML = '<p class="hint" style="margin:0 0 8px;">' + esc(FOUR_WORDS.intro) + '</p>' + numbersFormHtml(s.saved, { prefix: P, ask }) + '<div id="fnResult" style="margin-top:12px;"></div><p class="hint" style="margin:10px 0 0;font-size:12px;" data-testid="fnNotModelled">' + esc(NOT_MODELLED) + '</p>';
      doc.querySelectorAll('input[name="' + P + 'Ask"]').forEach((x) => x.addEventListener('change', markAsk));
      markAsk();
      last = null;
    } catch (e) { console.error('four numbers', e); el.innerHTML = '<p class="hint">' + esc(FOUR_WORDS.failed) + '</p>'; }
  };

  win.workFourNumbers = async function () {
    const out = $('fnResult');
    if (!out) return;
    const typed = typedNumbers(doc, P);
    const set = setOf(typed);
    const my = {}; token = my;
    const alive = () => token === my;
    out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>' + esc(FOUR_WORDS.working) + '</div>';
    try {
      const r = await deps.readPlan();
      if (!r || !r.plan) { out.innerHTML = '<p class="hint">' + esc(FOUR_WORDS.notSaving) + '</p>'; return; }
      const job = { plan: r.plan, plans: r.plans, today: r.today, ask: typed.ask, set };
      const res = await deps.runInWorker('fourNumbers', job, (pr) => { if (alive() && pr && pr.n) out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>' + esc(FOUR_WORDS.working) + ' (' + (pr.i || 0) + ' of ' + pr.n + ')</div>'; });
      if (!alive()) return;
      if (!res || !res.ok) { out.innerHTML = '<p class="hint">' + esc(res && res.why === 'noAim' ? FOUR_WORDS.noAim : res && res.why === 'failed' ? FOUR_WORDS.notThisOne : FOUR_WORDS.notSaving) + '</p>'; return; }
      const answer = res.answer;
      const fig = workedFigure(answer);
      const box = ASK_BOX[answer.ask] ? $(P + ASK_BOX[answer.ask]) : null;
      if (box && fig !== null) box.value = String(fig);
      last = { answer, levers: answer.status === 'ok' ? null : [], set: { ...set, ...(answer.ask === 'payIn' && fig !== null ? { payIn: fig } : {}), ...(answer.ask === 'stop' && fig !== null ? { stopAge: fig } : {}), ...(answer.ask === 'spend' && fig !== null ? { spend: fig } : {}) } };
      const paint = () => { out.innerHTML = answerHtml(last.answer, last.levers, { prefix: P, useButton: answer.status === 'ok', leversFailed: !!last.leversFailed }) + '<p class="rv-noprint" style="margin-top:6px;"><a href="#" data-on-click="copyFourNumbers(); return false;">Copy as text</a></p>' + (answer.status === 'ok' ? whatIfsHtml({ prefix: P }) : ''); };
      paint();
      if (answer.status !== 'ok') return;
      // (the list says which change it is on, so the page never looks stuck)
      const lv = await deps.runInWorker('fourNumbers', { ...job, kind: 'levers', base: answer }, (pr) => { if (alive() && pr && pr.n) { const st = $(P + 'LeversStatus'); if (st) st.textContent = leversWorkingWords(pr); } });
      if (!alive()) return;
      last.leversFailed = !(lv && lv.ok);
      last.levers = lv && lv.ok ? lv.levers : [];
      if (lv && lv.ok) last.answer = { ...last.answer, leversBase: lv.leversBase, withoutStatePension: lv.withoutStatePension || null };
      paint();
    } catch (e) {
      console.error('four numbers', e); if (alive()) out.innerHTML = '<div class="alert alert-warning">' + esc(FOUR_WORDS.failed) + '</div>';
    }
  };

  // What if…: the same ask on changed figures, from the boxes as typed; one press, nothing saved
  let wiToken = null;
  win.whatIfFourNumbers = async function (id) {
    const out = $(P + 'WhatIfResult');
    if (!out || !last) return;
    const num = (k) => { const el = $(P + k); const v = el ? parseFloat(String(el.value).replace(/[£,\s]/g, '')) : NaN; return Number.isFinite(v) ? v : null; };
    const whatIf = id === 'lumpNow' ? { id, amount: num('WiLump') } : id === 'partTime' ? { id, yearly: num('WiPtYearly'), years: num('WiPtYears') } : id;
    const my = {}; wiToken = my;
    out.innerHTML = '<div class="loading" role="status"><div class="spinner"></div>' + esc(FOUR_WORDS.working) + '</div>';
    try {
      const r = await deps.readPlan();
      if (wiToken !== my) return;
      if (!r || !r.plan) { out.innerHTML = '<p class="hint">' + esc(FOUR_WORDS.notSaving) + '</p>'; return; }
      const res = await deps.runInWorker('fourNumbers', { plan: r.plan, plans: r.plans, today: r.today, ask: last.answer.ask, set: last.set, kind: 'whatIf', whatIf });
      if (wiToken !== my) return;
      out.innerHTML = res && res.ok ? whatIfResultHtml(res.whatIf, { prefix: P }) : '<p class="hint">' + esc(res && res.why === 'failed' ? FOUR_WORDS.whatIfNot : FOUR_WORDS.failed) + '</p>';
    } catch (e) {
      if (wiToken === my) out.innerHTML = '<div class="alert alert-warning">' + esc(FOUR_WORDS.failed) + '</div>';
    }
  };

  win.useFourNumbers = async function () {
    const note = $(P + 'UseNote');
    if (!last) return;
    const typed = typedNumbers(doc, P);
    const set = { ...setOf({ ...typed, ask: 'chance' }) };
    try {
      const r = await deps.save(set);
      const words = r && r.ok ? (r.written ? FOUR_WORDS.saved : FOUR_WORDS.same) : r && r.problem === 'locked' ? FOUR_WORDS.locked : r && r.problem === 'notSaving' ? FOUR_WORDS.notSavingWrite : FOUR_WORDS.problems;
      if (note) note.textContent = words;
      if (deps.showToast) deps.showToast(words, r && r.ok ? 'success' : 'warning', 5000);
      if (r && r.ok && r.written && deps.afterSave) await deps.afterSave();
    } catch (e) {
      if (note) note.textContent = FOUR_WORDS.problems;
    }
  };

  win.copyFourNumbers = async function () {
    if (!last) return;
    const text = answerText(last.answer, last.levers);
    try { await win.navigator.clipboard.writeText(text); if (deps.showToast) deps.showToast('The answer is copied as text.', 'success'); }
    catch (e) {
      const out = $('fnResult');
      if (!out) return;
      const box = doc.createElement('textarea'); box.value = text; box.setAttribute('readonly', ''); box.style.cssText = 'width:100%;height:180px;margin-top:8px;';
      out.append(box); box.select();
    }
  };
}

/** The active plan as the block reads it: the plans entered as the planner reads them (homeBannerUi entriesOf), on today. */
export async function activePlanRead() {
  const [plans, id] = await Promise.all([listScenariosAsync(), getActiveScenarioId()]);
  const now = todayOf();
  const entries = entriesOfPlans(plans, now);
  const entry = entries.find((e) => e && e.plan && String(e.plan.id) === String(id));
  return entry ? { plan: entry.plan, plans: entries.map((e) => e.plan).filter(Boolean), today: dayKeyOf(now) } : null;
}

/**
 * The planner's wiring (index.html, one call): the four numbers on the Saving tab, read from the active plan after the
 * tab's own boxes have saved (`flush`) and the market data is in (`ready`), written by saveActiveFourNumbers; and
 * window.openQuickQuestion for the front page and the tab's links. A seed is stamped with the moment, never the day's noon
 * (a seed stamped ahead of now is refused).
 */
export function installSavingPage(win, doc, { runInWorker, showToast, flush = async () => {}, ready = async () => {}, afterSave = async () => {} }) {
  const readPlan = async () => { await flush(); await ready(); return activePlanRead(); };
  installFourNumbers(win, doc, { readPlan, runInWorker, save: (set) => saveActiveFourNumbers(set), showToast, afterSave });
  win.openQuickQuestion = (id) => openQuickQuestion(win, doc, id, { runInWorker, today: () => dayKeyOf(todayOf()), nowIso: () => momentOf().toISOString() });
  // (7.22.0) "Your mix: speed and risk" below the four numbers, drawn with them when the tab opens (nothing is run until asked)
  // and "How much risk for how long" below it for a plan still saving (a plan drawing has it on the Stress tester: a link here)
  // ("Save in this mix": the simple view's own choice of the saving level, through the planner's save of `phases`, as the
  // Moving tab's "Start moving" writes; the tab repainted after it)
  installMixSpeedRisk(win, doc, { runInWorker, readPlan, scenario: () => getActiveScenarioAsStored(), persistPhases: (ph) => saveActivePhases(ph), afterSave, toast: showToast, today: () => dayKeyOf(todayOf()), nowIso: () => momentOf().toISOString() });
  installRiskLength(win, doc, { runInWorker, readPlan });
  // (7.23.0) the Tools tab and its dialog from the front page: read the plan as the Saving tab does, and write nothing
  installTools(win, doc, { runInWorker, readPlan, today: () => dayKeyOf(todayOf()) });
  const loadFour = win.loadFourNumbers;
  win.loadFourNumbers = async function () { await loadFour(); await win.loadMixSpeedRisk(); await win.loadRiskLength('saving'); };
}
