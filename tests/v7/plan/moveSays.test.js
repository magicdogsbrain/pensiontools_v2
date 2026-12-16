/**
 * The move's words (7.12.0, the moving brief S1/S2/D7): both views say what pays for the buys from one reading, the totals
 * the same way, and one status sentence that the home tile, the move page and the full view all give. Never "proceeds",
 * "ticked off" or "Next:".
 *
 * Fictional Sam (tests/helpers/samMove.js), Moving: work stops in October 2027; today 16 November 2026.
 *   By hand: the buys come to £102,400 (TA30 £45,000, TB31 £30,000, cash £27,400); outside the plan £410,000;
 *   £102,400 of it pays for the buys; £307,600 is left over.
 *   Pace: November 2026 to October 2027 is 11 months; £102,400 ÷ 11 = £9,309, to the nearest £100: £9,300.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { moveOf } from '../../../src/answers/plan/move.js';
import { homeOf } from '../../../src/answers/plan/home.js';
import { transitionHtml } from '../../../src/ui/components/TransitionView.js';
import { transitionHeld } from '../../../src/ui/keepHoldingsUi.js';
import { moveInputs } from '../../../src/services/PlanReading.js';
import { sequence } from '../../../src/services/TransitionPlanner.js';
import { noon } from './_plans.js';
import { samMovePlan } from './_samMove.js';

const TODAY = '2026-11-16';

const textOfHtml = (html) => { const el = document.createElement('div'); el.innerHTML = html; return el.textContent.replace(/\s+/g, ' '); };
function fullText(plan) {
  const now = noon(TODAY);
  const mi = moveInputs(plan, { now });
  const held = transitionHeld(plan, plan.holdings, now);
  const seq = sequence(mi.diff, { today: now, startYear: 2027, startMonth: '2027-10' });
  return textOfHtml(transitionHtml({ doc: plan.planDocument, target: mi.target, diff: mi.diff, seq, prog: mi.prog, holdings: plan.holdings, held }));
}

describe('Paying for it: one reading, the same words in both views', () => {
  const plan = samMovePlan();
  const V = moveOf([{ plan }], plan.id, { today: TODAY });

  it('reads Moving, with the move to make', () => {
    expect(V.mode).toBe('move');
    expect(V.ladder).toBe(true);
  });

  it('the home tile and the full view give the same status sentence', () => {
    // by hand: no gilt held in full, TA30 part bought (10,000 of 40,000 units)
    const home = homeOf([{ plan }], plan.id, { today: TODAY }).tools.find((x) => x.id === 'move').result.text;
    expect(home).toMatch(/^0 of 2 gilts bought, and 1 part bought\. \d+% of your plan’s mix is held\.$/);
    expect(fullText(plan)).toContain(home);
  });
});
