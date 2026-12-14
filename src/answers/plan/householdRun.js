/**
 * "Your household" runs (research/v7/road-to-7.md step 9; v6-usability-audit.md 2.10): the planner's Household tab, line for
 * line — both plans through the ONE test each way (as they are, and drawing together), paired future for future, pooled
 * by HouseholdService.combineHouseholdStrategies with the split HouseholdDraw.householdDrawSplit sets; the survivor check
 * (runSurvivorCheck) and the care check (runCareCheck), each plan through its own way of drawing. Nothing is
 * reimplemented: the plan is lastsRun.js planFor's (the bundled yield curve), the runs stressTestStrategy's, the pooling
 * and the split the planner's own functions, the figures OneAnswer's.
 *
 * Loaded LAZILY, like lastsRun.js, waysRun.js and mixRun.js (a dynamic import in effects/answerWorker.js, the worker's
 * alone): this file is a door from V7 to the strategies, so the shell and the plan pages' chunk never carry them.
 *
 *   runHousehold(plan, partner, { today, limit, need, onProgress }) → {
 *     ok, reason ('partnerNotSet' | 'unaffordable'), which, why,
 *     names, offsets: { a, b }, split (householdDrawSplit's, less its settings and profiles), own: { combined, rA, rB },
 *     together: the same drawing together (when the split applies) or null, fig: comparisonFigures's or null,
 *     timeline: householdIncomeTimeline's rows, basis: { today, engine: 'one-test', runs }
 *   }
 *   householdLastsOf(plan, partner, { today, futures }) → the two plans' household figure (7.12.0, the lead's ruling 9): the
 *     one adapter's household run (keep/planPath.js householdReadingOf, the run a couple's answer makes on the two plans
 *     keeping it writes) — the count that lasts to the plan-to age, the weighted chance (either of the two alive), the
 *     verdict at the more careful of the two plans' levels, the middle and bad-case run-out ages and what is left; { reason } when it cannot run
 *     (a way of drawing other than Pots & Valves). A linked couple's plan says its weighted figure from this; runHousehold
 *     carries it as `lasts`.
 *   runSurvivor(plan, partner, { today, who, atAge | years, spendPct, dbPct, spPassed, onProgress }) → runSurvivorCheck's result
 *     (7.21.0: future by future, with the deaths table) less the what-if settings, with who, atAge, deathYear (the planner's years
 *     from now), spendPct, dbPct, spPassed, the need kept (or null) and the basis
 *   runCare(plan, partner, { today, who, fromAge | startIn, years, cost, onProgress }) → runCareCheck's result less the what-if
 *     settings, with who ('A' | 'B'), fromAge, startYear, years, annualCost and the basis
 * Both views run these (the full view's Household tab in its engine worker, the simple view's in its own): the simple view
 * asks an age, the full view "years from now" (`years`, `startIn`) — the same question, the age worked out here.
 *
 * Plain data in, plain data out; no live gilt or share prices; the date arrives as `today`. The "years from now" the
 * planner's boxes take are made here from the ages V7 asks: the age at death less the person's age today, whole years.
 */
import { effectiveStressSettings } from '../../services/PlanReading.js';
import { stressTestStrategy } from '../../strategies/stressTest.js';
import { simulationConfigFromSettings } from '../../services/SimulationConfig.js';
import { runHouseholdWays, runSurvivorCheck, runCareCheck, householdIncomeTimeline, startOffset } from '../../services/HouseholdService.js';
import { householdDrawSplit, comparisonFigures, settingsWithSchedule, stepsFromSchedule } from '../../services/HouseholdDraw.js';
import { planFor } from './lastsRun.js';
import { ageNowOf, storedNeedOf } from './household.js';
import { contextFor } from '../../reading/context.js';
import { taxYearStartOf } from '../../services/PlanTiming.js';
import { shownPlanNameOn } from '../../services/PlanName.js';
import { testReadyOf } from '../../services/PlanFigures.js';
import { householdReadingOf } from '../keep/planPath.js';

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));
/** The name a plan is shown by (services/PlanName.js, 7.12.0). */
const nameOf = (plan, when) => shownPlanNameOn(plan, when);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** One plan through its own way's one test (what the planner's engine worker hands HouseholdService): { r, p }. */
const testOf = (now) => (settings, cfg, strategyId) => { void cfg; const p = planFor(settings, now); return { r: stressTestStrategy(strategyId, p), p }; };
const idOf = (s) => (s && s.strategyId) || 'pots-and-valves';
const settingsOf = (plan, partner, now) => ({ a: effectiveStressSettings(plan, { now }), b: effectiveStressSettings(partner, { now }) });
const namesOf = (plan, partner, now) => ({ a: nameOf(plan, now) || 'You', b: nameOf(partner, now) || 'Partner' });
/** The names the household's words use, both views (the full view's Household tab says them beside this run's figures). */
export const householdNamesOf = namesOf;
/** The planner's "years from now" from an age V7 asks: never before this year. */
export const yearsFromAge = (age, ageNow) => Math.max(0, Math.round((+age || 0) - (ageNow == null ? +age || 0 : ageNow)));

/** The split without what the page rebuilds itself (its settings) or does not read (the profiles' rows, the year rows). */
function compactSplit(split) {
  const { settings, profiles, rows, ...rest } = split;
  void settings; void profiles; void rows;
  return rest;
}

/**
 * @param {object} plan      this plan, brought up to date in memory
 * @param {object} partner   the partner's plan
 * @param {{ today: string, limit?: object|null, need?: number|null, onProgress?: Function }} o   `limit`: HouseholdDraw.limitFrom's
 *   object, or null for the default limit (household-draw-split.md 9.2); `need`: what the couple needs after tax a year (9.3), or null
 */
export function runHousehold(plan, partner, { today, limit = null, need = null, onProgress = null } = {}) {
  const now = contextFor(plan, { today }).now;
  const tell = (done, total) => { if (typeof onProgress === 'function') onProgress(done, total); };
  const names = namesOf(plan, partner, now);
  // a household answer is never run on a plan's starting defaults: a plan with no figures (Settings or the Saving tab), or
  // with no pot or no income as read, is refused by name, saying which is missing (7.12.0)
  const s = settingsOf(plan, partner, now);
  const ready = { a: testReadyOf(plan, s.a), b: testReadyOf(partner, s.b) };
  const unset = !ready.a.ready ? 'a' : !ready.b.ready ? 'b' : null;
  if (unset) return plain({ ok: false, reason: 'partnerNotSet', which: unset, missing: ready[unset].missing, names, basis: { today, engine: 'one-test', runs: 0 } });
  const offsets = { a: startOffset(s.a, now), b: startOffset(s.b, now) };
  const split = householdDrawSplit({ settings: s.a, name: names.a }, { settings: s.b, name: names.b }, { limit: limit || null, need: need == null ? null : need, now });
  const cfgOf = (st) => simulationConfigFromSettings({}, st, now);
  // (7.20.0) with a need set, "each draws for their own plan" is each plan scaled to it (HouseholdDraw: the same spending both
  // ways), never the plans as written beside a different spending; with none, the plans as written
  const typed = split.need != null;
  const ownOf = (k) => (typed ? settingsWithSchedule(s[k], split.schedules.own[k], stepsFromSchedule(split.schedules.own[k], split.profiles[k].startAge)) : s[k]);
  const own = { a: ownOf('a'), b: ownOf('b') };
  const ways = { own: { settingsA: own.a, cfgA: cfgOf(own.a), settingsB: own.b, cfgB: cfgOf(own.b) } };
  if (split.applies) ways.together = { settingsA: split.settings.a, cfgA: cfgOf(split.settings.a), settingsB: split.settings.b, cfgB: cfgOf(split.settings.b) };
  const total = split.applies ? 4 : 2;
  let runs = 0;
  tell(0, total);
  const test = testOf(now);
  const counted = (settings, cfg, id) => { const out = test(settings, cfg, id); runs += 1; tell(runs, total); return out; };
  const res = runHouseholdWays(ways, split.needs, idOf(s.a), idOf(s.b), counted, offsets);
  const bad = [['a', res.own.rA], ['b', res.own.rB]].find(([, x]) => x && !x.affordable);
  if (bad) return plain({ ok: false, reason: 'unaffordable', which: bad[0], why: bad[1].reason || '', names, basis: { today, engine: 'one-test', runs } });
  const fig = split.applies && res.together && res.together.combined ? comparisonFigures(split, res) : null;
  const timeline = householdIncomeTimeline(s.a, s.b, null, now);
  // the two plans' own household reading is for the plans as written: with a need set, the figure is the pooled run's at it
  const lasts = typed ? null : householdLastsOf(plan, partner, { today });
  return plain({ ok: true, names, offsets, need: typed ? split.need : null, split: compactSplit(split), own: res.own, together: res.together || null, fig, timeline, lasts, basis: { today, engine: 'one-test', runs } });
}

/** The two plans' household figure (see the header): the one adapter's run, at the plan's own count of futures unless given. */
export function householdLastsOf(plan, partner, { today, futures = 1000 } = {}) {
  return plain(householdReadingOf(plan, partner, { today, futures }));
}

/**
 * (7.21.0) A person's age in this tax year as the household page's year tables count it (HouseholdDraw: the plan's start age
 * plus the plan year, the plan year this tax year's row less the plan's first tax year), so that a death "at 72" falls in the
 * tax year the tables show them at 72. Falls back to the age today when the plan gives no start age.
 */
export function pageAgeOf(st, now) {
  const a = +st.shapeAgeNow;
  if (a > 0) return a - startOffset(st, now);
  return ageNowOf(st, now);
}
/**
 * (7.21.0) The years from now of the deaths the table shows: every five years from now to the earlier of the two last ages
 * (each plan's start age and its length), in whole years from this tax year.
 */
export function deathYearsOf(s, now) {
  const left = ['a', 'b'].map((k) => { const st = s[k]; const age0 = pageAgeOf(st, now); const last = (+st.shapeAgeNow || 0) + (+st.duration || 0); return age0 == null || !(last > 0) ? 0 : last - age0; });
  const until = Math.min(...left);
  const out = [];
  for (let y = 5; y <= until; y += 5) out.push(y);
  return out;
}

/**
 * @param {{ today: string, who: 'a'|'b', atAge: number, spendPct: number, dbPct: number, spPassed?: number|null, need?: number|null, onProgress?: Function }} o
 *   `who` dies; `spPassed`: a State Pension passed on to the one who is left, a year (none unless typed); `need`: what the two of
 *   you need after tax a year, as the household check runs at it (absent: the one kept, household.need)
 */
export function runSurvivor(plan, partner, { today, who = 'a', atAge = null, years = null, spendPct = 70, dbPct = 50, spPassed = null, need: needIn = undefined, onProgress = null } = {}) {
  const now = contextFor(plan, { today }).now;
  const tell = (done, total) => { if (typeof onProgress === 'function') onProgress(done, total); };
  const s = settingsOf(plan, partner, now);
  const names = namesOf(plan, partner, now);
  const deceased = who === 'b' ? s.b : s.a;
  // the age typed is read as the page's year tables count ages (pageAgeOf): the death falls in the tax year they show that age
  const ageNow = pageAgeOf(deceased, now);
  if (Number.isFinite(+years) && years != null && (atAge == null)) atAge = (ageNow == null ? 0 : ageNow) + Math.round(+years);
  const deathYear = Math.max(1, yearsFromAge(atAge, ageNow));
  // (7.21.0) the household's spending is the need the household check runs at (the page hands it in: typed, kept, the shared
  // budget's, or none), else the one the two of you keep (household.need); the two plans as that check runs them: scaled to it,
  // else as written
  const kept = needIn === undefined ? storedNeedOf(plan, partner) : null;
  const need = needIn !== undefined ? (+needIn > 0 ? Math.round(+needIn) : null) : kept ? kept.amount : null;
  const split = householdDrawSplit({ settings: s.a, name: names.a }, { settings: s.b, name: names.b }, { need, now });
  const ownOf = (k) => (need != null ? settingsWithSchedule(s[k], split.schedules.own[k], stepsFromSchedule(split.schedules.own[k], split.profiles[k].startAge)) : s[k]);
  const table = deathYearsOf(s, now);
  const total = 3 + table.length * 2 - (table.includes(deathYear) ? 1 : 0);
  let runs = 0;
  tell(0, total);
  const test = testOf(now);
  const r = runSurvivorCheck({ setA: ownOf('a'), setB: ownOf('b'), who, deathYear, spendFraction: spendPct / 100, dbSurvivorPct: dbPct / 100, spPassed: +spPassed > 0 ? +spPassed : 0,
    need, needs: split.needs.own, table, now, onRun: () => { runs += 1; tell(Math.min(runs, total), total); } }, test);
  const { settings, ...rest } = r;
  void settings;
  return plain({ ...rest, who, atAge, deathYear, spendPct, dbPct, spPassed: +spPassed > 0 ? Math.round(+spPassed) : null, need, names,
    ages: { a: pageAgeOf(s.a, now), b: pageAgeOf(s.b, now) }, taxYear0: taxYearStartOf(now), basis: { today, engine: 'one-test', runs } });
}

/**
 * @param {{ today: string, who: 'a'|'b', fromAge: number, years: number, cost: number, onProgress?: Function }} o   `who` needs care
 */
export function runCare(plan, partner, { today, who = 'a', fromAge = null, startIn = null, years = 3, cost = 90000, onProgress = null } = {}) {
  const now = contextFor(plan, { today }).now;
  const tell = (done, total) => { if (typeof onProgress === 'function') onProgress(done, total); };
  const s = settingsOf(plan, partner, now);
  const names = namesOf(plan, partner, now);
  const cared = who === 'b' ? s.b : s.a;
  const ageNow = ageNowOf(cared, now);
  if (Number.isFinite(+startIn) && startIn != null && fromAge == null) fromAge = (ageNow == null ? 0 : ageNow) + Math.round(+startIn);
  const startYear = yearsFromAge(fromAge, ageNow);
  // each plan's draw need by plan year (the planner hands in its split's needs.own): the pooled verdict asks the other pot to cover it
  const needs = householdDrawSplit({ settings: s.a, name: names.a }, { settings: s.b, name: names.b }, { now }).needs.own;
  let runs = 0;
  tell(0, 3);
  const test = testOf(now);
  const counted = (settings, cfg, id) => { const out = test(settings, cfg, id); runs += 1; tell(Math.min(runs, 3), 3); return out; };
  const r = runCareCheck({ setA: s.a, setB: s.b, who: who === 'b' ? 'B' : 'A', startYear, years, annualCost: cost, needs, now }, counted);
  const { settings, ...rest } = r;
  void settings;
  return plain({ ...rest, fromAge, startYear, years, annualCost: cost, names, basis: { today, engine: 'one-test', runs } });
}
