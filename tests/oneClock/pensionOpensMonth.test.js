/**
 * (7.39.0) One clock, in months, for when a pension opens. Made-up people only.
 *
 * A pension can pay from the person's birthday at their minimum pension age (55 when reached before 6 April 2028, else 57). In
 * the month grid the first month it pays is the month the birthday falls in, whatever its day: that month's money can be taken
 * on or after the birthday. A person at the age today has an open pension today. Until now the plans waited for the first tax
 * year that STARTED with the person at the age, up to twelve months later than the law.
 *
 *  a. Kim, 57 today, nothing outside the pension: no closed months; the quick question gives an amount, and the Stress tester,
 *     From here, the Review and the quick question give one count.
 *  b. Sam, 52, birthday 1 August (55 on 1 August 2029, after 6 April 2028, so 57): 57 on 1 August 2031, so the plan takes
 *     from the pension from August 2031. £108,000 in an ISA pays the 56 months before then (December 2026 to July 2031) but not
 *     the 64 months to April 2032 the old reading closed: nothing is short, on any page. (On the code before this change every
 *     future fell short.)
 *  c. Sam with £97,094 in the ISA: short in 2031/32, by hand.
 *  d. Alex from the stop (tests/helpers/alexFromStop.js): still none of 60; the sentence names the month.
 *  e. 50 today with £250,000 and nothing outside the pension, starting at 57 in the month of the birthday: the quick question
 *     and the planner give one count, and it is not "none" (the month the birthday falls in pays).
 * b and c are run twice: the birthday on the 1st, and on the 20th (the birthday month itself pays).
 */
import { describe, it, expect } from 'vitest';
import { getStressSettings, createSimulationConfigFromSettings } from '../../src/storage/StressRepository.js';
import { planFromSettings, stressTestStrategy } from '../../src/strategies/stressTest.js';
import { deriveTiming } from '../../src/services/PlanTiming.js';
import { fromHereOf } from '../../src/services/FromHere.js';
import { oneAnswer } from '../../src/services/OneAnswer.js';
import { closedYearsWords, closedShortYearsOf, pensionLockOf } from '../../src/services/PensionLock.js';
import { inShortOf, closedNowWords } from '../../src/services/Review.js';
import { answerC } from '../v7/c/invariants.js';
import { answerD } from '../v7/d/_d.js';
import { keptPlansOf } from '../../src/answers/keep/keptPlan.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { planFor } from '../../src/answers/plan/lastsRun.js';
import { dateOf } from '../../src/answers/plan/dates.js';
import { alexStopPlan, ALEX_STOP_OPEN } from '../helpers/alexFromStop.js';
import { buildPlanDocument } from '../../src/services/PlanDocument.js';
import { yearTablesOf, ASSUMED_PRICES } from '../../src/reading/yearTable.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const RUNS = 40;
const samOf = (o = {}) => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 52, currentAgeAsOf: '2026-12-13', spStartDate: '1 August 2041', spWeeklyAmount: 230, statePension: 11960,
    retired: true, duration: 43, baseSalary: 24000, isaBalance: 108000, equityMin: 280000, bondMin: 90000, cashTarget: 30000, ...o };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
};
const planOf = (s) => planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
const run = (p, n = RUNS) => stressTestStrategy('pots-and-valves', { ...p, mcRuns: n, stride: 12 });
const reviewLine = (d) => inShortOf({ lasts: d, phase: 'drawing' }).find((x) => x.id === 'lasts').text;

for (const day of ['1', '20']) {
describe('b. a birthday in the middle of a tax year, the months before it paid from the ISA (born on the ' + day + ')', () => {
  const s = samOf({ spStartDate: day + ' August 2041' });
  const p = planOf(s);
  const r = run(p);
  const d = fromHereOf(r, p);
  it('nothing is short: the Stress tester, From here and the Review count the way\'s own futures', () => {
    expect(closedShortYearsOf(p.pensionLock)).toEqual([]);
    expect(r.futuresMc && r.futuresMc.afterOpen).toBeUndefined();
    expect(r.ruinLabel).toBeUndefined();
    expect(r.ruin.mc).toBeLessThan(100);
    const a = oneAnswer(r, p);
    expect(a.share).toBeGreaterThan(0);
    expect(d.full).toBeGreaterThan(0);
    expect(d.full).toBe(Math.round(a.share * RUNS));
    expect(d.closedShort).toBeNull();
    expect(closedNowWords(d)).toBe('');
    expect(reviewLine(d)).not.toMatch(/before your pension opens/);
  });
  it('the plan holds the pension shut until August 2031: four months of 2026/27, four whole years, four months of 2031/32, all paid', () => {
    const L = p.pensionLock;
    expect(L.opensOn).toEqual({ year: 2031, month: 7 });
    expect([L.opensTaxYear, L.closedMonths, L.years]).toEqual([2031, 64, 6]);
    expect(L.months).toEqual([4, 12, 12, 12, 12, 4]);
    expect(L.unpaid.every((v) => v === 0)).toBe(true);
    expect(p.pnvCfg.pensionLockedMonths).toBe(64);   // from April 2026: the run's December to March are months 8 to 11
    expect(closedYearsWords(L)).toBe('You can take money from your pension from 57. This plan takes it from August 2031, the month you reach 57; until then your ISA and savings pay.');
  });
});

describe('c. the ISA short for the months before the birthday (born on the ' + day + ')', () => {
  // By hand. £24,000 a year before tax is £21,714 after tax on the 2026/27 bands (£12,570 tax-free and 80% of the £11,430
  // above it), £1,809.50 a month. The ISA (tax-free) pays what the pension's pounds would leave after tax, in order:
  //   2026/27, December to March, 4 months: £21,714 × 4/12 = £7,238; the £8,000 before tax paid in full;
  //   2027/28 to 2030/31, 4 whole years:    £21,714 each, £86,856; £24,000 a year paid in full; £97,094 − £94,094 = £3,000 left;
  //   2031/32, April to July, 4 months:     £8,000 before tax; the £3,000 left pays £3,000 of it (below the tax-free
  //                                         allowance for those months), so £5,000 is not paid: £1,250 a month.
  const s = samOf({ isaBalance: 97094, spStartDate: day + ' August 2041' });
  const p = planOf(s);
  it('the year is short, its pounds by hand, and the one sentence names the tax year and the month', () => {
    const L = p.pensionLock;
    expect(L.paid.map((v) => Math.round(v * 100) / 100)).toEqual([8000, 24000, 24000, 24000, 24000, 3000]);
    expect(L.unpaid.map((v) => Math.round(v * 100) / 100)).toEqual([0, 0, 0, 0, 0, 5000]);
    expect(closedShortYearsOf(L).map((x) => x.y)).toEqual([5]);
    expect(closedYearsWords(L)).toBe('Before 57 your plan can’t take money from your pension, and your other savings run short: the tax year 2031/32 is not paid in full, by £1,250 a month on average. Your plan first takes from your pension in August 2031.');
  });
  it('every future falls short in 2031/32, on every page', () => {
    const r = run(p);
    expect(r.ruin.mc).toBe(100);
    expect(r.futuresMc.failYear.every((y) => y === 5)).toBe(true);
    const d = fromHereOf(r, p);
    expect([d.full, d.short]).toEqual([0, RUNS]);
    expect(oneAnswer(r, p).share).toBe(0);
    expect(reviewLine(d)).toMatch(/ in none of 40 futures, as none pays the years before your pension opens in full\.$/);
  });
});
}

describe('a. at the age today, nothing outside the pension', () => {
  // Kim, made up: 57 today (the quick questions take today as the birthday), £300,000 in a pension, nothing else
  const TODAY = '2026-12-13';
  const ENV = { today: TODAY, futures: RUNS, seed: 0, trace: false };
  it('no closed months on the plan the answers keep; the amount is a real one', () => {
    const c = answerC({ you: { age: 57, pot: 300000 } }, ENV);
    expect(c.levels.careful.monthly).toBeGreaterThan(500);
    const kept = keptPlansOf('c', c, ENV).yours;
    const now = dateOf(TODAY);
    const st = effectiveStressSettings(kept, { now });
    expect(pensionLockOf(st, { now })).toBeNull();
    const p = planFor(st, now);
    expect(p.pensionLock).toBeUndefined();
    expect(p.pnvCfg.pensionLockedMonths).toBeUndefined();
    expect(c.warnings.map((w) => w.id)).not.toContain('pension-locked');
  }, 120000);
  it('the Stress tester, From here, the Review and "Will it last?" give one count', () => {
    const q = answerD({ you: { age: 57, pot: 300000, taxFreeTaken: 'no' }, savings: 0, spend: { kind: 'amount', amount: 1400 }, endAge: 95 }, ENV);
    const kept = keptPlansOf('d', q, ENV).yours;
    const now = dateOf(TODAY);
    const p = planFor(effectiveStressSettings(kept, { now }), now);
    expect(p.pensionLock).toBeUndefined();
    const r = stressTestStrategy('pots-and-valves', { ...p, mcRuns: RUNS });
    const a = oneAnswer(r, p);
    const d = fromHereOf(r, p);
    expect(a.share).toBeGreaterThan(0);
    expect(q.chance.fixedAge).toBe(a.share);
    expect(d.full).toBe(Math.round(a.share * RUNS));
    expect(reviewLine(d)).toContain(' in ' + d.full + ' of 40 futures');
  }, 120000);
});

describe('d. Alex from the stop', () => {
  it('still none of 60, and the sentence names the month the plan first takes from the pension', () => {
    const plan = alexStopPlan();
    const p = planFor(effectiveStressSettings(plan, { now: ALEX_STOP_OPEN }), ALEX_STOP_OPEN);
    // 57 on 10 September 2031 (the day of the State Pension date): September 2031, the month of the birthday
    expect(p.pensionLock.opensOn).toEqual({ year: 2031, month: 8 });
    const r = stressTestStrategy('pots-and-valves', { ...p, mcRuns: 60 });
    const d = fromHereOf(r, p);
    expect([d.full, d.short, d.futures]).toEqual([0, 60, 60]);
    expect(closedYearsWords(p.pensionLock)).toMatch(/^Before 57 your plan can’t take money from your pension, and your other savings run short: the tax years 2028\/29 to 2031\/32 are not paid in full, by £[\d,]+ a month on average\. Your plan first takes from your pension in September 2031\.$/);
  }, 120000);
});

describe('e. starting at 57 in the month of the birthday, nothing outside the pension', () => {
  // made up: 50 on 30 September 2026 (the quick questions take today as the birthday), £250,000 in a pension, nothing else,
  // the plan to start at 57: in September 2033, the month the birthday falls in, which is the month the pension opens
  const ENV = { today: '2026-09-30', futures: RUNS, seed: 0, trace: false };
  it('the quick question and the planner give one count, and it is not none', () => {
    const c = answerC({ you: { age: 50, pot: 250000 }, start: { kind: 'age', age: 57 } }, ENV);
    const kept = keptPlansOf('c', c, ENV).yours;
    const now = dateOf(ENV.today);
    const st = effectiveStressSettings(kept, { now });
    const p = planFor(st, now);
    expect(p.pensionLock).toBeUndefined();   // until this change: one month closed (September), so none of 40
    const r = stressTestStrategy('pots-and-valves', { ...p, mcRuns: RUNS });
    const a = oneAnswer(r, p), d = fromHereOf(r, p);
    expect(c.chance.fixedAge).toBe(a.share);
    expect(d.full).toBe(Math.round(a.share * RUNS));
    expect(d.full).toBeGreaterThan(0);
  }, 120000);
});

describe('B1. the year table (Drawdown) and the plan document\'s Year by year agree, year by year', () => {
  // Sam (b): the year table is a projection in pounds of each year (prices rising 2.5% a year), the document in today's money,
  // so the table's figures are read in today's money (÷ 1.025 a year). From the pension: the same in every year (nothing in the
  // years closed throughout; in 2031/32 the eight open months alone, £16,000; then £24,000). From the ISA in the closed
  // months: what the document's count spends (£7,238 for 2026/27's four months, £21,714 a year, £7,238 for 2031/32's four).
  // Nothing is not paid in either.
  for (const day of ['1', '20']) {
    it('Sam born on the ' + day + ' August: from the pension, from the ISA, and not paid, in every year', () => {
      const s = samOf({ spStartDate: day + ' August 2041' });
      const p = planOf(s);
      const r = run(p);
      const doc = buildPlanDocument({ settings: s, p, r, now: NOW });
      const t = yearTablesOf({ settings: s, strategyId: 'pots-and-valves', p, r, now: NOW });
      const L = p.pensionLock;
      for (let y = 0; y < 30; y++) {
        const d = doc.timeline[y], q = t.schedule[y], k = Math.pow(1 + ASSUMED_PRICES, y);
        const fromPot = d.closedPaid != null ? (d.closedPart ? Math.max(0, d.gross - d.sp - d.other - d.closedPaid - d.closedUnpaid) : 0) : Math.max(0, d.gross - d.sp - d.other);
        expect(Math.abs(q.pension / k - fromPot), 'from the pension, year ' + y).toBeLessThanOrEqual(2);
        if (y < L.years) expect(Math.abs(q.isa / k - L.spent[y]), 'from the ISA, year ' + y).toBeLessThanOrEqual(2);
        if (y < L.years) expect(d.closedUnpaid).toBe(0);
      }
      expect(doc.timeline[5]).toMatchObject({ taxYear: '2031/32', closedPart: true, closedPaid: 8000, closedUnpaid: 0 });
      expect(Math.round(t.schedule[5].pension / Math.pow(1 + ASSUMED_PRICES, 5))).toBe(16000);
      expect(t.schedule[4].pension).toBe(0);
    }, 120000);
  }
});
