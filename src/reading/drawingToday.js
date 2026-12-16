/**
 * (7.29.0) Two pure readings the test today (src/reading/testToday.js) and the simple view's plan page (answers/plan/read.js)
 * share, with no engine behind them: is a plan in its drawing years today, and did its plan document price a whole first
 * tax year though part of it had been drawn when its pots were read. The document's own dates (potsAsOfWords, startedAtLock)
 * moved here from src/ui/components/PlanDocumentView.js, which re-exports them unchanged.
 */
import { planStage } from '../services/PlanReading.js';
import { deriveTiming } from '../services/PlanTiming.js';
import { monthsOf } from '../services/PaidYear.js';

/** The stages of a plan being drawn (services/Review.js phaseOf 'drawing'). */
export const DRAWING_STAGES = Object.freeze(['running', 'draft-retired']);

/** Is the plan in its drawing years today: drawing (not saving, not closed), and its first tax year is not ahead. */
export function drawingToday(plan, ctx, settings) {
  let st = null;
  try { st = planStage(plan, { now: ctx.now }); } catch { st = null; }
  if (!st || !DRAWING_STAGES.includes(st.key)) return false;
  let t = null;
  try { t = deriveTiming(settings || {}, ctx.now); } catch { t = null; }
  if (!t || t.mode === 'future') return false;
  return !(+t.yearsToStart > 0);
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/**
 * A plan locked after its year 0 (6.50.0: `pots.asOfPlanYear`): the plan year its pots belong to, and the month they were
 * entered in ('November 2026'), from the document's own year 0 and `timing.monthsIntoYear`. Null for every other document.
 */
export function potsAsOfWords(doc) {
  const d = doc || {};
  const n = Math.round(+(d.pots && d.pots.asOfPlanYear) || 0);
  const y0 = +(d.timing && d.timing.firstTaxYear) || +(d.assumptions && d.assumptions.firstTaxYear) || 0;
  if (!(n > 0) || !(y0 > 0)) return null;
  const m = Math.max(0, Math.min(11, Math.round(+(d.timing && d.timing.monthsIntoYear) || 0)));
  const idx = 3 + m;   // April is month 0 of a plan year
  return { planYear: n, month: MONTH_NAMES[idx % 12] + ' ' + (y0 + n + Math.floor(idx / 12)), monthsLeft: 12 - m };
}

/**
 * Had the plan's income started on the day it was locked (6.51.0)? A document locked in a later plan year (potsAsOfWords),
 * on its year 0's pots (`pots.asOfPlanYear` 0, written), or on or after 6 April of its year 0. Its header and its
 * assumptions then say "Plan started"; every other document "Plan starts".
 */
export function startedAtLock(doc) {
  const d = doc || {};
  if (potsAsOfWords(d) || (d.pots && d.pots.asOfPlanYear === 0)) return true;
  const y0 = +(d.timing && d.timing.firstTaxYear) || +(d.assumptions && d.assumptions.firstTaxYear) || 0;
  const at = d.lockedAt ? new Date(d.lockedAt) : null;
  return y0 > 0 && !!at && Number.isFinite(at.getTime()) && at.getTime() >= new Date(y0, 3, 6).getTime();
}

/**
 * Did the document price its first tax year whole, though part of it had already been drawn when its pots were read?
 * An older document (locked on or after 6 April of its first tax year, on that year's pots) priced twelve months for it.
 */
export function pricedWholeFirstYear(doc) {
  const d = doc || {};
  const P = d.strategy && d.strategy.p;
  if (!P || potsAsOfWords(d) || !startedAtLock(d)) return false;
  return monthsOf(P, 0) >= 12;
}
