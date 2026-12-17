/**
 * (7.36.0, walk D21) A plan document locked in a later plan year says its first step from the age it was locked at, never from
 * the age the plan first began at. Made-up figures only.
 */
import { describe, it, expect } from 'vitest';
import { firstStepText } from '../../src/ui/components/PlanDocumentView.js';

const doc = (o = {}) => ({ steps: [{ fromAge: 58, amount: 27400 }], pots: { asOfPlanYear: 4 }, strategy: { p: { startAge: 62 } }, ...o });

describe('the first step of a document locked in a later plan year', () => {
  it('is said from the age the plan was locked at', () => {
    expect(firstStepText(doc(), [{ beforeTax: 27400 }])).toBe('£27,400 a year before tax, from age 62, when the plan was locked');
    expect(firstStepText(doc(), null)).toBe('£27,400 a year from age 62, when the plan was locked, as locked, counted as if every pound were taxed');
  });
  it('a document locked in its first plan year, as before', () => {
    expect(firstStepText(doc({ pots: { asOfPlanYear: 0 }, strategy: { p: { startAge: 58 } } }), [{ beforeTax: 27400 }])).toBe('£27,400 a year before tax, from age 58');
  });
  it('a later step begun by then: the first step keeps its own age', () => {
    const d = doc({ steps: [{ fromAge: 58, amount: 27400 }, { fromAge: 60, amount: 24000 }] });
    expect(firstStepText(d, [{ beforeTax: 27400 }, { beforeTax: 24000 }])).toBe('£27,400 a year before tax, from age 58');
  });
});
