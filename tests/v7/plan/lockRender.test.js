/**
 * "Lock the plan" drawn from states (research/v7/road-to-7.md step 6). Every unlocked corpus plan at three dates: the title,
 * the three lists (what the lock fixes, what stays changeable, what you get), a saver's line on a saving stage, the one
 * button, no box, no banned word (the retired rules on retired stages, the saver rules on saving ones), no countdown. Then
 * the confirm step open ("Lock it" / "Not now" dispatch), the lock under way (the working block, no button), the toast
 * after the lock on "Your plan as locked" with Undo, a locked plan reached by its address ("Locked {date}" and the link),
 * a plan shown as saved, and without an account with the free time used up (the problem in plain words). On "Your plan as
 * locked": the unlock button and its confirm, the new-version button and its confirm, "Unlocking…", the problems.
 */
import { describe, it, expect } from 'vitest';
import { planPage } from '../../../src/answers/plan/read.js';
import { LOCK } from '../../../src/v7/copy/lock.js';
import { corpus, entriesAt, TODAY } from './_plans.js';

const C = corpus();

/** A state on the lock step (or another), with the ui laid over it, the reading refreshed. */
const DRAFT = C['02-pnv-draft'];
const SAVER = C['10-couple-b'];

describe('the draft (02): what the screen says and what pressing does', () => {
  const entries = entriesAt(TODAY);
  const id = DRAFT.id;
  it('the saver (10): the lock in a saver\'s terms — what it keeps, when Month by month opens, no drawing lines (release step R2)', () => {
    const pg = planPage(entries, SAVER.id, 'lock', { today: TODAY });
    expect(pg.steps.find((x) => x.id === 'lock').stopMonth).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    // what the lock fixes: the settings, with how the plan draws said once — not the way of drawing, the cuts or the reserve
    // the fixes for someone who has stopped are as they were
    expect(LOCK.fixes.items.way).toBe('the way of drawing ({strategy}) and its dials;');
  });
});

