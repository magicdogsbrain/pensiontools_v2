/**
 * What a person's own list says the pension holds, line by line (holdings as held): ONE reader of the list's gilts — what each
 * pays in each tax year, in today's money — and of the other lines, by how each is counted. The test on what is held
 * (services/HeldForTest.js), the table of what pays each year (src/reading/heldYears.js) and the list on Moving read these;
 * nothing else works a listed gilt's payments out again.
 *
 *   heldListOf(scenario, { today, needs, firstYear, lastYear, firstRung })
 *     → { gilts: [gilt], rows, counted, valueCounted, valueOutside, valueBeyond, valueForCash, cashYears, cashYearsStart, cashYearsArrive,
 *         valueGilts, others, accounts, listedTotal, any, pricesAsOf }
 *       (`cashYears` what the gilts for the cash years pay in all, `cashYearsStart` what they are counted at in the cash today,
 *       `cashYearsArrive` { [Y]: £ } the rest, coming into the cash in the tax year it is paid)
 *       (`pricesAsOf` the day of the gilt prices each listed gilt is counted at: the public list's)
 *       gilt   { index, name, account, ends, nominal, type: 'indexLinked'|'conventional'|null, status, valueToday,
 *                paysByTaxYear: { [Y]: £ }, from: [{ year, amount, kind: 'interest'|'redeemed' }], keptFor: [Y]|null,
 *                countsFor: { year, why: 'after'|'firstRung'|'cashYears' }|null, cash, start, arrives (status 'cashYears') }
 *              status 'counted'   matched to the public list, ending within the plan: what it pays counts in its years
 *                     'cashYears' a fixed-interest gilt ending before the plan's first rung year: money for its cash years
 *                     'beyond'    ends after the plan's last tax year: its value today counts in the plan's last year, money
 *                                 left at the end, never spent before (`valueBeyond`)
 *                     'ended'     its end date has passed: counted at its value with the bonds outside the ladder
 *                     'unmatched' not found on the public list of gilts (or no nominal can be read): likewise, at its value
 *       rows   heldLadderByYearOf's rows for the counted gilts
 *       others { cash, bonds, groups: { shares, singleCompany, veryVolatile, gold }, said }: the pension's lines that are not
 *              gilts, by how each is counted — the person's own `countAs` where they said (`said` true when any line does),
 *              else a fund of gold and trend as 'gold' and any other fund as 'shares'; bond funds and cash by their class
 *       isa, gia  (G) the lines in an ISA or a taxable account: { total, cash, bonds, groups, lines }, counted the same way (a gilt
 *              there at its value, with the bonds); null when the list holds none
 *   restSaidOf(g) → { byYear, all }: a short gilt's rest above its worth today in whole pounds, the total said less the worth said
 *   heldLadderByYearOf(gilts, { firstYear }) → [{ year, pays, worth, from: [{ name, amount, kind }] }]   (`worth`: what the
 *              year's share of its gilts is worth today, each gilt's value today shared across its years by what it pays in each)
 *
 * THE YEAR A GILT'S MONEY COUNTS FOR. A ladder is built with the gilt that ends just before the year it pays for, and a larger
 * gilt where no gilt ends for a year or more. So, where the person has not said otherwise (a line's `keep.taxYears`, none before
 * the tax year it ends), what a gilt repays counts for the first tax year that starts after it ends (one ending in March 2031
 * counts for 2031/32; one ending in August or November 2031 for 2032/33), but never for a year the plan pays from its cash years:
 * one ending before the plan's first rung year (`firstRung`) counts for that year. What it repays above that year's need is
 * carried forward as cash to the following years (the engine's rule: strategies/AsHeld.js, a year paid more than it needs puts
 * the rest in cash at the start of that year), never back. The one exception: a fixed-interest gilt ending before the first
 * rung year (money parked for the near years) is money for the cash years — status 'cashYears', `cash` what it pays in all,
 * counted with the cash at what it is worth today (`start`, as every other gilt on the list is), its interest and what it repays
 * above that coming into the cash in the tax year each is paid (`arrives` { [Y]: £ }); a gilt priced above what it pays in all
 * is counted at what it pays. For every other gilt, interest counts in the tax year it is paid; anything paid in the tax year we are in (or before it) is
 * carried into the next tax year (the test pays this year's months from the money outside the ladder, as it always has).
 * No pound of a listed gilt is dropped.
 *
 * `needs` is the run's own need by tax year ({ [Y]: £ today's money }); `firstYear` the tax year the plan is in today; `lastYear`
 * the plan's last tax year. The arithmetic of a gilt's payments is TransitionPlanner.standInPays's (`schedule`), never a copy.
 * Pure: no storage, no clock (`today` is handed in).
 */
import { normaliseHoldings, COUNT_AS } from '../services/HoldingsRecord.js';
import { giltOfLine, standInPays, GILT_PRICES_AS_OF } from '../services/TransitionPlanner.js';
import { taxYearStartOf } from '../services/PlanTiming.js';
import { isGiltLine } from '../services/HoldingsPaste.js';
import { SUB_ASSET_PROFILES, FUND_TAG_MAP } from '../services/SubAssetModel.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const dateOf = (iso) => new Date(String(iso).slice(0, 10) + 'T12:00:00');
const inPension = (l) => String((l && l.wrapper) || 'SIPP').toUpperCase() === 'SIPP';

/** A pension line that is a gilt: it says so, or its own evidence (SEDOL, name) names a gilt on the public list. */
export function isListedGilt(l) {
  if (!l || String(l.wrapper || '').toUpperCase() === 'CASH') return false;
  if (isGiltLine(l)) return true;
  // (E) a gilt pasted or typed as something else (cash, say) is still a gilt when its SEDOL or name is a gilt's
  return !!giltOfLine({ name: l.name, sedol: l.sedol });
}

/** What a listed gilt is worth today: its nominal at the public list's price (and index ratio), else the line's own value. */
function valueTodayOf(l, g, nominal) {
  if (g && nominal > 0 && num(g.cleanPrice) > 0) {
    if (g.type === 'conventional') return nominal * num(g.cleanPrice) / 100;
    if (num(g.indexRatio) > 0) return nominal * num(g.cleanPrice) / 100 * num(g.indexRatio);
  }
  return Math.max(0, num(l.value));
}

/** The line as standInPays reads it: an index-linked gilt with a value and no units has its nominal read from its value. */
function withNominal(l, g) {
  if (num(l.units) > 0 || !g || g.type === 'conventional') return l;
  const per = num(g.cleanPrice) / 100 * num(g.indexRatio);
  return per > 0 && num(l.value) > 0 ? { ...l, units: num(l.value) / per } : l;
}

/** One listed gilt, read (see the header). */
function giltOf(l, index, { today, needs, firstYear, lastYear, firstRung }) {
  const g = giltOfLine(l);
  const name = String(l.name || (g && g.name) || l.ticker || 'A gilt');
  const base = { index, name, account: l.account || null, ends: g && g.maturity ? String(g.maturity).slice(0, 10) : null, nominal: null, type: g ? (g.type === 'conventional' ? 'conventional' : 'indexLinked') : null, paysByTaxYear: {}, from: [], keptFor: null, countsFor: null };
  const line = withNominal(l, g);
  const p = g ? standInPays(line, { today, schedule: true }) : null;
  const nominal = p && p.nominal > 0 ? p.nominal : null;
  const valueToday = valueTodayOf(l, g, nominal || 0);
  if (!g || !p || !Array.isArray(p.payments) || p.payKind === 'value' || !nominal) return { ...base, status: 'unmatched', valueToday };
  const ends = p.matures || base.ends;
  if (!ends || dateOf(ends).getTime() < today.getTime()) return { ...base, ends, nominal, status: 'ended', valueToday };
  const endYear = taxYearStartOf(dateOf(ends));
  if (lastYear != null && endYear > lastYear) return { ...base, ends, nominal, status: 'beyond', valueToday };
  const F = Math.round(num(firstYear));
  const at = (Y) => (Y <= F ? F + 1 : Y);   // a payment this tax year (or before) is carried into the next
  const out = new Map();
  const add = (Y, amount, kind) => { if (!(amount > 0)) return; const y = at(Y); out.set(y + ':' + kind, (out.get(y + ':' + kind) || 0) + amount); };
  let redemption = 0;
  for (const x of p.payments) {
    if (x.kind === 'interest') add(taxYearStartOf(dateOf(x.on)), x.amount, 'interest');
    else redemption += x.amount;
  }
  const needOf = (Y) => (isObj(needs) ? Math.max(0, num(needs[Y])) : 0);
  const kept = l.keep && l.keep.as === 'rung' && Array.isArray(l.keep.taxYears) ? l.keep.taxYears.map(Number).filter((Y) => Y > endYear || (Y === endYear && Y > F)) : [];
  const R1 = Number.isFinite(+firstRung) && +firstRung > F ? Math.round(+firstRung) : F + 1;
  let keptFor = null, countsFor = null;
  if (kept.length) {
    // the person said which years it is for: spread by their need (evenly when no need is known)
    keptFor = kept;
    const w = kept.reduce((t, Y) => t + needOf(Y), 0);
    kept.forEach((Y) => add(Y, redemption * (w > 0 ? needOf(Y) / w : 1 / kept.length), 'redeemed'));
  } else {
    const after = endYear + 1;   // the first tax year that starts after it ends
    if (after < R1 && g.type === 'conventional') {
      // a fixed-interest gilt ending before the plan's first rung year: money for the cash years from the day it ends
      const cash = p.payments.reduce((t, x) => t + num(x.amount), 0);
      // counted with the cash at what it is worth today (never above what it pays in all); its interest and what it repays above
      // that come into the cash in the tax year each payment is paid (the tax year we are in, or a later one), each payment's
      // share of the difference (`arrives`)
      const start = Math.min(valueToday, cash);
      const arrives = {};
      if (cash > 0 && cash - start > 0) for (const x of p.payments) { const Y = Math.max(F, taxYearStartOf(dateOf(x.on))); arrives[Y] = (arrives[Y] || 0) + num(x.amount) * (cash - start) / cash; }
      return { ...base, ends, nominal, status: 'cashYears', valueToday, countsFor: { year: null, why: 'cashYears' }, cash, start, arrives, total: cash };
    }
    const Y = Math.max(after, R1);
    add(Y, redemption, 'redeemed');
    countsFor = { year: Y, why: after < R1 ? 'firstRung' : 'after' };
  }
  const from = [...out.entries()].map(([k, amount]) => { const [Y, kind] = k.split(':'); return { year: +Y, amount, kind }; }).sort((a, b) => a.year - b.year || (a.kind === 'interest' ? -1 : 1));
  const paysByTaxYear = {};
  for (const f of from) paysByTaxYear[f.year] = (paysByTaxYear[f.year] || 0) + f.amount;
  return { ...base, ends, nominal, status: 'counted', valueToday, paysByTaxYear, from, keptFor, countsFor, total: from.reduce((t, f) => t + f.amount, 0) };
}

/** The bucket a pension line that is not a gilt is in: cash, bonds, shares or diversifiers (a fund nothing places: shares). */
function bucketOf(l) {
  if (l.kind === 'cash') return 'cash';
  const key = l.subClass || FUND_TAG_MAP[String(l.ticker || '').toUpperCase()];
  const prof = key ? SUB_ASSET_PROFILES[key] : null;
  return prof && prof.bucket ? prof.bucket : 'shares';
}

/** The counted gilts' payments by tax year (see the header): the ladder the test is given, with where each year's money is from. */
/**
 * What a short gilt held for the cash years pays above its worth today, as the pages say it (status 'cashYears': `start` its worth
 * today, `cash` what it pays in all, `arrives` { [Y]: £ }): each year's part in whole pounds, the last year's taking what the
 * rounding leaves, so the rest said is the total said less the worth said (£20,994 worth today and £349 more beside £21,343 in
 * all, never £350). → { byYear: { [Y]: £ whole }, all: £ whole }.
 */
export function restSaidOf(g) {
  const start = Math.round(+(g && (g.start != null ? g.start : g.cash)) || 0), total = Math.round(+(g && (g.cash != null ? g.cash : g.amount)) || 0);
  const all = Math.max(0, total - start);
  const ys = g && g.arrives && typeof g.arrives === 'object' ? Object.keys(g.arrives).filter((Y) => +g.arrives[Y] > 0).sort((a, b) => +a - +b) : [];
  const byYear = {};
  let used = 0;
  ys.forEach((Y, i) => { const v = i === ys.length - 1 ? all - used : Math.min(all - used, Math.round(+g.arrives[Y])); byYear[Y] = Math.max(0, v); used += byYear[Y]; });
  return { byYear, all };
}

export function heldLadderByYearOf(gilts) {
  const by = new Map();
  for (const g of gilts || []) {
    if (!g || g.status !== 'counted') continue;
    // (a year's `worth`) what the gilt is worth today, shared across the years it pays by what it pays in each: the years a list
    // holds are worth what its gilts are worth today, never what the way's own rungs would cost (strategies/AsHeld.js)
    const total = g.from.reduce((t, f) => t + num(f.amount), 0);
    for (const f of g.from) {
      const r = by.get(f.year) || { year: f.year, pays: 0, worth: 0, from: [] };
      r.pays += f.amount; r.worth += total > 0 ? num(g.valueToday) * num(f.amount) / total : 0;
      r.from.push({ name: g.name, amount: f.amount, kind: f.kind, index: g.index });
      by.set(f.year, r);
    }
  }
  return [...by.values()].sort((a, b) => a.year - b.year);
}

/** The whole list, read (see the header). Null when the plan holds no list. */
export function heldListOf(scenario, { today, needs = null, firstYear = null, lastYear = null, firstRung = null } = {}) {
  const rec = normaliseHoldings(scenario && scenario.holdings);
  if (!rec.lines.length) return null;
  const day = today instanceof Date ? today : new Date(today);
  const F = firstYear != null ? firstYear : taxYearStartOf(day);
  const gilts = [];
  const others = { cash: 0, bonds: 0, groups: Object.fromEntries(COUNT_AS.map((k) => [k, 0])), said: false, lines: [] };
  const accounts = new Set();
  let listedTotal = 0;
  const outsidePension = (w) => ({ total: 0, cash: 0, bonds: 0, groups: Object.fromEntries(COUNT_AS.map((k) => [k, 0])), lines: [] });
  const accountsOut = { ISA: outsidePension(), GIA: outsidePension() };
  rec.lines.forEach((l, i) => {
    const w = String(l.wrapper || 'SIPP').toUpperCase();
    if (w === 'ISA' || w === 'GIA') {
      // (G) an ISA or taxable account on the list: its amount and how each line is counted, from the list (a gilt at its value)
      const A = accountsOut[w];
      const v = Math.max(0, num(l.value));
      A.total += v;
      if (isListedGilt(l)) { A.bonds += v; A.lines.push({ index: i, name: String(l.name || l.ticker || ''), countAs: 'bonds', value: v }); return; }
      const b = bucketOf(l);
      const as = l.countAs || (b === 'diversifiers' ? 'gold' : b === 'shares' ? 'shares' : null);
      if (as) A.groups[as] += v; else A[b === 'cash' ? 'cash' : 'bonds'] += v;
      A.lines.push({ index: i, name: String(l.name || l.ticker || ''), bucket: b, countAs: as || b, said: !!l.countAs, value: v });
      return;
    }
    if (!inPension(l)) return;
    if (l.account) accounts.add(l.account);
    if (isListedGilt(l)) { const g = giltOf(l, i, { today: day, needs, firstYear: F, lastYear, firstRung }); gilts.push(g); listedTotal += g.valueToday; return; }
    const v = Math.max(0, num(l.value));
    listedTotal += v;
    const b = bucketOf(l);
    if (l.countAs) others.said = true;
    const as = l.countAs || (b === 'diversifiers' ? 'gold' : b === 'shares' ? 'shares' : null);
    if (as) others.groups[as] += v; else others[b === 'cash' ? 'cash' : 'bonds'] += v;
    others.lines.push({ index: i, name: String(l.name || l.ticker || ''), account: l.account || null, bucket: b, countAs: as || b, said: !!l.countAs, value: v });
  });
  const counted = gilts.filter((g) => g.status === 'counted');
  const forCash = gilts.filter((g) => g.status === 'cashYears');
  const valueCounted = counted.reduce((t, g) => t + g.valueToday, 0);
  const valueForCash = forCash.reduce((t, g) => t + g.valueToday, 0);
  const valueGilts = gilts.reduce((t, g) => t + g.valueToday, 0);
  const valueBeyond = gilts.filter((g) => g.status === 'beyond').reduce((t, g) => t + g.valueToday, 0);
  return {
    gilts, rows: heldLadderByYearOf(gilts), counted: counted.length + forCash.length, valueCounted, valueGilts, valueBeyond, valueOutside: valueGilts - valueCounted - valueForCash - valueBeyond,
    valueForCash, cashYears: forCash.reduce((t, g) => t + num(g.cash), 0), cashYearsStart: forCash.reduce((t, g) => t + num(g.start), 0),
    cashYearsArrive: forCash.reduce((by, g) => { for (const [Y, v] of Object.entries(g.arrives || {})) by[Y] = (by[Y] || 0) + v; return by; }, {}),
    others, accounts: [...accounts], listedTotal, any: gilts.length > 0, asOf: rec.updatedAt || null, pricesAsOf: GILT_PRICES_AS_OF,
    isa: accountsOut.ISA.total > 0 ? accountsOut.ISA : null, gia: accountsOut.GIA.total > 0 ? accountsOut.GIA : null
  };
}
