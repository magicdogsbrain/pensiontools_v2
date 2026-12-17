/**
 * (7.36.0, not-fixed item 3) A saved State Pension date is said with the age on that day, in years and months where it has
 * months, on every page that says it: never the age reached in that tax year. Figures do not move (the runs count from the
 * day as before). Every person and figure is made up.
 *
 * Made-up Jo (tests/helpers/joOneAnswer.js): 63 on 10 September 2026, a State Pension date of 9 June 2029 saved. On the base
 * the life line said "starts at 66 (9 June 2029)", Settings "from age 66 (tax year 2029/30)" and the income that comes anyway
 * "from age 66": on 9 June 2029 Jo is 65 and 8 months by the plan's count of her age.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, at, JO_OPEN } from './helpers/joOneAnswer.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { spLineHtml, statePensionOf } from '../src/reading/statePension.js';
import { incomeAnywayWords } from '../src/strategies/incomeAnyway.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { spAgeOnDayOf } from '../src/services/StatePensionStart.js';
import { answerB } from './v7/b/_b.js';
import { keptPlansOf } from '../src/answers/keep/keptPlan.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { answerFor } from '../src/answers/index.js';

const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const withSettings = (plan, patch) => ({ ...plan, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, ...patch } } });

describe('the age on a day by the plan’s count of the age', () => {
  it('63 on 10 September 2026: 65 and 8 months on 9 June 2029, 66 on 10 September 2029, 66 and 1 month on 10 October 2029', () => {
    const s = { currentAge: 63, currentAgeAsOf: '2026-09-10' };
    expect(spAgeOnDayOf(s, '2029-06-09').words).toBe('65 and 8 months');
    expect(spAgeOnDayOf(s, '2029-09-10').words).toBe('66');
    expect(spAgeOnDayOf(s, '2029-10-10').words).toBe('66 and 1 month');
    expect(spAgeOnDayOf({}, '2029-06-09')).toBe(null);
  });
});

describe('Jo’s saved date, 9 June 2029: the age on the day on every page', () => {
  it('Settings and the life line say 65 and 8 months; the run keeps no words of its own for it', () => at(JO_OPEN, () => {
    const L = joPlan();
    expect(text(spLineHtml(L, { now: JO_OPEN }))).toContain('from age 65 and 8 months (tax year 2029/30)');
    const marks = (lifeTimelineOf(L, { now: JO_OPEN }).marks || []).filter((m) => m.kind === 'statePension');
    expect(marks.map((m) => m.words)).toEqual(['Your State Pension starts at 65 and 8 months (9 June 2029): £11,502 a year before tax, in today\'s money.']);
    const sp = statePensionOf(L, { now: JO_OPEN });
    expect([sp.startAge, sp.startAgeWords, sp.taxYear]).toEqual([66, '65 and 8 months', 2029]);   // the plan year's age, a figure, stays
    const s = effectiveStressSettings(L, { now: JO_OPEN });
    // the engine's plan stores no words for a saved date (a plan document holds what the run holds): its own line counts plan
    // years, as before; the pages that say the date say the age on it
    const p = enginePlanOf({ settings: s, now: JO_OPEN.toISOString() });
    expect(p.spAgeWords).toBeUndefined();
    expect(incomeAnywayWords(p)).toContain('State Pension (from age 66)');
  }));
});

// (7.36.0, one clock) its figures from the day too: the run's State Pension age is the age on the day, years and months, where
// it was the whole year after (68)
describe('a saver’s saved date: “Are you paying in enough?” says the age on the day and counts from it', () => {
  const TODAY = '2026-09-30';
  const PAT = { household: 'single', you: { age: 60, pot: 200000, statePension: { kind: 'full' }, finalSalary: { has: true, yearly: 9000, fromAge: 63 }, payIn: { kind: 'total', total: 600 } },
    savings: 20000, isaGrowth: 'invested', savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, stop: { age: 63 }, confidence: 'balanced' };
  it('Pat, 60 on 30 September 2026, a date of 15 January 2034: 67 and 3 months', async () => {
    const ENV = { today: TODAY, futures: 20, seed: 0, trace: false };
    const kept = { ...keptPlansOf('b', answerB({ ...PAT, spend: { kind: 'amount', amount: 2300 } }, { ...ENV, detail: 'answer' }), ENV).yours, id: 'p1' };
    const plan = withSettings(kept, { spStartDate: '15 January 2034' });
    const v = saverVerdictOf([{ plan }], plan.id, { today: TODAY });
    expect(v.env.statePensionAge).toMatchObject({ years: 67, months: 3, from: 'date', words: '67 and 3 months' });
    const b = await answerFor('b', v.inputs, { ...ENV, detail: 'answer', ...(v.env || {}) });
    const said = JSON.stringify(b.sentences);
    expect(said).toContain('67 and 3 months');
  }, 300000);
});
