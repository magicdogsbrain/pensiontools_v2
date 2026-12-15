/**
 * The state (V7 build brief 4.5; step 4 brief 4.11): one plain object that survives JSON.stringify. Pure — the date comes in.
 *
 * @param {object} o
 * @param {string} o.today                'YYYY-MM-DD' — read once by effects/clock.js, never here
 * @param {'prod'|'test'} [o.build]
 * @param {object|null} [o.draft]         what draftStore kept for this tab: { c: { values, touched, asked, revealed },
 *                                        a?: { …, carriedFrom, spendHow, skipNoted }, b?, budget?, kept? }
 *
 * The state holds a draft and an answer for every question in rail/questions.js's OPEN (C now; A and B from the
 * joining-up change). A's and B's drafts also carry `carriedFrom`; their answers `detail` and `extending`.
 *
 * The budget step and "Save this as a plan" (research/v7/budget-step.md; save-as-plan.md Contract C.5):
 *   budget      null, or the household's ONE budget sheet (state/budget.js), shared by A and B. It is never an input of
 *               any answer: the figure every answer uses is draft[q].values['spend.amount'], and only "Use £X"
 *               (budget/use) ever writes the budget's total into it.
 *   draft.a/b   also `spendHow` (null | 'lines' | 'one') and `skipNoted` (the "you are skipping the budget" note has
 *               been shown) — outside `values`, so never in the checked inputs.
 *   keep        per question: the name box as typed (null = the suggestion), a problem, whether a keep is under way,
 *               and the last plan made from this question ({ id, name, where, partnerId, partnerName, separate }).
 */
import { VERSION } from '../../constants.js';
import { OPEN } from '../rail/questions.js';
import { cleanSheet } from './budget.js';
import { hasShape, stepsPath, cleanSteps, keptShapeExtras } from './shapeDraft.js';

/** The questions whose draft and answer carry the saving-years fields (carriedFrom; detail, extending). */
const SAVER = ['a', 'b'];

/**
 * A question's draft: `values` as typed; `touched` the fields that have been left; `asked` whether "Show what it
 * pays" has been pressed; `revealed` the fields that came onto the form AFTER it was last pressed (a partner's
 * boxes opened after a first answer) — they show an error only once left, until the button is pressed again.
 */
export const emptyDraft = () => ({ values: {}, touched: [], asked: false, revealed: [] });
export const emptyAnswer = () => ({ status: 'idle', inputsKey: null, result: null, before: null, progress: null, slow: false });

/**
 * A's and B's drafts also carry `carriedFrom`: null, or the question whose figures were carried in ('c' | 'a' | 'b');
 * `spendHow`: how the spending is being chosen on the spend step (null | 'lines' | 'one'); `skipNoted`: the note that
 * the budget is being skipped has been shown (it is shown once).
 */
export const emptySaverDraft = () => ({ ...emptyDraft(), carriedFrom: null, spendHow: null, skipNoted: false });

/**
 * "Keep this as a plan", per question (save-as-plan.md; road-to-7.md step 7): the name box, a problem, a keep under way, the
 * last plan made from this question, and — a couple whose partner's plan was made but not yours ('partial') — that plan's name.
 * `pending`: the stamp (ISO time, the new plan's createdAt) of an account create sent and not yet answered — kept across a
 * reload until the plan is told as made, so a retry after a lost answer finds the plan it made and never makes a second.
 */
export const emptyKeep = () => ({ name: null, problem: null, saving: false, made: null, partnerKept: null, pending: null, used: null });
/**
 * `used` (B, page memory only): what "Use these in ‘…’" last wrote onto a plan from this answer — { planId, name, line } with
 * the line the answer page says (answers/plan/useAnswer.js) — or null.
 */
export function cleanUsed(x) {
  if (!x || typeof x !== 'object' || typeof x.planId !== 'string' || !PLAN_ID.test(x.planId) || typeof x.name !== 'string' || x.name.length > NAME_MAX) return null;
  const line = x.line && typeof x.line === 'object' && typeof x.line.id === 'string' ? { id: x.line.id, slots: Object.fromEntries(Object.entries(x.line.slots && typeof x.line.slots === 'object' ? x.line.slots : {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v.slice(0, 200)])) } : null;
  return { planId: x.planId, name: x.name, line };
}
/** The plan B was opened from (draft.b.fromPlan: the rail's link on a saver's plan, draft/load), cleaned: its id, or null. */
export const cleanFromPlan = (v) => (typeof v === 'string' && PLAN_ID.test(v) ? v : null);
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
/** A keep's pending stamp, cleaned: an ISO time as the effect's clock writes it, or null. */
export const cleanPending = (v) => (typeof v === 'string' && STAMP.test(v) ? v : null);
/** Where a plan was made: the account, or this window. */
export const KEEP_WHERES = Object.freeze(['account', 'window']);
const PLAN_ID = /^[A-Za-z0-9_-]{1,64}$/;

const SPEND_HOW = ['lines', 'one'];
const NAME_MAX = 200;

/**
 * A plan made from a question, cleaned: its id, its name, where it is, (a couple) the partner's, (B) which of them is still
 * saving, and `earlier` when it was made from figures tried before the ones on screen; or null.
 */
export function cleanMade(made) {
  if (!made || typeof made !== 'object' || typeof made.id !== 'string' || !PLAN_ID.test(made.id)) return null;
  if (typeof made.name !== 'string' || !made.name || made.name.length > NAME_MAX || !KEEP_WHERES.includes(made.where)) return null;
  const out = { id: made.id, name: made.name, where: made.where, partnerId: null, partnerName: null, separate: made.separate === true };
  if (typeof made.partnerId === 'string' && PLAN_ID.test(made.partnerId) && typeof made.partnerName === 'string' && made.partnerName.length <= NAME_MAX) {
    out.partnerId = made.partnerId;
    out.partnerName = made.partnerName;
  }
  // the plan of whoever is still saving ("Am I saving enough?", saving-enough-and-check-in.md 4.3): one of the two made
  if (typeof made.saverId === 'string' && (made.saverId === out.id || made.saverId === out.partnerId)) out.saverId = made.saverId;
  // a plan an earlier press made (its answer was lost), found by a later press with other figures on screen: it holds the
  // figures tried before, and the panel says so
  if (made.earlier === true) out.earlier = true;
  return out;
}

/** What draftStore kept of one question's "keep as a plan": the name as typed, the last plan made from this window, and a create sent and not answered. */
export function keptKeep(kept, q) {
  const k = emptyKeep();
  const x = kept && typeof kept === 'object' && kept[q] && typeof kept[q] === 'object' ? kept[q] : null;
  if (!x) return k;
  if (typeof x.name === 'string' && x.name.length <= NAME_MAX) k.name = x.name;
  k.made = cleanMade(x.made);
  k.pending = cleanPending(x.pending);
  return k;
}

/**
 * A's and B's answers also carry `detail` — the detail of the result held (result.basis.detail: A 'chart' | 'all',
 * B 'answer' | 'grid') — and `extending`, true while an optional step's extra pass runs (status stays 'final').
 */
export const emptySaverAnswer = () => ({ ...emptyAnswer(), detail: null, extending: false });

/** The empty draft and answer of a question, by id. */
export const emptyDraftFor = (q) => (SAVER.includes(q) ? emptySaverDraft() : emptyDraft());
export const emptyAnswerFor = (q) => (SAVER.includes(q) ? emptySaverAnswer() : emptyAnswer());

const CARRIED = ['c', 'a', 'b', 'd'];

const RISK_LEVELS = ['cautious', 'balanced', 'adventurous'];
/**
 * The plan's own mixes that B opened from a saver's plan runs with (draft/load; answers/plan/saverInputs.js saverDraftOf):
 * the drawing and saving mixes, each { equity, bond, cash } as shares, and the levels B's risk boxes name them by. B's boxes
 * hold a level, so without these B would run at the nearest level's mix and give other figures than the plan's. null for
 * anything else.
 */
export function cleanPlanMix(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const mixOf = (m) => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    const out = {};
    for (const k of ['equity', 'bond', 'cash']) {
      const v = m[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) return null;
      out[k] = v;
    }
    return out;
  };
  if (!RISK_LEVELS.includes(x.risk) || !RISK_LEVELS.includes(x.savingRisk)) return null;
  // (7.22.0) the plan's own "Start moving N years before you stop", 0 to 15 whole years, when it chose one
  if (x.slideYears !== undefined && !(Number.isInteger(x.slideYears) && x.slideYears >= 0 && x.slideYears <= 15)) return null;
  const slide = x.slideYears !== undefined ? { slideYears: x.slideYears } : {};
  // (step F2) a plan read as kept (its levels exactly) that takes every pound taxed: the levels and that fact, no mixes
  if (x.mix === undefined && x.savingMix === undefined) return x.taxFreeTaken === true || slide.slideYears !== undefined ? { risk: x.risk, savingRisk: x.savingRisk, ...(x.taxFreeTaken === true ? { taxFreeTaken: true } : {}), ...slide } : null;
  const mix = mixOf(x.mix), savingMix = mixOf(x.savingMix);
  if (!mix || !savingMix) return null;
  return { risk: x.risk, savingRisk: x.savingRisk, mix, savingMix, ...(x.taxFreeTaken === true ? { taxFreeTaken: true } : {}), ...slide };   // (step F2) the plan's access method
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/**
 * The person's fact of money taken from a pension flexibly that B opened from a saving plan carries (draft/load;
 * services/FlexibleAccess.js): { since: 'YYYY-MM', fromPlanId } — so "Keep this as a plan" puts it on the plan it makes, as a
 * close carries it. null for anything else.
 */
export function cleanFlexibleAccess(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.since !== 'string' || !MONTH.test(x.since)) return null;
  return { since: x.since, fromPlanId: typeof x.fromPlanId === 'string' && x.fromPlanId && x.fromPlanId.length <= 200 ? x.fromPlanId : null };
}

/** What draftStore kept for one question, cleaned: only text or yes/no values (and the spending shape's list of steps), string lists, booleans. */
export function keptDraft(kept, q) {
  const d = emptyDraftFor(q);
  const k = kept && typeof kept === 'object' && kept[q] && typeof kept[q] === 'object' ? kept[q] : null;
  if (!k) return d;
  if (k.values && typeof k.values === 'object') {
    for (const [path, v] of Object.entries(k.values)) {
      if (typeof v === 'string' || typeof v === 'boolean') d.values[path] = v;
      else if (hasShape(q) && path === stepsPath(q)) {
        // the spending shape's later steps: one list of steps, each its boxes as typed (state/shapeDraft.js)
        const steps = cleanSteps(q, v);
        if (steps && steps.length) d.values[path] = steps;
      }
    }
  }
  if (Array.isArray(k.touched)) d.touched = k.touched.filter((p) => typeof p === 'string');
  d.asked = k.asked === true;
  if (Array.isArray(k.revealed)) d.revealed = k.revealed.filter((p) => typeof p === 'string');
  if ('carriedFrom' in d) d.carriedFrom = CARRIED.includes(k.carriedFrom) ? k.carriedFrom : null;
  // C's draft holds it only once figures were carried in from A or B (state/reduce.js carried)
  else if (q === 'c' && 'carriedFrom' in k) d.carriedFrom = ['a', 'b'].includes(k.carriedFrom) ? k.carriedFrom : null;
  if ('spendHow' in d) { d.spendHow = SPEND_HOW.includes(k.spendHow) ? k.spendHow : null; d.skipNoted = k.skipNoted === true; }
  // the spending shape's Undo ("Put back my steps by age"), its line and the figure its steps were set against
  Object.assign(d, keptShapeExtras(q, k));
  // B opened from a saver's plan: the plan's own mixes, so a reload gives the same figures
  const planMix = q === 'b' ? cleanPlanMix(k.planMix) : null;
  if (planMix) d.planMix = planMix;
  // ... and the person's fact of money taken flexibly, which a plan kept from the answer carries
  const fa = q === 'b' ? cleanFlexibleAccess(k.flexibleAccess) : null;
  if (fa) d.flexibleAccess = fa;
  // ... and that plan's id: "Use these in ‘…’" writes the answer's saving figures back onto it
  const from = q === 'b' ? cleanFromPlan(k.fromPlan) : null;
  if (from) d.fromPlan = from;
  return d;
}

export function initialState({ today, build = 'prod', draft = null } = {}) {
  if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('initialState needs today as YYYY-MM-DD');
  const drafts = {};
  const answers = {};
  const keep = {};
  const kept = draft && typeof draft === 'object' ? draft.kept : null;
  for (const q of OPEN) { drafts[q] = keptDraft(draft, q); answers[q] = emptyAnswerFor(q); keep[q] = keptKeep(kept, q); }
  return {
    route:   { screen: 'front', q: null, step: null, planId: null, focus: null },
    env:     { today, build: build === 'test' ? 'test' : 'prod', appVersion: VERSION, historyEnd: null },
    session: { kind: 'none', email: null, signingOut: false },   // who is signed in; 'none' until a plan page asks (your-plan.md 4.3)
    plan:    null,                                   // reserved (architecture.md 3.2)
    plans:   null,                                   // the saved plans in page memory only, or null: { status, source, readAt, list }
    draft:   { ...drafts, plan: keptPlanDraft(draft) },   // `plan`: what was typed into a saved plan's editing step (editing-in-v7.md 4)
    answers,
    budget:  cleanSheet(draft && typeof draft === 'object' ? draft.budget : null),
    keep,
    lasts:   emptyLasts(),                           // "Does it last?": the one test's result for ONE plan, page memory only (editing-in-v7.md 10)
    ways:    emptyWays(),                            // "How the money is taken": the nine ways on ONE plan, page memory only (way-and-mix.md 2)
    mix:     emptyMix(),                             // "The mix": the tries and the comparison on ONE plan, page memory only (way-and-mix.md 3)
    household: emptyHousehold(),                     // "Your household": the pooled run, the survivor and care questions on ONE pair, page memory only (road-to-7.md step 9)
    move:    emptyMove(),                            // "Moving to your plan's mix": the one run on the held mix for ONE plan, and the index the watch reads, page memory only (step 10)
    saver:   emptySaver(),                           // "What you pay in": the plan's verdict — question B on its own figures — for ONE plan, page memory only (saving-enough-and-check-in.md 4.4)
    checkIn: emptyCheckIn(),                         // "Check in": the answer of the check-in just written, for ONE plan, page memory only (saving-enough-and-check-in.md 5.5)
    keepTest: emptyKeepTest(),                       // "Test what you keep against your plan" (7.7.0): the re-test for ONE plan, page memory only
    stressPanel: emptyStressPanel(),                 // "Try the bad years" (7.9.0): the rows tried on ONE plan, page memory only
    stressStrip: emptyStressStrip(),                 // … and under C's or D's answer: the rows for ONE final answer, page memory only
    review:  emptyReview(),                          // "Your review" (7.10.0): the run of ONE plan's review, made on a press, page memory only
    ui:      { railOpen: false, open: [], online: true, leaving: null, leaveProblem: null, saving: null, saveProblem: null, toast: null, ...emptyShellUi() }
  };
}

/**
 * The shell's own slices of `ui` (road-to-7.md step 11), page memory only:
 *   action    the plan menu's box or confirm open on a row: { planId, kind: 'rename' | 'copy' | 'delete', step, text } or null
 *   download  the last "Download this plan" asked for: { planId, n } (n counts, so the effect sees each press) or null
 *   guest     the visitor's meter: { minutes, usedUp, nag: { level, left } | null }
 *   bringIn   "Bring in what you built without an account?": { count, busy } or null
 *   account   the account page: the form shown, what is under way, the last problem and note, the delete's confirm step, the deletion
 *   profile   the account's settings document as read: { lastSeenVersion } or null
 *   news      What's new: the pop-up's entries, the page's data, the version marked seen
 *   several   "Delete several" (6.59.0): null, or { ticked: [plan ids], confirm, step? } — the ticks on the rows, the one confirm
 *             open, and (step 2) the second confirm a locked plan among them needs
 *   severalDone what the last "Delete several" did: { deleted: [{ id, name, example? }], refused: [{ id, name, problem, example? }] } or null
 *   upToDate  "Bring your plans up to date" (7.25.0): null, or { busy, downloaded, downloadFailed, readFailed, result, count } —
 *             the press under way, the file saved, and (after the press) what it did, kept until "Carry on"
 */
export const emptyAccount = () => ({ mode: 'signIn', busy: null, problem: null, note: null, confirm: null, deleted: null });
export const emptyGuest = () => ({ minutes: 0, usedUp: false, nag: null });
export const emptyNews = () => ({ popup: null, page: null, seen: null });
export const emptyShellUi = () => ({ action: null, download: null, guest: emptyGuest(), bringIn: null, account: emptyAccount(), profile: null, news: emptyNews(), assumptions: null, several: null, severalDone: null, upToDate: null });
export const ACCOUNT_MODES = Object.freeze(['signIn', 'signUp', 'reset']);
export const ACCOUNT_ASKS = Object.freeze(['signIn', 'signUp', 'google', 'reset', 'verifyCheck', 'verifySend', 'download', 'delete', 'signOut']);
export const PLAN_ACTION_KINDS = Object.freeze(['rename', 'copy', 'delete', 'close']);
export const PLAN_ACTION_OPS = Object.freeze(['renamed', 'copied', 'copiedLocked', 'main', 'deleted', 'opened', 'example', 'brought', 'closed', 'closedWorking']);

/**
 * Nothing of "Moving to your plan's mix" held (holdings-and-move.md §3.3, §3.7): `key` is lasts.js runKeyOf of the plan the one run on
 * the held mix is for; `status` 'idle' | 'working' | 'done' | 'failed'; `result` moveRun.js runHeld's; `index` the equity index the
 * effect fetched for the rotation watch ({ level, ath, asOf, symbol, athDate }, or null) — page data, not a plan's, so it outlives the plans.
 */
export const emptyMove = () => ({ key: null, status: 'idle', result: null, ms: null, reason: null, index: null });

/**
 * Nothing of "Test what you keep against your plan" held (7.7.0): `key` is lasts.js runKeyOf of the plan the re-test is for, `planId` its id;
 * `status` 'idle' | 'working' | 'done' | 'failed'; `result` keepRun.js runKeepRetest's; `progress` { done, total } while working.
 */
export const emptyKeepTest = () => ({ key: null, planId: null, status: 'idle', result: null, reason: null, progress: null });
const KEEP_TEST_STATUS = ['idle', 'working', 'done', 'failed'];
/** The re-test's slice, cleaned (state/replace may draw one); a state without it is empty. */
export function cleanKeepTest(x) {
  if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !x.key) return emptyKeepTest();
  const status = KEEP_TEST_STATUS.includes(x.status) ? x.status : 'idle';
  return { key: x.key, planId: typeof x.planId === 'string' && x.planId ? x.planId : null, status, result: status === 'done' && x.result && typeof x.result === 'object' ? x.result : null, reason: status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null, progress: null };
}

/**
 * Nothing of "Try the bad years" held (7.9.0): `key` is stressPanel.stressKeyOf of the plan the rows are for, `planId` its id;
 * `status` 'idle' | 'working' | 'done' | 'failed'; `order` the rows asked for, in the order they run; `rows` each row's result by
 * id (stressPanelRun.runStressRow's, each carrying its own key); `reason` 'noWorker' when no worker could start.
 */
export const emptyStressPanel = () => ({ key: null, planId: null, status: 'idle', order: [], rows: {}, reason: null });

/**
 * Nothing of "Your review" run (7.10.0; answers/plan/review.js): `key` is review.reviewRunKeyOf of the plan and the inputs the
 * rows were run on, `planId` its id; `status` as the panel's; `order` the rows ('asPlanned', 'whole', 'today'); `rows` each
 * result by id; `pots` the pots entered that 'today' runs from (or null); `reason` 'noWorker' when no worker could start.
 */
export const REVIEW_ROWS = Object.freeze(['asPlanned', 'whole', 'today']);
export const emptyReview = () => ({ key: null, planId: null, status: 'idle', order: [], rows: {}, pots: null, reason: null });
/** The pots a 'today' run is worked out from: three amounts of £0 or more, else null. */
export const cleanReviewPots = (p) => (p && typeof p === 'object' && ['pension', 'isa', 'other'].every((k) => Number.isFinite(p[k]) && p[k] >= 0) ? { pension: p.pension, isa: p.isa, other: p.other } : null);
/** The review's slice, cleaned (state/replace may draw one); a state without it is empty. */
export function cleanReview(x) {
  if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !x.key) return emptyReview();
  const status = ['idle', 'working', 'done', 'failed'].includes(x.status) ? x.status : 'idle';
  const order = Array.isArray(x.order) ? x.order.filter((id) => REVIEW_ROWS.includes(id)) : [];
  const rows = {};
  if (x.rows && typeof x.rows === 'object' && !Array.isArray(x.rows)) for (const [id, r] of Object.entries(x.rows)) if (REVIEW_ROWS.includes(id) && r && typeof r === 'object') rows[id] = r;
  return { key: x.key, planId: typeof x.planId === 'string' && x.planId ? x.planId : null, status, order, rows, pots: cleanReviewPots(x.pots), reason: status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}
const STRESS_STATUS = ['idle', 'working', 'done', 'failed'];
/** The panel's slice, cleaned (state/replace may draw one); a state without it is empty. */
export function cleanStressPanel(x) {
  if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !x.key) return emptyStressPanel();
  const status = STRESS_STATUS.includes(x.status) ? x.status : 'idle';
  const order = Array.isArray(x.order) ? x.order.filter((id) => typeof id === 'string' && id) : [];
  const rows = {};
  if (x.rows && typeof x.rows === 'object' && !Array.isArray(x.rows)) for (const [id, r] of Object.entries(x.rows)) if (r && typeof r === 'object') rows[id] = r;
  return { key: x.key, planId: typeof x.planId === 'string' && x.planId ? x.planId : null, status, order, rows, reason: status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}

/**
 * Nothing of "Try the bad years" under an answer held (7.9.0): `q` 'c' | 'd', `key` the answer's inputsKey the rows are for;
 * `status` 'idle' | 'working' | 'done' | 'failed'; `result` shared/stressStrip.js runStressStrip's; `reason` 'noWorker'.
 */
export const emptyStressStrip = () => ({ q: null, key: null, status: 'idle', result: null, reason: null });
/** The strip's slice, cleaned (state/replace may draw one); a state without it is empty. */
export function cleanStressStrip(x) {
  if (!x || typeof x !== 'object' || (x.q !== 'c' && x.q !== 'd') || typeof x.key !== 'string' || !x.key) return emptyStressStrip();
  const status = STRESS_STATUS.includes(x.status) ? x.status : 'idle';
  return { q: x.q, key: x.key, status, result: status === 'done' && x.result && typeof x.result === 'object' && Array.isArray(x.result.rows) ? x.result : null, reason: status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}

/**
 * Nothing of the plan's verdict held (research/saving-enough-and-check-in.md 4.1, 4.4): `key` is saverInputs.js saverRunKey of
 * the plan's figures the run is for; `status` 'idle' | 'working' | 'final' | 'failed'; `result` question B's answer
 * on those figures (1,000 futures, src/reading/runs.js SAVER_RUN: no first figure, lead4.md R6). An older result stays
 * (greyed) while a new one is worked out.
 */
export const emptySaver = () => ({ key: null, status: 'idle', result: null, reason: null });
const SAVER_STATUS = ['idle', 'working', 'final', 'failed'];

/**
 * Nothing of a check-in's answer held (research/saving-enough-and-check-in.md 5.5): `planId` and `date` name the check-in
 * just written; `result` is question B's answer on its figures, drawn under it as the result. The check-in itself keeps a
 * small frozen reading (answers/plan/checkIn.js); this is the full answer, in page memory only, until the page moves on.
 */
export const emptyCheckIn = () => ({ planId: null, date: null, result: null });
/** The check-in's slice, cleaned (state/replace may draw one); a state without it is empty. */
export function cleanCheckIn(x) {
  if (!x || typeof x !== 'object' || typeof x.planId !== 'string' || !x.planId || typeof x.date !== 'string') return emptyCheckIn();
  return { planId: x.planId, date: x.date, result: x.result && typeof x.result === 'object' ? x.result : null };
}
/** The verdict's slice, cleaned (state/replace may draw one); a state without it is empty. */
export function cleanSaver(x) {
  if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !x.key) return emptySaver();
  const status = SAVER_STATUS.includes(x.status) ? x.status : 'idle';
  return { key: x.key, status, result: x.result && typeof x.result === 'object' ? x.result : null, reason: status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}
const MOVE_STATUS = ['idle', 'working', 'done', 'failed'];
/** The index figures, cleaned (state/replace may draw them): two positive numbers and the day. */
export function cleanIndex(x) {
  if (!x || typeof x !== 'object' || !(+x.level > 0) || !(+x.ath > 0)) return null;
  return { level: +x.level, ath: +x.ath, asOf: typeof x.asOf === 'string' ? x.asOf : null, symbol: typeof x.symbol === 'string' ? x.symbol : null, athDate: typeof x.athDate === 'string' ? x.athDate : null };
}
/** The move's slice, cleaned. */
export function cleanMove(x) {
  if (!x || typeof x !== 'object') return emptyMove();
  const status = MOVE_STATUS.includes(x.status) ? x.status : 'idle';
  const key = typeof x.key === 'string' && x.key ? x.key : null;
  const st = key ? status : 'idle';
  return { key, status: st, result: st === 'done' && x.result && typeof x.result === 'object' ? x.result : null, ms: st === 'done' && Number.isFinite(x.ms) ? x.ms : null, reason: st === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null, index: cleanIndex(x.index) };
}

/**
 * Nothing of "Your household" held (road-to-7.md step 9): `key` is household.js pairKeyOf of the two plans a result is for;
 * `limit` the split's limit the run was asked with (null: none); `survivor` and `care` each { status: 'working' | 'done' |
 * 'failed', boxes, result, ms, reason } or null; `pick` the confirm shown ('split' | 'link' | 'unlink' | 'share' | 'separate') or null.
 */
export const emptyHousehold = () => ({ key: null, status: 'idle', limit: null, need: null, reason: null, result: null, progress: null, ms: null, survivor: null, care: null, pick: null });
/** The couple's after-tax need a year an action or a replaced state carries: a positive number, or null for the two plans' own. */
export const cleanNeed = (v) => (Number.isFinite(v) && v > 0 ? v : null);
export const HH_PICKS = Object.freeze(['split', 'link', 'unlink', 'share', 'separate']);
const HH_STATUS = ['working', 'done', 'failed'];
/** A survivor's or care's entry, cleaned (state/replace may draw one). */
export function cleanHouseholdTry(x) {
  if (!x || typeof x !== 'object' || !HH_STATUS.includes(x.status) || !x.boxes || typeof x.boxes !== 'object') return null;
  return { status: x.status, boxes: x.boxes, result: x.status === 'done' && x.result && typeof x.result === 'object' ? x.result : null, ms: Number.isFinite(x.ms) ? x.ms : null, reason: x.status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}

/**
 * No run of "Does it last?" held: `key` is lasts.js runKeyOf of the plan a result (or a run under way) is for. `tried`
 * (way-and-mix.md 4): the one try of a change held — { status: 'working' | 'done' | 'failed', boxes, result, ms, reason } —
 * or null; `kept`: the copy "Keep as a separate plan" made from it — { id, name, where } — or null.
 */
export const emptyLasts = () => ({ key: null, status: 'idle', reason: null, result: null, progress: null, slow: false, levers: {}, workDraft: { yearly: '', years: '' }, tried: null, kept: null });
/**
 * Nothing of "The mix" held (way-and-mix.md 3.2): `key` as lasts'; `tries` by kind ('sleeve', 'tent'): { status: 'working' |
 * 'done' | 'failed', result, ms, reason }; `compare`: { status: 'idle' | 'working' | 'done' | 'failed', result, ms, progress,
 * reason }; `pick`: the cell "Use this mix" is asked about ({ key, tent }) or null.
 */
export const emptyMix = () => ({ key: null, tries: {}, compare: { status: 'idle', result: null, ms: null, progress: null, reason: null }, pick: null });
export const MIX_TRY_KINDS = Object.freeze(['sleeve', 'tent']);
export const MIX_CELL_KEYS = Object.freeze(['own', 'cautious', 'balanced', 'adventurous']);
const MIX_STATUS = ['working', 'done', 'failed'];
/** A mix try's entry, cleaned (state/replace may draw one). */
export function cleanMixTry(x) {
  if (!x || typeof x !== 'object' || !MIX_STATUS.includes(x.status)) return null;
  return { status: x.status, result: x.status === 'done' && x.result && typeof x.result === 'object' ? x.result : null, ms: Number.isFinite(x.ms) ? x.ms : null, reason: x.status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}
/** A cell of the comparison, cleaned: a known row and the tent as yes or no. */
export const cleanCell = (c) => (c && typeof c === 'object' && MIX_CELL_KEYS.includes(c.key) ? { key: c.key, tent: c.tent === true } : null);
/** A tried change's entry, cleaned (way-and-mix.md 4). */
export function cleanTriedChange(x) {
  if (!x || typeof x !== 'object' || !MIX_STATUS.includes(x.status) || !x.boxes || typeof x.boxes !== 'object') return null;
  return { status: x.status, boxes: x.boxes, result: x.status === 'done' && x.result && typeof x.result === 'object' ? x.result : null, ms: Number.isFinite(x.ms) ? x.ms : null, reason: x.status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}
/** The copy a try was kept as, cleaned: an id, a name and where (as cleanMade). */
export function cleanKept(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !PLAN_ID.test(x.id) || typeof x.name !== 'string' || !x.name || x.name.length > NAME_MAX || !KEEP_WHERES.includes(x.where)) return null;
  return { id: x.id, name: x.name, where: x.where };
}
/**
 * No run of the nine ways held (way-and-mix.md 2.2): `key` as lasts'; `result` waysRun.js runWays's; `ran` { runs, ms } the cost
 * said on screen; `open` the way whose card is open (null: the plan's own); `dials` text typed by way and key; `tried` by way:
 * { status: 'working' | 'done' | 'failed', values, result, reason, ms } for the one way tried on its dials; `rankBy` the table's order.
 */
export const emptyWays = () => ({ key: null, status: 'idle', reason: null, result: null, progress: null, slow: false, ran: null, open: null, dials: {}, tried: {}, rankBy: 'lasts' });
const TRY_STATUS = ['working', 'done', 'failed'];
/** A tried way's entry, cleaned (state/replace may draw one). */
export function cleanTried(x) {
  if (!x || typeof x !== 'object' || !TRY_STATUS.includes(x.status)) return null;
  return { status: x.status, values: x.values && typeof x.values === 'object' ? x.values : {}, result: x.status === 'done' && x.result && typeof x.result === 'object' ? x.result : null, reason: x.status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null, ms: Number.isFinite(x.ms) ? x.ms : null };
}
/** The three levers of "Does it last?" (road-to-7.md step 7), and what a lever's entry may be. */
export const LEVER_KINDS = Object.freeze(['spendMore', 'work', 'fall']);
const LEVER_STATUS = ['open', 'working', 'done', 'failed', 'invalid'];
/** A lever's entry, cleaned (the draft store never keeps it; state/replace may draw one). */
export function cleanLever(x) {
  if (!x || typeof x !== 'object' || !LEVER_STATUS.includes(x.status)) return null;
  const lever = x.lever && typeof x.lever === 'object' && LEVER_KINDS.includes(x.lever.kind) ? x.lever : null;
  if (!lever) return null;
  return { status: x.status, lever, result: x.status === 'done' && x.result && typeof x.result === 'object' ? x.result : null, reason: x.status === 'failed' && x.reason === 'noWorker' ? 'noWorker' : null };
}

/** An empty plan draft: no plan, nothing typed. */
export const emptyPlanDraft = () => ({ id: null, values: {}, touched: [], asked: false });
/** The plan draft a tab kept (draftStore cleans it): the plan's id, text or choices by path, the boxes left, asked. */
export function keptPlanDraft(draft) {
  const k = draft && typeof draft === 'object' && draft.plan && typeof draft.plan === 'object' ? draft.plan : null;
  if (!k || typeof k.id !== 'string' || !k.id) return emptyPlanDraft();
  const values = {};
  if (k.values && typeof k.values === 'object' && !Array.isArray(k.values)) for (const [p, v] of Object.entries(k.values)) if (typeof v === 'string') values[p] = v;
  return { id: k.id, values, touched: Array.isArray(k.touched) ? k.touched.filter((p) => typeof p === 'string') : [], asked: k.asked === true };
}

/** The session states the plan source reports (your-plan.md 1.1 "States"). */
export const SESSION_KINDS = Object.freeze(['none', 'checking', 'in', 'unverified', 'nobody', 'failed']);
export const emptyPlans = () => null;
