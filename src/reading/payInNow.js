/**
 * What goes into the pension each month this year (F2): ONE reader, and its words, for the Review, the Saving tab and the
 * Moving tab, so no page shows a figure the plan's test does not use.
 *
 * The plan's test (services/SavingPath.js savingCoreFrom, the saving lives every test draws) counts what goes in from today:
 * the pay-in the plan holds (SaverFacts.payIn: yours as it lands, with the tax added back, and your employer's), the same in
 * the year you are now in, then raised each year as the plan says (`escalationPct`): the price rise every saving figure
 * assumes (SaverPayIn.PRICE_RISE_PCT) is each future's own prices, so the figure is in today's money; any other rise is that
 * share a year in the pounds of the day; none, the same pounds every year.
 *
 *   payInThisYearOf(plan, settings, { now }) → null | {
 *     monthly, own, employer, takeHome   a month this year, what lands (the same figure the test counts)
 *     from    'entered' (the Saving tab's boxes) | 'checkIn' (the newest check-in recorded it: a check-in writes its pay-in
 *             into the plan, answers/plan/checkIn.js settingsFromCheckIn)
 *     at      the check-in's day 'YYYY-MM-DD' (or month), else null
 *     basis   'today' (rises with prices) | 'pounds' (the pounds of the day)
 *     risePct the plan's rise a year (0: none)
 *   }  — null when nothing goes in, or the plan is not saving
 *   payInFromWords(r)    'as you entered it on the Saving tab' | 'as you recorded it at your check-in on 4 March 2042'
 *   payInBasisWords(r)   'in today’s money, rising with prices each year' | 'in the pounds of the day; your plan raises it by
 *                        3% a year after this year' | 'in the pounds of the day, the same each year'
 *   payInBasisOfSettings(acc) → { basis, risePct } from the saving settings alone (the Saving tab's boxes as typed)
 *
 * Pure: no storage, no clock.
 */
import { saverFacts } from '../services/SaverFacts.js';
import { PRICE_RISE_PCT } from '../services/SaverPayIn.js';
import { dayText, monthText, pctText } from './format.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

/** How the plan's rise reads the figure: today's money when it is the price rise, else the pounds of the day. */
export function payInBasisOfSettings(acc) {
  const esc = num(isObj(acc) ? acc.escalationPct : null) || 0;
  return Math.abs(esc - PRICE_RISE_PCT) < 1e-9 ? { basis: 'today', risePct: esc } : { basis: 'pounds', risePct: Math.max(0, esc) };
}

/** The newest check-in that recorded a pay-in, when it is the pay-in the plan holds (to the pound). */
function checkInOf(plan, total) {
  const list = plan && isObj(plan.accumulationTool) && Array.isArray(plan.accumulationTool.checkIns) ? plan.accumulationTool.checkIns.filter(isObj) : [];
  const last = list.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).pop();
  const t = last && isObj(last.payIn) ? num(last.payIn.total) : null;
  return t != null && Math.abs(t - total) < 1 && typeof last.date === 'string' ? last.date : null;
}

export function payInThisYearOf(plan, settings, { now = new Date() } = {}) {
  let f = null;
  try { f = saverFacts(plan, settings, { now }); } catch { f = null; }
  if (!f || !f.saving || !f.payIn || !(+f.payIn.total > 0)) return null;
  const acc = plan && plan.accumulationTool && isObj(plan.accumulationTool.settings) ? plan.accumulationTool.settings : {};
  const at = checkInOf(plan, +f.payIn.total);
  return {
    monthly: +f.payIn.total, own: +f.payIn.ownLanded || 0, employer: +f.payIn.employer || 0, takeHome: +f.payIn.ownTakeHome || 0,
    from: at ? 'checkIn' : 'entered', at, ...payInBasisOfSettings(acc)
  };
}

export function payInFromWords(r) {
  if (r && r.from === 'checkIn' && r.at) return 'as you recorded it at your check-in on ' + (/^\d{4}-\d{2}-\d{2}/.test(r.at) ? dayText(r.at) : monthText(r.at));
  return 'as you entered it on the Saving tab';
}

export function payInBasisWords(r) {
  if (!r) return '';
  if (r.basis === 'today') return 'in today’s money, rising with prices each year';
  if (r.risePct > 0) return 'in the pounds of the day; your plan raises it by ' + pctText(r.risePct) + ' a year after this year';
  return 'in the pounds of the day, the same each year';
}
