/**
 * (7.39.0) A year before the pension opens that is not paid is a year that falls short, in the count itself. Made-up people
 * only.
 *
 * Alex, made up: 52, read on 13 December 2026, his birthday on 1 March (the day of his State Pension date, 1 March 2041), stopped
 * work, £330,000 in a pension, £43,000 in an ISA, £22,400 a year before tax (£20,434 after tax on the 2026/27 bands: £12,570
 * tax-free and 80% of the £9,830 above it, £1,703 a month), to 95. The pension cannot be touched before 57: Alex is 57 on
 * 1 March 2031, so the plan first takes from it in March 2031, the last month of 2030/31 (7.39.0: one clock in months; until
 * then the whole of 2030/31 stayed closed). The run starts in December, so its first tax year has four months.
 *
 * By hand, the ISA (tax-free, so it pays the income after tax) pays the closed months in order:
 *   2026/27, 4 months:  £20,434 × 4/12 = £6,811.33 of it, the year's £7,466.67 before tax paid in full;
 *   2027/28:            £20,434, the year's £22,400 paid in full; £43,000 − £6,811.33 − £20,434 = £15,754.67 left;
 *   2028/29:            £15,754.67 after tax is £12,570 + (£15,754.67 − £12,570) / 0.8 = £16,550.83 before tax: £5,849.17 not paid;
 *   2029/30:            nothing: £22,400 not paid;
 *   2030/31, 11 months: nothing: £22,400 × 11/12 = £20,533.33 not paid (March is paid from the pension).
 * So £48,782.50 is not paid over 35 months: £1,394 a month on average (to the pound), in 2028/29 to 2030/31. Every future is
 * short from 2028/29 (run year 2), whatever its markets do: the count is 0 of every number of futures, on every page.
 */
import { describe, it, expect } from 'vitest';
import { getStressSettings, createSimulationConfigFromSettings } from '../src/storage/StressRepository.js';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { countSentenceOf, closedShortWords, shortTimingWords } from '../src/ui/fromHereView.js';
import { oneAnswer, planShortfallOf, weightedFailsOf } from '../src/services/OneAnswer.js';
import { closedYearsWords, closedShortYearsOf } from '../src/services/PensionLock.js';
import { inShortOf, closedNowWords } from '../src/services/Review.js';
import { monthAtWords } from '../src/ui/reviewView.js';
import { windfallUsedOf, planNeedOf } from '../src/services/PlanNeed.js';
import { planMonthOfYear } from '../src/reading/planMonth.js';
import { answerD } from './v7/d/_d.js';
import { keptPlansOf } from '../src/answers/keep/keptPlan.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { planFor } from '../src/answers/plan/lastsRun.js';
import { dateOf } from '../src/answers/plan/dates.js';
import { alexStopLocked, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const settingsOf = (o = {}) => {
  const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 52, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2041', spWeeklyAmount: 230, statePension: 11960,
    retired: true, duration: 43, baseSalary: 22400, isaBalance: 43000, equityMin: 250000, bondMin: 60000, cashTarget: 20000, ...o };
  return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
};
const planOf = (s) => planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
const ALEX = settingsOf();
const P = planOf(ALEX);
const RUNS = 40;
const run = (id, p = P) => stressTestStrategy(id, { ...p, mcRuns: RUNS, stride: 12 });

describe('the closed years, by hand', () => {
  it('what the ISA pays and leaves unpaid in each closed year, and the one sentence', () => {
    const L = P.pensionLock;
    expect(L.opensTaxYear).toBe(2030);
    expect(L.opensOn).toEqual({ year: 2031, month: 2 });
    expect(L.closedMonths).toBe(59);
    expect(L.months).toEqual([4, 12, 12, 12, 11]);
    expect(L.paid.map((v) => Math.round(v * 100) / 100)).toEqual([7466.67, 22400, 16550.83, 0, 0]);
    expect(L.unpaid.map((v) => Math.round(v * 100) / 100)).toEqual([0, 0, 5849.17, 22400, 20533.33]);
    expect(closedShortYearsOf(L).map((x) => x.y)).toEqual([2, 3, 4]);
    expect(closedYearsWords(L)).toBe('Before 57 your plan can’t take money from your pension, and your other savings run short: the tax years 2028/29 to 2030/31 are not paid in full, by £1,394 a month on average. Your plan first takes from your pension in March 2031.');
  });
});

describe('the count: no future pays in full when a year before the pension opens is short', () => {
  const r = run('pots-and-valves');
  it('Pots & Valves: every future falls short in 2028/29; until now each was counted as paid unless it ran out later', () => {
    expect(r.ruin.mc).toBe(100);
    expect(r.survivedMc.every((x) => x === false)).toBe(true);
    expect(r.futuresMc.failYear.every((y) => y === 2)).toBe(true);
    // leaving those years aside the way's own test counts two groups, and they differ
    const after = r.futuresMc.afterOpen;
    const paid = after.filter((y) => y == null).length;
    expect(paid).toBeGreaterThan(0);
    expect(paid).toBeLessThan(RUNS);
    // the closed months' part of what was left unpaid, the same in every future: £48,782.50
    expect(Math.round(r.futuresMc.closedUnpaid * 100) / 100).toBe(48782.5);
    const d = fromHereOf(r, P);
    expect([d.full, d.short, d.futures]).toEqual([0, RUNS, RUNS]);
    expect(d.aside).toEqual({ full: paid, short: RUNS - paid });
    expect(countSentenceOf(d)).toBe('Of 40 futures, none pays in full for all 43 years, as none pays the years before your pension opens in full. Leaving those years aside, '
      + paid + ' keep paying from your pension to the end; ' + (RUNS - paid) + ' fall short later.');
    expect(closedShortWords(d)).toBe(closedYearsWords(P.pensionLock));
    expect(shortTimingWords(d)).toBe('Every one first falls short at age ' + (P.startAge + 2) + ', the first year before your pension opens that your other savings cannot pay in full.');
    // the years paid in full leave the three short years out of every future
    expect(d.yearsPaidExact).toBeLessThanOrEqual(40 + 1e-9);
    const sf = planShortfallOf(r, P, oneAnswer(r, P));
    expect(sf.when.typical).toBe(P.startAge + 2);
    expect(sf.closedYear).toEqual({ year: 2, taxYear: 2028 });
    expect(sf.howLong.paid).toBeLessThanOrEqual(40);
    expect(sf.howLong.paid).toBeGreaterThan(30);
  });
  it('the weighted chance follows the same futures: each counts from the year it first falls short', () => {
    const life = { people: [{ age: 52, sex: 'f' }], d: 0, ageNow: P.startAge };
    const f = weightedFailsOf(r, life, P.startAge, P.durationYears - 1, () => 1);
    expect(f.sumW).toBe(RUNS * 2 ** 30);   // every future counted as failed (alive at its start with certainty here)
  });
  it('the other ways count it the same: none pays in full', () => {
    for (const id of ['buckets-in-order', 'floor-to-age', 'floor-and-flex']) {
      const x = run(id);
      if (!x.affordable) continue;
      expect(x.ruin.mc, id).toBe(100);
      expect(oneAnswer(x, P).share, id).toBe(0);
      expect(x.futuresMc.failYear.every((y) => y === 2), id).toBe(true);
    }
  });
  it('a plan whose closed years are paid in full keeps the way\'s own count, untouched', () => {
    const rich = planOf(settingsOf({ isaBalance: 400000 }));
    expect(rich.pensionLock.years).toBeGreaterThan(0);
    expect(rich.pensionLock.unpaid.every((v) => v < 1)).toBe(true);   // (it passes on the code before this change too)
    const x = run('pots-and-valves', rich);
    expect(x.futuresMc.afterOpen).toBeUndefined();
    expect(x.ruinLabel).toBeUndefined();
    expect(x.ruin.mc).toBeLessThan(100);
  });
});

describe('the pages say one count', () => {
  it('the Stress tester, From here, the Review and the quick question "Will it last?" say none of the futures pays in full', () => {
    // the quick question asked for the same person: 52, £330,000, £43,000 of savings, £1,703 a month, to 96
    const ENV = { today: '2026-12-13', futures: RUNS, seed: 0, trace: false };
    const q = answerD({ you: { age: 52, pot: 330000, taxFreeTaken: 'no' }, savings: 43000, spend: { kind: 'amount', amount: 1703 }, endAge: 96 }, ENV);
    expect(q.chance.fixedAge).toBe(0);
    // the plan keeping it would write, read by the planner's pages
    const kept = keptPlansOf('d', q, ENV).yours;
    const now = dateOf(ENV.today);
    const p = planFor(effectiveStressSettings(kept, { now }), now);
    expect(closedShortYearsOf(p.pensionLock).length).toBeGreaterThan(0);
    const r = stressTestStrategy('pots-and-valves', { ...p, mcRuns: RUNS });
    const a = oneAnswer(r, p);
    const d = fromHereOf(r, p);
    const review = inShortOf({ lasts: d, phase: 'drawing' }).find((x) => x.id === 'lasts').text;
    expect([a.share, a.chancePct]).toEqual([0, 0]);
    expect(d.full).toBe(0);
    expect(review).toMatch(/ your plan pays in full to \d+ in none of 40 futures, as none pays the years before your pension opens in full\.$/);
    expect(q.chance.fixedAge).toBe(a.share);
  }, 120000);
});

describe('the Review: a year before the pension opens that is not paid', () => {
  const poor = planOf(settingsOf({ isaBalance: 0 }));
  const d = fromHereOf(run('pots-and-valves', poor), poor);
  it('In short and the take section say what the other savings pay this year and what is not, a month recorded or not', () => {
    const N = closedNowWords(d);
    expect(N).toMatch(/^Before 57 your plan can’t take money from your pension\. This tax year your other savings pay nothing towards it: £[\d,]+ a month before tax goes unpaid\.$/);
    const pays = { started: true, monthAfterTax: 1703, record: { net: 1703, month: '2026-12' } };
    const lines = inShortOf({ lasts: d, pays, phase: 'drawing' }).map((x) => x.text);
    expect(lines).toContain(N);
    expect(lines.join(' ')).not.toMatch(/the plan pays £1,703/);
  });
  it('no amount a month is offered for this year at any share of the plan\'s income', () => {
    const rv = { lasts: d, pays: { started: true, monthAfterTax: 1703, year: { label: '2026/27', perMonth: 1867, stored: 22400, bands: { pa: 12570, brl: 50270, hrl: 125140 } } } };
    expect(monthAtWords(rv, 0.8)).toBe('');
    // a year the savings pay is said as before
    const paid = fromHereOf(run('pots-and-valves'), P);
    expect(monthAtWords({ ...rv, lasts: paid }, 0.8)).toMatch(/^in 2026\/27: £[\d,]+ a month after tax$/);
  });
});

describe('the plan document and History', () => {
  it('Year by year: a closed year pays nothing from the pension, says what the ISA pays and what is not paid; History has no month from the pension for it', () => {
    const plan = alexStopLocked();
    const T = plan.planDocument.timeline;
    const L = plan.planDocument.strategy.p.pensionLock;
    const closed = T.filter((x) => x.closedPaid != null);
    expect(closed.length).toBe(L.years);
    for (const x of closed) {
      // (7.39.0) the year the pension opens in pays its open months from it (closedPart); the years closed throughout nothing
      if (!x.closedPart) expect([x.market, x.contract]).toEqual([0, 0]);
      expect(x.closedPaid + x.closedUnpaid).toBeGreaterThan(0);
    }
    expect(closed.filter((x) => x.closedPart).length).toBe(L.months[L.years - 1] < 12 ? 1 : 0);
    expect(closed.some((x) => x.closedUnpaid >= 1)).toBe(true);
    const first = L.fromTaxYear;
    // the years closed throughout have no month from the pension; the year it opens in (Alex is 57 on 10 September 2031, so it
    // pays from September, the month of the birthday) has the month it pays from then: what the row pays from the pension over
    // its seven open months
    const part = closed.find((x) => x.closedPart);
    expect(part.taxYear).toBe('2031/32');
    expect(L.months[L.years - 1]).toBe(5);
    for (let k = 0; k < L.years - 1; k++) expect(planMonthOfYear(plan, first + k, { now: ALEX_STOP_OPEN }), String(first + k)).toBeNull();
    const M = planMonthOfYear(plan, first + L.years - 1, { now: ALEX_STOP_OPEN });
    expect(Math.round(M.monthly * 7 / M.prices)).toBe(part.market + part.contract);   // (in that year’s money: its prices)
    expect(part.market + part.contract + part.closedPaid + part.closedUnpaid).toBe(part.gross);
    expect(planMonthOfYear(plan, first + L.years, { now: ALEX_STOP_OPEN })).not.toBeNull();
  }, 120000);
});

describe('a lump sum beside years the pension is closed (PlanNeed.windfallUsedOf)', () => {
  it('reads what the lump paid of each year, the ISA set aside for the closed years taken out (it read nothing)', () => {
    const s = settingsOf({ windfalls: [{ label: 'Lump sum', year: 1, amount: 15000, wrapper: 'cash' }] });
    const cfg = createSimulationConfigFromSettings({}, s, NOW);
    const p = planFromSettings(s, cfg, { now: NOW, startAge: +s.shapeAgeNow });
    const n = planNeedOf(s, cfg, { now: NOW, startAge: +s.shapeAgeNow });
    expect(p.pensionLock).toBeTruthy();
    const U = windfallUsedOf(p);
    expect(U).not.toBeNull();
    U.forEach((v, y) => expect(v, 'year ' + y).toBeCloseTo(n.windfallUse.usedByYear[y], 6));
    expect(U.reduce((a, v) => a + v, 0)).toBeCloseTo(15000, 6);
  });
});
