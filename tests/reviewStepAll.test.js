/**
 * (7.36.0) The Review's income step is all the income together (the pension with the State Pension and any other income),
 * before and after tax; History's Plan vs actual and Monthly Entry say the month from the pension alone. The Review says
 * which it is, so the two are never read as two figures for one thing. Made-up Alex (tests/helpers/alexPots.js).
 */
import { describe, it, expect } from 'vitest';
import { JO_OPEN } from './helpers/joOneAnswer.js';
import { alexPlan } from './helpers/alexPots.js';
import { reviewPage } from './helpers/joHeld.js';

const SAYS = 'The income step counts all your income together: your pension with the State Pension and any other income. History and Monthly Entry say the month from your pension alone.';

describe('the Review says its income step is all the income together', () => {
  it('Alex, in this tax year\'s money: the line says what the step counts and where the month from the pension is said', async () => {
    const R = await reviewPage(alexPlan(), { now: JO_OPEN, mcRuns: 60, stride: 36 });
    const t = R.text;
    expect(t).toMatch(/this year's income step is £[\d,]+ a month before tax and £[\d,]+ a month after tax/);
    expect(t).toContain(SAYS);
    expect(t.split(SAYS).length - 1).toBe(1);   // said once
  }, 600_000);
});
