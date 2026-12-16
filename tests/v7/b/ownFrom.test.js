/**
 * Your part in pounds, said the way it was typed (7.12.0, the saver brief's P2.8): step 1 of "Am I saving enough?" asks
 * whether the figure is what leaves take-home pay or what lands in the pension, and reads it that way. Fictional figures,
 * worked by hand: £300 leaves take-home pay, the provider adds the basic-rate tax back, so 300 × 1.25 = £375 goes in; with
 * the employer's £250 that is 375 + 250 = £625 a month in all. A part given before 7.12.0 (no way said) still lands as typed:
 * 300 + 250 = £550.
 */
import { describe, it, expect } from 'vitest';
import { payInParts } from '../../../src/answers/shared/payIn.js';
import { SCHEMA_B } from '../../../src/answers/b/schema.js';
import { checkInputs } from '../../../src/answers/shared/validate.js';

describe('your part in pounds, as what leaves take-home pay', () => {
  it('lands × 1.25: £300 from take-home pay is £375 going in, £625 in all with £250 from the employer', () => {
    const p = payInParts({ kind: 'split', own: 300, employer: 250, ownFrom: 'takeHome' });
    expect(p.own).toBe(375);
    expect(p.employer).toBe(250);
    expect(p.total).toBe(625);
  });

  it('a part given before 7.12.0, with no way said, still lands as typed: 300 + 250 = 550', () => {
    expect(payInParts({ kind: 'split', own: 300, employer: 250 }).total).toBe(550);
    expect(payInParts({ kind: 'split', own: 300, employer: 250, ownFrom: 'lands' }).total).toBe(550);
  });

  it('B asks it, inside "your part and your employer\'s", with no default (not answered is what lands)', () => {
    const f = SCHEMA_B.fields.find((x) => x.path === 'you.payIn.ownFrom');
    expect(f).toMatchObject({ type: 'choice', options: ['takeHome', 'lands'], when: { 'you.payIn.kind': 'split' } });
    expect('default' in f).toBe(false);
    const checked = checkInputs(SCHEMA_B, { you: { age: 45, pot: 120000, payIn: { kind: 'split', own: 300, employer: 250 } }, stop: { age: 65 }, spend: { kind: 'amount', amount: 2400 } }, { today: '2026-11-16' });
    expect(checked.inputs.you.payIn.ownFrom).toBeUndefined();
  });

});
