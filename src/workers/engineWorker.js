/**
 * Engine Web Worker — runs the heavy, synchronous strategy maths off the main thread so a phone
 * never freezes: the six-strategy overview, a single strategy stress test, the household checks (the simple view's own
 * answers/plan/householdRun.js, on the two plans and the day), a row of "Try the bad
 * years" (the plan as stored: answers/plan/stressPanelRun.js), "Test what you keep" (answers/plan/keepRun.js), the saver's verdict (question B, src/reading/runs.js SAVER_RUN),
 * and Saving together on the Household tab (answers/plan/savingTogetherRun.js, 7.24.0).
 * Inputs are plain settings/config objects; the plan is rebuilt here (planFromSettings) because a
 * plan carries pricing closures that cannot cross the worker boundary. The market is the one loader's (src/reading/market.js),
 * from the data folder the page hands in with every job (`market`), so ladder prices match the page and the simple view's
 * worker; every result says what it was priced on (`market`: marketStamp).
 */
import { stressTestStrategy, STRATEGY_NAMES } from '../strategies/stressTest.js';
import { enginePlanOf } from '../reading/gather.js';
import { compareAll } from '../strategies/compareRunner.js';
import { runHousehold, runSurvivor, runCare } from '../answers/plan/householdRun.js';
import { runMixCompare } from '../answers/plan/mixRun.js';
import { loadMarket, marketStamp } from '../reading/market.js';
import { cloneSafe } from '../utils/cloneSafe.js';
import { answerA } from '../answers/a/answer.js';
// (static: this worker is built as one classic-format file, which cannot split off a lazy chunk; it carries the engine already)
import { runStressRow } from '../answers/plan/stressPanelRun.js';
import { runKeepRetest } from '../answers/plan/keepRun.js';
import { answerB } from '../answers/b/answer.js';
import { runForDocument } from '../answers/plan/lastsRun.js';
// the plan path (answers/index.js envFor, 7.12.0): questions A and B run their drawing years on the plan keeping would write,
// and a saved plan's verdict on that plan's own (env.fromPlan) — static here, as every import of this one-file worker is
import * as PLAN_PATH from '../answers/keep/planPath.js';
import { fourNumbersJob } from '../answers/plan/fourNumbersRun.js';
import { gridFor, runRiskLength } from '../answers/plan/riskLengthRun.js';
import { boughtBasis, runBought } from '../answers/plan/boughtRun.js';
import { savingTogetherJob } from '../answers/plan/savingTogetherRun.js';
import { runAsHeld } from '../answers/plan/asHeldRun.js';
const onPlanPath = (env) => ({ ...(env || {}), planPath: PLAN_PATH });

// The page's one clock (src/reading/clock.js), handed in with every job (engineClient.runInWorker): the plan is seen from the
// same day as every other figure on the page, never from the worker's own clock.
let jobNow;
/** The page's day as YYYY-MM-DD (its own local date). */
const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
// The plan is built by the one builder both views' workers use (src/reading/gather.js enginePlanOf): from the settings and the
// page's day, the engine config made here from them — never a config sent beside them.
function plan(settings, cfg, essentialsAnnual) {
  return enginePlanOf({ settings, essentialsAnnual, now: jobNow ? jobNow.toISOString() : undefined });
}

self.onmessage = async (e) => {
  const { id, type, payload } = e.data || {};
  // a Date or its ISO string (engineClient.jobPayload): one Date from here on, handed to every run of this job
  jobNow = payload && payload.now ? new Date(payload.now instanceof Date ? payload.now.getTime() : payload.now) : undefined;
  if (jobNow && !Number.isFinite(jobNow.getTime())) { self.postMessage({ id, error: 'the job carried no day' }); return; }
  try {
    const market = await loadMarket({ folder: payload && payload.market });
    // what the result was priced on: the plan's one yield when the result carries its plan (7.15.0), else the job's stamp
    const post = (m) => self.postMessage(m.result && typeof m.result === 'object' && !Array.isArray(m.result) ? { ...m, result: { ...m.result, market: m.result.market || (m.result.p ? marketStamp(m.result.p) : market) } } : m);
    if (type === 'overview') {
      const p = plan(payload.settings, payload.cfg, payload.essentialsAnnual);
      // the one loop over the nine (compareRunner.compareAll, 6.40.0): the configs derived once, progress before each way
      const all = compareAll(p, Object.keys(STRATEGY_NAMES), { onProgress: (i, n, sid) => self.postMessage({ id, progress: { i, n, name: STRATEGY_NAMES[sid] } }) });
      post({ id, result: cloneSafe({ p, all }) });
    } else if (type === 'strategy') {
      const p = plan(payload.settings, payload.cfg, payload.essentialsAnnual);
      // (7.28.0) the Review's test on what is held: the same run with `held` laid on the engine's plan (in memory only,
      // strategies/AsHeld.js); (7.30.0) and what is taken from the pension, `pensionDraw`, laid on it the same way. The plan
      // handed back is the plan's own, as the run without them hands back
      const q = payload.held || payload.pensionDraw ? { ...p, ...(payload.held ? { held: payload.held } : {}), ...(payload.pensionDraw ? { pensionDraw: payload.pensionDraw } : {}) } : p;
      post({ id, result: cloneSafe({ p, r: stressTestStrategy(payload.strategyId, q) }) });
    } else if (type === 'household' || type === 'householdSurvivor' || type === 'householdCare') {
      // "Your household" (lead4.md D20): the couple's two plans, the survivor and the care checks through the simple view's own
      // functions (answers/plan/householdRun.js), handed the two plans and the day — one gatherer for both views
      const onProgress = (i, n) => self.postMessage({ id, progress: { i, n, name: '' } });
      const fn = type === 'household' ? runHousehold : type === 'householdSurvivor' ? runSurvivor : runCare;
      post({ id, result: cloneSafe(fn(payload.plan, payload.partner, { ...(payload.boxes || {}), today: payload.today, ...(type === 'household' ? { limit: payload.limit || null, need: payload.need == null ? null : payload.need } : {}), onProgress })) });
    } else if (type === 'mixCompare') {   // "Compare allocations": the simple view's "Which mix lasts best?" (mixRun.js), the eight cells on the plan and the day
      post({ id, result: cloneSafe(runMixCompare(payload.plan, { today: payload.today, fromToday: true, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) })) });
    } else if (type === 'stressRow') {   // "Try the bad years" (7.9.0): one row on the plan as stored
      // (7.14.0, the Review) the same row on a what-if copy of the settings from today's figures, counted without weighing
      const own = { ...(payload.settings && typeof payload.settings === 'object' ? { settings: payload.settings } : {}), ...(payload.weighted === false ? { weighted: false } : {}), ...(payload.held && typeof payload.held === 'object' ? { held: payload.held } : {}) };
      post({ id, result: cloneSafe(runStressRow(payload.plan, { today: payload.today, row: payload.row, fromToday: true, ...own })) });   // (7.29.0) the full view: from today's figures
    } else if (type === 'keepRetest') {   // "Test what you keep against your plan" (7.7.0): the simple view's own run (keepRun.js) on the plan as stored and the day
      post({ id, result: cloneSafe(runKeepRetest(payload.plan, { today: payload.today, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) })) });
    } else if (type === 'saver') {   // "Am I on course?" (lead4.md R6): question B on the plan's figures, as the simple view's worker runs it
      post({ id, result: cloneSafe(answerB(payload.inputs, onPlanPath(payload.env))) });
    } else if (type === 'document') {   // the plan document's run (lead4.md D18; step F5): the simple view's lock run, on the plan and the day
      post({ id, result: cloneSafe(runForDocument(payload.plan, { today: payload.today, essentials: payload.essentials })) });
    } else if (type === 'whenStop') {   // "When could I retire?" (lead4.md D11): answer A on the plan's figures (src/reading/whenStop.js), as the simple view runs it
      post({ id, result: cloneSafe(answerA(payload.inputs, { ...payload.env, planPath: PLAN_PATH, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) })) });
    } else if (type === 'fourNumbers') {   // the four numbers (7.16.0): the Saving tab's block and every quick question, on A and B
      post({ id, result: cloneSafe(fourNumbersJob({ ...payload, today: payload.today || (jobNow ? dayOf(jobNow) : undefined) }, { answerA, answerB, planPath: PLAN_PATH, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) })) });
    } else if (type === 'riskLength') {   // "How much risk for how long" (7.22.0, riskLengthRun.js): the grid's shape, or a row of its cells, on the plan and the day
      const today = payload.today || (jobNow ? dayOf(jobNow) : undefined);
      post({ id, result: cloneSafe(payload.cells ? runRiskLength(payload.plan, { today, cells: payload.cells, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) }) : gridFor(payload.plan, { today })) });
    } else if (type === 'bought') {   // Tools (7.23.0, boughtRun.js): what the tools read of the plan, or one side of "your plan with this bought"
      const today = payload.today || (jobNow ? dayOf(jobNow) : undefined);
      post({ id, result: cloneSafe(payload.basis ? boughtBasis(payload.plan, { today }) : runBought(payload.plan, { today, trial: payload.trial || null, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) })) });
    } else if (type === 'savingTogether') {   // Saving together (7.24.0, savingTogetherRun.js): each alone and together, what would change it, what would be enough
      const today = payload.today || (jobNow ? dayOf(jobNow) : undefined);
      post({ id, result: cloneSafe(savingTogetherJob({ ...payload, today }, { answerB, planPath: PLAN_PATH, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) })) });
    } else if (type === 'asHeld') {   // the test as planned and as held (asHeldRun.js): both figures on the plan, what is held and the day
      // `ask` comes back as it went, so the caller keeps only its latest ask (a later call wins, as with the other jobs)
      const today = payload.today || (jobNow ? dayOf(jobNow) : undefined);
      const res = runAsHeld(payload.plan, { today, held: payload.held || null, pensionDraw: payload.pensionDraw || null, onProgress: (i, n) => self.postMessage({ id, progress: { i, n, name: '' } }) });
      post({ id, result: cloneSafe(payload.ask != null ? { ...res, ask: payload.ask } : res) });
    } else {
      throw new Error('unknown job ' + type);
    }
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
