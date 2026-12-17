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
