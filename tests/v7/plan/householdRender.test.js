/**
 * "Your household": every box of the step (src/answers/plan/schema.js HOUSEHOLD_FIELDS) has its words and a sentence for every problem.
 */
import { describe, it, expect } from 'vitest';
import { HOUSEHOLD } from '../../../src/v7/copy/household.js';
import { HOUSEHOLD_FIELDS } from '../../../src/answers/plan/schema.js';


describe('one budget for the household, and who pays', () => {
  it('every box of the step has words and a sentence for every problem', () => {
    for (const f of HOUSEHOLD_FIELDS) {
      if (f.path === 'link.choice') continue;
      const words = f.path.startsWith('budget.') ? HOUSEHOLD.whoPays.fields[f.path.split('.')[1]] : HOUSEHOLD.fields[f.path];
      expect(words && words.label, f.path).toBeTruthy();
      const errors = f.path.startsWith('budget.') ? HOUSEHOLD.whoPays.errors[f.path.split('.')[1]] : HOUSEHOLD.errors[f.path];
      expect(errors, f.path).toBeTruthy();
      // a box that may be left blank (survivor.spPassed, 7.21.0) has no "required" sentence
      for (const id of f.type === 'choice' ? ['notAnOption'] : [...(f.required || f.path === 'need.amount' || f.path === 'care.cost' || f.when ? ['required'] : []), 'notANumber', 'tooLow', 'tooHigh']) expect(errors[id], `${f.path}.${id}`).toBeTypeOf('string');
    }
  });
});
