/**
 * The readings the identity checks name as moving with one figure for an income step (F1b, item 1:
 * tests/oneFigureForTheStep.test.js), each with why. Every other reading stays exactly as it was. Every plan is made up.
 *
 *   PRICES   every figure in the plan's own prices names them in the same words: "at April 2026 prices" (the Review's income
 *            step said "in the prices of the plan's first year (2026/27)")
 *   MONTH    the plan's month on a gilt ladder is said in the tax year's money (raised with prices since the plan's figures
 *            were set), labelled: from your pension before tax, with other income all income before tax, and after tax
 *   TAX_FREE the plan takes a quarter of each pension payment tax-free: on a way that buys its income the step before tax is
 *            the smaller withdrawal that gives the same income after tax, as Pots & Valves already took it, so the ladder
 *            costs less and more is left over
 *   PAYMENTS (item 2: tests/paymentsLeft.test.js) a plan not locked whose figures are what is held, dated before today, is
 *            priced from today: its first year counts the payments left in today's tax year, never the months between the
 *            figure's day and today, nor a tax year that has ended
 */
export const PRICES = 'the income step names the prices it is in as "at April <year> prices", the same words on every page';
export const MONTH = 'the plan\'s month on a gilt ladder is said in the tax year\'s money, from the pension before tax, and after tax';
export const TAX_FREE = 'a quarter of each payment is tax-free: a way that buys its income buys the smaller withdrawal that gives the same income after tax';

export const PAYMENTS = 'priced from today: the first year counts the payments left in today\'s tax year, never months before today';

/**
 * The plans not locked whose figures are a What you hold list dated before 12 December 2026, the day they are read: two
 * dated September 2026 (the first year now counts the 4 payments December to March, not the 7 from September), and two dated
 * March 2025 on a plan stopped in 2023 (the run no longer re-lives 2025/26 from 64 for 28 years: it is the 4 payments left in
 * 2026/27 and 27 years from 65).
 */
export const PAYMENTS_HELD = Object.freeze(['corpus 12-lumpy-db-gia.json', 'corpus 18-moved-to-new-plan-next.json', 'stored saved-list.json', 'stored successor.json']);

/** (item 4) The Review's header says the stage in the words the plan's chip says: "saving" or "moving", never "still saving". */
export const STAGE = 'the Review\'s header says the stage the plan\'s chip says (saving or moving), not "still saving"';
/** The plans still saving: every one whose Review header said "still saving". */
export const STAGE_SAVERS = Object.freeze([
  'corpus 05-saver-committed.json',
  'corpus 10-couple-b.json',
  'corpus 19-back-to-work-saving.json',
  'stored linked-b.json',
  'stored saver-from-answer.json',
  'walk households-a.json apart 1',
  'walk households-a.json locked 1',
  'walk households-a.json unmarried 1',
  'walk households-b.json apart 0',
  'walk households-b.json apart 1',
  'walk households-b.json ladder 0',
  'walk households-b.json large 0',
  'walk households-b.json large 1',
  'walk households-b.json oneDrawing 0',
  'walk households-b.json sameYear 0',
  'walk households-b.json sameYear 1',
  'walk households-b.json single 0',
  'walk households-b.json small 0',
  'walk households-b.json small 1',
  'walk savers.json ahead 0',
  'walk savers.json large3 0',
  'walk savers.json onCourse 0'
]);

/** Adds `why` to each plan's readings `keys` in `moved` ({ name: { key: why } }), joined to any reason already named. */
export function nameMoves(moved, why, keys, names) {
  for (const n of names) {
    moved[n] = { ...(moved[n] || {}) };
    for (const k of keys) moved[n][k] = moved[n][k] ? moved[n][k] + '; and ' + why : why;
  }
  return moved;
}

/** The plans whose Review income step now names its prices, and nothing else of the Review had moved (the Review read on 12 December 2026). */
export const PRICES_REVIEW = Object.freeze([
  'corpus 02-pnv-draft.json', 'corpus 07-pre-6.13-flat-params.json', 'corpus 09-couple-a.json', 'corpus 11-guest-demo.json',
  'corpus 18-moved-to-new-plan-next.json', 'stored linked-a.json', 'stored open-pots-and-valves.json', 'stored successor.json',
  'walk households-a.json same 0', 'walk households-a.json same 1', 'walk households-a.json apart 0', 'walk households-a.json finalsalary 1',
  'walk households-a.json bigsmall 0', 'walk households-a.json bigsmall 1', 'walk households-a.json unmarried 0', 'walk households-a.json home 1',
  'walk households-a.json single 0', 'walk households-b.json oneDrawing 1'
]);

/** With the plans whose Review already moved for another reason named in each check, every plan whose Review states its income step. */
export const PRICES_ALL = Object.freeze([...PRICES_REVIEW, 'corpus 12-lumpy-db-gia.json', 'stored saved-list.json', 'walk households-a.json finalsalary 0', 'walk households-a.json home 0']);

/** The plans that take a quarter of each payment tax-free, read on a way that buys its income. */
export const TAX_FREE_LADDER = Object.freeze([
  'corpus 11-guest-demo.json', 'walk households-a.json same 0', 'walk households-a.json same 1', 'walk households-a.json apart 0',
  'walk households-a.json apart 1', 'walk households-a.json finalsalary 0', 'walk households-a.json finalsalary 1',
  'walk households-a.json bigsmall 0', 'walk households-a.json unmarried 0', 'walk households-a.json unmarried 1',
  'walk households-a.json home 0', 'walk households-a.json home 1', 'walk households-a.json single 0',
  'walk households-b.json sameYear 0', 'walk households-b.json sameYear 1', 'walk households-b.json apart 0',
  'walk households-b.json oneDrawing 0', 'walk households-b.json oneDrawing 1', 'walk households-b.json large 0',
  'walk households-b.json large 1', 'walk savers.json onCourse 0', 'walk savers.json ahead 0', 'walk savers.json large3 0'
]);

/** Of those, the ones whose "Does it last?" on the ladder moves (the rest already bought the ladder with money to spare in the same futures). */
export const TAX_FREE_LASTS = Object.freeze(['walk households-a.json finalsalary 0', 'walk households-a.json home 0']);

/** The locked gilt ladder plans whose month (the Decision tool's note and the record it stores) is read on 12 December 2026. */
export const MONTH_LOCKED = Object.freeze(['corpus 03-gilt-ladder-locked.json', 'corpus 13-stopped-drawing-since.json', 'walk households-a.json locked 0', 'walk households-b.json ladder 1']);
