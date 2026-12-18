/**
 * The Review (7.14.0): the plan set out as one piece, read from the plan, its records and fresh runs of the one test. This
 * file assembles what the page says, as data; src/ui/reviewView.js draws it and src/ui/reviewUi.js runs the tests. Nothing
 * here runs the engine, reads storage or the clock (the day is ctx.now), and nothing is saved. Pure.
 *
 *   reviewBaseOf(plan, ctx, { settings, saver })  everything that needs no run: who and when, today's figures and where they
 *                                       sit against the plan's range, what has been taken this tax year, what has changed,
 *                                       what the plan pays this year, what is coming up, what the figures rest on
 *   comingUpItemsOf(plan, ctx, o)       the dated items the next twelve months can hold (WhatsChanged.comingUpOf picks them)
 *   levelSearch(points, need, o)        the most of the plan's income that still passes at a level: the next share of the
 *                                       income to test, or the answer, from the shares tested so far (a halving search)
 *   monthAt(base, f)                    this year's month after tax with every income figure × f (the plan's own bands)
 *   inShortOf(review)                   the three or four sentences that open the page, built from the sections below it
 *   testWordsOf(review)                 how the page names its one test: from today's figures (a plan being drawn), or the
 *                                       drawing years on their own (a plan still saving), in one place for every section
 *   saverSentenceOf(saverTest)          a saver's test of the saving and drawing years together, its chance in the sentence
 *   roundMoney(v)                       a range's figure: to the nearest £1,000 (£100 under £10,000)
 *
 * Words: tell, never instruct. "Falls short", never "fails". Today's money, after tax unless it says before tax.
 */
import { historyAscending, planStage, whereAmIFor, potsAsRecordedFor } from './PlanReading.js';
import { deriveTiming, taxYearLabel, taxYearStartOf, earlyPensionDrawOf } from './PlanTiming.js';
import { pensionLockOf, lockWrittenEarlier } from './PensionLock.js';
import { potEntriesOf, potMoveOf, betweenOf, pricesBetween, comingUpOf, recordMonthsOf } from './WhatsChanged.js';
import { DECISION_ASSUMED_CPI } from './InflationModel.js';
import { rotationRuleOf, testedNotPriced } from './PlanDocument.js';
import { pricesForTaxYear, planPricesOf } from '../reading/planPrices.js';
import { ladderApartOf } from '../reading/planMonth.js';
import { LUMP_SUM_ALLOWANCE } from './FlexibleAccess.js';
import { incomeStepsOf } from '../reading/income.js';
import { statePensionOf, spLowerWords } from '../reading/statePension.js';
import { ageToday, planEndAge, stopMonth, stage as stageWordOf } from '../reading/timing.js';
import { thisTaxYearOf, thisYearSentences, yearAgainstPlanOf } from '../reading/thisYear.js';
import { pensionToday, isaToday } from '../reading/money.js';
import { tryStartOf } from '../reading/tryStart.js';
import { saverReading } from './SaverReading.js';
import { pathDocOf, checkInsOf, whatChanged } from '../answers/plan/checkIn.js';
import { dismissedOf } from '../answers/plan/tasks.js';
import { monthlyNet } from '../answers/plan/spend.js';
import { dbStartAgeOf } from '../ui/dbStartSetting.js';
import { pctText, CHANCE_BARS, chancePct } from './OneAnswer.js';
import { lockLogOf, mixChanged, mixWordsOf } from './WayChange.js';
import { heldTodayOf } from './HeldToday.js';
import { CONTRACT_IDS } from './ContractWays.js';
import { dbInPaymentOf } from './FactChange.js';
import { factsOfReview } from './FactReview.js';
import { payInThisYearOf } from '../reading/payInNow.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const r0 = (v) => (v == null ? null : Math.round(+v));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthWords = (s) => { const m = /^(\d{4})-(\d{2})/.exec(String(s || '')); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
export const dayWords = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : monthWords(s); };
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const monthKeyOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const dayKeyOf = (d) => monthKeyOf(d) + '-' + String(d.getDate()).padStart(2, '0');
const safe = (fn, fallback = null) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);

/** The three levels of sureness, as the planner names them: how many futures in 20 must pay in full. */
export const LEVELS = Object.freeze([
  Object.freeze({ key: 'careful', name: 'Careful', need: 19 }),
  Object.freeze({ key: 'balanced', name: 'Balanced', need: 18 }),
  Object.freeze({ key: 'bold', name: 'Bold', need: 14 })
]);
/** The rows of "What could go wrong" and "What each choice does" that run on the plan's own copy (not the bad-years rows). */
export const LONGER_YEARS = 5;
export const SPEND_LESS = 0.9;
export const SPEND_MORE = 1.1;
export const SAVER_MORE_MONTHLY = 100;
/** The search for the most at a level: shares of the plan's income from LEVEL_LO to LEVEL_HI, to LEVEL_TOL. */
export const LEVEL_LO = 0.5;
export const LEVEL_HI = 1.5;
export const LEVEL_TOL = 0.02;

/** The phase words: saving (still paying in), drawing (living on it), new (nothing to read yet), closed. */
function phaseOf(stageKey) {
  if (['saving', 'approaching', 'committed-saving'].includes(stageKey)) return 'saving';
  if (['running', 'draft-retired'].includes(stageKey)) return 'drawing';
  if (stageKey === 'closed') return 'closed';
  return 'new';
}

/**
 * (7.36.0) This tax year, when the pension cannot be touched in it and the money outside it cannot pay the plan's income
 * (FromHere closedShort.now): what is paid and what is not, a month, before tax. '' otherwise.
 */
export function closedNowWords(L) {
  const c = L && L.closedShort;
  const n = c && c.now;
  if (!n) return '';
  const paid = Math.round(+n.paid || 0), short = Math.round(+n.short || 0);
  return 'Before ' + c.age + ' your plan can’t take money from your pension. ' + (n.until ? 'This tax year, until ' + n.until + ', your' : 'This tax year your') + ' other savings pay ' + (paid >= 1 ? pounds(paid) + ' a month before tax and run short by ' + pounds(short) + ' a month' : 'nothing towards it: ' + pounds(short) + ' a month before tax goes unpaid') + '.';
}

/**
 * The latest record holding the pension by class (7.15.0): { month, shares, bonds, cash, other }, else null.
 * (7.32.0) The month is the one the figures were typed in: a batch (a quarter or a year recorded at once) writes the same
 * figures into each month it covers, months not yet lived among them, so the reading takes the latest record not after
 * today and walks back over the months before it that carry the same figures, to the batch's first.
 */
export function latestByClass(plan, now = null) {
  const h = plan && plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
  const recs = h.filter((x) => x && x.byClass && typeof x.byClass === 'object').sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  if (!recs.length) return null;
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : null;
  const today = d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') : null;
  const ym = (x) => String(x.date || '').slice(0, 7);
  let i = recs.length - 1;
  // (H) a record made with "this month's payment has already been made" is dated a month on (its `paidAhead` mark): it is the
  // latest record, read as the table above it and the test read it (DrawingPot.decisionPotRecordOf), never skipped as ahead
  const next = today ? (() => { const [y, mo] = today.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); })() : null;
  if (today) { while (i > 0 && ym(recs[i]) > today && !(recs[i].paidAhead === true && ym(recs[i]) <= next)) i -= 1; }
  const same = (a, b) => ['shares', 'bonds', 'cash', 'other'].every((k) => Math.round(+a.byClass[k] || 0) === Math.round(+b.byClass[k] || 0));
  const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? (y - 1) + '-12' : y + '-' + String(mo - 1).padStart(2, '0'); };
  while (i > 0 && ym(recs[i - 1]) === prevMonth(ym(recs[i])) && same(recs[i - 1], recs[i])) i -= 1;
  const r = recs[i];
  const n = (v) => (Number.isFinite(+v) ? Math.round(+v) : 0);
  return { month: ym(r), shares: n(r.byClass.shares), bonds: n(r.byClass.bonds), cash: n(r.byClass.cash), other: n(r.byClass.other) };
}

/**
 * (7.27.0) On a way that pays by contract: what is held by class as the one reading reads it (HeldToday.heldTodayOf, the newest
 * of a record and a statement). A record is read as before (latestByClass); a statement newer than the last record gives its
 * own classes, with its day. Null when nothing dated by class is held.
 */
function heldByClassOf(plan, settings, now = null) {
  const h = heldTodayOf(plan, { settings });
  if (!h || !h.dated || !h.pension || h.pension.from === 'record') return latestByClass(plan, now);
  const c = h.pension.byClass;
  if (!c || typeof c !== 'object') return latestByClass(plan, now);
  const n = (v) => (Number.isFinite(+v) ? Math.round(+v) : 0);
  return { month: String(h.pension.asOf || '').slice(0, 7), from: h.pension.from, asOf: h.pension.asOf, shares: n(c.shares), bonds: n(c.bonds), cash: n(c.cash), other: n(c.other) };
}

/**
 * (7.26.0) A plan that has stopped and is not locked, with a dated figure: `from: 'held'`, `held` { from, asOf } — what is held.
 * Today's figures: the pots as last recorded (a month recorded, or the amounts last saved: PlanReading.potsAsRecordedFor, the
 * one reader, with or without a plan document since 7.25.1) on a locked plan being drawn, a saver's pots today, else the plan's
 * own. With the plan's own, `why` says why: 'none' (nothing recorded), 'unlocked' (a plan not locked starts its test from its
 * own figures), 'noPots' (records that hold no pot figure), 'notStarted' (a plan whose start is still ahead).
 */
function figuresOf(plan, ctx, { w, saving, locked = false, hasRecords = false, settings = null }) {
  // the reading a document's strip makes (whereAmI's pot) is this same reader's; without a document it is read all the same
  const want = (w && w.pot) || (locked && !saving);
  const read = want ? safe(() => potsAsRecordedFor(plan, { now: ctx.now }), null) : null;
  const usable = read && !(read.beforeStart && !(w && w.pot));
  const parts = usable && Array.isArray(read.parts) ? read.parts.filter((x) => x && x.key !== 'all' && Number.isFinite(+x.value)) : [];
  if (parts.length && parts.some((x) => x.key === 'pension' && x.source)) {
    const pots = parts.map((x) => ({ key: x.key, value: Math.round(+x.value), source: x.source, month: x.asOf ? String(x.asOf).slice(0, 7) : null }));
    const pen = pots.find((x) => x.key === 'pension');
    // an ISA the plan keeps aside: its newest dated figure (PlanDocument.potsAsRecorded `isaAside`), said as kept aside — the
    // figure the test starts from too (lasts.js tryPotFromRecord)
    const A = !pots.some((x) => x.key === 'isa') && read.isaAside && Number.isFinite(+read.isaAside.value) ? read.isaAside : null;
    if (A) pots.splice(1, 0, { key: 'isa', value: Math.round(+A.value), source: A.source, month: A.asOf ? String(A.asOf).slice(0, 7) : null, keptAside: true });
    // an ISA the reading leaves out (no record or holding of it) is still in the test's start: the plan's own figure
    if (!pots.some((x) => x.key === 'isa')) {
      const st = safe(() => tryStartOf(plan, { today: dayKeyOf(ctx.now) }), null);
      if (st && +st.isa > 0) pots.splice(1, 0, { key: 'isa', value: Math.round(+st.isa), source: 'plan', month: null });
    }
    // (7.32.0) a figure said as held (typed on Settings, or on a locked plan's card) is not a record: said as what is held, with
    // its day, in the words every page says it (src/reading/potsFrom.js)
    if (pen.source === 'typed') {
      const said = parts.find((x) => x.key === 'pension');
      return { from: 'held', held: { from: 'typed', asOf: (said && said.asOf) || null }, month: pen.month, pots, total: pots.reduce((t, x) => t + x.value, 0) };
    }
    return { from: pen.source === 'holdings' ? 'holdings' : 'record', month: pen.month, pots, total: pots.reduce((t, x) => t + x.value, 0) };
  }
  if (saving) {
    const p = safe(() => pensionToday(plan, ctx), { value: 0, from: 'none' });
    const i = safe(() => isaToday(plan, ctx), { value: 0, from: 'none' });
    const pots = [{ key: 'pension', value: Math.round(+p.value || 0), source: p.from, month: p.asOf ? String(p.asOf).slice(0, 7) : null }];
    if (+i.value > 0) pots.push({ key: 'isa', value: Math.round(+i.value), source: i.from, month: i.asOf ? String(i.asOf).slice(0, 7) : i.from === p.from && (p.from === 'record' || p.from === 'checkIn') ? pots[0].month : null });
    // (F2) a figure typed into a box (a pot record marked `entered`) is the pots as entered, never a record
    const from = p.from === 'plan' || p.from === 'none' ? 'plan' : p.from === 'record' && p.entered ? 'today' : p.from === 'record' || p.from === 'checkIn' ? 'potRecord' : p.from === 'holdings' ? 'holdings' : 'today';
    return { from, month: pots[0].month, pots, total: pots.reduce((t, x) => t + x.value, 0), ...(from === 'plan' ? { why: whyPlanOf({ locked, hasRecords, read }) } : {}) };
  }
  const st = safe(() => tryStartOf(plan, { today: dayKeyOf(ctx.now) }), null);
  if (!st || st.pot == null) return { from: 'none', month: null, pots: [], total: 0 };
  // (7.26.0) a plan that has stopped and is not locked starts its test from what is held (PlanReading.withHeldPots): the
  // figures are those, said with where they came from and their day (src/reading/potsFrom.js), never "the plan's own"
  const held = !locked && settings && settings.potsFrom && settings.potsFrom.from ? settings.potsFrom : null;
  if (held) {
    const month = held.asOf ? String(held.asOf).slice(0, 7) : null;
    const pots = [{ key: 'pension', value: Math.round(+st.pot), source: held.from, month }];
    if (+st.isa > 0) pots.push({ key: 'isa', value: Math.round(+st.isa), source: held.from, month });
    return { from: 'held', held: { from: held.from, asOf: held.asOf || null }, month, pots, total: pots.reduce((t, x) => t + x.value, 0) };
  }
  // (7.26.0) a locked plan whose document says where its pots came from (a 7.26.0 lock), still on those pots: `priced` names it
  const dp = locked && plan && plan.planDocument && plan.planDocument.pots;
  // (`tested`: the document records what was held, or the way holds no ladder: the plan was tested on them, not priced)
  const priced = dp && dp.from && dp.from !== 'plan' && Math.round(+dp.sipp) === Math.round(+st.pot) ? { from: dp.from, asOf: dp.asOf || null, ...(testedNotPriced(plan.planDocument) ? { tested: true } : {}) } : null;
  const month = priced && priced.asOf ? String(priced.asOf).slice(0, 7) : null;
  const pots = [{ key: 'pension', value: Math.round(+st.pot), source: priced ? priced.from : 'plan', month }];
  if (+st.isa > 0) pots.push({ key: 'isa', value: Math.round(+st.isa), source: priced ? priced.from : 'plan', month });
  return { from: 'plan', month, pots, total: pots.reduce((t, x) => t + x.value, 0), why: whyPlanOf({ locked, hasRecords, read }), ...(priced ? { priced } : {}) };
}

/** Why the figures are the plan's own (figuresOf): nothing recorded, a plan not locked, records with no pot figure, or a start still ahead. */
function whyPlanOf({ locked, hasRecords, read }) {
  if (!hasRecords) return 'none';
  if (!locked) return 'unlocked';
  return read && read.beforeStart ? 'notStarted' : 'noPots';
}

/** Where today's total sits in the range the plan expected for this date (whereAmI's pot reading), in words-ready data. */
function bandOf(w) {
  const p = w && w.pot;
  if (!p || p.verdict !== 'band' || p.real == null) return p && p.verdict ? { verdict: p.verdict, band: null } : null;
  const where = p.band === 'below p10' ? 'below' : p.band === 'above p90' ? 'above' : 'within';
  const by = where === 'below' ? p.p10 - p.real : where === 'above' ? p.real - p.p90 : null;
  return { verdict: 'band', band: p.band, where, by: by == null ? null : Math.round(by), p10: p.p10, p50: p.p50, p90: p.p90, real: p.real, actual: p.actual, pricesSince: p.prices ? p.prices.since : null, month: p.asOf ? String(p.asOf).slice(0, 7) : null };
}

/** The tax-free cash the records show taken (each payment's tax-free part), against the lifetime allowance for lump sums. */
function taxFreeOf(history) {
  const taken = (history || []).reduce((t, h) => t + (num(h && h.taxFree) || 0), 0);
  return taken > 0 ? { taken: Math.round(taken), allowance: LUMP_SUM_ALLOWANCE, left: Math.max(0, Math.round(LUMP_SUM_ALLOWANCE - taken)) } : null;
}

/** What the plan pays this year: the income step in force, and the latest record of this tax year (which pot paid, the tax). */
function paysOf(plan, ctx, { steps, ageNow, planAge, history, phase, firstTaxYear = null }) {
  const list = steps && Array.isArray(steps.steps) ? steps.steps : [];
  if (!list.length) return null;
  // the step in force: at the plan's own age this plan year (a plan being drawn), else at the age today
  const at = phase === 'drawing' && planAge != null ? planAge : ageNow;
  let cur = list[0];
  if (at != null) for (const s of list) if (num(s.fromAge) != null && s.fromAge <= at) cur = s;
  const started = phase === 'drawing' ? true : phase === 'saving' ? false : at != null && num(cur.fromAge) != null ? cur.fromAge <= at : true;
  const ty = safe(() => thisTaxYearOf(plan, ctx), null);
  const key = ty ? ty.key : null;
  const recs = (history || []).filter((h) => h && h.taxYear === key);
  const last = recs.length ? recs[recs.length - 1] : null;
  const record = last ? {
    month: String(last.date).slice(0, 7), months: recordMonthsOf(recs),
    pension: r0(num(last.sipp) || 0), isa: r0(num(last.isa) || 0), gia: r0(num(last.giaDraw) || 0), other: r0(num(last.other) || 0), state: r0(num(last.state) || 0),
    tax: r0(num(last.monthlyTax) || 0), net: r0(num(last.monthlyNet) || 0)
  } : null;
  return {
    started, fromAge: num(cur.fromAge), stored: num(cur.stored), monthAfterTax: num(cur.monthAfterTax), yearBeforeTax: num(cur.beforeTax),
    taxYear: ty ? ty.year : null, setUp: ty && ty.setUp ? { perMonth: Math.round(ty.setUp.perMonth), from: ty.setUp.from, payments: ty.setUp.payments, ...(ty.setUp.pension != null ? { pension: Math.round(ty.setUp.pension) } : {}), ...(ty.setUp.after != null ? { after: Math.round(ty.setUp.after) } : {}) } : null,
    record, bands: steps.bands || null,
    year: started && phase === 'drawing' ? safe(() => yearMoneyOf(plan, ty, { stored: num(cur.stored), bands: steps.bands || null, firstTaxYear, now: ctx && ctx.now }), null) : null,
    // (F1) this tax year set up on the person's own figure: what they take and what the plan sets out, never one called the other
    own: started && phase === 'drawing' ? safe(() => ownYearOf(ty, { bands: steps.bands || null, plan }), null) : null,
    // (F1b) a ladder locked to pay this tax year at a figure other than its income step takes: the one sentence every page
    // that says the plan's month says after it (src/reading/planMonth.js ladderApartOf), said here with the year's month
    ...apartOf(plan, ctx, ty, started && phase === 'drawing')
  };
}

/** { apart: words } for such a ladder in this tax year, else nothing. */
function apartOf(plan, ctx, ty, drawing) {
  const Y = drawing && ty ? parseInt(String(ty.year).slice(0, 4), 10) : NaN;
  const A = Number.isFinite(Y) ? safe(() => ladderApartOf(plan, Y, { now: ctx && ctx.now }), null) : null;
  return A && A.words ? { apart: A.words } : {};
}

/**
 * (F1) This tax year set up on the person's own figure (src/reading/thisYear.js yearAgainstPlanOf): `take` and `plan` a month
 * before tax (pension, other income, State Pension), `planAfter` the plan's month after tax on the bands the year was set up
 * with, `gap` take − plan; `onTake` set up on what the person said they take. Null when the year is the plan's own.
 */
function ownYearOf(ty, { bands, plan }) {
  const own = yearAgainstPlanOf(ty);
  if (!own) return null;
  const cfg = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears[ty.key] : null;
  const b = cfg && num(cfg.pa) != null ? { pa: +cfg.pa, brl: num(cfg.brl) != null ? +cfg.brl : bands && bands.brl, hrl: num(cfg.hrl) != null ? +cfg.hrl : bands && bands.hrl } : bands;
  const planAfter = b && ty.planSays && num(ty.planSays.stored) > 0 ? monthlyNet(+ty.planSays.stored, b) : null;
  return { ...own, planAfter };
}

/**
 * (7.18.0) This tax year's money: the plan's step for this tax year as the Decision Tool's set-up holds it (the figure "In
 * 2026/27 your plan takes £2,812 a month before tax" says: the plan's step moved up by each tax year's price rise since its
 * first), taxed on that tax year's own bands. With no set-up for this tax year: the step moved up by the price rise entered
 * for each tax year since the first (the plan's assumption where none was entered), on the plan's own bands.
 * @returns {{ label, perMonth (before tax, a month), stored (a year, as the engines keep it), bands, setUp: boolean, payments, from }|null}
 */
function yearMoneyOf(plan, ty, { stored, bands, firstTaxYear, now = null }) {
  if (!ty) return null;
  const cfg = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears[ty.key] : null;
  if (ty.setUp && num(ty.setUp.stored) > 0) {
    const b = cfg && num(cfg.pa) != null ? { pa: +cfg.pa, brl: num(cfg.brl) != null ? +cfg.brl : bands && bands.brl, hrl: num(cfg.hrl) != null ? +cfg.hrl : bands && bands.hrl } : bands;
    // (F1) a year set up on the person's own figure: the plan's step is the plan's own figure for the year, never what they take
    if (yearAgainstPlanOf(ty)) return { label: ty.year, perMonth: +ty.planSays.perMonth, stored: +ty.planSays.stored, bands: b, setUp: true, payments: ty.setUp.payments, from: ty.setUp.from, own: true };
    return { label: ty.year, perMonth: +ty.setUp.perMonth, stored: +ty.setUp.stored, bands: b, setUp: true, payments: ty.setUp.payments, from: ty.setUp.from };
  }
  if (stored == null || !bands || firstTaxYear == null) return null;
  const start = parseInt(String(ty.year).slice(0, 4), 10);
  const factor = pricesSinceFirstYearOf(plan, { taxYear: start, firstTaxYear, now });
  return { label: ty.year, perMonth: stored * factor / 12, stored: stored * factor, bands, setUp: false, payments: 12, from: null };
}

/**
 * (7.30.0, lifted from yearMoneyOf) How much prices have risen from the prices the plan's figures are in to tax year
 * `taxYear`. (F1b) The one reader of it (src/reading/planPrices.js pricesForTaxYear): the plan's figures are in the prices of
 * the steps' prices year (PlanTiming.stepsPricesYearOf: the tax year a locked plan was locked in, or its first when it starts
 * later; an unlocked plan's current tax year), and a tax year's payments in that tax year's prices, the chain the Decision
 * tool compounds (PlanTiming.priceRiseBetween). A sum in this tax year's money divided by this is in the plan's money. 1 for
 * the steps' prices year itself and before; null when either year is not known. `now`: the day (an unlocked plan's year).
 */
export function pricesSinceFirstYearOf(plan, { taxYear, firstTaxYear, now = null } = {}) {
  if (!Number.isFinite(+taxYear) || !Number.isFinite(+firstTaxYear) || taxYear == null || firstTaxYear == null) return null;
  return pricesForTaxYear(plan, +taxYear, { firstTaxYear: +firstTaxYear, now });
}

/**
 * (7.18.0) A month at a share `f` of the plan's income: before and after tax, in this tax year's money when the plan is being
 * drawn (pays.year), else the step's own figure as before (monthAt). The one sum the Review and This period both show.
 */
export function monthsAt(pays, f) {
  const Y = pays && pays.year;
  if (Y && Y.bands) return { before: Math.round(Y.perMonth * f), after: monthlyNet(Y.stored * f, Y.bands), year: Y.label };
  const after = monthAt(pays, f);
  return { before: pays && pays.stored != null ? Math.round(pays.stored * f / 12) : null, after, year: null };
}

/**
 * This year's rise skipped (the Review's "No rise this year", This period's row): this tax year's price rise as the person
 * entered it in its set-up, else the plan's assumption, and the share of the plan's income every later year keeps when the
 * rise is skipped and never caught up: f = 1 / (1 + rise), so the income is lower by 1 − f of itself (a 4% rise skipped
 * leaves every later year 3.85% lower, not 4%). `today` is 'YYYY-MM-DD'.
 * @returns {{ cpi: number, entered: boolean, label: string, f: number, lowerPct: number }}
 */
export function noRiseOf(plan, today) {
  const k = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears : {};
  const t = String(today || '');
  const y = t.slice(5, 7) >= '04' ? +t.slice(0, 4) : +t.slice(0, 4) - 1;
  const key = String(y % 100).padStart(2, '0') + '/' + String((y + 1) % 100).padStart(2, '0');
  const typed = +(k[key] && k[key].cpi) || 0;
  const cpi = typed > 0 ? typed : DECISION_ASSUMED_CPI;
  const f = Math.round((1 / (1 + cpi)) * 10000) / 10000;
  return { cpi, entered: typed > 0, label: y + '/' + String((y + 1) % 100).padStart(2, '0'), f, lowerPct: (1 - 1 / (1 + cpi)) * 100 };
}

/** This year's month after tax with every income figure × f, on the plan's own bands (reading/income.js stepFiguresOf's rule). */
export function monthAt(pays, f) {
  if (!pays || pays.stored == null || !pays.bands) return null;
  return monthlyNet(pays.stored * f, pays.bands);
}

/** What has changed since the record before the latest, and since the lock: the pots' move, what was taken, the prices. */
function changedOf(plan, ctx, { history, settings }) {
  const doc = isLocked(plan) && isObj(plan.planDocument) ? plan.planDocument : null;
  const taxYears = plan && plan.decisionTool && isObj(plan.decisionTool.taxYears) ? plan.decisionTool.taxYears : null;
  const assumed = doc && +doc.assumptions?.cpiDecision > 0 ? +doc.assumptions.cpiDecision : DECISION_ASSUMED_CPI;
  const entries = potEntriesOf(history);
  const total = (e, keys) => keys.reduce((t, k) => t + (k === 'pension' ? e.pension : (e[k] || 0)), 0);
  const keysBoth = (a, b) => ['pension', ...['isa', 'gia'].filter((k) => a[k] != null && b[k] != null)];
  const span = (fromMonth, toMonth, from, to, keys) => {
    const b = betweenOf(history, fromMonth, toMonth, keys);   // only what left the pots counted at both ends (7.18.0)
    const move = potMoveOf({ from, to, taken: b.taken, paidIn: 0 });
    return { from: fromMonth, to: toMonth, keys, move, gaps: b.gaps, months: b.months, prices: pricesBetween(fromMonth, toMonth, { taxYears, assumed }) };
  };
  let record = null, lock = null;
  if (entries.length >= 2) {
    const e0 = entries[entries.length - 2], e1 = entries[entries.length - 1];
    const keys = keysBoth(e0, e1);
    record = span(e0.month, e1.month, total(e0, keys), total(e1, keys), keys);
    // a record dated after today's month (made with this month's payment already made): its figures are said as of its date
    if (ctx && ctx.now && e1.month > monthKeyOf(ctx.now)) record.toAhead = true;
  }
  if (doc && entries.length >= 1 && isObj(doc.pots)) {
    const e1 = entries[entries.length - 1];
    const lockMonth = String(doc.lockedAt || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(lockMonth) && lockMonth <= e1.month) {
      const at = { pension: +doc.pots.sipp || 0, isa: num(doc.pots.isa), gia: num(doc.pots.gia) };
      const keys = ['pension', ...['isa', 'gia'].filter((k) => e1[k] != null && at[k] != null && (at[k] > 0 || e1[k] > 0))];
      lock = { ...span(lockMonth, e1.month, total(at, keys), total(e1, keys), keys), lockedOn: String(doc.lockedAt).slice(0, 10) };
      // nothing is recorded before a plan's first month: the months between the lock and the first record are no gap
      lock.gaps = lock.gaps.filter((m) => m >= entries[0].month);
    }
  }
  // changes made to the plan: the strategy against the one it was locked with; this tax year set up on figures the plan has
  // since changed (thisYearSentences 'where.yearChanged', the words the Tax Years tab says)
  const plan2 = [];
  // 7.19.0: a locked plan's way of drawing and mix change through its log of changes (WayChange.js), and its document is
  // written again with each: the way and the mix it was locked with are the first entry's "was" — of the entries made under
  // the lock as it stands (WayChange.countsUnderLock): one made before an unlock says nothing of this lock
  const log = lockLogOf(plan);
  const lockedWay = log.length ? log[0].was.strategyId : (doc && doc.strategy && doc.strategy.id);
  const lastDay = (test) => { for (let i = log.length - 1; i >= 0; i--) if (test(log[i].was, log[i].now)) return String(log[i].at || '').slice(0, 10); return null; };
  if (lockedWay && settings && settings.strategyId && lockedWay !== settings.strategyId) plan2.push({ id: 'strategy', was: lockedWay, now: settings.strategyId, on: lastDay((a, b) => a.strategyId !== b.strategyId) });
  if (log.length && mixChanged(log[0].was, log[log.length - 1].now)) plan2.push({ id: 'mix', was: mixWordsOf(log[0].was.mix), now: mixWordsOf(log[log.length - 1].now.mix), on: lastDay(mixChanged) });
  const ty = safe(() => thisTaxYearOf(plan, ctx), null);
  const changedYear = safe(() => thisYearSentences(ty).find((x) => x.id === 'where.yearChanged'), null);
  if (changedYear) plan2.push({ id: 'year', year: ty.year, planYear: changedYear.figures.planYear, setUpYear: changedYear.figures.setUpYear, monthly: changedYear.figures.yearMonthly });
  return { record, lock, plan: plan2 };
}

/** A saver's change between their last two check-ins (answers/plan/checkIn.js whatChanged: paid in, and the rest). */
function saverChangedOf(plan, { monthly = null } = {}) {
  const cis = safe(() => checkInsOf(plan), []);
  if (cis.length < 2) {
    // the pot records of the Saving tab: the move between the last two, what went in taken as the plan says it
    const recs = (plan && plan.accumulationTool && Array.isArray(plan.accumulationTool.history) ? plan.accumulationTool.history : []).filter((r) => r && /^\d{4}-\d{2}/.test(String(r.date)) && Number.isFinite(+r.sipp)).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (recs.length < 2) return null;
    const a = recs[recs.length - 2], b = recs[recs.length - 1];
    const months = Math.max(0, (+String(b.date).slice(0, 4) - +String(a.date).slice(0, 4)) * 12 + (+String(b.date).slice(5, 7) - +String(a.date).slice(5, 7)));
    const paid = monthly > 0 ? Math.round(monthly * months) : null;
    return { kind: 'records', from: String(a.date).slice(0, 7), to: String(b.date).slice(0, 7), fromPot: Math.round(+a.sipp), toPot: Math.round(+b.sipp), months, paidAssumed: paid, rest: paid == null ? null : Math.round(+b.sipp - +a.sipp - paid) };
  }
  const prev = cis[cis.length - 2], cur = cis[cis.length - 1];
  const pd = safe(() => pathDocOf(plan), null);
  const isaCounted = !!(pd && pd.doc && pd.doc.accumulation && pd.doc.accumulation.isaCounted);
  const w = safe(() => whatChanged(prev, cur, { isaCounted }), null);
  return w ? { kind: 'checkIns', ...w, from: String(prev.date).slice(0, 10), to: String(cur.date).slice(0, 10), fromPot: w.from, toPot: w.to } : null;
}

/** The plan year → the tax year it is (plan year 0 is the first tax year), as its 6 April. */
const aprilOf = (Y) => Y + '-04-06';

/** The dated items the next twelve months can hold. */
export function comingUpItemsOf(plan, ctx, { settings, timing, steps, sp, ageNow, phase }) {
  const now = ctx.now;
  const items = [];
  const thisTY = taxYearStartOf(now);
  items.push({ kind: 'taxYear', on: aprilOf(thisTY + 1), year: taxYearLabel(thisTY + 1) });
  // (F1c) with no date saved, its day is the one the plan's count of the person's age reaches its age (said so)
  const spOn = sp ? sp.startDate || (sp.dayFrom === 'age' ? sp.day : null) : null;
  if (spOn) items.push({ kind: 'statePension', on: spOn, year: num(sp.year), week: num(sp.week), assumed: !!sp.assumed, ...(sp.startDate ? {} : { ageDay: num(sp.startAge) }) });
  const fty = timing ? num(timing.firstTaxYear) : null;
  const age0 = timing ? num(timing.shapeAgeNow) : null;
  const ageToTY = (a) => (fty != null && age0 != null && num(a) != null ? fty + (Math.round(a) - age0) : null);
  const s = settings || {};
  if (+s.dbAmount > 0 && !dbInPaymentOf(s)) {   // one already being paid has no start to come (FactChange.js)
    const a = safe(() => dbStartAgeOf(s, age0), null);
    const Y = ageToTY(a);
    if (Y != null) items.push({ kind: 'finalSalary', on: aprilOf(Y), age: a, amount: Math.round(+s.dbAmount), year: taxYearLabel(Y) });
  }
  const early = safe(() => earlyPensionDrawOf(s, now), null);
  // (7.39.0) on the first of the month the plan first takes from the pension
  if (early && early.opensTaxYear) items.push({ kind: 'pensionOpens', on: early.opensOn ? new Date(early.opensOn.year, early.opensOn.month, 1) : aprilOf(early.opensTaxYear), age: early.age, year: taxYearLabel(early.opensTaxYear) });
  for (const wf of Array.isArray(s.windfalls) ? s.windfalls : []) {
    if (!wf || !(+wf.amount > 0)) continue;
    const Y = num(wf.atAge) != null ? ageToTY(wf.atAge) : fty != null && num(wf.year) != null ? fty + Math.round(+wf.year) : null;
    if (Y != null) items.push({ kind: 'lump', on: aprilOf(Y), amount: Math.round(+wf.amount), label: typeof wf.label === 'string' ? wf.label.slice(0, 60) : '', year: taxYearLabel(Y) });
  }
  const list = steps && Array.isArray(steps.steps) ? steps.steps : [];
  for (let i = 1; i < list.length; i++) {
    const st = list[i];
    const Y = ageToTY(st.fromAge);
    if (Y != null && ageNow != null && st.fromAge > ageNow) items.push({ kind: 'step', on: aprilOf(Y), age: st.fromAge, monthAfterTax: num(st.monthAfterTax), was: num(list[i - 1].monthAfterTax), year: taxYearLabel(Y) });
  }
  if (phase === 'saving') {
    const stop = safe(() => stopMonth(plan, ctx), null);
    if (stop) items.push({ kind: 'stop', on: stop });
  }
  return items;
}

/**
 * (F2) The next thing in the plan's own life within twelve months, as "Coming up" reads it (its first item that is not a new
 * tax year, put-away items left out): { kind, on, short } in "In short"'s words, or null. The headline says it when nothing is
 * due (ui/homeBannerUi.js). Pure.
 */
export function nextMilestoneOf(plan, ctx, { settings = null } = {}) {
  const now = ctx.now;
  const s = settings || {};
  const stage = safe(() => planStage(plan, { now }), { key: 'unknown' });
  const phase = phaseOf(stage.key);
  if (phase === 'closed' || phase === 'new') return null;
  const timing = safe(() => deriveTiming(s, now), null);
  const steps = safe(() => incomeStepsOf(plan, ctx), null);
  const sp = safe(() => statePensionOf(plan, ctx), null);
  const ageNow = safe(() => ageToday(plan, { ...ctx, settings: s }), null);
  const items = safe(() => comingUpOf(comingUpItemsOf(plan, ctx, { settings: s, timing, steps, sp, ageNow, phase }), { today: dayKeyOf(now), dismissed: dismissedOf(plan) }), []);
  const it = items.find((x) => x.kind !== 'taxYear');
  return it ? { kind: it.kind, on: it.on, short: comingUpWordsOf(it).short } : null;
}

/** An item's words: `text` for Coming up, `short` for In short. None is an instruction. */
export function comingUpWordsOf(it) {
  const Y = String(it.on).slice(0, 4);
  const april = '6 April ' + Y;
  switch (it.kind) {
    case 'taxYear': { const t = 'A new tax year, ' + it.year + ', starts on ' + april + '.'; return { text: t, short: t }; }
    case 'statePension': return {
      text: 'Your State Pension starts on ' + dayWords(it.on) + (it.ageDay != null ? ', the day your plan’s count of your age reaches ' + it.ageDay : '') + (it.year ? ': ' + pounds(it.year) + ' a year before tax, in today\'s money' + (it.assumed ? '' : ', as entered') : '') + '.',
      short: 'Your State Pension starts in ' + monthWords(it.on) + '.'
    };
    case 'finalSalary': return {
      text: 'Your final-salary pension starts in the tax year from ' + april + ' (at age ' + it.age + '): ' + pounds(it.amount) + ' a year before tax, as entered.',
      short: 'Your final-salary pension starts in April ' + Y + '.'
    };
    case 'pensionOpens': return {
      text: 'Your pension can first be drawn in the tax year from ' + april + ' (at age ' + it.age + ').',
      short: 'Your pension can first be drawn from April ' + Y + '.'
    };
    case 'lump': { const t = 'A lump sum of ' + pounds(it.amount) + (it.label ? ' (' + it.label + ')' : '') + ' is expected in the tax year from ' + april + ', as entered.'; return { text: t, short: 'A lump sum of ' + pounds(it.amount) + ' is expected from April ' + Y + '.' }; }
    case 'step': return {
      text: 'Your income steps ' + (it.was != null ? 'from ' + pounds(it.was) + ' ' : '') + 'to ' + pounds(it.monthAfterTax) + ' a month after tax in the tax year from ' + april + ' (at age ' + it.age + '), as the plan sets out.',
      short: 'Your income steps to ' + pounds(it.monthAfterTax) + ' a month after tax from April ' + Y + '.'
    };
    case 'stop': { const t = 'You stop work in ' + monthWords(it.on) + ', as the plan says.'; return { text: t, short: t }; }
    default: return { text: '', short: '' };
  }
}

/**
 * The most of the plan's income that still pays in full in `need` futures of 20. `points`: [{ f, chance }] tested so far
 * (chance in percent). Returns { next: f } to test next, or { done: true, f, below?, above? }: `below` — even at LEVEL_LO
 * the level is not reached (f null); `above` — at LEVEL_HI it still is (f = LEVEL_HI).
 */
export function levelSearch(points, need, { lo = LEVEL_LO, hi = LEVEL_HI, tol = LEVEL_TOL } = {}) {
  const bar = need * 5;
  const ok = (c) => c >= bar - 1e-9;
  const pts = (points || []).filter((x) => x && Number.isFinite(x.f) && Number.isFinite(x.chance));
  const tried = (f) => pts.find((x) => Math.abs(x.f - f) < 1e-9);
  const pass = pts.filter((x) => ok(x.chance) && x.f <= hi + 1e-9);
  const a = pass.length ? Math.max(...pass.map((x) => x.f)) : null;
  if (a == null) {
    const atLo = tried(lo);
    return atLo ? { done: true, f: null, below: true } : { next: lo };
  }
  const above = pts.filter((x) => !ok(x.chance) && x.f > a);
  const b = above.length ? Math.min(...above.map((x) => x.f)) : null;
  if (b == null) {
    if (a >= hi - 1e-9) return { done: true, f: hi, above: true };
    return { next: hi };
  }
  if (b - a <= tol + 1e-9) return { done: true, f: a };
  return { next: Math.round(((a + b) / 2) * 1000) / 1000 };
}

/** Everything that needs no run. `saver`: the saver's monthly pay-in reading (saving.js saverVerdictOf().now), when there is one. */
/**
 * (7.39.0, round 3) A locked plan whose document was written before the one clock in months (its pension lock holds no month,
 * `opensOn`) and holds the pension closed until a later tax year than the month the plan takes from it today: { opensTaxYear,
 * docTaxYear, words }. Null otherwise. Stored documents are never rewritten: locking again writes a new one (not said on the page while a plan locked again can raise its steps twice).
 */
export function docEarlierOf(plan, settings, timing, now) {
  const doc = plan && plan.planDocument;
  const DL = doc && doc.strategy && doc.strategy.p && doc.strategy.p.pensionLock;
  if (!DL || !timing) return null;
  const L = pensionLockOf(settings, { now, fromTaxYear: +timing.firstTaxYear });
  if (!lockWrittenEarlier(DL, L)) return null;
  return { opensTaxYear: +L.opensTaxYear, docTaxYear: +DL.opensTaxYear, words: docEarlierWords(+DL.opensTaxYear) };
}
export const docEarlierWords = (docTaxYear) => 'Your plan document was written when a plan took from the pension only from the start of the tax year after the birthday, so it sets out nothing from your pension before April ' + docTaxYear + '. Every other page goes by the month of the birthday.';

export function reviewBaseOf(plan, ctx, { settings = null, saver = null, strategyName = null } = {}) {
  const now = ctx.now;
  const today = dayKeyOf(now);
  const s = settings || {};
  const stage = safe(() => planStage(plan, { now }), { key: 'unknown' });
  const phase = phaseOf(stage.key);
  const locked = isLocked(plan);
  const history = historyAscending(plan);
  const ageNow = safe(() => ageToday(plan, { ...ctx, settings: s }), null);
  const endAge = safe(() => planEndAge(plan, { ...ctx, settings: s }), null);
  const timing = safe(() => deriveTiming(s, now), null);
  const w = safe(() => whereAmIFor(plan, { now }), null);
  const steps = safe(() => incomeStepsOf(plan, ctx), null);
  const sp = safe(() => statePensionOf(plan, ctx), null);
  const figures = figuresOf(plan, ctx, { w, saving: phase === 'saving', locked, hasRecords: history.length > 0, settings: s });
  // the pension by class (7.15.0): the latest record that holds its amounts by class (models/Decision.js byClass)
  // (7.27.0) on a way that pays by contract, the one reading of what is held: a statement newer than the record gives its classes
  if (figures) { const rec = safe(() => (CONTRACT_IDS.includes(s.strategyId) ? heldByClassOf(plan, s, now) : latestByClass(plan, now)), null); if (rec) figures.byClass = rec; }
  const band = phase === 'saving' ? null : bandOf(w);
  const taken = w && w.incomeThisYear && w.incomeThisYear.recorded > 0 ? { ...w.incomeThisYear } : null;
  let saverPath = null;
  if (phase === 'saving') {
    const pd = safe(() => pathDocOf(plan), null);
    if (pd && pd.doc) {
      const pen = figures.pots.find((x) => x.key === 'pension'), isa = figures.pots.find((x) => x.key === 'isa');
      const rd = safe(() => saverReading(pd.doc, { at: monthKeyOf(now), pension: pen ? pen.value : null, isa: isa ? isa.value : 0 }), null);
      if (rd && !rd.pathMissing && rd.band) saverPath = { band: rd.band, expected: rd.expected, low: rd.low, high: rd.high, actual: rd.actual, compared: rd.compared, source: pd.source };
    }
  }
  // (7.39.0, round 3) a plan locked before the one clock in months: its document holds the pension closed to the start of a later
  // tax year than the month the plan takes from it now (the month of the birthday): said once, with what brings it up to date
  const docEarlier = locked ? safe(() => docEarlierOf(plan, s, timing, now), null) : null;
  const dismissed = safe(() => dismissedOf(plan), {});
  const comingUp = comingUpOf(comingUpItemsOf(plan, ctx, { settings: s, timing, steps, sp, ageNow, phase }), { today, dismissed }).map((it) => ({ ...it, ...comingUpWordsOf(it) }));
  return {
    name: (plan && plan.planDetails && plan.planDetails.name) || (plan && plan.name) || '',
    today, phase, stageKey: stage.key, locked, strategyId: s.strategyId || 'pots-and-valves', strategyName,
    // (F1b) the stage in the words the plan's chip says (src/reading/timing.js stage: Saving, Moving, Living on it, Closed)
    stageWord: safe(() => stageWordOf(plan, ctx), null),
    // (F1b) a locked ladder + rotation: its rule for the later years in the plan document's own sentence, said where the Review
    // says what the plan holds today
    rotationRule: locked && s.strategyId === 'gilt-rotation' && plan && plan.planDocument ? safe(() => { const R = rotationRuleOf(plan.planDocument); return R ? R.words() : null; }, null) : null,
    ageNow, endAge, firstTaxYear: timing ? num(timing.firstTaxYear) : null,
    firstTaxYearLabel: timing && num(timing.firstTaxYear) != null ? taxYearLabel(num(timing.firstTaxYear)) : null,
    // (F1b) the prices the plan's figures are in, in the words every page says them (src/reading/planPrices.js)
    pricesWords: safe(() => { const pp = planPricesOf(plan, { firstTaxYear: timing ? num(timing.firstTaxYear) : null, now }); return pp ? pp.words : null; }, null),
    hasRecords: history.length > 0,
    figures, band, taken,
    // (F2) what goes in this year, from the one reader the Saving and Moving tabs read (src/reading/payInNow.js): the figure the
    // plan's test counts, where it came from and in which money
    saver: phase === 'saving' ? (() => { const pin = saver ? safe(() => payInThisYearOf(plan, s, { now }), null) : null; return { monthly: pin ? pin.monthly : saver && num(saver.total), employer: pin ? pin.employer : saver && num(saver.employer), payIn: pin, path: saverPath }; })() : null,
    pays: paysOf(plan, ctx, { steps, ageNow, planAge: w && Number.isFinite(+w.age) && !w.beforeStart ? +w.age : timing && num(timing.shapeAgeNow) != null && num(timing.firstTaxYear) != null ? num(timing.shapeAgeNow) + Math.max(0, taxYearStartOf(now) - num(timing.firstTaxYear)) : null, history, phase, firstTaxYear: timing ? num(timing.firstTaxYear) : null }),
    taxFree: taxFreeOf(history),
    changed: phase === 'saving' ? { saver: saverChangedOf(plan, { monthly: saver && num(saver.total) }), record: null, lock: null, plan: [] } : changedOf(plan, ctx, { history, settings: s }),
    comingUp,
    ...(docEarlier ? { docEarlier } : {}),
    facts: factsOfReview(plan, { now, settings: s, locked }),   // a fact put right under the lock, and the notice (FactReview.js)
    sp: sp && sp.kind !== 'none' ? { kind: sp.kind, year: num(sp.year), startWords: sp.startWords, startAge: num(sp.startAge), assumed: !!sp.assumed,
      // (F1c) with no date saved: where its age comes from, the day it is counted from, and an age typed lower than the law's
      ageFrom: sp.ageFrom || null, dayWords: sp.startDate ? '' : (sp.dayWords || ''), lower: spLowerWords(sp),
      // (F1d) the age with the law's months, in words ("66 and 9 months"), where it has them
      ageWords: sp.startMonths > 0 ? sp.startAgeWords : null } : null,
    basis: {
      chargesPct: num(s.chargesPct), duration: num(s.duration), startAge: timing ? num(timing.shapeAgeNow) : null,
      lockedOn: locked && plan.planDocument ? String(plan.planDocument.lockedAt || '').slice(0, 10) : null,
      engine: locked && plan.planDocument ? plan.planDocument.engineVersion || null : null
    }
  };
}

// ---- In short --------------------------------------------------------------------------------------------------------------

const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');

/** A range's figure, as the page says it: to the nearest £1,000, or £100 under £10,000 (never "£560,278 to £672,354"). */
export function roundMoney(v) {
  const x = +v || 0;
  const step = Math.abs(x) < 10000 ? 100 : 1000;
  return Math.round(x / step) * step;
}

/**
 * How the page names its one test (fix round, 7.14.0). A plan being drawn: from today's figures. A plan still saving: its
 * drawing years on their own, from the pots the plan projects at the stop (the test of the saving and drawing years
 * together is the saver's own, said first). Every section reads these words from here.
 */
export function testWordsOf(rv) {
  if (rv && rv.phase === 'saving') {
    return { test: 'the test of the drawing years on their own', same: 'the same test of the drawing years on their own', row: 'The drawing years on their own', most: 'The most the drawing years on their own pay in full' };
  }
  // (7.32.0) a gilt ladder plan drawing with a reading of the pension by kind: the test is on what you hold
  if (rv && rv.onHeld) return { test: 'the test on what you hold', same: 'the same test on what you hold', row: 'On what you hold today', most: 'The most what you hold today pays in full' };
  return { test: 'the test from today\'s figures', same: 'the same test from today\'s figures', row: 'From today\'s figures', most: 'The most today\'s figures pay in full' };
}

/** The saver's verdict band, in words that tell (never instruct). */
const SAVER_BAND_WORDS = Object.freeze({ yes: 'on course at your level', close: 'close at your level', no: 'not enough at your level' });

/**
 * "Saving as you are, the test of your saving and drawing years together gives £2,210 a month from 60 a 78.0% chance,
 * counted by how long people live: not enough at your level." `t`: { chance (percent), band, aim (a month after tax), age }.
 */
export function saverSentenceOf(t) {
  if (!t || !Number.isFinite(+t.chance)) return null;
  // the aim as the saver's verdict carries it: already in words ("£2,210"), or a figure
  const amount = typeof t.aim === 'string' && /£\d/.test(t.aim) ? t.aim : +t.aim > 0 ? pounds(t.aim) : null;
  const aim = amount ? amount + ' a month' + (num(t.age) != null ? ' from ' + t.age : '') : 'your plan';
  return 'Saving as you are, the test of your saving and drawing years together gives ' + aim + ' a ' + chancePct(+t.chance) + ' chance, counted by how long people live' + (SAVER_BAND_WORDS[t.band] ? ': ' + SAVER_BAND_WORDS[t.band] : '') + '.';
}

/**
 * (F1) This year's month as last recorded, In short and the Review's take section alike: what the plan pays when the year is
 * the plan's own; "you take" when it was set up on the person's own figure, with what the plan sets out beside it.
 */
export function paysRecordWords(P) {
  const R = P && P.record;
  if (!R || !(R.net > 0)) return '';
  const O = P.own;
  if (!O) return 'This year the plan pays ' + pounds(R.net) + ' a month after tax, as you last recorded it.';
  return 'This year you take ' + pounds(R.net) + ' a month after tax, as you last recorded it. Your plan sets out ' + (O.planAfter != null ? pounds(O.planAfter) + ' a month after tax (' + pounds(O.plan) + ' before tax)' : pounds(O.plan) + ' a month before tax') + '.';
}

/** "higher by £14,000" / "lower by £3,000" / "the same". */
const moveWords = (m) => (Math.abs(m) < 0.5 ? 'the same as' : pounds(m) + (m > 0 ? ' higher than' : ' lower than'));

/**
 * The opening sentences, built only from what the sections below say (so In short never says what the page does not). Each
 * is { id, text }; a part whose section has nothing to say is left out.
 */
export function inShortOf(rv) {
  if (!rv) return [];
  const out = [];
  const L = rv.lasts;
  const T = testWordsOf(rv);
  const saving = rv.phase === 'saving';
  // a plan still saving: its own test of the saving and drawing years together leads (the Accumulation answer)
  const st = saving ? saverSentenceOf(rv.saverTest) : null;
  if (st) out.push({ id: 'saver', text: st });
  if (L && L.futures === 1) {
    const at = saving ? T.row + ':' : T.row;
    out.push({ id: 'lasts', text: L.short ? at + ' the plan falls short at age ' + L.timing.ages.earliest + ', before ' + L.endAge + '.' : at + ' the plan pays in full to ' + L.endAge + '.' });
  } else if (L && L.futures > 0) {
    // (7.39.0) years before the pension opens left unpaid: no future pays in full (the one count, stressTest closedYearsCount),
    // and the line says why
    const what = L.closedShort || L.cut ? 'your plan pays in full' : 'your money lasts';
    const count = (L.full ? n0(L.full) + ' of ' : 'none of ') + n0(L.futures) + ' futures' + (L.closedShort ? ', as none pays the years before your pension opens in full' : '');
    out.push({ id: 'lasts', text: saving ? T.row + ', from ' + L.startAge + ': ' + what + ' to ' + L.endAge + ' in ' + count + '.' : T.row + ' ' + what + ' to ' + L.endAge + ' in ' + count + '.' });
  }
  const P = rv.pays;
  // (7.36.0, 7.39.0) a year the pension cannot be touched and the other savings cannot pay: what they pay and what is not paid,
  // never "the plan pays" a month it cannot, whether or not a month of it is recorded
  const closedNow = P && P.started && (P.record ? P.record.net > 0 : P.monthAfterTax != null) ? closedNowWords(L) : '';
  if (closedNow) out.push({ id: 'pays', text: closedNow });
  else if (P && P.record && P.record.net > 0) out.push({ id: 'pays', text: paysRecordWords(P) });
  else if (P && P.monthAfterTax != null) {
    if (P.started) out.push({ id: 'pays', text: 'This year the plan pays ' + pounds(P.monthAfterTax) + ' a month after tax.' });
    else if (P.fromAge != null) out.push({ id: 'pays', text: 'From age ' + P.fromAge + ' the plan pays ' + pounds(P.monthAfterTax) + ' a month after tax, in today\'s money.' });
  }
  const C = rv.changed || {};
  if (C.record && C.record.move) {
    // (a record dated after today: the two records compared as they are dated, never today against the older one)
    const now = C.record.toAhead ? ' at your record for ' + monthWords(C.record.to) : '';
    out.push({ id: 'moved', text: 'Your ' + (C.record.keys.length > 1 ? 'pots' : 'pension') + now + (C.record.keys.length > 1 ? ' are ' : ' is ') + moveWords(C.record.move.moved) + ' at your record for ' + monthWords(C.record.from) + '.' });
  } else if (C.lock && C.lock.move) {
    out.push({ id: 'moved', text: 'Your ' + (C.lock.keys.length > 1 ? 'pots are ' : 'pension is ') + moveWords(C.lock.move.moved) + ' when the plan was locked in ' + monthWords(C.lock.from) + '.' });
  } else if (C.saver) {
    const at = C.saver.kind === 'records' ? 'at your pot record for ' + monthWords(C.saver.from) : 'at your check-in of ' + dayWords(C.saver.from);
    out.push({ id: 'moved', text: 'Your ' + (C.saver.isaCounted ? 'pots are ' : 'pension is ') + moveWords(C.saver.toPot - C.saver.fromPot) + ' ' + at + '.' });
  }
  const first = Array.isArray(rv.comingUp) ? rv.comingUp.find((x) => x.kind !== 'taxYear') : null;
  if (first && first.short) out.push({ id: 'coming', text: first.short });
  return out.slice(0, 4);
}
