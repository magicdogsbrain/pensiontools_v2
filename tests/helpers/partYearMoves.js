/**
 * The plans the older "reads as before" checks name as moving with the pot at the stop counted to the month
 * (tests/savingAndMovingTrue.test.js, item 3): a plan still saving whose months to the stop are not the whole years its ages
 * give. Its pot at the stop now counts those months, not a whole year, and so does every test joined to it; the readings
 * built on that pot move with it. Every other plan, a plan a whole number of years from the stop and every plan already
 * drawing included, reads exactly as before. Every plan is made up.
 *
 *   partYearOf(plan, now)      → true for such a plan, read on `now` (the same timing the saving path reads)
 *   PART_YEAR                  why it moves, in words
 */
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { deriveTiming } from '../../src/services/PlanTiming.js';

export const PART_YEAR = 'its months to the stop are not whole years: the pot at the stop, and every test joined to it, counts those months, not a whole year';

export function partYearOf(plan, now) {
  try {
    const t = deriveTiming(effectiveStressSettings(plan, { now }), now);
    if (!t || t.mode !== 'future' || !Number.isInteger(t.monthsToStop) || t.monthsToStop < 0) return false;
    return t.monthsToStop !== 12 * Math.max(0, Math.round(t.shapeAgeNow - t.currentAge));
  } catch { return false; }
}

/**
 * On a plan partYearOf names: only the readings in `allowed` may move (each built on the pot at the stop); every other reading
 * reads as before. `now` and `was` are the check's own digests, by reading.
 */
export function onlyStopPotMoves(expect, now, was, allowed) {
  for (const k of Object.keys({ ...was, ...now })) {
    if (now[k] === was[k] || allowed.includes(k)) continue;
    expect(now[k], k + ' moved, and it is not built on the pot at the stop').toBe(was[k]);
  }
}
