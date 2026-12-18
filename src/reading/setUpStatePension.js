/**
 * The State Pension the Decision tool counts for a tax year (7.32.0): the one the plan's test counts (src/reading/
 * statePension.js statePensionOf — the plan's settings, a forecast put right under the lock included), never the Decision
 * settings' own copy (`spStartDate`, `spWeeklyAmount`), which a locked plan keeps as it was locked and which "the full amount"
 * never filled in. Read, never written: the Decision settings and their checksum stay as they are.
 *
 *   spSettingsOfPlan(plan, ctx) → { spStartDate: 'YYYY-MM-DD', spWeeklyAmount } | null
 *     the date it starts (the person's own; with none, F1c, the day the plan's count of the person's age reaches its State
 *     Pension age, which the runs count it from: services/StatePensionStart.js; with no age recorded either, 6 April of the
 *     tax year the runs start it in, as they count a whole year from there) and the weekly amount (the yearly figure ÷ 52
 *     when only that is held); null for a plan with none; undefined when the plan cannot be read
 *   planStatePensionInfo(plan, taxYears, key, ctx) → StatePensionUtils.statePensionInfoFor's reading for tax year `key`
 *     ('26/27') on those figures: the year's amount, the monthly payment once it has started and the month it starts;
 *     `fallback` (the Decision settings the caller holds) only for a plan that cannot be read; with no day saved, `ageDay`
 *     { age } (the day is the plan's count of the person's age reaching it: said so, TaxYearSetUp.statePensionLine) — or,
 *     with no age recorded, the start in words (never a made-up 6 April) and `noDate` { Y, age }
 *
 * (7.36.0, one clock) ONE reader of the State Pension in a tax year, in that year's money: the set-up, Monthly Entry's month
 * and its record, the Tax Years page and History all read planStatePensionInfo. The plan's figure is in the plan's own prices
 * (planPrices.planPricesOf), so the year's total and its monthly payment are raised by the rise in prices from there to April
 * of the tax year (planPrices.pricesForTaxYear: the rise entered for each tax year, else the plan's assumption), as the income
 * step around it is. A State Pension put right under the lock (FactChange.js, `factLog`) is the new figure from the tax year
 * of the day it was put right, in that year's money; the years before it keep the figure as it was.
 *   spFactInYear(plan, Y) → { plan, fromYear }  the plan as its State Pension stood in tax year Y (`fromYear` the tax year the
 *                           figure in force was put right in, null for the plan's own)
 *   spPricesInYear(plan, Y, fromYear) → factor | null  the rise from that figure's prices to tax year Y's
 *
 * Pure: the day arrives in ctx.now.
 */
import { statePensionOf } from './statePension.js';
import { pricesForTaxYear } from './planPrices.js';
import { lockFactLogOf, FACT_KINDS } from '../services/FactChange.js';
import { taxKeyYear } from '../utils/DateUtils.js';
import { savedIncome } from '../answers/plan/income.js';
import { dayKeyOf } from './clock.js';
import { statePensionInfoFor } from '../utils/StatePensionUtils.js';

const nowOf = (ctx) => (ctx && ctx.now instanceof Date ? ctx.now : new Date());

/** The plan's State Pension as the runs count it, with whether its start is a saved day; undefined/null as spSettingsOfPlan. */
function spOfPlan(plan, ctx) {
  let sp = null;
  // statePensionOf reads a plan it cannot read as one with none: here that is told apart, so the caller's settings stand
  try { if (!savedIncome(plan, { today: dayKeyOf(nowOf(ctx)) }).sp) return undefined; } catch { return undefined; }
  try { sp = statePensionOf(plan, { now: nowOf(ctx) }); } catch { return undefined; }
  if (!sp || sp.kind === 'none' || !(+sp.year > 0)) return null;
  const week = +sp.week > 0 ? +sp.week : Math.round((+sp.year / 52) * 100) / 100;
  const start = sp.startDate || sp.day || (Number.isFinite(+sp.taxYear) && sp.taxYear != null ? sp.taxYear + '-04-06' : null);
  if (!start || !(week > 0)) return null;
  return { settings: { spStartDate: start, spWeeklyAmount: week }, sp };
}

export function spSettingsOfPlan(plan, ctx = {}) {
  const o = spOfPlan(plan, ctx);
  return o ? o.settings : o;
}

/**
 * (F8) With no day saved for it and no age recorded, the runs count the whole tax year the plan starts it in, from 6 April:
 * that 6 April is not a day anyone gave, so it is never said as one. `noDate` { Y, age } (the tax year and the plan's age for it) and `startDate`
 * as words: "the tax year 2068/69, the year you reach 67". A saved day reads as before.
 */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The tax year a day ('YYYY-MM-DD...') falls in. */
const taxYearOfDay = (at) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(at || '')); return m ? (+m[2] > 4 || (+m[2] === 4 && +m[3] >= 6) ? +m[1] : +m[1] - 1) : null; };

export function spFactInYear(plan, Y) {
  let log = []; try { log = lockFactLogOf(plan).filter((e) => e && e.kind === 'statePension' && taxYearOfDay(e.at) != null); } catch { log = []; }
  if (!log.length || !Number.isFinite(+Y)) return { plan, fromYear: null };
  const inForce = log.filter((e) => taxYearOfDay(e.at) <= +Y).pop();
  if (inForce) return { plan, fromYear: taxYearOfDay(inForce.at) };
  // a year before the first change: the figure as it was
  const was = isObj(log[0].was) ? log[0].was : {};
  const ss = plan && plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  const settings = { ...ss };
  for (const k of FACT_KINDS.statePension) { if (was[k] !== undefined) settings[k] = was[k]; else delete settings[k]; }
  return { plan: { ...plan, stressTool: { ...plan.stressTool, settings } }, fromYear: null };
}

export function spPricesInYear(plan, Y, fromYear = null, now = null) {
  let to = null, from = 1;
  try { to = pricesForTaxYear(plan, +Y, { now }); if (fromYear != null) from = pricesForTaxYear(plan, +fromYear, { now }); } catch { to = null; }
  return to > 0 && from > 0 ? to / from : null;
}

export function planStatePensionInfo(plan, taxYears, key, ctx = {}, fallback = null) {
  // (7.36.0) the year it is for, the State Pension as it stood that year, and the rise in prices to it
  const TY = taxKeyYear(key, nowOf(ctx).getFullYear());
  const F = plan && Number.isFinite(TY) ? spFactInYear(plan, TY) : { plan, fromYear: null };
  const o = plan ? spOfPlan(F.plan, ctx) : undefined;
  const prices = o && Number.isFinite(TY) ? spPricesInYear(plan, TY, F.fromYear, nowOf(ctx)) : null;
  // a plan that cannot be read (undefined): the settings the caller holds, as before
  const info = statePensionInfoFor(o === undefined ? (fallback || {}) : (o ? o.settings : {}), taxYears || {}, key, nowOf(ctx), { prices });
  if (!o || o.sp.startDate) return info;
  // (F1c) no date saved, an age recorded: counted from the day the plan's count of the person's age reaches it (said so)
  // (F1d) the age in words with the law's months where it has them ("66 and 9 months")
  if (o.sp.dayFrom === 'age' && o.sp.day) return { ...info, ageDay: { age: Number.isFinite(+o.sp.startAge) && +o.sp.startAge > 0 ? (o.sp.startMonths > 0 && o.sp.startAgeWords ? o.sp.startAgeWords : Math.round(+o.sp.startAge)) : null } };
  if (!Number.isFinite(+o.sp.taxYear) || o.sp.taxYear == null) return info;
  const Y = +o.sp.taxYear, age = Number.isFinite(+o.sp.startAge) && +o.sp.startAge > 0 ? Math.round(+o.sp.startAge) : null;
  return { ...info, startDate: noDateWords(Y, age), noDate: { Y, age } };
}

/** "the tax year 2068/69, the year you reach 67" (no age: "the tax year 2068/69"). */
export function noDateWords(Y, age) {
  return 'the tax year ' + Y + '/' + String((Y + 1) % 100).padStart(2, '0') + (age != null ? ', the year you reach ' + age : '');
}
