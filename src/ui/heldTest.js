/**
 * The Review's test on what is held (7.28.0), on a gilt ladder plan whose record or statement says the pension holds something
 * other than the plan's gilts and cash (7.27.0's block: heldVsPlan.differs). The plan's side is the page's own run from today's
 * figures ("From today's figures" under "Will it last?"); the held side is that same run, on the same settings, day and
 * futures, with `held` added (services/HeldForTest.js maps what is held into it). Both are read by FromHere.fromHereOf. The
 * held run goes to the engine worker only: if the worker cannot run it, the page says nothing new (the main thread runs no test).
 * Nothing is saved: the choice of how other holdings are counted is a try, in memory.
 *
 *   heldTestInputOf(plan, { heldVsPlan, settings, phase, otherAs, runPlan })
 *       → null (7.27.0's block does not show) | HeldForTest.heldForTestOf's answer ({ held, said, ladderShare } | { no });
 *         `runPlan` is the engine's plan of the page's own run (the ISA it spends with the pension is read off it)
 *   heldSideOf(lasts)        a FromHere reading as one row of the comparison: { futures, full, short, chance, one, left, failYears }
 *   heldTestOf(plan, lasts, heldLasts, input, otherAs, assumes)   the comparison the page draws (src/ui/reviewView.js heldTestHtml)
 *   runHeldTest(runInWorker, c, input)   the held side's run: the worker's 'strategy' job on the page's own copy `c`, `held` added
 */
import { heldForTestOf, OTHER_AS_DEFAULT } from '../services/HeldForTest.js';
import { fromHereOf } from '../services/FromHere.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function heldTestInputOf(plan, { heldVsPlan = null, settings = null, phase = null, otherAs = OTHER_AS_DEFAULT, runPlan = null } = {}) {
  const V = heldVsPlan;
  if (!V || !V.differs) return null;
  const B = V.basis || {};
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  const funded = plan && isObj(plan.transition) && isObj(plan.transition.funded) ? plan.transition.funded : null;
  const isa = runPlan && !runPlan.isaHold ? Math.max(0, +runPlan.isa || 0) : 0;   // as the run spends it (stressTest.js availablePot)
  return heldForTestOf({ strategyId: s.strategyId, held: B.reading, planHolds: V.plan, ladder: B.ladder, lp: B.lp, funded, otherAs, phase, isa });
}

/** The tax year each future that falls short first does so in: [{ taxYear, n }], earliest first (FromHere's year-by-year count). */
function failYearsOf(d, firstTaxYear) {
  const by = d && d.timing && Array.isArray(d.timing.byYear) ? d.timing.byYear : [];
  return by.map((n, y) => ({ taxYear: firstTaxYear + y, n: Math.round(+n || 0) })).filter((x) => x.n > 0);
}

/** One row of the comparison from a FromHere reading (null without one). */
export function heldSideOf(d, firstTaxYear) {
  if (!d) return null;
  return { futures: d.futures, full: d.full, short: d.short, chance: d.chance, one: d.futures === 1, left: d.left, endAge: d.endAge, failYears: failYearsOf(d, firstTaxYear) };
}

/** The comparison the page draws: both rows, what was assumed, how other holdings are counted. */
export function heldTestOf({ lasts, heldLasts, input, otherAs = OTHER_AS_DEFAULT, assumes = [], firstTaxYear, hasOther = false }) {
  return {
    state: 'done', otherAs, hasOther,
    plan: heldSideOf(lasts, firstTaxYear), held: heldSideOf(heldLasts, firstTaxYear),
    said: (input && input.said) || [], assumes: Array.isArray(assumes) ? assumes : [], ladderShare: input ? input.ladderShare : null,
    cashYears: !!(input && input.cashYears > 0.5), outside: input && input.held ? input.held.outside : null
  };
}

/** The held side's run, in the engine worker only: the page's own copy `c`, `held` added. { r, p } or throws. */
export async function runHeldTest(runInWorker, c, input) {
  const res = await runInWorker('strategy', { settings: c, strategyId: c.strategyId, essentialsAnnual: undefined, held: input.held });
  if (!res || !res.r) throw new Error('the test on what you hold did not run');
  return res;
}

/** The held side read as the page reads its own run. */
export const heldLastsOf = (res) => (res && res.r ? fromHereOf(res.r, res.p) : null);
