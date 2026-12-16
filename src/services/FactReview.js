/**
 * What the Review says of the facts a locked plan may have put right (services/FactChange.js), as data. Pure: no storage, no
 * DOM; the day is `now`.
 *
 *   factsOfReview(plan, { now, settings, locked })  { canPutRight, inPayment, notice }:
 *     canPutRight  a locked plan that is not closed (the Review's quiet links open the card on its Settings)
 *     inPayment    { amount } when the final-salary pension is read as already being paid (FactChange.dbInPaymentOf), else null
 *     notice       recordsAheadOfPlanOf, or null
 *   recordsAheadOfPlanOf(plan, { now, settings })   the plan's own month records count other income in a month for which the
 *                                                   plan counts none (the Decision tool's reading of the plan's other income for
 *                                                   that tax year, TaxYearSetUp.otherIncomeFromStress, is nothing; the record's is
 *                                                   more than nothing): the latest such month, what it counts a month, and the
 *                                                   tax year the plan first counts other income from (null when it never does)
 *   inPaymentWords(amount) / noticeWords(notice)    the sentences
 */
import { dbInPaymentOf } from './FactChange.js';
import { otherIncomeFromStress } from './TaxYearSetUp.js';
import { deriveTiming } from './PlanTiming.js';
import { isClosedPlan } from './PlanClosed.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
/** 'YYYY-MM' → the tax year it falls in (a month's record is the Decision tool's month: April on is the new year). */
const taxYearOfMonth = (ym) => { const m = /^(\d{4})-(\d{2})/.exec(String(ym || '')); return m ? (+m[2] >= 4 ? +m[1] : +m[1] - 1) : null; };
/** The Decision tool's key for a tax year ("26/27"). */
const keyOf = (Y) => String(Y).slice(2) + '/' + String(Y + 1).slice(2);

export function recordsAheadOfPlanOf(plan, { now = new Date(), settings = null } = {}) {
  const s = isObj(settings) ? settings : (plan && plan.stressTool && plan.stressTool.settings) || {};
  const history = plan && plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
  if (!history.length) return null;
  let t = null;
  try { t = deriveTiming(s, now); } catch { t = null; }
  const base = t && +t.firstTaxYear > 0 ? +t.firstTaxYear : null;
  if (base == null) return null;
  const planOther = (Y) => otherIncomeFromStress(s, keyOf(Y), base);
  let latest = null;
  for (const r of history) {
    if (!r || !(+r.other > 0.5)) continue;
    const Y = taxYearOfMonth(r.date);
    if (Y == null || planOther(Y) > 0) continue;
    if (!latest || String(r.date) > String(latest.date)) latest = r;
  }
  if (!latest) return null;
  const Y = taxYearOfMonth(latest.date);
  const last = base + Math.max(0, Math.round(+s.duration || 0) - 1);
  let from = null;
  for (let y = Y + 1; y <= last; y++) if (planOther(y) > 0) { from = y; break; }
  return { month: String(latest.date).slice(0, 7), monthly: Math.round(+latest.other), taxYear: Y, from };
}

export function factsOfReview(plan, { now = new Date(), settings = null, locked = false } = {}) {
  const s = isObj(settings) ? settings : (plan && plan.stressTool && plan.stressTool.settings) || {};
  const closed = !!plan && (isClosedPlan(plan) || plan.closedAt != null);
  let notice = null;
  try { notice = closed ? null : recordsAheadOfPlanOf(plan, { now, settings: s }); } catch { notice = null; }
  return {
    canPutRight: !!locked && !closed,
    inPayment: dbInPaymentOf(s) ? { amount: Math.round(+s.dbAmount) } : null,
    notice
  };
}

/** "Your final-salary pension is being paid: £4,080 a year before tax, as entered." */
export const inPaymentWords = (amount) => 'Your final-salary pension is being paid: ' + pounds(amount) + ' a year before tax, as entered.';

/** "Your records count £340 a month of other income, but your plan says none starts until April 2027. If a pension is …" */
export function noticeWords(n) {
  if (!n) return '';
  const plan = n.from != null ? 'your plan says none starts until April ' + n.from : 'your plan counts none';
  return 'Your records count ' + pounds(n.monthly) + ' a month of other income, but ' + plan + '. If a pension is already being paid, you can put that right.';
}
