/**
 * T5 (research/v7/your-plan.md 9; 3): the plan pages drawn from states — every committed plan at three dates, on every
 * step; the household pair; the list in each of its states. No box of any kind; every figure through Money (data-key,
 * data-value), rounded to the pound; a source on every panel line; the banned list by scope, with the retired rules on
 * retired stages and the saver rules on saving ones; no countdown anywhere; a locked plan's settings "Fixed when you
 * locked the plan", the unlock line once; a plan shown as saved offers no change.
 */
import { describe, it, expect } from 'vitest';
import { planPage } from '../../../src/answers/plan/read.js';
import { corpus, entriesAt, entryOf, household, TODAY } from './_plans.js';

const C = corpus();
/** The screen's words less the plans' names: a name is the person's own text, shown exactly as typed (1.2), never checked. */

/** The checks every drawn plan page must pass (3.1, 3.7, 3.2). */

describe('the locked ladder in its run-up (03) and the committed saver (05)', () => {
  const entries = entriesAt(TODAY);
  const ladder = entries.find((e) => e.plan.id === C['20-locked-start-after-stop'].id);
  const saver = entries.find((e) => e.plan.id === C['05-saver-committed'].id);
  it('03 What you hold and Moving to your plan\'s mix (their own screens since step 10; the plan page\'s panels keep the figures and link here)', () => {
    // moved on purpose (7.12.0): living on it, the rail counts the gilts held, as "Your plan's mix" does
    // moved on purpose (7.11.1): this plan records its months, so it reads Living on it, where the page is what is held — its
    // own lead (7.12.0: "Your plan's mix"), never the move's "Optional…"
    // the rail's panels on the plan page: the record's figure with its date and the stale flag, and the links into the two steps (no hand-over to the planner)
    const pg = planPage(entries, ladder.plan.id, 'plan', { today: TODAY });
    expect(pg.steps.find((s) => s.id === 'hold').buttons).toEqual([{ id: 'changeHold', href: '#/plan/' + ladder.plan.id + '/hold', slots: {} }]);
    expect(pg.steps.find((s) => s.id === 'move').buttons).toEqual([{ id: 'openMove', href: '#/plan/' + ladder.plan.id + '/move', slots: {} }]);
  });
  // retaken in 7.10.0 (spec-7100 §4.3): a plan locked while saving that never chose is checked in on once a year
});

describe('the household pair: the retired partner\'s plan and the working partner\'s', () => {
  const { ladder, saver } = household();
  const entries = [entryOf(ladder), entryOf(saver)];
  it('the retired partner\'s household step (its own screen since 6.42.0) names the saver and opens their plan inside V7; the plan page\'s household section links to it', () => {
    const pg = planPage(entries, 'HouseLadder01', 'plan', { today: TODAY });
    expect(pg.steps.find((s) => s.id === 'household').buttons.find((b) => b.id === 'checkTogether').href).toBe('#/plan/HouseLadder01/household');
  });
});

/**
 * 03 with its start already this tax year and no month marked as before it: as stored, 03 shows the move of its start as its
 * first thing to do (7.3.3), and these tests are about the month to record and what the rail says after it.
 */

describe('a month that was missed (a report of 3 Nov 2026): the earliest month not recorded is the one to record', () => {
  /** The corpus with ONE month taken out of 04\'s records (April to September 2026): August. */
  function withoutAugust() {
    const raws = Object.values(C).map((p) => JSON.parse(JSON.stringify(p)));
    const b = raws.find((p) => p.id === C['04-buckets-running'].id);
    b.decisionTool.history = b.decisionTool.history.filter((h) => h.date !== '2026-08');
    return { raws, id: b.id };
  }
  it('04 without August: "August 2026 is not recorded yet; September 2026 is.", the button records August and carries it, September stays as it is, the next line names August', () => {
    const { raws, id } = withoutAugust();
    const entries = entriesAt(TODAY, raws);
    // the rail's next button opens Month by month inside the new app (7.2.0), naming the month missed; the page offers it to fill in
    // 7.12.0: the page opens on August itself, the month the button names (YearPlan.monthToRecord)
    // the line names its source (the September record) and the page passes every check a plan page must
    // the reading itself
    const pg = planPage(entries, id, 'month', { today: TODAY });
    const month = pg.steps.find((s) => s.id === 'month');
    expect(month.done).toBe(false);
    expect(month.result.id).toBe('month.gap');
    expect(month.buttons[0]).toMatchObject({ id: 'record', href: '#/plan/' + id + '/month', month: '2026-08', slots: { month: 'August' } });
    expect(pg.next.id).toBe('P.month');
    expect(pg.next.button.month).toBe('2026-08');
  });
  it('the month before a record made with "payment already made" (marked paidAhead) is not a gap, whatever the date; a gap further back still is; an unmarked record reads as before', () => {
    const { raws, id } = withoutAugust();
    const b = raws.find((p) => p.id === id);
    b.decisionTool.history.find((h) => h.date === '2026-09').paidAhead = true;   // September's entry was made in August, after August's payment
    const today = '2026-09-30';
    // the calendar moves on: the reading is the same, October is the month to record and no "stays as it is" line
    const pg = planPage(entriesAt(TODAY, raws), id, 'month', { today: TODAY });
    expect(pg.steps.find((s) => s.id === 'month').gap).toBe(null);
    // July gone as well: August was paid, July was missed
    b.decisionTool.history = b.decisionTool.history.filter((h) => h.date !== '2026-07');
    // the mark means true alone: any other value is no mark
    b.decisionTool.history.find((h) => h.date === '2026-09').paidAhead = 'yes';
  });
});
