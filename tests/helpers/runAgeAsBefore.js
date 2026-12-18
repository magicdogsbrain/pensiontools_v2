/**
 * (7.44.0) The first year's age as it was counted before 7.44.0: the stored copy `shapeAgeNow`, never the age worked out from the
 * plan's age (PlanTiming.runStartAgeOf). For a fixture built through the app's own lock code before then, which keeps the version
 * it was locked under (as tests/helpers/spShareAsBefore.js does for the State Pension's share): vi.doMock the module with this.
 */
export function runAgeAsBefore(orig) {
  return { ...orig, runStartAgeOf: (s) => +(s && s.shapeAgeNow) || 57, withRunAge: (s) => s };
}
