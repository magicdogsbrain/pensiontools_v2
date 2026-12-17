/**
 * A lock seeds the Decision tool's income schedule from the plan (F1b, item 4). Every person and figure here is made up.
 *
 * Kim (tests/helpers/kimLock.js) takes £24,000 a year. Her Decision settings still hold a schedule of £30,000 a year from an
 * earlier version of her plan. The lock copied every other income setting across but not the schedule, and the plan of
 * record (History's "plan vs actual") reads the schedule before anything else: after the lock it planned £30,000 a year. Now
 * the lock copies the plan's schedule, or clears it when the plan has none.
 */
import { describe, it, expect } from 'vitest';
import { kimDraft, lockKim, KIM_FIRST_LOCK } from './helpers/kimLock.js';
import { asRead } from './helpers/joOneAnswer.js';
import { seedDecisionFromStress } from '../src/services/PlanCommit.js';

const withOldSchedule = (p) => ({ ...p, decisionTool: { ...p.decisionTool, settings: { ...p.decisionTool.settings, targetSchedule: Array(29).fill(30000) } } });
const firstYearDraw = (plan) => {
  const rows = plan.decisionTool.planOfRecord.drawdown;
  const r0 = rows.find((r) => r && !r.lived);
  return r0.sippDraw;
};

describe('the lock seeds the income schedule', () => {
  it('a schedule left from an earlier plan is replaced by the plan’s own', () => {
    const { P, plan } = lockKim(asRead(withOldSchedule(kimDraft()), KIM_FIRST_LOCK), KIM_FIRST_LOCK);
    expect(P.ok).toBe(true);
    expect(P.patch['decisionTool.settings.targetSchedule']).toEqual(Array(29).fill(24000));
    expect(plan.decisionTool.settings.targetSchedule[0]).toBe(24000);
    // the plan of record's first year is planned from £24,000 a year, not the old £30,000
    expect(firstYearDraw(plan)).toBeLessThan(25000);
  });
  it('a plan with no schedule clears the old one; its income is the plan’s yearly figure', () => {
    const d = withOldSchedule(kimDraft());
    delete d.stressTool.settings.targetSchedule;
    const seeded = seedDecisionFromStress(d.stressTool.settings, d.decisionTool.settings);
    expect(seeded.targetSchedule).toBeNull();
    expect(seeded.baseSalary).toBe(24000);
  });
});
