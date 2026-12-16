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
 *   testTodayOf(plan, ctx, { planOf })   → { settings, drawing, base, start, tried, box, run, words }
 *       settings  what the one test runs on today (the copy from today on a plan drawing, else `base`)
 *       drawing   whether the plan is in its drawing years today
 *       base      the plan's own reading (lastsInputOf(plan, ctx).settings)
 *       start     { pot, isa, rec, lived, yearsLeft, startAge, endAge, today, from }: where the test starts (null when it cannot be read)
 *       tried     tryStartOf's own result (the boxes of Try a strategy and From here start from it)
 *       box, run  the From here box and its settings copy, for every plan (the Review runs them for a plan still saving too)
 *       words     one plain sentence saying what is tested (a plan drawing), else null
 *   fromTodayRunOf(s, start, planOf)     { box, settings }: the From here box and copy from today's figures (the Review's runs)
 *   lastsFromWords(start, settings)      where today's figures come from, in words
 *   testTodayWords(start)                the sentence above
 *   ladderBuysToday(plan, ctx, T)        for a gilt ladder way (with or without rotation): can the ladder be bought from today's
 *                                        figures — the ladder the one test prices first (buildGiltLadder on the engine's plan),
 *                                        no futures run; null for any other way (only the run can say)
 *
 * When a way that buys its income cannot be bought from these figures, every page says so in the one sentence of
 * src/ui/fromHereUi.js fromHereCannotWords, and shows no chance.
 *
 * `planOf(settings)` builds the engine's plan on the day (the page's strategyPlanFor; in Node, gather.js enginePlanOf on
 * ctx.now). Pure: no storage, no clock (ctx carries the day), nothing written.
 */
import { lastsInputOf, enginePlanOf } from './gather.js';
import { tryStartOf } from './tryStart.js';
import { potsFromWords } from './potsFrom.js';
import { fromHereStartOf, fromHereSettingsOf } from '../services/FromHere.js';
import { drawingToday } from './drawingToday.js';
import { ladderInputsOf } from '../strategies/stressTest.js';
import { buildGiltLadder } from '../strategies/GiltLadderPlan.js';
import { isYield } from '../services/LadderYield.js';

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
  const box = { way: s.strategyId || 'pots-and-valves', pot: start && start.pot != null ? +start.pot : 0, isa: start ? +start.isa || 0 : 0, years: Math.max(1, Math.min(45, Math.round(+at.yearsLeft || 1))), lived: at.lived, mode: 'steps', today: at.today };
  return { box, settings: fromHereSettingsOf(s, box), at };
}

export { drawingToday };   // src/reading/drawingToday.js: pure, shared with the simple view's plan page

const yearsWords = (n) => (n === 1 ? 'the year left' : 'the ' + n + ' years left');

/** The one sentence saying what is tested today (a plan drawing). */
export function testTodayWords(start) {
  if (!start) return null;
  return 'Tested from today’s figures: the pension from ' + start.from + ', and the plan’s own income for ' + yearsWords(start.yearsLeft) + ', from age ' + start.startAge + ' to ' + start.endAge + '.';
}

export function testTodayOf(plan, ctx, { planOf = null } = {}) {
  const base = lastsInputOf(plan, ctx).settings;
  const out = { settings: base, drawing: false, base, start: null, tried: null, box: null, run: null, words: null };
  if (!plan) return out;
  const build = typeof planOf === 'function' ? planOf : (x) => enginePlanOf({ settings: x, now: ctx.now.toISOString() });
  let tried = null, R = null;
  try {
    tried = tryStartOf(plan, { today: ctx.today });
    R = fromTodayRunOf(base, tried, build);
  } catch { return { ...out, tried }; }
  const drawing = drawingToday(plan, ctx, base);
  const start = {
    pot: R.box.pot, isa: R.box.isa, rec: (tried && tried.rec) || null, lived: R.box.lived, yearsLeft: R.box.years,
    startAge: R.at.startAge, endAge: R.at.startAge + R.box.years, today: !!R.at.today, from: lastsFromWords(tried, base)
  };
  return { settings: drawing ? R.settings : base, drawing, base, start, tried, box: R.box, run: R.settings, words: drawing ? testTodayWords(start) : null };
}

export function ladderBuysToday(plan, ctx, T = null) {
  const t = T || testTodayOf(plan, ctx);
  const s = t && t.settings;
  if (!s || !LADDER_WAYS.includes(s.strategyId)) return null;
  try {
    const p = enginePlanOf({ settings: s, now: ctx.now.toISOString() });
    return !!buildGiltLadder({ ...ladderInputsOf(p), ...(isYield(p.ladderYield) ? { realYield: p.ladderYield } : {}) }).affordable;
  } catch { return null; }
}
