/**
 * The four numbers (7.16.0): when I stop, what I spend, what I pay in, how sure — fix the others, work one out. Made-up
 * people only:
 *   - Alex, 45: £120,000 in a pension, £500 a month landing in it, no State Pension counted, no charge; stops at 60 and
 *     spends £990 a month to 95. On one flat future (0% on everything, prices flat, money held as cash) every answer can
 *     be worked out by hand, as B's own closed forms do (tests/v7/b/closedForm.test.js).
 *   - Sam, 40: £60,000, £400 a month, the full State Pension; stops at 62 and spends £1,600 a month: the rules that must
 *     always hold, on 40 futures.
 *   - Jo, 33 (tests/v7/plan/saverQuestion.test.js): a plan kept from her answer, read on the Saving tab.
 *   - Kim, 42: £300,000 in a pension, £120,000 in savings, £1,000 a month in, the full State Pension, £2,400 a month to 95,
 *     kept as a plan: the State Pension changes, stopping before the pension can be touched and after; and Kim's plan whose
 *     spending changes over the years (£3,200 a month, then £2,600 from 72 and £2,000 from 82).
 */
import { yourNumberWords } from '../../../src/ui/fourNumbersView.js';
import { describe, it, expect } from 'vitest';
import { answerB } from '../b/_b.js';
import { answerA as answerAOnEnv } from '../../../src/answers/a/answer.js';
import * as planPath from '../../../src/answers/keep/planPath.js';
import { runWhatIf, WHAT_IFS } from '../../../src/answers/plan/fourNumbers.js';
import { runFourNumbers, runLevers, numbersOf, withNumbers, payInFor, prepare, fourNumbersPlanPatch, in20, LEVERS, statePensionLater } from '../../../src/answers/plan/fourNumbers.js';
import { saverInputsOf } from '../../../src/answers/plan/saverInputs.js';
import { savedSpend } from '../../../src/answers/plan/spend.js';
import { nothingMovesWords, answerWords, answerHtml } from '../../../src/ui/fourNumbersView.js';
import { applyPatch } from '../../../src/answers/plan/about.js';
import { buildPlanSeed } from '../../../src/answers/keep/planSeed.js';
import { seedToScenario } from '../../../src/services/PlanFromSeed.js';
import { upgradeScenario } from '../../../src/firebase/scenarioMigration.js';
import { noon } from './_plans.js';

/** A B answer kept as a plan, as tests/v7/plan/saverQuestion.test.js keeps one. */
function keptPlan(inputs, { on = '2026-11-16', id = 'Plan01' } = {}) {
  const result = answerB(inputs, { today: on, futures: 100, seed: 0, detail: 'answer' });
  const seed = buildPlanSeed({ source: 'b', result, env: { today: on, appVersion: 'test' }, name: 'A plan', createdAt: on + 'T10:00:00.000Z' });
  const made = seedToScenario(seed, on).yours;
  made.id = id;
  return upgradeScenario(JSON.parse(JSON.stringify(made)), { now: noon(on) }).scenario;
}
const JO = () => ({ household: 'single', you: { pot: 22000, age: 33, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'share', pay: 38000, ownPct: 5, employerPct: 3 } },
  stop: { age: 60 }, spend: { kind: 'amount', amount: 2000 }, endAge: 95 });

const answerA = (inputs, env) => answerAOnEnv(inputs, env && env.planPath ? env : { ...(env || {}), planPath });
const deps = { answerA, answerB };
const TODAY = '2026-09-30';
const CASH = { equity: 0, bond: 0, cash: 1 };
const flat = () => ({ equity: {}, inflation: {} });
const FLAT = { today: TODAY, futures: 1, seed: 0, trace: false, detail: 'answer', weighted: false, futureReturns: flat, mix: CASH, savingMix: CASH, savingsGrowth: 0 };
const ALEX = { household: 'single', you: { age: 45, pot: 120000, payIn: { kind: 'total', total: 500 }, statePension: { kind: 'none' }, finalSalary: { has: false } },
  stop: { age: 60 }, spend: { kind: 'amount', amount: 990 }, charge: 0, endAge: 95 };
const flatNumber = (spend, years) => Math.ceil((spend * 12 * years) / 1000) * 1000;
const flatPayIn = (pot, months, target) => Math.max(0, Math.ceil((target - pot) / months / 10) * 10);

describe('the four numbers on one flat future: every answer worked out by hand', () => {
  it('How much must I pay in? the least whole £10 with 120,000 + 180p ≥ the pot that pays £990 a month for 35 years', () => {
    const r = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'payIn' }, deps);
    const target = flatNumber(990, 35);
    expect(target).toBe(416000);
    expect(r.payIn.pension).toBe(flatPayIn(120000, 180, target));
    expect(r.payIn.pension).toBe(1650);
    expect(r.payIn.total).toBe(1650);
    expect(r.b.pots.balanced).toBe(416000);
  });

  it('What are my chances? £500 a month: the pot at 60 is 120,000 + 180 × 500 = 210,000, short of 416,000 in the one future', () => {
    const r = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'chance' }, deps);
    expect(r.b.potAtStop).toEqual({ careful: 210000, middling: 210000, good: 210000 });
    expect(r.b.chance).toBe(0);
  });

  it('What could I spend? 210,000 over 420 months is £500 exactly, the knife-edge month: the careful amount is the £10 below', () => {
    const r = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'spend' }, deps);
    expect(r.spend.monthly).toBe(490);
  });

  it('How long would it last? 210,000 at £990 a month lasts 212 months from 60: it runs out at 77', () => {
    const r = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'lasts' }, deps);
    expect(r.lasts.worst).toBe(60 + Math.floor(210000 / 990 / 12));
    expect(r.lasts.worst).toBe(77);
  });

  it('When can I stop? the first age whose pot (120,000 + 12 × years × 500) pays £990 a month to 95, and the age before it does not', () => {
    let hand = null;
    for (let age = 46; age <= 75 && hand === null; age++) if (120000 + 12 * (age - 45) * 500 >= flatNumber(990, 95 - age)) hand = age;
    expect(hand).toBe(72);
    const r = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'stop' }, deps);
    expect(r.stop.age).toBe(hand);
    expect(r.stop.chance).toBe(1);
    expect(r.numbers.stopAge).toBe(hand);
  }, 60000);

  it('What could change it: one more year adds 12 × £500 and takes a year of spending off; £100 a month more adds 18,000', () => {
    const base = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'spend' }, deps);
    const R = runLevers({ inputs: ALEX, env: FLAT, ask: 'spend', base }, deps);
    const L = R.levers;
    // no State Pension: "your number" has nothing to take out
    expect(R.withoutStatePension).toBe(null);
    const byId = Object.fromEntries(L.map((l) => [l.id, l]));
    // no State Pension to move: that change is left out
    expect(byId.statePensionLater).toBeUndefined();
    // £100 a month more: 228,000 over 420 months = £542.86 → the careful £10 below it, £540
    expect(byId.payMore.figure).toBe(540);
    expect(byId.payMore.numbers.payIn).toBe(600);
    // one more year: 216,000 over 408 months = £529.41 → £520 (the £10 below, as the knife-edge rule is not hit: floor to £10)
    expect(byId.oneMoreYear.numbers.stopAge).toBe(61);
    expect(byId.oneMoreYear.figure).toBe(Math.floor((120000 + 192 * 500) / 408 / 10) * 10);
    // 10% less spending changes nothing about what the pot could pay: no figure to show for it
    expect(byId.spendLess.figure).toBe(null);
  }, 60000);
});

describe('rules that always hold', () => {
  const SAM = { household: 'single', you: { age: 40, pot: 60000, payIn: { kind: 'total', total: 400 }, statePension: { kind: 'full' }, finalSalary: { has: false } },
    stop: { age: 62 }, spend: { kind: 'amount', amount: 1600 }, endAge: 95 };
  const ENV = { today: TODAY, futures: 40, seed: 0, trace: false, detail: 'answer' };
  const chance = (set) => runFourNumbers({ inputs: SAM, env: ENV, ask: 'chance', set }, deps).b.chance;

  it('more paid in never lowers the chance; stopping later never lowers it; spending less never lowers it', () => {
    const pays = [400, 700, 1000].map((p) => chance({ payIn: p }));
    expect(pays[1]).toBeGreaterThanOrEqual(pays[0]);
    expect(pays[2]).toBeGreaterThanOrEqual(pays[1]);
    const stops = [60, 63, 66].map((a) => chance({ stopAge: a }));
    expect(stops[1]).toBeGreaterThanOrEqual(stops[0]);
    expect(stops[2]).toBeGreaterThanOrEqual(stops[1]);
    const spends = [2000, 1600, 1200].map((m) => chance({ spend: m }));
    expect(spends[1]).toBeGreaterThanOrEqual(spends[0]);
    expect(spends[2]).toBeGreaterThanOrEqual(spends[1]);
  }, 120000);

  it('the answers agree: the pay-in worked out, put back in, passes the level; the age worked out is the first that passes', () => {
    const p = runFourNumbers({ inputs: SAM, env: ENV, ask: 'payIn' }, deps);
    expect(p.payIn).not.toBe(null);
    const back = runFourNumbers({ inputs: SAM, env: ENV, ask: 'chance', set: { payIn: p.payIn.total } }, deps);
    expect(in20(back.b.chance)).toBeGreaterThanOrEqual(18);
    const s = runFourNumbers({ inputs: SAM, env: ENV, ask: 'stop' }, deps);
    expect(s.stop.age).not.toBe(null);
    expect(in20(runFourNumbers({ inputs: SAM, env: ENV, ask: 'chance', set: { stopAge: s.stop.age } }, deps).b.chance)).toBeGreaterThanOrEqual(18);
    expect(in20(runFourNumbers({ inputs: SAM, env: ENV, ask: 'chance', set: { stopAge: s.stop.age - 1 } }, deps).b.chance)).toBeLessThan(18);
  }, 180000);

  it('the levers are ranked by how much each moves the chance, the biggest first', () => {
    const base = runFourNumbers({ inputs: SAM, env: ENV, ask: 'chance' }, deps);
    const R = runLevers({ inputs: SAM, env: ENV, ask: 'chance', base }, deps);
    const L = R.levers;
    // "your number" without the State Pension is a bigger pot at every level
    for (const k of ['careful', 'balanced', 'bold']) expect(R.withoutStatePension.pots[k]).toBeGreaterThan(base.b.pots[k]);
    expect(L.map((l) => l.id).sort()).toEqual(LEVERS.map((l) => l.id).sort());
    for (let k = 1; k < L.length; k++) expect(L[k - 1].delta).toBeGreaterThanOrEqual(L[k].delta);
    const byId = Object.fromEntries(L.map((l) => [l.id, l]));
    expect(byId.oneMoreYear.delta).toBeGreaterThanOrEqual(0);
    expect(byId.payMore.delta).toBeGreaterThanOrEqual(0);
    expect(byId.statePensionLater.delta).toBeLessThan(0);
    expect(byId.lowerCharges.delta).toBeGreaterThan(0);
  }, 120000);
});

describe('"Your number" without a State Pension is at the numbers the pots beside it are', () => {
  const SAM = { household: 'single', you: { age: 40, pot: 60000, payIn: { kind: 'total', total: 400 }, statePension: { kind: 'full' }, finalSalary: { has: false } },
    stop: { age: 62 }, spend: { kind: 'amount', amount: 1600 }, endAge: 95 };
  const ENV = { today: TODAY, futures: 40, seed: 0, trace: false, detail: 'answer' };
  it('"What could I spend?": the pots without a State Pension are the chance ask\'s at the same typed numbers, not at the amount worked out', () => {
    const set = { spend: 1600 };
    const sp = runFourNumbers({ inputs: SAM, env: ENV, ask: 'spend', set: {} }, deps);
    expect(sp.spend.monthly).not.toBe(1600);
    const R = runLevers({ inputs: SAM, env: ENV, ask: 'spend', set: {}, base: sp }, deps);
    const ch = runFourNumbers({ inputs: SAM, env: ENV, ask: 'chance', set }, deps);
    const C = runLevers({ inputs: SAM, env: ENV, ask: 'chance', set, base: ch }, deps);
    expect(R.withoutStatePension.pots).toEqual(C.withoutStatePension.pots);
    for (const k of ['careful', 'balanced', 'bold']) expect(R.withoutStatePension.pots[k]).toBeGreaterThan(sp.b.pots[k]);
  }, 180000);
});

describe('a plan whose spending changes later, in the words', () => {
  const A = { ask: 'stop', level: 'balanced', status: 'ok', numbers: { ageNow: 52, stopAge: 60, spend: 3000, endAge: 100, steps: true }, stop: { age: 60, chance: 0.9, rows: [{ age: 59, chance: 0.85, monthly: 2900 }, { age: 60, chance: 0.9, monthly: 3150 }] }, b: { chance: 0.9, pots: { careful: 605000, balanced: 547000, bold: 446000 } }, withoutStatePension: { pots: { careful: 990000, balanced: 886000, bold: 700000 } } };
  it('the ages table leaves out the amount a month (it would be the first amount alone)', () => {
    const html = answerHtml(A, []);
    expect(html).toContain('fnAges');
    expect(html).not.toContain('£ a month you could spend');
    expect(answerHtml({ ...A, numbers: { ...A.numbers, steps: undefined } }, [])).toContain('£ a month you could spend');
  });
  it('"times your first year\'s spending", the figure counted from the first amount', () => {
    expect(yourNumberWords(A)[1]).toBe('Without a State Pension it would be about £886,000: 25 times your first year\'s spending, a starting rate of 4.1% a year.');
    expect(yourNumberWords({ ...A, numbers: { ...A.numbers, steps: undefined } })[1]).toContain('25 times a year\'s spending');
  });
});

describe('the numbers in and out', () => {
  it('nothing typed leaves the inputs exactly as read (so the answer is the plan\'s own verdict)', () => {
    expect(withNumbers(ALEX, {})).toEqual(ALEX);
    const n = numbersOf(ALEX);
    expect(withNumbers(ALEX, { stopAge: n.stopAge, spend: n.spend, endAge: n.endAge, payIn: n.payIn, level: n.level })).toEqual({ ...ALEX, confidence: 'balanced' });
  });

  it('a change of what goes in goes on your own pension payments; your employer\'s part stays', () => {
    const you = { payIn: { kind: 'split', own: 300, employer: 200 } };
    expect(payInFor(you, 100, 900)).toEqual({ payIn: { kind: 'split', own: 600, employer: 200 }, savingsIn: 100 });
    // less than the employer's part: ISAs and savings give way first
    expect(payInFor(you, 100, 250)).toEqual({ payIn: { kind: 'split', own: 0, employer: 200 }, savingsIn: 50 });
    // one figure stays one figure
    expect(payInFor({ payIn: { kind: 'total', total: 500 } }, 0, 650)).toEqual({ payIn: { kind: 'total', total: 650 }, savingsIn: 0 });
  });

  it('the State Pension a year later: by its date, else by its year; none to move gives nothing', () => {
    expect(statePensionLater({ spStartDate: '2058-05-10', spWeeklyAmount: 230 }).spStartDate).toBe('2059-05-10');
    expect(statePensionLater({ statePensionYear: 7 }).statePensionYear).toBe(8);
    expect(statePensionLater({})).toBe(null);
  });
});

describe('the Saving tab: the plan as read, the same answer as the question asked with no plan', () => {
  const READ_ON = '2026-11-16';
  const ENV = { today: READ_ON, futures: 100, seed: 0, trace: false, detail: 'answer' };
  it('Jo\'s plan kept from her answer: the Saving tab\'s chance is the quick question\'s for the same figures', () => {
    const plan = keptPlan(JO(), { id: 'Jo4n' });
    const read = saverInputsOf(plan, { today: READ_ON });
    expect(read.ok).toBe(true);
    const tab = runFourNumbers({ inputs: read.inputs, env: { ...ENV, ...read.env }, ask: 'chance' }, deps);
    // the plan's own verdict, exactly: B on the inputs the saver's verdict reads (the Review's saver figure)
    const own = answerB(read.inputs, { ...ENV, ...read.env });
    expect(tab.b.chance).toBe(own.chance.weighted);
    // the quick question: the same person typed with no plan
    const quick = runFourNumbers({ inputs: JO(), env: ENV, ask: 'chance' }, deps);
    expect(Math.abs(quick.b.chance - tab.b.chance)).toBeLessThan(0.02);
  }, 120000);

  it('the plan-to age and the charges are tried on a copy of the plan; the plan itself is never changed', () => {
    const plan = keptPlan(JO(), { id: 'Jo4c' });
    const before = JSON.stringify(plan);
    const read = saverInputsOf(plan, { today: READ_ON });
    const p = prepare({ inputs: read.inputs, env: { ...ENV, ...read.env }, set: { endAge: 90 }, lever: 'lowerCharges' });
    expect(p.env.fromPlan.plan.stressTool.settings.duration).toBe(plan.stressTool.settings.duration - 5);
    expect(p.env.fromPlan.charge).toBe(Math.max(0, read.env.fromPlan.charge - 0.5));
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('"Use these in my plan": the stop, the amount, the plan-to age, what goes in and the level, in the plan\'s own writes', () => {
    const plan = keptPlan(JO(), { id: 'Jo4u' });
    const read = saverInputsOf(plan, { today: READ_ON });
    const n = numbersOf(read.inputs);
    const set = { stopAge: 62, spend: 1800, endAge: 92, payIn: n.payIn + 200, level: 'careful' };
    const w = fourNumbersPlanPatch(plan, set, { today: READ_ON, inputs: read.inputs });
    expect(w.ok).toBe(true);
    const after = applyPatch(plan, w.patch);
    const again = saverInputsOf(after, { today: READ_ON });
    expect(again.inputs.stop.age).toBe(62);
    expect(Math.abs(again.inputs.spend.amount - 1800)).toBeLessThanOrEqual(1);
    expect(again.inputs.endAge).toBe(92);
    expect(Math.abs(numbersOf(again.inputs).payIn - (n.payIn + 200))).toBeLessThan(1);
    expect(again.inputs.confidence).toBe('careful');
    expect(Object.keys(w.previous).sort()).toEqual(Object.keys(w.patch).sort());
  });

  it('a locked plan refuses the write, and still answers', () => {
    const plan = keptPlan(JO(), { id: 'Jo4l' });
    plan.decisionTool = { ...(plan.decisionTool || {}), settings: { ...((plan.decisionTool || {}).settings || {}), locked: true } };
    expect(fourNumbersPlanPatch(plan, { stopAge: 62 }, { today: READ_ON, inputs: null })).toEqual({ ok: false, problem: 'locked' });
  });
});

describe('"Your number": the pot that would be enough, in plain terms', () => {
  it('Alex, flat: £990 a month from 60 to 95 is 35 × 12 × 990 = £415,800, 35 times a year\'s spending, a starting rate of 11,880 ÷ 415,800 = 2.9%', () => {
    const a = runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'chance' }, deps);
    expect(Math.abs(a.b.pots.balanced - 415800)).toBeLessThanOrEqual(1000);
    const w = yourNumberWords(a);
    expect(w[0]).toMatch(/: 35 times a year's spending, a starting rate of 2\.9% a year\./);
    expect(w[1]).toBe('That counts any State Pension from its age.');
    // with a State Pension, the plain terms go on the pot that pays it all: 594,000 ÷ 11,880 = 50 times, 2%
    const sp = yourNumberWords({ ...a, withoutStatePension: { pots: { careful: 700000, balanced: 594000, bold: 450000 } } });
    expect(sp[0]).toMatch(/, with your State Pension paying its part from its age\.$/);
    expect(sp[1]).toBe('Without a State Pension it would be about £594,000: 50 times a year\'s spending, a starting rate of 2% a year.');
    // stopped already (A's answer, no pots): nothing to say
    expect(yourNumberWords({ ...a, b: { ...a.b, pots: null } })).toEqual([]);
  });
});

describe('What if…: the same answer again on changed figures, by hand (Alex, flat: £120,000, £500 a month, stop 60, to 95)', () => {
  // what the pot could pay a month from 60 to 95 (420 months), to the £10 below (the flat cases above)
  const spendOf = (r) => r.answer.spend.monthly;
  it('stop paying in now: the pot stays at £120,000 → £280 a month', () => {
    expect(spendOf(runWhatIf({ inputs: ALEX, env: FLAT, ask: 'spend', whatIf: 'stopPayingIn' }, deps))).toBe(280);   // 285.71
  });
  it('pay in half: £250 a month for 180 months, £165,000 → £390 a month', () => {
    expect(spendOf(runWhatIf({ inputs: ALEX, env: FLAT, ask: 'spend', whatIf: 'payHalf' }, deps))).toBe(390);
  });
  it('a lump sum of £10,000 now lands as £12,500: £222,500 → £520 a month', () => {
    expect(spendOf(runWhatIf({ inputs: ALEX, env: FLAT, ask: 'spend', whatIf: { id: 'lumpNow', amount: 10000 } }, deps))).toBe(520);
  });
  it('one more year: £216,000 over 408 months → £520 a month', () => {
    const r = runWhatIf({ inputs: ALEX, env: FLAT, ask: 'spend', whatIf: 'oneMoreYear' }, deps);
    expect(r.answer.numbers.stopAge).toBe(61);
    expect(spendOf(r)).toBe(Math.floor(216000 / 408 / 10) * 10);
  });
  it('part-time: £12,000 a year (under the personal allowance, £1,000 a month) for 10 years from 60 carries £600 a month to 70; £210,000 then covers 25 × 12 × 600 = £180,000', () => {
    const set = { spend: 600 };
    // without it: 35 × 12 × 600 = £252,000, more than £210,000
    expect(runFourNumbers({ inputs: ALEX, env: FLAT, ask: 'chance', set }, deps).b.chance).toBe(0);
    const r = runWhatIf({ inputs: ALEX, env: FLAT, ask: 'chance', set, whatIf: { id: 'partTime', yearly: 12000, years: 10 } }, deps);
    expect(r.answer.b.chance).toBe(1);
    // 5 years is not enough: 30 × 12 × 600 = £216,000
    expect(runWhatIf({ inputs: ALEX, env: FLAT, ask: 'chance', set, whatIf: { id: 'partTime', yearly: 12000, years: 5 } }, deps).answer.b.chance).toBe(0);
  });
  it('stopped already: every what-if says "not now" (nothing paid in, no work, no stop to move)', () => {
    for (const w of WHAT_IFS) expect(runWhatIf({ inputs: { ...ALEX, stop: { age: 45 } }, env: FLAT, ask: 'chance', whatIf: w === 'lumpNow' ? { id: w, amount: 1000 } : w === 'partTime' ? { id: w, yearly: 1000, years: 1 } : w }, deps).status).toBe('notNow');
  });
});

describe('the State Pension changes reach the answer, on and off the plan path', () => {
  const ON = '2026-11-16';
  const ENV = { today: ON, futures: 100, seed: 0, trace: false, detail: 'answer', planPath };
  const KIM = (stop) => ({ household: 'single', you: { pot: 300000, age: 42, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 1000 } },
    stop: { age: stop }, spend: { kind: 'amount', amount: 2400 }, endAge: 95, savings: 120000 });
  const cases = [
    ['a stop before the pension can be touched (54: B reads the figures, not the plan)', 54, {}],
    ['the stop moved by the boxes (54 → 63: the plan as moved)', 54, { stopAge: 63 }],
    ['the ordinary case (a stop at 60, on the plan)', 60, {}]
  ];
  for (const [name, stop, set] of cases) {
    it(name + ': without a State Pension the pot is strictly larger; a year later strictly lowers the chance', () => {
      const plan = keptPlan(KIM(stop), { id: 'Kim' + stop });
      const read = saverInputsOf(plan, { today: ON });
      expect(read.ok).toBe(true);
      const env = { ...ENV, ...read.env };
      const run = (lever) => { const p = prepare({ inputs: read.inputs, env, set, lever }); expect(p.skip).toBe(false); return answerB(p.inputs, p.env); };
      const base = run(null), later = run('statePensionLater'), none = run('noStatePension');
      expect(later.chance.weighted).toBeLessThan(base.chance.weighted);
      for (const k of ['careful', 'balanced', 'bold']) expect(none.levels[k].pot).toBeGreaterThan(base.levels[k].pot);
      expect(none.chance.weighted).toBeLessThan(later.chance.weighted);
    }, 120000);
  }
});

describe('a plan whose spending changes over the years: every step in proportion', () => {
  const ON = '2026-11-16';
  const ENV = { today: ON, futures: 100, seed: 0, trace: false, detail: 'answer', planPath };
  const KIM = (spend) => ({ household: 'single', you: { pot: 300000, age: 42, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 1000 } },
    stop: { age: 60 }, spend, endAge: 95, savings: 120000 });
  const STEPPED = { kind: 'amount', amount: 3200, steps: [{ fromAge: 72, perMonth: 2600 }, { fromAge: 82, perMonth: 2000 }] };
  // the same total over the 35 years from 60, level: (12 × 3,200 + 10 × 2,600 + 13 × 2,000) ÷ 35 = £2,582.86
  const FLAT = { kind: 'amount', amount: Math.round((12 * 3200 + 10 * 2600 + 13 * 2000) / 35) };
  const readOf = (spend, id) => { const plan = keptPlan(KIM(spend), { id }); const read = saverInputsOf(plan, { today: ON }); return { plan, read, env: { ...ENV, ...read.env } }; };

  it('10% less: the copy\'s every step is 0.9 of the plan\'s, and the chance moves as it does on a level plan of the same total', () => {
    const S = readOf(STEPPED, 'KimS');
    expect(S.read.inputs.spend.steps.length).toBe(2);
    const p = prepare({ inputs: S.read.inputs, env: S.env, lever: 'spendLess' });
    const was = savedSpend(S.plan, { today: ON }), now = savedSpend(p.env.fromPlan.plan, { today: ON });
    expect(Math.abs(now.first.monthly - 0.9 * was.first.monthly)).toBeLessThanOrEqual(1);
    expect(now.steps.length).toBe(was.steps.length);
    now.steps.forEach((st, i) => expect(Math.abs(st.monthly - 0.9 * was.steps[i].monthly)).toBeLessThanOrEqual(1));
    expect(p.env.fromPlan.monthly).toBe(numbersOf(p.inputs).spend);
    const moved = (r) => { const b0 = answerB(r.read.inputs, prepare({ inputs: r.read.inputs, env: r.env }).env).chance.weighted; const q = prepare({ inputs: r.read.inputs, env: r.env, lever: 'spendLess' }); return answerB(q.inputs, q.env).chance.weighted - b0; };
    const F = readOf(FLAT, 'KimF');
    const dS = moved(S), dF = moved(F);
    expect(dS).toBeGreaterThan(0.02);
    expect(Math.abs(dS - dF)).toBeLessThan(0.1);
  }, 180000);

  it('"What could I spend?" works on the whole shape: the amount at first, the later ones in proportion, at the level', () => {
    const S = readOf(STEPPED, 'KimW');
    const r = runFourNumbers({ inputs: S.read.inputs, env: S.env, ask: 'spend' }, deps);
    expect(r.numbers.steps).toBe(true);
    expect(r.spend.monthly).toBeGreaterThan(0);
    const back = runFourNumbers({ inputs: S.read.inputs, env: S.env, ask: 'chance', set: { spend: r.spend.monthly } }, deps);
    expect(in20(back.b.chance)).toBeGreaterThanOrEqual(18);
    const over = runFourNumbers({ inputs: S.read.inputs, env: S.env, ask: 'chance', set: { spend: r.spend.monthly + 100 } }, deps);
    expect(in20(over.b.chance)).toBeLessThan(18);
    // the words say what the plan does: the amount at first, never "£… a month to 95"
    const w = answerWords(r);
    expect(w.lead).toContain('a month after tax at first, with your later amounts kept in proportion');
    expect(w.lead).not.toMatch(/a month to 95/);
  }, 180000);

  it('"Use these in my plan" writes the shape scaled, every step in proportion', () => {
    const S = readOf(STEPPED, 'KimU');
    const w = fourNumbersPlanPatch(S.plan, { spend: 2880 }, { today: ON, inputs: S.read.inputs });
    expect(w.ok).toBe(true);
    const after = savedSpend(applyPatch(S.plan, w.patch), { today: ON });
    expect(Math.abs(after.first.monthly - 2880)).toBeLessThanOrEqual(1);
    expect(after.steps.map((x) => Math.abs(x.monthly - [2340, 1800][after.steps.indexOf(x)]) <= 1)).toEqual([true, true]);
  });
});

describe('when nothing moves the answer, one sentence says what would', () => {
  const a = { ask: 'chance', level: 'balanced', status: 'ok', b: { chance: 0 }, numbers: {} };
  it('every change at fewer than 1 future of 20: the two asks that answer it', () => {
    const lv = ['oneMoreYear', 'payMore', 'spendLess'].map((id) => ({ id, chance: 0.01, delta: 0.01 }));
    expect(nothingMovesWords(a, lv)).toBe('None of these changes on its own gets there. "How much must I pay in?" and "When can I stop?" work out what would.');
    expect(nothingMovesWords(a, lv, { quick: true })).toContain('"How much should I be paying in?" and "When can I stop?", the quick questions below,');
  });
  it('a change that moves it: the list stays', () => {
    expect(nothingMovesWords({ ...a, b: { chance: 0.5 } }, [{ id: 'payMore', chance: 0.6, delta: 0.1 }])).toBe('');
  });
});
