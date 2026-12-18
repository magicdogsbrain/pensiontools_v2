/**
 * (7.36.0) Before the pension can be touched. Made-up people only.
 *
 *  - One date for when the pension opens (PlanTiming.pensionOpensOf): the first tax year that starts with the person at the
 *    age, read on its 6 April for the tax year we are in too. Until now that year was read on today, so the year moved a year
 *    earlier, to one already begun, on the day the age was reached.
 *  - The one count holds every future as falling short when the money outside the pension cannot pay the years before it
 *    opens (tests/closedShortCount.test.js), and the Review never says "the plan pays £X a month" for a year it cannot pay.
 *  - The Saving answer says why no amount a month lasts, when a pension cannot be touched at the stop.
 */
import { describe, it, expect } from 'vitest';
import { pensionOpensOf } from '../../src/services/PlanTiming.js';
import { getStressSettings, createSimulationConfigFromSettings } from '../../src/storage/StressRepository.js';
import { planFromSettings, stressTestStrategy } from '../../src/strategies/stressTest.js';
import { deriveTiming } from '../../src/services/PlanTiming.js';
import { fromHereOf } from '../../src/services/FromHere.js';
import { closedNowWords, inShortOf } from '../../src/services/Review.js';
import { answerB as answerOnEnv } from '../../src/answers/b/answer.js';
import * as planPath from '../../src/answers/keep/planPath.js';

describe('one date for when the pension opens', () => {
  // Sam, made up: 52 on 1 January 2026 as the plan holds it, born 20 June 1973; 57 on 20 June 2030, in the middle of 2030/31
  const sam = { currentAge: 52, currentAgeAsOf: '2026-01-01', spStartDate: '20 June 2040' };
  // (7.39.0, one clock in months) the first month that starts with Sam 57: July 2030, the fourth month (April 0) of 2030/31; until
  // then the plan waited for the first tax year that STARTS with Sam 57 (2031/32), nine months more
  it('the same month on every day before the birthday; from the birthday on, open today', () => {
    const on = (d) => pensionOpensOf(sam, 2029, new Date(d + 'T12:00:00'));
    const july = { accessAge: 57, opensOn: { year: 2030, month: 6 }, opensTaxYear: 2030, opensMonth: 3, closedMonths: 15 };
    expect(on('2030-01-10')).toEqual(july);
    expect(on('2030-06-01')).toEqual(july);
    expect(on('2030-06-19')).toEqual(july);
    // from the birthday on the pension is open today: the month we are in (a plan counted from 2029/30 is closed before it)
    expect(on('2030-06-25')).toMatchObject({ opensOn: { year: 2030, month: 5 }, opensTaxYear: 2030, opensMonth: 2 });
    expect(on('2030-07-01')).toEqual(july);
    expect(on('2031-01-10')).toMatchObject({ opensOn: { year: 2030, month: 6 }, opensTaxYear: 2030 });
  });
});

describe('a year the pension cannot pay and the savings cannot either', () => {
  // Alex, made up: 30, stops at 50 with no ISA or savings; the pension opens at 57
  const NOW = new Date(2026, 11, 13, 12, 0, 0);
  const s = (() => {
    const x = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5, currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
      retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 0 };
    return { ...x, shapeAgeNow: deriveTiming(x, NOW).shapeAgeNow };
  })();
  const p = planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow });
  it('the Review says what its first year pays and leaves unpaid, never "the plan pays" it', () => {
    const d = fromHereOf(stressTestStrategy('pots-and-valves', { ...p, mcRuns: 40, stride: 12 }), p);
    expect(d.closedShort && d.closedShort.now).toBeTruthy();
    const w = closedNowWords(d);
    expect(w).toMatch(/^Before 57 your plan can’t take money from your pension\. This tax year your other savings pay (£[\d,]+ a month before tax and run short by £[\d,]+ a month|nothing towards it: £[\d,]+ a month before tax goes unpaid)\.$/);
    const lines = inShortOf({ lasts: d, pays: { started: true, monthAfterTax: 1700 } }).map((x) => x.text);
    expect(lines).toContain(w);
    expect(lines.join(' ')).not.toMatch(/the plan pays £1,700/);
    // a year that is paid says what it pays, as before
    expect(closedNowWords({ ...d, closedShort: { ...d.closedShort, now: undefined } })).toBe('');
  });
});

describe('the Saving answer says why no amount a month lasts', () => {
  const ON = '2026-11-16';
  const answerB = (inputs, env) => answerOnEnv(inputs, { ...env, planPath });
  it('Jo, made up: stops at 52 with no ISA or savings; the pension cannot be touched before 57', () => {
    const result = answerB({ household: 'single', you: { pot: 90000, age: 49, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'total', total: 200 } },
      stop: { age: 52 }, spend: { kind: 'amount', amount: 2400 }, endAge: 95, savings: 0 }, { today: ON, futures: 60, seed: 0, detail: 'answer' });
    expect(result.outside).toBeTruthy();
    if (result.monthlyIfShort > 0) return;   // a run that finds an amount says it; the why is for "no amount"
    const all = JSON.stringify(result.sentences);
    expect(all).toMatch(/your pension cannot be touched, and there is no ISA or savings to pay the years from/);
  });
});
