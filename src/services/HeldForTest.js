/**
 * What is held, as the test's input (7.28.0): ONE mapping from what a record or statement says the pension holds by kind to
 * the test-as-held input (services/AsHeldInput.js `held`), on a gilt ladder plan. The Review runs its own test from today a
 * second time with it (src/ui/reviewUi.js), so the two results can sit side by side. A way of drawing is a template; what is
 * held is a fact: this says how the fact is counted, never what to hold.
 *
 *   heldForTestOf({ strategyId, held, planHolds, ladder, lp, funded, otherAs, phase, isa, atDay })
 *     → { held: <AsHeldInput shape>, said: [key], ladderShare, cashYears, gilts } | { no: <HELD_REASONS key> }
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
 *
 * The ladder held, in this order:
 *   1. any rung typed on Moving: those years at those amounts; a year not typed pays nothing          said 'rungsTyped'
 *   2. else the gilts held against the plan's ladder today — at the day's prices when `atDay` is given (`gilts.at` 'day'), else
 *      at the plan's yield (`gilts.at` 'planYield') — within HELD_MARGIN of the pension either way: the plan's ladder in
 *      full (the margin covers what is left between the tool's prices and a platform's, and their age)   said 'giltsAsPlanLadder'
 *      below by more: every year of the plan's ladder at the share gilts held / plan's gilts          said 'giltsShareOfLadder'
 *      above by more: the plan's ladder in full, the excess as bonds outside the ladder                said 'giltsOverLadder'
 * The plan's ladder is its rungs after the tax year it is in: its cash years (and this year's payments) are paid from the
 * money outside the ladder, as held. Outside the ladder: cash as held, shares as held, other holdings as a holding of the
 * person's own on the preset. The order they pay in is the engine's default (cash, then bonds, then other holdings, then
 * shares); the sale rule is the way's own ('rotationAsWay' on the ladder with rotation); the ISA and the taxable account are as the plan has them ('isaAsPlanned': the
 * ISA the plan spends with its pension is added to the money outside the ladder where the plan keeps its money left over).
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

export function heldForTestOf({ strategyId = null, held = null, planHolds = null, ladder = null, lp = null, funded = null, otherAs = OTHER_AS_DEFAULT, phase = null, isa = 0, atDay = null, taxable = 0 } = {}) {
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
  let ladderHeld, ladderShare = null, bondsOutside = 0;
  const day = atDay && Number.isFinite(+atDay.value) && +atDay.value > 0 ? atDay : null;
  const gilts = { held: a.bonds, plan: day ? +day.value : Math.max(0, num(planHolds.gilts)), at: day ? 'day' : 'planYield', asOf: day ? day.asOf || null : null };
  if (typed.length) {
    ladderHeld = typed;
    said.push('rungsTyped');
  } else {
    const G = a.bonds, P = gilts.plan;
    const margin = HELD_MARGIN * total;
    if (Math.abs(G - P) <= margin) { ladderHeld = planYears; said.push('giltsAsPlanLadder'); }
    else if (G < P) {
      ladderShare = P > 0 ? G / P : 0;
      ladderHeld = planYears.map((r) => ({ year: r.year, pays: r.pays * ladderShare })).filter((r) => r.pays > 0);
      said.push('giltsShareOfLadder');
    } else { ladderHeld = planYears; bondsOutside = G - P; said.push('giltsOverLadder'); }
  }
  // the ISA as the plan has it: spent with the pension, in the money left over, kept in shares or cash as the plan keeps that
  const I = Math.max(0, num(isa));
  const isaIn = planHolds.invested ? 'shares' : 'cash';
  const outside = { cash: a.cash + (isaIn === 'cash' ? I : 0), shares: a.shares + (isaIn === 'shares' ? I : 0), ...(bondsOutside > 0 ? { bonds: bondsOutside } : {}), ...(a.other > 0 ? { own: [{ amount: a.other, preset }] } : {}) };
  if (a.other > 0) said.push(OTHER_SAID[preset]);
  if (strategyId === 'gilt-rotation') said.push('rotationAsWay');   // the sale rule: the way's own, on the years held
  if (I > 0) said.push('isaAsPlanned');
  return { held: { ladder: ladderHeld, outside }, said, ladderShare, cashYears: Math.max(0, num(lp.cashYears && lp.cashYears.need)), gilts };
}

/** A preset's three figures, for the words under Assumptions (services/OwnHolding.js OWN_PRESETS). */
export const presetFiguresOf = (k) => (OWN_PRESETS[k] ? { growth: OWN_PRESETS[k].growth, swings: OWN_PRESETS[k].swings, link: OWN_PRESETS[k].link } : null);
