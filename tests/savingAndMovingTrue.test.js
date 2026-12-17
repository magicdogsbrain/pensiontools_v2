/**
 * What a person still saving, or moving towards the stop, reads is true (F2). Every person and figure is made up: Sam is the
 * saver of tests/fixtures/kimAndSam.js (61, pension £150,000 typed into the plan, stopping at 63), read on 16 November 2026.
 */
import { describe, it, expect } from 'vitest';
import { kimAndSam } from './fixtures/kimAndSam.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { figuresLead } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf } from '../src/reading/gather.js';
import { pensionNowOf } from '../src/services/MovingInputs.js';
import { movingOf, CLASSES } from '../src/services/MovingByClass.js';
import { movingHtml, heldGiltsLine } from '../src/ui/movingByClassView.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { payInThisYearOf } from '../src/reading/payInNow.js';
import { payInLine } from '../src/ui/reviewView.js';
import { potsAtStopOf } from '../src/services/PotsAtStop.js';
import { planPayInOf, movingReadsOf } from '../src/services/MovingInputs.js';
import { saverAnswerBlock, saverBlockHtml } from '../src/ui/saverAnswerUi.js';
import { entriesOf } from '../src/ui/homeBannerUi.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { potAtStop } from '../src/reading/atStop.js';
import { savingCoreFrom, stopPotsByLife } from '../src/services/SavingPath.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { stopLivesOf } from '../src/strategies/stressTest.js';
import { savingPlan, savingYearsByLife } from '../src/answers/shared/saving.js';
import { livesList } from '../src/answers/shared/lives.js';

const NOW = new Date(2026, 10, 16, 12);
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Sam, saving, with the pot records given (accumulationTool.history), brought up to date as an account holds him. */
function samSaving({ records = [], over = null } = {}) {
  let { sam } = kimAndSam();
  sam.accumulationTool.history = records;
  if (over) over(sam);
  return upgradeScenario(sam, { now: NOW }).scenario;
}

/** The Review's "Where you are now" lead and the Moving tab's reading, on one plan and one day. */
function bothPages(plan, now = NOW) {
  const ctx = contextFor(plan, { now });
  const base = reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings });
  const settings = effectiveStressSettings(plan, { now });
  const M = movingOf(plan, { now, settings, pensionNow: pensionNowOf(plan, { now }), planPayIn: 9000 });
  return { base, review: figuresLead(base), M, moving: text(movingHtml(M)) };
}

describe('1. Moving\'s "The mix today" is what you hold today', () => {
  it('a saver\'s pot record: the Review and Moving read the same figure, name it in the same words, and the step works from it', () => {
    const plan = samSaving({ records: [{ date: '2026-09', sipp: 171000, isa: 0, gia: 0, total: 171000 }, { date: '2026-10', sipp: 182000, isa: 0, gia: 0, total: 182000 }] });
    const { base, review, M, moving } = bothPages(plan);
    expect(base.phase).toBe('saving');
    expect(review).toBe('Your figures are from your pot record for October 2026: £182,000 in all.');
    expect(M.today.source).toBe('potRecord');
    expect(Math.round(M.today.total)).toBe(base.figures.total);
    expect(moving).toContain('Your pension by class, from your pot record for October 2026. Today’s money.');
    expect(moving).not.toContain('your plan’s own starting figures');
    // the step starts from the record's £182,000, never the £150,000 typed into the plan
    expect(Math.round(M.step.rows.reduce((t, r) => t + r.now, 0))).toBe(182000);
    // a total alone is split where the plan's path is now, and the page says so; how far it is from the path is not made up
    expect(M.today.split).toBe(true);
    expect(M.drift).toBe(null);
    expect(moving).toContain('That figure is a total, so it is split here in the shares your plan’s path holds now');
    expect(moving).toContain('Against the path today: not known, as the figure for your pension today is a total.');
  });

  it('a mix typed by class that is newer than the pot record is read; an older one gives way to the record', () => {
    const records = [{ date: '2026-10', sipp: 182000, isa: 0, gia: 0, total: 182000 }];
    const newer = samSaving({ records, over: (p) => { p.transition = { mixToday: { shares: 100000, bonds: 60000, cash: 20000, other: 0, asOf: '2026-11-02' } }; } });
    expect(bothPages(newer).M.today).toMatchObject({ source: 'typed', total: 180000 });
    expect(bothPages(newer).M.drift).not.toBe(null);
    const older = samSaving({ records, over: (p) => { p.transition = { mixToday: { shares: 100000, bonds: 60000, cash: 20000, other: 0, asOf: '2026-08-02' } }; } });
    expect(bothPages(older).M.today).toMatchObject({ source: 'potRecord', total: 182000 });
  });

  it('a plan with no record and no statement falls back to the starting figures, said as such', () => {
    const plan = samSaving({ over: (p) => { delete p.accumulationTool.settings.potNow; } });
    const { M, moving } = bothPages(plan);
    expect(M.today.source).toBe('plan');
    expect(M.today.total).toBe(150000);
    expect(moving).toContain('Your pension by class, your plan’s own starting figures (Settings). Today’s money.');
  });

  it('the pension today as entered with what you pay in (no record yet) is said as entered, never as a record', () => {
    const plan = samSaving({ over: (p) => { p.accumulationTool.settings.potNow = 151000; } });
    const { M, moving, review } = bothPages(plan);
    expect(review).toBe('Your pots today, as you entered them: £151,000 in all.');
    expect(M.today).toMatchObject({ source: 'entered', total: 151000 });
    expect(moving).toContain('Your pension by class, as you entered it. Today’s money.');
  });
});

describe('2. What goes in each month is this year\'s, from one reader the test reads too', () => {
  /** The three pages' words on what goes in, and the figure the plan's test counts (the pot at the stop's own pay-in). */
  async function payInPages(plan, now = NOW) {
    const ctx = contextFor(plan, { now });
    const settings = effectiveStressSettings(plan, { now });
    const pin = payInThisYearOf(plan, settings, { now });
    // the Review as its page builds it: the saver's verdict reading handed in (src/ui/reviewUi.js)
    const v = saverVerdictOf(entriesOf([plan], now), plan.id, { today: '2026-11-16' });
    const base = reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings, saver: v.now });
    const review = payInLine(base.saver);
    const M = movingOf(plan, { now, settings, planPayIn: planPayInOf(plan, settings, { now }), ...movingReadsOf(plan, settings, { now }) });
    const block = await saverAnswerBlock(entriesOf([plan], now), plan.id, { today: '2026-11-16' });
    return { pin, review, moving: text(movingHtml(M)), saving: text(saverBlockHtml(block, plan.id)), test: potsAtStopOf(plan, settings, { now }).from.monthly };
  }

  it('raised 3% a year in the pounds of the day: each page says this year\'s figure, where it came from and in which money', async () => {
    const plan = samSaving({ over: (p) => { p.accumulationTool.settings.escalationPct = 3; } });
    const P = await payInPages(plan);
    // the figure every page says is the one the plan's test counts going in this year: £375 with the tax added back + £200
    expect(P.pin.monthly).toBe(575);
    expect(P.test).toBe(P.pin.monthly);
    expect(P.review).toBe('Each month this year £575 goes into your pension, your employer\'s £200 included, as you entered it on the Saving tab, in the pounds of the day; your plan raises it by 3% a year after this year.');
    expect(P.moving).toContain('Your plan’s own pay-in for a year, yours and your employer’s (£6,900: £575 a month as you entered it on the Saving tab, in the pounds of the day; your plan raises it by 3% a year after this year), until you type another figure.');
    expect(P.saving).toContain('£575 a month in all. That is this year’s figure, as you entered it on the Saving tab, in the pounds of the day; your plan raises it by 3% a year after this year.');
  });

  it('a pay-in that rises with prices is said in today\'s money; one that does not rise, the same pounds each year', async () => {
    const withPrices = await payInPages(samSaving({ over: (p) => { p.accumulationTool.settings.escalationPct = 2.5; } }));
    expect(withPrices.review).toContain('in today’s money, rising with prices each year.');
    const flat = await payInPages(samSaving());
    expect(flat.review).toContain('in the pounds of the day, the same each year.');
    expect(flat.saving).toContain('in the pounds of the day, the same each year.');
  });

  it('a pay-in recorded at a check-in is said as recorded, with its day, on every page', async () => {
    const plan = samSaving({ over: (p) => {
      Object.assign(p.accumulationTool.settings, { netMonthly: 320, employerMonthly: 240, escalationPct: 3 });
      p.accumulationTool.checkIns = [{ date: '2026-10-04', pot: { pension: 160000, isa: null, other: null }, pay: 38000, payIn: { kind: 'split', own: 400, employer: 240, total: 640, savingsIn: 0 }, paused: null, recordedAt: '2026-10-04T10:00:00.000Z' }];
    } });
    const P = await payInPages(plan);
    expect(P.pin).toMatchObject({ monthly: 640, from: 'checkIn', at: '2026-10-04' });
    expect(P.test).toBe(640);
    for (const page of [P.review, P.moving, P.saving]) expect(page).toContain('as you recorded it at your check-in on 4 October 2026');
  });
});

describe('3. The pot at the stop counts the months left, not a whole year', () => {
  /**
   * Sam (kimAndSam: born on 16 November, pension £150,000 as entered, £575 a month going in, the same pounds each year) stops
   * on his birthday in November at `stopAge`, read on `now`. Each page's pot at the stop: the Saving tab's (the reading every
   * page shows, src/reading/atStop.js), the one Settings, the Stress tester and the Review start every test from
   * (potAtRetirement), and the lives the joined test draws (stressTest.js stopLivesOf).
   */
  function samAt(now, stopAge = 63) {
    const plan = samSaving({ over: (p) => { p.stressTool.settings.retireAge = stopAge; p.accumulationTool.settings.retirementAge = stopAge; } });
    const settings = effectiveStressSettings(plan, { now });
    const at = potAtStop(plan, contextFor(plan, { now }));
    return { plan, settings, at, timing: deriveTiming(settings, now), lives: stopLivesOf(settings) };
  }

  it('one month before the stop: one month of growth and pay-in, never a year; every page and every test start from it', () => {
    const { at, settings, timing, lives } = samAt(new Date(2028, 9, 16, 12));
    expect(timing.monthsToStop).toBe(1);
    // one month: £575 in, and a month of growth on £150,575 at most a few per cent either way (a year counted gave £163,542)
    expect(at.middle).toBeGreaterThan(148000);
    expect(at.middle).toBeLessThan(153000);
    expect(at.high - at.low).toBeLessThan(6000);
    expect(settings.potAtRetirement.sipp).toBe(at.middle);
    expect(at.rows.map((r) => r.age)).toEqual([62, 63]);
    // the joined test: the same months, and the drawing years' market from the month of the stop
    expect(lives).toMatchObject({ years: 1, months: 1 });
    const byLife = stopPotsByLife(lives.core, 1000);
    expect(Math.min(...byLife.pension)).toBeGreaterThan(140000);
    expect(Math.max(...byLife.pension)).toBeLessThan(160000);
  });

  it('seven months, and five years and seven months: the months counted, the whole years before them as they were', () => {
    const seven = samAt(new Date(2028, 3, 16, 12));
    expect(seven.timing.monthsToStop).toBe(7);
    expect(seven.lives).toMatchObject({ years: 1, months: 7 });
    expect(seven.at.middle).toBeGreaterThan(150000 + 7 * 575);
    expect(seven.at.middle).toBeLessThan(163542);   // a whole year, as counted before
    const long = samAt(new Date(2028, 3, 16, 12), 68);
    expect(long.timing.monthsToStop).toBe(67);
    expect(long.lives).toMatchObject({ years: 6, months: 67 });
    // the rows a year apart, the last one the stop: the five whole years are the figures a six-year count gives them
    const whole = samAt(new Date(2028, 4, 16, 12), 68);   // a month on (May): 66 months, 5 years 6 months
    expect(long.at.rows.length).toBe(7);
    expect(long.at.rows[6].age).toBe(68);
    expect(long.at.middle).toBeLessThan(long.at.rows[5].middle + 12 * 575 + 0.12 * long.at.rows[5].middle);
    expect(whole.timing.monthsToStop).toBe(66);
  });

  it('a stop a whole number of years away keeps the core it always had: no months, the same figures', () => {
    const { at, timing, lives, settings } = samAt(NOW);
    expect(timing.monthsToStop).toBe(24);
    expect(lives.months).toBeUndefined();
    expect(lives.core.months).toBeUndefined();
    // the figures a whole two years give (as before this change)
    expect([at.middle, at.low, at.high]).toEqual([177284, 141176, 211748]);
    expect(settings.potAtRetirement.sipp).toBe(177284);
  });

  it('the engine: months that are whole years are the years, bit for bit; fewer are the first months of the same lives', () => {
    const lives = livesList(20, 4);
    const household = { people: [{ who: 'you', age: 0, pots: { pension: 100000, isa: 0 }, saving: { payIn: { total: 500 }, savingsIn: 0 } }], chargesPct: 0.5, portfolio: { kind: 'risk', level: 'balanced' } };
    const plan = savingPlan(household, 2, {});
    const a = savingYearsByLife(plan, 0, lives, {});
    const b = savingYearsByLife(plan, 0, lives, { months: 24 });
    expect(Array.from(b.pension)).toEqual(Array.from(a.pension));
    expect(Array.from(b.price)).toEqual(Array.from(a.price));
    const c = savingYearsByLife(plan, 0, lives, { months: 13 });
    for (let i = 0; i < 20; i++) {
      expect(c.pension[i * 3 + 1]).toBe(a.pension[i * 3 + 1]);                // the first whole year is the same
      // thirteen months paid in, not 24: twelve at the first year's prices and one at the second's (pay-ins rise with prices)
      expect(c.paidIn[i * 3 + 2]).toBeCloseTo(12 * 500 + 500 * a.price[i * 3 + 1], 6);
      expect(c.price[i * 3 + 2]).toBeGreaterThanOrEqual(Math.min(a.price[i * 3 + 1], a.price[i * 3 + 2]) - 1e-12);
      expect(c.price[i * 3 + 2]).toBeLessThanOrEqual(Math.max(a.price[i * 3 + 1], a.price[i * 3 + 2]) + 1e-12);
    }
  });
});


describe('4. Moving\'s ladder table agrees with the plan document', () => {
  // a made-up ladder with rotation: cash for 2026/27, rungs for 2027/28 to 2030/31; the last two years beyond the longest gilt
  // (both end with it in July 2028), the cut after 2028/29
  const LADDER = { years: [
    { Y: 2026, from: 'cash', need: 20000 },
    { Y: 2027, from: 'rung-2027', need: 20000, matures: '2027-03-22' }, { Y: 2028, from: 'rung-2028', need: 20000, matures: '2028-03-22' },
    { Y: 2029, from: 'rung-2029', need: 20000, matures: '2028-07-22' }, { Y: 2030, from: 'rung-2030', need: 20000, matures: '2028-07-22' }
  ] };
  const docOf = (triggeredShare) => ({
    strategy: { id: 'gilt-rotation', r: { signature: { triggeredShare, rotateCutAge: 66, rotateTrigger: 30 }, plan: { years: LADDER.years.map((y) => ({ ...y, from: y.from })) } } },
    timeline: [
      { y: 0, taxYear: '2026/27', age: 64, contract: 0, market: 20000, source: 'cash' },
      { y: 1, taxYear: '2027/28', age: 65, contract: 20000, market: 0, source: 'rung-2027' },
      { y: 2, taxYear: '2028/29', age: 66, contract: 20000, market: 0, source: 'rung-2028' },
      { y: 3, taxYear: '2029/30', age: 67, contract: 0, market: 20000, source: 'rung-2029' },
      { y: 4, taxYear: '2030/31', age: 68, contract: 0, market: 20000, source: 'rung-2030' }
    ]
  });
  const now = new Date(2026, 11, 16, 12);
  const plan = { id: 'pat', stressTool: { settings: { strategyId: 'gilt-rotation', retired: true } }, transition: {} };
  const of = (o = {}) => movingOf({ ...plan, ...(o.plan || {}) }, { now, settings: plan.stressTool.settings, ladder: LADDER, yields: { real: 0.02 }, ...o }).funding;

  it('the years listed are the years the plan document pays by contract', async () => {
    const { contractYearsOf } = await import('../src/ui/components/PlanDocumentView.js');
    // the rotation made in most futures: the document pays the years after the cut from the market, so Moving does not list them
    expect(contractYearsOf(docOf(0.7))).toEqual([2027, 2028]);
    expect(of({ contractYears: contractYearsOf(docOf(0.7)) }).rows.map((r) => r.Y)).toEqual([2027, 2028]);
    // made in few: the rungs pay them, "By contract", on both pages
    expect(contractYearsOf(docOf(0.2))).toEqual([2027, 2028, 2029, 2030]);
    expect(of({ contractYears: contractYearsOf(docOf(0.2)) }).rows.map((r) => r.Y)).toEqual([2027, 2028, 2029, 2030]);
    // no document (a plan not locked): the ladder as before
    expect(of().rows.map((r) => r.Y)).toEqual([2027, 2028, 2029, 2030]);
  });

  it('each gap is priced at its own year: a later year costs less today, never the same as the one before', () => {
    const rows = of().rows;
    for (let i = 1; i < rows.length; i++) expect(rows[i].gapCost).toBeLessThan(rows[i - 1].gapCost);
    expect(Math.round(rows[3].gapCost)).not.toBe(Math.round(rows[2].gapCost));
  });

  it('gilts held count as the Review counts them; rungs typed win; the page says which', () => {
    const heldGilts = (held) => ({ held, plan: 76000, margin: 10000, from: 'record', asOf: '2026-11' });
    const asPlan = of({ heldGilts: heldGilts(72000) });
    expect(asPlan.fundedYears).toEqual([2027, 2028, 2029, 2030]);
    expect(asPlan.held).toMatchObject({ how: 'asPlan', share: 1 });
    expect(heldGiltsLine(asPlan)).toBe('Your record says you hold £72,000 in gilts. They are counted as your plan’s ladder: they pay the years it pays, as the Review counts them. Type what a rung will pay to count that instead.');
    const half = of({ heldGilts: heldGilts(38000) });
    expect(half.fundedYears).toEqual([]);
    for (const r of half.rows) expect(r.gap).toBeCloseTo(10000, 6);
    expect(heldGiltsLine(half)).toContain('That is 50% of what your plan’s ladder costs today, so each year here counts as 50% paid');
    // a rung typed: those figures, and the boxes show only what was typed
    const typed = of({ heldGilts: heldGilts(72000), plan: { transition: { funded: { 2027: 20000 } } } });
    expect(typed.fundedYears).toEqual([2027]);
    expect(typed.held).toBeUndefined();
    const html = movingHtml({ ladderWay: true, stopped: true, today: { amounts: { shares: 0, bonds: 0, cash: 0, other: 0 }, total: 0, shares: { shares: 0, bonds: 0, cash: 0, other: 0 } }, funding: asPlan }, {});
    expect(html).not.toMatch(/will pay" value="\d/);
  });
});

describe('5. Moving after the stop', () => {
  it('no "before you stop" words once work has stopped; what applies now is said', async () => {
    const { movingPageHtml } = await import('../src/ui/movingPageUi.js');
    const plan = samSaving({ over: (p) => { p.stressTool.settings.retireAge = 60; p.accumulationTool.settings.retirementAge = 60; } });
    const now = new Date(2027, 2, 20, 12);
    const settings = effectiveStressSettings(plan, { now });
    const M = movingOf(plan, { now, settings, ...movingReadsOf(plan, settings, { now }) });
    expect(M.stopped).toBe(true);
    const page = text(movingPageHtml(plan, M, { now, settings, win: null }));
    expect(page).not.toMatch(/before you stop|to the stop|Before you stop/i);
    expect(page).toContain('Work has stopped: your pension by class (shares, bonds, cash, other), what you hold against what your plan holds now');
    // still saving, the words before the stop stay
    const saving = samSaving();
    const s2 = effectiveStressSettings(saving, { now: NOW });
    const M2 = movingOf(saving, { now: NOW, settings: s2, ...movingReadsOf(saving, s2, { now: NOW }) });
    expect(text(movingPageHtml(saving, M2, { now: NOW, settings: s2, win: null }))).toContain('the path between them before you stop');
  });
});


describe('6. The headline is the next thing for this person', () => {
  const homeAt = async (plan, today, { budget = {}, stress = null } = {}) => {
    const { homeBannerOf } = await import('../src/ui/homeBannerUi.js');
    const { deriveStage } = await import('../src/services/LifeStage.js');
    const now = new Date(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10), 12);
    const s = stress || plan.stressTool.settings;
    // Sam's plan is linked with Kim's: both in the account, as they keep them
    const kim = upgradeScenario(kimAndSam().kim, { now: NOW }).scenario;
    return homeBannerOf(entriesOf([plan, kim], now), plan.id, { today, stage: deriveStage(plan, now), budget, stress: s, decision: {} });
  };
  const START = 'Start here: walk through what retirement will actually cost';

  it('spending set in Settings, no budget: never "Start here"; what is next for them, or nothing', async () => {
    const plan = samSaving();
    expect(+plan.stressTool.settings.baseSalary).toBeGreaterThan(0);
    for (const day of ['2026-11-16', '2027-03-20', '2028-01-10']) {
      const b = await homeAt(plan, day);
      if (b) {
        expect(b.html).not.toContain(START);
        expect(b.html).not.toContain('Set the income you will want');
      }
    }
    // a final-salary pension that starts in the next twelve months is what is next, in the Review's "Coming up" words
    const db = samSaving({ over: (p) => { Object.assign(p.stressTool.settings, { retireAge: 66, dbAmount: 9000, dbStartAge: 62 }); p.accumulationTool.settings.retirementAge = 66; } });
    const b = await homeAt(db, '2026-11-16');
    expect(b.html).toBe('Your final-salary pension starts in April 2027.');
    // the Review's "Coming up" says the same thing first
    const ctx = contextFor(db, { now: NOW });
    expect(reviewBaseOf(db, ctx, { settings: lastsInputOf(db, ctx).settings }).comingUp.find((x) => x.kind !== 'taxYear').short).toBe(b.html);
    expect(b.btn).toBe('');
    expect(b.dismiss).toEqual({ kind: 'banner' });
    // nothing in the next twelve months and no review month: nothing at all
    expect(await homeAt(samSaving({ over: (p) => { p.stressTool.settings.retireAge = 66; p.accumulationTool.settings.retirementAge = 66; } }), '2026-11-16')).toBeNull();
  });

  it('no spending set: "Start here", once, and put away for good on the plan', async () => {
    const { taskPatch } = await import('../src/answers/plan/tasks.js');
    const { WALK_THROUGH_KEY } = await import('../src/services/NextStep.js');
    const plan = samSaving({ over: (p) => { p.stressTool.settings.baseSalary = 0; } });
    const b = await homeAt(plan, '2026-11-16');
    expect(b.html).toContain(START);
    expect(b.dismiss).toEqual({ kind: 'task', key: WALK_THROUGH_KEY, forGood: true });
    const put = { ...plan, ...taskPatch(plan, WALK_THROUGH_KEY, 'done', { at: NOW }) };
    for (const day of ['2026-11-16', '2027-06-01', '2031-01-01']) {
      const c = await homeAt(put, day);
      if (c) expect(c.html).not.toContain(START);
    }
  });

  it('the ✕ on the walk-through stores it as done on the plan', async () => {
    const { installHomeBanner } = await import('../src/ui/homeBannerUi.js');
    const calls = [];
    const win = { _nextStepDismiss: { kind: 'task', key: 'guide.walkThrough', forGood: true, planId: 'p' }, localStorage: { setItem() {} } };
    const doc = { getElementById: () => ({ style: {} }) };
    installHomeBanner(win, doc, { saveActivePlanTasks: async (k, o) => { calls.push([k, o]); }, getActiveScenarioId: async () => 'p' });
    await win.dismissNextStep();
    expect(calls).toEqual([['guide.walkThrough', { kind: 'done' }]]);
  });
});


describe('7. Smaller sentences put right', () => {
  it('the Stress tester while saving: the weighted chance is said as a chance in every form it takes, never put where a figure goes', async () => {
    const { savingNoteWords } = await import('../src/ui/stressResultView.js');
    const { chanceWords } = await import('../src/answers/shared/format.js');
    const forms = [1, 0, 0.999, 0.004, 0.05, 0.85, 0.5].map((s) => savingNoteWords('82.5%', '£428,000', chanceWords(s)));
    expect(forms).toContain('The 82.5% starts from £428,000, the middling pot on the day work stops. The chance below also counts the saving years, each future saving its own pot, so the two can differ: counting them, the money lasts as long as you do in every future we tried.');
    expect(forms.some((f) => f.endsWith('the money lasts as long as you do 17 times in 20.'))).toBe(true);
    for (const f of forms) {
      expect(f).not.toMatch(/The (in |more |less |once |\d+ times)/);
      expect(f).toMatch(/the money lasts as long as you do (in every future we tried|in none of the futures we tried|more than 19 times in 20|less than once in 20|once in 20|\d+ times in 20)\.$/);
    }
  });

  it('Before you stop: when the rules were last checked is said once, above the facts; each fact keeps its year', async () => {
    const { beforeStopOf } = await import('../src/services/BeforeStop.js');
    const { beforeStopHtml } = await import('../src/ui/beforeStopView.js');
    const later = new Date(2060, 2, 20, 12);
    const page = beforeStopHtml(beforeStopOf({}, null, { now: later }), { now: later }).replace(/<[^>]+>/g, ' ');
    expect(page.match(/the last tax year we checked them/g)).toHaveLength(1);
    expect(page).toContain('Facts worth knowing around the time you stop, as the rules stood in 2026/27 (the last tax year we checked them; they may have changed since).');
    expect(page.match(/As the rules stood in 2026\/27,/g)).toHaveLength(4);
    // in the rules' own tax year, as before
    const now = new Date(2026, 11, 16, 12);
    expect(beforeStopHtml(beforeStopOf({}, null, { now }), { now })).toContain('as the rules stand in 2026/27.');
  });
});


describe('7. A pension typed into a box is said as entered, never as recorded', () => {
  it('typed on the Saving tab: "as you entered it" on Saving, the Review and Moving; "Record" keeps "recorded"', async () => {
    const { pensionTodayPatch } = await import('../src/services/PensionToday.js');
    const { accumulationBoxes } = await import('../src/ui/accumulationProjection.js');
    const base = samSaving();
    const p = pensionTodayPatch(base, 3000, { now: NOW });
    expect(p['accumulationTool.history'].at(-1)).toMatchObject({ date: '2026-11', sipp: 3000, entered: true });
    const typed = { ...base, accumulationTool: { ...base.accumulationTool, settings: p['accumulationTool.settings'], history: p['accumulationTool.history'] } };
    const saving = text(accumulationBoxes(typed, null, NOW).potLine).replace(/\s+([,.])/g, '$1').trim();
    expect(saving).toBe('From your pension of £3,000, as you entered it in November 2026.');
    const { review, moving } = bothPages(typed);
    expect(review).toBe('Your pots today, as you entered them: £3,000 in all.');
    expect(moving).toContain('Your pension by class, as you entered it in November 2026.');
    for (const t of [saving, review, moving]) expect(t).not.toMatch(/recorded|pot record/);
    // pressed "Record": a record, and said so
    const recorded = samSaving({ records: [{ date: '2026-11', sipp: 3000, isa: null, gia: 0, total: 3000, recordedAt: NOW.toISOString() }] });
    expect(text(accumulationBoxes(recorded, null, NOW).potLine).replace(/\s+([,.])/g, '$1').trim()).toBe('From your pension of £3,000, recorded November 2026.');
    expect(bothPages(recorded).review).toBe('Your figures are from your pot record for November 2026: £3,000 in all.');
  });
});
