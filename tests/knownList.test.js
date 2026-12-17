/**
 * The known list after 7.34.0: places where two pages, or two sentences, said two things about the same plan on the same day
 * (ONE ANSWER). Each block shows the disagreement as it was and holds the one reading now. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { answerB } from './v7/b/_b.js';
import { keptPlansOf } from '../src/answers/keep/keptPlan.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { answerFor } from '../src/answers/index.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { dateOf } from '../src/answers/plan/dates.js';
import { savingPlan, savingKernel, savingYearsByLife } from '../src/answers/shared/saving.js';
import { livesList } from '../src/answers/shared/lives.js';

describe('1. "Are you paying in enough?" counts the months to the stop, as the plan\'s own test does', () => {
  const N = 40;
  const KEPT_ON = '2026-09-30';
  // Pat: 60, a £200,000 pension, £600 a month going in, stopping at 63, £2,300 a month kept from question B
  const PAT = { household: 'single', you: { age: 60, pot: 200000, statePension: { kind: 'full' }, finalSalary: { has: true, yearly: 9000, fromAge: 63 }, payIn: { kind: 'total', total: 600 } },
    savings: 20000, isaGrowth: 'invested', savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, stop: { age: 63 }, confidence: 'balanced' };
  const ENV = { today: KEPT_ON, futures: N, seed: 0, trace: false };
  const pat = () => ({ ...keptPlansOf('b', answerB({ ...PAT, spend: { kind: 'amount', amount: 2300 } }, { ...ENV, detail: 'answer' }), ENV).yours, id: 'p1' });

  /** On `today`: the months to the stop, the plan's own test ("Does it last?", the Stress tester's and the Review's) and the saver verdict as the app runs it. */
  async function both(plan, today) {
    const now = dateOf(today);
    const months = deriveTiming(effectiveStressSettings(plan, { now }), now).monthsToStop;
    const { a } = lastsOf(plan, { today, futures: N, histories: false });
    const v = saverVerdictOf([{ plan }], plan.id, { today });
    const b = await answerFor('b', v.inputs, { today, futures: N, seed: 0, trace: false, detail: 'answer', ...(v.env || {}) });
    return { months, test: { lasted: Math.round(a.fixedAge * N), weighted: a.weighted }, saver: { lasted: N - b.chance.fails, weighted: b.chance.weighted }, b };
  }

  it('a stop part-way through a year: the chance the Saving tab gives is the plan\'s test, to the future', async () => {
    const plan = pat();
    // on the base, read on 15 December 2026 (33 months to the stop) the plan's test counted 25 of 40 and the Saving tab 24:
    // its saving years ran three whole years, the plan's 33 months
    for (const [today, months] of [['2026-12-15', 33], ['2027-03-10', 30], ['2027-06-20', 27]]) {
      const r = await both(plan, today);
      expect(r.months).toBe(months);
      expect(r.saver, today).toEqual(r.test);
    }
  }, 120000);

  it('a stop a whole number of years away: as before, figure for figure', async () => {
    const r = await both(pat(), KEPT_ON);
    expect(r.months).toBe(36);
    expect(r.saver).toEqual(r.test);
    expect(r.saver).toEqual({ lasted: 24, weighted: 0.7305811529513448 });
  }, 120000);

  it('the saving kernel at a count of months is the saving years at those months, life by life', () => {
    const lives = livesList(12, 8);
    const household = { people: [{ who: 'you', age: 60, pots: { pension: 100000, isa: 5000 }, saving: { payIn: { total: 500 }, savingsIn: 50 } }], chargesPct: 0.5, portfolio: { kind: 'risk', level: 'balanced' } };
    const env = { fromPlan: { stopAge: 63, monthsToStop: 33 } };
    const plan = savingPlan(household, 63, env);
    expect(plan.people[0].months).toBe(33);
    const kp = savingKernel(plan, 0, lives, 'pension');
    const ks = savingKernel(plan, 0, lives, 'savings');
    const y = savingYearsByLife(plan, 0, lives, { months: 33 });
    for (let i = 0; i < 12; i++) {
      const k = i * 4 + 3;
      expect(kp.A[i] + 500 * kp.B[i]).toBeCloseTo(y.pension[k] / y.price[k], 6);
      expect(ks.A[i] + 50 * ks.B[i]).toBeCloseTo(y.savings[k] / y.price[k], 6);
    }
    // another stop of the same plan: the same month of the year, the whole years between moved (a stop at 64: 45 months)
    expect(savingPlan(household, 64, env).people[0].months).toBe(45);
    // whole years: no months, the kernel it always was
    const whole = savingPlan(household, 63, { fromPlan: { stopAge: 63, monthsToStop: 36 } });
    expect(whole.people[0].months).toBeUndefined();
    expect(Array.from(savingKernel(whole, 0, lives).B)).toEqual(Array.from(savingKernel(savingPlan(household, 63, {}), 0, lives).B));
  });
});

// ---- 3: the old lock's sentence wherever the Review says the plan's month ------------------------------------------------
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joDraft, asRead, at } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { ladderStepApartOf } from '../src/reading/planPrices.js';

const DEC = new Date(2026, 11, 11, 12, 0, 0);
const words = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
const OLD_LOCK = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'jo-ladder-locked-before-the-step-fix.json');
const reviewTakeOf = (L) => at(DEC, () => {
  const base = reviewBaseOf(L, contextFor(L, { now: DEC, plans: [L] }), { settings: effectiveStressSettings(L, { now: DEC }) });
  return words((sectionsOf(base).find((x) => x.id === 'take') || {}).html);
});

describe('3. the Review says why the ladder pays more than the step wherever it says the plan\'s month', () => {
  it('a ladder locked before the step was read as taken: said once in "What you can take out", with no take row', () => {
    const L = asRead(JSON.parse(readFileSync(OLD_LOCK, 'utf8')), DEC);
    const SAID = at(DEC, () => ladderStepApartOf(L, 2026)).words;
    const take = reviewTakeOf(L);
    // the base said the plan's month here with nothing after it: the sentence came only beside a take row
    expect(take).toContain('the plan pays');
    expect(take.split(SAID).length - 1).toBe(1);
  });
  it('a plan whose ladder and step agree says nothing more', () => {
    const d = joDraft();
    const L = asRead(d, DEC);
    expect(reviewTakeOf(L)).not.toContain('as if every pound were taxed');
  });
});
