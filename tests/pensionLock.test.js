/**
 * No pension draw before the minimum pension age (7.4.1, services/PensionLock.js). A defined-contribution pension cannot
 * be drawn in a plan year its holder is younger than their access age (55, or 57 for anyone not 55 by 6 April 2028: the one
 * rule, services/PensionAge.js). Every engine that draws a pension year by year leaves it untouched in those years and pays
 * them from the money outside it; what that money cannot pay is income cut, and the plan says by how much.
 *
 * Fictional people only: Alex stopped work at 50, Sam is the partner. Every figure here is made up for the test.
 */
import { otherIn, monthsOf } from '../src/services/PaidYear.js';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PENSION_ACCESS, accessAgeOn } from '../src/services/PensionAge.js';
import { pensionLockOf, payClosedYears, closedYearsWords, closedYearsShort, pensionPotOf } from '../src/services/PensionLock.js';
import { accessAgeOf, earlyPensionDrawOf, earlyPensionDrawWords, ageOnDate, pensionOpensOf, pensionOpensSentence } from '../src/services/PlanTiming.js';
import { pensionOpensSentence as opensSentence } from '../src/services/PensionAge.js';
import { RULES } from '../src/answers/shared/rules.js';
import { ACCUMULATION_RULES } from '../src/services/AccumulationEngine.js';
import { PENSION_AGE_CHANGE, householdDrawSplit, personProfile } from '../src/services/HouseholdDraw.js';
import { planDrawdown } from '../src/services/DrawdownStrategy.js';
import { simulationConfigFromSettings } from '../src/services/SimulationConfig.js';
import { simulate } from '../src/services/SimulationEngine.js';
import { planFromSettings, stressTestStrategy, pensionLockForSettings, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { deriveCompareConfigs } from '../src/strategies/compareRunner.js';
import { getRtr, getCpi, annualNominal } from '../src/strategies/ladderEngine.js';
import { generateDrawdownSchedule } from '../src/services/DrawdownService.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';
import { getTaxYearFromDate } from '../src/services/legacyDecision.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { verdictOf } from '../src/answers/plan/lasts.js';
import { closedOf } from '../src/answers/plan/lastsRun.js';
import { LASTS } from '../src/v7/copy/lasts.js';
import { HOME } from '../src/v7/copy/home.js';
import { bannedHits } from './helpers/plainWords.js';
import { fastEligible } from '../src/answers/shared/fastEngine.js';
import { oneAnswer } from '../src/services/OneAnswer.js';
import { seedDecisionFromStress, planOfRecordFor } from '../src/services/PlanCommit.js';
import { pensionAccessOf } from '../src/answers/plan/home.js';
import { wizardDataFrom, isaCalcFor, settleTopUp, setUpConfigOf, breakdownFor, topUpStart } from '../src/services/TaxYearSetUp.js';

const PLANS = join(process.cwd(), 'tests', 'fixtures', 'plans');
const read = (name) => JSON.parse(readFileSync(join(PLANS, name + '.json'), 'utf8'));
const NOW = new Date(2026, 10, 6, 12);   // 6 November 2026: tax year 2026/27
const SCOPES = ['all', 'first', 'retired'];   // the plan's screens (checkScreen scopesFor), for a person who has stopped work
const fill = (text, slots) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in slots && slots[k] != null ? String(slots[k]) : m));

/**
 * Alex: 50 on 1 June 2026, stopped work that month, the plan running from this tax year. Built on the corpus's own complete
 * Stress settings (fixture 02, a fictional plan) so every engine has every field it reads; only the person and pots differ.
 */
const ALEX = Object.freeze({
  ...read('02-pnv-draft').stressTool.settings,
  currentAge: 50, currentAgeAsOf: '2026-06-01', retired: true, stoppedWork: '2026-06', firstTaxYear: 2026, shapeAgeNow: 51,
  spStartDate: '1 June 2044', spWeeklyAmount: 230, incomeShape: 'level', incomeSteps: [], targetSchedule: null,
  baseSalary: 30000, equityMin: 300000, bondMin: 150000, cashTarget: 40000, isaBalance: 150000, duration: 40, strategyParams: {}
});
const alex = (over = {}) => ({ ...ALEX, ...over });
/** A tax year's age as the lock reads it (7.4.1 review): on its first day, 6 April. */
// (7.36.0, one date) every tax year read on its 6 April, the one we are in too (PlanTiming.pensionOpensOf)
const ageOnStart = (s, Y, now = NOW) => ageOnDate(s, new Date(Y, 3, 6), now);
/** The closed years from 2026 by that reading: every year that starts with them under their access age. */
const closedFrom2026 = (s) => { const a = accessAgeOf(s, NOW); let n = 0; while (ageOnStart(s, 2026 + n) < a) n++; return n; };
const planOf = (s, now = NOW) => planFromSettings(s, simulationConfigFromSettings({}, s, now), { now, startAge: +s.shapeAgeNow || 57 });

describe('the one rule', () => {
  it('lives in one place: the answers, the saving years and the household read it', () => {
    expect(PENSION_ACCESS).toEqual({ before: 55, from: 57, changesOn: '2028-04-06' });
    expect(RULES.pensionAccess).toBe(PENSION_ACCESS);
    expect(ACCUMULATION_RULES.NMPA_NEW).toBe(PENSION_ACCESS.from);
    expect(ACCUMULATION_RULES.NMPA_CHANGE_DATE).toBe(PENSION_ACCESS.changesOn);
    expect(PENSION_AGE_CHANGE).toBe(PENSION_ACCESS.changesOn);
    expect(accessAgeOn('2028-04-05')).toBe(55);
    expect(accessAgeOn('2028-04-06')).toBe(57);
  });
  it('a person’s own access age: 55 when they are 55 on 5 April 2028, 57 for anyone reaching 55 on or after 6 April 2028', () => {
    // a birthday on 5 April (no State Pension date: the day the age was given is the birthday)
    expect(accessAgeOf({ currentAge: 53, currentAgeAsOf: '2026-04-05' }, NOW)).toBe(55);
    // a birthday on 6 April: 55 on 6 April 2028, the first day of the new rule
    expect(accessAgeOf({ currentAge: 53, currentAgeAsOf: '2026-04-06' }, NOW)).toBe(57);
    expect(accessAgeOf({ currentAge: 50, currentAgeAsOf: '2026-06-01' }, NOW)).toBe(57);
    expect(accessAgeOf({ currentAge: 61, currentAgeAsOf: '2026-06-01' }, NOW)).toBe(55);
    expect(accessAgeOf({}, NOW)).toBeNull();
  });
});

describe('pensionLockOf: the closed years of one person’s plan', () => {
  it('Alex, 50 and stopped: closed until the month Alex reaches 57 (7.39.0: one clock in months)', () => {
    // 57 on 1 June 2033: June 2033 is the month Alex reaches 57, the third month (April 0) of 2033/34; until
    // 7.39.0 the whole tax year 2033/34 stayed closed (it started with Alex 56)
    const lock = pensionLockOf(ALEX, { now: NOW });
    expect(lock).toEqual({ accessAge: 57, closedMonths: 86, years: 8, fullYears: 7, fromTaxYear: 2026, opensTaxYear: 2033, opensMonth: 2, opensOn: { year: 2033, month: 5 } });
    expect(ageOnDate(ALEX, new Date(2033, 5, 1), NOW)).toBe(57);
    expect(ageOnDate(ALEX, new Date(2033, 4, 1), NOW)).toBe(56);
  });
  it('counted from the tax year a run starts in', () => {
    const lock = pensionLockOf(ALEX, { now: NOW, fromTaxYear: 2029 });
    expect(lock.fromTaxYear).toBe(2029);
    expect(lock.opensTaxYear).toBe(pensionLockOf(ALEX, { now: NOW }).opensTaxYear);
    expect(lock.closedMonths).toBe(86 - 36);
  });
  it('one turning 55 mid-plan: before 6 April 2028 the pension opens at 55, after it at 57', () => {
    const before = pensionLockOf(alex({ currentAge: 53, currentAgeAsOf: '2026-04-05', spStartDate: null }), { now: NOW });
    const after = pensionLockOf(alex({ currentAge: 53, currentAgeAsOf: '2026-04-06', spStartDate: null }), { now: NOW });
    expect(before.accessAge).toBe(55);
    expect(after.accessAge).toBe(57);
    // 55 on 5 April 2028: the month the birthday falls in, April 2028, pays (month 0 of 2028/29: the last tax year it is shut
    // is 2027/28)
    expect(before).toMatchObject({ closedMonths: 24, years: 2, opensTaxYear: 2028, opensMonth: 0, opensOn: { year: 2028, month: 3 } });
    // 55 on 6 April 2028, so 57 is theirs: 57 on 6 April 2030, the pension pays from April 2030
    expect(after).toMatchObject({ closedMonths: 48, years: 4, opensTaxYear: 2030, opensMonth: 0, opensOn: { year: 2030, month: 3 } });
  });
  it('birthday edges: the month the birthday falls in pays, whatever its day (7.39.0, round 3); a person at the age today is open today', () => {
    const at = (age, asOf, over = {}) => alex({ currentAge: age, currentAgeAsOf: asOf, spStartDate: null, ...over });
    // 54 now, 55 on 1 January 2027: closed until January, nine months of this tax year (until 7.39.0 the whole year)
    const jan = at(54, '2026-01-01');
    expect(pensionLockOf(jan, { now: NOW })).toEqual({ accessAge: 55, closedMonths: 9, years: 1, fullYears: 0, fromTaxYear: 2026, opensTaxYear: 2026, opensMonth: 9, opensOn: { year: 2027, month: 0 } });
    expect(simulationConfigFromSettings({}, jan, NOW).pensionLockedMonths).toBe(9);
    // 50 now, 57 on 1 March 2033: the pension pays from March 2033, the last month of 2032/33
    const mar = at(50, '2026-03-01');
    expect(pensionLockOf(mar, { now: NOW })).toMatchObject({ accessAge: 57, closedMonths: 83, years: 7, opensTaxYear: 2032, opensMonth: 11 });
    expect(simulationConfigFromSettings({}, mar, NOW).pensionLockedMonths).toBe(83);
    // born 5 April 1973: 55 on 5 April 2028, so 55 is theirs; the pension pays from April 2028, the month of the birthday
    expect(pensionLockOf(at(53, '2026-04-05'), { now: NOW })).toMatchObject({ accessAge: 55, opensTaxYear: 2028, opensMonth: 0 });
    // 55 on 20 January 2027: January pays (the money of that month can be taken on or after the birthday)
    expect(pensionLockOf(at(54, '2026-01-20'), { now: NOW })).toMatchObject({ accessAge: 55, closedMonths: 9, opensOn: { year: 2027, month: 0 } });
    // 55 since 1 October: open today, so nothing is closed (until 7.39.0 this tax year stayed closed)
    const oct = at(55, '2026-10-01');
    expect(pensionLockOf(oct, { now: NOW })).toBeNull();
    expect(simulationConfigFromSettings({}, oct, NOW).pensionLockedMonths).toBeUndefined();
    // the same person read in June, before the birthday: closed until October (the months gone today are not closed months)
    expect(pensionLockOf(oct, { now: new Date(2026, 5, 1, 12) })).toMatchObject({ closedMonths: 6, years: 1, opensTaxYear: 2026, opensMonth: 6 });
    // the same person's plan from 2025/26 (a run that replays it): all of it and this year until October
    expect(pensionLockOf(oct, { now: NOW, fromTaxYear: 2025 })).toMatchObject({ closedMonths: 18, years: 2, opensTaxYear: 2026 });
    // no birthday known (no date given, no State Pension date): the age today is the age now
    expect(pensionLockOf(alex({ currentAge: 57, currentAgeAsOf: null, spStartDate: null }), { now: NOW })).toBeNull();
    expect(pensionOpensOf(alex({ currentAge: 56, currentAgeAsOf: null, spStartDate: null }), 2026, NOW)).toMatchObject({ accessAge: 55, opensTaxYear: 2026, opensMonth: 0, closedMonths: 0 });
    // the words and the 7.4.0 fact read the same month
    expect(earlyPensionDrawOf(jan, NOW)).toEqual({ age: 55, taxYear: 2026, opensTaxYear: 2026, opensOn: { year: 2027, month: 0 } });
    expect(earlyPensionDrawOf(oct, NOW)).toBeNull();
  });
  it('null at or past the access age, with no pension, without an age, and for a plan with no age (legacy)', () => {
    expect(pensionLockOf(alex({ currentAge: 57 }), { now: NOW })).toBeNull();
    expect(pensionLockOf(alex({ currentAge: 62 }), { now: NOW })).toBeNull();
    expect(pensionLockOf(alex({ equityMin: 0, bondMin: 0, cashTarget: 0, diversifierStart: 0 }), { now: NOW })).toBeNull();
    expect(pensionLockOf(alex(), { now: NOW, pensionPot: 0 })).toBeNull();
    expect(pensionLockOf(alex({ currentAge: null }), { now: NOW })).toBeNull();
    expect(pensionLockOf({ equityMin: 100000 }, { now: NOW })).toBeNull();
  });
  it('a saver stopping at 52 is closed from the tax year they stop', () => {
    const saver = alex({ currentAge: 48, retired: false, retireAge: 52, stoppedWork: null, firstTaxYear: null });
    const lock = pensionLockOf(saver, { now: NOW });
    expect(lock.accessAge).toBe(57);
    // (7.39.0) the month they reach 57: 57 by its last day, 56 on the last day of the month before
    expect(ageOnDate(saver, new Date(lock.opensOn.year, lock.opensOn.month + 1, 0), NOW)).toBe(57);
    expect(ageOnDate(saver, new Date(lock.opensOn.year, lock.opensOn.month, 0), NOW)).toBe(56);
    expect(pensionLockOf({ ...saver, retireAge: 60 }, { now: NOW })).toBeNull();
  });
  it('a couple: each plan by its own holder (Alex closed, Sam at 61 not)', () => {
    const sam = alex({ currentAge: 61, currentAgeAsOf: '2026-03-01', spStartDate: '1 March 2032' });
    expect(pensionLockOf(ALEX, { now: NOW })).not.toBeNull();
    expect(pensionLockOf(sam, { now: NOW })).toBeNull();
    expect(planOf(ALEX).pensionLock).toBeTruthy();
    expect(planOf(sam).pensionLock).toBeUndefined();
  });
});

describe('payClosedYears and the words', () => {
  it('pays the years in order; a year the money cannot pay is cut to what it can', () => {
    expect(payClosedYears([10, 10, 10], 3, 25)).toEqual({ paid: [10, 10, 5], unpaid: [0, 0, 5], spent: [10, 10, 5], used: 25, left: 0 });
    expect(payClosedYears([10, 10], 2, 50)).toEqual({ paid: [10, 10], unpaid: [0, 0], spent: [10, 10], used: 20, left: 30 });
    // tax-free money pays only what the pension's pounds would have left after tax
    const r = payClosedYears([100, 100], 2, 150, { costOf: (y, g) => g * 0.8, grossFor: (y, m) => m / 0.8 });
    expect(r.paid).toEqual([100, 87.5]);
    expect(r.spent).toEqual([80, 70]);
  });
  it('enough: what the plan does; not enough: by about how much a year, and when', () => {
    // ruling G (20 Nov 2026): the law's age and the plan's first open year, both said; without that year, the age alone
    expect(closedYearsWords({ accessAge: 57, fromTaxYear: 2026, opensTaxYear: 2029, unpaid: [0, 0, 0] })).toBe('You can take money from your pension from 57. This plan takes it from April 2029, the first tax year you start at 57 or over; until then your ISA and savings pay.');
    expect(closedYearsWords({ accessAge: 57, fromTaxYear: 2026, unpaid: [0, 0, 0] })).toBe('Before 57, this plan pays you from your other savings, not your pension.');
    // (7.39.0) which tax years are not paid in full, by about how much a month, and when the plan first takes from the pension
    expect(closedYearsWords({ accessAge: 57, fromTaxYear: 2026, unpaid: [0, 12340, 30000] })).toBe('Before 57 your plan can’t take money from your pension, and your other savings run short: the tax years 2027/28 to 2028/29 are not paid in full, by £1,764 a month on average.');
    expect(closedYearsWords({ accessAge: 55, fromTaxYear: 2026, opensTaxYear: 2029, unpaid: [0, 0, 9000] })).toBe('Before 55 your plan can’t take money from your pension, and your other savings run short: the tax year 2028/29 is not paid in full, by £750 a month on average. Your plan first takes from your pension in 2029/30.');
    // (7.39.0) a year short by less than 1% of its need is paid, by the one measure the count reads (closedShortYearsOf)
    expect(closedYearsShort({ fromTaxYear: 2026, paid: [20000, 20000], unpaid: [0, 150] })).toBeNull();
    expect(closedYearsShort({ fromTaxYear: 2026, unpaid: [0, 0.5] })).toBeNull();
    expect(earlyPensionDrawWords({ age: 57, taxYear: 2026, opensTaxYear: 2030 })).toBe('You can take money from your pension from 57. This plan takes it from April 2030, the first tax year you start at 57 or over; until then your ISA and savings pay.');
  });
  it('the words pass the banned list in both apps', () => {
    for (const t of [HOME.pensionAccess, LASTS.pensionAccess, LASTS.pensionShort]) {
      expect(bannedHits(fill(t, { age: '57', date: 'April 2034', amount: '£12,300', years: '2027/28 to 2029/30', words: closedYearsWords({ accessAge: 57, fromTaxYear: 2026, opensTaxYear: 2028, unpaid: [0, 5000] }) }), SCOPES), t).toEqual([]);
    }
    expect(bannedHits(closedYearsWords({ accessAge: 57, fromTaxYear: 2026, unpaid: [0, 5000] }), SCOPES)).toEqual([]);
    expect(bannedHits(closedYearsWords({ accessAge: 57, fromTaxYear: 2026, opensTaxYear: 2028, unpaid: [0, 5000] }), SCOPES)).toEqual([]);
    expect(bannedHits(closedYearsWords({ accessAge: 57, fromTaxYear: 2026, opensTaxYear: 2028, unpaid: [0, 0] }), SCOPES)).toEqual([]);
    // ruling G: one builder; the V7 home's and Does it last?'s copy say exactly its sentence
    for (const t of [HOME.pensionAccess, LASTS.pensionAccess]) expect(fill(t, { age: '57', date: 'April 2034' })).toBe(pensionOpensSentence({ accessAge: 57, opensTaxYear: 2034 }));
  });
});

describe('Pots & Valves and Buckets: the engine takes nothing from the pension in a closed month', () => {
  const cfg = simulationConfigFromSettings({}, ALEX, NOW);
  // (7.39.0) in months: Alex's pension pays from June 2033, month 86 of the run
  const CM = pensionLockOf(ALEX, { now: NOW }).closedMonths;
  const returns = annualNominal(getRtr(), getCpi(), 600, 40);
  it('the config carries the closed months; a plan that can already draw carries none', () => {
    expect(CM).toBe(86);
    expect(cfg.pensionLockedMonths).toBe(CM);
    expect('pensionLockedMonths' in simulationConfigFromSettings({}, alex({ currentAge: 60 }), NOW)).toBe(false);
    expect(fastEligible({ ...cfg, pensionLockedMonths: 12 })).toBe(false);
  });
  it('no pension draw while closed; the ISA pays; the pension grows untouched', () => {
    const r = simulate({ ...cfg, years: 40, trace: true }, returns, 1);
    const open = simulate({ ...cfg, pensionLockedMonths: 0, years: 40, trace: true }, returns, 1);
    for (let m = 0; m < CM; m++) expect(r.trace[m].effectiveSipp, 'month ' + m).toBe(0);
    expect(r.trace[0].effectiveIsa).toBeGreaterThan(0);
    // the pension's pots at the month it opens: more than the run that drew from them all along
    const pots = (t) => t.equityStart + t.bondStart + t.cashStart;
    expect(pots(r.trace[CM])).toBeGreaterThan(pots(open.trace[CM]));
    expect(r.trace[CM].effectiveSipp).toBeGreaterThan(0);   // it opens, in June, partway through the tax year
  });
  it('0 closed months is the run it always was, to the bit', () => {
    const a = simulate({ ...cfg, pensionLockedMonths: undefined, years: 40 }, returns, 3);
    const b = simulate({ ...cfg, pensionLockedMonths: 0, years: 40 }, returns, 3);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
  it('the ISA runs out before the pension opens: the income is cut, never a run out', () => {
    const r = simulate({ ...cfg, isaBalance: 20000, years: 40, trace: true }, returns, 1);
    expect(r.failed).toBe(false);
    expect(r.cutYears).toBeGreaterThan(0);
    for (let m = 0; m < CM; m++) expect(r.trace[m].effectiveSipp).toBe(0);
  });
});

describe('the bought strategies buy nothing from the pension for the closed years', () => {
  it('the plan: the closed years’ need is other income paid from the ISA; the schedule is nothing in them', () => {
    const p = planOf(ALEX);
    const L = p.pensionLock.years;
    expect(p.pnvCfg.pensionLockedMonths).toBe(p.pensionLock.closedMonths);
    // (7.39.0) the years closed throughout buy nothing; 2033/34, open from June, buys its ten open months' part
    for (let y = 0; y < L - 1; y++) expect(p.targetSchedule[y]).toBe(0);
    expect(p.targetSchedule[L - 1]).toBeGreaterThan(0);
    expect(p.targetSchedule[L - 1]).toBeLessThan(p.targetSchedule[L]);
    expect(p.isa).toBeLessThan(ALEX.isaBalance);
    // paid and unpaid are the pounds of each closed year's closed months (7.12.0, services/PaidYear.js): year 0 is a part year;
    // 2033/34 is closed for April and May alone
    const months = Array.from({ length: L }, (_, y) => (y === L - 1 ? 2 : monthsOf(p, y)));
    expect(p.pensionLock.months).toEqual(months);
    expect(p.pensionLock.paid.every((v, y) => Math.abs(v + p.pensionLock.unpaid[y] - p.needByYear[y] * months[y] / 12) < 1e-6)).toBe(true);
  });
  it('enough other savings: every closed year paid in full; the words say what the plan does', () => {
    const rich = alex({ isaBalance: 400000 });
    const p = planOf(rich);
    expect(p.pensionLock.unpaid.every((v) => v === 0)).toBe(true);
    // (Alex's plan first takes from the pension in June 2033, the month Alex is 57)
    expect(closedYearsWords(pensionLockForSettings(rich, NOW))).toBe('You can take money from your pension from 57. This plan takes it from June 2033, the month you reach 57; until then your ISA and savings pay.');
    expect(closedOf(p)).toEqual({ age: 57, short: null });
  });
  it('not enough: the words say by about how much and when, in both apps', () => {
    const poor = alex({ isaBalance: 40000 });
    const lock = pensionLockForSettings(poor, NOW);
    const short = closedYearsShort(lock);
    expect(short).not.toBeNull();
    const words = closedYearsWords(lock);
    expect(words).toMatch(/^Before 57 your plan can’t take money from your pension, and your other savings run short: the tax years? \d{4}\/\d{2}( to \d{4}\/\d{2})? (is|are) not paid in full, by £[\d,]+ a month on average\. Your plan first takes from your pension in June 2033\.$/);
    // the classic run summary
    // (the summary reads the day it is handed — the page's — so it says what the run on that day does)
    expect(startSummaryHtml(poor, { now: NOW })).toContain(words);
    expect(startSummaryHtml(alex({ isaBalance: 400000 }), { now: NOW })).toContain('You can take money from your pension from 57. This plan takes it from June 2033, the month you reach 57; until then your ISA and savings pay.');
    expect(startSummaryHtml(alex({ currentAge: 60 }), { now: NOW })).not.toContain('pension-access');
    // the new app's answer
    const v = verdictOf({ strategyId: 'pots-and-valves', a: { share: 0.9, chancePct: 90, years: 40, typicalLeft: 1, badCaseLeft: 1, goodCaseLeft: 1, futures: 1000, histories: 900, histRanOutN: 0 }, closed: closedOf(planOf(poor)) }, { endAge: 90 });
    expect(fill(LASTS.pensionShort, v.closedShort)).toBe(words);   // (7.39.0) the one sentence, never a copy of it
  });
  it('each bought strategy: the closed years’ income is what the ISA pays, never a rung or the sleeve', () => {
    const p = { ...planOf(alex({ isaBalance: 60000, equityMin: 900000 })), mcRuns: 40 };
    // (7.39.0) the years closed throughout (2033/34, open from June, buys its open months like any open year)
    const L = p.pensionLock.years - 1;
    const configs = deriveCompareConfigs(p);
    expect(configs.ff.floorDraw(L + 1)).toBeGreaterThan(0);
    expect(configs.ff.closedYears).toBe(L);
    for (let k = 1; k <= L; k++) expect(configs.ff.floorDraw(k)).toBe(0);
    for (const id of ['ladder-and-ratchet', 'bridge-and-engine', 'floor-and-flex', 'floor-the-schedule', 'floor-to-age', 'full-il-gilt', 'gilt-rotation']) {
      const r = stressTestStrategy(id, p, configs);
      if (!r.affordable) continue;
      // what the ISA pays in each closed year's months (7.12.0, services/PaidYear.js otherIn): a part year 0 its months' share
      for (let y = 0; y < L; y++) expect(r.cones.income.p90[y], id + ' year ' + y).toBeCloseTo(otherIn(p, y), 6);
      if (r.plan && r.plan.years) for (const yr of r.plan.years.slice(0, L)) expect(yr.need, id).toBe(0);
    }
  });
  it('Floor & Flex: the sleeve pays no treats in a closed year', () => {
    const p = { ...planOf(alex({ equityMin: 900000 })), mcRuns: 20 };
    const L = p.pensionLock.years - 1;   // (7.39.0) the years closed throughout
    const r = stressTestStrategy('floor-and-flex', p);
    expect(r.signature.treatsCone.slice(0, L).every((b) => b.p90 === 0)).toBe(true);
    expect(r.signature.treatsCone[L].p50).toBeGreaterThan(0);
  });
  it('a plan whose holder can already draw is the plan it always was', () => {
    const p = planOf(alex({ currentAge: 60 }));
    expect(p.pensionLock).toBeUndefined();
    expect('pensionLockedMonths' in p.pnvCfg).toBe(false);
    expect(p.isa).toBe(ALEX.isaBalance);
  });
});

describe('the year-by-year table and the month', () => {
  it('the drawdown table draws nothing from the pension in a closed year; the ISA pays as far as it can', () => {
    const lk = pensionLockOf(ALEX, { now: NOW }), L = lk.fullYears;
    const rows = generateDrawdownSchedule(ALEX, 40, 0.025, NOW);
    for (let y = 0; y < L; y++) expect(rows[y].sippDraw, 'year ' + y).toBe(0);
    expect(rows[0].isaDraw).toBeGreaterThan(0);
    // (7.39.0) the year it opens in (June 2033, two months closed): the pension pays its ten open months alone
    expect(lk.closedMonths - 12 * L).toBe(2);
    expect(rows[L].sippDraw).toBeGreaterThan(0);
    expect(rows[L].sippDraw).toBeLessThan(rows[L + 1].sippDraw * 11 / 12);
    const poor = generateDrawdownSchedule(alex({ isaBalance: 10000 }), 40, 0.025, NOW);
    expect(poor[1].isaDraw + poor[0].isaDraw).toBeCloseTo(10000, 6);
    expect(poor[2].sippDraw).toBe(0);
  });
  it('the month: no pension draw before the access age; the ISA pays; a shortfall is said', () => {
    const raw = read('02-pnv-draft');
    Object.assign(raw.stressTool.settings, { currentAge: 50, currentAgeAsOf: '2026-06-01', stoppedWork: '2026-06', firstTaxYear: 2026, shapeAgeNow: 51, spStartDate: '1 June 2044' });
    Object.assign(raw.budgetTool.settings, { currentAge: 50, currentAgeAsOf: '2026-06-01' });   // the age the plan reads
    const plan = upgradeScenario(raw, { now: NOW }).scenario;
    const I = monthInputsOf(plan, { now: NOW });
    const taxYears = { [getTaxYearFromDate('2026-11')]: defaultTaxYearConfig() };
    const d = decideMonth(I, '2026-11', { equity: 400000, bond: 200000, cash: 60000, isa: 45000 }, { taxYears });
    expect(d.sippDraw).toBe(0);
    expect(d.isaDraw).toBeGreaterThan(0);
    expect(d.pensionClosed.accessAge).toBe(57);
    // (50 on 1 June 2026: 57 on 1 June 2033, so the plan takes from the pension from June 2033, the month Alex is 57)
    expect(d.alerts.some((a) => a.type === 'pension-closed' && a.message === 'You can take money from your pension from 57. This plan takes it from June 2033, the month you reach 57; until then your ISA and savings pay.')).toBe(true);
    const short = decideMonth(I, '2026-11', { equity: 400000, bond: 200000, cash: 60000, isa: 100 }, { taxYears });
    expect(short.sippDraw).toBe(0);
    expect(short.pensionClosed.shortMonthly).toBeGreaterThan(0);
    expect(short.alerts.find((a) => a.type === 'pension-closed').message).toMatch(/^Before 57 your plan can’t take money from your pension, and your other savings run short: this month is not paid in full, by £[\d,]+\. Your plan first takes from your pension in June 2033\.$/);   // (7.39.0) the one sentence, built in PensionLock
    // at the access age the month draws as it always did
    const raw60 = read('02-pnv-draft');
    const I60 = monthInputsOf(upgradeScenario(raw60, { now: NOW }).scenario, { now: NOW });
    const d60 = decideMonth(I60, '2026-11', { equity: 400000, bond: 200000, cash: 60000, isa: 45000 }, { taxYears });
    expect(d60.sippDraw).toBeGreaterThan(0);
    expect('pensionClosed' in d60).toBe(false);
  });
  it('the household split: a closed pension pays nothing, to its own plan or the other’s', () => {
    const sam = alex({ currentAge: 60, currentAgeAsOf: '2026-03-01', spStartDate: '1 March 2033', equityMin: 100000, bondMin: 50000, cashTarget: 10000, isaBalance: 20000 });
    const split = householdDrawSplit({ settings: ALEX, name: 'Alex' }, { settings: sam, name: 'Sam' }, { now: NOW, limit: { kind: 'none' } });
    const L = pensionLockOf(ALEX, { now: NOW }).fullYears;   // (7.39.0) the year it opens in pays its open months
    const closedRows = split.rows.filter((r) => r.activeA && r.year < L);
    expect(closedRows.length).toBeGreaterThan(0);
    for (const r of closedRows) { expect(r.own.drawA).toBe(0); expect(r.together.drawA).toBe(0); }
    expect(split.rows.some((r) => r.year >= L && r.together.drawA > 0)).toBe(true);
    // (7.39.0) the year it opens in (June 2033: April and May closed): Alex's row takes from his pension its ten open months'
    // share of what his plan draws in a year, worked at the year's rate (planDrawdown on the year's target, × 10/12), and the
    // split moves nothing more onto it that year
    const P = personProfile(ALEX, { now: NOW });
    const row = P.rows.find((r) => r.opening);
    expect(row).toMatchObject({ y: L, opening: { closedMonths: 2, opensOn: { year: 2033, month: 5 } } });
    expect(P.rows.filter((r) => r.opening)).toHaveLength(1);
    const R = split.rows.find((r) => r.year === row.c);
    const rate = planDrawdown({ targetGross: row.target, fixedIncome: row.fixed, pa: P.bands.pa, brl: P.bands.brl, hrl: P.bands.hrl, isaBalance: 0, strategy: P.isaStrategy, yearsUntilSp: row.yearsUntilSp, taxFreeFraction: row.f });
    expect(R.own.drawA).toBeCloseTo(rate.sippGross * 10 / 12, 6);
    expect(R.together.drawA).toBeLessThanOrEqual(R.own.drawA + 1e-6);
  });
});

describe('property: no engine ever draws a pension in a year its holder is under the access age', () => {
  const returns = annualNominal(getRtr(), getCpi(), 300, 45);
  const person = fc.record({
    age: fc.integer({ min: 40, max: 62 }),
    asOf: fc.constantFrom('2026-01-15', '2026-04-05', '2026-04-06', '2026-08-20'),
    isa: fc.integer({ min: 0, max: 300000 }),
    pot: fc.integer({ min: 50000, max: 1500000 }),
    want: fc.integer({ min: 10000, max: 60000 })
  });
  const settingsOf = (x) => alex({ currentAge: x.age, currentAgeAsOf: x.asOf, spStartDate: null, shapeAgeNow: null, isaBalance: x.isa, baseSalary: x.want, equityMin: x.pot * 0.6, bondMin: x.pot * 0.3, cashTarget: x.pot * 0.1, duration: 35 });
  it('Pots & Valves, the table and the bought plan (7.39.0: in months, to the month the birthday at the age falls in)', () => {
    fc.assert(fc.property(person, (x) => {
      const s = settingsOf(x);
      const access = accessAgeOf(s, NOW);
      expect(access === 55 || access === 57).toBe(true);
      const lock = pensionLockOf(s, { now: NOW });
      const CM = lock ? lock.closedMonths : 0;
      // the first month the pension pays ends with them at the age, and the month before it does not
      if (lock) {
        if (ageOnDate(s, new Date(lock.opensOn.year, lock.opensOn.month + 1, 0), NOW) < access) return false;
        if (ageOnDate(s, new Date(lock.opensOn.year, lock.opensOn.month, 0), NOW) >= access) return false;
      }
      const cfg = simulationConfigFromSettings({}, s, NOW);
      expect(cfg.pensionLockedMonths || 0).toBe(CM);
      const r = simulate({ ...cfg, years: 35, trace: true }, returns, 7);
      for (let m = 0; m < Math.min(CM, r.trace.length); m++) if (r.trace[m].effectiveSipp !== 0) return false;
      // the year-by-year table closes every tax year closed throughout; the year it opens in draws for its open months alone
      // (7.39.0, round 3: never more than that year's open share of the next year's draw)
      const rows = generateDrawdownSchedule(s, 35, 0.025, NOW);
      for (let y = 0; y < (lock ? lock.fullYears : 0); y++) if (rows[y].sippDraw !== 0) return false;
      if (lock && lock.years > lock.fullYears && rows[lock.fullYears + 1]) {
        const open = 1 - (lock.closedMonths - 12 * lock.fullYears) / 12;
        if (rows[lock.fullYears].sippDraw > open * rows[lock.fullYears + 1].sippDraw * 1.0001 + 1) return false;
      }
      const p = planOf(s);
      if (!lock) return p.pensionLock === undefined;
      for (let y = 0; y < p.pensionLock.years; y++) if (p.pensionLock.months[y] >= monthsOf(p, y) && (p.targetSchedule ? p.targetSchedule[y] : p.targetAnnual) !== 0) return false;
      return p.pensionLock.years === lock.years;
    }), { numRuns: 40 });
  });
});

describe('the pension the run starts from', () => {
  it('is its pots, the diversifiers sleeve included', () => {
    expect(pensionPotOf({ equityStart: 1, bondStart: 2, cashStart: 3, diversifierStart: 4 })).toBe(10);
    expect(pensionPotOf(null)).toBe(0);
  });
  it('earlyPensionDrawOf still says when the plan starts before the age (the fact the home shows)', () => {
    expect(earlyPensionDrawOf(ALEX, NOW)).toEqual({ age: 57, taxYear: 2026, opensTaxYear: 2033, opensOn: { year: 2033, month: 5 } });
    expect(Object.keys(STRATEGY_NAMES)).toHaveLength(9);
  });
});

describe('the review of 7.4.1: every engine and screen reads the closed years the same way', () => {
  it('the bought strategies count what the other savings cannot pay as income cut, as Pots & Valves does', () => {
    // no ISA and a pot that buys every later year: the years before 57 are paid by nothing
    const s = alex({ isaBalance: 0, equityMin: 600000, bondMin: 250000, cashTarget: 50000 });
    const p = { ...planOf(s), mcRuns: 30 };
    const L = p.pensionLock.years;
    expect(p.pensionLock.unpaid.slice(0, L).every((v) => v > 0)).toBe(true);
    const configs = deriveCompareConfigs(p);
    const ids = Object.keys(STRATEGY_NAMES);
    let checked = 0;
    for (const id of ids) {
      const r = stressTestStrategy(id, p, configs);
      if (!r.affordable) continue;
      checked++;
      const a = oneAnswer(r, p);
      expect(a.cuts, id).toBeTruthy();
      expect(a.cuts.cutN, id).toBe(a.cuts.futures);
      expect(a.cuts.typicalCutYears, id).toBeGreaterThanOrEqual(L - 1);   // (7.39.0) the years closed throughout; 2033/34 is closed for two months
      // the verdict shows them as it shows Pots & Valves' cuts
      expect(verdictOf({ strategyId: id, a, closed: closedOf(p) }, { endAge: 91 }).rows.some((row) => row.id === 'cuts.some'), id).toBe(true);
      if (id !== 'pots-and-valves' && id !== 'buckets-in-order' && r.futuresMc) {
        expect(r.futuresMc.failYear.every((fy) => fy === 0), id).toBe(true);
        expect(r.futuresMc.unpaid.every((u) => u == null || u >= p.pensionLock.unpaid[0]), id).toBe(true);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(7);
  });
  it('enough other savings, or a holder who can already draw: a bought strategy’s result is what it always was (no cut record)', () => {
    const rich = { ...planOf(alex({ isaBalance: 500000, equityMin: 600000 })), mcRuns: 20 };
    expect(rich.pensionLock.unpaid.every((v) => v === 0)).toBe(true);
    expect(stressTestStrategy('full-il-gilt', rich).cuts).toBeUndefined();
    const older = { ...planOf(alex({ currentAge: 60, isaBalance: 0 })), mcRuns: 20 };
    expect(stressTestStrategy('floor-and-flex', older).cuts).toBeUndefined();
  });
  it('the plan of record locked for a 50-year-old draws nothing from the pension in the closed years', () => {
    const seeded = seedDecisionFromStress(ALEX);
    expect(seeded.currentAge).toBeUndefined();   // the Decision settings carry no age: the record reads it from the Stress settings
    const L = pensionLockOf(ALEX, { now: NOW }).fullYears;   // (7.39.0) the year it opens in draws its open months
    const rec = planOfRecordFor(seeded, NOW, { stress: ALEX });
    for (let y = 0; y < L; y++) expect(rec.drawdown[y].sippDraw, 'year ' + y).toBe(0);
    expect(rec.drawdown[0].isaDraw).toBeGreaterThan(0);
    expect(rec.drawdown[L].sippDraw).toBeGreaterThan(0);
    // without the Stress settings (or for a holder who can draw) the record is the one it always was
    const before = planOfRecordFor(seeded, NOW);
    expect(before.drawdown[0].sippDraw).toBeGreaterThan(0);
    expect(JSON.stringify(planOfRecordFor(seeded, NOW, { stress: alex({ currentAge: 60 }) }))).toBe(JSON.stringify(before));
  });
  it('the drawdown table pays a closed year from the taxable account first, then the ISA', () => {
    const rows = generateDrawdownSchedule(alex({ isaBalance: 0, taxableStart: 300000 }), 40, 0.025, NOW);
    expect(rows[0].sippDraw).toBe(0);
    expect(rows[0].isaDraw).toBe(0);
    expect(rows[0].giaDraw).toBeGreaterThan(0);
    expect(rows[0].spendable).toBeCloseTo(rows[0].netIncome + rows[0].giaDraw, 6);
    const both = generateDrawdownSchedule(alex({ isaBalance: 50000, taxableStart: 20000 }), 40, 0.025, NOW);
    expect(both[0].giaDraw).toBeCloseTo(20000, 6);   // the taxable account is spent before the ISA is touched
    expect(both[0].isaDraw).toBeGreaterThan(0);
    // no taxable account: rows carry no giaDraw, as before
    expect('giaDraw' in generateDrawdownSchedule(ALEX, 40, 0.025, NOW)[0]).toBe(false);
  });
  it('the home says the shortfall when the other savings cannot pay the closed years, and what the plan does when they can', () => {
    const planWith = (over) => {
      const raw = read('02-pnv-draft');
      Object.assign(raw.stressTool.settings, { currentAge: 50, currentAgeAsOf: '2026-06-01', stoppedWork: '2026-06', firstTaxYear: 2026, shapeAgeNow: 51, spStartDate: '1 June 2044', ...over });
      Object.assign(raw.budgetTool.settings, { currentAge: 50, currentAgeAsOf: '2026-06-01' });
      return upgradeScenario(raw, { now: NOW }).scenario;
    };
    const short = pensionAccessOf(planWith({ isaBalance: 0, taxableStart: 0 }), null, NOW);
    expect(short.age).toBe('57');
    expect(short.short.amount).toMatch(/^£[\d,]+$/);
    expect(short.short.years).toMatch(/^\d{4}\/\d{2}( to \d{4}\/\d{2})?$/);
    expect(bannedHits(fill(HOME.pensionShort, { age: short.age, ...short.short }), SCOPES)).toEqual([]);
    const fine = pensionAccessOf(planWith({ isaBalance: 900000 }), null, NOW);
    expect(fine).toEqual({ age: '57', date: 'June 2033' });   // (the law's age and the month the plan first takes from the pension)
  });
  it('the month: the tax-free lump is never suggested while the pension is closed, and is suggested in the year it opens', () => {
    const raw = read('02-pnv-draft');
    Object.assign(raw.stressTool.settings, { currentAge: 50, currentAgeAsOf: '2026-06-01', stoppedWork: '2026-06', firstTaxYear: 2026, shapeAgeNow: 51, spStartDate: '1 June 2044' });
    Object.assign(raw.budgetTool.settings, { currentAge: 50, currentAgeAsOf: '2026-06-01' });
    const plan = upgradeScenario(raw, { now: NOW }).scenario;
    const I0 = monthInputsOf(plan, { now: NOW });
    const I = { ...I0, settings: { ...I0.settings, firstTaxYear: 2026, accessMethod: 'ufpls', ufplsThenPcls: true, ufplsYears: 2 } };
    const pots = { equity: 400000, bond: 200000, cash: 60000, isa: 45000 };
    const inYear = (ym) => decideMonth(I, ym, pots, { taxYears: { [getTaxYearFromDate(ym)]: defaultTaxYearConfig() }, history: [] });
    const switchYear = inYear('2028-05');   // plan year 2: the switch year, the pension still closed
    expect(switchYear.pensionClosed).toBeTruthy();
    expect(switchYear.pclsSuggestion).toBe(0);
    // (7.39.0) the first month the pension pays: the month of the 57th birthday
    const on = pensionLockOf(plan.stressTool.settings, { now: NOW }).opensOn;
    const open = inYear(on.year + '-' + String(on.month + 1).padStart(2, '0'));
    const before = inYear(on.year + '-' + String(on.month).padStart(2, '0'));
    expect(before.pensionClosed).toBeTruthy();
    expect('pensionClosed' in open).toBe(false);
    expect(open.pclsSuggestion).toBeGreaterThan(0);
  });
  it('the tax-year set-up plans nothing from the pension in a closed year; the savings pay it', () => {
    const settings = seedDecisionFromStress(ALEX);
    const ctxOf = (ym) => wizardDataFrom(ym, { settings, stressSettings: ALEX, existingConfig: defaultTaxYearConfig(), allTaxYears: {}, statePensionInfo: { amount: 0 }, now: NOW });
    const ctx = ctxOf('2026-11');
    expect(ctx.pensionClosed).toMatchObject({ accessAge: 57, opensTaxYear: 2033, opensOn: { year: 2033, month: 5 } });
    expect(ctx.pensionClosed.words).toBe('You can take money from your pension from 57. This plan takes it from June 2033, the month you reach 57; until then your ISA and savings pay.');
    const inputs = { pa: 12570, brl: 50270, hrl: 125140, cpi: 0.03, other: 0, grossIncomeToDate: 0, confirmedSalary: 30000, isaSavingsAllocation: null, isTaxEfficient: true };
    const calc = isaCalcFor(ctx, inputs);
    expect(calc.pensionClosed).toBe(true);
    expect(calc.isaNeeded).toBeGreaterThan(0);
    const settled = settleTopUp({ ...inputs, isaSavingsAllocation: Math.round(calc.isaNeeded) }, calc, null);
    expect(settled.taxEfficiencyChoice).toBe('efficient');
    const config = setUpConfigOf(ctx, { ...inputs, ...settled });
    expect(config.expectedMonthly.sipp.gross).toBe(0);
    expect(config.expectedMonthly.isa.net).toBeGreaterThan(0);
    // a year after the one it opens in is set up as every year always was
    const open = ctxOf('2034-04');
    expect('pensionClosed' in open).toBe(false);
    expect('pensionOpens' in open).toBe(false);
    expect(breakdownFor(open, { ...inputs, isaSavingsAllocation: 0 }).sipp.gross).toBeGreaterThan(0);
  });
  it('(7.39.0) the year the pension opens in, set up from April: the months before June from the savings, the months from it from the pension', () => {
    // By hand. Alex is 57 on 1 June 2033: 2033/34 set up in April has 12 payments to come, 2 before the pension opens (April
    // and May), 10 from June. £30,000 before tax, no other income, the 2026/27 bands (£12,570 tax-free, 20% to £50,270):
    //   the two closed months: £30,000 leaves £30,000 − 20% × £17,430 = £26,514 a year in the hand, × 2/12 = £4,419 from the
    //   ISA or savings (£2,209.50 a month); nothing from the pension;
    //   the ten open months: £30,000 is within the band, so no top-up: £2,500 a month from the pension; the tax on what the
    //   pension pays this tax year, £25,000: 20% × £12,430 = £2,486, £248.60 a month, so £2,251.40 a month after tax.
    const settings = seedDecisionFromStress(ALEX);
    const ctx = wizardDataFrom('2033-04', { settings, stressSettings: ALEX, existingConfig: defaultTaxYearConfig(), allTaxYears: {}, statePensionInfo: { amount: 0 }, now: NOW });
    expect('pensionClosed' in ctx).toBe(false);
    expect(ctx.pensionOpens).toMatchObject({ accessAge: 57, closedMonths: 2, opensOn: { year: 2033, month: 5 } });
    expect(ctx.pensionOpens.words).toBe('You can take money from your pension from 57. This plan takes it from June 2033, the month you reach 57; until then your ISA and savings pay.');
    const inputs = { pa: 12570, brl: 50270, hrl: 125140, cpi: 0.03, other: 0, grossIncomeToDate: 0, confirmedSalary: 30000, isaSavingsAllocation: null, isTaxEfficient: true };
    const calc = isaCalcFor(ctx, inputs);
    expect(calc.beforeOpening.months).toBe(2);
    expect(calc.beforeOpening.isaNeeded).toBeCloseTo(4419, 6);
    expect(calc.isaNeeded).toBeCloseTo(4419, 6);
    expect(topUpStart(calc)).toBe(4419);
    const settled = settleTopUp({ ...inputs, isaSavingsAllocation: 4419 }, calc, null);
    expect(settled).toMatchObject({ taxEfficiencyChoice: 'efficient', isaSavingsAllocation: 4419 });
    const b = breakdownFor(ctx, { ...inputs, ...settled });
    expect(b.beforeOpening).toMatchObject({ months: 2 });
    expect(b.beforeOpening.isa).toBeCloseTo(2209.5, 6);
    expect(b.sipp.gross).toBeCloseTo(2500, 6);
    expect(b.totalTax).toBeCloseTo(248.6, 6);
    expect(b.sipp.net).toBeCloseTo(2251.4, 6);
    expect(b.isa.net).toBeCloseTo(0, 6);
  });
  it('a slump while the pension is closed is no protection month, and no streak carries into the year it opens', () => {
    const cfg = simulationConfigFromSettings({}, ALEX, NOW);
    const L = pensionLockOf(ALEX, { now: NOW }).years;
    const crash = annualNominal(getRtr(), getCpi(), (1929 - 1871) * 12, 40);
    const r = simulate({ ...cfg, years: 40, trace: true }, crash, 1);
    for (let m = 0; m < L * 12; m++) expect(r.trace[m].inProtection, 'month ' + m).toBe(false);
    // the same slump with the pension open from the start is a protection episode: the gate is what keeps it out
    const open = simulate({ ...cfg, pensionLockedMonths: 0, years: 40, trace: true }, crash, 1);
    expect(open.trace.slice(0, L * 12).some((t) => t.inProtection)).toBe(true);
  });
});

describe('ruling G said of a partner (a couple\'s words from the two kept plans: their own plan\'s first open year)', () => {
  it('the law and their plan\'s first tax year, of them', () => {
    expect(opensSentence({ accessAge: 57, opensTaxYear: 2034, who: 'partner' })).toBe('Your partner can take money from their pension from 57. Their plan takes it from April 2034, the first tax year they start at 57 or over; until then the rest of the money pays.');
    expect(opensSentence({ accessAge: 57, opensTaxYear: 2034 })).toBe('You can take money from your pension from 57. This plan takes it from April 2034, the first tax year you start at 57 or over; until then your ISA and savings pay.');
  });
});
