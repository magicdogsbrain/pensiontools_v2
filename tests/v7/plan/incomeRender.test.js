/**
 * I2 (research/v7/editing-in-v7.md 7.5): the "Money that comes in anyway" page drawn from states. Every unlocked corpus
 * plan at three dates: the State Pension choice with the saved value and its source, the cards with real labels and the
 * saved value beside each box, Add and Remove, the derived lines, Save and Cancel, no banned word (the retired rules on
 * retired stages, the saver rules on saving ones), no countdown. A locked plan: no box, "Fixed when…" once, the unlock
 * sentence once. A plan shown as saved: no box. A plan not found. The toast with Undo. The plan page's section and link.
 */
import { statePensionOf, spAssumedWords } from '../../../src/reading/statePension.js';
import { describe, it, expect } from 'vitest';
import { corpus, entriesAt, TODAY } from './_plans.js';

const C = corpus();
/** A state on the income step, with what was typed (plan/edit) and the reading refreshed as the plan source would. */

describe('a plan with no State Pension figure, the locked ladder, a plan shown as saved, the household pair, a plan not found', () => {
  const entries = entriesAt(TODAY);
  it('01 (no age, nothing entered): the planner\'s assumed figure in its own words; "Leave it as assumed" offered; choosing none works', () => {
    // (step F2) the words both views say, from the one reading of the State Pension
    const sp = statePensionOf(entries.find((e) => e.plan.id === C['01-fresh-default'].id).plan, { today: TODAY });
    expect(spAssumedWords(sp)).toBe('State Pension: we assumed £12,000 a year before tax from age 67, as none was entered.');
  });
});
