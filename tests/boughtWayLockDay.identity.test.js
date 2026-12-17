/**
 * 7.26.1: nothing moves where it already had a figure, or where it was already right.
 *
 * Every made-up plan under tests/ (as tests/heldToday.identity.test.js gathers them: the plan corpus, the stored shapes, the
 * walks' households) read on one day through every reader this release touches:
 *   - "Does it last?" on the plan's own way, and (a plan not locked) on two bought ways, a gilt ladder and the schedule
 *     bought up front (the answer and its count: lastsRun.lastsOf, as both views read it);
 *   - a locked plan: its own test against its document's (OneAnswer.earlierTestNote), the guardrail line (guardrailOf on
 *     whereAmI as the page reads it), the income steps (reading/income.js) and the Stress tester's starting balances.
 * tests/fixtures/boughtWayLockDay-before.json holds what 7.26.0's code gave for each, as a digest of each reading (written
 * by this file with UPDATE_7261_BEFORE=1 on that release's tree).
 *
 *   - Part A, a plan still saving whose middle pot at the stop cannot buy a bought way: the answer moves from no figure to a
 *     count, each one named in A_MOVED; every other plan's answers identical (one whose middle pot buys its way, a plan that
 *     has stopped, a locked plan);
 *   - Part B, a locked plan: identical except the four statements, each move named in B_MOVED with its plan.
 * Every person and figure is made up.
 */
import * as F1B from './helpers/oneFigureMoves.js';
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { effectiveStressSettings, whereAmIInputs } from '../src/services/PlanReading.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { earlierTestNote } from '../src/services/OneAnswer.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { whereAmI, guardrailOf } from '../src/services/PlanDocument.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const TODAY = '2026-12-12';
const N = 40;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const plain = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const text = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out.map((x) => ({ ...x, plan: asRead(x.raw) }));
}

/** "Does it last?" as both views read it, the parts a person sees: the answer's figures and count, or why there is none. */
function lastsReading(plan) {
  const L = lastsOf(plan, { today: TODAY, futures: N, histories: false });
  const a = L && L.a;
  if (!a) return { none: true, state: L && L.state, reason: L && L.reason };
  const { middleBuys: _m, livesBuy: _l, ...was } = a;   // the two new marks, said beside the count (compared as A_MOVED)
  return was;
}

const withWay = (plan, strategyId) => ({ ...plan, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, strategyId } } });

/** Every reading this release touches, for one plan, on NOW. */
function readingsOf(plan) {
  const locked = isLocked(plan);
  const out = { retired: safe(() => effectiveStressSettings(plan, { now: NOW }).retired), lasts: safe(() => lastsReading(plan)) };
  if (!locked) {
    out.ladder = safe(() => lastsReading(withWay(plan, 'full-il-gilt')));
    out.bought = safe(() => lastsReading(withWay(plan, 'floor-the-schedule')));
    return plain(out);
  }
  const doc = plan.planDocument || null;
  const ctx = contextFor(plan, { now: NOW, plans: [plan] });
  out.earlierNote = safe(() => {
    const input = lastsInputOf(plan, ctx);
    const p = enginePlanOf({ settings: input.settings, now: NOW.toISOString() });
    p.mcRuns = N;
    const r = stressTestStrategy(input.settings.strategyId || 'pots-and-valves', p);
    return doc && doc.strategy ? earlierTestNote(doc.strategy.r, r) : null;
  });
  out.guardrail = safe(() => {
    if (!doc) return null;
    const { ladderInDocument, ...inputs } = whereAmIInputs(plan, { now: NOW });
    void ladderInDocument;
    const g = guardrailOf(doc, whereAmI(doc, inputs));
    return g ? { state: g.state, slots: g.slots } : null;
  });
  out.steps = safe(() => incomeStepsOf(plan, ctx).steps.map((s) => ({ stored: s.stored, beforeTax: s.beforeTax, monthAfterTax: s.monthAfterTax })));
  out.stressWords = safe(() => text(startSummaryHtml(effectiveStressSettings(plan, { now: NOW }), { locked: true, now: NOW, lockedPots: doc && doc.pots ? doc.pots : null })));
  return plain(out);
}

const FIXTURE = 'tests/fixtures/boughtWayLockDay-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'retired' ? v : sha(v)]));

if (process.env.UPDATE_7261_BEFORE === '1') {
  const out = {};
  for (const c of CASES) out[c.name] = digestsOf(readingsOf(c.plan));
  writeFileSync(process.env.UPDATE_7261_OUT || FIXTURE, JSON.stringify(out, null, 1) + '\n');
}

const BEFORE = read(FIXTURE);

/**
 * Part A: the plans still saving whose middle pot at the stop cannot buy the way named, with the reading that moves. None in
 * the corpus: every saver here has a middle pot that buys both ways, so each reads as before (the case itself is proved in
 * tests/v7/cross/saverIsPlan.test.js).
 */
export const A_MOVED = Object.freeze({});

/** (F1b) a quarter of each payment tax-free: a way that buys its income buys the smaller withdrawal, so more is left over. */
const F1B_MOVED = Object.freeze(F1B.nameMoves(F1B.nameMoves({}, F1B.TAX_FREE, ['ladder', 'bought'], F1B.TAX_FREE_LASTS), F1B.PAYMENTS, ['lasts', 'ladder', 'bought'], F1B.PAYMENTS_HELD));

/** Part B: the locked plans whose statements move, with the readings and why. */
const B4 = 'the Stress tester\'s starting balances: the pots the plan was locked with, no "Edit them"';
/**
 * Every locked plan in the corpus: only its starting balances move (B4). None has a document locked part-way through a tax
 * year that is read in that year, so the guardrail (B2) moves on none; the lock's new write (B1) and the step it mends (B3)
 * touch only plans locked from now on, so neither moves a plan already locked.
 */
const SP_DAY = 'its State Pension (an age given, no date saved) is counted from the day the plan\'s count of the person\'s age reaches it, not from 6 April';
export const B_MOVED = Object.freeze({
  'corpus 03-gilt-ladder-locked.json': { stressWords: B4 },
  'corpus 04-buckets-running.json': { stressWords: B4 },
  'corpus 06-pre-6.4-no-timing.json': { stressWords: B4 },
  'corpus 13-stopped-drawing-since.json': { stressWords: B4 },
  'corpus 18-moved-to-new-plan.json': { stressWords: B4 },
  'corpus 19-back-to-work.json': { stressWords: B4 },
  'corpus 20-locked-start-after-stop.json': { stressWords: B4 },
  'stored closed.json': { stressWords: B4 },
  'stored locked-before-charges.json': { stressWords: B4 },
  'stored locked-ladder-before-kept-yield.json': { stressWords: B4 },
  'stored locked-with-months.json': { stressWords: B4 },
  'walk households-a.json locked 0': { stressWords: B4 },
  'walk households-b.json ladder 1': { stressWords: B4 },
  // (F1c) an age the plan was given (67) and no date saved: its State Pension is counted from the day the plan's count of the person's age reaches 67, not from 6 April (not locked: its answers move with it)
  'corpus 11-guest-demo.json': { bought: SP_DAY, ladder: SP_DAY, lasts: SP_DAY }
});

describe('the corpus', () => {
  it('every plan here was read on 7.26.0 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
});

/** (F2) What moves on a plan whose months to the stop are not whole years (tests/helpers/partYearMoves.js): built on the pot at the stop. */
const PY_MOVES = ['lasts', 'ladder', 'bought'];
describe('7.26.1: every reading 7.26.0 gave, on every plan, except the moves named', () => {
  for (const c of CASES) {
    const named = { ...(A_MOVED[c.name] || {}), ...(B_MOVED[c.name] || {}), ...(F1B_MOVED[c.name] || {}) };
    it(c.name + (Object.keys(named).length ? ' (moves: ' + Object.entries(named).map(([k, v]) => k + ', ' + v).join('; ') + ')' : ''), () => {
      const now = digestsOf(readingsOf(c.plan));
      const was = BEFORE[c.name];
      for (const k of Object.keys(named)) expect(now[k], k + ' moves').not.toBe(was[k]);
      const keep = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !(k in named)));
      // (F2) a saver whose months to the stop are not whole years: only what is built on the pot at the stop moves
      if (partYearOf(c.plan, NOW)) { onlyStopPotMoves(expect, keep(now), keep(was), PY_MOVES); return; }
      expect(keep(now)).toEqual(keep(was));
    }, 300000);
  }
});

