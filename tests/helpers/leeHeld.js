/**
 * Lee, made up for 7.32.0 (the test today on what is held). Every figure is invented.
 *
 * Lee is Jo's age and draws on the full index-linked gilt ladder (Jo, tests/helpers/joOneAnswer.js, draws on the ladder with
 * rotation). The plan was locked on 14 September 2026 on that day's pots; October was recorded as a total and cash, and
 * November from a platform that shows gilts, cash and a small holding of shares. Lee opens the pages on 11 December 2026.
 *
 *   buildLee({ gilts })  the plan, made through the app's own lock and month code (writes nothing); `gilts` the November
 *                        record's gilts (the rest of the record is the cash and the shares below)
 *   LEE_FILE             tests/fixtures/one-answer/lee-ladder-with-shares.json, the plan as built (the tests read it)
 *   leePlan()            the fixture, read and brought up to date on JO_OPEN
 *   leeWithNovember(plan, { gilts, cash, shares })  the same plan with its November record typed again (in memory)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joDraft, asRead, lockOn, recordMonth, JO_LOCK, JO_LOCK_DAY, JO_OPEN } from './joOneAnswer.js';

export const LEE_FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'lee-ladder-with-shares.json');
export const LEE_POTS = Object.freeze({ pension: Object.freeze({ equity: 14000, bond: 140000, cash: 26000 }), isa: 6000 });
export const LEE_NOVEMBER = Object.freeze({ cash: 22000, shares: 18000 });

export function leeDraft() {
  const p = joDraft({ pension: LEE_POTS.pension, isa: LEE_POTS.isa });
  p.id = 'LeeHeld732'; p.name = 'Lee';
  p.planDetails = { ...p.planDetails, name: 'Lee’s plan', description: 'Stopped work in March 2026' };
  const s = p.stressTool.settings;
  s.strategyId = 'full-il-gilt';
  s.strategyParams = { cashYears: 2, sippTotal: LEE_POTS.pension.equity + LEE_POTS.pension.bond + LEE_POTS.pension.cash, isaTotal: LEE_POTS.isa };
  return p;
}

export function leeWithNovember(plan, { gilts, cash = LEE_NOVEMBER.cash, shares = LEE_NOVEMBER.shares, isa = LEE_POTS.isa + 70 }) {
  return recordMonth(plan, { total: gilts + cash + shares, cash, shares, isa }, { now: new Date(2026, 10, 27, 12, 0, 0), month: '2026-11' });
}

export function buildLee({ gilts }) {
  const P = LEE_POTS.pension;
  const total = P.equity + P.bond + P.cash;
  let p = lockOn(asRead(leeDraft(), JO_LOCK), JO_LOCK, JO_LOCK_DAY);
  p = recordMonth(p, { total: total - 3400, cash: P.cash - 2300, isa: LEE_POTS.isa + 30 }, { now: new Date(2026, 9, 29, 12, 0, 0), month: '2026-10' });
  return leeWithNovember(p, { gilts });
}

export function leePlan() { return asRead(JSON.parse(readFileSync(LEE_FILE, 'utf8')), JO_OPEN); }
