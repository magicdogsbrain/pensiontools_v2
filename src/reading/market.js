/**
 * The one market (lead4.md R5), from 7.15.0 nothing fetched and nothing followed. Until 7.15.0 every page and worker
 * fetched the day's gilt prices and share index (data/gilts.json, data/equity.json, refreshed by a nightly job). The
 * planner no longer holds or follows any price: a ladder is priced from one yield on the plan (services/LadderYield.js),
 * and nothing reads a share index. The two files stay on the site for one release, for a tab left open across it; nothing
 * new reads them. These calls stay so the pages and workers that make them need not change at once:
 *
 *   loadMarket()      → Promise<stamp>: fetches nothing
 *   marketStamp(p)    → { gilts: { source: 'plan'|'cost'|'assumption', asOf, yield? }, equity: null } — what a ladder is
 *                       priced from: the engine plan's one yield and where it came from, with the assumption's date
 *   marketLabel(stamp) the ONE label both views draw beside a figure with a ladder in it
 *   equityNow()       → null: no share index is followed
 *   forgetMarket()    for the tests: nothing to forget
 */
import { LADDER_YIELD_ASSUMPTION, isYield } from '../services/LadderYield.js';

export { marketFolderOf, marketLabel } from './marketPlain.js';

export function loadMarket() { return Promise.resolve(marketStamp()); }

/**
 * What a ladder is priced from: with the engine's plan `p`, its one yield and where it came from (the plan's own, the one
 * kept from a saved plan's cost, or the assumption); without, the assumption. Always the assumption's date.
 */
export function marketStamp(p = null) {
  const y = p && isYield(p.ladderYield) ? p.ladderYield : null;
  const source = y != null && (p.ladderYieldFrom === 'plan' || p.ladderYieldFrom === 'cost') ? p.ladderYieldFrom : 'assumption';
  return { gilts: { source, asOf: LADDER_YIELD_ASSUMPTION.asOf, ...(y != null ? { yield: y } : {}) }, equity: null };
}

export function equityNow() { return null; }

export function forgetMarket() {}
