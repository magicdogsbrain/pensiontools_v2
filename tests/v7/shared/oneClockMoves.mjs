/**
 * The fifth change the pinned answer corpora allow (answers.sameYear.test.js, answers.flat.test.js): one clock for the State
 * Pension (7.36.0). A person known by age alone whose State Pension age as the law stands has months (66 and 6 months, 67 and
 * 6 months: born between 6 April 1960 and 5 March 1961, or between 6 April 1977 and 5 April 1978) has it start in the year
 * of the run its day falls in, that year paying its share by its weeks (StatePensionStart.spOnAgeGrid), where the answers
 * rounded the months up to the next whole year and paid that year whole; the words say the age in years and months; the
 * rows of ages take the first whole age it is paid at, and "already stopped" reads the age with its months.
 *
 * And every answer run on a kept plan (the plan path: keep/planPath.js) counts the first tax year of a State Pension still to
 * come by its weeks from its day to 5 April, the Decision tool's count, where it counted whole months from its month.
 *
 * A case moves only when someone in it has a State Pension still to come on the case's day, or an age with months
 * (`spMonthsCase`, worked out on its own from the inputs and the day): someone with none, or one already being paid, holds;
 * answers.oneClock.json holds each moved case (by index) with the hash it gives since — Node 24 as `hash`, another Node in
 * `byNode` where it differs. Every other case still hashes as its level pin says.
 *
 *   V7_PIN_ONE_CLOCK=1   pins the cases of the corpus run that move, on this Node
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spLawOf } from '../../../src/services/StatePensionStart.js';

const FILE = resolve(process.cwd(), 'tests/v7/shared/answers.oneClock.json');
const NODE = process.versions.node.split('.')[0];
export const PIN_ONE_CLOCK = process.env.V7_PIN_ONE_CLOCK === '1';
const WHY = 'One clock for the State Pension (7.36.0): a person whose State Pension age as the law stands has months has it start in the year its day falls in, with that year\'s share by its weeks, never the months rounded up to the next whole year; the words say the years and months; and every answer run on a kept plan counts a State Pension\'s first tax year by its weeks to 5 April. Only cases with a State Pension still to come, or an age with months, move. Written by V7_PIN_ONE_CLOCK=1 (tests/v7/shared/oneClockMoves.mjs).';

/**
 * Does anyone in the case have a State Pension still to come on the case's day (the law's age, for their age, above it), or a
 * State Pension age with months?
 */
export function spMonthsCase(inputs, env) {
  const today = env && env.today;
  return ['you', 'partner'].some((who) => {
    const p = inputs && inputs[who];
    if (!p || typeof p.age !== 'number') return false;
    const law = spLawOf(p.age, today);
    if (!law) return false;
    const none = p.statePension && p.statePension.kind === 'none';
    return law.months > 0 || (!none && law.at > p.age);
  });
}

/** The one-clock pins of one corpus ('sameYear' | 'flat'): { has(k), wanted(k), record(k, hash), save() }. */
export function oneClockMovesOf(corpus) {
  const all = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { why: WHY, sameYear: {}, flat: {} };
  const moves = all[corpus] || (all[corpus] = {});
  return {
    has: (k) => Object.prototype.hasOwnProperty.call(moves, String(k)),
    wanted: (k) => { const x = moves[String(k)]; return x && ((x.byNode && x.byNode[NODE]) || x.hash); },
    record: (k, hash) => {
      const key = String(k);
      const x = moves[key] || {};
      if (NODE === '24' || !x.hash) moves[key] = { ...x, hash: NODE === '24' ? hash : x.hash || hash };
      if (NODE !== '24' && moves[key].hash !== hash) moves[key] = { ...moves[key], byNode: { ...(moves[key].byNode || {}), [NODE]: hash } };
    },
    save: () => {
      const fresh = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { sameYear: {}, flat: {} };
      Object.assign(all, { ...fresh, why: WHY, [corpus]: Object.fromEntries(Object.entries(moves).sort((a, b) => Number(a[0]) - Number(b[0]))) });
      writeFileSync(FILE, JSON.stringify(all, null, 1) + '\n');
    }
  };
}
