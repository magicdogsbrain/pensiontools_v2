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
import { movingHtml } from '../src/ui/movingByClassView.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { payInThisYearOf } from '../src/reading/payInNow.js';
import { payInLine } from '../src/ui/reviewView.js';
import { potsAtStopOf } from '../src/services/PotsAtStop.js';
import { planPayInOf, movingReadsOf } from '../src/services/MovingInputs.js';
import { saverAnswerBlock, saverBlockHtml } from '../src/ui/saverAnswerUi.js';
import { entriesOf } from '../src/ui/homeBannerUi.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';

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
