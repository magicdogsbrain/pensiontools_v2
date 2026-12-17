/**
 * The Review's header says the stage the plan's chip says (F1b, item 4). Every person and figure here is made up.
 *
 * Alex, 57, saving, stops at 60 and has locked the plan: inside the years of moving, so the chip beside the plan button says
 * "Moving". The Review's header said "still saving", from its own reading of the placing. It now says the one reader's word
 * (src/reading/timing.js stage), the chip's.
 */
import { describe, it, expect } from 'vitest';
import { stage } from '../src/reading/timing.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { reviewHtml } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';

const now = new Date(2026, 10, 16, 12);
const alex = (retireAge) => ({
  id: 'alex', name: 'Alex', planDetails: { name: 'Alex' },
  stressTool: { settings: { currentAge: 57, currentAgeAsOf: '2026-11-16', retired: false, retireAge, firstTaxYear: 2026 + (retireAge - 57), equityMin: 200000, bondMin: 100000, cashTarget: 20000, baseSalary: 24000, duration: 30 } },
  decisionTool: { settings: { locked: true }, history: [] }, planDocument: { lockedAt: '2026-11-16' }
});
const header = (plan) => {
  const rv = reviewBaseOf(plan, contextFor(plan, { now }), { settings: plan.stressTool.settings });
  return /<h2 class="rv-title">Your plan, reviewed<\/h2><p class="hint">([^<]*)<\/p>/.exec(reviewHtml(rv))[1];
};

describe('one reader for the stage', () => {
  it('inside the years of moving: the chip and the Review both say moving', () => {
    const plan = alex(60);
    expect(stage(plan, { now })).toBe('Moving');
    expect(header(plan)).toMatch(/^Alex · moving · /);
  });
  it('further off: both say saving', () => {
    const plan = alex(67);
    expect(stage(plan, { now })).toBe('Saving');
    expect(header(plan)).toMatch(/^Alex · saving · /);
  });
});
