/**
 * What the plan's remaining ladder is worth at the day's gilt prices (7.32.0), so that the gilts a person holds can be set
 * against it like for like. A platform shows gilts at the day's price; the plan counts its ladder at the one yield it keeps
 * (services/LadderYield.js). Set against each other, a move in gilt prices alone read as gilts missing (or gilts over), though
 * the ladder pays every pound it was bought to pay.
 *
 * The day's prices are the real-yield curve built into the site with the public list of gilts in issue (data/giltsSnapshot.js:
 * the Bank of England's real spot curve, dated). Each year of the ladder still to come is its need discounted at the curve's
 * yield for the years to the day its rung ends, flat beyond the curve's ends: the same sum the plan uses at its one yield
 * (MovingByClass.planHoldsTodayOf), with the curve's yield in its place.
 *
 *   DAY_CURVE                                 { asOf, source, curve: [{ years, yield }] } — the tool's prices, dated
 *   curveYieldAt(curve, years)                the curve's real yield `years` out (interpolated; flat beyond its ends)
 *   ladderAtDayPricesOf(ladder, lp, todayIso, { curve })
 *       → { value, asOf, source } the plan's rungs after the tax year it is in (`lp.taxYear`), at the curve; null when there is
 *         no curve, no ladder or nothing to come
 *
 * Pure: nothing stored, nothing fetched, no clock (the day is handed in).
 */
import snapshot from '../data/giltsSnapshot.js';
import { discount } from './LadderYield.js';
import { ladderYearsOf } from './MovingByClass.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);

/** The tool's prices: the real spot curve built into the site, and its date. */
export const DAY_CURVE = Object.freeze({
  asOf: snapshot.curve_as_of || snapshot.as_of || null,
  source: snapshot.curve_source || 'the real-yield curve built into the site',
  curve: Object.freeze((snapshot.realCurve || []).filter((x) => x && Number.isFinite(+x.years) && Number.isFinite(+x.yield)).map((x) => Object.freeze({ years: +x.years, yield: +x.yield })).sort((a, b) => a.years - b.years))
});

/** The curve's real yield `years` out: interpolated between its points, flat beyond its ends; null with no curve. */
export function curveYieldAt(curve, years) {
  const c = Array.isArray(curve) ? curve : [];
  if (!c.length) return null;
  const k = num(years);
  if (k <= c[0].years) return c[0].yield;
  if (k >= c[c.length - 1].years) return c[c.length - 1].yield;
  for (let i = 1; i < c.length; i++) {
    if (k <= c[i].years) { const a = c[i - 1], b = c[i]; return a.yield + (b.yield - a.yield) * (k - a.years) / (b.years - a.years); }
  }
  return c[c.length - 1].yield;
}

/**
 * The plan's rungs after the tax year it is in, at the day's prices. `curve` is DAY_CURVE's shape ({ asOf, source, curve }),
 * handed in by a test to move the day's yields; absent, the tool's own.
 */
export function ladderAtDayPricesOf(ladder, lp, todayIso, { curve = DAY_CURVE } = {}) {
  const C = curve && Array.isArray(curve.curve) ? curve.curve : null;
  if (!C || !C.length || !ladder || !lp || !todayIso) return null;
  const Y = num(lp.taxYear);
  const rows = ladderYearsOf(ladder, { todayIso }).filter((r) => r.Y > Y);
  if (!rows.length) return null;
  let value = 0;
  for (const r of rows) value += r.need * discount(curveYieldAt(C, r.yearsAway), r.yearsAway);
  return { value, asOf: curve.asOf || null, source: curve.source || null };
}
