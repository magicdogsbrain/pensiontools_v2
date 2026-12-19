/**
 * What was held when a plan was locked, and both tests of it: ONE builder of the plan document's `heldAtLock`, and
 * the readers of it. A lock made in the plan's drawing years on a way the test today tests on what is held
 * (src/reading/testToday.js testTodayOf `held`) runs the one test twice (answers/plan/lastsRun.js runForDocument): on what is
 * held — the run every page gives that day — and as the plan holds (the document's own `strategy.r`, whose ladder and months
 * every reader keeps reading). The document records the first here, beside the second, so on the day of the lock it leads
 * with the count the Review, the Stress tester and From here give. A way of drawing is a template; what is held is a fact.
 *
 *   heldAtLockOf({ held, heldRun, planRun, on })   → the block below, or null when the run on what is held gives no answer
 *       held      testTodayOf's `held` (its `held` input, `said`, `ladderShare`, `gilts`, `reading`, `V`)
 *       heldRun   { r, p }: the one test on the day's copy, `held` laid on it (as every page runs it)
 *       planRun   { r, p }: the same copy as the plan holds (the run the document keeps)
 *       on        the lock's day, 'YYYY-MM-DD'
 *   heldAtLockLasts(doc)        the held count as FromHere.fromHereOf gives it (the fields the pages' words read), or null
 *   heldAtLockPlanLasts(doc)    the count if what was held were what the plan holds, the same way, or null
 *   heldAtLockCountOf(doc)      { chance, one, on } for "When the plan was locked" (periodRuns.atLockOf), or null
 *
 *   heldAtLock = {
 *     on: 'YYYY-MM-DD',                         the lock's day
 *     reading: { from, asOf },                  where what was held was read (a record, or what was said, and its date)
 *     byKind: { shares, bonds, cash, other },   the pension as held, pounds, by kind (gilts are among the bonds)
 *     total,                                    their sum
 *     counted: { said, assumes, otherAs, cashYears, outside }   how each kind was counted: the mapping's `said` keys
 *                                               (services/HeldForTest.js), what the run on what is held assumed (its `assumes`),
 *                                               how other holdings were counted, whether the plan's cash years were paid from the
 *                                               money outside the ladder, and that money by kind
 *     ladder: { share, gilts: { held, plan, at, asOf }, toHoldAll }
 *                                               the share of the plan's ladder held (1 when the gilts were counted as the whole
 *                                               ladder, null when counted from rungs typed on Moving), the gilts held and the
 *                                               plan's ladder they were set against (at the day's prices, `at` 'day', or at the
 *                                               plan's yield, 'planYield'; `asOf` the prices' date), and what holding the whole
 *                                               ladder would have taken in pounds more, on that measure (0 when held, null typed)
 *     result:     the run on what is held, as the pages count it: { years, startAge, endAge, futures, full, short, chance,
 *                 coverage, yearsPaid, yearsPaidExact, timing: { ages }, howShort, later? }
 *     planResult: the same if what was held were what the plan holds, run as the Review's row runs it: the plan's copy with nothing
 *                 held said, or (`planAs` 'prescribed') when the plan's ladder cost more than that day's pots, its holdings
 *                 exactly as the plan sets them out (services/AsHeldInput.js prescribedHeldOf); null when it gave no count
 *     planAs:     'plan' | 'prescribed', how `planResult` was run
 *   }
 * A way that holds no ladder (Pots & Valves, Buckets in order) has `ladder: null`.
 * Plain data: no functions, no `samples`, no per-future lists (CLAUDE.md, the plan document). A document without the block (every
 * document before, and every lock not tested on what is held) reads exactly as it did. Pure: nothing is read, run or stored here.
 */
import { fromHereOf } from '../services/FromHere.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const r0 = (v) => Math.round(num(v));
const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));
const KINDS = ['shares', 'bonds', 'cash', 'other'];
/** The `said` keys that count the gilts held as the whole of the plan's ladder. */
const WHOLE = ['giltsAsPlanLadder', 'giltsOverLadder', 'asPlanHolds'];

/** A FromHere reading trimmed to what the document says of it: the count, the years paid, the ages, how short. */
export function countOf(d) {
  if (!d) return null;
  const ages = d.timing && d.timing.ages ? d.timing.ages : null;
  return plain({
    years: d.years, startAge: d.startAge, endAge: d.endAge, futures: d.futures, full: d.full, short: d.short, chance: d.chance,
    coverage: d.coverage, yearsPaid: d.yearsPaid, yearsPaidExact: d.yearsPaidExact,
    timing: { ages: ages ? { earliest: ages.earliest ?? null, middle: ages.middle ?? null } : null },
    howShort: d.howShort || null,
    // where a year's own money ran short and money held for later years paid it (FromHere.laterOf: counts and pounds only)
    ...(d.later ? { later: d.later } : {})
  });
}

/** The share of the plan's ladder held, as the mapping counted it: 1 whole, the share, or null (rungs typed on Moving). */
function shareOf(H) {
  const said = Array.isArray(H.said) ? H.said : [];
  if (said.includes('rungsTyped')) return null;
  if (said.some((k) => WHOLE.includes(k))) return 1;
  return Number.isFinite(+H.ladderShare) ? Math.max(0, Math.min(1, +H.ladderShare)) : null;
}

export function heldAtLockOf({ held: H = null, heldRun = null, planRun = null, planAs = 'plan', on = null } = {}) {
  if (!H || !H.held || !heldRun || !heldRun.r) return null;
  const result = countOf(fromHereOf(heldRun.r, heldRun.p));
  if (!result) return null;
  const amounts = H.V && H.V.held && isObj(H.V.held.amounts) ? H.V.held.amounts : {};
  const byKind = {};
  for (const k of KINDS) byKind[k] = r0(amounts[k]);
  const g = isObj(H.gilts) ? H.gilts : null;
  const gilts = g ? { held: r0(g.held), plan: r0(g.plan), at: g.at === 'day' ? 'day' : 'planYield', asOf: g.asOf || null } : null;
  const share = shareOf(H);
  const hasLadder = !!gilts || !!(heldRun.r.plan && Array.isArray(heldRun.r.plan.years) && heldRun.r.plan.years.length);
  const toHoldAll = share == null || !gilts ? null : share >= 1 ? 0 : Math.max(0, gilts.plan - gilts.held);
  const outside = H.held && isObj(H.held.outside) ? H.held.outside : {};
  const R = heldRun.r || {};
  return plain({
    on: on || null,
    reading: { from: (H.reading && H.reading.from) || null, asOf: (H.reading && H.reading.asOf) || null },
    byKind, total: KINDS.reduce((t, k) => t + byKind[k], 0),
    counted: {
      said: Array.isArray(H.said) ? H.said : [], assumes: Array.isArray(R.assumes) ? R.assumes : [], otherAs: H.otherAs || null,
      cashYears: num(H.cashYears) > 0.5,
      outside: { cash: r0(outside.cash), shares: r0(outside.shares), bonds: r0(outside.bonds), own: Array.isArray(outside.own) ? outside.own.reduce((t, o) => t + num(o && o.amount), 0) : 0 }
    },
    // a way that holds no ladder: nothing here speaks of one
    ladder: hasLadder ? { share, gilts, toHoldAll: toHoldAll == null ? null : r0(toHoldAll) } : null,
    result,
    planResult: planRun && planRun.r ? countOf(fromHereOf(planRun.r, planRun.p)) : null,
    planAs: planAs === 'prescribed' ? 'prescribed' : 'plan'
  });
}

const blockOf = (doc) => (doc && isObj(doc.heldAtLock) && isObj(doc.heldAtLock.result) ? doc.heldAtLock : null);
export const heldAtLockLasts = (doc) => { const B = blockOf(doc); return B ? B.result : null; };
export const heldAtLockPlanLasts = (doc) => { const B = blockOf(doc); return B && isObj(B.planResult) ? B.planResult : null; };

/** The figure a locked plan was locked with, on what was held: { chance, on, one } (periodRuns.atLockOf), null without the block. */
export function heldAtLockCountOf(doc) {
  const d = heldAtLockLasts(doc);
  if (!d || !Number.isFinite(+d.chance)) return null;
  return { chance: +d.chance, on: String(doc.heldAtLock.on || doc.lockedAt || '').slice(0, 10), one: d.futures === 1 };
}
