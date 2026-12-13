/**
 * The engine worker's `fourNumbers` job (7.16.0): the four numbers on a plan (read as a saver, B's plan path) or on figures
 * typed with no plan (a quick question), answered by fourNumbers.js on question A and question B. One job, four kinds:
 *
 *   fourNumbersJob({ plan, plans, inputs, today, ask, set, kind, base, futures }, { answerA, answerB, planPath, onProgress })
 *     kind 'answer' (default) → { ok, saved, answer }   saved: the four numbers as read (numbersOf), answer: runFourNumbers
 *     kind 'levers'           → { ok, saved, levers, leversBase }   runLevers at the numbers of `base` (the answer shown),
 *                               the chance at those numbers each change is measured from, and "your number" without
 *                               your State Pension (withoutStatePension: { pots } | null)
 *     kind 'whatIf'           → { ok, saved, whatIf }   runWhatIf: the same answer on changed figures (fourNumbers.js WHAT_IFS)
 *     → { ok: false, why } for a plan that is not saving ('notSaving' | 'noAim' | 'invalid'), or 'failed' (detail: the
 *       error) when an answer cannot be read on this plan
 *
 * The plan's runs are the ones the page already makes: B at src/reading/runs.js SAVER_RUN with the plan read by
 * saverInputs.js (the saver's verdict, the Review's saver figure), A on src/reading/whenStop.js's env ("When could I
 * retire?"). `futures` (tests only) runs fewer futures. Pure: the clock is `today`.
 */
import { saverInputsOf } from './saverInputs.js';
import { whenStopOf } from '../../reading/whenStop.js';
import { SAVER_RUN } from '../../reading/runs.js';
import { runFourNumbers, runLevers, numbersOf, runWhatIf } from './fourNumbers.js';

export function fourNumbersJob(payload, { answerA, answerB, planPath, onProgress = null }) {
  const p = payload || {};
  const today = p.today;
  const few = Number.isInteger(p.futures) && p.futures > 0 ? { futures: p.futures } : {};
  let inputs, env, aEnv = null;
  if (p.plan) {
    const read = saverInputsOf(p.plan, { today, plans: p.plans || [] });
    if (!read || !read.ok) return { ok: false, why: (read && read.why) || 'notSaving' };
    inputs = read.inputs;
    env = { today, ...SAVER_RUN, ...read.env, ...few, planPath };
    const w = whenStopOf(p.plan, { today, plans: p.plans || [] });
    if (w.ok) aEnv = { ...w.env, ...few, planPath };
  } else {
    if (!p.inputs) return { ok: false, why: 'invalid' };
    inputs = p.inputs;
    env = { today, ...SAVER_RUN, ...few, planPath };
  }
  const deps = { answerB, answerA: (i, e) => answerA(i, { ...e, planPath, ...(onProgress && p.kind !== 'levers' ? { onProgress } : {}) }), ...(aEnv ? { aEnv } : {}) };
  const saved = numbersOf(inputs);
  try { return runKind(p, { inputs, env, deps, saved, onProgress }); }
  catch (e) { return { ok: false, why: 'failed', detail: String((e && e.message) || e) }; }   // an answer that cannot be read on this plan: said, never a broken page
}

function runKind(p, { inputs, env, deps, saved, onProgress }) {
  if (p.kind === 'whatIf') return { ok: true, saved, whatIf: runWhatIf({ inputs, env, ask: p.ask, set: p.set || {}, whatIf: p.whatIf }, deps) };
  if (p.kind === 'levers') { const r = runLevers({ inputs, env, ask: p.ask, set: p.set || {}, base: p.base || null }, deps, onProgress); return { ok: true, saved, levers: r.levers, leversBase: r.base, withoutStatePension: r.withoutStatePension }; }
  return { ok: true, saved, answer: runFourNumbers({ inputs, env, ask: p.ask, set: p.set || {} }, deps) };
}

/** The four numbers as read from a plan, with no run (the block's boxes when the tab opens). */
export function savedNumbersOf(plan, { today, plans = [] } = {}) {
  const read = saverInputsOf(plan, { today, plans });
  if (!read || !read.ok) return { ok: false, why: (read && read.why) || 'notSaving' };
  return { ok: true, saved: numbersOf(read.inputs), inputs: read.inputs, notes: read.notes };
}
