/**
 * Saving together (7.24.0): two linked plans read as one household while one or both of them still save — the planner's
 * Household tab, section "Saving together". This file is the part with no run: whether the section shows, who is who, and
 * the years that matter for the two of them on one line. The runs are savingTogetherRun.js's, in the engine worker.
 *
 *   savingTogetherOf(entries, planId, { today }) → null (no partner linked) | { show: false, why: 'bothDrawing' } |
 *     { show: true, partnerId, names: { a, b }, people: { a, b }, years: [...], firstStop, needKept }
 *     entries   the plans as the planner reads them ([{ plan }] or plans, homeBannerUi.entriesOf)
 *     people    each one's { saving, firstTaxYear, stopAge, ageNow, way }: saving when the plan's first year of drawing is a later tax
 *               year (PlanTiming.deriveTiming planYearNow below 0, as Tools reads it: boughtRun.js 'saving')
 *     years     the tax years that matter, from this one on, in order: [{ Y, label, ages: { a, b }, events: [{ who, kind,
 *               age }] }] — the first row this tax year, then each one's stop (only someone still saving), each pension
 *               opening, a final-salary pension starting, each State Pension starting and the age each plan is tested to.
 *               Every date is the Moving tab's own (services/LifeTimeline.js lifeTimelineOf: the marks its line draws,
 *               read where the plan's test reads them), and each age is the age reached in that tax year as the plans count
 *               it (PlanTiming.ageInTaxYear: the ages the Household tab's year-by-year table says). No date of birth leaves.
 *     firstStop 'a' | 'b' | 'same' | null: whose plan draws first (both drawing now: null — the section is not shown)
 *     needKept  the amount kept for the two of you on the tab (household.js storedNeedOf), or null: the runs here never
 *               read it, and the page says so
 *
 * Pure: the day arrives as `today`; nothing is written.
 */
import { partnerOf } from '../../services/HouseholdLink.js';
import { effectiveStressSettings } from '../../services/PlanReading.js';
import { deriveTiming, taxYearStartOf, taxYearLabel, ageInTaxYear } from '../../services/PlanTiming.js';
import { lifeTimelineOf, MARK_ORDER } from '../../services/LifeTimeline.js';
import { shownPlanNameOn } from '../../services/PlanName.js';
import { storedNeedOf } from './household.js';
import { dateOf } from './dates.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const planOf = (item) => (isObj(item) && isObj(item.plan) ? item.plan : item);
/** The kinds of mark this table lists, in the Moving tab's order when two fall in one year. */
export const YEAR_KINDS = Object.freeze(['stop', 'pensionOpens', 'finalSalary', 'statePension', 'end']);

/** One plan's place: whether it still saves, its first tax year of drawing and its stop age. */
export function personOf(plan, now) {
  const settings = effectiveStressSettings(plan, { now });
  const t = deriveTiming(settings, now);
  const saving = (t.planYearNow ?? 0) < 0;
  return { settings, timing: t, saving, firstTaxYear: t.firstTaxYear, stopAge: saving && Number.isFinite(+t.shapeAgeNow) ? +t.shapeAgeNow : null };
}

/**
 * The years that matter for the two (see the header). `a`, `b`: { plan, settings, saving } (personOf, with the plan).
 */
export function yearsOf(a, b, now) {
  const thisY = taxYearStartOf(now);
  const events = [];
  for (const [who, x] of [['a', a], ['b', b]]) {
    let T = null;
    try { T = lifeTimelineOf(x.plan, { now, settings: x.settings }); } catch { T = null; }
    if (!T || !T.ok) continue;
    for (const m of T.marks) {
      if (!YEAR_KINDS.includes(m.kind) || !(m.Y >= thisY)) continue;
      if (m.kind === 'stop' && !x.saving) continue;            // someone drawing already has no stop to come
      events.push({ who, kind: m.kind, Y: m.Y, age: m.age });
    }
  }
  const ys = [...new Set([thisY, ...events.map((e) => e.Y)])].sort((p, q) => p - q);
  return ys.map((Y) => ({
    Y, label: taxYearLabel(Y), now: Y === thisY,
    ages: { a: ageInTaxYear(a.settings, Y, now), b: ageInTaxYear(b.settings, Y, now) },
    events: events.filter((e) => e.Y === Y)
      .sort((p, q) => MARK_ORDER.indexOf(p.kind) - MARK_ORDER.indexOf(q.kind) || (p.who < q.who ? -1 : 1))
      .map(({ who, kind, age }) => ({ who, kind, age }))
  }));
}

/** The section's reading for the plan open now (see the header). */
export function savingTogetherOf(entries, planId, { today } = {}) {
  const list = (Array.isArray(entries) ? entries : []).filter((e) => isObj(planOf(e)) && planOf(e).id != null);
  const ownItem = list.find((e) => String(planOf(e).id) === String(planId));
  if (!ownItem) return null;
  const own = planOf(ownItem);
  const pe = partnerOf(list, own);
  if (!pe) return null;
  const partner = planOf(pe);
  const now = dateOf(today);
  let A, B;
  try { A = { plan: own, ...personOf(own, now) }; B = { plan: partner, ...personOf(partner, now) }; } catch { return null; }
  if (!A.saving && !B.saving) return { show: false, why: 'bothDrawing', partnerId: String(partner.id) };
  const names = { a: shownPlanNameOn(own, now) || 'You', b: shownPlanNameOn(partner, now) || 'Partner' };
  const firstStop = A.firstTaxYear === B.firstTaxYear ? 'same' : A.firstTaxYear < B.firstTaxYear ? 'a' : 'b';
  const need = storedNeedOf(own, partner);
  return {
    show: true, partnerId: String(partner.id), names, firstStop, needKept: need ? need.amount : null,
    people: Object.fromEntries([['a', A], ['b', B]].map(([k, x]) => [k, { saving: x.saving, firstTaxYear: x.firstTaxYear, stopAge: x.stopAge, ageNow: ageInTaxYear(x.settings, taxYearStartOf(now), now),
      way: x.settings.strategyId || 'pots-and-valves' }])),
    years: yearsOf(A, B, now)
  };
}
