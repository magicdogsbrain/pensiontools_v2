/**
 * "Your household" (research/v7/road-to-7.md step 9; your-plan.md 6; v6-usability-audit.md 2.10): a couple's two plans in
 * V7 — the partner's plan linked (either way), the pooled verdict first and each plan alone, "Who draws what" with "Use
 * this split" (copies when a plan is locked), the survivor and care questions asked in ages, one budget for the
 * household with "Keeping money separate?" as the option, and the budget's who-pays. Pure: the plans already brought up
 * to date in memory, today's date, what was typed in, and what page memory holds of the household's runs (state.household:
 * the pooled run, the survivor's and the care's); out come the partner and the other plans here, the boxes with their
 * values and problems, every figure in words with its slots, and the exact field paths and values each write carries.
 * Nothing here runs the test (householdRun.js, loaded lazily by the worker), writes, or reads a clock.
 *
 *   partnerOf(entries, plan)                       the plan linked to this one, either way (the plan's own link first), or null
 *   pairKeyOf(plan, partner)                       the key the household's runs are filed under: both plans' run keys (lasts.js runKeyOf)
 *   savedHousehold(plan, partner, { today })       the saved facts: the lock on each, the names, the budget's sharing, the dismissal
 *   boxesOf(plan, partner, { today })              the boxes' starting text (the planner's defaults, said as ages)
 *   checkHousehold(plan, partner, typed, { today }) text as typed → { ok, values, errors, applies, run }
 *   householdOf(entries, id, { today, typed, H })  everything the screen draws
 *   linkPatch(plan, partnerId)                     → { ok, patch, previous, line }: the partner link, as the planner writes it
 *   dismissPatch(plan, partnerId, fingerprint, { at }, dismiss)   "Keep things as they are" / "Show it again"
 *   splitPatches(plan, partner, split, { today })  → { mode: 'write', writes } | { mode: 'copies', copies }: "Use this split"
 *   shareBudgetPatches(plan, partner, share)       → the writes of "Share this plan's budget" / "Keep a separate budget"
 *   whoPaysPatches(plan, entries, typed, { today }) → the writes of the budget's who-pays (the lines go where they live)
 *
 * Every path written is in schema.js HOUSEHOLD_WRITES (tested), or, on a draft read from an earlier start, LATER_DRAFT_WRITES.
 */
import { householdStartsOf, startsWords, startsSlotsOf } from '../../services/HouseholdStarts.js';
import { settingsForScreen } from '../../services/PlanReading.js';
import { testReadyOf } from '../../services/PlanFigures.js';
import { personProfile, splitFingerprint, SPLIT_HEADLINE_MIN, settingsWithSchedule, noSplitWords, householdDrawSplit } from '../../services/HouseholdDraw.js';
import { isLockedPlan, splitWriteMode, shapeWords, splitCopyNames, SPLIT_KEYS } from '../../services/HouseholdSplitApply.js';
import { budgetSharedFromOf, shareBudgetWrite, stopSharingWrite, sharedBudgetView, ownSideOf } from '../../services/PlanCommit.js';
import { summariseBudget } from '../../services/BudgetModel.js';
import { currentAgeNow } from '../../utils/StatePensionUtils.js';
import { guestOwnPlans, GUEST_MAX_PLANS } from '../../services/GuestPlans.js';
import { futuresOutOfTen, pctBesideWords } from '../../services/OneAnswer.js';
import { isOnCourse, BORDERLINE_SHARE } from '../../services/OnCourse.js';
import { theirLineOf } from './read.js';
import { isClosedPlan, partnerCandidates } from '../../services/PlanClosed.js';
import { closedReading } from '../../services/PlanClosedReading.js';
import { runKeyOf } from './lasts.js';
import { partnerOf, partnerIdOf, linkedByOf } from '../../services/HouseholdLink.js';
import { pounds } from './income.js';
import { IHT_RULES, LEFT_OUT, ihtAt, leftByYear, shareLeaving } from '../../services/Estate.js';
import { HOUSEHOLD_FIELDS, HOUSEHOLD_WRITES, PAID_BYS, LATER_DRAFT_WRITES } from './schema.js';
import { laterDraftPatch } from './moveStart.js';
import { dateOf, dayWords } from './dates.js';
import { planEndAgeOf, taxYearLabel, taxYearStartOf } from '../../services/PlanTiming.js';
import { shownPlanNameOn } from '../../services/PlanName.js';

/**
 * The survivor and care checks' starting figures, ONE set for both views (lead4.md D20; step F6): the full view's Household tab
 * fills its boxes from these, the simple view's from the same (in years from now there, as ages here).
 */
/** The survivor and care checks' one set of starting figures, both views (step F6). */
export const CHECK_DEFAULTS = Object.freeze({ survivorInYears: 10, spendPct: 70, dbPct: 50, careInYears: 15, careYears: 3, careCost: 90000 });

export { runKeyOf };

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);
const lockedAtOf = (plan) => (plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.lockedAt) || (plan && plan.planDocument && plan.planDocument.lockedAt) || null;
/** The name a plan is shown by (services/PlanName.js, 7.12.0): the person's own, else one that follows its present figures. */
const nameOf = (plan, when) => shownPlanNameOn(plan, when);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const text = (v) => (v === undefined ? '<absent>' : JSON.stringify(v));
const r0 = (v) => Math.round(+v || 0);
// the figure beside its words, never rounded across a line where the words change (OneAnswer.pctBesideWords, 7.12.0)
const pct = (share) => pctBesideWords(+share || 0).replace(/%$/, '');
const inTen = (share) => futuresOutOfTen(+share || 0).words;
const safeSettings = (plan, now) => settingsForScreen(plan, { now });   // never the stored or factory settings in its place (lead4.md D1)

/** The plan linked to `plan`, either way (6): its own link first, else the first plan that points at it (services/HouseholdLink.js). */
export { partnerOf };

/** The key the household's runs are filed under: both plans' run keys (a save of either moves it). */
export function pairKeyOf(plan, partner) {
  const a = runKeyOf(plan), b = runKeyOf(partner);
  return a && b ? a + '+' + b : null;
}

/** The person's age today from the effective settings (the budget's age folded in), whole years; null when not given. */
export function ageNowOf(ss, now) {
  const a = currentAgeNow(ss || {}, now);
  return a > 0 ? Math.floor(a) : (num(ss && ss.shapeAgeNow) || null);
}

/** The saved facts: the lock on each plan, the names, the budget's sharing, "Keep things as they are". */
export function savedHousehold(plan, partner, { today }) {
  const now = dateOf(today);
  const ssA = safeSettings(plan, now), ssB = partner ? safeSettings(partner, now) : null;
  const names = { a: nameOf(plan, today) || 'You', b: partner ? (nameOf(partner, today) || 'Partner') : 'Partner' };
  const mode = partner ? splitWriteMode(plan, partner, names) : { mode: 'write', locked: [] };
  const budget = {
    from: budgetSharedFromOf(plan),                                     // this plan reads the household's budget from that plan
    to: partner ? budgetSharedFromOf(partner) === String(plan.id) : false   // the partner reads this plan's budget
  };
  const fingerprint = partner ? splitFingerprint(ssA, ssB) : null;
  const d = plan && plan.household && isObj(plan.household.splitDismissed) ? plan.household.splitDismissed : null;
  const dismissed = !!(d && partner && d.partnerScenarioId === String(partner.id) && String(d.fingerprint) === String(fingerprint));
  const PA = personProfile(ssA, { now }), PB = ssB ? personProfile(ssB, { now }) : null;
  const smaller = PB ? ((PB.pot + PB.isa) <= (PA.pot + PA.isa) ? 'b' : 'a') : 'b';
  return {
    locked: isLocked(plan), lockedOn: isLocked(plan) ? dayWords(lockedAtOf(plan)) : null,
    partnerLocked: !!partner && isLocked(partner), partnerLockedOn: partner && isLocked(partner) ? dayWords(lockedAtOf(partner)) : null,
    names, mode: mode.mode, lockedNames: mode.locked, ssA, ssB, ageA: ageNowOf(ssA, now), ageB: ssB ? ageNowOf(ssB, now) : null,
    spAge: { a: PA.spAge, b: PB ? PB.spAge : null }, smaller, budget, fingerprint, dismissed, now
  };
}

/** The boxes' starting text: the planner's defaults (householdView.js), the "years from now" said as ages. */
export function boxesOf(plan, partner, { today }) {
  const s = savedHousehold(plan, partner, { today });
  const ageOf = (who) => (who === 'a' ? s.ageA : s.ageB) || 65;
  const b = (plan && plan.budgetTool && isObj(plan.budgetTool.settings)) ? plan.budgetTool.settings : {};
  const read = readBudget(plan, partner ? [{ plan: partner }] : []);
  return {
    'link.choice': '',
    'need.amount': (() => { const k = storedNeedOf(plan, partner); return k ? String(k.amount) : ''; })(),   // the need kept for the pair (7.20.0)
    'limit.kind': 'none', 'limit.age': String(s.spAge[s.smaller] || 67), 'limit.amount': '',
    'survivor.who': 'a', 'survivor.atAge': String(ageOf('a') + CHECK_DEFAULTS.survivorInYears), 'survivor.spendPct': String(CHECK_DEFAULTS.spendPct), 'survivor.dbPct': String(CHECK_DEFAULTS.dbPct), 'survivor.spPassed': '',
    // (7.21.0) "After you both": the figures kept for the pair, else blank (counted as nothing) and an age ten years before the end
    ...estateBoxesOf(plan, partner, s, now0(today)),
    'care.who': 'a', 'care.fromAge': String(ageOf('a') + CHECK_DEFAULTS.careInYears), 'care.years': String(CHECK_DEFAULTS.careYears), 'care.cost': String(CHECK_DEFAULTS.careCost),
    'budget.shared': read.budget.sharedWithPartner ? 'yes' : 'no', 'budget.mySharePct': String(Number.isFinite(+read.budget.mySharePct) ? +read.budget.mySharePct : (Number.isFinite(+b.mySharePct) ? +b.mySharePct : 50))
  };
}

/**
 * The budget this plan reads (ScenarioRepository.getActiveBudget): its own, or the household's lines with its own side of
 * who pays when it points at another plan. `holder` is the plan whose lines they are.
 */
export function readBudget(plan, entries) {
  const own = (plan && plan.budgetTool && isObj(plan.budgetTool.settings)) ? plan.budgetTool.settings : {};
  const from = budgetSharedFromOf(plan);
  const source = from ? (entries || []).map((e) => e && e.plan).find((p) => p && String(p.id) === String(from)) : null;
  const theirs = source && source.budgetTool && isObj(source.budgetTool.settings) ? source.budgetTool.settings : null;
  return theirs ? { budget: sharedBudgetView(theirs, own, from), holder: source, shared: true } : { budget: own, holder: plan, shared: false };
}

// ---- the boxes ----------------------------------------------------------------------------------------------------------

function parseMoney(t, f) {
  if (blank(t)) return { error: f.required ? 'required' : null, value: f.default != null ? f.default : null };
  const s = String(t).replace(/[£,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return { error: 'notANumber', value: null };
  const n = Math.round(+s);
  if (n < f.min) return { error: 'tooLow', value: n };
  if (n > f.max) return { error: 'tooHigh', value: n };
  return { error: null, value: n };
}
function parseWhole(t, f) {
  if (blank(t)) return { error: f.required ? 'required' : null, value: f.default != null ? f.default : null };
  const s = String(t).replace(/[%\s,]/g, '');
  if (!/^\d{1,3}$/.test(s)) return { error: 'notANumber', value: null };
  const n = +s;
  if (n < f.min) return { error: 'tooLow', value: n };
  if (n > f.max) return { error: 'tooHigh', value: n };
  return { error: null, value: n };
}
const PLAN_ID = /^[A-Za-z0-9_-]{1,64}$/;
function parseField(raw, f) {
  if (f.type === 'money') return parseMoney(raw, f);
  if (f.type === 'age' || f.type === 'count') return parseWhole(raw, f);
  if (f.type === 'id') return blank(raw) ? { error: null, value: null } : PLAN_ID.test(String(raw).trim()) ? { error: null, value: String(raw).trim() } : { error: 'notAnOption', value: null };
  if (blank(raw) && f.required && f.default == null) return { error: 'required', value: null };
  const v = blank(raw) ? f.default : String(raw);
  return f.options.includes(v) ? { error: null, value: v } : { error: 'notAnOption', value: null };
}
const applies = (f, values) => !f.when || Object.entries(f.when).every(([k, v]) => values[k] === v);

/** The who-pays cards of a budget's lines and one-offs, with what was typed laid over them. */
function readCards(budget, typed) {
  const out = {};
  for (const kind of ['lines', 'oneOffs']) {
    const items = Array.isArray(budget[kind]) ? budget[kind] : [];
    out[kind] = items.filter((it) => isObj(it) && it.id != null).map((it) => {
      const id = String(it.id);
      const pb = typed['budget.' + kind + '.' + id + '.paidBy'];
      const ps = typed['budget.' + kind + '.' + id + '.mySharePct'];
      const paidBy = blank(pb) ? (PAID_BYS.includes(it.paidBy) ? it.paidBy : (budget.sharedWithPartner ? 'shared' : 'me')) : String(pb);
      const share = blank(ps) ? (it.mySharePct == null || it.mySharePct === '' ? null : num(it.mySharePct)) : parseWhole(ps, { min: 0, max: 100, required: false }).value;
      const shareError = blank(ps) ? null : parseWhole(ps, { min: 0, max: 100, required: false }).error;
      return { id, kind, label: typeof it.label === 'string' ? it.label : '', saved: { paidBy: it.paidBy || null, mySharePct: it.mySharePct == null ? null : it.mySharePct }, touched: !blank(pb) || !blank(ps),
        paidBy, paidByError: PAID_BYS.includes(paidBy) ? null : 'notAnOption', mySharePct: share, shareError,
        shown: { paidBy, mySharePct: blank(ps) ? (it.mySharePct == null || it.mySharePct === '' ? '' : String(it.mySharePct)) : String(ps) } };
    });
  }
  return out;
}

// ---- "After you both" (7.21.0) ------------------------------------------------------------------------------------------
/** The boxes of "After you both", in the plan draft. */
export const ESTATE_PATHS = Object.freeze(['estate.married', 'estate.home', 'estate.homeToChildren', 'estate.other', 'estate.sumToLeave', 'estate.atAge']);
const now0 = (today) => dateOf(today);
const wholeOrNull = (v, lo = 1, hi = 50000000) => { const x = Math.round(+v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
/** The figures as the boxes give them (checkHousehold's values), the shape kept: yes/no, whole pounds or null, an age or null. */
export function estateValuesOf(values) {
  const v = values || {};
  return { married: v['estate.married'] === 'yes' ? 'yes' : 'no', home: wholeOrNull(v['estate.home']), homeToChildren: v['estate.homeToChildren'] === 'yes' ? 'yes' : 'no',
    other: wholeOrNull(v['estate.other']), sumToLeave: wholeOrNull(v['estate.sumToLeave']), atAge: wholeOrNull(v['estate.atAge'], 18, 120) };
}
/** The figures kept for this pair (household.estate on either plan, naming the other): { estate, on: 'mine' | 'theirs' } or null. */
export function storedEstateOf(plan, partner) {
  if (!plan || !partner) return null;
  const of = (p, other) => { const e = p && p.household && isObj(p.household.estate) ? p.household.estate : null; return e && String(e.partnerScenarioId) === String(other.id) ? e : null; };
  const clean = (e) => ({ married: e.married === 'yes' ? 'yes' : 'no', home: wholeOrNull(e.home), homeToChildren: e.homeToChildren === 'yes' ? 'yes' : 'no', other: wholeOrNull(e.other), sumToLeave: wholeOrNull(e.sumToLeave), atAge: wholeOrNull(e.atAge, 18, 120) });
  const mine = of(plan, partner);
  if (mine) return { estate: clean(mine), on: 'mine' };
  const theirs = of(partner, plan);
  return theirs ? { estate: clean(theirs), on: 'theirs' } : null;
}
/** The age "After you both" looks at besides the two last ages: ten years before this plan's person's last age, after today. */
function estateAgeOf(s, now) {
  const last = s && s.ssA ? planEndAgeOf(s.ssA, now) : null;
  const age = s ? s.ageA : null;
  if (!(last > 0)) return null;
  return Math.max(age != null ? age + 1 : 0, last - 10);
}
function estateBoxesOf(plan, partner, s, now) {
  const k = storedEstateOf(plan, partner);
  const e = k ? k.estate : null;
  const str = (v) => (v == null ? '' : String(v));
  const age = e && e.atAge != null ? e.atAge : estateAgeOf(s, now);
  return { 'estate.married': e ? e.married : 'no', 'estate.home': str(e && e.home), 'estate.homeToChildren': e ? e.homeToChildren : 'no', 'estate.other': str(e && e.other), 'estate.sumToLeave': str(e && e.sumToLeave), 'estate.atAge': str(age) };
}
/**
 * "Keep these figures" / "Clear the figures kept" (7.21.0): the figures (estateValuesOf) kept on this plan for this partner, the
 * partner's copy for the pair cleared — `household.estate` only, as household.need is kept (needPatches). `values` null clears.
 */
export function estatePatches(plan, partner, values) {
  if (!plan || !partner) return { ok: false, errors: { plan: 'noPartner' }, writes: [] };
  const was = (p) => (p.household && 'estate' in p.household ? copy(p.household.estate) : undefined);
  const names = (p, other) => !!(p.household && isObj(p.household.estate) && String(p.household.estate.partnerScenarioId) === String(other.id));
  const next = values == null ? null : { ...estateValuesOf(Object.fromEntries(Object.entries(values).map(([k, v]) => ['estate.' + k, v]))), partnerScenarioId: String(partner.id) };
  const writes = [];
  if (next != null || names(plan, partner)) writes.push({ planId: String(plan.id), patch: declared({ 'household.estate': next }), previous: { 'household.estate': was(plan) } });
  if (names(partner, plan)) writes.push({ planId: String(partner.id), patch: declared({ 'household.estate': null }), previous: { 'household.estate': was(partner) } });
  return { ok: true, errors: {}, writes, line: { id: next == null ? 'estateCleared' : 'estateKept', slots: {} } };
}

/** Text as typed → the values the runs and the writes take, with every problem by path. */
export function checkHousehold(plan, partner, typed, { today }) {
  const boxes = boxesOf(plan, partner, { today });
  const shown = { ...boxes, ...(typed || {}) };
  const values = {}, errors = {}, app = {};
  for (const f of HOUSEHOLD_FIELDS) {
    const on = applies(f, shown);
    app[f.path] = on;
    if (!on) continue;
    const p = parseField(shown[f.path], f);
    if (p.error) errors[f.path] = p.error; else values[f.path] = p.value;
  }
  const read = readBudget(plan, partner ? [{ plan: partner }] : []);
  const cards = readCards(read.budget, typed || {});
  for (const kind of ['lines', 'oneOffs']) for (const c of cards[kind]) {
    if (c.paidByError) errors['budget.' + kind + '.' + c.id + '.paidBy'] = c.paidByError;
    if (c.shareError) errors['budget.' + kind + '.' + c.id + '.mySharePct'] = c.shareError;
  }
  const ok = Object.keys(errors).length === 0;
  const s = savedHousehold(plan, partner, { today });
  // the runs' inputs, in the planner's units: a limit on the smaller pot (household-draw-split.md 9.2: 'none' is the default limit,
  // which householdDrawSplit takes as null; 'fast' is no limit, { kind: 'none' }), what the couple needs after tax a year (9.3,
  // null for the two plans' own); the survivor's and the care's who and ages
  const kind = values['limit.kind'];
  const limit = kind === 'fast' ? { kind: 'none' }
    : kind === 'untilAge' && values['limit.age'] != null ? { kind: 'untilAge', who: s.smaller, age: values['limit.age'] }
      : kind === 'keepAtLeast' && values['limit.amount'] != null ? { kind: 'keepAtLeast', who: s.smaller, amount: values['limit.amount'] } : null;
  // (7.20.0) the need typed (a draft until it is kept), else the one kept for the pair, else the shared budget's, else none
  // the box starts from the one kept (boxesOf), so a blank box is the shared budget's figure or the plans as written
  const kept = storedNeedOf(plan, partner);
  const fromBudget = budgetNeedOf(plan, partner);
  const typedNeed = values['need.amount'] != null ? values['need.amount'] : null;
  const need = typedNeed != null ? typedNeed : fromBudget;
  const hn = { kept: kept ? kept.amount : null, budget: fromBudget, typed: typedNeed, from: typedNeed != null ? (kept && kept.amount === typedNeed ? 'kept' : 'typed') : fromBudget != null ? 'budget' : 'written',
    dirty: (typedNeed == null ? null : typedNeed) !== (kept ? kept.amount : null) };
  // (7.21.0) with a State Pension passed on (blank: none) and the household's need the check runs at (typed, kept, the budget's, or none)
  const survivor = ['survivor.who', 'survivor.atAge', 'survivor.spendPct', 'survivor.dbPct'].every((k) => values[k] != null) && !errors['survivor.spPassed']
    ? { who: values['survivor.who'], atAge: values['survivor.atAge'], spendPct: values['survivor.spendPct'], dbPct: values['survivor.dbPct'], spPassed: values['survivor.spPassed'] != null ? values['survivor.spPassed'] : null, need: errors['need.amount'] ? null : need } : null;
  const care = ['care.who', 'care.fromAge', 'care.years', 'care.cost'].every((k) => values[k] != null)
    ? { who: values['care.who'], fromAge: values['care.fromAge'], years: values['care.years'], cost: values['care.cost'] } : null;
  const estate = ESTATE_PATHS.some((k) => errors[k]) ? null : estateValuesOf(values);
  return { ok, values, errors, applies: app, cards, read, run: { limit, need, survivor, care, estate }, boxes, shown, need: hn };
}

// ---- the writes -------------------------------------------------------------------------------------------------------------

const declared = (patch) => { for (const k of Object.keys(patch)) if (!HOUSEHOLD_WRITES.includes(k)) throw new Error('household: "' + k + '" is not a declared field path'); return patch; };

/** The partner link, as the planner writes it (ScenarioRepository.setHouseholdPartnerId: on this plan only; null unlinks). */
export function linkPatch(plan, partnerId) {
  const next = partnerId ? String(partnerId) : null;
  if (!plan || plan.id == null) return { ok: false, errors: { plan: 'missing' }, patch: {}, previous: {} };
  if (next && String(next) === String(plan.id)) return { ok: false, errors: { plan: 'self' }, patch: {}, previous: {} };
  const was = partnerIdOf(plan);
  if (was === next) return { ok: true, errors: {}, patch: {}, previous: {}, line: null };
  const previous = { 'household.partnerScenarioId': plan.household && 'partnerScenarioId' in plan.household ? copy(plan.household.partnerScenarioId) : undefined };
  return { ok: true, errors: {}, patch: declared({ 'household.partnerScenarioId': next }), previous, line: { id: next ? 'linked' : 'unlinked', slots: {} } };
}

/**
 * (7.20.0) What the two of you need, after tax, a year, in today's money: one figure for the pair, kept once. It is kept on the
 * plan it was typed on as { amount, partnerScenarioId } and read either way (this plan's for this partner, else the partner's
 * naming this plan), so both views and both plans' pages read the same figure. `storedNeedOf` → { amount, on: 'mine'|'theirs' }
 * or null.
 */
export function storedNeedOf(plan, partner) {
  if (!plan || !partner) return null;
  const of = (p, other) => {
    const n = p && p.household && isObj(p.household.need) ? p.household.need : null;
    const amount = n ? Math.round(+n.amount) : NaN;
    return n && String(n.partnerScenarioId) === String(other.id) && amount >= 1 && amount <= 50000000 ? amount : null;
  };
  const mine = of(plan, partner);
  if (mine != null) return { amount: mine, on: 'mine' };
  const theirs = of(partner, plan);
  return theirs != null ? { amount: theirs, on: 'theirs' } : null;
}

/**
 * (7.20.0) Where the household's need starts from, when none is kept: the shared budget (the household's total after tax a year,
 * BudgetModel.summariseBudget), when the two plans share one; else null — the two plans as written pay what they pay.
 */
export function budgetNeedOf(plan, partner, entries = null) {
  if (!plan || !partner) return null;
  const shared = budgetSharedFromOf(plan) === String(partner.id) || budgetSharedFromOf(partner) === String(plan.id);
  if (!shared) return null;
  const holder = budgetSharedFromOf(plan) === String(partner.id) ? partner : plan;
  const b = holder.budgetTool && isObj(holder.budgetTool.settings) ? holder.budgetTool.settings : null;
  if (!b) return null;
  let total = null;
  try { total = summariseBudget(b).householdComfortableAnnual; } catch (e) { total = null; }
  void entries;
  return Number.isFinite(+total) && +total >= 1 ? Math.round(+total) : null;
}

/** The household's need: what is kept, else the shared budget's, else null (the plans as written), with where it came from. */
export function householdNeedOf(plan, partner) {
  const kept = storedNeedOf(plan, partner);
  if (kept) return { amount: kept.amount, from: 'kept', on: kept.on };
  const b = budgetNeedOf(plan, partner);
  return b != null ? { amount: b, from: 'budget', on: null } : { amount: null, from: 'written', on: null };
}

/**
 * (7.20.0) "Keep this as what you need" (amount) or "Go back to …" (null): the figure kept on this plan for this partner, the
 * partner's copy for this pair cleared so the pair keeps one. Writes `household.need` and nothing else; never a plan's income.
 */
export function needPatches(plan, partner, amount) {
  if (!plan || !partner) return { ok: false, errors: { plan: 'noPartner' }, writes: [] };
  const n = amount == null ? null : Math.round(+amount);
  if (n != null && !(n >= 1 && n <= 50000000)) return { ok: false, errors: { 'need.amount': 'tooLow' }, writes: [] };
  const was = (p) => (p.household && 'need' in p.household ? copy(p.household.need) : undefined);
  const names = (p, other) => !!(p.household && isObj(p.household.need) && String(p.household.need.partnerScenarioId) === String(other.id));
  const writes = [];
  const mineNext = n == null ? null : { amount: n, partnerScenarioId: String(partner.id) };
  if (n != null || names(plan, partner)) writes.push({ planId: String(plan.id), patch: declared({ 'household.need': mineNext }), previous: { 'household.need': was(plan) } });
  if (names(partner, plan)) writes.push({ planId: String(partner.id), patch: declared({ 'household.need': null }), previous: { 'household.need': was(partner) } });
  return { ok: true, errors: {}, writes, line: { id: n == null ? 'needCleared' : 'needKept', slots: { need: n == null ? '' : pounds(n) } } };
}

/** "Keep things as they are" (HouseholdSplitApply.dismissalFor) on this plan, or "Show it again" (null), as the planner writes it. */
export function dismissPatch(plan, partnerId, fingerprint, { at }, dismiss = true) {
  const value = dismiss ? { partnerScenarioId: String(partnerId), fingerprint: String(fingerprint), at } : null;
  const previous = { 'household.splitDismissed': plan.household && 'splitDismissed' in plan.household ? copy(plan.household.splitDismissed) : undefined };
  return { ok: true, errors: {}, patch: declared({ 'household.splitDismissed': value }), previous, line: { id: dismiss ? 'kept' : 'shownAgain', slots: {} } };
}

/** The five keys the split's income shape changes on a plan's Stress settings (settingsWithSchedule), as a patch and its reverse. */
function shapePatch(plan, settings) {
  const stored = (plan.stressTool && isObj(plan.stressTool.settings)) ? plan.stressTool.settings : {};
  const patch = {}, previous = {};
  for (const k of SPLIT_KEYS) {
    if (text(stored[k]) === text(settings[k])) continue;
    patch['stressTool.settings.' + k] = copy(settings[k]);
    previous['stressTool.settings.' + k] = copy(stored[k]);
  }
  return { patch: declared(patch), previous };
}

/**
 * A split write on a draft read from an earlier start than it saved (7.4.0, moveStart.js laterDraftPatch): the split's
 * schedule is worked out from that reading (safeSettings is the effective settings), so its year 0 and every key the
 * reading moved are written with it, as every other save of the draft's settings writes them (planWrite withLaterDraft) —
 * a schedule counted from the earlier year, stored against the later one, would be read moved a second time. The split's
 * own five keys are the split's: where it leaves one as stored, the reading's value for it is not written either. Their
 * previous values go with the split's, so Undo puts the plan back byte for byte. Every other plan: the split's write alone.
 */
function withDraftReading(plan, sp, now) {
  const ld = laterDraftPatch(plan, { now });
  if (!Object.keys(ld.patch).length) return sp;
  const patch = { ...ld.patch }, previous = { ...ld.previous };
  for (const k of SPLIT_KEYS) { delete patch['stressTool.settings.' + k]; delete previous['stressTool.settings.' + k]; }
  for (const k of Object.keys(patch)) if (!LATER_DRAFT_WRITES.includes(k)) throw new Error('household: "' + k + '" is not a declared field path');
  return { patch: { ...patch, ...sp.patch }, previous: { ...previous, ...sp.previous } };
}

/**
 * "Use this split" (HouseholdSplitApply.applySplit): on two unlocked plans, each plan's Stress settings with the split's
 * income shape (the five keys settingsWithSchedule sets, one write per plan); when either is locked, a copy of each with
 * those settings, named "{name} — drawing together" unless named, linked to each other (the planner's rule: a locked plan
 * is never changed). The split's settings are rebuilt here from its schedules on each plan's effective settings — the
 * same function the run used, so they are the run's.
 */
export function splitPatches(plan, partner, split, { today, copyNames = null } = {}) {
  const now = dateOf(today);
  if (!split || !split.applies || !split.schedules || !split.steps) return { ok: false, errors: { split: 'none' }, mode: null };
  const sA = safeSettings(plan, now), sB = safeSettings(partner, now);
  const settings = { a: settingsWithSchedule(sA, split.schedules.together.a, split.steps.a), b: settingsWithSchedule(sB, split.schedules.together.b, split.steps.b) };
  const names = split.names || { a: nameOf(plan, today) || 'You', b: nameOf(partner, today) || 'Partner' };
  const { mode } = splitWriteMode(plan, partner, names);
  const changes = ['a', 'b'].map((k) => {
    const p = k === 'a' ? plan : partner;
    const before = safeSettings(p, now);
    const same = (split.schedules.own[k] || []).every((v, y) => Math.abs(v - (split.schedules.together[k][y] || 0)) < 1);
    return { name: names[k], from: shapeWords(before), to: shapeWords(settings[k]), changed: !same };
  });
  if (mode === 'write') {
    const a = withDraftReading(plan, shapePatch(plan, settings.a), now), b = withDraftReading(partner, shapePatch(partner, settings.b), now);
    return { ok: true, errors: {}, mode, changes, writes: [{ planId: String(plan.id), ...a }, { planId: String(partner.id), ...b }], line: { id: 'split', slots: { a: names.a, b: names.b } } };
  }
  const cn = splitCopyNames({ names }, copyNames);
  return { ok: true, errors: {}, mode, changes, copies: [{ source: plan, name: cn.a, settings: settings.a }, { source: partner, name: cn.b, settings: settings.b }], line: { id: 'copies', slots: { a: cn.a, b: cn.b } } };
}

/** "Share this plan's budget" / "Keep a separate budget" (ScenarioRepository.shareBudgetWith, stopSharingBudget): the write on the partner's plan. */
export function shareBudgetPatches(plan, partner, share, { source = null } = {}) {
  if (!plan || !partner) return { ok: false, errors: { plan: 'missing' }, writes: [] };
  const data = share ? shareBudgetWrite(plan, partner) : stopSharingWrite(partner, source);
  const previous = { 'budgetTool.sharedFrom': partner.budgetTool && 'sharedFrom' in partner.budgetTool ? copy(partner.budgetTool.sharedFrom) : undefined, 'budgetTool.settings': partner.budgetTool ? copy(partner.budgetTool.settings) : undefined };
  return { ok: true, errors: {}, writes: [{ planId: String(partner.id), patch: declared(data), previous }], line: { id: share ? 'shared' : 'separate', slots: { b: nameOf(partner) || 'Partner' } } };
}

/**
 * The budget's who-pays (BudgetRepository.saveBudget through ScenarioRepository.saveActiveBudget): the sharing flag and the
 * budget-wide share on this plan; each line's and one-off's who-pays on the plan that holds the lines (this one, or the
 * household's when the budget is shared), with the totals recomputed as the planner recomputes them (`derived`).
 */
export function whoPaysPatches(plan, entries, typed, { today }) {
  const partner = partnerOf(entries, plan);
  const c = checkHousehold(plan, partner ? partner.plan : null, typed, { today });
  if (!c.ok) return { ok: false, errors: c.errors, writes: [] };
  const read = readBudget(plan, entries.map((e) => ({ plan: e.plan })));
  const holder = read.holder;
  const holderBudget = (holder.budgetTool && isObj(holder.budgetTool.settings)) ? holder.budgetTool.settings : {};
  const ownBudget = (plan.budgetTool && isObj(plan.budgetTool.settings)) ? plan.budgetTool.settings : {};
  const shared = c.values['budget.shared'] === 'yes';
  const share = shared ? c.values['budget.mySharePct'] : undefined;
  const nextItems = (kind) => (Array.isArray(holderBudget[kind]) ? holderBudget[kind] : []).map((it) => {
    const card = c.cards[kind].find((x) => isObj(it) && String(it.id) === x.id);
    if (!card || !card.touched) return it;   // a line nobody touched is written as stored (the planner writes who pays only when the select is changed)
    const out = { ...it, paidBy: card.paidBy };
    if (card.mySharePct == null) delete out.mySharePct; else out.mySharePct = card.mySharePct;
    return out;
  });
  const writes = [];
  const add = (p, patch, previous) => { if (Object.keys(patch).length) writes.push({ planId: String(p.id), patch: declared(patch), previous }); };
  const put = (patch, previous, budget, k, v) => { if (text(budget[k]) !== text(v)) { patch['budgetTool.settings.' + k] = copy(v); previous['budgetTool.settings.' + k] = copy(budget[k]); } };
  if (read.shared) {
    // the lines live on the household's plan; this plan keeps its own side of who pays (ScenarioRepository.saveActiveBudget)
    const hp = {}, hv = {};
    const nextHolder = { ...holderBudget, lines: nextItems('lines'), oneOffs: nextItems('oneOffs') };
    put(hp, hv, holderBudget, 'lines', nextHolder.lines);
    put(hp, hv, holderBudget, 'oneOffs', nextHolder.oneOffs);
    if (Object.keys(hp).length) put(hp, hv, holderBudget, 'derived', summariseBudget(nextHolder));
    add(holder, hp, hv);
    const op = {}, ov = {};
    const mine = ownSideOf({ ...ownBudget, sharedWithPartner: true, ...(share === undefined ? {} : { mySharePct: share }) });
    for (const k of ['sharedWithPartner', 'mySharePct']) if (k in mine) put(op, ov, ownBudget, k, mine[k]);
    add(plan, op, ov);
  } else {
    const p = {}, v = {};
    const next = { ...ownBudget, sharedWithPartner: shared, ...(share === undefined ? {} : { mySharePct: share }), lines: nextItems('lines'), oneOffs: nextItems('oneOffs') };
    put(p, v, ownBudget, 'sharedWithPartner', shared);
    if (share !== undefined) put(p, v, ownBudget, 'mySharePct', share);
    put(p, v, ownBudget, 'lines', next.lines);
    put(p, v, ownBudget, 'oneOffs', next.oneOffs);
    if (Object.keys(p).length) put(p, v, ownBudget, 'derived', summariseBudget(next));
    add(plan, p, v);
  }
  return { ok: true, errors: {}, writes, line: { id: 'whoPays', slots: { shared: shared ? 'yes' : 'no', share: share === undefined ? '' : String(share) } } };
}

// ---- the words of the runs ------------------------------------------------------------------------------------------------

/** The verdict word for a share: on course, close (from 70%), or not. */
const headOf = (share) => (isOnCourse(share) ? 'yes' : share >= BORDERLINE_SHARE ? 'close' : 'no');
const r5 = (fan) => (Array.isArray(fan) ? fan.filter((f, i) => i % 5 === 0) : []);

/** The age a plan is tested until: its start age and its length, from its effective settings; null when not given. */
/** The age a plan is tested until: the one end age (PlanTiming.planEndAgeOf), or null. */
const endAgeOf = (ss, now) => (ss ? planEndAgeOf(ss, now) : null);

/**
 * The year rows of "Where the money comes from" (HouseholdService.householdIncomeTimeline), as both views show them (step F6):
 * calendar years, the money in pounds, and `shown` on the rows drawn — the first, every fifth, and each row where what the
 * table says changes (who is working, whose plan has ended, the State Pensions, the other income). One rule for both views.
 */
export function householdYearsOf(timeline, thisYear) {
  const rows = Array.isArray(timeline) ? timeline : [];
  const said = (r) => [!!r.workingA, !!r.workingB, !!r.endedA, !!r.endedB, !!r.beforeA, !!r.beforeB, pounds((+r.spA || 0) + (+r.spB || 0)), pounds((+r.db || 0) + (+r.other || 0))].join('|');
  return rows.map((r, i) => ({
    // (7.20.0) the tax year, with each person's age in it as their own plan's page has it
    year: r.taxYear != null ? taxYearLabel(r.taxYear) : String(r.calendarYear != null ? r.calendarYear : thisYear + r.year), taxYear: r.taxYear != null ? r.taxYear : null,
    ages: r.ageA != null && r.ageB != null ? r.ageA + ' / ' + r.ageB : '', shown: i % 5 === 0 || (i > 0 && said(r) !== said(rows[i - 1])),
    beforeStatePension: !!r.beforeStatePension, workingA: !!r.workingA, workingB: !!r.workingB, endedA: !!r.endedA, endedB: !!r.endedB, beforeA: !!r.beforeA, beforeB: !!r.beforeB,
    // (7.21.0) a person's part year: the months their own plan's pages count it for, said beside their figure
    monthsA: r.monthsA > 0 && r.monthsA < 12 ? String(r.monthsA) : null, monthsB: r.monthsB > 0 && r.monthsB < 12 ? String(r.monthsB) : null,
    needA: pounds(r.needA), needB: pounds(r.needB), sp: pounds((+r.spA || 0) + (+r.spB || 0)), other: pounds((+r.db || 0) + (+r.other || 0)), draw: pounds(r.drawNeed)
  }));
}

/** "What you would have left, combined": every fifth year of the pooled fan, in pounds (both views; step F6). */
export function householdLeftOf(potFan, thisYear, taxYear0 = null) {
  return r5(potFan).map((f) => ({ year: taxYear0 != null && Number.isFinite(+taxYear0) ? taxYearLabel(+taxYear0 + f.year) : String(thisYear + f.year), p10: pounds(f.p10), p50: pounds(f.p50), p90: pounds(f.p90) }));
}

export { householdMarksOf, HOUSEHOLD_SLOT_MARKS, householdSlotMarks, householdRowFact } from '../../reading/sentenceMarks.js';


/**
 * The pooled verdict and each plan alone, in words with slots (householdView.verdictSectionHtml says the same). Until when each
 * plan is tested (7.12.0); when one plan fell short and the other paid, said per side in that plan's owner's ages.
 * Both views read it (step F6): the full view hands the pooled run as `{ combined }`.
 */
export function householdVerdictOf(res, names, offsets, ends, need = null) { return verdictView(res, names, offsets, ends, need); }
/**
 * The household's own figure (the lead's ruling 9): the two kept plans' reading (householdRun.js householdLastsOf, carried on
 * runHousehold's result as `lasts`) — the weighted chance when the plans are weighed, else the share that lasted. Null when
 * it could not run (a way of drawing other than Pots & Valves): the pooled run's figure stands then.
 */
export function householdShareOf(lasts) {
  if (!lasts || lasts.reason || !(+lasts.n > 0)) return null;
  if (Number.isFinite(lasts.weighted)) return lasts.weighted;
  return Number.isFinite(+lasts.lasted) ? +lasts.lasted / +lasts.n : null;
}
/**
 * (ruling Z5c) A plan's name read as a person's: a given name ("Sam", "Mary Ann"), else null — a plan named any other way
 * ("Stop at 60 · £1,800 a month", "Pat retired") is never said as a person; its sentences say "you" and "your partner".
 */
const NOT_PEOPLE = new Set(['you', 'partner', 'this plan', 'my plan', 'plan', 'your plan', 'example']);
export function personNameOf(name) {
  const t = typeof name === 'string' ? name.trim() : '';
  if (!t || t.length > 30 || NOT_PEOPLE.has(t.toLowerCase())) return null;
  return /^[A-Z][a-z’'-]+(?: [A-Z][a-z’'-]+)?$/.test(t) ? t : null;
}
function verdictView(res, names, offsets, ends, need = null) {
  const c = res && res.combined;
  if (!c) return null;
  // (ruling Z5c) the sentences about a person say the person's name when both plans are named as people, else you / your partner
  const people = !!(personNameOf(names.a) && personNameOf(names.b));
  const own = householdShareOf(res.lasts);
  const share = own != null ? own : c.pooled ? c.pooled.success : c.jointSuccess;
  const covered = c.pooled ? ['a', 'b'].map((k) => {
    const x = c.pooled[k === 'a' ? 'shortA' : 'shortB'];
    if (!x || !(x.n > 0) || x.median == null) return null;
    const earliest = x.earliest != null && x.earliest !== x.median ? String(x.earliest) : null;
    const key = (people ? 'covered' : k === 'a' ? 'coveredYou' : 'coveredPartner') + (earliest ? 'Earliest' : '');
    return { side: k, key, n: String(x.n), of: Number(c.runs).toLocaleString('en-GB'), short: names[k], payer: names[k === 'a' ? 'b' : 'a'], from: String(x.median), earliest };
  }).filter(Boolean) : [];
  const tested = ends && ends.a != null && ends.b != null
    ? (ends.a === ends.b ? { key: 'tested', same: true, age: String(ends.a) } : { key: people ? 'testedTwo' : 'testedTwoYou', same: false, a: names.a, b: names.b, ageA: String(ends.a), ageB: String(ends.b) })
    : null;
  return {
    head: headOf(share), share, pct: pct(share), words: inTen(share), pooled: !!c.pooled, covered, tested,
    counts: own != null ? 'weighted' : 'pooled', need: need != null ? pounds(need) : null,
    rows: [
      { id: 'household', words: inTen(share), pct: pct(share) },
      // (7.20.0) a plan alone is the count its own page gives ("{pct}% of 1,000 futures … to {age}"), said with the age it is
      // counted to; at a need set it is that plan drawing for itself at the need, said beside it
      { id: 'a', name: names.a, words: inTen(c.successA), pct: pct(c.successA), to: ends && ends.a != null ? String(ends.a) : null },
      { id: 'b', name: names.b, words: inTen(c.successB), pct: pct(c.successB), to: ends && ends.b != null ? String(ends.b) : null },
      { id: 'both', words: inTen(c.jointSuccess), pct: pct(c.jointSuccess) }
    ],
    // a plan that begins later (a positive offset); a started plan's negative offset is not a later start (6.50.0)
    runs: String(c.runs), shifted: !!(offsets && (offsets.a > 0 || offsets.b > 0)),
    weak: isOnCourse(share) ? null : { name: c.successA <= c.successB ? names.a : names.b, pct: pct(Math.min(c.successA, c.successB)) }
  };
}

/**
 * The split's headline and table (HouseholdDraw.headlineWords, householdView.splitSectionHtml) in V7's words: exact pounds, never
 * "about". With the words of household-draw-split.md 9.1: the baseline (the couple's take-home a year, both ways, or the need typed
 * and what the plans as written pay), what the smaller pension's figure is made of (when something moved to it: its own draw
 * and the extra, and what the larger pension pays less), and — under the default limit — the fast split's line from the count
 * alone: beside the comparison when it saves at least a pound a year more, and in place of one (the paced count moved nothing,
 * or too little to show) when it would earn the comparison itself; with what it does by the State Pension age, which is where
 * the years after the pension is empty are paid for.
 */
export function splitView(split, fig, names, saved, mode) {
  if (!split) return null;
  const small = split.smaller, big = split.larger;
  const fastMore = split.fast && split.limitDefaulted ? split.fast.saving.year - split.saving.year : 0;
  const fastUntil = split.fast ? Math.round(split.fast.saving.until - split.saving.until) : 0;
  const fastShown = fastMore >= 1 && (split.applies || split.fast.saving.year > SPLIT_HEADLINE_MIN);
  const ages = (fig && fig.ages) || [67, 75, 90];
  const cell = (v) => (v == null ? '—' : pounds(v));
  const way = (w) => (w ? { a: w.potA.map(cell).join(' / '), b: w.potB.map(cell).join(' / '), lasts: w.lasts ? w.lasts.household.words : '…', left: w.left90 ? pounds(w.left90.p50) + ' / ' + pounds(w.left90.p10) : '…' } : null);
  // (7.20.0) the tax years the rows count from: every year said as a tax year
  const ty0 = Number.isFinite(+split.thisTaxYear) ? +split.thisTaxYear : null;
  const tyOf = (c) => (ty0 == null ? String(c) : taxYearLabel(ty0 + c));
  const years = Array.isArray(split.years) ? split.years : [];
  // every tax figure of the year table in whole pounds first, so that what the page says adds up as a reader adds it: a row's
  // household tax is its two people's, its saving the difference, and every total (the headline's too) the sum of its column
  const R = (v) => Math.round(+v || 0);
  const taxOf = (w) => R(w.taxA) + R(w.taxB);
  const savingOf = (r) => taxOf(r.own) - taxOf(r.together);
  const saves = years.filter((r) => savingOf(r) !== 0);
  const total = years.reduce((t, r) => t + savingOf(r), 0);
  const firstRow = years.find((r) => savingOf(r) > 0) || null;   // the first year that saves
  // a saving with its sign: a year (or the years) when drawing together comes to more tax shows a minus, never a saving
  const signed = (n) => (n < 0 ? '−' : '') + pounds(n);
  const headKey = !saves.length ? null : total < 0 ? (firstRow ? 'headlineCost' : 'headlineCostNone') : (saves[0].year === saves[saves.length - 1].year ? 'headlineOne' : 'headline');
  const firstYear = firstRow ? firstRow.year : split.tax && split.tax.firstYear ? split.tax.firstYear.year : null;
  const w = split.why;
  const unusedList = w ? [w.allowance >= 1 ? 'allowance' : null, w.band >= 1 ? 'band' : null].filter(Boolean) : [];
  const typed = split.need != null;
  const pair = (o, t) => ({ own: pounds(o), together: pounds(t), same: Math.abs(o - t) < 0.5 });
  const sum = (sel) => years.reduce((t, r) => t + (+sel(r) || 0), 0);
  return {
    applies: !!split.applies, unchanged: !!split.unchanged, dismissed: saved.dismissed,
    // "nothing to move", said once in both views (HouseholdDraw.noSplitWords, 7.12.0)
    noneWords: (() => { const n = noSplitWords(split); return { id: n.id, slots: { ...n.slots, small: names[small] } }; })(), fingerprint: split.fingerprint, mode, lockedNames: saved.lockedNames,
    smallerName: names[small], biggerName: names[big], untilAge: String(split.untilAge),
    noBridge: split.untilC === 0,   // the smaller's State Pension already in payment when the count begins: no "by the time … is 68"
    limitKind: split.limit && split.limit.kind ? split.limit.kind : 'none', limitDefaulted: !!split.limitDefaulted, need: typed ? pounds(split.need) : null, typed,
    // the baseline (9.1; 7.20.0): what the two plans as written pay in the first year both draw, whatever is typed
    baseline: split.baseline ? { net: pounds(split.baseline.net), written: pounds(split.baseline.written), year: tyOf(split.baseline.year), typed: split.baseline.typed != null } : null,
    madeOf: split.madeOf && split.madeOf.moved > 0.5
      ? { pays: pounds(split.madeOf.pays), own: pounds(split.madeOf.own), moved: pounds(split.madeOf.moved), none: split.madeOf.own < 0.5, stops: split.madeOf.stops > 0.5 ? pounds(split.madeOf.stops) : null }
      : null,
    fast: fastShown ? { more: pounds(fastMore), until: { kind: fastUntil > 0 ? 'more' : fastUntil < 0 ? 'less' : 'same', amount: pounds(Math.abs(fastUntil)) }, goneAt: split.fast.goneAt != null ? String(split.fast.goneAt) : null } : null,
    saving: { year: pounds(split.saving.year), until: pounds(split.saving.until), whole: pounds(split.saving.whole) },
    // (7.20.0) the headline: the sum of the year table's last column, over the years it saves
    // `key`: the sentence — saves over the years, in one year, or comes to more tax over the years (with the first year that saves, if any)
    headline: headKey ? { key: headKey, total: pounds(total), cost: total < 0, from: tyOf(saves[0].year), to: tyOf(saves[saves.length - 1].year), one: headKey === 'headlineOne',
      first: firstRow ? pounds(savingOf(firstRow)) : '', firstYear: firstRow ? tyOf(firstRow.year) : '' } : null,
    // (7.20.0) why it saves, from the first year that saves: only the clauses with something in them
    why: w ? { year: tyOf(w.year), big: names[big], small: names[small], rate: String(w.bigRate), on: pounds(w.bigOn), plain: !(w.bigRate > 0), unused: unusedList,
      allowance: pounds(w.allowance), band: pounds(w.band), moved: pounds(w.moved), net: pounds(w.net),
      saving: pounds((() => { const r = years.find((x) => x.year === w.year); return r ? savingOf(r) : w.saving; })()) } : null,
    pots: { a: pounds(split.pots.a), b: pounds(split.pots.b) },
    cost: fig && fig.cost && fig.cost.together != null && fig.cost.own != null ? { together: pounds(fig.cost.together), own: pounds(fig.cost.own), isCost: fig.cost.together < fig.cost.own - 0.5 } : null,
    betterOff: fig && fig.betterOff90 != null ? { amount: pounds(Math.abs(fig.betterOff90)), better: fig.betterOff90 >= 0 } : null,
    // the first year that saves and the years of the table: the table's own whole-pound figures, so they agree with it
    tax: { firstYear: firstRow ? { own: pounds(taxOf(firstRow.own)), together: pounds(taxOf(firstRow.together)), year: tyOf(firstRow.year) } : split.tax.firstYear ? { own: pounds(split.tax.firstYear.own), together: pounds(split.tax.firstYear.together), year: tyOf(split.tax.firstYear.year) } : null,
      until: years.length ? { own: pounds(years.reduce((t, r) => t + taxOf(r.own), 0)), together: pounds(years.reduce((t, r) => t + taxOf(r.together), 0)) } : { own: pounds(split.tax.until.own), together: pounds(split.tax.until.together) },
      whole: { own: pounds(split.tax.whole.own), together: pounds(split.tax.whole.together) } },
    // (7.20.0) every year: what each draws before tax and pays in tax, both ways, and the tax saved; the totals are the columns' sums
    // (7.21.0) a run of years with the same figures is one row: its first and last tax year and how many years (foldYears)
    years: foldYears(years.map((r) => ({
      year: tyOf(r.year), ageA: String(r.ageA), ageB: String(r.ageB), activeA: !!r.activeA, activeB: !!r.activeB,
      drawA: pair(R(r.own.drawA + r.own.isaA), R(r.together.drawA + r.together.isaA)), drawB: pair(R(r.own.drawB + r.own.isaB), R(r.together.drawB + r.together.isaB)),
      taxA: pair(R(r.own.taxA), R(r.together.taxA)), taxB: pair(R(r.own.taxB), R(r.together.taxB)),
      taxOwn: pounds(taxOf(r.own)), taxTogether: pounds(taxOf(r.together)), saving: signed(savingOf(r)),
      // (7.21.0) a plan's first year its own page counts for fewer months: the count here takes the whole year, and says so
      part: r.monthsA || r.monthsB ? [['a', r.monthsA], ['b', r.monthsB]].filter(([, m]) => m > 0 && m < 12).map(([k, m]) => ({ name: names[k], months: String(m), s: m === 1 ? '' : 's' })) : null
    }))),
    yearsTotal: years.length ? {
      drawA: pair(sum((r) => R(r.own.drawA + r.own.isaA)), sum((r) => R(r.together.drawA + r.together.isaA))), drawB: pair(sum((r) => R(r.own.drawB + r.own.isaB)), sum((r) => R(r.together.drawB + r.together.isaB))),
      taxA: pair(sum((r) => R(r.own.taxA)), sum((r) => R(r.together.taxA))), taxB: pair(sum((r) => R(r.own.taxB)), sum((r) => R(r.together.taxB))),
      taxOwn: pounds(sum((r) => taxOf(r.own))), taxTogether: pounds(sum((r) => taxOf(r.together))), saving: signed(total)
    } : null,
    ages: ages.join(' / '), own: fig ? way(fig.own) : null, together: fig ? way(fig.together) : null,
    note2028: split.note2028 || '', ladderNote: split.ladderNote || '',
    steps: { a: (split.steps.a || []).map((x) => ({ fromAge: String(x.fromAge), amount: pounds(x.amount) })), b: (split.steps.b || []).map((x) => ({ fromAge: String(x.fromAge), amount: pounds(x.amount) })) }
  };
}

/**
 * (7.21.0) "Who draws what, year by year" folded: a run of two or more years whose figures are all the same (what each draws and
 * pays, both ways, and the saving) is one row saying its first and last tax year (`to`) and how many years it is (`count`),
 * with one year's figures; every other row as it was, `count` 1. The totals are the columns' sums over every year, unfolded.
 */
export function foldYears(rows) {
  const keyOf = (r) => (r.part ? null : JSON.stringify([r.activeA, r.activeB, r.drawA, r.drawB, r.taxA, r.taxB, r.taxOwn, r.taxTogether, r.saving]));
  const out = [];
  for (const r of rows || []) {
    const last = out[out.length - 1];
    const k = keyOf(r);
    if (last && k != null && keyOf(last) === k) { last.count += 1; last.to = r.year; last.toAgeA = r.ageA; last.toAgeB = r.ageB; continue; }
    out.push({ ...r, count: 1, to: null, toAgeA: null, toAgeB: null });
  }
  return out.map((r) => (r.count > 1 ? { ...r, folded: true, ages: r.ageA + '–' + r.toAgeA + ' / ' + r.ageB + '–' + r.toAgeB } : { ...r, folded: false, ages: r.ageA + ' / ' + r.ageB }));
}

/** (7.21.0) The year cell of a row of "Who draws what, year by year" (foldYears), in the words `Y` (copy split.years): both views. */
export function splitYearCell(r, Y) {
  const fill = (t, sl) => String(t).replace(/\{(\w+)\}/g, (m, k) => (sl[k] != null ? String(sl[k]) : m));
  if (r.folded) return fill(Y.folded, { from: r.year, to: r.to, n: r.count });
  if (r.part && r.part.length) return fill(Y.part, { year: r.year }) + r.part.map((x) => fill(Y.partOne, x)).join('');
  return r.year;
}

/**
 * (7.20.0) The household's need, before any check: where it starts from (the shared budget, or what the two plans as written pay
 * in the first year both draw — HouseholdDraw's own count, the same figure the check's "both ways" line says), what is kept, what
 * is typed and not kept, and which of the two buttons apply. Both views draw it.
 */
export function needView(c, saved, names, now, editable) {
  const n = c.need || {};
  let written = null, year = null;
  if (saved.ssA && saved.ssB && !saved.ssA.readFault && !saved.ssB.readFault) {
    try {
      const sp = householdDrawSplit({ settings: saved.ssA, name: names.a }, { settings: saved.ssB, name: names.b }, { now });
      if (sp.baseline && sp.baseline.written > 0.5) { written = pounds(sp.baseline.written); year = taxYearLabel(sp.thisTaxYear + sp.baseline.year); }
    } catch (e) { written = null; }
  }
  const error = c.errors['need.amount'] || null;
  return {
    from: n.from || 'written', kept: n.kept != null ? pounds(n.kept) : null, budget: n.budget != null ? pounds(n.budget) : null,
    typed: n.typed != null ? pounds(n.typed) : null, dirty: !!n.dirty, written, year, error,
    amount: c.run.need != null ? pounds(c.run.need) : null,
    canKeep: !!editable && !error && n.typed != null && !!n.dirty, canClear: !!editable && n.kept != null
  };
}

/**
 * (7.21.0) The survivor's result in words, both views (HouseholdScreen's Question, householdView.survivorResultHtml): from
 * runSurvivor's result (counted future by future), the names and the ways of drawing.
 */
export function survivorResultView(r, names, sids = {}, check = null) {
  const deceased = r.who === 'b' ? names.b : names.a, survivor = r.who === 'b' ? names.a : names.b;
  if (!r.affordable) return { affordable: false, deceased, survivor, reason: r.reason || '' };
  const S = r.survivor;
  const base = { affordable: true, deceased, survivor, atAge: String(r.atAge), years: String(r.deathYear), runs: String(r.basis && r.basis.runs ? r.basis.runs : 3) };
  if (r.before) return { ...base, before: true };
  if (!S) return { ...base, cannot: true, reason: r.reason || '' };
  const alone = S.n ? S.ok / S.n : 0, both = r.both ? r.both.success : 0;
  // with both alive, the household's figure is the one the check's headline gives on the same page, in its words (`check`:
  // that headline's verdict); it counts how long each of you is likely to live where the plans are weighed, and says so
  const bothWords = check && check.words ? check.words : inTen(both);
  const weighted = !!(check && check.counts === 'weighted');
  // the first three years after the death, and the year the pots pay the most (if not among them)
  const yrs = Array.isArray(r.years) ? r.years : [];
  const row = (x, tightest) => ({ year: taxYearLabel(x.taxYear), age: String(x.age), statePension: pounds(x.statePension), finalSalary: pounds(x.finalSalary), other: pounds(x.other), fromPots: pounds(x.fromPots), total: pounds(x.total), tightest: !!tightest });
  const first = yrs.slice(0, 3);
  const top = yrs.reduce((m, x) => (!m || x.fromPots > m.fromPots ? x : m), null);
  // a year is named the one the pots pay most only when it really stands out: at least a tenth more than the pots pay in
  // a typical year after the death (the middle of those years), and more than any of the first years shown
  const typical = yrs.length ? yrs.map((x) => x.fromPots).sort((p, q) => p - q)[Math.floor(yrs.length / 2)] : 0;
  const stands = !!top && top.fromPots > 0 && top.fromPots >= 1.1 * typical
    && first.every((x) => x.y === top.y || Math.round(x.fromPots) < Math.round(top.fromPots));
  const rows = first.map((x) => row(x, stands && x.y === top.y));
  if (stands && !first.some((x) => x.y === top.y)) rows.push(row(top, true));
  const ageNow = r.ages || {};
  const table = (Array.isArray(r.table) ? r.table : []).map((t) => {
    const cell = (w) => {
      const c = t[w] || {}, age = ageNow[w] != null ? String(ageNow[w] + t.years) : '';   // ages as the page's year tables count them (householdRun.pageAgeOf)
      if (c.before) return { kind: 'before', age, name: names[w] };
      if (c.reason || !c.n) return { kind: 'cannot', age };
      return { kind: 'cell', age, ok: Number(c.ok).toLocaleString('en-GB'), n: Number(c.n).toLocaleString('en-GB'), head: headOf(c.ok / c.n) };
    };
    return { years: String(t.years), year: r.taxYear0 != null ? taxYearLabel(r.taxYear0 + t.years) : '', a: cell('a'), b: cell('b') };
  });
  return { ...base,
    head: headOf(alone), share: alone, alone: inTen(alone), both: bothWords, weighted, toAge: S.toAge != null ? String(S.toAge) : '',
    n: Number(S.n).toLocaleString('en-GB'), ok: Number(S.ok).toLocaleString('en-GB'),
    short: S.short && S.short.n > 0 ? { count: String(S.short.n), median: String(S.short.median), earliest: String(S.short.earliest) } : null,
    // a plan without sampled paths (a ladder's run is one future): its one scheduled figure, said once
    inherit: S.inherit && S.inherit.one != null ? { one: true, amount: pounds(S.inherit.one) } : { low: pounds(S.inherit.p10), middle: pounds(S.inherit.p50), high: pounds(S.inherit.p90) },
    stands,
    spending: r.spending ? { net: pounds(r.spending.net), taken: pounds(r.spending.taken), pct: String(r.spendPct), need: r.needKept && r.need != null ? pounds(r.need) : null } : null,
    has: r.has ? {
      pension: r.has.pension ? { pct: String(r.dbPct), amount: pounds(r.has.pension.annual) } : null,
      statePension: r.has.statePension ? { amount: pounds(r.has.statePension.annual), fromAge: r.has.statePension.words || String(r.has.statePension.fromAge), paid: !!r.has.statePension.paid } : null,
      passed: r.spPassed ? pounds(r.spPassed) : null
    } : null,
    years: rows, table, deceasedA: names.a, deceasedB: names.b,
    ways: { deceased: sids[r.who === 'b' ? 'b' : 'a'], survivor: sids[r.who === 'b' ? 'a' : 'b'] }
  };
}

/**
 * (7.21.0) "After you both", both views (HouseholdScreen's Estate, householdView.estateSectionHtml): what is typically left every
 * five years and when both plans end, from the household check's combined money (potFan, its end values: the pensions and
 * ISAs together, today's money); the share of futures leaving at least a sum; a rough inheritance tax figure at the second
 * death at three ages (the earlier age asked, and each plan's last age), in the middle future and a bad one (Estate.ihtAt);
 * what it leaves out; the boxes kept or typed. Couples only: null without a partner.
 */
export function estateView(c, result, saved, names, now, editable) {
  const kept = storedEstateOf(saved.plan, saved.partner);
  const typed = c.run.estate;
  const errs = ESTATE_PATHS.some((k) => c.errors[k]);
  const dirty = !errs && typed && text(typed) !== text(kept ? kept.estate : estateValuesOf(Object.fromEntries(Object.entries(estateBoxesOf(saved.plan, saved.partner, saved, now)).map(([k, v]) => [k, v === '' ? null : v]))));
  const base = { kept: !!kept, dirty: !!dirty, canKeep: !!editable && !!dirty, canClear: !!editable && !!kept, ruleDate: dayWords(IHT_RULES.read), sources: estateSources(), leftOut: LEFT_OUT };
  const C = result && result.ok && result.own && result.own.combined ? result.own.combined : null;
  if (!C || !Array.isArray(C.potFan) || !C.potFan.length || !typed) return { ...base, ran: false };
  const fan = C.potFan, last = fan[fan.length - 1].year;
  const ty0 = taxYearStartOf(now);
  const tl = Array.isArray(result.timeline) ? result.timeline : [];
  const r0 = tl[0] || {};
  const ageAt = (k, cy) => { const r = tl.find((x) => x.year === cy); const a = r ? r[k] : (r0[k] != null ? r0[k] + cy : null); return a == null ? null : a; };
  const yearOf = (k, age) => { const r = tl.find((x) => x[k] === age); return r ? r.year : (r0[k] != null ? age - r0[k] : null); };
  const years = [];
  for (let y = 5; y < last; y += 5) if (y >= fan[0].year) years.push(y);
  years.push(last);
  // each person's age in the year, while their plan runs; past its last age the row says their plan has ended (ageA/ageB null)
  const endA = saved.ssA ? planEndAgeOf(saved.ssA, now) : null, endB = saved.ssB ? planEndAgeOf(saved.ssB, now) : null;
  const shownAge = (k, cy, end) => { const a = ageAt(k, cy); return a == null || (end != null && a > end) ? null : String(a); };
  const left = leftByYear(fan, years).map((x) => ({ year: taxYearLabel(ty0 + x.year), atEnd: x.year === last, ageA: shownAge('ageA', x.year, endA), ageB: shownAge('ageB', x.year, endB), low: pounds(x.low), middle: pounds(x.middle), high: pounds(x.high) }));
  // the second death at three ages: the earlier one asked (this plan's person's), and each plan's last age
  const asks = [['a', typed.atAge], ['a', endA], ['b', endB]].filter(([, age]) => age != null).map(([w, age]) => ({ w, age, y: yearOf(w === 'a' ? 'ageA' : 'ageB', age) }))
    .filter((x) => x.y != null && x.y >= 1).map((x) => ({ ...x, y: Math.min(x.y, last) }));
  const seen = new Set();
  const rows = asks.sort((p, q) => p.y - q.y).filter((x) => (seen.has(x.y) ? false : (seen.add(x.y), true))).map((x) => {
    const at = leftByYear(fan, [x.y])[0];
    const iht = (pots) => ihtAt({ pots, married: typed.married === 'yes', home: typed.home || 0, homeToDescendants: typed.homeToChildren === 'yes', other: typed.other || 0, taxYear: ty0 + x.y });
    const m = iht(at.middle), b = iht(at.low), g = iht(at.high);
    return { year: taxYearLabel(ty0 + x.y), name: names[x.w], age: String(x.age), bad: { estate: pounds(b.estate), tax: pounds(b.tax) }, middle: { estate: pounds(m.estate), tax: pounds(m.tax) }, good: { estate: pounds(g.estate), tax: pounds(g.tax) }, tapered: m.tapered > 0 || g.tapered > 0 };
  });
  const sum = typed.sumToLeave != null && Array.isArray(C.ends) && C.ends.length ? { ...shareLeaving(C.ends, typed.sumToLeave), amount: pounds(typed.sumToLeave) } : null;
  // the notes under the tax table, in order (copy keys of HOUSEHOLD.estate): what is counted, the marriage rule, a reduced band
  const notes = [!typed.home && !typed.other ? 'potsOnly' : typed.home ? 'home' : null, typed.homeToChildren === 'yes' && typed.home ? 'homeToChildren' : null,
    typed.married === 'yes' ? 'married' : 'notMarried', rows.some((r) => r.tapered) ? 'tapered' : null].filter(Boolean);
  return { ...base, ran: true, left, rows, notes, sum: sum ? { count: String(sum.k), n: String(sum.n), amount: sum.amount } : null };
}
const estateSources = () => [...new Set(['nilRateBand', 'residenceNilRateBand', 'rate', 'pensionsInEstate', 'isasInEstate'].map((k) => IHT_RULES[k].source))];

/** The survivor's question and result (the page's memory), in words. */
function survivorView(S, names, sids, check = null) {
  if (!S) return { status: 'off' };
  const base = { status: S.status, boxes: S.boxes, ms: S.ms == null ? null : S.ms, reason: S.status === 'failed' ? S.reason || null : null };
  if (S.status !== 'done' || !S.result) return base;
  return { ...base, result: survivorResultView(S.result, names, sids, check) };
}

/** The care result in words (householdView.careResultHtml). */
function careView(Cc, names) {
  if (!Cc) return { status: 'off' };
  const base = { status: Cc.status, boxes: Cc.boxes, ms: Cc.ms == null ? null : Cc.ms, reason: Cc.status === 'failed' ? Cc.reason || null : null };
  if (Cc.status !== 'done' || !Cc.result) return base;
  const r = Cc.result;
  if (!r.affordable) return { ...base, result: { affordable: false, reason: r.reason || '' } };
  const shareOf = (c) => (c ? (c.pooled ? c.pooled.success : c.jointSuccess) : 0);
  const withIt = shareOf(r.care), without = shareOf(r.baseline);
  return { ...base, result: {
    affordable: true, name: r.who === 'B' ? names.b : names.a, fromAge: String(r.fromAge), years: String(r.years), cost: pounds(r.annualCost), total: pounds(r.totalCareCost), totalGross: pounds(r.totalCareGross),
    head: headOf(withIt), withWords: inTen(withIt), withoutWords: inTen(without), pooled: !!(r.care && r.care.pooled),
    bothWith: inTen(r.care ? r.care.jointSuccess : 0), bothWithout: inTen(r.baseline ? r.baseline.jointSuccess : 0), runs: String(r.basis && r.basis.runs ? r.basis.runs : 3)
  } };
}

/**
 * Everything the screen draws. `H` is state.household (the runs held: `key`, `status`, `limit`, `need`, `result`, `ms`, `reason`,
 * `progress`, `survivor`, `care`, `pick`); `typed` the plan draft's values.
 */
export function householdOf(entries, id, { today, typed = null, H = null, source = 'account' } = {}) {
  const list = (entries || []).filter((e) => e && e.plan && typeof e.plan === 'object' && e.plan.id != null);
  const entry = list.find((e) => String(e.plan.id) === String(id)) || null;
  if (!entry) return { found: false, id: String(id || '') };
  const plan = entry.plan;
  const now = dateOf(today);
  const readonly = !!(entry.newer || entry.failed);
  // a closed plan's household is read, not changed (6.56.0, PlanClosed.js): its partner's plan pairs with its successor
  const closed = isClosedPlan(plan) ? closedReading(plan, list, now) : null;
  const pe = partnerOf(list, plan);
  const partner = pe ? pe.plan : null;
  const saved = savedHousehold(plan, partner, { today });
  const mine = partnerIdOf(plan);
  const missing = !!mine && !list.some((e) => String(e.plan.id) === String(mine));
  // the one rule both apps pick by (PlanClosed.partnerCandidates): never itself, a closed plan, or its own previous or next plan
  const candidates = partnerCandidates(list, plan).map((e) => ({ id: String(e.plan.id), name: nameOf(e.plan, today), locked: isLocked(e.plan) }));
  const c = checkHousehold(plan, partner, typed || {}, { today });
  const fields = HOUSEHOLD_FIELDS.map((f) => ({
    path: f.path, type: f.type, options: f.type === 'choice' ? f.options : null, applies: c.applies[f.path] !== false,
    shown: blank(c.shown[f.path]) ? (f.type === 'choice' && f.default != null ? f.default : '') : String(c.shown[f.path]),
    saved: f.path in c.boxes ? c.boxes[f.path] : null, error: c.errors[f.path] || null
  }));
  const runKey = readonly || !partner || (pe.newer || pe.failed) ? null : pairKeyOf(plan, partner);
  const h = H && runKey && H.key === runKey ? H : null;
  const names = saved.names;
  const sids = { a: (saved.ssA && saved.ssA.strategyId) || 'pots-and-valves', b: saved.ssB ? (saved.ssB.strategyId || 'pots-and-valves') : null };
  const result = h && h.status === 'done' && h.result ? h.result : null;
  const ok = !!(result && result.ok);
  // the plan chosen to link must be one of the other plans here
  if (c.values['link.choice'] && !candidates.some((x) => x.id === c.values['link.choice'])) c.errors['link.choice'] = 'notAnOption';
  // "Use this split": what each plan's income shape becomes, for the confirm (HouseholdSplitApply.splitChanges in V7's words)
  const sp = ok && result.split && result.split.applies && partner ? splitPatches(plan, partner, result.split, { today }) : null;
  const stale = !!(h && h.status === 'done' && (text(h.limit || null) !== text(c.run.limit) || text(h.need == null ? null : h.need) !== text(c.run.need)));
  const partnerView = partner ? {
    id: String(partner.id), name: names.b, locked: saved.partnerLocked, lockedOn: saved.partnerLockedOn, readonly: !!(pe.newer || pe.failed),
    // their line by their plan's phase (7.10.0, read.js theirLineOf), never a placing it has left
    // can be tested (7.12.0: figures on the Saving tab count; a missing pot or income is named)
    line: theirLineOf(partner, now, saved.ssB), configured: testReadyOf(partner, saved.ssB).ready, missing: testReadyOf(partner, saved.ssB).missing,
    linkedBy: linkedByOf(plan, partner)
  } : null;
  const budgetRead = c.read;
  const whoPays = {
    shared: c.values['budget.shared'] === 'yes', holderName: budgetRead.shared ? names.b : names.a, readsShared: budgetRead.shared,
    lines: c.cards.lines, oneOffs: c.cards.oneOffs
  };
  const wp = !readonly && !closed ? whoPaysPatches(plan, list, typed || {}, { today }) : { ok: false, writes: [] };
  const verdict = ok ? verdictView({ ...result.own, lasts: result.lasts || null }, names, result.offsets, { a: endAgeOf(saved.ssA, now), b: endAgeOf(saved.ssB, now) }, result.need == null ? null : result.need) : null;
  return {
    found: true, id: String(plan.id), name: names.a, locked: saved.locked, lockedOn: saved.lockedOn, readonly, editable: !readonly && !closed, closed, source,
    partner: partnerView, missing: missing ? { id: mine } : null, candidates, names, runKey, mode: saved.mode, lockedNames: saved.lockedNames,
    // copies need room: an account always has it; this window holds three plans at most (services/GuestPlans.js), the example plan not counted
    copyRoom: saved.mode !== 'copies' || source !== 'window' || guestOwnPlans(list.map((e) => e.plan)).length + 2 <= GUEST_MAX_PLANS,
    ages: { a: saved.ageA == null ? null : String(saved.ageA), b: saved.ageB == null ? null : String(saved.ageB) }, smaller: saved.smaller,
    fields, errors: c.errors, ok: c.ok, run: c.run,
    status: h ? h.status : 'idle', reason: h && h.status === 'failed' ? h.reason || null : null, ms: h && h.ms != null ? h.ms : null, progress: h ? h.progress : null, stale,
    runs: result && result.basis ? String(result.basis.runs) : null,
    unaffordable: result && !result.ok ? { which: result.which === 'b' ? names.b : names.a, reason: result.reason === 'partnerNotSet' ? null : (result.why || ''), kind: result.reason, missing: result.missing || null } : null,
    verdict,
    // what the check starts from (7.12.0, services/HouseholdStarts.js): each plan's pension and ISA at its own start, and the sum
    starts: ok && saved.ssA && saved.ssB ? startsWords(householdStartsOf(saved.ssA, saved.ssB, names, result.offsets || {}, now)) : null,
    startsSlots: ok && saved.ssA && saved.ssB ? startsSlotsOf(householdStartsOf(saved.ssA, saved.ssB, names, result.offsets || {}, now)) : null,
    // the years are calendar years (7.12.0), never a row's count from today; a plan past its last age is said to have ended
    timeline: ok && Array.isArray(result.timeline) ? householdYearsOf(result.timeline, now.getFullYear()) : [],
    left: ok && result.own && result.own.combined ? householdLeftOf(result.own.combined.potFan, now.getFullYear(), taxYearStartOf(now)) : [],
    split: ok ? splitView(result.split, result.fig, names, saved, saved.mode) : null,
    need: partner && !(pe.newer || pe.failed) ? needView(c, saved, names, now, !readonly && !closed) : null,
    // (7.21.0) the survivor's sentence gives the household's figure with both alive as the check's headline gives it
    survivor: survivorView(h ? h.survivor : null, names, sids, verdict),
    care: careView(h ? h.care : null, names),
    // (7.21.0) "After you both": couples only
    estate: partner && !(pe.newer || pe.failed) ? estateView(c, result, { ...saved, plan, partner }, names, now, !readonly && !closed) : null,
    // the confirm shown and the copies kept belong to the page, not to a run's key (a confirm may open before any run)
    pick: H ? H.pick || null : null, kept: H && H.kept ? H.kept : null, changes: sp && sp.ok ? sp.changes : [],
    budget: { from: saved.budget.from, to: saved.budget.to, shared: !!(saved.budget.from || saved.budget.to) },
    whoPays, changed: wp.ok && wp.writes.length > 0, writes: wp.ok ? wp.writes : [],
    savedLine: wp.ok ? wp.line : null,
    sids
  };
}
