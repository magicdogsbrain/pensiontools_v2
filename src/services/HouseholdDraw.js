/**
 * Who draws what: the tax a couple saves by drawing together (research/household-draw-split.md, agreed
 * 12 Oct 2026; research/v7/v6-usability-audit.md §1 problem 8, §2.10 and §5 decision 5, option (a)).
 *
 * A couple with badly unequal pots pays far more tax than it needs to when each plan draws for itself: one pays 40%
 * while the other's tax-free allowance and 20% band go unused. This module works out, YEAR BY YEAR in today's prices,
 * the split of the household's after-tax spending that pays the least tax (section 9, decided 27 Oct 2026):
 *   - what is held fixed is the couple's take-home a year: the two plans' own, added up, or the sum typed (9.3);
 *   - every pound is compared (9.4): the household's net is filled from the cheapest place either person can draw it,
 *     the allowance, a quarter-tax-free pound in the 20% band, a taxed one, then the 40% band (each plan's ISA as its
 *     own policy draws it, never for the partner's pounds), ties broken for the plan's own draw, so two equal plans
 *     change nothing;
 *   - never more than a pot holds, and once the smaller pot is empty in the count its plan's draw falls to the bigger
 *     pension (9.5), so the tax table counts those years;
 *   - by default the smaller pot is kept until its owner's State Pension age (9.2: drawn evenly to it on what is left),
 *     the fast split (no limit) being the option; or a limit chosen ("keep B's pot until age X", "keep at least X").
 * The tax on every figure is the app's own sum (DrawdownStrategy.planDrawdown on TaxCalculator.grossToNet / netToGross):
 * the rows here ARE what planDrawdown pays for the targets the split sets, never a second tax rule.
 *
 * Output: each plan's income steps (gross, today's prices) for the comparison run, the per-year tax both ways, and the
 * words and figures of the headline (household-draw-split.md §4). Pure: no DOM, no storage, no engine — the strategy
 * runs that complete the table are the one test (strategies/stressTest.js stressTestStrategy, paired through
 * HouseholdService.combineHouseholdStrategies) and are read by comparisonFigures below.
 */

import { planDrawdown } from './DrawdownStrategy.js';
import { grossToNet, netToGross, calculateTax, taxKinks } from './TaxCalculator.js';
import { targetForYear, startOffset, spFor, spInYear, partYearOf } from './HouseholdService.js';
import { sippTodayOf, potScaleOf, isaTodayOrAtRetirement } from './PotsAtRetirement.js';
import { ISA_STRATEGIES } from './IsaDrawdown.js';
import { currentAgeNow } from '../utils/StatePensionUtils.js';
import { taxYearStartOf, deriveTiming } from './PlanTiming.js';
import { pensionLockOf, closedMonthsIn } from './PensionLock.js';
import { simpleHash } from '../utils/MathUtils.js';
import { withoutPotsAsOf, runPositionOf } from './PlanFromToday.js';
import { futuresOutOfTen } from './OneAnswer.js';
import { PENSION_ACCESS, pensionOpensPieces, pensionOpensSentence } from './PensionAge.js';

/** The headline shows when the first full year's saving is more than this (household-draw-split.md §2). */
export const SPLIT_HEADLINE_MIN = 1000;
/** Strategies whose income is bought as rungs: the comparison re-sizes the ladder to the lower draw (see ladderNote). */
export const LADDER_STRATEGIES = Object.freeze(['ladder-and-ratchet', 'bridge-and-engine', 'floor-and-flex', 'floor-the-schedule', 'floor-to-age', 'full-il-gilt', 'gilt-rotation']);
/** The normal minimum pension age rises from 55 to 57 on this day (the one rule: services/PensionAge.js). */
export const PENSION_AGE_CHANGE = PENSION_ACCESS.changesOn;

const DEFAULT_BANDS = { pa: 12570, brl: 50270, hrl: 125140 };
const bandsOf = (s) => ({ pa: s.pa ?? DEFAULT_BANDS.pa, brl: s.brl ?? DEFAULT_BANDS.brl, hrl: s.hrl ?? DEFAULT_BANDS.hrl });
const ufplsFraction = (s, planYear) => ((s.accessMethod === 'ufpls' && (!s.ufplsYears || planYear < s.ufplsYears)) ? 0.25 : 0);
const potOf = (s) => {
  const prm = s.strategyParams || {};
  const pinned = s.strategyId && s.strategyId !== 'pots-and-valves' && +prm.sippTotal > 0 ? +prm.sippTotal : 0;
  return (pinned || sippTodayOf(s)) * potScaleOf(s).sipp;
};
const round = (v, to = 1) => Math.round((+v || 0) / to) * to;

/**
 * One person's plan, year by calendar year from today (year 0 = this tax year): whether the plan is drawing, its gross
 * target (today's money), its guaranteed income (State Pension, final-salary pension, other) and its way of drawing.
 */
export function personProfile(settings, { now = new Date(), years } = {}) {
  const s = settings || {};
  const dur = s.duration || 35;
  const off = startOffset(s, now);
  const sp = spFor(s, now);
  const startAge = +s.shapeAgeNow || 57;
  const yearsN = years ?? dur + off;
  // The plan years this person cannot yet take money from their pension (7.4.1, services/PensionLock.js), from the plan's
  // year 0: their rows say so (`closed`), and neither their own draw nor the split takes anything from that pension.
  // (7.39.0, one clock in months) the year it opens in (`opening`: its closed months, before the month the birthday falls in) takes
  // from that pension only its open months' share, its closed months paid from the ISA as a closed year is (drawFor, potCap)
  let lock = null;
  try { lock = pensionLockOf(s, { now, fromTaxYear: deriveTiming(s, now).firstTaxYear }); } catch { lock = null; }
  const cmOf = (y) => (lock && y >= 0 ? closedMonthsIn(lock, y) : 0);
  const rows = [];
  // (7.21.0) the plan year its own pages count for fewer than twelve months (HouseholdService.partYearOf): the count here takes
  // it as a whole year, and its row says so
  const part = partYearOf(s, now);
  for (let c = 0; c <= yearsN; c++) {
    const y = c - off;
    // (7.20.0) nothing is drawn before the plan's year 0 (its first tax year, startOffset): someone retired whose plan starts
    // in a later tax year draws nothing in the household's count until then, as their own plan's pages show
    const active = y >= 0 && y <= dur;
    const planYear = Math.max(0, y);
    const target = active ? targetForYear(s, planYear) : 0;
    const spNow = active ? spInYear(sp, y) : 0;   // a State Pension already being paid counts this year (7.12.0); its first year its share (7.20.0)
    const db = active && +s.dbAmount > 0 && y >= (+s.dbStartYear || 0) ? +s.dbAmount : 0;
    const other = active ? (+s.other || 0) : 0;
    rows.push({ c, y, planYear, active, target, fixed: spNow + db + other, sp: spNow, db, other, f: ufplsFraction(s, planYear), age: startAge + y, yearsUntilSp: sp.paidNow ? 0 : Math.max(0, sp.startYear - y), ...(active && part && y === part.y ? { months: part.months } : {}), ...(active && cmOf(y) >= 12 ? { closed: true } : {}), ...(active && cmOf(y) > 0 && cmOf(y) < 12 ? { opening: { closedMonths: cmOf(y), opensOn: lock.opensOn } } : {}) });
  }
  // A plan whose year 0 is behind it (a negative offset, 6.50.0): its years already lived, at the plan's own figures — so the
  // split's schedules keep them (never a £0 first step written by "Use this split") and the need by plan year has them.
  const lived = off < 0 ? Array.from({ length: -off }, (_, y) => {
    const spNow = spInYear(sp, y), db = +s.dbAmount > 0 && y >= (+s.dbStartYear || 0) ? +s.dbAmount : 0, other = +s.other || 0;
    return { y, target: targetForYear(s, y), fixed: spNow + db + other };
  }) : null;
  // the plan years its own test starts after (PlanFromToday.runPositionOf): its cone's year 0 is plan year runFrom
  let runFrom = 0;
  try { runFrom = runPositionOf(s, deriveTiming(s, now)).elapsedYears; } catch { runFrom = 0; }
  return {
    rows, dur, off, runFrom, startAge, bands: bandsOf(s), isaStrategy: s.isaDrawdownStrategy || ISA_STRATEGIES.TAX_EFFICIENT, sp,
    ...(lived ? { lived } : {}),
    pot: potOf(s), isa: Math.max(0, +isaTodayOrAtRetirement(s) || 0),
    spAge: Number.isFinite(sp.startYear) && sp.annual > 0 ? startAge + sp.startYear : null,
    strategyId: s.strategyId || 'pots-and-valves', ladder: LADDER_STRATEGIES.includes(s.strategyId),
    spareGrowth: !!(s.strategyParams && s.strategyParams.spareGrowth)   // a gilt ladder's money left over in shares (6.35.0)
  };
}

/** What one person's own plan draws this year — planDrawdown on its own target (the app's withdrawal policy). */
function drawFor(P, r, targetGross, isaLeft) {
  // a closed year (personProfile): the ISA pays what the target leaves in the hand on top of the guaranteed income, as far as it can
  if (r.closed) {
    const want = Math.max(0, grossToNet(Math.max(targetGross, r.fixed), P.bands.pa, P.bands.brl, P.bands.hrl) - grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl));
    return { ...isaOnlyDraw(P, r, want, Math.max(0, isaLeft)), gross: targetGross };
  }
  // (7.39.0) the year the pension opens in: its closed months' share as a closed year (the ISA pays, as far as it can), its open
  // months' share as an open year, each worked as a rate a year and then its share (as the plan's own year table and need
  // reader take the same year): so the pension pays its open months alone
  if (r.opening) {
    const cs = r.opening.closedMonths / 12, os = 1 - cs;
    const want = Math.max(0, grossToNet(Math.max(targetGross, r.fixed), P.bands.pa, P.bands.brl, P.bands.hrl) - grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl));
    const isaClosed = Math.min(Math.max(0, isaLeft), want * cs);
    const after = Math.max(0, isaLeft) - isaClosed;
    const d = planDrawdown({ targetGross, fixedIncome: r.fixed, pa: P.bands.pa, brl: P.bands.brl, hrl: P.bands.hrl, isaBalance: after / os, strategy: P.isaStrategy, yearsUntilSp: r.yearsUntilSp, taxFreeFraction: r.f });
    const fixedTax = calculateTax(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl);
    const sipp = d.sippGross * os, isa = isaClosed + d.isaDraw * os, tax = fixedTax * cs + d.tax * os;
    return { gross: targetGross, sipp, isa, taxable: r.fixed * cs + d.taxable * os, tax, net: grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl) * cs + isaClosed + d.net * os, isaLeft: after - d.isaDraw * os };
  }
  const d = planDrawdown({ targetGross, fixedIncome: r.fixed, pa: P.bands.pa, brl: P.bands.brl, hrl: P.bands.hrl, isaBalance: isaLeft, strategy: P.isaStrategy, yearsUntilSp: r.yearsUntilSp, taxFreeFraction: r.f });
  return { gross: targetGross, sipp: d.sippGross, isa: d.isaDraw, taxable: d.taxable, tax: d.tax, net: d.net, isaLeft: d.remainingIsa };
}

/**
 * The most this person may take from the pot this year (gross). A pension may always pay what its own plan pays (that
 * plan's own run is the judge of that). The smaller pot — the one the split draws MORE from — is counted down at its real
 * value with no growth (today's prices, pessimistic by design): the extra stops when it is spent, and once it is EMPTY in
 * the count it pays nothing at all (§9.5: its plan's draw then falls to the bigger pension, at that pension's marginal
 * rate, so the tax table counts those years). A plan that never had a pension (an ISA alone) is not "emptied" by the
 * count: its draw stays its own, a fiction in both columns alike. The larger pot's draws are only ever lowered. A limit
 * names its pot and binds the extra: "keep the pot until 67" is drawn evenly to 67 on what is left and nothing extra
 * after; "keep at least £X" stops the extra at £X.
 */
function potCap(key, P, r, own, state, limit) {
  if (!r.active || r.closed) return 0;   // a closed pension (personProfile) gives nothing, to its own plan or the other's
  if (r.opening) return own.sipp;         // (7.39.0) the year it opens in: its own plan's draw for its open months, nothing more
  const left = Math.max(0, state.potLeft[key]);
  if (key === state.smaller && left <= 1e-9) return P.pot > 0 ? 0 : own.sipp;
  if (limit && limit.who === key) {
    if (limit.kind === 'untilAge') return r.age >= +limit.age ? own.sipp : Math.max(own.sipp, left / Math.max(1, +limit.age - r.age));
    if (limit.kind === 'keepAtLeast') return Math.max(own.sipp, left - (+limit.amount || 0));
  }
  if (key !== state.smaller) return left > 1e-9 ? Infinity : own.sipp;   // the bigger pot, empty in the count too, pays its own plan's draw and no more
  return Math.max(own.sipp, left);
}

/** The slabs of taxable draw above the guaranteed income, each with its rate from the app's own tax sum. */
function slabsOf(P, r) {
  const { pa, brl, hrl } = P.bands;
  const edges = [...new Set([...taxKinks(pa, brl, hrl), brl].filter((k) => k > r.fixed))].sort((a, b) => a - b);
  const out = [];
  let lo = r.fixed;
  for (const hi of [...edges, lo + Math.max(edges[edges.length - 1] || 0, 1e6) + 1e6]) {
    if (hi <= lo) continue;
    const rate = (calculateTax(hi, pa, brl, hrl) - calculateTax(lo, pa, brl, hrl)) / (hi - lo);
    out.push({ lo: lo - r.fixed, hi: hi - r.fixed, rate, belowBand: hi <= brl + 1e-9 });
    lo = hi;
  }
  return out;
}
/** Net delivered by a taxable draw t for this person: the quarter tax-free comes on top of the taxed three quarters. */
const netOfTaxable = (P, r, t) => grossToNet(r.fixed + t, P.bands.pa, P.bands.brl, P.bands.hrl) - grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl) + t * r.f / (1 - r.f);
/** Tax paid per £ of net a slab delivers (the quarter tax-free lowers it). */
const costOf = (rate, f) => { const eff = rate * (1 - f); return eff / Math.max(1e-9, 1 - eff); };

/**
 * One year drawn together (§9.4, every pound compared): each person starts at their plan's own draw (scaled to a typed
 * need, §9.3) and pounds move, one slab at a time, from the person whose next pound to drop costs more to the person whose
 * next pound to take costs less — the allowance (0p), a quarter-tax-free pound in the 20% band (15p), a taxed pound there
 * (20p), a quarter-tax-free pound in the 40% band (30p), a taxed one (40p), and so on — until no move saves a penny. The
 * pound a plan drops first is the one planDrawdown drops first when its target falls: a pound above the band, then an ISA
 * pound (0p: dropping it saves nothing, so a plan drawing on its ISA keeps its taxed pounds — the engine would), then a
 * pound in the band or the allowance; the pound a plan takes next is the next slab of its taxable draw, within its pot cap
 * (never into its ISA: an ISA pound spent for the partner today is a 40p pension pound later, which a year's count cannot
 * see). Equal costs never move, so two equal plans change nothing and equal-cost pounds never move between the two for
 * nothing. A pension empty in the count (§9.5), or drawn past its cap, hands the PENSION's pounds above the cap to the
 * other first, whatever that costs; its ISA is not the pension and goes on paying what the plan's own policy draws from
 * it. Returns each person's net and ISA draw, or null when even the two pots cannot meet the year (it then keeps its own
 * draws: the split never lowers the household's after-tax spending).
 */
function togetherYear(PA, PB, rA, rB, ownA, ownB, anchorA, anchorB, state, limit) {
  const persons = { a: { P: PA, r: rA, own: ownA }, b: { P: PB, r: rB, own: ownB } };
  const t = { a: anchorA.taxable, b: anchorB.taxable }, isa = { a: anchorA.isa, b: anchorB.isa };
  const cap = { a: potCap('a', PA, rA, ownA, state, limit), b: potCap('b', PB, rB, ownB, state, limit) };
  const capT = (k) => cap[k] * (1 - persons[k].r.f);                              // the most taxable draw the pot cap allows
  const slabs = { a: slabsOf(PA, rA), b: slabsOf(PB, rB) };
  const bandTop = (k) => Math.max(0, persons[k].P.bands.brl - persons[k].r.fixed);
  const netPerOf = (k, rate) => 1 / (1 - persons[k].r.f) - rate;
  /** The pound this plan would drop first: above the band, then the ISA, then the band or the allowance — or, when only the pension's pounds may go (`taxableOnly`), its taxable pound whatever the ISA holds. */
  const give = (k, taxableOnly = false) => {
    const { r } = persons[k];
    if (!r.active) return null;
    const aboveBand = t[k] > bandTop(k) + 1e-9;
    if (!taxableOnly && !aboveBand && isa[k] > 1e-9) return { kind: 'isa', k, cost: 0, room: isa[k], netPer: 1 };
    if (t[k] <= 1e-9) return null;
    const sl = slabs[k].find((s) => t[k] > s.lo + 1e-9 && t[k] <= s.hi + 1e-9) || slabs[k][slabs[k].length - 1];
    const lo = aboveBand ? Math.max(sl.lo, bandTop(k)) : sl.lo;
    return { kind: 'sipp', k, cost: costOf(sl.rate, r.f), room: Math.max(0, t[k] - lo), netPer: netPerOf(k, sl.rate) };
  };
  /**
   * The pound this plan can take next: the slab its taxable draw is in, within the pot cap. Above the band only when its ISA
   * is on hold or empty (or the move is forced): planDrawdown pays a target above the band from the ISA first, so a pound the
   * count priced at 40p would be an ISA pound spent for the partner — and the two columns would no longer draw on the same money.
   */
  const take = (k, forced = false) => {
    const { P, r } = persons[k];
    if (!r.active) return null;
    const room = capT(k) - t[k];
    const sl = slabs[k].find((s) => t[k] < s.hi - 1e-9);
    if (room <= 1e-9 || !sl) return null;
    if (!sl.belowBand && !forced && P.isaStrategy !== ISA_STRATEGIES.HOLD && state.isaLeft[k] > 1e-9) return null;
    return { kind: 'sipp', k, cost: costOf(sl.rate, r.f), room: Math.min(sl.hi - Math.max(sl.lo, t[k]), room), netPer: netPerOf(k, sl.rate) };
  };
  /** Move `net` of after-tax money from g's pound to tk's. */
  const move = (g, tk, net) => {
    if (g.kind === 'sipp') t[g.k] = Math.max(0, t[g.k] - net / g.netPer); else isa[g.k] = Math.max(0, isa[g.k] - net / g.netPer);
    t[tk.k] += net / tk.netPer;
  };
  // first what must move: a pension empty in the count, or drawn past its cap, hands its pounds above the cap to the other,
  // whatever it costs — only the pension's pounds: an ISA pound is not the pension's and stays with its plan (§9.5 moves the
  // pension's draw; the plan's own policy goes on drawing its ISA)
  for (const k of ['a', 'b']) {
    const o = k === 'a' ? 'b' : 'a';
    for (let guard = 0; guard < 40 && persons[k].r.active && t[k] > capT(k) + 1e-9; guard++) {
      const g = give(k, true);
      const tk = take(o, true);
      if (!g || !tk || g.room <= 1e-9) return null;
      const net = Math.min(g.room * g.netPer, tk.room * tk.netPer, (t[k] - capT(k)) * g.netPer);
      if (net <= 1e-9) return null;
      move(g, tk, net);
    }
  }
  // then every pound compared: the dearest pound to drop against the cheapest to take, until no move saves a penny
  for (let guard = 0; guard < 200; guard++) {
    let best = null;
    for (const [k, o] of [['a', 'b'], ['b', 'a']]) {
      const g = give(k), tk = take(o);
      if (!g || !tk || g.room <= 1e-9 || tk.room <= 1e-9) continue;
      const saving = g.cost - tk.cost;
      if (saving > 1e-6 && (!best || saving > best.saving)) best = { g, tk, saving };
    }
    if (!best) break;
    const net = Math.min(best.g.room * best.g.netPer, best.tk.room * best.tk.netPer);
    if (net <= 1e-9) break;
    move(best.g, best.tk, net);
  }
  const fixedNet = (k) => { const { P, r } = persons[k]; return grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl); };
  return { netA: fixedNet('a') + netOfTaxable(PA, rA, t.a) + isa.a, netB: fixedNet('b') + netOfTaxable(PB, rB, t.b) + isa.b, isaA: isa.a, isaB: isa.b };
}

/**
 * The draw of a plan whose pension is empty in the count (§9.5): nothing from the pension, its ISA paying what the plan's
 * own policy draws from it while it lasts, the guaranteed income as it comes — the rest of its plan's draw is the other
 * pension's (togetherYear moved it there). planDrawdown cannot say this: it fills the band from a pension it does not know
 * is empty.
 */
function isaOnlyDraw(P, r, isaDraw, isaLeft) {
  const isa = Math.max(0, Math.min(isaDraw, isaLeft));
  const fixedNet = grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl);
  return { gross: r.fixed + isa, sipp: 0, isa, taxable: r.fixed, tax: r.fixed - fixedNet, net: fixedNet + isa, isaLeft: isaLeft - isa };
}

/**
 * The default limit (§9.2): keep the smaller pot until its owner's State Pension age, drawn evenly to it on what is left.
 * When that State Pension is already in payment in the first year both plans draw (the age reached, or the plan beginning
 * after it) there is no bridge to keep the pot for, and the default is no limit: "until the State Pension age" would
 * otherwise let the smaller pension take nothing extra, ever.
 */
function defaultLimit(smaller, PA, PB) {
  const Ps = smaller === 'b' ? PB : PA, Po = smaller === 'b' ? PA : PB;
  const age = Ps.spAge || 67;
  const both = Ps.rows.find((r, c) => r.active && Po.rows[c] && Po.rows[c].active) || Ps.rows.find((r) => r.active) || null;
  if (both && both.age >= age) return { kind: 'none' };
  return { kind: 'untilAge', who: smaller, age };
}
const isNone = (limit) => !!limit && limit.kind === 'none';

/**
 * The split's count, year by year: the rows, the schedules, the tax both ways and the first full year. `limit` is the
 * limit that applies (null for none); `need` the household's after-tax need a year, or null for the two plans' own.
 */
function countSplit(PA, PB, years, { limit, need }) {
  const smaller = (PB.pot + PB.isa) <= (PA.pot + PA.isa) ? 'b' : 'a';
  const Psmall = smaller === 'b' ? PB : PA;
  const state = { potLeft: { a: PA.pot, b: PB.pot }, isaLeft: { a: PA.isa, b: PB.isa }, smaller };
  let isaOwnA = PA.isa, isaOwnB = PB.isa, isaWrittenA = PA.isa, isaWrittenB = PB.isa;
  const rows = [];
  const schedTogether = { a: [], b: [] }, schedOwn = { a: [], b: [] };
  // the years a started plan has already lived: its own figures, the same both ways (nothing can move in the past)
  for (const [P, k] of [[PA, 'a'], [PB, 'b']]) for (const l of P.lived || []) { schedOwn[k][l.y] = l.target; schedTogether[k][l.y] = l.target; }
  const fixedNetOf = (P, r) => grossToNet(r.fixed, P.bands.pa, P.bands.brl, P.bands.hrl);
  const grossOf = (P, net) => Math.max(0, netToGross(net, P.bands.pa, P.bands.brl, P.bands.hrl));
  /**
   * (§9.3; 7.20.0) Each plan drawing for itself at the household's need: the pots' share of the need (what is left after the
   * money that comes anyway) split in proportion to what each plan's own pots pay as written. This is the "each draws for
   * their own plan" column when a need is set, so both columns pay the same spending and the difference between them is tax
   * alone (until 7.20.0 that column stayed as written, so a lower need was counted as a tax saving).
   */
  const scaledNets = (rA, rB, wA, wB, N) => {
    const fixedA = fixedNetOf(PA, rA), fixedB = fixedNetOf(PB, rB);
    const drawA = Math.max(0, wA.net - fixedA), drawB = Math.max(0, wB.net - fixedB);
    const x = Math.max(0, N - fixedA - fixedB);                                   // what the pots must pay after the money that comes anyway
    const shareA = drawA + drawB > 0 ? drawA / (drawA + drawB) : (smaller === 'b' ? 1 : 0);
    return { a: fixedA + x * shareA, b: fixedB + x * (1 - shareA) };
  };
  const asIs = (own, r) => ({ taxable: Math.max(0, own.taxable - r.fixed), isa: own.isa });
  for (let c = 0; c <= years; c++) {
    const rA = PA.rows[c], rB = PB.rows[c];
    // the two plans as written, every year (what "the two plans as written pay" says, whatever need is set)
    const wA = drawFor(PA, rA, rA.target, isaWrittenA), wB = drawFor(PB, rB, rB.target, isaWrittenB);
    isaWrittenA = wA.isaLeft; isaWrittenB = wB.isaLeft;
    const written = wA.net + wB.net;
    // a need set applies in the years both plans draw (7.20.0): before the second plan begins, or after one has reached its
    // last age, each plan pays as it is written — a wage or a plan's end is not the household's need to share
    const typedHere = need != null && rA.active && rB.active;
    const N = typedHere ? need : written;
    let grossOwnA = rA.target, grossOwnB = rB.target, ownA, ownB;
    if (typedHere) {
      const nets = scaledNets(rA, rB, wA, wB, N);
      grossOwnA = grossOf(PA, nets.a); grossOwnB = grossOf(PB, nets.b);
      ownA = drawFor(PA, rA, grossOwnA, isaOwnA); ownB = drawFor(PB, rB, grossOwnB, isaOwnB);
    } else {
      ownA = drawFor(PA, rA, rA.target, isaOwnA); ownB = drawFor(PB, rB, rB.target, isaOwnB);
    }
    const split = N > 0 ? togetherYear(PA, PB, rA, rB, ownA, ownB, asIs(ownA, rA), asIs(ownB, rB), state, limit) : null;
    isaOwnA = ownA.isaLeft; isaOwnB = ownB.isaLeft;
    // a person whose net is their own plan's keeps their own target (the gross-equivalent of a net below the guaranteed income is not a draw)
    const targetA = split ? (Math.abs(split.netA - ownA.net) < 0.005 ? grossOwnA : grossOf(PA, split.netA)) : grossOwnA;
    const targetB = split ? (Math.abs(split.netB - ownB.net) < 0.005 ? grossOwnB : grossOf(PB, split.netB)) : grossOwnB;
    // the smaller pension empty in the count (§9.5): its plan's draw is the ISA's while that lasts and the other pension's for the rest
    const emptied = split && Psmall.pot > 0 && state.potLeft[smaller] <= 1e-9;
    const togA = emptied && smaller === 'a' ? isaOnlyDraw(PA, rA, split.isaA, state.isaLeft.a) : drawFor(PA, rA, targetA, state.isaLeft.a);
    const togB = emptied && smaller === 'b' ? isaOnlyDraw(PB, rB, split.isaB, state.isaLeft.b) : drawFor(PB, rB, targetB, state.isaLeft.b);
    state.isaLeft.a = togA.isaLeft; state.isaLeft.b = togB.isaLeft;
    state.potLeft.a = Math.max(0, state.potLeft.a - togA.sipp); state.potLeft.b = Math.max(0, state.potLeft.b - togB.sipp);
    const own = { netA: ownA.net, netB: ownB.net, taxA: ownA.tax, taxB: ownB.tax, drawA: ownA.sipp, drawB: ownB.sipp, isaA: ownA.isa, isaB: ownB.isa, grossA: grossOwnA, grossB: grossOwnB, taxableA: ownA.taxable, taxableB: ownB.taxable };
    const together = { netA: togA.net, netB: togB.net, taxA: togA.tax, taxB: togB.tax, drawA: togA.sipp, drawB: togB.sipp, isaA: togA.isa, isaB: togB.isa, grossA: targetA, grossB: targetB, taxableA: togA.taxable, taxableB: togB.taxable };
    rows.push({ year: c, ageA: rA.age, ageB: rB.age, activeA: rA.active, activeB: rB.active, monthsA: rA.months || null, monthsB: rB.months || null, own, together, written: { netA: wA.net, netB: wB.net, taxA: wA.tax, taxB: wB.tax }, typed: typedHere,
      fixed: { a: rA.fixed, b: rB.fixed }, saving: (own.taxA + own.taxB) - (together.taxA + together.taxB), fallback: !split, left: { a: state.potLeft.a, b: state.potLeft.b } });
    if (rA.y >= 0 && rA.y <= PA.dur) { schedOwn.a[rA.y] = grossOwnA; schedTogether.a[rA.y] = targetA; }
    if (rB.y >= 0 && rB.y <= PB.dur) { schedOwn.b[rB.y] = grossOwnB; schedTogether.b[rB.y] = targetB; }
  }
  const fill = (arr, len) => Array.from({ length: len + 1 }, (_, y) => (arr[y] == null ? 0 : arr[y]));
  const schedules = { own: { a: fill(schedOwn.a, PA.dur), b: fill(schedOwn.b, PB.dur) }, together: { a: fill(schedTogether.a, PA.dur), b: fill(schedTogether.b, PB.dur) } };
  // nothing moved between the two while the smaller pot had money: what moves after it is empty in the count is forced (9.5), not the split's doing
  const unchanged = rows.every((r, i) => (i > 0 && rows[i - 1].left[smaller] <= 1e-9) || (Math.abs(r.saving) < 1 && Math.abs(r.own.grossA - r.together.grossA) < 1 && Math.abs(r.own.grossB - r.together.grossB) < 1));
  // the first full year: the first in which both plans draw and the split saves (before the second plan begins nothing can move;
  // a typed need lowers a lone plan's draw, which is not the split's doing), else the first that saves at all
  const first = rows.find((r) => r.activeA && r.activeB && r.saving > 1) || rows.find((r) => r.saving > 1) || null;
  const untilAge = Psmall.spAge || 67;
  // the calendar year the smaller's State Pension begins: "until 67" is the years BEFORE it (the bridge), that year not among them
  const untilC = Math.max(0, Math.min(years, untilAge - Psmall.startAge + Psmall.off));
  const sum = (sel, before = years + 1) => rows.reduce((t, r) => t + (r.year < before ? sel(r) : 0), 0);
  const tax = {
    firstYear: first ? { own: first.own.taxA + first.own.taxB, together: first.together.taxA + first.together.taxB, year: first.year } : null,
    until: { own: sum((r) => r.own.taxA + r.own.taxB, untilC), together: sum((r) => r.together.taxA + r.together.taxB, untilC) },
    whole: { own: sum((r) => r.own.taxA + r.own.taxB), together: sum((r) => r.together.taxA + r.together.taxB) }
  };
  const goneRow = Psmall.pot > 0 ? rows.find((r) => r.left[smaller] <= 1e-9) : null;
  return { smaller, rows, schedules, unchanged, first, untilAge, untilC, tax, saving: { year: first ? first.saving : 0, until: tax.until.own - tax.until.together, whole: tax.whole.own - tax.whole.together }, goneAt: goneRow ? goneRow[smaller === 'b' ? 'ageB' : 'ageA'] : null };
}

/**
 * The split, year by year (today's prices), with each plan's income steps for the comparison run and the per-year tax
 * both ways. `a` is this plan (you), `b` the partner's.
 * @param {{ settings: object, name?: string }} a
 * @param {{ settings: object, name?: string }} b
 * @param {{ limit?: object|null, need?: number|null, now?: Date }} [o]
 *   limit   null → the default limit (§9.2: keep the smaller pot until its owner's State Pension age — no limit when that
 *           State Pension is already in payment); { kind: 'none' } → no limit (the fast split); { kind: 'untilAge', age } or
 *           { kind: 'keepAtLeast', amount } as chosen. A limit is always the smaller pension's, whichever side it is given on
 *           (`who` is set here, not read).
 *   need    what the couple needs after tax a year, today's prices (§9.3), or null for the two plans' own take-home added up
 * The result says which limit applied (`limit`, `limitDefaulted`) and, under a default limit that binds, what the fast split
 * would do from the count alone (`fast`: its saving in the same first year and until the smaller's State Pension age, and the
 * age the smaller pot is empty in the count; null when the default is already no limit).
 */
export function householdDrawSplit(a, b, { limit = null, need = null, now = new Date() } = {}) {
  const sA = a.settings || {}, sB = b.settings || {};
  const nameA = a.name || 'You', nameB = b.name || 'Partner';
  const PA = personProfile(sA, { now }), PB = personProfile(sB, { now });
  const years = Math.max(PA.rows.length, PB.rows.length) - 1;
  if (PA.rows.length - 1 < years) PA.rows.push(...personProfile(sA, { now, years }).rows.slice(PA.rows.length));
  if (PB.rows.length - 1 < years) PB.rows.push(...personProfile(sB, { now, years }).rows.slice(PB.rows.length));
  const smaller = (PB.pot + PB.isa) <= (PA.pot + PA.isa) ? 'b' : 'a';
  const typed = Number.isFinite(+need) && +need > 0 ? +need : null;
  const limitDefaulted = limit == null;
  // a chosen limit is the smaller pension's whichever side it names: a limit on the larger pot would leave the smaller one unlimited
  const applied = limitDefaulted ? defaultLimit(smaller, PA, PB) : (limit.kind === 'untilAge' || limit.kind === 'keepAtLeast') ? { ...limit, who: smaller } : limit;
  const c = countSplit(PA, PB, years, { limit: isNone(applied) ? null : applied, need: typed });
  const { rows, schedules, unchanged, first, untilAge, untilC, tax } = c;
  const steps = { a: stepsFromSchedule(schedules.together.a, PA.startAge), b: stepsFromSchedule(schedules.together.b, PB.startAge) };
  // the fast split (§9.2): the same count with no limit, only when a default limit applied — its saving in the paced split's first year
  let fast = null;
  if (limitDefaulted && !isNone(applied)) {
    const f = countSplit(PA, PB, years, { limit: null, need: typed });
    const year = first ? f.rows[first.year].saving : f.saving.year;
    fast = { saving: { year, until: f.saving.until, whole: f.saving.whole }, goneAt: f.goneAt };
  }
  const savingYear = c.saving.year;
  const applies = !unchanged && (savingYear > SPLIT_HEADLINE_MIN || !!(fast && fast.saving.year > SPLIT_HEADLINE_MIN));
  // the baseline (§9.1): the couple's take-home a year, the same both ways unless a need was typed; and what the smaller pension's figure is made of
  const base = first || rows.find((r) => r.activeA || r.activeB) || rows[0];
  const S = smaller.toUpperCase(), L = (smaller === 'b' ? 'a' : 'b').toUpperCase();
  // (7.20.0) "the two plans as written pay": the first year both plans draw (else the first either draws), the same whatever
  // need is typed — until 7.20.0 it was read from the first year the split saved, which moved with the need typed
  const both = rows.find((r) => r.activeA && r.activeB) || rows.find((r) => r.activeA || r.activeB) || rows[0];
  const baseline = both ? { year: both.year, net: both.together.netA + both.together.netB, written: both.written.netA + both.written.netB, typed, bothDraw: !!(both.activeA && both.activeB) } : { year: 0, net: 0, written: 0, typed, bothDraw: false };
  const madeOf = base ? { year: base.year, pays: base.together['draw' + S], own: base.own['draw' + S], moved: base.together['draw' + S] - base.own['draw' + S], stops: base.own['draw' + L] - base.together['draw' + L] } : null;
  return {
    names: { a: nameA, b: nameB }, smaller, larger: smaller === 'b' ? 'a' : 'b', untilAge, untilC,
    rows, steps, schedules, unchanged, limit: applied, limitDefaulted, need: typed, fast, baseline, madeOf, goneAt: c.goneAt,
    applies,
    saving: { year: savingYear, until: c.saving.until, whole: c.saving.whole },
    tax,
    profiles: { a: PA, b: PB },
    pots: { a: PA.pot + PA.isa, b: PB.pot + PB.isa },
    settings: { a: settingsWithSchedule(sA, schedules.together.a, steps.a), b: settingsWithSchedule(sB, schedules.together.b, steps.b) },
    needs: {
      own: { a: needByYear(schedules.own.a, PA), b: needByYear(schedules.own.b, PB) },
      together: { a: needByYear(schedules.together.a, PA), b: needByYear(schedules.together.b, PB) }
    },
    unused: first ? unusedWords(first, PA, PB, smaller) : null,
    // (7.20.0) the tax year the rows count from, every year's figures in a compact form (the table "Who draws what, year by
    // year" shows them), and the figures the sentence explaining a saving is made of — all from the rows, nothing new
    thisTaxYear: taxYearStartOf(now), years: yearRowsOf(rows), why: first ? whyOf(first, PA, PB, smaller) : null,
    note2028: pensionAgeNote(rows, { a: sA, b: sB }, { a: nameA, b: nameB }, now),
    ladderNote: ladderNote({ a: PA, b: PB }, { a: nameA, b: nameB }),
    fingerprint: splitFingerprint(sA, sB)
  };
}

/**
 * Which sentence says "nothing to move" when the comparison does not apply (7.12.0), for both views: an id of the words in
 * src/v7/copy/household.js `split` and its slot. When drawing the smaller pension faster would save enough to show (the
 * default limit binds): the limit's own line ('unchangedKept' or 'noneKept'). Otherwise: 'unchanged' (moving drawing from one
 * pension to the other would not cut the tax at all) or 'none' (it would save too little to show).
 *  noSplitWords(split) → { id, slots: { small }, fast: boolean }
 */
export function noSplitWords(split) {
  const small = split && split.names && split.smaller ? split.names[split.smaller] : '';
  const f = split && split.fast;
  const fast = !!(f && split.limitDefaulted && f.saving.year - split.saving.year >= 1 && f.saving.year > SPLIT_HEADLINE_MIN);
  const base = fast ? (split.unchanged ? 'unchangedKept' : 'noneKept') : split && split.unchanged ? 'unchanged' : 'none';
  // (7.20.0) with a need typed the comparison is at that need, not the plans as written: the sentence says so
  const at = !fast && split && split.need != null && Number.isFinite(+split.need);
  const id = at ? base + 'At' : base;
  return { id, slots: at ? { small, need: '£' + Math.round(+split.need).toLocaleString('en-GB') } : { small }, fast };
}

/** Income steps ("from age X take £Y") from a per-plan-year schedule: a new step wherever the amount changes. */
export function stepsFromSchedule(schedule, startAge) {
  const steps = [];
  (schedule || []).forEach((v, y) => {
    const amount = round(v);
    if (!steps.length || Math.abs(steps[steps.length - 1].amount - amount) >= 1) steps.push({ fromAge: startAge + y, amount });
  });
  return steps;
}

/** The plan's settings with the split's schedule as its income shape (what "Use this split" writes, and what the comparison runs). */
export function settingsWithSchedule(settings, schedule, steps) {
  const sched = (schedule || []).map((v) => round(v));
  // the settings a split would save: never the read's mark for a kept ladder yield (7.15.0, LadderYield.ladderYieldMarkOf)
  const { ladderYieldKeep: _mark, ...rest } = settings || {};
  return { ...rest, incomeShape: 'phases', incomeSteps: steps, targetSchedule: sched, baseSalary: sched[0] || 0, spendingProfile: 'flat' };
}

/** Each plan year's draw need (gross, net of guaranteed income) — what the pooled verdict asks the other pot to cover. */
function needByYear(schedule, P) {
  // a year a started plan has already lived (y + off < 0) is read from its own lived figures
  return schedule.map((v, y) => { const r = (y + P.off < 0 && P.lived ? P.lived[y] : null) || P.rows[y + P.off] || P.rows[P.rows.length - 1]; return Math.max(0, v - (r ? r.fixed : 0)); });
}

/**
 * Every year of the count in a compact form (7.20.0), the years either plan draws: what each draws from the pension and the ISA,
 * the tax each pays and what each has after tax — each drawing for their own plan (`own`: as written, or scaled to the need
 * set) and drawn as a couple, tax first (`together`) — with the tax the household saves. The money that comes anyway is the
 * same both ways (`fixed`). Every figure is the row's own.
 */
function yearRowsOf(rows) {
  const way = (w) => ({ drawA: w.drawA, drawB: w.drawB, isaA: w.isaA, isaB: w.isaB, taxA: w.taxA, taxB: w.taxB, netA: w.netA, netB: w.netB });
  return rows.filter((r) => r.activeA || r.activeB).map((r) => ({ year: r.year, ageA: r.ageA, ageB: r.ageB, activeA: r.activeA, activeB: r.activeB, typed: !!r.typed,
    ...(r.monthsA || r.monthsB ? { monthsA: r.monthsA || null, monthsB: r.monthsB || null } : {}),
    fixed: { a: r.fixed.a, b: r.fixed.b }, own: way(r.own), together: way(r.together), written: { netA: r.written.netA, netB: r.written.netB }, saving: r.saving }));
}

/**
 * What the sentence explaining a saving is made of (7.20.0), from the first year that saves (each drawing for their own plan
 * against drawn together, the same spending both ways): the larger pension's top rate and how much of its draw is taxed at it,
 * what of the smaller one's tax-free allowance and 20% band its own plan leaves unused, how much more the smaller pension pays
 * drawn together, the household's take-home that year and the tax saved. A clause with nothing in it is left out by the words.
 */
function whyOf(first, PA, PB, smaller) {
  const big = smaller === 'b' ? 'a' : 'b', S = smaller.toUpperCase(), B = big.toUpperCase();
  const Pb = big === 'a' ? PA : PB, Ps = smaller === 'a' ? PA : PB;
  const tb = first.own['taxable' + B], ts = first.own['taxable' + S];
  const over = Math.max(0, tb - Pb.bands.brl), basic = Math.max(0, Math.min(tb, Pb.bands.brl) - Pb.bands.pa);
  return {
    year: first.year,
    bigRate: over > 0.5 ? 40 : basic > 0.5 ? 20 : 0, bigOn: over > 0.5 ? over : basic,
    allowance: Math.max(0, Ps.bands.pa - ts), band: Math.max(0, Ps.bands.brl - Math.max(Ps.bands.pa, ts)),
    moved: Math.max(0, first.together['draw' + S] - first.own['draw' + S]),
    net: first.together.netA + first.together.netB, saving: first.saving
  };
}

function unusedWords(first, PA, PB, smaller) {
  const big = smaller === 'b' ? 'a' : 'b';
  const Pb = big === 'a' ? PA : PB, Ps = smaller === 'a' ? PA : PB;
  const over = Math.max(0, first.own['taxable' + big.toUpperCase()] - Pb.bands.brl);
  const used = first.own['taxable' + smaller.toUpperCase()];
  const allowanceUnused = Math.max(0, Ps.bands.pa - used);
  const bandUnused = Math.max(0, Ps.bands.brl - Math.max(Ps.bands.pa, used));
  return { over, allowanceUnused, bandUnused, bandMost: bandUnused > 0.5 * (Ps.bands.brl - Ps.bands.pa) };
}

/**
 * The ladder note (household-draw-split.md §8): the comparison prices a bought income at the lower draw, as if bought
 * that way today. On a gilt ladder the money that frees is the ladder's money left over: kept, holding its value, or in
 * shares when the plan says so (strategyParams.spareGrowth, 6.35.0). One sentence per plan, true for its own strategy.
 */
export function ladderNote(profiles, names) {
  return ['a', 'b'].filter((k) => profiles[k].ladder).map((k) => {
    const P = profiles[k], n = names[k];
    if (P.strategyId === 'floor-the-schedule' || P.strategyId === 'floor-to-age') return n + '’s plan buys its income' + (P.strategyId === 'floor-to-age' ? ' to an age' : '') + ': the comparison prices it at the lower draw, as if it were bought that way today.';
    if (P.strategyId !== 'full-il-gilt' && P.strategyId !== 'gilt-rotation') return n + '’s plan buys part of its income and invests the rest: the comparison runs it at the lower draw, as if it were set up that way today.';
    return n + '’s plan is a gilt ladder: the comparison sizes the ladder to the lower draw, as if the rungs not needed were sold today. '
      + (P.spareGrowth ? 'The money that frees joins the money left over in shares, as the plan is set.' : 'The money that frees stays as cash in the pension, holding its value — Stress tester → Settings → "Money left over" can put it in shares.');
  }).join(' ');
}

/**
 * (the note list, E) When each pension in the household opens, said in the words every other page says it (PensionAge.js
 * pensionOpensPieces): once for each person whose pension is not yet open when their plan first draws (a plan drawing: the tax
 * year we are in; one still saving: the year it stops), read on the clock in months the count reads (PensionLock.pensionLockOf,
 * as personProfile counts it). This
 * plan's holder as "you", the partner's as "your partner"; both: each person's sentence, then once what pays until each opens.
 * '' when both pensions are open.
 *   pensionOpensNote({ a: settings, b: settings }, now) → string
 */
export function pensionOpensNote(settings, now = new Date()) {
  // each from its own plan's first tax year (a plan still saving: the year it stops; a plan drawing: this one), as its own pages
  // say it: a pension that opens before its plan first takes from it is not said (nothing waits on it)
  const lockOf = (s) => { try { const L = s ? pensionLockOf(s, { now }) : null; return L && L.closedMonths > 0 ? L : null; } catch { return null; } };
  const A = lockOf(settings && settings.a), B = lockOf(settings && settings.b);
  if (!A && !B) return '';
  const pr = (L, who) => ({ accessAge: L.accessAge, opensTaxYear: L.opensTaxYear, opensOn: L.opensOn, ...(who ? { who } : {}) });
  if (!B) return pensionOpensSentence(pr(A));
  if (!A) return pensionOpensSentence(pr(B, 'partner'));
  const text = (list) => list.map((x) => (typeof x === 'string' ? x : x.date || String(x.age))).join('');
  const a = pensionOpensPieces(pr(A)), b = pensionOpensPieces(pr(B, 'partner'));
  return text(a.law) + ' ' + text(a.plan) + '. ' + text(b.law) + ' ' + text(b.plan) + '. Until each pension opens, the rest of your money pays.';
}

/**
 * The 2028 words (household-draw-split.md §4): someone 55 or 56 on 6 April 2028 whose pot is drawn before then.
 * @returns {string} '' when it does not apply
 */
export function pensionAgeNote(rows, settings, names, now = new Date()) {
  const change = new Date(PENSION_AGE_CHANGE + 'T00:00:00Z');
  if (now >= change) return '';
  const ty = taxYearStartOf(now);
  const lastC = 2027 - ty;   // calendar years (from this tax year) that begin before 6 April 2028
  const out = [];
  for (const k of ['a', 'b']) {
    const ageNow = currentAgeNow(settings[k] || {}, now);
    if (!(ageNow > 0)) continue;
    const ageThen = Math.floor(ageNow + (change - now) / (365.25 * 24 * 3600 * 1000));
    if (ageThen !== 55 && ageThen !== 56) continue;
    const draws = rows.some((r) => r.year <= lastC && (r.together['draw' + k.toUpperCase()] > 0 || r.own['draw' + k.toUpperCase()] > 0));
    if (!draws) continue;
    out.push(names[k] + ' will be ' + ageThen + ' on 6 April 2028: take the months up to the 57th birthday in one go before then (or check whether the scheme gives a protected pension age).');
  }
  return out.join(' ');
}

/**
 * What "Keep things as they are" is dismissed against: both plans' settings as they stand — as saved, without the position
 * a locked plan's loaded copy carries (PlanFromToday.lockedPotsAsOf), so a choice made before it stays made.
 */
export function splitFingerprint(settingsA, settingsB) {
  return String(simpleHash([withoutPotsAsOf(settingsA || {}), withoutPotsAsOf(settingsB || {})]));
}

/**
 * The limit a person set, read from a form: 'none' is no limit (the fast split, { kind: 'none' }); an absent choice is
 * null, which householdDrawSplit takes as the default limit (section 9.2); else { kind, age | amount }. A limit is always
 * the smaller pension's: householdDrawSplit names it, so no side is guessed here.
 */
export function limitFrom({ kind, age, amount } = {}) {
  if (kind === 'none') return { kind: 'none' };
  if (kind === 'untilAge' && +age > 0) return { kind, age: +age };
  if (kind === 'keepAtLeast' && +amount > 0) return { kind, amount: +amount };
  return null;
}

// ---- The figures of the table: the split's own rows plus the paired strategy runs both ways ---------------------------

const at = (arr, i) => (Array.isArray(arr) && arr.length ? arr[Math.max(0, Math.min(arr.length - 1, i))] : null);
/**
 * A plan's middling wealth at an age: its wealth cone's p50 at that plan year (null before the plan begins). A started
 * plan's test runs from today (a negative offset, 6.50.0): its cone's year 0 is the plan year it has reached, and an age
 * already behind it has no figure.
 */
export function potAtAge(r, P, age) {
  const lived = Math.max(0, +P.runFrom || 0);
  const y = age - P.startAge - lived;
  if (y < 0 || !r || !r.cones || !r.cones.wealth) return null;
  return at(r.cones.wealth.p50, Math.min(y, P.dur - lived));
}

/**
 * Every figure the headline and the table show (household-draw-split.md §4), from the split and the two paired runs.
 * @param {object} split    householdDrawSplit's result
 * @param {{ own: { combined, rA, rB }, together: { combined, rA, rB } }} runs   each way: combineHouseholdStrategies +
 *   each plan's stressTestStrategy result (ruin, cones.wealth.p50, terminal)
 * @param {{ ages?: number[] }} [o]
 */
export function comparisonFigures(split, runs, { ages = [67, 75, 90] } = {}) {
  const PA = split.profiles.a, PB = split.profiles.b;
  const way = (w) => {
    const r = runs[w] || {};
    const cmb = r.combined || {};
    const share = cmb.pooled ? cmb.pooled.success : cmb.jointSuccess;
    const c90 = 90 - PA.startAge + PA.off;
    // the fan's rows are calendar years from today (combineHouseholdStrategies): the row of that year, held at the ends
    const pf = Array.isArray(cmb.potFan) ? cmb.potFan : [];
    const fan = pf.length ? (pf.find((f) => f.year === c90) || (c90 < pf[0].year ? pf[0] : pf[pf.length - 1])) : null;
    return {
      lasts: { household: futuresOutOfTen(share || 0), a: futuresOutOfTen(r.rA ? 1 - (r.rA.ruin?.mc || 0) / 100 : 0), b: futuresOutOfTen(r.rB ? 1 - (r.rB.ruin?.mc || 0) / 100 : 0), pooled: cmb.pooled || null, shareHousehold: share || 0 },
      potA: ages.map((age) => potAtAge(r.rA, PA, age)), potB: ages.map((age) => potAtAge(r.rB, PB, age)),
      left90: fan ? { p50: fan.p50, p10: fan.p10 } : null,
      smallerAtUntil: potAtAge(split.smaller === 'b' ? r.rB : r.rA, split.smaller === 'b' ? PB : PA, split.untilAge)
    };
  };
  const own = way('own'), together = way('together');
  return {
    ages, own, together,
    tax: split.tax,
    betterOff90: own.left90 && together.left90 ? together.left90.p50 - own.left90.p50 : null,
    cost: { own: own.smallerAtUntil, together: together.smallerAtUntil }
  };
}

/** "about £12,800": yearly figures to the nearest £100, pots and totals to the nearest £1,000 (over £100,000: £10,000). */
export function about(v) {
  const n = Math.abs(+v || 0);
  const to = n >= 100000 ? 10000 : n >= 20000 ? 1000 : 100;
  return '£' + round(n, to).toLocaleString('en-GB');
}

/**
 * The words of the headline (household-draw-split.md §4), as plain text parts the view lays out. Every figure is from
 * the split or the runs. `fig` may be null while the runs are still going: the first two lines stand on the split alone.
 */
export function headlineWords(split, fig = null) {
  const nm = split.names, small = split.smaller, big = split.larger;
  const u = split.unused || {};
  const bandWords = u.bandMost ? 'most of ' + nm[small] + '’s 20% band' : '£' + round(u.bandUnused).toLocaleString('en-GB') + ' of ' + nm[small] + '’s 20% band';
  return {
    // no bridge (the smaller's State Pension already in payment when the count begins): the whole plan's figure, not "by the time … is 68"
    headline: 'Drawing together saves about ' + about(split.saving.year) + ' a year in tax — about ' + (split.untilC === 0 ? about(split.saving.whole) + ' over the whole plan.' : about(split.saving.until) + ' by the time ' + nm[small] + ' is ' + split.untilAge + '.'),
    why: 'Your pots are very unequal (' + about(split.pots.a) + ' and ' + about(split.pots.b) + '). When each of you draws for your own plan, ' + nm[big] + ' pays 40% on ' + about(u.over) + ' a year while £' + round(u.allowanceUnused).toLocaleString('en-GB') + ' of ' + nm[small] + '’s tax-free allowance and ' + bandWords + ' go unused.',
    cost: fig && fig.cost.together != null && fig.cost.own != null
      ? 'The cost: ' + nm[small] + '’s pot is spent in the years to the State Pension: about ' + about(fig.cost.together) + ' at ' + split.untilAge + ' in a middling case, instead of about ' + about(fig.cost.own) + ' if each of you draws for your own plan.'
      : 'The cost: ' + nm[small] + '’s pot is spent in the years to the State Pension.',
    closing: fig && fig.betterOff90 != null
      ? 'Paying the tax keeps ' + nm[small] + '’s pot, and your money more separate. Drawing together leaves the household about ' + about(fig.betterOff90) + (fig.betterOff90 >= 0 ? ' better off' : ' worse off') + ' at 90. This is your choice; neither is wrong.'
      : 'Paying the tax keeps ' + nm[small] + '’s pot, and your money more separate. This is your choice; neither is wrong.',
    note2028: split.note2028, ladderNote: split.ladderNote
  };
}
