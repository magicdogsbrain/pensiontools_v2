/**
 * THE TEST AS PLANNED AND AS HELD — one call for both figures (engine lane), in the engine worker (job 'asHeld'). The plan's
 * own test from today (lastsRun.js oneTestRun: planFor, the one builder of the engine's plan, then stressTestStrategy), once
 * as the way prescribes and once on what the person holds (`held`) and, optionally, a pension draw said in pounds
 * (`pensionDraw`): services/AsHeldInput.js for both shapes. The same futures on both sides (the engine's own fixed seeds);
 * nothing is reimplemented, nothing is stored.
 *
 *   runAsHeld(plan, { today, held, pensionDraw, onProgress })
 *     → { ok: true, strategyId, planned: side, held: side, assumes: [key], drawShort?, basis }
 *     → { ok: false, reason, strategyId, basis }   reason one of AsHeldInput HELD_REASONS: 'wayNotHeld', 'saving', 'noHeld', 'noPlan'
 *
 *   side = { affordable, chancePct, share, futures, failYears: [{ taxYear, n }], coverage, left: { p10, p50, p90 } }
 *     chancePct   how often the money lasts (OneAnswer.oneAnswer, as "Will it last?" reads it); share the same as a fraction
 *     failYears   in how many of the futures the plan first fails in each tax year (the year a ladder way runs short, or a
 *                 pot way runs out or is cut), earliest first
 *     coverage    the share of the income asked for that was paid, across the futures (null when every future lasted)
 *     left        what is left at the end, today's money, in a poor (1 in 10), middle and good (1 in 10) future
 *   drawShort = { years, futures, firstYears: [{ taxYear, n }] }   only with a pension draw: in how many futures, and from
 *                 which tax year, the draw could not be paid within its years
 *   basis = { strategyId, runFirstTaxYear, startAge, years }
 */
import { effectiveStressSettings } from '../../services/PlanReading.js';
import { contextFor } from '../../reading/context.js';
import { deriveTiming } from '../../services/PlanTiming.js';
import { oneTestRun } from './lastsRun.js';
import { oneAnswer } from '../../services/OneAnswer.js';
import { canRunAsHeld, HELD_REASONS, normaliseHeld, normalisePensionDraw } from '../../services/AsHeldInput.js';

const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'function' ? undefined : (typeof x === 'number' && !Number.isFinite(x)) ? null : x)));

/** Futures counted by the tax year they first failed in: [{ taxYear, n }], earliest first. */
function byTaxYear(years, firstTY) {
  const m = new Map();
  for (const y of years || []) if (y != null && Number.isFinite(+y)) m.set(firstTY + +y, (m.get(firstTY + +y) || 0) + 1);
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([taxYear, n]) => ({ taxYear, n }));
}

function sideOf(r, p, firstTY) {
  const a = r && r.affordable ? oneAnswer(r, p) : null;
  if (!a) return { affordable: false };
  return {
    affordable: true, chancePct: a.chancePct, share: a.share, futures: a.futures,
    failYears: byTaxYear(r.futuresMc && r.futuresMc.failYear, firstTY),
    coverage: a.coverage,
    left: { p10: a.badCaseLeft, p50: a.typicalLeft, p90: a.goodCaseLeft }
  };
}

/**
 * @param {object} plan   a saved plan, brought up to date in memory
 * @param {{ today: string, held?: object|null, pensionDraw?: object|null, onProgress?: Function }} o
 */
export function runAsHeld(plan, { today, held = null, pensionDraw = null, onProgress = null } = {}) {
  const tell = (i, n) => { if (typeof onProgress === 'function') onProgress(i, n); };
  if (!plan || typeof plan !== 'object') return plain({ ok: false, reason: HELD_REASONS.noPlan, strategyId: null, basis: null });
  const now = contextFor(plan, { today }).now;
  const settings = effectiveStressSettings(plan, { now });
  const strategyId = settings.strategyId || 'pots-and-valves';
  const timing = deriveTiming(settings, now);
  const no = (reason, basis = null) => plain({ ok: false, reason, strategyId, basis });
  if (!canRunAsHeld(strategyId)) return no(HELD_REASONS.wayNotHeld);
  if ((timing.planYearNow ?? 0) < 0) return no(HELD_REASONS.saving);
  const H = held ? normaliseHeld(held) : null;
  const saysHeld = !!(H && (H.ladder.length || Object.entries(H.outside).some(([k, v]) => (k === 'own' ? v.length : v > 0))));
  const pd = normalisePensionDraw(pensionDraw);
  if (!saysHeld && !pd) return no(HELD_REASONS.noHeld);
  tell(0, 2);
  const planned = oneTestRun(settings, now);
  const p = planned.p;
  if (!p || !(+p.durationYears > 0) || !planned.r) return no(HELD_REASONS.noPlan);
  const firstTY = p.runFirstTaxYear || p.firstTaxYear || timing.firstTaxYear;
  const basis = { strategyId, runFirstTaxYear: firstTY, startAge: +p.startAge || 0, years: +p.durationYears };
  tell(1, 2);
  const asHeld = oneTestRun(settings, now, { held: saysHeld ? held : null, pensionDraw: pd ? pensionDraw : null });
  tell(2, 2);
  const r = asHeld.r;
  const ds = r && r.drawShort;
  return plain({
    ok: true, strategyId,
    planned: sideOf(planned.r, p, firstTY),
    held: sideOf(r, p, firstTY),
    assumes: (r && r.assumes) || [],
    ...(ds ? { drawShort: { years: ds.years, futures: ds.futures, firstYears: byTaxYear(ds.firstYear, firstTY) } } : {}),
    basis
  });
}
