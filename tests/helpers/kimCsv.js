/**
 * Kim's platform export (tests/helpers/kimHeld.js), built by rule from the lines of the list: the shape a platform's export
 * has — each gilt's SEDOL written inside its name, no coupon in an index-linked gilt's name and the Ticker column empty; a
 * fixed-interest gilt with its coupon and date; one company's shares and a tracker named with an exchange's ticker; the cash
 * with its amount in Quantity and Value. Every name and ticker of a share is invented. No test runner needed (the browser spec
 * reads it too).
 */
import bundled from '../../src/data/giltsSnapshot.js';

const sedolOf = (g) => g.isin.slice(4, 11);
const money = (v) => Math.round(v * 100) / 100;

/** One company's shares in the pension (invented names and tickers), a tracker of a crypto coin, and the ISA's one company. */
export const KIM_SHARES = Object.freeze([
  { name: 'Northwind Robotics Inc', exchange: 'NASDAQ', ticker: 'ZZNW', units: 140, price: 61.2 },
  { name: 'Larkspur Foods plc', exchange: 'LSE', ticker: 'ZZLK', units: 3100, price: 2.48 },
  { name: 'Quillon Software Inc', exchange: 'NYSE', ticker: 'ZZQL', units: 55, price: 118.4 },
  { name: 'Harbourgate Energy plc', exchange: 'LSE', ticker: 'ZZHB', units: 1900, price: 3.06 }
]);
export const KIM_TRACKER = Object.freeze({ name: 'Brightcoin Physical ETP GBP', exchange: 'LSE', ticker: 'ZZBC', units: 260, price: 11.35 });
export const KIM_ISA_SHARE = Object.freeze({ name: 'Ottercliff Telecom plc', exchange: 'LSE', ticker: 'ZZOT' });

const HEADER = 'Investment,Quantity,Price,Value (£),Cost (£),Change (£),Change (%),Price +/- today (%),Valuation currency,Market currency,Exchange rate,Date,Time,Portfolio,Ticker';
const ddmmyy = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4);
const ddmmyyyy = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
/** A coupon as the platform writes it: 3.75%, 0.125%. */
const couponWords = (c) => String(+(+c).toFixed(3)) + '%';

/** The platform's export of the pension's lines (Kim's list, SIPP lines), in that shape. */
export function kimCsvOf(lines) {
  const row = (name, qty, price, value, ticker = '') => {
    const cost = money(value * 0.97), change = money(value - cost);
    return [name, qty, price, money(value).toFixed(2), cost.toFixed(2), change.toFixed(2), (change / cost * 100).toFixed(2), '0.12', 'GBP', 'GBP', '1', '02/12/2026', '16:31', 'SIPP', ticker].join(',');
  };
  const out = [HEADER];
  for (const l of lines) {
    if (l.kind === 'gilt') {
      const g = bundled.gilts.find((x) => sedolOf(x) === l.sedol);
      const name = g.type === 'conventional' ? 'HM TREASURY GILT ' + couponWords(g.coupon) + ' (' + ddmmyy(g.maturity) + ') (SEDOL:' + l.sedol + ')' : 'UK(GOVT OF) IDX/LKD SNR ' + ddmmyyyy(g.maturity) + ' GBP (SEDOL:' + l.sedol + ')';
      out.push(row(name, l.units, (l.value / l.units * 100).toFixed(4), l.value));
    } else if (l.kind === 'cash') out.push(row('Cash GBP', l.value, '1', l.value));
    else out.push(row(l.name + ' (' + [...KIM_SHARES, KIM_TRACKER].find((x) => x.ticker === l.ticker).exchange + ':' + l.ticker + ')', l.units, (l.value / l.units).toFixed(4), l.value));
  }
  return out.join('\n');
}

