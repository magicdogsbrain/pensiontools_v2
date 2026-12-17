/**
 * Paste your holdings (6.9.0) — a format-agnostic parser for whatever a platform page or export gives you.
 *
 * Not per-platform CSV importers: workplace pensions have no export, DIY platforms each differ and drift.
 * Instead: split the pasted text into rows and cells (tab, comma, pipe or runs of spaces), recognise
 * columns by header keywords or by cell shape (a SEDOL, an ISIN, a £ value, a unit count, a short ticker),
 * match each row to the fund catalogue (SEDOL, ticker, then name) or to the plan's gilt order sheet
 * (SEDOL, code, or maturity year), and merge into the ledger with a preview the user confirms first.
 * Client-side only. Pure: no DOM, no storage.
 */
import { FUND_CATALOGUE } from './SubAssetModel.js';
import { holdingsLines, holdingsWith } from './HoldingsRecord.js';
import { giltOfName, ilWords } from './GiltName.js';
import giltsSnapshot from '../data/giltsSnapshot.js';

// The bundled gilts by SEDOL (7.11.1): a pasted row's own SEDOL says which gilt it is, before any order is matched by year
const GILT_BY_SEDOL = new Map((Array.isArray(giltsSnapshot?.gilts) ? giltsSnapshot.gilts : []).filter((g) => g && g.isin).map((g) => [String(g.isin).toUpperCase().slice(4, 11), g]));

const up = (s) => String(s || '').toUpperCase().trim();
const SEDOL_RE = /^[B-DF-HJ-NP-TV-Z0-9]{6}\d$/i;          // 7 chars, last a check digit, no vowels
const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/i;
const TICKER_RE = /^[A-Z][A-Z0-9.\-]{1,9}$/;
const MONEY_RE = /^[£$€]?\s*-?[\d,]+(\.\d{1,2})?\s*(p|GBP|GBX)?$/i;
const NUM_RE = /^-?[\d,]+(\.\d+)?$/;

/** Split text into rows of cells; the separator is whichever gives the most consistent column count. */
export function splitRows(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/ /g, ' ')).filter((l) => l.trim().length);
  if (!lines.length) return { rows: [], sep: null };
  const seps = [{ name: 'tab', re: /\t/ }, { name: 'pipe', re: /\s*\|\s*/ }, { name: 'comma', re: /,(?=(?:[^"]*"[^"]*")*[^"]*$)/ }, { name: 'spaces', re: /\s{2,}/ }];
  let best = null;
  // Unquoted money with thousands separators splits on the comma ("£39,690.00" → "£39" + "690.00"): re-join.
  const rejoinMoney = (cells) => {
    const out = [];
    for (let i = 0; i < cells.length; i++) {
      let c = cells[i];
      // Only currency-prefixed cells: a bare "500" followed by "105.20" is units then price, not £500,105.20.
      while (i + 1 < cells.length && /^[£$€]-?\d{1,3}$/.test(c) && /^\d{3}(\.\d+)?$/.test(cells[i + 1])) { c = c + ',' + cells[i + 1]; i++; }
      out.push(c);
    }
    return out;
  };
  for (const s of seps) {
    const rows = lines.map((l) => { let cells = l.split(s.re).map((c) => c.replace(/^"|"$/g, '').trim()); if (s.name === 'comma') cells = rejoinMoney(cells); return cells.filter((c, i, a) => !(c === '' && i === a.length - 1)); });
    const counts = rows.map((r) => r.length);
    const mode = counts.sort((a, b) => a - b)[Math.floor(counts.length / 2)];
    if (mode < 2) continue;
    const consistent = rows.filter((r) => r.length === mode).length / rows.length;
    const score = mode * consistent;
    if (!best || score > best.score) best = { score, sep: s.name, rows: rows.filter((r) => r.length >= 2) };
  }
  return best ? { rows: best.rows, sep: best.sep } : { rows: lines.map((l) => [l.trim()]), sep: 'none' };
}

/** Money "£1,234.56" / "1234" / "123.4p" → number in pounds (pence → pounds). */
export function parseMoney(s) {
  const t = String(s || '').trim();
  if (!MONEY_RE.test(t)) return null;
  const pence = /p$|GBX$/i.test(t) && !/£/.test(t);
  const n = parseFloat(t.replace(/[£$€,\s]|p$|GBP$|GBX$/gi, ''));
  if (!Number.isFinite(n)) return null;
  return pence ? n / 100 : n;
}

const HEAD = {
  name: /^(investment|stock|fund|holding|name|description|security|instrument|asset)/i,
  ticker: /^(ticker|epic|code|symbol|tidm)/i,
  sedol: /^sedol/i, isin: /^isin/i,
  units: /^(units|quantity|qty|holding\s*\(units\)|units held|nominal|shares)/i,
  value: /^(value|market value|valuation|current value|total value|worth)/i,
  price: /^(price|last price|unit price|mid)/i,
  cost: /^(cost|book cost|purchase)/i
};

/** Detect columns from a header row (keywords) or from the cells' shapes. */
export function detectColumns(rows) {
  if (!rows.length) return { map: {}, hasHeader: false };
  const map = {};
  const head = rows[0];
  let hasHeader = false;
  head.forEach((c, i) => { for (const [k, re] of Object.entries(HEAD)) if (re.test(c) && map[k] == null) { map[k] = i; hasHeader = true; } });
  if (hasHeader && map.name != null) return { map, hasHeader };
  // Shape detection over the data rows
  const data = hasHeader ? rows.slice(1) : rows;
  const width = Math.max(...data.map((r) => r.length));
  const score = Array.from({ length: width }, () => ({ sedol: 0, isin: 0, ticker: 0, money: 0, num: 0, text: 0 }));
  for (const r of data) r.forEach((c, i) => {
    const t = c.trim(); if (!t) return;
    if (ISIN_RE.test(t)) score[i].isin++;
    else if (SEDOL_RE.test(t) && /\d/.test(t)) score[i].sedol++;
    else if (MONEY_RE.test(t) && /[£$€,]|\.\d{2}$/.test(t)) score[i].money++;
    else if (NUM_RE.test(t)) score[i].num++;
    else if (TICKER_RE.test(t) && t.length <= 6 && t === t.toUpperCase()) score[i].ticker++;
    else score[i].text++;
  });
  const n = data.length || 1;
  const pick = (k, min = 0.6, used = new Set(Object.values(map))) => { let best = -1, bi = null; score.forEach((s, i) => { if (!used.has(i) && s[k] / n >= min && s[k] > best) { best = s[k]; bi = i; } }); return bi; };
  if (map.isin == null) { const i = pick('isin'); if (i != null) map.isin = i; }
  if (map.sedol == null) { const i = pick('sedol'); if (i != null) map.sedol = i; }
  if (map.name == null) { const i = pick('text', 0.5); if (i != null) map.name = i; }
  if (map.ticker == null) { const i = pick('ticker', 0.6); if (i != null) map.ticker = i; }
  // Numbers: the largest money-looking column is the value; a plain number column is units
  const moneyCols = score.map((s, i) => ({ i, m: s.money + s.num })).filter((x) => !Object.values(map).includes(x.i) && x.m / n >= 0.6);
  if (moneyCols.length) {
    const avg = (i) => data.reduce((t, r) => t + (parseMoney(r[i] || '') || 0), 0) / n;
    const ranked = moneyCols.map((x) => ({ ...x, avg: avg(x.i), hasCurrency: score[x.i].money > score[x.i].num })).sort((a, b) => b.avg - a.avg);
    if (map.value == null) map.value = ranked[0].i;
    const rest = ranked.slice(1).filter((x) => !x.hasCurrency || true);
    if (map.units == null && rest.length) map.units = rest.find((x) => !x.hasCurrency)?.i ?? rest[rest.length - 1].i;
  }
  return { map, hasHeader };
}

/** Maturity year and index-linked flag from a gilt's name, e.g. "TREASURY 0.125% I/L 22/03/2031". */
export function giltFromName(name) {
  const s = up(name);
  if (!/TREASURY|GILT|T\d{2}|TR\d{2}|TG\d{2}/.test(s)) return null;
  // a Treasury bill is short-term money-market cash, not a gilt: the cash rule reads it (7.12.0, check round 2)
  if (/\bTREASURY BILLS?\b/.test(s)) return null;
  const il = ilWords(name);   // the one reading of index-linked words (GiltName.IL_WORDS): 'April' is not 'IL'
  const y4 = s.match(/\b(20\d{2}|2[0-9]{3})\b/); const dmy = s.match(/\d{2}\/\d{2}\/(20\d{2})/);
  const year = dmy ? +dmy[1] : (y4 ? +y4[1] : null);
  return { year, il };
}

/** An exchange's ticker written in a name, "(LSE:ABCD)" or "(NASDAQ:ABCD)"; a SEDOL, "(SEDOL:B3Y1JG8)". */
const IN_NAME_SEDOL = /\(\s*SEDOL\s*:\s*([0-9A-Z]{7})\s*\)/i;
const IN_NAME_TICKER = /\(\s*([A-Z]{2,8})\s*:\s*([A-Z0-9][A-Z0-9.\-]{0,9})\s*\)/;
/** The SEDOL and the exchange's ticker a name carries, and the name without them. */
export function codesInName(text) {
  let name = String(text || '');
  const s = IN_NAME_SEDOL.exec(name);
  if (s) name = name.replace(s[0], ' ');
  const t = IN_NAME_TICKER.exec(name);
  const ticker = t && !/^(SEDOL|ISIN)$/i.test(t[1]) ? t : null;
  if (ticker) name = name.replace(ticker[0], ' ');
  name = s || ticker ? name.replace(/\s+/g, ' ').trim() : String(text || '');
  return { name, sedol: s ? up(s[1]) : '', ticker: ticker ? up(ticker[2]) : '', exchange: ticker ? up(ticker[1]) : null };
}

/**
 * Parse pasted text into rows with the fields we understand.
 * @returns {{ rows: [{ line, name, ticker, sedol, isin, units, value, price, exchange? }], columns, sep, hasHeader, warnings: [] }}
 *   `exchange`: the exchange a ticker written in the name was given with ("Some Company Inc (NASDAQ:ABCD)"), present only then
 */
export function parsePaste(text) {
  const { rows, sep } = splitRows(text);
  const { map, hasHeader } = detectColumns(rows);
  const data = hasHeader ? rows.slice(1) : rows;
  const out = [];
  const warnings = [];
  const leftOut = [];   // every line that did not become a row, with the reason (6.23: nothing drops out silently)
  data.forEach((r, i) => {
    const cell = (k) => (map[k] != null ? (r[map[k]] || '').trim() : '');
    const named = cell('name') || r.find((c) => /[A-Za-z]{3,}/.test(c) && !SEDOL_RE.test(c)) || '';
    // a SEDOL or an exchange's ticker written inside the name, as a platform's export writes them: "... (SEDOL:B3Y1JG8)",
    // "Some Company Inc (NASDAQ:ABCD)" — read, and taken out of the name
    const inName = codesInName(named);
    const name = inName.name;
    const sedol = [cell('sedol'), inName.sedol, ...r].map((c) => String(c || '').trim()).find((c) => SEDOL_RE.test(c) && /\d/.test(c) && !/^[A-Z]+$/.test(c)) || '';
    const isin = [cell('isin'), ...r].map((c) => c.trim()).find((c) => ISIN_RE.test(c)) || '';
    let ticker = cell('ticker'); if (!TICKER_RE.test(up(ticker)) || up(ticker) === up(sedol)) ticker = '';
    if (!ticker && inName.ticker) ticker = inName.ticker;
    const exchange = inName.ticker && up(ticker) === up(inName.ticker) ? inName.exchange : null;
    const units = map.units != null ? parseMoney(cell('units')) : null;
    // a cash line with its amount in the units column alone (a platform lists cash as so many pounds): that is its value
    const value = parseMoney(cell('value')) ?? (/^cash\b/i.test(name) && units != null ? units : null);
    const price = map.price != null ? parseMoney(cell('price')) : null;
    const skip = (why) => { warnings.push('Row ' + (i + 1) + ' skipped: ' + why); leftOut.push({ line: i + 1, text: (name || r.join(' ')).trim().slice(0, 60), why }); };
    if (!name && !ticker && !sedol) { skip('no name, ticker or SEDOL'); return; }
    if (/^total/i.test(name) || /^cash$/i.test(name) && value == null) { leftOut.push({ line: i + 1, text: name.slice(0, 60), why: /^total/i.test(name) ? 'a total line, not a holding' : 'a cash heading with no value' }); return; }
    if (value == null && units == null && !ticker && !sedol) { skip('no units or value found'); return; }
    out.push({ line: i + 1, name, ticker: up(ticker), sedol: up(sedol) || null, isin: up(isin) || null, units: units != null ? units : null, value: value != null ? Math.round(value) : null, price, ...(exchange ? { exchange } : {}) });
  });
  if (!out.length) warnings.push('Nothing recognisable was pasted — copy the holdings table from your platform page (name, units, value) and try again.');
  return { rows: out, columns: map, sep, hasHeader, warnings, leftOut };
}

// ---- "What is this?" — every pasted line counts (6.23; research/v7/v6-usability-audit.md §2.9) ----

/** The answers to "What is this?" for a line the tool cannot recognise. The sub-class is a plain stand-in for the bucket. */
export const CATEGORY_CHOICES = [
  { key: 'shares', label: 'Shares', subClass: 'worldGrowth', kind: null },
  { key: 'bonds', label: 'Bonds', subClass: 'globalAggHedged', kind: null },
  { key: 'cash', label: 'Cash', subClass: 'moneyMarket', kind: 'cash' },
  { key: 'diversifiers', label: 'Gold and trend', subClass: 'gold', kind: null },
  { key: 'unknown', label: 'Don\'t know', subClass: null, kind: null }
];

/**
 * The answers offered first for a line named with an exchange's ticker that is no fund we know ("Some Company Inc (NASDAQ:ABCD)"):
 * one company's shares, or something very volatile (a tracker of a crypto coin). Each is counted in the test as the person says
 * (the line's `countAs`, HoldingsRecord.COUNT_AS), in the shares bucket.
 */
export const SHARE_CHOICES = [
  { key: 'singleCompany', label: 'One company’s shares', subClass: 'worldGrowth', kind: null, countAs: 'singleCompany' },
  { key: 'veryVolatile', label: 'Very volatile (such as a crypto tracker)', subClass: 'worldGrowth', kind: null, countAs: 'veryVolatile' }
];
const ALL_CHOICES = [...SHARE_CHOICES, ...CATEGORY_CHOICES];
/** The answers "What is this?" offers for a row: one company's shares first for a row named with an exchange's ticker. */
export function categoryChoicesFor(row) {
  return row && row.exchange ? ALL_CHOICES : CATEGORY_CHOICES;
}

/** A matched row (or a ledger line) with the person's answer applied: the bucket chosen, or none for "don't know". No undefined. */
export function categorise(row, key) {
  const c = ALL_CHOICES.find((x) => x.key === key) || CATEGORY_CHOICES[CATEGORY_CHOICES.length - 1];
  const out = { ...(row || {}), subClass: c.subClass, kind: c.kind, category: c.key };
  if (c.countAs) out.countAs = c.countAs; else delete out.countAs;
  if (out.match) out.match = { ...out.match, kind: c.kind === 'cash' ? 'cash' : (c.subClass ? 'chosen' : 'none'), subClass: c.subClass, confidence: 'chosen', ticker: out.match.ticker || '', name: out.match.name || out.name || '' };
  return out;
}

/** Does a ledger line still need the person to say what it is? Placed lines: a sub-class, a gilt or cash kind, a catalogue ticker, a gilt code, or a bank (CASH) wrapper. */
export function needsCategory(line) {
  const l = line || {};
  if (l.subClass) return false;
  if (l.kind === 'gilt' || l.kind === 'cash') return false;
  if (String(l.wrapper || '').toUpperCase() === 'CASH') return false;
  const t = up(l.ticker);
  if (t && (CATALOGUE_TICKERS.has(t) || isGiltCode(t))) return false;
  return true;
}

const gbpWhole = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

/**
 * What a paste came to: every line read, the ones recognised, the ones not, the ones marked "don't know", and the
 * lines left out with the reason — as figures and as one plain paragraph.
 */
export function pasteSummary({ parsed, matched }) {
  const rows = (matched || []);
  const val = (r) => (r && r.value != null ? +r.value : 0);
  const unrecognised = rows.filter((r) => r.match && r.match.kind === 'none' && r.category !== 'unknown');
  const unknown = rows.filter((r) => r.category === 'unknown');
  const recognised = rows.filter((r) => !unrecognised.includes(r) && !unknown.includes(r));
  const sum = (xs) => xs.reduce((t, r) => t + val(r), 0);
  const leftOut = (parsed && parsed.leftOut) || [];
  const parts = [plural(rows.length, 'line', 'lines') + ' read, ' + gbpWhole(sum(rows)) + ' in all.'];
  if (recognised.length && (unrecognised.length || unknown.length)) parts.push(plural(recognised.length, 'line', 'lines') + ' recognised (' + gbpWhole(sum(recognised)) + ').');
  if (unrecognised.length) parts.push(plural(unrecognised.length, 'line', 'lines') + ' (' + gbpWhole(sum(unrecognised)) + ') ' + (unrecognised.length === 1 ? 'is' : 'are') + ' not known to us. ' + (unrecognised.length === 1 ? 'It counts' : 'They count') + ' as shares as ' + (unrecognised.length === 1 ? 'it is' : 'they are') + '; you can say what each is under "What is this?".');
  if (unknown.length) parts.push(plural(unknown.length, 'line', 'lines') + ' (' + gbpWhole(sum(unknown)) + ') ' + (unknown.length === 1 ? 'is' : 'are') + ' marked "don\'t know": ' + (unknown.length === 1 ? 'it stays' : 'they stay') + ' on your record and ' + (unknown.length === 1 ? 'counts' : 'count') + ' in the total, but not in the mix until you say what ' + (unknown.length === 1 ? 'it is' : 'they are') + '.');
  if (leftOut.length) parts.push('Left out: ' + leftOut.map((x) => 'line ' + x.line + (x.text ? ' "' + x.text + '"' : '') + ' (' + x.why + ')').join('; ') + '.');
  return {
    pastedCount: rows.length, pastedTotal: sum(rows),
    recognisedCount: recognised.length, recognisedTotal: sum(recognised),
    unrecognised: unrecognised.map((r) => ({ line: r.line, name: r.name, value: val(r) })), unrecognisedTotal: sum(unrecognised),
    unknownCount: unknown.length, unknownTotal: sum(unknown),
    leftOut, text: parts.join(' ')
  };
}

/**
 * Match parsed rows to the catalogue and to the plan's gilt order sheet.
 * @param {object} o { catalogue = FUND_CATALOGUE, orders = [] (plan document order sheet), wrapper }
 */
/** Do a pasted name and a catalogue name describe the same thing? Any shared word of 4+ letters, or the ticker itself in the name. */
export function namesAgree(pasted, catalogueName, ticker) {
  const words = (t) => new Set(String(t || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !/^(FUND|TRUST|ACC|DIST|INC|GBP|CLASS|UNITS|SHARES|INDEX|ETF|PLC|THE|AND)$/.test(w)));
  const a = words(pasted), b = words(catalogueName);
  if (ticker && String(pasted).toUpperCase().includes(String(ticker).toUpperCase())) return true;
  for (const w of a) if (b.has(w)) return true;
  return b.size === 0;   // a catalogue name with no distinctive word cannot disagree
}

/** Does a ticker-column cell look like a gilt's exchange code (T31, TR31, TG54, TN28, T26A)? "CGT", "PNL" do not. */
export function isGiltCode(ticker) { return /^T[A-Z]?\d{2}[A-Z]?$/.test(up(ticker)); }
/**
 * The ONE rule for "this line is a gilt held directly" (step F6): its kind says so, or it has no kind and no sub-class of its
 * own and its code is a gilt's (a code typed in the full view's editable row stores no kind; older records have such lines too). Money in
 * the bank (a CASH account) is never a gilt. What you hold (answers/plan/hold.js countedAs), its row words and the held mix
 * (Holdings.giltsAsBonds) all read it.
 */
export function isGiltLine(line) {
  const l = line || {};
  if (String(l.wrapper || '').toUpperCase() === 'CASH') return false;
  if (l.kind) return l.kind === 'gilt';   // a line that says what it is (a fund, cash) is that, whatever its code looks like
  return !l.subClass && isGiltCode(l.ticker);
}

export function matchRows(rows, { catalogue = FUND_CATALOGUE, orders = [], wrapper = 'SIPP' } = {}) {
  const byTicker = new Map(catalogue.map((f) => [up(f.ticker), f]));
  const norm = (s) => up(s).replace(/[^A-Z0-9]/g, '');
  return rows.map((r) => {
    let match = null;
    // Gilts first: SEDOL, code, then maturity year + index-linked
    if (orders.length) {
      const g = giltFromName(r.name);
      // a name whose coupon and date are a conventional gilt's (7.6.0) is never the plan's index-linked gilt of that year
      const conventional = !ilWords(r.name) && (giltOfName(r.name) || {}).type === 'conventional';
      // a row whose own SEDOL names a gilt (7.11.1) is that gilt: never another order's by its code or its year, and never
      // given the order's SEDOL in place of its own — a conventional gilt took an index-linked rung's identity that way
      const own = r.sedol ? GILT_BY_SEDOL.get(up(r.sedol)) : null;
      const ownIsOrder = (x) => !own || !x.sedol || up(x.sedol) === up(r.sedol);
      const o = orders.find((x) => r.sedol && up(x.sedol) === r.sedol) || orders.find((x) => r.ticker && up(x.tidm) === r.ticker && ownIsOrder(x))
        // by its year only when its own name says index-linked (7.11.1): "Treasury 2029" alone could be any gilt of 2029
        || (g && g.year && g.il && !conventional && !own ? orders.find((x) => x.matures && +String(x.matures).slice(0, 4) === g.year) : null);
      if (o) {
        const confidence = r.sedol && up(o.sedol) === r.sedol ? 'sedol' : r.ticker && up(o.tidm) === r.ticker ? 'code' : 'year';
        // matched by its year: it keeps its own name (what the platform called it), and the order's code to be read by
        match = { kind: 'gilt', ticker: up(o.tidm), name: confidence === 'year' && r.name ? r.name : o.name, sedol: r.sedol || o.sedol || null, confidence, subClass: 'indexLinked' };
      }
    }
    if (!match) {
      let c = r.ticker && byTicker.get(r.ticker);
      // A stray code in the ticker column (a statement's "CGT" or "P&L" heading, a platform's own reference) must
      // not out-vote the fund's own name: the catalogue fund's name has to share a word with the pasted name (6.12.5).
      if (c && r.name && !namesAgree(r.name, c.name, c.ticker)) c = null;
      if (!c && r.name) {
        // Name match: strip the noise words both sides, then the longest catalogue name contained in the
        // pasted name (or containing it) wins; Acc / Dist decided by the pasted name, Acc by default.
        const strip = (s) => up(s).replace(/\b(UCITS|ETF|GBP|USD|FUND|PLC|INC|ACC|DIST|ACCUMULATION|INCOME|DISTRIBUTING|HEDGED|CLASS|[A-Z]\s*SHARES?)\b/g, '').replace(/\(.*?\)/g, '').replace(/[^A-Z0-9]/g, '');
        const rn = strip(r.name);
        const wantsDist = /\bDIST|DISTRIBUTING|\bINC\b|INCOME UNITS/i.test(r.name) && !/ACC/i.test(r.name);
        // A catalogue name found INSIDE the pasted name is a better match than the reverse (the pasted
        // "Vanguard FTSE All-World" must not resolve to "…All-World High Div Yield"); longest such name wins.
        const cands = catalogue.map((f) => ({ f, s: strip(f.name) })).filter((x) => x.s.length >= 6 && (rn.includes(x.s) || (rn.length >= 10 && x.s.includes(rn))))
          .map((x) => ({ ...x, inside: rn.includes(x.s) ? 1 : 0, distOk: (/\(DIST\)|\bDIST\b/i.test(x.f.name) === wantsDist) ? 1 : 0 }))
          .sort((a, b) => b.inside - a.inside || (a.inside ? b.s.length - a.s.length : a.s.length - b.s.length) || b.distOk - a.distOk);
        c = cands.length ? cands[0].f : null;
      }
      if (c) match = { kind: 'catalogue', ticker: up(c.ticker), name: c.name, subClass: c.subClass, confidence: r.ticker && byTicker.has(r.ticker) ? 'ticker' : 'name' };
    }
    // a row whose own SEDOL is a gilt's on the public list, under a name we cannot read as a gilt's (a platform's export:
    // "UK(GOVT OF) IDX/LKD SNR 22/03/2040 GBP (SEDOL:…)"): that gilt, under its name on the list
    if (!match && r.sedol && !giltFromName(r.name) && GILT_BY_SEDOL.has(up(r.sedol))) {
      const g = GILT_BY_SEDOL.get(up(r.sedol));
      match = { kind: 'gilt', ticker: up(g.tidm || ''), name: g.name || r.name, sedol: up(r.sedol), confidence: 'sedol', subClass: g.type === 'conventional' ? 'longGilts' : 'indexLinked' };
    }
    if (!match && giltFromName(r.name)) {
      const g = giltFromName(r.name);
      // The ticker column is kept only when it IS a gilt code (TR31, T31, TG54). Anything else there — a statement's
      // "CGT" or "P&L" heading — is not this gilt's code: use the one derived from its maturity year, or none, so the
      // line can never be keyed on a fund's ticker and folded into that fund (6.13.5; the rest of the 6.12.5 fix).
      // A conventional gilt its name names (its coupon and date, GiltName) takes its own code (7.6.0): the guess "T" + the
      // year is an index-linked gilt's code for 2027, 2028 and 2029, and would price and match it as one.
      // 7.12.0 (walks3 W7-H1): the gilt its name names, of either kind (GiltName.giltOfName: no index-linked words = an ordinary
      // gilt; a code in the name; its year and coupon), never a code guessed from the year: a name that fits more than one
      // gilt is a gilt with no code, its kind from its words
      const named = giltOfName(r.name);
      const own = named ? up(named.tidm) : '';
      // the row's own SEDOL names the gilt (7.11.1): its code and its kind, never a code guessed from the year ("T29" is an
      // index-linked gilt's, and would fold a conventional gilt into that rung's line)
      const bySedol = r.sedol ? GILT_BY_SEDOL.get(up(r.sedol)) : null;
      const sedolCode = bySedol && bySedol.tidm ? up(bySedol.tidm) : '';
      const ticker = bySedol ? (sedolCode || '') : isGiltCode(r.ticker) ? r.ticker : own;
      const il = bySedol ? bySedol.type !== 'conventional' : named ? named.type !== 'conventional' : g.il;
      match = { kind: 'gilt', ticker, name: r.name, sedol: r.sedol, confidence: bySedol ? 'sedol' : 'name-only', subClass: il ? 'indexLinked' : 'longGilts' };
    }
    if (!match && /\bCASH\b|MONEY MARKET|CSH2|LIQUIDITY|OVERNIGHT|ULTRASHORT|TREASURY BILL|STERLING LIQUID/i.test(r.name)) match = { kind: 'cash', ticker: 'CSH2', name: r.name, subClass: 'moneyMarket', confidence: 'name' };
    return { ...r, wrapper, match: match || { kind: 'none', confidence: 'none' } };
  });
}

const CATALOGUE_TICKERS = new Set(FUND_CATALOGUE.map((f) => up(f.ticker)));
/** Is a ledger line a gilt? true / false when it says so or is a catalogue fund; null when it cannot be told. */
function lineIsGilt(l) {
  if (l.kind === 'gilt') return true;
  if (l.kind) return false;
  if ((l.subClass === 'indexLinked' || l.subClass === 'longGilts') && isGiltCode(l.ticker)) return true;   // a line saved before `kind` was kept: index-linked or conventional
  return CATALOGUE_TICKERS.has(up(l.ticker)) ? false : null;
}

/** The ticker matchRows gives a line it reads as cash by its name: a stand-in for the money-market bucket, not the line's own. */
const CASH_STAND_IN = 'CSH2';
/** The bundled list's money-market fund that the stand-in names (FundCatalogue: the fund behind the ticker). */
const STAND_IN_FUND = (FUND_CATALOGUE.find((f) => up(f.ticker) === CASH_STAND_IN) || { name: '' }).name;
/** A name as an identity: case, spacing and punctuation left out. */
const nameKey = (s) => up(s).replace(/[^A-Z0-9]/g, '');
/**
 * Is a ledger line the money-market fund itself, held under the stand-in's ticker — not a cash account given the stand-in?
 * Its name agrees with the fund's ("Lyxor Smart Overnight Return" for "Amundi Smart Overnight Return"), and it was not kept
 * as cash. A line saved before `kind` was kept, under the stand-in and named as plain cash ("Cash", "Cash - income
 * account"), is a cash account: known by its name alone.
 */
const isStandInFund = (l) => up(l.ticker) === CASH_STAND_IN && l.kind !== 'cash' && namesAgree(l.name || '', STAND_IN_FUND, CASH_STAND_IN);

/**
 * The line a pasted cash row is (6.55.0): a cash row has no ticker of its own — matchRows reads it by its name and gives it
 * the money-market stand-in, and a line answered "Cash" has the row's — so it is known by its name in its account, as a
 * fund is by its ticker. In order: the same SEDOL; a cash line of that account — no ticker, kept as cash, or the stand-in
 * on a line that is not the money-market fund (isStandInFund) — under the same name (case and spacing aside), that this
 * paste has not already taken (two accounts listed under one name are two lines); then the row's own ticker, the stand-in
 * only on the money-market fund itself, and only for a row whose name agrees with it (the fund the platform names
 * otherwise, "Lyxor" for "Amundi"). So a cash line pasted again updates itself, two cash accounts are never one line, and
 * a plain cash line never overwrites a money-market fund held by its ticker, nor another cash account. -1 when none.
 */
function cashLineIndex(out, m, { ticker, inAccount, seen }) {
  const at = (pred) => out.findIndex((l) => inAccount(l) && pred(l));
  const name = nameKey(m.match.name || m.name);
  let i = m.sedol ? at((l) => up(l.sedol) === m.sedol) : -1;
  if (i < 0 && name) i = at((l) => (l.kind === 'cash' || !up(l.ticker) || (up(l.ticker) === CASH_STAND_IN && !isStandInFund(l))) && nameKey(l.name) === name && !seen.has(l));
  if (i < 0 && ticker) i = at((l) => up(l.ticker) === ticker && (ticker !== CASH_STAND_IN || (isStandInFund(l) && namesAgree(m.match.name || m.name, l.name || '', l.ticker))));
  return i;
}

/** A holding's name as an identity for a paste: the company or fund, its share-class and legal words left out. */
const holdingKey = (s) => up(s).replace(/\b(PLC|LTD|LIMITED|ORD|ORDINARY|SHARES?|GBP|\d+(\.\d+)?P|CLASS [A-Z]|ACC|INC|THE)\b/g, '').replace(/[^A-Z0-9]/g, '');
/** Do two names name one holding? The same key, or one key the start of the other (at least five letters). */
function sameHolding(a, b) {
  const x = holdingKey(a), y = holdingKey(b);
  if (x.length < 5 || y.length < 5) return x.length > 0 && x === y;
  return x === y || x.startsWith(y) || y.startsWith(x);
}

/**
 * Merge matched rows into the ledger: update lines we recognise (by ticker, else SEDOL; a cash row by its name:
 * cashLineIndex), add the rest, and report lines in the same wrapper that were not in the paste (probably sold). A gilt and
 * a fund are never merged.
 */
export function mergeLedger(ledger, matched, { wrapper = 'SIPP' } = {}) {
  const out = (ledger || []).map((l) => ({ ...l }));
  const added = [], updated = [], skipped = [];
  const seen = new Set();
  for (const m of matched) {
    if (m.match.kind === 'none' && !m.name) { skipped.push(m); continue; }
    // A gilt never takes a pasted ticker-column cell that is not a gilt code (matchRows already drops it; this holds
    // for a match built any other way too).
    const isGilt = m.match.kind === 'gilt';
    const ticker = m.match.ticker || (isGilt && !isGiltCode(m.ticker) ? '' : m.ticker) || '';
    // Lines of different kind are never one line: a gilt does not update a fund, nor a fund a gilt, whatever
    // ticker or SEDOL they appear to share. A ledger line that says nothing and is not a catalogue fund may be either.
    const sameKind = (l) => { const g = lineIsGilt(l); return g == null || m.match.kind === 'none' || g === isGilt; };
    const inAccount = (l) => (l.wrapper || 'SIPP').toUpperCase() === wrapper && sameKind(l);
    const cash = m.match.kind === 'cash';
    const key = (l) => inAccount(l) && ((ticker && up(l.ticker) === ticker) || (m.sedol && up(l.sedol) === m.sedol));
    // a row with no code of its own is the line held under its name (7.12.0, walks3 W7-H1: "Unilever plc" is the Unilever
    // line held as ULVR): pasting the same holdings again updates them, never adds them twice
    const byName = (l) => inAccount(l) && !seen.has(l) && sameHolding(l.name, m.match.name || m.name);
    let idx = cash ? cashLineIndex(out, m, { ticker, inAccount, seen }) : out.findIndex(key);
    if (idx < 0 && !cash && !ticker && !m.sedol) idx = out.findIndex(byName);
    // No `undefined` values: Firestore refuses them and the whole settings save fails (6.10.5). A cash line updated keeps
    // its own ticker (none, for a line typed as cash): the stand-in is never its identity.
    // a cash line read by its name (matchRows gives it the money-market stand-in's ticker) is cash, never that fund: no ticker
    // but the row's own (one-entry round); a line updated keeps its own, as before
    const ownTicker = cash ? (m.ticker && up(m.ticker) !== CASH_STAND_IN ? up(m.ticker) : null) : ticker;
    const line = { ticker: (cash || !ticker) && idx >= 0 ? (out[idx].ticker ?? null) : ownTicker, name: m.match.name || m.name || '', wrapper, value: m.value != null ? m.value : (idx >= 0 ? out[idx].value : 0), units: m.units != null ? m.units : (idx >= 0 ? (out[idx].units ?? null) : null), sedol: m.match.sedol || m.sedol || null };
    const sc = m.match.subClass || (idx >= 0 ? out[idx].subClass : null); line.subClass = sc || null;   // null, never missing: a "don't know" line is on the record, unplaced (6.23)
    const kind = m.match.kind === 'gilt' ? 'gilt' : m.match.kind === 'cash' ? 'cash' : null; if (kind) line.kind = kind;
    if (m.countAs) line.countAs = m.countAs;   // how the person said the line is counted (one company's shares, say)
    if (idx >= 0) { out[idx] = { ...out[idx], ...line }; updated.push(line); seen.add(out[idx]); }
    else { out.push(line); added.push(line); seen.add(out[out.length - 1]); }
  }
  const unseen = out.filter((l) => (l.wrapper || 'SIPP').toUpperCase() === wrapper && !seen.has(l));
  return { ledger: out, added, updated, unseen, skipped };
}

/**
 * A paste applied to the record, exactly as the planner's paste overlay applies it (index.html applyPasteHoldings, the
 * "what you hold" branch; 6.43.0, lifted pure): the parsed rows matched against the catalogue and the plan's order sheet,
 * each line the person answered "What is this?" for categorised, the matches merged into the record's lines (mergeLedger:
 * a line it recognises is updated, the rest added, a gilt and a fund never one line), and the record stamped as a paste.
 * @param {object} record   the holdings record (any shape normaliseHoldings takes)
 * @param {Array} rows      parsePaste(text).rows
 * @param {object} answers  { [line number]: 'shares' | 'bonds' | 'cash' | 'diversifiers' | 'unknown' } for lines not recognised
 *                          (a line named with an exchange's ticker also 'singleCompany' | 'veryVolatile': SHARE_CHOICES)
 * @param {string} wrapper  'SIPP' | 'ISA' | 'GIA' | 'CASH' — where these lines are held
 * @param {{ today: string|Date, orders?: Array }} o   the day of the write; the plan document's order sheet to match gilts against
 * @returns {{ record, matched, added, updated, unseen, skipped }}  `unseen`: lines of that wrapper the paste did not mention (sold?) — never removed here
 */
export function applyPaste(record, rows, answers = {}, wrapper = 'SIPP', { today, orders = [], everything = false } = {}) {
  const read = matchRows(Array.isArray(rows) ? rows : [], { orders: Array.isArray(orders) ? orders : [], wrapper });
  const said = { ...rememberedAnswersOf(record, read, wrapper), ...(answers || {}) };
  const matched = read.map((r) => {
    const key = said[r.line];
    return r.match && r.match.kind === 'none' && key && categoryChoicesFor(r).some((c) => c.key === key) ? categorise(r, key) : r;
  });
  const merged = mergeLedger(holdingsLines(record), matched, { wrapper });
  // (one-entry round) "This paste is everything in this account": the account's lines the paste did not name are taken off
  const dropped = everything ? merged.unseen : [];
  const lines = dropped.length ? merged.ledger.filter((l) => !dropped.includes(l)) : merged.ledger;
  return { record: holdingsWith(record, { kind: 'merge', lines, source: 'paste' }, { today }), matched, added: merged.added, updated: merged.updated, unseen: everything ? [] : merged.unseen, dropped, skipped: merged.skipped };
}

/**
 * (one-entry round) The answers to "What is this?" already given for a line on the saved list: a pasted row the tool cannot
 * read by itself, of the same account, that names a line on the list said as something (one company's shares, very volatile,
 * or a class) is taken as that again, so nothing is asked twice. { [row.line]: key } for those rows; rows read by
 * themselves (a gilt, a catalogue fund, cash) are not in it.
 */
export function rememberedAnswersOf(record, matched, wrapper = 'SIPP') {
  const w = String(wrapper || 'SIPP').toUpperCase();
  const saved = holdingsLines(record).filter((l) => l && String(l.wrapper || 'SIPP').toUpperCase() === w && l.kind !== 'gilt');
  const out = {};
  for (const r of Array.isArray(matched) ? matched : []) {
    if (!r || !r.match || r.match.kind !== 'none') continue;
    const l = saved.find((x) => (r.sedol && x.sedol && up(x.sedol) === up(r.sedol)) || sameHolding(x.name, r.name));
    if (!l) continue;
    const key = l.countAs ? l.countAs : l.kind === 'cash' ? 'cash' : savedClassKey(l.subClass);
    if (key && categoryChoicesFor(r).some((c) => c.key === key)) out[r.line] = key;
  }
  return out;
}
/** The answer a saved line's sub-class stands for: the choice with that sub-class, else none. */
const savedClassKey = (sub) => { const c = CATEGORY_CHOICES.find((x) => x.subClass && x.subClass === sub); return c ? c.key : null; };
