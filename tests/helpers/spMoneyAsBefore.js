/**
 * (7.36.0, one clock) The State Pension in a tax year as the code before read it, for the identity tests written for earlier
 * releases: the year's total raised from the year it starts by the rise entered (2.5% where none), and the monthly payment as
 * typed, where the one reader (src/reading/setUpStatePension.js planStatePensionInfo) gives both in the tax year's money,
 * raised from the plan's own prices as the income step is. Those tests read every plan with the old reading put back, so
 * every reading they hold still holds; the move itself is held to tests/oneClock/spInYearMoney.test.js.
 *
 * In a test file (alone, or around spShareAsBefore):
 *   vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spMoneyAsBefore.js')).spMoneyAsBefore(await orig()));
 */
export function spMoneyAsBefore(U) {
  return {
    ...U,
    statePensionInfoFor(settings, allTaxYears, taxYear, now) { return U.statePensionInfoFor(settings, allTaxYears, taxYear, now); }
  };
}
