/**
 * The ladder's yield seam (7.15.0). Until 7.15.0 this file held the list of index-linked gilts and their prices and
 * priced each rung on a real-yield curve made from them. The planner no longer holds or follows any gilt or price: a
 * ladder is income by year priced from ONE yield on the plan (services/LadderYield.js). What is left here answers the
 * old questions from that assumption, so a reader that asks "the real yield k years out" gets the same figure for every k.
 * A plan's own yield is read from its settings (LadderYield.ladderYieldsOf), never from here.
 */
import { LADDER_YIELD_ASSUMPTION } from './LadderYield.js';

/** The real yield a ladder is priced on when a plan holds none of its own. */
export const FLAT_REAL_YIELD_FALLBACK = LADDER_YIELD_ASSUMPTION.real;

/** The real (above inflation) yield for a rung k years out: the one assumption, whatever k. */
export function realYieldForYear() { return LADDER_YIELD_ASSUMPTION.real; }

/** The yield in pounds for a fixed amount k years out: the one cash assumption, whatever k. */
export function nominalYieldForYear() { return LADDER_YIELD_ASSUMPTION.cash; }

/** One number for prose. */
export function headlineRealYield() { return LADDER_YIELD_ASSUMPTION.real; }

/** What a ladder is priced from and when, for the words beside a figure: an assumption we set by hand, with its date. */
export function dataProvenance() {
  return {
    assumption: true, as_of: LADDER_YIELD_ASSUMPTION.asOf, curve_as_of: LADDER_YIELD_ASSUMPTION.asOf,
    source: LADDER_YIELD_ASSUMPTION.source, curve_source: 'one yield, set by hand',
    notice: 'An illustration from one yield, not a recommendation to buy or sell any gilt.',
    realYield: LADDER_YIELD_ASSUMPTION.real, cashYield: LADDER_YIELD_ASSUMPTION.cash,
    stale: false, hasCurve: false, curvePoints: 0
  };
}
