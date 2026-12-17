/**
 * The sixth change the pinned answer corpora allow (answers.sameYear.test.js, answers.flat.test.js): when the pension opens,
 * one date (7.36.0). A pension opens in the first tax year that starts, on 6 April, with its holder at the pension age, read
 * the same on every day (PlanTiming.pensionOpensOf); before, the tax year the page was opened in read the holder's age on
 * that day, so someone who turned 55 after 6 April had the pension open in the year they turned it, a year earlier than on
 * a later day. And B's "no amount a month lasts" says why when a pension cannot be touched at the stop (b/sentences.js
 * noAmountWhy).
 *
 * A case moves only when someone in it is 54 to 57 on the case's day (the ages around the pension age, 55 and from 6 April
 * 2028 57, where the one date can differ from the day's), or when it is B and its words say a pension cannot be touched
 * (`opensCase`, worked out on its own); answers.pensionOpens.json holds each moved case (by index) with the hash it gives
 * since — Node 24 as `hash`, another Node in `byNode` where it differs. Every other case still hashes as before.
 *
 *   V7_PIN_PENSION_OPENS=1   pins the cases of the corpus run that move, on this Node
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve(process.cwd(), 'tests/v7/shared/answers.pensionOpens.json');
const NODE = process.versions.node.split('.')[0];
export const PIN_PENSION_OPENS = process.env.V7_PIN_PENSION_OPENS === '1';
const WHY = 'When the pension opens, one date (7.36.0): the first tax year that starts with its holder at the pension age, the same on every day, where the tax year the page was opened in read the age on that day; and B\'s "no amount a month lasts" says why when a pension cannot be touched at the stop.';

/** Is someone in the case 54 to 57 on its day, or is it B saying a pension cannot be touched? */
export function opensCase(q, inputs, r) {
  const near = ['you', 'partner'].some((who) => {
    const p = inputs && inputs[who];
    return p && typeof p.age === 'number' && p.age >= 54 && p.age <= 57;
  });
  if (near) return true;
  if (q !== 'b') return false;
  const said = JSON.stringify(r || {});
  return said.includes(' your pension cannot be touched, and ') || said.includes(' No pension can be touched at the stop, and ');
}

/** The pension-opens pins of one corpus ('sameYear' | 'flat'): { has(k), wanted(k), record(k, hash), save() }. */
export function pensionOpensMovesOf(corpus) {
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
