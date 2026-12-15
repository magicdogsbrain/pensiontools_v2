/**
 * A HOLDING OF THE PERSON'S OWN (the test as held, engine lane): money held in something that is neither world shares, bonds
 * nor cash — gold, one company's shares, something very volatile — described by four figures, never by a name:
 *
 *   { amount, growth, swings, link }
 *     amount  today's money
 *     growth  its real growth a year (after prices), the average of its yearly returns: 0.04 = 4%
 *     swings  the size of its yearly swings: the spread (standard deviation) of its yearly real returns, 0.35 = 35%
 *     link    how far it moves with shares, from −1 to 1 (the correlation of its returns with the share series')
 *   or { amount, preset: 'gold' | 'singleCompany' | 'veryVolatile' } — the preset's three figures (any given figure wins).
 *
 * Pure and in memory: nothing here is stored. It supplies
 *   ownMonthlyPath   a monthly real index for one future (the ladder ways' walker, strategies/GiltRotation.js), linked to
 *                    that future's own monthly share series, and
 *   ownYearlyReturns a real return a year for one future (Pots & Valves and Buckets, services/SimulationEngine.js), linked
 *                    to that future's yearly share return —
 * each from its OWN seeded stream (ownSeed: a seed space no engine stream uses), so no draw any existing run makes moves.
 *
 * The model: each year's real log return is  m + v·(link·z + √(1 − link²)·e),  where z is the share series' own return
 * that year standardised on the whole history (getRtr: its mean and spread), e a draw from the holding's stream, and m, v
 * the log-normal pair whose yearly mean is `growth` and yearly spread `swings` (v² = ln(1 + swings²/(1+growth)²),
 * m = ln(1 + growth) − v²/2). A month takes m/12, its own draw at v/√12, and its share move over the spread of a year's
 * (so its twelve months add up to the year's linked part). Growth and swings of zero give a holding that keeps its value
 * exactly (no draw is read), and an amount of zero is no holding at all (normaliseOwn: null).
 * Stated tolerance (tests/asHeld/ownHolding.test.js): over 1,000 futures the drawn yearly returns' mean is within one
 * percentage point of `growth`, and their spread within 12% of `swings`.
 */
import { getRtr } from '../strategies/ladderEngine.js';
import { seededRng, gaussianRandom } from '../utils/MathUtils.js';
import { SUB_ASSET_PROFILE_DEFAULTS } from './SubAssetModel.js';

/** The day the preset figures were set. */
export const OWN_PRESETS_AS_OF = '2026-12-15';
/** World shares' real growth a year, the yardstick the presets are held under (the share series' own long-run figure). */
export const WORLD_SHARES_REAL_GROWTH = 0.05;
/** The inflation the gold kind's figure before prices is taken down by (the engine's long-run assumption). */
const ASSUMED_CPI = 0.025;
const GOLD = SUB_ASSET_PROFILE_DEFAULTS.gold;

/**
 * Our stated assumptions, one table, cautious: no preset is given more real growth than world shares.
 *   gold           the engine's own gold kind (services/SubAssetModel.js, the shipped calibration): its return before prices
 *                  less 2.5% inflation, its swings, its link to shares
 *   singleCompany  one company's shares: most single companies have done worse than the market as a whole, and they swing
 *                  about twice as much; growth below world shares', swings 35%, half linked to shares
 *   veryVolatile   something whose value can halve or double in a year: growth below world shares' (never above), swings
 *                  75%, loosely linked to shares
 */
export const OWN_PRESETS = Object.freeze({
  gold: Object.freeze({ growth: Math.round((GOLD.nominalReturn - ASSUMED_CPI) * 1000) / 1000, swings: GOLD.vol, link: GOLD.eqCorr,
    basis: 'The engine\'s gold kind: its return before prices less 2.5% inflation, its swings and its link to shares.' }),
  singleCompany: Object.freeze({ growth: 0.04, swings: 0.35, link: 0.5,
    basis: 'One company\'s shares: most have done worse than the market as a whole and swing about twice as much.' }),
  veryVolatile: Object.freeze({ growth: 0.04, swings: 0.75, link: 0.3,
    basis: 'Something that can halve or double in a year: no more growth than world shares, swings of 75%.' })
});

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : d));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A holding made whole: { amount, growth, swings, link }, or null when it holds nothing (amount zero or not a number). */
export function normaliseOwn(h) {
  if (!h || typeof h !== 'object') return null;
  const amount = Math.max(0, num(h.amount));
  if (!(amount > 0)) return null;
  const pre = typeof h.preset === 'string' && Object.prototype.hasOwnProperty.call(OWN_PRESETS, h.preset) ? OWN_PRESETS[h.preset] : null;
  const pick = (k, d) => (h[k] != null && Number.isFinite(num(h[k], NaN)) ? num(h[k]) : pre ? pre[k] : d);
  return { amount, growth: clamp(pick('growth', 0), -0.5, 0.5), swings: clamp(pick('swings', 0), 0, 2), link: clamp(pick('link', 0), -1, 1), ...(pre ? { preset: h.preset } : {}) };
}

/** The yearly log-normal pair of a holding: m (mean log return) and v (its spread). Swings of zero: v = 0, m = ln(1 + growth). */
export function logParamsOf(h) {
  const g = num(h && h.growth), s = Math.max(0, num(h && h.swings));
  if (!(s > 0)) return { m: Math.log(1 + g), v: 0 };
  const v2 = Math.log(1 + (s * s) / ((1 + g) * (1 + g)));
  return { m: Math.log(1 + g) - v2 / 2, v: Math.sqrt(v2) };
}

/** The holding's own stream for future `key` (a Monte Carlo future's index, or HIST_KEY + a history's start month) and holding j. */
export const HIST_KEY = 1_000_000;
export const ownSeed = (key, j = 0, yearly = false) => (yearly ? 1_700_000_029 : 900_000_007) + key * 7919 + j * 104_729;

// The share series' own monthly and yearly real log returns, standardised on the whole history (getRtr: its mean, its spread).
let statsFor = null, stats = null;
export function shareStats() {
  const h = getRtr();
  if (statsFor === h && stats) return stats;
  const mo = [];
  for (let i = 0; i + 1 < h.length; i++) mo.push(Math.log(h[i + 1] / h[i]));
  const yr = [];
  for (let i = 0; i + 12 < h.length; i++) yr.push(Math.log(h[i + 12] / h[i]));
  const meanSd = (a) => { const mu = a.reduce((t, x) => t + x, 0) / a.length; return { mu, sd: Math.sqrt(a.reduce((t, x) => t + (x - mu) ** 2, 0) / (a.length - 1)) }; };
  const m = meanSd(mo), y = meanSd(yr);
  stats = { muM: m.mu, sdM: m.sd, muY: y.mu, sdY: y.sd };
  statsFor = h;
  return stats;
}

/**
 * One future's monthly real index for a holding: length months + 1, starting at 1. `series` is the future's share index and
 * `off` its month 0 (as the walker reads it); a month past the series' end takes the history's average share month.
 * Growth and swings of zero: every month exactly 1 (no draw read).
 */
export function ownMonthlyPath(h, series, off, months, seed) {
  const out = new Array(months + 1);
  out[0] = 1;
  const { m, v } = logParamsOf(h);
  const mm = m / 12;
  if (!(v > 0)) {
    for (let k = 0; k < months; k++) out[k + 1] = mm === 0 ? 1 : out[k] * Math.exp(mm);
    return out;
  }
  const vm = v / Math.sqrt(12);
  const rho = clamp(num(h.link), -1, 1), ind = Math.sqrt(Math.max(0, 1 - rho * rho));
  // The linked part is the month's share move over the spread of a YEAR's share moves: the share series' months are not
  // independent (a month's figure is the month's average price, and markets trend), so twelve of them standardised one by
  // one would swing more over a year than the year itself does, and the holding would grow faster than asked.
  const { muM, sdY } = shareStats();
  const rng = seededRng(seed);
  for (let k = 0; k < months; k++) {
    const i = off + k;
    const x = series && i + 1 < series.length && series[i] > 0 ? Math.log(series[i + 1] / series[i]) : muM;
    const e = gaussianRandom(0, 1, rng);
    out[k + 1] = out[k] * Math.exp(mm + (sdY > 0 ? rho * v * (x - muM) / sdY : 0) + ind * vm * e);
  }
  return out;
}

/**
 * One future's real return a year for a holding (Pots & Valves and Buckets): `years` figures, year y linked to the share
 * series' real return over months off + 12y .. off + 12(y + 1). Growth and swings of zero: every year exactly 0.
 */
export function ownYearlyReturns(h, rtr, off, years, seed) {
  const out = new Array(years);
  const { m, v } = logParamsOf(h);
  if (!(v > 0)) { const r = Math.exp(m) - 1; for (let y = 0; y < years; y++) out[y] = m === 0 ? 0 : r; return out; }
  const rho = clamp(num(h.link), -1, 1), ind = Math.sqrt(Math.max(0, 1 - rho * rho));
  const { muY, sdY } = shareStats();
  const rng = seededRng(seed);
  for (let y = 0; y < years; y++) {
    const a = off + 12 * y, b = a + 12;
    const x = rtr && b < rtr.length && rtr[a] > 0 ? Math.log(rtr[b] / rtr[a]) : muY;
    const z = sdY > 0 ? (x - muY) / sdY : 0;
    const e = gaussianRandom(0, 1, rng);
    out[y] = Math.exp(m + v * (rho * z + ind * e)) - 1;
  }
  return out;
}
