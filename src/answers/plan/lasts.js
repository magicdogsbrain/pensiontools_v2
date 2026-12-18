/**
 * "Does it last?" (research/v7/editing-in-v7.md 10): the fifth editing step of a saved plan in V7. Pure: a plan already
 * brought up to date in memory, today's date and what was typed in; the dials every run of the Pots & Valves family reads
 * — the spending cuts in a slump and the emergency reserve — each once with its saved value and source; the problems; the
 * derived lines; the exact field paths and values a save writes out; the key a run is filed under; a locked plan's
 * document figure; and the words of a result once a run has come back (verdictOf). Nothing here runs the test — that is
 * lastsRun.js, loaded lazily by the worker — and nothing here writes or reads a clock.
 *
 *   savedLasts(plan, { today })             the saved dials, from the effective settings
 *   boxesOf(plan, { today })                the same as text by path (what the draft starts from)
 *   checkLasts(plan, typed, { today })      text as typed → { ok, values, errors, applies, saved }
 *   lastsPatch(plan, typed, { today })      → { ok, errors, patch, previous }: the dotted paths that change (10.3)
 *   lastsOf(entries, id, { today, typed })  everything the screen draws but the run's result
 *   runKeyOf(plan)                          the key a run's result is filed under: the plan's id, its stamp, its settings
 *   verdictOf(result, { today })            a run's result (lastsRun.js) → the band, the rows and the history, as ids and slots
 *   notUsedBy(strategyId)                   the dials a bought strategy ignores (all of them)
 *
 * Every path written is in schema.js LASTS_WRITES (tested); a key is sent only when its value changes, and a key the plan
 * lacks only on a value that differs from what the engines read for the absent key (10.1).
 */
import { DRAWDOWN_DEFAULTS, SIMULATION_DEFAULTS } from '../../constants.js';
import { ON_COURSE_SHARE } from '../../services/OnCourse.js';
import { PROTECTION_ESCALATE_MONTHS } from '../../services/ProtectionStrategy.js';
import { oneAnswer, futuresOutOfTen, pctText, CHANCE_BARS, boldConsequenceOf, chancePct } from '../../services/OneAnswer.js';

export { boldConsequenceOf };
import { LEVEL_FAILS20, verdictAtLevel } from '../shared/rules.js';
import { withSavingChance } from '../shared/savingChance.js';
import { chanceWords } from '../shared/format.js';
import { planHasFigures } from '../../services/PlanFigures.js';
import { switchPatch } from '../../services/PlanCommit.js';
import { cleanParams } from '../../services/StrategyState.js';
import { get, applyPatch, safeSettings, safeTiming, bandsOf } from './about.js';
import { pounds } from './income.js';
import { isBought } from './pots.js';
import { guaranteedAtYear } from './spend.js';
import { takenOfTarget } from '../../services/BeforeTax.js';
import { LASTS_FIELDS, LASTS_WRITES, TRY_FIELDS, TRY_WRITES, WAY_IDS } from './schema.js';
import { dateOf, dayWords, MONTHS } from './dates.js';
import { withoutPotsAsOf } from '../../services/PlanFromToday.js';
import { potsAsRecordedFor } from '../../services/PlanReading.js';
import { earlyPensionDrawOf, pensionOpensPieces } from '../../services/PlanTiming.js';
import { partnersOf } from '../../services/HouseholdLink.js';
import { shownPlanNameOn } from '../../services/PlanName.js';
import { marketLabel } from '../../reading/marketPlain.js';
import { potAtStop } from '../../reading/atStop.js';
import { pensionToday, isaToday } from '../../reading/money.js';
import { sippTodayOf } from '../../services/PotsAtRetirement.js';
import { moneyK, money } from '../../reading/format.js';
import { yearTablesText } from '../../reading/yearTable.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../../reading/tryIncome.js';
import { YEAR_COLUMNS, FLOOR_COLUMNS } from '../../reading/labels.js';
import { paidFromOf } from '../../reading/paymentsLeft.js';

export { applyPatch };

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
const n0 = (v) => String(Math.round(+v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** The two strategies that read the cuts and the reserve: the Pots & Valves family (every other buys its income). */
export const FAMILY = Object.freeze(['pots-and-valves', 'buckets-in-order']);
export const CONTRACT = Object.freeze(['full-il-gilt', 'floor-the-schedule']);

/** What the engines read for a key the plan lacks (10.1): a value equal to this is never written onto an absent key. */
const ABSENT_READS = Object.freeze({
  'stressTool.settings.disableProtection': false,
  'stressTool.settings.consecutiveLimit': DRAWDOWN_DEFAULTS.CONSECUTIVE_LIMIT,
  'stressTool.settings.protectionMult': SIMULATION_DEFAULTS.PROTECTION_MULTIPLIER,
  'stressTool.settings.protectionEscalateMonths': PROTECTION_ESCALATE_MONTHS,
  'stressTool.settings.recoveryBuffer': DRAWDOWN_DEFAULTS.RECOVERY_BUFFER,
  'stressTool.settings.hodlEnabled': false
});

/** A short, stable hash of some text (djb2), for the run key. */
function hashOf(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * The key a run's result is filed under (10.1): the plan's id, its last-changed stamp, the text of its Stress settings and
 * whether it is locked. A save of any step, or a change made in the planner and read again, moves it; nothing else does.
 */
export function runKeyOf(plan) {
  if (!plan || plan.id == null) return null;
  const s = plan.stressTool && isObj(plan.stressTool.settings) ? plan.stressTool.settings : {};
  return String(plan.id) + '|' + String(plan.lastModified || '') + '|' + hashOf(JSON.stringify(s)) + '|' + (isLocked(plan) ? 'L' : 'U');
}

/** The cut as a whole percent from the planner's multiplier (0.8 → 20), and back (20 → 0.8). */
export const cutPctOf = (mult) => Math.round((1 - (num(mult) ?? SIMULATION_DEFAULTS.PROTECTION_MULTIPLIER)) * 100);
export const multOf = (pct) => Math.round((100 - pct)) / 100;

/**
 * The cuts and the reserve as the plan's settings hold them (the settings as read), the one reading both views' boxes show
 * (lead4.md R1): a value the plan holds, 0 included, is shown as held; one it lacks reads as the engines read it.
 */
export function cutsValuesOf(ss) {
  const s = isObj(ss) ? ss : {};
  return {
    cutsOn: s.disableProtection ? 'no' : 'yes',
    cutAfterMonths: num(s.consecutiveLimit) ?? DRAWDOWN_DEFAULTS.CONSECUTIVE_LIMIT,
    cutPct: cutPctOf(s.protectionMult),
    deeperAfterMonths: num(s.protectionEscalateMonths) ?? PROTECTION_ESCALATE_MONTHS,
    buffer: num(s.recoveryBuffer) ?? DRAWDOWN_DEFAULTS.RECOVERY_BUFFER,
    reserveOn: s.hodlEnabled ? 'yes' : 'no',
    reserveAmount: num(s.hodlValue) > 0 ? r0(s.hodlValue) : null
  };
}

/** The saved facts (10.1): from the effective settings (the lock freezes them, so a locked plan reads the same way). */
export function savedLasts(plan, { today }) {
  const now = dateOf(today);
  const locked = isLocked(plan);
  const doc = locked && isObj(plan.planDocument) ? plan.planDocument : null;
  const ss = safeSettings(plan, now);
  const stored = (plan && plan.stressTool && isObj(plan.stressTool.settings)) ? plan.stressTool.settings : {};
  const timing = safeTiming(ss, now);
  const strategyId = (doc && doc.strategy && doc.strategy.id) || ss.strategyId || 'pots-and-valves';
  const bought = isBought(strategyId);
  const values = cutsValuesOf(ss);
  // a locked plan's document keeps the figure it was locked with (6.24.0): read here, never run
  const docR = doc && doc.strategy && isObj(doc.strategy.r) ? doc.strategy.r : null;
  const docA = docR ? oneAnswer(docR, (doc.strategy && doc.strategy.p) || {}) : null;
  const source = locked ? { kind: 'locked', at: dayWords(lockedAtOf(plan)) } : { kind: 'saved', at: plan && plan.lastModified ? dayWords(plan.lastModified) : null };
  return {
    locked, lockedOn: locked ? dayWords(lockedAtOf(plan)) : null, ss, stored, timing, strategyId, bought, family: FAMILY.includes(strategyId),
    endAge: (num(timing.shapeAgeNow) || 57) + (num(ss.duration) || 35),   // "to 97" = to the 97th birthday (rules.js planToAgeOf)
    // the document's figure as a result verdictOf can word: the same shape lastsRun.js returns, without a history
    document: docA ? { a: docA, lockedOn: dayWords(doc.lockedAt || lockedAtOf(plan)), ladder: !!(docR.plan && Array.isArray(docR.plan.years) && docR.plan.years.length),
      success: isObj(doc.assumptions) && isObj(doc.assumptions.success) ? doc.assumptions.success : null,
      ran: { family: FAMILY.includes(strategyId), cutsOn: FAMILY.includes(strategyId) && values.cutsOn === 'yes', cutPct: values.cutPct, months: values.cutAfterMonths } } : null,
    source, values, now
  };
}

/** The boxes' starting text: the saved facts as a person would type them, by path. */
export function boxesOf(plan, { today }) {
  const v = savedLasts(plan, { today }).values;
  const out = { cutsOn: v.cutsOn, cutAfterMonths: String(v.cutAfterMonths), cutPct: String(v.cutPct), deeperAfterMonths: String(v.deeperAfterMonths), buffer: String(v.buffer), reserveOn: v.reserveOn };
  if (v.reserveAmount != null) out.reserveAmount = String(v.reserveAmount);
  return out;
}

function parseMoney(t, f) {
  if (blank(t)) return { error: f.required ? 'required' : null, value: f.default != null ? f.default : null };
  const s = String(t).replace(/[£,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return { error: 'notANumber', value: null };
  const n = Math.round(+s);
  if (n < f.min) return { error: 'tooLow', value: n };
  if (n > f.max) return { error: 'tooHigh', value: n };
  return { error: null, value: n };
}
function parseCount(t, f) {
  if (blank(t)) return { error: f.required ? 'required' : null, value: null };
  const s = String(t).replace(/[%\s]/g, '');
  if (!/^\d{1,3}$/.test(s)) return { error: 'notANumber', value: null };
  const n = +s;
  if (n < f.min) return { error: 'tooLow', value: n };
  if (n > f.max) return { error: 'tooHigh', value: n };
  return { error: null, value: n };
}
function parseField(raw, f) {
  if (f.type === 'money') return parseMoney(raw, f);
  if (f.type === 'count') return parseCount(raw, f);
  const v = blank(raw) ? f.default : String(raw);
  return f.options.includes(v) ? { error: null, value: v } : { error: 'notAnOption', value: null };
}
const field = (path) => LASTS_FIELDS.find((f) => f.path === path);

/**
 * Text as typed → the checked values, the errors by path and which boxes apply. `typed` holds text (or a choice) by path; a
 * path not typed takes the saved value (boxesOf).
 */
export function checkLasts(plan, typed, { today }) {
  const saved = savedLasts(plan, { today });
  const boxes = { ...boxesOf(plan, { today }), ...(typed || {}) };
  const values = {};
  const errors = {};
  const applies = {};
  const take = (path) => { const f = field(path); const r = parseField(boxes[path], f); if (r.error) errors[path] = r.error; else values[path] = r.value; return r; };
  for (const f of LASTS_FIELDS) applies[f.path] = true;
  take('cutsOn');
  const cutsOn = (values.cutsOn || saved.values.cutsOn) === 'yes';
  applies.cutAfterMonths = cutsOn; applies.cutPct = cutsOn; applies.deeperAfterMonths = cutsOn; applies.buffer = cutsOn;
  if (cutsOn) { take('cutAfterMonths'); take('cutPct'); take('deeperAfterMonths'); take('buffer'); }
  take('reserveOn');
  const reserveOn = (values.reserveOn || saved.values.reserveOn) === 'yes';
  applies.reserveAmount = reserveOn;
  if (reserveOn) take('reserveAmount');
  return { ok: Object.keys(errors).length === 0, values, errors, applies, saved };
}

/**
 * The write (10.3): every declared path whose value would change, with the new value and the one it had. Nothing for a
 * locked plan or typed text with a problem. The cut boxes are written only while cuts are on (the planner's own boxes keep
 * their values while "Disable Protection Mode" is ticked); the reserve's amount only while the reserve is on.
 */
export function lastsPatch(plan, typed, { today }) {
  const c = checkLasts(plan, typed, { today });
  if (!c.ok) return { ok: false, errors: c.errors, patch: {}, previous: {} };
  if (c.saved.locked) return { ok: false, errors: { plan: 'locked' }, patch: {}, previous: {} };
  const v = c.values;
  const S = 'stressTool.settings.';
  const want = {};
  want[S + 'disableProtection'] = v.cutsOn !== 'yes';
  if (c.applies.cutAfterMonths) {
    want[S + 'consecutiveLimit'] = v.cutAfterMonths;
    want[S + 'protectionMult'] = multOf(v.cutPct);
    want[S + 'protectionEscalateMonths'] = v.deeperAfterMonths;
    want[S + 'recoveryBuffer'] = v.buffer || 0;
  }
  want[S + 'hodlEnabled'] = v.reserveOn === 'yes';
  if (c.applies.reserveAmount) want[S + 'hodlValue'] = v.reserveAmount;
  const patch = {}, previous = {};
  for (const path of LASTS_WRITES) {
    if (!(path in want)) continue;
    const cur = get(plan, path);
    const val = want[path];
    if (text(cur) === text(val)) continue;
    // the planner's multiplier read back as a whole percent: a stored 0.8 and a typed 20 are the same setting
    if (path === S + 'protectionMult' && cur !== undefined && cutPctOf(cur) === cutPctOf(val)) continue;
    if (cur === undefined && path in ABSENT_READS && text(ABSENT_READS[path]) === text(val)) continue;   // absent reads as this already: no key for nothing
    patch[path] = copy(val);
    previous[path] = copy(cur);
  }
  return { ok: true, errors: {}, patch, previous };
}

/** The dials a bought strategy ignores (10.2): all of them — it pays the plan in full until it cannot. */
export function notUsedBy(strategyId) {
  return isBought(strategyId) ? LASTS_FIELDS.map((f) => f.path) : [];
}

/** The derived figures (10.2), as line ids with their slots, from the values as they would be saved (or as saved). */
export function derivedLines(v, s) {
  const lines = [];
  if (v.cutsOn === 'yes') {
    const half = Math.round(v.cutPct / 2);
    if (v.deeperAfterMonths > 0) lines.push({ id: 'cuts.staged', slots: { months: String(v.cutAfterMonths), half: String(half), first: String(v.deeperAfterMonths), full: String(v.cutPct), buffer: pounds(v.buffer || 0) } });
    else lines.push({ id: 'cuts.flat', slots: { months: String(v.cutAfterMonths), full: String(v.cutPct), buffer: pounds(v.buffer || 0) } });
  } else lines.push({ id: 'cuts.off', slots: {} });
  if (v.reserveOn === 'yes' && v.reserveAmount != null) lines.push({ id: 'reserve.on', slots: { amount: pounds(v.reserveAmount) } });
  else lines.push({ id: 'reserve.off', slots: {} });
  if (s.bought) lines.push({ id: s.strategyId === 'floor-and-flex' ? 'notUsed.flex' : 'notUsed.bought', slots: {} });
  return lines;
}

/**
 * Everything the screen draws but the run's result (10.2, 10.5). `typed` is the draft's values for this plan (text by path),
 * or null. The result itself is state.lasts, matched by `runKey`; verdictOf turns it into words.
 */
export function lastsOf(entries, id, { today, typed = null } = {}) {
  const list = (entries || []).filter((e) => e && e.plan && typeof e.plan === 'object' && e.plan.id != null);
  const entry = list.find((e) => String(e.plan.id) === String(id)) || null;
  if (!entry) return { found: false, id: String(id || '') };
  const plan = entry.plan;
  const readonly = !!(entry.newer || entry.failed);
  const noFigures = !planHasFigures(plan);   // a pension typed on the Saving tab is not an income (7.12.0: never the default £30,000)
  const saved = savedLasts(plan, { today });
  const editable = !saved.locked && !readonly;
  const boxes = boxesOf(plan, { today });
  const c = checkLasts(plan, typed || {}, { today });
  const shown = { ...boxes, ...(typed || {}) };
  const fields = LASTS_FIELDS.map((f) => ({
    path: f.path, type: f.type, options: f.type === 'choice' ? f.options : null,
    applies: c.applies[f.path] !== false,
    shown: blank(shown[f.path]) ? (f.type === 'choice' && f.default != null ? f.default : '') : String(shown[f.path]),
    saved: f.path in boxes ? boxes[f.path] : null,
    error: c.errors[f.path] || null
  }));
  const v = c.ok ? { ...saved.values, ...c.values } : saved.values;
  const derived = derivedLines(v, saved);
  // the plans linked with this one, either way, never a closed one (services/HouseholdLink.js, 7.12.0)
  const partners = partnersOf(list, plan).map((e) => ({ id: String(e.plan.id), name: nameOf(e.plan, today) }));
  const p = editable && c.ok ? lastsPatch(plan, typed || {}, { today }) : { ok: false, patch: {}, previous: {} };
  return {
    found: true, id: String(plan.id), name: nameOf(plan, today), locked: saved.locked, lockedOn: saved.lockedOn, readonly, editable,
    source: saved.source, strategyId: saved.strategyId, bought: saved.bought, family: saved.family, endAge: saved.endAge,
    // no run on a plan shown as saved (newer than this code, or one whose upgrade failed): its figure would not be its own
    // (7.12.0) a plan with no figures of its own is never tested on the stored defaults: it says what to add instead
    runKey: readonly || noFigures ? null : runKeyOf(plan), noFigures, document: saved.document,
    // (7.12.0) the pension when work stops, in the middling case, that the plan's own test starts from: said under a saving
    // plan's headline, whose chance counts the saving years too; the pot at the stop: the one model (src/reading/atStop.js, step F1), said to the nearest £1,000 where it is shown
    atStop: (() => { if (!(saved.ss && saved.ss.retired === false)) return null; let a = null; try { a = potAtStop(plan, { now: dateOf(today), settings: saved.ss }); } catch { a = null; } return a && a.middle > 0 ? a.middle : null; })(),
    fields, errors: c.errors, ok: c.ok, derived, notUsed: notUsedBy(saved.strategyId), partners,
    // the plan draws from a pension before it can usually be taken (7.4.0, PlanTiming.earlyPensionDrawOf): said beside the answer
    pensionAccess: (() => { try { const now = dateOf(today); const e = earlyPensionDrawOf(safeSettings(plan, now), now); return e ? { age: String(e.age), date: pensionOpensPieces({ accessAge: e.age, opensTaxYear: e.opensTaxYear, opensOn: e.opensOn }).date } : null; } catch { return null; } })(),
    changed: Object.keys(p.patch).length > 0, patch: p.patch, previous: p.previous,
    // the one sentence the toast says after a save
    savedLine: c.ok ? (v.cutsOn === 'yes'
      ? { id: 'lasts', slots: { pct: String(v.cutPct), months: String(v.cutAfterMonths), reserve: v.reserveOn === 'yes' && v.reserveAmount != null ? 'a reserve of ' + pounds(v.reserveAmount) : 'no reserve' } }
      : { id: 'lastsOff', slots: { reserve: v.reserveOn === 'yes' && v.reserveAmount != null ? 'a reserve of ' + pounds(v.reserveAmount) : 'no reserve' } }) : null
  };
}

// ---- the words of a result (10.2) ----------------------------------------------------------------------------------------

/**
 * The verdict word for a share: on course (the 9-in-10 bar) is yes; from 85% to just under it close; else no.
 * 7.8.0: with `w` (a run's weighted part, OneAnswer.weightedPartOf) the word at the plan's level — on the weighted failures,
 * falling back to the count to the plan's age when there is no weighted figure — which the weighted part carries as `verdict`.
 */
export function verdictWord(share, w = null) {
  if (w && typeof w === 'object' && ['yes', 'close', 'no'].includes(w.verdict)) return w.verdict;
  const s = Math.max(0, Math.min(1, +share || 0));
  if (s >= ON_COURSE_SHARE) return 'yes';
  if (s >= 0.85) return 'close';
  return 'no';
}


/**
 * A weighted answer judged at another level (the page's "How careful?", ui.level; never saved): the same figures, the
 * verdict at that level — on the weighted sum when the answer has one (rules.js verdictAtLevel), else on the count to the
 * plan's age at floor(t·n/20) and one more twentieth, as OneAnswer.weightedPartOf judges. The answer as it is otherwise.
 */
export function atLevel(a, level) {
  if (!a || typeof a.level !== 'string' || !level || !(level in LEVEL_FAILS20) || level === a.level) return a;
  const t = LEVEL_FAILS20[level];
  let verdict;
  if (a.weighted !== null && typeof a.sumW === 'number' && typeof a.n === 'number' && a.n > 0) verdict = verdictAtLevel(a.sumW, a.n, level, true);
  else if (a.weighted !== null && typeof a.weighted === 'number') verdict = a.weighted >= 1 - t / 20 - 1e-12 ? 'yes' : a.weighted >= 1 - (t + 1) / 20 - 1e-12 ? 'close' : 'no';
  else {
    const n = +a.futures || 0;
    const fails = Math.round((1 - a.share) * n);
    verdict = fails <= Math.floor((t * n) / 20) ? 'yes' : fails <= Math.floor(((t + 1) * n) / 20) ? 'close' : 'no';
  }
  return { ...a, level, verdict, lasts: verdict === 'yes' };
}

/**
 * 7.8.0: the band of a weighted result — the chance the money lasts as long as you do in the headline (or, with no weighted
 * figure, the fixed-age count with its age and one line on why), the fixed-age line always beside it, then the floor, what
 * is left at the plan's age and what we assumed. The words are OneAnswer.weightedWordsOf's (both apps say the same).
 */
function weightedBand(a, years, toAge) {
  const w = a.words || {};
  const bold = a.level === 'bold' ? boldConsequenceOf(a) : '';
  const head = a.weighted !== null ? { id: 'lasts.headlineW', slots: { words: w.headline, bold: bold ? ' ' + bold : '' } } : { id: 'lasts.headlineFixed', slots: { words: w.fixed, bold: bold ? ' ' + bold : '' } };
  const sub = a.weighted !== null ? { id: 'lasts.subFixed', slots: { words: w.fixed, years: String(years), toAge } } : { id: 'lasts.subWhy', slots: { words: w.why || '', years: String(years), toAge } };
  const rows = [];
  if (w.floor) rows.push({ id: 'floorW', slots: { words: w.floor } });
  rows.push({ id: 'leftW', slots: { words: w.left } });
  for (const x of (Array.isArray(w.assumed) ? w.assumed : [])) rows.push({ id: 'assumedW', slots: { words: x } });
  return { head, sub, rows, level: a.level, weighted: { level: a.level, chance: a.weighted, fixedAge: a.fixedAge, planToAge: a.planToAge, weightToAge: a.weightToAge, horizonRule: a.horizonRule, reason: a.reason } };
}

/** One real start (OneAnswer.worstStarts or NamedStarts.namedStartRows) in words: a line id with its slots. */
export function startRow(x) {
  const when = (x.month ? MONTHS[x.month - 1] + ' ' : '') + x.year;
  const base = { when, label: x.label || null, unfair: !!x.unfair, lowest: null, left: null };
  if (x.tooShort) return { ...base, id: 'hist.tooShort', slots: { year: String(x.year), lastStart: x.lastStart ? String(x.lastStart) : '' } };
  if (x.kind === 'contract') return { ...base, id: x.spareGrowth ? 'hist.contractShares' : 'hist.contract', slots: {} };
  if (x.kind === 'none') return { ...base, id: 'hist.none', slots: {} };
  if (x.kind === 'ladder') return { ...base, left: pounds(x.terminal), id: x.failed ? 'hist.ladderRanOut' : 'hist.ladder', slots: x.failed ? { age: x.failAge ? String(Math.round(x.failAge)) : '' } : { secured: n0(x.secured), s: Math.round(+x.secured || 0) === 1 ? '' : 's' } };
  if (x.kind === 'flex') return { ...base, left: pounds(x.terminal), id: 'hist.flex', slots: { leanest: pounds(x.worstYearFlex) } };
  if (x.kind === 'rotation') return { ...base, lowest: pounds(x.worst12), left: pounds(x.terminal), id: (x.firedAge != null ? 'hist.rotationFired' : 'hist.rotationHeld') + (x.failed ? 'Short' : ''), slots: { fired: x.firedAge != null ? String(Math.round(x.firedAge)) : '', age: x.failed ? String(Math.round(x.failAge || 0)) : '' } };
  const row = { ...base, lowest: pounds(x.worst12), left: pounds(x.terminal) };
  if (x.failed) return { ...row, id: 'hist.ranOut', slots: { age: String(Math.round(x.failAge || 0)) } };
  if (x.cutYears > 0) return { ...row, id: 'hist.lastedCut', slots: { n: n0(x.cutYears), s: Math.round(x.cutYears) === 1 ? '' : 's', total: pounds(x.cutReal) } };
  return { ...row, id: 'hist.lasted', slots: {} };
}

/** (7.12.0) One chance per plan while it is still saving: answers/shared/savingChance.js, which both views read. */
const withChance = withSavingChance;

/**
 * A run's result (lastsRun.js) → what the screen draws: the band (its verdict word, the share for the bar, the headline's
 * words), the rows under it, and the history. Every figure is the planner's own reading of the one test (OneAnswer.js).
 * `saved` is lastsOf's reading of the same plan (the end age, the way of drawing, the source).
 */
export function verdictOf(result, saved, { level = null, chance = null } = {}) {
  if (!result || typeof result !== 'object') return null;
  const a = withChance(atLevel(result.a, level), chance);
  if (!a) {
    return { ok: false, id: 'lasts.unaffordable', slots: { strategy: result.strategyId || '' }, strategyId: result.strategyId || null, rows: [], history: null };
  }
  const years = Math.round(a.years || 0);
  const toAge = saved && Number.isFinite(saved.endAge) ? String(saved.endAge) : '';
  // 7.8.0: a run that weighed (it carries its level) reads the weighted band; one that did not reads as before, word for word
  const wb = typeof a.level === 'string' && a.words ? weightedBand(a, years, toAge) : null;
  const rows = [];
  // what is left, to the nearest £1,000 (OneAnswer.leftText: one precision in both views, lead4.md D8). Weighing, the weighted
  // band's own line says the typical and the best 1 in 10 once; the worst 1 in 10, which the full view's card says too, is
  // one line beside it (lead4.md R8, step F3). Not weighing, the one row with all three.
  if (!wb) rows.push({ id: 'left', slots: { typical: moneyK(a.typicalLeft), bad: moneyK(a.badCaseLeft), good: moneyK(a.goodCaseLeft) } });
  else if (!result.document && !/^In more than half/.test(String(a.words.left || ''))) rows.push({ id: 'leftBadW', slots: { bad: moneyK(a.badCaseLeft) } });
  // the years covered and the worst 12 months, as the full view's block shows them (lead4.md R8, step F3): not on a plan still
  // saving (its figures start from the pot at the stop), nor on a document's record
  const live = !result.document && a.chanceFrom !== 'saving';
  if (live && Number.isFinite(+a.coverage) && a.coverage !== null) rows.push({ id: 'coverW', slots: { pct: pctText(a.coverage) } });
  // (the worst 12 months also on a plan still saving: the full view's card says it there too, from the pot at the stop)
  if (!result.document && Number.isFinite(+a.worst12)) rows.push({ id: 'worst12W', slots: { worst: money(a.worst12) } });
  const c = a.cuts;
  // a cut is income that went unpaid: a future that only ran out, with nothing cut before it, is not one (with the cuts
  // switched off every "cut" is a run-out with £0 cut, which the headline already counts)
  const realCut = c && c.cutN > 0 && (c.typicalCutTotal > 0 || c.worstCutTotal > 0);
  if (c && c.futures > 0) {
    if (c.cutN > 0 && !realCut) rows.push({ id: 'cuts.untilOut', slots: {} });
    else if (c.cutN > 0) rows.push({ id: 'cuts.some', slots: { n: n0(c.cutN), of: n0(c.futures), ranOut: c.ranOutN > 0 ? ' (' + n0(c.ranOutN) + ' of them later ran out)' : '', perYear: pounds(c.typicalCutPerYear), years: n0(c.typicalCutYears), s: c.typicalCutYears === 1 ? '' : 's', total: pounds(c.typicalCutTotal), worst: pounds(c.worstCutTotal) } });
    else rows.push({ id: 'cuts.none', slots: { of: n0(c.futures) } });
  // (7.12.0) a stored figure with no count of cuts, on a way of drawing that cuts, says so: never "none" (it was, whatever the way)
  } else rows.push({ id: result.strategyId === 'floor-and-flex' ? 'cuts.flex' : FAMILY.includes(result.strategyId) ? 'cuts.notCounted' : 'cuts.bought', slots: {} });
  const ran = result.ran && typeof result.ran === 'object' ? result.ran : {};
  if (ran.cutsOn) rows.push({ id: 'ran.cuts', slots: { pct: String(ran.cutPct), months: String(ran.months), s: ran.months === 1 ? '' : 's' } });
  else if (ran.family) rows.push({ id: 'ran.cutsOff', slots: {} });
  if (result.market && result.market.gilts) rows.push({ id: 'ran.market', slots: { label: marketLabel(result.market) } });
  // the other savings cannot pay the years before the pension opens (7.4.1, lastsRun closedOf): said beside the answer
  const closedShort = result.closed && result.closed.short ? { age: String(result.closed.age), amount: pounds(result.closed.short.perYear), years: result.closed.short.years, words: result.closed.short.words || '' } : null;
  const worst = Array.isArray(result.history && result.history.worst) ? result.history.worst.map(startRow) : [];
  const named = Array.isArray(result.history && result.history.named) ? result.history.named.map(startRow) : [];
  if (wb) rows.splice(0, 0, ...wb.rows);
  // a contract strategy always says it is bought by contract (7.9.0); with a weighted band its fixed-age line (or the reason
  // there is no weighted figure) becomes the first row, so it stays in the band beside the weighted headline
  const contract = CONTRACT.includes(result.strategyId);
  if (wb && contract) rows.splice(0, 0, { id: wb.sub.id === 'lasts.subFixed' ? 'fixedW' : 'whyW', slots: { words: wb.sub.slots.words } });
  // (7.26.1) a plan still saving on a way that buys its income, whose middle pot at the stop cannot buy it: how many futures'
  // pots do, said once, first under the band (OneAnswer middleBuys)
  const middleNoBuy = a.middleBuys === false && Number.isFinite(+a.livesBuy) && a.futures > 0;
  if (middleNoBuy) rows.splice(0, 0, { id: 'middleNoBuy', slots: { buys: n0(a.livesBuy), n: n0(a.futures) } });
  return {
    ok: true,
    verdict: verdictWord(a.share, wb ? a : null), share: a.share, chancePct: a.chancePct,
    ...(wb ? { level: wb.level, weighted: wb.weighted } : {}),
    ...(a.chanceFrom ? { chanceFrom: a.chanceFrom } : {}),
    // the raw figures, for the tests that read them off the screen (data-* on the band) — the planner's own, to the pound
    figures: { chancePct: a.chancePct, typicalLeft: r0(a.typicalLeft), badCaseLeft: r0(a.badCaseLeft), goodCaseLeft: r0(a.goodCaseLeft), futures: a.futures, histories: a.histories, histRanOutN: a.histRanOutN, years,
      cutN: c ? c.cutN : null, cutPerYear: c ? c.typicalCutPerYear : null, cutYears: c ? c.typicalCutYears : null, cutTotal: c ? c.typicalCutTotal : null, worstCut: c ? c.worstCutTotal : null },
    ...(wb ? wb.head : { id: 'lasts.headline', slots: { words: futuresOutOfTen(a.share).words } }),
    // (7.12.0) a locked plan's own figure is a record of the lock, said with what it measured and no verdict word of its own:
    // today's test, under it, is the plan's one verdict (never "Not yet" above "Close" on one page)
    ...(result.document ? documentHead(a, result.success, toAge) : {}),
    // a contract strategy runs no futures: every year is bought (the test counts one window), so its line says that
    // (7.12.0) a plan still saving: the headline is the saving chance; the line under it says every figure below starts from
    // the middling pot when work stops (`saved.atStop`), so the two measures are never read as one
    sub: contract ? { id: middleNoBuy ? 'lasts.subContractBought' : 'lasts.subContract', slots: { years: String(years), toAge } } : wb && a.chanceFrom === 'saving' ? { id: saved && saved.atStop ? 'lasts.subFromStop' : 'lasts.subFromStopNoPot', slots: { words: wb.sub.slots.words, pot: saved && saved.atStop ? moneyK(saved.atStop) : '' } } : wb ? wb.sub
      : { id: 'lasts.sub', slots: { pct: chancePct(a.chancePct).replace(/%$/, ''), futures: n0(a.futures), histories: n0(a.histories), years: String(years), toAge } },
    rows, strategyId: result.strategyId || null,
    ...(closedShort ? { closedShort } : {}),
    history: { worst, named, histRanOut: n0(a.histRanOutN), failKind: a.failKind, histories: n0(a.histories), contract: CONTRACT.includes(result.strategyId) },
    // the year-by-year tables and the named stresses (road-to-7.md step 11b), when the run carried them
    extras: extrasView(result.extras)
  };
}

/** The document's record (7.12.0): its weighted figure when it was locked with one, else its count with the age it was counted to. */
function documentHead(a, success, toAge) {
  const w = success && success.weighted && typeof success.weighted.chance === 'number' ? success.weighted.chance : null;
  const as = a && a.failKind === 'cut' ? 'your income was paid in full as long as you live' : a && a.failKind === 'lean' ? 'you had no lean year while you are alive' : 'the money lasted as long as you do';
  const age = success && success.planTo && success.planTo.age != null ? String(success.planTo.age) : toAge;
  return w !== null
    ? { record: true, id: 'lasts.headlineDocW', slots: { words: as + ' ' + chanceWords(w), bold: '' } }
    : { record: true, id: 'lasts.headlineDoc', slots: { words: futuresOutOfTen(a.share).words, toAge: age } };
}

/** A fraction as a direction and whole-percent words' slots: −0.45 → { dir: 'down', pct: '45' }. */
const move = (v) => ({ dir: v < 0 ? 'down' : 'up', pct: String(Math.round(Math.abs(+v || 0) * 100)) });

/**
 * The run's extras (lastsRun.js extrasOf) in words: each table's rows as pounds, the named stresses as start rows with what the
 * decade did (ids with slots: the screen says "down" and "up" in its own words), the made-up decade apart. Null when the run
 * carried none.
 */
export function extrasView(x) {
  if (!x || typeof x !== 'object') return null;
  // the year tables as both views write them, cell by cell (src/reading/yearTable.js yearTablesText: the one formatter), each
  // column with its one label (src/reading/labels.js)
  const T = yearTablesText(x);
  const table = T.kind ? { kind: T.kind, cols: T.cols.map((id) => ({ id, label: YEAR_COLUMNS[id] || id })), rows: T.rows } : null;
  const floors = T.floorRows.length ? { ...T.flags, cols: T.floorCols.map((id) => ({ id, label: FLOOR_COLUMNS[id] || id })), rows: T.floorRows } : null;
  // a contract plan's row carries the planner's inflation figures too (lastsRun.js contractCash): one more line, as slots
  const cashOf = (c) => { const p = move(c.prices10); return { id: 'cash.line', slots: { pricesDir: p.dir, pricesPct: p.pct, first: pounds(c.cashFirst), firstAge: String(c.ageFirst), tenth: pounds(c.cashTenth), tenthAge: String(c.ageTenth), worth: pounds(c.realTenth) } }; };
  const scenarios = Array.isArray(x.scenarios) ? x.scenarios.map((row) => {
    const d = row.decade || { first: 0, decade: 0, prices: 0 };
    const f = move(d.first), e = move(d.decade), c = move(d.prices);
    return { ...startRow(row), key: row.key || null, decade: { id: 'decade.line', slots: { firstDir: f.dir, firstPct: f.pct, decadeDir: e.dir, decadePct: e.pct, pricesDir: c.dir, pricesPct: c.pct } }, ...(row.cash ? { cash: cashOf(row.cash) } : {}) };
  }) : [];
  const sy = x.synthetic || null;
  const synthetic = sy ? (() => { const f = move(sy.decade.first), e = move(sy.decade.decade), c = move(sy.decade.prices); const when = sy.hardest ? (sy.hardest.month ? MONTHS[sy.hardest.month - 1] + ' ' : '') + sy.hardest.year : null; return { name: sy.name, decade: { id: 'decade.line', slots: { firstDir: f.dir, firstPct: f.pct, decadeDir: e.dir, decadePct: e.pct, pricesDir: c.dir, pricesPct: c.pct } }, hardest: when, ...(sy.cash ? { cash: cashOf(sy.cash) } : {}) }; })() : null;
  return { prices: T.prices, table, floors, scenarios, synthetic, years: table ? table.rows.length : 0 };
}

// ---- "What's different" (research/v7/way-and-mix.md 4, 9.4; index.html runTryStrategyUI's list, lifted) -------------------

/**
 * Every box of a try that differs from the plan as saved, one line each, as ids with slots (the planner's own six, then the
 * three it left out — the ISA policy, the cut depth and the escalation months — a correction in 6.41.0; the planner's alert
 * now says them too). `s` the settings as read, `c` the copy trySettingsOf made from them.
 *   way        { way, old }                   pot  { pot, old }       isa  { isa, old }      isaPolicy { policy, old }
 *   income     { income (a year before tax) } years { years, old }   cuts { on }            cutPct { pct, old }
 *   cutEsc     { months, old }
 * The planner's `cuts` line was said for Pots & Valves only; Buckets in order runs the same cuts, so it is said for both
 * (a correction). The planner's `income` line was said only when the plan has steps; a flat try of a flat plan at another
 * figure is a difference too, so it is said then as well (a correction).
 */
export function tryDifferencesOf(s, c, base = null) {
  const diff = [];
  const sid = s.strategyId || 'pots-and-valves';
  if (c.strategyId !== sid) diff.push({ id: 'way', slots: { way: c.strategyId, old: sid } });
  // set against where the boxes start (tryStartOf's base) when the caller has it; else the pension the plan's runs start from
  const B = isObj(base) ? base : null;
  const oldPot = B && B.pot != null ? B.pot : planTryPotOf(s);
  const newPot = (c.strategyParams && c.strategyParams.sippTotal) || 0;
  // a plan with no pension known anywhere (PlanReading.withPensionToday's `potsNotSet`) has no pot to set beside it (7.12.0)
  if (s.potsNotSet) diff.push({ id: 'pot', slots: { pot: r0(newPot), old: null } });
  else if (Math.abs(newPot - oldPot) > 1) diff.push({ id: 'pot', slots: { pot: r0(newPot), old: r0(oldPot) } });
  const oldIsa = B && B.isa != null ? B.isa : planTryIsaOf(s);
  if (Math.abs((c.isaBalance || 0) - oldIsa) > 1) diff.push({ id: 'isa', slots: { isa: r0(c.isaBalance || 0), old: r0(oldIsa) } });
  const policy = (x) => (x.isaDrawdownStrategy == null ? null : String(x.isaDrawdownStrategy));
  if (policy(c) !== policy(s)) diff.push({ id: 'isaPolicy', slots: { policy: policy(c), old: policy(s) } });
  // (7.12.0) the flat income said as what is taken before tax (services/BeforeTax.js): a quarter of each payment tax-free
  // counted, the income that comes in anyway in the first year taken as it is
  if (c.incomeShape === 'level' && (s.incomeShape === 'phases' || r0(c.baseSalary) !== r0(s.baseSalary))) diff.push({ id: 'income', slots: { income: takenOfTarget(c.baseSalary, c, { fixed: fixedAtStart(c), bands: bandsOf(c) }), steps: s.incomeShape === 'phases' } });
  if (c.duration !== (s.duration || 35)) diff.push({ id: 'years', slots: { years: c.duration, old: s.duration || 35 } });
  if (c.disableProtection !== s.disableProtection && FAMILY.includes(c.strategyId)) diff.push({ id: 'cuts', slots: { on: !c.disableProtection } });
  if (cutPctOf(c.protectionMult) !== cutPctOf(s.protectionMult)) diff.push({ id: 'cutPct', slots: { pct: cutPctOf(c.protectionMult), old: cutPctOf(s.protectionMult) } });
  const esc = (x) => (num(x.protectionEscalateMonths) ?? PROTECTION_ESCALATE_MONTHS);
  if (esc(c) !== esc(s)) diff.push({ id: 'cutEsc', slots: { months: esc(c), old: esc(s) } });
  return diff;
}

/** The income that comes in anyway in a plan's first year (spend.js guaranteedAtYear), read on its own first tax year: no clock. */
function fixedAtStart(s) {
  const ty = num(s.firstTaxYear);
  const age = num(s.shapeAgeNow);
  if (ty == null || age == null) return 0;
  try { return guaranteedAtYear(s, { firstTaxYear: ty }, age, 0, new Date(ty, 3, 6, 12)); } catch { return 0; }
}

// ---- Try a change on a plan (way-and-mix.md 4): the boxes, the checks, the words, the write ---------------------------------

/** index.html tryStrategySettings(s), as answers/plan/lastsRun.js carries it: the copy "Use this" and the keep are composed from. */
function trySettingsOf(s, boxes) {
  const b = boxes || {};
  const c = JSON.parse(JSON.stringify(s));
  const id = b.way || 'pots-and-valves';
  const pot = +b.pot || 0;
  const isa = +b.isa || 0;
  // the box holds the whole pension (lasts.js tryStartOf): every pot scales with it, a diversifiers sleeve included (step F1)
  const oldPot = (s.equityMin || 0) + (s.bondMin || 0) + (s.cashTarget || 0) + (s.diversifierStart || 0);
  const scale = oldPot > 0 ? pot / oldPot : 0;
  if (oldPot > 0) {
    c.equityMin = Math.round((s.equityMin || 0) * scale); c.bondMin = Math.round((s.bondMin || 0) * scale); c.cashTarget = Math.round((s.cashTarget || 0) * scale);
    if ((s.diversifierStart || 0) > 0) c.diversifierStart = Math.round(s.diversifierStart * scale);
    // (7.35.0) the pots sum to the box's pension to the pound: the rounding goes in the largest pot, as lastsRun.js puts it
    const keys = ['equityMin', 'bondMin', 'cashTarget', ...((s.diversifierStart || 0) > 0 ? ['diversifierStart'] : [])];
    const off = Math.round(pot) - keys.reduce((t, k) => t + c[k], 0);
    if (off !== 0) { const big = keys.reduce((a, k) => (c[k] > c[a] ? k : a), keys[0]); c[big] += off; }
  }
  else { c.equityMin = Math.round(pot * 0.6); c.bondMin = Math.round(pot * 0.3); c.cashTarget = pot - c.equityMin - c.bondMin; }
  c.isaBalance = isa;
  c.strategyId = id;
  c.strategyParams = { ...restoredParamsOf(s, id), sippTotal: pot, isaTotal: isa };
  if (b.isaPolicy === 'hold') c.isaDrawdownStrategy = 'hold'; else if (b.isaPolicy === 'draw') c.isaDrawdownStrategy = 'minimiseEarlyTax';   // drawn uncapped, as every engine read the 'bridge' it wrote until 7.4.2
  if (b.incomeMode === 'flat') { c.baseSalary = +b.income || 0; c.incomeShape = 'level'; c.incomeSteps = []; c.targetSchedule = null; }
  c.duration = Math.max(5, Math.min(45, +b.years || s.duration || 35));
  if (b.cuts === 'on' || b.cuts === 'off') c.disableProtection = b.cuts === 'off';
  if (b.cutPct !== undefined && b.cutPct !== null && b.cutPct !== '') c.protectionMult = 1 - (+b.cutPct) / 100;
  if (b.cutEsc !== undefined && b.cutEsc !== null && b.cutEsc !== '') c.protectionEscalateMonths = Math.max(0, +b.cutEsc);
  return c;
}
/** PlanCommit.restoredParamsFor, written here so this file (loaded with the plan source) reads one function less; the same body. */
function restoredParamsOf(s, id) {
  if (s.strategyId === id) return cleanParams(id, s.strategyParams || {});
  return (s.strategyState && s.strategyState[id] && s.strategyState[id].strategyParams) ? { ...s.strategyState[id].strategyParams } : {};
}

/** The pension the plan's runs start from (a try's base): the pinned pension total, else the pension's four pots, a diversifiers sleeve included. */
const planTryPotOf = (ss) => r0((ss.strategyParams && ss.strategyParams.sippTotal) || sippTodayOf(ss));
const planTryIsaOf = (ss) => r0(ss.strategyParams && ss.strategyParams.isaTotal != null ? ss.strategyParams.isaTotal : (ss.isaBalance || 0));

/**
 * Where "Try a strategy"'s pension and ISA boxes start, in BOTH views (lead4.md D3, D10; step F1): ONE function.
 *   - a locked plan with a record since the lock: the pension and ISA as last recorded (tryPotFromRecord);
 *   - no pension known anywhere: no pension (the box empty);
 *   - a plan still saving: the pension and ISA today (src/reading/money.js, as every other place says them; the runs grow
 *     them to the stop, so the box is labelled the pension today);
 *   - any other plan: the pension its runs start from (a diversifiers sleeve included) and its ISA.
 * → { pot: number|null, isa: number, rec: tryPotFromRecord's | null, base: { pot, isa } } — `base` is what "What's
 * different" sets a try against: the plan's own figures on a locked plan (so a try from the last record says what moved),
 * the boxes' start on every other plan (an untouched try differs in nothing).
 */
export function tryStartOf(plan, { today }) {
  const now = dateOf(today);
  const ss = safeSettings(plan, now);
  const rec = tryPotFromRecord(plan, { today });
  const own = { pot: ss.potsNotSet ? null : planTryPotOf(ss), isa: planTryIsaOf(ss) };
  let start = own;
  if (rec) start = { pot: rec.pension.value, isa: rec.isa ? rec.isa.value : own.isa };
  else if (ss.retired === false && !ss.potsNotSet) {
    const ctx = { now, settings: ss };
    start = { pot: r0(pensionToday(plan, ctx).value), isa: r0(isaToday(plan, ctx).value) };
  }
  return { pot: start.pot, isa: start.isa, rec, base: isLocked(plan) ? own : { ...start } };
}

/** The boxes' starting text (4): the plan as saved — the income box a month after tax, as the spend step shows the first step. */
/**
 * (7.12.0, the record brief's G) On a locked plan, the pot a try starts from: the pension and the ISA as last recorded
 * (PlanReading.potsAsRecordedFor, the one reader of them, with or without a plan document since 7.25.1: a month's record, or
 * What you hold), each with where it came from; null with nothing recorded (the try then starts from the plan as locked, and
 * says so), and null on a plan still saving before its start (its pots today are a saver's: tryStartOf reads them).
 */
export function tryPotFromRecord(plan, { today }) {
  if (!isLocked(plan)) return null;
  let P = null;
  try { P = potsAsRecordedFor(plan, { now: dateOf(today) }); } catch { P = null; }
  if (!P || P.beforeStart) return null;
  const parts = Array.isArray(P.parts) ? P.parts : [];
  const pension = parts.find((x) => x && x.key === 'pension' && Number.isFinite(+x.value) && x.asOf);
  if (!pension) return null;
  // an ISA the plan keeps aside (PlanDocument.potsAsRecorded `isaAside`): its newest dated figure all the same, said as kept aside
  const aside = !parts.some((x) => x && x.key === 'isa') && P.isaAside && Number.isFinite(+P.isaAside.value) && P.isaAside.asOf ? P.isaAside : null;
  const isa = parts.find((x) => x && x.key === 'isa' && Number.isFinite(+x.value) && x.asOf) || aside;
  // (7.32.0) a figure said or typed as held (`typed`: a statement, or what a lock was priced on when it was one) is what you hold,
  // never "your record": only a month recorded on the Decision tool is a record
  const whence = (x) => ({ source: x.source === 'holdings' || x.source === 'typed' ? 'hold' : 'record', month: monthWordsOf(x.asOf) });
  // a record dated after today's month (made with "this month's payment has already been made"): the year in progress pays
  // from that record's month (`ahead`, 'YYYY-MM'; services/FromHere.js fromHereStartOf)
  // (the one count of the payments still to come, src/reading/paymentsLeft.js: from the newest record marked paid ahead)
  const d = dateOf(today);
  const from = paidFromOf(plan.decisionTool && plan.decisionTool.history, d), todayYm = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const ahead = pension.source === 'record' && from && from > todayYm ? from : null;
  return { pension: { value: r0(+pension.value), ...whence(pension), ...(ahead ? { ahead } : {}) }, isa: isa ? { value: r0(+isa.value), ...whence(isa), ...(isa === aside ? { keptAside: true } : {}) } : null };
}
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function monthWordsOf(at) {
  const m = /^(\d{4})-(\d{2})/.exec(String(at || ''));
  return m ? MONTH_NAMES[+m[2] - 1] + ' ' + m[1] : '';
}

export function tryBoxesOf(plan, { today }) {
  const saved = savedLasts(plan, { today });
  const ss = saved.ss;
  const start = tryStartOf(plan, { today });
  // the flat-income box: the plan's current step, a month after tax, from the one reading both views fill it from (step F3)
  const income = tryIncomeStartOf(plan, { now: dateOf(today) });
  return {
    'try.way': WAY_IDS.includes(ss.strategyId) ? ss.strategyId : 'pots-and-valves',
    // the one start (tryStartOf): no pension known anywhere, the box empty (7.12.0); a locked plan's from its last record
    'try.pot': start.pot == null ? '' : String(start.pot),
    'try.isa': String(start.isa), 'try.isaPolicy': 'saved',
    'try.incomeMode': 'shape', 'try.income': income == null ? '' : String(income),
    'try.years': String(num(ss.duration) || 35), 'try.cuts': 'saved', 'try.cutPct': '', 'try.cutEsc': ''
  };
}

function parseTryField(raw, f) {
  if (f.type === 'money') return parseMoney(raw, f);
  if (f.type === 'count') return parseCount(raw, f);
  if (blank(raw) && f.required && f.default == null) return { error: 'required', value: null };
  const v = blank(raw) ? f.default : String(raw);
  return f.options.includes(v) ? { error: null, value: v } : { error: 'notAnOption', value: null };
}

/**
 * Text as typed → the checked values, the errors by path, which boxes apply, and the boxes for the run (the planner's
 * units: the flat income a year before tax through the plan's own tax sum; a blank depth or months "as saved").
 */
export function checkTry(plan, typed, { today }) {
  const saved = savedLasts(plan, { today });
  const boxes = { ...tryBoxesOf(plan, { today }), ...(typed || {}) };
  const values = {}, errors = {}, applies = {};
  const take = (path) => { const f = TRY_FIELDS.find((x) => x.path === path); const r = parseTryField(boxes[path], f); if (r.error) errors[path] = r.error; else values[path] = r.value; return r; };
  for (const f of TRY_FIELDS) applies[f.path] = true;
  take('try.way'); take('try.pot'); take('try.isa'); take('try.isaPolicy'); take('try.incomeMode');
  applies['try.income'] = (values['try.incomeMode'] || 'shape') === 'flat';
  if (applies['try.income']) take('try.income');
  take('try.years'); take('try.cuts'); take('try.cutPct'); take('try.cutEsc');
  const ok = Object.keys(errors).length === 0;
  const run = ok ? {
    way: values['try.way'], pot: values['try.pot'], isa: values['try.isa'] || 0, isaPolicy: values['try.isaPolicy'],
    incomeMode: values['try.incomeMode'], income: applies['try.income'] ? tryIncomeYearOf(values['try.income'], plan, { now: dateOf(today) }) : 0,   // the one way back (src/reading/tryIncome.js)
    years: values['try.years'], cuts: values['try.cuts'], cutPct: values['try.cutPct'] == null ? '' : values['try.cutPct'], cutEsc: values['try.cutEsc'] == null ? '' : values['try.cutEsc']
  } : null;
  return { ok, values, errors, applies, run, saved };
}

/** "What's different" (4) on a plan: the lines, from the plan's settings and the copy the boxes make. */
export function tryDifferences(plan, boxes, today) {
  const ss = safeSettings(plan, dateOf(today));
  return tryDifferencesOf(ss, trySettingsOf(ss, boxes), tryStartOf(plan, { today }).base);
}

/**
 * "Use this" (4): ONE write of exactly the fields that differ, composed from the steps' own lists — the way through the
 * planner's switch (PlanCommit.switchPatch with the tried way's own dials, as the planner's "Use this strategy" sends them),
 * the pots and the ISA and its policy, the income (a flat try: the planner's own 'level' shape), the years, the cuts.
 * Nothing for a locked plan or a try that changes nothing.
 */
export function tryPatch(plan, boxes, { today, at = null } = {}) {
  if (isLocked(plan)) return { ok: false, errors: { plan: 'locked' }, patch: {}, previous: {}, diffs: [] };
  const ss = safeSettings(plan, dateOf(today));
  const c = trySettingsOf(ss, boxes);
  const diffs = tryDifferencesOf(ss, c, tryStartOf(plan, { today }).base);
  const ids = new Set(diffs.map((d) => d.id));
  const S = 'stressTool.settings.';
  const want = {};
  if (ids.has('way')) {
    const { sippTotal, isaTotal, ...rest } = c.strategyParams; void sippTotal; void isaTotal;
    const sp = switchPatch(ss, c.strategyId, {}, { savedAt: today, at, extraParams: cleanParams(c.strategyId, rest) });
    for (const [k, v] of Object.entries(sp.settings)) want[S + k] = v;
    want.strategy = sp.strategy;
  }
  const potsMoved = ids.has('pot') || ids.has('isa');
  if (potsMoved) {
    want[S + 'equityMin'] = c.equityMin; want[S + 'bondMin'] = c.bondMin; want[S + 'cashTarget'] = c.cashTarget; want[S + 'isaBalance'] = c.isaBalance;
    if ((ss.diversifierStart || 0) > 0) want[S + 'diversifierStart'] = c.diversifierStart;
    // a bought way is priced on its pinned totals (StrategyState.SHARED_KEYS): they travel with the way's params
    if (isBought(c.strategyId)) {
      const params = cleanParams(c.strategyId, { ...(want[S + 'strategyParams'] || (c.strategyId === ss.strategyId ? ss.strategyParams : {}) || {}), sippTotal: c.strategyParams.sippTotal, isaTotal: c.strategyParams.isaTotal });
      want[S + 'strategyParams'] = params;
      want.strategy = { ...(want.strategy || (plan.strategy && typeof plan.strategy === 'object' ? plan.strategy : { id: c.strategyId, lockedAt: null, engineVersion: null })), id: c.strategyId, params: { ...params } };
    }
  }
  if (ids.has('isaPolicy')) want[S + 'isaDrawdownStrategy'] = c.isaDrawdownStrategy;
  if (ids.has('income')) {
    want[S + 'baseSalary'] = c.baseSalary; want[S + 'incomeShape'] = 'level'; want[S + 'incomeSteps'] = []; want[S + 'targetSchedule'] = null;
    want['decisionTool.settings.baseSalary'] = c.baseSalary; want['decisionTool.settings.targetSchedule'] = null;
  }
  if (ids.has('years')) want[S + 'duration'] = c.duration;
  if (ids.has('cuts')) want[S + 'disableProtection'] = c.disableProtection;
  if (ids.has('cutPct')) want[S + 'protectionMult'] = c.protectionMult;
  if (ids.has('cutEsc')) want[S + 'protectionEscalateMonths'] = c.protectionEscalateMonths;
  const patch = {}, previous = {};
  for (const path of TRY_WRITES) {
    if (!(path in want)) continue;
    const cur = get(plan, path);
    const val = want[path] === undefined ? null : want[path];
    if (text(cur) === text(val)) continue;
    patch[path] = copy(val);
    previous[path] = copy(cur);
  }
  return { ok: true, errors: {}, patch, previous, diffs, line: { id: 'try', slots: { n: String(diffs.length) } } };
}

/** The tried copy as a plan document for "Keep as a separate plan" (4): the settings the boxes make, laid onto a copy of the plan. */
export function tryCopyOf(plan, boxes, today) {
  const ss = safeSettings(plan, dateOf(today));
  const c = trySettingsOf(ss, boxes);
  const out = JSON.parse(JSON.stringify(plan));
  out.stressTool = { ...(out.stressTool || {}), settings: withoutPotsAsOf(c) };   // as saved: a lock's position is read, never kept
  const { sippTotal, isaTotal, ...rest } = c.strategyParams || {}; void sippTotal; void isaTotal;
  out.strategy = { ...(out.strategy && typeof out.strategy === 'object' ? out.strategy : {}), id: c.strategyId, params: cleanParams(c.strategyId, isBought(c.strategyId) ? c.strategyParams : rest), lockedAt: null };
  return out;
}

/**
 * What the screen draws of a try (4): the boxes with their saved values and problems, the difference lines, the tried
 * verdict's words (verdictOf, with the plan's own reading), the cost, and whether "Use this" and the keep are offered.
 */
export function tryViews(plan, typed, tried, kept, { today, editable, saved }) {
  const c = checkTry(plan, typed || {}, { today });
  const boxes = tryBoxesOf(plan, { today });
  const shown = { ...boxes, ...(typed || {}) };
  const fields = TRY_FIELDS.map((f) => ({
    path: f.path, type: f.type, options: f.type === 'choice' ? f.options : null, applies: c.applies[f.path] !== false,
    shown: blank(shown[f.path]) ? (f.type === 'choice' && f.default != null ? f.default : '') : String(shown[f.path]),
    saved: f.path in boxes && !blank(boxes[f.path]) ? boxes[f.path] : null, error: c.errors[f.path] || null
  }));
  const t = tried && typeof tried === 'object' ? tried : null;
  const same = !!(t && c.run && JSON.stringify(t.boxes) === JSON.stringify(c.run));
  let result = null;
  if (t && t.status === 'done' && t.result) {
    const diffs = tryDifferences(plan, t.boxes, today);
    const v = verdictOf(t.result, saved);
    result = { verdict: v, diffs, none: diffs.length === 0, way: t.result.strategyId, runs: t.result.basis && t.result.basis.runs ? t.result.basis.runs : 1, ms: t.ms == null ? null : t.ms, stale: !same, canUse: editable && diffs.length > 0 };
  }
  const p = editable && t && t.status === 'done' ? tryPatch(plan, t.boxes, { today }) : null;
  // (7.12.0) where a locked plan's pot boxes start from: the last record, or the plan as locked
  const rec = tryPotFromRecord(plan, { today });
  const from = !isLocked(plan) ? null : rec
    ? { id: rec.isa ? 'record' : 'recordPension', slots: { pension: pounds(rec.pension.value), pensionFrom: rec.pension.month, isa: rec.isa ? pounds(rec.isa.value) : '', isaFrom: rec.isa ? rec.isa.month : '' } }
    : { id: 'locked', slots: { date: saved && saved.lockedOn ? saved.lockedOn : '' } };
  return { fields, errors: c.errors, ok: c.ok, run: c.run, status: t ? t.status : 'off', reason: t && t.status === 'failed' ? t.reason || null : null, result, patch: p ? p.patch : {}, kept: kept || null, same, from };
}

// ---- the three levers (research/v7/answer-D.md 3.5–3.7, 3.9; road-to-7.md step 7) -----------------------------------------

export const LEVER_KINDS = Object.freeze(['spendMore', 'work', 'fall']);

/**
 * What the screen draws for the levers on "Does it last?": one entry per lever — its status ('off', 'working', 'invalid',
 * 'failed', 'done'), and when done its lines (ids into copy/lasts.js levers.lines, with slots) — and, on a locked plan with a
 * document, the ONE comparison line (3.9): the document's figure, today's, the same plan on a different day; never a
 * suggestion to unlock. `levers` is state.lasts.levers; `verdict` today's run in words (verdictOf); `documentVerdict` the
 * document's; `workDraft` the work lever's boxes as typed.
 */
export function leverViews(levers, { verdict = null, documentVerdict = null, lockedOn = null, workDraft = null } = {}) {
  const L = levers && typeof levers === 'object' ? levers : {};
  const baseChance = verdict && verdict.ok ? chancePct(verdict.chancePct).replace(/%$/, '') : null;
  const out = {};
  for (const kind of LEVER_KINDS) {
    const x = L[kind];
    if (!x) { out[kind] = { status: 'off', lines: [], problem: null, reason: null }; continue; }
    if (x.status !== 'done' || !x.result) { out[kind] = { status: x.status, lines: [], problem: x.status === 'invalid' ? x.reason : null, reason: x.status === 'failed' ? x.reason : null }; continue; }
    out[kind] = { status: 'done', lines: leverLines(kind, x.result, baseChance), problem: null, reason: null, runs: x.result.runs };
  }
  const anyDone = LEVER_KINDS.some((k) => out[k].status === 'done');
  const compare = anyDone && documentVerdict && documentVerdict.ok && baseChance !== null
    ? { id: 'locked', slots: { date: lockedOn || '', docChance: chancePct(documentVerdict.chancePct).replace(/%$/, ''), chance: baseChance } }
    : null;
  return { ...out, compare, workDraft: workDraft || { yearly: '', years: '' } };
}

const chanceOf = (a) => (a ? chancePct(a.chancePct).replace(/%$/, '') : '');
const lastedWordsOf = (a) => (a ? futuresOutOfTen(a.share).words : '');

/** One lever's result (lastsRun.js runLever) in lines: ids into copy/lasts.js levers.lines, with slots. */
export function leverLines(kind, r, baseChance) {
  if (!r || typeof r !== 'object') return [];
  const lines = [];
  if (!r.ok) {
    lines.push({ id: r.reason === 'unaffordable' ? 'unaffordable' : 'leverNo', slots: {} });
    return lines;
  }
  if (kind === 'spendMore') {
    if (r.evenHalf) lines.push({ id: 'spendMore.evenHalf', slots: { baseChance: chanceOf(r.base) } });
    else if (r.capped) lines.push({ id: 'spendMore.capped', slots: { perMonth: pounds(r.perMonth), chance: chanceOf(r.at), typical: pounds(r.at.typicalLeft) } });
    else if (r.perMonth > 0) lines.push({ id: 'spendMore.more', slots: { perMonth: pounds(r.perMonth), chance: chanceOf(r.at), typical: pounds(r.at.typicalLeft), baseChance: chanceOf(r.base) } });
    else if (r.perMonth < 0) lines.push({ id: 'spendMore.less', slots: { perMonth: pounds(-r.perMonth), chance: chanceOf(r.at), baseChance: chanceOf(r.base) } });
    else lines.push({ id: r.base && r.base.lasts ? 'spendMore.none' : 'spendMore.noneShort', slots: { baseChance: chanceOf(r.base) } });
    lines.push({ id: 'runs', slots: { runs: String(r.runs), s: r.runs === 1 ? '' : 's' } });
    return lines;
  }
  if (kind === 'work') {
    lines.push({ id: 'work.line', slots: { yearly: pounds(r.yearly), years: String(r.years), s: r.years === 1 ? '' : 's', words: lastedWordsOf(r.at), chance: chanceOf(r.at), typical: pounds(r.at.typicalLeft), baseChance: baseChance || '' } });
    lines.push({ id: 'work.how', slots: { years: String(r.years), s: r.years === 1 ? '' : 's' } });
    return lines;
  }
  lines.push({ id: 'fall.line', slots: { potBefore: pounds(r.potBefore), potAfter: pounds(r.potAfter), words: lastedWordsOf(r.at), chance: chanceOf(r.at), typical: pounds(r.at.typicalLeft), baseChance: baseChance || '' } });
  lines.push({ id: 'fall.how', slots: {} });
  // 7.9.0: the larger fall, at the start of drawing, is one of the bad years tried below
  lines.push({ id: 'fall.bad', slots: {} });
  return lines;
}
