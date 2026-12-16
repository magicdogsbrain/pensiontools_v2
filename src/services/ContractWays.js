/**
 * The ways of drawing that pay by contract: a ladder of gilts held to pay (the full ladder, the ladder with rotation, the whole
 * schedule bought up front). One list, read by the Decision tool's overlay (DecisionOverlay.js re-exports it) and by the
 * readers of a month record (7.27.0: on these ways a record keeps what is held by kind, its `bond` the gilts alone).
 * Pure: a constant and one test of a record.
 */
export const CONTRACT_IDS = Object.freeze(['full-il-gilt', 'gilt-rotation', 'floor-the-schedule']);

/** Whether a month record was made on a way that pays by contract (the way its overlay stamped on it). */
export const contractRecord = (rec) => !!rec && typeof rec === 'object' && CONTRACT_IDS.includes(rec.strategyId);

/**
 * The "other" holdings a contract record keeps inside its pension (7.27.0: gold, trend and the like, typed beside the gilts and
 * the cash): its amount by class. A contract way has no diversifier sleeve, so on these records "other" is part of the pension
 * total, never a sleeve beside it. 0 for every other record, and for a contract record that holds none.
 */
export function contractOtherOf(rec) {
  if (!contractRecord(rec)) return 0;
  const v = rec.byClass && typeof rec.byClass === 'object' ? +rec.byClass.other : NaN;
  return Number.isFinite(v) && v > 0 ? v : 0;
}
