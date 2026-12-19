/**
 * What you hold, line by line, counted as held: what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, and Pat
 * (tests/helpers/patHeld.js) with and without the list, read on one day through every page the test today reaches
 * (tests/helpers/pageReadings.js). tests/fixtures/heldList-before.json holds what the code before this change gave for each (7.35.0
 * with the release's earlier changes that are not this one: a saved State Pension date said with the age on its day, one plan's
 * month, the year's money), as a digest of each reading (written by this file with UPDATE_HELD_LIST_BEFORE=1 on that tree).
 *
 *   - a plan with no list, or a list with no gilt matched on the public list: every reading identical, bar the one named in
 *     LADDER (the Stress tester's ladder section on a ladder way tested on what is held);
 *   - the plans in MOVES, each with why: a ladder way on what is held whose list holds gilts. They are counted gilt by gilt.
 * Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share by its weeks to 5 April and the State Pension in a tax year in that
// year's money move these readings on plans with a State Pension starting in them: each put back as it was counted
// (tests/helpers/spShareAsBefore.js, spMoneyAsBefore.js), so this test holds what it held; the moves themselves are held to
// tests/oneClock.identity.test.js and tests/oneClock/spInYearMoney.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spMoneyAsBefore.js')).spMoneyAsBefore((await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig())));
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { readingsOf as readingsNow } from './helpers/pageReadings.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';
// (7.36.0) the sentences that now tell where they asked, and the Review's line on what its step counts, put back as they were
const readingsOf = async (plan, now) => toldAsBefore(await readingsNow(plan, now));
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { STEPS_PRICES_PLANS } from './helpers/stepsPricesMoves.js';
import { SP_WORDS_PLANS } from './helpers/oneBirthdayMoves.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, plan: asRead(read(join(plans, f))), now: NOW });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, plan: asRead({ id: f.replace(/\.json$/, ''), ...read(join(v4, f)) }), now: NOW });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, plan: asRead(p), now: NOW }); });
  }
  out.push({ name: 'alex pots-and-valves', plan: alexPlan('pots-and-valves'), now: NOW });
  out.push({ name: 'alex buckets-in-order', plan: alexPlan('buckets-in-order'), now: NOW });
  out.push({ name: 'pat without the list', plan: patWithoutList(), now: PAT_OPEN });
  out.push({ name: 'pat with the list', plan: patPlan(), now: PAT_OPEN });
  return out;
}

const FIXTURE = 'tests/fixtures/heldList-before.json';
/** A plan whose latest record is dated after the day's month and marked paid ahead (PAID_AHEAD). */
const aheadOf = (plan, now) => { const ym = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0'); const h = (plan.decisionTool && plan.decisionTool.history) || []; return h.some((r) => r && r.paidAhead === true && String(r.date || '').slice(0, 7) > ym); };
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x === undefined ? null : x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

/** The plans that move, each with why (the same reason for each). */
const LISTED = 'a gilt ladder way tested on what is held whose list holds gilts on the public list: each gilt is now counted for the years it pays, the money it pays above a year’s need carried on as cash, the rest of the list with the bonds outside the ladder; every page that reads the test today moves with it';
export const MOVES = Object.freeze({
  'corpus 03-gilt-ladder-locked.json': LISTED,
  'corpus 13-stopped-drawing-since.json': LISTED,
  'walk households-a.json locked 0': LISTED,
  'walk households-b.json ladder 1': LISTED,
  'pat with the list': LISTED
});
// (pat without the list keeps December's record, made paid ahead: its review may move as PAID_AHEAD names)
/**
 * Readings a plan with no list may move, each named, and only as named:
 *   ladder  on a gilt ladder way tested on what is held, the Stress tester's ladder section (LADDER below)
 *   review  where its gilts come to more than the plan's ladder costs (said 'giltsOverLadder'), "How what you hold was
 *           counted" says plainly that the value above is counted as money that can be spent now (SPARE)
 *   review  where its latest record was made with "this month's payment has already been made" (dated a month on), the line
 *           "Your pension by class in …" reads that record, as the table above it does (PAID_AHEAD)
 */
const SPARE = 'Your gilts are counted as your plan’s ladder, and what they come to above its cost today';
const PAID_AHEAD = 'Your pension by class in';
const LADDER = 'on a gilt ladder way tested on what is held, the Stress tester shows what pays each year as held (the gilts said to be assumed) and the plan’s own ladder under its own title, “Your plan’s ladder, year by year”, its cash years “The plan sets cash aside”';

if (process.env.UPDATE_HELD_LIST_BEFORE === '1') {
  describe('writing the digests of this tree', () => {
    it('every plan', async () => {
      const out = {};
      for (const c of CASES) out[c.name] = digestsOf(await readingsOf(c.plan, c.now));
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 3_600_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  describe('the corpus', () => {
    it('every plan here was read before this change too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  });
  describe('a plan with no list, or no gilt on its list, reads as before', () => {
    for (const c of CASES) {
      if (MOVES[c.name]) continue;
      it(c.name, async () => {
        const R = await readingsOf(c.plan, c.now);
        const now = digestsOf(R);
        const b = BEFORE[c.name];
        for (const k of Object.keys(now)) {
          if (k === 'ladder' && now[k] !== b[k]) {
            // the one reading allowed to move, and only as named
            expect(R.ladder, c.name + ': ' + LADDER).toContain('What you hold, year by year');
            expect(R.ladder).toContain('Your plan’s ladder, year by year');
            expect(R.ladder).not.toMatch(/Cash set aside/);
            continue;
          }
          // (the steps' prices year) the two unlocked plans whose first tax year is behind the day: their Review, as named there
          if (k === 'review' && now[k] !== b[k] && STEPS_PRICES_PLANS.includes(c.name) && R.review.includes('at April 2026 prices')) continue;
          // (one birthday) tests/helpers/oneBirthdayMoves.js: the State Pension's age on its day, in the Review's life line
          if (k === 'review' && now[k] !== b[k] && SP_WORDS_PLANS.includes(c.name)) continue;
          if (k === 'review' && now[k] !== b[k] && (R.review.includes(SPARE + ' (') || R.review.includes('as bonds outside it: money that can be spent now') || aheadOf(c.plan, c.now))) continue;   // named above
          // (fix/held-read) a plan whose newest record was made paid ahead: the months of this tax year its pots still pay are
          // counted from that record's month, so every reading of the test from today may move (tests/heldRead.identity.slow.test.js)
          if (now[k] !== b[k] && aheadOf(c.plan, c.now)) continue;
          expect(now[k], c.name + ' ' + k).toBe(b[k]);
        }
      }, 300_000);
    }
  });
  describe('a plan whose list holds gilts moves, and says why', () => {
    for (const c of CASES) {
      if (!MOVES[c.name]) continue;
      it(c.name + ' (moves: ' + MOVES[c.name] + ')', async () => {
        const R = await readingsOf(c.plan, c.now);
        expect(R.review).toContain('Your gilts are counted from your list');
        expect(R.ladder).toContain('What you hold, year by year');
        expect(digestsOf(R).review).not.toBe(BEFORE[c.name].review);
      }, 300_000);
    }
  });
}
