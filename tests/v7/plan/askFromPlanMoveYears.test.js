/**
 * "Are you paying in enough?" opened from a plan moved the mix over ten years, whatever the plan chose (7.22.0).
 *
 * A plan can choose how many years before the stop its mix starts to move ("Start moving N years before you stop",
 * phases.moving.window). Its own saving test reads that choice (saverInputs.js: env.slideYears from Phases.windowYearsOf),
 * and since 7.20.0 so do the four numbers and the saving verdict. B opened from the plan to try changes (the plan home's
 * "Ask a question with this plan's figures": saving.js askFillOf → draft/load → select.js planMixOf), and A opened the same
 * way ("When could I retire?" on the plan's figures: src/reading/whenStop.js), still ran the test's own ten years. Now the
 * plan's own number goes with them, through the same reader, so B opened from the plan gives the plan's own answer.
 * Fictional plans only (the committed test corpus).
 */
import { describe, it, expect } from 'vitest';
import { answerB } from '../../../src/answers/b/answer.js';
import { saverInputsOf, saverDraftOf } from '../../../src/answers/plan/saverInputs.js';
import { askFillOf } from '../../../src/answers/plan/saving.js';
import { whenStopOf } from '../../../src/reading/whenStop.js';
import { withWindow } from '../../../src/answers/plan/mixPathCompare.js';
import { windowYearsOf, phasesPatch } from '../../../src/services/Phases.js';
import { reduce } from '../../../src/v7/state/reduce.js';
import { A } from '../../../src/v7/state/actions.js';
import { parsedDraft, planMixOf } from '../../../src/v7/state/select.js';
import { entriesAt, stateWith } from './_plans.js';

const DAY = '2026-11-04';
const RUN = { today: DAY, futures: 200, seed: 0, detail: 'answer' };

/**
 * The corpus on DAY, each saver's plan with "Start moving" chosen at `years` and saving cautiously (the saving level chosen,
 * phases.saving.strategy.level), so its mix while saving is not its mix at the stop and the years the move takes count
 * (in memory only).
 */
function moved(years) {
  const entries = entriesAt(DAY);
  return entries.map((e) => {
    const f = askFillOf(entries, e.plan.id, { today: DAY });
    if (!f.b) return e;
    const p = JSON.parse(JSON.stringify(e.plan));
    p.phases = phasesPatch(p, 'saving.level', 'cautious', { at: '2026-11-01T10:00:00.000Z' }).phases;
    return { ...e, plan: withWindow(p, years) };
  });
}
const savers = (entries) => entries.filter((e) => askFillOf(entries, e.plan.id, { today: DAY }).b);
const opened = (entries, e) => {
  const b = askFillOf(entries, e.plan.id, { today: DAY }).b;
  return reduce(stateWith(entries, '#/plan/' + e.plan.id + '/saving', { today: DAY }), { type: A.DRAFT_LOAD, q: 'b', values: b.values, ...(b.mixes ? { mixes: b.mixes } : {}) });
};

describe('"Are you paying in enough?" opened from a plan moved the mix over ten years whatever the plan chose', () => {
  const YEARS = 3;
  const entries = moved(YEARS);
  const list = savers(entries).filter((e) => { const r = saverInputsOf(e.plan, { today: DAY }); return r.ok; });

  it('there are saving plans to open, each now choosing three years, and on them three years and ten give other counts', () => {
    expect(list.length).toBeGreaterThanOrEqual(2);
    for (const e of list) expect(windowYearsOf(e.plan)).toBe(YEARS);
    // (what was wrong: the ten years in place of the plan's three moved the figures)
    const moves = list.filter((e) => {
      const read = saverInputsOf(e.plan, { today: DAY });
      const own = answerB(read.inputs, { ...RUN, ...read.env });
      const ten = answerB(read.inputs, { ...RUN, ...read.env, slideYears: 10 });
      return own.chance.weighted !== ten.chance.weighted;
    });
    expect(moves.length).toBeGreaterThanOrEqual(1);
  }, 60000);

  it('the draft carries the plan\'s own number, as the plan\'s own test reads it', () => {
    for (const e of list) {
      const read = saverInputsOf(e.plan, { today: DAY });
      expect(read.env.slideYears, e.plan.id).toBe(YEARS);
      const d = saverDraftOf(e.plan, { today: DAY });
      expect(d.mixes && d.mixes.slideYears, e.plan.id).toBe(YEARS);
      expect(planMixOf(opened(entries, e), 'b').slideYears, e.plan.id).toBe(YEARS);
    }
  });

  it('B opened from the plan gives the plan\'s own answer: the same count, verdict and pay-in that would be enough', () => {
    for (const e of list) {
      const read = saverInputsOf(e.plan, { today: DAY });
      const own = answerB(read.inputs, { ...RUN, ...read.env });
      const s = opened(entries, e);
      const parsed = parsedDraft(s, 'b');
      expect(parsed.ok).toBe(true);
      // (F1c) and the plan's own State Pension age (env.statePensionAge), which B's boxes do not hold either: B works the same
      // age out from the person's age, the law's for it, so the answer is the same (held below)
      const { scheme, fromPlan, statePensionAge, ...mixEnv } = read.env; void scheme; void fromPlan; void statePensionAge;
      expect(planMixOf(s, 'b')).toEqual(mixEnv);
      const inB = answerB(parsed.inputs, { ...RUN, ...planMixOf(s, 'b') });
      expect(inB.saving[0].mix.slideYears, e.plan.id).toBe(own.saving[0].mix.slideYears);
      expect(inB.chance.fails, e.plan.id).toBe(own.chance.fails);
      expect(inB.verdict, e.plan.id).toEqual(own.verdict);
      expect(inB.payIn.needed, e.plan.id).toBe(own.payIn.needed);
    }
  }, 120000);

  it('A opened from the plan ("When could I retire?" on its figures) moves the mix over the plan\'s own number too', () => {
    for (const e of list) {
      const w = whenStopOf(e.plan, { today: DAY });
      if (!w.ok) continue;
      expect(w.env.slideYears, e.plan.id).toBe(YEARS);
      expect(w.mixes && w.mixes.slideYears, e.plan.id).toBe(YEARS);
    }
  });

  it('a plan that never chose hands on nothing: the test\'s own ten years stand, to the last digit', () => {
    const plain = entriesAt(DAY);
    for (const e of savers(plain)) {
      const read = saverInputsOf(e.plan, { today: DAY });
      if (!read.ok) continue;
      expect(read.env.slideYears).toBeUndefined();
      const d = saverDraftOf(e.plan, { today: DAY });
      expect(d.mixes == null || d.mixes.slideYears === undefined).toBe(true);
      const w = whenStopOf(e.plan, { today: DAY });
      if (w.ok) expect(w.env.slideYears).toBeUndefined();
    }
  });
});
