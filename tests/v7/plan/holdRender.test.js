/**
 * "What you hold": every box of the step (src/answers/plan/schema.js HOLD_FIELDS) has its words and a sentence for every problem.
 */
import { describe, it, expect } from 'vitest';
import { HOLD } from '../../../src/v7/copy/hold.js';
import { HOLD_FIELDS, HOLD_WRAPPERS } from '../../../src/answers/plan/schema.js';


describe('the words of What you hold', () => {
  it('every box of the step has words and a sentence for every problem', () => {
    for (const f of HOLD_FIELDS) {
      if (f.path === 'remove.index') continue;
      const [block, name] = f.path.split('.');
      const words = block === 'add' ? HOLD.add.fields[name] : HOLD.paste[name === 'text' ? 'label' : 'wrapper'];
      expect(words, f.path).toBeTruthy();
    }
    for (const id of ['required', 'notANumber', 'tooLow', 'tooHigh', 'notAnOption']) expect(HOLD.errors[id]).toBeTypeOf('string');
    for (const w of HOLD_WRAPPERS) { expect(HOLD.wrappers[w]).toBeTypeOf('string'); expect(HOLD.wrapperOf[w]).toBeTypeOf('string'); }
  });
});

