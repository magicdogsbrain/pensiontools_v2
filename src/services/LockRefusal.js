/**
 * A lock refused from the Decision tool (7.32.0): when a month (or its tax-year set-up) asks to lock the plan and the lock is
 * refused, no month can be recorded until the plan is locked. The refusal is kept for that plan during this visit, so the
 * page says so plainly where the month is recorded (src/ui/draftPlanLine.js), not only in a passing message. Kept in memory
 * only: nothing is written, and a lock that goes through puts it away.
 *
 *   noteLockRefused(planId, reason)   the refusal's own words (the lock's, PlanCommit.lockFitOf in words)
 *   lockRefusalOf(planId)             { reason, at } or null
 *   clearLockRefusal(planId)          a lock that went through
 */
const refused = new Map();

export function noteLockRefused(planId, reason) {
  if (planId == null) return;
  refused.set(String(planId), { reason: String(reason || '').trim(), at: new Date().toISOString() });
}
export function lockRefusalOf(planId) { return planId == null ? null : refused.get(String(planId)) || null; }
export function clearLockRefusal(planId) { if (planId != null) refused.delete(String(planId)); }
