/**
 * The State Pension's day, the rest (F1d). Every person and figure here is made up.
 *
 *   1. The law's age is in years and months, and the day follows it: an assumed State Pension for a person whose law age
 *      is 66 and some months (born 6 April 1960 to 5 March 1961) or 67 and some months (born 6 April 1977 to 5 April 1978)
 *      is counted from the law's own day, said with its months; every reader follows that day.
 *   2. Every path that counts a plan year's State Pension outside the run reads the share of its first year from the one
 *      reader, and counts one with no date saved: the floor of income that comes anyway (Settings and the planner),
 *      what comes in anyway in a run year, and "how long" a future that ran out is paid.
 *   3. "Gilts to State Pension, then shares" with no age chosen buys its gilts to the plan's own State Pension age, never 67.
 *   4. Household's "paid now" reads the State Pension's day from the one reader, so one with no date saved, already being
 *      paid, counts in the years before a plan that starts later.
 *   5. One amount for the words and the runs (StatePensionStart.spYearlyOf): a date saved counts the weekly figure × 52; with
 *      none, the yearly figure saved (what the runs have always counted), said beside a weekly figure that does not make
 *      it; a weekly figure with no yearly one is counted, never left out.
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
import { guaranteedAtYear } from '../src/answers/plan/spend.js';
import { floorAt } from '../src/answers/plan/life.js';
import { planShortfallOf } from '../src/services/OneAnswer.js';
import { grossToNet } from '../src/services/TaxCalculator.js';
import { readFileSync } from 'node:fs';
import { strategyOverlayOf } from '../src/services/DecisionOverlay.js';
import { bridgeAgeDefaultOf } from '../src/services/StatePensionStart.js';
import { spInYear } from '../src/services/HouseholdService.js';
import { personProfile } from '../src/services/HouseholdDraw.js';
import { spYearlyOf } from '../src/services/StatePensionStart.js';
import { saverInputsOf } from '../src/answers/plan/saverInputs.js';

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

describe('2. the first State Pension year is its share, and one with no date is counted', () => {
  // Jo, 63 on 10 September 2026: no date saved, from 10 September 2030 (plan year 4), 7 months of that tax year
  const JO = { ...NO_DATE };
  const floorOf = (o) => { const plan = planOf(o); const s = settingsOf(plan); const t = deriveTiming(s, NOW); return { s, t, plan, at: (y) => Math.round(guaranteedAtYear(s, t, t.shapeAgeNow, y, NOW)) }; };

  it('the floor of income that comes anyway counts a State Pension with no date saved, from its day', () => {
    const f = floorOf(JO);
    const other = f.at(0);
    const share = spTaxYearFirstRatio({ spStartDate: '2030-09-10', spWeeklyAmount: WEEK });
    expect(f.at(3)).toBe(other);
    expect(f.at(4)).toBe(Math.round(other + YEAR * share));
    expect(f.at(5)).toBe(other + YEAR);
  });

  it('a saved date late in the tax year: the floor counts that year’s month, not the whole year', () => {
    const f = floorOf({ spStartDate: '2 March 2030', spWeeklyAmount: WEEK, statePension: YEAR });
    const other = f.at(0);
    expect(f.at(3)).toBe(Math.round(other + YEAR / 12));
    expect(f.at(4)).toBe(other + YEAR);
  });

  it('what comes in anyway in a run year (the floor line) counts the first year’s share, as the run pays it', () => {
    const plan = planOf({ spStartDate: '2 March 2030', spWeeklyAmount: WEEK, statePension: YEAR });
    const s = settingsOf(plan);
    const p = engineOf(plan);
    const o = (k) => p.otherIncomeByYear[k] || 0;
    expect(floorAt(s, p, 3, NOW)).toBe(Math.round(grossToNet(o(3) + YEAR / 12, 12570, 50270, 125140)));
    expect(floorAt(s, p, 4, NOW)).toBe(Math.round(grossToNet(o(4) + YEAR, 12570, 50270, 125140)));
  });

  it('“how long” a future that ran out is paid: the State Pension’s first year pays only its share', () => {
    // Alex: £12,000 a year wanted, the State Pension £12,000 from run year 2 for a quarter of that year; one future ran out in year 1
    const p = { startAge: 64, durationYears: 10, targetAnnual: 12000, spAnnual: 12000, spStartYear: 2, spFirstYearRatioTaxYear: 0.25, spFirstYearRatio: 0.25, otherIncomeByYear: new Array(11).fill(0) };
    const r = { survivedMc: [false, true, true], futuresMc: { headYear: [1, 10, 10] } };
    const out = planShortfallOf(r, p, {});
    // paid: run year 1 and the years from 3 on, when the State Pension covers it all; not year 2, its first, a quarter paid
    expect(out.howLong.paid).toBe(8);
  });

  it('the planner’s own floor and its State Pension layer read the one reader', () => {
    const html = readFileSync('index.html', 'utf8');
    const g = html.slice(html.indexOf('window.guaranteedAtYear = function'), html.indexOf('window.shapeAmountAtYear'));
    expect(g).toContain('guaranteedAtYearOf(');
    expect(g).not.toContain('spSimConfigFromSettings');
    expect(html).toContain('const spY = spPlanYearsOf(stressFormSpSettings(), todayOf());');
  });
});

describe('3. the age gilts are bought to, when none was chosen, is the plan’s own State Pension age', () => {
  // Sam, 47 (born 1979): no date saved, the law's age 68; drawing from 60 (the tax year 2039/40)
  const SAM = { ...NO_DATE, currentAge: 47, currentAgeAsOf: '2026-11-02', shapeAgeNow: 60, firstTaxYear: 2039, retired: false, retireAge: 60 };
  it('the rule: the State Pension’s age as the run counts it; ten years on when it is already paid', () => {
    expect(bridgeAgeDefaultOf({ startAge: 60, spStartYear: 8, durationYears: 35 })).toBe(68);
    expect(bridgeAgeDefaultOf({ startAge: 68, spStartYear: 0, durationYears: 25 })).toBe(78);
  });
  it('the Decision tool: in Sam’s plan year 7 (aged 67) the gilts still pay; from 68 the State Pension and the engine', () => {
    const s = settingsOf(planOf(SAM));
    const o = (ym) => strategyOverlayOf({ sippDraw: 1500 }, ym, { strategy: { id: 'bridge-and-engine', params: {} }, stressSettings: { ...s, strategyParams: {} }, name: 'Gilts to State Pension, then shares' });
    expect(o('2046-06').note).toMatch(/^Before the State Pension/);
    expect(o('2047-06').note).toMatch(/^Past the gilts/);
  });
  it('the planner’s box, its saved value and its dial read the same rule, never 67', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('ba.value = prm.bridgeAge || spBridgeAgeDefault();');
    expect(html).not.toMatch(/bridgeAge[^\n]{0,80}\|\| 67\b/);
  });
});

describe('4. Household: a State Pension with no date saved, already being paid, is paid now', () => {
  // (Household's "how long until the State Pension" in each year it counts: HouseholdDraw.personProfile)
  // Kim, 68 (born 1958 by the plan's count: the State Pension from 20 May 2024), drawing from 70 in the tax year 2028/29
  const KIM_LATER = { ...NO_DATE, currentAge: 68, currentAgeAsOf: '2026-05-20', shapeAgeNow: 70, firstTaxYear: 2028, retired: false, retireAge: 70 };
  it('paid now: the household’s years before the plan starts do not say it is still to come', () => {
    const s = settingsOf(planOf(KIM_LATER));
    const sp = spFor(s, NOW);
    expect(sp.paidNow).toBe(true);
    expect(spInYear(sp, -2)).toBe(YEAR);
    const rows = personProfile(s, { now: NOW });
    expect(rows.rows ? rows.rows[0].y : rows[0].y).toBeLessThan(0);
    for (const r of (rows.rows || rows)) expect(r.yearsUntilSp).toBe(0);
  });
  it('not yet due: not paid now (Jo, from 10 September 2030)', () => {
    expect(spFor(settingsOf(planOf({ ...NO_DATE })), NOW).paidNow).toBe(false);
  });
});

describe('5. one amount: the words and the runs count the same State Pension', () => {
  const SAM = { ...NO_DATE, currentAge: 47, currentAgeAsOf: '2026-11-02', shapeAgeNow: 60, firstTaxYear: 2039, retired: false, retireAge: 60 };
  const KIM_LATER = { ...NO_DATE, currentAge: 68, currentAgeAsOf: '2026-05-20', shapeAgeNow: 70, firstTaxYear: 2028, retired: false, retireAge: 70 };
  const lifeLineOf = (plan, s) => at(NOW, () => lifeTimelineOf(plan, { now: NOW, settings: s })).marks.find((m) => m.kind === 'statePension');

  it('the rule: a date saved counts the weekly figure; none, the yearly figure saved; a weekly figure alone, its year', () => {
    expect(spYearlyOf({ spStartDate: '2030-09-10', spWeeklyAmount: WEEK, statePension: 12000 })).toMatchObject({ yearly: YEAR, from: 'weekly', differs: false });
    expect(spYearlyOf({ spWeeklyAmount: WEEK, statePension: 12000 })).toMatchObject({ yearly: 12000, from: 'yearly', differs: true });
    expect(spYearlyOf({ spWeeklyAmount: WEEK, statePension: YEAR })).toMatchObject({ yearly: YEAR, from: 'yearly', differs: false });
    expect(spYearlyOf({ spWeeklyAmount: WEEK, statePension: 0 })).toMatchObject({ yearly: YEAR, from: 'weekly', differs: false });
    expect(spYearlyOf({ statePension: 12000 })).toMatchObject({ yearly: 12000, from: 'yearly', differs: false });
    expect(spYearlyOf({})).toMatchObject({ yearly: 0, from: 'none' });
  });

  it('a weekly figure with no yearly one (Jo): the runs count it from its day, as Settings says', () => {
    const plan = planOf({ ...NO_DATE, statePension: 0 });
    const s = settingsOf(plan);
    const cfg = at(NOW, () => simulationConfigFromSettings({}, s, NOW));
    expect(cfg.spWeeklyAmount * 52).toBeCloseTo(YEAR, 6);
    expect(engineOf(plan).spAnnual).toBeCloseTo(YEAR, 6);
    expect(statePensionOf(plan, { now: NOW }).year).toBe(YEAR);
    expect(text(spLineHtml(plan, { now: NOW }))).toContain('£11,973 a year');
    expect(spFor(s, NOW).annual).toBeCloseTo(YEAR, 6);
    const t = deriveTiming(s, NOW);
    expect(Math.round(guaranteedAtYear(s, t, t.shapeAgeNow, 6, NOW))).toBe(Math.round(guaranteedAtYear({ ...s, statePension: YEAR }, t, t.shapeAgeNow, 6, NOW)));
  });

  it('a weekly figure that does not make the yearly one (Jo, £12,000 saved): every figure is the yearly one, and Settings says so', () => {
    const plan = planOf({ ...NO_DATE, statePension: 12000 });
    const s = settingsOf(plan);
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.year, sp.week, sp.differs, sp.weekYear]).toEqual([12000, WEEK, true, YEAR]);
    const line = text(spLineHtml(plan, { now: NOW })).replace(/ ([,.])/g, '$1');   // (a marked figure's tag leaves a space)
    expect(line).toContain('State Pension: £12,000 a year before tax');
    expect(line).toContain('Your weekly figure, £230.25, makes £11,973 a year, but the plan counts the yearly figure saved with it, £12,000.');
    expect(line).not.toContain('That is £230.25 a week');
    expect(engineOf(plan).spAnnual).toBeCloseTo(12000, 6);
    expect(lifeLineOf(plan, s).words).toContain('£12,000 a year');
  });

  it('a saver’s reading counts the one amount too (Sam, £12,000 saved beside £230.25 a week)', () => {
    const r = saverInputsOf(planOf({ ...SAM, statePension: 12000 }), { today: '2026-12-16' });
    expect(r.ok).not.toBe(false);
    expect(r.inputs.you.statePension).toEqual({ kind: 'forecast', yearly: 12000 });
  });

  it('already being paid before a plan that starts later (Kim): the runs and the plan document count it, a weekly figure alone too', () => {
    for (const o of [KIM_LATER, { ...KIM_LATER, statePension: 0 }]) {
      const s = settingsOf(planOf(o));
      const cfg = at(NOW, () => simulationConfigFromSettings({}, s, NOW));
      expect(cfg.statePension, String(o.statePension)).toBeCloseTo(YEAR, 6);
      const L = shapeLayersFromSettings(s, deriveTiming(s, NOW), { now: NOW });
      expect(L.sp, String(o.statePension)).toMatchObject({ fromAge: 70, firstYearRatio: 1 });
      expect(L.sp.annual).toBeCloseTo(YEAR, 6);
    }
  });
});
