/**
 * The State Pension's day, the rest (F1d): what moves, and nothing else. Every person and figure here is made up.
 *
 * Each plan's figures and words are held against the same plan read on the code before F1d
 * (tests/fixtures/statePensionRest-before.json, written with UPDATE_SP_REST_BEFORE=1 on that tree): the engine's config,
 * its plan and a run of the plan's test; Settings' State Pension line, the life line's mark and the run's own words; the
 * floor of income that comes anyway, year by year (spend.js guaranteedAtYear, life.js floorAt); Household's reading.
 *
 *   Nothing moves (every item):
 *     joLaw       Jo, 63 (born 1963): no date, the law's age 67, a whole age
 *     samLaw      Sam, 47 (born 1979): no date, the law's age 68
 *     kimPaid     Kim, 68 (born 1958): no date, already being paid before the plan's first tax year
 *     kimDated    Kim with the date saved
 *     patTyped    Pat, 55: an age typed (67), no date
 *     aprilDated  Jo with a saved date early in April (8 April 2031)
 *   Moves, on purpose, each with why (the item that moves it):
 *     lee         Lee, 65 (born January 1961 by the plan's count): the law's age is 66 and 10 months, so its day is
 *                 15 November 2027, not 15 January 2027 (item 1)
 *     pat         Pat, 49 (born December 1977 by the plan's count): the law's age is 67 and 9 months, so its day is
 *                 16 September 2045, not 16 December 2045 (item 1)
 *     lateDated   Jo with a saved date late in the tax year (2 March 2030): the floor counts that year's share (item 2)
 *   The floor of income that comes anyway (item 2): every plan with no date saved now counts its State Pension in it, from
 *   its day (it was left out); the year it starts counts its share (joLaw, samLaw, patTyped, assumed, differ, lateDated,
 *   in the floor line too); a date saved early in April, or one already paid, reads as before.
 *   Household's "paid now" (item 4): kimPaid and kimLater, with no date saved and paid since 2024, are now paid now.
 *   One amount (item 5): weeklyOnly (a weekly figure, no yearly one, no date) is now counted by the runs, Household and the
 *   floor, as Settings always said it; differ (£12,000 saved beside £230.25 a week, no date) is now said as £12,000, the
 *   figure its runs have always counted, with the weekly figure's year said beside it. Every other plan counts the field
 *   it always did.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { joDraft, at, asRead } from './helpers/joOneAnswer.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { spLineHtml, statePensionOf } from '../src/reading/statePension.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { incomeAnywayWords } from '../src/strategies/incomeAnyway.js';
import { guaranteedAtYear } from '../src/answers/plan/spend.js';
import { floorAt } from '../src/answers/plan/life.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { spFor } from '../src/services/HouseholdService.js';
import { spYearlyOf } from '../src/services/StatePensionStart.js';
import { partYearOf, PART_YEAR } from './helpers/partYearMoves.js';

const NOW = new Date(2026, 11, 16, 12);
const FIXTURE = 'tests/fixtures/statePensionRest-before.json';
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
const NO_DATE = { spStartDate: undefined, spWeeklyAmount: WEEK, statePension: YEAR, statePensionYear: undefined };
const KIM = { ...NO_DATE, currentAge: 68, currentAgeAsOf: '2026-05-20', shapeAgeNow: 68, firstTaxYear: 2026 };
export const CASES = {
  joLaw: NO_DATE,
  samLaw: { ...NO_DATE, currentAge: 47, currentAgeAsOf: '2026-11-02', shapeAgeNow: 60, firstTaxYear: 2039, retired: false, retireAge: 60 },
  kimPaid: KIM,
  kimDated: { ...KIM, spStartDate: '2024-05-20' },
  patTyped: { ...NO_DATE, currentAge: 55, currentAgeAsOf: '2026-10-14', shapeAgeNow: 58, firstTaxYear: 2029, retired: false, retireAge: 58, statePensionYear: 9 },
  aprilDated: { spStartDate: '8 April 2031', spWeeklyAmount: WEEK, statePension: YEAR },
  lee: { ...NO_DATE, currentAge: 65, currentAgeAsOf: '2026-01-15', shapeAgeNow: 66, firstTaxYear: 2026, retired: true },
  pat: { ...NO_DATE, currentAge: 49, currentAgeAsOf: '2026-12-16', shapeAgeNow: 60, firstTaxYear: 2037, retired: false, retireAge: 60 },
  lateDated: { spStartDate: '2 March 2030', spWeeklyAmount: WEEK, statePension: YEAR },
  assumed: { ...NO_DATE, spWeeklyAmount: 0, statePension: 12000 },
  weeklyOnly: { ...NO_DATE, statePension: 0 },
  differ: { ...NO_DATE, statePension: 12000 },
  noAge: { ...NO_DATE, currentAge: undefined, currentAgeAsOf: undefined },
  kimLater: { ...KIM, shapeAgeNow: 70, firstTaxYear: 2028, retired: false, retireAge: 70 }
};

const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' || k === 'samples' ? undefined : x)));
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const YEARS = 12;
function figuresOf(name) {
  const plan = planOf(CASES[name]);
  const s = effectiveStressSettings(plan, { now: NOW });
  return at(NOW, () => {
    const cfg = simulationConfigFromSettings({}, s, NOW);
    const p = enginePlanOf({ settings: s, now: NOW.toISOString() });
    const r = stressTestStrategy('pots-and-valves', { ...p, mcRuns: 200, stride: 12 });
    const timing = deriveTiming(s, NOW);
    const sp = statePensionOf(plan, { now: NOW });
    const tl = lifeTimelineOf(plan, { now: NOW, settings: s });
    const mark = ((tl && tl.marks) || []).find((m) => m.kind === 'statePension');
    return {
      cfg: sha(plain(cfg)), plan: sha(plain(p)), run: sha(plain({ ruin: r.ruin, terminal: r.terminal, coverage: r.coverage })),
      spStartYear: p.spStartYear, spFirstYearRatio: p.spFirstYearRatio ?? null, spAge: p.startAge + p.spStartYear,
      ruinMc: r.ruin && r.ruin.mc, coverage: r.coverage, medianLeft: r.terminal && Math.round(r.terminal.p50),
      reading: { kind: sp.kind, year: sp.year, week: sp.week, startAge: sp.startAge, taxYear: sp.taxYear, day: sp.day, lower: sp.lower },
      line: text(spLineHtml(plan, { now: NOW })), lifeLine: mark ? mark.words : null, anyway: incomeAnywayWords(p),
      guaranteed: Array.from({ length: YEARS }, (_, y) => Math.round(guaranteedAtYear(s, timing, timing.shapeAgeNow, y, NOW))),
      floor: Array.from({ length: YEARS }, (_, k) => floorAt(s, p, k, NOW)),
      household: plain(spFor(s, NOW))
    };
  });
}

const NOW_FIGURES = {};
export const nowOf = (name) => (NOW_FIGURES[name] = NOW_FIGURES[name] || figuresOf(name));

if (process.env.UPDATE_SP_REST_BEFORE === '1') {
  const out = {};
  for (const name of Object.keys(CASES)) out[name] = nowOf(name);
  writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
}
export const BEFORE = existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, 'utf8')) : {};
/** (known list 4) the words that move, as they now read. */
const KNOWN_LIST_SP = {
  kimPaid: { lifeLine: 'Your State Pension has been paid since 66 (20 May 2024): £11,973 a year before tax.', anyway: 'State Pension (being paid now) and final-salary pension £5,400 a year (being paid now)' },
  kimDated: { lifeLine: 'Your State Pension has been paid since 66 (20 May 2024): £11,973 a year before tax.' },
  // (7.36.0, not-fixed item 3) a saved date is said with the age on its day, in years and months: on the base the life line said
  // 66 and Settings 67 for a person 66 and 5 months on 2 March 2030
  // (one birthday) the age on its day is counted from the birthday every age in the plan reads (2 March, the date's own: no
  // date of birth the timetable turns into 2 March 2030 agrees with 63 on 10 September 2026), so 67, the age the run counts
  lateDated: { lifeLine: 'Your State Pension starts at 67 (2 March 2030): £11,973 a year before tax, in today\'s money.',
    line: 'State Pension: £11,973 a year before tax from age 67 (tax year 2029/30). That is £230.25 a week.',
    // (7.44.0) the run counts from the first year's age worked out from Jo's age and this date (64 in 2026/27: the birthday the
    // plan reads from the date falls on 2 March), never the stored copy (63): 2029/30, the run's year 3, is the year at 67
    anyway: 'State Pension (from age 67) and final-salary pension £5,400 a year (being paid now)', spAge: 67 },
  // (one birthday) 68 on 8 April 2031 by the birthday every age in the plan reads (8 April), the age its run counts; it said 67
  // and 6 months, counted from 10 September, the day the age was given
  aprilDated: { lifeLine: 'Your State Pension starts at 68 (8 April 2031): £11,973 a year before tax, in today\'s money.',
    line: 'State Pension: £11,973 a year before tax from age 68 (tax year 2031/32). That is £230.25 a week.' }
};
const STILL = ['joLaw', 'samLaw', 'kimPaid', 'kimDated', 'patTyped', 'aprilDated'];

describe('1. the law’s months: nothing else moves', () => {
  // the run, its chances and what is left, the age, the first year's share and every word of Settings, the life line and the run
  const counted = (f) => ({ cfg: f.cfg, plan: f.plan, run: f.run, ruinMc: f.ruinMc, coverage: f.coverage, medianLeft: f.medianLeft, spAge: f.spAge, spStartYear: f.spStartYear, share: f.spFirstYearRatio, reading: f.reading, line: f.line, lifeLine: f.lifeLine, anyway: f.anyway });
  for (const name of [...STILL, 'lateDated']) {
    it(name + ': every figure and word as before', () => {
      expect(BEFORE[name], 'written on the code before the change').toBeTruthy();
      // (7.34.0) a saver whose months to the stop are not whole years (Sam, Pat): the pot at the stop now counts those months
      // (tests/savingAndMovingTrue.test.js, item 3), so the run and the pots in the config and the plan move with it; the State
      // Pension's own readings and every word are held as before
      if (partYearOf(planOf(CASES[name]), NOW)) {
        const { cfg, plan, run, ruinMc, coverage, medianLeft, ...sp } = counted(nowOf(name)); void cfg; void plan; void run; void ruinMc; void coverage; void medianLeft;
        const { cfg: c0, plan: p0, run: r0, ruinMc: m0, coverage: v0, medianLeft: l0, ...sp0 } = counted(BEFORE[name]); void c0; void p0; void r0; void m0; void v0; void l0;
        expect(sp, PART_YEAR).toEqual(sp0);
        return;
      }
      // (known list 4) the State Pension's words, one age and one day: a State Pension already being paid says so on the life
      // line ("has been paid since", the age on its day) and, with no date saved, in the income that comes anyway ("being paid
      // now"; `plan` carries that flag, words only); a date ahead says the age Settings says (spStartOf's). Nothing else moves.
      const SAID = KNOWN_LIST_SP[name];
      if (SAID) {
        const now = counted(nowOf(name)), was = counted(BEFORE[name]);
        for (const [k, v] of Object.entries(SAID)) { expect(now[k], k).toBe(v); delete now[k]; delete was[k]; }
        if (SAID.anyway) { delete now.plan; delete was.plan; }
        expect(now).toEqual(was);
        return;
      }
      expect(counted(nowOf(name))).toEqual(counted(BEFORE[name]));
    }, 60000);
  }
});

describe('1. the law’s months: what moves, on purpose', () => {
  it('lee (66 and 10 months): its day ten months later, in the next tax year; the chances fall a little', () => {
    const now = nowOf('lee'), was = BEFORE.lee;
    expect([was.reading.day, now.reading.day]).toEqual(['2027-01-15', '2027-11-15']);
    expect(now.spStartYear).toBe(was.spStartYear + 1);
    expect(now.coverage).toBeLessThanOrEqual(was.coverage);
    expect(was.line).toContain('reaches 66.');
    expect(now.line).toContain('reaches 66 and 10 months.');
    console.log('lee before', JSON.stringify(was), '\nafter', JSON.stringify(now));
  }, 60000);

  it('pat (67 and 9 months): its day three months sooner, in the same tax year; a larger first-year share', () => {
    const now = nowOf('pat'), was = BEFORE.pat;
    expect([was.reading.day, now.reading.day]).toEqual(['2045-12-16', '2045-09-16']);
    expect(now.spStartYear).toBe(was.spStartYear);
    expect(now.spFirstYearRatio).toBeGreaterThan(was.spFirstYearRatio);
    expect(now.coverage).toBeGreaterThanOrEqual(was.coverage);
    expect(was.line).toContain('reaches 68.');
    expect(now.line).toContain('reaches 67 and 9 months.');
    console.log('pat before', JSON.stringify(was), '\nafter', JSON.stringify(now));
  }, 60000);
});

describe('2. the floor of income that comes anyway: what moves, and nothing else', () => {
  const g = (n) => [nowOf(n).guaranteed, BEFORE[n].guaranteed];
  const f = (n) => [nowOf(n).floor, BEFORE[n].floor];
  it('a date saved (early April, or paid already): the floor and the floor line as before', () => {
    for (const n of ['kimDated', 'aprilDated']) { const [now, was] = g(n); expect(now, n).toEqual(was); const [a, b] = f(n); expect(a, n).toEqual(b); }
  }, 60000);
  it('no date saved: the floor now holds the State Pension from its day, its first year its share; nothing before it moves', () => {
    for (const n of ['joLaw', 'samLaw', 'patTyped', 'assumed', 'differ']) {
      const [now, was] = g(n), y = nowOf(n).spStartYear;
      for (let k = 0; k < y; k++) expect(now[k], n + ' ' + k).toBe(was[k]);
      expect(now[y], n).toBeGreaterThan(was[y]);
      expect(now[y] - was[y], n).toBeLessThan(now[y + 1] - was[y + 1]);   // a share of the year it starts in, then the whole
    }
    // already being paid before the plan's first tax year, or no age recorded: the whole year, as the run counts it
    for (const n of ['kimPaid', 'kimLater', 'noAge']) expect(g(n)[0].some((v, k) => v > g(n)[1][k]), n).toBe(true);
  }, 60000);
  it('the floor line (what came in anyway in a run year) counts the first year’s share; every other year as before', () => {
    for (const n of ['joLaw', 'samLaw', 'patTyped', 'assumed', 'differ', 'lateDated']) {
      const [now, was] = f(n), y = nowOf(n).spStartYear;
      now.forEach((v, k) => (k === y ? expect(v, n).toBeLessThan(was[k]) : expect(v, n + ' ' + k).toBe(was[k])));
    }
    for (const n of ['kimPaid', 'kimDated', 'aprilDated', 'noAge', 'kimLater']) expect(f(n)[0], n).toEqual(f(n)[1]);
  }, 60000);
  it('Household reads as before (its reading is now the one reader’s), but for the plans named in 4', () => {
    for (const n of Object.keys(CASES)) if (!['lee', 'pat', 'kimPaid', 'kimLater', 'weeklyOnly'].includes(n)) expect(nowOf(n).household, n).toEqual(BEFORE[n].household);
  }, 60000);
});

describe('4. Household’s "paid now": what moves, and nothing else', () => {
  it('kimPaid, kimLater (no date saved, being paid since 2024): now said to be paid now, the whole year; the year it starts and the amount as before', () => {
    for (const n of ['kimPaid', 'kimLater']) {
      const now = nowOf(n).household, was = BEFORE[n].household;
      expect(was.paidNow, n).toBeUndefined();
      expect(now, n).toEqual({ ...was, paidNow: true, firstRatio: 1 });
    }
  }, 60000);
});

describe('5. one amount: what moves, and nothing else', () => {
  it('weeklyOnly: the runs now count the weekly figure’s year from its day, as joLaw (the same pounds) always did; Settings as before', () => {
    const now = nowOf('weeklyOnly'), was = BEFORE.weeklyOnly, jo = nowOf('joLaw');
    expect(was.household).toEqual({ startYear: null, annual: 0 });   // left out before
    expect([now.reading, now.line, now.lifeLine]).toEqual([was.reading, was.line, was.lifeLine]);
    for (const k of ['cfg', 'plan', 'run', 'coverage', 'ruinMc', 'medianLeft', 'household', 'guaranteed', 'floor', 'spFirstYearRatio']) expect(now[k], k).toEqual(jo[k]);
    expect(now.coverage).toBeGreaterThan(was.coverage);
  }, 60000);
  it('differ: said as £12,000, the figure its runs have always counted, the weekly figure’s year beside it; its runs as before', () => {
    const now = nowOf('differ'), was = BEFORE.differ;
    for (const k of ['cfg', 'plan', 'run', 'coverage', 'household', 'lifeLine', 'anyway']) expect(now[k], k).toEqual(was[k]);
    // its floor (moved in 2, the first year's share) is the floor of the plan that assumes the same £12,000
    for (const k of ['floor', 'guaranteed']) expect(now[k], k).toEqual(nowOf('assumed')[k]);
    expect(was.reading.year).toBe(YEAR);
    expect(now.reading).toEqual({ ...was.reading, year: 12000 });
    expect(now.line).toContain('£12,000 a year before tax');
    expect(now.line).toContain('makes £11,973 a year, but the plan counts the yearly figure saved with it');
  }, 60000);
  it('every other plan counts the field it always did: the weekly figure with a date saved, the yearly one without', () => {
    for (const n of Object.keys(CASES)) {
      if (['weeklyOnly', 'differ'].includes(n)) continue;
      const s = effectiveStressSettings(planOf(CASES[n]), { now: NOW });
      const dated = !!s.spStartDate && +s.spWeeklyAmount > 0;
      expect(spYearlyOf(s).yearly, n).toBe(dated ? +s.spWeeklyAmount * 52 : +s.statePension || 0);
      expect(nowOf(n).reading.year, n).toBe(BEFORE[n].reading.year);
    }
  }, 60000);
});
