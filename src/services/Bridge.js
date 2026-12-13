/**
 * The bridge years (7.17.0): the years after you stop and before your pension opens, when only ISAs, savings and other
 * income can pay. What they need, what is on course to be outside the pension to pay them, the gap or the surplus, and —
 * for someone still saving — how much a month more going into ISAs or savings rather than the pension would close it.
 *
 * The one new sum of the release, and a small one. What each closed year costs is the plan's own (services/PlanNeed.js
 * closedCostByYear: what the test takes from the ISA and savings for that year, the same costOf the test pays them with);
 * what is outside the pension at the stop is each life's own (services/SavingPath.js stopPotsByLife, the lives the test
 * draws); the pay-in that closes the gap is the saving engine's own least whole £10 (answers/shared/saving.js payInFor).
 * The test pays the closed years in today's money with no growth (PensionLock.payClosedYears), so this does too.
 *
 *   bridgeNeedOf({ costs, outside, perPound, payIn })   → see below
 *   perPoundOf(core, count, env)                        each life's ISA and savings at the stop, and what £1 a month more
 *                                                       into them adds there (the lives the plan test draws)
 *
 * Pure: no storage, no DOM, no clock.
 */
import { payInFor } from '../answers/shared/saving.js';
import { stopPotsByLife } from './SavingPath.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
/** The share of lives each case is said for: "poor" is 1 future in 10 (9 in 10 do at least this well), "middling" half. */
export const BRIDGE_CASES = Object.freeze({ poor: 0.9, middling: 0.5 });
const STEP = 100;   // the £ a month added to measure what £1 a month adds at the stop (the growth is the same for every pound)

/** The value at `share` of lives doing at least this well: the (1 − share) quantile, the lower side. */
function atLeast(values, share) {
  const a = Float64Array.from(values).sort();
  if (!a.length) return 0;
  const k = Math.min(a.length - 1, Math.max(0, Math.floor(a.length * (1 - share) + 1e-9)));
  return a[k];
}

/**
 * The bridge in numbers.
 * @param {{ costs: number[], outside: number|ArrayLike<number>, perPound?: ArrayLike<number>|null, payIn?: { pension?: number, outside?: number } }} a
 *   costs     what each bridge year takes from the ISA and savings (today's money), year by year from the stop
 *   outside   what is outside the pension when the bridge starts: one figure (someone who has stopped: the ISA and savings
 *             today) or each life's (someone still saving)
 *   perPound  each life's value at the stop of £1 a month more into ISAs and savings from now (with `outside` by life)
 *   payIn     what goes in a month now: into the pension and outside it, and of the pension's the person's own from their
 *             pay (`own`, null when not known) (for the words)
 * @returns {{ years: number, need: number, have: { poor: number, middling: number }, gap: { poor: number, middling: number },
 *   surplus: { poor: number, middling: number }, monthly: { poor: number|null, middling: number|null }|null, payIn }}
 *   monthly: the least whole £10 a month more into ISAs and savings that pays the bridge in that share of lives (0 when
 *   it already does; null when no pay-in under the saving engine's ceiling would); null for someone who has stopped
 */
export function bridgeNeedOf({ costs = [], outside = 0, perPound = null, payIn = {} } = {}) {
  const need = (Array.isArray(costs) ? costs : []).reduce((t, c) => t + Math.max(0, num(c)), 0);
  const years = (Array.isArray(costs) ? costs : []).length;
  const lives = outside && typeof outside === 'object' && outside.length != null ? Float64Array.from(outside, (v) => Math.max(0, num(v))) : null;
  const one = lives ? null : Math.max(0, num(outside));
  const have = lives ? { poor: atLeast(lives, BRIDGE_CASES.poor), middling: atLeast(lives, BRIDGE_CASES.middling) } : { poor: one, middling: one };
  const gap = { poor: Math.max(0, need - have.poor), middling: Math.max(0, need - have.middling) };
  const surplus = { poor: Math.max(0, have.poor - need), middling: Math.max(0, have.middling - need) };
  let monthly = null;
  if (lives && perPound && perPound.length === lives.length) {
    const kernel = { A: lives, B: Float64Array.from(perPound, (v) => Math.max(0, num(v))) };
    monthly = { poor: payInFor(kernel, need, BRIDGE_CASES.poor), middling: payInFor(kernel, need, BRIDGE_CASES.middling) };
  }
  const r = (v) => Math.round(v);
  return {
    years, need: r(need), have: { poor: r(have.poor), middling: r(have.middling) }, gap: { poor: r(gap.poor), middling: r(gap.middling) },
    surplus: { poor: r(surplus.poor), middling: r(surplus.middling) }, monthly,
    payIn: { pension: r(num(payIn.pension)), outside: r(num(payIn.outside)), own: payIn.own == null ? null : r(num(payIn.own)) }
  };
}

/**
 * Each life's ISA and savings at the stop and what £1 a month more into them adds there, from the saving years' core the
 * plan test draws its lives from (PotsAtStop.potsAtStopOf `lives`). → { outside: Float64Array, perPound: Float64Array } or null.
 */
export function perPoundOf(core, count, env = {}) {
  if (!core || !(count > 0)) return null;
  const at = stopPotsByLife(core, count, env);
  const up = stopPotsByLife({ ...core, isaMonthly: num(core.isaMonthly) + STEP }, count, env);
  if (!at || !up) return null;
  const perPound = new Float64Array(count);
  for (let i = 0; i < count; i++) perPound[i] = Math.max(0, (up.savings[i] - at.savings[i]) / STEP);
  return { outside: at.savings, perPound };
}

/**
 * The bridge years of a plan, from its life timeline (services/LifeTimeline.js lifeTimelineOf) and the settings its test
 * reads: the stretches before the State Pension (each with what it needs and who pays), and for the years the pension is
 * still closed, bridgeNeedOf — by life for someone still saving (the saving years' own lives, `potAtRetirement.lives`),
 * on the ISA and savings at the start for someone who has stopped. Null when the timeline could not be read.
 * → { none, stretches, need, saving, byLife, openAge, stopAge, spAge, bridgeYears }
 */
export function bridgeOfTimeline(T, settings, { count = 1000, env = {}, ownMonthly = null } = {}) {
  if (!T || !T.ok) return null;
  const sp = T.marks.find((m) => m.who === 'you' && m.kind === 'statePension');
  const spY = sp ? sp.Y : null;
  const stretches = T.stretches.filter((st) => (spY == null ? st.closed : st.toY <= spY));
  const closed = Array.isArray(T.closedCost) ? T.closedCost : [];
  const at = settings && settings.retired === false && settings.potAtRetirement && settings.potAtRetirement.source === 'worked' && settings.potAtRetirement.lives ? settings.potAtRetirement.lives : null;
  let need = null;
  if (closed.length) {
    const per = T.saving && at ? perPoundOf(at, count, env) : null;
    need = per
      ? bridgeNeedOf({ costs: closed, outside: per.outside, perPound: per.perPound, payIn: { pension: num(at.totalMonthly), outside: num(at.isaMonthly), own: Number.isFinite(+ownMonthly) && ownMonthly !== null ? Math.max(0, +ownMonthly) : null } })
      : bridgeNeedOf({ costs: closed, outside: T.isaAtStart });
  }
  const opens = T.marks.find((m) => m.kind === 'pensionOpens');
  const first = stretches.find((st) => st.closed);
  return { none: !stretches.length, stretches, need, saving: !!T.saving, byLife: !!(need && need.monthly), openAge: opens ? opens.age : null, stopAge: T.stopAge, spAge: sp ? sp.age : null,
    bridgeYears: first ? Math.max(1, Math.round(first.months / 12)) : 0 };
}
