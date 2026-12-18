/**
 * The payments left in a tax year (F1b, item 2). Every person and figure here is made up.
 *
 * One reader (PlanTiming.firstYearPaymentsOf, on the run's position: PlanFromToday) for the first month the plan pays and the
 * payments left in that tax year, from the day the run is priced on. The first year's payments run from the later of the pots'
 * month and the first month the plan pays (the month work stops); a run priced on a day never counts a payment due before that
 * day's month; a plan with no record is priced from today, in today's tax year. The Stress tester, From here, the Review, the
 * plan document and This period read the same run.
 *
 *   Jo stops work in March 2027 (her plan's first tax year 2026/27). On 20 February she says what she holds; on 20 March she
 *   locks. Until now the lock priced "from February 2027: the 2 payments of 2026/27 from then" (the figure's month), while
 *   This period said one payment, March 2027. Now: one payment, March 2027, on every page.
 *
 *   Pat (Jo's plan with its first tax year 2025/26, work stopped March 2025) said what she held in May 2025 and has recorded
 *   nothing. Read on 14 December 2026 her run started in May 2025: "from May 2025: the 11 payments of 2025/26 from then", a year
 *   already lived counted again. Now it is priced from today: the 4 payments left in 2026/27 and the 27 years after.
 */
import { describe, it, expect } from 'vitest';
import { joDraft, asRead, at, lockOn } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { lockRunSettingsOf, pricedOf, pricedWords, pricedTableWords } from '../src/reading/lockFromToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { effectiveStressSettings, whereAmIFor } from '../src/services/PlanReading.js';
import { typedHeldPatch } from '../src/services/HeldToday.js';
import { firstYearPaymentsOf } from '../src/services/PlanTiming.js';
import { monthsOf } from '../src/services/PaidYear.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';

const FEB = new Date(2027, 1, 20, 12, 0, 0);
const MAR = new Date(2027, 2, 20, 12, 0, 0);
const DEC = new Date(2026, 11, 14, 12, 0, 0);

/** What is held, said on the day `on` (Settings on a plan that has stopped and is not locked). */
const withHeld = (plan, on) => at(on, () => ({ ...plan, ...typedHeldPatch(plan, plan.stressTool.settings, { now: on }) }));

function jo() { return withHeld(asRead(joDraft({ stopped: '2027-03' }), FEB), FEB); }
function pat() {
  const d = joDraft({ stopped: '2025-03' });
  d.stressTool.settings.firstTaxYear = 2025; d.decisionTool.settings.firstTaxYear = 2025; d.stressTool.settings.currentAgeAsOf = '2025-04-10';
  return withHeld(asRead(d, DEC), new Date(2025, 4, 20, 12, 0, 0));
}

/** Every reading of the run on the day: the plan's own test, the test today (the Review, the Stress tester), From here, the lock. */
function runsOn(plan, now) {
  return at(now, () => {
    const own = enginePlanOf({ settings: effectiveStressSettings(plan, { now }), now: now.toISOString() });
    const T = testTodayOf(plan, contextFor(plan, { now }));
    const today = enginePlanOf({ settings: T.settings, now: now.toISOString() });
    const fromHere = enginePlanOf({ settings: T.run, now: now.toISOString() });
    const L = lockRunSettingsOf(plan, { now });
    const lock = enginePlanOf({ settings: L.settings, now: now.toISOString() });
    const P = pricedOf(plan, { now, p: lock });
    const first = (p) => ({ taxYear: p.runFirstTaxYear || p.firstTaxYear, payments: monthsOf(p, 0) });
    return { own: first(own), today: first(today), fromHere: first(fromHere), lock: first(lock), P, T };
  });
}

describe('the first year runs from the later of the pots’ month and the first month the plan pays', () => {
  it('the one reader: a stop in the tax year caps the payments; a stop in another tax year does not', () => {
    expect(firstYearPaymentsOf({ stoppedWork: '2027-03' }, 2026, 2)).toBe(1);
    expect(firstYearPaymentsOf({ stoppedWork: '2027-03' }, 2026, 12)).toBe(1);
    expect(firstYearPaymentsOf({ stoppedWork: '2026-10' }, 2026, 4)).toBe(4);
    expect(firstYearPaymentsOf({ stoppedWork: '2025-03' }, 2026, 4)).toBe(4);
    expect(firstYearPaymentsOf({}, 2026, 7)).toBe(7);
  });
  it('Jo, stopping in March with a February figure, read on 20 March: one payment, March 2027, on every run', () => {
    const R = runsOn(jo(), MAR);
    for (const k of ['own', 'today', 'fromHere', 'lock']) expect(R[k], k).toEqual({ taxYear: 2026, payments: 1 });
    expect(R.P).toMatchObject({ taxYear: 2026, from: '2027-03', months: 1 });
    expect(pricedWords({ priced: R.P })).toBe('Priced on 20 March 2027 for the one payment left in 2026/27 and the 28 years after.');
    expect(pricedTableWords({ priced: R.P })).toBe('The first row is part of 2026/27: the month of March 2027.');
  });
  it('Jo locks on 20 March: the plan document and This period say the same one payment', () => {
    const plan = lockOn(jo(), MAR, '2027-03-20');
    const doc = plan.planDocument;
    expect(doc.priced).toMatchObject({ from: '2027-03', months: 1 });
    expect(doc.strategy.p.year0Months).toBe(1);
    const w = at(MAR, () => whereAmIFor(plan, { now: MAR }));
    expect(w.ladder.instruction).toContain('In 2026/27 that is 1 payment, March 2027');
  });
  it('the same plan read on 20 February, before the stop: the run still pays from March, never February', () => {
    const R = runsOn(asRead(joDraft({ stopped: '2027-03' }), FEB), FEB);
    expect(R.own).toEqual({ taxYear: 2026, payments: 1 });
  });
});

describe('a plan with no record is priced from today, in today’s tax year', () => {
  it('Pat, a figure from May 2025, read on 14 December 2026: the 4 payments left in 2026/27 and the 27 years after', () => {
    const R = runsOn(pat(), DEC);
    for (const k of ['own', 'today', 'fromHere', 'lock']) expect(R[k], k).toEqual({ taxYear: 2026, payments: 4 });
    expect(R.P).toMatchObject({ taxYear: 2026, from: '2026-12', months: 4, yearsAfter: 27 });
    expect(pricedWords({ priced: R.P })).toBe('Priced on 14 December 2026 for the 4 payments left in 2026/27 and the 27 years after.');
    expect(R.T.start).toMatchObject({ lived: 1, yearsLeft: 28 });
  });
  it('a figure from before the plan’s first tax year is priced from today too, never from that year’s April', () => {
    const d = joDraft({ stopped: '2025-03' });
    d.stressTool.settings.firstTaxYear = 2025; d.decisionTool.settings.firstTaxYear = 2025; d.stressTool.settings.currentAgeAsOf = '2025-04-10';
    const R = runsOn(withHeld(asRead(d, DEC), new Date(2025, 2, 20, 12, 0, 0)), DEC);
    expect(R.P).toMatchObject({ taxYear: 2026, from: '2026-12', months: 4 });
  });
  // (the steps' prices year, PlanTiming.stepsPricesYearOf) an unlocked plan's steps are in this tax year's prices, as the test
  // today counts them from today: the month no longer rises from 2025/26 (it did before: a year of prices the test today never
  // counted). The pots' floors still start from the year of the figure (potsYear 0).
  it('the Decision tool keeps the floors of the figure’s own year; the plan’s figure is this tax year’s, as the test today counts it', () => {
    for (const on of [new Date(2025, 4, 20, 12, 0, 0), new Date(2025, 2, 20, 12, 0, 0)]) {
      const d = joDraft({ stopped: '2025-03' });
      d.stressTool.settings.firstTaxYear = 2025; d.decisionTool.settings.firstTaxYear = 2025; d.stressTool.settings.currentAgeAsOf = '2025-04-10';
      const plan = withHeld(asRead(d, DEC), on);
      const M = at(DEC, () => {
        const I = monthInputsOf(plan, { now: DEC });
        const taxYears = { ...(I.taxYears || {}), '26/27': { ...defaultTaxYearConfig(), startMonth: 12 } };
        return { potsYear: I.potsYear, base: +I.settings.baseSalary, d: decideMonth(I, '2026-12', { equity: 300000, bond: 150000, cash: 30000, isa: 0, diversifier: 0, gia: 0 }, { taxYears }) };
      });
      expect(M.potsYear).toBe(0);
      // the plan's own figure, in this tax year's prices (an unlocked plan's steps are in them)
      expect(M.d.sippDraw).toBeCloseTo(M.base / 12, 6);
    }
  });
  it('reads as before: the same plan with no figure at all was already priced from today', () => {
    const d = joDraft();
    d.stressTool.settings.firstTaxYear = 2025; d.decisionTool.settings.firstTaxYear = 2025; d.stressTool.settings.currentAgeAsOf = '2025-04-10';
    const R = runsOn(asRead(d, DEC), DEC);
    expect(R.P).toMatchObject({ taxYear: 2026, from: '2026-12', months: 4, yearsAfter: 27 });
  });
});
