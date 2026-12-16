/**
 * The one market (src/reading/market.js), from 7.15.0 nothing fetched and nothing followed. Until 7.15.0 this file tested
 * the loader of the day's gilt prices and share index and that every page waited for it. A ladder is now priced from one
 * yield on the plan (services/LadderYield.js); the only reader of the old prices is the one-off that finds the yield which
 * keeps a saved plan's cost (services/LadderYieldFromPrices.js).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadMarket, marketStamp, marketLabel, equityNow } from '../../src/reading/market.js';
import { LADDER_YIELD_ASSUMPTION } from '../../src/services/LadderYield.js';

describe('the market: nothing fetched', () => {
  it('loading fetches nothing and the stamp says the ladder is priced from the assumption, with its date', async () => {
    let asked = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => { asked++; return { ok: false }; };
    try {
      const m = await loadMarket({ folder: 'https://site/data/' });
      expect(m).toEqual({ gilts: { source: 'assumption', asOf: LADDER_YIELD_ASSUMPTION.asOf }, equity: null });
    } finally { globalThis.fetch = realFetch; }
    expect(asked).toBe(0);
    expect(marketStamp().gilts.source).toBe('assumption');
    expect(equityNow()).toBeNull();
  });
  it('one label for both views: one yield, not gilt prices, and the date the assumption was set', () => {
    expect(marketLabel(marketStamp())).toBe('Ladders are priced from one yield, not from gilt prices: the plan’s own, else our assumption, set by hand on 10 December 2026.');
    // with the engine's plan: its yield and where it came from
    expect(marketLabel(marketStamp({ ladderYield: 0.02, ladderYieldFrom: 'assumption' }))).toBe('Ladders priced from one yield, 2.0% a year above inflation: our assumption, set by hand on 10 December 2026. You can change it in Settings.');
    expect(marketLabel(marketStamp({ ladderYield: 0.0125, ladderYieldFrom: 'plan' }))).toBe('Ladders priced from one yield, 1.3% a year above inflation: your plan’s own. You can change it in Settings.');
    expect(marketLabel(marketStamp({ ladderYield: 0.0181, ladderYieldFrom: 'cost' }))).toMatch(/^Ladders priced from one yield, 1\.8% a year above inflation: the one that keeps your saved plan’s ladder at what it cost\./);
    expect(marketLabel(null)).toBe('');
  });
  it('the nightly job that fetched prices is gone', () => {
    expect(existsSync('.github/workflows/update-gilt-data.yml')).toBe(false);
  });
});

/** Every source file the site ships (src and the full view's page). */
function shipped(dir = 'src', out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) shipped(p, out);
    else if (/\.(js|jsx|mjs)$/.test(n)) out.push(p);
  }
  return out;
}

describe('one reader of the old gilt prices', () => {
  it('only the yield that keeps a saved plan\'s cost reads a gilt price; the name readers read names only', () => {
    const readers = [...shipped(), 'index.html'].filter((f) => !/src[\\/](services[\\/]EquityIndex\.js|data[\\/].*)$/.test(f))
      .filter((f) => /data\/giltsSnapshot\.js/.test(readFileSync(f, 'utf8')));
    // (7.32.0) services/LadderAtDayPrices.js reads the real-yield curve only (dated), to set the gilts a person holds against
    // the plan's ladder at the day's prices; never a gilt's price
    expect(readers.sort()).toEqual(['src/services/GiltName.js', 'src/services/HoldingsPaste.js', 'src/services/LadderAtDayPrices.js', 'src/services/LadderYieldFromPrices.js', 'src/services/TransitionPlanner.js']);
    expect(readFileSync('src/services/LadderAtDayPrices.js', 'utf8')).not.toMatch(/cleanPrice|indexRatio|\.gilts\b/);
    for (const f of ['src/services/GiltName.js', 'src/services/HoldingsPaste.js']) expect(readFileSync(f, 'utf8')).not.toMatch(/cleanPrice|indexRatio|InflationCurve|realCurve|\.level\b/);
  });
  it('no page or worker fetches a price file', () => {
    const fetchers = [...shipped(), 'index.html'].filter((f) => /fetch\([^)]*(gilts|equity)\.json/.test(readFileSync(f, 'utf8')));
    expect(fetchers).toEqual([]);
  });
});
