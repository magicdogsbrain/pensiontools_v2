/**
 * The plan as seen from today (research/plan-start.md §3, "The default for every existing plan"): for a plan in its year 0
 * or before — every plan saved until now, every corpus fixture, every pinned state — the engines are handed exactly what
 * they were handed before, and every figure is the same.
 *
 * Every saved plan in the corpus (tests/fixtures/plans, read as the app reads it: upgradeScenario, then the effective Stress
 * settings) is run, at three clocks, through each place the change reaches:
 *   simulationConfigFromSettings, planFromSettings, deriveCompareConfigs (its per-year draws sampled), the full gilt ladder
 *   (stressTestStrategy 'full-il-gilt', fullGiltTest), the plan's own strategy and buildPlanDocument on it, planOfRecordFor
 *   (the Decision settings as the lock seeds them) and householdDrawSplit (each plan with the couple fixture's partner).
 * The pins in planFromToday.identity.pins.node<major>.json were written by the code BEFORE the change (on today's corpus:
 * a checkout of it with this file copied in, run with PIN_IDENTITY=1 under each Node major we run — 24, on our machines
 * and in CI since 7.15.0 — and only ever on the code before a change, or the pin proves nothing). Without the variable the pins are
 * only read: a missing pins file for the Node running fails, it is never written over.
 * Two digests of each output, both compared against the pins of the same Node major:
 *   - `exact`: every number as the engine left it — byte for byte (compared on the pins' own Node major and architecture).
 *   - `sf6`: every number to 6 significant figures (a readable second check).
 * Why one file per Node: Node 20 differs from 24 in the last bit of some Math.pow (tests/fixtures/plans/checks.mjs sig12),
 * and a digest has no tolerance, so a figure that sits on a rounding edge can hash differently even at 6 significant
 * figures (it did: a household split, 4 Nov 2026). Each Node is therefore held to its own figures from before the change.
 * The clocks are the corpus's (30 September 2026), the last day before 6 April 2027, when fixture 04 (year 0 = 2026/27)
 * still has no year behind it, and 1 May 2027 (6.51.0): the first month of 2027/28, when the plans whose year 0 is 2027/28
 * — the gilt ladder still waiting for its start among them — are in year 0 with a month gone, which is where a rule keyed
 * on "year 0 has begun" rather than on a year lived would move a figure (a review of 6.51.0 found one: the ladder's cash
 * set aside to its first April). A plan is pinned at each clock at which it has no year behind it (fixture 04 is not, at
 * the third). Each clock is an instant in UTC by the middle of the UK day, so the dates stamped into the outputs (the
 * document's createdAt, the plan of record's savedAt) and every local date read from them are the same in any time zone
 * the suite runs in. The futures are cut to 60 (stride 12) to keep the file quick: the identity is the same at any count.
 *
 * Fields the change ADDS (not figures: where the plan stands) are taken out before the digest, by name: the timing's
 * planYearNow / elapsedYears / monthsIntoYear (deriveTiming; the document spreads its timing whole), and `potsAsOf`, the
 * position a locked plan's effective settings carry (PlanFromToday.lockedPotsAsOf), wherever a copy of the settings is
 * echoed in an output (the household split's settings). Likewise `potsNotSet` (7.12.0, PlanReading.withPensionToday): the
 * in-memory note that a plan with no figures has no pension known anywhere, stripped before every save like `potsAsOf`; the
 * fresh default plan's split echoes it, and not one figure moves with it.
 */
import * as F1B from './helpers/oneFigureMoves.js';
import { describe, it, expect, afterAll, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { deriveCompareConfigs } from '../src/strategies/compareRunner.js';
import { buildPlanDocument } from '../src/services/PlanDocument.js';
import { planOfRecordFor, seedDecisionFromStress } from '../src/services/PlanCommit.js';
import { householdDrawSplit } from '../src/services/HouseholdDraw.js';
import { deriveTiming, monthsUntilStart } from '../src/services/PlanTiming.js';
import { cleanParams } from '../src/services/StrategyState.js';
import { setEquityOverride } from '../src/services/EquityIndex.js';
import { withLadderYield } from '../src/reading/ladderYield.js';

const PLANS = join(process.cwd(), 'tests', 'fixtures', 'plans');

const EQUITY = JSON.parse(readFileSync(join(PLANS, 'market', 'equity.json'), 'utf8'));
const CLOCKS = { corpus: new Date('2026-09-30T11:00:00.000Z'), lastBeforeApril: new Date('2027-04-05T11:00:00.000Z'), afterApril: new Date('2027-05-01T11:00:00.000Z') };
const ADDED_TIMING = ['planYearNow', 'elapsedYears', 'monthsIntoYear'];
/**
 * Fixtures that joined the corpus after these pins were taken and have no year behind them at these clocks, each with why it
 * is not pinned here. The identity is the rule of the change that made the plan as seen from today (6.49.0): its pins are
 * the code before THAT change, on the corpus as it was. A plan added later has no "before" of that change to be pinned
 * against, and the pins of both Node majors (24 here, 20 in CI) would have to be written for it at once; its figures are held
 * by the corpus snapshot instead (tests/fixtures/plans/snapshot.json, planCorpus.test.js), which every rebuild re-answers.
 * Only these names are let through: any other plan in year 0 or before that is not pinned still fails below.
 */
const ADDED_AFTER_THE_PINS = Object.freeze({
  '03-gilt-ladder-locked': 'rebuilt in 7.4.2 as a locked ladder whose year 0 is the tax year work stopped (2026/27), locked in it; the plan this fixture was is kept, frozen, as 20 with its pins',
  '19-back-to-work-saving': 'the saving plan made on going back to work (research/plan-start.md §2 J): its year 0 is the tax year it stops in again, ahead at every clock'
});
/**
 * (F1c) Fixtures whose State Pension the change moves on purpose, each with why: every output of theirs that reads the State
 * Pension moves with it, so their pins are not compared; what moved is held below instead (the engine config counts the State
 * Pension from its day, its first tax year that day's share). Every other fixture is held to its pins byte for byte.
 */
const SP_DAY_MOVED = Object.freeze({
  '11-guest-demo': 'an age the plan was given (67) and no date saved: its State Pension is counted from the day the plan\'s count of the person\'s age reaches 67, not from 6 April'
});
/**
 * (F1d, item 5) Fixtures whose plan document's floor of income that comes anyway now holds their State Pension: no date saved
 * and no age (or no first tax year) to count a day from, so the document left it out; it is now there from the plan year the
 * runs count it from, whole (PlanDocument.shapeLayersFromSettings). Only the document's State Pension layer moves: with it
 * taken back out, the document is its pin, and every other output is its pin byte for byte.
 */
const SP_FLOOR_MOVED = Object.freeze({
  '01-fresh-default': 'the assumed £12,000 from plan year 12 now in the document\'s floor',
  '06-pre-6.4-no-timing': 'its £11,973 from plan year 9 now in the document\'s floor',
  '08-dotted-keys': 'the assumed £12,000 from plan year 12 now in the document\'s floor'
});
/**
 * (7.36.0, one clock) A plan of record with no State Pension date saved counts it from the day the plan's test counts it from
 * (StatePensionStart.spPlanYearsOf: the law's day for the person's age, or the age typed), where the Decision tool's year
 * table counted the planner's stored plan year; held to tests/oneClock.identity.test.js (spNoDate).
 */
const ONE_CLOCK_RECORD = Object.freeze({
  '08-dotted-keys': 'the plan of record counts its State Pension (no date saved) from the day the plan\'s test counts it from'
});
/** The document with its State Pension layer taken back out (SP_FLOOR_MOVED): the floor as it was before F1d. */
function withoutSpLayer(doc) {
  const L = doc && doc.layers;
  if (!L || !L.sp) return doc;
  const sp = L.sp;
  const floorVals = L.floorVals.map((v, y) => { const age = L.ageNow + y; return age >= sp.fromAge ? Math.round(v - sp.annual * (age === sp.fromAge ? sp.firstYearRatio : 1)) : v; });
  return { ...doc, layers: { ...L, sp: null, floorVals } };
}

/**
 * Fixtures whose figures 7.4.0 moved on purpose, their pins retaken then on both Nodes (24 here, 20 in CI): a retiree's plan
 * starts in the tax year work stopped or this one, never next April. 02, 09 and 12 were saved with next April and were
 * rebuilt with year 0 the tax year work stopped; 01, 08 and 11 save no year (or no age) and now derive this tax year; 07, a
 * draft saved with next April, is read from this tax year (PlanMove.laterDraftOf); 10 is split with 09. 06, locked with no
 * year saved, keeps the year it was locked with (PlanMove.withLockedStart), so its pins are the ones taken before 7.4.0.
 * Every other fixture is held to its old pins byte for byte.
 * 7.4.2 (engine 6.39.0) retook two on both Nodes, their full gilt ladder and document only: 03 and 07 each carry an older
 * ladder's extra cash beside the cash years, unspent on their run's pots, which the ladder no longer adds (a ladder's cash
 * years are its only cash). Every other output of theirs, and every output of every other fixture, kept its pin (the
 * fields 7.4.2 removed are put back by asPinned below, never a figure).
 * Engine 6.40.0 (strategies/incomeAnyway.js) retook eight on Node 24, their document only: 01 (three clocks), 05 (three)
 * and 09 (two), whose Pots & Valves futures include some that run out. After the money runs out the income that comes
 * anyway is still paid, so their worst 12 months went from £0 to the State Pension (01: £12,000 assumed; 05: £11,973) and
 * the income cone's late years from £0 to it. Node 20 (CI) retook the same eight, with the same figures (09: £10,317).
 * Every other output of theirs, and every output of every other fixture, kept its pin (the guaranteed line's new words are
 * put back by guaranteedAsPinned below, never a figure).
 * Year 0 for the months it has (7.12.0) retook six on Node 24, their full gilt ladder only: 05 (three clocks) and 10 (three),
 * savers whose first tax year starts in the month they stop. The ladder buys that year for its months: 05's first year
 * £36,000 → £6,000 (2 months), its cash £72,360 → £42,360; 10's £18,000 → £4,500 (3 months), cash £36,271 → £22,771.
 * The plan's new `year0Months` is read as the pins had it (asPinned). Node 20 retook the same six, the same figures.
 * The household's years (7.12.0) retook six on Node 24, the household split only: 02 and 09 at the corpus clock, 10 at it
 * (with 09 as partner) and 20 at all three: a retired person's years start this year (HouseholdService.startOffset), so a
 * retiree whose plan counts from a birthday above today's age is no longer placed a year late. `paidNow` (spFor: a State
 * Pension already being paid) is a field the split echoes, left out of the digest like potsAsOf. The retired person's first
 * State Pension row, before → after: 02 row 6 → 5, 09 (and 10's partner) row 3 → 2, 20 row 3 → 1 at the corpus clock and
 * row 2 → 1 at the other two; the pots' draw that year falls by the State Pension (02 £38,000 → £26,498, 09 £24,000 →
 * £13,683, 20 £34,000 → £22,027). Node 20 retook the same six. On Node 20 every other entry was written again and matched
 * its old pin byte for byte.
 * Year 0 for its months on every way (7.12.0, check round 2) retook 05 and 10 at all three clocks, on both Nodes, three
 * outputs each: deriveCompareConfigs (the bought ways buy year 0's months), buildPlanDocument (their Pots & Valves run draws
 * nothing before the stop month) and fullGiltTest (only the compare configs it carries; its own figures did not move). The
 * Pots & Valves headline at the corpus clock, before → after: 05 ruin (histories / futures) 0.99% / 5.1% → 0% / 4.1%,
 * worst 12 months £11,973 → £25,082, left at the end (middle) £751,621 → £876,308, year 0's income £36,000 → £6,000 (two
 * months); 10 left at the end £416,180 → £457,085, year 0's income £18,000 → £4,500 (three months). The pots' engine
 * config's `year0Months` is read as the pins had it (asPinned).
 * A retired plan's year 0 for the months it has (7.12.0, step P pass 4: PlanTiming.year0MonthsOf mode 'retired', a State
 * Pension already paid pays every one of those months, one begun before year 0 a whole year 0 of it) retook 15 fixture ×
 * clock pairs on both Nodes, the same 45 outputs on each (deriveCompareConfigs, fullGiltTest, buildPlanDocument): 02, 04,
 * 07, 09, 11, 12 at corpus and lastBeforeApril, 07 and 11 at afterApril, 20 at afterApril. Every other entry came out
 * byte-identical. The figures at the corpus clock are in tests/fixtures/plans/snapshot.json's retake (e.g. 02 ruin 2.4% →
 * 2.1%, left at the end (middle) £623,839 → £668,385; 09 ruin 6.8% → 5.9%).
 * Ladders from one yield (7.15.0): no gilt list and no prices are read any more (services/LadderYield.js), so the test no
 * longer sets a gilt market, and a ladder plan is read with the one yield that keeps its cost (reading/ladderYield.js), as
 * the app's engine plan is. The keys that adds (`ladderYield`, `ladderYieldFrom`, `ladderRealYield`) are taken out before
 * the digest, by name, and the household split is handed the settings as read (its cache key hashes them). The pins were
 * retaken on the new code, for every fixture at every clock, three outputs moving: deriveCompareConfigs (the bought ways'
 * costs from one yield, not the curve), fullGiltTest (the full ladder of a plan that is not a ladder, at the assumption;
 * rungs by year, not gilts) and, for 07 (gilt rotation) and 20 (full ladder), buildPlanDocument (rungs by year in the
 * document; the full ladder's cost and headline held). Every other output came out byte-identical before the retake.
 * Each person's own years (7.20.0) retook 32 fixture × clock entries on Node 24, the household split only (no other output
 * moved, byte for byte): a plan is placed in the household at its own first tax year (HouseholdService.startOffset is that
 * year less this one, the year its own pages count from), never at an offset rounded from two ages or at 0 for anyone
 * retired; nothing is drawn before a plan's year 0; and with a need set, each plan drawing for itself is scaled to it, so
 * both columns pay the same spending (HouseholdDraw countSplit). The split's rows also carry what each plan as written pays.
 * Retaken again in 7.20.0, the household split only once more: a State Pension's first tax year counts the share of that
 * year it is paid, in whole months, as each plan's own pages count it (HouseholdService.spInYear), not the whole year.
 */
const NODE = String(process.versions.node).split('.')[0];
// One pins file per Node major, each taken on the code before the change with that Node: simulated money can differ in
// its last bits between Node majors, and a hash has no tolerance, so each Node is held to its own exact figures. The file
// also records the machine's architecture (`arch`): the same Node on another processor (GitHub's x64 runners against our
// arm64 machines) can round a last bit differently in Math.exp and friends, so `exact` is compared only where the Node
// major and the architecture are the pins' own; `sf6` (every number to 6 significant figures) is compared everywhere.
const PINS = join(process.cwd(), 'tests', `planFromToday.identity.pins.node${NODE}.json`);

const raws = Object.fromEntries(readdirSync(PLANS).filter((f) => /^\d\d-.*\.json$/.test(f)).sort().map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(PLANS, f), 'utf8'))]));
// Write the pins (on the code before a change only): PIN_IDENTITY=1. Otherwise they are read, and must be there.
const WRITE = process.env.PIN_IDENTITY === '1';
const pinned = !WRITE && existsSync(PINS) ? JSON.parse(readFileSync(PINS, 'utf8')) : null;
const names = pinned ? Object.keys(pinned.fixtures) : Object.keys(raws);
// byte for byte only on the platform the pins were taken on (Node major and architecture); 6 significant figures everywhere
const SAME_PLATFORM = !!pinned && String(pinned.node) === NODE && pinned.arch === process.arch;

/** JSON of a value with functions left out and numbers as given (`exact`) or to 6 significant figures (`sf6`). */
const digest = (v) => {
  const json = (round) => JSON.stringify(v, (k, x) => (typeof x === 'function' || k === 'potsAsOf' || k === 'potsNotSet' || k === 'paidNow' || k === 'ladderYield' || k === 'ladderYieldFrom' || k === 'ladderRealYield' ? undefined
    : typeof x === 'number' ? (Number.isFinite(x) ? (round ? Number(x.toPrecision(6)) : x) : String(x)) : x));
  const sha = (s) => createHash('sha1').update(s == null ? 'undefined' : s).digest('hex').slice(0, 16);
  return { sf6: sha(json(true)), exact: sha(json(false)) };
};
/** deriveCompareConfigs holds functions of the plan year: each sampled over the run (k = 0 … N + 1) so the identity covers them. */
const sampledConfigs = (c, N) => {
  const out = {};
  for (const [key, cfg] of Object.entries(c)) {
    if (!cfg || typeof cfg !== 'object') { out[key] = cfg; continue; }
    const o = {};
    for (const [k, v] of Object.entries(cfg)) {
      if (typeof v !== 'function') { o[k] = v; continue; }
      if (['drawNetOfSp', 'floorDraw', 'amountAt'].includes(k)) o[k] = Array.from({ length: N + 2 }, (_, i) => v(i));
    }
    out[key] = o;
  }
  return out;
};
// The document stamps the app's version (a release number, not a figure): left out, or every release would move the pins.
const withoutAdded = (doc) => {
  if (!doc || !doc.timing) return doc;
  const timing = { ...doc.timing };
  for (const k of ADDED_TIMING) delete timing[k];
  // 7.4.0: the start years offered end at this tax year; before, the range reached next April, one year more. That is a
  // choice offered, never a figure: the pins, taken before it, are read with that one year put back, so every plan whose
  // figures did not move is held to its pins byte for byte
  if (Array.isArray(timing.startOptions) && timing.startOptions.length) timing.startOptions = [...timing.startOptions, timing.startOptions[timing.startOptions.length - 1] + 1];
  // 7.4.1: the engine's version is a stamp too (strategies/version.js: nothing compares it). The pins, taken under 6.37.0,
  // are read with it put back, so a plan whose figures did not move under 6.38.0 or 6.39.0 is held to them byte for byte.
  const { appVersion, ...rest } = doc;
  // 7.9.0: the age a plan runs to is said to the birthday its last year ends on (services/AgeConvention.js), one above the
  // age in its last year that the timing's sentence said: a label, never a figure. The pins are read with it put back.
  if (typeof timing.text === 'string') timing.text = timing.text.replace(/Plan runs to age (\d+)\./, (m, n) => 'Plan runs to age ' + (+n - 1) + '.');
  return { ...rest, ...('engineVersion' in rest ? { engineVersion: '6.37.0' } : {}), timing };
};
/** 7.9.0 likewise: the full ladder's "N by contract" names the birthday its last year ends on; the pins read it one lower. */
/**
 * 7.12.0 (check round 2): a bought way's guaranteed line names, after the contract, the income that comes anyway ("; plus
 * State Pension (from age N) …"), and Bridge & engine's "then the engine + State Pension" leaves the State Pension to that
 * list: words, never a figure. The pins are read with the old words put back.
 */
const contractAnywayAsPinned = (t) => (/ by contract/.test(t) ? t.replace(/; plus .*$/, '').replace(/^(\d+ by contract; then the engine)$/, '$1 + State Pension') : t);
const contractAgeAsPinned = (r) => (isObj(r) && typeof r.guaranteedToAge === 'string' ? { ...r, guaranteedToAge: contractAnywayAsPinned(r.guaranteedToAge).replace(/^(\d+)( by contract \(every year bought today\))$/, (m, n, t) => (+n - 1) + t) } : r);

/**
 * 7.12.0 (engine 6.40.0): the Pots & Valves family's guaranteed line names every source of income that comes anyway
 * (strategies/incomeAnyway.js), where it said "State Pension only (from age N)": words, never a figure. The pins are read
 * with the old words put back, worked out by the rule of the code that wrote them.
 */
const guaranteedAsPinned = (r, p) => {
  if (!isObj(r) || !isObj(p) || typeof r.guaranteedToAge !== 'string' || / by contract|^\d/.test(r.guaranteedToAge)) return r;
  const old = p.spAnnual > 0 ? `State Pension only (from age ${p.startAge + (p.spStartYear || 0)}${p.spAssumed ? ', assumed — none entered' : ''})` : 'None — market-dependent';
  return { ...r, guaranteedToAge: old };
};

/**
 * 7.4.2 removed fields, not figures, from every output: the timing's months to a start (`bridgeMonths`; a saver's renamed
 * `monthsToStop`), the document's copies of it and of a ladder's extra cash (`assumptions.bridgeMonths`/`bridgeCash`,
 * `decisionRun.bridgeMonths`), and the run's flag that said a plan's pots were its year 0's (`runUpSpent`) beside the extra
 * cash it passed on (`params.bridgeCash`). The pins, taken before, are read with each put back where it stood, worked out by
 * the rules of the code that wrote them (the extra cash a document recorded: none once spent, else the plan's own), so every
 * plan whose FIGURES did not move is held to them byte for byte. The ones that moved — a ladder with extra cash still unspent
 * on the run's pots — have their pins retaken (the note above the pins' fixtures).
 */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function placed(obj, anchor, key, value, before = false) {
  if (!isObj(obj)) return obj;
  const out = {};
  let done = false;
  for (const [k, v] of Object.entries(obj)) {
    if (before && k === anchor && !done) { out[key] = value; done = true; }
    if (k !== key) out[k] = v;
    if (!before && k === anchor && !done) { out[key] = value; done = true; }
  }
  if (!done) out[key] = value;
  return out;
}
/**
 * 7.12.0 (check round 2): a ladder's year rows carry the State Pension they hold (`sp`, buildGiltLadder), which every
 * row's need was already net of; a field, never a figure moved. The pins are read without it.
 */
function withoutYearSp(v) {
  if (Array.isArray(v)) return v.map(withoutYearSp);
  if (!isObj(v)) return v;
  const isYear = 'Y' in v && 'gross' in v && 'need' in v && 'sp' in v;
  const out = {};
  for (const [k, x] of Object.entries(v)) if (!(isYear && k === 'sp')) out[k] = withoutYearSp(x);
  return out;
}
/**
 * 7.21.0: the household split marks the first year a plan's own pages count for fewer than twelve months (a profile row's
 * `months`, a year row's `monthsA` / `monthsB`); fields, never a figure moved (the split still counts that year whole and
 * says so). The pins are read without them, and without the read's mark of what a brought-up-to-date plan states (7.25.0).
 */
function withoutPartYear(v) {
  if (Array.isArray(v)) return v.map(withoutPartYear);
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'monthsA' || k === 'monthsB') continue;
    if (k === 'readStated') continue;   // 7.25.0: the read's mark of what a plan states (storage/stated.js), carried on the settings the split echoes; never a figure

    if (k === 'months' && 'planYear' in v && 'target' in v) continue;
    out[k] = withoutPartYear(x);
  }
  return out;
}
function asPinned(outputs, stress, now) {
  outputs = { ...outputs, fullGiltTest: withoutYearSp(outputs.fullGiltTest), buildPlanDocument: withoutYearSp(outputs.buildPlanDocument), householdDrawSplit: withoutPartYear(outputs.householdDrawSplit) };
  const p = outputs.planFromSettings;
  const t = deriveTiming(stress, now);
  const at = stress.potsAsOf;
  const spent = !(p.yearOffset > 0) && t.mode !== 'future' && (isObj(at) || (at === 'today' && t.planYearNow >= 0));
  const raw = stress.strategyId === 'pots-and-valves' ? undefined : (stress.strategyParams || {}).bridgeCash;
  const plan = (q) => {
    if (!isObj(q)) return q;
    // 7.12.0: `year0Months` (a first year that starts in the month work stops) is where the plan stands, added after the
    // pins; the figures it moves (the full ladder's first year) are retaken, the field itself is read as the pins had it
    if ('year0Months' in q) { const { year0Months, ...rest } = q; q = rest; }
    // (7.36.0, not-fixed item 3) a saved State Pension date's age on its day, in words, is carried beside the figures for the
    // run's sentences ("from age 65 and 8 months"): words, never a figure. The pins, taken before, are read without it
    if (stress.spStartDate && 'spAgeWords' in q) { const { spAgeWords, ...rest } = q; q = rest; }
    // (check round 2) the pots' engine config carries it too (Pots & Valves and Buckets pay year 0 for its months): read the
    // same way; the run figures it moves are retaken
    if (isObj(q.pnvCfg) && 'year0Months' in q.pnvCfg) { const { year0Months, ...cfgRest } = q.pnvCfg; q = { ...q, pnvCfg: cfgRest }; }
    let o = spent ? placed(q, 'stride', 'runUpSpent', true, true) : q;
    if (raw !== undefined && isObj(o.params)) o = { ...o, params: placed(o.params, 'cashYears', 'bridgeCash', raw) };
    return o;
  };
  const months = (timing) => (timing.mode === 'future' ? timing.monthsToStop : monthsUntilStart(timing.firstTaxYear, now));
  const doc = outputs.buildPlanDocument;
  let d = doc;
  if (isObj(doc) && isObj(doc.timing)) {
    const m = months(doc.timing);
    const { monthsToStop, ...timing } = doc.timing;
    const lived = p.yearOffset > 0;
    const extra = lived || spent ? 0 : (+cleanParams(doc.strategy.id, stress.strategyParams).bridgeCash || 0);
    let assumptions = placed(doc.assumptions, 'firstTaxYear', 'bridgeMonths', m);
    assumptions = placed(assumptions, 'cashYears', 'bridgeCash', extra);
    d = { ...doc, timing: placed(timing, 'startMonth', 'bridgeMonths', m), assumptions, decisionRun: placed(doc.decisionRun, 'year0', 'bridgeMonths', m),
      strategy: { ...doc.strategy, p: plan(doc.strategy.p) } };
  }
  if (isObj(d) && isObj(d.strategy)) d = { ...d, strategy: { ...d.strategy, r: guaranteedAsPinned(contractAgeAsPinned(d.strategy.r), p) } };
  return { ...outputs, planFromSettings: plan(p), fullGiltTest: contractAgeAsPinned(outputs.fullGiltTest), buildPlanDocument: d };
}

function outputsOf(name, now) {
  // 7.12.0: a saver's pots at the stop are worked out on read (PlanReading.withDerivedPots); this identity is about the plan
  // seen from today, so both plans keep the pots at the stop they stored, as the pins were written with them
  const asStored = (sc, ss) => (ss.potAtRetirement && ss.potAtRetirement.source === 'worked' ? { ...ss, potAtRetirement: sc.stressTool.settings.potAtRetirement } : ss);
  const plan = upgradeScenario(raws[name], { now }).scenario;
  // 7.15.0: a ladder plan is read with the one yield that keeps its cost (reading/ladderYield.js), as the app's engine plan is
  // 7.26.0: a plan that has stopped and is not locked reads what it holds over its pots; this identity is about the plan seen
  // from today, so each is read with its pots as typed (asTyped), as the pins were written (where the pots came from is held
  // to the plan in tests/heldToday.identity.test.js)
  const read = asStored(plan, effectiveStressSettings(plan, { now, asTyped: true }));
  const stress = withLadderYield(read, { now });
  const partnerName = name === '10-couple-b' ? '09-couple-a' : '10-couple-b';
  const partnerPlan = upgradeScenario(raws[partnerName], { now }).scenario;
  const partner = asStored(partnerPlan, effectiveStressSettings(partnerPlan, { now, asTyped: true }));
  const cfg = simulationConfigFromSettings({}, stress, now);
  const p = planFromSettings(stress, cfg, { startAge: +stress.shapeAgeNow || 57, now });
  const configs = deriveCompareConfigs(p);
  const q = { ...p, mcRuns: 60, stride: 12 };
  const gilt = stressTestStrategy('full-il-gilt', q);
  const r = stressTestStrategy(stress.strategyId || 'pots-and-valves', q);
  const ds = (plan.decisionTool && plan.decisionTool.settings) || {};
  const doc = buildPlanDocument({ planName: (plan.planDetails && plan.planDetails.name) || 'Plan', settings: stress, p: q, r, lockedAt: '2026-01-01T00:00:00.000Z', lockedBy: 'identity test',
    journey: [], accumulation: (plan.accumulationTool && plan.accumulationTool.settings) || {}, holdings: plan.holdings || null, now });
  const por = planOfRecordFor({ ...ds, ...seedDecisionFromStress(stress, ds) }, now);
  const split = householdDrawSplit({ settings: read, name: 'You' }, { settings: partner, name: 'Partner' }, { now });
  return {
    timing: deriveTiming(stress, now),
    outputs: asPinned({
      simulationConfigFromSettings: cfg,
      planFromSettings: p,
      deriveCompareConfigs: sampledConfigs(configs, p.durationYears),
      fullGiltTest: { ...gilt, samples: undefined },
      buildPlanDocument: withoutAdded(doc),
      planOfRecordFor: { ...por, engineVersion: '6.37.0' },   // the engine's stamp as the pins had it (withoutAdded above)
      householdDrawSplit: split
    }, stress, now)
  };
}

const computed = {};
function run(name, clock) {
  const key = name + '@' + clock;
  if (!computed[key]) {
    const now = CLOCKS[clock];
    vi.useFakeTimers({ toFake: ['Date'], now });
    setEquityOverride(EQUITY);
    try { computed[key] = outputsOf(name, now); } finally { vi.useRealTimers(); }
  }
  return computed[key];
}

/** The clocks at which a saved plan has no year behind it: the clocks it is pinned at. */
function clocksInYear0OrBefore(name) {
  return Object.keys(CLOCKS).filter((clock) => {
    const now = CLOCKS[clock];
    const stress = effectiveStressSettings(upgradeScenario(raws[name], { now }).scenario, { now });
    return deriveTiming(stress, now).elapsedYears === 0;
  });
}

afterAll(() => {
  setEquityOverride(null);
  if (!WRITE) return;
  const fixtures = {};
  for (const name of names) {
    if (ADDED_AFTER_THE_PINS[name]) continue;   // held by the corpus snapshot instead (above)
    const clocks = clocksInYear0OrBefore(name);
    if (!clocks.length) continue;   // a plan with a year behind it at every clock (fixture 13): the identity is not its rule
    fixtures[name] = {};
    for (const clock of clocks) fixtures[name][clock] = Object.fromEntries(Object.entries(run(name, clock).outputs).map(([fn, v]) => [fn, digest(v)]));
  }
  writeFileSync(PINS, JSON.stringify({ node: NODE, arch: process.arch, clocks: Object.fromEntries(Object.entries(CLOCKS).map(([k, d]) => [k, d.toISOString()])), fixtures }, null, 1) + '\n');
});

describe('a plan in year 0 or before: every figure as it was (the plan as seen from today is the identity)', () => {
  it('the pins exist and cover the corpus as it was (12 saved plans, each at every clock at which it has no year behind it)', () => {
    if (WRITE) return;   // written in afterAll
    expect(pinned, `tests/planFromToday.identity.pins.node${NODE}.json is missing: write it on the code before the change (PIN_IDENTITY=1, with this Node), never on this one`).not.toBeNull();
    expect(names.length).toBe(12);
    expect(Object.keys(pinned.clocks)).toEqual(Object.keys(CLOCKS));
    for (const name of names) expect(Object.keys(pinned.fixtures[name])).toEqual(clocksInYear0OrBefore(name));
    // all but fixture 04, in its year 1 by then — and from 7.4.0 02, 09 and 12, whose year 0 is 2026/27
    expect(names.filter((name) => pinned.fixtures[name].afterApril).length).toBe(8);
  });
  for (const name of names) {
    for (const clock of (pinned ? Object.keys(pinned.fixtures[name]) : Object.keys(CLOCKS))) {
      it(name + ' at ' + clock + (SP_DAY_MOVED[name] ? ' (moves: ' + SP_DAY_MOVED[name] + ')' : SP_FLOOR_MOVED[name] ? ' (moves: ' + SP_FLOOR_MOVED[name] + ')' : ': no year lived yet, and every output the same'), () => {
        const { timing, outputs } = run(name, clock);
        if (WRITE) return;
        expect(pinned).not.toBeNull();
        expect(timing.elapsedYears).toBe(0);
        expect(outputs.planFromSettings.yearOffset).toBeUndefined();
        const want = pinned.fixtures[name][clock];
        if (SP_DAY_MOVED[name]) {
          // the engine config counts it by its day (a saved date's own route), its plan year the one the plan was given
          const cfg = outputs.simulationConfigFromSettings;
          expect(digest(cfg).sf6).not.toBe(want.simulationConfigFromSettings.sf6);
          expect(cfg.statePensionYear).toBeUndefined();
          expect(cfg.spStartYear).toBe(11);
          expect(cfg.spFirstYearRatio).toBeGreaterThanOrEqual(0);   // a day of 1 to 5 April pays from the next tax year (StatePensionUtils.spTaxYearFirstRatio)
          expect(cfg.spFirstYearRatio).toBeLessThanOrEqual(1);
          return;
        }
        for (const [fn, v0] of Object.entries(outputs)) {
          const moved = SP_FLOOR_MOVED[name] && fn === 'buildPlanDocument';
          if (moved) { expect(v0.layers.sp, name).toMatchObject({ firstYearRatio: 1 }); expect(v0.layers.sp.annual).toBeGreaterThan(0); }
          const v = moved ? withoutSpLayer(v0) : v0;
          const got = digest(v);
          // (F1b) the plan of record reads the plan's own income schedule, seeded at the lock (PlanCommit.seedDecisionFromStress)
          if (fn === 'planOfRecordFor' && ONE_CLOCK_RECORD[name]) { expect(fn + ' ' + got.sf6, 'moves: ' + ONE_CLOCK_RECORD[name]).not.toBe(fn + ' ' + want[fn].sf6); continue; }
          if (fn === 'planOfRecordFor' && (F1B.SCHEDULE_OF_RECORD[name] || []).includes(clock)) { expect(fn + ' ' + got.sf6, 'moves: ' + F1B.SCHEDULE).not.toBe(fn + ' ' + want[fn].sf6); continue; }
          expect(fn + ' ' + got.sf6).toBe(fn + ' ' + want[fn].sf6);
          if (SAME_PLATFORM) expect(fn + ' exact ' + got.exact).toBe(fn + ' exact ' + want[fn].exact);
        }
      }, 60000);
    }
  }
  it('every saved plan in the corpus with no year behind it at these clocks is pinned here', () => {
    if (WRITE) return;
    for (const name of Object.keys(raws)) {
      if (ADDED_AFTER_THE_PINS[name]) continue;
      for (const clock of Object.keys(CLOCKS)) {
        const now = CLOCKS[clock];
        const stress = effectiveStressSettings(upgradeScenario(raws[name], { now }).scenario, { now });
        if (deriveTiming(stress, now).elapsedYears === 0) expect(names).toContain(name);
      }
    }
  });
});
