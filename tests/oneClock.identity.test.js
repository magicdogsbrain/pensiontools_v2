/**
 * One clock: only what is named moves. Every made-up plan under tests/ (tests/helpers/heldCorpus.js) read on one day through
 * the readings that count a State Pension's start and its first year: the plan's own test ("Will it last?", a few futures, no
 * histories), the plan's engine input (the State Pension's year, its first year's share), the hub's reading of the plan years
 * (spPlanYearsOf), the Decision tool's year table, the plan document's floor of income that comes anyway, the Household tab's
 * own rows, and "When could I retire?" (answer A on the plan: its env, and its row at the plan's own stop).
 * tests/fixtures/oneClock-before.json holds what the code before (fix/not-fixed-7360, fddc1592) gave, as a digest of each
 * reading, written with UPDATE_ONE_CLOCK_BEFORE=1 on that tree. A reading may move only for the reason named in MOVES. Every
 * person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { corpus } from './helpers/heldCorpus.js';
import { at } from './helpers/joOneAnswer.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { spPlanYearsOf } from '../src/services/StatePensionStart.js';
import { generateDrawdownSchedule } from '../src/services/DrawdownService.js';
import { shapeLayersFromSettings } from '../src/services/PlanDocument.js';
import { personProfile } from '../src/services/HouseholdDraw.js';
import { whenStopOf } from '../src/reading/whenStop.js';
import { answerA } from '../src/answers/a/answer.js';
import * as planPath from '../src/answers/keep/planPath.js';
import { oneClockFactsOf } from './helpers/oneClockMoved.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const TODAY = '2026-12-11';
const FILE = 'tests/fixtures/oneClock-before.json';
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const r2 = (v) => Math.round(+v * 100) / 100;

function readingsOf(plan) {
  return at(NOW, () => {
    const s = safe(() => effectiveStressSettings(plan, { now: NOW }));
    const lasts = safe(() => { const { a } = lastsOf(plan, { today: TODAY, futures: 20, histories: false }); return a ? JSON.parse(JSON.stringify(a)) : null; });
    const engine = safe(() => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); return { y: p.spStartYear, a: r2(p.spAnnual), r: p.spFirstYearRatioTaxYear, c: p.pnvCfg && p.pnvCfg.spFirstYearRatio, m: p.year0Months || 12 }; });
    const years = safe(() => JSON.parse(JSON.stringify(spPlanYearsOf(s, NOW))));
    const table = safe(() => generateDrawdownSchedule(s, Math.max(1, +s.duration || 35), 0.025, NOW).map((r) => Math.round(r.statePension)));
    const floor = safe(() => shapeLayersFromSettings(s, deriveTiming(s, NOW), { now: NOW }).floorVals);
    const household = safe(() => { const P = personProfile(s, { now: NOW }); return { rows: P.rows.map((r) => Math.round(r.sp)), lived: (P.lived || []).map((r) => Math.round(r.fixed)) }; });
    const when = safe(() => {
      const w = whenStopOf(plan, { today: TODAY, plans: [{ plan }] });
      if (!w.ok) return { why: w.why };
      const stop = w.inputs.you.age < 75 ? Math.max(w.inputs.you.age, Math.min(75, Math.round(+(plan.accumulationTool && plan.accumulationTool.settings && plan.accumulationTool.settings.retirementAge) || 65))) : 75;
      const r = answerA(w.inputs, { ...w.env, futures: 8, ages: [stop], planPath });
      const row = r.ages && r.ages.find((x) => x.age === stop);
      return { env: Object.keys(w.env).sort(), sp: w.env.statePensionAge || null, row: row ? row.levels : r.status };
    });
    return { lasts, engine, years, table, floor, household, when };
  });
}

/** The facts a reading may move for (tests/helpers/oneClockMoved.js, where each is said). */
const factsOf = (plan) => oneClockFactsOf(plan, NOW);

/** Why a reading may move. */
const MOVES = {
  lasts: (f) => f.spInPlan,
  engine: (f) => f.spInPlan,
  years: (f) => f.spInPlan,
  table: (f) => f.spInPlan || f.spNoDate || f.spBefore,
  floor: (f) => f.spInPlan,
  household: (f) => f.spInPlan,
  when: (f) => f.saving
};

describe('one clock: every other reading of every made-up plan as before', () => {
  const plans = corpus();
  if (process.env.UPDATE_ONE_CLOCK_BEFORE === '1') {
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
      const now = readingsOf(x.plan);
      const was = before[x.name];
      expect(was, x.name).toBeTruthy();
      let f = null;
      for (const k of Object.keys(MOVES)) {
        if (digest(now[k]) === was[k]) continue;
        f = f || factsOf(x.plan);
        (MOVES[k](f) ? moved : wrong).push(x.name + ': ' + k);
      }
    }
    if (process.env.SHOW_ONE_CLOCK_MOVES === '1') console.log('MOVED\n' + moved.join('\n') + '\nWRONG\n' + wrong.join('\n'));
    expect(wrong).toEqual([]);
  }, 1800000);
});
