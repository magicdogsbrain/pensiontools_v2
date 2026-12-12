/**
 * The ladder's yield seam (7.15.0). Until 7.15.0 this file tested the list of index-linked gilts, their prices, the gaps
 * between maturities, the curve made from them and the order sheet. The planner no longer holds or follows any gilt or
 * price: what is left answers "the yield k years out" from the one assumption, the same for every k.
 */
import { describe, it, expect } from 'vitest';
import { realYieldForYear, nominalYieldForYear, headlineRealYield, dataProvenance, FLAT_REAL_YIELD_FALLBACK } from '../src/services/LinkerUniverse.js';
import { LADDER_YIELD_ASSUMPTION } from '../src/services/LadderYield.js';
import * as seam from '../src/services/LinkerUniverse.js';

describe('the yield seam: one assumption, no gilt list', () => {
  it('the real yield is the assumption at every distance', () => {
    for (const k of [0, 1, 5, 10, 20, 45, 200]) expect(realYieldForYear(k)).toBe(LADDER_YIELD_ASSUMPTION.real);
    expect(FLAT_REAL_YIELD_FALLBACK).toBe(LADDER_YIELD_ASSUMPTION.real);
    expect(headlineRealYield()).toBe(LADDER_YIELD_ASSUMPTION.real);
  });
  it('the cash yield (a fixed amount) is the cash assumption at every distance, above the real one', () => {
    for (const k of [1, 10, 30]) expect(nominalYieldForYear(k)).toBe(LADDER_YIELD_ASSUMPTION.cash);
    expect(nominalYieldForYear(10)).toBeGreaterThan(realYieldForYear(10));
  });
  it('the provenance says it is an assumption set by hand, with its date, and names no gilt', () => {
    const p = dataProvenance();
    expect(p.assumption).toBe(true);
    expect(p.as_of).toBe(LADDER_YIELD_ASSUMPTION.asOf);
    expect(p.hasCurve).toBe(false);
    expect(p.notice).toMatch(/not a recommendation/);
  });
  it('nothing here lists, prices or overrides gilts any more', () => {
    for (const gone of ['activeLinkers', 'coverage', 'giltsForYear', 'orderSheet', 'setLinkersOverride', 'setLiveGilts', 'isStale']) expect(seam[gone]).toBeUndefined();
  });
});
