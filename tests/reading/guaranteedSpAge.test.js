/**
 * The full view's "Guaranteed:" line marks the State Pension's age only where it says it (index.html, the strategy card and
 * its compact form). The line names every source that comes anyway, State Pension first (strategies/incomeAnyway.js); a
 * State Pension already being paid has no age, so a final-salary pension's "from age 63" after it is never marked as the
 * State Pension's age. Fictional figures only.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { incomeAnywayWords, withSpAgeSaid } from '../../src/strategies/incomeAnyway.js';
import { markWithin } from '../../src/reading/mark.js';

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
// (7.36.0, one clock) the line is said with the plan's State Pension age (incomeAnyway.withSpAgeSaid: a saved date's age on
// its day, "65 and 8 months"), and its age, with its months, is what is marked
const finds = [...html.matchAll(/markWithin\(budEsc\(withSpAgeSaid\(r\.guaranteedToAge, spSaid\)\), \[\[\/(.+?)\/, 'statePension\.age'\]\]\)/g)].map((m) => new RegExp(m[1]));
const markedAges = (text, re) => [...markWithin(text, [[re, 'statePension.age']]).matchAll(/data-fact="statePension\.age"[^>]*>([^<]+)</g)].map((m) => m[1]);

describe('the guaranteed line marks the State Pension age, and only that', () => {
  it('both places in the full view use the same find', () => {
    expect(finds.length).toBe(2);
    expect(finds[0].source).toBe(finds[1].source);
  });
  it('a State Pension still to come: its age is marked', () => {
    const words = incomeAnywayWords({ startAge: 60, yearsToStart: 0, spAnnual: 12000, spStartYear: 7, pnvCfg: { dbAmount: 6000, dbStartYear: 0 } });
    for (const re of finds) expect(markedAges(words, re)).toEqual(['67']);
  });
  it('said with the age on its saved day: the years and months are marked together', () => {
    const words = withSpAgeSaid(incomeAnywayWords({ startAge: 60, yearsToStart: 0, spAnnual: 12000, spStartYear: 6, pnvCfg: {} }), '65 and 8 months');
    expect(words).toContain('State Pension (from age 65 and 8 months)');
    for (const re of finds) expect(markedAges(words, re)).toEqual(['65 and 8 months']);
  });
  it('a State Pension being paid, with a final-salary pension from 63: nothing is marked as the State Pension age', () => {
    const words = incomeAnywayWords({ startAge: 60, yearsToStart: 2, spAnnual: 12000, spPaidNow: true, pnvCfg: { dbAmount: 6000, dbStartYear: 3 } });
    expect(words).toContain('from age 63');
    for (const re of finds) expect(markedAges(words, re)).toEqual([]);
  });
});
