/**
 * THE TEST AS HELD — its inputs, made whole (engine lane). Two optional, in-memory inputs the one test reads when they are
 * given (strategies/stressTest.js stressTestStrategy: `p.held`, `p.pensionDraw`); with neither, every run is the run it
 * always was. Nothing here is stored, and nothing here runs: it only checks and fills.
 *
 *   held = {
 *     ladder:  [{ year, pays, worth }],  the tax years (2031 = 2031/32) the person's ladder pays, and how much, today's money —
 *                                   a ladder way's cash years count when their money is held set aside for them; `worth`
 *                                   (optional, from a list of what is held) what that year's share of the gilts is worth today
 *     outside: { shares, cash, bonds, diversifiers, own: [{ amount, growth, swings, link } | { amount, preset }] },
 *                                   money not in the ladder, today's money (services/OwnHolding.js for `own`); on Pots &
 *                                   Valves and Buckets, the pension's pots by class (`diversifiers` is read there only; on
 *                                   a ladder way it is a holding of one's own on the gold preset). A list of such objects is
 *                                   several pots held in different places (a second pension, say): summed by class
 *     order:   ['cash', 'bonds', 'own', 'shares'],   optional, the order the outside money pays a year the ladder does not;
 *                                   an inner list is a tie, drawn in proportion: ['cash', 'bonds', ['own', 'shares']]
 *     sale:    { from: 'high' | 'start', fall, aboveAge | lastYears }   optional, a sale of ladder years on a fall, as a try
 *                                   (the rotation's rule; absent: the way's own — the running high, its trigger, above its cut age)
 *     lessWhenShort: 0.1            optional, a try: in a year whose own money runs short, up to this share less is taken before
 *                                   money held for later years is used (0 to 0.5; absent or 0: as always)
 *     noSale:  true                 optional, a try: no sale after a fall on a way whose own rule sells (the ladder with
 *                                   rotation): every gilt is kept (a `sale` given as a try still sells)
 *   }
 *   pensionDraw = { monthly, rises: 'prices' | 'none', untilTaxYear }   what is taken from the pension before tax, a month,
 *                                   today's money, for every tax year to `untilTaxYear` (inclusive); after it the plan's own steps
 */

/**
 * Whether a run as held sells ladder years on a fall: the ladder with rotation by its own rule (unless `noSale`), any ladder way with
 * a `sale` given as a try. `H` is normaliseHeld's. The one place the test as held decides it (strategies/stressTest.js).
 */
export const heldSellsOf = (strategyId, H) => (strategyId === 'gilt-rotation' && !(H && H.noSale)) || !!(H && H.sale);

/** The ways that can run as held, and the reason key for every other. */
export const AS_HELD_LADDER_WAYS = Object.freeze(['full-il-gilt', 'gilt-rotation']);
export const AS_HELD_POT_WAYS = Object.freeze(['pots-and-valves', 'buckets-in-order']);
export const canRunAsHeld = (strategyId) => AS_HELD_LADDER_WAYS.includes(strategyId) || AS_HELD_POT_WAYS.includes(strategyId);

/**
 * Why a plan cannot be run as held (never a guess):
 *   wayNotHeld   its way of drawing buys its income inside the test (Ladder & Ratchet, the floors, Bridge & engine): what a person
 *                holds cannot stand in for what the test buys as it goes
 *   saving       the plan's first year of drawing is still ahead: what is held today is not what will be held then
 *   noHeld       nothing was said about what is held (and no pension draw either)
 *   noPlan       there is no plan to read
 */
export const HELD_REASONS = Object.freeze({ wayNotHeld: 'wayNotHeld', saving: 'saving', noHeld: 'noHeld', noPlan: 'noPlan' });

/**
 * Each simplification a run as held makes, by key (a result's `assumes` lists the ones it made). The words are ours, for
 * the code and the lead; a page words them itself.
 */
export const ASSUMES = Object.freeze({
  cashHoldsValue: 'Cash outside the ladder keeps its real value (as the ladder engines hold cash and the money left over).',
  bondsHoldValue: 'Bonds outside the ladder keep their real value: no market move, no default.',
  sharesOnShareSeries: 'Shares outside the ladder follow the test\'s one share series, charged at the plan\'s fund and platform charges.',
  ownByFigures: 'A holding of your own follows its stated growth, swings and link to shares, from its own seeded stream, charged like shares.',
  drawnMonthly: 'A year the ladder does not pay, or pays short, is paid from the money outside it month by month, in the order given.',
  rungSurplusToCash: 'A ladder year that pays more than the year needs puts the rest in cash when it pays.',
  diversifiersAsGold: 'On a ladder way, diversifiers held outside the ladder are taken as a holding of your own on the gold preset.',
  ladderPricedAsWay: 'The ladder years held are valued as the way values its own rungs (each rising from its cost to what it pays).',
  ladderAtListWorth: 'The ladder years held are worth what the listed gilts are worth today (each gilt shared across the years it pays by what it pays in each), rising to what they pay as the way values its own rungs.',
  ladderYearsOutsidePlan: 'Ladder years before the run starts or after the plan ends are left out.',
  potsStartAsHeld: 'The pension\'s pots start as held; the way\'s own floors and targets stay as planned.',
  isaAsPlanned: 'The ISA and the taxable account are as the plan has them.',
  ownInSharesPot: 'A holding of your own sits inside the shares pot and is drawn and moved in proportion with it.',
  drawInPounds: 'For the years given, the pension pays the stated draw whatever the plan\'s steps say; the way\'s cut rule does not cut it.',
  drawLevelAt2_5: 'A draw that does not rise loses real value at a fixed 2.5% a year (the ladder engines\' assumption for sums fixed in pounds).',
  lumpInDrawYearsAsCash: 'A lump sum you expect in a year your amount covers is counted as cash you hold from that year, at its own pounds (one not in a pension is not grossed up for tax).',
  drawLevelByFuture: 'A draw that does not rise loses real value with each future\'s own prices.',
  saleOnFall: 'Ladder years are sold on a fall, as a try: the rule given, never bought back.',
  laterYearsPay: 'A year its own money cannot pay is paid from the ladder years held for later, counted at what they are worth then if yields do not change. A gilt sold before it ends can fetch more or less than that on the day.',
  // (a try: held.lessWhenShort) the share said is the one tried, so this line is words made from it (listed only on a run that used it)
  lessWhenShort: (share) => 'In a year its own money cannot pay, up to ' + Math.round(share * 100) + '% less is taken, before money held for later years is used. That year counts as paid.'
});

/** The ladder engines' fixed inflation for sums fixed in pounds (services/PlanNeed.js lumpyByYear's assumedCpi). */
export const LADDER_LEVEL_CPI = 0.025;
export const DEFAULT_ORDER = Object.freeze(['cash', 'bonds', 'own', 'shares']);
const KINDS = DEFAULT_ORDER;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : 0));
const pos = (v) => Math.max(0, num(v));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The order as groups (each a list of kinds drawn in proportion), every kind once, the missing ones after in the default order. */
export function orderOf(order) {
  const seen = new Set();
  const groups = [];
  for (const g of Array.isArray(order) ? order : []) {
    const kinds = (Array.isArray(g) ? g : [g]).filter((k) => KINDS.includes(k) && !seen.has(k));
    kinds.forEach((k) => seen.add(k));
    if (kinds.length) groups.push(kinds);
  }
  for (const k of KINDS) if (!seen.has(k)) groups.push([k]);
  return groups;
}

/** A sale on a fall made whole, or null (the way's own rule). */
export function saleOf(sale) {
  if (!isObj(sale)) return null;
  const out = {};
  if (sale.from === 'start' || sale.from === 'high') out.from = sale.from;
  const f = num(sale.fall);
  if (f > 0) out.fall = f > 1 ? Math.min(0.95, f / 100) : Math.min(0.95, f);
  if (num(sale.lastYears) > 0) out.lastYears = Math.round(num(sale.lastYears));
  else if (num(sale.aboveAge) > 0) out.aboveAge = Math.round(num(sale.aboveAge));
  return Object.keys(out).length ? out : null;
}

/**
 * `held` made whole: { ladder: [{ year, pays }] by year (one entry a year, summed), outside: { shares, cash, bonds, diversifiers,
 * own: [raw holdings with an amount] }, order: groups, sale, cashArrives?: [{ year, amount }] (money coming into the cash in a
 * tax year) }. Null when it says nothing at all. `own` is passed on as given
 * (services/OwnHolding.js normaliseOwn reads it where it is used).
 */
export function normaliseHeld(held) {
  if (!isObj(held)) return null;
  const by = new Map();
  // a year's `worth` (what it is worth today, from a list of what is held) is kept only where every entry for that year gives one
  const worth = new Map();
  for (const r of Array.isArray(held.ladder) ? held.ladder : []) {
    if (!isObj(r)) continue;
    const Y = Math.round(num(r.year));
    const v = pos(r.pays);
    if (!(Y > 0 && v > 0)) continue;
    const w = r.worth != null && Number.isFinite(+r.worth) && +r.worth >= 0 ? +r.worth : null;
    worth.set(Y, by.has(Y) ? (worth.get(Y) != null && w != null ? worth.get(Y) + w : null) : w);
    by.set(Y, (by.get(Y) || 0) + v);
  }
  // several pots (a second pension held elsewhere, say) are one by class: their kinds summed, their own holdings listed
  const pots = (Array.isArray(held.outside) ? held.outside : [held.outside]).filter(isObj);
  const sum = (k) => pots.reduce((t, o) => t + pos(o[k]), 0);
  const own = pots.flatMap((o) => (Array.isArray(o.own) ? o.own : o.own ? [o.own] : [])).filter((h) => isObj(h) && pos(h.amount) > 0);
  // money that comes into the cash outside the ladder in a tax year (a gilt held for the cash years: its interest and what it
  // repays above what it is worth today), summed by year
  const arr = new Map();
  for (const r of Array.isArray(held.cashArrives) ? held.cashArrives : []) {
    const Y = isObj(r) ? Math.round(num(r.year)) : 0, v = isObj(r) ? pos(r.amount) : 0;
    if (Y > 0 && v > 0) arr.set(Y, (arr.get(Y) || 0) + v);
  }
  return {
    ladder: [...by.entries()].sort((a, b) => a[0] - b[0]).map(([year, pays]) => ({ year, pays, ...(worth.get(year) != null ? { worth: worth.get(year) } : {}) })),
    ...(arr.size ? { cashArrives: [...arr.entries()].sort((a, b) => a[0] - b[0]).map(([year, amount]) => ({ year, amount })) } : {}),
    outside: { shares: sum('shares'), cash: sum('cash'), bonds: sum('bonds'), diversifiers: sum('diversifiers'), own },
    order: orderOf(held.order),
    sale: saleOf(held.sale),
    ...(lessWhenShortOf(held.lessWhenShort) > 0 ? { lessWhenShort: lessWhenShortOf(held.lessWhenShort) } : {}),
    // (a try) no sale after a fall, on a way whose own rule sells (the ladder with rotation): its ladder kept whole
    ...(held.noSale === true ? { noSale: true } : {})
  };
}

/** The most `held.lessWhenShort` may be: half of a year's amount. */
export const LESS_WHEN_SHORT_MAX = 0.5;
/**
 * `held.lessWhenShort` made whole: the share less a year whose own money runs short may take (GiltRotation.js runRotationPath), a
 * fraction from 0 to LESS_WHEN_SHORT_MAX (a figure above 1 is read as a percentage, as a sale's fall is); 0 when absent or not a
 * number (the walk is then exactly as without it).
 */
export function lessWhenShortOf(v) {
  const x = num(v);
  if (!(x > 0)) return 0;
  return Math.min(LESS_WHEN_SHORT_MAX, x > 1 ? x / 100 : x);
}

/** `pensionDraw` made whole: { monthly, annual, rises, untilTaxYear }, or null when it draws nothing or names no year. */
export function normalisePensionDraw(pd) {
  if (!isObj(pd)) return null;
  const monthly = pos(pd.monthly);
  const until = Math.round(num(pd.untilTaxYear));
  if (!(monthly > 0) || !(until > 0)) return null;
  return { monthly, annual: monthly * 12, rises: pd.rises === 'none' ? 'none' : 'prices', untilTaxYear: until };
}

/** How many run years a pension draw covers: the run's first tax year to `untilTaxYear` inclusive (0 when it is already past). */
export const drawYearsOf = (pd, runFirstTaxYear) => (pd ? Math.max(0, pd.untilTaxYear - Math.round(num(runFirstTaxYear)) + 1) : 0);

/**
 * `held` describing exactly what the way prescribes (strategies/AsHeld.js's header): every year its ladder pays, its cash years
 * too, and its money left over, kept in cash or (when the way grows it) in shares. Moved here unchanged in 7.30.0 so a page
 * can read it without importing the engine; strategies/AsHeld.js exports it as before.
 */
const numP = (v) => (Number.isFinite(+v) ? +v : 0);
export function prescribedHeldOf(plan, p) {
  const ladder = (plan && Array.isArray(plan.years) ? plan.years : []).filter((yr) => yr.from !== 'none' && numP(yr.need) > 0).map((yr) => ({ year: yr.Y, pays: yr.need }));
  const spare = Math.max(0, numP(plan && plan.spare));
  const grows = !!(p && p.params && p.params.spareGrowth) && spare > 0;
  return { ladder, outside: grows ? { shares: spare } : { cash: spare } };
}
