/**
 * Gilt ladder + rotation — the full index-linked ladder with ONE pre-agreed escape:
 * while equities are within `trigger` (default 30%) of their running all-time high, the ladder
 * runs exactly as bought; on the first month the equity index closes at or below
 * (1 − trigger) × ATH, every rung whose years all fund ages above `cutAge` (default 75) is sold
 * at its accreted value and the proceeds buy the equity fund. Ages ≤ cutAge stay contracted for
 * ever; ages above cutAge are then drawn from the equity sleeve. No rebuy is assumed.
 *
 * Evidence and the decision rule: research/rotation-plan-aug-2026.md. Two documented
 * approximations: (1) the trigger runs on the app's real TOTAL-RETURN series (the rule was
 * measured on the price index — a TR index makes new highs more often, so this fires slightly
 * less: conservative); (2) the sold block's value accretes each rung toward par at the real
 * yield implied by its purchase price (a yields-unchanged assumption; ±25% price sensitivity
 * moves the historical odds by single digits — see the research doc).
 */
import { getRtr, bootstrapPaths, shockRtr } from './ladderEngine.js';
import { monthlyCostFactor } from '../services/Charges.js';
import { accretedValue, yearsToMaturity, ladderWealthByYear, rungKeyOf } from './GiltLadderPlan.js';
// The split of a ladder at the cut age lives with the rotation watch's pure reading (services/RotationStatus.js, 6.43.0),
// so the preview's page can read the block without the engine; it keeps its name here for the engine and the planner.
import { splitLadderAtAge } from '../services/RotationStatus.js';
import { spIn, otherIn, monthsOf } from '../services/PaidYear.js';
import { ownMonthlyPath, ownSeed, HIST_KEY } from '../services/OwnHolding.js';
export { splitLadderAtAge };

/**
 * The money left over after the ladder is bought (`plan.spare`), when the plan puts it in the growth part
 * (strategyParams.spareGrowth, 6.35.0): a world-equity fund on the same real total-return series as the rotation's
 * sleeve, charged like it. Its value at the START of each plan year 0..N, so year 0 is the spare itself, as every
 * ladder figure counts it. The ladder pays the income; this is what is left over. On the ladder + rotation it also
 * fills a year the rotated block cannot pay before that year counts as cut (6.36.0; runRotationPath).
 * Without the setting the spare is held at its real value (absent = the old behaviour); on the rotation it fills a
 * cut year all the same (6.37.0).
 * A part year 0 (7.12.0, `notYet` = 12 − its months, compareRunner notYetMonths): the months of it before the stop or the
 * pots' day give the spare, that day's money, no return and no charge (a real index: it keeps its worth). 0: as always.
 */
export function spareGrowthPath(series, off, N, spare, chargeM = 1, notYet = 0) {
  const c = Number.isFinite(chargeM) && chargeM > 0 && chargeM <= 1 ? chargeM : 1;
  const out = [];
  let v = spare;
  for (let y = 0; y <= N; y++) {
    out.push(v);
    for (let m = Math.max(y * 12, notYet); m < (y + 1) * 12 && off + m + 1 < series.length; m++) { v *= series[off + m + 1] / series[off + m]; if (c !== 1) v *= c; }
  }
  return out;
}

/**
 * spareGrowthPath over the one test's real starts (every month since 1871) and its futures (seed i × 7919 + 3). `shock`
 * (7.9.0, "Try the bad years": ladderEngine.shockRtr) goes on the futures only, never on a real start.
 */
export function spareGrowthRuns(N, spare, chargeM, runs = 400, shock = null, notYet = 0) {
  const months = (N + 1) * 12;
  const hist = getRtr(), h = [], mc = [];
  for (let s = 0; s + months < hist.length; s++) h.push(spareGrowthPath(hist, s, N, spare, chargeM, notYet));
  for (let i = 0; i < runs; i++) mc.push(spareGrowthPath(shockRtr(bootstrapPaths(i * 7919 + 3, months + 1, 60).rtr, shock), 0, N, spare, chargeM, notYet));
  return { hist: h, mc };
}

/**
 * Run the rotation over one monthly real-TR series.
 * @param {number[]} series  monthly index, series[off] is month 0
 * @param {number} off       start offset into series
 * @param {object} ctx       precomputed context (see rotationPathsCtx)
 * @param {number[][]|null} ownPaths  as held only: each holding of the person's own's monthly index for this future, aligned
 *                           with month 0 (services/OwnHolding.js ownMonthlyPath; heldOwnPaths below)
 * @returns {{ wealth:number[], income:number[], failAge:number|null, triggeredYear:number|null, paidShort:number }}
 *
 * AS HELD (the test as held, strategies/AsHeld.js heldLadderCtx: `ctx.held`; absent, every line below runs as it always
 * did). The ladder pays, by contract, the part of each year's need it holds (`held.contract[y]`, at most the need; what a
 * rung pays above the need goes into cash when it pays, `held.surplus[y]`). What it does not pay — a year it does not hold,
 * or holds short — is drawn from the money outside it MONTH BY MONTH, at the start of each month, in the order given
 * (`held.order`: groups of kinds, a group drawn in proportion): cash and bonds keep their real value, shares ride the series
 * (charged as the sleeve is), each holding of the person's own rides its own path (charged likewise). The money outside the
 * ladder takes the place of the money left over (`spare`): it fills a sold year the sleeve cannot pay, at the year's end as
 * the spare does, and the wealth reads it where the spare was. A year first short is the future's fail year; `short[y]` is
 * what each year left unpaid and `outside[y]` the money outside the ladder at the start of each year. `held.arrives[y]` (absent:
 * nothing arrives) is money that arrives at the start of year y — a lump sum expected in a year a pension draw covers
 * (AsHeld.js lumpsHeldOf) — and joins the cash there, before that year's draws and its `outside[y]`; `held.cashArrives[y]`
 * likewise (what a gilt held for the cash years pays above what it is worth today, in the year it is paid).
 * THE SALE (P4, a try; absent: as always): `ctx.fallFrom` 'start' measures the fall from the level at the start of the run,
 * never from a later high ('high', the default, is the running high); `ctx.trigger` its size; the years sold are the split
 * the ctx carries (rotationPathsCtx: above the cut age, or a split handed in).
 */
export function runRotationPath(series, off, ctx, ownPaths = null, trace = null) {
  const { N, startAge, cutAge, trigger, split, keptWealthByYear, blockWealthByYear, needAt, otherAtY, spAtY, lastRotateYear } = ctx;
  const chargeM = Number.isFinite(ctx.chargeM) && ctx.chargeM > 0 && ctx.chargeM <= 1 ? ctx.chargeM : 1;
  // A part year 0 (ctx.notYetMonths, spareGrowthPath): its months before the stop or the pots' day do not move the spare and
  // cannot fire the rotation (nothing is held yet); the market's high is counted from the first month after them.
  const notYet = ctx.notYetMonths > 0 && ctx.notYetMonths < 12 ? Math.round(ctx.notYetMonths) : 0;
  const fromStart = ctx.fallFrom === 'start';
  let ath = series[off + notYet], sleeve = 0, rotated = false, triggeredMonth = null;
  const H = ctx.held || null;
  // The money left over after the ladder is bought. In shares (spareGrowth, 6.35.0) it moves with the series and its
  // charges (spareGrowthPath); kept, it is held at its real value, as the ladder's own figures hold it. Either way it
  // fills a rotated year the sleeve cannot pay before that year counts as cut (shares from 6.36.0, kept from 6.37.0).
  // As held: the money outside the ladder, by kind, in its place.
  const spareFlat = H ? H.outside0 : ctx.spare > 0 ? ctx.spare : 0, spareGrows = !H && !!ctx.spareGrowth && spareFlat > 0;
  let spare = spareFlat;
  const pots = H ? { cash: H.pots.cash, bonds: H.pots.bonds, shares: H.pots.shares, own: H.pots.own.slice() } : null;
  const ownNow = () => { let t = 0; for (let j = 0; j < pots.own.length; j++) t += pots.own[j]; return t; };
  const outsideNow = () => pots.cash + pots.bonds + pots.shares + ownNow();
  // one kind (or all the holdings of one's own, in proportion) pays what it can of `rem`; returns what it paid
  const takeKind = (k, rem) => {
    if (k === 'own') {
      const tot = ownNow();
      if (!(tot > 0)) return 0;
      const t = Math.min(tot, rem);
      if (cur) cur.drawn.own += t;
      if (pots.own.length === 1) { pots.own[0] -= t; return t; }
      const keep = 1 - t / tot;
      for (let j = 0; j < pots.own.length; j++) pots.own[j] *= keep;
      return t;
    }
    const t = Math.min(pots[k], rem); pots[k] -= t; if (cur) cur.drawn[k] += t; return t;
  };
  // (holdings as held) a report only, when `trace` is given: what each year drew from each kind; no sum reads it
  let cur = null;
  const potsNow = () => ({ cash: pots.cash, bonds: pots.bonds, shares: pots.shares, own: ownNow() });
  // the money outside the ladder pays what it can of `amount`, group by group in the order given; returns what it paid
  const drawOutside = (amount) => {
    let got = 0;
    for (const g of H.order) {
      if (!(amount - got > 0)) break;
      if (g.length === 1) { got += takeKind(g[0], amount - got); continue; }
      // a tie: each kind in proportion to what it holds
      const vals = g.map((k) => (k === 'own' ? ownNow() : pots[k]));
      const tot = vals.reduce((a, v) => a + v, 0);
      if (!(tot > 0)) continue;
      const t = Math.min(tot, amount - got);
      g.forEach((k, i) => { if (vals[i] > 0) takeKind(k, t * vals[i] / tot); });
      got += t;
    }
    return got;
  };
  const wealth = [], income = [];
  // what each year left unpaid (today's money): as held from 7.28.0; (7.32.0) on the way's own walk too, a report only
  const short = [], outside = H ? [] : null;
  let failAge = null, paidShort = 0, owed = 0, lastPaid = 0;
  for (let y = 0; y <= N; y++) {
    // wealth[y] is the start of plan year y, as the ladder's own figures count it: kept rungs left to pay + the sleeve if
    // rotated (else the block's years not yet paid, as the full ladder holds them) + the spare. Until 6.36.0 the sleeve
    // was counted after the year's growth and draw — a year ahead of the rungs beside it.
    // as held: a lump sum expected in a year a pension draw covers joins the cash at the start of its year (AsHeld.js lumpsHeldOf)
    if (H && H.arrives && y < N && H.arrives[y] > 0) pots.cash += H.arrives[y];
    // and what a gilt held for the cash years pays above what it is worth today, in the year it is paid (AsHeld.js)
    if (H && H.cashArrives && y < N && H.cashArrives[y] > 0) pots.cash += H.cashArrives[y];
    const spareNow = H ? outsideNow() : spare, blockVal = rotated ? sleeve : blockWealthByYear[y];
    if (H) outside.push(spareNow);
    if (trace && H && y === N) trace.end = potsNow();
    if (y === N) {
      // The end of the plan: its last bought year was N − 1. Nothing more is drawn (until 6.36.0 the rotation drew a
      // year no rung was bought for, and could count it as cut); the income point repeats the last year's, as the full
      // ladder's does.
      income.push(lastPaid + spAtY(y) + otherAtY(y));
      wealth.push(keptWealthByYear[y] + blockVal - spareFlat + spareNow);
      break;
    }
    // as held: what the ladder pays of this year by contract, what the money outside it pays month by month
    const needH = H ? needAt(y) : 0, contract = H ? H.contract[y] : 0, gap = H ? Math.max(0, needH - contract) : 0;
    const m0 = Math.max(y * 12, notYet);
    const gapM = gap > 0 ? gap / ((y + 1) * 12 - m0) : 0;
    let gapPaid = 0;
    // what a year held pays above its need goes into cash when it pays; but once its rung is sold (the sale fires at least a year
    // before the block's first year), the sale's proceeds already hold it (heldLadderPlan's rung pays all the year holds): the
    // year brings nothing more. Before, it came into cash as well, counted twice.
    const soldY = ctx.soldAges ? ctx.soldAges.has(startAge + y) : startAge + y > cutAge;
    const surplusY = H && H.surplus[y] > 0 && !(rotated && soldY) ? H.surplus[y] : 0;
    if (trace && H) cur = { y, need: needH, contract, surplus: surplusY, ...(H.arrives ? { arrives: H.arrives[y] || 0 } : {}), ...(H.cashArrives ? { cashArrives: H.cashArrives[y] || 0 } : {}), start: potsNow(), drawn: { cash: 0, bonds: 0, shares: 0, own: 0 } };
    if (surplusY > 0) pots.cash += surplusY;
    // walk this plan year's months
    for (let m = m0; m < (y + 1) * 12 && off + m + 1 < series.length; m++) {
      if (gapM > 0) gapPaid += drawOutside(gapM);
      if (spareGrows) { spare *= series[off + m + 1] / series[off + m]; if (chargeM !== 1) spare *= chargeM; }
      if (H) {
        if (pots.shares > 0) { pots.shares *= series[off + m + 1] / series[off + m]; if (chargeM !== 1) pots.shares *= chargeM; }
        for (let j = 0; j < pots.own.length; j++) if (pots.own[j] > 0 && ownPaths && ownPaths[j]) { pots.own[j] *= ownPaths[j][m + 1] / ownPaths[j][m]; if (chargeM !== 1) pots.own[j] *= chargeM; }
      }
      const lvl = series[off + m];
      if (lvl > ath && !fromStart) ath = lvl;
      if (!rotated && y <= lastRotateYear && lvl <= (1 - trigger) * ath) {
        rotated = true; triggeredMonth = m;
        // sell the block at its accreted value; proceeds become the equity sleeve
        sleeve = split.soldOrders.reduce((s, o) => s + accretedValue(o, m / 12, o.yearsToMaturity), 0);
      }
      if (rotated) {
        sleeve *= series[off + m + 1] / series[off + m];
        // the equity sleeve is held in a fund: the month's fund and platform charges (6.19.0). The trigger above reads
        // the market, never the sleeve; the rungs before the rotation are gilts held directly and are not charged.
        if (chargeM !== 1) sleeve *= chargeM;
      }
    }
    const age = startAge + y;
    if (H) {
      // as held: the ladder's part by contract while its rung is owned; once sold, the sleeve pays that part and the money
      // outside the ladder fills what the sleeve cannot, at the year's end (as the spare does); the gap was paid month by month
      const sold = ctx.soldAges ? ctx.soldAges.has(age) : age > cutAge;
      let paidC = contract;
      if (sold && rotated) {
        const take = Math.min(sleeve, contract); sleeve -= take; paidC = take;
        if (paidC < contract) paidC += drawOutside(contract - paidC);
      }
      const paid = paidC + gapPaid;
      if (sold || gap > 0) owed += needH;
      if (paid < needH - 1) { paidShort += needH - paid; if (failAge == null) failAge = age; }
      short.push(Math.max(0, needH - paid));
      if (cur) { cur.paid = paid; cur.short = Math.max(0, needH - paid); trace.push(cur); cur = null; }
      lastPaid = paid;
      income.push(paid + spAtY(y) + otherAtY(y));
      wealth.push(keptWealthByYear[y] + blockVal - spareFlat + spareNow);
      continue;
    }
    const need = needAt(y);
    let paid = need;                                   // contracted while the rung is still owned
    // Only the years the sold block paid for are the sleeve's. A gilt paying two years either side of the cut age is
    // never sold (splitLadderAtAge), so its year above the cut is still paid by contract; until 6.36.0 the sleeve paid
    // that year as well, and could count it as cut.
    if (ctx.soldAges ? ctx.soldAges.has(age) : age > cutAge) {
      if (rotated) {
        const take = Math.min(sleeve, need); sleeve -= take; paid = take;
        // The money left over fills what the sleeve cannot pay before the year counts as cut (in shares from 6.36.0;
        // kept from 6.37.0 — until then kept money was never drawn, so a plan could be cut with it untouched).
        if (spareFlat && paid < need) { const fill = Math.min(spare, need - paid); spare -= fill; paid += fill; }
      } else {
        // not rotated (yet): the rung is still owned and pays by contract
        paid = need;
      }
      owed += need;
      if (paid < need - 1) { paidShort += need - paid; if (failAge == null) failAge = age; }
    }
    short.push(paid < need - 1 ? need - paid : 0);
    lastPaid = paid;
    income.push(paid + spAtY(y) + otherAtY(y));
    // Until 6.34.0 an unfired block stayed at its full accreted value after its rungs had paid out, so a future that
    // never rotated ended with the block's whole income on top of what the full ladder leaves.
    wealth.push(keptWealthByYear[y] + blockVal - spareFlat + spareNow);
  }
  const out = { wealth, income, failAge, triggeredYear: triggeredMonth == null ? null : Math.floor(triggeredMonth / 12), paidShort, owed };
  out.short = short;
  if (H) out.outside = outside;
  return out;
}

/** As held: each holding of the person's own's monthly path for one future (none when there is none to ride). */
export function heldOwnPaths(ctx, series, off, key) {
  const own = ctx && ctx.held && Array.isArray(ctx.held.own) ? ctx.held.own : [];
  if (!own.length) return null;
  const months = (ctx.N + 1) * 12;
  return own.map((h, j) => ownMonthlyPath(h, series, off, months, ownSeed(key, j)));
}

/**
 * The rotation's context for a ladder plan. `split` (as held, a sale of the last years as a try: strategies/AsHeld.js) is the
 * block to sell, handed in; absent, the rungs whose every year funds an age above `cutAge` (splitLadderAtAge), as always.
 */
export function rotationPathsCtx(plan, p, { cutAge, trigger, split: given = null }) {
  const N = p.durationYears;
  const split = given || splitLadderAtAge(plan, cutAge);
  // years to maturity per sold order (from the plan's first tax year)
  const firstTY = plan.firstTaxYear;
  // Both ends in UTC (yearsToMaturity): a local 6 April is an hour (UK) to half a day (elsewhere) off, which moved the
  // cones by a few pounds between time zones.
  for (const o of split.soldOrders) o.yearsToMaturity = yearsToMaturity(o, firstTY, plan.pricedAt);   // from the pricing day when the ladder records it (6.50.0)
  // The rungs kept are valued as the full ladder values them (accreted, never at cost); the sold block on its own below.
  const keptWealthByYear = ladderWealthByYear(plan, N, new Set(split.soldOrders.map(rungKeyOf)));
  const fullWealthByYear = ladderWealthByYear(plan, N);
  const blockWealthByYear = fullWealthByYear.map((w, y) => w - keptWealthByYear[y]);   // never fired: the full ladder exactly
  const needAt = (y) => { const yr = plan.years[Math.min(y, plan.years.length - 1)]; return yr ? yr.need : 0; };
  // The whole point of the rotation is RUNWAY: proceeds must have years to grow before the sold
  // years start drawing. Firing late is selling the floor into the fire, and the sweep in
  // research/rotation-plan-aug-2026.md §F shows the asymmetry plainly: the late rotations add
  // NOTHING to the median outcome and all of the tail risk (disarm at cut−1y: 8% of histories
  // cut; cut−8y: 0.7%). So the trigger disarms `rotateDisarmYears` (default 8) before the
  // block's first draw. A rotation foregone is not a failure — it is simply the full ladder.
  const disarm = p.params?.rotateDisarmYears > 0 ? p.params.rotateDisarmYears : 8;
  return { N, startAge: p.startAge, cutAge, trigger, split, keptWealthByYear, blockWealthByYear, needAt,
    soldAges: new Set(split.soldYears.map((yr) => yr.age)),
    spareGrowth: !!(p.params && p.params.spareGrowth) && plan.spare > 0, spare: plan.spare,
    chargeM: monthlyCostFactor(p),   // the plan's fund and platform charges, on the sleeve after a rotation (6.19.0); with a row's lower returns (7.9.0)
    ...(p.shock ? { shock: p.shock } : {}),   // a row's shock, on the futures only (7.9.0)
    lastRotateYear: Math.max(0, (cutAge - disarm) - p.startAge),
    ...(monthsOf(p, 0) < 12 ? { notYetMonths: 12 - monthsOf(p, 0) } : {}),   // a part year 0 (runRotationPath)
    // what arrives in the year's months (services/PaidYear.js): the ladder's own year rows carry the State Pension they hold
    otherAtY: (y) => otherIn(p, y),
    spAtY: (y) => { const yr = plan.years[Math.min(y, plan.years.length - 1)]; return yr && yr.sp != null ? yr.sp : spIn(p, y); } };
}

export function runRotationWindows(ctx) {
  const hist = getRtr();
  const months = (ctx.N + 1) * 12;
  const out = [];
  for (let s = 0; s + months < hist.length; s++) out.push(runRotationPath(hist, s, ctx, heldOwnPaths(ctx, hist, s, HIST_KEY + s)));
  return out;
}

export function runRotationMonteCarlo(ctx, runs = 400) {
  const months = (ctx.N + 1) * 12;
  const out = [];
  for (let i = 0; i < runs; i++) {
    const rtr = shockRtr(bootstrapPaths(i * 7919 + 3, months + 1, 60).rtr, ctx.shock);   // the shared per-future market (a row's shock: 7.9.0)
    out.push(runRotationPath(rtr, 0, ctx, heldOwnPaths(ctx, rtr, 0, i)));
  }
  return out;
}
