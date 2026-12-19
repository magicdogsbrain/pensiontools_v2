/**
 * The money held for later years on the made-up held plans (Kim, Pat with and without the list, Jo on the rotation, Lee, Jo with
 * what she takes kept): over their futures, what the rule must keep true. Each plan's run as held is built as the one test builds
 * it (strategies/stressTest.js heldLadderTest: the way's ladder, heldLadderCtx, the one walker), and walked with the rule and,
 * beside it, without it (the walk as it was before the rule: the same context with no money held for later years).
 *   1. no year is left unpaid while the later years held, or the sleeve, still hold more than £1 untaken;
 *   2. a future paid in full without the rule is the same walk with it, to the penny, in every array;
 *   4. a future short without the rule is never short earlier with it;
 *   5. more money outside the ladder never makes a future worse (its first short year never earlier, its total unpaid never more).
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { contextFor } from '../../src/reading/context.js';
import { enginePlanOf } from '../../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../../src/reading/testToday.js';
import { stressTestStrategy, rotationCutAgeOf } from '../../src/strategies/stressTest.js';
import { heldLadderCtx, normaliseHeld, normalisePensionDraw } from '../../src/strategies/AsHeld.js';
import { runRotationPath, heldOwnPaths } from '../../src/strategies/GiltRotation.js';
import { bootstrapPaths, shockRtr } from '../../src/strategies/ladderEngine.js';
import { kimPlan, KIM_OPEN } from '../helpers/kimHeld.js';
import { patPlan, patWithoutList, PAT_OPEN } from '../helpers/patHeld.js';
import { joPlan, JO_OPEN } from '../helpers/joOneAnswer.js';
import { leePlan } from '../helpers/leeHeld.js';
import { joTakePlan, JO_TAKE_NOW } from '../helpers/joTake.js';

const FUTURES = 120;
const LADDER = ['full-il-gilt', 'gilt-rotation'];

/** The plan's run as held, as heldLadderTest builds it: { ctx, p, H, sid } (null when the test today is not a ladder way as held). */
function heldCtxOf(plan, now, more = 0) {
  const build = (s) => enginePlanOf({ settings: s, now: now.toISOString() });
  const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: build });
  const sid = T && T.settings && T.settings.strategyId;
  const held = T && T.drawing ? runWithHeld(T).held : null;
  if (!held || !LADDER.includes(sid)) return null;
  const p = build(T.settings);
  const base = stressTestStrategy('full-il-gilt', p);
  if (!base.plan) return null;
  const raw = more ? { ...held, outside: { ...(held.outside || {}), cash: (+(held.outside && held.outside.cash) || 0) + more } } : held;
  const H = normaliseHeld(raw);
  const rotate = sid === 'gilt-rotation' || !!H.sale;
  const pd = normalisePensionDraw(p.pensionDraw || held.pensionDraw || null);
  const { ctx } = heldLadderCtx(base.plan, p, H, { rotate, cutAge: rotationCutAgeOf(p), trigger: (p.params?.rotateTrigger > 0 ? p.params.rotateTrigger : 30) / 100, pensionDraw: pd });
  return { ctx, p, sid };
}
const without = (ctx) => ({ ...ctx, held: { ...ctx.held, later: undefined } });
/** Every future's walk (the one test's futures: seed i × 7919 + 3), with its year-by-year trace. */
function walks(ctx) {
  const months = (ctx.N + 1) * 12;
  return Array.from({ length: FUTURES }, (_, i) => {
    const rtr = shockRtr(bootstrapPaths(i * 7919 + 3, months + 1, 60).rtr, ctx.shock);
    const trace = [];
    const w = runRotationPath(rtr, 0, ctx, heldOwnPaths(ctx, rtr, 0, i), trace);
    return { w, trace };
  });
}
const firstShort = (w) => { const y = w.short.findIndex((v) => v > 1); return y < 0 ? Infinity : y; };
const unpaid = (w) => w.short.reduce((t, v) => t + (v > 1 ? v : 0), 0);

const PLANS = [
  ['Kim', () => kimPlan(), KIM_OPEN],
  ['Pat with the list', () => patPlan(), PAT_OPEN],
  ['Pat without the list', () => patWithoutList(), PAT_OPEN],
  ['Jo on the rotation', () => joPlan(), JO_OPEN],
  ['Lee', () => leePlan(), JO_OPEN],
  ['Jo, what she takes kept', () => joTakePlan(), JO_TAKE_NOW]
];

describe('the money held for later years, on the made-up held plans', () => {
  let anyTook = false;
  for (const [name, planOf, now] of PLANS) {
    describe(name, () => {
      const X = heldCtxOf(planOf(), now);
      it('runs as held on a ladder way', () => { expect(X).not.toBe(null); });
      if (!X) return;
      const withRule = walks(X.ctx), before = walks(without(X.ctx));
      if (withRule.some((x) => x.w.laterFirst != null)) anyTook = true;
      it('1. no year is left unpaid while the later years or the sleeve still hold more than £1', () => {
        for (const { trace } of withRule) for (const t of trace) if (t.short > 1) { expect(t.laterLeft).toBeLessThanOrEqual(1); expect(t.sleeveLeft || 0).toBeLessThanOrEqual(1); }
      });
      it('2. a future paid in full without the rule is the same walk with it, to the penny', () => {
        withRule.forEach(({ w }, i) => {
          const b = before[i].w;
          if (b.failAge != null) return;
          expect(w.laterFirst).toBe(null);
          for (const k of ['wealth', 'income', 'short', 'outside', 'failAge', 'paidShort', 'owed', 'triggeredYear']) expect(w[k]).toEqual(b[k]);
        });
      });
      it('4. a future short without the rule is never short earlier with it', () => {
        withRule.forEach(({ w }, i) => { const b = before[i].w; if (b.failAge != null && w.failAge != null) expect(w.failAge).toBeGreaterThanOrEqual(b.failAge); });
      });
      it('5. £20,000 more in cash outside the ladder never makes a future worse', () => {
        const Y = heldCtxOf(planOf(), now, 20000);
        const more = walks(Y.ctx);
        more.forEach(({ w }, i) => {
          const a = withRule[i].w;
          expect(firstShort(w)).toBeGreaterThanOrEqual(firstShort(a));
          expect(unpaid(w)).toBeLessThanOrEqual(unpaid(a) + 1e-6);
        });
      });
    });
  }
  it('at least one of the plans has a future that uses money held for later years (so the checks above bite)', () => { expect(anyTook).toBe(true); });
});
