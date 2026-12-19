/**
 * What pays each year, as held (holdings as held): ONE table, read by the Stress tester and Moving, of each tax year left on a
 * gilt ladder plan tested on what is held (src/reading/testToday.js `held`): what the pension pays that year, and where the
 * money comes from — the gilts held (which, how much, interest or what they repay), money a gilt paid above an earlier year's
 * need, the cash held, and what is left to be paid by selling shares, bonds or other holdings, which and how much, if prices
 * only kept pace with inflation. It is the engine's own allocation (strategies/stressTest.js heldYearsWalk: the held test's
 * context, its one walker, with every month's real return nil), never a second copy of it.
 *
 *   heldYearsOf({ plan, T, planOf, r, failYears, futures })
 *     → { rows, totals, start, end, list, assumed, typed, shortFutures } | null
 *       rows   [{ Y, age, months, need, gilts: [{ name, amount, kind }], byGilts, carriedOn, fromCarried, fromCash,
 *                sold: { bonds, own, shares }, soldTotal, short, typed, funded, endsHere: [{ name, ends }] }]
 *              (`endsHere` the gilts ending before the plan's first rung year whose repayment counts for that year)
 *              `byGilts` what the year's own gilt money pays of its need; `carriedOn` what it pays above that, kept as cash for
 *              later years; `madeGood` what of the year's own gilt money makes good money taken early for an earlier year (from what
 *              it pays above the need, then from its part of the need); `fromLater` what money held for later years pays of the
 *              year, taken early (the walk's own: GiltRotation.js); `fromCarried` what money carried from an earlier year's gilts pays; `fromCash` what the cash held
 *              pays; `funded` true when gilts, carried money, a typed rung or cash pay the year in full; `arrives` a lump sum
 *              expected in a year what is taken covers, held as cash from the start of that year (the walk's own), and
 *              `fromLump` what that money pays of the year (cash drawn is carried money first, then the cash held, then it)
 *       later   { years: [Y] the years paid in part from money held for later years, short: what years after the first of them
 *              leave unpaid, first: { Y, age } the first such year short } or null when no year takes from later years
 *       totals each column summed; `start` what the test starts from by kind (cash, bonds outside the ladder, shares, other);
 *              `end` what is left at the end by kind; `charges` what fund charges take from shares and other holdings
 *       near     the years before the first year a gilt repays: { from, to, firstGiltYear, need, cash, shortGilt, interest, selling,
 *                short, worth, isaAside, expected, fromExpected, shortGilt, shortGiltWorth } (shortGilt: what a short gilt pays in all, shortGiltWorth:
 *                what it is worth today; worth: what the holdings that can be sold are worth today;
 *                isaAside: an ISA the plan keeps aside, not counted in these; expected [{ Y, amount }] the lump sums held from
 *                those years, fromExpected what they pay of them); null when there are none
 *       rows' `cashGiltEnds` [{ name, ends }]: a gilt of `forCash` ending in that row's tax year; `cashGiltPays` [{ name, amount }]
 *              what such a gilt pays that year above what it is worth today, coming into the cash (`cashArrives` the walk's own)
 *       forCash  [{ name, ends, amount, start, arrives }] fixed-interest gilts ending before the first rung year, counted with the
 *              cash for the cash years at what they are worth today (`start`), the rest of what they pay (`amount` in all)
 *              coming into the cash in the tax year it is paid (`arrives` { [Y]: £ })
 *       assumed  true when the gilts are counted from a total (no list): the years they pay are the plan's ladder's, assumed
 *   `T` is testTodayOf's answer, `planOf(settings)` the engine's plan on the day, `r` the one test's run on what is held (its
 *   futures that fall short are read from it), or `failYears` [{ taxYear, n }] the tax year each
 *   future that falls short first does so in (FromHere.fromHereOf's timing), `futures` how many futures were run.
 *
 * Pure: nothing is stored; the clock is the engine plan's.
 */
import { heldYearsWalk } from '../strategies/stressTest.js';
import { restSaidOf } from './heldGilts.js';
import { fromHereOf } from '../services/FromHere.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const LADDER = ['full-il-gilt', 'gilt-rotation'];

export function heldYearsOf({ plan = null, T, planOf, r = null, failYears = null, futures = null } = {}) {
  const H = T && T.held;
  if (!H || !H.held || H.pots || !T.settings || !LADDER.includes(T.settings.strategyId) || typeof planOf !== 'function') return null;
  let W = null, p = null;
  try { p = planOf(T.settings); W = heldYearsWalk(T.settings.strategyId, { ...p, held: H.held }); } catch { W = null; }
  if (!W || !W.years.length) return null;
  const list = H.list || null;
  const fromList = !!H.fromList;
  const said = new Set(H.said || []);
  const listRows = new Map((fromList && list && Array.isArray(list.rows) ? list.rows : []).map((r) => [r.year, r]));
  const typedYears = new Set();
  if (said.has('rungsTyped')) {
    // the years a typed rung replaced (HeldForTest: a typed year's pays are what was typed)
    const funded = plan && isObj(plan.transition) && isObj(plan.transition.funded) ? plan.transition.funded : null;
    if (funded) for (const [Y, v] of Object.entries(funded)) if (num(v) > 0) typedYears.add(+Y);
  }
  const ends = new Map();
  // a gilt ending before the plan's first rung year: what it repays counts for that year (heldGilts.js), said on its row
  for (const g of (fromList && list ? list.gilts : []) || []) if (g.status === 'counted' && g.countsFor && g.countsFor.why === 'firstRung') ends.set(g.countsFor.year, [...(ends.get(g.countsFor.year) || []), { name: g.name, ends: g.ends }]);
  const forCash = ((fromList && list ? list.gilts : []) || []).filter((g) => g.status === 'cashYears').map((g) => ({ name: g.name, ends: g.ends, amount: num(g.cash), start: num(g.start != null ? g.start : g.cash), arrives: isObj(g.arrives) ? g.arrives : {}, said: restSaidOf(g) }));
  // the tax year each such gilt ends in (6 April opens it): the test counts it with the cash from the start, so that year's row
  // says the payments before the day it ends come from what else is held
  const taxYearOfDay = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[2] > 4 || (+m[2] === 4 && +m[3] >= 6) ? +m[1] : +m[1] - 1) : null; };
  let carried = 0, cashLeft = num(W.start && W.start.cash), expected = 0;
  const rows = W.years.map((t) => {
    // money a gilt paid above its year's need goes into cash that year; cash drawn later is that money first, then the cash
    // held today, then a lump sum expected in a year what is taken covers (the walk's `arrives`: cash from the start of its year)
    const repaid = isObj(t.repaid) ? { surplus: num(t.repaid.surplus), contract: num(t.repaid.contract) } : { surplus: 0, contract: 0 };
    carried += num(t.surplus) - repaid.surplus;
    expected += num(t.arrives);
    cashLeft += num(t.cashArrives);   // a gilt held for the cash years: what it pays above its worth today, with the cash held
    const cashDrawn = num(t.drawn.cash);
    const fromCarried = Math.min(carried, cashDrawn);
    carried -= fromCarried;
    const fromHeld = Math.min(cashLeft, cashDrawn - fromCarried);
    cashLeft -= fromHeld;
    const fromLump = Math.min(expected, Math.max(0, cashDrawn - fromCarried - fromHeld));
    expected -= fromLump;
    const L = listRows.get(t.Y);
    const typed = typedYears.has(t.Y);
    const gilts = typed ? [{ name: 'The rung you typed on Moving', amount: num(t.contract) + num(t.surplus), kind: 'typed' }]
      : L ? L.from.map((f) => ({ name: f.name, amount: f.amount, kind: f.kind }))
        : num(t.contract) + num(t.surplus) > 0.5 ? [{ name: fromList ? 'Your gilts' : 'Your gilts, counted as your plan’s ladder', amount: num(t.contract) + num(t.surplus), kind: 'assumed' }] : [];
    const sold = { bonds: num(t.drawn.bonds), own: num(t.drawn.own), shares: num(t.drawn.shares) };
    const soldTotal = sold.bonds + sold.own + sold.shares;
    const short = num(t.short), fromLater = num(t.fromLater);
    return {
      Y: t.Y, age: t.age, months: t.months, need: num(t.need), gilts, byGilts: num(t.contract) - repaid.contract, carriedOn: num(t.surplus) - repaid.surplus,
      madeGood: repaid.surplus + repaid.contract, fromLater,
      fromCarried, fromCash: cashDrawn - fromCarried - fromLump, arrives: num(t.arrives), fromLump, sold, soldTotal, short, typed,
      funded: soldTotal < 0.5 && short < 0.5 && fromLater < 0.5, endsHere: ends.get(t.Y) || [],
      cashGiltEnds: forCash.filter((g) => taxYearOfDay(g.ends) === t.Y).map((g) => ({ name: g.name, ends: g.ends })),
      cashGiltPays: forCash.filter((g) => num(g.said.byYear[t.Y]) >= 1).map((g) => ({ name: g.name, amount: num(g.said.byYear[t.Y]) })), cashArrives: num(t.cashArrives)
    };
  });
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const start = W.start, end = W.end || { cash: 0, bonds: 0, shares: 0, own: 0 };
  const totals = {
    need: sum((r) => r.need), byGilts: sum((r) => r.byGilts), carriedOn: sum((r) => r.carriedOn), fromCarried: sum((r) => r.fromCarried),
    madeGood: sum((r) => r.madeGood), fromLater: sum((r) => r.fromLater),
    fromCash: sum((r) => r.fromCash), arrives: sum((r) => r.arrives), fromLump: sum((r) => r.fromLump), cashArrives: sum((r) => r.cashArrives), bonds: sum((r) => r.sold.bonds), own: sum((r) => r.sold.own), shares: sum((r) => r.sold.shares), short: sum((r) => r.short)
  };
  // what charges took: shares and other holdings held = sold + left + charges (prices only keep pace with inflation)
  const charges = { shares: Math.max(0, num(start.shares) - totals.shares - num(end.shares)), own: Math.max(0, num(start.own) - totals.own - num(end.own)) };
  // the futures that fall short, and the years they first do (the count "Will it last?" gives: FromHere.fromHereOf on the run)
  let fy = Array.isArray(failYears) ? failYears : [];
  if (!fy.length && r && p) {
    try {
      const d = fromHereOf(r, p);
      const by = d && d.timing && Array.isArray(d.timing.byYear) ? d.timing.byYear : [];
      fy = by.map((n, y) => ({ taxYear: W.firstTaxYear + y, n: Math.round(num(n)) })).filter((x) => x.n > 0);
      if (futures == null && d) futures = d.futures;
    } catch { fy = []; }
  }
  const shortFutures = fy.reduce((t, x) => t + num(x.n), 0);
  const firstShortIn = (Ys) => fy.filter((x) => Ys.includes(x.taxYear)).reduce((t, x) => t + num(x.n), 0);
  // the ISA as the plan has it (HeldForTest: in the money outside the ladder, with the shares or the cash), and what the Review's
  // "You hold" column says: what the test starts from is that, to the pound (`recon` the differences, nil when it is)
  const isaAmt = p && !p.isaHold && said.has('isaAsPlanned') ? Math.max(0, num(p.isa)) : 0;
  const isaIn = H.V && H.V.plan && H.V.plan.invested ? 'shares' : 'cash';
  const youHold = H.V && H.V.held && isObj(H.V.held.amounts) ? H.V.held.amounts : null;
  const FL = H.fromList || null;
  // the ISA counted from the list (HeldForTest 'isaFromList'): its cash with the cash, its bonds outside the ladder, the rest
  const LI = said.has('isaFromList') && list && isObj(list.isa) ? list.isa : null;
  const liF = LI && H.isaFromList && num(LI.total) > 0 ? num(H.isaFromList.amount) / num(LI.total) : 1;   // the one reading's figure, held as the list holds it
  const liCash = LI ? num(LI.cash) * liF : 0, liBonds = LI ? num(LI.bonds) * liF : 0, liRest = LI ? num(LI.total) * liF - liCash - liBonds : 0;
  const recon = youHold ? {
    cash: num(start.cash) - (isaIn === 'cash' ? isaAmt : 0) - liCash - (FL ? num(FL.cashYearsStart) : 0) - num(youHold.cash),
    sharesAndOther: num(start.shares) + num(start.own) - (isaIn === 'shares' ? isaAmt : 0) - liRest - num(youHold.shares) - num(youHold.other),
    gilts: FL ? FL.valueCounted + num(FL.cashYearsStart) + num(FL.valueBeyond) + num(FL.atOtherPrices) + num(start.bonds) - liBonds - Math.max(FL.valueGilts, num(youHold.bonds)) : null
  } : null;
  // (H) the years before the first gilt year, plain: what they need, what cash (a short gilt's money among it), gilts' interest
  // and money carried pay, and what is left to come from selling, beside what the holdings that can be sold are worth today
  const redeemYears = fromList && list ? list.gilts.filter((g) => g.status === 'counted').flatMap((g) => g.from.filter((f) => f.kind === 'redeemed').map((f) => f.year)) : (H.held.ladder || []).filter((x) => num(x.pays) > 0).map((x) => x.year);
  const firstGiltYear = redeemYears.length ? Math.min(...redeemYears) : null;
  // what is taken and kept (testToday's `take`): the years it covers are its amounts, the years after the plan's
  const K = T.take && T.take.kept && H.held && H.held.pensionDraw ? T.take.kept : null;
  const taken = K ? { monthly: num(K.monthly), rises: K.rises === 'none' ? 'none' : 'prices', untilTaxYear: +K.untilTaxYear } : null;
  const nearRows = firstGiltYear != null ? rows.filter((r) => r.Y < firstGiltYear) : [];
  const near = nearRows.length ? {
    from: nearRows[0].Y, to: nearRows[nearRows.length - 1].Y, firstGiltYear,
    need: nearRows.reduce((t, r) => t + r.need, 0),
    // whose amounts those years are: what is taken and kept covers all of them ('all'), some ('some'), or none (null)
    take: taken ? (nearRows[nearRows.length - 1].Y <= taken.untilTaxYear ? 'all' : nearRows[0].Y <= taken.untilTaxYear ? 'some' : null) : null,
    cash: nearRows.reduce((t, r) => t + r.fromCash, 0),
    shortGilt: forCash.reduce((t, g) => t + g.amount, 0), shortGiltWorth: forCash.reduce((t, g) => t + g.start, 0),
    interest: nearRows.reduce((t, r) => t + r.byGilts + r.fromCarried, 0),
    selling: nearRows.reduce((t, r) => t + r.soldTotal, 0),
    short: nearRows.reduce((t, r) => t + r.short, 0),
    fromLater: nearRows.reduce((t, r) => t + r.fromLater, 0),
    worth: num(start.bonds) + num(start.own) + num(start.shares),
    // a lump sum expected in these years that what is taken covers: held as cash from its year, beside what can be sold
    expected: nearRows.filter((r) => r.arrives >= 0.5).map((r) => ({ Y: r.Y, amount: r.arrives })),
    fromExpected: nearRows.reduce((t, r) => t + r.fromLump, 0),
    // an ISA the plan keeps aside: held, and not counted in these sums
    isaAside: p && p.isaHold && num(p.isa) > 0 ? num(p.isa) : 0
  } : null;
  // the years paid in part from money held for later years, and what that leaves unpaid in the years after the first of them
  const laterRows = rows.filter((r) => r.fromLater >= 0.5);
  const afterRows = laterRows.length ? rows.filter((r) => r.Y > laterRows[0].Y && r.short >= 0.5) : [];
  const later = laterRows.length ? { years: laterRows.map((r) => r.Y), short: afterRows.reduce((t, r) => t + r.short, 0), first: afterRows.length ? { Y: afterRows[0].Y, age: afterRows[0].age } : null } : null;
  return {
    rows, totals, start, end, charges, forCash, near, later, isa: isaAmt > 0 ? { amount: isaAmt, in: isaIn } : LI ? { amount: num(LI.total) * liF, in: 'list' } : null, youHold, recon, list: fromList ? list : null, assumed: !fromList && !said.has('asPlanHolds'), typed: typedYears.size > 0,
    shortFutures, futures: futures != null ? num(futures) : null, firstShortIn, said: [...said], take: taken
  };
}
