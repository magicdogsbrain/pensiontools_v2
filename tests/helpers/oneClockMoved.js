/**
 * (7.36.0, one clock) Why a made-up plan's readings may move with the one State Pension clock: the facts tests/oneClock.identity
 * .test.js holds every plan to, read here once so the identity tests written for earlier releases name the same plans.
 *
 *   spInPlan  a State Pension whose day falls in or after the plan's first tax year: its first year's share is its weeks to
 *             5 April (it was its whole months), and every page that read it whole, or a year late, reads it with that share
 *   spNoDate  a State Pension with no date saved: the Decision tool's year table counts it from the day the law (or the age
 *             typed) gives, where it counted the planner's old default plan year
 *   spBefore  a State Pension begun before the plan's first tax year: the Decision tool's year table pays its year 0 whole, as
 *             the plan's test does, where it paid only the share of the tax year it began in
 *   saving    a plan still saving: "When could I retire?" runs on the plan itself, with its own State Pension age
 *
 * oneClockWhy(plan, now) → the reason a plan's readings may move ('' when none), for an identity test's MOVES; the readings
 * themselves are held to tests/oneClock.identity.test.js, which proves nothing else moves.
 */
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { deriveTiming } from '../../src/services/PlanTiming.js';
import { spStartOf } from '../../src/services/StatePensionStart.js';
import { whenStopOf } from '../../src/reading/whenStop.js';

const safe = (fn) => { try { return fn(); } catch { return null; } };
const isoDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

export function oneClockFactsOf(plan, now) {
  const s = safe(() => effectiveStressSettings(plan, { now })) || {};
  const t = safe(() => deriveTiming(s, now));
  const st = safe(() => spStartOf(s, now));
  const yearly = +s.spWeeklyAmount > 0 || +s.statePension > 0;
  const day = st && st.day;
  const fty = t && +t.firstTaxYear;
  return {
    spInPlan: yearly && !!day && fty > 0 && day >= fty + '-04-06',
    spNoDate: yearly && !(s.spStartDate && +s.spWeeklyAmount > 0),
    spBefore: yearly && !!day && fty > 0 && day < fty + '-04-06',
    saving: !!safe(() => whenStopOf(plan, { today: isoDay(now), plans: [{ plan }] }).ok)
  };
}

export const ONE_CLOCK_WHY = 'one clock for the State Pension (7.36.0): its first tax year paid by its weeks to 5 April, on every page and run alike (held to tests/oneClock.identity.test.js)';

/**
 * The reason a plan's readings may move with the one clock, '' when none: a plan with a State Pension (still to come, begun
 * before its first tax year, or with no date saved), or still saving. A plan with none of these is held byte for byte.
 */
export function oneClockWhy(plan, now) {
  const f = oneClockFactsOf(plan, now);
  return f.spInPlan || f.spNoDate || f.spBefore || f.saving ? ONE_CLOCK_WHY : '';
}
