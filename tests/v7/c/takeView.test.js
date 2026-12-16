/**
 * "What if you took this a month?" — C's answer read at the amount being tried (reported from the live site, 16 Nov 2026:
 * the slider moved from the solved amount to a much larger one and only one small line under it changed; the headline, the
 * chance, the run-out ages and what it is made of all stayed at the solved amount, and that line counted futures to an age
 * while the page said a chance — two measures on one page).
 *
 * Now, with the slider (or "Take, a month" under Try a change) on an amount other than the level's:
 *   - the answer block reads for THAT amount, in the page's own measures and words: "Taking £… a month", the chance it lasts
 *     as long as you do with the fixed-age line beside it, what happens if the money runs out, what is left, what it is
 *     made of — every figure the answer's `take` block, worked out on the same futures as the level's amount (D's reading of
 *     what you take: the same chance, the same bad case, the same phases);
 *   - one line under the slider keeps the level's amount in view ("At Balanced you could take about £…") with "Back to £…",
 *     which empties the take box: the slider and the page return to the level's amount;
 *   - the three tiles stay the most you could take at each level; the slider's own line is gone (the block says it); the
 *     line under "Show how long that lasts" says the page's chance, with its fixed-age line beside it;
 *   - Keep asks which amount it keeps: the one being tried, or the level's (7.12.0).
 * At the level's own amount the answer reads as it always has. Fictional figures only (one person, 58, £250,000).
 */
import { describe, it, expect } from 'vitest';
import { answerC } from './_c.js';
import { answerD } from '../d/_d.js';

/** The chance's render rule (tests/v7/render/lastsRule.test.js), on one drawn root: a weighted line never without its fixed-age line. */

/** answer-F1 with `take` typed, the answer worked out for it (100 futures) and current. */

describe('the answer engine: the reading at the amount being tried', () => {

  // (7.12.0, step P: one person's D and C from now both run on the plan keeping them would write: the same reading)
  it('is D\'s reading of what you take: the same chance, bad case, phases and words, from now', () => {
    const d = { you: { age: 68, pot: 300000, taxFreeTaken: 'no' }, savings: 40000, spend: { kind: 'amount', amount: 2400 } };
    const env = { today: '2026-09-30', futures: 100, seed: 0, trace: false };
    const D = answerD(d, env);
    const C = answerC({ household: 'single', you: { age: 68, pot: 300000 }, savings: 40000, start: { kind: 'now' }, risk: 'balanced', charge: 0.5, endAge: D.inputs.endAge, take: 2400 }, env);
    expect(C.take.weighted).toBe(D.chance.weighted);
    expect(C.take.lasted).toBe(D.chance.fixedAge);
    expect(C.take.phases.map((p) => p.takeHome)).toEqual(D.phases.map((p) => p.takeHome));
    for (const [c, dk] of [['takeBad', 'bad'], ['takeFloor', 'floor'], ['takeHowLong', 'howLong'], ['takeHowMuch', 'howMuch'], ['takeLeft', 'left'], ['takeFixed', 'fixed']]) {
      expect(Boolean(C.sentences[c]), c).toBe(Boolean(D.sentences[dk]));
      if (C.sentences[c]) expect(C.sentences[c].text, c).toBe(D.sentences[dk].text);
    }
  }, 120000);
});

