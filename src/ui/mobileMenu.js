/**
 * The phone's "More" sheet: the tabs that do not fit the bottom bar (Budget, Stress, Strategies, Decide). Moved out of
 * index.html's openMobileMore in 6.20.2, when Transition — what you hold, and the move into the plan — got its place:
 * until then a phone could not reach it at all (research/v7/square-one-audit.md §1).
 */

/** The tabs the More sheet holds: the bottom bar's More button lights up while one of them is open. */
export const MORE_TABS = Object.freeze(['accumulation', 'transition', 'household', 'tools']);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * @param {{ version: string, householdVisible: boolean, accumulationVisible?: boolean, transitionName?: string|null }} o  the
 *   app's version; whether the Household tab is shown; whether the Saving tab is shown (the stage hides it from
 *   someone retired, on the desktop and here alike); the Transition tab's name now (7.11.1)
 * @returns {string} the sheet's buttons
 */
export function moreSheetHtml({ version, householdVisible, accumulationVisible = true, transitionName = null }) {
  return '<button type="button" data-on-click="closeMobileSheet(); openWhatsNew();">&#127381; What\'s new (v' + version + ')</button>'
    + (accumulationVisible ? '<button type="button" data-on-click="mobileGo(\'accumulation\')">&#128176; Saving</button>' : '')
    // the Moving tab (7.17.0, keepHoldingsUi.transitionTabName: one name for every plan)
    + '<button type="button" data-on-click="mobileGo(\'transition\')">&#128260; ' + esc(transitionName || 'Moving') + ': your timeline and your mix</button>'
    + (householdVisible ? '<button type="button" data-on-click="mobileGo(\'household\')">&#128106; Household (couples)</button>' : '')
    // Tools (7.23.0): an annuity quote, a gilt ladder priced, the kinds of investment; every plan, every stage
    + '<button type="button" data-on-click="mobileGo(\'tools\')">&#128295; Tools: an annuity quote, a gilt ladder, kinds of investment</button>'
    + '<button type="button" data-on-click="closeMobileSheet(); switchToTab(\'strategies\'); setTimeout(() => showStrategyPage(\'assumptions\'), 300);">&#128203; Assumptions &amp; data</button>';
}
