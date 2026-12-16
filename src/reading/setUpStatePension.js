/**
 * The State Pension the Decision tool counts for a tax year (7.32.0): the one the plan's test counts (src/reading/
 * statePension.js statePensionOf — the plan's settings, a forecast put right under the lock included), never the Decision
 * settings' own copy (`spStartDate`, `spWeeklyAmount`), which a locked plan keeps as it was locked and which "the full amount"
 * never filled in. Read, never written: the Decision settings and their checksum stay as they are.
 *
 *   spSettingsOfPlan(plan, ctx) → { spStartDate: 'YYYY-MM-DD', spWeeklyAmount } | null
 *     the date it starts (the person's own; with none, 6 April of the tax year the runs start it in, as they count a whole
 *     year from there) and the weekly amount (the yearly figure ÷ 52 when only that is held); null for a plan with none;
 *     undefined when the plan cannot be read
 *   planStatePensionInfo(plan, taxYears, key, ctx) → StatePensionUtils.statePensionInfoFor's reading for tax year `key`
 *     ('26/27') on those figures: the year's amount, the monthly payment once it has started and the month it starts;
 *     `fallback` (the Decision settings the caller holds) only for a plan that cannot be read
 *
 * Pure: the day arrives in ctx.now.
 */
import { statePensionOf } from './statePension.js';
import { savedIncome } from '../answers/plan/income.js';
import { dayKeyOf } from './clock.js';
import { statePensionInfoFor } from '../utils/StatePensionUtils.js';

const nowOf = (ctx) => (ctx && ctx.now instanceof Date ? ctx.now : new Date());

export function spSettingsOfPlan(plan, ctx = {}) {
  let sp = null;
  // statePensionOf reads a plan it cannot read as one with none: here that is told apart, so the caller's settings stand
  try { if (!savedIncome(plan, { today: dayKeyOf(nowOf(ctx)) }).sp) return undefined; } catch { return undefined; }
  try { sp = statePensionOf(plan, { now: nowOf(ctx) }); } catch { return undefined; }
  if (!sp || sp.kind === 'none' || !(+sp.year > 0)) return null;
  const week = +sp.week > 0 ? +sp.week : Math.round((+sp.year / 52) * 100) / 100;
  const start = sp.startDate || (Number.isFinite(+sp.taxYear) && sp.taxYear != null ? sp.taxYear + '-04-06' : null);
  if (!start || !(week > 0)) return null;
  return { spStartDate: start, spWeeklyAmount: week };
}

export function planStatePensionInfo(plan, taxYears, key, ctx = {}, fallback = null) {
  const s = plan ? spSettingsOfPlan(plan, ctx) : undefined;
  // a plan that cannot be read (undefined): the settings the caller holds, as before
  return statePensionInfoFor(s === undefined ? (fallback || {}) : (s || {}), taxYears || {}, key, nowOf(ctx));
}
