/**
 * (7.44.0, the age the test counts from: PlanTiming.runStartAgeOf) The made-up plans whose readings move when every test counts
 * from the first year's age worked out from the plan's age, never the stored copy: the plans whose stored copy is stale, and no
 * other. Pat (tests/helpers/patHeld.js) is 64 on 10 September 2026 and, by her State Pension date (14 March 2029, at 67), born on
 * 14 March 1962, so she reaches 65 in 2026/27, her plan's first tax year; the stored copy says 64. Pat at the end of her plan
 * (tests/helpers/patEnded.js) reaches 65 in May 2000, her first tax year; the stored copy says 64. Every age their pages say moves
 * on by one ("from age 64 to 92" is now "from age 65 to 93"; at the end of her plan, the age it runs to), with the ladder's ages; their counts do
 * not move, while the figures that hang on an age move with it (a rotation's later years: what is left in a poor run, what is
 * not paid when it falls short). Sam (tests/helpers/samRelock.js) is 60 on 1 April 2026 with a State Pension date of 10 May 2033
 * (a birthday in May), so reaches 61 in 2026/27; the stored copy says 60. Every figure is made up.
 *
 *   RUN_AGE_WHY            the why every earlier identity test names
 *   withRunAgeMoves(MOVES, moved)   MOVES with each plan's readings in `moved` ({ name: [reading…] }) named, joined to any why
 *                          the plan's reading already has
 */
export const RUN_AGE_WHY = '(7.44.0) the age the test counts from is the one worked out from the plan’s age, never a stale stored copy: Pat’s and Sam’s ages move on by one (Pat from 65, was 64; at the end of her plan the age it runs to one on; Sam from 61, was 60), and the figures that hang on an age with them; no count moves';

export function withRunAgeMoves(moves, moved) {
  const out = { ...(moves || {}) };
  for (const [name, keys] of Object.entries(moved)) {
    const m = { ...(out[name] || {}) };
    for (const k of keys) m[k] = m[k] ? m[k] + '; and ' + RUN_AGE_WHY : RUN_AGE_WHY;
    out[name] = m;
  }
  return out;
}
