/**
 * Moving's page with the words put right once work has stopped (tests/savingAndMovingTrue.test.js, item 5) put back as they
 * were, so the older "reads as before" checks can prove that nothing else on the page moved: the line under the heading, and
 * the "keep my mix to the stop" line under this year's step, which a stopped plan no longer shows. A page of a plan still
 * saving is returned as it is. Every plan is made up.
 *
 *   movingHtmlAsBefore(html, M, { locked })   the page as it read before, from the page as it reads now
 */
import { MOVING_STOPPED_WORDS } from '../../src/ui/movingByClassView.js';

const WAS_HEAD = 'Your pension by class (shares, bonds, cash, other), your plan’s mix, and the path between them before you stop.';
const STEP_END = 'costs and tax on a sale outside a pension are not counted here.</p>';
const WAS_CHOSEN = '<p class="hint">You chose to keep your saving mix to the stop (“Start moving” is none), so this year’s step only keeps it there. The move to your plan’s mix comes at the stop, all at once.</p>';
const WAS_KEEP = '<button type="button" class="risk-btn" data-on-click="setMoveWindow(0)">I’ll keep my mix to the stop</button> <span class="hint">(this sets “Start moving” to none; you can change it back above)</span>';

export function movingHtmlAsBefore(html, M, { locked = false } = {}) {
  if (!M || !M.stopped || typeof html !== 'string') return html;
  let h = html.replace(MOVING_STOPPED_WORDS, WAS_HEAD);
  const was = M.window === 0 && M.windowChosen ? WAS_CHOSEN : !locked ? WAS_KEEP : '';
  if (was && !M.keep) h = h.replace(STEP_END, STEP_END + was);
  return h;
}
