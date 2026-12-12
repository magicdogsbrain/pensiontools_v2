/**
 * "Assumptions and data" (research/v7/road-to-7.md step 11b, the ledger's strat.assumptions): the figures the planner's
 * Strategies → Assumptions & data page works out (index.html assumptionsPageHtml), as plain data read from the same tables
 * the engines use — the shares' return series and what it averages, the price series, how the futures are made, the cuts,
 * the charges, the ladder's one yield and its date (7.15.0: no gilt list, no prices, no share index followed), the tax bands. The preview's effect (src/v7/effects/assumptions.js) loads this file with import() when the page is opened (7.15.0: it no
 * longer reaches any gilt data). The words are the preview's own (src/v7/copy/assumptions.js). Nothing here is
 * advice: it describes a model.
 *
 *   assumptionsFacts(nowMs) → { app, engine, shares, prices, futures, cuts, charges, ladder, tax, life }
 */
import { EQUITY_RETURNS, INFLATION, SIMULATION_DEFAULTS, DRAWDOWN_DEFAULTS, TAX_DEFAULTS, VERSION } from '../constants.js';
import { ENGINE_VERSION } from '../strategies/version.js';
import { MC_BLOCK_YEARS } from './SimulationEngine.js';
import { DECISION_ASSUMED_CPI } from './InflationModel.js';
import { DEFAULT_CHARGES_PCT } from './Charges.js';
import { LADDER_YIELD_ASSUMPTION } from './LadderYield.js';
import { LIFE_TABLE, HORIZON } from './LongevityModel.js';
import { SUCCESS, LEVELS } from '../answers/shared/rules.js';

/** The world adjustment the planner applies to every year of the US series (its own page: −1.5 percentage points a year). */
export const WORLD_ADJUSTMENT_POINTS = 1.5;

const geo = (vals) => Math.pow(vals.reduce((a, v) => a * (1 + v), 1), 1 / vals.length) - 1;

export function assumptionsFacts(nowMs = Date.now()) {
  const yrs = Object.keys(EQUITY_RETURNS).map(Number).sort((a, b) => a - b);
  const nominal = geo(yrs.map((y) => EQUITY_RETURNS[y]));
  const real = geo(yrs.map((y) => (1 + EQUITY_RETURNS[y]) / (1 + (INFLATION[y] ?? 0.025)) - 1));
  const prices = geo(yrs.map((y) => INFLATION[y] ?? 0.025));
  const worst = yrs.reduce((m, y) => (EQUITY_RETURNS[y] < EQUITY_RETURNS[m] ? y : m), yrs[0]);
  const best = yrs.reduce((m, y) => (EQUITY_RETURNS[y] > EQUITY_RETURNS[m] ? y : m), yrs[0]);
  return {
    app: VERSION, engine: ENGINE_VERSION,
    shares: { from: yrs[0], to: yrs[yrs.length - 1], years: yrs.length, nominal, real, worstYear: worst, worst: EQUITY_RETURNS[worst], bestYear: best, best: EQUITY_RETURNS[best], adjustment: WORLD_ADJUSTMENT_POINTS },
    prices: { mean: prices, monthByMonth: DECISION_ASSUMED_CPI },
    futures: { runs: SIMULATION_DEFAULTS.MONTE_CARLO_RUNS, blockYears: MC_BLOCK_YEARS || 5 },
    cuts: { mult: SIMULATION_DEFAULTS.PROTECTION_MULTIPLIER, months: DRAWDOWN_DEFAULTS.CONSECUTIVE_LIMIT, buffer: DRAWDOWN_DEFAULTS.RECOVERY_BUFFER },
    charges: DEFAULT_CHARGES_PCT,
    ladder: { realYield: LADDER_YIELD_ASSUMPTION.real, cashYield: LADDER_YIELD_ASSUMPTION.cash, asOf: LADDER_YIELD_ASSUMPTION.asOf, source: LADDER_YIELD_ASSUMPTION.source, lastLinkerYear: LADDER_YIELD_ASSUMPTION.lastLinkerYear },
    tax: { pa: TAX_DEFAULTS.PERSONAL_ALLOWANCE, brl: TAX_DEFAULTS.BASIC_RATE_LIMIT, hrl: TAX_DEFAULTS.HIGHER_RATE_LIMIT, taper: TAX_DEFAULTS.PA_TAPER_THRESHOLD },
    // how long the money has to last (7.8.0): the life tables the figures read, the two ages, the levels; `weighted`
    // whether the figures are weighted by them (in the rollback the page is as it was)
    life: {
      edition: LIFE_TABLE.edition, region: LIFE_TABLE.region, published: LIFE_TABLE.published, retrieved: LIFE_TABLE.retrieved, url: LIFE_TABLE.url,
      extendedFrom: 101, tablesVersion: LIFE_TABLE.tablesVersion, levels: { ...LEVELS }, planToShare: HORIZON.planToShare, weightShare: HORIZON.weightShare,
      weighted: SUCCESS.weighted
    }
  };
}
