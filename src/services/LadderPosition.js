/**
 * Ladder position — "what do I do this month" for the contract strategies (full-il-gilt,
 * floor-the-schedule). Pure: (buildGiltLadder plan, date, balances) -> position. No DOM, no
 * Firebase, no engine. The Decision tool renders this instead of P&V pot advice.
 *
 * The ladder's unit of account is the UK TAX year (6 April). Every rung funds one or more tax
 * years. This module answers, for any date:
 *   - which tax year we are in, which income step, and what the ladder owes this year
 *   - the monthly amount to instruct the broker to pay
 *   - what the cash years still need (this year's payments to come, and the later cash years), against the cash held
 *     (7.12.0: the need "Your plan's mix" reads; a gilt matured for a later year is cash held, not "parked")
 *   - the next maturity, what it is for, and how long it sits before it is needed
 */
import { takenThisYearOf } from '../reading/takenThisYear.js';
import { paymentsLeftOf, paidFromOf, paidAheadOf } from '../reading/paymentsLeft.js';
import { grossToNet } from './TaxCalculator.js';

/** UK tax year containing `d`: 6 Apr Y – 5 Apr Y+1 returns Y. */
export function taxYearOf(d) {
  const m = d.getMonth(), day = d.getDate();
  return (m > 3 || (m === 3 && day >= 6)) ? d.getFullYear() : d.getFullYear() - 1;
}

/**
 * Months remaining in tax year `Y` from date `d` (1..12, counting the current month): calendar months, from this one to
 * March (7.12.0: late in a month still counts that month, as "Your plan's mix" counts them; 1–5 April is the last, 1).
 */
export function monthsLeftInTaxYear(Y, d) {
  if (d >= new Date(Y + 1, 3, 6)) return 0;
  if (d < new Date(Y, 3, 6)) return 12;
  return Math.max(1, Math.min(12, (Y + 1) * 12 + 3 - (d.getFullYear() * 12 + d.getMonth())));
}

const ymOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const inYear = (Y, month) => (h) => {
  const m = String((h && h.date) || '').slice(0, 7);
  const a = /^(\d{4})-(\d{2})$/.exec(m);
  return !!a && m < month && (+a[2] >= 4 ? +a[1] : +a[1] - 1) === Y;
};
/** How many months of tax year `Y` before `month` are recorded (each month once). */
export function recordedMonthsBefore(records, Y, month) {
  return new Set((Array.isArray(records) ? records : []).filter(inYear(Y, month)).map((h) => String(h.date).slice(0, 7))).size;
}
/**
 * What the recorded months of tax year `Y` before `month` ('YYYY-MM') took from the pension, before tax: the records'
 * `sipp`, summed in pence and rounded once. The month itself and later months are not counted.
 */
export function drawnFromRecords(records, Y, month) {
  // (7.32.0) the one reader of what was taken this tax year (src/reading/takenThisYear.js): the pension, before this month
  return Math.round(takenThisYearOf(records, { year: Y, before: month }).pension);   // summed in pence, rounded once
}

/**
 * @param {object} plan  buildGiltLadder() output: { years[], orders[], cash, firstTaxYear, ... }
 * @param {object} [o]
 * @param {Date}   [o.today]
 * @param {number} [o.cashBalance]  actual SIPP cash + money-market balance, if known
 * @param {number} [o.drawnThisYear] amount already withdrawn in this tax year, if known (typed: it wins over the records)
 * @param {Array}  [o.records]  the Decision history: with no drawnThisYear, what its months of this tax year before today's
 *   month took (drawnFromRecords), so the month's figure is what is still to pay over the months still to come
 * @param {Date|string} [o.potsDay]  the day the run's pots belong to, when they belong to a plan year already begun
 *   (PlanFromToday.potsDayOf). The engines run the year that day falls in for its months from that day's month to March
 *   (7.12.0, PlanFromToday.js "The run's years"; services/PaidYear.js), so the ladder's first year, begun before it, is
 *   paid a month at the year's rate from that month — never its whole year squeezed into the months left to 5 April
 *   (6.51.0: someone who stopped work this tax year or earlier). Absent: every year over the months left to its 5 April.
 * @param {Date|string} [o.startsOn]  the month the plan's first payment is due ('YYYY-MM'): the month work stops, when it
 *   falls after April in the ladder's first tax year (the plan's timing.startMonth, mode 'future'). That year pays for the
 *   months it has, at the year's monthly rate (its need ÷ 12, or ÷ the months a ladder built for a part year holds): nothing
 *   before that month (phase 'before', said with the month it starts), then a twelfth a month to March. Absent or April:
 *   as always.
 * @param {object} [o.lead]  (the form and what you take) what is taken this tax year and the plan's own figure, as the one
 *   reader says them (src/reading/takeFromPension.js takeLeadWords: { take, plan }, for the tax year `o.lead.taxYear`): the
 *   month's sentence leads with what is taken, then the plan's figure from its run, in place of the ladder's own month (which
 *   leaves out income that comes in anyway and a State Pension put right since the ladder was written). Absent: as before.
 * @returns {object|null} null when the plan has no years. In the tax year a pension opens part-way (by the one reader's
 *   `pension`), `opens`: { month 'YYYY-MM', label "October 2027", later (still to open), months (the months it is open),
 *   closed, closedUnpaid (what money outside the pension pays, and what nothing pays, of the ladder year's months before it,
 *   in the plan's prices) }; the year's need, the months left and what is still to pay then count only its open months.
 */
export function ladderPosition(plan, o = {}) {
  if (!plan || !Array.isArray(plan.years) || !plan.years.length) return null;
  const today = o.today || new Date();
  const Y = taxYearOf(today);
  const years = plan.years;
  const first = years[0].Y, last = years[years.length - 1].Y;
  const cur = years.find((y) => y.Y === Y) || null;
  let phase = Y < first ? 'before' : Y > last ? 'after' : 'running';

  // What the ladder owes this tax year, and the monthly instruction. A first year built for part of the year (its `months`)
  // owes that share: its income step is said as a year's (perYear), its month at the year's rate (rateOf below), and the
  // State Pension and the ladder's part as what the year's months hold (they add to the step for those months). The State
  // Pension is the year's own (`sp`, buildGiltLadder); a ladder stored without it: what the year's gross leaves over its need.
  const perYear = (y, v) => (y && y.months > 0 ? v * 12 / y.months : v);
  const spOf = (y) => (y ? (Number.isFinite(+y.sp) ? +y.sp : Math.max(0, (+y.gross || 0) - (+y.need || 0))) : 0);
  const monthsOf = (y) => (y && y.months > 0 ? y.months : 12);
  // (the one-month round) the plan's month for this tax year by the one reader (`o.month.plan`, src/reading/planMonth.js: the
  // year's income less the State Pension and other income as the facts stand today, in this tax year's money): the year's
  // need is that, over the year's months, in the plan's prices; never what the ladder was built to repay when that differs
  const M0 = o.month && +o.month.prices > 0 ? o.month : null;
  const one = M0 && M0.plan && +M0.plan.taxYear === Y && Number.isFinite(+M0.plan.monthly) ? M0.plan : null;
  // (the tax year a pension opens part-way) the one reader's `pension` is what the pension pays of the year, over the months its
  // run has of it (src/reading/planMonth.js): where that is fewer months than the run has, the pension opens part-way through
  // them, and the months before it are paid from money outside the pension (or not paid). The year's need from the pension is
  // then the plan's month over the months it is open (`openN`, the last months of the tax year), never over every month of it.
  // A pension open for every month to come (or a year read without the one reader) is counted as before.
  const openN = cur && one && +one.monthly > 0 && one.pension != null && Number.isFinite(+one.pension) && +one.months > 0
    ? Math.round((+one.pension / +one.monthly) * (+one.months / 12)) : null;
  const opening = openN != null && openN >= 0 && openN < +one.months;
  const openYm = opening ? ymOf(new Date(Y, 3 + 12 - openN, 15)) : null;
  const need = cur ? (one ? (+one.monthly / +M0.prices) * (opening ? openN : monthsOf(cur)) : cur.need) : 0;
  // with the one figure, the year's income in all and its State Pension are its too (the facts as they stand today)
  const gross = cur ? (one ? +one.all / +M0.prices : perYear(cur, cur.gross)) : 0;
  const sp = one && cur ? (+one.sp / +M0.prices) * monthsOf(cur) / 12 : spOf(cur);
  // the payments still to come this tax year: the one count (src/reading/paymentsLeft.js), which knows a record made with "this
  // month's payment has already been made" — from that record's month, never a month it says is paid; with no records given,
  // from today's month
  const recs = Array.isArray(o.records) ? o.records : null;
  const monthsLeftAll = recs ? paymentsLeftOf(Y, today, recs) : monthsLeftInTaxYear(Y, today);
  // in the year a pension opens, the payments from it still to come: the open months among them (they are the year's last)
  const monthsLeft = opening ? Math.min(monthsLeftAll, openN) : monthsLeftAll;
  const fromMonth = recs ? paidFromOf(recs, today) : ymOf(today);
  const paidAhead = recs ? paidAheadOf(recs, today).filter((m) => inYear(Y, fromMonth)({ date: m }) && (!opening || String(m).slice(0, 7) >= openYm)).length : 0;
  // What is still to pay: a figure typed for what was drawn, taken off the need; else the months recorded this tax year
  // before this one, each counted as a month the plan paid (the records are in pounds of their day and the need in today's
  // money, so the count, not their sum, says what share of the year is paid); with neither, the whole need.
  const typed = o.drawnThisYear != null && Number.isFinite(+o.drawnThisYear) ? +o.drawnThisYear : null;
  const drawn = typed != null ? typed : drawnFromRecords(o.records, Y, fromMonth);
  // the months recorded before the payments still to come, and a month the paid-ahead mark says is paid (no record of its own)
  // (in the year a pension opens, only the months recorded since it opened: the months before it took nothing from it)
  const paidMonths = typed != null ? 0 : recordedMonthsBefore(o.records, Y, fromMonth) - (opening ? Math.min(recordedMonthsBefore(o.records, Y, fromMonth), recordedMonthsBefore(o.records, Y, openYm)) : 0) + paidAhead;
  // (7.36.0) each recorded month a twelfth of the year (the plan's month), the months with no record counted as taking nothing;
  // in the year a pension opens, each open month its share of the months it is open
  const remaining = typed != null ? Math.max(0, need - typed) : opening ? (openN > 0 ? need * Math.max(monthsLeft, openN - paidMonths) / openN : 0) : need * Math.max(monthsLeft, 12 - paidMonths) / 12;
  const potsDay = o.potsDay ? new Date(o.potsDay) : null;
  const spread = !!cur && Y === first && !!potsDay && Number.isFinite(potsDay.getTime()) && taxYearOf(potsDay) === Y;
  // Year 0 pays for the months it has (7.12.0): a first tax year that starts in the month work stops pays nothing before
  // that month and a month at the year's rate from it; a year begun before the pots' day likewise from that day's month.
  const startDay = monthStartOf(o.startsOn);
  const startsLate = !!startDay && taxYearOf(startDay) === first && startDay > new Date(first, 3, 6);
  const notYet = startsLate && Y === first && ymOf(today) < ymOf(startDay);
  const rateOf = (y) => (y ? (y === cur && opening ? (openN > 0 ? need / openN : 0) : (y === cur ? need : (+y.need || 0)) / (y.months > 0 ? y.months : 12)) : 0);
  const partYear = !!cur && Y === first && (spread || startsLate) && !notYet;
  // (7.36.0) the plan's month: the year's amount over its payments (its twelve, or the months a first year built for part of
  // the year holds), the figure History's Plan vs actual and the Review say (src/reading/planMonth.js). Never what is
  // left of the year spread over the months left: that is `leftEach` below, said apart and labelled.
  const monthly = notYet ? 0 : cur ? rateOf(cur) : 0;
  // what each month still to come would take to pay what is left of the year: the year less what a typed figure says was
  // drawn, else less the months recorded (each a month the plan paid), the months with no record counted as taking nothing
  const leftEach = notYet ? 0 : partYear ? rateOf(cur) : monthsLeft > 0 ? remaining / monthsLeft : 0;
  // the months of this tax year gone by with no record (none when a figure for what was drawn is typed)
  const unrecorded = !cur || notYet || partYear || typed != null ? 0 : Math.max(0, (opening ? openN : monthsOf(cur)) - monthsLeft - paidMonths);
  // the month this tax year's payments began (part year): the later of the stop month and the pots' month
  const paidFrom = partYear ? [startsLate ? startDay : null, spread ? new Date(potsDay.getFullYear(), potsDay.getMonth(), 15) : null].filter(Boolean).sort((a, b) => b - a)[0] : null;
  const paymentsOf = (d) => monthsLeftInTaxYear(first, new Date(d.getFullYear(), d.getMonth(), 15));

  // What the cash years still need (7.12.0, as "Your plan's mix" reads it, answers/plan/held.js): this year's payments still
  // to come (the month's payment times the months left), and every later year the plan pays from cash. A gilt that has
  // matured for a later year is cash the person holds, not a need of its own.
  const dueThisYear = cur ? leftEach * monthsLeft : 0;
  const laterCash = years.filter((y) => y.Y > Y && y.from === 'cash');
  const laterCashYears = laterCash.reduce((s, y) => s + (+y.need || 0), 0);
  // (7.27.0) the same need as a figure of its own, with the months it pays, whether or not a cash figure was given: what the
  // plan sets aside in cash for its cash years (the month's result says it beside what a record says is held)
  const cashYears = { dueThisYear, laterCashYears, need: dueThisYear + laterCashYears, months: (cur ? monthsLeft : 0) + laterCash.reduce((m, y) => m + monthsOf(y), 0) };

  // Next maturity ahead of us.
  const future = (plan.orders || []).filter((r) => new Date(r.matures) > today).sort((a, b) => a.matures.localeCompare(b.matures));
  const next = future.length ? future[0] : null;
  const nextInfo = next ? {
    tidm: next.tidm, name: next.name, matures: next.matures, nominal: next.nominal, pays: next.pays,
    taxYears: next.taxYears || [], monthsAway: Math.round((new Date(next.matures) - today) / (30.44 * 24 * 3600 * 1000)),
    sitsMonths: next.taxYears && next.taxYears.length
      ? Math.max(0, Math.round((new Date(next.taxYears[0], 3, 6) - new Date(next.matures)) / (30.44 * 24 * 3600 * 1000))) : 0
  } : null;

  // Cash check: the cash held against what the cash years still need — a fact, never an instruction
  const bal = (o.cashBalance == null) ? null : o.cashBalance;
  const cashCheck = bal == null ? null : { balance: bal, dueThisYear, laterCashYears, need: dueThisYear + laterCashYears, diff: bal - (dueThisYear + laterCashYears) };

  // The first year of the ladder, for a plan that has not started drawing yet.
  if (notYet) phase = 'before';
  const firstYear = years[0];
  const firstPayments = startsLate ? paymentsOf(startDay) : 12;
  const upcoming = phase === 'before' ? {
    Y: firstYear.Y, label: `${firstYear.Y}/${String(firstYear.Y + 1).slice(2)}`, age: firstYear.age,
    gross: perYear(firstYear, firstYear.gross), months: monthsOf(firstYear), fromLadder: firstYear.need, statePension: spOf(firstYear),
    monthly: rateOf(firstYear), source: firstYear.from, startsOn: startsLate ? startDay : new Date(firstYear.Y, 3, 6),
    startsLabel: startsLate ? MONTHS[startDay.getMonth()] + ' ' + startDay.getFullYear() : '6 April ' + firstYear.Y,
    payments: firstPayments, yearPays: rateOf(firstYear) * firstPayments, startsLate,
    cashBucket: plan.cash || 0,
    cashYears: years.filter((y) => y.from === 'cash').length
  } : null;
  const toMarch = 'March ' + (Y + 1);
  // the year a pension opens part-way: the month it opens, and what pays the months of the ladder's year before it (in the plan's
  // prices: the money outside the pension, and what nothing pays), each month at the one reader's rate for those months
  const closedRun = opening ? +one.months - openN : 0;
  const closedMonths = opening ? Math.max(0, monthsOf(cur) - openN) : 0;
  const perClosed = (v) => (closedRun > 0 ? (+v || 0) * (+one.months / 12) / closedRun / +M0.prices : 0);
  const opens = opening ? {
    month: openYm, label: MONTHS[+openYm.slice(5, 7) - 1] + ' ' + openYm.slice(0, 4), later: openYm > fromMonth, months: openN,
    closed: perClosed(one.closed) * closedMonths, closedUnpaid: perClosed(one.closedUnpaid) * closedMonths
  } : null;
  // "to 5 April", or "from October 2027 to 5 April" while the pension is still to open this tax year
  const toApril = (opens && opens.later ? 'from ' + opens.label + ' ' : '') + 'to 5 April ' + (Y + 1);
  // (F1b) the plan's month in this tax year's money (`o.month.prices`, src/reading/planPrices.js ladderMonthContextOf: the one
  // reader the Review's "Your plan sets out" reads too), with the labels the year's month carries: from your pension before
  // tax; with the income that comes in anyway, all income before tax and after tax (the plan's tax-free share, the year's
  // bands). The ladder's own figures (`monthly`, the cash years' need) stay in the plan's prices.
  const M = o.month && +o.month.prices > 0 ? o.month : null;
  const factor = M ? +M.prices : 1;
  const monthlyNow = monthly * factor;
  const otherMonthly = !M ? 0 : one ? (+one.other + +one.sp) / 12 : M.otherInYear != null && Number.isFinite(+M.otherInYear) ? +M.otherInYear / monthsOf(cur)
    : M.other != null && Number.isFinite(+M.other) ? +M.other / 12 : sp * factor / monthsOf(cur);
  const monthAfter = M ? afterTaxMonth(monthlyNow, otherMonthly, M) : null;
  // a ladder built to repay a sum other than the plan takes this year (src/reading/planMonth.js ladderApartOf): the one
  // sentence after the plan's month that says so; absent when the two agree
  const apart = M && M.apart && +M.apart.taxYear === Y && typeof M.apart.words === 'string' ? M.apart.words : null;
  // (known list, item A) a year a lump sum pays part of the step (src/reading/planMonth.js restOfYearOf): where the rest comes from
  const rest = M && M.rest && +M.rest.taxYear === Y && typeof M.rest.words === 'string' ? M.rest.words : null;
  // (the form and what you take) the one reader's words for this tax year, when the caller has them
  const lead = o.lead && +o.lead.taxYear === Y && (o.lead.take || o.lead.plan) ? { take: o.lead.take || null, plan: o.lead.plan || null } : null;
  const pays = (v, year = null) => {
    const head = `The plan pays ${fmt(v)} a month before tax from your pension` + (year != null ? ` (${fmt(year)} a year)` : '');
    if (!M) return head;
    return Math.round(otherMonthly) >= 1
      ? `${head}; with ${fmt(otherMonthly)} a month of other income, that is ${fmt(v + otherMonthly)} a month before tax and ${fmt(afterTaxMonth(v, otherMonthly, M))} after tax`
      : `${head}, ${fmt(afterTaxMonth(v, 0, M))} after tax`;
  };

  // (7.36.0) months of the year gone by with no record: what each month left would take if nothing was taken in them, as a
  // second sentence of its own (This period), never in place of the plan's month
  const noRecord = phase === 'running' && cur && unrecorded > 0 && monthsLeft > 0 && Math.round(leftEach * factor) !== Math.round(monthlyNow)
    ? `${unrecorded} month${unrecorded === 1 ? '' : 's'} of ${Y}/${String(Y + 1).slice(2)} before ${MONTHS[(+String(fromMonth).slice(5, 7) || today.getMonth() + 1) - 1]} ${unrecorded === 1 ? 'has' : 'have'} no record: if nothing was taken from your pension in ${unrecorded === 1 ? 'it' : 'them'}, each of the ${monthsLeft} month${monthsLeft === 1 ? '' : 's'} to 5 April ${Y + 1} would take ${fmt(leftEach * factor)} before tax to pay ${paidMonths > 0 ? `what is left of the year’s ${fmt(need * factor)} after the ${paidMonths} month${paidMonths === 1 ? '' : 's'} recorded, ${fmt(remaining * factor)}` : `the year’s ${fmt(need * factor)}`}.`
    : null;

  return {
    taxYear: Y, taxYearLabel: `${Y}/${String(Y + 1).slice(2)}`, phase, upcoming,
    age: cur ? cur.age : null, gross, months: monthsOf(cur), statePension: sp, fromLadder: need,
    source: cur ? cur.from : null, sourceHeld: cur ? !!cur.held : false,
    monthsLeft, drawnThisYear: drawn, remaining, monthly, leftEach, ...(noRecord ? { noRecord } : {}), ...(opens ? { opens } : {}),
    // (F1b) the month in this tax year's money, from the pension before tax, and its labels' figures (absent: the plan's prices)
    monthlyNow, prices: factor, ...(M ? { monthOther: otherMonthly, monthAll: monthlyNow + otherMonthly, monthAfter } : {}),
    ...(cur && apart && !(lead && lead.plan) ? { apart } : {}),
    ...(cur && lead ? { lead } : {}),
    next: nextInfo, cashCheck, cashYears,
    yearsLeft: Math.max(0, last - Y),
    spread,
    instruction: phase === 'before' && startsLate
      ? `The plan starts paying in ${upcoming.startsLabel}: ${fmt(upcoming.monthly)} a month, ${firstPayments} payment${firstPayments === 1 ? '' : 's'} to March ${first + 1}, ${fmt(upcoming.yearPays)}.`
      : cur
      // what the plan's rule does this month, never an order to give (7.12.0 round 3, decision 6)
      // a first year paid for part of it (year 0 pays for the months it has; step F2, lead4.md D7, walk finding W7-M1): one
      // sentence, the year's payments counted to March as every other page counts them — never "over the twelve months from"
      ? lead ? [lead.take, lead.plan].filter(Boolean).join('. ') + `, for the ${monthsLeft} month${monthsLeft === 1 ? '' : 's'} ${toApril}.` + (rest ? ' ' + rest : '')
      : (partYear ? `${pays(monthlyNow, perYear(cur, need) * factor)}. In ${Y}/${String(Y + 1).slice(2)} that is ${paymentsOf(paidFrom)} payment${paymentsOf(paidFrom) === 1 ? '' : 's'}, ${paymentsOf(paidFrom) === 1 ? toMarch : MONTHS[paidFrom.getMonth()] + ' ' + paidFrom.getFullYear() + ' to ' + toMarch}: ${fmt(monthlyNow * paymentsOf(paidFrom))}.`
        : `${pays(monthlyNow)}, for the ${monthsLeft} month${monthsLeft === 1 ? '' : 's'} ${toApril}.`) + (apart ? ' ' + apart : '') + (rest ? ' ' + rest : '')
      : (phase === 'before' ? `The ladder starts in ${first}/${String(first + 1).slice(2)}.` : 'The ladder has paid its last year.')
  };
}

function fmt(v) { return '£' + Math.round(v).toLocaleString('en-GB'); }
const monthWordsOf = (ym) => MONTHS[(+String(ym).slice(5, 7) || 1) - 1] + ' ' + String(ym).slice(0, 4);

/** (F1b) A month after tax: the pension's payment with its tax-free share, the other income as it comes, taxed as a year. */
export function afterTaxMonth(pension, other, { share = 0, bands = {} } = {}) {
  const f = Math.max(0, Math.min(1, +share || 0));
  const taxable = 12 * ((+other || 0) + (1 - f) * (+pension || 0));
  return (grossToNet(taxable, bands.pa ?? 12570, bands.brl ?? 50270, bands.hrl ?? 125140) + 12 * f * (+pension || 0)) / 12;
}

/**
 * (7.32.0) Why this tax year's set-up takes a different amount a month from the pension than "the plan pays", in one sentence
 * beside the plan's figure; '' when they agree (within £1) or the year is not set up. `cfg` the year as set up (the Decision
 * tool's taxYears[key]): what it takes a month is its expected pension a month (`expectedMonthly.sipp.gross`). The reason:
 *   - other income given in the set-up pays part of it: the pension and that income together make what the plan pays
 *   - the set-up took the plan's own figure for the year (`planSaid`, kept with it) in a year after the plan's first: the set-up
 *     raises the plan's income with prices since the plan began, and the ladder's figure is in its own prices
 *   - the person set the year up on a figure of their own: said so, with that figure
 *   - an older set-up that kept neither: the two figures, each with what it is
 */
export function setUpAgainstPlanWords(lp, cfg, { planFirstTaxYear = null, prices = null } = {}) {
  if (!lp || lp.phase !== 'running' || !cfg || !cfg.yearSetupComplete) return '';
  const em = cfg.expectedMonthly && cfg.expectedMonthly.sipp ? +cfg.expectedMonthly.sipp.gross : NaN;
  if (!Number.isFinite(em) || !(em > 0)) return '';
  const plan = +(lp.monthlyNow != null ? lp.monthlyNow : lp.monthly) || 0;   // (F1b) the plan's month in this tax year's money
  if (Math.abs(Math.round(em) - Math.round(plan)) < 1) return '';
  // other income the person gave in the set-up pays part of the year's income, so the pension pays the rest
  const om = cfg.expectedMonthly.other && +cfg.expectedMonthly.other.gross > 0 ? +cfg.expectedMonthly.other.gross : 0;
  if (om > 0 && Math.abs(Math.round(em + om) - Math.round(plan)) < 1) {
    return 'This tax year was set up to take ' + fmt(em) + ' a month from your pension: with the ' + fmt(om) + ' a month of other income you gave, that makes the ' + fmt(plan) + ' the plan pays.';
  }
  // (7.36.0) the set-up's other income leaves the State Pension out, where the plan's month counts both as other income: named
  const head = 'This tax year was set up to take ' + fmt(em) + ' a month from your pension' + (om > 0 ? ' (and ' + fmt(om) + ' a month of other income besides the State Pension)' : '');
  const said = +cfg.planSaid, set = +cfg.confirmedSalary;
  // a year after the steps' prices year (src/reading/planPrices.js planPricesOf `year`: the plan's first tax year, or the tax
  // year it was locked in when that is later) is raised with prices from it
  const from = prices && Number.isFinite(+prices.year) && +prices.year > 0 ? +prices.year : Number.isFinite(+planFirstTaxYear) ? +planFirstTaxYear : null;
  const later = from != null && planFirstTaxYear != null && lp.taxYear > from;
  if (Number.isFinite(said) && said > 0 && Number.isFinite(set) && Math.abs(said - set) < 1 && later) {
    const since = prices && +prices.year > +planFirstTaxYear && prices.since ? 'since ' + monthWordsOf(prices.since) : 'since the plan began';
    return head + ': your plan’s income for ' + lp.taxYearLabel + ', raised with prices ' + since + '. The ' + fmt(plan) + ' here is in your plan’s own prices, as its gilts and cash years were bought.';
  }
  if (Number.isFinite(said) && said > 0 && Number.isFinite(set) && set > 0 && Math.abs(said - set) >= 1) {
    return head + ', on the income you gave when you set it up (' + fmt(set) + ' a year before tax). The ' + fmt(plan) + ' here is your plan’s own figure.';
  }
  return head + '. The ' + fmt(plan) + ' here is your plan’s own figure, in its own prices.';
}
/**
 * The month a plan's first payment is due, from its timing (deriveTiming, or a plan document's copy of it): the month work
 * stops for a plan still to start (mode 'future'), else null (a plan already running: its year began as it always did).
 */
export function startsOnOf(timing) {
  return timing && timing.mode === 'future' && /^\d{4}-\d{2}$/.test(String(timing.startMonth || '')) ? timing.startMonth : null;
}
/** The first day of a month given as 'YYYY-MM', a date string or a Date (6 April for April); null when unreadable. */
function monthStartOf(v) {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(String(v));
  const d = m ? new Date(+m[1], +m[2] - 1, 1) : new Date(v);
  if (!Number.isFinite(d.getTime())) return null;
  return d.getMonth() === 3 ? new Date(d.getFullYear(), 3, 6) : new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * The ladder box's check in words (7.12.0), one sentence a line: this year's payments still to come, then — with a cash
 * figure — the cash held against what the cash years still need, then where the rest of the pension is read. Facts only:
 * nothing about parking money or where to keep it.
 * @param {object} lp  ladderPosition()
 * @returns {string[]}
 */
export function ladderCheckWords(lp) {
  if (!lp) return [];
  const to = '5 April ' + (lp.taxYear + 1);
  const each = lp.leftEach != null ? lp.leftEach : lp.monthly;   // (7.36.0) what is left of the year over the months left
  const due = lp.cashCheck ? lp.cashCheck.dueThisYear : each * lp.monthsLeft;
  const from = lp.opens && lp.opens.later ? ' from ' + lp.opens.label : '';   // the year a pension opens part-way, before it opens
  const out = [fmt(each) + ' a month for the ' + lp.monthsLeft + ' month' + (lp.monthsLeft === 1 ? '' : 's') + from + ' to ' + to + ': ' + fmt(due) + '.'];
  const c = lp.cashCheck;
  if (c) {
    const parts = fmt(c.dueThisYear) + ' to ' + to + (Math.round(c.laterCashYears) > 0 ? ' and ' + fmt(c.laterCashYears) + ' for later cash years' : '');
    const gap = Math.round(c.need) - Math.round(c.balance);
    out.push('Cash: you hold ' + fmt(c.balance) + '. The plan’s cash years still ahead need ' + fmt(c.need) + ' (' + parts + '): '
      + (gap > 0 ? fmt(gap) + ' more than your cash.' : gap < 0 ? fmt(-gap) + ' less than your cash.' : 'the same as your cash.'));
  }
  out.push('What else your pension holds is on Your plan’s mix.');
  return out;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * A gilt ladder's month in the Decision tool (index.html decisionStrategyOverlay): what pays, the label stamped on the
 * record, and the note. Placed by the LADDER's own years (6.51.0, research/plan-start.md §2 E, §4), never by the plan year
 * alone: before the ladder's first year — a running plan whose ladder, bought again from today, has no gilt paying yet (or a
 * month of a plan stored the old way, with a later start) — the month comes from cash; in a cash year, the cash years pay
 * until the first gilt. The label
 * names no year (models/Decision.js stamps it on the record, and the year moves when the plan's start does).
 * @param {object|null} lp  ladderPosition(), or null when the ladder cannot be built (the month's own draw is used then)
 * @param {{ Y: number, label: string }|null} rung  firstRungOf(the ladder)
 * @param {number} total  the month's SIPP draw
 * @param {number} planYearSigned  the month's plan year, for when there is no ladder to read
 */
export function ladderMonthAdvice(lp, rung, total, planYearSigned, { heldDiffers = false } = {}) {
  // (7.27.0) `heldDiffers`: the month's record says the pension holds shares or other holdings, not only the plan's gilts and
  // cash. The words then speak of the plan ("your plan pays…", "the plan sells nothing"), never of cash or gilts as held.
  if (lp ? lp.phase === 'before' : planYearSigned < 0) {
    return { floorMonthly: total, floorLabel: 'cash, until the first gilt pays',
      note: heldDiffers
        ? 'Until the ladder\'s first gilt pays' + (lp && lp.upcoming ? ' (' + lp.upcoming.label + ')' : '') + ': your plan pays this month from the cash it sets aside and sells nothing' + (rung ? '; your plan\'s first gilt pays from ' + rung.label + '.' : '.')
        : 'Until the ladder\'s first gilt pays' + (lp && lp.upcoming ? ' (' + lp.upcoming.label + ')' : '') + ': this month comes from your cash. Nothing is sold' + (rung ? '; your ladder\'s first gilt pays from ' + rung.label + '.' : '.') };
  }
  // (7.12.0: the note never says the money is already in cash — only the month's own cash figure can say that, DecisionOverlay)
  if (!lp) return { floorMonthly: total, floorLabel: 'this year\'s matured rung', note: heldDiffers ? 'Your plan buys every year by contract and sells nothing.' : 'Every year is bought by contract. Nothing is sold.' };
  return { floorMonthly: lp.monthlyNow != null ? lp.monthlyNow : lp.monthly, floorLabel: lp.source === 'cash' ? 'the cash years bucket' : 'rung ' + lp.source + ' (already cash)',
    note: 'Tax year ' + lp.taxYearLabel + ', age ' + lp.age + '. ' + lp.instruction + (lp.noRecord ? ' ' + lp.noRecord : '') + (lp.source === 'cash' && rung ? ' The plan\'s cash years pay until the ladder\'s first gilt, from ' + rung.label + '.' : '') + (heldDiffers ? ' The plan sells nothing to pay it.' : ' Nothing is sold.') };
}

/**
 * The ladder's first gilt: the first tax year a rung (not the cash years) pays, as { Y, label: '2028/29' }; null when
 * every year is cash or the ladder has none. The ladder's own timing — never the plan's start (research/plan-start.md §2 E).
 */
export function firstRungOf(plan) {
  const y = plan && Array.isArray(plan.years) ? plan.years.find((x) => x && x.from && x.from !== 'cash') : null;
  return y ? { Y: y.Y, label: `${y.Y}/${String(y.Y + 1).slice(2)}` } : null;
}

/**
 * The ladder stored in a plan document — the orders, units and costs fixed when the plan was locked. Null when
 * there is no document, it holds no ladder, or it was written for a different strategy than `strategyId`.
 */
export function documentLadder(doc, strategyId = null) {
  const plan = doc && doc.strategy && doc.strategy.r ? doc.strategy.r.plan : null;
  if (!plan || !Array.isArray(plan.years) || !plan.years.length || !Array.isArray(plan.orders)) return null;
  if (strategyId && doc.strategy.id && doc.strategy.id !== strategyId) return null;
  return plan;
}

/**
 * The ladder to show as "your plan" (6.13.5): for a LOCKED plan the one in its plan document, never a rebuild —
 * `rebuild` is not even called. Rebuilding from the live settings and today's gilt prices (what every screen did
 * before) moved the order sheet, the costs and the spare away from the document a little every day. A draft has
 * no document, so it keeps live pricing: `rebuild()` is the ladder.
 * @param {object|null} doc        the active plan document (null = a draft)
 * @param {string|null} strategyId the plan's strategy; a document written for another strategy is ignored
 * @param {function}    rebuild    () => buildGiltLadder() output at today's prices
 * @returns {{ plan: object|null, source: 'document'|'live', pricedOn: string|null }}
 */
export function ladderForDisplay(doc, strategyId, rebuild) {
  const locked = documentLadder(doc, strategyId);
  if (locked) return { plan: locked, source: 'document', pricedOn: (doc.assumptions && doc.assumptions.giltPricesAsOf) || String(doc.lockedAt || doc.createdAt || '').slice(0, 10) || null };
  const live = typeof rebuild === 'function' ? rebuild() : null;
  return { plan: live && Array.isArray(live.years) && live.years.length ? live : null, source: 'live', pricedOn: null };
}

/**
 * The one sentence allowed to mention today's prices next to a locked ladder — labelled as a comparison.
 * `cmp` is GiltLadderPlan.repriceLadder(); `pricedOn` the day the document's ladder was priced. '' when there
 * is nothing left to compare (every rung paid).
 */
export function repriceComparisonText(cmp, pricedOn = null) {
  if (!cmp || !(cmp.rungs > 0)) return '';
  const day = (iso) => { const d = new Date(iso + 'T12:00:00'); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : iso; };
  const diff = Math.round(cmp.difference);
  const n = cmp.rungs + ' gilt' + (cmp.rungs === 1 ? '' : 's') + (cmp.paid > 0 ? ' still to be paid' : '');
  return 'Comparison only: at today\'s prices (' + day(cmp.asOf) + ') the ' + n + ' on this ladder would cost ' + fmt(cmp.todayCost) + ' to buy — '
    + (Math.abs(diff) < 1 ? 'the same as' : fmt(Math.abs(diff)) + (diff > 0 ? ' more than' : ' less than')) + ' the ' + fmt(cmp.lockedCost) + ' they were priced at'
    + (pricedOn ? ' on ' + day(pricedOn) : ' when the plan was locked') + '.'
    + (cmp.unpriced.length ? ' ' + cmp.unpriced.join(', ') + ' could not be priced today and ' + (cmp.unpriced.length === 1 ? 'is' : 'are') + ' left out of both figures.' : '')
    + ' Your plan is the locked one: its orders, units and amounts do not change with the market.';
}

/**
 * Borrowed-floor status — after a rotation, what it would cost TODAY to put the sold income
 * back. Pure: (borrowedFloor record, yieldForYear) → status. The record is written by the
 * guided switch (index.html executeRotation) into strategyParams.borrowedFloor.
 */
export function borrowedFloorStatus(borrowedFloor, yieldForYear, now = new Date()) {
  if (!borrowedFloor || !Array.isArray(borrowedFloor.years) || !borrowedFloor.years.length) return null;
  const yf = (k) => (yieldForYear ? yieldForYear(k) : 0.023);
  let cost = 0;
  const nowY = taxYearOf(now);
  const future = borrowedFloor.years.filter((y) => y.Y >= nowY);
  for (const y of future) { const k = Math.max(0.5, y.Y - nowY + 1); cost += y.need / Math.pow(1 + yf(k), k); }
  const ages = future.map((y) => y.age);
  return {
    since: borrowedFloor.soldAt,
    proceeds: borrowedFloor.proceeds || 0,
    incomePerYear: future.length ? future[0].need : 0,
    totalIncome: future.reduce((s, y) => s + y.need, 0),
    ages: ages.length ? [Math.min(...ages), Math.max(...ages)] : null,
    yearsLeft: future.length,
    rebuyCostToday: cost
  };
}
