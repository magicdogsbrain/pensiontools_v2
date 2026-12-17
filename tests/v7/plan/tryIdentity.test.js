/**
 * Gate 8b (research/v7/way-and-mix.md 4, 6; road-to-7.md step 8): Try a change in the preview is the planner's "Try a
 * strategy" what-if, on the corpus's fixtures (the twelve saved-plan shapes and, from 6.51.0, 13) and a table of box values — each box moved alone, then all together, and the
 * boxes untouched.
 *   1. The copy the boxes make (answers/plan/lastsRun.js trySettingsOf — the one function the planner's tryStrategySettings
 *      now calls with readTryBoxes()) equals the outputs pinned once from that same function into tryIdentity.pins.json
 *      (delete the file to pin again; a diff there is a change to what Try runs and must be meant). Retaken in 7.15.0: a plan
 *      with no ladder trying a way that buys one marks the copy `ladderYieldFrom: 'assumption'` (two copies moved, 04's and
 *      one other's "way" row), so the ladder is priced from the assumption, never from a yield kept for a cost it never had.
 *   2. The tried verdict (runTry, what the V7 worker runs) equals the planner's runTryStrategyUI to the pound: the plan
 *      built as the planner's strategyPlanFor builds it (createSimulationConfigFromSettings, planFromSettings on the settings
 *      read with the ladder's kept yield, the same clock), stressTestStrategy on the tried way, OneAnswer on the result.
 *   3. "What's different" (tryDifferencesOf) names exactly the boxes moved; the boxes untouched say nothing on a plan whose
 *      pot box is its whole pot.
 * Slow in sum (one run a row a side); every figure to the pound.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { runTry, trySettings, trySettingsOf } from '../../../src/answers/plan/lastsRun.js';
import { tryDifferencesOf, tryBoxesOf, tryPotFromRecord, checkTry, tryStartOf } from '../../../src/answers/plan/lasts.js';
import { pensionToday, isaToday } from '../../../src/reading/money.js';
import { effectiveStressSettings } from '../../../src/services/PlanReading.js';
import { createSimulationConfigFromSettings } from '../../../src/storage/StressRepository.js';
import { planFromSettings, stressTestStrategy } from '../../../src/strategies/stressTest.js';
import { withLadderYield } from '../../../src/reading/ladderYield.js';
import { oneAnswer } from '../../../src/services/OneAnswer.js';
import { WAY_IDS } from '../../../src/answers/plan/schema.js';
import { corpus, entryOf, TODAY, noon } from './_plans.js';
import * as F1B from '../../helpers/oneFigureMoves.js';

const C = corpus();
const now = noon(TODAY);
const PINS = join(process.cwd(), 'tests', 'v7', 'plan', 'tryIdentity.pins.json');
// numbers to a millionth: V8 versions differ in the last digit of a few float results (Node 20 vs 24 on fixture 06), and the pin is about what Try runs, not float noise
const sha = (v) => createHash('sha1').update(JSON.stringify(v, (k, x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 : x))).digest('hex').slice(0, 16);
const r0 = (v) => Math.round(v || 0);
const ROWS = ['none', 'way', 'pot', 'isa', 'isaPolicy', 'income', 'years', 'cuts', 'cutPct', 'cutEsc', 'all'];
// the cuts are said as a difference for the family only (their depth and months whenever the figure differs, as the planner says them)
const FAMILY = ['pots-and-valves', 'buckets-in-order'];

/**
 * The planner's boxes as saved (resetTryStrategyUI): the way, the pot box = sippTotal or the three pots, the ISA, the rest "as
 * saved". Retaken in 7.12.0: a plan with no pension known anywhere (`potsNotSet`) starts with the pot box empty in both views,
 * so the person types one: here £400,000.
 */
const TYPED_POT = 400_000;
function savedBoxes(s) {
  return {
    way: WAY_IDS.includes(s.strategyId) ? s.strategyId : 'pots-and-valves',
    pot: s.potsNotSet ? TYPED_POT : r0((s.strategyParams && s.strategyParams.sippTotal) || ((s.equityMin || 0) + (s.bondMin || 0) + (s.cashTarget || 0))),
    isa: r0(s.strategyParams && s.strategyParams.isaTotal != null ? s.strategyParams.isaTotal : (s.isaBalance || 0)),
    isaPolicy: 'saved', incomeMode: 'shape', income: 0, years: s.duration || 35, cuts: 'saved', cutPct: '', cutEsc: ''
  };
}
/** The table: each box moved alone (a value that differs from the plan's), then all together. */
function table(s) {
  const b = savedBoxes(s);
  const otherWay = WAY_IDS[(WAY_IDS.indexOf(b.way) + 1) % WAY_IDS.length];
  const moves = {
    way: { way: otherWay },
    pot: { pot: r0(b.pot * 0.8) },
    isa: { isa: b.isa + 10_000 },
    isaPolicy: { isaPolicy: 'hold' },
    income: { incomeMode: 'flat', income: r0((+s.baseSalary || 30_000) * 0.9) },
    years: { years: (s.duration || 35) === 30 ? 28 : 30 },
    cuts: { cuts: s.disableProtection ? 'on' : 'off' },
    cutPct: { cutPct: '30' },
    cutEsc: { cutEsc: '6' }
  };
  const rows = Object.entries(moves).map(([id, m]) => ({ id, boxes: { ...b, ...m } }));
  rows.push({ id: 'all', boxes: { ...b, ...Object.assign({}, ...Object.values(moves)) } });
  rows.unshift({ id: 'none', boxes: b });
  return rows;
}
/** index.html runTryStrategyUI's inline path: strategyPlanFor on the copy, stressTestStrategy on the tried way, the one answer. */
function plannerTry(c) {
  const p = planFromSettings(withLadderYield(c, { now }), createSimulationConfigFromSettings({}, c), { startAge: +c.shapeAgeNow || 57, now });
  const r = stressTestStrategy(c.strategyId, p);
  return { p, r, a: oneAnswer(r, p) };
}

const pinned = existsSync(PINS) ? JSON.parse(readFileSync(PINS, 'utf8')) : null;
const made = {};

describe('gate 8b — Try a change equals the planner\'s what-if on every fixture', { timeout: 900_000 }, () => {
  expect(Object.keys(C).length).toBe(18);   // the 12 saved-plan shapes, from 6.51.0 the starting situation 13, from 6.56.0 the closed plan and its successor (18), the drawing plan closed on going back to work and its saving plan (19), and from 7.4.2 the frozen 20 (03 as it was)
  for (const [name, raw] of Object.entries(C)) {
    it(`${name}: the copy pinned once; the verdict to the pound; "What's different" names the boxes moved`, () => {
      const plan = entryOf(raw).plan;
      const s = effectiveStressSettings(plan, { now });
      made[name] = {};
      for (const row of table(s)) {
        const c = trySettingsOf(s, row.boxes);
        expect(trySettings(plan, row.boxes, TODAY), row.id).toEqual(c);                         // the plan's path is the settings' path
        // (7.25.0) a plan brought up to date carries what it states as the read's mark (storage/stated.js READ_MARK): the copy is
        // pinned without it; the verdict below still runs on the copy with it, to the pound
        const { readStated: _mark, ...unmarked } = c;
        made[name][row.id] = { boxes: row.boxes, copy: sha(unmarked) };
        // (F1b, item 2) a What you hold list dated before today is priced from today: the copy says its pots are as of today
        // (potsAsOf 'today'), so its first year counts the payments left in today's tax year; the boxes are as pinned
        if (pinned && F1B.PAYMENTS_HELD.includes('corpus ' + name + '.json')) {
          expect(made[name][row.id].boxes, `${name} ${row.id}: the boxes`).toEqual(pinned[name][row.id].boxes);
          expect(made[name][row.id].copy, `${name} ${row.id}: moves: ${F1B.PAYMENTS}`).not.toBe(pinned[name][row.id].copy);
          expect(c.potsAsOf).toBe('today');
        } else if (pinned) expect(made[name][row.id], `${name} ${row.id}: the copy Try runs has changed`).toEqual(pinned[name][row.id]);
        // the verdict
        const mine = runTry(plan, { today: TODAY, boxes: row.boxes });
        const theirs = plannerTry(c);
        expect(mine.strategyId, row.id).toBe(c.strategyId);
        expect(mine.basis.runs).toBe(1);
        expect(JSON.parse(JSON.stringify(mine))).toEqual(mine);
        if (!theirs.a) { expect(mine.a, row.id).toBe(null); expect(mine.reason, row.id).toBe(theirs.r.reason || null); }
        else {
          expect(mine.a.chancePct, row.id).toBe(theirs.a.chancePct);
          expect(mine.a.share, row.id).toBe(theirs.a.share);
          expect(r0(mine.a.typicalLeft), row.id).toBe(r0(theirs.a.typicalLeft));
          expect(r0(mine.a.badCaseLeft), row.id).toBe(r0(theirs.a.badCaseLeft));
          expect(r0(mine.a.goodCaseLeft), row.id).toBe(r0(theirs.a.goodCaseLeft));
          expect(mine.a.years, row.id).toBe(theirs.a.years);
        }
        // "What's different"
        const ids = tryDifferencesOf(s, c).map((d) => d.id);
        // a plan with no pot set always names the pot it is tried with (7.12.0): "the plan has none set yet"
        const whole = !s.potsNotSet && r0((s.equityMin || 0) + (s.bondMin || 0) + (s.cashTarget || 0)) === savedBoxes(s).pot;
        if (row.id === 'none') { expect(ids, whole ? 'untouched' : 'untouched: the pot box is the SIPP total, not the three pots').toEqual(whole ? [] : ['pot']); continue; }
        const expected = (id, boxes) => {
          if (id === 'cuts') return FAMILY.includes(c.strategyId);                                                       // said for the family only
          if (id === 'cutPct') return Math.round((1 - (s.protectionMult ?? 0.8)) * 100) !== 30;                           // the planner's own lines: said whenever the figure differs
          if (id === 'cutEsc') return (s.protectionEscalateMonths ?? 12) !== 6;
          if (id === 'isaPolicy') return String(s.isaDrawdownStrategy) !== 'hold';
          if (id === 'isa') return boxes.isa !== (s.isaBalance || 0);
          if (id === 'pot') return !whole || boxes.pot !== savedBoxes(s).pot;
          return true;
        };
        const named = row.id === 'all' ? ROWS.slice(1, -1) : [row.id];
        for (const id of named) expect(ids.includes(id), `${row.id}: ${id}`).toBe(expected(id, row.boxes));
        if (row.id !== 'all') expect(ids.filter((x) => x !== row.id && !(x === 'pot' && !whole)), `${row.id} alone names nothing else`).toEqual([]);
      }
      // the preview's own starting boxes through its reading equal the planner's saved boxes (the income box aside: a month after tax, applied only when flat)
      const mine = checkTry(plan, tryBoxesOf(plan, { today: TODAY }), { today: TODAY });
      if (s.potsNotSet) { expect(tryBoxesOf(plan, { today: TODAY })['try.pot']).toBe(''); expect(mine.errors['try.pot']).toBe('required'); return; }
      expect(mine.ok).toBe(true);
      // (7.12.0, the record brief's G) a locked plan with a pot recorded since the lock starts from it: the pension and the
      // ISA as last recorded; every other box is the planner's saved one
      const rec = tryPotFromRecord(plan, { today: TODAY });
      // (step F1) both views' boxes start from tryStartOf: a plan still saving (and not locked with a record) from its pension
      // and ISA today, as every other place says them (src/reading/money.js); its runs grow them to the stop either way
      const start = tryStartOf(plan, { today: TODAY });
      if (!rec && s.retired === false) {
        expect(start.pot).toBe(r0(pensionToday(plan, { now: noon(TODAY), settings: s }).value));
        expect(start.isa).toBe(r0(isaToday(plan, { now: noon(TODAY), settings: s }).value));
      }
      expect({ ...mine.run, income: 0 }).toEqual(rec ? { ...savedBoxes(s), pot: rec.pension.value, ...(rec.isa ? { isa: rec.isa.value } : {}) }
        : s.retired === false ? { ...savedBoxes(s), pot: start.pot, isa: start.isa } : savedBoxes(s));
    });
  }
  it('the pins exist (written once from the same function) and cover every fixture and row', () => {
    if (!pinned) { writeFileSync(PINS, JSON.stringify(made, null, 1) + '\n'); return; }
    expect(Object.keys(pinned).sort()).toEqual(Object.keys(C).sort());
    for (const name of Object.keys(C)) expect(Object.keys(pinned[name])).toEqual(ROWS);
  });
});
