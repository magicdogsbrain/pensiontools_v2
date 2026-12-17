/**
 * The plan, month by month (7.12.0): what the plan asked a person to take, read in ONE place for both views. Pure: no
 * storage and no clock of its own.
 *
 *   takenAgainstPlan(records) → { n, months, taken, said, diff, net, netKnown, cut, setUpMonths }
 *   yearPlanOf(plan, key)     → { setUp, from, payments, perMonth, total, pension, after } | null: a tax year as it was set up
 *   firstPaymentMonth(plan, { now, settings }) → { month: 'YYYY-MM' | null, from: 'record' | 'setUp' | 'stop' | null }
 *   monthToRecord(plan, mon)  → { month: 'YYYY-MM' | null, latest: 'YYYY-MM' | null, gap: boolean }: the one month to record
 *   firstMonthNotRecorded(plan, mon) → 'YYYY-MM' | null: the month Monthly Entry opens on — the one month to record, or, where
 *                               this month and later are recorded already (paid ahead), the first month after them with no record
 *   takenSentence(inc, { year, compare, setUpNote }) → { id, compare, parts, figures }: the words both views say
 *
 * "What the plan said" for a month is what the month itself told the person to take: the record's standard pension draw
 * before any cut (`stdSipp`, else what was taken) with the other income and State Pension of that month. Never the plan
 * document's year row a twelfth at a time: that figure is frozen at the lock, in the lock's prices, and counts the whole
 * need as if every pound were taxed, so it read a year raised with prices, or a quarter taken tax-free, as taking more or
 * less than the plan.
 */

import { monthsWords } from './MonthFill.js';
import { stoppedWorkOf } from './PlanTiming.js';
import { taxKeyYear } from '../utils/DateUtils.js';
import { beforeOf, BEFORE_KINDS } from './PlanClosed.js';
import { TAKEN_LABELS } from '../reading/takenThisYear.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const pence = (v) => Math.round((num(v) || 0) * 100);

/**
 * The records of one tax year, against what each month told the person to take. Summed in pence and rounded once, so
 * three months of £2,833.33 read £8,500, never £8,499. `diff` = taken − said in whole pounds. `net` is what reached the
 * bank (the records' `monthlyNet`); `netKnown` false when any record lacks it. `cut` counts the months the plan's
 * protection cut (`inProtection === true`). An old record with no `stdSipp` reads as taken = said.
 */
export function takenAgainstPlan(records) {
  const recs = (Array.isArray(records) ? records : []).filter((h) => h && typeof h === 'object');
  let taken = 0, said = 0, net = 0;
  let netKnown = recs.length > 0;
  for (const h of recs) {
    const rest = pence(h.other) + pence(h.state);
    taken += pence(h.sipp) + rest;
    said += pence(num(h.stdSipp) != null ? h.stdSipp : h.sipp) + rest;
    if (num(h.monthlyNet) == null) netKnown = false;
    else net += pence(h.monthlyNet);
  }
  const T = Math.round(taken / 100), S = Math.round(said / 100);
  return {
    n: recs.length,
    months: recs.map((h) => String(h.date).slice(0, 7)).sort(),
    taken: T, said: S, diff: T - S,
    net: netKnown ? Math.round(net / 100) : null, netKnown,
    cut: recs.filter((h) => h.inProtection === true).length,
    setUpMonths: recs.filter((h) => h.fromSetUp === true).map((h) => String(h.date).slice(0, 7)).sort()
  };
}

/** 'YYYY-MM' n months on. */
export function addMonths(m, n) {
  const a = /^(\d{4})-(\d{2})/.exec(String(m || ''));
  if (!a) return null;
  const t = +a[1] * 12 + (+a[2] - 1) + n;
  return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
}

/** '26/27' (or '2026/27') → 2026, read by today's year, or `near` (F1d, DateUtils.taxKeyYear: never 20xx guessed). */
const yearOfKey = (key, near) => taxKeyYear(key, near);

/**
 * A tax year as it was set up (the Decision tool's `taxYears[key]`, key '26/27'): `from` the month the set-up runs from
 * (April, else the month it was set up part-way from: `startMonth`), `payments` the months it pays (`remainingMonths`, 12
 * from April), `perMonth` what the plan takes a month before tax in the measure the records use (pension + other income
 * + State Pension): the latest record of that year not filled in from the set-up gives its own figure (`stdSipp`, else
 * `sipp`, with `other` and `state`); with none, the set-up's own expected month. `total` = perMonth × payments, rounded
 * once. Null for a year not set up: nothing is said for it (the document's year row is not read for this).
 */
export function yearPlanOf(plan, key) {
  const dt = plan && plan.decisionTool && typeof plan.decisionTool === 'object' ? plan.decisionTool : null;
  const cfg = dt && dt.taxYears && typeof dt.taxYears === 'object' ? dt.taxYears[key] : null;
  if (!cfg || !cfg.yearSetupComplete) return null;
  const Y = yearOfKey(key);
  if (!Number.isFinite(Y)) return null;
  const sm = Number(cfg.startMonth);
  const from = addMonths(Y + '-04', Number.isFinite(sm) && sm >= 1 && sm <= 12 ? (sm + 8) % 12 : 0);
  const rm = Number(cfg.remainingMonths);
  const payments = Number.isFinite(rm) && rm >= 1 && rm <= 12 ? Math.round(rm) : 12;
  const recs = (Array.isArray(dt.history) ? dt.history : []).filter((h) => h && h.taxYear === key && h.fromSetUp !== true).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const latest = recs.length ? recs[recs.length - 1] : null;
  let perMonth = null, pension = null, after = null;
  const em = cfg.expectedMonthly && typeof cfg.expectedMonthly === 'object' ? cfg.expectedMonthly : null;
  if (latest) {
    pension = pence(num(latest.stdSipp) != null ? latest.stdSipp : latest.sipp) / 100; perMonth = (pence(num(latest.stdSipp) != null ? latest.stdSipp : latest.sipp) + pence(latest.other) + pence(latest.state)) / 100;
    // (F2) after tax: the record's own, when it took what the month said; else the set-up's own month after tax
    if (num(latest.monthlyNet) != null && (num(latest.stdSipp) == null || Math.abs(+latest.stdSipp - (num(latest.sipp) || 0)) < 0.5) && !(num(latest.isa) > 0) && !(num(latest.giaDraw) > 0)) after = +latest.monthlyNet;
  } else {
    const g = (k) => (em && em[k] && num(em[k].gross) != null ? +em[k].gross : 0);
    if (em) { pension = pence(g('sipp')) / 100; perMonth = (pence(g('sipp')) + pence(g('other')) + pence(g('statePension'))) / 100; }
  }
  if (after == null && em && num(em.totalNet) != null && !(num(em.isa && em.isa.net) > 0)) after = +em.totalNet;
  if (perMonth == null) return null;
  // (7.30.0) `pension`: the pension's part of perMonth (what the Review offers as what you take, before anything is said)
  // (F2) `after`: perMonth after tax (all income, as the set-up or the record works it out for the months the year pays)
  return { setUp: true, from, payments, perMonth, total: Math.round(perMonth * payments), pension, after };
}

/** 'YYYY-MM' of a local day. */
const monthOfDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const YM = /^\d{4}-\d{2}$/;

/**
 * The first month the plan paid (or pays), never stored: the earlier of the first record's month and the month the earliest
 * tax year set up was set up from (April of its year, or the month it was set up part-way from). With neither, the month
 * work stopped when the plan says it (the document's timing when locked, else `settings`, the effective Stress settings the
 * caller holds) and it is this month or before. With none of these: { month: null, from: null } — we do not know, and say
 * nothing about earlier months. Never earlier than the first month of a plan that carries a closed one on (`plan.before`).
 * Not April by assumption: a plan whose first payment was November does not have April to October to record.
 */
export function firstPaymentMonth(plan, { now = new Date(), settings = null } = {}) {
  const dt = plan && plan.decisionTool && typeof plan.decisionTool === 'object' ? plan.decisionTool : {};
  const rec = (Array.isArray(dt.history) ? dt.history : []).map((h) => (h && typeof h.date === 'string' ? h.date.slice(0, 7) : null)).filter((m) => m && YM.test(m)).sort()[0] || null;
  const tys = dt.taxYears && typeof dt.taxYears === 'object' ? dt.taxYears : {};
  const setUp = Object.keys(tys).filter((k) => tys[k] && tys[k].yearSetupComplete).map((k) => {
    const Y = yearOfKey(k, now.getFullYear());
    if (!Number.isFinite(Y)) return null;
    const sm = Number(tys[k].startMonth);
    return addMonths(Y + '-04', Number.isFinite(sm) && sm >= 1 && sm <= 12 ? (sm + 8) % 12 : 0);
  }).filter(Boolean).sort()[0] || null;
  let month = null, from = null;
  if (setUp && (!rec || setUp <= rec)) { month = setUp; from = 'setUp'; }
  else if (rec) { month = rec; from = 'record'; }
  else {
    const doc = plan && plan.planDocument && plan.planDocument.timing ? plan.planDocument.timing : null;
    const locked = !!(dt.settings && dt.settings.locked);
    const stop = stoppedWorkOf(locked && doc && doc.stoppedWork ? doc : settings);
    if (stop && stop <= monthOfDay(now)) { month = stop; from = 'stop'; }
  }
  const b = beforeOf(plan);
  const floor = b && BEFORE_KINDS.includes(b.kind) ? b.from : null;
  if (month && floor && month < floor) month = floor;
  return { month, from };
}

/** 'YYYY-MM' → { y, m }, or null. */
const ymOf = (v) => { const a = /^(\d{4})-(\d{2})/.exec(String(v || '')); return a ? { y: +a[1], m: +a[2] } : null; };
const between = (a, b) => (b.y - a.y) * 12 + (b.m - a.m);

/**
 * The earliest month with no record, counted from the FIRST record's month up to the month BEFORE `mon` (this month);
 * null with no records or no gap. This month itself is never a gap: it is "not recorded yet". Months before the first
 * record are never counted (a plan may begin with a later month on purpose), nor months after this one. The month before a
 * record made with "This month's payment has already been made" (the record's `paidAhead` mark) is not a gap either: the
 * person said it was paid. (Moved here unchanged from answers/plan/read.js, 7.12.0.)
 */
function firstGap(hist, mon) {
  if (!hist.length) return null;
  const byMonth = new Map(hist.map((h) => [String(h.date).slice(0, 7), h]));
  let p = ymOf(hist[0].date);
  const end = ymOf(mon);
  if (!p || !end) return null;
  const key = (q) => q.y + '-' + String(q.m).padStart(2, '0');
  while (between(p, end) > 0) {
    const next = p.m === 12 ? { y: p.y + 1, m: 1 } : { y: p.y, m: p.m + 1 };
    const after = byMonth.get(key(next));
    if (!byMonth.has(key(p)) && !(after && after.paidAhead === true)) return key(p);
    p = next;
  }
  return null;
}

/**
 * The one month to record (7.12.0), read by the home's "Record {month}", Month by month and the full view's month box alike:
 * the first month missed (firstGap) when there is one; else this month (`mon`, 'YYYY-MM') when the latest record is before
 * it; else null — nothing to record (a quarter or a year recorded at once, or "paid this month already", reaches ahead).
 * `latest` is the latest record's month.
 */
export function firstMonthNotRecorded(plan, mon) {
  const t = monthToRecord(plan, mon);
  if (t.month) return t.month;
  const start = ymOf(mon);
  if (!start) return null;
  const dt = plan && plan.decisionTool && typeof plan.decisionTool === 'object' ? plan.decisionTool : {};
  const hist = (Array.isArray(dt.history) ? dt.history : []).filter((h) => h && typeof h === 'object' && ymOf(h.date));
  const byMonth = new Map(hist.map((h) => [String(h.date).slice(0, 7), h]));
  const key = (q) => q.y + '-' + String(q.m).padStart(2, '0');
  // this month on: a month recorded, or one a record a month on marks as paid ahead, is not one to record
  let p = start;
  for (let k = 0; k < 600; k++) {
    const next = p.m === 12 ? { y: p.y + 1, m: 1 } : { y: p.y, m: p.m + 1 };
    const after = byMonth.get(key(next));
    if (!byMonth.has(key(p)) && !(after && after.paidAhead === true)) return key(p);
    p = next;
  }
  return null;
}

export function monthToRecord(plan, mon) {
  const dt = plan && plan.decisionTool && typeof plan.decisionTool === 'object' ? plan.decisionTool : {};
  const hist = (Array.isArray(dt.history) ? dt.history : []).filter((h) => h && typeof h === 'object' && ymOf(h.date)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const latest = hist.length ? String(hist[hist.length - 1].date).slice(0, 7) : null;
  const gap = firstGap(hist, mon);
  if (gap) return { month: gap, latest, gap: true };
  if (!latest || latest < mon) return { month: mon, latest, gap: false };
  return { month: null, latest, gap: false };
}

/**
 * The months of a tax year against the plan, in words, the same in both views (the simple view's "Where you are" and the
 * full view's strip): "2 months recorded in 2026/27: £5,154 taken before tax, as your plan said. £4,382 reached your
 * bank." `inc` is whereAmI's `incomeThisYear` (recorded, drawn, said, diff, net, cut, setUpMonths). `compare` false (a
 * plan stored the old way whose start is still ahead) says what was taken and no more. `setUpNote` names the months
 * filled in from the tax-year set-up after the count (the full view). `parts` are strings and { key, kind: 'money' |
 * 'count' } into `figures`; `id` is 'where.retired' and `compare` the id of the difference said (where.compareSame,
 * where.compareLess, where.compareLessCut, where.compareMore), or null.
 */
export function takenSentence(inc, { year, compare = true, setUpNote = false, split = false } = {}) {
  const n = inc && Number.isFinite(+inc.recorded) ? +inc.recorded : 0;
  const figures = {};
  if (!n) return { id: 'where.retired', compare: null, parts: ['No month recorded in ' + year + ' yet.'], figures };
  const money = (key) => ({ key, kind: 'money' });
  figures.months = n; figures.drawn = Math.round(+inc.drawn || 0);
  figures.cutMonths = Math.round(+inc.cut || 0);   // the months recorded with the cut on, counted whether or not the sentence names them
  const setUp = setUpNote && Array.isArray(inc.setUpMonths) && inc.setUpMonths.length ? inc.setUpMonths : [];
  const note = setUp.length ? ' (' + monthsWords(setUp) + (setUp.length === 1 ? ' is' : ' are') + ' filled in from your tax-year set-up)' : '';
  // (7.32.0) `split` (the full view): the figure under its one label, "Income this tax year before tax" (src/reading/
  // takenThisYear.js), with what came from the pots and what was other income; the simple view keeps its words
  const parts = split
    ? [{ key: 'months', kind: 'count' }, ' month' + (n === 1 ? '' : 's') + ' recorded in ' + year + note + '. ' + TAKEN_LABELS.income + ': ', money('drawn'), ...splitParts(inc, figures, money)]
    : [{ key: 'months', kind: 'count' }, ' month' + (n === 1 ? '' : 's') + ' recorded in ' + year + note + ': ', money('drawn'), ' taken before tax'];
  let id = null;
  const diff = Math.round(+inc.diff || 0);
  // (F1) `inc.own` (services/PlanReading.js whereAmIFor, src/reading/thisYear.js yearAgainstPlanOf): the year was set up on the
  // person's own figure, so what the months said is what they set the year up to take, never "your plan said"; how far that
  // is from the plan is said in pounds a month
  const own = inc.own && Number.isFinite(+inc.own.gap) && Number.isFinite(+inc.own.plan) ? inc.own : null;
  const said = own ? 'you set this year up to take' : 'your plan said';
  const ownTail = () => {
    if (!own) return [];
    figures.planGap = Math.abs(Math.round(+own.gap)); figures.planMonthly = Math.round(+own.plan);
    return [' That is ', money('planGap'), ' a month ' + (own.gap > 0 ? 'more' : 'less') + ' than your plan sets out (', money('planMonthly'), ' a month before tax).'];
  };
  if (!compare || !Number.isFinite(+inc.said)) parts.push('.');
  else if (diff === 0) { id = own ? 'where.compareSetUp' : 'where.compareSame'; parts.push(own ? ', as you set this year up to take.' : ', as your plan said.', ...ownTail()); }
  else {
    figures.said = Math.round(+inc.said); figures.diff = Math.abs(diff);
    const cut = +inc.cut || 0;
    if (diff < 0 && cut > 0) {
      id = 'where.compareLessCut';
      parts.push('. That is ', money('diff'), ' less than ' + said + ', because income was cut in ' + (cut >= n ? (n === 1 ? 'that month' : 'all of them') : cut + ' of them') + '.', ...ownTail());
    } else {
      id = diff < 0 ? 'where.compareLess' : 'where.compareMore';
      parts.push('. That is ', money('diff'), (diff < 0 ? ' less' : ' more') + ' than ' + said + '.', ...ownTail());
    }
  }
  if (inc.net != null && Number.isFinite(+inc.net)) { figures.net = Math.round(+inc.net); parts.push(' ', money('net'), ' reached your bank.'); }
  return { id: 'where.retired', compare: id, parts, figures };
}

/** (7.32.0) The income's two parts, from the pots and other income, when the reading gives them (whereAmI's incomeThisYear). */
function splitParts(inc, figures, money) {
  const pots = Number.isFinite(+inc.pots) ? Math.round(+inc.pots) : null, other = Number.isFinite(+inc.other) ? Math.round(+inc.other) : null;
  if (pots == null || other == null) return [];
  if (!(other > 0)) return [', all from your pots'];
  if (!(pots > 0)) return [', all of it other income'];
  figures.pots = pots; figures.other = other;
  return [' (', money('pots'), ' from your pots and ', money('other'), ' of other income)'];
}

/** A sentence's parts as plain text (the full view): money as £1,234, counts as figures. */
export function sentenceText({ parts, figures }) {
  const pounds = (v) => '£' + Math.abs(Math.round(+v || 0)).toLocaleString('en-GB');
  return parts.map((p) => (typeof p === 'string' ? p : p.kind === 'money' ? pounds(figures[p.key]) : String(Math.round(+figures[p.key] || 0)))).join('');
}
