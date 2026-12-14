/**
 * Each person's years in the household are their own plan's years (7.20.0). Until 7.20.0 a partner could sit years early or
 * late in "Your household": the household placed each plan by an offset rounded from the two ages (and at 0 for anyone retired),
 * so a retired plan written to start in a later tax year, beside a saver, had its State Pension and its income counted in the
 * wrong tax years, and the two tables said calendar years. Now each plan is placed at its own first tax year — the year its
 * own pages (LifeTimeline.lifeTimelineOf) count from — and every row says the tax year with each person's age in it.
 *
 * Made-up people: Jo, retired, a plan written to start next tax year; Lee, still saving, stopping at 62; Pat and Kim, both
 * drawing now, ten years apart.
 */
import { describe, it, expect } from 'vitest';
import { householdIncomeTimeline, startOffset } from '../src/services/HouseholdService.js';
import { householdDrawSplit } from '../src/services/HouseholdDraw.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { taxYearStartOf, deriveTiming } from '../src/services/PlanTiming.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';

const NOW = new Date(2026, 11, 12, 12);
/** A saved plan as the app reads it (brought up to date, as the plan source hands it in), its timing saved as the planner saves it. */
const plan = (id, settings) => {
  const p = upgradeScenario({ id, planDetails: { name: id }, stressTool: { settings: { configured: true, incomeShape: 'level', strategyId: 'pots-and-valves', spWeeklyAmount: 230.25, ...settings } } }, { now: NOW }).scenario;
  p.stressTool.settings.shapeAgeNow = deriveTiming(p.stressTool.settings, NOW).shapeAgeNow;
  return p;
};
const JO = plan('Jo', { retired: true, currentAge: 63, currentAgeAsOf: '2026-06-10', firstTaxYear: 2027, duration: 22, baseSalary: 30000, spStartDate: '2029-02-20', equityMin: 400000, bondMin: 100000, cashTarget: 20000, isaBalance: 10000 });
const LEE = plan('Lee', { retired: false, currentAge: 58, currentAgeAsOf: '2026-08-20', retireAge: 62, duration: 34, baseSalary: 18000, spStartDate: '2035-01-10', equityMin: 200000, bondMin: 60000, cashTarget: 10000, isaBalance: 5000 });
const PAT = plan('Pat', { retired: true, currentAge: 71, currentAgeAsOf: '2026-05-02', firstTaxYear: 2026, duration: 24, baseSalary: 26000, spStartDate: '2022-03-01', equityMin: 300000, bondMin: 90000, cashTarget: 15000, isaBalance: 0 });
const KIM = plan('Kim', { retired: true, currentAge: 61, currentAgeAsOf: '2026-09-15', firstTaxYear: 2026, duration: 34, baseSalary: 22000, spStartDate: '2032-09-15', equityMin: 150000, bondMin: 50000, cashTarget: 8000, isaBalance: 20000 });
const settingsOf = (p) => effectiveStressSettings(p, { now: NOW });
const thisY = taxYearStartOf(NOW);

/** From the person's own page (LifeTimeline): the first tax year with spending paid, its age, and the first with a State Pension. */
function ownYears(p) {
  const T = lifeTimelineOf(p, { now: NOW, settings: settingsOf(p) });
  expect(T.ok).not.toBe(false);
  const spend = T.years.find((y) => (+y.spending || 0) > 0);
  const sp = T.years.find((y) => (+y.statePension || 0) > 0);
  return { firstY: spend.Y, firstAge: spend.age, spY: sp ? sp.Y : null, spAge: sp ? sp.age : null, ageAt: (Y) => (T.years.find((y) => y.Y === Y) || {}).age };
}
/** From the household's year table: the same three, for side `k` ('A' or 'B'). */
function householdYears(rows, k) {
  const first = rows.find((r) => (+r['need' + k] || 0) > 0);
  const sp = rows.find((r) => (+r['sp' + k] || 0) > 0);
  return { firstY: first.taxYear, firstAge: first['age' + k], spY: sp ? sp.taxYear : null, spAge: sp ? sp['age' + k] : null };
}

describe('finding 22: a partner no longer sits years early or late in the household; each person\'s years are their own plan\'s', () => {
  for (const [a, b] of [[JO, LEE], [LEE, JO], [PAT, KIM], [KIM, PAT], [JO, PAT]]) {
    it(`${a.id} beside ${b.id}: the first tax year each is paid, their age in it, and their State Pension year are their own page's`, () => {
      const rows = householdIncomeTimeline(settingsOf(a), settingsOf(b), 40, NOW);
      for (const [p, k] of [[a, 'A'], [b, 'B']]) {
        const own = ownYears(p), hh = householdYears(rows, k);
        expect(hh.firstY, `${p.id}: first year paid`).toBe(own.firstY);
        expect(hh.firstAge, `${p.id}: age in it`).toBe(own.firstAge);
        expect(hh.spY, `${p.id}: first State Pension year`).toBe(own.spY);
        expect(hh.spAge, `${p.id}: age then`).toBe(own.spAge);
        // every row's age is the person's own page's age in that tax year
        for (const r of rows) if (own.ageAt(r.taxYear) != null) expect(r['age' + k], `${p.id} in ${r.taxYear}`).toBe(own.ageAt(r.taxYear));
      }
    });
  }

  it('the offset is the tax years from this one to the plan\'s own first tax year, whoever is older and whether retired or not', () => {
    // a retired plan written to start later is read from this tax year by its own pages (PlanReading laterDraftOf); either way the household follows
    expect(startOffset(settingsOf(JO), NOW)).toBe(deriveTiming(settingsOf(JO), NOW).firstTaxYear - thisY);
    expect(startOffset(settingsOf(PAT), NOW)).toBe(0);
    expect(startOffset(settingsOf(LEE), NOW)).toBeGreaterThan(0);
  });

  it('who draws what draws nothing for a plan before its first year, and its rows carry each person\'s own age', () => {
    const split = householdDrawSplit({ settings: settingsOf(JO), name: 'Jo' }, { settings: settingsOf(LEE), name: 'Lee' }, { now: NOW });
    const jo = ownYears(JO);
    const firstJo = split.rows.find((r) => r.activeA);
    expect(thisY + firstJo.year).toBe(jo.firstY);
    expect(firstJo.ageA).toBe(jo.firstAge);
    for (const r of split.rows.filter((x) => !x.activeA)) expect(r.own.drawA + r.together.drawA).toBe(0);
  });

  it('swapping which plan is "this plan" gives the same years for each person', () => {
    const ab = householdIncomeTimeline(settingsOf(JO), settingsOf(LEE), 40, NOW), ba = householdIncomeTimeline(settingsOf(LEE), settingsOf(JO), 40, NOW);
    for (let i = 0; i < ab.length; i++) {
      expect([ab[i].taxYear, ab[i].ageA, ab[i].ageB, Math.round(ab[i].needA), Math.round(ab[i].spA)]).toEqual([ba[i].taxYear, ba[i].ageB, ba[i].ageA, Math.round(ba[i].needB), Math.round(ba[i].spB)]);
    }
  });
});

describe('the State Pension\'s first year in the household is its own page\'s share of that year (walk of the built planner, 7.20.0)', () => {
  // Lee's State Pension starts late in a tax year: the household counted the whole year, the own page the months paid
  const LEE2 = plan('Lee2', { retired: true, currentAge: 62, currentAgeAsOf: '2026-02-11', firstTaxYear: 2026, duration: 33, baseSalary: 22000, spStartDate: '2031-02-11', equityMin: 250000, bondMin: 80000, cashTarget: 15000, isaBalance: 20000 });
  it('each year\'s State Pension in the year table equals the person\'s own page, the first year too', () => {
    const rows = householdIncomeTimeline(settingsOf(PAT), settingsOf(LEE2), 40, NOW);
    const T = lifeTimelineOf(LEE2, { now: NOW, settings: settingsOf(LEE2) });
    const first = T.years.find((y) => (+y.statePension || 0) > 0);
    expect(first.statePension).toBeLessThan(T.years.find((y) => y.Y === first.Y + 1).statePension);   // a part year
    for (const y of T.years.slice(0, 12)) {
      const r = rows.find((x) => x.taxYear === y.Y);
      if (r) expect(Math.round(r.spB), `in ${y.Y}`).toBe(Math.round(+y.statePension || 0));
    }
  });
});
