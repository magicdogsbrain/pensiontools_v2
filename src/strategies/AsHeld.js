/**
 * THE TEST AS HELD — the engine's side (engine lane; the inputs: services/AsHeldInput.js). Builds what the one walker
 * (GiltRotation.js runRotationPath) and the Pots & Valves engine read when a run is as held; stressTest.js hands them on.
 * No third walker: a ladder way as held is the rotation's own walk, with the ladder years held in place of the way's and the
 * money outside the ladder in place of its money left over (and, on the full ladder, a trigger that never fires).
 *
 *   prescribedHeldOf(plan, p)               `held` describing exactly what the way prescribes (every year it pays — its cash
 *                                           years too, their money set aside — and its money left over, kept or in shares):
 *                                           run as held, it gives the way's own result, figure for figure
 *   heldLadderPlan(plan, H)                 the way's ladder with the years held in place of the years bought
 *   heldLadderCtx(plan, p, H, o)            the walker's context as held: { ctx, assumes, deterministic }
 *   lumpsHeldOf(p, D, N)                    a lump sum expected in the years a pension draw covers, as money held from its year
 *   splitLastYears(plan, n)                 a sale of the last n ladder years (P4), in splitLadderAtAge's shape
 *   heldPotsPlan(p, H, pd)                  Pots & Valves / Buckets as held: the pension's pots start as held, the own holding
 *                                           inside the shares pot, a pension draw in pounds: { p, assumes }
 *   withOwnReturns(returns, cfg, rtr, off, years, key)   one run's returns with each own holding's yearly return added
 */
import { rotationPathsCtx } from './GiltRotation.js';
import { laterWorthByYear } from './GiltLadderPlan.js';
import { normaliseOwn, ownYearlyReturns, ownSeed } from '../services/OwnHolding.js';
import { rungKeyOf } from '../services/LadderYield.js';
import { normaliseHeld, normalisePensionDraw, drawYearsOf, LADDER_LEVEL_CPI, prescribedHeldOf } from '../services/AsHeldInput.js';
import { windfallUsedOf } from '../services/PlanNeed.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);

/** `held` exactly as the way prescribes (see the header). Its one definition is beside the inputs (services/AsHeldInput.js),
 * where a page can read it without importing the engine (7.30.0: a sale after a fall on the plan's own ladder). */
export { prescribedHeldOf };

/**
 * The way's ladder with the years held in place of the years bought: each plan year the person's ladder pays carries what it
 * pays (its rung's cost and pays scaled with it, so it is valued as the way values a rung: accreted from its cost to what it
 * pays); a year it does not pay is 'none'. A year held exactly as bought keeps the way's own row and rung, object for object.
 * Where `H.ladder` gives a year's `worth` (a list of what is held: what its share of the listed gilts is worth today), that year
 * is worth that at the start, not the way's cost for it, rising to what it pays: what the test starts from is what the list holds.
 * `heldPays[y]` is what the ladder pays in plan year y (0 when nothing); `outsideYears` the years held that the plan has not.
 */
export function heldLadderPlan(plan, H, spare = 0) {
  const by = new Map((H.ladder || []).map((r) => [r.year, r.pays]));
  // (a list of what is held) what each year's share of the listed gilts is worth today: the years held are valued at it, not at
  // what the way's rung for them would cost, so what the test starts from is what the list holds. Absent (no list): as always.
  const worthBy = new Map((H.ladder || []).filter((r) => r.worth != null && Number.isFinite(+r.worth) && +r.worth >= 0).map((r) => [r.year, +r.worth]));
  const seen = new Set();
  const heldPays = [];
  const years = plan.years.map((yr) => {
    const h = by.get(yr.Y) || 0;
    if (by.has(yr.Y)) seen.add(yr.Y);
    heldPays.push(h);
    if (!(h > 0) || yr.from === 'none' || !(num(yr.need) > 0)) return { ...yr, from: 'none', need: 0, ...(yr.cost != null ? { cost: 0 } : {}) };
    // a cash year held by a listed gilt: worth what its share of the gilt is worth today, until it pays
    if (yr.from === 'cash' && worthBy.has(yr.Y)) return { ...yr, need: h, cost: worthBy.get(yr.Y) };
    if (h === yr.need) return yr;
    const f = h / yr.need;
    return { ...yr, need: h, ...(yr.cost != null ? { cost: yr.cost * f } : {}) };
  });
  // each rung scaled by the share of its years' need now held (a rung no year holds is gone); where the list gives its years'
  // worth today, the rung's cost is set so its years are worth that today (a year without a worth keeps the way's share), and it
  // rises from there to what it pays, as the way's rungs do (GiltLadderPlan.accretedValue)
  const orders = [];
  for (const o of plan.orders || []) {
    const key = rungKeyOf(o);
    let was = 0, now = 0, worth = 0, anyWorth = false;
    plan.years.forEach((yr, i) => { if (yr.from === key) { was += num(yr.need); now += num(years[i].from === key ? years[i].need : 0); } });
    if (!(now > 0)) continue;
    const scaled = now === was ? o : { ...o, pays: o.pays * (now / was), cost: o.cost * (now / was) };
    plan.years.forEach((yr, i) => {
      if (yr.from !== key || years[i].from !== key) return;
      const n = num(years[i].need);
      if (worthBy.has(yr.Y)) { worth += worthBy.get(yr.Y); anyWorth = true; } else worth += scaled.cost * n / Math.max(1, scaled.pays);
    });
    orders.push(anyWorth ? { ...scaled, cost: worth * Math.max(1, scaled.pays) / now } : scaled);
  }
  const outsideYears = [...by.keys()].filter((Y) => !seen.has(Y));
  return { plan: { ...plan, years, orders, spare }, heldPays, outsideYears, atListWorth: worthBy.size > 0 };
}

/** A sale of the last n ladder years (cash years are never sold): splitLadderAtAge's shape. */
export function splitLastYears(plan, n) {
  const rungYears = plan.years.filter((y) => y.from !== 'cash' && y.from !== 'none').map((y) => y.Y).sort((a, b) => a - b);
  const sold = new Set(rungYears.slice(Math.max(0, rungYears.length - Math.max(0, Math.round(n)))));
  const soldOrders = plan.orders.filter((o) => o.taxYears.every((Y) => sold.has(Y)) && plan.years.some((y) => y.from === rungKeyOf(o)));
  const soldSet = new Set(soldOrders.map(rungKeyOf));
  const soldYears = plan.years.filter((y) => soldSet.has(y.from));
  const keptYears = plan.years.filter((y) => !soldYears.includes(y));
  return { keptYears, soldYears, soldOrders, blockCostToday: soldOrders.reduce((s, o) => s + o.cost, 0), soldIncomeTotal: soldYears.reduce((s, y) => s + y.need, 0) };
}

/**
 * The need the ladder way's walker pays in plan year y: the plan's own, or, for the years a pension draw in pounds covers,
 * the draw (a part year its months' share; one that does not rise loses real value at the ladder engines' fixed 2.5%).
 */
function needOf(plan, p, pd) {
  const at = (y) => plan.years[Math.min(y, plan.years.length - 1)];
  const D = drawYearsOf(pd, p.runFirstTaxYear || p.firstTaxYear);
  return (y) => {
    const yr = at(y);
    if (!yr) return 0;
    if (y < D) {
      const share = yr.months > 0 && yr.months < 12 ? yr.months / 12 : 1;
      return pd.annual * share * (pd.rises === 'none' ? Math.pow(1 + LADDER_LEVEL_CPI, -y) : 1);
    }
    return yr.need;
  };
}

/**
 * A lump sum expected in the years a pension draw in pounds covers (the first D run years): what the plan's own years had taken
 * off their need for it (services/PlanNeed.js windfallUsedOf), in those years, placed back as money held from the year it
 * arrives — the walker adds it to the cash outside the ladder at the start of that year, where it keeps its value and pays
 * later years in the order the pots pay. The plan's years after D still have their part of a lump taken off their need, as
 * always (the need there is the plan's), so no pound is counted twice. A lump's parts are taken in the order they came
 * (several lumps: the earliest first), each placed in the year its lump arrives.
 * The pounds are the lump's own, in the need's terms (today's money). A lump that is not in a pension (cash, an ISA, the
 * taxable account) is money after tax, while the pots outside the ladder are pension money before tax: it is kept at its own
 * pounds, the cautious side (no tax step is made up for it).
 *   → { byYear: [N], lumps: [{ y, amount }] } | null (no draw, no lump, or none in its years)
 */
export function lumpsHeldOf(p, D, N) {
  if (!(D > 0) || !(N > 0)) return null;
  const used = windfallUsedOf(p);
  const W = p && Array.isArray(p.windfallByYear) ? p.windfallByYear : null;
  if (!used || !W) return null;
  const byYear = new Array(N).fill(0);
  const queue = [];
  for (let y = 0; y < Math.min(D, N, W.length, used.length); y++) {
    if (num(W[y]) > 0) queue.push({ y, left: num(W[y]) });
    let u = num(used[y]);
    while (u > 1e-9 && queue.length) {
      const q = queue[0], t = Math.min(q.left, u);
      byYear[q.y] += t; q.left -= t; u -= t;
      if (!(q.left > 1e-9)) queue.shift();
    }
  }
  const lumps = byYear.map((amount, y) => ({ y, amount })).filter((l) => l.amount > 0.005);
  return lumps.length ? { byYear, lumps } : null;
}

/** `H.cashArrives` [{ year: tax year, amount }] by plan year: [N] (null when nothing arrives). A tax year after the plan's last
 * is its last. */
function cashArrivesOf(plan, H, N) {
  const A = Array.isArray(H.cashArrives) ? H.cashArrives : [];
  const ys = (plan.years || []).map((yr) => yr.Y);
  if (!A.length || !ys.length || !(N > 0)) return null;
  const byYear = new Array(N).fill(0);
  for (const a of A) {
    let y = ys.indexOf(a.year);
    if (y < 0) y = a.year < ys[0] ? 0 : N - 1;
    byYear[Math.min(Math.max(0, y), N - 1)] += num(a.amount);
  }
  return byYear;
}

/**
 * The walker's context as held, from the way's ladder (fullGiltTest's plan, priced as the way prices it) and `H`
 * (normaliseHeld). o = { rotate, cutAge, trigger, pensionDraw (normalised) }: `rotate` false, a trigger that never fires.
 * Returns { ctx, assumes, deterministic } — deterministic when nothing outside the ladder moves with a market (no shares,
 * no own holding that swings) and nothing is sold: one walk is every future.
 */
export function heldLadderCtx(plan, p, H, { rotate = false, cutAge, trigger, pensionDraw = null } = {}) {
  const own = [...H.outside.own.map(normaliseOwn), H.outside.diversifiers > 0 ? normaliseOwn({ amount: H.outside.diversifiers, preset: 'gold' }) : null].filter(Boolean);
  const pots = { cash: H.outside.cash, bonds: H.outside.bonds, shares: H.outside.shares, own: own.map((h) => h.amount) };
  const outside0 = pots.cash + pots.bonds + pots.shares + pots.own.reduce((a, v) => a + v, 0);
  const hp = heldLadderPlan(plan, H, outside0);
  const sale = H.sale || {};
  const sell = rotate && sale.lastYears > 0 ? splitLastYears(hp.plan, sale.lastYears) : null;
  const firstSoldAge = sell && sell.soldYears.length ? Math.min(...sell.soldYears.map((y) => y.age)) : null;
  const cut = sell ? (firstSoldAge != null ? firstSoldAge - 1 : p.startAge + p.durationYears) : rotate ? (sale.aboveAge > 0 ? sale.aboveAge : cutAge) : Infinity;
  const ctx = rotationPathsCtx(hp.plan, p, { cutAge: cut, trigger, ...(sell ? { split: sell } : {}) });
  const needAt = needOf(plan, p, pensionDraw);
  const N = ctx.N;
  const contract = [], surplus = [];
  for (let y = 0; y < N; y++) { const need = needAt(y), h = hp.heldPays[y] || 0; contract.push(Math.min(h, need)); surplus.push(Math.max(0, h - need)); }
  ctx.needAt = needAt;
  // a lump sum expected in the years a pension draw covers: money held from the year it arrives (lumpsHeldOf)
  const lumps = pensionDraw ? lumpsHeldOf(p, drawYearsOf(pensionDraw, p.runFirstTaxYear || p.firstTaxYear), N) : null;
  // money a gilt held for the cash years pays above what it is worth today: into the cash at the start of the plan year of the
  // tax year it is paid (one before the plan's first year: its first)
  const cashArrives = cashArrivesOf(plan, H, N);
  // the money held for later years (GiltLadderPlan.laterWorthByYear): what the ladder years held after each year are worth then,
  // and the rise of those same years over the year (`g`), with every year held (`all`: a block not sold is gilts in hand) and with
  // the years a sale on a fall would sell left out (`kept`: after the sale). The same in every future, so worked out once here.
  const laterOf = (skip) => { const L = laterWorthByYear(hp.plan, N, skip); return { later: L.later, g: L.later.map((v, y) => (v > 0 ? L.grown[y] / v - 1 : 0)) }; };
  const soldKeys = rotate && ctx.split.soldOrders.length ? new Set(ctx.split.soldOrders.map(rungKeyOf)) : null;
  const laterAll = laterOf(null);
  ctx.held = { contract, surplus, pots, own, outside0, order: H.order, ...(lumps ? { arrives: lumps.byYear } : {}), ...(cashArrives ? { cashArrives } : {}),
    later: { all: laterAll, kept: soldKeys ? laterOf(soldKeys) : laterAll },
    // (a try) up to this share less in a year whose own money runs short (GiltRotation.js runRotationPath); absent: as always
    ...(H.lessWhenShort > 0 ? { lessWhenShort: H.lessWhenShort } : {}) };
  ctx.spare = outside0; ctx.spareGrowth = false;
  if (!rotate) { ctx.lastRotateYear = -1; ctx.soldAges = new Set(); }
  if (rotate && sale.from) ctx.fallFrom = sale.from;
  if (rotate && sale.fall > 0) ctx.trigger = sale.fall;
  if (rotate && sale.aboveAge > 0) ctx.cutAge = sale.aboveAge;
  const gaps = contract.some((c, y) => needAt(y) - c > 1e-9);
  const assumes = [hp.atListWorth ? 'ladderAtListWorth' : 'ladderPricedAsWay',
    ...(pots.cash > 0 ? ['cashHoldsValue'] : []), ...(pots.bonds > 0 ? ['bondsHoldValue'] : []),
    ...(pots.shares > 0 ? ['sharesOnShareSeries'] : []), ...(own.length ? ['ownByFigures'] : []), ...(H.outside.diversifiers > 0 ? ['diversifiersAsGold'] : []),
    ...(gaps ? ['drawnMonthly'] : []), ...(surplus.some((v) => v > 0) ? ['rungSurplusToCash'] : []),
    ...(hp.outsideYears.length ? ['ladderYearsOutsidePlan'] : []),
    ...(pensionDraw && drawYearsOf(pensionDraw, p.runFirstTaxYear || p.firstTaxYear) > 0 ? ['drawInPounds', ...(pensionDraw.rises === 'none' ? ['drawLevelAt2_5'] : [])] : []),
    ...(lumps ? ['lumpInDrawYearsAsCash'] : []),
    ...(rotate && H.sale ? ['saleOnFall'] : [])];
  // (`lessWhenShort` is listed by the test only on a run in which some future used it: stressTest.js heldLadderTest)
  const deterministic = !(pots.shares > 0) && !own.some((h) => h.swings > 0) && !(rotate && ctx.split.soldOrders.length);
  return { ctx, assumes, deterministic, heldPlan: hp.plan };
}

/**
 * Pots & Valves and Buckets as held: the pension's pots start as held (the way's floors and targets stay as planned), each own
 * holding inside the shares pot (the engine moves it with its own yearly return, services/SimulationEngine.js `own`), a
 * pension draw in pounds for its years (`pensionDraw`). Without `held` the pots are the plan's. A plan's own lives at the stop
 * (a saver's) are not read: as held is from what is held now.
 */
export function heldPotsPlan(p, H, pd) {
  const c = p.pnvCfg || {};
  const cfg = { ...c };
  const assumes = [];
  if (H) {
    const own = H.outside.own.map(normaliseOwn).filter(Boolean);
    const ownSum = own.reduce((a, h) => a + h.amount, 0);
    cfg.equityStart = H.outside.shares + ownSum;
    cfg.bondStart = H.outside.bonds;
    cfg.cashStart = H.outside.cash;
    if (H.outside.diversifiers > 0 || c.diversifierStart != null) cfg.diversifierStart = H.outside.diversifiers;
    if (own.length && cfg.equityStart > 0) cfg.own = own;
    assumes.push('potsStartAsHeld', 'isaAsPlanned', ...(own.length ? ['ownInSharesPot', 'ownByFigures'] : []));
  }
  const D = drawYearsOf(pd, p.runFirstTaxYear || p.firstTaxYear);
  if (pd && D > 0) { cfg.pensionDraw = { annual: pd.annual, rises: pd.rises, years: D }; assumes.push('drawInPounds', ...(pd.rises === 'none' ? ['drawLevelByFuture'] : [])); }
  return { p: { ...p, pnvCfg: cfg, stopLives: null }, assumes };
}

/**
 * One run's returns with each own holding's yearly NOMINAL return added (`returns.own[j][y]`, the engine's shape: the holding's
 * real return from its own stream, times that year's prices). The returns given are never changed; a config with no own
 * holding gets the very object given.
 */
export function withOwnReturns(returns, cfg, rtr, off, years, key) {
  const own = cfg && Array.isArray(cfg.own) && cfg.own.length ? cfg.own : null;
  if (!own) return returns;
  return { ...returns, own: own.map((h, j) => {
    const real = ownYearlyReturns(h, rtr, off, years, ownSeed(key, j, true));
    const out = {};
    for (let y = 0; y < years; y++) out[y] = (1 + real[y]) * (1 + (returns.inflation[y] || 0)) - 1;
    return out;
  }) };
}

/** `held` and `pensionDraw` as the engine reads them (services/AsHeldInput.js), re-exported for the test's one dispatch. */
export { normaliseHeld, normalisePensionDraw };
