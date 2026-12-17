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

/**
 * (items 1, 2, 4) The Review pages of the corpus that move, for the identity checks of the Review on every plan
 * (tests/testOnWhatYouHold.identity.slow.test.js, tests/whatYouTake.identity.slow.test.js), each with its reasons. A page not
 * named here, and not named by those files for an earlier release, reads exactly as before.
 *   PRICES   the income step's prices said "at April <year> prices"; words only
 *   STAGE    the header's stage said as the plan's chip says it ("saving", "moving"), not "still saving"; words only
 *   TAX_FREE on a gilt ladder way, the income step before tax is the smaller withdrawal that gives the same income after tax
 *            (e.g. a step of £20,000 a year before tax, £1,543 a month after tax, now reads £18,824 before tax, the same
 *            £1,543 after): the ladder costs less, so its chances and what is left move with it
 *   PAYMENTS a What you hold list dated before today: the first year counts the payments left in today's tax year
 */
export const REVIEW_REASONS = Object.freeze({ PRICES, STAGE, TAX_FREE, PAYMENTS });
const REVIEW_MOVES = Object.freeze({
  'corpus 02-pnv-draft.json (full-il-gilt)': ['PRICES'],
  'corpus 02-pnv-draft.json (gilt-rotation)': ['PRICES'],
  'corpus 02-pnv-draft.json (own)': ['PRICES'],
  'corpus 05-saver-committed.json (own)': ['STAGE'],
  'corpus 07-pre-6.13-flat-params.json (full-il-gilt)': ['PRICES'],
  'corpus 07-pre-6.13-flat-params.json (gilt-rotation)': ['PRICES'],
  'corpus 07-pre-6.13-flat-params.json (own)': ['PRICES'],
  'corpus 09-couple-a.json (full-il-gilt)': ['PRICES'],
  'corpus 09-couple-a.json (gilt-rotation)': ['PRICES'],
  'corpus 09-couple-a.json (own)': ['PRICES'],
  'corpus 10-couple-b.json (full-il-gilt)': ['STAGE'],
  'corpus 10-couple-b.json (gilt-rotation)': ['STAGE'],
  'corpus 10-couple-b.json (own)': ['STAGE'],
  'corpus 11-guest-demo.json (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'corpus 11-guest-demo.json (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'corpus 11-guest-demo.json (own)': ['PRICES'],
  'corpus 18-moved-to-new-plan-next.json (own)': ['PAYMENTS', 'PRICES'],
  'corpus 19-back-to-work-saving.json (full-il-gilt)': ['STAGE'],
  'corpus 19-back-to-work-saving.json (gilt-rotation)': ['STAGE'],
  'corpus 19-back-to-work-saving.json (own)': ['STAGE'],
  'stored linked-a.json (full-il-gilt)': ['PRICES'],
  'stored linked-a.json (gilt-rotation)': ['PRICES'],
  'stored linked-a.json (own)': ['PRICES'],
  'stored linked-b.json (full-il-gilt)': ['STAGE'],
  'stored linked-b.json (gilt-rotation)': ['STAGE'],
  'stored linked-b.json (own)': ['STAGE'],
  'stored open-pots-and-valves.json (full-il-gilt)': ['PRICES'],
  'stored open-pots-and-valves.json (gilt-rotation)': ['PRICES'],
  'stored open-pots-and-valves.json (own)': ['PRICES'],
  'stored saver-from-answer.json (own)': ['STAGE'],
  'stored successor.json (own)': ['PAYMENTS', 'PRICES'],
  'walk households-a.json apart 0 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json apart 0 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json apart 0 (own)': ['PRICES'],
  'walk households-a.json apart 1 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-a.json apart 1 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-a.json apart 1 (own)': ['STAGE'],
  'walk households-a.json bigsmall 0 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json bigsmall 0 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json bigsmall 0 (own)': ['PRICES'],
  'walk households-a.json bigsmall 1 (full-il-gilt)': ['PRICES'],
  'walk households-a.json bigsmall 1 (gilt-rotation)': ['PRICES'],
  'walk households-a.json bigsmall 1 (own)': ['PRICES'],
  'walk households-a.json finalsalary 1 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json finalsalary 1 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json finalsalary 1 (own)': ['PRICES'],
  'walk households-a.json home 1 (own)': ['PRICES'],
  'walk households-a.json locked 1 (full-il-gilt)': ['STAGE'],
  'walk households-a.json locked 1 (gilt-rotation)': ['STAGE'],
  'walk households-a.json locked 1 (own)': ['STAGE'],
  'walk households-a.json same 0 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json same 0 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json same 0 (own)': ['PRICES'],
  'walk households-a.json same 1 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json same 1 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json same 1 (own)': ['PRICES'],
  'walk households-a.json single 0 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json single 0 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json single 0 (own)': ['PRICES'],
  'walk households-a.json unmarried 0 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json unmarried 0 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-a.json unmarried 0 (own)': ['PRICES'],
  'walk households-a.json unmarried 1 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-a.json unmarried 1 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-a.json unmarried 1 (own)': ['STAGE'],
  'walk households-b.json apart 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json apart 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json apart 0 (own)': ['STAGE'],
  'walk households-b.json apart 1 (full-il-gilt)': ['STAGE'],
  'walk households-b.json apart 1 (gilt-rotation)': ['STAGE'],
  'walk households-b.json apart 1 (own)': ['STAGE'],
  'walk households-b.json ladder 0 (full-il-gilt)': ['STAGE'],
  'walk households-b.json ladder 0 (gilt-rotation)': ['STAGE'],
  'walk households-b.json ladder 0 (own)': ['STAGE'],
  'walk households-b.json large 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json large 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json large 0 (own)': ['STAGE'],
  'walk households-b.json large 1 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json large 1 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json large 1 (own)': ['STAGE'],
  'walk households-b.json oneDrawing 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json oneDrawing 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json oneDrawing 0 (own)': ['STAGE'],
  'walk households-b.json oneDrawing 1 (full-il-gilt)': ['PRICES', 'TAX_FREE'],
  'walk households-b.json oneDrawing 1 (gilt-rotation)': ['PRICES', 'TAX_FREE'],
  'walk households-b.json oneDrawing 1 (own)': ['PRICES'],
  'walk households-b.json sameYear 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json sameYear 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json sameYear 0 (own)': ['STAGE'],
  'walk households-b.json sameYear 1 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json sameYear 1 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk households-b.json sameYear 1 (own)': ['STAGE'],
  'walk households-b.json single 0 (full-il-gilt)': ['STAGE'],
  'walk households-b.json single 0 (gilt-rotation)': ['STAGE'],
  'walk households-b.json single 0 (own)': ['STAGE'],
  'walk households-b.json small 0 (full-il-gilt)': ['STAGE'],
  'walk households-b.json small 0 (gilt-rotation)': ['STAGE'],
  'walk households-b.json small 0 (own)': ['STAGE'],
  'walk households-b.json small 1 (full-il-gilt)': ['STAGE'],
  'walk households-b.json small 1 (gilt-rotation)': ['STAGE'],
  'walk households-b.json small 1 (own)': ['STAGE'],
  'walk savers.json ahead 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk savers.json ahead 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk savers.json ahead 0 (own)': ['STAGE'],
  'walk savers.json large3 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk savers.json large3 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk savers.json large3 0 (own)': ['STAGE'],
  'walk savers.json onCourse 0 (full-il-gilt)': ['STAGE', 'TAX_FREE'],
  'walk savers.json onCourse 0 (gilt-rotation)': ['STAGE', 'TAX_FREE'],
  'walk savers.json onCourse 0 (own)': ['STAGE']
});
/** The reasons a Review page of the corpus moves, joined, or null when it reads as before. */
export function reviewMoveOf(name) {
  const r = REVIEW_MOVES[name];
  return r ? r.map((k) => REVIEW_REASONS[k]).join('; ') : null;
}

/**
 * (item 4) The lock seeds the Decision tool's income schedule from the plan (PlanCommit.seedDecisionFromStress): the plan of
 * record (History's plan, year by year) reads the plan's own steps where it read the first step raised with prices, or a
 * schedule left from an earlier version of the plan. A month worked out on a plan not locked carries the schedule in the
 * Decision settings it is stamped with.
 */
export const SCHEDULE = 'the plan of record reads the plan\'s own income schedule, seeded at the lock';
/**
 * The corpus plans whose plan of record moves, with the clocks it moves at: 06 holds income steps its Decision settings did
 * not hold (the plan of record took the first step, raised with prices, for every year); 07's Decision copy of its schedule
 * was a year shorter than the plan's, so its last year read the year before's figure (read after April, that year is past).
 */
export const SCHEDULE_OF_RECORD = Object.freeze({ '06-pre-6.4-no-timing': ['corpus', 'lastBeforeApril', 'afterApril'], '07-pre-6.13-flat-params': ['corpus', 'lastBeforeApril'] });
/** The months whose record's stamp of the Decision settings moves with the schedule: [plan, reading]. */
export const SCHEDULE_STAMP = Object.freeze([
  ['corpus 07-pre-6.13-flat-params.json', 'own.month.record'],
  ['corpus 07-pre-6.13-flat-params.json', 'ladder.month.record'],
  ['corpus 09-couple-a.json', 'own.month.record'],
  ['corpus 09-couple-a.json', 'ladder.month.record'],
  ['corpus 10-couple-b.json', 'own.month.record'],
  ['corpus 10-couple-b.json', 'ladder.month.record'],
  ['stored linked-a.json', 'own.month.record'],
  ['stored linked-a.json', 'ladder.month.record'],
  ['stored linked-b.json', 'own.month.record'],
  ['stored linked-b.json', 'ladder.month.record'],
  ['walk households-a.json locked 1', 'own.month.record'],
  ['walk households-a.json locked 1', 'ladder.month.record'],
  ['walk households-b.json ladder 0', 'own.month.record'],
  ['walk households-b.json ladder 0', 'ladder.month.record']
]);

/** (item 4) A month recorded on a gilt ladder way keeps no pot move ("Move £… Bond→Equity"): the way never gives one. */
export const NO_REBALANCE = 'a month on a gilt ladder way keeps no pot move: the way never gives one';
/** The months recorded on a gilt ladder way whose record kept such a move: [plan, reading]. */
export const NO_REBALANCE_RECORDS = Object.freeze([
  ['corpus 01-fresh-default.json', 'ladder.month.record'],
  ['corpus 02-pnv-draft.json', 'ladder.month.record'],
  ['corpus 03-gilt-ladder-locked.json', 'own.month.record'],
  ['corpus 07-pre-6.13-flat-params.json', 'own.month.record'],
  ['corpus 07-pre-6.13-flat-params.json', 'ladder.month.record'],
  ['corpus 08-dotted-keys.json', 'ladder.month.record'],
  ['corpus 09-couple-a.json', 'ladder.month.record'],
  ['corpus 10-couple-b.json', 'ladder.month.record'],
  ['corpus 11-guest-demo.json', 'ladder.month.record'],
  ['corpus 12-lumpy-db-gia.json', 'ladder.month.record'],
  ['corpus 13-stopped-drawing-since.json', 'own.month.record'],
  ['corpus 18-moved-to-new-plan-next.json', 'ladder.month.record'],
  ['corpus 19-back-to-work-saving.json', 'ladder.month.record'],
  ['corpus 20-locked-start-after-stop.json', 'own.month.record'],
  ['stored linked-a.json', 'ladder.month.record'],
  ['stored linked-b.json', 'ladder.month.record'],
  ['stored locked-ladder-before-kept-yield.json', 'own.month.record'],
  ['stored open-pots-and-valves.json', 'ladder.month.record'],
  ['stored saved-list.json', 'ladder.month.record'],
  ['stored successor.json', 'ladder.month.record'],
  ['walk households-a.json apart 0', 'ladder.month.record'],
  ['walk households-a.json apart 1', 'ladder.month.record'],
  ['walk households-a.json bigsmall 0', 'ladder.month.record'],
  ['walk households-a.json bigsmall 1', 'ladder.month.record'],
  ['walk households-a.json finalsalary 0', 'ladder.month.record'],
  ['walk households-a.json finalsalary 1', 'ladder.month.record'],
  ['walk households-a.json home 0', 'ladder.month.record'],
  ['walk households-a.json home 1', 'ladder.month.record'],
  ['walk households-a.json locked 0', 'own.month.record'],
  ['walk households-a.json locked 1', 'ladder.month.record'],
  ['walk households-a.json same 0', 'ladder.month.record'],
  ['walk households-a.json same 1', 'ladder.month.record'],
  ['walk households-a.json single 0', 'ladder.month.record'],
  ['walk households-a.json unmarried 0', 'ladder.month.record'],
  ['walk households-a.json unmarried 1', 'ladder.month.record'],
  ['walk households-b.json apart 0', 'ladder.month.record'],
  ['walk households-b.json apart 1', 'ladder.month.record'],
  ['walk households-b.json ladder 0', 'ladder.month.record'],
  ['walk households-b.json ladder 1', 'own.month.record'],
  ['walk households-b.json large 0', 'ladder.month.record'],
  ['walk households-b.json large 1', 'ladder.month.record'],
  ['walk households-b.json oneDrawing 0', 'ladder.month.record'],
  ['walk households-b.json oneDrawing 1', 'ladder.month.record'],
  ['walk households-b.json sameYear 0', 'ladder.month.record'],
  ['walk households-b.json sameYear 1', 'ladder.month.record'],
  ['walk households-b.json single 0', 'ladder.month.record'],
  ['walk households-b.json small 0', 'ladder.month.record'],
  ['walk households-b.json small 1', 'ladder.month.record'],
  ['walk savers.json ahead 0', 'ladder.month.record'],
  ['walk savers.json large3 0', 'ladder.month.record'],
  ['walk savers.json onCourse 0', 'ladder.month.record']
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
