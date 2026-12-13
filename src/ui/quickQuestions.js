/**
 * Quick questions (7.16.0): five questions a person can ask with no account and no plan, each the four numbers with a
 * handful of boxes (six or fewer), answered in a dialog with the same sentence and "What matters most" as the Saving tab
 * (src/ui/fourNumbersView.js), on question A and question B (the engine worker's `fourNumbers` job). Nothing is saved and
 * no plan is made, except by "Open my plan": it keeps the answer, as question A's at the stop it is about, as a plan seed (answers/keep/planSeed.js, the
 * way an answer has always become a plan) and opens the planner's own way in for it (#new-plan:
 * src/ui/components/NewPlanFromSeed.js), which asks a signed-out visitor to sign in or carry on without an account.
 *
 *   QUICK                         the five questions: { id, title, ask, boxes: [{ id, label, min, max, hint?, optional? }] }
 *   quickInputsOf(q, values)      → { ok, inputs, errors }: the boxes as question B's inputs (one person, the full State
 *                                   Pension, what lands in the pension a month), pure
 *   quickLead(q, answer)          → the question's own lead where it differs from the four numbers' (How much do I need?)
 *   openQuickQuestion(win, doc, id, deps)   the dialog. deps: { runInWorker, today(), nowIso() }
 */
import { leversWorkingWords, answerHtml, answerWords, futuresWords } from './fourNumbersView.js';
import { buildPlanSeed, SEED_KEY } from '../answers/keep/planSeed.js';
import { SAVER_RUN } from '../reading/runs.js';
import { aInputsOf } from '../answers/plan/fourNumbers.js';
import { VERSION } from '../constants.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const potWords = (v) => { const a = Math.abs(+v || 0); const step = a < 10000 ? 100 : 1000; return '£' + (Math.round(a / step) * step).toLocaleString('en-GB'); };
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');

const AGE = { id: 'age', label: 'Your age', min: 18, max: 74 };
const POT = { id: 'pot', label: 'In pensions today (£)', min: 0, max: 10_000_000 };
const PAY = { id: 'payIn', label: 'Paid into pensions a month (£)', min: 0, max: 10_000, hint: 'What lands each month: yours with tax relief, and your employer\'s.' };
const SPEND = { id: 'spend', label: 'To spend a month after tax (£)', min: 1, max: 50_000, hint: 'In today\'s money, once you stop.' };
const STOP = { id: 'stopAge', label: 'Stop work at age', min: 18, max: 75 };

export const QUICK = Object.freeze([
  { id: 'retireIn', title: 'Can I retire in X years?', ask: 'chance', boxes: [AGE, { id: 'years', label: 'Years from now', min: 0, max: 40 }, POT, PAY, SPEND] },
  { id: 'whenStop', title: 'When can I stop?', ask: 'stop', boxes: [AGE, POT, PAY, SPEND] },
  { id: 'howMuch', title: 'How much do I need?', ask: 'chance', boxes: [AGE, STOP, SPEND, { ...POT, optional: true }] },
  { id: 'payIn', title: 'How much should I be paying in?', ask: 'payIn', boxes: [AGE, POT, STOP, SPEND, { ...PAY, label: 'Paid into pensions a month now (£)', optional: true }] },
  { id: 'lasts', title: 'Will it last from here?', ask: 'lasts', boxes: [AGE, POT, SPEND, { ...STOP, label: 'Stop (or stopped) work at age', hint: 'Your age today if you have stopped already.' }, { id: 'endAge', label: 'Until age', min: 75, max: 105, optional: true, hint: 'Left blank: an age you have a 1 in 10 chance of living past.' }] }
]);

/** The boxes as B's inputs. Blank optional boxes are £0 (or the default plan-to age). */
export function quickInputsOf(q, values) {
  const errors = {};
  const v = {};
  for (const b of q.boxes) {
    const raw = values && values[b.id] != null ? String(values[b.id]).replace(/[£,\s]/g, '') : '';
    if (raw === '') { if (!b.optional) errors[b.id] = 'required'; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n)) errors[b.id] = 'notANumber';
    else if (n < b.min) errors[b.id] = 'tooLow';
    else if (n > b.max) errors[b.id] = 'tooHigh';
    else v[b.id] = Math.round(n);
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const age = v.age;
  let stop = v.stopAge;
  if (q.id === 'retireIn') stop = age + v.years;
  if (q.id === 'whenStop') stop = Math.min(75, age + 1);
  if (q.id !== 'lasts' && !(stop > age)) return { ok: false, errors: { [q.id === 'retireIn' ? 'years' : 'stopAge']: 'notAhead' } };
  if (q.id === 'lasts' && stop < age) return { ok: false, errors: { stopAge: 'notBefore' } };
  if (stop > 75) return { ok: false, errors: { [q.id === 'retireIn' ? 'years' : 'stopAge']: 'tooHigh' } };
  const inputs = {
    household: 'single',
    you: { age, pot: v.pot || 0, payIn: { kind: 'total', total: v.payIn || 0 }, statePension: { kind: 'full' }, finalSalary: { has: false } },
    stop: { age: stop },
    spend: { kind: 'amount', amount: v.spend },
    ...(isNum(v.endAge) ? { endAge: v.endAge } : {})
  };
  return { ok: true, inputs, errors: {} };
}

export const ERROR_WORDS = Object.freeze({
  required: 'Fill this in.', notANumber: 'A figure, please.', tooLow: 'This is lower than we can work with.', tooHigh: 'This is higher than we can work with.',
  notAhead: 'The stop has to be after your age today.', notBefore: 'This cannot be before your age today.'
});

/** "How much do I need?": the pot that would be enough, as a range across the levels. Null for the other questions. */
export function quickLead(q, a) {
  if (!q || q.id !== 'howMuch' || !a || !a.b || !a.b.pots || !isNum(a.b.pots.balanced)) return null;
  const n = a.numbers;
  const P = a.b.pots;
  return 'To spend ' + pounds(n.spend) + ' a month from ' + n.stopAge + (isNum(n.endAge) ? ' to ' + n.endAge : '') + ', you would need about ' + potWords(P.balanced) + ' in pensions when you stop at Balanced (18 futures of 20): '
    + potWords(P.bold) + ' at Bold, ' + potWords(P.careful) + ' at Careful. That counts the full State Pension from its age. With what you have now and nothing more paid in, it lasts in ' + futuresWords(a.b.chance) + '.';
}

const boxHtml = (b, value, err) => '<label class="hint" style="display:flex;flex-direction:column;gap:2px;margin:0 0 8px;">' + esc(b.label) + (b.optional ? ' <span style="font-weight:normal">(optional)</span>' : '')
  + '<input type="number" inputmode="numeric" id="qq-' + b.id + '" data-testid="qq-' + b.id + '" min="' + b.min + '" max="' + b.max + '" value="' + esc(value ?? '') + '" style="width:100%;max-width:220px;">'
  + (b.hint ? '<span style="font-size:11px;">' + esc(b.hint) + '</span>' : '')
  + (err ? '<span class="qq-err" role="alert" style="color:var(--danger,#ef4444);font-size:12px;">' + esc(ERROR_WORDS[err] || err) + '</span>' : '') + '</label>';

/** The dialog for one quick question. */
export function openQuickQuestion(win, doc, id, deps) {
  const q = QUICK.find((x) => x.id === id) || QUICK[0];
  doc.getElementById('quickQuestionOverlay')?.remove();
  const ov = doc.createElement('div');
  ov.id = 'quickQuestionOverlay';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', q.title);
  ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px 8px;';
  const box = doc.createElement('div');
  box.className = 'card';
  box.style.cssText = 'max-width:560px;width:100%;margin:0;';
  ov.appendChild(box);
  doc.body.appendChild(ov);
  const values = {};
  let answer = null, levers = null, token = null, inputs = null, leverProgress = null, leversFailed = false;
  const close = () => { token = null; ov.remove(); doc.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  doc.addEventListener('keydown', onKey);
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });

  const others = () => '<p class="hint" style="margin:10px 0 0;">Other quick questions: ' + QUICK.filter((x) => x.id !== q.id).map((x) => '<a href="#" data-qq="' + x.id + '">' + esc(x.title) + '</a>').join(' · ') + '</p>';
  const head = () => '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><h2 style="margin:0 0 8px;font-size:18px;">' + esc(q.title) + '</h2><button type="button" class="secondary" data-qq-close aria-label="Close" style="padding:4px 10px;">&times;</button></div>';

  function paintForm(errors = {}) {
    box.innerHTML = head() + '<p class="hint" style="margin:0 0 10px;">No account needed and nothing is saved. Today\'s money, after tax.</p>'
      + q.boxes.map((b) => boxHtml(b, values[b.id], errors[b.id])).join('')
      + '<div class="row-flex" style="margin-top:6px;"><button type="button" data-qq-work data-testid="qq-work">Work it out</button></div>' + others();
    wire();
    const first = box.querySelector('input'); if (first) first.focus();
  }

  function paintAnswer() {
    const lead = quickLead(q, answer);
    let html = answerHtml(answer, levers, { prefix: 'qq', openPlan: answer.status === 'ok', quick: true, progress: leverProgress, leversFailed });
    if (lead) { const w = answerWords(answer); html = html.replace(esc(w.lead), esc(lead)); }
    box.innerHTML = head() + html + '<div class="row-flex" style="margin-top:8px;"><button type="button" class="secondary" data-qq-back data-testid="qq-back">Change the figures</button></div><p class="hint" id="qq-open-note" style="margin:6px 0 0;"></p>' + others();
    wire();
  }

  async function work() {
    q.boxes.forEach((b) => { const el = doc.getElementById('qq-' + b.id); values[b.id] = el ? el.value : ''; });
    const r = quickInputsOf(q, values);
    if (!r.ok) { paintForm(r.errors); return; }
    inputs = r.inputs;
    const my = {}; token = my;
    box.innerHTML = head() + '<div class="loading" role="status"><div class="spinner"></div>Working it out…</div>';
    try {
      const job = { inputs, today: deps.today(), ask: q.ask, set: {} };
      const res = await deps.runInWorker('fourNumbers', job);
      if (token !== my) return;
      if (!res || !res.ok) { paintForm({}); return; }
      answer = res.answer; levers = res.answer && res.answer.status === 'ok' ? null : []; leverProgress = null; leversFailed = false;
      paintAnswer();
      if (answer.status !== 'ok') return;
      // (the list says which change it is on, so the page never looks stuck)
      const lv = await deps.runInWorker('fourNumbers', { ...job, kind: 'levers', base: answer }, (pr) => { if (token === my && pr && pr.n) { leverProgress = pr; const st = doc.getElementById('qqLeversStatus'); if (st) st.textContent = leversWorkingWords(pr); } });
      if (token !== my) return;
      leverProgress = null;
      leversFailed = !(lv && lv.ok);
      levers = lv && lv.ok ? lv.levers : [];
      if (lv && lv.ok) answer = { ...answer, leversBase: lv.leversBase, withoutStatePension: lv.withoutStatePension || null };
      paintAnswer();
    } catch (e) {
      if (token === my) box.innerHTML = head() + '<div class="alert alert-warning">This could not be worked out just now. Try again in a moment.</div><button type="button" class="secondary" data-qq-back>Back</button>';
      wire();
    }
  }

  /** "Open my plan": question A's answer on the figures as answered (the age worked out, for "When can I stop?"), kept as a seed. */
  async function openPlan() {
    const note = doc.getElementById('qq-open-note');
    if (!answer || !inputs) return;
    if (note) note.textContent = 'Making your plan…';
    try {
      const today = deps.today();
      const age = inputs.you.age;
      const stopAge = answer.ask === 'stop' && answer.stop && isNum(answer.stop.age) ? answer.stop.age : inputs.stop.age;
      // question A at the age the answer is about (stopping now included): every outcome can be kept, a "no" too
      const a = aInputsOf(inputs, today, { kind: 'age', age: Math.max(age, stopAge) });
      if (!a.ok) { if (note) note.textContent = 'These figures cannot be made into a plan as they stand.'; return; }
      const result = await deps.runInWorker('whenStop', { inputs: a.inputs, env: { today, ...SAVER_RUN, detail: 'answer' } });
      const seed = buildPlanSeed({ source: 'a', result, env: { today, appVersion: VERSION }, name: null, createdAt: (deps.nowIso ? deps.nowIso() : today + 'T00:00:00.000Z') });
      if (!seed) { if (note) note.textContent = 'These figures cannot be made into a plan as they stand.'; return; }
      win.localStorage.setItem(SEED_KEY, JSON.stringify(seed));
      win.location.hash = '#new-plan';
      win.location.reload();
    } catch (e) {
      if (note) note.textContent = 'Your plan could not be made just now. Try again in a moment.';
    }
  }

  function wire() {
    box.querySelectorAll('[data-qq-close]').forEach((b) => b.addEventListener('click', close));
    box.querySelectorAll('[data-qq-work]').forEach((b) => b.addEventListener('click', work));
    box.querySelectorAll('[data-qq-back]').forEach((b) => b.addEventListener('click', () => paintForm({})));
    box.querySelectorAll('[data-qq]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); close(); openQuickQuestion(win, doc, a.getAttribute('data-qq'), deps); }));
    const open = doc.getElementById('qqOpen'); if (open) open.addEventListener('click', openPlan);
    box.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') work(); }));
  }

  paintForm({});
}
