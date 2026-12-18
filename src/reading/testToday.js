/**
 * The test today (7.29.0): ONE reader of what the one test runs on today for the open plan, and the words for it, so the
 * Review, the Stress tester (every sub-tab), From here, Strategies, the plan document's "Where you are" and Try a strategy
 * give the same answer for the same plan on the same day.
 *
 * A plan in its drawing years (it has started: today is on or after its first day, and it is not saving) is tested from
 * today: the pension as last recorded (or the plan's own when nothing is recorded), the years left from today, the plan's own
 * income for those years. That is the copy the Review has run for "From today's figures" since 7.14.0 (the From here box in
 * "the plan's own steps": services/FromHere.js fromHereStartOf, fromHereSettingsOf) and it is the one answer every page now
 * gives. A plan run from its first day against pots read part-way through its first tax year charged the months already
 * drawn a second time, and could call a plan that lasts unaffordable.
 *
 * A plan not yet drawing (still saving, its first day ahead, closed, or with nothing to run on) is tested as it always was:
 * `settings` is its own reading (gather.js lastsInputOf), unchanged.
 *
 *   testTodayOf(plan, ctx, { planOf, curve })   → { settings, drawing, base, start, tried, box, run, words, held, heldNo }
 *       settings  what the one test runs on today (the copy from today on a plan drawing, else `base`)
 *       drawing   whether the plan is in its drawing years today
 *       base      the plan's own reading (lastsInputOf(plan, ctx).settings)
 *       start     { pot, isa, rec, lived, yearsLeft, startAge, endAge, today, from }: where the test starts (null when it cannot be read)
 *       tried     tryStartOf's own result (the boxes of Try a strategy and From here start from it)
 *       box, run  the From here box and its settings copy, for every plan (the Review runs them for a plan still saving too)
 *       words     one plain sentence saying what is tested (a plan drawing), else null
 *       held      (7.32.0) on a gilt ladder way in its drawing years with a dated reading of the pension by kind: THE test today
 *                 runs on what is held — `held.held` is the engine's `held` input (services/AsHeldInput.js), laid on the run of
 *                 `settings` by every page that runs the one test; with it `said`, `ladderShare`, `cashYears`, `gilts` (the
 *                 gilts held and the plan's ladder they were set against, at the day's prices when the tool can value it there),
 *                 `reading` ({ from, asOf }: where what is held was read), `differs` (7.27.0's block shows) and `V` (that
 *                 reading). Null otherwise: the run is the copy from today's figures, as 7.29.0
 *                 On Pots & Valves and Buckets in order (the pot ways), the same for a plan in its drawing years whose dated reading of
 *                 the pension by kind differs from the pots its own test starts on by more than the margin in any one class
 *                 (services/HeldForTest.js): `held.held` the pension's pots as held, `pots` the two sides by class, `V` them as the
 *                 Review's table reads them (`V.pots` true), `differs` true. Where they do not differ: null, and every figure and
 *                 word is the plan's own, as before
 *       heldNo    why there is no `held` on a gilt ladder plan drawing (HELD_REASONS key, or null; null on every other way)
 *       ended     (with `drawing`) true once the plan has reached the age it runs to: no years left (PlanFromToday.yearsLeftOf),
 *                 `words` is planEndedWords' one sentence, and every page says it in place of a count, with no chart and no run
 *                 shown (the run `settings` holds is one year the plan does not have, kept only so a caller never breaks)
 *   heldInputOf(plan, ctx, { base, run, build, otherAs, curve })  the same `held` for one choice of how other holdings are
 *                                        counted (the Review's try); { no } when it cannot be read
 *   runWithHeld(T)                       the extra the one test's run takes: { held } when the test today is on what is held, else {}
 *   fromTodayRunOf(s, start, planOf)     { box, settings }: the From here box and copy from today's figures (the Review's runs)
 *   lastsFromWords(start, settings)      where today's figures come from, in words
 *   testTodayWords(start)                the sentence above
 *   ladderBuysToday(plan, ctx, T)        for a gilt ladder way (with or without rotation): can the ladder be bought from today's
 *                                        figures — the ladder the one test prices first (buildGiltLadder on the engine's plan),
 *                                        no futures run; true when the test today is on what is held (the ladder is held, never
 *                                        bought again); null for any other way (only the run can say)
 *
 * When a way that buys its income cannot be bought from these figures, every page says so in the one sentence of
 * src/ui/fromHereUi.js fromHereCannotWords, and shows no chance.
 *
 * `planOf(settings)` builds the engine's plan on the day (the page's strategyPlanFor; in Node, gather.js enginePlanOf on
 * ctx.now). Pure: no storage, no clock (ctx carries the day), nothing written.
 */
import { takingNowOf } from '../services/TakingNow.js';
import { takeDrawOf, takeCountWords } from './takeFromPension.js';
import { lastsInputOf, enginePlanOf } from './gather.js';
import { tryStartOf } from './tryStart.js';
import { potsFromWords } from './potsFrom.js';
const potsFromWordsOf = (r) => potsFromWords(r || {}).said;
import { fromHereStartOf, fromHereSettingsOf } from '../services/FromHere.js';
import { drawingToday } from './drawingToday.js';
import { ladderInputsOf } from '../strategies/stressTest.js';
import { buildGiltLadder } from '../strategies/GiltLadderPlan.js';
import { isYield } from '../services/LadderYield.js';
import { heldVsPlanFor } from '../ui/heldVsPlan.js';
import { planAtDayOf, gapOf } from '../services/HeldAgainstPlan.js';
import { heldForTestOf, OTHER_AS_DEFAULT } from '../services/HeldForTest.js';
import { ladderAtDayPricesOf } from '../services/LadderAtDayPrices.js';
import { prescribedHeldOf, AS_HELD_LADDER_WAYS, AS_HELD_POT_WAYS, HELD_REASONS } from '../services/AsHeldInput.js';
import { heldTodayOf } from '../services/HeldToday.js';
import { heldListOf } from './heldGilts.js';
import { taxYearLabel } from '../services/PlanTiming.js';
import { planToAgeOf } from '../services/AgeConvention.js';

/** The ways whose plan document holds a ladder bought by contract (PlanCommit.lockedShortOf reads their documents). */
const LADDER_WAYS = Object.freeze(['full-il-gilt', 'gilt-rotation']);


/** Where today's figures come from, in words: the latest record, what you hold, or the plan's own figures. */
export const lastsFromWords = (start, settings = null) => (start && start.rec ? (start.rec.pension.source === 'hold' ? 'what you hold (' + start.rec.pension.month + ')' : 'your record for ' + start.rec.pension.month)
  // (7.26.0) a plan that has stopped and is not locked, read from what is held (PlanReading.withHeldPots): said where from
  : settings && settings.potsFrom && settings.potsFrom.from ? 'what you hold, ' + potsFromWords(settings.potsFrom).said : 'the plan\'s own figures');

/**
 * The From here box and the copy it runs, from today's figures: the years left, the plan's own steps. `start` is tryStartOf's;
 * `planOf(settings)` builds the engine's plan on the day (FromHere.fromHereStartOf, as the From here tab).
 */
export function fromTodayRunOf(s, start, planOf) {
  const at = fromHereStartOf(s, start, planOf);
  const box = { way: s.strategyId || 'pots-and-valves', pot: start && start.pot != null ? +start.pot : 0, isa: start ? +start.isa || 0 : 0, years: Math.min(45, Number.isFinite(+at.yearsLeft) && at.yearsLeft != null ? Math.max(0, Math.round(+at.yearsLeft)) : 1), lived: at.lived, mode: 'steps', today: at.today, ...(at.potsAt ? { potsAt: at.potsAt } : {}) };
  return { box, settings: fromHereSettingsOf(s, box), at };
}

export { drawingToday };   // src/reading/drawingToday.js: pure, shared with the simple view's plan page

const yearsWords = (n) => (n === 1 ? 'the year left' : 'the ' + n + ' years left');

/**
 * The one sentence a plan drawing says once it has reached the age it runs to (no years left: PlanFromToday.yearsLeftOf):
 * there is nothing left to test, and no count or chart is shown for a year the plan does not have.
 */
export function planEndedWords(start, settings = null) {
  const s = settings || {};
  const D = +s.duration > 0 ? Math.round(+s.duration) : null;
  const last = +s.firstTaxYear > 0 && D ? +s.firstTaxYear + D - 1 : null;
  // the age it runs to: the age in its first year and its length (AgeConvention.planToAgeOf), never the age reached today
  const to = D && Number.isFinite(+start.lived) ? planToAgeOf(+start.startAge - +start.lived, D) : start.startAge;
  return 'Your plan runs to age ' + to + (last ? ', and its last tax year, ' + taxYearLabel(last) + ', is behind you' : ', and its last year is behind you')
    + ': it has no years left, so there is nothing left to test.';
}

/** The one sentence saying what is tested today (a plan drawing). */
export function testTodayWords(start) {
  if (!start) return null;
  return 'Tested from today’s figures: the pension from ' + start.from + ', and the plan’s own income for ' + yearsWords(start.yearsLeft) + ', from age ' + start.startAge + ' to ' + start.endAge + '.';
}

/** The ladder a way's settings would buy (fullGiltTest's plan, priced as the way prices it): no futures are run. */
const ladderPlanOf = (p) => buildGiltLadder({ ...ladderInputsOf(p), ...(isYield(p.ladderYield) ? { realYield: p.ladderYield } : {}) });
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const pad2 = (n) => String(n).padStart(2, '0');
const dayIsoOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());

/**
 * What is held, as the engine's `held` input (7.32.0), for a gilt ladder plan in its drawing years: the one reading of what is
 * held (HeldToday through heldVsPlan.js), the plan's ladder (its document's, else the one its settings would buy), the gilts
 * held set against that ladder at the day's prices (services/LadderAtDayPrices.js; the plan's yield when it cannot be valued
 * there), the ISA as the run spends it (`run`'s engine plan). When what is held is, to the pound, what the run from today's
 * figures holds (its ladder, its cash, its money left over), the input is exactly what the way prescribes (prescribedHeldOf),
 * so the answer is the plan's own result, figure for figure (said 'asPlanHolds').
 */
export function heldInputOf(plan, ctx, { base, run, build, otherAs = OTHER_AS_DEFAULT, curve = null } = {}) {
  const s = base || {};
  if (AS_HELD_POT_WAYS.includes(s.strategyId || 'pots-and-valves')) return potsHeldInputOf(plan, { base: s, run, build, otherAs });
  if (!AS_HELD_LADDER_WAYS.includes(s.strategyId)) return { no: HELD_REASONS.wayNotHeld };
  const V = heldVsPlanFor(plan, { now: ctx.now, settings: s, phase: 'drawing', strategyPlanFor: build, stressTestStrategy: (sid, p) => ({ plan: ladderPlanOf(p) }) });
  if (!V || !V.basis) return { no: HELD_REASONS.noHeld };
  const B = V.basis;
  const p = build(run);
  const isa = p && !p.isaHold ? Math.max(0, num(p.isa)) : 0;
  const atDay = ladderAtDayPricesOf(B.ladder, B.lp, dayIsoOf(ctx.now), curve ? { curve } : {});
  const funded = plan && plan.transition && typeof plan.transition.funded === 'object' && !Array.isArray(plan.transition.funded) ? plan.transition.funded : null;
  // (holdings as held) the person's own list, read against the run's years: each listed gilt pays what it pays, when it pays it
  let rp = null; try { rp = ladderPlanOf(p); } catch { rp = null; }
  const list = heldListFor(plan, ctx.now, rp, B.lp);
  const input = heldForTestOf({ strategyId: s.strategyId, held: B.reading, planHolds: V.plan, ladder: B.ladder, lp: B.lp, funded, otherAs, phase: 'drawing', isa, isaPlan: num(s.isaBalance), atDay, list, lastYear: list ? list.lastYear : null });
  if (!input || !input.held) return input || { no: HELD_REASONS.noHeld };
  const reading = { from: V.held.from, asOf: V.held.asOf };
  // the list is read: what the test starts from is the list's (its gilts year by year), never what the plan holds
  if (input.fromList) return { ...input, V, reading, differs: true, otherAs, planDay: planAtDayOf(V, atDay), list };
  // what is held differs from what the plan holds (7.27.0's rule), with the plan's gilts at the day's prices as they are set
  // against what is held (HeldAgainstPlan.planAtDayOf: the one sum the Review's table shows too)
  let differs = !!V.differs;
  const planDay = planAtDayOf(V, atDay);
  if (planDay && V.beyond) differs = gapOf(V.held, planDay) > num(V.margin);
  const extra = { V, reading, differs, otherAs, planDay };
  // what is held is what the run from today's figures holds, to the pound: the way's own input
  try {
    if (input.groups || input.isaFromList) throw new Error('said line by line');
    const grows = !!(p.params && p.params.spareGrowth);
    if (rp && rp.spare >= 0) {
      const c = B.reading.pension.byClass;
      const isaIn = V.plan.invested ? 'shares' : 'cash';
      const heldK = { shares: num(c.shares) + (isaIn === 'shares' ? isa : 0), bonds: num(c.bonds), cash: num(c.cash) + (isaIn === 'cash' ? isa : 0), other: num(c.other) };
      const runK = { shares: grows ? rp.spare : 0, bonds: rp.giltsCost, cash: rp.cash + (grows ? 0 : rp.spare), other: 0 };
      if (['shares', 'bonds', 'cash', 'other'].every((k) => Math.abs(heldK[k] - runK[k]) <= 1)) {
        return { ...input, ...extra, differs: false, held: prescribedHeldOf(rp, p), said: ['asPlanHolds'], ladderShare: null, cashYears: 0 };
      }
    }
  } catch { /* the plan's run cannot be read: the input as mapped */ }
  return { ...input, ...extra };
}

/**
 * (holdings as held) The person's own list read against the run's years (src/reading/heldGilts.js): `needs` the run's own need
 * by tax year, `firstYear` the tax year the plan is in, `lastYear` its last. Null with no list or no year to read against.
 */
export function heldListFor(plan, now, rp, lp) {
  if (!plan || !plan.holdings || !rp || !Array.isArray(rp.years) || !rp.years.length) return null;
  const needs = {};
  for (const y of rp.years) if (y && Number.isFinite(+y.Y)) needs[+y.Y] = (needs[+y.Y] || 0) + num(y.need);
  const ys = Object.keys(needs).map(Number);
  const lastYear = Math.max(...ys);
  // the plan's first rung year: no gilt's repayment counts for a year the plan pays from its cash years (heldGilts.js)
  const rungs = rp.years.filter((y) => y && y.from !== 'cash' && y.from !== 'none' && Number.isFinite(+y.Y)).map((y) => +y.Y);
  const firstRung = rungs.length ? Math.min(...rungs) : null;
  const L = heldListOf(plan, { today: now, needs, firstYear: lp && Number.isFinite(+lp.taxYear) ? Math.round(+lp.taxYear) : Math.min(...ys), lastYear, firstRung });
  return L ? { ...L, lastYear, needs, firstRung } : null;
}

/**
 * What is held, as the engine's `held` input, on Pots & Valves or Buckets in order in its drawing years: the one reading of what
 * is held (HeldToday.heldTodayOf, with the plan's settings), set against the pots the plan's own test from today starts on (the
 * run's engine config: its shares, bonds, cash and diversifiers pots, today's money). The ISA and the taxable account are the
 * run's own. `differs` says whether any one class is apart by more than the margin (HeldForTest.js); `V` is the two sides as the
 * Review's table reads them.
 */
function potsHeldInputOf(plan, { base, run, build, otherAs = OTHER_AS_DEFAULT }) {
  const s = base || {};
  const way = s.strategyId || 'pots-and-valves';
  const reading = heldTodayOf(plan, { settings: s });
  if (!reading || !reading.dated || !reading.pension || !reading.pension.byClass) return { no: HELD_REASONS.noHeld };
  const p = build(run);
  const c = (p && p.pnvCfg) || {};
  const planHolds = { shares: num(c.equityStart), bonds: num(c.bondStart), cash: num(c.cashStart), other: num(c.diversifierStart) };
  const input = heldForTestOf({ strategyId: way, held: reading, planHolds, otherAs, phase: 'drawing', isa: num(c.isaBalance), taxable: num(c.taxableStart) });
  if (!input || !input.held) return input || { no: HELD_REASONS.noHeld };
  const P = input.pots;
  const from = { from: reading.pension.from, asOf: reading.pension.asOf };
  const V = { plan: { amounts: P.plan, total: P.planTotal, pots: true, way }, held: { amounts: P.held, total: P.total, ...from }, gap: P.gap, margin: P.margin, beyond: true, differs: P.differs, pots: true };
  return { ...input, V, reading: from, differs: P.differs, otherAs, planDay: null };
}

/** The extra the one test's run takes: `held` when the test today is on what is held, else nothing. */
export const runWithHeld = (T) => (T && T.held && T.held.held ? { held: T.held.held } : {});

const GILT_WORDS = {
  asPlanHolds: () => 'what you hold is what your plan holds',
  rungsTyped: () => 'the rungs you typed on Moving pay their years',
  giltsAsPlanLadder: () => 'your gilts pay the years of your plan’s ladder as they were bought to',
  giltsShareOfLadder: (H) => (num(H.ladderShare) > 0 ? 'your gilts pay ' + Math.round(num(H.ladderShare) * 100) + '% of each year of your plan’s ladder' : 'you hold no gilts, so no year is paid by them'),
  giltsOverLadder: () => 'your gilts pay the years of your plan’s ladder as they were bought to (what they are worth above it counts as other bonds)',
  giltsFromList: () => 'your gilts, as your list has them, each pay their interest and what they repay in the years they pay it'
};

/** The money outside the ladder, in words: "your cash and shares" (null with none). */
function outsideWords(o) {
  const x = o || {};
  const kinds = [['cash', 'cash'], ['shares', 'shares'], ['bonds', 'other bonds'], ['own', 'other holdings']].filter(([k]) => (k === 'own' ? Array.isArray(x.own) && x.own.length : num(x[k]) > 0)).map(([, w]) => w);
  if (!kinds.length) return null;
  return 'your ' + (kinds.length === 1 ? kinds[0] : kinds.slice(0, -1).join(', ') + ' and ' + kinds[kinds.length - 1]);
}

/** The pension's kinds held on a pot way, in words: "shares, bonds, cash and other holdings" (null with none). */
function potsKindsWords(o) {
  const x = o || {};
  const kinds = [['shares', 'shares'], ['bonds', 'bonds'], ['cash', 'cash']].filter(([k]) => num(x[k]) > 0).map(([, w]) => w);
  if (num(x.diversifiers) > 0 || (Array.isArray(x.own) && x.own.length)) kinds.push('other holdings');
  if (!kinds.length) return null;
  return kinds.length === 1 ? kinds[0] : kinds.slice(0, -1).join(', ') + ' and ' + kinds[kinds.length - 1];
}

/** The one sentence saying what is tested today, on what is held. */
export function testTodayHeldWords(start, H) {
  if (!start || !H || !H.held) return null;
  const from = potsFromWordsOf(H.reading);
  if (H.pots) {
    const kinds = potsKindsWords(H.held.outside);
    return 'Tested on what you hold, ' + from + ': your pension’s ' + (kinds || 'pots') + ' as you hold them, drawn by your plan’s own rules for the plan’s own income for ' + yearsWords(start.yearsLeft) + ', from age ' + start.startAge + ' to ' + start.endAge + '.';
  }
  const key = (H.said || []).find((k) => GILT_WORDS[k]);
  // (holdings as held) a rung typed for a year says that year alone: the other years are counted as the next key says
  const other = key === 'rungsTyped' ? (H.said || []).find((k) => k !== 'rungsTyped' && GILT_WORDS[k]) : null;
  const gilts = key ? GILT_WORDS[key](H) + (other ? ', and for the other years ' + GILT_WORDS[other](H) : '') : 'your gilts pay the years they were bought for';
  const out = key === 'asPlanHolds' ? null : outsideWords(H.held.outside);
  const rest = 'the plan’s own income for ' + yearsWords(start.yearsLeft) + ', from age ' + start.startAge + ' to ' + start.endAge;
  return 'Tested on what you hold, ' + from + ': ' + gilts + (out ? ', and ' + out + ' pay the rest of ' : (key === 'asPlanHolds' ? ', for ' : ', and nothing else is held to pay the rest of ')) + rest + '.';
}

/**
 * (the one-month round) What the one test runs on today, and nothing more: no futures, no reading of what is held. `settings`
 * is the copy from today on a plan drawing, else the plan's own reading (testTodayOf's `settings`). src/reading/planMonth.js
 * reads the plan's years from it, so the plan's month is known before the test is run. Throws when the start cannot be read.
 */
export function testSettingsOf(plan, ctx, build) {
  const base = lastsInputOf(plan, ctx).settings;
  const tried = tryStartOf(plan, { today: ctx.today });
  const R = fromTodayRunOf(base, tried, build);
  const drawing = drawingToday(plan, ctx, base);
  return { base, tried, R, drawing, settings: drawing ? R.settings : base };
}

export function testTodayOf(plan, ctx, { planOf = null, curve = null } = {}) {
  const base = lastsInputOf(plan, ctx).settings;
  const out = { settings: base, drawing: false, base, start: null, tried: null, box: null, run: null, words: null, held: null, heldNo: null };
  if (!plan) return out;
  const build = typeof planOf === 'function' ? planOf : (x) => enginePlanOf({ settings: x, now: ctx.now.toISOString() });
  let S = null;
  try { S = testSettingsOf(plan, ctx, build); } catch { let tried = null; try { tried = tryStartOf(plan, { today: ctx.today }); } catch { tried = null; } return { ...out, tried }; }
  const { tried, R, drawing } = S;
  const start = {
    pot: R.box.pot, isa: R.box.isa, rec: (tried && tried.rec) || null, lived: R.box.lived, yearsLeft: R.box.years,
    startAge: R.at.startAge, endAge: R.at.startAge + R.box.years, today: !!R.at.today, from: lastsFromWords(tried, base)
  };
  // the plan has reached the age it runs to (no years left): said once, and nothing is run or shown for a year it does not have
  if (drawing && start.yearsLeft === 0) {
    const words = planEndedWords(start, base);
    return { settings: R.settings, drawing, ended: true, base, start, tried, box: R.box, run: R.settings, words, held: null, heldNo: null, take: null };
  }
  // (7.32.0) a gilt ladder way in its drawing years, with a reading of the pension by kind: the test runs on what is held
  let held = null, heldNo = null;
  if (drawing && AS_HELD_LADDER_WAYS.includes(base.strategyId)) {
    try {
      const H = heldInputOf(plan, ctx, { base, run: R.settings, build, curve });
      if (H && H.held) held = H; else heldNo = (H && H.no) || HELD_REASONS.noHeld;
    } catch { held = null; heldNo = HELD_REASONS.noHeld; }
  }
  // Pots & Valves and Buckets in order in their drawing years: on what is held where it differs from the plan's pots by more
  // than the margin; otherwise the plan's own test, every figure and word as it was
  if (drawing && AS_HELD_POT_WAYS.includes(base.strategyId || 'pots-and-valves')) {
    try {
      const H = heldInputOf(plan, ctx, { base, run: R.settings, build });
      if (H && H.held && H.differs) held = H;
    } catch { held = null; }
  }
  // (the one-entry round) what the person said they take and kept is what the test runs on (src/reading/takeFromPension.js):
  // carried with what is held, so every page that runs the test on what is held runs it on what is taken too
  let take = null;
  if (held && held.held && AS_HELD_LADDER_WAYS.includes(base.strategyId)) {
    try {
      // a take said after the day read (an earlier record read as it was) was not yet said then
      const st = takingNowOf(plan, { today: ctx.today });
      const kept = st && !(String(st.saidOn || '') > String(ctx.today || '')) ? st : null;
      const pd = kept ? takeDrawOf(plan, { today: ctx.today, runP: build(R.settings) }) : null;
      if (pd) { take = { kept, pensionDraw: pd, words: takeCountWords(kept) }; held = { ...held, held: { ...held.held, pensionDraw: pd } }; }
    } catch { take = null; }
  }
  const said = drawing ? (held ? testTodayHeldWords(start, held) : testTodayWords(start)) : null;
  // the one sentence of what the count was made on, said wherever these words are (the Stress tester, From here, Moving)
  const words = said && take && take.words ? said + ' ' + take.words : said;
  return { settings: drawing ? R.settings : base, drawing, base, start, tried, box: R.box, run: R.settings, words, held, heldNo, take };
}

export function ladderBuysToday(plan, ctx, T = null) {
  const t = T || testTodayOf(plan, ctx);
  const s = t && t.settings;
  if (!s || !LADDER_WAYS.includes(s.strategyId)) return null;
  if (t.held) return true;   // (7.32.0) the ladder is held: it is never bought again from today's figures
  try {
    const p = enginePlanOf({ settings: s, now: ctx.now.toISOString() });
    return !!buildGiltLadder({ ...ladderInputsOf(p), ...(isYield(p.ladderYield) ? { realYield: p.ladderYield } : {}) }).affordable;
  } catch { return null; }
}
