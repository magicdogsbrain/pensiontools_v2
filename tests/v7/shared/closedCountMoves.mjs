/**
 * The seventh change the pinned answer corpora allow (answers.sameYear.test.js, answers.flat.test.js): a year before the
 * pension opens that is not paid is a year that falls short, in the count itself (7.39.0). The plan kept from an answer
 * takes from the pension from the first tax year that starts with its holder at the pension age (7.36.0, one date); a year
 * before that the money outside the pension cannot pay in full now counts as short in every future, where it was counted
 * as paid. Such a year can fall in the plan only when the drawing starts at or before the pension age (57 at most), so a
 * case moves only when its answer starts drawing at 57 or younger (`closedCase`); answers.closedCount.json holds each moved
 * case (by index) with the hash it gives since, Node 24 as `hash`, another Node in `byNode` where it differs. Every other case
 * still hashes as before.
 *
 *   V7_PIN_CLOSED_COUNT=1   pins the cases of the corpus run that move, on this Node
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve(process.cwd(), 'tests/v7/shared/answers.closedCount.json');
const NODE = process.versions.node.split('.')[0];
export const PIN_CLOSED_COUNT = process.env.V7_PIN_CLOSED_COUNT === '1';
const WHY = 'A year before the pension opens that is not paid is a year that falls short, in the count itself (7.39.0): the plan kept from the answer opens the pension in the first tax year that starts with its holder at the pension age, and a year before then that the money outside the pension cannot pay in full counts as short in every future, where it was counted as paid.';

/** Does the answer start drawing at the pension age or younger (57 at most), where a year before the pension opens can fall? */
export function closedCase(q, inputs, r) {
  if (q !== 'c' && q !== 'd') return false;
  const at = r && r.basis ? Number(r.basis.startAge) : NaN;
  return Number.isFinite(at) && at <= 57;
}

/** The closed-count pins of one corpus ('sameYear' | 'flat'): { has(k), wanted(k), record(k, hash), save() }. */
export function closedCountMovesOf(corpus) {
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
