/**
 * One clock, item 1: the State Pension starts once. Every reader of "when does it start, and how much of its first year is
 * paid" reads the hub (src/services/StatePensionStart.js with its date arithmetic in src/utils/StatePensionUtils.js), and a
 * first year is counted one way: its weeks from its day to the year's last day over 52 — the money the Decision tool has
 * always counted (calculateStatePensionForTaxYear), so recorded months do not move. Every person and figure is made up.
 *
 * Each case below failed on the code before (fix/not-fixed-7360, fddc1592): run on that tree, the assertions marked
 * "(before: …)" give the figure named there.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { calculateStatePensionForTaxYear, spTaxYearFirstRatio } from '../../src/utils/StatePensionUtils.js';
import { expandHousehold } from '../../src/answers/shared/household.js';
import { enginePlan, configsAt } from '../../src/answers/shared/toEngine.js';
import { agesToShow, alreadyStopped } from '../../src/answers/shared/schemaParts.js';
import { whenStopOf } from '../../src/reading/whenStop.js';
import { answerA } from '../../src/answers/a/answer.js';
import * as planPath from '../../src/answers/keep/planPath.js';
import { upgradeScenario } from '../../src/firebase/scenarioMigration.js';
import { spPlanYearsOf } from '../../src/services/StatePensionStart.js';
import { planFromSettings } from '../../src/strategies/stressTest.js';
import { generateDrawdownSchedule } from '../../src/services/DrawdownService.js';
import { shapeLayersFromSettings } from '../../src/services/PlanDocument.js';
import { deriveTiming } from '../../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 17, 12);
const TODAY = '2026-12-17';

describe('the first year of a State Pension is counted one way: its weeks to 5 April', () => {
  it('Sam, from 20 May 2031 at £200 a week: the runs count the Decision tool\'s pounds for that year', () => {
    const paid = calculateStatePensionForTaxYear({ taxYear: '31/32', spStartDate: '20 May 2031', weeklyAmount: 200, taxYearConfigs: {} });
    expect(paid.annual).toBe(200 * 321 / 7);                                   // 20 May 2031 to 5 April 2032: 321 days
    // (before: the runs counted 11/12 of the year, £9,533.33, where £9,171.43 is paid)
    expect(spTaxYearFirstRatio({ spStartDate: '20 May 2031' }) * 200 * 52).toBeCloseTo(paid.annual, 9);
  });

  it('a plan whose first year is part of a tax year counts the State Pension from its day, not its month', () => {
    const s = { currentAge: 66, currentAgeAsOf: '2026-12-17', shapeAgeNow: 66, firstTaxYear: 2026, retired: true, duration: 25,
      spStartDate: '2027-01-20', spWeeklyAmount: 230, equityMin: 200000, bondMin: 50000, cashTarget: 20000, baseSalary: 24000 };
    const p = planFromSettings(s, NOW);
    expect(p.year0Months).toBe(4);                                             // December to March
    // (before: January to March, 3 whole months: 0.25 of the year)
    expect(p.spFirstYearRatioTaxYear).toBeCloseTo(75 / 364, 12);               // 20 January to 5 April: 75 days
  });
});

describe('the quick answers: the law\'s years and months, never rounded up to the next whole year', () => {
  // Alex is 49 on 17 December 2026 (born 17 December 1977 by the planner's count): State Pension age 67 and 9 months
  const alex = { who: 'you', age: 49, pots: { pension: 300000 } };
  const household = () => expandHousehold({ people: [alex], planToAge: 95, spending: { kind: 'amount', perMonthTakeHome: 1800 } }, TODAY).household;

  it('the household holds 67 and 9 months', () => {
    expect(household().people[0].statePension.startAge).toEqual({ years: 67, months: 9 });   // (before: { years: 68, months: 0 })
  });

  it('the run starts it in the year its day falls in, that year paying its weeks', () => {
    const plan = enginePlan(household(), { today: TODAY });
    const p = plan.people[0];
    const ageAtStart = p.ageAtStart;
    expect(p.statePension.startYear).toBe(67 - ageAtStart);                    // (before: 68 − the age at the start)
    // its day 17 September 2045, the year of age to 16 December 2045: 90 days
    expect(p.statePension.share).toBeCloseTo(90 / 7 / 52, 12);
    const cfg = configsAt(plan, 20000)[0].config;
    expect(cfg.spStartYear).toBe(67 - ageAtStart);
    expect(cfg.spFirstYearRatio).toBeCloseTo(90 / 7 / 52, 12);                // (before: 1)
  });

  it('a row of ages takes the first whole age it is paid at; a person of 66 whose age has months has not reached it', () => {
    expect(agesToShow({ you: { age: 49 }, stop: { kind: 'age', age: 60 } }, { today: TODAY }, 'chart')).toContain(68);
    // Kim is 66 on 30 September 2026: State Pension age 66 and 6 months (before: taken as reached at 66)
    expect(alreadyStopped({ you: { age: 66 }, stop: { kind: 'age', age: 66 } }, '2026-09-30')).toBe(false);
  });
});

describe('"When could I retire?" (answer A on the plan) reads the plan\'s own State Pension', () => {
  const raw = JSON.parse(readFileSync('tests/fixtures/plans/05-saver-committed.json', 'utf8'));
  const planWith = (date) => {
    const p = JSON.parse(JSON.stringify(raw));
    p.stressTool.settings.spStartDate = date;
    return upgradeScenario(p, { now: NOW }).scenario;
  };

  it('the env carries the plan itself and its State Pension age', () => {
    const w = whenStopOf(planWith('22 February 2046'), { today: TODAY });
    expect(w.ok).toBe(true);
    expect(w.env.fromPlan && w.env.fromPlan.plan).toBeTruthy();               // (before: absent)
    expect(w.env.statePensionAge).toMatchObject({ years: expect.any(Number) });   // (before: absent)
  });

  it('three State Pension dates give three different rows at 65 (before: the same row for all three)', () => {
    const rowAt65 = (date) => {
      const w = whenStopOf(planWith(date), { today: TODAY });
      const r = answerA(w.inputs, { ...w.env, futures: 24, ages: [65], planPath });
      expect(r.status).toBe('ok');
      return r.ages.find((x) => x.age === 65);
    };
    const rows = ['22 February 2046', '22 February 2049', '22 February 2052'].map((d) => JSON.stringify(rowAt65(d).levels));
    expect(new Set(rows).size).toBe(3);
  }, 120_000);
});

describe('the plan\'s pages read the same State Pension year as its test', () => {
  // Jo locked a plan whose first tax year is 2024 and whose State Pension began on 20 August 2026, in plan year 2
  const jo = { currentAge: 66, currentAgeAsOf: '2026-12-17', shapeAgeNow: 64, firstTaxYear: 2024, retired: true, duration: 25,
    spStartDate: '2026-08-20', spWeeklyAmount: 230, equityMin: 200000, bondMin: 50000, cashTarget: 20000, baseSalary: 24000 };

  it('the plan year it began in pays its weeks on every page, though it is being paid today', () => {
    const sp = spPlanYearsOf(jo, NOW);
    expect(sp.startYear).toBe(2);
    expect(sp.paidNow).toBe(true);
    expect(sp.firstRatio).toBeCloseTo(228 / 7 / 52, 12);                     // 20 August 2026 to 5 April 2027 (before: 1)
    const doc = shapeLayersFromSettings(jo, deriveTiming(jo, NOW), { now: NOW });
    expect(doc.sp.firstYearRatio).toBeCloseTo(228 / 7 / 52, 12);
  });

  it('the Decision tool\'s year table for a plan with no date saved: from the day the law gives, not plan year 12', () => {
    // Pat is 60, stopping now, plan from 2026: the State Pension as the law stands at 67, so from plan year 7
    const pat = { currentAge: 60, currentAgeAsOf: '2026-12-17', shapeAgeNow: 60, firstTaxYear: 2026, retired: true, duration: 30,
      statePension: 11500, statePensionYear: 12, equityMin: 200000, bondMin: 50000, cashTarget: 20000, baseSalary: 24000, taxMode: 'frozen', pa: 12570, brl: 50270, hrl: 125140 };
    const rows = generateDrawdownSchedule(pat, 30, 0.025, NOW);
    const first = rows.findIndex((r) => r.statePension > 0);
    expect(first).toBe(7);                                                     // (before: 12)
    expect(rows[7].statePension).toBeLessThan(11500 * Math.pow(1.025, 7));     // its first year's share
  });
});
