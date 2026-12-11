/**
 * The nine strategies in three families (7.13.0, Strategies tab), and the two questions that point to one of them. Every
 * strategy stays selectable and Compare still shows all nine: the families only say which kind each is.
 *
 *   1  one invested pot                         Pots & Valves, Buckets in order
 *   2  secured years first, then invested       Gilts to State Pension then shares, Floor to an age then decide,
 *                                               Ladder & Ratchet
 *   3  a secured floor, or everything secured,  Floor & Flex, Floor the schedule, Full index-linked gilt ladder,
 *      for the whole plan                       Gilt ladder + rotation
 *
 *   FAMILIES                          the three, in order, each { id, title, line, ids }
 *   familyOf(strategyId)              the family a strategy is in (null for an id that is not registered)
 *   SECURED, UNTIL                    the two questions' answers
 *   pointedTo({ secured, until })     { family, ids }: the family (and the strategies in it) the answers point to
 */
import { STRATEGY_IDS as S } from './registry.js';

export const FAMILIES = Object.freeze([
  Object.freeze({ id: 'invested', title: 'One invested pot', line: 'Everything stays invested; rules decide what pays you each month. Nothing is bought up front.', ids: Object.freeze([S.POTS_AND_VALVES, S.BUCKETS_IN_ORDER]) }),
  Object.freeze({ id: 'years-first', title: 'Secured years first, then invested', line: 'The first years are bought up front (to your State Pension, or to an age you choose); the rest is invested and pays the years after.', ids: Object.freeze([S.BRIDGE_AND_ENGINE, S.FLOOR_TO_AGE, S.LADDER_AND_RATCHET]) }),
  Object.freeze({ id: 'whole-plan', title: 'Secured for the whole plan', line: 'A floor of income (the essentials, or all of it) is bought for every year of the plan; anything left over is invested.', ids: Object.freeze([S.FLOOR_AND_FLEX, S.FLOOR_THE_SCHEDULE, S.FULL_IL_GILT, S.GILT_ROTATION]) })
]);

export function familyOf(strategyId) {
  return FAMILIES.find((f) => f.ids.includes(strategyId)) || null;
}

/** "How much of your income do you want secured whatever markets do?" */
export const SECURED = Object.freeze([
  Object.freeze({ id: 'none', words: 'None of it: keep it all invested' }),
  Object.freeze({ id: 'essentials', words: 'The essentials' }),
  Object.freeze({ id: 'all', words: 'All of it' })
]);
/** "Until when?" */
export const UNTIL = Object.freeze([
  Object.freeze({ id: 'sp', words: 'Until my State Pension starts' }),
  Object.freeze({ id: 'age', words: 'Until an age I choose' }),
  Object.freeze({ id: 'whole', words: 'For the whole plan' })
]);

/**
 * The family the two answers point to, and the strategies in it that fit best (first) — the rest of the family after.
 * Nothing secured: one invested pot (the second question does not matter). Secured to the State Pension or an age: secured
 * years first. Secured for the whole plan: the essentials → Floor & Flex first; all of it → the full schedule and ladders.
 */
export function pointedTo({ secured = 'none', until = 'whole' } = {}) {
  const fam = (id) => FAMILIES.find((f) => f.id === id);
  const order = (f, first) => ({ family: f.id, ids: [...first, ...f.ids.filter((x) => !first.includes(x))] });
  if (secured !== 'essentials' && secured !== 'all') return order(fam('invested'), []);
  if (until === 'sp') return order(fam('years-first'), [S.BRIDGE_AND_ENGINE]);
  if (until === 'age') return order(fam('years-first'), [S.FLOOR_TO_AGE, S.LADDER_AND_RATCHET]);
  return secured === 'essentials' ? order(fam('whole-plan'), [S.FLOOR_AND_FLEX]) : order(fam('whole-plan'), [S.FLOOR_THE_SCHEDULE, S.FULL_IL_GILT, S.GILT_ROTATION]);
}
