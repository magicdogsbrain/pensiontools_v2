/**
 * Quick questions (7.16.0): five questions with no account and no plan, each the four numbers with six boxes or fewer.
 * Made-up people only (Kim, Pat). The figures are the four numbers' own (tests/v7/plan/fourNumbers.test.js checks those by
 * hand); here, the boxes, what they become, and the words.
 */
import { describe, it, expect } from 'vitest';
import { QUICK, quickInputsOf, quickLead } from '../../../src/ui/quickQuestions.js';
import { QUICK_LIST } from '../../../src/ui/components/LandingPage.js';
import { answerWords, leverWords, oneMoreYearWords, futuresWords, answerHtml } from '../../../src/ui/fourNumbersView.js';
import { setOf, workedFigure } from '../../../src/ui/fourNumbersUi.js';
import { SCHEMA_B } from '../../../src/answers/b/schema.js';
import { checkInputs } from '../../../src/answers/shared/validate.js';

const TODAY = '2026-09-30';

describe('the five quick questions', () => {
  it('each asks six boxes or fewer, and the front page offers the same five', () => {
    expect(QUICK).toHaveLength(5);
    for (const q of QUICK) expect(q.boxes.length).toBeLessThanOrEqual(6);
    expect(QUICK_LIST.map((q) => [q.id, q.title])).toEqual(QUICK.map((q) => [q.id, q.title]));
  });

  it('the boxes become question B\'s inputs: Kim, 40, £50,000, £300 a month, £1,800 a month, in 20 years', () => {
    const q = QUICK.find((x) => x.id === 'retireIn');
    const r = quickInputsOf(q, { age: '40', years: '20', pot: '50,000', payIn: '300', spend: '£1,800' });
    expect(r.ok).toBe(true);
    expect(r.inputs.stop.age).toBe(60);
    expect(r.inputs.you).toMatchObject({ age: 40, pot: 50000, payIn: { kind: 'total', total: 300 } });
    expect(checkInputs(SCHEMA_B, r.inputs, { today: TODAY }).ok).toBe(true);
  });

  it('a box left empty that is needed, or a stop before today, is said under the box and nothing runs', () => {
    const q = QUICK.find((x) => x.id === 'payIn');
    expect(quickInputsOf(q, { age: '50', pot: '', stopAge: '60', spend: '1500' }).errors).toEqual({ pot: 'required' });
    expect(quickInputsOf(q, { age: '50', pot: '1000', stopAge: '45', spend: '1500' }).errors).toEqual({ stopAge: 'notAhead' });
    // optional: nothing paid in now is £0
    const ok = quickInputsOf(q, { age: '50', pot: '1000', stopAge: '60', spend: '1500' });
    expect(ok.ok).toBe(true);
    expect(ok.inputs.you.payIn.total).toBe(0);
  });

  it('"Will it last from here?" takes a stop at today\'s age (stopped already); "When can I stop?" asks no stop at all', () => {
    const lasts = quickInputsOf(QUICK.find((x) => x.id === 'lasts'), { age: '66', pot: '300000', spend: '1500', stopAge: '66' });
    expect(lasts.ok).toBe(true);
    expect(lasts.inputs.stop.age).toBe(66);
    const when = QUICK.find((x) => x.id === 'whenStop');
    expect(when.boxes.map((b) => b.id)).not.toContain('stopAge');
  });
});

describe('the answer in words: one sentence, its range, what would change it', () => {
  const numbers = { ageNow: 45, stopAge: 58, spend: 2000, endAge: 95, payIn: 600, pension: 600, employer: 0, savingsIn: 0, level: 'balanced' };
  it('When can I stop? "You can stop at 58 in 18 futures of 20 … One more year makes it 19."', () => {
    const a = { ask: 'stop', status: 'ok', level: 'balanced', numbers, stop: { age: 58, chance: 0.905, rows: [] }, b: { chance: 0.905 } };
    const w = answerWords(a);
    expect(w.lead).toBe('You can stop at 58 in 18 futures of 20, spending £2,000 a month to 95, paying in £600 a month.');
    const levers = [{ id: 'oneMoreYear', chance: 0.951, delta: 0.046, numbers: { stopAge: 59 } }];
    expect(oneMoreYearWords(a, levers)).toBe('One more year makes it 19.');
    expect(leverWords(levers[0], a)).toBe('One more year of work (stopping at 59): 19 futures of 20 (up 4.6 points).');
    expect(answerHtml(a, levers)).toContain('One more year makes it 19.');
  });

  it('never "you should": every lead tells, with the level beside it', () => {
    const asks = [
      { ask: 'payIn', payIn: { pension: 900, savingsIn: 100, total: 1000, takeHome: 640 } },
      { ask: 'spend', spend: { monthly: 1850 } },
      { ask: 'lasts', lasts: { none: false, typical: 84, worst: 79, worstLasts: false, endAge: 95 } },
      { ask: 'chance' }
    ];
    for (const x of asks) {
      const w = answerWords({ status: 'ok', level: 'careful', numbers, b: { chance: 0.81, potAtStop: { careful: 200000, middling: 300000, good: 450000 } }, ...x });
      expect(w.lead).not.toMatch(/should/i);
      expect(w.lead.length).toBeGreaterThan(20);
      expect(w.range.join(' ')).toMatch(/1 in 10/);
    }
    expect(futuresWords(0.899)).toBe('17 futures of 20');
  });

  it('"How much do I need?" leads with the pot that would be enough, as a range across the levels', () => {
    const a = { ask: 'chance', status: 'ok', level: 'balanced', numbers: { ...numbers, stopAge: 60, spend: 1500 }, b: { chance: 0.4, pots: { careful: 520000, balanced: 455000, bold: 330000 } } };
    expect(quickLead(QUICK.find((x) => x.id === 'howMuch'), a)).toMatch(/^To spend £1,500 a month from 60 to 95, you would need about £455,000 in pensions when you stop at Balanced \(18 futures of 20\): £330,000 at Bold, £520,000 at Careful\./);
  });
});

describe('the Saving tab\'s boxes', () => {
  it('the figure being worked out is never sent; the worked-out figure goes back in its box', () => {
    const typed = { stopAge: 60, spend: 2000, endAge: 95, payIn: 500, level: 'bold', ask: 'payIn' };
    expect(setOf(typed)).toEqual({ stopAge: 60, spend: 2000, endAge: 95, level: 'bold' });
    expect(setOf({ ...typed, ask: 'stop' })).toEqual({ spend: 2000, endAge: 95, payIn: 500, level: 'bold' });
    expect(workedFigure({ ask: 'payIn', payIn: { total: 1234.4 } })).toBe(1234);
    expect(workedFigure({ ask: 'stop', stop: { age: 61 } })).toBe(61);
    expect(workedFigure({ ask: 'chance' })).toBe(null);
  });
});
