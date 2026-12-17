/**
 * The State Pension starts at the right age, on the right day (F1c). Every person and figure here is made up.
 *
 *   1. One State Pension age per plan, one reader: every page and every test of one plan gives the same age and first day.
 *   2. An assumed State Pension follows the law for the person's age (the later age where their age alone straddles a step),
 *      and says so.
 *   3. An age the plan was given stands; lower than the law's, Settings and the Review say so once.
 *   4. With no date saved, the first year is counted from the day the plan's count of the person's age reaches it, never from
 *      6 April, and the words say that day and why.
 *   5. A saved date late in the tax year is counted from its day in every test path.
 *
 * Sam (25, saving) is made through the Saving answer and the app's own seed; Jo (63, drawing) and the others are Jo's plan
 * (tests/helpers/joOneAnswer.js) with the State Pension and ages put as each case needs.
 */
import { describe, it, expect } from 'vitest';
import { answerB } from './v7/b/_b.js';
import { buildPlanSeed } from '../src/answers/keep/planSeed.js';
import { seedToScenario } from '../src/services/PlanFromSeed.js';
import { joDraft, at, asRead } from './helpers/joOneAnswer.js';
import { statePensionOf, spLineHtml } from '../src/reading/statePension.js';
import { saverInputsOf } from '../src/answers/plan/saverInputs.js';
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
import { planOfRecordFor, seedDecisionFromStress } from '../src/services/PlanCommit.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const count = (hay, needle) => hay.split(needle).length - 1;
const key = (Y) => String(Y % 100).padStart(2, '0') + '/' + String((Y + 1) % 100).padStart(2, '0');

const MADE = '2026-12-16';
const NOW = new Date(2026, 11, 16, 12);

/** Sam, 25 when the plan was made, saving to stop at 58 with the full State Pension and no date saved for it. */
let samMade = null;
function samMadeOnce() {
  if (samMade) return copy(samMade);
  samMade = at(NOW, () => {
    const result = answerB({ household: 'single', you: { pot: 3000, age: 25, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 640 } }, stop: { age: 58 }, spend: { kind: 'amount', amount: 2200 }, endAge: 95 }, { today: MADE, futures: 40, seed: 0, detail: 'answer' });
    const seed = buildPlanSeed({ source: 'b', result, env: { today: MADE, appVersion: 'test' }, name: 'Sam', createdAt: MADE + 'T10:00:00.000Z' });
    const made = seedToScenario(seed, MADE).yours; made.id = 'SamStatePension';
    return made;
  });
  return copy(samMade);
}
/** Sam's plan with no date saved for the State Pension (one kept before dates were saved, or made in Settings). */
function samPlan(o = {}) {
  const made = samMadeOnce();
  const ss = made.stressTool.settings;
  delete ss.spStartDate;
  if (made.decisionTool && made.decisionTool.settings) { delete made.decisionTool.settings.spStartDate; delete made.decisionTool.settings.spWeeklyAmount; }
  Object.assign(ss, o);
  return at(NOW, () => asRead(made, NOW));
}

/** Jo's plan (63 on 10 September 2026, drawing from the tax year 2026/27), its State Pension put as each case needs. */
function joWith(o = {}, now = NOW) {
  const p = joDraft();
  Object.assign(p.stressTool.settings, o);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete p.stressTool.settings[k];
  // the age a person gave is kept on the Budget page too, and the newer of the two is read: both say the same here
  if ('currentAge' in o && p.budgetTool && p.budgetTool.settings) Object.assign(p.budgetTool.settings, { currentAge: o.currentAge, currentAgeAsOf: o.currentAgeAsOf });
  const ds = p.decisionTool.settings;
  if ('spStartDate' in o) { delete ds.spStartDate; delete ds.spWeeklyAmount; }
  return at(now, () => asRead(p, now));
}
// the weekly figure and the yearly one agree (230.25 × 52 = 11,973), as the planner keeps them
const JO_NO_DATE = { spStartDate: undefined, spWeeklyAmount: 230.25, statePension: 11973 };

const settingsOf = (plan, now = NOW) => effectiveStressSettings(plan, { now });
const engineOf = (plan, now = NOW) => at(now, () => enginePlanOf({ settings: settingsOf(plan, now), now: now.toISOString() }));

describe('1. one State Pension age per plan, one reader', () => {
  it('Sam: Settings, Saving, the Review, the life line, the plan document, the Stress tester, the tax-year set-up, the Decision tool and Household give one age and one first day', () => {
    const plan = samPlan();
    const s = settingsOf(plan);
    const sp = statePensionOf(plan, { now: NOW });
    const ages = {}, days = {};
    ages.settings = sp.startAge; days.settings = sp.day;
    // Saving: the answer reads the plan's own age, and says it
    const read = at(NOW, () => saverInputsOf(plan, { today: MADE, plans: [plan] }));
    ages.saving = read.env.statePensionAge && read.env.statePensionAge.years;
    // the Review
    const ctx = at(NOW, () => contextFor(plan, { now: NOW, plans: [plan] }));
    const rv = at(NOW, () => reviewBaseOf(plan, ctx, { settings: s }));
    ages.review = rv.sp.startAge;
    // the life line
    const tl = at(NOW, () => lifeTimelineOf(plan, { now: NOW, settings: s }));
    const mark = tl.marks.find((m) => m.kind === 'statePension');
    ages.lifeLine = mark.age;
    // the plan document's income floor
    const layers = shapeLayersFromSettings(s, deriveTiming(s, NOW), NOW);
    ages.planDocument = layers.sp && layers.sp.fromAge;
    // the Stress tester and every run (the test today and From here read the same engine plan)
    const p = engineOf(plan);
    ages.stressTester = p.startAge + p.spStartYear;
    // Household's reading of the plan
    const hh = spFor(s, NOW);
    ages.household = (+s.shapeAgeNow) + hh.startYear;
    // the tax-year set-up and the Decision tool: the day they count from
    const dec = spSettingsOfPlan(plan, { now: NOW });
    days.decisionTool = dec.spStartDate;
    const info = planStatePensionInfo(plan, {}, key(sp.taxYear), { now: NOW });
    ages.taxYearSetUp = info.ageDay && info.ageDay.age;

    expect(ages.settings).toBe(68);
    for (const [page, age] of Object.entries(ages)) expect(age, page).toBe(68);
    expect(days.settings).toBe('2069-12-16');
    for (const [page, day] of Object.entries(days)) expect(day, page).toBe('2069-12-16');
    // the runs count its first tax year from that day: the share of 2069/70 from 16 December
    const share = spTaxYearFirstRatio({ spStartDate: '2069-12-16', spWeeklyAmount: 230.25 });
    expect(share).toBeLessThan(0.5);
    expect(p.spFirstYearRatio).toBe(share);
    expect(hh.firstRatio).toBe(share);
  }, 120000);
});

describe('2. an assumed State Pension follows the law for the person’s age', () => {
  it('Sam (25 in December 2026): from 68, said so on Settings, the Review and the Saving answer; the runs start it at 68', () => {
    const plan = samPlan();
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.startAge, sp.lawAge, sp.ageFrom]).toEqual([68, 68, 'law']);
    const line = text(spLineHtml(plan, { now: NOW }));
    expect(line).toMatch(/from age 68 \(tax year \d{4}\/\d\d\), the State Pension age for your age as the law stands\./);
    const p = engineOf(plan);
    expect(p.startAge + p.spStartYear).toBe(68);
    const read = at(NOW, () => saverInputsOf(plan, { today: MADE, plans: [plan] }));
    const B = at(NOW, () => answerB(read.inputs, { ...read.env, today: MADE, futures: 40, seed: 0, detail: 'answer' }));
    expect(JSON.stringify(B)).toContain('68, the State Pension age for your age as the law stands');
  }, 120000);

  it('known by age alone, the later age where the years someone of that age could be born in straddle a step', () => {
    // 49 on 16 December 2026: born between 17 December 1976 and 16 December 1977, across 6 April 1977; the later age, 68
    const plan = joWith({ ...JO_NO_DATE, currentAge: 49, currentAgeAsOf: '2026-12-16', shapeAgeNow: 60, firstTaxYear: 2037, retired: false });
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.startAge, sp.ageFrom]).toEqual([68, 'law']);
    // 50 on 16 December 2026 (born by 16 December 1976): 67
    const older = joWith({ ...JO_NO_DATE, currentAge: 50, currentAgeAsOf: '2026-12-16', shapeAgeNow: 60, firstTaxYear: 2036, retired: false });
    expect(statePensionOf(older, { now: NOW }).startAge).toBe(67);
  });
});

describe('3. an age the plan was given stands; lower than the law’s, said once', () => {
  const SAID = 'Your plan counts your State Pension from 67. As the law stands, people your age get it from 68. You can change it in Settings.';
  it('Sam given 67: the runs keep 67; Settings and the Review say it once', () => {
    const made = samPlan();
    const start = +settingsOf(made).shapeAgeNow;
    const plan = samPlan({ statePensionYear: 67 - start });
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.startAge, sp.lawAge, sp.ageFrom, sp.lower]).toEqual([67, 68, 'typed', true]);
    expect(engineOf(plan).startAge + engineOf(plan).spStartYear).toBe(67);
    expect(count(text(spLineHtml(plan, { now: NOW })), SAID)).toBe(1);
    const s = settingsOf(plan);
    const ctx = at(NOW, () => contextFor(plan, { now: NOW, plans: [plan] }));
    const rv = at(NOW, () => reviewBaseOf(plan, ctx, { settings: s }));
    const timeline = at(NOW, () => lifeTimelineOf(plan, { now: NOW, settings: s }));
    const review = sectionsOf({ ...rv, timeline }).map((x) => text(x.html)).join(' ');
    expect(count(review, SAID)).toBe(1);
  }, 120000);

  it('an age at or above the law’s is not remarked on', () => {
    const start = +settingsOf(samPlan()).shapeAgeNow;
    const plan = samPlan({ statePensionYear: 69 - start });
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.startAge, sp.lower]).toEqual([69, false]);
    expect(text(spLineHtml(plan, { now: NOW }))).not.toMatch(/As the law stands, people your age/);
  }, 120000);
});

describe('4. with no date saved, the first year is counted from the day, never from 6 April', () => {
  // Jo is 63 on 10 September 2026; the law's age for her is 67, reached on 10 September 2030 by the plan's count
  it('Jo: the runs count the tax year 2030/31 from 10 September; every page says the day and why', () => {
    const plan = joWith(JO_NO_DATE);
    const sp = statePensionOf(plan, { now: NOW });
    expect([sp.startAge, sp.day, sp.dayFrom, sp.taxYear]).toEqual([67, '2030-09-10', 'age', 2030]);
    const share = spTaxYearFirstRatio({ spStartDate: '2030-09-10', spWeeklyAmount: 230.25 });
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
    const p = engineOf(plan);
    expect(p.spStartYear).toBe(4);
    expect(p.spFirstYearRatio).toBe(share);
    const n = at(NOW, () => planNeedOf(settingsOf(plan), simulationConfigFromSettings({}, settingsOf(plan), NOW), { startAge: 63, now: NOW }));
    expect(n.spFirstYearRatioTaxYear).toBe(share);
    // the words
    const line = text(spLineHtml(plan, { now: NOW }));
    expect(line).toContain('counted from 10 September 2030, the day your plan’s count of your age reaches 67. You can add the date on your forecast to count it from that day.');
    const info = planStatePensionInfo(plan, {}, '30/31', { now: NOW });
    const setUp = statePensionLine(info, '2031-01', 0, '30/31');
    expect(setUp).toContain('It is counted from 10 September 2030, the day your plan’s count of your age reaches 67.');
    const tl = at(NOW, () => lifeTimelineOf(plan, { now: NOW, settings: settingsOf(plan) }));
    expect(tl.marks.find((m) => m.kind === 'statePension').words).toMatch(/^Your State Pension starts at 67 \(10 September 2030\)/);
    for (const w of [line, setUp, tl.marks.find((m) => m.kind === 'statePension').words]) expect(w).not.toMatch(/6 April 2030/);
  });

  it('the Decision tool’s plan of record counts it from that day too: as if that day had been saved', () => {
    const porOf = (o) => {
      const plan = joWith(o);
      const s = settingsOf(plan);
      const ds = { ...plan.decisionTool.settings, ...seedDecisionFromStress(s, plan.decisionTool.settings) };
      return at(NOW, () => planOfRecordFor(ds, NOW, { stress: s })).drawdown;
    };
    const undated = porOf(JO_NO_DATE);
    expect(undated).toEqual(porOf({ spStartDate: '2030-09-10', spWeeklyAmount: 230.25 }));
    // and not as the whole tax year from 6 April
    expect(undated).not.toEqual(porOf({ spStartDate: '2030-04-06', spWeeklyAmount: 230.25 }));
  });
});

describe('5. a saved date late in the tax year is counted from its day in every test path', () => {
  // Jo's forecast date, 2 March 2030: a month of the tax year 2029/30
  const LATE = { spStartDate: '2 March 2030', spWeeklyAmount: 230.25 };
  const share = spTaxYearFirstRatio(LATE);
  it('the share is a month or so of the year', () => { expect(share).toBeGreaterThan(0); expect(share).toBeLessThan(0.15); });

  it('the stress test, the plan’s need, Household and the plan document count that share', () => {
    const plan = joWith(LATE);
    const s = settingsOf(plan);
    const p = engineOf(plan);
    expect([p.spStartYear, p.spFirstYearRatio]).toEqual([3, share]);
    const n = at(NOW, () => planNeedOf(s, simulationConfigFromSettings({}, s, NOW), { startAge: 63, now: NOW }));
    expect(n.spFirstYearRatioTaxYear).toBe(share);
    expect(spFor(s, NOW).firstRatio).toBe(share);
    expect(shapeLayersFromSettings(s, deriveTiming(s, NOW), NOW).sp.firstYearRatio).toBe(share);
  });

  it('From here and the test today, with years lived (seen from May 2028): the year it starts in still counts its share', () => {
    const LATER = new Date(2028, 4, 20, 12);
    const plan = joWith(LATE, LATER);
    const p = engineOf(plan, LATER);
    expect(p.spStartYear).toBe(1);
    expect(p.spFirstYearRatio).toBe(share);
  });

  it('the Saving answer’s drawing years read the plan’s own share', () => {
    const plan = samPlan({ spStartDate: '2069-03-02', spWeeklyAmount: 230.25 });
    const p = engineOf(plan);
    const s = spTaxYearFirstRatio({ spStartDate: '2069-03-02', spWeeklyAmount: 230.25 });
    expect(s).toBeLessThan(0.15);
    expect(p.spFirstYearRatio).toBe(s);
  }, 120000);
});
