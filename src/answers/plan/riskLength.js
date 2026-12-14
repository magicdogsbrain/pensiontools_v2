/**
 * "How much risk for how long" (7.22.0): the plan's own test (the one test: stressTestStrategy on planFor of the plan's
 * effective settings) run again with only two things changed — the share of the pension in shares while drawing, and the
 * number of years it is drawn for. Nothing here is a second sum: the settings are the plan's own, re-split; the runs are
 * the one test's; the count is the one the full view's "Will it last?" says under its opening ("If you live to N, the money
 * lasts that long in …": 100 − ruin.mc, every future counted to the plan's last year).
 *
 *   SHARES, LENGTHS                    the grid's rows (share in shares) and columns (years drawn)
 *   shareOf(settings)                  the plan's own share in shares (equity of equity + bonds + cash), 0 with no pots
 *   gridOf(settings, { lived, startAge })   { mixReads, rows: [{ share, own }], cols: [{ years, own }] } — the plan's own
 *                                      share and length added (marked) when they are not on the list; lengths no longer than
 *                                      the years already drawn, or that would run past 105 (the oldest age a plan may run to,
 *                                      Stress tester → Settings), left out; a way that does not read the mix (a ladder, a
 *                                      floor) has one row only, its own (`mixReads` false)
 *   cellSettings(settings, share, years, { own })   the plan's settings with only the share and the length changed
 *
 * The share is changed the way "Which mix lasts best?" changes it (GlidepathService.mixCells): the floors split again from
 * the pot — shares the share asked, the rest in bonds and cash in the plan's own ratio of the two (four to one with
 * neither) — the diversifiers sleeve and the bond tent as the plan has them. The plan's own share is its settings untouched,
 * so its own cell is its own test to the digit. Pure; no clock.
 */
import { PNV_FAMILY } from '../../services/NamedStarts.js';

export const SHARES = Object.freeze([0.2, 0.4, 0.6, 0.8, 1]);
export const LENGTHS = Object.freeze([25, 35, 45]);
/** The longest a plan is run for (PlanNeed.js maxYears: the linker universe and the 150-year windows both cover it). */
export const MOST_YEARS = 45;
/** The oldest age a plan may run to (the planner's "Plan to age" box, 75 to 105). */
export const MOST_AGE = 105;

const n0 = (v) => (Number.isFinite(+v) ? +v : 0);
const potOf = (s) => n0(s.equityMin) + n0(s.bondMin) + n0(s.cashTarget);
/** To the whole percent: two shares the same when they say the same percent. */
const pc = (x) => Math.round(x * 100);

export function shareOf(settings) {
  const s = settings || {};
  const pot = potOf(s);
  return pot > 0 ? n0(s.equityMin) / pot : 0;
}

/** Whether the way reads the mix (only Pots & Valves and Buckets do: a ladder or a floor counts what is left invested as all shares). */
export const mixReads = (settings) => PNV_FAMILY.includes((settings && settings.strategyId) || 'pots-and-valves');

/** The plan's own length (the years its test runs to, from its first year of drawing). */
export const ownLengthOf = (settings) => Math.min(MOST_YEARS, Math.max(1, Math.round(n0(settings && settings.duration) || 35)));

export function gridOf(settings, { lived = 0, startAge = 0 } = {}) {
  const reads = mixReads(settings);
  const own = shareOf(settings);
  const rows = reads ? SHARES.map((share) => ({ share, own: pc(share) === pc(own) })) : [];
  if (!rows.some((r) => r.own)) rows.push({ share: own, own: true });
  rows.sort((a, b) => a.share - b.share);
  const L = ownLengthOf(settings);
  const cols = LENGTHS.map((years) => ({ years, own: years === L }));
  if (!cols.some((c) => c.own)) cols.push({ years: L, own: true });
  cols.sort((a, b) => a.years - b.years);
  return { mixReads: reads, rows, cols: cols.filter((c) => c.own || (c.years > lived && startAge + c.years <= MOST_AGE)) };
}

/**
 * The plan's settings with the share in shares and the years drawn changed, nothing else. `own` (the plan's own share): the
 * floors untouched. Lengths are the plan's whole length from its first year of drawing (settings.duration), as its own is.
 */
export function cellSettings(settings, share, years, { own = false } = {}) {
  const s = settings || {};
  const out = { ...s, duration: Math.round(years) };
  if (own) return out;
  const pot = potOf(s);
  const bond = n0(s.bondMin), cash = n0(s.cashTarget);
  const rest = bond + cash > 0 ? bond / (bond + cash) : 0.8;
  const eq = Math.round(pot * share);
  const b = Math.round((pot - eq) * rest);
  return { ...out, equityMin: eq, bondMin: b, cashTarget: Math.max(0, pot - eq - b) };
}
