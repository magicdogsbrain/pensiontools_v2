/**
 * The facts a locked plan can put right (services/FactChange.js), on the page. Pure: HTML strings and plain words from a plan's
 * Stress settings, its timing and the day; nothing is read from the page or written here (src/ui/factChangeUi.js does that).
 *
 *   factLinesOf(stress, ctx)          { finalSalary, statePension, lumpSums, otherIncome }: each fact in one line, as the card says it
 *   factCardHtml(view)                the card on Stress tester → Settings (a locked plan, not closed), with the open form if any
 *   draftOf(kind, stress, ctx)        what a fact's form opens with
 *   valuesOf(kind, draft, stress, ctx)  { values } for FactChange.factChangePatch, or { problem } in words (the form's own checks)
 *   changeSentence(entry, stress, ctx)  "Final-salary pension: was …; now …." (the saved line, the plan document's list)
 *   factChangesListHtml(plan, ctx)    "Put right since this was written" for the plan document's view; '' when nothing was
 *
 * `ctx`: { now (a Date, the planner's day), plan (for the State Pension's reader) }. Words tell, never instruct.
 */
import { FACT_KINDS, KIND_ORDER, dbInPaymentOf, factChangesSince } from '../services/FactChange.js';
import { deriveTiming, taxYearLabel, taxYearStartOf } from '../services/PlanTiming.js';
import { dbStartAgeOf, dbStartYearOfAge, dbStartWords } from './dbStartSetting.js';
import { statePensionOf, spDayOf, spDayWords } from '../reading/statePension.js';
import { spKindForSave, spKindOfSettings, FULL_SP_WEEKLY } from './spKindBox.js';
import { moneyProblem, ageProblem, spDateProblem } from '../services/FieldChecks.js';
import { todayOf, dayKeyOf } from '../reading/clock.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayWordsOf = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || '')); return m ? +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };

export const FACT_WORDS = Object.freeze({
  title: 'Facts you can put right without unlocking',
  intro: 'Your plan stays as you locked it: your income, your start and your way of drawing. These are facts it is tested on. If one is wrong or has changed, you can put it right here. Each change is dated and listed.',
  button: 'Put this right',
  labels: { finalSalary: 'Final-salary pension', statePension: 'State Pension', lumpSums: 'Money expected later', otherIncome: 'Other income' },
  none: 'none',
  save: 'Save', cancel: 'Cancel', saving: 'Saving…',
  savedOn: 'Put right on {day}: {sentence}',
  nothing: 'Nothing has changed: that is what the plan already holds.',
  stale: 'This plan has changed since this page read it, so nothing was saved. It is shown again as it is now; you can make the change again.',
  closed: 'This plan is closed and is kept as it was.',
  failed: 'That could not be saved. Nothing has changed.',
  fs: {
    amount: 'Final-salary pension, a year before tax (£)',
    amountHint: 'As your scheme states it, in today’s money. Leave it at 0 if you have none.',
    when: 'When it is paid',
    paid: 'It is already being paid',
    atAge: 'It starts at age',
    rises: 'How it rises',
    needAge: 'Enter the age this pension starts.'
  },
  sp: {
    kind: 'Your State Pension',
    full: 'The full amount', forecast: 'My forecast', none: 'None',
    weekly: 'Your forecast, a week (£)',
    date: 'State Pension start date',
    datePlaceholder: 'e.g. 6 May 2040',
    needWeekly: 'Type your forecast a week, as your forecast letter states it.',
    needDate: 'Type the date your State Pension starts, like “6 May 2040”.'
  },
  lumps: {
    label: 'What it is', amount: 'Amount (£)', year: 'Tax year', as: 'It comes as',
    add: '+ Add a lump sum', remove: 'Remove', empty: 'No lump sums expected.',
    as_cash: 'Cash lump sum', as_pension: 'Inherited pension', as_isa: 'Inherited ISA',
    placeholder: 'e.g. Inheritance'
  },
  other: {
    amount: 'Other income or pension, a year before tax (£)',
    streams: 'Income for some years',
    label: 'What it is', annual: 'A year (£)', from: 'From', to: 'To', toEnd: 'the end of the plan', rises: 'How it rises',
    add: '+ Add income for some years', remove: 'Remove', placeholder: 'e.g. Part-time work'
  },
  rises: { lpi5: 'CPI capped at 5% (typical LPI)', cpi: 'Full CPI', level: 'Level (no increases)' },
  risesWords: { lpi5: 'rising with prices up to 5%', cpi: 'rising with prices', level: 'not rising with prices' },
  listTitle: 'Put right since this was written',
  listHint: 'Facts put right on the locked plan since this document was written. The document itself is kept as it was.'
});
const W = FACT_WORDS;

/** The plan's timing as the card reads it: its first tax year, the age in it, this tax year, its length. */
export function timingOf(stress, now) {
  let t = null;
  try { t = deriveTiming(stress || {}, now); } catch { t = null; }
  const fty = t && +t.firstTaxYear > 0 ? +t.firstTaxYear : null;
  const age0 = t && +t.shapeAgeNow > 0 ? Math.round(+t.shapeAgeNow) : null;
  return { fty, age0, thisTY: taxYearStartOf(now), duration: Math.max(1, Math.round(+(stress && stress.duration) || 35)) };
}
const tyOf = (T, y) => (T.fty != null && num(y) != null ? T.fty + Math.round(+y) : null);
const tyWords = (T, y) => { const Y = tyOf(T, y); return Y != null ? taxYearLabel(Y) : 'plan year ' + Math.round(+y || 0); };

// ---- each fact in one line -----------------------------------------------------------------------------------------------

function finalSalaryLine(s, T) {
  if (!(+s.dbAmount > 0)) return W.none;
  const rises = W.risesWords[s.dbIndexation] || W.risesWords.lpi5;
  if (dbInPaymentOf(s)) return pounds(s.dbAmount) + ' a year before tax, being paid, ' + rises;
  const age = dbStartAgeOf(s, T.age0);
  const Y = T.age0 != null && age != null ? T.fty + (age - T.age0) : tyOf(T, +s.dbStartYear || 0);
  const when = age != null && Y != null ? (Y >= T.thisTY ? 'starting at ' + age + ' (' + taxYearLabel(Y) + ')' : 'paid from age ' + age + ' (' + taxYearLabel(Y) + ')') : 'starting in ' + tyWords(T, +s.dbStartYear || 0);
  return pounds(s.dbAmount) + ' a year before tax, ' + when + ', ' + rises;
}

function statePensionLine(s, ctx) {
  const plan = { ...(isObj(ctx.plan) ? ctx.plan : {}), planDocument: null, stressTool: { settings: s } };
  let sp = null;
  try { sp = statePensionOf(plan, { now: ctx.now }); } catch { sp = null; }
  if (!sp || sp.kind === 'none' || !(+sp.year > 0)) return W.none;
  // a start already behind today reads "since": "from 2 March 2026" said in December would read as still to come
  const began = !!sp.startDate && String(sp.startDate) <= dayKeyOf(ctx.now instanceof Date ? ctx.now : todayOf());
  const from = sp.startWords ? (began ? ' since ' : ' from ') + sp.startWords : sp.startAge != null ? ' from age ' + (sp.startMonths > 0 && sp.startAgeWords ? sp.startAgeWords : sp.startAge) : '';
  return pounds(sp.year) + ' a year' + from + (sp.assumed ? ' (assumed: none was entered)' : '');
}

const wrapperWords = (w, s) => (w.wrapper === 'pension' ? 'an inherited pension' : w.wrapper === 'isa' ? 'an inherited ISA'
  : w.toIsa === false || s.isaDrawdownStrategy === 'hold' ? 'into savings' : 'into ISAs and savings');

function lumpSumsLine(s, T) {
  const list = (Array.isArray(s.windfalls) ? s.windfalls : []).filter((w) => isObj(w) && +w.amount > 0 && w.year != null);
  if (!list.length) return W.none;
  return list.map((w) => pounds(w.amount) + (typeof w.label === 'string' && w.label.trim() ? ' (' + w.label.trim().slice(0, 60) + ')' : '') + ' in ' + tyWords(T, w.year) + ', ' + wrapperWords(w, s)).join('; ');
}

function otherIncomeLine(s, T) {
  const parts = [];
  if (+s.other > 0) parts.push(pounds(s.other) + ' a year');
  for (const r of Array.isArray(s.extraIncomes) ? s.extraIncomes : []) {
    if (!isObj(r) || !(+r.annual > 0)) continue;
    const label = typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 60) + ' ' : '';
    parts.push(label + pounds(r.annual) + ' a year from ' + tyWords(T, +r.startYear || 0) + (r.endYear != null && r.endYear !== '' ? ' to ' + tyWords(T, r.endYear) : ''));
  }
  return parts.length ? parts.join('; ') : W.none;
}

export function factLinesOf(stress, ctx = {}) {
  const s = isObj(stress) ? stress : {};
  const now = ctx.now instanceof Date ? ctx.now : todayOf();
  const T = timingOf(s, now);
  return { finalSalary: finalSalaryLine(s, T), statePension: statePensionLine(s, { ...ctx, now }), lumpSums: lumpSumsLine(s, T), otherIncome: otherIncomeLine(s, T) };
}

/** "Final-salary pension: was …; now …." — an entry in plain words, read on the plan's settings with the entry's keys. */
export function changeSentence(entry, stress, ctx = {}) {
  if (!entry || !FACT_KINDS[entry.kind]) return '';
  const base = { ...(isObj(stress) ? stress : {}) };
  for (const k of FACT_KINDS[entry.kind]) delete base[k];
  const line = (keys) => factLinesOf({ ...base, ...(isObj(keys) ? keys : {}) }, ctx)[entry.kind];
  return W.labels[entry.kind] + ': was ' + line(entry.was) + '; now ' + line(entry.now) + '.';
}

// ---- the forms -----------------------------------------------------------------------------------------------------------

/** What a fact's form opens with, from the plan's settings as stored. */
export function draftOf(kind, stress, ctx = {}) {
  const s = isObj(stress) ? stress : {};
  const T = timingOf(s, ctx.now instanceof Date ? ctx.now : todayOf());
  if (kind === 'finalSalary') {
    const has = +s.dbAmount > 0;
    return { amount: has ? String(Math.round(+s.dbAmount)) : '0', when: dbInPaymentOf(s) ? 'paid' : 'age', age: has && !dbInPaymentOf(s) ? String(dbStartAgeOf(s, T.age0) ?? '') : '', rises: W.rises[s.dbIndexation] ? s.dbIndexation : 'lpi5' };
  }
  if (kind === 'statePension') {
    const k = spKindOfSettings(s);
    const day = spDayOf(s.spStartDate);
    return { kind: k === 'assumed' ? 'forecast' : k, weekly: +s.spWeeklyAmount > 0 ? String(+s.spWeeklyAmount) : '', date: day ? spDayWords(day) : (typeof s.spStartDate === 'string' ? s.spStartDate : '') };
  }
  if (kind === 'lumpSums') {
    return { rows: (Array.isArray(s.windfalls) ? s.windfalls : []).filter(isObj).map((w, i) => ({ i, label: typeof w.label === 'string' ? w.label : '', amount: num(w.amount) != null ? String(w.amount) : '', year: num(w.year) != null ? String(Math.round(+w.year)) : '', wrapper: ['pension', 'isa'].includes(w.wrapper) ? w.wrapper : 'cash' })) };
  }
  if (kind === 'otherIncome') {
    return { other: +s.other > 0 ? String(Math.round(+s.other)) : '0', rows: (Array.isArray(s.extraIncomes) ? s.extraIncomes : []).filter(isObj).map((r, i) => ({ i, label: typeof r.label === 'string' ? r.label : '', annual: num(r.annual) != null ? String(r.annual) : '', startYear: String(Math.round(+r.startYear || 0)), endYear: r.endYear == null || r.endYear === '' ? '' : String(Math.round(+r.endYear)), rises: W.rises[r.indexation] ? r.indexation : 'lpi5' })) };
  }
  return {};
}

/** The plan years a tax-year choice offers: this tax year to the plan's last, and any year a row already holds. */
function yearOptions(T, held = []) {
  const first = T.fty != null ? Math.max(0, T.thisTY - T.fty) : 0;
  const ys = new Set();
  for (let y = first; y < T.duration; y++) ys.add(y);
  for (const h of held) if (num(h) != null) ys.add(Math.round(+h));
  return [...ys].sort((a, b) => a - b);
}
const yearSelect = (id, T, value, held, extra = '') => '<select id="' + id + '"' + extra + '>' + yearOptions(T, held).map((y) => '<option value="' + y + '"' + (String(y) === String(value) ? ' selected' : '') + '>' + esc(tyWords(T, y)) + (T.age0 != null ? ' (age ' + (T.age0 + y) + ')' : '') + '</option>').join('') + '</select>';
const risesSelect = (id, value) => '<select id="' + id + '">' + Object.entries(W.rises).map(([k, l]) => '<option value="' + k + '"' + (k === value ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>';
const field = (label, inner, forId) => '<div class="form-group"><label' + (forId ? ' for="' + forId + '"' : '') + '>' + esc(label) + '</label>' + inner + '</div>';

/** The final-salary start's words beside its box (dbStartSetting.dbStartWords, the settings form's own). */
export function fsHintOf(draft, T) {
  if (draft.when === 'paid') return { text: '', level: null };
  const amount = num(draft.amount) || 0;
  const year = draft.age !== '' && T.age0 != null ? dbStartYearOfAge(draft.age, T.age0) : null;
  return dbStartWords({ year, startAge: T.age0, firstTaxYear: T.fty, duration: T.duration, amount });
}

function finalSalaryForm(d, T) {
  const hint = fsHintOf(d, T);
  return field(W.fs.amount, '<input type="number" id="fcDbAmount" min="0" step="1" value="' + esc(d.amount) + '"><p class="hint" style="margin:4px 0 0;">' + esc(W.fs.amountHint) + '</p>', 'fcDbAmount')
    + '<fieldset class="form-group" style="border:0;padding:0;margin:0;"><legend style="font-weight:600;">' + esc(W.fs.when) + '</legend>'
    + '<label style="display:flex;align-items:center;gap:6px;"><input type="radio" name="fcDbWhen" value="paid" style="width:auto;"' + (d.when === 'paid' ? ' checked' : '') + ' data-on-change="factWhenPicked()"> ' + esc(W.fs.paid) + '</label>'
    + '<label style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><input type="radio" name="fcDbWhen" value="age" style="width:auto;"' + (d.when === 'age' ? ' checked' : '') + ' data-on-change="factWhenPicked()"> ' + esc(W.fs.atAge)
    + ' <input type="number" id="fcDbAge" min="40" max="100" style="width:80px;" aria-label="' + esc(W.fs.atAge) + '" value="' + esc(d.age) + '"' + (d.when === 'paid' ? ' disabled' : '') + ' data-on-input="factAgeTyped()"></label>'
    + '<p id="fcDbHint" class="hint" style="margin:4px 0 0;">' + esc(hint.text) + '</p></fieldset>'
    + field(W.fs.rises, risesSelect('fcDbRises', d.rises), 'fcDbRises');
}

function statePensionForm(d) {
  const opt = (k) => '<option value="' + k + '"' + (d.kind === k ? ' selected' : '') + '>' + esc(W.sp[k]) + '</option>';
  return field(W.sp.kind, '<select id="fcSpKind" data-on-change="factSpKindPicked()">' + opt('full') + opt('forecast') + opt('none') + '</select>', 'fcSpKind')
    + (d.kind === 'forecast' ? field(W.sp.weekly, '<input type="number" id="fcSpWeekly" min="0" step="0.01" value="' + esc(d.weekly) + '">', 'fcSpWeekly') : '')
    + (d.kind !== 'none' ? field(W.sp.date, '<input type="text" id="fcSpDate" placeholder="' + esc(W.sp.datePlaceholder) + '" value="' + esc(d.date) + '">', 'fcSpDate') : '');
}

function lumpSumsForm(d, T) {
  const L = W.lumps;
  const asOpt = (r, k) => '<option value="' + k + '"' + (r.wrapper === k ? ' selected' : '') + '>' + esc(L['as_' + k]) + '</option>';
  const rows = d.rows.map((r, n) => '<div class="row-flex fact-lump" data-fact-lump="' + n + '" style="margin-top:6px;flex-wrap:wrap;gap:6px;align-items:flex-end;">'
    + field(L.label, '<input type="text" id="fcLumpLabel' + n + '" placeholder="' + esc(L.placeholder) + '" value="' + esc(r.label) + '">', 'fcLumpLabel' + n)
    + field(L.amount, '<input type="number" id="fcLumpAmount' + n + '" min="0" step="1" style="width:120px;" value="' + esc(r.amount) + '">', 'fcLumpAmount' + n)
    + field(L.year, yearSelect('fcLumpYear' + n, T, r.year, [r.year]), 'fcLumpYear' + n)
    + field(L.as, '<select id="fcLumpAs' + n + '">' + asOpt(r, 'cash') + asOpt(r, 'pension') + asOpt(r, 'isa') + '</select>', 'fcLumpAs' + n)
    + '<button type="button" class="risk-btn" data-on-click="factRowRemove(' + n + ')">' + esc(L.remove) + '</button></div>').join('');
  return (rows || '<p class="hint">' + esc(L.empty) + '</p>') + '<p style="margin:8px 0 0;"><button type="button" class="risk-btn" data-on-click="factRowAdd()">' + esc(L.add) + '</button></p>';
}

function otherIncomeForm(d, T) {
  const O = W.other;
  const rows = d.rows.map((r, n) => '<div class="row-flex fact-stream" data-fact-stream="' + n + '" style="margin-top:6px;flex-wrap:wrap;gap:6px;align-items:flex-end;">'
    + field(O.label, '<input type="text" id="fcIncLabel' + n + '" placeholder="' + esc(O.placeholder) + '" value="' + esc(r.label) + '">', 'fcIncLabel' + n)
    + field(O.annual, '<input type="number" id="fcIncAnnual' + n + '" min="0" step="1" style="width:110px;" value="' + esc(r.annual) + '">', 'fcIncAnnual' + n)
    + field(O.from, yearSelect('fcIncFrom' + n, T, r.startYear, [r.startYear]), 'fcIncFrom' + n)
    + field(O.to, '<select id="fcIncTo' + n + '"><option value=""' + (r.endYear === '' ? ' selected' : '') + '>' + esc(O.toEnd) + '</option>' + yearOptions(T, [r.endYear]).map((y) => '<option value="' + y + '"' + (String(y) === String(r.endYear) ? ' selected' : '') + '>' + esc(tyWords(T, y)) + '</option>').join('') + '</select>', 'fcIncTo' + n)
    + field(O.rises, risesSelect('fcIncRises' + n, r.rises), 'fcIncRises' + n)
    + '<button type="button" class="risk-btn" data-on-click="factRowRemove(' + n + ')">' + esc(O.remove) + '</button></div>').join('');
  return field(O.amount, '<input type="number" id="fcOther" min="0" step="1" value="' + esc(d.other) + '">', 'fcOther')
    + '<div class="section-title" style="font-size:13px;margin-top:10px;">' + esc(O.streams) + '</div>' + rows
    + '<p style="margin:8px 0 0;"><button type="button" class="risk-btn" data-on-click="factRowAdd()">' + esc(O.add) + '</button></p>';
}

/** The values a fact's form gives (FactChange.factChangePatch's `values`), or the problem that holds the save, in words. */
export function valuesOf(kind, d, stress, ctx = {}) {
  const s = isObj(stress) ? stress : {};
  const now = ctx.now instanceof Date ? ctx.now : todayOf();
  const T = timingOf(s, now);
  const money = (raw) => moneyProblem(raw);
  if (kind === 'finalSalary') {
    const mp = money(d.amount); if (mp && mp.blocks) return { problem: W.labels.finalSalary + ': ' + mp.words };
    const amount = Math.round(num(d.amount) || 0);
    if (!(amount > 0)) return { values: { dbAmount: 0, dbInPayment: null } };
    const rises = W.rises[d.rises] ? d.rises : 'lpi5';
    if (d.when === 'paid') {
      if (T.age0 == null) return { problem: W.fs.needAge };
      return { values: { dbAmount: amount, dbStartYear: 0, dbStartAge: T.age0, dbIndexation: rises, dbInPayment: true } };
    }
    if (String(d.age ?? '').trim() === '') return { problem: W.labels.finalSalary + ': ' + W.fs.needAge };
    const ap = ageProblem(d.age); if (ap && ap.blocks) return { problem: W.labels.finalSalary + ': ' + ap.words };
    const h = fsHintOf(d, T);
    if (h.level === 'error') return { problem: 'Final-salary pension start: ' + h.text };
    const year = dbStartYearOfAge(d.age, T.age0);
    if (year == null) return { problem: W.labels.finalSalary + ': ' + W.fs.needAge };
    return { values: { dbAmount: amount, dbStartYear: year, dbStartAge: Math.round(+d.age), dbIndexation: rises, dbInPayment: null } };
  }
  if (kind === 'statePension') {
    if (d.kind === 'none') return { values: spKindForSave('none', '', s) };
    if (d.kind === 'forecast' && !(num(d.weekly) > 0)) return { problem: W.labels.statePension + ': ' + W.sp.needWeekly };
    const date = String(d.date || '').trim();
    if (!date) return { problem: W.labels.statePension + ': ' + W.sp.needDate };
    const dp = spDateProblem(date, { now }); if (dp && dp.blocks) return { problem: W.labels.statePension + ': ' + dp.words };
    const keys = spKindForSave(d.kind === 'full' ? 'full' : 'forecast', d.kind === 'full' ? String(FULL_SP_WEEKLY) : d.weekly, s);
    return { values: { ...keys, spStartDate: date } };
  }
  if (kind === 'lumpSums') {
    const stored = (Array.isArray(s.windfalls) ? s.windfalls : []).filter(isObj);
    const out = [];
    for (const r of d.rows) {
      const mp = money(r.amount); if (mp && mp.blocks) return { problem: W.labels.lumpSums + ': ' + mp.words };
      if (!(num(r.amount) > 0) || num(r.year) == null) continue;
      const orig = r.i != null && stored[r.i] ? stored[r.i] : {};
      const year = Math.round(+r.year);
      const row = { ...orig, label: String(r.label || '').trim(), amount: Math.round(+r.amount), year, wrapper: ['pension', 'isa'].includes(r.wrapper) ? r.wrapper : 'cash' };
      if (orig.atAge != null && T.age0 != null) row.atAge = T.age0 + year;
      out.push(row);
    }
    return { values: { windfalls: !out.length && !stored.length ? undefined : out } };
  }
  if (kind === 'otherIncome') {
    const mp = money(d.other); if (mp && mp.blocks) return { problem: W.labels.otherIncome + ': ' + mp.words };
    const other = Math.round(num(d.other) || 0);
    const stored = (Array.isArray(s.extraIncomes) ? s.extraIncomes : []).filter(isObj);
    const out = [];
    for (const r of d.rows) {
      const rp = money(r.annual); if (rp && rp.blocks) return { problem: W.labels.otherIncome + ': ' + rp.words };
      if (!(num(r.annual) > 0)) continue;
      const orig = r.i != null && stored[r.i] ? stored[r.i] : {};
      const startYear = Math.round(+r.startYear || 0), endYear = r.endYear === '' || r.endYear == null ? null : Math.round(+r.endYear);
      if (endYear != null && endYear < startYear) return { problem: W.labels.otherIncome + ': the last year of ' + (r.label ? '“' + r.label + '”' : 'an income') + ' is before its first.' };
      out.push({ ...orig, label: String(r.label || '').trim(), annual: Math.round(+r.annual), startYear, endYear, indexation: W.rises[r.rises] ? r.rises : 'lpi5' });
    }
    return { values: { other: s.other === undefined && other === 0 ? undefined : other, extraIncomes: !out.length && !stored.length ? undefined : out } };
  }
  return { problem: W.failed };
}

// ---- the card ------------------------------------------------------------------------------------------------------------

/**
 * The card. `view`: { stress, now, plan, open (a kind or null), draft, problem, saving, saved: { day, sentence } | null }.
 */
export function factCardHtml(view) {
  const v = view || {};
  const now = v.now instanceof Date ? v.now : todayOf();
  const lines = factLinesOf(v.stress, { now, plan: v.plan });
  const T = timingOf(v.stress || {}, now);
  let h = '<div class="section-title">' + esc(W.title) + '</div><p class="hint" style="margin:0 0 8px;">' + esc(W.intro) + '</p>';
  if (v.saved && v.saved.sentence) h += '<p data-fact-saved="1" role="status" style="margin:0 0 8px;">' + esc(W.savedOn.replace('{day}', dayWordsOf(v.saved.day)).replace('{sentence}', v.saved.sentence)) + '</p>';
  for (const kind of KIND_ORDER) {
    h += '<div class="fact-row" data-fact-row="' + kind + '" style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline;padding:6px 0;border-top:1px solid var(--border,#334155);">'
      + '<div style="flex:0 0 190px;font-weight:600;">' + esc(W.labels[kind]) + '</div>'
      + '<div data-fact-line="' + kind + '" style="flex:1 1 260px;">' + esc(lines[kind]) + '</div>'
      + (v.open === kind ? '' : '<button type="button" class="secondary" data-on-click="factPutRight(\'' + kind + '\')" aria-label="' + esc(W.button + ': ' + W.labels[kind]) + '">' + esc(W.button) + '</button>')
      + '</div>';
    if (v.open === kind) {
      const d = v.draft || {};
      const body = kind === 'finalSalary' ? finalSalaryForm(d, T) : kind === 'statePension' ? statePensionForm(d) : kind === 'lumpSums' ? lumpSumsForm(d, T) : otherIncomeForm(d, T);
      h += '<div class="fact-form" data-fact-form="' + kind + '" style="padding:8px 0 12px;">' + body
        + (v.problem ? '<p class="hint" data-fact-problem="1" role="alert" style="color:var(--danger,#ef4444);margin:8px 0 0;">' + esc(v.problem) + '</p>' : '')
        + '<div class="row-flex" style="margin-top:10px;gap:8px;"><button type="button" data-on-click="factSave()"' + (v.saving ? ' disabled' : '') + '>' + esc(v.saving ? W.saving : W.save) + '</button>'
        + '<button type="button" class="secondary" data-on-click="factCancel()"' + (v.saving ? ' disabled' : '') + '>' + esc(W.cancel) + '</button></div></div>';
    }
  }
  return h;
}

/** The plan document's list: the facts put right under the lock since the document was written, newest first; '' when none. */
export function factChangesListHtml(plan, ctx = {}) {
  const doc = plan && isObj(plan.planDocument) ? plan.planDocument : null;
  if (!doc || plan.closedAt != null) return '';
  const list = factChangesSince(plan, doc.changedAt || doc.lockedAt || null);
  if (!list.length) return '';
  const stress = plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  return '<div class="lock-banner" data-fact-list="1" style="display:block;margin-bottom:12px;"><strong>' + esc(W.listTitle) + '</strong>'
    + '<ul style="margin:6px 0 0 18px;padding:0;">' + list.map((e) => '<li><strong>' + esc(dayWordsOf(e.day)) + '.</strong> ' + esc(changeSentence(e, stress, { ...ctx, plan })) + '</li>').join('') + '</ul>'
    + '<p class="hint" style="margin:6px 0 0;">' + esc(W.listHint) + '</p></div>';
}
