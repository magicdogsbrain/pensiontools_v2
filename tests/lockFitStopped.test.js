/**
 * "When you stop" said only while work has not stopped (F1b, item 4). Every person and figure here is made up.
 *
 * The lock's refusal names the pots "when you stop" for a plan still saving, and "come to" for one that has stopped
 * (PlanCommit.lockFitOf `stopped`). It read that from the run's timing mode alone, so Lee, at the month she stops (her plan still
 * says she is saving: she has not yet said she stopped), was told "Your pension when you stop comes to …" in the month she
 * stopped. Whether work has stopped is now read on the day from the plan's settings (PlanTiming.workStoppedOf): a stop month
 * this month or behind it has stopped.
 */
import { describe, it, expect } from 'vitest';
import { joDraft, asRead, at } from './helpers/joOneAnswer.js';
import { runForDocument } from '../src/answers/plan/lastsRun.js';
import { lockPatch } from '../src/answers/plan/lock.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveTiming, workStoppedOf } from '../src/services/PlanTiming.js';
import { lockFitWords } from '../src/ui/plannerWords.js';

/** Lee: Jo's plan, still saving, stopping at 64 (her birthday is 9 June, so June 2027), with too little to buy her ladder. */
function lee(on) {
  const d = joDraft({ pension: { equity: 0, bond: 90000, cash: 10000 }, isa: 0 });
  const s = d.stressTool.settings;
  s.retired = false; s.retireAge = 64; delete s.stoppedWork;
  return asRead(d, on);
}
const fitOn = (on) => at(on, () => {
  const plan = lee(on);
  const ss = effectiveStressSettings(plan, { now: on });
  const P = lockPatch(plan, { now: on, run: runForDocument(plan, { today: on.toISOString().slice(0, 10) }), entries: [] });
  return { t: deriveTiming(ss, on), stopped: workStoppedOf(ss, on), P };
});

describe('the lock\'s refusal says "when you stop" only while work has not stopped', () => {
  it('in June 2027, the month Lee stops: her pots are what she has, never "when you stop"', () => {
    const R = fitOn(new Date(2027, 5, 20, 12, 0, 0));
    expect(R.t.mode).toBe('future');
    expect(R.t.monthsToStop).toBe(0);
    expect(R.stopped).toBe(true);
    expect(R.P.ok).toBe(false);
    expect(R.P.fit.stopped).toBe(true);
    expect(lockFitWords(R.P.fit)).not.toMatch(/when you stop/);
  });
  it('a month before: still "when you stop"', () => {
    const R = fitOn(new Date(2027, 4, 20, 12, 0, 0));
    expect(R.t.monthsToStop).toBe(1);
    expect(R.stopped).toBe(false);
    expect(R.P.fit.stopped).toBeUndefined();
    expect(lockFitWords(R.P.fit)).toMatch(/when you stop/);
  });
});
