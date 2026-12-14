/**
 * Four things left over from 7.20.0 on "Your household", each tested by what was wrong (7.21.0). Made-up people: Pat and Kim,
 * both drawing, plans begun this tax year; Alex and Sam.
 *  1. The household's year table counted a whole tax year in a plan's first year, where that plan's own page counts the
 *     months left ("2026/27 (4 months)"): a person's figures there now equal their own page's, read by the same reader.
 *  2. The full view showed no "Draw …'s pension faster" line when the comparison applied; the simple view did.
 *  3. "Who draws what, year by year" repeated long runs of identical rows; a run now folds into one row, the totals unchanged.
 *  4. "Your partner's plan begins in …" said "your partner" beside sentences that use the two names.
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';
import { householdDrawSplit } from '../src/services/HouseholdDraw.js';
import { householdYearsOf, splitView } from '../src/answers/plan/household.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveTiming, taxYearStartOf } from '../src/services/PlanTiming.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { splitSectionHtml, timelineSectionHtml } from '../src/ui/householdView.js';
import { householdStartWords } from '../src/services/PlanSeed.js';
import { HOUSEHOLD } from '../src/v7/copy/household.js';
import { parse } from '../src/ui/inlineHandlers.js';

const NOW = new Date(2026, 11, 14, 12);
const plan = (id, settings) => {
  const p = upgradeScenario({ id, planDetails: { name: id }, stressTool: { settings: { configured: true, incomeShape: 'level', strategyId: 'pots-and-valves', spWeeklyAmount: 230.25, accessMethod: 'drawdown', ...settings } } }, { now: NOW }).scenario;
  p.stressTool.settings.shapeAgeNow = deriveTiming(p.stressTool.settings, NOW).shapeAgeNow;
  return p;
};
const PAT = plan('Pat', { retired: true, currentAge: 71, currentAgeAsOf: '2026-05-02', firstTaxYear: 2026, duration: 24, baseSalary: 26000, spStartDate: '2022-03-01', equityMin: 300000, bondMin: 90000, cashTarget: 15000, isaBalance: 0 });
const KIM = plan('Kim', { retired: true, currentAge: 61, currentAgeAsOf: '2026-09-15', firstTaxYear: 2026, duration: 34, baseSalary: 22000, spStartDate: '2032-09-15', equityMin: 150000, bondMin: 50000, cashTarget: 8000, isaBalance: 20000 });
const ss = (p) => effectiveStressSettings(p, { now: NOW });
const text = (h) => new JSDOM('<body>' + h + '</body>').window.document.body.textContent.replace(/\s+/g, ' ').trim();

describe('1. the household counted a whole year in a plan\'s first year where its own page counts the months left', () => {
  it('each person\'s first-year figures in "Where the money comes from" are their own page\'s, for the months it counts', () => {
    const rows = householdIncomeTimeline(ss(PAT), ss(KIM), 30, NOW);
    const r0 = rows[0];
    expect(r0.taxYear).toBe(taxYearStartOf(NOW));
    for (const [p, k] of [[PAT, 'A'], [KIM, 'B']]) {
      const T = lifeTimelineOf(p, { now: NOW, settings: ss(p) });
      const own = T.years.find((y) => y.Y === r0.taxYear);
      expect(own.months, p.id + ': its own page counts the months left').toBeLessThan(12);
      expect(r0['months' + k], p.id).toBe(own.months);
      expect(r0['need' + k], p.id + ': what it needs that year').toBe(Math.round(own.spending));
      expect(r0['sp' + k], p.id + ': its State Pension that year').toBeCloseTo(own.statePension, 6);
      // a whole year after it, the whole year's figure
      const own1 = T.years.find((y) => y.Y === r0.taxYear + 1);
      expect(rows[1]['need' + k]).toBe(Math.round(own1.spending));
      expect(rows[1]['months' + k]).toBe(null);
    }
    // the row says so, in both views' words
    const y = householdYearsOf(rows, 2026)[0];
    expect(y.monthsA).toBe(String(r0.monthsA));
    expect(text(timelineSectionHtml(rows, 'Pat', 'Kim', 2026))).toContain(`${y.needA} (${r0.monthsA} months)`);
  });

  it('"Who draws what, year by year" says in words that its first year is counted as a whole year', () => {
    const split = householdDrawSplit({ settings: ss(PAT), name: 'Pat' }, { settings: ss(KIM), name: 'Kim' }, { now: NOW });
    const v = splitView(split, null, split.names, { dismissed: false, lockedNames: [] }, 'write');
    expect(v.years[0].part.map((x) => x.name)).toEqual(['Pat', 'Kim']);
    const html = splitSectionHtml({ split: { ...split, applies: true }, fig: null, mode: 'write' });
    expect(text(html)).toMatch(/counted here as a whole year, where the plan pages count only the months left; for Pat, \d+ months; for Kim, \d+ months/);
  });
});

const BANDS = { pa: 12570, brl: 50270, hrl: 125140 };
const A = { configured: true, retired: true, currentAge: 64, shapeAgeNow: 64, duration: 28, baseSalary: 64100, equityMin: 600000, bondMin: 250000, cashTarget: 60000, isaBalance: 0, other: 0, isaDrawdownStrategy: 'hold', dbAmount: 6100, dbStartYear: 0, statePension: 11973, statePensionYear: 3, accessMethod: 'drawdown', ...BANDS, strategyId: 'pots-and-valves' };
const B = { configured: true, retired: true, currentAge: 59, shapeAgeNow: 59, duration: 33, baseSalary: 0, equityMin: 125000, bondMin: 45000, cashTarget: 15000, isaBalance: 0, other: 0, isaDrawdownStrategy: 'hold', statePension: 11973, statePensionYear: 8, accessMethod: 'ufpls', ...BANDS, strategyId: 'pots-and-valves' };
const SPLIT = householdDrawSplit({ settings: A, name: 'Alex' }, { settings: B, name: 'Sam' }, { now: new Date('2026-10-17T10:00:00Z') });

describe('2. the full view showed no "Draw …\'s pension faster" line when the comparison applied', () => {
  it('splitSectionHtml says the simple view\'s line and has its button', () => {
    const split = { ...SPLIT, applies: true, limitDefaulted: true, fast: { saving: { year: SPLIT.saving.year + 5000, until: SPLIT.saving.until - 2000, whole: 0 }, goneAt: 61 } };
    const v = splitView(split, null, split.names, { dismissed: false, lockedNames: [] }, 'write');
    expect(v.fast).toBeTruthy();
    const S = HOUSEHOLD.split;
    const words = S.fast.replace('{small}', v.smallerName).replace('{more}', v.fast.more).replace('{until}', S.fastUntil[v.fast.until.kind].replace('{amount}', v.fast.until.amount))
      .replace('{small}', v.smallerName).replace('{untilAge}', v.untilAge).replace('{small}', v.smallerName).replace('{age}', v.fast.goneAt);
    const html = splitSectionHtml({ split, fig: null, mode: 'write' });
    expect(text(html)).toContain(words);
    expect(html).toContain('data-on-click="drawHouseholdFaster()"');
    // the page's handler grammar reads it
    const src = new JSDOM('<body>' + html + '</body>').window.document.getElementById('hhDrawFaster').getAttribute('data-on-click');
    expect(() => parse(src)).not.toThrow();
  });
});

describe('3. "Who draws what, year by year" repeated long runs of identical rows', () => {
  it('a run of years with the same figures is one row saying its first and last year and how many; the totals are the sum over every year', () => {
    const row = SPLIT.years.find((r) => r.activeA && r.activeB) || SPLIT.years[0];
    const years = Array.from({ length: 6 }, (_, i) => ({ ...row, monthsA: null, monthsB: null, year: i }));
    const split = { ...SPLIT, years, thisTaxYear: 2030 };
    const v = splitView(split, null, split.names, { dismissed: false, lockedNames: [] }, 'write');
    expect(v.years.length).toBe(1);
    expect(v.years[0]).toMatchObject({ folded: true, count: 6, year: '2030/31', to: '2035/36' });
    const money = (t) => +String(t).replace(/[£,−]/g, '') * (String(t).startsWith('−') ? -1 : 1);
    expect(money(v.yearsTotal.taxOwn)).toBe(6 * money(v.years[0].taxOwn));
    const t = text(splitSectionHtml({ split: { ...split, applies: true }, fig: null, mode: 'write' }));
    expect(t).toContain('2030/31 to 2035/36 (6 years, each the same)');
    expect(t).toContain('In all: every year added up');
  });
});

describe('4. "Your partner\'s plan begins in …" said "your partner" beside sentences that name the two', () => {
  it('with both plans named as people, the line names the person whose plan begins later', () => {
    const w = householdStartWords({ offset: 0, firstTaxYear: 2026 }, { offset: 2, firstTaxYear: 2028 }, { a: 'Alex', b: 'Sam' });
    expect(w).toMatch(/^Sam’s plan begins in 2028\/29, when Sam stops work\./);
    expect(w).not.toMatch(/your partner/i);
    expect(householdStartWords({ offset: 3, firstTaxYear: 2029 }, { offset: 0, firstTaxYear: 2026 }, { a: 'Alex', b: 'Sam' })).toMatch(/^Alex’s plan begins in 2029\/30/);
    // plans not named as people keep "you" and "your partner"
    expect(householdStartWords({ offset: 0, firstTaxYear: 2026 }, { offset: 2, firstTaxYear: 2028 })).toMatch(/^Your partner's plan begins/);
  });
});
