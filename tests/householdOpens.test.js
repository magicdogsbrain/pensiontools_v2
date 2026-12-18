/**
 * The Household tab says the month a pension opens (the note list, E): once for each of the two whose pension opens after the
 * household's first year, in the one pieces' words (PensionAge.pensionOpensPieces / pensionOpensSentence, through
 * HouseholdDraw.pensionOpensNote); words for two when both are under the age; nothing when both are open. Made-up Alex and Sam.
 */
import { describe, it, expect } from 'vitest';
import { pensionOpensNote } from '../src/services/HouseholdDraw.js';
import { pensionLockOf } from '../src/services/PensionLock.js';
import { pensionOpensSentence } from '../src/services/PensionAge.js';
import { verdictSectionHtml } from '../src/ui/householdView.js';
import { getStressSettings } from '../src/storage/StressRepository.js';
import { deriveTiming, taxYearStartOf } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const person = (age, o = {}) => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, currentAge: age, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2040', spWeeklyAmount: 230,
    retired: true, stoppedWork: '2026-03', firstTaxYear: 2026, duration: 35, baseSalary: 24000, equityMin: 100000, bondMin: 50000, cashTarget: 20000, isaBalance: 60000, ...o };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
};
const ALEX = person(53), SAM = person(51), PAT = person(62);

describe('the Household tab: the month a pension opens', () => {
  it('one of the two under the age: their sentence, once, in the one pieces\' words', () => {
    const L = pensionLockOf(ALEX, { now: NOW, fromTaxYear: taxYearStartOf(NOW) });
    expect(L && L.closedMonths).toBeGreaterThan(0);
    const w = pensionOpensNote({ a: ALEX, b: PAT }, NOW);
    expect(w).toBe(pensionOpensSentence({ accessAge: L.accessAge, opensTaxYear: L.opensTaxYear, opensOn: L.opensOn }));
    expect(w).toMatch(/^You can take money from your pension from (\d\d)\. This plan takes it from [A-Z][a-z]+ 20\d\d, the month you reach \1; until then your ISA and savings pay\.$/);
  });
  it('the partner under the age: said of them', () => {
    const w = pensionOpensNote({ a: PAT, b: SAM }, NOW);
    expect(w).toMatch(/^Your partner can take money from their pension from 57\. Their plan takes it from [A-Z][a-z]+ 20\d\d, the month they reach 57; until then the rest of the money pays\.$/);
  });
  it('both under the age: words for two, each month once', () => {
    const w = pensionOpensNote({ a: ALEX, b: SAM }, NOW);
    expect(w).toMatch(/^You can take money from your pension from (\d\d)\. This plan takes it from [A-Z][a-z]+ 20\d\d, the month you reach \1\. Your partner can take money from their pension from 57\. Their plan takes it from [A-Z][a-z]+ 20\d\d, the month they reach 57\. Until each pension opens, the rest of your money pays\.$/);
    expect(w).not.toMatch(/should|must|bridge/i);
  });
  it('both open: nothing', () => {
    expect(pensionOpensNote({ a: PAT, b: person(60) }, NOW)).toBe('');
    expect(pensionOpensNote({ a: null, b: null }, NOW)).toBe('');
  });
  it('the tab draws it once, under when each starts', () => {
    const r = { jointSuccess: 0.9, successA: 0.9, successB: 0.95, runs: 100 };
    const w = pensionOpensNote({ a: ALEX, b: SAM }, NOW);
    const h = verdictSectionHtml({ r, ownName: 'Alex', pName: 'Sam', setA: ALEX, setB: SAM, offsets: { a: 0, b: 0 }, now: NOW, startsNote: 'Starts.', opensNote: w });
    expect(h.match(/id="hhOpensNote"/g) || []).toHaveLength(1);
    expect(h.indexOf('hhOpensNote')).toBeGreaterThan(h.indexOf('hhStartsNote'));
    expect(h).toContain(w.replace(/’/g, '’'));
    expect(verdictSectionHtml({ r, ownName: 'Alex', pName: 'Sam', setA: ALEX, setB: SAM, offsets: { a: 0, b: 0 }, now: NOW, opensNote: '' })).not.toContain('hhOpensNote');
  });
});
