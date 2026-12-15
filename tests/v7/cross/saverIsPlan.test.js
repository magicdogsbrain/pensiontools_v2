/**
 * THE SAVER'S VERDICT ON A KEPT PLAN IS THE PLAN (lead4-engine.md P, ruling 10; lead4.md D12): "Are you paying in enough?"
 * on a saved plan still saving reads the plan through the one adapter, so the plan's own test ("Does it last?",
 * answers/plan/lastsRun.js lastsOf) and the plan's saver verdict (answers/plan/saving.js saverVerdictOf, run as the app
 * runs it: the worker's 'saver' lane, answers/index.js answerFor) give the same count of futures that last, the same
 * weighted chance and the same verdict, at the same number of futures. Every figure of the plan the drawing years read is
 * the plan's own: the State Pension's start date, the access method (a quarter tax-free or all taxed), the final-salary
 * rule, the plan-to age, the charge to the hundredth, a lump sum, a taxable account. The kept answer's own figures are
 * never put in the plan's place, and a plan kept from A, B or C (the same plan apart from the record of the question)
 * gets one verdict.
 *
 * Measured before (100 futures, 30 September 2026; the plan's test, then the saver verdict as the app ran it, off the
 * plan path): Pat B at £2,300 kept, 53 vs 64 of 100 (0.6959 vs 0.7882), enough £2,560 vs £1,660 a month; State Pension
 * two years later 45 vs 64; all taxed 46 vs 64; a level final-salary pension 44 vs 64; a £60,000 lump sum 83 vs 64; a
 * £40,000 taxable account 67 vs 64; charges 0.73 read as 0.75. Pat kept from A at 63: 97 vs 100.
 *
 * Fictional people (Pat, Jo), round figures.
 */
import { describe, it, expect } from 'vitest';
import { answerB } from '../b/_b.js';
import { answerA } from '../a/_a.js';
import { keptPlansOf } from '../../../src/answers/keep/keptPlan.js';
import { lastsOf } from '../../../src/answers/plan/lastsRun.js';
import { saverVerdictOf } from '../../../src/answers/plan/saving.js';
import { answerFor } from '../../../src/answers/index.js';
import { createHandler } from '../../../src/v7/effects/answerWorker.js';
import { effectiveStressSettings } from '../../../src/services/PlanReading.js';
import { planFor } from '../../../src/answers/plan/lastsRun.js';
import { dateOf } from '../../../src/answers/plan/dates.js';
import { upToDateSeed } from '../../helpers/upToDateSeed.js';
import { stressTestStrategy } from '../../../src/strategies/stressTest.js';
import { stopPotsByLife } from '../../../src/services/SavingPath.js';
import { runForDocument } from '../../../src/answers/plan/lastsRun.js';
import { lockFitOf } from '../../../src/services/PlanCommit.js';
import { lockPatch } from '../../../src/answers/plan/lock.js';
import { lockFitWords } from '../../../src/ui/plannerWords.js';
import { middleNoBuyHtml, whyShortHtml } from '../../../src/ui/stressResultView.js';

const TODAY = '2026-09-30';
const N = 40;
const ENV = { today: TODAY, futures: N, seed: 0, trace: false };
/** The env the app's saver runs carry (v7/effects/saver.js), at this file's futures. */
const RUN = { today: TODAY, futures: N, seed: 0, trace: false, detail: 'answer' };

const PAT = { household: 'single', you: { age: 60, pot: 200000, statePension: { kind: 'full' }, finalSalary: { has: true, yearly: 9000, fromAge: 63 }, payIn: { kind: 'total', total: 600 } },
  savings: 20000, isaGrowth: 'invested', savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, stop: { age: 63 }, confidence: 'balanced' };
const JO = { household: 'single', you: { age: 35, pot: 40000, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 300 } },
  savings: 0, savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, stop: { age: 65 }, confidence: 'balanced' };

const keptB = (who, perMonth) => ({ ...keptPlansOf('b', answerB({ ...who, spend: { kind: 'amount', amount: perMonth } }, { ...ENV, detail: 'answer' }), ENV).yours, id: 'p1' });
const keptA = (who, perMonth) => {
  const { stop, ...rest } = who;
  const a = answerA({ ...rest, spend: { kind: 'amount', amount: perMonth }, stop: { kind: 'age', age: stop.age }, partTime: { has: false } }, { ...ENV, detail: 'chart' });
  return { ...keptPlansOf('a', a, ENV).yours, id: 'p1' };
};

/** The plan's own test at N futures: the count to its plan-to age, the weighted chance, the verdict. */
function planTest(plan) {
  const { a } = lastsOf(plan, { today: TODAY, futures: N, histories: false });
  return { lasted: Math.round(a.fixedAge * N), weighted: a.weighted, verdict: a.verdict };
}

/** The plan's saver verdict, as the app runs it: the reading, then question B through answerFor (the worker's lane). */
async function saverRun(plan) {
  const v = saverVerdictOf([{ plan }], plan.id, { today: TODAY });
  expect(v && v.ok, 'the plan is read as a saver').toBe(true);
  return answerFor('b', v.inputs, { ...RUN, ...(v.env || {}) });
}
const said = (b) => ({ lasted: N - b.chance.fails, weighted: b.chance.weighted, verdict: b.verdict.band });

/** One setting of the plan changed, as its own page writes it. */
const withSettings = (plan, patch) => ({ ...plan, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, ...patch } } });
const twoYearsOn = (d) => String(+d.slice(0, 4) + 2) + d.slice(4);

describe('the saver verdict on a kept plan is the plan\'s own test', () => {
  it('Pat kept from B at £2,300: the verdict and what would be enough are the answer\'s and the plan\'s', async () => {
    const answer = answerB({ ...PAT, spend: { kind: 'amount', amount: 2300 } }, { ...ENV, detail: 'answer' });
    const plan = keptB(PAT, 2300);
    const b = await saverRun(plan);
    expect(said(b)).toEqual(planTest(plan));
    expect(said(b)).toEqual(said(answer));
    // what would be enough, figure for figure (the plan also says its own scheme, so what leaves take-home pay is said
    // exactly: `takeHomeExact`, a words flag the answer asked without a scheme does not carry)
    expect(b.enough.atLevel).toEqual(answer.enough.atLevel);
    expect(b.enough.atLevel.payIn).toBeGreaterThan(600);
  });

  it('Jo kept from B at £1,800: the same', async () => {
    const plan = keptB(JO, 1800);
    expect(said(await saverRun(plan))).toEqual(planTest(plan));
  });

  // each figure the plan's drawing years read, changed on Pat's kept plan: the saver verdict follows the plan's test
  const CHANGES = [
    ['the State Pension two years later', (s) => ({ spStartDate: twoYearsOn(s.spStartDate) })],
    ['all taxed (no quarter tax-free)', () => ({ accessMethod: 'drawdown' })],
    ['a level final-salary pension', () => ({ dbIndexation: 'level' })],
    ['a £60,000 lump sum in year 5', () => ({ windfalls: [{ amount: 60000, year: 5, label: 'Lump sum', wrapper: 'cash' }] })],
    ['a £40,000 taxable account', () => ({ taxableStart: 40000 })],
    ['charges of 0.73% (never read as 0.75%)', () => ({ chargesPct: 0.73 })],
    ['charges of 0.62% (never read as 0.6%)', () => ({ chargesPct: 0.62 })],
    ['a plan to 110 (no 105 limit the plan does not have)', (s) => ({ duration: s.duration + 15 })]
  ];
  for (const [label, change] of CHANGES) {
    it(`Pat's kept plan with ${label}: the saver verdict is the plan's test`, async () => {
      const kept = keptB(PAT, 2300);
      const plan = withSettings(kept, change(kept.stressTool.settings));
      const test = planTest(plan);
      expect(test, 'the change moves the plan\'s own test').not.toEqual(planTest(kept));
      expect(said(await saverRun(plan))).toEqual(test);
    });
  }

  it('a plan kept from A gets the verdict the same plan kept from B gets (Pat at 63, £2,300)', async () => {
    const fromA = keptA(PAT, 2300);
    const fromB = keptB(PAT, 2300);
    const a = said(await saverRun(fromA));
    expect(a).toEqual(planTest(fromA));
    expect(a).toEqual(said(await saverRun(fromB)));
  });
});

describe('the worker\'s saver lane runs the plan path', () => {
  it('the lane\'s answer is answerFor\'s (Pat kept from B at £2,300)', async () => {
    const plan = keptB(PAT, 2300);
    const v = saverVerdictOf([{ plan }], plan.id, { today: TODAY });
    const handle = createHandler();
    const out = await new Promise((resolve) => {
      handle({ id: 7, type: 'saver', inputs: v.inputs, env: { ...RUN, ...v.env } }, (m) => { if (m.id === 7 && (m.result || m.error)) resolve(m); });
    });
    expect(out.error).toBeUndefined();
    expect(said(out.result)).toEqual(planTest(plan));
  });
});

/**
 * A STOP BEFORE THE PENSION OPENS IS ON THE PLAN PATH TOO (fix round 2 of step P3): one person whose pension is still
 * closed at the stop, the savings paying until it opens. Before, A, B and the saver verdict on the plan kept from them ran
 * the household's drawing years (a second adapter) and said a figure the kept plan's own test does not: Alex (50,
 * £300,000 pension, £100,000 invested savings, £500 a month going in, £2,000 a month) stopping at 55, at 100 futures on
 * 30 September 2026: A and B 67 of 100 (weighted 0.7692), the kept plan's test 69 of 100 (0.7793), the saver verdict on
 * that plan 67 (0.7692). At a stop of 60 (the pension open) all three already agreed: 94 of 100, 0.9555.
 * OPEN (it.fails, the stop at 55): taking the closed stop onto the plan path makes these two pass, but B's own search for
 * the savings the closed years need (b/solve, b/enough, b/metamorphic M-B9), C's closed years (c/review, cross/reviewRound3
 * R2 and R3) and A's savings-run-short words are the household's machinery and have no plan-path reading yet: 30 tests
 * fail with it. The change is kept as a patch beside the handover (steps/P-fix2-closed-at-stop-on-plan-path.wip.patch).
 */
const N100 = 100;
const ENV100 = { ...ENV, futures: N100 };
const ALEX = { household: 'single', you: { age: 50, pot: 300000, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 500 } },
  savings: 100000, isaGrowth: 'invested', savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, confidence: 'balanced' };
const test100 = (plan) => { const { a } = lastsOf(plan, { today: TODAY, futures: N100, histories: false }); return { lasted: Math.round(a.fixedAge * N100), weighted: a.weighted, verdict: a.verdict }; };
const said100 = (b) => ({ lasted: N100 - b.chance.fails, weighted: b.chance.weighted, verdict: b.verdict.band });
describe('a stop before the pension opens: the answer, the kept plan and its saver verdict say one figure', () => {
  for (const stop of [55, 60]) {
    const itAt = stop === 55 ? it.fails : it;
    itAt(`Alex stopping at ${stop}: B, the plan kept from it and that plan's saver verdict`, async () => {
      const b = answerB({ ...ALEX, stop: { age: stop }, spend: { kind: 'amount', amount: 2000 } }, { ...ENV100, detail: 'answer' });
      const plan = { ...keptPlansOf('b', b, ENV100).yours, id: 'p1' };
      const test = test100(plan);
      expect(said100(b)).toEqual(test);
      const v = saverVerdictOf([{ plan }], plan.id, { today: TODAY });
      expect(said100(await answerFor('b', v.inputs, { ...RUN, futures: N100, ...(v.env || {}) }))).toEqual(test);
    }, 120000);
    itAt(`Alex stopping at ${stop}: A and the plan kept from it`, () => {
      const a = answerA({ ...ALEX, spend: { kind: 'amount', amount: 2000 }, stop: { kind: 'age', age: stop }, partTime: { has: false } }, { ...ENV100, detail: 'chart' });
      const plan = keptPlansOf('a', a, ENV100).yours;
      expect({ lasted: N100 - a.chance.fails, weighted: a.chance.weighted, verdict: a.shown.verdict }).toEqual(test100(plan));
    }, 120000);
  }
});

/**
 * A SAVER'S PLAN DRAWS BY ITS OWN WAY (the lead's ruling 7, fix round 2 of step P3): the saver verdict on a plan that buys
 * its income, or draws Buckets in order, is the plan's own test, never a Pots & Valves verdict from the household. A way
 * that buys its income asks of each life "can the pot at the stop buy it": the plan's own test of a plan still saving reads
 * its lives so (stressTest.boughtOnLives), and the verdict reads the same.
 * Measured before (100 futures, 30 September 2026), the plan's test, then the saver verdict: Sam's plan on the full gilt
 * ladder 100 of 100 "yes" (one middling pot priced), the verdict 61 of 100 (0.7072) "no", a Pots & Valves verdict with
 * £1,210 a month "enough"; Jo's plan on Floor & Flex 0 of 100, the verdict 56; Jo's on Buckets 61 (0.6883), the verdict
 * 56 (0.6581).
 */
const SAM = { household: 'single', you: { age: 45, pot: 60000, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'split', own: 500, employer: 300 } },
  savings: 10000, savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, stop: { age: 62 }, confidence: 'balanced' };
/**
 * The plan on another way, as it was made on this file's day (before 7.15.0, so its ladder keeps its cost) and stored then, at
 * version 3; read as the account holds it once brought up to date on that day (7.25.0), which states the kept yield.
 */
const onWay = (plan, strategyId) => upToDateSeed({ ...withSettings(plan, { strategyId }), schemaVersion: 3 }, dateOf(TODAY));
/**
 * The plan's test said as B says it: a way whose purchases follow the plan's length has no weighted figure (life.js
 * DURATION_SHAPED: null in the plan's reading), and B's chance block then carries the count's share in that field
 * (levels.js chanceBlock, not weighing) — the same count, said in B's shape, asserted exactly.
 */
const asB = (t) => (t.weighted === null ? { ...t, weighted: t.lasted / N } : t);
describe('a saver\'s plan on another way of drawing: the verdict is the plan\'s own test', () => {
  it('Sam on the full gilt ladder: the plan\'s test counts the lives whose pot at the stop buys the ladder, and the verdict says it', async () => {
    const plan = onWay(keptB(SAM, 1800), 'full-il-gilt');
    const test = planTest(plan);
    // by hand: the ladder's cost at the middle pot, and each life's pot that may buy it (pension and savings, scaled from
    // the middle as the plan test scales a life)
    const now = dateOf(TODAY);
    const p = planFor(effectiveStressSettings(plan, { now }), now);
    const mid = stressTestStrategy('full-il-gilt', { ...p, mcRuns: N, stopLives: null });
    const cost = mid.plan.total;
    const lives = stopPotsByLife(p.stopLives.core, N);
    const buys = lives.pension.filter((v, i) => p.pot * v / p.stopLives.sipp + (p.isa || 0) * (p.stopLives.isa > 0 ? lives.savings[i] / p.stopLives.isa : 1) >= cost).length;
    expect(buys).toBeGreaterThan(0);
    expect(buys).toBeLessThan(N);
    expect(test.lasted).toBe(buys);
    const b = await saverRun(plan);
    expect(said(b)).toEqual(asB(test));
    // what would be enough: the pay-in at which the level's count of lives buy the ladder
    expect(b.enough.atLevel.payIn).toBeGreaterThan(800);
  }, 120000);
  for (const way of ['floor-and-flex', 'buckets-in-order', 'ladder-and-ratchet']) {
    it(`Jo's plan on ${way}: the saver verdict is the plan's test`, async () => {
      const plan = onWay(keptB(JO, 1800), way);
      expect(said(await saverRun(plan))).toEqual(asB(planTest(plan)));
    }, 120000);
  }
});

/**
 * A PLAN IN TODAY'S SHAPE WHOSE MIDDLE POT AT THE STOP CANNOT BUY ITS WAY (7.26.1): the way bought (a gilt ladder, the whole
 * schedule bought up front) priced at the plan's own yield, with no kept cost from an older day. Before, the way was priced
 * once on the middle pot; when that pot could not buy it the test stopped there: "Does it last?" had no figure and the saver
 * verdict counted no life, though many lives' own pots at the stop buy it. Now each life buys with its own pot, whatever the
 * middle one does, and the result says that the middle one does not (`middleBuys: false`).
 */
const COST_OF = { 'full-il-gilt': (r) => r.plan.total, 'floor-the-schedule': (r) => r.configs.fsFloorCost };
describe('a saver\'s plan in today\'s shape whose middle pot cannot buy its way: each life buys with its own pot', () => {
  for (const way of Object.keys(COST_OF)) {
    it(`Sam on ${way}: the count is the lives whose own pot buys it, and the saver verdict says the same`, async () => {
      const plan = { ...withSettings(keptB(SAM, 1800), { strategyId: way }), id: 'p1' };
      const now = dateOf(TODAY);
      const p = planFor(effectiveStressSettings(plan, { now }), now);
      expect(p.stopLives, 'a plan still saving, read over its lives').toBeTruthy();
      const mid = stressTestStrategy(way, { ...p, mcRuns: N, stopLives: null });
      expect(mid.affordable, 'the middle pot at the stop cannot buy it').toBe(false);
      const cost = COST_OF[way](mid);
      expect(cost).toBeGreaterThan(0);
      const lives = stopPotsByLife(p.stopLives.core, N);
      const pot = (i) => p.pot * lives.pension[i] / p.stopLives.sipp + (p.isaHold ? 0 : (p.isa || 0) * (p.stopLives.isa > 0 ? lives.savings[i] / p.stopLives.isa : 1));
      const buys = lives.pension.filter((_, i) => pot(i) >= cost).length;
      expect(buys).toBeGreaterThan(0);
      expect(buys).toBeLessThan(N);
      const own = stressTestStrategy(way, { ...p, mcRuns: N });
      expect(own.affordable).toBe(true);
      expect(own.middleBuys).toBe(false);
      expect(own.lives).toMatchObject({ cannotBuy: N - buys, n: N });
      // why it might fall short: the futures whose pots at the stop cannot buy it, never a fall in markets while drawing
      if (way === 'full-il-gilt') { const w = whyShortHtml(own, { ...p, mcRuns: N }); expect(w).toContain('data-why="cannotBuy"'); expect(w).not.toMatch(/fall in markets/); }
      // the Stress tester's result says the same count, once, in the same words
      expect(middleNoBuyHtml(own, { ...p, mcRuns: N }).replace(/<[^>]+>/g, '')).toBe(`In the middle case your pots when work stops are not enough to buy this way of drawing; in ${buys} of ${N} futures they are.`);
      const test = planTest(plan);
      expect(test.lasted).toBe(buys);
      const b = await saverRun(plan);
      expect(said(b)).toEqual(asB(test));
      // said once beside the count, on "Does it last?" and "Are you paying in enough?": in the middle case the pots do not
      // buy it, and how many futures' pots do
      expect(b.boughtAtStop).toEqual({ middleBuys: false, buys, n: N });
      const { a } = lastsOf(plan, { today: TODAY, futures: N, histories: false });
      expect(a).toMatchObject({ middleBuys: false, livesBuy: buys, futures: N });
    }, 120000);

    it(`Sam on ${way}: the lock still refuses, with the sentence the middle pot gave before`, () => {
      const plan = { ...withSettings(keptB(SAM, 1800), { strategyId: way }), id: 'p1' };
      const now = dateOf(TODAY);
      const run = runForDocument(plan, { today: TODAY });
      expect(run.r.affordable).toBe(true);
      expect(run.r.middleBuys).toBe(false);
      // before: the way at the middle pot, as the run was then (no lives read when it could not be bought)
      const p = planFor(effectiveStressSettings(plan, { now }), now);
      const before = lockFitOf({ p, r: stressTestStrategy(way, { ...p, stopLives: null }) });
      expect(before).not.toBe(null);
      expect(lockFitOf(run)).toEqual(before);
      expect(lockFitWords(lockFitOf(run))).toBe(lockFitWords(before));
      const P = lockPatch(plan, { now, run, entries: [{ plan }] });
      expect(P).toMatchObject({ ok: false, errors: { plan: 'unaffordable' }, patch: {} });
    }, 120000);
  }
});

/**
 * A WAY THAT IS ONLY PART BOUGHT (7.26.1): a ladder for some years with the rest left invested, a floor to an age. At the
 * least pot that buys it nothing is left over, so some futures run out there, where a life with more could last. Reading
 * every life at that pot would count too few, so such a way keeps no figure when the middle pot cannot buy it, as before.
 */
describe('a saver\'s plan whose middle pot cannot buy a way that is only part bought: no figure, as before', () => {
  for (const way of ['ladder-and-ratchet', 'floor-to-age']) {
    it(`Sam wanting more, on ${way}: the test still says it cannot be bought, and counts no lives`, () => {
      const plan = { ...withSettings(keptB(SAM, 2600), { strategyId: way }), id: 'p1' };
      const now = dateOf(TODAY);
      const p = planFor(effectiveStressSettings(plan, { now }), now);
      expect(p.stopLives, 'a plan still saving, read over its lives').toBeTruthy();
      const mid = stressTestStrategy(way, { ...p, mcRuns: N, stopLives: null });
      expect(mid.affordable, 'the middle pot at the stop cannot buy it').toBe(false);
      const own = stressTestStrategy(way, { ...p, mcRuns: N });
      expect(own.affordable).toBe(false);
      expect(own.middleBuys).toBe(undefined);
      expect(own.lives).toBe(undefined);
      expect(middleNoBuyHtml(own, { ...p, mcRuns: N })).toBe('');
    }, 120000);
  }
});
