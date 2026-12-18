/**
 * What is held, as the test's input (7.28.0): ONE mapping from what a record or statement says the pension holds by kind to
 * the test-as-held input (services/AsHeldInput.js `held`), on a gilt ladder plan. The Review runs its own test from today a
 * second time with it (src/ui/reviewUi.js), so the two results can sit side by side. A way of drawing is a template; what is
 * held is a fact: this says how the fact is counted, never what to hold.
 *
 *   heldForTestOf({ strategyId, held, planHolds, ladder, lp, funded, otherAs, phase, isa, atDay, list, lastYear })
 *     → { held: <AsHeldInput shape>, said: [key], ladderShare, cashYears, gilts, fromList?, groups?, isaFromList? } | { no: <HELD_REASONS key> }
 *       (cashYears: what the plan's cash years still need, today's money — paid from the money outside the ladder;
 *        gilts: { held, plan, at, asOf } — the gilts held and the plan's ladder they were set against, `at` 'day' (the day's
 *        prices, `asOf` their date) or 'planYield' (the yield the plan keeps))
 *
 *   strategyId  'full-il-gilt' and 'gilt-rotation' (below), 'pots-and-valves' and 'buckets-in-order' (the pot ways, after the
 *               ladder's rules); every other way: { no: 'wayNotHeld' }
 *   held        the one reading of what is held (services/HeldToday.js heldTodayOf): dated, its pension by class
 *   planHolds   what the plan holds today (services/MovingByClass.js planHoldsTodayOf): its gilts at the plan's yield
 *   ladder      the plan's ladder (a plan document's, or the one its settings would buy); lp its place today
 *               (LadderPosition: `taxYear`, the tax year it is in; that year's payments to come are among its cash years)
 *   funded      what the person typed on Moving for each rung ("Your rung will pay", scenario.transition.funded)
 *   otherAs     how other holdings are counted: a preset of services/OwnHolding.js ('gold' unless chosen)
 *   phase       the plan's stage when known: anything but 'drawing' is { no: 'saving' }
 *   isa         the ISA the plan's own run spends with its pension (its run's plan: the ISA unless it is held back), today's
 *               money: as the plan has it, it is in the money left over, kept where the plan keeps that (shares or cash)
 *   atDay       (7.32.0) the plan's ladder for the years left at the day's gilt prices (services/LadderAtDayPrices.js:
 *               { value, asOf }), when the tool can value it there: the gilts held are set against that, so a move in gilt
 *               prices alone never reads as gilts missing or over; absent, against the plan's gilts at its own yield (7.28.0)
 *   isaPlan     the plan's own ISA figure (its settings'), said beside the list's when the list's is counted
 *   list        (holdings as held) the person's own list, read (src/reading/heldGilts.js heldListOf, with the run's needs);
 *               `lastYear` the plan's last tax year
 *
 * The ladder held, in this order:
 *   1. the list holds gilts on the public list: each pays what it pays in the years it pays it (heldGilts.js), never before;
 *      what they pay after the plan's last year and the gilts ending after it (at their value) count in its last year, money
 *      left at the end; the list's gilts not counted year by year (ended, not found) and the record's bonds beyond the list's
 *      gilts (never below nil) are bonds outside the ladder; a fixed-interest gilt ending before the first rung year is cash
 *      for the cash years, at what it is worth today, its interest and what it repays above that coming into the cash in the
 *      tax year each is paid (`held.cashArrives` [{ year, amount }])     said 'giltsFromList' ('giltsForCashYears')
 *      where every bond on the list is a gilt on the public list and the record's bonds are above the list's gilts by no more
 *      than HELD_MARGIN of them, the difference is a platform's prices against the tool's, not bonds outside the ladder
 *      (`fromList.atOtherPrices`); beyond that, as above
 *      the list's gilts above the record's bonds by more than the margin            said 'giltsListOverRecord'
 *      the list's total apart from the record's pension by more than the margin     said 'listDiffersFromRecord'
 *   2. else the gilts held against the plan's ladder today — at the day's prices when `atDay` is given (`gilts.at` 'day'), else
 *      at the plan's yield (`gilts.at` 'planYield') — within HELD_MARGIN of the pension either way: the plan's ladder in
 *      full (the margin covers what is left between the tool's prices and a platform's, and their age)   said 'giltsAsPlanLadder'
 *      below by more: every year of the plan's ladder at the share gilts held / plan's gilts          said 'giltsShareOfLadder'
 *      above by more: the plan's ladder in full, the excess as bonds outside the ladder                said 'giltsOverLadder'
 * Then any rung typed on Moving replaces its own year alone (every other year as above, nothing dropped)  said 'rungsTyped' (first)
 * The plan's ladder is its rungs after the tax year it is in: its cash years (and this year's payments) are paid from the
 * money outside the ladder, as held. Outside the ladder: cash as held, shares as held, other holdings as a holding of the
 * person's own on the preset. The order they pay in is the engine's default (cash, then bonds, then other holdings, then
 * shares); the sale rule is the way's own ('rotationAsWay' on the ladder with rotation); the ISA and the taxable account are as the plan has them ('isaAsPlanned': the
 * ISA the plan spends with its pension is added to the money outside the ladder where the plan keeps its money left over).
 * Where the list says how its lines that are not gilts or cash are counted (a line's `countAs`), the shares and other holdings
 * of the record are split as the list's groups are ('countedAsSaid', `groups`); where the list holds ISA lines and the plan
 * spends its ISA, the ISA (the one reading's figure, `isa`: the newest of a record, the list and the plan) is counted as the
 * list's lines hold it, each line's share ('isaFromList', `isaFromList` { amount, list, plan }); the plan's rule for when the ISA is spent is unchanged.
 *
 * POTS & VALVES AND BUCKETS IN ORDER (the pot ways): there is no ladder. `planHolds` is what the plan's own test from today
 * starts its pots on ({ shares, bonds, cash, other }: the run's shares, bonds, cash and diversifiers pots, today's money), and
 * the answer is the pension's pots as held, by class:
 *   shares            the shares pot                                                                  said 'potsAsHeld'
 *   bonds             the bonds pot: gilts held count as bonds here, as there is no ladder to pay      said 'giltsAsBonds' (when any)
 *   cash              the cash pot
 *   other holdings    on 'gold' (the default) the diversifiers pot (gold and trend funds)              said 'otherAsDiversifiers'
 *                     on another preset a holding of the person's own inside the shares pot (OwnHolding.js; the engine's
 *                     ASSUMES.ownInSharesPot)                                                         said OTHER_SAID[preset]
 * A record on a plan that holds a sleeve keeps its diversifiers beside the pension (HeldToday.js `diversifiers`): they are its
 * other holdings. The ISA and the taxable account stay as the plan has them (said 'isaAsPlanned' when there is either). The
 * engine starts the pots as held (strategies/AsHeld.js heldPotsPlan): Pots & Valves keeps the plan's floors and cash target;
 * Buckets in order keeps its order and cash target, and its shares path and bond target start from the pots as held (the
 * engine reads them from the starting pots).
 *   `pots` = { held, plan: amounts by class, total, planTotal, gap, margin, differs }: `gap` the widest difference in any one
 *   class, `margin` HELD_MARGIN of the pension held, the ladder ways' twentieth, applied to each class (a pot's split drifts
 *   with markets between the moves the way makes, and a class no further than a twentieth of the pension from the plan's
 *   moves the answer little), `differs` when the gap is more than the margin. Where it does not differ, the test today is the
 *   plan's own (src/reading/testToday.js), so a record that drifts a little from the plan's split never moves a figure.
 *
 * Pure: nothing is read from anywhere else, nothing is stored.
 */
import { HELD_MARGIN } from './HeldAgainstPlan.js';
import { AS_HELD_LADDER_WAYS, AS_HELD_POT_WAYS, HELD_REASONS } from './AsHeldInput.js';
import { OWN_PRESETS } from './OwnHolding.js';

/** The presets other holdings can be counted as, in the order the Review offers them; the first is the default. */
export const OTHER_AS = Object.freeze(['gold', 'singleCompany', 'veryVolatile']);
export const OTHER_AS_DEFAULT = 'gold';
/** The `said` key for each way other holdings are counted. */
export const OTHER_SAID = Object.freeze({ gold: 'otherAsGold', singleCompany: 'otherAsSingleCompany', veryVolatile: 'otherAsVeryVolatile' });

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The plan's rungs after the tax year it is in: [{ year, pays }], each year once. */
export function planLadderYearsOf(ladder, lp) {
  const Y0 = Math.round(num(lp && lp.taxYear));
  const by = new Map();
  for (const r of (ladder && Array.isArray(ladder.years) ? ladder.years : [])) {
    if (!r || r.from === 'cash' || r.from === 'none' || !(num(r.need) > 0)) continue;
    const Y = Math.round(num(r.Y));
    if (Y > Y0) by.set(Y, (by.get(Y) || 0) + num(r.need));
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([year, pays]) => ({ year, pays }));
}

/** The rungs typed on Moving after the tax year the plan is in: [{ year, pays }] (nothing typed: []). */
export function typedRungsOf(funded, lp) {
  if (!isObj(funded)) return [];
  const Y0 = Math.round(num(lp && lp.taxYear));
  return Object.entries(funded).map(([Y, v]) => ({ year: Math.round(num(Y)), pays: Math.max(0, num(v)) }))
    .filter((r) => r.year > Y0 && r.pays > 0).sort((a, b) => a.year - b.year);
}

const CLASSES = Object.freeze(['shares', 'bonds', 'cash', 'other']);

/**
 * What is held by class on a pot way: the reading's pension by class, a record's diversifiers beside it where the plan holds a
 * sleeve (HeldToday.heldPotsOf reads them so too). Null without a dated reading by class.
 */
export function heldPotsAmountsOf(held) {
  const pen = held && held.dated && isObj(held.pension) ? held.pension : null;
  const c = pen && isObj(pen.byClass) ? pen.byClass : null;
  if (!c) return null;
  const isRecord = pen.from === 'record' && pen.otherIn !== true;
  const other = isRecord && held.diversifiers ? num(held.diversifiers.value) : num(c.other);
  return { shares: Math.max(0, num(c.shares)), bonds: Math.max(0, num(c.bonds)), cash: Math.max(0, num(c.cash)), other: Math.max(0, other) };
}

function heldPotsForTestOf({ strategyId, held, planHolds, otherAs, phase, isa, taxable }) {
  if (phase && phase !== 'drawing') return { no: HELD_REASONS.saving };
  const a = heldPotsAmountsOf(held);
  if (!a) return { no: HELD_REASONS.noHeld };
  const total = CLASSES.reduce((t, k) => t + a[k], 0);
  if (!(total > 0)) return { no: HELD_REASONS.noHeld };
  if (!isObj(planHolds)) return { no: HELD_REASONS.noPlan };
  const plan = Object.fromEntries(CLASSES.map((k) => [k, Math.max(0, num(planHolds[k]))]));
  const planTotal = CLASSES.reduce((t, k) => t + plan[k], 0);
  const gap = Math.max(...CLASSES.map((k) => Math.abs(a[k] - plan[k])));
  const margin = HELD_MARGIN * total;
  const preset = OTHER_AS.includes(otherAs) ? otherAs : OTHER_AS_DEFAULT;
  const said = ['potsAsHeld'];
  if (a.bonds > 0) said.push('giltsAsBonds');
  const outside = { shares: a.shares, bonds: a.bonds, cash: a.cash };
  if (a.other > 0) {
    if (preset === OTHER_AS_DEFAULT) { outside.diversifiers = a.other; said.push('otherAsDiversifiers'); }
    else { outside.own = [{ amount: a.other, preset }]; said.push(OTHER_SAID[preset]); }
  }
  if (num(isa) > 0 || num(taxable) > 0) said.push('isaAsPlanned');
  return {
    held: { ladder: [], outside }, said, ladderShare: null, cashYears: 0, gilts: null, way: strategyId,
    pots: { held: a, plan, total, planTotal, gap, margin, differs: gap > margin }
  };
}

export function heldForTestOf({ strategyId = null, held = null, planHolds = null, ladder = null, lp = null, funded = null, otherAs = OTHER_AS_DEFAULT, phase = null, isa = 0, atDay = null, taxable = 0, list = null, lastYear = null, isaPlan = null } = {}) {
  if (AS_HELD_POT_WAYS.includes(strategyId)) return heldPotsForTestOf({ strategyId, held, planHolds, otherAs, phase, isa, taxable });
  if (!AS_HELD_LADDER_WAYS.includes(strategyId)) return { no: HELD_REASONS.wayNotHeld };
  if (phase && phase !== 'drawing') return { no: HELD_REASONS.saving };
  const pen = held && held.dated && isObj(held.pension) ? held.pension : null;
  const c = pen && isObj(pen.byClass) ? pen.byClass : null;
  if (!c) return { no: HELD_REASONS.noHeld };
  const a = { shares: Math.max(0, num(c.shares)), bonds: Math.max(0, num(c.bonds)), cash: Math.max(0, num(c.cash)), other: Math.max(0, num(c.other)) };
  const total = a.shares + a.bonds + a.cash + a.other;
  if (!(total > 0)) return { no: HELD_REASONS.noHeld };
  if (!planHolds || !ladder || !lp) return { no: HELD_REASONS.noPlan };
  const preset = OTHER_AS.includes(otherAs) ? otherAs : OTHER_AS_DEFAULT;
  const planYears = planLadderYearsOf(ladder, lp);
  const typed = typedRungsOf(funded, lp);
  const said = [];
  let ladderHeld, ladderShare = null, bondsOutside = 0, fromList = null;
  const day = atDay && Number.isFinite(+atDay.value) && +atDay.value > 0 ? atDay : null;
  const gilts = { held: a.bonds, plan: day ? +day.value : Math.max(0, num(planHolds.gilts)), at: day ? 'day' : 'planYield', asOf: day ? day.asOf || null : null };
  const margin = HELD_MARGIN * total;
  const L = isObj(list) && list.counted > 0 ? list : null;
  if (L) {
    // (holdings as held) the person's own list holds gilts we can read: each pays what it pays, in the years it pays it
    // (src/reading/heldGilts.js). A year after the plan's last is money left at the end: with the bonds outside the ladder.
    const Y0 = Math.round(num(lp.taxYear));
    const last = Number.isFinite(+lastYear) && +lastYear > 0 ? Math.round(+lastYear) : Infinity;
    const rows = (Array.isArray(L.rows) ? L.rows : []).filter((r) => r && num(r.pays) > 0);
    const after = rows.filter((r) => r.year > last).reduce((t, r) => t + num(r.pays), 0);
    // each year with what its share of the list's gilts is worth today (heldGilts.js `worth`): the engine values the years held
    // at it, so what the test starts from is what the list holds (strategies/AsHeld.js heldLadderPlan)
    const worthOf = (r) => (r.worth != null && num(r.worth) >= 0 ? { worth: num(r.worth) } : {});
    ladderHeld = rows.filter((r) => r.year > Y0 && r.year <= last).map((r) => ({ year: r.year, pays: num(r.pays), ...worthOf(r) }));
    const listedGilts = Math.max(0, num(L.valueGilts));
    // (H) a gilt's money is never spent before its year: what the list's gilts pay after the plan's last year, and the gilts
    // ending after it (at their value today), count in the plan's last year, money left at the end
    const atEnd = after + Math.max(0, num(L.valueBeyond));
    if (atEnd > 0 && Number.isFinite(last)) {
      const worthAtEnd = rows.filter((r) => r.year > last).reduce((t, r) => t + num(r.worth), 0) + Math.max(0, num(L.valueBeyond));
      const r = ladderHeld.find((x) => x.year === last);
      if (r) { r.pays += atEnd; if (r.worth != null) r.worth += worthAtEnd; } else ladderHeld.push({ year: last, pays: atEnd, worth: worthAtEnd });
    }
    // gilts on the list not counted year by year (ended, not found on the public list) at their value, and any gilts and bonds
    // the record holds beyond the list's gilts: never a pound dropped. Where every bond on the list is a gilt on the public list
    // and the record's bonds are within the margin of the list's gilts, the difference is a platform's prices against ours (and
    // their dates), not bonds held outside the ladder: nothing is counted there (`atOtherPrices`, what the record says above)
    const allGilts = !(num(L.others && L.others.bonds) >= 0.5) && !(Array.isArray(L.gilts) && L.gilts.some((g) => g && g.status === 'unmatched'));
    const overList = Math.max(0, a.bonds - listedGilts);
    const atOtherPrices = allGilts && overList > 0 && overList <= HELD_MARGIN * listedGilts ? overList : 0;
    bondsOutside = Math.max(0, num(L.valueOutside)) + (overList - atOtherPrices) + (Number.isFinite(last) ? 0 : after);
    said.push('giltsFromList');
    fromList = { counted: L.counted, valueGilts: listedGilts, valueCounted: Math.max(0, num(L.valueCounted)), valueOutside: Math.max(0, num(L.valueOutside)), valueBeyond: Math.max(0, num(L.valueBeyond)), afterLast: after, recordBonds: a.bonds, listedTotal: num(L.listedTotal), recordTotal: total, valueForCash: Math.max(0, num(L.valueForCash)), cashYears: Math.max(0, num(L.cashYears)),
      cashYearsStart: Math.max(0, num(L.cashYearsStart)), cashYearsArrive: isObj(L.cashYearsArrive) ? { ...L.cashYearsArrive } : {},
      forCash: (Array.isArray(L.gilts) ? L.gilts : []).filter((g) => g && g.status === 'cashYears').map((g) => ({ name: g.name, ends: g.ends, amount: num(g.cash), start: num(g.start), arrives: isObj(g.arrives) ? { ...g.arrives } : {} })),
      ...(atOtherPrices > 0 ? { atOtherPrices } : {}) };
    if (listedGilts - a.bonds > margin) said.push('giltsListOverRecord');
    if (Math.abs(num(L.listedTotal) - total) > margin) said.push('listDiffersFromRecord');
  } else {
    const G = a.bonds, P = gilts.plan;
    if (Math.abs(G - P) <= margin) { ladderHeld = planYears; said.push('giltsAsPlanLadder'); }
    else if (G < P) {
      ladderShare = P > 0 ? G / P : 0;
      ladderHeld = planYears.map((r) => ({ year: r.year, pays: r.pays * ladderShare })).filter((r) => r.pays > 0);
      said.push('giltsShareOfLadder');
    } else { ladderHeld = planYears; bondsOutside = G - P; said.push('giltsOverLadder'); }
  }
  if (typed.length) {
    // a rung typed on Moving says what that one year's rung pays: it replaces that year alone, never the other years' gilts
    // (a typed year's worth today is not known: it is valued as the way values a rung)
    const by = new Map(ladderHeld.map((r) => [r.year, r]));
    for (const r of typed) by.set(r.year, { year: r.year, pays: r.pays });
    ladderHeld = [...by.values()].map((r) => ({ year: r.year, pays: r.pays, ...(r.worth != null ? { worth: r.worth } : {}) })).filter((r) => r.pays > 0).sort((x, y) => x.year - y.year);
    said.unshift('rungsTyped');
  }
  // the ISA as the plan has it: spent with the pension, in the money left over, kept in shares or cash as the plan keeps that
  const I = Math.max(0, num(isa));
  const isaIn = planHolds.invested ? 'shares' : 'cash';
  // (holdings as held) how the shares and other holdings are counted: as the person said, line by line, on their list (the
  // record's shares and other, split as the list's lines are); else the record's shares as shares, its other on the preset
  let shares = a.shares, own = a.other > 0 ? [{ amount: a.other, preset }] : [], groups = null;
  const O = isObj(list) && isObj(list.others) && list.others.said ? list.others.groups : null;
  const gSum = O ? Object.values(O).reduce((t, v) => t + Math.max(0, num(v)), 0) : 0;
  if (O && gSum > 0 && a.shares + a.other > 0) {
    const S = a.shares + a.other;
    groups = Object.fromEntries(Object.entries(O).filter(([, v]) => num(v) > 0).map(([k, v]) => [k, S * num(v) / gSum]));
    shares = groups.shares || 0;
    own = Object.entries(groups).filter(([k]) => k !== 'shares').map(([k, v]) => ({ amount: v, preset: k }));
    said.push('countedAsSaid');
  }
  // (G) an ISA on the list: when the plan spends its ISA (its own rule, unchanged), the list's ISA lines are counted in place of
  // the plan's ISA figure, each as the list says (cash as cash, a gilt or bond fund with the bonds, the rest by how it is counted)
  const LI = I > 0 && isObj(list) && isObj(list.isa) && num(list.isa.total) > 0 ? list.isa : null;
  let isaCash = isaIn === 'cash' ? I : 0, isaShares = isaIn === 'shares' ? I : 0;
  if (LI) {
    // (H) the ISA's amount is the one reading's (the newest dated figure: a record, the list or the plan's, as every page says
    // it); the list says how it is held, each line's share of it
    const f = I / num(LI.total);
    isaCash = Math.max(0, num(LI.cash)) * f; isaShares = Math.max(0, num(LI.groups && LI.groups.shares)) * f;
    bondsOutside += Math.max(0, num(LI.bonds)) * f;
    for (const k of ['singleCompany', 'veryVolatile', 'gold']) { const v = Math.max(0, num(LI.groups && LI.groups[k])) * f; if (v > 0) own = [...own, { amount: v, preset: k }]; }
    said.push('isaFromList');
  }
  // a fixed-interest gilt on the list ending before the first rung year: money for the cash years (src/reading/heldGilts.js), in
  // the cash at what it is worth today; its interest and what it repays above that come into the cash in the tax year paid
  const forCash = fromList ? fromList.cashYearsStart : 0;
  if (fromList && fromList.cashYears > 0) said.push('giltsForCashYears');
  const cashArrives = fromList ? Object.entries(fromList.cashYearsArrive).map(([Y, v]) => ({ year: +Y, amount: num(v) })).filter((x) => x.amount > 0).sort((x, y) => x.year - y.year) : [];
  const outside = { cash: a.cash + isaCash + forCash, shares: shares + isaShares, ...(bondsOutside > 0 ? { bonds: bondsOutside } : {}), ...(own.length ? { own } : {}) };
  if (!groups && a.other > 0) said.push(OTHER_SAID[preset]);
  if (strategyId === 'gilt-rotation') said.push('rotationAsWay');   // the sale rule: the way's own, on the years held
  if (I > 0 && !LI) said.push('isaAsPlanned');
  return { held: { ladder: ladderHeld, outside, ...(cashArrives.length ? { cashArrives } : {}) }, said, ladderShare, ...(LI ? { isaFromList: { amount: I, list: num(LI.total), plan: isaPlan != null && num(isaPlan) > 0 ? num(isaPlan) : I } } : {}), cashYears: Math.max(0, num(lp.cashYears && lp.cashYears.need)), gilts, ...(fromList ? { fromList } : {}), ...(groups ? { groups } : {}) };
}

/** A preset's three figures, for the words under Assumptions (services/OwnHolding.js OWN_PRESETS). */
export const presetFiguresOf = (k) => (OWN_PRESETS[k] ? { growth: OWN_PRESETS[k].growth, swings: OWN_PRESETS[k].swings, link: OWN_PRESETS[k].link } : null);
