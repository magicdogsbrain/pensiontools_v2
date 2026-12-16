/**
 * What is held against what the plan holds (7.27.0), on a way that pays by contract: the full ladder, the ladder with rotation,
 * the whole schedule bought up front. A way of drawing is a template; what a person holds is a fact. When a record or a
 * statement says the pension holds something other than the plan's gilts and cash (shares, gold, and the like), the Review
 * and Moving say so, beside what the plan holds today.
 *
 *   heldAgainstPlanOf({ held, strategyId, ladder, lp, y, todayIso, spareInvested })
 *       → null (not a contract way, nothing dated by class held, or no ladder to read) | {
 *     plan     what the plan holds today by class (MovingByClass.planHoldsTodayOf: its gilts at the plan's yield, the cash for its
 *              cash years, the money left over and whether it is kept in shares or cash), with its parts
 *     held     what is held by class (HeldToday.heldTodayOf's pension: the newest of a record and a statement), its total, from
 *              and asOf
 *     gap      the largest difference in any one class, in pounds
 *     margin   HELD_MARGIN of the pension held, in pounds
 *     beyond   true when what is held has shares or other holdings: a record or statement says something other than the
 *              plan's gilts and cash (a record with those boxes left empty never does, so it reads as it did before 7.27.0)
 *     differs  true when `beyond` and `gap` is more than `margin`
 *   }
 *
 * One sum for the plan's side: the one Moving's ladder reading uses. Pure: no storage, no clock.
 */
import { CONTRACT_IDS } from './ContractWays.js';
import { CLASSES, planHoldsTodayOf } from './MovingByClass.js';

/** The small margin (7.27.0): what is held differs from what the plan holds when any one class is apart by more than a twentieth of the pension. */
export const HELD_MARGIN = 0.05;

const num = (v) => (Number.isFinite(+v) ? +v : 0);

export function heldAgainstPlanOf({ held = null, strategyId = null, ladder = null, lp = null, y = null, todayIso = null, spareInvested = false } = {}) {
  if (!CONTRACT_IDS.includes(strategyId)) return null;
  const pen = held && held.dated && held.pension ? held.pension : null;
  const c = pen && pen.byClass && typeof pen.byClass === 'object' ? pen.byClass : null;
  if (!c) return null;
  const amounts = {};
  for (const k of CLASSES) amounts[k] = Math.max(0, num(c[k]));
  const total = CLASSES.reduce((t, k) => t + amounts[k], 0);
  if (!(total > 0)) return null;
  const plan = planHoldsTodayOf({ strategyId, ladder, lp, y, total, todayIso, spareInvested });
  if (!plan) return null;
  const gap = Math.max(...CLASSES.map((k) => Math.abs(amounts[k] - plan.amounts[k])));
  const margin = HELD_MARGIN * total;
  const beyond = amounts.shares >= 0.5 || amounts.other >= 0.5;
  return { plan, held: { amounts, total, from: pen.from, asOf: pen.asOf }, gap, margin, beyond, differs: beyond && gap > margin };
}

/**
 * (7.32.0) The plan's side with its ladder at the day's gilt prices: the same make-up as planHoldsTodayOf (the ladder as bonds,
 * the cash its cash years need, what is left of the pension held as shares when the way invests it, else as cash), with what
 * the ladder is worth at the day's prices (services/LadderAtDayPrices.js: `{ value, asOf }`) in the place of its cost at the
 * plan's yield. So gilts held, which a platform shows at the day's price, are set beside the plan's like for like: a move in
 * gilt prices alone is no difference. Null when the ladder cannot be valued there.
 * @returns {{ amounts, total, gilts, cash, left, invested, at: 'day', asOf: string|null }|null}
 */
export function planAtDayOf(V, atDay) {
  const v = atDay && Number.isFinite(+atDay.value) && +atDay.value > 0 ? +atDay.value : null;
  if (!V || !V.plan || !V.held || v == null) return null;
  const cash = Math.max(0, num(V.plan.cash));
  const left = Math.max(0, num(V.held.total) - v - cash);
  const invested = !!V.plan.invested;
  const amounts = { shares: invested ? left : 0, bonds: v, cash: cash + (invested ? 0 : left), other: 0 };
  return { amounts, total: CLASSES.reduce((t, k) => t + amounts[k], 0), gilts: v, cash, left, invested, at: 'day', asOf: atDay.asOf || null };
}

/** The widest gap in any one class between what is held and a plan's side (planHoldsTodayOf's, or planAtDayOf's). */
export const gapOf = (held, plan) => Math.max(...CLASSES.map((k) => Math.abs(num(held && held.amounts && held.amounts[k]) - num(plan && plan.amounts && plan.amounts[k]))));
