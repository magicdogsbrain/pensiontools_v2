/**
 * What you take from your pension (7.30.0): a stated fact, kept beside the plan and never in its settings. A way of drawing
 * is a plan; what a person takes is a fact, and it can differ from what the plan sets out. The Review tests it as more rows
 * of the test on what is held (src/ui/heldTest.js), through the engine's `pensionDraw` (services/AsHeldInput.js).
 *
 *   takingNow = { monthly, rises: 'prices' | 'none', untilTaxYear, saidOn: 'YYYY-MM-DD', writtenAt }
 *     monthly       pounds a month before tax from the pension, in today's money
 *     rises         'prices': it rises with prices; 'none': the same in pounds every year
 *     untilTaxYear  the last tax year it is taken in (2029 = 2029/30); after it, the plan's own amounts
 *     saidOn        the day it was kept (the planner's clock); writtenAt the moment it was written
 *
 *   takingShapeOf(raw)                     the statement made whole, or null when it is absent or malformed (never repaired)
 *   takingNowOf(plan, { today })           the statement in force: null when absent, malformed, or its last tax year is over
 *   takingCheckOf(typed, { thisTaxYear, lastTaxYear })   what was typed, checked: { ok, said } | { ok: false, problems }
 *   takingPatchOf(typed, { today, now, thisTaxYear, lastTaxYear })   the patch that keeps it: { ok, patch } | { ok: false, problems }
 *   takingRemovePatch()                    the patch that removes it ({ takingNow: null }: null reads as nothing said)
 *   pensionDrawOf(st)                      the engine's input for it ({ monthly, rises, untilTaxYear })
 *   takingCarriedOf(st, firstTaxYear)      on close-and-carry-on: carried when its last tax year is not before the new plan's
 *                                          first, else null (dropped)
 *   levelBuysOf(monthly, years)            what a sum kept the same in pounds buys after `years`, in today's money, at the
 *                                          ladder engines' fixed 2.5% (AsHeldInput.LADDER_LEVEL_CPI)
 *
 * Writable on a locked plan through one named path (services/LockedPlanGuard.js takingWriteRefusal: this key and nothing
 * with it); frozen once the plan is closed (services/PlanClosed.js FROZEN_WHEN_CLOSED). A copy, a download, an opened file
 * and the upgrade carry it as any other root. Pure: no storage, no DOM, no clock of its own.
 */
import { LADDER_LEVEL_CPI } from './AsHeldInput.js';

export const TAKING_ROOT = 'takingNow';
export const TAKING_RISES = Object.freeze(['prices', 'none']);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isYear = (v) => Number.isInteger(v) && v >= 1900 && v <= 2200;

/** The statement made whole, or null (absent, or any field not as the shape says: malformed is read as nothing said). */
export function takingShapeOf(raw) {
  if (!isObj(raw)) return null;
  const { monthly, rises, untilTaxYear, saidOn, writtenAt } = raw;
  if (typeof monthly !== 'number' || !Number.isFinite(monthly) || !(monthly > 0)) return null;
  if (!TAKING_RISES.includes(rises)) return null;
  if (!isYear(untilTaxYear)) return null;
  if (typeof saidOn !== 'string' || !DAY.test(saidOn)) return null;
  return { monthly, rises, untilTaxYear, saidOn, writtenAt: typeof writtenAt === 'string' ? writtenAt : null };
}

/** 'YYYY-MM-DD' → the tax year it falls in (6 April Y to 5 April Y+1 is Y), or null. */
export function taxYearOfDay(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  return mo > 4 || (mo === 4 && d >= 6) ? y : y - 1;
}

/** The statement in force on `today` ('YYYY-MM-DD'), or null. */
export function takingNowOf(plan, { today } = {}) {
  const st = takingShapeOf(plan && isObj(plan) ? plan[TAKING_ROOT] : null);
  if (!st) return null;
  const ty = taxYearOfDay(today);
  if (ty == null || st.untilTaxYear < ty) return null;
  return st;
}

/** The tax years a statement may name, this one to the plan's last, in order. */
export function takingYearsOf({ thisTaxYear, lastTaxYear } = {}) {
  if (!isYear(thisTaxYear) || !isYear(lastTaxYear) || lastTaxYear < thisTaxYear) return [];
  return Array.from({ length: lastTaxYear - thisTaxYear + 1 }, (_, i) => thisTaxYear + i);
}

/**
 * What was typed ({ monthly, rises, untilTaxYear }, strings or numbers), checked. Problems by box:
 *   monthly  'empty' (nothing, or not a number) | 'zero' (zero or less)
 *   until    'outside' (not a tax year from this one to the plan's last)
 */
export function takingCheckOf(typed, { thisTaxYear, lastTaxYear } = {}) {
  const t = isObj(typed) ? typed : {};
  const problems = {};
  const raw = typeof t.monthly === 'string' ? t.monthly.replace(/[£,\s]/g, '') : t.monthly;
  const m = raw === '' || raw == null ? NaN : Number(raw);
  if (!Number.isFinite(m)) problems.monthly = 'empty';
  else if (!(m > 0)) problems.monthly = 'zero';
  const u = Number(t.untilTaxYear);
  if (!takingYearsOf({ thisTaxYear, lastTaxYear }).includes(u)) problems.until = 'outside';
  if (Object.keys(problems).length) return { ok: false, problems };
  return { ok: true, said: { monthly: Math.round(m * 100) / 100, rises: t.rises === 'none' ? 'none' : 'prices', untilTaxYear: u } };
}

/** The patch that keeps what was typed (only on the press of the button that keeps it). */
export function takingPatchOf(typed, { today, now, thisTaxYear, lastTaxYear } = {}) {
  if (typeof today !== 'string' || !DAY.test(today)) throw new Error('takingPatchOf: the day comes in as `today`');
  if (!(now instanceof Date)) throw new Error('takingPatchOf: the moment comes in as `now`');
  const c = takingCheckOf(typed, { thisTaxYear, lastTaxYear });
  if (!c.ok) return c;
  return { ok: true, patch: { [TAKING_ROOT]: { ...c.said, saidOn: today, writtenAt: now.toISOString() } } };
}

/** The patch that removes it: null, which reads as nothing said (as `heldNow` is cleared). */
export const takingRemovePatch = () => ({ [TAKING_ROOT]: null });

/** The engine's input (services/AsHeldInput.js `pensionDraw`). */
export const pensionDrawOf = (st) => (st ? { monthly: st.monthly, rises: st.rises, untilTaxYear: st.untilTaxYear } : null);

/** On close-and-carry-on: the statement carried when its last tax year is not before the new plan's first, else null. */
export function takingCarriedOf(raw, firstTaxYear) {
  const st = takingShapeOf(raw);
  if (!st || !isYear(firstTaxYear) || st.untilTaxYear < firstTaxYear) return null;
  return { ...raw };
}

/** What `monthly` kept the same in pounds buys after `years` years, in today's money (2.5% a year, the ladder engines'). */
export const levelBuysOf = (monthly, years) => (+monthly || 0) * Math.pow(1 + LADDER_LEVEL_CPI, -Math.max(0, +years || 0));
