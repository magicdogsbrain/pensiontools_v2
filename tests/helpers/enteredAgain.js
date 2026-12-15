/**
 * A plan unlocked and its pots entered again today (7.26.0): what a test of a draft made from a locked plan meant by "a draft,
 * whose pots are taken as today's" before 7.26.0. Since 7.26.0 a plan that has stopped and is not locked starts from the
 * newest dated figure it has (its months recorded, its saved list); pots typed into it are themselves a dated figure
 * (HeldToday.typedHeldPatch). So the draft here is unlocked a moment before `now` and its saved pots typed at `now`: the
 * plan reads them, from today, exactly as before. For tests whose subject is the timing, not where the pots came from.
 */
import { typedHeldOf } from '../../src/services/HeldToday.js';

export function enteredAgain(plan, now) {
  const p = JSON.parse(JSON.stringify(plan));
  const ds = p.decisionTool && p.decisionTool.settings;
  if (ds && ds.locked) return plan;
  const ss = (p.stressTool && p.stressTool.settings) || {};
  if (ss.retired === false) return plan;
  const at = now instanceof Date ? now : new Date(now);
  p.decisionTool = { ...(p.decisionTool || {}), settings: { ...(ds || {}), unlockedAt: new Date(at.getTime() - 60000).toISOString() } };
  p.heldNow = typedHeldOf(ss, { now: at });
  return p;
}
