/**
 * (the steps' prices year, PlanTiming.stepsPricesYearOf) The made-up plans whose readings move when an unlocked plan's steps are
 * in the current tax year's prices: the two unlocked plans whose first tax year (2025/26) is behind the day they are read on.
 * Their Review named their figures "at April 2025 prices" and said this year's sums a year of prices (the 4% assumed for
 * 2025/26) above what the test today counts from today; now "at April 2026 prices" and the sums as counted. Nothing else of
 * theirs moves (tests/relockSteps.identity.slow.test.js reads them against the tree before). Every figure is made up.
 */
export const STEPS_PRICES_WHY = 'an unlocked plan’s steps are in this tax year’s prices, as its test today counts them: the Review says “at April 2026 prices” (it said April 2025) and this year’s sums are no longer raised by the 4% assumed for 2025/26';
export const STEPS_PRICES_PLANS = Object.freeze(['corpus 18-moved-to-new-plan-next.json', 'stored successor.json']);
/** { name: { review: why } } for the tests that name a move by reading. */
export const STEPS_PRICES_MOVES = Object.freeze(Object.fromEntries(STEPS_PRICES_PLANS.map((n) => [n, Object.freeze({ review: STEPS_PRICES_WHY })])));
