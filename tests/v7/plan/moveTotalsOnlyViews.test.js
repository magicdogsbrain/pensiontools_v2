/**
 * A plan with totals only, Moving (7.12.0, the moving brief D3 and S1 case C, joined at integration): with nothing listed
 * under What you hold, both views say the plan's own pension pays for the buys, with the figure and where it came from, in
 * the same words.
 *
 * Fictional Sam (tests/v7/plan/_samMove.js), Moving, nothing listed. The buys by hand (tests/helpers/samMove.js): TA30
 * 40,000 units £60,000; TB31 £30,000; cash £26,000 + £26,400 = £52,400 (nothing held): £142,400 in all.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { planMoneyOf, effectiveStressSettings } from '../../../src/services/PlanReading.js';
import { sippTodayOf } from '../../../src/services/PotsAtRetirement.js';
import { noon } from './_plans.js';
import { samMovePlan } from './_samMove.js';

const TODAY = '2026-11-16';

describe('Paying for it with nothing listed: the plan\'s own pension, in both views', () => {
  const plan = samMovePlan({ lines: [] });
  plan.accumulationTool = { ...(plan.accumulationTool || {}), history: [], settings: { ...((plan.accumulationTool && plan.accumulationTool.settings) || {}), potNow: null } };
  const ss = effectiveStressSettings(plan, { now: noon(TODAY) });
  const pension = sippTodayOf(ss);

  it('the money is the plan\'s pension total, read as the plan\'s', () => {
    expect(pension).toBeGreaterThan(0);
    expect(planMoneyOf(plan, { now: noon(TODAY) })).toMatchObject({ pension, from: 'plan' });
  });
});
