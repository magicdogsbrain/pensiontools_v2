/**
 * (one birthday: PlanTiming.birthdayOf / bornOf, the one reader of a plan's birthday) The made-up plans whose readings move in
 * the earlier identity tests, and why. Before, the State Pension's age on its day ("starts at 66 and 7 months (14 March 2032)")
 * was counted from a birthday on the day the age was given, while every other age in the plan was counted from a birthday on the
 * State Pension date's day. On every plan whose State Pension date is not on the day its age was given, the age said on that
 * date now is the age every other line of the plan counts ("starts at 67 (14 March 2032)"): the Review's life line, the life
 * line, Settings' income line. On a plan still saving, the State Pension age the saving answers are handed moves with it (the
 * age on its day by the plan's birthday). No count, no recorded month and no plan of record moves on any of these plans.
 *
 *   ONE_BIRTHDAY_WHY               the why every earlier identity test names
 *   SP_WORDS_PLANS                 the plans whose State Pension words move (every corpus they are read in)
 *   SAVER_PLANS                    of those, the plans still saving (their saving answers' State Pension age moves too)
 *   withOneBirthdayMoves(MOVES, moved)   MOVES with each plan's readings in `moved` ({ name: [reading…] }) named, joined to
 *                                  any why the plan's reading already has
 *   onePerPlan(names, keys)        { name: keys } for each name
 *   withOneBirthdayWords(map, names)     a { name: why } map with each name's why joined to ONE_BIRTHDAY_WHY
 */
export const ONE_BIRTHDAY_WHY = '(one birthday) the State Pension’s age on its day is counted from the birthday every age in the plan reads, not from the day the age was given: words only (on a plan still saving, the State Pension age its saving answers are handed); no count moves';

export const SAVER_PLANS = Object.freeze([
  'corpus 05-saver-committed.json', 'corpus 10-couple-b.json', 'corpus 19-back-to-work-saving.json', 'stored linked-b.json',
  'stored saver-from-answer.json', 'walk households-a.json locked 1', 'walk households-b.json ladder 0'
]);

export const SP_WORDS_PLANS = Object.freeze([
  ...SAVER_PLANS,
  'alex buckets-in-order', 'alex pots-and-valves', 'alex pots-and-valves, a lump sum',
  'corpus 02-pnv-draft.json', 'corpus 03-gilt-ladder-locked.json', 'corpus 04-buckets-running.json', 'corpus 07-pre-6.13-flat-params.json',
  'corpus 09-couple-a.json', 'corpus 12-lumpy-db-gia.json', 'corpus 13-stopped-drawing-since.json', 'corpus 18-moved-to-new-plan-next.json',
  'corpus 18-moved-to-new-plan.json', 'corpus 19-back-to-work.json', 'corpus 20-locked-start-after-stop.json',
  'jo on the rotation, a lump sum expected', 'jo, nothing kept', 'jo, what she takes kept',
  'stored closed.json', 'stored linked-a.json', 'stored locked-ladder-before-kept-yield.json', 'stored locked-with-months.json',
  'stored open-pots-and-valves.json', 'stored saved-list.json', 'stored successor.json',
  'walk households-a.json locked 0', 'walk households-b.json ladder 1',
  'pat in her plan’s last tax year', 'pat with the list', 'pat without the list', 'robin and lee, robin’s plan',
  'robin, the State Pension date put right after the age was saved', 'sam locked again, 2031-04-25', 'sam locked once, 2028-04-25'
]);

export function withOneBirthdayMoves(moves, moved) {
  const out = { ...(moves || {}) };
  for (const [name, keys] of Object.entries(moved)) {
    const m = { ...(out[name] || {}) };
    for (const k of keys) m[k] = m[k] ? m[k] + '; and ' + ONE_BIRTHDAY_WHY : ONE_BIRTHDAY_WHY;
    out[name] = m;
  }
  return out;
}

export const onePerPlan = (names, keys) => Object.fromEntries(names.map((n) => [n, keys]));

export function withOneBirthdayWords(map, names) {
  const out = { ...(map || {}) };
  for (const n of names) out[n] = out[n] ? out[n] + '; and ' + ONE_BIRTHDAY_WHY : ONE_BIRTHDAY_WHY;
  return out;
}
