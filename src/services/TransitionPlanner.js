/**
 * Transition planner — "how do I actually buy it?" (6.8.0)
 *
 * Target = the plan document (the order sheet for a gilt ladder; the year-0 target mix for a pot
 * strategy). Ledger = today's holdings — the plan's `holdings.lines` record (6.12: NOT the Stress tester's
 * fund list, which is a strategy input). This module diffs the two in units and pounds per wrapper, lays
 * the moves out on a dated schedule to the plan start (cash first, near rungs before far ones, sales in
 * tranches, new contributions before sales), and measures progress. It says what to buy and sell; it
 * never places an order. Pure: no DOM, no storage.
 *
 * Time-aware (6.12, corrected 6.13): a ladder target is read against TODAY. A rung whose gilt has matured has
 * paid — it is no longer a target (the ladder buys gilts maturing BEFORE the April their year starts, so the
 * date, not the tax year, is the test). Once the plan is running the cash years' money is being spent as
 * designed, so cash is reported (held vs target) rather than diffed as a move. Rungs the rotation sold are not
 * targets either, and the fund their proceeds bought is kept. Spare SIPP cash and bank cash are never sells.
 */
import { tagPortfolio } from './PortfolioTagger.js';
import { normaliseKeep } from './HoldingsRecord.js';
import { giltOfName, couponOfName, maturityOfName, ilWords } from './GiltName.js';
import { taxYearLabel, taxYearStartOf } from './PlanTiming.js';
import { paymentsLeftOf } from '../reading/paymentsLeft.js';
// the old ledger's gilt list (7.15.0: the planner's screens no longer read the ledger; it goes in the clean-up release)
import bundledGilts from '../data/giltsSnapshot.js';
const activeGiltsFile = () => bundledGilts;
/** The day of the gilt prices a listed gilt is valued at here (giltOfLine): the bundled public list's. */
export const GILT_PRICES_AS_OF = (bundledGilts && bundledGilts.as_of) || null;

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const up = (s) => String(s || '').toUpperCase().trim();
const gbp = (v) => '£' + Math.round(num(v)).toLocaleString('en-GB');
const dateGB = (iso) => { const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z'); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
/**
 * The bands (7.10.0, research/v7/replan-nov-2026.md §6.3): a bucket of a pot plan is held when it is within MOVE_BAND of the
 * pension money in play (counted, not kept), so a few points either way is never a move; DRIFT_BAND is the line the home's
 * information line reads from (Living on it, never a to-do). A rung (and a ladder's cash years) keeps its own check,
 * RUNG_TOLERANCE of what the rung needs: a ladder reads exactly as it did.
 */
export const MOVE_BAND = 0.05;
export const DRIFT_BAND = 0.10;
export const RUNG_TOLERANCE = 0.02;   // a rung within 2% of its target counts as held
/** The four buckets a pension line is read into (PortfolioTagger's). */
export const BUCKET_KEYS = Object.freeze(['shares', 'bonds', 'diversifiers', 'cash']);
const MONEY_MARKET = new Set(['CSH2', 'CASH', 'MMF', 'XSTR', 'ERNS', 'ERNX']);
// The gilts file every figure here is read from: the one market's (LinkerUniverse.activeGiltsFile — the day's file when the
// loader has it, else the copy built in), read afresh whenever the market changes, so a held gilt is priced as the runs price it.
let lists = { file: null };
function giltLists() {
  const file = activeGiltsFile();
  if (lists.file === file) return lists;
  const gilts = (Array.isArray(file && file.gilts) ? file.gilts : []).filter(Boolean);
  lists = {
    file,
    gilts,
    // every TIDM in the gilt universe (6.13.0): codes like TRTQ, T2IL or TR8F fit no ticker pattern
    tidms: new Set(gilts.map((g) => up(g && g.tidm)).filter(Boolean)),
    // gilts that have matured since they were last in issue (7.11.1, scripts/fetch-gilt-data.mjs keeps them a few years): known
    // by their SEDOL or exact name, so a line still on a record is never "cannot tell when it matures" once it has paid
    matured: (Array.isArray(file && file.matured) ? file.matured : []).filter((g) => g && g.maturity),
    // the Bank of England implied inflation curve (spot, by years ahead): what a fixed pound later is worth today
    inflation: (Array.isArray(file && file.boeInflationCurve) ? file.boeInflationCurve : []).filter((p) => p && +p.years > 0 && Number.isFinite(+p.yield)).sort((a, b) => a.years - b.years)
  };
  return lists;
}

/** Is this ledger line a gilt? A TIDM in the one market's gilt list, a ticker shape (TRxx / TGxx / Txx) or a GB00B… ISIN. */
export function isGiltTicker(t) { const u = up(t); return giltLists().tidms.has(u) || /^T[RGNS]?\d{2}[A-Z]?$/.test(u) || /^GB00B/.test(u); }

/** A ledger row → the raw line's subClass and kind (7.6.0): ledgerView's rows keep their shape, so this rides beside them. */
const RAW = new WeakMap();
const rawOf = (h) => (h && RAW.get(h)) || h || {};

/**
 * The bundled gilt a line names (7.6.0), and how it was found. The line's own evidence comes first — its SEDOL, its exact
 * name, then its name's coupon and maturity date (GiltName.giltOfName) — and its code last: a pasted code is often a guess
 * ("T" + the year, and T27, T28, T29 are index-linked gilts' codes), so a code whose gilt the name contradicts (another
 * maturity date, another coupon, index-linked words on a conventional gilt) is not this line's.
 * @returns {{ g: object, by: 'sedol'|'name'|'words'|'code' }|null}
 */
function giltEvidence(h) {
  const t = up(h && h.ticker), s = up(h && h.sedol), n = String((h && h.name) || '').trim();
  const GILT_LIST = giltLists().gilts;
  const bySedol = s && GILT_LIST.find((g) => g.isin && up(g.isin).slice(4, 11) === s);
  if (bySedol) return { g: bySedol, by: 'sedol' };
  const byName = n && GILT_LIST.find((g) => String(g.name || '').trim().toLowerCase() === n.toLowerCase());
  if (byName) return { g: byName, by: 'name' };
  const byWords = giltOfName(n);
  // the gilt the words name, as the one market lists it today (its price and index ratio), when it is still listed there
  if (byWords) return { g: (byWords.isin && GILT_LIST.find((g) => g.isin && up(g.isin) === up(byWords.isin))) || byWords, by: 'words' };
  const byCode = t && GILT_LIST.find((g) => up(g.tidm) === t);
  if (byCode && !codeContradicted(byCode, n)) return { g: byCode, by: 'code' };
  return null;
}
function codeContradicted(g, name) {
  const date = maturityOfName(name);
  if (date && String(g.maturity || '').slice(0, 10) !== date) return true;
  const c = couponOfName(name);
  if (c != null && Number.isFinite(+g.coupon) && Math.abs(+g.coupon - c) >= 0.0005) return true;
  return ilWords(name) && g.type === 'conventional';
}
/** The gilt a line names, as the one market lists it (7.6.0): by its SEDOL, its exact name, its name's coupon and date, then its code; null when none. */
export function giltOfLine(h) { const e = giltEvidence(h); return e ? e.g : null; }

/**
 * When a gilt line matures (7.11.1), never guessed: the bundled gilt its own evidence names (its SEDOL, its name, its name's
 * coupon and date, then its code), else the full date its name gives; null when neither — a year alone ("Treasury 2029", a
 * code like "T29") is not a maturity date.
 */
export function giltMaturityOf(h) {
  const g = giltOfLine(h);
  if (g && g.maturity) return String(g.maturity).slice(0, 10);
  const byName = maturityOfName(h && h.name);
  if (byName) return byName;
  // a gilt no longer in issue (it has matured): by its SEDOL or its exact name in the list of those matured lately
  const s = up(h && h.sedol), n = String((h && h.name) || '').trim().toLowerCase();
  const GILT_MATURED = giltLists().matured;
  const m = (s && GILT_MATURED.find((x) => x.isin && up(x.isin).slice(4, 11) === s)) || (n && GILT_MATURED.find((x) => String(x.name || '').trim().toLowerCase() === n));
  return m ? String(m.maturity).slice(0, 10) : null;
}

/**
 * A line whose own evidence (its SEDOL, its exact name, or its name's coupon and date — not a code, which is often a guess)
 * names a gilt maturing on another day than this rung's, or whose name gives another maturity date (7.11.1): another gilt,
 * never this rung's, whatever its year. Its code or SEDOL being the rung's says it is the rung. A line that cannot be told,
 * or a rung with no maturity date, reads as before.
 */
function namesAnotherGilt(h, t) {
  const at = t && t.matures ? String(t.matures).slice(0, 10) : null;
  if (!at) return false;
  const date = maturityOfName(h && h.name);
  if (date && date !== at) return true;
  const e = giltEvidence(h);
  if (!e || e.by === 'code' || !e.g.maturity) return false;
  const sedolOf = (g) => (g && g.isin ? up(g.isin).slice(4, 11) : '');
  if ((t.ticker && up(e.g.tidm) === up(t.ticker)) || (t.sedol && sedolOf(e.g) === up(t.sedol))) return false;
  return String(e.g.maturity).slice(0, 10) !== at;
}

/** A rung of the ladder in a diff's lists (7.11.1): a gilt target with its tax years — never a line outside the plan. */
export const isRungRow = (x) => !!x && x.kind === 'gilt' && Array.isArray(x.taxYears);

/**
 * The units a rung's order buys (7.11.1): its nominal; an order that carries none (priced without an index ratio) is sized
 * from what it pays and its index ratio, as the ladder sizes it (to the £100 above); 0 when neither is known.
 */
function rungUnitsOf(o) {
  const n = Math.round(num(o && o.nominal));
  if (n > 0) return n;
  const pays = num(o && o.pays), ir = num(o && o.indexRatio);
  return pays > 0 && ir > 0 ? Math.ceil(pays / ir / 100) * 100 : 0;
}

/**
 * What a gilt line's own evidence says it is (7.6.0): true — conventional (fixed pay); false — index-linked; null — it cannot
 * be told (a typed name with no coupon or date, a code the bundled list does not know). Index-linked words in the name win.
 */
export function conventionalEvidence(h) {
  if (ilWords(h && h.name)) return false;
  const e = giltEvidence(h);
  return e ? e.g.type === 'conventional' : null;
}
/**
 * Never matched to an index-linked rung by its year or a guessed code (7.6.0): a line known to be conventional — by its
 * evidence, or, when that cannot tell, placed as long (conventional) gilts. A line that cannot be told keeps the old reading.
 */
function knownConventional(h) {
  const e = conventionalEvidence(h);
  return e === true || (e === null && rawOf(h).subClass === 'longGilts');
}
/** Known conventional by the line's own words or SEDOL — not by its code alone: a code the plan itself names as a rung is that rung. */
function conventionalByOwnWords(h) {
  if (ilWords(h && h.name)) return false;
  const e = giltEvidence(h);
  return !!e && e.by !== 'code' && e.g.type === 'conventional';
}
/** Priced as a conventional gilt when kept to stand in (7.6.0): its evidence; else how it was placed; else a gilt named as a Treasury or gilt. */
function isConventional(h) {
  if (ilWords(h && h.name)) return false;
  const e = giltEvidence(h);
  if (e && e.by !== 'code') return e.g.type === 'conventional';
  const r = rawOf(h);
  if (r.subClass === 'longGilts') return true;
  if (r.subClass === 'indexLinked') return false;
  if (e) return e.g.type === 'conventional';
  return !!(h && (h.gilt || r.kind === 'gilt')) && /treasury|gilt/i.test(String(h.name || ''));
}

/**
 * Months of the tax year still to come on `today`, this one included (November: November to March, 5; 1–5 April: 1): the one
 * count (src/reading/paymentsLeft.js), from a record's month where the plan's records (`records`, the Decision history) hold one
 * made with "this month's payment has already been made".
 */
export function monthsLeftInTaxYear(today, records = null) {
  const d = today instanceof Date ? today : new Date(String(today).slice(0, 10) + 'T12:00:00');
  return paymentsLeftOf(taxYearStartOf(d), d, records);
}

const INFLATION_FALLBACK = 0.03;
/** The yearly inflation the one market's curve implies to `years` ahead (the nearest point before its start or after its end; in between, read along it). */
export function inflationTo(years) {
  const INFLATION = giltLists().inflation;
  if (!INFLATION.length) return INFLATION_FALLBACK;
  if (years <= INFLATION[0].years) return +INFLATION[0].yield;
  const last = INFLATION[INFLATION.length - 1];
  if (years >= last.years) return +last.yield;
  const i = INFLATION.findIndex((p) => p.years >= years);
  const a = INFLATION[i - 1], b = INFLATION[i];
  return +a.yield + (+b.yield - +a.yield) * (years - a.years) / (b.years - a.years);
}
/** A fixed amount paid on `when`, in today's money: less the inflation the curve implies between today and then. */
export function inTodaysMoney(amount, when, today) {
  if (!(when instanceof Date) || !(today instanceof Date) || Number.isNaN(when.getTime()) || Number.isNaN(today.getTime())) return amount;
  const years = (when.getTime() - today.getTime()) / (365.25 * 24 * 3600 * 1000);
  if (!(years > 0)) return amount;
  return amount / Math.pow(1 + inflationTo(years), years);
}

/**
 * What a line kept to stand in for the plan's money pays (7.6.0), never priced as something it is not:
 *   a conventional gilt — its nominal (the units) at maturity plus the coupons still to come: a fixed amount that does not
 *     rise with prices (`fixed`); the nominal is read from the value at the one market's price when no units are recorded.
 *     `real` is that amount in today's money (the plan's needs are in today's money): less the inflation the one market's curve
 *     implies to its maturity date — or, with none known, to the April of the first tax year it stands in for (`from`);
 *   an index-linked gilt — its nominal times today's index ratio (it rises with prices);
 *   anything else — its value today (it can change).
 * A conventional gilt also says what it pays on the day it matures (`atMaturity`: the nominal and the last coupon) and the
 * interest that comes before that day (`before`, on `couponDates`): `amount` is the two together, never all "on" one day.
 * @returns {{ amount: number, real: number, payKind: 'conventional'|'indexLinked'|'value', fixed: boolean, matures: string|null, coupon: number|null, nominal: number|null, atMaturity?: number, before?: number, couponDates?: string[] }}
 */
export function standInPays(h, { today = null, from = null, schedule = false } = {}) {
  const g = giltOfLine(h);
  const units = num(h && h.units) > 0 ? num(h.units) : null;
  const value = num(h && h.value);
  const now = today instanceof Date && !Number.isNaN(today.getTime()) ? today : null;
  if (isConventional(h)) {
    const gc = g && g.type === 'conventional' ? g : null;
    const nominal = units != null ? units : (gc && num(gc.cleanPrice) > 0 ? value / (num(gc.cleanPrice) / 100) : value);
    const coupon = gc && Number.isFinite(+gc.coupon) ? +gc.coupon : null;
    const matures = gc && gc.maturity ? String(gc.maturity).slice(0, 10) : (maturityOfName(h && h.name) || null);
    // coupons still to come: every six months back from maturity, while after today; with no day to read against, the last one
    const { couponsLeft, couponDates } = couponsStillToCome(matures, now);
    const each = coupon ? nominal * coupon / 200 : 0;
    const amount = nominal + each * couponsLeft;
    // what it pays on the day it matures (the nominal and the last coupon), and the interest that comes before that day
    const atMaturity = nominal + each, before = each * couponDates.length;
    const when = matures ? new Date(matures + 'T12:00:00') : (+from > 2000 ? new Date(+from, 3, 6, 12) : null);
    const real = now && when ? inTodaysMoney(amount, when, now) : amount;
    // (holdings as held) each payment still to come, in today's money: a fixed pound paid later is worth less today
    const real1 = (a, on) => (now ? inTodaysMoney(a, new Date(on + 'T12:00:00'), now) : a);
    const payments = schedule && matures ? scheduleOf(matures, couponDates, each, nominal, real1) : null;
    return { amount: Math.round(amount), real: Math.round(real), payKind: 'conventional', fixed: true, matures, coupon, nominal: Math.round(nominal),
      atMaturity: Math.round(atMaturity), before: Math.round(before), couponDates, ...(payments ? { payments } : {}) };
  }
  const il = ilWords(h && h.name) || (!!g && g.type !== 'conventional');
  // the index ratio is a ratio (1.4…): a rung of N units pays N × the ratio (the ladder sizes its nominal so)
  if (il && units != null && g && g.type !== 'conventional' && num(g.indexRatio) > 0) {
    const a = Math.round(units * num(g.indexRatio));
    const matures = g.maturity ? String(g.maturity).slice(0, 10) : null;
    // (holdings as held) its interest rises with prices too: each coupon is the nominal × the coupon × today's index ratio
    let payments = null;
    if (schedule && matures) {
      const { couponDates } = couponsStillToCome(matures, now);
      const each = Number.isFinite(+g.coupon) ? units * +g.coupon / 200 * num(g.indexRatio) : 0;
      payments = scheduleOf(matures, couponDates, each, units * num(g.indexRatio), (x) => x);
    }
    return { amount: a, real: a, payKind: 'indexLinked', fixed: false, matures, coupon: null, nominal: Math.round(units), ...(payments ? { payments } : {}) };
  }
  return { amount: Math.round(value), real: Math.round(value), payKind: 'value', fixed: false, matures: g && g.maturity ? String(g.maturity).slice(0, 10) : null, coupon: null, nominal: null };
}

/**
 * The coupons of a gilt still to come on `now`: every six months back from the day it matures, while after `now`.
 * `couponsLeft` counts the one paid with the nominal (at least one, even on a line kept past maturity); `couponDates` are those
 * BEFORE the day it matures (7.12.0, walks3 W5-M2), oldest first. With no day to read against, the last one alone.
 */
function couponsStillToCome(matures, now) {
  const couponDates = [];
  if (!matures || !now) return { couponsLeft: 1, couponDates };
  const [y, m, d] = matures.split('-').map(Number);
  let couponsLeft = 0;
  for (let k = 0; k < 200; k++) {
    const at = Date.UTC(y, m - 1 - 6 * k, d); if (at <= now.getTime()) break; couponsLeft++;
    if (k > 0) couponDates.unshift(new Date(at).toISOString().slice(0, 10));
  }
  return { couponsLeft: Math.max(1, couponsLeft), couponDates };
}

/**
 * (holdings as held) Each payment still to come, oldest first: { on, kind: 'interest'|'redeemed', amount } — `amount` in today's
 * money (`real(pounds, on)`). The coupon paid on the day it matures is interest; the nominal repaid that day is the redemption.
 */
function scheduleOf(matures, couponDates, each, redemption, real) {
  const out = couponDates.map((on) => ({ on, kind: 'interest', amount: real(each, on) }));
  if (each > 0) out.push({ on: matures, kind: 'interest', amount: real(each, matures) });
  out.push({ on: matures, kind: 'redeemed', amount: real(redemption, matures) });
  return out.filter((p) => p.amount > 0);
}

/**
 * What the plan needs each tax year (7.6.0), from the document: { [Y]: { need, cost, from } } — `need` the year's money in
 * today's pounds (what the plan pays out, less the State Pension), `cost` what a cash year's money cost to set aside, `from`
 * 'cash', a rung's TIDM, or 'none'. Empty when the document carries no years.
 */
export function yearNeedsOf(doc) {
  const plan = doc && doc.strategy && doc.strategy.r && doc.strategy.r.plan;
  const out = {};
  for (const y of (plan && Array.isArray(plan.years) ? plan.years : [])) if (y && +y.Y > 2000) out[+y.Y] = { need: num(y.need), cost: y.cost != null ? num(y.cost) : null, from: y.from || null, ...(+y.months > 0 && +y.months < 12 ? { months: Math.round(+y.months) } : {}) };
  return out;
}

/**
 * The share of a tax year's need still to come with `monthsLeft` months of it left: the need is for the months the year pays
 * (twelve, or the `months` a ladder's part first year holds, GiltLadderPlan), so its months still to come are that need at its
 * monthly rate (need ÷ its months, as LadderPosition's rateOf), never over twelve twice over. 1 when every month is to come.
 */
export const shareStillToCome = (entry, monthsLeft) => {
  const m = entry && +entry.months > 0 && +entry.months < 12 ? +entry.months : 12;
  return Math.max(0, Math.min(1, (+monthsLeft || 0) / m));
};

/** The per-year needs a diff reads: the document's when given, else worked from the target (a rung's pay split over its years; a cash year's cost). */
function needsFrom(target, given) {
  if (given && typeof given === 'object' && Object.keys(given).length) return given;
  const out = {};
  for (const t of [...(target.paid || []), ...(target.sold || []), ...(target.lines || [])]) {
    const ys = Array.isArray(t.taxYears) ? t.taxYears : [];
    for (const Y of ys) out[+Y] = { need: num(t.pays) / ys.length, cost: null, from: t.ticker || 'gilt' };
  }
  const c = target.cash;
  if (c && Array.isArray(c.yearsLeft) && Array.isArray(c.breakdown) && c.breakdown.length === c.yearsLeft.length) c.yearsLeft.forEach((Y, i) => { out[+Y] = { need: num(c.breakdown[i].amount), cost: num(c.breakdown[i].amount), from: 'cash' }; });
  return out;
}

/** The plan's first tax year: the plan object's own anchor, else the document's timing, else the earliest year it funds. */
function planStartYear(d, plan) {
  if (+plan?.firstTaxYear > 0) return +plan.firstTaxYear;
  if (+d.timing?.firstTaxYear > 0) return +d.timing.firstTaxYear;
  if (+d.assumptions?.firstTaxYear > 0) return +d.assumptions.firstTaxYear;
  const ys = [...(Array.isArray(plan?.cashYears) ? plan.cashYears.map((c) => +c.Y) : []), ...(Array.isArray(plan?.orders) ? plan.orders.flatMap((o) => (Array.isArray(o.taxYears) ? o.taxYears.map(Number) : [])) : [])].filter((y) => y > 2000);
  return ys.length ? Math.min(...ys) : null;
}

/**
 * Is the plan running on `today`? From 6 April of its first tax year — or, for someone retiring later in
 * that year, from the retirement month the document carries (`timing.startMonth`, 'YYYY-MM').
 */
export function planRunning(doc, today = new Date()) {
  const d = doc || {};
  const plan = d.strategy?.r?.plan;
  const fty = planStartYear(d, plan);
  if (!(fty > 0)) return false;
  if (taxYearStartOf(today) < fty) return false;
  const sm = d.timing?.startMonth;
  if (typeof sm === 'string' && /^\d{4}-\d{2}$/.test(sm)) {
    const nowKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
    return nowKey >= sm;
  }
  return true;
}

/**
 * The plan's target holdings, from the plan document, as of `today`.
 * @param {object} doc      the plan document
 * @param {{ today?: Date, params?: object|null }} o   `params` — the LIVE strategy params when the shell has them: the
 *   document is a lock-time snapshot, so a rotation fired afterwards (its `borrowedFloor`) is only on the live settings.
 * @returns {{ kind: 'ladder'|'buckets'|'none', lines: [], paid: [], sold: [], rotated: boolean,
 *   cash: { value, spending, yearsLeft, breakdown }|null, running: boolean, thisTaxYear: number, firstTaxYear: number|null, note }}
 *   `paid` = rungs whose gilt has matured (no longer targets). `sold` = rungs the rotation sold (no longer targets;
 *   `rotated` says the equity fund it bought is the plan now). `cash.spending` = true once the plan is running: the cash
 *   years are being spent, so the value is what the years still ahead need, for information.
 */
export function targetHoldings(doc, { today = new Date(), params = null } = {}) {
  const d = doc || {};
  const plan = d.strategy?.r?.plan;
  const thisTY = taxYearStartOf(today);
  if (d.strategy?.contract && plan && Array.isArray(plan.orders)) {
    const firstTaxYear = planStartYear(d, plan);
    const running = planRunning(d, today);
    const toLine = (o) => ({
      key: 'gilt:' + up(o.tidm || o.sedol || o.name), wrapper: 'SIPP', kind: 'gilt',
      label: o.name, ticker: up(o.tidm), sedol: o.sedol || null, matures: o.matures || null,
      units: rungUnitsOf(o), cost: Math.round(num(o.cost)), pays: Math.round(num(o.pays)),
      taxYears: Array.isArray(o.taxYears) ? o.taxYears.slice() : [], cleanPrice: num(o.cleanPrice) || null, indexRatio: num(o.indexRatio) || null
    });
    // A gilt that pays nothing is not a target (6.11.3): its years are covered by a lump sum expected later or other income.
    const paying = plan.orders.filter((o) => num(o.pays) > 0);
    // A rung retires once its gilt has MATURED (6.13.0): the ladder buys gilts maturing before the April their tax year
    // starts, so from redemption to that 6 April the money is cash, not a rung to hold — the old "every tax year passed"
    // rule kept a redeemed gilt as a target for up to a year. No maturity date → paid once every year it funds has passed.
    const isPaid = (o) => { const m = o.matures ? Date.parse(o.matures) : NaN; return Number.isFinite(m) ? m < today.getTime() : (Array.isArray(o.taxYears) && o.taxYears.length > 0 && o.taxYears.every((Y) => +Y < thisTY)); };
    // Rungs the rotation sold are not targets either: the borrowed floor (live params first — the document is a snapshot
    // — then the document's params or its rotation record) lists their TIDMs; the proceeds bought the equity fund.
    const bf = (params && params.borrowedFloor) || d.strategy?.params?.borrowedFloor || d.rotation?.borrowedFloor || null;
    const soldTidms = new Set(bf && Array.isArray(bf.tidms) ? bf.tidms.map(up).filter(Boolean) : []);
    const isSold = (o) => soldTidms.has(up(o.tidm));
    const live = paying.filter((o) => !isSold(o));
    const lines = live.filter((o) => !isPaid(o)).map(toLine);
    const paid = live.filter(isPaid).map(toLine);
    const sold = paying.filter(isSold).map(toLine);
    const rotated = !!bf;
    const cashYears = Array.isArray(plan.cashYears) ? plan.cashYears : [];
    const yearsLeft = cashYears.filter((c) => +c.Y >= thisTY).map((c) => +c.Y);
    // The cash to hold is the cash YEARS' money (7.4.2: a ladder's only cash): their costs when the plan carries them. A
    // document written before them is read from plan.cash — less the extra cash an older document set aside beside the
    // cash years (its `assumptions.bridgeCash`), which is no target: nobody retired has months before their plan.
    const oldExtra = Math.max(0, num(d.assumptions?.bridgeCash ?? d.strategy?.params?.bridgeCash));
    const cyCost = cashYears.reduce((s, c) => s + num(c.cost), 0);
    const cashYearsMoney = cyCost > 0 ? cyCost : Math.max(0, num(plan.cash) - oldExtra);
    // While running, the cash target is what the cash years still ahead need (the current one in full — part of it
    // is already spent, which is exactly why this is information and not a move). From `years` when the plan carries
    // them, else the cash years' money pro-rated by the years left.
    let cashValue = Math.round(cashYearsMoney);
    if (running) {
      if (Array.isArray(plan.years) && plan.years.length) cashValue = Math.round(plan.years.filter((y) => y.from === 'cash' && +y.Y >= thisTY).reduce((t, y) => t + num(y.need), 0));
      else if (cashYears.length) cashValue = Math.round(cashYearsMoney * yearsLeft.length / cashYears.length);
    }
    // A plain breakdown of the cash to hold now, row by row, for the page to show as a small table (6.13.3).
    const breakdown = [];
    for (const c of cashYears) {
      if (running && +c.Y < thisTY) continue;
      const row = Array.isArray(d.timeline) ? d.timeline.find((x) => x && taxYearLabel(+c.Y) === x.taxYear) : null;
      const lump = row && num(row.lump) > 0 ? num(row.lump) : 0;
      // the year's need beside what it cost to set aside (7.12.0): two figures, both labelled where they are shown
      const yr = Array.isArray(plan.years) ? plan.years.find((x) => x && +x.Y === +c.Y) : null;
      breakdown.push({ Y: +c.Y, label: 'Cash year ' + taxYearLabel(+c.Y) + (lump > 0 ? ' (' + gbp(lump) + ' of it paid by a lump sum expected that year)' : ''), amount: Math.round(num(c.cost)), need: yr ? Math.round(num(yr.need)) : Math.round(num(c.cost)), ...(lump > 0 ? { lump: Math.round(lump) } : {}) });
    }
    const cash = { key: 'cash:SIPP', wrapper: 'SIPP', kind: 'cash', label: 'Money-market fund / cash', value: cashValue, breakdown, spending: running, yearsLeft: running ? yearsLeft : cashYears.map((c) => +c.Y) };
    // The ISA (7.12.0): one rule with the engine (stressTest.js availablePot) — the ladder is priced and tested on the pension
    // and the ISA together unless the ISA is held aside. An old document reads the same way (both fields were always there).
    const isaIn = d.pots?.isaPolicy !== 'hold' && num(d.pots?.isa) > 0;
    let note = isaIn ? 'Your plan pays for the ladder from your pension and your ISA together. Which account each gilt sits in is yours to choose.'
      : num(d.pots?.isa) > 0 ? 'Your plan pays for the ladder from your pension. Your ISA is held aside.' : 'Your plan pays for the ladder from your pension.';
    if (running) note += ' The plan is running (tax year ' + taxYearLabel(thisTY) + ')' + (paid.length ? ': ' + paid.length + ' rung' + (paid.length === 1 ? ' has' : 's have') + ' matured and paid, so ' + (paid.length === 1 ? 'it is' : 'they are') + ' no longer targets' : '') + '; the cash years\' money is being spent as designed, so cash is reported, not diffed.';
    if (sold.length) note += ' The rotation fired' + (bf.soldAt ? ' on ' + dateGB(bf.soldAt) : '') + ': ' + sold.length + ' rung' + (sold.length === 1 ? ' was' : 's were') + ' sold and the proceeds bought the equity fund, so ' + (sold.length === 1 ? 'it is no longer a target' : 'they are no longer targets') + ' and the fund is kept.';
    // 7.12.0: how the money the ladder does not use was tested (the document's own params): in a world share fund, or keeping its value
    const spareGrowth = !!(d.strategy?.params?.spareGrowth);
    return { kind: 'ladder', lines, paid, sold, rotated, cash, running, thisTaxYear: thisTY, firstTaxYear, note, spareGrowth, isaIn };
  }
  const mix = Array.isArray(d.targetMix) && d.targetMix.length ? d.targetMix[0] : null;
  const pot = num(d.pots?.potAtRetirement?.sipp) > 0 ? num(d.pots.potAtRetirement.sipp) : num(d.pots?.sipp);
  if (mix && pot > 0) {
    // the diversifiers the strategy was tested on (7.10.0): their share of the allocation, beside the mix of the rest (the
    // year-0 mix is shares, bonds and cash only); a plan tested with none reads exactly as before
    const al = d.pots && d.pots.allocation ? d.pots.allocation : {};
    const rest3 = num(al.equityMin) + num(al.bondMin) + num(al.cashTarget);
    const divShare = num(al.diversifierStart) > 0 && rest3 > 0 ? num(al.diversifierStart) / (rest3 + num(al.diversifierStart)) : 0;
    const of = (pct) => (divShare > 0 ? Math.round(pot * (1 - divShare) * pct / 100) : Math.round(pot * pct / 100));
    const pctOf = (pct) => (divShare > 0 ? Math.round((1 - divShare) * pct) : pct);
    const lines = [
      { key: 'bucket:shares', wrapper: 'SIPP', kind: 'bucket', bucket: 'shares', label: 'Shares (world tracker)', value: of(mix.equity), pct: pctOf(mix.equity) },
      { key: 'bucket:bonds', wrapper: 'SIPP', kind: 'bucket', bucket: 'bonds', label: 'Bonds (gilts / index-linked / global agg)', value: of(mix.bond), pct: pctOf(mix.bond) },
      { key: 'bucket:cash', wrapper: 'SIPP', kind: 'bucket', bucket: 'cash', label: 'Cash (money-market fund)', value: of(mix.cash), pct: pctOf(mix.cash) },
      ...(divShare > 0 ? [{ key: 'bucket:diversifiers', wrapper: 'SIPP', kind: 'bucket', bucket: 'diversifiers', label: 'Diversifiers (gold / trend)', value: Math.round(pot * divShare), pct: Math.round(divShare * 100) }] : [])
    ];
    return { kind: 'buckets', lines, paid: [], sold: [], rotated: false, cash: null, running: planRunning(d, today), thisTaxYear: thisTY, firstTaxYear: planStartYear(d, null), note: 'A pot strategy: the target is a mix, not a list of funds. Any world tracker, gilt fund or money-market fund fills its bucket; the Stress tester\'s "Example funds" shows one way.' };
  }
  return { kind: 'none', lines: [], paid: [], sold: [], rotated: false, cash: null, running: false, thisTaxYear: thisTY, firstTaxYear: null, note: 'No plan document yet — lock the plan first.' };
}

/**
 * What one line holds, as shares of 1 by bucket (7.10.0): cash and gilts as they are; a fund by the tagger, line by line —
 * never matched by value — so a multi-asset fund is its catalogue mix (a LifeStrategy 60 is 60% shares, 40% bonds), not 100%
 * shares; a line with a sub-class no profile knows as shares, as before. Null when nothing places it (an untagged line).
 */
function splitOfLine(h, { cash, gilt }) {
  const one = (b) => Object.fromEntries(BUCKET_KEYS.map((k) => [k, k === b ? 1 : 0]));
  if (cash) return one('cash');
  if (gilt) return one('bonds');
  const t = tagPortfolio([{ ...h, value: 1 }]);
  if (!t.tagged.length) return h.subClass ? one('shares') : null;
  const out = Object.fromEntries(BUCKET_KEYS.map((k) => [k, 0]));
  for (const x of t.tagged) out[x.bucket] = (out[x.bucket] || 0) + num(x.value);
  const total = BUCKET_KEYS.reduce((a, k) => a + out[k], 0);
  if (!(total > 0)) return null;
  for (const k of BUCKET_KEYS) out[k] = out[k] / total;
  return out;
}
/** The bucket a split is mostly in (the first of BUCKET_KEYS on a tie). */
const mainBucketOf = (split) => BUCKET_KEYS.reduce((best, k) => (split[k] > split[best] ? k : best), BUCKET_KEYS[0]);

/**
 * Today's holdings, normalised: ticker, wrapper, value, units, bucket, and whether it is a gilt or cash. A CASH
 * wrapper (bank / savings money) keeps its wrapper (6.13.0) — it is outside the pension and never the SIPP's cash years.
 * `split` (7.10.0): what the line holds by bucket, as shares of 1 (splitOfLine); null for a line nothing places, which the
 * move leaves out of the money in play (`diff.unknown`). `bucket` is the bucket it is mostly in.
 */
export function ledgerView(holdings) {
  // each line's place in the list given rides beside its row (7.11.1, `at`), so a reading can name the line it is about
  const list = (holdings || []).map((h, at) => [h, at]).filter(([h]) => h && (num(h.value) > 0 || num(h.units) > 0));
  return list.map(([h, at]) => {
    const ticker = up(h.ticker);
    const gilt = isGiltTicker(ticker) || h.kind === 'gilt';
    const cash = MONEY_MARKET.has(ticker) || up(h.wrapper) === 'CASH' || h.kind === 'cash' || h.subClass === 'cash' || h.subClass === 'moneyMarket';
    const split = splitOfLine(h, { cash, gilt });
    const keep = normaliseKeep(h.keep);
    const row = { ticker, name: h.name || '', sedol: h.sedol || null, wrapper: up(h.wrapper) || 'SIPP', value: num(h.value), units: num(h.units) || null, gilt, cash, bucket: split ? mainBucketOf(split) : null, split,
      // "I'm keeping this" (7.6.0), only on a line the person kept
      ...(keep ? { keep } : {}) };
    // how the line was placed, beside the row (7.6.0), and the day its figures are from (7.11.1: a gilt that matured after it)
    RAW.set(row, { subClass: h.subClass || null, kind: h.kind || null, at, asOf: h.asOf ? String(h.asOf).slice(0, 10) : null });
    return row;
  });
}

/**
 * Diff the ledger against the target.
 * @returns {{ kind, buy: [], sell: [], hold: [], keep: [], matured: [], sold: [], cashInfo: { held, target, yearsLeft }|null,
 *   totals: { buyCost, sellValue, shortfall, cashHeld, cashTarget }, progressPct, complete: boolean, reason: string }}
 *   `complete` = no buys, no sells, and every remaining target held. `matured` / `sold` = ledger gilts that match a rung
 *   already paid / sold by the rotation (stale lines to remove from the record — not sales). `keep` = ISA, GIA and bank
 *   cash lines, plus — once the rotation has fired — the equity fund it bought. `cashInfo` is set while the plan is
 *   running: cash is being spent, so it is reported here and never diffed as a move. A cash `hold` before the start
 *   carries `spare` (held above the target): spare cash is never a sell.
 *
 *   Lines the person keeps (7.6.0, a line's `keep`) are never a sell and never matched to a rung by code or year:
 *   `standIn` — a line kept to stand in for the plan's money for some tax years ({ as: 'rung' }): the rungs (or cash years)
 *     of those years are counted as held by it (`covered`), no buy and no sell for them; what it pays (standInPays) is set
 *     against each year's need in turn, and `perYear` says the need, the pay and the gap of each;
 *   `kept` — a line kept by choice ({ as: 'mine' }), with its value and whether it is counted toward the gaps.
 *   These three lists are on the result only when the record keeps something: a record without keeps diffs exactly as before.
 *
 *   A pot plan (7.10.0): its buckets are read on the pension money in play today (`inPlay`: what is held in the pension, less
 *   what is kept, less what nothing places), so the plan's mix is compared with the pension as it is — not the pot the plan
 *   was locked with. A bucket within `band` of that money (MOVE_BAND) is held; the diversifiers the plan was tested on are a
 *   bucket like the others, and any held with none in the plan are compared with nothing under the same band. A line nothing
 *   places is listed in `unknown`, out of the money in play. With no record at all, the plan's own pot stays the target, as
 *   before; with a record but nothing in the pension to read (`inPlay` <= 0), the diff is `kind: 'none'` — never complete,
 *   `progressPct` null. `inPlay` and `buckets` ({ held, target } each) are on a pot plan's diff, for driftOf.
 *   A ladder's rungs and cash years keep RUNG_TOLERANCE; its diff carries `rungs` ({ held, needed }) and `gapSoon` (a rung
 *   needed this tax year or next not held), for driftOf.
 *   A rung held below its target is never a sale (7.11.1): a rung's units are its order's (rungUnitsOf: sized from what it
 *   pays when the order carries no nominal), and with no units to read the rung is read by its cost — held, or to buy; a line
 *   is counted toward a rung only when it is that rung's gilt (never one whose own evidence names another gilt, namesAnotherGilt).
 *   A rung held above its target is still bought: it counts as held in `rungs` (the excess stays in `sell`, for the move).
 *   `roles` (7.11.1, a ladder only, only when asked): every line of the record with the part it plays (heldRoles below).
 *   A gilt outside the rungs is never set against a tax year by when it matures (7.11.1): only the person's own "stands in
 *   for" does that. A gilt that matured after the record's figures were taken (`asOf`) is the pension's cash now (`cashNow`,
 *   in `totals.cashHeld`).
 * @param {{ band?: number, needs?: object, today?: Date|null, roles?: boolean, asOf?: string|null }} o  `band` = MOVE_BAND
 *   (a pot plan's buckets); `needs` = yearNeedsOf(document) (else worked from the target); `today` counts a conventional
 *   gilt's coupons still to come; `asOf` the record's date (updatedAt), for a line with no date of its own.
 */
export function diffHoldings(holdings, target, { band = MOVE_BAND, needs: needsGiven = null, today = null, roles: wantRoles = false, asOf: asOfGiven = null, planMoney = null } = {}) {
  const L = ledgerView(holdings);
  const anyKeep = L.some((h) => h.keep);
  // the accounts the plan pays from (7.12.0): the pension, and on a ladder whose plan counts the ISA (target.isaIn), the ISA too
  const inPlan = (h) => h.wrapper === 'SIPP' || (target.kind === 'ladder' && !!target.isaIn && h.wrapper === 'ISA');
  const sipp = L.filter((h) => inPlan(h) && !h.keep);
  const keepWhy = (h) => h.wrapper === 'ISA' ? 'ISA — kept as it is' : h.wrapper === 'CASH' ? 'bank / savings cash — outside the pension, kept as it is' : 'taxable account — kept as it is';
  const buy = [], sell = [], hold = [], matured = [], sold = [], keep = L.filter((h) => !inPlan(h) && !h.keep).map((h) => ({ ...h, why: keepWhy(h) }));
  const standIn = [], kept = [], covered = [], cashNow = [];
  const keyOfLine = (h) => (h.ticker || h.sedol || h.name || '').toString();
  for (const h of L) if (h.keep && h.keep.as === 'mine') kept.push({ ...h, key: 'kept:' + h.wrapper + ':' + keyOfLine(h), label: h.name || h.ticker, fundsGaps: !!h.keep.fundsGaps, why: 'kept by you' });
  let targetTotal = 0, heldOfTarget = 0, targetCount = 0, cashHeld = 0, cashTarget = 0, cashInfo = null, coveredCount = 0, coveredCashMoney = null;
  // a pot plan's reading (7.10.0): the money in play, each bucket held against its target, the lines nothing places
  let inPlay = null, buckets = null, unread = false, ladderRead = null, roleList = null;
  const unknown = [];
  let outside = null, funding = null;
  if (target.kind === 'ladder') {
    // the plan's cash years as the target gives them, before any are stood in for (7.12.0: a gilt outside the ladder that
    // matures in one is said so, as a fact)
    const planCashYears = target.cash && Array.isArray(target.cash.yearsLeft) ? target.cash.yearsLeft.map(Number) : [];
    // Lines kept to stand in for some tax years (7.6.0): what each pays (in today's money, as the needs are), set against each
    // year's need in turn. While the plan runs, this tax year needs only its months still to come.
    const needs = anyKeep ? needsFrom(target, needsGiven) : {};
    const needOf = (Y) => (needs[+Y] ? num(needs[+Y].need) : 0);
    const now = today instanceof Date && !Number.isNaN(today.getTime()) ? today : null;
    const running = !!target.running;
    const shareOf = (Y) => (running && now && +Y === target.thisTaxYear ? shareStillToCome(needs[+Y], monthsLeftInTaxYear(now)) : 1);
    const wantOf = (Y) => needOf(Y) * shareOf(Y);
    const left = new Map();
    const standYears = new Map();   // Y → labels of the lines standing in for it
    for (const h of L) {
      if (!h.keep || h.keep.as !== 'rung') continue;
      const p = standInPays(h, { today: now, from: h.keep.taxYears[0] });
      let rest = p.real;
      const perYear = h.keep.taxYears.map((Y) => {
        const want = left.has(Y) ? left.get(Y) : wantOf(Y);
        const pays = Math.max(0, Math.min(rest, want));
        rest -= pays; left.set(Y, want - pays);
        standYears.set(Y, [...(standYears.get(Y) || []), h.name || h.ticker]);
        return { Y, need: Math.round(wantOf(Y)), pays: Math.round(pays), gap: Math.round(Math.max(0, want - pays)) };
      });
      standIn.push({ ...h, key: 'standIn:' + h.wrapper + ':' + keyOfLine(h), label: h.name || h.ticker, taxYears: h.keep.taxYears.slice(), pays: p.amount, real: p.real, payKind: p.payKind, fixed: p.fixed, matures: p.matures, coupon: p.coupon, nominal: p.nominal,
        perYear, gap: perYear.reduce((s, y) => s + y.gap, 0), spare: Math.round(Math.max(0, rest)), why: 'stands in for ' + h.keep.taxYears.map(taxYearLabel).join(', ') });
    }
    // how much of a stood-in year's need what stands in for it pays (0–1): the share of a covered target counted as held
    const paidShare = (ys) => { const w = ys.reduce((s, Y) => s + wantOf(Y), 0); return w > 0 ? Math.max(0, Math.min(1, ys.reduce((s, Y) => s + (wantOf(Y) - (left.has(+Y) ? left.get(+Y) : wantOf(Y))), 0) / w)) : 1; };
    // a rung all of whose years are stood in for is held by those lines; one some of whose years are keeps only the rest
    const lines = [];
    for (const t of target.lines) {
      const cov = standYears.size ? t.taxYears.filter((Y) => standYears.has(+Y)) : [];
      if (!cov.length) { lines.push(t); continue; }
      if (cov.length === t.taxYears.length) {
        covered.push({ key: t.key, kind: t.kind, label: t.label, ticker: t.ticker, taxYears: cov.slice(), by: [...new Set(cov.flatMap((Y) => standYears.get(+Y)))] });
        targetTotal += t.cost; heldOfTarget += t.cost * paidShare(cov); targetCount++; coveredCount++;
        continue;
      }
      const restYears = t.taxYears.filter((Y) => !standYears.has(+Y));
      const all = t.taxYears.reduce((s, Y) => s + needOf(Y), 0);
      const frac = all > 0 ? restYears.reduce((s, Y) => s + needOf(Y), 0) / all : restYears.length / t.taxYears.length;
      covered.push({ key: t.key + ':part', kind: t.kind, label: t.label, ticker: t.ticker, taxYears: cov.slice(), by: [...new Set(cov.flatMap((Y) => standYears.get(+Y)))], part: true });
      // the part stood in for counts toward the plan's mix as far as what stands in for it pays
      targetTotal += t.cost * (1 - frac); heldOfTarget += t.cost * (1 - frac) * paidShare(cov);
      lines.push({ ...t, units: Math.round(t.units * frac), cost: Math.round(t.cost * frac), pays: Math.round(t.pays * frac), taxYears: restYears });
    }
    target = { ...target, lines };
    // cash years stood in for: their money is not cash to hold as far as what stands in for them pays (7.12.0: a year the kept
    // line pays only part of keeps the rest as cash to hold, and stays in the cash table beside what is kept; the year in full
    // while running: the target counts it so)
    const coveredCash = [...standYears.keys()].filter((Y) => needs[+Y] && needs[+Y].from === 'cash');
    if (coveredCash.length && target.cash) {
      const ahead = coveredCash.filter((Y) => !running || Y >= (target.thisTaxYear || 0));
      const moneyOf = (Y) => (running ? needOf(Y) : num(needs[+Y].cost != null ? needs[+Y].cost : needs[+Y].need));
      const less = ahead.reduce((s, Y) => s + moneyOf(Y) * paidShare([Y]), 0);
      const whole = new Set(coveredCash.filter((Y) => paidShare([Y]) >= 1).map(Number));
      const ys = target.cash.yearsLeft || [], bd = Array.isArray(target.cash.breakdown) ? target.cash.breakdown : [];
      // the breakdown is the cash years' rows in the order of yearsLeft (targetHoldings): a year paid in full comes out; a year
      // paid in part stays, with what it still needs (`need`, after what is kept pays) and the cash to hold for it (`amount`)
      const breakdown = bd.length === ys.length ? bd.map((r, i) => {
        const Y = +ys[i];
        if (!coveredCash.includes(Y)) return r;
        if (whole.has(Y)) return null;
        const share = paidShare([Y]);
        return { ...r, Y, need: Math.round(Math.max(0, left.has(Y) ? left.get(Y) : wantOf(Y))), amount: Math.round(moneyOf(Y) * (1 - share)), besideKept: true, by: standYears.get(Y) || [] };
      }).filter(Boolean) : bd;
      target = { ...target, cash: { ...target.cash, value: Math.max(0, Math.round(num(target.cash.value) - less)), yearsLeft: ys.filter((Y) => !whole.has(+Y)), breakdown } };
      covered.push({ key: 'cash:covered', kind: 'cash', label: target.cash.label, ticker: '', taxYears: coveredCash.slice().sort((a, b) => a - b), by: [...new Set(coveredCash.flatMap((Y) => standYears.get(+Y)))] });
      // before the start, the cash years stood in for still count toward the plan's mix: held as far as what stands in for
      // them pays, and then by the pension's cash beyond the cash still to hold (keeping a line never lowers the share held)
      if (!running && less > 0) {
        const cashHeldNow = sipp.filter((h) => h.cash).reduce((s, h) => s + h.value, 0);
        const paid = ahead.reduce((s, Y) => s + moneyOf(Y) * paidShare([Y]), 0);
        coveredCashMoney = { target: less, held: Math.min(less, paid + Math.max(0, cashHeldNow - target.cash.value)) };
      }
    }
    const used = new Set();
    const yearOf = (x) => { const m = String(x || '').match(/(20\d{2})/); if (m) return +m[1]; const c = String(x || '').match(/^T[RGNS]?(\d{2})[A-Z]?$/i); return c ? 2000 + +c[1] : null; };
    // Two passes (6.13.0): every rung takes its EXACT matches (code or SEDOL) first; only a rung left with nothing then
    // falls back to the maturity year — the pasted name gave only a guessed code like "T31" (6.10.5). Each ledger line
    // is used once, so two linkers maturing the same year (T2IL and TR35, both 2035) cannot be mis-paired.
    // A conventional gilt is never an index-linked rung (7.6.0): it pays a fixed amount, not one that rises with prices. A line
    // known to be one by its own words or SEDOL (GiltName: its coupon and date) never takes a rung's code its name contradicts
    // (a pasted "T29" is often a guess); one known by its words, its code or its placing as long gilts is never matched by its
    // year. A code that IS the rung's code, with nothing in the name against it, is that rung. A line that cannot be told
    // reads as before. The person can say it stands in for some years instead ("Keep this").
    const exact = (h, t) => (h.ticker && t.ticker && h.ticker === t.ticker && !conventionalByOwnWords(h)) || (t.sedol && (up(h.sedol) === up(t.sedol) || up(h.name).includes(up(t.sedol))));
    // By its year or its code in the rung's name, never a line whose own evidence names another gilt (7.11.1: a 2035 linker
    // outside the plan is not the 2035 rung, so a rung part bought is never read as held twice over and sold)
    const loose = (h, t, ty) => !knownConventional(h) && !namesAnotherGilt(h, t) && ((h.ticker && h.ticker.length >= 3 && t.label && up(t.label).includes(h.ticker)) || (ty && (yearOf(h.name) === ty || yearOf(h.ticker) === ty)));
    const all = [...(target.paid || []), ...(target.sold || []), ...target.lines];
    const rowsOf = new Map();
    const take = (t, pred) => { const rows = sipp.filter((h) => !used.has(h) && h.gilt && pred(h)); rows.forEach((r) => used.add(r)); rowsOf.set(t, rows); };
    for (const t of all) take(t, (h) => exact(h, t));
    for (const t of all) if (!rowsOf.get(t).length) { const ty = yearOf(t.matures) || yearOf(t.label) || yearOf(t.ticker); take(t, (h) => loose(h, t, ty)); }
    const rowsFor = (t) => rowsOf.get(t) || [];
    // Rungs already paid (6.12): a ledger line still carrying one is stale — the platform paid it out — not a sale.
    for (const t of (target.paid || [])) for (const r of rowsFor(t)) matured.push({ ...r, key: 'matured:' + (r.ticker || t.ticker), label: r.name || r.ticker || t.label, rung: t.label, why: 'matured and paid' + (t.taxYears.length ? ' in ' + t.taxYears.map(taxYearLabel).join(', ') : '') + ' — remove it from your record' });
    // Rungs the rotation sold: a line still carrying one is stale too — the sale is on record — not a sale to make.
    for (const t of (target.sold || [])) for (const r of rowsFor(t)) sold.push({ ...r, key: 'sold:' + (r.ticker || t.ticker), label: r.name || r.ticker || t.label, rung: t.label, why: 'sold by the rotation — remove it from your record' });
    for (const t of target.lines) {
      const rows = rowsFor(t);
      if (!(t.units > 0)) {
        // a rung with no units to read (7.11.1: an order with no nominal and no index ratio): read by its cost — held, or to
        // buy — and never a sale; before, any units held were "more than the rung needs" against a target of none
        const heldValue = rows.reduce((s, r) => s + r.value, 0);
        const hu = rows.reduce((s, r) => s + num(r.units), 0);
        targetTotal += t.cost; heldOfTarget += Math.min(t.cost, heldValue); targetCount++;
        if (t.cost > 0 ? heldValue >= t.cost * (1 - RUNG_TOLERANCE) : rows.length > 0) hold.push({ ...t, units: null, value: t.cost, heldUnits: Math.round(hu), heldValue: Math.round(heldValue) });
        else buy.push({ ...t, units: null, value: t.cost, amount: Math.round(Math.max(0, t.cost - heldValue)), heldUnits: Math.round(hu), why: 'rung for ' + t.taxYears.map(taxYearLabel).join(', ') });
        continue;
      }
      const unitPrice = t.cleanPrice && t.indexRatio ? (t.cleanPrice * t.indexRatio / 100) : (t.units > 0 ? t.cost / t.units : null);
      const heldUnits = rows.reduce((s, r) => s + (r.units != null ? r.units : (unitPrice ? r.value / unitPrice : 0)), 0);
      const delta = t.units - heldUnits;
      targetTotal += t.cost; heldOfTarget += Math.min(t.cost, unitPrice ? heldUnits * unitPrice : 0); targetCount++;
      if (t.units > 0 && Math.abs(delta) <= RUNG_TOLERANCE * t.units) hold.push({ ...t, heldUnits: Math.round(heldUnits) });
      else if (delta > 0) buy.push({ ...t, units: Math.round(delta), amount: Math.round(unitPrice ? delta * unitPrice : t.cost * (delta / t.units)), heldUnits: Math.round(heldUnits), why: 'rung for ' + t.taxYears.map(taxYearLabel).join(', ') });
      else sell.push({ ...t, units: Math.round(-delta), amount: Math.round(unitPrice ? -delta * unitPrice : 0), heldUnits: Math.round(heldUnits), why: 'more than the rung needs' });
    }
    // A gilt that matured after the day its line's figures are from (7.11.1; the line's own date, else the record's): the
    // record is older than the maturity, so what it paid is the pension's cash now — never a sale, never lost. A rung's line
    // stays in `matured` (a line to remove), and its money is counted the same way. On a record dated on or after the maturity,
    // the pension's cash is taken to include it already, as before.
    const recordAsOf = asOfGiven ? String(asOfGiven).slice(0, 10) : null;
    const paidAfterRecord = (h) => {
      if (!now) return null;
      const matures = giltMaturityOf(h);
      if (!matures || new Date(matures + 'T12:00:00').getTime() > now.getTime()) return null;
      const asOf = rawOf(h).asOf || recordAsOf;
      return asOf && asOf < matures ? matures : null;
    };
    const cashNowRows = new Set();
    for (const t of (target.paid || [])) for (const r of rowsFor(t)) { const at = paidAfterRecord(r); if (at) { cashNowRows.add(r); cashNow.push({ ...r, key: 'cashNow:' + r.wrapper + ':' + keyOfLine(r), label: r.name || r.ticker || t.label, matures: at, pays: standInPays(r, { today: now }).amount, rung: t.label }); } }
    for (const h of sipp) {
      if (used.has(h) || h.cash || !h.gilt) continue;
      const at = paidAfterRecord(h);
      if (!at) continue;
      used.add(h);
      cashNowRows.add(h);
      cashNow.push({ ...h, key: 'cashNow:' + h.wrapper + ':' + keyOfLine(h), label: h.name || h.ticker, matures: at, pays: standInPays(h, { today: now }).amount });
    }
    // A gilt that is none of the rungs is never set against a tax year by when it matures (7.11.1): gilts are often bought to
    // mature before the year their money is for, so only the person can say which years a line is for ("Keep this", above).
    // In a move it funds the ladder as any other line outside the plan does (below), as 7.10.0 had it.
    // SIPP money-market cash only: a CASH-wrapper line is bank money, kept outside the plan. With it, what a gilt paid after
    // the record was taken (cashNow above).
    cashHeld = sipp.filter((h) => h.cash).reduce((s, h) => s + h.value, 0) + cashNow.reduce((s, g) => s + num(g.pays), 0);
    cashTarget = target.cash ? target.cash.value : 0;
    if (target.cash && target.cash.spending) {
      // The plan is running: the cash years are being spent as designed. Held vs target is information, not a move.
      cashInfo = { held: Math.round(cashHeld), target: Math.round(cashTarget), yearsLeft: Array.isArray(target.cash.yearsLeft) ? target.cash.yearsLeft.slice() : [] };
    } else if (target.cash) {
      targetTotal += cashTarget; heldOfTarget += Math.min(cashTarget, cashHeld); if (cashTarget > 0) targetCount++;
      // Spare SIPP cash before the start is never a sell (6.13.0): it is spending money or a float — held, with the spare
      // said. Only a shortfall (beyond tolerance) is a move.
      if (cashTarget > 0 && cashHeld >= cashTarget * (1 - RUNG_TOLERANCE)) hold.push({ ...target.cash, heldValue: Math.round(cashHeld), spare: Math.round(Math.max(0, cashHeld - cashTarget)) });
      else if (cashTarget > cashHeld) buy.push({ ...target.cash, amount: Math.round(cashTarget - cashHeld), heldValue: Math.round(cashHeld), why: 'the cash years' });
      // every cash year stood in for (7.6.0): the pension's cash is still held — all of it spare, never a sell
      else if (coveredCashMoney && cashHeld > 0) hold.push({ ...target.cash, heldValue: Math.round(cashHeld), spare: Math.round(cashHeld) });
      if (coveredCashMoney) { targetTotal += coveredCashMoney.target; heldOfTarget += coveredCashMoney.held; }
    }
    // Everything else in the pension is money the plan does not use (7.12.0): listed in `outside`, never a sale each — the buys
    // take what they need of it (`funding`, below) and the rest is left as it is. Unless the rotation has fired: the fund its
    // proceeds bought IS the plan now. A gilt says when it matures and what it pays, and the cash year that falls in: a fact,
    // never an assignment (only the person's own "stands in for" sets a line against a year).
    outside = [];
    for (const h of sipp) if (!used.has(h) && !h.cash) {
      if (target.rotated && !h.gilt) { keep.push({ ...h, why: 'bought by the rotation — kept' }); continue; }
      const matures = h.gilt ? giltMaturityOf(h) : null;
      const p = matures ? standInPays(h, { today: now }) : null;
      const ty = matures ? taxYearStartOf(new Date(matures + 'T12:00:00')) : null;
      outside.push({ key: 'outside:' + h.wrapper + ':' + keyOfLine(h), wrapper: h.wrapper, kind: h.gilt ? 'gilt' : 'fund', label: h.name || h.ticker, ticker: h.ticker, units: h.units, value: Math.round(h.value),
        ...(matures ? { matures, pays: p.amount, real: p.real } : {}), ...(ty && planCashYears.includes(ty) ? { cashYear: ty } : {}) });
    }
    // the rungs as the home reads them (7.10.0, driftOf): how many the plan still needs are held, and whether a rung needed
    // this tax year or next is still to buy (a gap soon) — read from the rung check above, never by points
    const thisTY = Number.isFinite(+target.thisTaxYear) ? +target.thisTaxYear : null;
    // a rung held above its target is bought (7.11.1): held, with the excess in `sell` for the move
    ladderRead = { rungs: { held: hold.filter((x) => Array.isArray(x.taxYears)).length + sell.filter(isRungRow).length, needed: target.lines.length },
      gapSoon: thisTY != null && buy.some((b) => b.kind === 'gilt' && Array.isArray(b.taxYears) && b.taxYears.some((Y) => +Y === thisTY || +Y === thisTY + 1)) };
    // What pays for the buys (7.12.0): one reading. The buys' cost against the pension's spare cash and the money the plan does
    // not use (the lines outside it, and a rung's units above its target). With no line recorded in the plan's accounts, the
    // money is the plan's own figure when the caller gives it (`planMoney`: { pension, isa }).
    {
      const need = buy.reduce((s, b) => s + num(b.amount), 0);
      const cashRow = hold.find((x) => x.kind === 'cash');
      const spareCash = cashRow ? num(cashRow.spare) : 0;
      const fromPlan = !L.some(inPlan) && !!planMoney && num(planMoney.pension) > 0;
      const available = fromPlan ? num(planMoney.pension) + (target.isaIn ? num(planMoney.isa) : 0)
        : outside.reduce((s, x) => s + num(x.value), 0) + sell.filter(isRungRow).reduce((s, x) => s + num(x.amount), 0);
      const toRaise = Math.max(0, need - spareCash);
      funding = { need: Math.round(need), spareCash: Math.round(spareCash), available: Math.round(available), toRaise: Math.round(toRaise),
        leftOver: Math.round(Math.max(0, available - toRaise)), short: Math.round(Math.max(0, toRaise - available)),
        leftOverHeld: target.spareGrowth ? 'shares' : 'value', fromPlan, listed: L.some(inPlan),
        // the plan's own money as given, so every view says the same figure and where it came from (7.12.0)
        ...(fromPlan ? { planMoney: { pension: Math.round(num(planMoney.pension)), isa: target.isaIn ? Math.round(num(planMoney.isa)) : 0, from: planMoney.from || 'plan', asOf: planMoney.asOf || null } } : {}) };
    }
    if (wantRoles) {
      const statusOf = new Map();
      for (const x of hold) if (isRungRow(x)) statusOf.set(x.key, { role: 'rung', x });
      for (const x of buy) if (isRungRow(x)) statusOf.set(x.key, { role: 'partRung', x });
      for (const x of sell) if (isRungRow(x)) statusOf.set(x.key, { role: 'overRung', x });
      const rungOf = new Map();
      for (const t of target.paid || []) for (const r of rowsFor(t)) rungOf.set(r, { role: 'matured', t });
      for (const t of target.sold || []) for (const r of rowsFor(t)) rungOf.set(r, { role: 'soldRung', t });
      for (const t of target.lines) for (const r of rowsFor(t)) rungOf.set(r, { role: (statusOf.get(t.key) || { role: 'rung' }).role, t });
      roleList = heldRoles(L, { rungOf, statusOf, rotated: !!target.rotated, now, cashNow: cashNowRows, inPlan });
    }
  } else if (target.kind === 'buckets') {
    // a pot plan has no rungs: a line kept to stand in for years is simply kept (7.6.0), like one kept by choice
    for (const h of L) if (h.keep && h.keep.as === 'rung') kept.push({ ...h, key: 'kept:' + h.wrapper + ':' + keyOfLine(h), label: h.name || h.ticker, fundsGaps: false, why: 'kept by you' });
    const held = { shares: 0, bonds: 0, cash: 0, diversifiers: 0 };
    // each pension line by what it holds (7.10.0, ledgerView's split): a multi-asset fund in its parts; a line nothing places
    // is named in `unknown` and left out of the money in play, never counted as shares
    for (const h of sipp) {
      if (h.split) for (const b of BUCKET_KEYS) held[b] += h.value * h.split[b];
      else unknown.push({ ...h, key: 'unknown:' + h.wrapper + ':' + keyOfLine(h), label: h.name || h.ticker, why: 'what it holds is not known' });
    }
    cashHeld = held.cash;
    inPlay = sipp.filter((h) => h.split).reduce((s, h) => s + h.value, 0);
    // A kept pension line is out of the mix's maths (7.7.0): it is neither counted in its bucket nor replaced. 7.10.0: the plan's
    // own mix is always read on the pension money in play today (what is held less what is kept, less what nothing places) —
    // not on the pot the plan was locked with: the move compares the mix, never the size of the pot. With no record the
    // plan's own pot stays. With a record but nothing in the pension to read, there is nothing to compare (below).
    if (L.length && !(inPlay > 0)) unread = true;
    else if (L.length) {
      const pctSum = target.lines.reduce((s, t) => s + num(t.pct), 0) || 100;
      target = { ...target, lines: target.lines.map((t) => ({ ...t, value: Math.round(inPlay * num(t.pct) / pctSum) })) };
    }
    const room = band * (inPlay || 0);
    buckets = Object.fromEntries(BUCKET_KEYS.map((b) => [b, { held: Math.round(held[b]), target: 0 }]));
    if (!unread) {
      for (const t of target.lines) {
        const hv = held[t.bucket] || 0; const delta = t.value - hv;
        buckets[t.bucket] = { held: Math.round(hv), target: Math.round(t.value) };
        targetTotal += t.value; heldOfTarget += Math.min(t.value, hv); if (t.value > 0) targetCount++;
        if (t.bucket === 'cash') cashTarget = t.value;
        if (Math.abs(delta) <= room && (t.value > 0 || hv > 0)) { if (t.value > 0) hold.push({ ...t, heldValue: Math.round(hv) }); }
        else if (delta > 0) buy.push({ ...t, amount: Math.round(delta), heldValue: Math.round(hv), why: 'bring ' + t.bucket + ' up to ' + t.pct + '% of the pot' });
        else if (t.value > 0 || hv > 0) sell.push({ ...t, amount: Math.round(-delta), heldValue: Math.round(hv), why: 'bring ' + t.bucket + ' down to ' + t.pct + '% of the pot' });
      }
      // diversifiers held with none in the plan: compared with nothing, under the same band (never a sale inside it)
      if (!target.lines.some((t) => t.bucket === 'diversifiers') && held.diversifiers > room) sell.push({ key: 'bucket:diversifiers', wrapper: 'SIPP', kind: 'bucket', bucket: 'diversifiers', label: 'Diversifiers', value: 0, pct: 0, amount: Math.round(held.diversifiers), heldValue: Math.round(held.diversifiers), why: 'not in the target mix' });
    }
  }
  const buyCost = buy.reduce((s, b) => s + num(b.amount), 0), sellValue = sell.reduce((s, b) => s + num(b.amount), 0);
  // Complete = nothing to buy, nothing to sell, and every target that still counts is held (6.12). Said with a reason
  // so the page can say WHY it is (or is not) complete — a ladder with every remaining rung held reads "nothing to do".
  let complete = false, reason;
  if (target.kind === 'none') reason = 'no plan document to read against';
  else if (unread) reason = 'nothing in the pension record can be read against the plan\'s mix';
  else if (buy.length) reason = buy.length + ' line' + (buy.length === 1 ? '' : 's') + ' still to buy';
  else if (sell.length) reason = sell.length + ' line' + (sell.length === 1 ? '' : 's') + ' to sell';
  else if (hold.length + coveredCount < targetCount) reason = (targetCount - hold.length - coveredCount) + ' target line' + (targetCount - hold.length - coveredCount === 1 ? '' : 's') + ' not held';
  else if (targetCount === 0) { complete = true; reason = target.kind === 'ladder' ? 'every rung has matured and paid — nothing left to hold' : 'the target is empty'; }
  else if (anyKeep && target.kind === 'ladder') { complete = true; reason = 'every rung is held or covered by what you chose to keep' + (target.cash && !target.cash.spending ? ', and the cash years are covered' : ''); }
  else { complete = true; reason = target.kind === 'ladder' ? 'every rung the plan still needs is held' + (target.cash && !target.cash.spending ? ', and the cash years are covered' : '') : 'every bucket is within ' + Math.round(band * 100) + '% of the pension of its target'; }
  // a ladder (7.12.0): what is raised is what the buys need of the money the plan does not use, never all of it
  const totals = funding
    ? { buyCost: Math.round(buyCost), sellValue: Math.min(funding.toRaise, funding.available), shortfall: funding.short, cashHeld: Math.round(cashHeld), cashTarget: Math.round(cashTarget) }
    : { buyCost: Math.round(buyCost), sellValue: Math.round(sellValue), shortfall: Math.round(Math.max(0, buyCost - sellValue)), cashHeld: Math.round(cashHeld), cashTarget: Math.round(cashTarget) };
  return { kind: unread ? 'none' : target.kind, buy, sell, hold, keep, matured, sold, cashInfo,
    totals,
    // 7.12.0: a ladder's lines the plan does not use, and what pays for the buys
    ...(outside ? { outside, funding } : {}),
    // 7.11.1: gilts that matured after the record was taken — their money is in `totals.cashHeld` (only when there are any)
    ...(cashNow.length ? { cashNow } : {}),
    progressPct: unread ? null : targetTotal > 0 ? Math.round(100 * heldOfTarget / targetTotal) : (complete ? 100 : 0), complete, reason,
    // 7.10.0: a pot plan's money in play and its buckets, held against their targets, and the lines nothing places; a
    // ladder's rungs held of those needed and a gap soon (driftOf reads them)
    ...(inPlay != null ? { inPlay: Math.round(inPlay), buckets, unknown } : {}),
    ...(ladderRead ? ladderRead : {}),
    // what the person keeps (7.6.0): only on a record that keeps something
    // and, on a ladder, the cash still to hold once the cash years stood in for come out (the move's "Cash to hold now")
    ...(anyKeep ? { standIn, kept, covered, ...(target.kind === 'ladder' && target.cash ? { cashLeft: target.cash } : {}) } : {}),
    // 7.11.1: every line's part, only when asked (the reading of what is covered; the move's information)
    ...(roleList ? { roles: roleList } : {}) };
}

/**
 * The part each line of the record plays against a ladder (7.11.1), in the record's order — information, never a list of
 * moves: { at (the line's place in the list given), label, ticker, sedol, wrapper, value, units, role, … } where `role` is
 *   'rung'          one of the plan's rungs, held (`rung`: { key, label, ticker, taxYears, units, heldUnits })
 *   'partRung'      a rung held below its target (`rung` as above: `units` still to buy, `heldUnits` held)
 *   'overRung'      a rung held above its target — bought, with more than it needs (`rung`: `units` the excess)
 *   'matured' / 'soldRung'   a rung already paid, or sold by the rotation: a line still on the record
 *   'cash'          the pension's cash (money-market fund or cash)
 *   'gilt'          a gilt that is none of the plan's rungs: `matures` ('YYYY-MM-DD', or null when it cannot be told — never
 *                   guessed from a year), a fact only: it sets the gilt against no tax year; `paid` (it has matured by today),
 *                   and `cashNow` with what it paid (`pays`) when that was after the record was taken
 *   'outside'       shares or a fund outside the plan's mix (its value today can fall)
 *   'rotation'      the fund the rotation bought: the plan now
 *   'standIn' / 'kept'   a line the person keeps (`keep`)
 *   'outsidePension'     an ISA, taxable-account or bank line: outside the pension, left as it is
 */
function heldRoles(L, { rungOf, statusOf, rotated, now, cashNow = new Set(), inPlan = (h) => h.wrapper === 'SIPP' }) {
  return L.map((h) => {
    const base = { at: rawOf(h).at != null ? rawOf(h).at : null, label: h.name || h.ticker || h.sedol || '', ticker: h.ticker || '', sedol: h.sedol || null, wrapper: h.wrapper, value: Math.round(h.value), units: h.units };
    if (h.keep) return { ...base, role: h.keep.as === 'rung' ? 'standIn' : 'kept', keep: { ...h.keep } };
    if (!inPlan(h)) return { ...base, role: 'outsidePension' };
    if (h.cash) return { ...base, role: 'cash' };
    const r = rungOf.get(h);
    if (r) {
      const s = statusOf.get(r.t.key);
      const x = s ? s.x : r.t;
      return { ...base, role: r.role, ...(cashNow.has(h) ? { cashNow: true, matures: giltMaturityOf(h), pays: standInPays(h, { today: now }).amount } : {}), rung: { key: r.t.key, label: r.t.label, ticker: r.t.ticker || '', taxYears: (r.t.taxYears || []).slice(), units: x.units, heldUnits: x.heldUnits != null ? x.heldUnits : null } };
    }
    if (h.gilt) {
      const matures = giltMaturityOf(h);
      if (!matures) return { ...base, role: 'gilt', matures: null, paid: false };
      const when = new Date(matures + 'T12:00:00');
      // when it matures is a fact, said as one: it sets the gilt against no tax year (7.11.1)
      return { ...base, role: 'gilt', matures, paid: !!now && when.getTime() < now.getTime(), ...(cashNow.has(h) ? { cashNow: true, pays: standInPays(h, { today: now }).amount } : {}) };
    }
    return { ...base, role: rotated ? 'rotation' : 'outside' };
  });
}

/**
 * How far what is held is from the plan's mix (7.10.0, spec-7100 §3.2), from a diff (diffHoldings), for the home's line and
 * the review:
 *   - a pot plan: points per bucket, round(100 × (held − target) ÷ the pension money in play), and the largest of them
 *     (`maxDrift`); null when nothing in the pension can be read (`inPlay` <= 0, or no record);
 *   - a ladder: never points — the rungs held of those still needed (the rung check, RUNG_TOLERANCE) and whether a rung
 *     needed this tax year or next is not held (`gapSoon`).
 * Null for anything else (no document, nothing to read).
 * @returns {null | { kind: 'buckets', drift: { shares, bonds, cash, diversifiers }, maxDrift } | { kind: 'ladder', drift: null, maxDrift: null, rungs: { held, needed }, gapSoon }}
 */
export function driftOf(diff) {
  if (!diff) return null;
  if (diff.kind === 'ladder') return { kind: 'ladder', drift: null, maxDrift: null, rungs: diff.rungs ? { ...diff.rungs } : { held: 0, needed: 0 }, gapSoon: !!diff.gapSoon };
  if (diff.kind !== 'buckets' || !(num(diff.inPlay) > 0) || !diff.buckets) return null;
  const drift = {};
  for (const b of ['shares', 'bonds', 'cash', 'diversifiers']) { const x = diff.buckets[b] || { held: 0, target: 0 }; drift[b] = Math.round(100 * (num(x.held) - num(x.target)) / num(diff.inPlay)) || 0; }
  return { kind: 'buckets', drift, maxDrift: Math.max(...Object.values(drift).map(Math.abs)) };
}

/**
 * A dated schedule to the plan start: cash and near rungs first, sales in tranches, contributions before sales.
 * @param {ReturnType<typeof diffHoldings>} diff
 * @param {{ today?: Date, startYear: number, opensAt?: string|null, contributionsMonthly?: number, trancheMonths?: number, decisionPoint?: { when: string, label: string } }} o
 *   `opensAt`: the month a saver's move window opens ('YYYY-MM'); when it is still ahead the schedule starts then
 * @returns {{ steps: [{ when, action, wrapper, label, ticker, units, amount, why }], months, tranches, funded: boolean, opensAt: string|null, note }}
 */
export function sequence(diff, { today = new Date(), startYear, startMonth = null, opensAt = null, contributionsMonthly = 0, trancheMonths = 3, horizonMonths = 6 } = {}) {
  // The deadline is the retirement month when known (a future retiree), else 6 April of plan year 0. Once the
  // plan is already running there is no deadline: reconcile over a rolling horizon instead (6.10.5).
  let start;
  if (startMonth && /^\d{4}-\d{2}$/.test(startMonth)) { const [y, m] = startMonth.split('-').map(Number); start = new Date(y, m - 1, 1); }
  else start = new Date(+startYear || today.getFullYear() + 1, 3, 6);
  const startPassed = start.getTime() <= today.getTime();
  // A saver's move window (Phases.windowOf, the month the home names): nothing is scheduled before it opens — the schedule
  // starts in that month, never today (the walk: a saver eleven years off was told to sell every quarter from now)
  const thisMonth = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
  const opens = !startPassed && opensAt && /^\d{4}-\d{2}$/.test(opensAt) && opensAt > thisMonth ? opensAt : null;
  const from = opens ? new Date(+opens.slice(0, 4), +opens.slice(5) - 1, 1) : today;
  const months = startPassed ? Math.max(1, horizonMonths) : Math.max(1, Math.round((start.getTime() - from.getTime()) / (30.44 * 24 * 3600 * 1000)));
  const tranches = Math.max(1, Math.ceil(months / trancheMonths));
  const monthKey = (k) => { const d = new Date(from.getFullYear(), from.getMonth() + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  // Buy order: cash years first, then rungs by maturity, then buckets bonds → cash → shares
  const order = (b) => b.kind === 'cash' ? 0 : b.kind === 'gilt' ? 1 + (b.matures ? new Date(b.matures).getFullYear() / 10000 : 0.5) : b.bucket === 'bonds' ? 2 : b.bucket === 'cash' ? 2.5 : 3;
  const buys = diff.buy.slice().sort((a, b) => order(a) - order(b));
  // a ladder (7.12.0, diff.funding): one amount raised a date from the money the plan does not use, never a slice of each line
  const F = diff.funding || null;
  const sells = F ? [] : diff.sell.slice().sort((a, b) => num(b.amount) - num(a.amount));
  const totalBuy = buys.reduce((s, b) => s + num(b.amount), 0);
  const contributions = num(contributionsMonthly) * months;
  let totalSell = sells.reduce((s, b) => s + num(b.amount), 0);
  const funded = F ? num(F.available) + num(F.spareCash) + contributions >= totalBuy - 1 : totalSell + contributions >= totalBuy - 1;
  let spareLeft = F ? num(F.spareCash) : 0, availLeft = F ? num(F.available) : 0, raisedExact = 0, raisedRounded = 0;
  const steps = [];
  // a ladder buys only what can be paid for (7.12.0, walks3 W5-H2): the spare cash, the money the plan does not use and new
  // money; the buys beyond that are a shortfall (moveWords.unpaidOf), never steps with nothing to pay for them
  const fundable = F ? Math.min(totalBuy, num(F.available) + num(F.spareCash) + contributions) : totalBuy;
  const perTranche = fundable / tranches;
  let bi = 0, remainingInBuy = buys.length ? num(buys[0].amount) : 0;
  for (let t = 0; t < tranches; t++) {
    const when = monthKey(t * trancheMonths);
    let budget = perTranche;
    // Sales for this tranche: the share of each sale not covered by contributions, spread evenly
    const contribThis = num(contributionsMonthly) * Math.min(trancheMonths, months - t * trancheMonths);
    let needFromSales = Math.max(0, budget - contribThis);
    if (F) {
      // this tranche's buys, less new money, less the pension's spare cash while it lasts, capped at what is still there to raise
      let want = needFromSales;
      const fromSpare = Math.min(spareLeft, want); spareLeft -= fromSpare; want -= fromSpare;
      const raise = Math.min(availLeft, want); availLeft -= raise;
      raisedExact += raise;
      const amount = Math.round(raisedExact) - raisedRounded; raisedRounded += amount;
      if (amount > 0) steps.push({ when, action: 'raise', wrapper: 'SIPP', label: '', ticker: null, units: null, amount, why: 'from what your plan does not use' });
    }
    for (const s of sells) { const part = Math.round(num(s.amount) / tranches); if (part > 0) steps.push({ when, action: 'sell', wrapper: s.wrapper, label: s.label, ticker: s.ticker || null, units: s.units ? Math.round(s.units / tranches) : null, amount: part, why: s.why }); }
    // Buys: walk the ordered list until this tranche's budget is used
    while (bi < buys.length && budget > 0) {
      const b = buys[bi];
      const take = Math.min(remainingInBuy, budget);
      const frac = num(b.amount) > 0 ? take / num(b.amount) : 1;
      steps.push({ when, action: 'buy', wrapper: b.wrapper, label: b.label, ticker: b.ticker || null, units: b.units ? Math.round(b.units * frac) : null, amount: Math.round(take), why: b.why });
      budget -= take; remainingInBuy -= take;
      if (remainingInBuy <= 0.5) { bi++; remainingInBuy = bi < buys.length ? num(buys[bi].amount) : 0; }
    }
  }
  if (F) totalSell = raisedRounded;
  return { steps, months, tranches, funded, startPassed, opensAt: opens, totals: { buy: Math.round(totalBuy), sell: Math.round(totalSell), contributions: Math.round(contributions) },
    note: funded ? 'Funded by sales' + (contributions > 0 ? ' and contributions' : '') + '.' : 'Short by ' + Math.round(totalBuy - totalSell - contributions).toLocaleString('en-GB') + ' — the plan was priced on a bigger pot than the ledger holds, or holdings are missing from the ledger.' };
}

/**
 * The tick-offs changed, as the planner's toggleTransitionDone changes them (6.43.0, lifted pure): the whole `transition`
 * object with one key set to the day the order was placed, or taken off. Never deleteField: the object is written whole.
 * @param {object|null} transition  the plan's `transition` ({ done: { [key]: 'YYYY-MM-DD' } }, or absent)
 */
export function tickMove(transition, key, dateIso) {
  const t = transition && typeof transition === 'object' ? transition : { done: {} };
  return { ...t, done: { ...(t.done && typeof t.done === 'object' ? t.done : {}), [key]: dateIso } };
}
export function untickMove(transition, key) {
  const t = transition && typeof transition === 'object' ? transition : { done: {} };
  const done = { ...(t.done && typeof t.done === 'object' ? t.done : {}) };
  delete done[key];
  return { ...t, done };
}

/** Progress and the next item, with tick-offs applied. */
export function progress(diff, done = {}) {
  // a ladder (7.12.0, diff.funding): the buys only — what pays for them is one amount the person raises as they choose
  const items = [...diff.buy.map((b) => ({ ...b, action: 'buy' })), ...(diff.funding ? [] : diff.sell.map((s) => ({ ...s, action: 'sell' })))];
  const outstanding = items.filter((i) => !done[i.key]);
  const doneCount = items.length - outstanding.length;
  return { pct: items.length ? Math.round(100 * (diff.progressPct / 100 * 0 + (items.length - outstanding.length) / items.length)) : 100, held: diff.progressPct, doneCount, total: items.length, next: outstanding[0] || null };
}
