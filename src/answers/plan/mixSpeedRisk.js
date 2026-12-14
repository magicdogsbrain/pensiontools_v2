/**
 * "Your mix: speed and risk" (7.22.0, the Saving tab): the plan with only its mix while saving changed, side by side on the
 * same futures — the three levels the planner offers, all in shares, and the plan's own mix when it is none of those. Each
 * row is the four numbers' own answer (fourNumbersRun.js fourNumbersJob, question B on the plan's own figures, with
 * `savingMix` the only change): the pension when you stop in a poor, a middle and a good future (B's potAtStop), how sure the
 * whole plan is at its own stop, spending and pay-in (B's chance, the four numbers' "how sure"), and the earliest age the plan
 * could stop at its own level with the same pay-in and spending (the four numbers' "When can I stop?"). The path of the mix
 * is one choice under the table — how many years before the stop the mix starts to move to the plan's mix while drawing —
 * the same one setting the Moving tab's three paths change (mixPathCompare.js withWindow), so the two agree wherever they
 * show the same case. Nothing is chosen and nothing is saved.
 *
 *   MIX_ROWS                      the levels and all in shares, in order
 *   PATH_YEARS                    the path choices offered: none, 5, 10 and 15 years
 *   ownMixOf(plan, { today, plans })  → { ok, mix, moveYears, chosen, from, level } | { ok: false, why }: the plan's own mix
 *                                    while saving, its own years of moving, and where its mix while saving comes from
 *   rowsOf(own)                   → [{ id, mix, own }] the rows: the levels and all in shares, the plan's own marked; its own
 *                                    mix added (id 'own') when it is none of those
 *   pathsOf(own)                  → [{ years, own }] the path choices: PATH_YEARS and the plan's own when it is not one of them
 *   mixSpeedJobsOf({ plan, plans, today, years, ask })  → [{ id, mix, own, job }] the worker jobs (the 'fourNumbers' job),
 *                                    one a row, on the path of `years` (null: the plan's own)
 *   rowFigures(answer)            → the figures one row shows, from the job's answer
 *
 * Pure: no clock, no storage, no DOM.
 */
import { savedNumbersOf } from './fourNumbersRun.js';
import { withWindow } from './mixPathCompare.js';
import { windowYearsOf, windowChosenOf } from '../../services/Phases.js';
import { RISK_PRESETS } from '../../services/GlidepathService.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const preset = (k) => ({ equity: RISK_PRESETS[k].equity, bond: RISK_PRESETS[k].bond, cash: RISK_PRESETS[k].cash });

export const MIX_ROWS = Object.freeze([
  Object.freeze({ id: 'cautious', mix: Object.freeze(preset('cautious')) }),
  Object.freeze({ id: 'balanced', mix: Object.freeze(preset('balanced')) }),
  Object.freeze({ id: 'adventurous', mix: Object.freeze(preset('adventurous')) }),
  Object.freeze({ id: 'allShares', mix: Object.freeze({ equity: 1, bond: 0, cash: 0 }) })
]);
export const PATH_YEARS = Object.freeze([0, 5, 10, 15]);

/** Two mixes the same to a tenth of a percent in each class (a mix saved in pounds rounds to that). */
export const sameMix = (a, b) => !!a && !!b && ['equity', 'bond', 'cash'].every((k) => Math.round((a[k] || 0) * 1000) === Math.round((b[k] || 0) * 1000));

/** The plan's own mix while saving, its own years of moving the mix, and where the mix while saving comes from. */
export function ownMixOf(plan, { today, plans = [] } = {}) {
  const s = savedNumbersOf(plan, { today, plans });
  if (!s.ok) return { ok: false, why: s.why };
  const n = s.notes || {};
  const mix = n.savingMix ? { equity: n.savingMix.equity || 0, bond: n.savingMix.bond || 0, cash: n.savingMix.cash || 0 } : preset(s.inputs.savingRisk);
  const drawing = n.drawingMix ? { equity: n.drawingMix.equity || 0, bond: n.drawingMix.bond || 0, cash: n.drawingMix.cash || 0 } : preset(s.inputs.risk);
  return { ok: true, mix, drawing, moveYears: windowYearsOf(plan), chosen: windowChosenOf(plan), from: n.savingMixFrom || 'plan', level: n.savingLevel || null, numbers: s.saved };
}

/** The rows: the levels and all in shares (the plan's own marked), then the plan's own mix when it is none of them. */
export function rowsOf(own) {
  const mine = own && own.mix;
  const rows = MIX_ROWS.map((r) => ({ id: r.id, mix: { ...r.mix }, own: sameMix(r.mix, mine) }));
  if (mine && !rows.some((r) => r.own)) rows.push({ id: 'own', mix: { ...mine }, own: true });
  return rows;
}

/** The path choices: none, 5, 10, 15 years, and the plan's own number when it is another. */
export function pathsOf(own) {
  const w = own && Number.isInteger(own.moveYears) ? own.moveYears : 10;
  const out = PATH_YEARS.map((years) => ({ years, own: years === w }));
  if (!PATH_YEARS.includes(w)) out.push({ years: w, own: true });
  return out.sort((a, b) => a.years - b.years);
}

/**
 * The worker jobs, one a row: the plan on the path of `years` (the plan as it is when that is its own number), with only its
 * mix while saving changed (`savingMix`; the plan's own row carries none, so it is the four numbers' own answer to the digit).
 * `ask`: 'chance' (the pots and how sure) or 'stop' (the earliest age).
 */
export function mixSpeedJobsOf({ plan, plans = [], today, years = null, ask = 'chance' }) {
  const own = ownMixOf(plan, { today, plans });
  if (!own.ok) return [];
  const ownPath = years == null || years === own.moveYears;
  const p = ownPath ? plan : withWindow(plan, years);
  const list = ownPath ? plans : (plans || []).map((x) => (x && x.id === plan.id ? p : x));
  return rowsOf(own).map((r) => ({ ...r, job: { plan: p, plans: list, today, ask, set: {}, kind: 'answer', ...(r.own ? {} : { savingMix: r.mix }) } }));
}

/** What one row shows, from the four numbers' answer: the pots at the stop, how sure, the earliest age (or why not). */
export function rowFigures(a) {
  if (!a || a.status === 'invalid') return { ok: false };
  const b = a.b || null;
  if (a.ask === 'stop') return { ok: true, stop: a.stop && isNum(a.stop.age) ? { age: a.stop.age, chance: a.stop.chance } : { age: null }, level: a.level };
  if (!b) return { ok: false };
  const pot = b.potAtStop;
  return {
    ok: true, level: a.level, chance: isNum(b.chance) ? b.chance : null,
    pots: pot && isNum(pot.careful) ? { poor: pot.careful, middle: pot.middling, good: pot.good } : null,
    numbers: a.numbers || null
  };
}
