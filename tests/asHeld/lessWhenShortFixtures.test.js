/**
 * The try "take up to X% less in a year whose own money runs short" (held.lessWhenShort; GiltRotation.js runRotationPath) on the
 * made-up held plans (Kim, Pat with and without the list, Jo on the rotation, Lee, Jo with what she takes kept): over their futures,
 * what the try must keep true. Each plan's run as held is built as the one test builds it (as tests/asHeld/laterYearsFixtures.test.js
 * builds it), and walked with X = 0, 5%, 10% and 15%.
 *   1. X = 0: every figure of every future is the walk without the try, to the penny;
 *   2. a larger X never gives fewer futures that pay every year, and never an earlier first short year in any future;
 *   3. no year is paid less than need × (1 − X) while the later years or the sleeve still hold more than £1 untaken;
 *   4. a year whose own money pays its need takes the need: only years short on their own money are paid at a lower amount;
 *   6. lessTotal is the sum of (need − paid) over the years paid at a lower amount, to the pound.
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
const XS = [0.05, 0.1, 0.15];

function heldCtxOf(plan, now) {
  const build = (s) => enginePlanOf({ settings: s, now: now.toISOString() });
  const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: build });
  const sid = T && T.settings && T.settings.strategyId;
  const held = T && T.drawing ? runWithHeld(T).held : null;
  if (!held || !LADDER.includes(sid)) return null;
  const p = build(T.settings);
  const base = stressTestStrategy('full-il-gilt', p);
  if (!base.plan) return null;
  const H = normaliseHeld(held);
  const rotate = sid === 'gilt-rotation' || !!H.sale;
  const pd = normalisePensionDraw(p.pensionDraw || held.pensionDraw || null);
  const { ctx } = heldLadderCtx(base.plan, p, H, { rotate, cutAge: rotationCutAgeOf(p), trigger: (p.params?.rotateTrigger > 0 ? p.params.rotateTrigger : 30) / 100, pensionDraw: pd });
  return { ctx, p, sid };
}
const withX = (ctx, X) => ({ ...ctx, held: { ...ctx.held, lessWhenShort: X } });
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
const KEYS = ['wealth', 'income', 'short', 'outside', 'failAge', 'paidShort', 'owed', 'triggeredYear', 'fromLater', 'laterFirst', 'laterPeak', 'advAt', 'laterCost'];

const PLANS = [
  ['Kim', () => kimPlan(), KIM_OPEN],
  ['Pat with the list', () => patPlan(), PAT_OPEN],
  ['Pat without the list', () => patWithoutList(), PAT_OPEN],
  ['Jo on the rotation', () => joPlan(), JO_OPEN],
  ['Lee', () => leePlan(), JO_OPEN],
  ['Jo, what she takes kept', () => joTakePlan(), JO_TAKE_NOW]
];

describe('taking less in a short year, on the made-up held plans', () => {
  let anyUsed = false;
  for (const [name, planOf, now] of PLANS) {
    describe(name, () => {
      const X0 = heldCtxOf(planOf(), now);
      it('runs as held on a ladder way', () => { expect(X0).not.toBe(null); });
      if (!X0) return;
      const base = walks(X0.ctx);
      const byX = new Map(XS.map((X) => [X, walks(withX(X0.ctx, X))]));
      if ([...byX.values()].some((ws) => ws.some(({ w }) => w.lessYears > 0))) anyUsed = true;
      it('1. X = 0: every figure of every future is the walk without the try, to the penny', () => {
        const zero = walks(withX(X0.ctx, 0));
        zero.forEach(({ w }, i) => { expect(w.lowered).toBe(undefined); for (const k of KEYS) expect(w[k]).toEqual(base[i].w[k]); });
      });
      it('2. a larger X never pays every year in fewer futures, and never brings a first short year earlier', () => {
        const ladder = [base, ...XS.map((X) => byX.get(X))];
        for (let k = 1; k < ladder.length; k++) {
          const a = ladder[k - 1], b = ladder[k];
          expect(b.filter(({ w }) => w.failAge == null).length).toBeGreaterThanOrEqual(a.filter(({ w }) => w.failAge == null).length);
          b.forEach(({ w }, i) => expect(firstShort(w)).toBeGreaterThanOrEqual(firstShort(a[i].w)));
        }
      });
      for (const X of XS) {
        it('3, 4, 6 at X = ' + X * 100 + '%', () => {
          for (const { w, trace } of byX.get(X)) {
            let total = 0, years = 0;
            for (const t of trace) {
              // 3. paid under the lower aim only when nothing held for later, nor the sleeve, can pay more
              if (t.paid < t.need * (1 - X) - 1) { expect(t.laterLeft).toBeLessThanOrEqual(1); expect(t.sleeveLeft || 0).toBeLessThanOrEqual(1); }
              // 4. a year paid at the lower amount was short on its own money; a year its own money pays takes the need
              const own = t.paid - (t.fromLater || 0);
              if (t.less) { expect(own).toBeLessThan(t.need - 1); years += 1; total += t.need - t.paid; expect(t.less).toBeCloseTo(t.need - t.paid, 6); }
              if (own >= t.need - 1) { expect(t.less).toBe(undefined); expect(t.paid).toBe(own); }
            }
            // 6. the report is the sum over its years, to the pound
            expect(w.lessYears).toBe(years);
            expect(Math.abs(w.lessTotal - total)).toBeLessThan(1);
          }
        });
      }
    });
  }
  it('at least one of the plans has a future that takes less in a short year (so the checks above bite)', () => { expect(anyUsed).toBe(true); });
});
