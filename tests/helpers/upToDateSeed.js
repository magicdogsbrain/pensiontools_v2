/**
 * A made-up plan of an older shape, as an account holds it once "Bring your plans up to date" has been pressed (7.25.0,
 * storage/upToDate.js upToDateWhole): the same whole document the press writes, on the day given (default: now, so fake
 * timers are honoured). A test about something else that seeds a signed-in store with an older plan seeds this, as the
 * signed-in journeys do (e2e/signed-in/emulator.js putPlan); a plan already up to date, or one that cannot be brought up to
 * date, is returned as it is.
 */
import { needsUpToDate, upToDateWhole } from '../../src/storage/upToDate.js';

export function upToDateSeed(plan, now = new Date()) {
  if (!needsUpToDate(plan, { now })) return plan;
  const w = upToDateWhole(plan, { now });
  if (!w.ok || w.skip) return plan;
  return plan.id !== undefined ? { id: plan.id, ...w.whole } : w.whole;
}
