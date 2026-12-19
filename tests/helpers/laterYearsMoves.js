/**
 * (the money held for later years, a gilt ladder tested on what is held: strategies/GiltRotation.js runRotationPath) The made-up
 * plans whose readings move in this round, and why, for this round's identity test (tests/laterYearsMoney.identity.slow.test.js)
 * and the earlier ones that read the same plans. Two changes, both on the gilt ladder ways tested on what is held:
 *  (0) after a sale on a fall, a year whose gilt was sold no longer brings what it paid above its need into the cash as well as in
 *      the sale's proceeds (it was counted twice). On its own this makes Pat with the list's count worse (56 of 60 pay in full, it
 *      was 59) and Kim's years paid fewer (30.7 of 32 on average, it was 31.1).
 *  (1) a year whose own money runs short is paid from the ladder years held for later (and after a sale from the sleeve), counts
 *      as paid, and a future falls short only in a year nothing held can pay. The count says it in one sentence after it.
 * Every person and figure is made up.
 *
 *   LATER_YEARS_WHY         the why the earlier identity tests name
 *   LATER_YEARS_MOVED       { plan: [reading…] } the readings that move in every corpus that reads these plans with these readings
 *   withLaterYearsMoves(MOVES, names)   MOVES with each named plan's readings in LATER_YEARS_MOVED named, joined to any why the
 *                           reading already has
 */
export const LATER_YEARS_WHY = '(later years) a year its own money cannot pay is paid from the ladder years held for later and counts as paid, said after the count; after a sale on a fall a sold year’s surplus is counted once';

const FIVE = ['review', 'stress', 'lead', 'fromHere', 'ladder'];
export const LATER_YEARS_MOVED = Object.freeze({
  'pat with the list': FIVE,
  kim: FIVE,
  'kim, what she takes kept': FIVE,
  // on these the count does not move: the Review's what-if rows (a higher income) do
  'pat without the list': ['review'],
  'jo on the rotation, a lump sum expected': ['review']
});

export function withLaterYearsMoves(moves, names = Object.keys(LATER_YEARS_MOVED)) {
  const out = { ...(moves || {}) };
  for (const name of names) {
    const m = { ...(out[name] || {}) };
    for (const k of LATER_YEARS_MOVED[name]) m[k] = m[k] ? m[k] + '; and ' + LATER_YEARS_WHY : LATER_YEARS_WHY;
    out[name] = m;
  }
  return out;
}
