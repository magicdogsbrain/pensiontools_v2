/**
 * Where a month is paid from when the plan is not drawn the Pots & Valves way (index.html decisionStrategyOverlay until
 * 7.2.0; lifted so the new app's Month by month says the same thing, word for word). A contract strategy (a bought gilt
 * ladder) pays the month from this tax year's rung or the cash bucket and sells nothing; the floors and bridges say which
 * rung or bucket pays and what is left to the sleeve or the engine. The tax and the total are the engine's, unchanged: this
 * only says WHERE the money comes from, and whether the pot advice applies (`hidePots`).
 *
 * The ladder itself is the caller's to find (`ladder`): the classic planner reads the plan document's ladder, or prices one
 * afresh for a plan not locked (index.html ladderPositionForPlan); the new app reads the plan document's (ladderFromDocument).
 *
 * Pure: no storage, no DOM, no clock.
 */
import { deriveTiming, planYearOf } from './PlanTiming.js';
import { withSpDay, spPlanYearsOf, bridgeAgeDefaultOf, spStartMonthOf } from './StatePensionStart.js';
import { ladderMonthAdvice, ladderPosition, documentLadder, firstRungOf, startsOnOf } from './LadderPosition.js';
import { ladderYearsFromYear0, planYearsOf, potsDayOf } from './PlanFromToday.js';
import { CONTRACT_IDS } from './ContractWays.js';

/** The strategies that are bought by contract: a ladder of gilts held to pay (index.html CONTRACT_IDS; the one list is ContractWays.js). */
export { CONTRACT_IDS };

/**
 * The month's overlay, or null for Pots & Valves and Buckets in order (their pot advice stands as it is).
 * @param {object} decision  the month as the engine worked it out (sippDraw)
 * @param {string} dateStr  'YYYY-MM'
 * @param {{ strategy: { id, params }, stressSettings: object, name: string, ladder?: { lp: object|null, firstRung: object|null }|null }} o
 *   strategy: the plan's strategy block (ScenarioRepository.strategyOf); stressSettings: its effective Stress settings; name: the
 *   strategy's name (the registry's describe().name); ladder: for a contract strategy, where this month sits in the ladder
 */
export function strategyOverlayOf(decision, dateStr, { strategy, stressSettings, name, ladder = null, nextIn = null, byKind = false }) {
  const st = strategy || {};
  if (!st.id || st.id === 'pots-and-valves') return null;
  const settings = stressSettings || {};
  const params = { ...(settings.strategyParams || {}), ...(st.params || {}) };
  const timing = deriveTiming(settings);   // 6.4.0: the saved plan start, not "the year after today"
  const startAge = timing.shapeAgeNow || +settings.shapeAgeNow || 57;
  const planYearSigned = planYearOf(dateStr, timing.firstTaxYear);
  const planYear = Math.max(0, planYearSigned);
  // (F1c) the State Pension as the plan's test counts it: with no date saved, from its day (StatePensionStart.withSpDay)
  // (7.36.0, one clock) on in the month it is first paid in and after (StatePensionStart.spStartMonthOf), never from the 6 April
  // of the plan year it starts in: a month before its day says none
  const spS = withSpDay(settings);
  const spFrom = spStartMonthOf(settings);
  const spOn = !!spFrom && String(dateStr).slice(0, 7) >= spFrom;
  const spAnnual = spOn ? (spS.spWeeklyAmount || 0) * 52 : 0;
  const total = (decision.sippDraw || 0);
  let floorMonthly = 0, floorLabel = '', note = '';
  // (7.27.0) what the month's record says is held beside the plan's gilts and cash, from the full view's entry by kind
  // (`byKind`): shares and other holdings. Either above nothing: the words speak of the plan, and the cash the plan sets aside
  // is said beside what is held (heldInsteadOf). Without `byKind` (the simple view) the words are as they were.
  const contract = CONTRACT_IDS.includes(st.id);
  const shares = contract && byKind ? Math.max(0, Math.round(+decision.equity || 0)) : 0, other = contract && byKind ? Math.max(0, Math.round(+decision.diversifier || 0)) : 0;
  const heldDiffers = contract && (shares > 0 || other > 0);
  let heldInstead = null;
  if (contract) {
    // A contract: this tax year's rung over the months left, placed by the LADDER's own years (LadderPosition.ladderMonthAdvice, 6.51.0).
    const lp = ladder ? ladder.lp : null;
    ({ floorMonthly, floorLabel, note } = ladderMonthAdvice(lp, lp && ladder ? ladder.firstRung : null, total, planYearSigned, { heldDiffers }));
    heldInstead = heldDiffers ? heldInsteadOf(lp, { cash: decision.cash, shares, other }) : null;
    // (7.32.0) a month's withdrawal can be less than the plan's figure for it (other income covers part of the month): what is
    // said to come from the pension is the withdrawal, never more than is taken
    if (total > 0 && floorMonthly > total) floorMonthly = total;
  }
  else if (st.id === 'floor-to-age') { const A = (params.floorToAge || 80) - startAge; if (planYear < A) { floorMonthly = total; floorLabel = 'this year\'s matured rung'; note = 'Bought by contract to ' + (params.floorToAge || 80) + '; nothing to sell this year.'; } else { note = 'Past the floor age: the reserve now pays — this is a Pots & Valves-style draw on what is left.'; } }
  else if (st.id === 'bridge-and-engine') { const B = (params.bridgeAge || bridgeAgeDefaultOf({ startAge, spStartYear: spPlanYearsOf(settings).startYear, durationYears: settings.duration })) - startAge; /* (F1d) none chosen: the plan's own State Pension age, as the run reads it */ const cy = params.cashYears ?? 3; if (planYear < B) { floorMonthly = total; floorLabel = planYear < cy ? 'the cash years bucket' : 'this year\'s matured rung'; note = 'Before the State Pension: ' + (planYear < cy ? 'the cash pays' : 'the rung that matured before this April pays') + ' — the engine is untouched.'; } else { note = 'Past the gilts: the State Pension is in payment and the engine pays the rest by a standing withdrawal from the world-equity fund. Nothing to re-buy, nothing to trigger.'; floorLabel = 'the engine'; } }
  else if (st.id === 'buckets-in-order') { return null; }
  else if (st.id === 'floor-and-flex') { const ess = Math.max(0, (params.essentialsAnnual || 0) - spAnnual) / 12; floorMonthly = Math.min(total, ess); floorLabel = 'the essentials rung'; note = 'Essentials come from the rung; the rest of this month\'s draw is treats from the flex sleeve (sell units for it).'; }
  else if (st.id === 'ladder-and-ratchet') { const yrs = ladderYearsFromYear0(params.ladderYears, planYearsOf(settings.duration)); if (planYear < yrs) { floorMonthly = total; floorLabel = 'this year\'s matured rung'; note = 'Inside the ladder years: the rung pays; the equity sleeve is untouched unless the ratchet fires.'; } else { note = 'Beyond the base ladder: pay from a ratcheted rung if one was secured, otherwise from the sleeve.'; } }
  // a bought ladder's month paid from cash or a matured gilt (7.12.0): the cash entered on the same form, when it is less than
  // the month's payment — the page then says so, and never that the money is already in cash
  const cashShort = CONTRACT_IDS.includes(st.id) && floorMonthly > 0 && typeof decision.cash === 'number' && Number.isFinite(decision.cash) && Math.round(decision.cash) < Math.round(floorMonthly)
    ? { cash: Math.round(decision.cash), month: Math.round(floorMonthly), next: nextIn && nextIn.date ? { label: nextIn.label, date: nextIn.date, amount: Math.round(+nextIn.amount || 0) } : null } : null;
  // 7.12.0 round 3 (decision 6): with less cash than the month, the month is not "from the cash years bucket" and nothing says
  // "Nothing is sold": the page says the cash there is, the next money in (when we know it), and what the person can do
  if (cashShort) { floorLabel = CASH_SHORT_LABEL; note = cashShortWords(cashShort); }
  if (heldInstead) note = note + ' ' + heldInstead.words;
  return { id: st.id, name, floorMonthly: Math.round(floorMonthly), sleeveMonthly: Math.round(Math.max(0, total - floorMonthly)), floorLabel, note, hidePots: (st.id !== 'floor-to-age' && st.id !== 'bridge-and-engine') || floorMonthly > 0, cashShort,
    ...(heldDiffers ? { heldDiffers: true, heldInstead } : {}) };
}

/**
 * (7.27.0) A contract way's month whose record holds shares or other holdings, and less cash than the plan's cash years still
 * need: the plan's figure and what is held, as information (never what to sell). Null when the cash covers the need, or the
 * ladder cannot be read.
 * @param {object|null} lp  ladderPosition() (its `cashYears`: what the cash years still need, and the months they pay)
 * @param {{ cash: number, shares: number, other: number }} held  the month's record
 * @returns {{ months, need, cash, shares, other, words }|null}
 */
export function heldInsteadOf(lp, { cash = 0, shares = 0, other = 0 } = {}) {
  const c = lp && lp.cashYears;
  if (!c || !(c.need >= 0.5) || !(c.months > 0)) return null;
  const need = Math.round(c.need), have = Math.max(0, Math.round(+cash || 0));
  if (have >= need || !(shares > 0 || other > 0)) return null;
  return { months: c.months, need, cash: have, shares: Math.round(shares), other: Math.round(other), words: heldInsteadWords({ months: c.months, need, cash: have, shares, other }) };
}

/** "Your plan pays the next 18 months from cash it sets aside: £54,000. You hold £20,000 in cash and £150,000 in shares." */
export function heldInsteadWords({ months, need, cash, shares = 0, other = 0 }) {
  const parts = [gbp(cash) + ' in cash'];
  if (shares > 0) parts.push(gbp(shares) + ' in shares');
  if (other > 0) parts.push(gbp(other) + ' in other holdings');
  const list = parts.length > 2 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts.join(' and ');
  return 'Your plan pays the next ' + (months === 1 ? 'month' : months + ' months') + ' from cash it sets aside: ' + gbp(need) + '. You hold ' + list + '.';
}

/** The day a month's figures are read on: today in today's month, else the month's first day ('YYYY-MM-DD'). */
export function monthDayOf(ym, now = new Date()) {
  const d = now;   // the wall clock only as the parameter's default (tests/determinism.test.js)
  const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const first = String(ym).slice(0, 7) + '-01';
  return first > iso ? first : iso;
}

/** The label of the month's source when the cash entered is less than the month (decision 6). */
export const CASH_SHORT_LABEL = 'what your pension holds (its cash is less than this month)';
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : ''; };
/**
 * The month's words when the cash entered is less than its payment (7.12.0 round 3, walker 7): facts, then what the person can
 * do, in "you can" words; never "Nothing is sold". Both views say these words (the full view's Decision tool, Month by month).
 */
export function cashShortWords(c) {
  const head = 'Your pension’s cash is ' + gbp(c.cash) + ', so this month’s ' + gbp(c.month) + ' is not in cash.';
  if (c.next) return head + ' The next money into your pension is ' + c.next.label + ': ' + gbp(c.next.amount) + ' on ' + dayWords(c.next.date) + '. Until then you can sell part of something you hold, at that day’s price, or wait for it.';
  return head + ' You can sell part of something you hold to pay it, at that day’s price.';
}

/**
 * Where a month sits in a LOCKED plan's ladder, read from its plan document (index.html ladderPositionForPlan's locked branch:
 * the document's orders, never re-priced; the month read on its 15th). Null when the plan has no document or it holds no
 * ladder for this strategy — a plan locked by its first record, before 6.38.0, has none.
 * @param {object} planDocument  scenario.planDocument
 * @param {object} stressSettings  the effective Stress settings (strategyId, potsAsOf)
 * @param {string} dateStr  'YYYY-MM'
 * @param {Date} now
 * @param {Array} [records]  the Decision history: what this tax year's months before this one took (7.12.0)
 * @param {object} [month]  (F1b) src/reading/planPrices.js ladderMonthContextOf: the month in this tax year's money, labelled
 */
/**
 * A ladder plan with no plan document yet (step F5): the ladder its own run would buy (`plan`, the run's r.plan), placed by
 * the month as a document's is; the pots' day from the lock (when there is one) or the settings.
 */
export function ladderFromPlan(plan, stressSettings, dateStr, now, records = [], lockedAt = null, month = null) {
  try {
    if (!plan) return null;
    const today = new Date(dateStr + (dateStr.length === 7 ? '-15' : ''));
    const lp = ladderPosition(plan, { today, potsDay: potsDayOf(stressSettings, { lockedAt: lockedAt || null, now }), cashBalance: null, records, ...(month ? { month } : {}) });
    return { lp, firstRung: lp ? firstRungOf(plan) : null };
  } catch { return null; }
}

export function ladderFromDocument(planDocument, stressSettings, dateStr, now, records = [], month = null) {
  try {
    const plan = documentLadder(planDocument, stressSettings && stressSettings.strategyId);
    if (!plan) return null;
    const today = new Date(dateStr + (dateStr.length === 7 ? '-15' : ''));
    const lp = ladderPosition(plan, { today, potsDay: potsDayOf(stressSettings, { lockedAt: planDocument.lockedAt, now }), cashBalance: null, records, startsOn: startsOnOf(planDocument.timing), ...(month ? { month } : {}) });
    return { lp, firstRung: lp ? firstRungOf(plan) : null };
  } catch { return null; }
}
