/**
 * The life timeline (7.17.0): one line of ages for the open plan — today, the stop, each pension opening, a final-salary
 * pension starting, the State Pension, lump sums due and the age the plan is tested to — with what pays each year above
 * it and what each stretch between two marks needs from the pots below it. A linked partner's stop and State Pension age
 * are marked on the same line.
 *
 * No arithmetic of its own: every figure is the plan's own, read where the test reads it — the year-by-year need, the
 * income that comes anyway, the lump sums and the years the pension is still closed from services/PlanNeed.js planNeedOf
 * (the first half of every way's plan: strategies/stressTest.js planFromSettings), the ages and dates from the readers both
 * views use (PlanTiming, reading/timing.js, reading/statePension.js). So the marks are the dates the test itself uses.
 *
 *   lifeTimelineOf(plan, { now, settings, partner })  → { ok, ... } (see below), or { ok: false, why }
 *   stretchesOf(years, cuts)                          the stretches between the cuts, each with its years and what it needs
 *
 * The axis is tax years, each labelled by the age reached in it (the plan's own way of counting: PlanTiming.ageInTaxYear).
 * Pounds are today's money, before tax, for the months each year pays for. Pure: no storage, no DOM, the clock is `now`.
 */
import { deriveTiming, taxYearStartOf, taxYearLabel, ageInTaxYear, ageOnDate, accessAgeOf, pensionOpensSentence, monthName, runStartAgeOf } from './PlanTiming.js';
import { lastDayBeforeChange, PENSION_ACCESS } from './PensionAge.js';
import { planNeedOf } from './PlanNeed.js';
import { simulationConfigFromSettings } from './SimulationConfig.js';
import { spIn, monthsOf } from './PaidYear.js';
import { statePensionOf } from '../reading/statePension.js';
import { dbInPaymentOf } from './FactChange.js';
import { inPaymentWords } from './FactReview.js';
import { dbStartAgeOf } from '../ui/dbStartSetting.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const r0 = (v) => Math.round(num(v));

/** The kinds of mark, in the order they are listed when two fall in the same year. */
export const MARK_ORDER = Object.freeze(['today', 'stop', 'partnerStop', 'pensionOpens', 'finalSalary', 'statePension', 'partnerSp', 'lump', 'end']);
/** What pays a year, in the order the bars stack (bottom up). */
export const SOURCES = Object.freeze(['statePension', 'finalSalary', 'other', 'outside', 'pension']);
export const SOURCE_WORDS = Object.freeze({
  earnings: 'Earnings (you are working)', statePension: 'State Pension', finalSalary: 'Final-salary pension',
  other: 'Other income and lump sums', outside: 'ISAs and savings', pension: 'Your pots (pension, and what is left in ISAs and savings)'
});

/**
 * A plan year cut at the month the State Pension starts (7.17.0): the months before it and the months from it, each with
 * its share of the year's figures. The year's spending is the same each month, so the months before the State Pension
 * spend `before/months` of it, and the pots pay that less the other income in them (the State Pension paid that year all
 * falls in the months from it). The halves add up to the year, to the penny. `split` = { Y, before } (whole months).
 */
export function splitYear(y, before) {
  const m = num(y.months), b = Math.max(0, Math.min(m, Math.round(num(before))));
  if (!(m > 0) || b <= 0 || b >= m) return null;
  const q = b / m;
  const potsBefore = Math.max(0, Math.min(y.fromPots, (y.fromPots + num(y.statePension)) * q));
  const k = y.fromPots > 0 ? potsBefore / y.fromPots : q;
  const part = (w, kk, extra) => ({ ...y, ...extra, months: w, spending: y.spending * (w / m), finalSalary: y.finalSalary * (extra.q), other: y.other * (extra.q),
    outside: y.outside * kk, short: y.short * kk });
  const first = part(b, k, { q, half: 'before', statePension: 0, fromPots: potsBefore, pension: y.closed ? 0 : potsBefore });
  const rest = part(m - b, 1 - k, { q: 1 - q, half: 'from', statePension: num(y.statePension), fromPots: y.fromPots - potsBefore, pension: y.closed ? 0 : y.fromPots - potsBefore });
  delete first.q; delete rest.q;
  return [first, rest];
}

/**
 * (7.39.0) The tax year the pension opens in, cut at the month it opens: the months before it are closed (the money outside
 * the pension pays them, or they go short: the year's `outside` and `short`, all theirs), the months from it are paid from the
 * pension (the year's `pension`). The rest of the year's figures by their share of its months. The halves add up to the year.
 */
export function splitOpeningYear(y, before) {
  const m = num(y.months), b = Math.max(0, Math.min(m, Math.round(num(before))));
  if (!(m > 0) || b <= 0 || b >= m) return null;
  const q = b / m;
  const shut = num(y.outside) + num(y.short);
  const part = (w, k, extra) => ({ ...y, months: w, spending: y.spending * k, statePension: num(y.statePension) * k, finalSalary: y.finalSalary * k, other: y.other * k, ...extra });
  return [
    part(b, q, { half: 'before', fromPots: shut, pension: 0, outside: num(y.outside), short: num(y.short), closed: true }),
    part(m - b, 1 - q, { half: 'from', fromPots: Math.max(0, y.fromPots - shut), pension: Math.max(0, y.fromPots - shut), outside: 0, short: 0, closed: false })
  ];
}

/**
 * The stretches between consecutive cuts (tax years), over the plan's years: each with the years it holds and what it needs.
 * With `split` ({ Y, before }: the State Pension's first tax year and the whole months in it before it starts), the stretch
 * that ends at that cut runs to the month the State Pension starts, and the next one starts there. A stretch of no months
 * is not listed. `fromAt`/`toAt` are where each starts and ends on the line, in tax years (a fraction inside a split year).
 */
export function stretchesOf(years, cuts, split = null) {
  const plan = years.filter((y) => y.phase === 'plan');
  if (!plan.length) return [];
  const first = plan[0].Y, after = plan[plan.length - 1].Y + 1;
  // (7.39.0) more than one: the State Pension's first year and the year the pension opens in (`opening`), each at its month
  const splits = (Array.isArray(split) ? split : split ? [split] : []).filter(Boolean);
  // (a State Pension starting part-way through the plan's first year: the months before it are a stretch of their own)
  const lo = splits.some((x) => x.Y === first) ? first - 1 : first;
  const at = [...new Set([lo, ...cuts.filter((c) => c > lo && c < after), after])].sort((a, b) => a - b);
  // the pieces: each plan year whole, or the split year in its two halves (the half before belongs to the stretch before)
  const pieces = [];
  for (const y of plan) {
    const sx = at.includes(y.Y) ? splits.find((x) => x.Y === y.Y) : null;
    const halves = sx ? (sx.opening ? splitOpeningYear(y, sx.before) : splitYear(y, sx.before)) : null;
    if (halves) { pieces.push({ ...halves[0], slot: y.Y - 1, pos: y.Y }); pieces.push({ ...halves[1], slot: y.Y, pos: y.Y + halves[0].months / 12 }); }
    else pieces.push({ ...y, slot: y.Y, pos: y.Y });
  }
  const out = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const ys = pieces.filter((y) => y.slot >= at[i] && y.slot < at[i + 1] && y.months > 0);
    if (!ys.length) continue;
    const fromPots = ys.reduce((t, y) => t + y.fromPots, 0);
    const outside = ys.reduce((t, y) => t + y.outside, 0);
    const short = ys.reduce((t, y) => t + y.short, 0);
    const closed = ys.every((y) => y.closed);
    const months = ys.reduce((t, y) => t + y.months, 0);
    if (!(months > 0)) continue;
    const rates = ys.map((y) => y.fromPots * 12 / y.months);
    const even = !rates.length || Math.max(...rates) - Math.min(...rates) <= 0.01 * Math.max(1, ...rates);
    const last = ys[ys.length - 1];
    out.push({
      fromY: at[i], toY: at[i + 1], fromAt: ys[0].pos, toAt: last.pos + last.months / 12,
      fromAge: ys[0].age, toAge: last.age + 1, years: new Set(ys.map((y) => y.Y)).size, months,
      closed, even, needAll: r0(fromPots), needYear: r0(fromPots * 12 / months), outside: r0(outside), short: r0(short),
      comesAnyway: r0(ys.reduce((t, y) => t + y.statePension + y.finalSalary + y.other, 0)),
      // (F3) a year of it, over the stretch's own months as `needYear` is (not its count of tax years: a stretch of 8 years
      // and a month touches 9 tax years, and its sum over 9 read a steady pension as about a ninth less than it pays)
      comesYear: r0(ys.reduce((t, y) => t + y.statePension + y.finalSalary + y.other, 0) * 12 / months)
    });
  }
  return out;
}

/** A plan's own ages: today, the stop, the State Pension, the end, as its readers give them (for a partner's marks). */
function agesOf(plan, settings, now) {
  let t = null;
  try { t = deriveTiming(settings, now); } catch { t = null; }
  if (!t || t.mode === 'legacy' || !(t.currentAge > 0)) return null;
  const sp = (() => { try { return statePensionOf(plan, { now }); } catch { return null; } })();
  // (F5) a plan still saving: its own stop age. A plan that has stopped holds a month, not an age: the age on the last day of
  // that month (PlanTiming.ageOnDate, the one rule for an age on a day), so a birthday in the month the work stopped is in
  // it, and the stop is never said at an age below the one the plan held for that month (the 15th of it once was)
  const stopAge = t.mode === 'future' ? num(t.retireAge) || null : t.stoppedWork ? ageOnDate(settings, new Date(+t.stoppedWork.slice(0, 4), +t.stoppedWork.slice(5, 7), 0), now) : null;
  return { ageNow: Math.floor(t.currentAge), stopAge, stopMonth: t.mode === 'future' ? t.startMonth : t.stoppedWork || null, saving: t.mode === 'future',
    spAge: sp && sp.kind !== 'none' && num(sp.startAge) > 0 ? Math.round(sp.startAge) : null };
}

/**
 * The 2028 rule for someone it reaches part-way (PensionAge.js): 55 or 56 on 6 April 2028, so the plan reads their
 * access age as 55 and assumes what they draw before 57 is already being drawn by then. The rule's own words, said as
 * the rules stand; null for everyone else.
 */
export function rule2028Of(settings, now) {
  const ageThen = ageOnDate(settings, lastDayBeforeChange(), now);
  if (ageThen == null || !(ageThen >= PENSION_ACCESS.before && ageThen < PENSION_ACCESS.from)) return null;
  const ahead = now < new Date(2028, 3, 6);
  return {
    ageThen,
    words: 'You ' + (ahead ? 'will be ' : 'were ') + ageThen + ' on 6 April 2028, the day the earliest age a pension can be taken rises from '
      + PENSION_ACCESS.before + ' to ' + PENSION_ACCESS.from + '. As the rules stand, a pension already being drawn before then can carry on, but nothing new can be taken until '
      + PENSION_ACCESS.from + ' by anyone who had not started. Your plan reads your pension as open from ' + PENSION_ACCESS.before + ', so it assumes that anything you draw before '
      + PENSION_ACCESS.from + ' has started by then. Your provider can tell you what applies to you. The rules for the change were still being set out as this was written (tax year 2026/27).'
  };
}

/**
 * The open plan's timeline.
 * @param {object} plan  the stored plan
 * @param {{ now: Date, settings: object, partner?: { plan: object, settings: object, name?: string }|null, name?: string }} o
 *   `settings`: the plan's effective Stress settings (reading/gather.js lastsInputOf: the ones its test reads)
 * @returns {{ ok: true, saving, stopped, ageNow, stopAge, stopMonth, endAge, thisY, firstY, years, marks, stretches,
 *   cuts, lock, isaAtStart, note2028 } | { ok: false, why: 'noAge'|'noLength' }}
 *   years: [{ Y, age, phase: 'gone'|'working'|'plan', months, spending, statePension, finalSalary, other, outside, short,
 *            pension, fromPots, closed }]  (figures for 'plan' years only)
 *   marks: [{ kind, Y, age, words, amount?, who }]
 */
export function lifeTimelineOf(plan, { now = new Date(), settings = null, partner = null } = {}) {
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  let t = null;
  try { t = deriveTiming(s, now); } catch { t = null; }
  if (!t || t.mode === 'legacy' || !(t.currentAge > 0)) return { ok: false, why: 'noAge' };
  if (!(num(s.duration) > 0)) return { ok: false, why: 'noLength' };
  // (7.45.0) the first year's age worked out from the plan's age (PlanTiming.runStartAgeOf): the settings as read carry it; the
  // plan's own settings, read here when none are handed in, may hold a stale copy
  const n = planNeedOf(s, simulationConfigFromSettings({}, s, now), { now, startAge: runStartAgeOf(s, now) });
  const thisY = taxYearStartOf(now);
  const runY = t.firstTaxYear + n.lived;          // the tax year the run's first year is (seen from today when years in)
  const startAge = n.startAge;                    // the age reached in it
  const D = n.durationYears;
  const endAge = startAge + D;
  const saving = t.mode === 'future' && num(t.monthsToStop) > 0;
  const ageNow = Math.floor(t.currentAge);
  const own = agesOf(plan, s, now);
  const stopAge = own ? own.stopAge : null;
  const paid = { year0Months: n.y0 < 12 ? n.y0 : undefined, spAnnual: n.spAnnual, spStartYear: n.spStartYear, spFirstYearRatioTaxYear: n.spFirstYearRatioTaxYear };
  const years = [];
  // before the run: the years gone (a plan drawing for years) or the working years (a plan still saving), no figures
  const firstY = Math.min(thisY, runY, t.firstTaxYear);
  for (let Y = firstY; Y < runY; Y++) years.push({ Y, age: ageInTaxYear(s, Y, now), phase: Y < thisY ? 'gone' : saving ? 'working' : 'before', months: 12 });
  const wf = n.windfallUse ? n.windfallUse.usedByYear : null;
  for (let y = 0; y < D; y++) {
    const months = monthsOf(paid, y), share = months / 12;
    const db = num(n.dbByYear[y]) * share;
    const closed = y < n.closed;
    const fromPots = num(n.fromPotsByYear[y]);
    const outside = closed && n.closedPay ? num(n.closedPay.paid[y]) : 0;
    const short = closed && n.closedPay ? num(n.closedPay.unpaid[y]) : 0;
    years.push({
      // (a run that starts in a year already gone — a plan drawing from its own year 0 — keeps those years' figures, shown as gone)
      Y: runY + y, age: startAge + y, phase: runY + y < thisY ? 'gone' : 'plan', months,
      spending: num(n.needByYear[y]) * share,
      statePension: spIn(paid, y), finalSalary: db, other: Math.max(0, num(n.otherBase[y]) * share - db) + (wf ? num(wf[y]) : 0),
      // (7.39.0) the year the pension opens in pays its open months from the pension
      outside, short, pension: closed ? fromPots * Math.max(0, 1 - num(n.closedMonthsByYear && n.closedMonthsByYear[y]) / Math.max(1, num(n.monthsByYear && n.monthsByYear[y]) || months)) : fromPots, fromPots, closed
    });
  }
  const yOfAge = (age) => runY + (age - startAge);
  const marks = [];
  const add = (m) => { if (m.Y >= firstY && m.Y <= runY + D) marks.push(m); };
  add({ kind: 'today', Y: thisY, age: ageNow, who: 'you', words: 'Today you are ' + ageNow + '.' });
  if (own && own.stopAge) {
    const sm = own.stopMonth ? String(own.stopMonth).slice(0, 7) : null;
    add({ kind: 'stop', Y: own.saving ? t.firstTaxYear : Math.min(thisY, sm ? taxYearOfMonth(sm) : t.firstTaxYear), age: own.stopAge, who: 'you',
      words: (own.saving ? 'You stop work at ' : 'You stopped work at ') + own.stopAge + (sm ? ', in ' + monthName(sm) : '') + '.' });
  } else if (!saving) add({ kind: 'stop', Y: t.firstTaxYear, age: ageInTaxYear(s, t.firstTaxYear, now), who: 'you', words: 'Your plan started in ' + taxYearLabel(t.firstTaxYear) + '.' });
  // a pension opening: the plan's own first open year when it is still closed (PensionLock), else the age it could first be taken
  const hasPension = num(n.pot) > 0 || (n.lockRaw != null);
  const accessAge = accessAgeOf(s, now);
  let lock = null;
  if (n.lockRaw) {
    lock = { accessAge: n.lockRaw.accessAge, opensTaxYear: n.lockRaw.opensTaxYear, years: n.closed, fromTaxYear: n.lockRaw.fromTaxYear, opensOn: n.lockRaw.opensOn };
    add({ kind: 'pensionOpens', Y: n.lockRaw.opensTaxYear, age: n.lockRaw.accessAge, who: 'you', accessAge: n.lockRaw.accessAge,
      words: pensionOpensSentence({ accessAge: n.lockRaw.accessAge, opensTaxYear: n.lockRaw.opensTaxYear, opensOn: n.lockRaw.opensOn }) });
  } else if (hasPension && accessAge != null && accessAge > ageNow) {
    add({ kind: 'pensionOpens', Y: yOfAge(accessAge) , age: accessAge, who: 'you', accessAge, words: 'You can take money from your pension from ' + accessAge + '.' });
  }
  const cfg = n.cfg || {};
  // one already being paid has no start to mark: today's line says it is being paid (FactChange.js, FactReview.js)
  if (num(cfg.dbAmount) > 0 && dbInPaymentOf(s) && marks.length && marks[0].kind === 'today') marks[0].words += ' ' + inPaymentWords(r0(cfg.dbAmount));
  if (num(cfg.dbAmount) > 0 && !dbInPaymentOf(s)) {
    // (F6) its start as the plan sets it, always with its age (the age the plan gives that tax year); once the plan's year it
    // starts in has begun it is said as paid since then, never "starts" for a start in the past
    const db = dbStartOf(s, t, now);
    const y = Math.max(0, Math.round(num(cfg.dbStartYear)));
    const Y = db ? db.Y : runY + y, age = db ? db.age : startAge + y;
    const amount = '£' + r0(cfg.dbAmount).toLocaleString('en-GB') + ' a year before tax, as entered.';
    const atStop = own && own.stopAge === age && (own.saving || (own.stopMonth && taxYearOfMonth(own.stopMonth) === Y));
    // (7.36.0) work still to stop this tax year: the plan's first year has not paid anything yet, so it starts, never "has been paid"
    if (Y < thisY || (Y === thisY && !saving)) add({ kind: 'finalSalary', Y: Math.max(Y, firstY), age, who: 'you', amount: r0(cfg.dbAmount), words: 'Your final-salary pension has been paid since ' + age + ' (' + taxYearLabel(Y) + '): ' + amount });
    else add({ kind: 'finalSalary', Y, age, who: 'you', amount: r0(cfg.dbAmount), words: 'Your final-salary pension starts ' + (atStop ? 'when you stop work, at ' : 'at ') + age + ': ' + amount });
  }
  const sp = (() => { try { return statePensionOf(plan, { now }); } catch { return null; } })();
  if (n.spAnnual > 0 && n.spStartYear < 99) {
    const amount = r0(n.spAnnual);
    const money = '£' + amount.toLocaleString('en-GB') + ' a year before tax';
    const assumedWords = sp && sp.assumed ? ', assumed as none was entered' : '';
    // (F1c, F1d) its day and its age from the one reader (StatePensionStart.spStartOf through reading/statePension.js): the
    // saved date, else the day the plan's count of the person's age reaches it; the age the plan counts it from, in years and
    // months where the law's age has months — the age Settings says. The mark sits on the tax year its day falls in.
    const dayD = sp && sp.day ? new Date(sp.day + 'T12:00:00') : null;
    if (dayD && Number.isFinite(dayD.getTime()) && num(sp.startAge) > 0) {
      const Y = taxYearStartOf(dayD);
      const words = sp.startWords || sp.dayWords;
      if (dayD.getTime() <= now.getTime()) {
        // already being paid: "has been paid since", at the age on its day (a saved date before the plan's first year is not
        // the plan year's age), never "starts" for a day gone
        // (7.36.0) a saved date: its age on the day as every page says it (reading/statePension.js startAgeWords)
        const was = (sp.startMonths > 0 || sp.startDate) && sp.startAgeWords ? sp.startAgeWords : ageOnDate(s, dayD, now);
        add({ kind: 'statePension', Y: Math.max(Y, firstY), age: Math.floor(+was) || num(sp.startAge), who: 'you', amount, words: 'Your State Pension has been paid since ' + was + ' (' + words + '): ' + money + assumedWords + '.' });
      } else {
        add({ kind: 'statePension', Y, age: num(sp.startAge), who: 'you', amount, words: 'Your State Pension starts at ' + (sp.startAgeWords || sp.startAge) + ' (' + words + '): ' + money + ', in today\'s money' + assumedWords + '.' });
      }
    } else {
      const y = Math.round(n.spStartYear);
      const age = startAge + y;
      if (y > 0) add({ kind: 'statePension', Y: runY + y, age, who: 'you', amount, words: 'Your State Pension starts at ' + age + ': ' + money + ', in today\'s money' + assumedWords + '.' });
    }
  }
  // lump sums due: each one the plan counts, in the year it counts it (the taxable account at the start is not one)
  for (const w of Array.isArray(cfg.windfalls) ? cfg.windfalls : []) {
    if (!w || !(num(w.amount) > 0) || !Number.isFinite(+w.year) || +w.year < 0 || +w.year >= D) continue;
    const y = +w.year;
    const label = typeof w.label === 'string' && w.label.trim() ? w.label.trim().slice(0, 60) : '';
    add({ kind: 'lump', Y: runY + y, age: startAge + y, who: 'you', amount: r0(w.amount), words: 'A lump sum of £' + r0(w.amount).toLocaleString('en-GB') + (label ? ' (' + label + ')' : '') + ' is expected at ' + (startAge + y) + ', as entered.' });
  }
  add({ kind: 'end', Y: runY + D, age: endAge, who: 'you', words: 'Your plan is tested to ' + endAge + '.' });
  // a linked partner's stop and State Pension, at the age you will be then
  let partnerOut = null;
  if (partner && partner.plan) {
    const pa = agesOf(partner.plan, partner.settings || (partner.plan.stressTool && partner.plan.stressTool.settings) || {}, now);
    if (pa) {
      const gap = ageNow - pa.ageNow;
      const nm = partner.name || 'Your partner';
      partnerOut = { name: nm, ageNow: pa.ageNow, gap };
      if (pa.stopAge && pa.saving) add({ kind: 'partnerStop', Y: thisY + (pa.stopAge - pa.ageNow), age: pa.stopAge + gap, who: 'partner', partnerAge: pa.stopAge, words: nm + ' stops work at ' + pa.stopAge + ', when you are about ' + (pa.stopAge + gap) + '.' });
      if (pa.spAge && pa.spAge > pa.ageNow) add({ kind: 'partnerSp', Y: thisY + (pa.spAge - pa.ageNow), age: pa.spAge + gap, who: 'partner', partnerAge: pa.spAge, words: nm + '\'s State Pension starts at ' + pa.spAge + ', when you are about ' + (pa.spAge + gap) + '.' });
    }
  }
  marks.sort((a, b) => a.Y - b.Y || MARK_ORDER.indexOf(a.kind) - MARK_ORDER.indexOf(b.kind));
  // the stretches: cut at the pension opening, a final-salary pension and the State Pension starting
  const cuts = marks.filter((m) => m.who === 'you' && ['pensionOpens', 'finalSalary', 'statePension'].includes(m.kind)).map((m) => m.Y);
  // the State Pension's first tax year, cut at the month it starts (its share of that year, the test's own: PaidYear.spIn)
  let split = null;
  const sy = Math.round(num(n.spStartYear));
  if (n.spAnnual > 0 && sy >= 0 && sy < D) {
    const m = monthsOf(paid, sy), r = num(n.spFirstYearRatioTaxYear ?? 1);
    const before = m - Math.min(m, Math.round(12 * Math.max(0, Math.min(1, r))));
    if (before > 0 && before < m) split = { Y: runY + sy, before };
  }
  // the first stretch of a plan already drawing starts today, or — when its pots are the tax year's (the year counted whole,
  // twelve months) — at the start of this tax year
  const firstPlan = years.find((y) => y.phase === 'plan');
  // (F5) the start of this tax year is a day: the age on that day (PlanTiming.ageOnDate), not the age the tax year is labelled with
  const yearStart = !saving && firstPlan && firstPlan.Y === thisY && firstPlan.months === 12 && !(now.getMonth() === 3 && now.getDate() <= 6)
    ? { kind: 'yearStart', age: ageOnDate(s, new Date(thisY, 3, 6), now) ?? firstPlan.age } : null;
  // (7.39.0) the year the pension opens in, cut at the month it opens (the one clock: its closed months, PlanNeed)
  let opening = null;
  const yo = n.closed - 1;
  if (n.lockRaw && yo >= 0 && yo < D && n.closedMonthsByYear) {
    const m = monthsOf(paid, yo), b = num(n.closedMonthsByYear[yo]);
    if (b > 0 && b < m && !(split && split.Y === runY + yo)) opening = { Y: runY + yo, before: b, opening: true };
  }
  const stretches = stretchesOf(years, cuts, [split, opening]).map((st, i) => ({ ...st, from: i === 0 && yearStart ? yearStart : boundOf(marks, st.fromY, i === 0 ? (saving ? 'stop' : 'today') : null), to: boundOf(marks, st.toY, null) }));
  return {
    ok: true, saving: !!saving, stopped: !saving, ageNow, stopAge, stopMonth: own ? own.stopMonth : null, startAge, endAge, thisY, firstY, runY,
    years, marks, stretches, cuts, split, ...(opening ? { opening } : {}), lock, isaAtStart: r0(n.isa), potAtStart: r0(n.pot), partner: partnerOut,
    // what each closed year takes from the ISA and savings, the test's own (PlanNeed closedCostByYear): the bridge's need
    closedCost: (n.closedCostByYear || []).slice(0, n.closed).map((v) => Math.max(0, num(v))),
    // the 2028 words only for a plan that draws on the pension before 57 (its run starts before then)
    note2028: startAge < PENSION_ACCESS.from ? rule2028Of(s, now) : null, spAssumed: !!(sp && sp.assumed), monthsGone: n.monthsGone
  };
}

/** The mark that bounds a stretch at tax year Y (the plan's own, never a partner's or a lump sum's): { kind, age } or null. */
const BOUNDS = ['stop', 'pensionOpens', 'finalSalary', 'statePension', 'end'];
function boundOf(marks, Y, first) {
  const m = marks.find((x) => x.who === 'you' && x.Y === Y && BOUNDS.includes(x.kind)) || (first ? marks.find((x) => x.kind === first) : null);
  return m ? { kind: m.kind, age: m.age } : null;
}

/**
 * (F6) A final-salary pension's start as the plan sets it: the tax year the engines start it in (the plan's first tax year
 * moved on by `dbStartYear`) and the plan's own age for it (`dbStartAge` when kept, else the plan's start age moved on by
 * the same years: ui/dbStartSetting.js dbStartAgeOf). Null when the plan's start is not known.
 */
function dbStartOf(s, t, now) {
  const first = num(t.firstTaxYear);
  if (!(first > 0)) return null;
  const Y = first + Math.max(0, Math.round(num(s.dbStartYear)));
  const age = dbStartAgeOf(s, num(t.shapeAgeNow) > 0 ? num(t.shapeAgeNow) : ageInTaxYear(s, first, now));
  return age == null ? null : { Y, age };
}

/** The tax year a 'YYYY-MM' month falls in (April onwards is that year's). */
function taxYearOfMonth(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym || ''));
  return m ? (+m[2] >= 4 ? +m[1] : +m[1] - 1) : null;
}

/** The stretch a year falls in (for the words under the graphic). */
export const stretchAt = (T, Y) => (T && Array.isArray(T.stretches) ? T.stretches.find((x) => Y >= x.fromY && Y < x.toY) || null : null);

