/**
 * The State Pension's day, the rest (F1d). Every person and figure here is made up.
 *
 *   1. The law's age is in years and months, and the day follows it: an assumed State Pension for a person whose law age
 *      is 66 and some months (born 6 April 1960 to 5 March 1961) or 67 and some months (born 6 April 1977 to 5 April 1978)
 *      is counted from the law's own day, said with its months; every reader follows that day.
 *
 * Lee and Pat are Jo's plan (tests/helpers/joOneAnswer.js) with the person, the start and the State Pension put as each
 * case needs; the weekly figure and the yearly one agree (230.25 × 52 = 11,973), as the planner keeps them.
 */
import { describe, it, expect } from 'vitest';
import { joDraft, at, asRead } from './helpers/joOneAnswer.js';
import { statePensionOf, spLineHtml } from '../src/reading/statePension.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { planStatePensionInfo, spSettingsOfPlan } from '../src/reading/setUpStatePension.js';
import { statePensionLine } from '../src/services/TaxYearSetUp.js';
import { shapeLayersFromSettings } from '../src/services/PlanDocument.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { spFor } from '../src/services/HouseholdService.js';
import { planNeedOf } from '../src/services/PlanNeed.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { spTaxYearFirstRatio } from '../src/utils/StatePensionUtils.js';
import { spStartOf, lawSpAgeOf } from '../src/services/StatePensionStart.js';
import { derivedSpDate } from '../src/answers/plan/income.js';
import { incomeAnywayWords } from '../src/strategies/incomeAnyway.js';

const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const key = (Y) => String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');
const NOW = new Date(2026, 11, 16, 12);
const WEEK = 230.25, YEAR = 11973;

/** Jo's plan with the person, the start and the State Pension put as each case needs (both age records say the same). */
export function planOf(o, now = NOW) {
  const p = joDraft();
  const s = p.stressTool.settings;
  Object.assign(s, o);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete s[k];
  if (p.budgetTool && p.budgetTool.settings) Object.assign(p.budgetTool.settings, { currentAge: s.currentAge, currentAgeAsOf: s.currentAgeAsOf });
  delete p.decisionTool.settings.spStartDate; delete p.decisionTool.settings.spWeeklyAmount;
  return at(now, () => asRead(p, now));
}
const NO_DATE = { spStartDate: undefined, spWeeklyAmount: WEEK, statePension: YEAR, statePensionYear: undefined };
/** Lee, 65 on 15 January 2026 (born 15 January 1961 by the plan's count): the law's age is 66 and 10 months. */
export const LEE = { ...NO_DATE, currentAge: 65, currentAgeAsOf: '2026-01-15', shapeAgeNow: 66, firstTaxYear: 2026, retired: true };
/** Pat, 49 on 16 December 2026 (born 16 December 1977 by the plan's count): the law's age is 67 and 9 months. */
export const PAT = { ...NO_DATE, currentAge: 49, currentAgeAsOf: '2026-12-16', shapeAgeNow: 60, firstTaxYear: 2037, retired: false, retireAge: 60 };

const settingsOf = (plan, now = NOW) => effectiveStressSettings(plan, { now });
const engineOf = (plan, now = NOW) => at(now, () => enginePlanOf({ settings: settingsOf(plan, now), now: now.toISOString() }));

describe('1. the law’s age is in years and months, and the day follows it', () => {
  it('the law’s age for a birth date the plan’s count of age implies, in years and months', () => {
    expect(lawSpAgeOf(65, '2026-01-15')).toEqual({ years: 66, months: 10 });
    expect(lawSpAgeOf(49, '2026-12-16')).toEqual({ years: 67, months: 9 });
    // either side of the bands: whole years, as before
    expect(lawSpAgeOf(67, '2026-12-16')).toEqual({ years: 66, months: 0 });   // born December 1959
    expect(lawSpAgeOf(63, '2026-09-10')).toEqual({ years: 67, months: 0 });   // born September 1963
    expect(lawSpAgeOf(25, '2026-12-16')).toEqual({ years: 68, months: 0 });   // born December 2001
  });

  for (const [who, o, day, words, share] of [
    ['Lee (66 and 10 months): from 15 November 2027, not 15 January 2027', LEE, '2027-11-15', '66 and 10 months', 'tax year 2027/28'],
    ['Pat (67 and 9 months): from 16 September 2045, not 16 December 2045', PAT, '2045-09-16', '67 and 9 months', 'tax year 2045/46']
  ]) {
    it(who + ': every page says the day and the age with its months; every reader counts from that day', () => {
      const plan = planOf(o);
      const s = settingsOf(plan);
      const sp = statePensionOf(plan, { now: NOW });
      expect([sp.day, sp.dayFrom, sp.ageFrom, sp.startAgeWords, sp.startMonths]).toEqual([day, 'age', 'law', words, +words.split(' and ')[1].split(' ')[0]]);
      expect(spStartOf(s, NOW).day).toBe(day);
      // a date for a plan that has none (the planner's own fill-in)
      expect(derivedSpDate(s, '2026-12-16')).toBe(day);
      // the runs: the first tax year counted from that day
      const ratio = spTaxYearFirstRatio({ spStartDate: day, spWeeklyAmount: WEEK });
      const p = engineOf(plan);
      expect(p.spFirstYearRatio).toBe(ratio);
      expect(+s.firstTaxYear + p.spStartYear).toBe(+day.slice(0, 4) - (+day.slice(5, 7) < 4 || (day.slice(5, 7) === '04' && +day.slice(8) < 6) ? 1 : 0));
      const n = at(NOW, () => planNeedOf(s, simulationConfigFromSettings({}, s, NOW), { startAge: +s.shapeAgeNow, now: NOW }));
      expect(n.spFirstYearRatioTaxYear).toBe(ratio);
      expect(spFor(s, NOW).firstRatio).toBe(ratio);
      expect(shapeLayersFromSettings(s, deriveTiming(s, NOW), NOW).sp.firstYearRatio).toBe(ratio);
      // the Decision tool's set-up counts from that day
      expect(spSettingsOfPlan(plan, { now: NOW }).spStartDate).toBe(day);
      // the words: Settings, the life line, the Review, the tax-year set-up
      const line = text(spLineHtml(plan, { now: NOW }));
      expect(line).toContain('from age ' + words + ' (' + share + '), the State Pension age for your age as the law stands');
      expect(line).toContain('the day your plan’s count of your age reaches ' + words + '.');
      const tl = at(NOW, () => lifeTimelineOf(plan, { now: NOW, settings: s }));
      expect(tl.marks.find((m) => m.kind === 'statePension').words).toContain('starts at ' + words + ' (');
      const ctx = at(NOW, () => contextFor(plan, { now: NOW, plans: [plan] }));
      const rv = at(NOW, () => reviewBaseOf(plan, ctx, { settings: s }));
      const review = sectionsOf({ ...rv, timeline: tl }).map((x) => text(x.html)).join(' ');
      expect(review).toContain('from age ' + words + ', the State Pension age for your age as the law stands');
      const info = planStatePensionInfo(plan, {}, key(sp.taxYear), { now: NOW });
      const setUp = statePensionLine(info, sp.taxYear + 1 + '-01', 0, key(sp.taxYear));
      expect(setUp).toContain('the day your plan’s count of your age reaches ' + words + '.');
    }, 120000);
  }

  it('the run’s own words (what comes in anyway) say the months', () => {
    const plan = planOf(LEE);
    expect(incomeAnywayWords(engineOf(plan))).toContain('State Pension (from age 66 and 10 months)');
  });

  it('an age typed lower than the law’s, months counted: said with the months', () => {
    // Lee given 66 (plan year 0 at 66): the law's is 66 and 10 months
    const plan = planOf({ ...LEE, statePensionYear: 0 });
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.ageFrom, sp.lower]).toEqual(['typed', true]);
    expect(text(spLineHtml(plan, { now: NOW }))).toContain('Your plan counts your State Pension from 66. As the law stands, people your age get it from 66 and 10 months.');
  });
});
