/**
 * The known list after 7.34.0: nothing else moves.
 *
 * Every made-up plan under tests/ (tests/helpers/heldCorpus.js) read on one day through the readings the known list touches:
 * the plan's own test ("Will it last?", a few futures, no histories), the Saving tab's "Are you paying in enough?" (a plan
 * still saving), the life line's State Pension and final-salary marks, the income that comes anyway, and the Review's "What
 * you can take out". tests/fixtures/knownList-before.json holds what the code before (commit db3b68fd) gave for each, as a
 * digest of each reading (written by this file with UPDATE_KNOWN_BEFORE=1 on that tree). A reading may move only for the
 * reason named in MOVES; every other reading is identical. Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { corpus } from './helpers/heldCorpus.js';
import { at } from './helpers/joOneAnswer.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { incomeAnywayWords } from '../src/strategies/incomeAnyway.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { spPlanYearsOf } from '../src/services/StatePensionStart.js';
import { contextFor } from '../src/reading/context.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { spDayAgeAsBefore } from './helpers/spDayAgeAsBefore.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const TODAY = '2026-12-11';
const FILE = 'tests/fixtures/knownList-before.json';
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };

function readingsOf(plan) {
  return at(NOW, () => {
    const s = safe(() => effectiveStressSettings(plan, { now: NOW }));
    const lasts = safe(() => { const { a } = lastsOf(plan, { today: TODAY, futures: 20, histories: false }); return a ? JSON.parse(JSON.stringify(a)) : null; });
    const saver = safe(() => { const v = saverVerdictOf([{ plan }], plan.id, { today: TODAY }); return v ? JSON.parse(JSON.stringify(v)) : null; });
    const life = safe(() => (lifeTimelineOf(plan, { now: NOW }).marks || []).filter((m) => m.kind === 'statePension' || m.kind === 'finalSalary').map((m) => m.Y + ' ' + m.words));
    const anyway = safe(() => incomeAnywayWords(enginePlanOf({ settings: s, now: NOW.toISOString() })));
    const take = safe(() => toldAsBefore((sectionsOf(reviewBaseOf(plan, contextFor(plan, { now: NOW, plans: [plan] }), { settings: s })).find((x) => x.id === 'take') || {}).html || ''));   // (7.36.0) the Review's new line put back
    return { lasts, saver, life, anyway, take };
  });
}

/** Why a reading may move. */
const MOVES = {
  // (1) a plan still saving whose months to the stop are not the whole years between its two ages: B counts the plan's months;
  // (6) a plan's own rise in what goes in steps on its own years, counted back from a stop part-way through a year
  lasts: (f) => f.partYear && f.ownRise,
  saver: (f) => f.monthsToB,
  // (4) a State Pension already being paid: "has been paid since", and marked when no date is saved
  life: (f) => f.spPaid,
  anyway: (f) => f.spPaid,
  // (3) a ladder locked before the step was read as taken: its sentence beside the plan's month
  take: (f) => f.apart || f.stepsPrices,
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day (tests/helpers/stepsPricesMoves.js):
  // the Review's "What you can take out" sums are this tax year's, no longer raised by the 4% assumed for 2025/26
};

function factsOf(plan) {
  return at(NOW, () => {
    const s = safe(() => effectiveStressSettings(plan, { now: NOW }));
    const t = safe(() => deriveTiming(s, NOW));
    const acc = (plan.accumulationTool && plan.accumulationTool.settings) || {};
    return {
      partYear: !!(t && t.mode === 'future' && Number.isInteger(t.monthsToStop) && t.monthsToStop % 12 !== 0),
      // the months to the stop handed to B: the plan's own count when it is not the whole years between the two ages
      monthsToB: !!safe(() => { const v = saverVerdictOf([{ plan }], plan.id, { today: TODAY }); return v && v.env && v.env.fromPlan && Number.isInteger(v.env.fromPlan.monthsToStop); }),
      ownRise: (+acc.escalationPct || 0) !== 0,
      spPaid: !!safe(() => spPlanYearsOf(s, NOW).paidNow),
      apart: /as if every pound were taxed/.test(readingsOf(plan).take || '')
    };
  });
}

describe('the known list: every other reading of every made-up plan as before', () => {
  const plans = corpus();
  if (process.env.UPDATE_KNOWN_BEFORE === '1') {
    it('writes the readings before', () => {
      const out = {};
      for (const x of plans) out[x.name] = Object.fromEntries(Object.entries(readingsOf(x.plan)).map(([k, v]) => [k, digest(v)]));
      writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
    }, 1800000);
    return;
  }
  it('only the readings named move, each for its reason', () => {
    expect(existsSync(FILE)).toBe(true);
    const before = JSON.parse(readFileSync(FILE, 'utf8'));
    const moved = [], wrong = [];
    for (const x of plans) {
      // (7.36.0, not-fixed item 3) a saved State Pension date's age on its day said as the code before said it
      // (tests/helpers/spDayAgeAsBefore.js): words only, held apart in tests/spDayAge.test.js
      const now = spDayAgeAsBefore(x.plan, NOW)(readingsOf(x.plan));
      const was = before[x.name];
      expect(was, x.name).toBeTruthy();
      let f = null;
      for (const k of Object.keys(MOVES)) {
        if (digest(now[k]) === was[k]) continue;
        f = f || { ...factsOf(x.plan), stepsPrices: STEPS_PRICES_PLANS.includes(x.name) };
        (MOVES[k](f) ? moved : wrong).push(x.name + ': ' + k);
      }
    }
    if (process.env.SHOW_KNOWN_MOVES === '1') console.log('MOVED\n' + moved.join('\n'));
    expect(wrong).toEqual([]);
  }, 1800000);
});

// ---- the follow-up (items A and B): the plan's month beside where the rest of the year comes from, and Moving's rotated years ----
// tests/fixtures/knownList2-before.json holds what the code before (commit d94e7ba4) gave, written with UPDATE_KNOWN2_BEFORE=1
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { movingOf } from '../src/services/MovingByClass.js';
import { movingReadsOf } from '../src/services/MovingInputs.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { isLocked } from './helpers/heldCorpus.js';

const FILE2 = 'tests/fixtures/knownList2-before.json';
const thisTY = 2026, TY_KEY = '26/27';
function readings2Of(plan) {
  return at(NOW, () => {
    const s = safe(() => effectiveStressSettings(plan, { now: NOW }));
    // (7.36.0) the strip's words that now tell where they asked, put back as they were said (their own test: whereAmIBand)
    const strip = safe(() => toldAsBefore(whereAmIHtml(whereAmIFor(plan, { now: NOW }))));
    const history = safe(() => ladderMonthsOf(plan, { 0: [{ taxYear: TY_KEY }] }).hint);
    // Moving's ladder table on a plan not locked whose way is the ladder with rotation (its draft ladder, as the page builds it)
    const moving = isLocked(plan) || !s || s.strategyId !== 'gilt-rotation' ? null : safe(() => {
      const p = enginePlanOf({ settings: s, now: NOW.toISOString() });
      const r = stressTestStrategy('full-il-gilt', { ...p, mcRuns: 4, stride: 1e9 });
      const ladder = r && r.plan;
      const reads = movingReadsOf(plan, s, { now: NOW, ladder });
      const F = movingOf(plan, { now: NOW, settings: s, ladder, yields: { real: 0.015 }, ...reads }).funding;
      return F ? { rows: F.rows.map((x) => x.Y), funded: F.fundedYears, gapCost: Math.round(F.gapCost), rotated: F.rotated || null } : null;
    });
    return { strip, history, moving };
  });
}
/** Why a reading may move (A: a lump sum pays part of this tax year's step; B: Moving's years after a rotation's cut age). */
const MOVES2 = {
  // (7.36.0, not-fixed item 1) also a ladder whose tax year has months gone by with no record: the plan's month is the year
  // over its twelve payments, no longer what is left of it spread over the months left
  strip: (plan) => !!safe(() => at(NOW, () => ladderRestOfYearOf(plan))) || !!safe(() => at(NOW, () => monthsUnrecorded(plan))),
  // (7.36.0, not-fixed item 5) also any other locked way with a document row for the year: History says its month in the
  // tax year's money, with the line that says so, where it said the plan of record's
  history: (plan) => !!safe(() => at(NOW, () => ladderRestOfYearOf(plan))) || !!safe(() => at(NOW, () => { const m = planMonthOfYear(plan, thisTY); return m && !m.ladder; })),
  moving: (plan, now) => !!(now && now.rotated)
};
import { restOfYearOf, planMonthOfYear } from '../src/reading/planMonth.js';
const ladderRestOfYear = (pl, ty) => restOfYearOf(planMonthOfYear(pl, ty));
const ladderRestOfYearOf = (plan) => ladderRestOfYear(plan, thisTY);
import { whereAmIInputs } from '../src/services/PlanReading.js';
import { STEPS_PRICES_PLANS } from './helpers/stepsPricesMoves.js';
const monthsUnrecorded = (plan) => { const lp = whereAmIInputs(plan, { now: NOW }).ladderPos; return !!lp && Math.round(lp.leftEach) !== Math.round(lp.monthly); };

describe('the follow-up: every other reading of every made-up plan as before', () => {
  const plans = corpus();
  if (process.env.UPDATE_KNOWN2_BEFORE === '1') {
    it('writes the readings before', () => {
      const out = {};
      for (const x of plans) out[x.name] = Object.fromEntries(Object.entries(readings2Of(x.plan)).map(([k, v]) => [k, digest(v)]));
      writeFileSync(FILE2, JSON.stringify(out, null, 1) + '\n');
    }, 1800000);
    return;
  }
  it('only the readings named move, each for its reason', () => {
    expect(existsSync(FILE2)).toBe(true);
    const before = JSON.parse(readFileSync(FILE2, 'utf8'));
    const moved = [], wrong = [];
    for (const x of plans) {
      const now = readings2Of(x.plan);
      const was = before[x.name];
      expect(was, x.name).toBeTruthy();
      for (const k of Object.keys(MOVES2)) {
        if (digest(now[k]) === was[k]) continue;
        (MOVES2[k](x.plan, now[k]) ? moved : wrong).push(x.name + ': ' + k);
      }
    }
    if (process.env.SHOW_KNOWN_MOVES === '1') console.log('MOVED2\n' + moved.join('\n') + '\nWRONG2\n' + wrong.join('\n'));
    expect(wrong).toEqual([]);
  }, 1800000);
});
