/**
 * The State Pension's age and first day (F1c): what moves, and nothing else. Every person and figure here is made up.
 *
 * Each plan's figures (the engine's config, the engine plan, and a run of the plan's test) are held against the same plan read
 * on the code before the change (tests/fixtures/statePensionTrue-before.json, written with UPDATE_SP_BEFORE=1 on that tree).
 *
 *   Nothing moves:
 *     paid          Kim, 68, the State Pension (no date saved) already being paid before the plan's first tax year
 *     paidDated     Kim with the date saved
 *     aprilDated    Jo, 63, a saved date early in April (8 April 2031)
 *     typedApril    Pat, 55 (born before 6 April 1977), an age typed (67) and no date, the age recorded on 6 April: the plan's
 *                   count of Pat's age reaches 67 on 6 April, the day the tax year starts
 *   Moves, on purpose, each with why:
 *     typed         Pat, 55, an age typed (67) and no date, the age recorded on 14 October: the age stands; its first tax year
 *                   is counted from 14 October, exactly as the plan with that day saved was counted before (typedAtDay)
 *     joNoDate      Jo, 63, no date saved: from 10 September 2030, not the whole tax year 2030/31
 *     samLaw        Sam, 47 (born after 5 April 1978), nothing of Sam's own for the age: from 68, the law's, not 67
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { joDraft, at, asRead } from './helpers/joOneAnswer.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';

const NOW = new Date(2026, 11, 16, 12);
const FIXTURE = 'tests/fixtures/statePensionTrue-before.json';
const WEEK = 230.25;
const YEAR = 11973;   // 230.25 × 52: the weekly figure and the yearly one agree, as the planner keeps them

/** Jo's plan with the person, the start and the State Pension put as each case needs (both age records say the same). */
function planOf(o) {
  const p = joDraft();
  const s = p.stressTool.settings;
  Object.assign(s, o);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete s[k];
  if (p.budgetTool && p.budgetTool.settings) Object.assign(p.budgetTool.settings, { currentAge: s.currentAge, currentAgeAsOf: s.currentAgeAsOf });
  delete p.decisionTool.settings.spStartDate; delete p.decisionTool.settings.spWeeklyAmount;
  return at(NOW, () => asRead(p, NOW));
}
const KIM = { currentAge: 68, currentAgeAsOf: '2026-05-20', shapeAgeNow: 68, firstTaxYear: 2026, spWeeklyAmount: WEEK, statePension: YEAR, spStartDate: undefined, statePensionYear: undefined };
const PAT = { currentAge: 55, shapeAgeNow: 58, firstTaxYear: 2029, retired: false, retireAge: 58, spWeeklyAmount: WEEK, statePension: YEAR, spStartDate: undefined, statePensionYear: 9 };
const CASES = {
  paid: KIM,
  paidDated: { ...KIM, spStartDate: '2024-05-20' },
  aprilDated: { spStartDate: '8 April 2031', spWeeklyAmount: WEEK },
  typedApril: { ...PAT, currentAgeAsOf: '2026-04-06' },
  typed: { ...PAT, currentAgeAsOf: '2026-10-14' },
  typedAtDay: { ...PAT, currentAgeAsOf: '2026-10-14', spStartDate: '2038-10-14' },
  joNoDate: { spStartDate: undefined, spWeeklyAmount: WEEK, statePension: YEAR, statePensionYear: undefined },
  samLaw: { currentAge: 47, currentAgeAsOf: '2026-11-02', shapeAgeNow: 60, firstTaxYear: 2039, retired: false, retireAge: 60, spWeeklyAmount: WEEK, statePension: YEAR, spStartDate: undefined, statePensionYear: undefined }
};

const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' || k === 'samples' ? undefined : x)));
function figuresOf(name) {
  const plan = planOf(CASES[name]);
  const s = effectiveStressSettings(plan, { now: NOW });
  return at(NOW, () => {
    const cfg = simulationConfigFromSettings({}, s, NOW);
    const p = enginePlanOf({ settings: s, now: NOW.toISOString() });
    const r = stressTestStrategy('pots-and-valves', { ...p, mcRuns: 200, stride: 12 });
    return {
      cfg: sha(plain(cfg)), plan: sha(plain(p)), run: sha(plain({ ruin: r.ruin, terminal: r.terminal, coverage: r.coverage })),
      spStartYear: p.spStartYear, spFirstYearRatio: p.spFirstYearRatio ?? null, spAge: p.startAge + p.spStartYear,
      ruinMc: r.ruin && r.ruin.mc, coverage: r.coverage, medianLeft: r.terminal && Math.round(r.terminal.p50)
    };
  });
}

const NOW_FIGURES = {};
const nowOf = (name) => (NOW_FIGURES[name] = NOW_FIGURES[name] || figuresOf(name));

if (process.env.UPDATE_SP_BEFORE === '1') {
  const out = {};
  for (const name of Object.keys(CASES)) out[name] = nowOf(name);
  writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
}
const BEFORE = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, 'utf8')) : {};

describe('nothing else moves: the same figures as before the change', () => {
  // a plan with no date saved is now handed to the engine by its day (the route a saved date takes), so its config is
  // written differently; what it counts is held: the run, its chances and what is left, the age and the first year's share
  // (none, before, is a whole year)
  const counted = (f) => ({ run: f.run, ruinMc: f.ruinMc, coverage: f.coverage, medianLeft: f.medianLeft, spAge: f.spAge, spStartYear: f.spStartYear, share: f.spFirstYearRatio ?? 1 });
  for (const name of ['paid', 'typedApril']) {
    it(name + ' (no date saved): every figure counted the same', () => {
      expect(BEFORE[name], 'written on the code before the change').toBeTruthy();
      expect(counted(nowOf(name))).toEqual(counted(BEFORE[name]));
    }, 60000);
  }
  for (const name of ['paidDated', 'aprilDated', 'typedAtDay']) {
    it(name + ' (a date saved): every figure the same, the engine\'s config and plan too', () => {
      expect(BEFORE[name], 'written on the code before the change').toBeTruthy();
      expect(nowOf(name)).toEqual(BEFORE[name]);
    }, 60000);
  }
});

describe('what moves, on purpose', () => {
  it('typed (an age typed, no date): the age stands; its first year is counted from its day, as that day saved was before', () => {
    const now = nowOf('typed');
    expect(now.spAge).toBe(BEFORE.typed.spAge);
    expect(now.spStartYear).toBe(BEFORE.typed.spStartYear);
    expect(now.spFirstYearRatio).toBeLessThan(1);
    // the figures are those of the same plan with that day saved, before the change
    for (const k of ['plan', 'run', 'spFirstYearRatio', 'ruinMc', 'coverage', 'medianLeft']) expect(now[k], k).toEqual(BEFORE.typedAtDay[k]);
    expect(now.run).not.toBe(BEFORE.typed.run);
  }, 60000);

  it('joNoDate (no date saved, not yet paid): its first tax year counts from the day; a small fall', () => {
    const now = nowOf('joNoDate'), was = BEFORE.joNoDate;
    expect(was.spFirstYearRatio ?? 1).toBe(1);   // the whole tax year, before
    expect(now.spFirstYearRatio).toBeGreaterThan(0);
    expect(now.spFirstYearRatio).toBeLessThan(1);
    expect(now.spAge).toBe(was.spAge);
    expect(now.coverage).toBeLessThanOrEqual(was.coverage);
    console.log('joNoDate before', JSON.stringify(was), '\nafter', JSON.stringify(now));
  }, 60000);

  it('samLaw (nothing of Sam’s own for the age, born after 5 April 1978): from 68, not 67; the chances fall a little', () => {
    const now = nowOf('samLaw'), was = BEFORE.samLaw;
    expect([was.spAge, now.spAge]).toEqual([67, 68]);
    expect(now.coverage).toBeLessThanOrEqual(was.coverage);
    console.log('samLaw before', JSON.stringify(was), '\nafter', JSON.stringify(now));
  }, 60000);
});
