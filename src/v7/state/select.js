/**
 * Pure readers of the state (V7 build brief 4.5; step 4 brief 4.11). Screens may call these; they do no money arithmetic.
 *
 *   parsedDraft(state, q)   → parseDraft(schema, state.draft[q].values, state.env)
 *   currentKey(state, q)    → the key of what is typed now, or null when it does not parse
 *   isCurrent(state, q)     → the stored answer was worked out from what is typed now
 *   errorsToShow(state, q)  → { [path]: messageId } for fields that have been left, or all once asked — except the
 *                              fields that came onto the form after the ask, until they are left too
 *   appliedPaths(state, q)  → the paths of the fields that apply to what is typed now
 *   stepStates(state, q)    → [ { id, state: 'current' | 'done' | 'open' } ] for the rail
 *   needsRun(state, q)      → the runner should work out an answer (rules 1 and 2 of brief 4.10; step 4 4.11)
 *   wantedDetail(state, q)  → the detail the runner should ask for (A and B; null for C)
 *   isRetired(state, q)     → the draft of A or B describes someone who has stopped: the retired view
 *   retiredBoth(state, q)   → that retired view is for a couple who have both stopped (couples-different-years.md 2.2)
 *   readyMark(state)        → { ready: '1' | '0', answer: 'none' | 'first' | 'final' | 'partial' } for #app (brief 4.9, 4.13)
 *
 * The budget step and "Save this as a plan" (research/v7/budget-step.md; save-as-plan.md Contract C.2, C.5):
 *   figureInUse(state, q)   → the one figure A's or B's answer uses, £ a month (the amount typed, or the level's
 *                              figure), or null. Read from the draft only — never from the budget.
 *   budgetOf(state, q)      → the household's budget sheet, checked (src/answers/keep/budgetSheet.js)
 *   budgetView(state, q)    → what the sheet draws: the rows by heading, the one-off costs, the totals, the guide levels
 *   spendView(state, q)     → the spend step and the answer's spending line: how it is being chosen, the skip note, the
 *                              figure in use against the budget's total ("your budget now adds up to …")
 *   skipNoteDue(state, q)   → the "you are skipping the budget" note is due (shown once)
 *   spendDone(state, q)     → the spend step has what it needs
 *   budgetAgainstC(state)   → C's line "your budget adds up to … this gives £X a month less", or null
 *   keepView(state, q)      → the "Keep this as a plan" panel: whether the answer can be kept, why not, the name, the plan made
 *   lockedPlanInAccount(state) → a locked plan is among the plans read (D keeps a separate plan then), or null until read
 *
 * Couples who stop work in different years (research/v7/couples-different-years.md 2, 3.1), from what each field shows
 * (flat values: the text typed, else the checked value, else the plain default — formView's `shown`):
 *   offeredOptions(q, field, values) → the options a choice offers on screen: only those that fit, and whatever is chosen
 *   choiceAsked(q, field, values, checked)  → false for a choice whose one fitting option is what not answering it means,
 *                                      and for "How your savings grow" while there is no money in savings (6.22.0)
 *   stopsApart(values)               → the partner's stop is their own ("They already have", an age, "show me ages")
 *   askedAboutValues(values)         → who A's and B's answer is about: 'you', or 'partner' after "I've already stopped"
 *   askedAboutOf(state, q)           → the same, from what is typed in question q
 *   payLineOf(state, q, values)      → the pay line: null when it does not apply, else { open, covers }
 *   fieldApplies(field, values)      → validate.js's one rule (a `when` list is "one of"; `whenNot` hides), for the
 *                                      components, which read rules only through this file
 *
 * What goes into a pension each month, whichever way it is said (6.46.0: one figure, two parts, or a share of pay):
 *   payInParts(p)                    → schemaParts.js's one reader, exported on for the components and the rail
 *   payInTypedOf(values, who)        → the total as typed on a form, from flat values, or null while a box it needs is blank
 *   shareLandsOf(values, who)        → a share of pay as typed: what lands from the person and the employer, or null
 *   splitLandsOf(values, who)        → (7.12.0) your part and your employer's in pounds as typed: what lands from each and
 *                                      in all (a take-home figure × 1.25), or null while a box is blank
 */
import { shownOf } from '../../answers/shared/shown.js';
import { SCHEMA_C } from '../../answers/c/schema.js';
import { SCHEMA_A } from '../../answers/a/schema.js';
import { SCHEMA_B } from '../../answers/b/schema.js';
import { SCHEMA_D } from '../../answers/d/schema.js';
import { parseDraft, fieldsThatApply, nest, applies } from '../../answers/shared/validate.js';
import { alreadyStopped, askedAbout, payCoversOf, savingsGrowthAsked, payInParts } from '../../answers/shared/schemaParts.js';
import { inputsKey } from './inputsKey.js';
import { BUILT, OPEN } from '../rail/questions.js';
import { emptyKeep } from './initial.js';
import { openingView } from '../../services/ViewChoice.js';
import { spendLevelAMonth } from '../../answers/shared/schemaParts.js';
import { HEADINGS, checkSheet, hasBudget, guideLevels, whereAgainstLevels, figureAgainstBudget, carefulAgainstBudget, nextLineId, nextOneOffId } from '../../answers/keep/budgetSheet.js';
import { keepable, keptLengthOf } from '../../answers/keep/planSeed.js';
import { suggestedPlanName, checkPlanName, withDuplicateSuffix, cleanName } from '../../answers/shared/planName.js';
/** The plan name's check (empty, too long), for the reducer's Rename (road-to-7.md step 11). */
export { checkPlanName };
import { hasShape, SHAPE_BASE, SHAPE_UNIT, thenPath, fallsPath, stepsPath, stepBox, stepsOf, typedShape, isShapePath } from './shapeDraft.js';
/** The spending shape's draft readers, for the components (which read the state only through this file). */
export { typedShape, isShapePath, stepsOf as shapeStepsOf } from './shapeDraft.js';
import { yearFigures, shownShare } from './shapeModel.js';
import { takeReading as cTakeReading } from './pictures.js';
import { money } from '../../answers/shared/format.js';
import { saverBlockOf, payInSharesOf, middleNoBuyLineOf } from './saverBlock.js';
import { payInWithinReach } from '../../answers/shared/shown.js';
/** The one reader of a pay-in, every kind (schemaParts.js), for the components and the rail, which read it only through this file. */
export { payInParts };

/**
 * Whether C's answer says you have stopped and your partner stops later (state/carry.js): the reading C's "What next?" draws
 * its words from, the same one the carry picks its map with, so the two cannot disagree.
 */
export { cAnswerYouStopped } from './carry.js';
// the first visit's pictures and controls (7.5.0): each figure one the answer already gave (state/pictures.js)
export { LIFE_EXAMPLE, lifeStages, roundTop, answerSlider, answerTiles, tilesKey, potPicture, takeReading, takeTried, takesSome } from './pictures.js';

/** The input list of each question. A question's draft is in the state only while it is open (rail/questions.js OPEN). */
export const SCHEMAS = { c: SCHEMA_C, a: SCHEMA_A, b: SCHEMA_B, d: SCHEMA_D };

/**
 * The detail each step of A and B shows (conflict 43). The answer step is worked out at its default detail by C's two
 * passes; an optional step that needs more asks for one more pass (answer/extend). C has no details.
 */
export const STEP_DETAIL = Object.freeze({ a: Object.freeze({ answer: 'chart', ages: 'all' }), b: Object.freeze({ answer: 'answer', choices: 'grid' }) });
/** The details in order, least first: a result at a later detail holds everything an earlier one does. */
export const DETAIL_ORDER = Object.freeze({ a: Object.freeze(['chart', 'all']), b: Object.freeze(['answer', 'grid']) });

const rankOf = (q, detail) => (DETAIL_ORDER[q] ? DETAIL_ORDER[q].indexOf(detail) : -1);

const NOTHING = Object.freeze({ ok: false, inputs: null, errors: {}, usedDefault: [], values: {} });

// parseDraft is asked for many times per draw with the same values object (the reducer never changes one in
// place), so the last reading for each is remembered. Same input → same output; nothing outside can tell.
const remembered = new WeakMap();

export function parsedDraft(state, q) {
  const schema = SCHEMAS[q];
  const draft = state && state.draft && state.draft[q];
  if (!schema || !draft || !draft.values) return NOTHING;
  const hit = remembered.get(draft.values);
  if (hit && hit.today === state.env.today) return hit.parsed;
  const parsed = parseDraft(schema, draft.values, state.env);
  remembered.set(draft.values, { today: state.env.today, parsed });
  return parsed;
}

/**
 * B opened from a saver's plan (draft/load with the plan's mixes: answers/plan/saverInputs.js saverDraftOf): the plan's
 * own mixes { mix, savingMix } that B runs with, while B's risk boxes still name the levels they were loaded with; null
 * otherwise (no such draft, or a risk box changed), and B runs at its boxes' levels.
 */
export function planMixOf(state, q) {
  const pm = state && state.draft && state.draft[q] && state.draft[q].planMix;
  if (!pm) return null;
  const parsed = parsedDraft(state, q);
  if (!parsed.ok || parsed.inputs.risk !== pm.risk || parsed.inputs.savingRisk !== pm.savingRisk) return null;
  return { ...(pm.mix ? { mix: pm.mix, savingMix: pm.savingMix } : {}), ...(pm.taxFreeTaken ? { taxFreeTaken: true } : {}), ...(Number.isInteger(pm.slideYears) ? { slideYears: pm.slideYears } : {}) };   // (step F2) a plan read as kept: the access method alone; (7.22.0) the plan's own years for moving the mix
}

export function currentKey(state, q) {
  const parsed = parsedDraft(state, q);
  if (!parsed.ok) return null;
  // the plan's own mixes, when B runs on them, are part of what the answer was worked out from
  const exact = planMixOf(state, q);
  return inputsKey(exact ? { ...parsed.inputs, planMix: exact } : parsed.inputs, state.env);
}

export function isCurrent(state, q) {
  const answer = state.answers[q];
  if (!answer || answer.inputsKey === null) return false;
  return answer.inputsKey === currentKey(state, q);
}

/**
 * The errors a person should see: for the fields they have left; once "Show what it pays" has been pressed, for
 * every field that was on the form then. A field that came onto the form afterwards (a partner's age, opened after
 * a first answer) is not marked until it has been left or the button is pressed again — nothing goes red before
 * anyone has had a chance to type in it.
 */
export function errorsToShow(state, q) {
  const draft = state.draft[q];
  if (!draft) return {};
  const { errors } = parsedDraft(state, q);
  const touched = draft.touched || [];
  const revealed = draft.revealed || [];
  const out = {};
  for (const path of Object.keys(errors)) {
    if (touched.includes(path) || (draft.asked && !revealed.includes(path))) out[path] = errors[path];
  }
  return out;
}

/** The paths of the fields that apply to what is typed (defaults by rule included), for the reducer's `revealed`. */
export function appliedPaths(state, q) {
  const schema = SCHEMAS[q];
  if (!schema) return [];
  return fieldsThatApply(schema, parsedDraft(state, q).values).map((f) => f.path);
}

const onStep = (state, q, step) => state.route.screen === 'step' && state.route.q === q && state.route.step === step;

/**
 * The state of each step of a question. Exactly one is 'current' when the route is a step of that question.
 * 'done' = has what it needs: the numbers step when the draft parses; the answer step when a final answer for
 * what is typed now is held. Steps that are not built are never done.
 */
export function stepStates(state, q) {
  const question = BUILT[q];
  if (!question) return [];
  const answer = state.answers[q];
  return question.steps.map((step) => {
    if (onStep(state, q, step.id)) return { id: step.id, state: 'current' };
    let done = false;
    if (step.id === 'numbers') done = SPEND_STEP[q] ? numbersDone(state, q) : parsedDraft(state, q).ok;
    else if (step.id === 'spend') done = spendDone(state, q);
    else if (step.id === 'keep') done = !!(state.keep && state.keep[q] && state.keep[q].made);
    else if (step.id === 'answer') done = !!answer && answer.status === 'final' && isCurrent(state, q);
    else if (step.built && STEP_DETAIL[q] && STEP_DETAIL[q][step.id]) {
      // An optional step of A or B: done once a final answer for what is typed holds the step's detail.
      done = !!answer && answer.status === 'final' && !answer.extending && isCurrent(state, q) &&
        rankOf(q, answer.detail) >= rankOf(q, STEP_DETAIL[q][step.id]);
    }
    return { id: step.id, state: done ? 'done' : 'open' };
  });
}

/** The step of question q on screen that asks for more detail than the answer step (A's ages, B's choices), or null. */
function optionalStepDetail(state, q) {
  const r = state.route;
  const table = STEP_DETAIL[q];
  if (!table || r.screen !== 'step' || r.q !== q || r.step === 'answer') return null;
  const step = BUILT[q] && BUILT[q].steps.find((s) => s.id === r.step);
  return step && step.built && table[r.step] ? table[r.step] : null;
}

/** A final answer for what is typed now, at a lower detail than the optional step on screen asks for, not being extended. */
function wantsMore(state, q, key) {
  const want = optionalStepDetail(state, q);
  const answer = state.answers[q];
  return !!want && !!answer && answer.inputsKey === key && answer.status === 'final' && !answer.extending &&
    rankOf(q, answer.detail) < rankOf(q, want);
}

/**
 * True when an answer should be worked out now:
 *  - the answer step (as C): the draft parses and the answer held is not for these inputs. A failed run for the same
 *    inputs is not run again until 'answer/retry' clears its key;
 *  - an optional step of A or B (ages, choices): the same — the answer step's passes first — and then, once a final
 *    answer for these inputs is held at a lower detail than the step shows and is not being extended, one more pass;
 *  - never on the retired view of A or B, which shows no answer.
 */
export function needsRun(state, q) {
  const onOptional = !!optionalStepDetail(state, q);
  if (!onStep(state, q, 'answer') && !onOptional) return false;
  const key = currentKey(state, q);
  if (key === null) return false;
  if (isRetired(state, q)) return false;
  const answer = state.answers[q];
  if (!(answer.inputsKey === key && ['working', 'first', 'final', 'failed'].includes(answer.status))) return true;
  return onOptional && wantsMore(state, q, key);
}

/**
 * The detail the runner should ask for now (A and B): the optional step's own once a final answer for what is typed is
 * held at a lower detail; otherwise the answer step's default. null for a question without details (C), whose env
 * carries none.
 */
export function wantedDetail(state, q) {
  const table = STEP_DETAIL[q];
  if (!table) return null;
  return wantsMore(state, q, currentKey(state, q)) ? optionalStepDetail(state, q) : table.answer;
}

/**
 * The retired view (step 4 brief 4.11, conflict 44): the draft of A or B says the person has stopped — the stop age at
 * or before today's age — and is at or past their State Pension age (alreadyStopped). Read from every figure that
 * parsed, so that B, whose own rule refuses a stop at today's age, still recognises a draft carried in from C.
 * Never for C, and never for "show me ages" (no stop age).
 */
export function isRetired(state, q) {
  if (q !== 'a' && q !== 'b') return false;
  const parsed = parsedDraft(state, q);
  const inputs = parsed.ok ? parsed.inputs : nest(parsed.values || {});
  return alreadyStopped(inputs, state.env.today);
}

/**
 * The retired view for a couple who have both stopped (couples-different-years.md 2.2): "I've already stopped" and "They
 * already have". It points to "What is that a month?" rather than to "Will it last?".
 */
export function retiredBoth(state, q) {
  if (!isRetired(state, q)) return false;
  const v = parsedDraft(state, q).values;
  return v.household === 'couple' && v['stop.kind'] === 'already' && v['partner.stop.kind'] === 'already';
}

// ---- couples who stop work in different years (research/v7/couples-different-years.md 2, 3.1) -------------------------

/** Whether a field applies — validate.js's one rule, handed to the components (couples-different-years.md 3.2). */
export const fieldApplies = applies;

/** What not answering a choice with no default means: the stop in mind is an age; the partner stops when you do. */
const NOT_ANSWERED = Object.freeze({ 'stop.kind': 'age', 'partner.stop.kind': 'same' });
const SAVERS = ['a', 'b'];
const blankValue = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * The options a choice offers on screen (couples-different-years.md 3.1), in the input list's order:
 *  - A's and B's stop question offers "I've already stopped" to a couple only (2.2);
 *  - "When does your partner stop work?" offers, while you are still working, "when you do", "they already have" and an
 *    age; once you have stopped (A and B), an age — and "show me ages" in A;
 *  - every other choice, all its options; a yes/no, both.
 * Whatever is chosen is always offered, so the form never hides what it holds (its sentence says what is wrong with it).
 */
export function offeredOptions(q, field, values) {
  if (!field) return [];
  if (field.type === 'yesNo') return ['no', 'yes'];
  const v = values || {};
  const options = field.options || [];
  const saver = SAVERS.includes(q);
  let fit = options;
  if (field.path === 'stop.kind' && saver && v.household !== 'couple') fit = options.filter((o) => o !== 'already');
  else if (field.path === 'partner.stop.kind') {
    fit = saver && v['stop.kind'] === 'already' ? options.filter((o) => o === 'age' || o === 'ages') : options.filter((o) => o !== 'ages');
  }
  return options.filter((o) => fit.includes(o) || o === v[field.path]);
}

/**
 * Whether a choice is asked at all: not when the one option it offers is what not answering it means and nothing is
 * chosen — B's stop for one person, where only an age fits, so the age box stands on its own as it always has. "How your
 * savings grow" (6.22.0) is asked only once there is money in savings (schemaParts.js savingsGrowthAsked, read from
 * `checked`: the values as checked, numbers — a box as typed is text), as its default is given only then.
 */
export function choiceAsked(q, field, values, checked = values) {
  if (!field || field.type !== 'choice') return true;
  if (field.path === 'isaGrowth') return savingsGrowthAsked(checked);
  const offered = offeredOptions(q, field, values);
  return !(offered.length === 1 && offered[0] === NOT_ANSWERED[field.path] && blankValue((values || {})[field.path]));
}

/** The partner's stop is their own: a couple, and "When does your partner stop work?" answered other than "when you do". */
export function stopsApart(values) {
  const v = values || {};
  return v.household === 'couple' && ['already', 'age', 'ages'].includes(v['partner.stop.kind']);
}

const isFigure = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * What goes into `who`'s pension a month as typed on a form, from its flat values (numbers once parsed: formView's
 * parsed.values), whichever way it is said (payInParts) — or null while a box it needs is blank: one figure, the figure;
 * two parts, either part typed (the other counted as 0); a share of pay, all three of its boxes.
 */
export function payInTypedOf(values, who = 'you') {
  const v = values || {};
  const at = (k) => v[`${who}.payIn.${k}`];
  const kind = at('kind');
  if (kind === 'share') {
    return isFigure(at('pay')) && isFigure(at('ownPct')) && isFigure(at('employerPct'))
      ? payInParts({ kind, pay: at('pay'), ownPct: at('ownPct'), employerPct: at('employerPct') }).total : null;
  }
  if (kind === 'split') return isFigure(at('own')) || isFigure(at('employer')) ? payInParts({ kind, own: at('own'), employer: at('employer'), ownFrom: at('ownFrom') }).total : null;
  return isFigure(at('total')) ? at('total') : null;
}

/**
 * A share of pay as typed (6.46.0): what lands from the person and from the employer a month — the line under the three
 * boxes — or null while any of them is blank, or the pay-in is said another way.
 */
export function splitLandsOf(values, who = 'you') {
  const v = values || {};
  const at = (k) => v[`${who}.payIn.${k}`];
  if (at('kind') !== 'split' || !isFigure(at('own')) || !isFigure(at('employer'))) return null;
  const p = payInParts({ kind: 'split', own: at('own'), employer: at('employer'), ownFrom: at('ownFrom') });
  return { own: p.own, employer: p.employer, total: p.total, typed: at('own'), takeHome: p.ownFrom === 'takeHome' };
}

export function shareLandsOf(values, who = 'you') {
  const v = values || {};
  const at = (k) => v[`${who}.payIn.${k}`];
  if (at('kind') !== 'share' || !isFigure(at('pay')) || !isFigure(at('ownPct')) || !isFigure(at('employerPct'))) return null;
  const { own, employer } = payInParts({ kind: 'share', pay: at('pay'), ownPct: at('ownPct'), employerPct: at('employerPct') });
  return { own, employer };
}

/** Who A's and B's answer is about, from flat values (schemaParts.js askedAbout: the one rule, switch 3). */
export function askedAboutValues(values) {
  const inputs = nest(values || {});
  return askedAbout({ ...inputs, partner: inputs.partner || {} });
}

/**
 * Whether A's answer about your partner ("I've already stopped") shows them stopping now: the stop age shown is their age
 * today. A answers that ("could my partner stop now instead?"), but B — about saving — refuses it (partner-stop-after-now),
 * so A does not offer B then (the reviewers' finding, 2 Oct 2026). Read from the answer; nothing worked out.
 */
export function partnerStopsNow(result) {
  if (!result || result.askedAbout !== 'partner' || !result.shown || !result.inputs || !result.inputs.partner) return false;
  return typeof result.inputs.partner.age === 'number' && result.shown.age === result.inputs.partner.age;
}

/** Who A's and B's answer is about, from what is typed in question q ('you' for C, which has no "I've already stopped"). */
export function askedAboutOf(state, q) {
  if (!SAVERS.includes(q) || !state.draft[q]) return 'you';
  return askedAboutValues({ ...state.draft[q].values, ...parsedDraft(state, q).values });
}

/**
 * The pay line (couples-different-years.md 2.1): null when it does not apply (one person, or the partner stops when you
 * do); else `open` — its three settings are drawn once answered, or once "Change" has put ?focus=untilBothStop in the
 * address — and `covers`, the setting the line describes: the answer, or what not answering means (the switch,
 * household.js APART.payCoversDefault, read through schemaParts.js payCoversOf: the option whose share is the default's).
 */
export function payLineOf(state, q, values) {
  const schema = SCHEMAS[q];
  const field = schema && schema.fields.find((f) => f.path === 'untilBothStop');
  if (!field || !applies(field, values || {})) return null;
  const given = state.draft[q] && state.draft[q].values.untilBothStop;
  const open = !blankValue(given) || (state.route.q === q && state.route.focus === 'untilBothStop');
  const answer = (values || {}).untilBothStop;
  const covers = field.options.includes(answer) ? answer : field.options.find((o) => payCoversOf(o) === payCoversOf(undefined));
  return { open, covers };
}

/**
 * What #app carries for tests: ready is '1' only when no run is under way or about to start and everything shown is
 * final; answer says which figure is on screen — 'partial' while an optional step's extra pass is due or running
 * (the headline is final, the rest is arriving).
 */
/**
 * The front door while it cannot yet say who is here (7.5.0): this browser holds the note that someone is signed in, and the
 * session has not answered. The door waits (FrontDoor.jsx draws a holding line and the page is not marked ready) rather than
 * drawing the stranger's three doors and swapping them for the signed-in door a moment later. Nobody signed in, a session
 * that failed, or plans that could not be read: the stranger's door at once.
 */
export function frontWaiting(state) {
  if (!state.env || state.env.signedInHint !== true) return false;
  const k = state.session ? state.session.kind : 'none';
  if (k !== 'none' && k !== 'checking') return false;
  return !(state.plans && state.plans.status === 'failed');
}

/**
 * A page opened before the site was updated, which has loaded itself again once already (effects/staleBuild.js; env.stale):
 * where the plain words are drawn. In the answer's place when the question on screen could not be worked out (its step draws
 * components/Problem.jsx); everywhere else at the top of the page. null when the page is as new as the site.
 * @returns {null | { top: boolean }}
 */
export function staleView(state) {
  if (!state.env || state.env.stale !== true) return null;
  const r = state.route || {};
  const q = r.screen === 'step' ? r.q : null;
  const failed = !!(q && state.answers && state.answers[q] && state.answers[q].status === 'failed');
  return { top: !failed };
}

export function readyMark(state) {
  let busy = false;
  let shown = 'none';
  let partial = false;
  for (const q of Object.keys(state.answers)) {
    const answer = state.answers[q];
    const { status } = answer;
    const due = needsRun(state, q);
    if (status === 'working' || status === 'first' || due || answer.extending) busy = true;
    if (answer.extending || (due && status === 'final' && isCurrent(state, q))) partial = true;
    if (status === 'first' || status === 'final') shown = status;
  }
  // "Does it last?" (editing-in-v7.md 10.4): a run under way, or one due for the plan on the step, is not ready
  const L = state.lasts;
  if (L && L.status === 'working') busy = true;
  const r = state.route;
  if (r && (r.screen === 'front' || r.screen === 'notFound') && frontWaiting(state)) busy = true;
  if (r && r.screen === 'plan' && r.step === 'lasts') {
    const page = state.plans && state.plans.view && state.plans.view.page;
    const key = page && page.forId === r.planId && page.lasts && page.lasts.runKey ? page.lasts.runKey : null;
    if (key && !(L && L.key === key && (L.status === 'done' || L.status === 'failed'))) busy = true;
  }
  // "What you pay in" (saving-enough-and-check-in.md 4.4): the plan's verdict under way, or due for the plan on the step, is not ready
  const SV = state.saver;
  if (SV && SV.status === 'working') busy = true;
  if (r && r.screen === 'plan' && r.step === 'saving') {
    const page = state.plans && state.plans.view && state.plans.view.page;
    const key = page && page.forId === r.planId && page.saving && page.saving.verdict && page.saving.verdict.key ? page.saving.verdict.key : null;
    if (key && !(SV && SV.key === key && (SV.status === 'final' || SV.status === 'failed'))) busy = true;
  }
  // (7.12.0) "Does it last?" of a plan still saving reads its chance from the same run, and so does the plan's home ("Are you
  // paying in enough?"): not ready until it is final
  if (r && r.screen === 'plan' && (r.step === 'lasts' || !r.step)) {
    const page = state.plans && state.plans.view && state.plans.view.page;
    const key = page && page.forId === r.planId && page.saver && page.saver.ok && page.saver.key ? page.saver.key : null;
    if (key && !(SV && SV.key === key && (SV.status === 'final' || SV.status === 'failed'))) busy = true;
  }
  // a saver's check-in (saving-enough-and-check-in.md 5.4): its run and its one write under way are not ready
  if (state.ui && state.ui.saving && state.ui.saving.kind === 'checkIn') busy = true;
  // a plan's page while its plan is written, or the plans read again after a write (planWrite.js): the page says "Opening your
  // plan" then, its boxes not drawn, so it is not ready (anything typed meanwhile has no box to go into)
  if (r && r.screen === 'plan' && ((state.plans && state.plans.status === 'reading') || (state.ui && state.ui.saving))) busy = true;
  // "How the money is taken" (way-and-mix.md 2.2): the nine-way run, or one way being tried, is not ready
  const W = state.ways;
  if (W && (W.status === 'working' || Object.values(W.tried || {}).some((t) => t && t.status === 'working'))) busy = true;
  if (r && r.screen === 'plan' && r.step === 'way') {
    const page = state.plans && state.plans.view && state.plans.view.page;
    const key = page && page.forId === r.planId && page.way && page.way.runKey ? page.way.runKey : null;
    if (key && !(W && W.key === key && (W.status === 'done' || W.status === 'failed'))) busy = true;
    if (key && page.way.cards && page.way.cards.some((c) => c.needsRun)) busy = true;
  }
  // "The mix" (way-and-mix.md 3.2): a try or the comparison under way is not ready; Try a change (4): a try under way too
  const M = state.mix;
  if (M && (M.compare.status === 'working' || Object.values(M.tries || {}).some((t) => t && t.status === 'working'))) busy = true;
  if (L && L.tried && L.tried.status === 'working') busy = true;
  // "Your household" (road-to-7.md step 9): the pooled run, the survivor's or the care's under way is not ready
  const H = state.household;
  if (H && (H.status === 'working' || (H.survivor && H.survivor.status === 'working') || (H.care && H.care.status === 'working'))) busy = true;
  // "Moving to your plan's mix" (step 10): the one run on the held mix under way is not ready
  const Mv = state.move;
  if (Mv && Mv.status === 'working') busy = true;
  // "Try the bad years" (7.9.0): rows under way (only ever after the press) are not ready
  const Sp = state.stressPanel;
  if (Sp && Sp.status === 'working') busy = true;
  return { ready: busy ? '0' : '1', answer: partial ? 'partial' : shown };
}

/**
 * "Your household" (road-to-7.md step 9): the plan source's reading of the step (page.household: the partner, the other plans
 * here, the boxes, the runs in words, the writes — worked out there from state.household) with the open blocks (ui.open: the
 * year-by-year tables, the who-pays block), the write's state, the problem and the toast.
 */
export function planHouseholdView(state) {
  const v = editView(state, 'household');
  if (!v.found) return v;
  const open = Array.isArray(state.ui && state.ui.open) ? state.ui.open : [];
  const show = (path) => v.draft.asked || v.draft.touched.includes(path);
  const cards = (list) => list.map((c) => ({ ...c, paidByError: show('budget.' + c.kind + '.' + c.id + '.paidBy') ? c.paidByError : null, shareError: show('budget.' + c.kind + '.' + c.id + '.mySharePct') ? c.shareError : null }));
  return { ...v, whoPays: { ...v.whoPays, lines: cards(v.whoPays.lines), oneOffs: cards(v.whoPays.oneOffs) }, detailOpen: open.includes('hhDetail'), whoPaysOpen: open.includes('hhWhoPays') };
}

/**
 * "What you hold" (research/v7/holdings-and-move.md §2; road-to-7.md step 10): the plan source's reading of the step (page.hold:
 * the lines by account, the add box, the paste read, the remove asked — worked out there with what was typed) with the open
 * paste box (ui.open), the write's state (ui.saving kind 'hold'), the problem and the toast. A line's box shows its problem
 * once left, as every editing step's do.
 */
export function planHoldView(state) {
  const v = editView(state, 'hold');
  if (!v.found) return v;
  const open = Array.isArray(state.ui && state.ui.open) ? state.ui.open : [];
  const show = (path) => v.draft.asked || v.draft.touched.includes(path);
  const groups = v.groups.map((g) => ({ ...g, lines: g.lines.map((l) => ({ ...l, fields: Object.fromEntries(Object.entries(l.fields).map(([k, f]) => [k, { ...f, error: f.error && show(f.path) ? f.error : null }])) })) }));
  return { ...v, groups, pasteOpen: open.includes('holdPaste') || !!(v.paste && v.paste.text) };
}

/**
 * "Moving to your plan's mix" (§3): the plan source's reading of the step (page.move, worked out there with the index the effect
 * fetched and the one run held in state.move) with the open blocks (ui.open: how to read it, the sheet shown anyway, gilt ladders
 * explained), the write's state (ui.saving kind 'tick'), the problem and the toast.
 */
export function planMoveView(state) {
  const v = editView(state, 'move');
  if (!v.found) return v;
  const open = Array.isArray(state.ui && state.ui.open) ? state.ui.open : [];
  return { ...v, howOpen: open.includes('moveHow'), sheetOpen: open.includes('moveSheet'), explainedOpen: open.includes('moveExplained'), sayHeldOpen: open.includes('sayHeldConfirm') };
}

// ---- the budget step (research/v7/budget-step.md) --------------------------------------------------------------------

/**
 * The questions with a spend step, and the fields it holds (the "What you would spend" box). The spending shape's fields
 * (spend.then, spend.fallsPct, spend.steps and each step's boxes) are on the spend step too: isSpendPath says so.
 */
export const SPEND_STEP = Object.freeze({ a: true, b: true });
export const SPEND_PATHS = Object.freeze(['spend.kind', 'spend.amount', 'spend.level']);
/** A path of A's or B's spend step: the figure, or the spending shape (research/v7/spending-shape.md 4.1). */
export const isSpendPath = (path) => SPEND_PATHS.includes(path) || isShapePath('a', path);
const isSpendField = isSpendPath;

/** The paths of the fields of A's or B's numbers step that apply to what is typed: everything but the spending. */
export function numbersPaths(state, q) {
  return appliedPaths(state, q).filter((p) => !isSpendField(p) && p !== 'household');
}

/** The numbers step of A or B has what it needs: none of its own fields has a problem. */
export function numbersDone(state, q) {
  const { errors } = parsedDraft(state, q);
  return Object.keys(errors).every((p) => isSpendField(p));
}

const householdOf = (state, q) => (parsedDraft(state, q).values.household === 'couple' ? 'couple' : 'single');
const levelOf = (state, q) => {
  const v = parsedDraft(state, q).values;
  return v['spend.kind'] === 'level' && typeof v['spend.level'] === 'string' ? v['spend.level'] : 'moderate';
};

/**
 * The one figure the answer uses, £ a month: the amount typed when it can be read, or the level's monthly figure (the
 * figure the answer tests). Read from the draft only. null when there is none yet.
 */
export function figureInUse(state, q) {
  if (!SPEND_STEP[q] || !state.draft[q]) return null;
  const v = parsedDraft(state, q).values;
  if (v['spend.kind'] === 'level') return typeof v['spend.level'] === 'string' ? spendLevelAMonth(householdOf(state, q), v['spend.level']) : null;
  return typeof v['spend.amount'] === 'number' ? v['spend.amount'] : null;
}

/** The spend step has what it needs: no problem with the spending, and a figure to use. */
export function spendDone(state, q) {
  if (!SPEND_STEP[q] || !state.draft[q]) return false;
  const { errors } = parsedDraft(state, q);
  return !Object.keys(errors).some(isSpendPath) && figureInUse(state, q) !== null;
}

// The sheet is checked many times per draw with the same objects (the reducer never changes one in place).
const sheets = new WeakMap();
const NO_SHEET = {};

/** The household's budget sheet, checked for question q's household (a couple's budget is the household's). */
export function budgetOf(state, q) {
  const household = householdOf(state, q);
  const level = levelOf(state, q);
  const at = state.budget || NO_SHEET;
  const key = `${household}|${level}|${state.env.today}`;
  const hit = sheets.get(at);
  if (hit && hit.key === key) return hit.checked;
  const checked = checkSheet(state.budget || null, { household, level, today: state.env.today });
  sheets.set(at, { key, checked });
  return checked;
}

/** What the sheet draws. A problem is shown once its box has been left (as the form's errors are). */
export function budgetView(state, q) {
  const checked = budgetOf(state, q);
  const touched = (state.budget && state.budget.touched) || [];
  const shown = (id, field, problem) => (problem && touched.includes(`${id}.${field}`) ? problem : null);
  return {
    exists: !!state.budget,
    household: checked.household,
    level: checked.plsaTier,
    headings: HEADINGS.map((id) => ({
      id,
      monthly: checked.headings[id].monthly,
      // the typical amount in the line's own period: a yearly line's hint a year (BudgetModel's figures are a month)
      rows: checked.rows.filter((r) => r.heading === id).map((r) => ({ ...r, problem: shown(r.id, 'amount', r.problem), labelProblem: shown(r.id, 'label', r.labelProblem),
        hintAmount: r.hint === null ? null : r.period === 'yr' ? r.hint * 12 : r.hint, hintPeriod: r.period }))
    })),
    oneOffs: checked.oneOffRows.map((o) => ({ ...o, problems: Object.fromEntries(Object.entries(o.problems).map(([f, p]) => [f, shown(o.id, f, p)])) })),
    totals: checked.totals,
    has: hasBudget(checked),
    levels: guideLevels(checked.household),
    where: whereAgainstLevels(checked.totals.monthly, checked.household)
  };
}

/** The id the next line (or one-off cost) added to the sheet gets — so the screen can put the keyboard in it. */
export const newLineId = (state) => nextLineId(state.budget);
export const newOneOffId = (state) => nextOneOffId(state.budget);

/** The "you are skipping the budget" note: once, while the spending is a figure of their own with no budget behind it. */
export function skipNoteDue(state, q) {
  const d = state.draft[q];
  if (!SPEND_STEP[q] || !d || d.skipNoted === true || d.spendHow === 'lines') return false;
  if (hasBudget(budgetOf(state, q))) return false;
  return d.spendHow === 'one' || figureInUse(state, q) !== null;
}

/** spend.amount's own limits: a total outside them cannot be copied into the box as it stands. */
const SPEND_MAX = 50_000;

/**
 * The spend step and the answer's spending line. `budget` is null with no budget; else its total to the pound, and
 * whether it differs from the figure in use. Nothing here changes the figure: "Use £X" is an action.
 */
export function spendView(state, q) {
  const d = state.draft[q] || {};
  const checked = budgetOf(state, q);
  const figure = figureInUse(state, q);
  const kind = parsedDraft(state, q).values['spend.kind'] === 'level' ? 'level' : 'amount';
  const has = hasBudget(checked);
  const against = has ? figureAgainstBudget(checked.totals.monthly, figure) : null;
  return {
    how: d.spendHow === 'lines' || d.spendHow === 'one' ? d.spendHow : null,
    skipNote: skipNoteDue(state, q),
    figure,
    kind,
    level: kind === 'level' ? levelOf(state, q) : null,
    budget: against ? { total: against.total, essential: checked.totals.essentialMonthly, differs: against.differs || figure === null } : null,
    canUse: !!against && against.total >= 1 && against.total <= SPEND_MAX && (against.differs || figure === null || kind === 'level')
  };
}

/** C's line when a budget exists: what the careful amount gives against the budget's total. null otherwise. */
export function budgetAgainstC(state) {
  const answer = state.answers.c;
  const r = answer && answer.result;
  const shown = shownOf(r);
  if (!r || r.status !== 'ok' || r.closedYears || !shown || typeof shown.monthly !== 'number') return null;
  // the budget is the household's, written on A's or B's spend step; C reads the household from its own draft
  const checked = budgetOf(state, 'c');
  if (!hasBudget(checked)) return null;
  return carefulAgainstBudget(shown.monthly, checked.totals.monthly);
}

// ---- "Save this as a plan" (save-as-plan.md Contract C.2) ------------------------------------------------------------

/**
 * Why an answer cannot be saved yet, or null when it can: no answer; not for what is typed now ("Updating"); a first
 * figure; the retired view; or the answer itself (keepable: not status ok, C held down by a closed pension).
 */
function keepBlock(state, q) {
  const answer = state.answers[q];
  const r = answer && answer.result;
  if (isRetired(state, q)) return 'retired';
  if (!r || !['working', 'first', 'final'].includes(answer.status)) return 'noAnswer';
  if (answer.status === 'working' || !isCurrent(state, q)) return 'notCurrent';
  if (answer.status !== 'final') return 'notFinal';
  const k = keepable(q, r);
  return k.ok ? null : k.why;
}

/**
 * Whether a locked plan is in the account (or this window), as the plans in page memory say (null when they are not
 * read). D then keeps a "separate plan" beside the one followed, and offers no lock (answer-D.md 3.8, 10).
 */
export function lockedPlanInAccount(state) {
  const plans = state.plans;
  if (!plans || plans.status !== 'read') return null;
  return plans.list.some((e) => e && e.plan && e.plan.decisionTool && e.plan.decisionTool.settings && e.plan.decisionTool.settings.locked === true);
}

/**
 * The plans' names as their rows on "Your plans" show them (read.js planRows: PlanName.shownPlanName, the name every place in
 * both views prints; step F1): a Map of id → name once the plan source has read the plans for today's screen, else null. The
 * shell reads names here, never from the stored planDetails.name.
 */
export function shownNames(state) {
  const plans = state.plans;
  const view = plans && plans.status === 'read' && plans.view && state.env && plans.view.today === state.env.today ? plans.view : null;
  if (!view) return null;
  const shown = new Map();
  for (const g of Array.isArray(view.rows) ? view.rows : []) for (const r of (g && Array.isArray(g.rows) ? g.rows : [])) if (r && r.id != null) shown.set(String(r.id), typeof r.name === 'string' ? r.name : '');
  return shown;
}

/**
 * D's way in (answer-D.md 3.10): the plans in page memory, each a candidate for its own test at "Does it last?" — { id,
 * name, locked } — once the plans are read and the plan source has read them for the screen (the plan source loads on D's
 * pages); `known` false until then, or away from an account. Each plan's name is the one its row on "Your plans" shows
 * (read.js planRows: PlanName.shownPlanName, as every place in both views names a plan; step F1), never the stored one.
 * The screen links to each (href.plan(id, 'lasts')); it never redirects.
 */
export function dWayIn(state) {
  const shown = shownNames(state);
  if (!shown) return { known: false, plans: [] };
  const plans = state.plans;
  const list = plans.list.filter((e) => e && e.plan && e.plan.id != null && !e.failed && shown.has(String(e.plan.id)))
    .map((e) => ({ id: String(e.plan.id), name: shown.get(String(e.plan.id)) || '', locked: !!(e.plan.decisionTool && e.plan.decisionTool.settings && e.plan.decisionTool.settings.locked === true) }));
  return { known: true, plans: list };
}

/**
 * The questions whose answer on this page can be kept as a plan now (keepView's `can`), in the front door's order. E's
 * page (#/soon/e, from "Answer everything in full") says to keep an answer as a plan, so it offers the way to each.
 */
export function keepableAnswers(state) {
  return OPEN.filter((q) => state.answers && state.answers[q] && keepView(state, q).can);
}

/** C's keep at an amount being tried: { take: { level } } with a flat spend, { trying: { level } } with a shape. */
function cTakeChoice(state, q, why, r) {
  if (q !== 'c' || why !== null || !cTakeReading(state)) return { take: null, trying: null };
  const shaped = Array.isArray(r.byYear) && r.byYear.length > 0;
  // (7.12.0) reached from a saver's answer, its figures untouched since, and still paying in: the amount tried is what the
  // person wanted, the level's what paying in as now supports — the choice names which is which
  const d = state.draft && state.draft.c;
  const wanted = !!(d && (d.carriedFrom === 'a' || d.carriedFrom === 'b') && d.values && d.values['you.payIn.has'] === 'yes');
  return shaped ? { take: null, trying: { level: r.level } } : { take: { level: r.level, ...(wanted ? { wanted: d.carriedFrom } : {}) }, trying: null };
}

/** The panel: { can, why, suggested, name (the box), check, problem, saving, made, separate, partnerKept, useIn, used, sameName, … }. */
export function keepView(state, q) {
  const keep = (state.keep && state.keep[q]) || emptyKeep();
  const why = keepBlock(state, q);
  const r = state.answers[q] && state.answers[q].result;
  const useIn = useInOf(state, q);
  // the suggestion made different from every plan's here (never the plan B came from, nor the plan just kept from this
  // answer, unchanged), so what the box says is what a keep would make — the keep itself makes the name unique the same way
  const raw = why === null ? suggestedPlanName(q, r.inputs, r) : '';
  const taken = state.plans && Array.isArray(state.plans.list) ? state.plans.list.map((e) => e && e.plan && ((e.plan.planDetails && e.plan.planDetails.name) || e.plan.name)).filter((n) => typeof n === 'string' && n) : [];
  // a plan kept from here that the plans as read do not show yet (they are read again after each keep)
  if (keep.made && typeof keep.made.name === 'string') taken.push(keep.made.name);
  const suggested = raw && taken.length ? withDuplicateSuffix(raw, taken) : raw;
  const name = typeof keep.name === 'string' ? keep.name : suggested;
  // the name is one of your plans already: said under the box, with the use-in choice where one applies (sameNameOf)
  const sameName = why === null ? sameNameOf(state, q, name, taken) : null;
  // (7.8.0: a plan runs 45 years at most from its drawing start; when the answer counts to a later age, Keep says the age
  // the plan is kept to, before it is kept)
  const len = why === null ? keptLengthOf(q, r, state.env && state.env.today) : null;
  return { can: why === null, why, suggested, name, check: checkPlanName(name), problem: keep.problem || null, saving: keep.saving === true,
    made: keep.made || null, separate: q === 'd' && lockedPlanInAccount(state) === true, partnerKept: keep.partnerKept || null,
    payIn: why === null ? keepPayInOf(q, r) : null, useIn, used: keep.used || null, sameName,
    // C read at an amount being tried (the slider, or "Take, a month"): Keep asks which amount the plan keeps, the one tried
    // or the level's, neither chosen (`take`). With spending that changes with age the amount tried has no year-by-year
    // figures, so a keep keeps the level's and the panel says so (`trying`).
    ...cTakeChoice(state, q, why, r),
    // (7.9.0: with the age each future is followed on to for the chance, the answer's own — the kept plan's chance counts those years too)
    cut: len && len.cut ? { ...len, weightToAge: r.chance && Number.isFinite(r.chance.weightToAge) ? r.chance.weightToAge : len.planToAge } : null };
}

/**
 * The stages of a saver's plan (answers/plan/steps.js SAVER_STAGES, held to it by a test): named here so the shell carries
 * none of the plan-reading code; the plan rows (state.plans.view, read.js planRows) carry each plan's stage key.
 */
export const SAVER_STAGE_KEYS = Object.freeze(['saving', 'approaching', 'committed-saving']);
const rowsRead = (state) => (state.plans && state.plans.status === 'read' && state.plans.view && Array.isArray(state.plans.view.rows)
  ? state.plans.view.rows.flatMap((g) => (g && Array.isArray(g.rows) ? g.rows : [])) : null);
/** Why a plan row cannot take a saver's figures, or null when it can. */
function rowRefusal(row) {
  if (!row) return 'gone';
  if (row.example) return 'example';
  if (row.shownAsSaved) return 'readonly';
  if (row.closed) return 'closed';
  return SAVER_STAGE_KEYS.includes(row.stageKey) ? null : 'notSaving';
}

/**
 * The plan B opened from (draft.b.fromPlan) is gone, closed or no longer a saver's, as the plans just read say: the link goes
 * (the reducer drops it on plans/view). False while the plans are not read.
 */
export function fromPlanStale(state) {
  const id = state.draft && state.draft.b && state.draft.b.fromPlan;
  const rows = typeof id === 'string' ? rowsRead(state) : null;
  if (!rows) return false;
  return ['gone', 'closed', 'notSaving'].includes(rowRefusal(rows.find((r) => r.id === id) || null));
}

/** A plan's household partner, as stored (services/PlanClose.js partnerIdOf, named here so the shell carries no plan code). */
const partnerIdOfPlan = (plan) => (plan && plan.household && typeof plan.household.partnerScenarioId === 'string' && plan.household.partnerScenarioId) || null;

/**
 * The person's own saving plans, as read (16 Nov 2026: B started from the front door, a new tab or "Start again" knew no plan,
 * so each keep made one more — "Jack", "Jack (2)", …): signed in, the account's; a visitor, this window's. Not closed, not
 * the example, not shown as saved (read-only), not a partner's — a couple's partner's plan kept from an answer
 * (fromAnswer.who 'partner'), or the plan the main plan is linked with in a household — and still saving (its stage).
 * [{ id, name }] in the order the plans page lists them, or null while the plans are not read.
 */
export function ownSavingPlans(state) {
  const rows = rowsRead(state);
  if (!rows) return null;
  const entries = state.plans && Array.isArray(state.plans.list) ? state.plans.list.filter((e) => e && e.plan && e.plan.id != null) : [];
  const byId = new Map(entries.map((e) => [String(e.plan.id), e.plan]));
  const main = entries.find((e) => e.plan.isActive === true) || null;
  const mainId = main ? String(main.plan.id) : null;
  // a partner's plan kept from an answer in this window, as the keep said (keep/made partnerId)
  const keptPartners = new Set(Object.values(state.keep || {}).map((k) => k && k.made && k.made.partnerId).filter((x) => typeof x === 'string'));
  const partners = (id) => {
    const plan = byId.get(id);
    if (keptPartners.has(id)) return true;
    if (plan && plan.fromAnswer && typeof plan.fromAnswer === 'object' && plan.fromAnswer.who === 'partner') return true;
    if (!main || id === mainId) return false;
    return partnerIdOfPlan(main.plan) === id || partnerIdOfPlan(plan) === mainId;
  };
  return rows.filter((r) => r && typeof r.id === 'string' && rowRefusal(r) === null && !partners(r.id)).map((r) => ({ id: r.id, name: r.name || '' }));
}

/**
 * "Use these in ‘{plan}’" (6.59.0; answers/plan/useAnswer.js): the saver's plan B's answer writes its saving figures onto —
 * once a plan has been kept from this answer in this window, that plan (when it is your own saving plan); else the plan B was opened
 * from (draft.b.fromPlan); else (16 Nov 2026) your own saving plan as read (ownSavingPlans): the one there is, or the one
 * picked from several (keep.b.pick, keep/pick). Trying figures writes nothing: only this press, or a keep, does.
 *   { id, name, from: 'kept' | 'opened' | 'own', ready, can, why, choices } or null (no plan to use them in: B as it always was)
 *   ready    the plans are read (until then the name may be unknown and nothing can be pressed)
 *   why      null, or why these figures cannot go in it: 'unread' (the plans could not be read), 'example', 'readonly',
 *            'closed', 'notSaving', 'couple' (the answer is for two; a saver's plan is one person's), 'stopped' (the answer says
 *            you have stopped work: nothing goes in), 'noAnswer' (no finished answer to use), 'pick' (several of your own
 *            saving plans and none picked yet: id and name are null)
 *   choices  your own saving plans when there are several ([{ id, name }]), else null
 */
export function useInOf(state, q) {
  if (q !== 'b' || !state.draft || !state.draft.b) return null;
  const k = (state.keep && state.keep.b) || emptyKeep();
  const m = k.made;
  // only your own plan kept from this answer: a couple's partner plan (the one still saving when you have stopped) never takes
  // an answer for "you". A new open of B (draft/load), a new start or figures from another question drop the plan kept
  // (reduce.js), so the plan B was opened from last leads then.
  const kept = m && typeof m.saverId === 'string' && m.saverId === m.id ? { id: m.id, name: m.name, from: 'kept' } : null;
  const opened = typeof state.draft.b.fromPlan === 'string' ? { id: state.draft.b.fromPlan, name: null, from: 'opened' } : null;
  const rows = rowsRead(state);
  const placed = (t) => {
    if (!t) return null;
    if (!rows) return { ...t, ready: false, why: state.plans && state.plans.status === 'failed' ? 'unread' : null };
    const row = rows.find((r) => r.id === t.id) || null;
    return { ...t, name: row ? row.name : t.name, ready: true, why: rowRefusal(row), locked: !!row && row.stageKey === 'committed-saving' };
  };
  // the plan kept from this answer leads while it is here; once it is gone, the plan B was opened from
  const kp = placed(kept);
  let t = kp && kp.why !== 'gone' ? kp : placed(opened);
  let choices = null;
  if (!t || t.why === 'gone') {
    // neither: your own saving plans as read — one leads; several are a choice; none, B as it always was
    const own = ownSavingPlans(state);
    if (!own || !own.length) return null;
    choices = own.length > 1 ? own : null;
    const picked = choices ? own.find((p) => p.id === k.pick) || null : own[0];
    if (!picked) return { id: null, name: null, from: 'own', ready: true, can: false, why: 'pick', choices };
    t = { id: picked.id, name: picked.name, from: 'own', ready: true, why: null };
  }
  let why = t.why;
  if (!why) {
    // the answer as keeping reads it (keepBlock): finished and for what is typed now
    const block = keepBlock(state, 'b');
    const r = state.answers.b && state.answers.b.result;
    if (block === 'retired') why = 'stopped';
    else if (block) why = 'noAnswer';
    else if (r.inputs.household === 'couple') why = 'couple';
    else if (!(Array.isArray(r.saving) && r.saving.some((x) => x && x.who === 'you' && x.yearsSaving > 0))) why = 'stopped';
  }
  return { id: t.id, name: t.name || null, from: t.from, ready: t.ready, can: t.ready && why === null, why, choices };
}

/**
 * The name in the keep box is a plan you already have (16 Nov 2026), said under the box before a keep makes "‘Jack (2)’":
 * { name: the plan's own spelling, makes: the name a keep would make, useId: that plan's id when these figures can go into
 * it instead (B: one of your own saving plans, ownSavingPlans) } — or null. Read from the plans as read, and a plan kept from
 * this answer in this window; null while they are not read.
 */
function sameNameOf(state, q, name, taken) {
  const typed = cleanName(typeof name === 'string' ? name : '');
  if (!typed || !taken.length) return null;
  const key = (x) => cleanName(x).toLowerCase();
  const found = taken.find((x) => key(x) === typed.toLowerCase());
  if (!found) return null;
  const own = q === 'b' ? ownSavingPlans(state) : null;
  const target = own ? own.find((p) => key(p.name) === typed.toLowerCase()) || null : null;
  return { name: found, makes: withDuplicateSuffix(typed, taken), useId: target ? target.id : null };
}

/**
 * B not on course (research/saving-enough-and-check-in.md 3.6, decision 7): which pay-in the plan keeps, asked with two
 * buttons and neither chosen — as now, or what would be on course (the answer's own figure, B's count at it). How each is
 * said: a share of pay, or pounds a month, and the savings a month too when the years before a pension opens need them.
 * null when there is no choice to make (on course, or nothing would be enough by paying in).
 */
export function keepPayInOf(q, r) {
  const en = q === 'b' && r && r.enough;
  if (!en || !r.verdict || r.verdict.band === 'yes' || !en.atLevel || !Array.isArray(en.atLevel.parts)) return null;
  // (7.12.0) a pay-in past the reach of paying in is never offered: paying in as now is then the one pay-in to keep
  if (!payInWithinReach(r)) return null;
  return { how: en.how, savingsOnly: en.savingsOnly === true, savingsIn: en.atLevel.savingsIn };
}

// ---- the spending shape (research/v7/spending-shape.md 3.6, 4.1–4.4) --------------------------------------------------

const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** A number as typed in a step's box ("2,130", "£2,130", "85%", "1.5"), or null: the text read, nothing worked out. */
export function typedNumber(t) {
  if (typeof t === 'number') return Number.isFinite(t) ? t : null;
  const s = String(t == null ? '' : t).replace(/[£,%\s]/g, '');
  return /^\d{1,12}(\.\d{1,2})?$/.test(s) ? Number(s) : null;
}
const wholeAge = (t) => {
  const n = typedNumber(t);
  return n !== null && Number.isInteger(n) ? n : null;
};

/**
 * Where question q's shape stands (spending-shape.md 3.6): your age today, a couple's gap (your age − your partner's),
 * how much older you are than the younger of you, your age when the household's money starts (the first stop in A and
 * B — yours, or your partner's when theirs is their own and comes first; "now" for anyone who has stopped; C's start)
 * and at the end of the plan, the first amount (A and B: the figure in use), and the budget's essentials and whole total a
 * month (a guide, only when a budget exists). null for a question without a shape.
 */
export function shapeContext(state, q) {
  if (!hasShape(q) || !state.draft[q]) return null;
  const v = parsedDraft(state, q).values;
  const youAge = numOrNull(v['you.age']);
  const couple = v.household === 'couple';
  const partnerAge = couple ? numOrNull(v['partner.age']) : null;
  const gap = youAge !== null && partnerAge !== null ? youAge - partnerAge : null;
  const olderBy = gap !== null && gap > 0 ? gap : 0;
  let startAge = null;
  let startKind = 'ages';
  if (q === 'c') {
    startKind = 'start';
    startAge = v['start.kind'] === 'age' ? numOrNull(v['start.age']) : youAge;
  } else {
    const kind = v['stop.kind'] || 'age';
    const yours = kind === 'age' ? numOrNull(v['stop.age']) : kind === 'already' ? youAge : null;
    const pk = couple ? v['partner.stop.kind'] : null;
    const theirStop = numOrNull(v['partner.stop.age']);
    const theirs = pk === 'already' ? youAge : pk === 'age' && youAge !== null && partnerAge !== null && theirStop !== null ? youAge + (theirStop - partnerAge) : null;
    const known = [yours, theirs].filter((x) => x !== null);
    startAge = known.length ? Math.min(...known) : null;
    if (startAge !== null) startKind = youAge !== null && startAge <= youAge ? 'now' : startAge === yours ? 'stop' : 'apart';
  }
  const end = numOrNull(v.endAge);
  const endAge = end !== null ? end + olderBy : null;
  const first = SPEND_STEP[q] ? figureInUse(state, q) : null;
  const checked = budgetOf(state, q);
  const essentials = hasBudget(checked) && checked.totals.essentialMonthly > 0 ? checked.totals.essentialMonthly : null;
  // the budget's whole total a month (a guide): each later step's share of it, as today's editor shows "% of today's budget"
  const budgetMonthly = hasBudget(checked) ? checked.totals.monthly : null;
  return { q, couple, youAge, partnerAge, gap, olderBy, startAge, startKind, endAge, first, essentials, budgetMonthly };
}

/** The model's shape from what is typed: only the steps whose age and amount can be read (a fall that cannot is 0). */
function modelShape(q, raw) {
  const unit = SHAPE_UNIT[q];
  const then = raw[thenPath(q)];
  const falls = typedNumber(raw[fallsPath(q)]);
  const steps = stepsOf(q, raw).map((s) => ({ fromAge: wholeAge(s.fromAge), [unit]: typedNumber(s[unit]), then: s.then, fallsPct: typedNumber(s.fallsPct) || 0 }))
    .filter((s) => s.fromAge !== null && s[unit] !== null && s[unit] > 0);
  return { unit, start: { then: then === 'falls' || then === 'glides' ? then : 'level', fallsPct: falls || 0 }, steps };
}

/**
 * The shape as typed, as a list a sentence reads (the words are the component's: components/shapeWords.js): the start —
 * { kind: 'start', perMonth?, share?, age, now } — then each later step that can be read, { fromAge, perMonth | share, then,
 * fallsPct }. Nothing is worked out: the figures are the ones typed.
 */
function typedList(ctx, unit, raw, q, from) {
  const then = raw[thenPath(q)];
  const falls = typedNumber(raw[fallsPath(q)]);
  const head = { fromAge: from, then: then === 'falls' || then === 'glides' ? then : 'level', ...(then === 'falls' && falls !== null ? { fallsPct: falls } : {}),
    now: ctx.startKind === 'now', ...(unit === 'share' ? { share: 100 } : ctx.first !== null ? { perMonth: ctx.first } : {}) };
  const later = stepsOf(q, raw).map((s) => ({ fromAge: wholeAge(s.fromAge), [unit]: typedNumber(s[unit]), then: s.then, fallsPct: typedNumber(s.fallsPct) }))
    .filter((s) => s.fromAge !== null && s[unit] !== null)
    .map((s) => ({ ...s, ...(s.then === 'falls' && s.fallsPct !== null ? {} : { fallsPct: undefined }) }));
  return [head, ...later];
}

/**
 * Everything the spending shape's block draws (components/StepsField.jsx), or null for a question without one. The
 * boxes hold the text typed; each row's error is the message id the checks gave for that box, shown once the box has
 * been left (or the question asked) — errorsToShow's rule. `chart` is each year's figure, worked out by the model
 * (shapeModel.js: today's planner's own amountAtAge), from the start to the end of the plan.
 */
export function shapeView(state, q) {
  const ctx = shapeContext(state, q);
  if (!ctx) return null;
  const d = state.draft[q];
  const raw = d.values || {};
  const errors = errorsToShow(state, q);
  const unit = SHAPE_UNIT[q];
  const base = SHAPE_BASE[q];
  const typedThen = raw[thenPath(q)];
  const then = typedThen === 'falls' || typedThen === 'glides' ? typedThen : 'level';
  const steps = stepsOf(q, raw).map((s, i) => {
    const age = wholeAge(s.fromAge);
    const amount = typedNumber(s[unit]);
    return {
      fromAge: s.fromAge, amount: s[unit], then: s.then, fallsPct: s.fallsPct, age,
      partnerAge: ctx.couple && age !== null && ctx.gap !== null ? age - ctx.gap : null,
      ofStart: unit === 'perMonth' ? shownShare(amount, ctx.first) : null,
      ofBudget: unit === 'perMonth' && ctx.budgetMonthly !== null ? shownShare(amount, ctx.budgetMonthly) : null,
      errors: { fromAge: errors[stepBox(q, i, 'fromAge')], [unit]: errors[stepBox(q, i, unit)], then: errors[stepBox(q, i, 'then')], fallsPct: errors[stepBox(q, i, 'fallsPct')] }
    };
  });
  const shaped = typedShape(q, raw);

  // the picture: from the start (with "show me ages", from today) to the end of the plan
  let chart = null;
  let below = null;
  const from = ctx.startAge !== null ? ctx.startAge : ctx.youAge;
  const years = from !== null && ctx.endAge !== null ? ctx.endAge - from : 0;
  const figures = years > 0 ? yearFigures(modelShape(q, raw), ctx.first, from, years) : null;
  if (figures) {
    const ess = unit === 'perMonth' ? ctx.essentials : null;
    const list = figures.map((value, y) => {
      const age = from + y;
      return { age, partnerAge: ctx.couple && ctx.gap !== null ? age - ctx.gap : null, value, below: ess !== null && value < ess - 0.005 };
    });
    const firstBelow = list.find((y) => y.below);
    if (firstBelow) below = { age: firstBelow.age, amount: ess };
    chart = {
      unit, years: list, essentials: ess, layers: false, couple: ctx.couple, gap: ctx.gap,
      bands: { goSlow: 75 + ctx.olderBy, noGo: 85 + ctx.olderBy },
      list: typedList(ctx, unit, raw, q, from)
    };
  }

  const firstErrors = { then: errors[thenPath(q)], fallsPct: errors[fallsPath(q)] };
  const stepsError = errors[stepsPath(q)] || null;
  return {
    q, base, unit, open: state.ui.open.includes('shape'), couple: ctx.couple, youAge: ctx.youAge, startAge: ctx.startAge, startKind: ctx.startKind,
    endAge: ctx.endAge, first: ctx.first, essentials: ctx.essentials, then, fallsPct: typeof raw[fallsPath(q)] === 'string' ? raw[fallsPath(q)] : '',
    firstErrors, steps, stepsError, shaped, list: typedList(ctx, unit, raw, q, ctx.startAge), note: d.shapeNote || null, canUndo: !!d.shapeUndo,
    rescaleDue: unit === 'perMonth' && steps.length > 0 && typeof d.shapeBase === 'number' && ctx.first !== null && d.shapeBase !== ctx.first,
    below, chart
  };
}

/**
 * The picture of every year on an answer whose spending changes with age (spending-shape.md 4.4): the answer's own rows
 * (result.byYear, at the amount the answer is about — A and B as typed, C the careful amount), each year what the
 * household has after tax, the part its State Pension and other pensions (and pay, and part-time work) pay, and the part
 * from the pension and savings. null for a flat answer (no byYear). Nothing is worked out but the split of each bar.
 */
export function answerShapeChart(state, q) {
  const answer = state.answers[q];
  const r = answer && answer.result;
  if (!r || !Array.isArray(r.byYear) || !r.byYear.length) return null;
  const ctx = shapeContext(state, q);
  const ess = ctx && ctx.essentials !== null ? ctx.essentials : null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const years = r.byYear.map((row) => {
    const value = num(row.takeHome);
    const anyway = num(row.statePension) + num(row.finalSalary) + num(row.fromWork) + num(row.fromPay);
    const income = Math.max(0, Math.min(value, anyway));
    const partner = row.ages && typeof row.ages.partner === 'number' ? row.ages.partner : null;
    return { age: row.age, partnerAge: partner, value, income, pots: Math.max(0, value - income), below: ess !== null && value < ess - 0.005 };
  });
  const first = r.byYear[0];
  const gap = first.ages && typeof first.ages.you === 'number' && typeof first.ages.partner === 'number' ? first.ages.you - first.ages.partner : null;
  const olderBy = gap !== null && gap > 0 ? gap : 0;
  const list = q === 'c' ? r.shapeAt && r.shapeAt[r.level || 'balanced'] : r.spendShape;
  return {
    unit: 'perMonth', years, essentials: ess, layers: true, couple: gap !== null, gap,
    bands: { goSlow: 75 + olderBy, noGo: 85 + olderBy },
    list: Array.isArray(list) ? list : []
  };
}

// ---- the saved plans, read-only (research/v7/your-plan.md 1.2, 1.3) ------------------------------------------------------

/**
 * The "Your plans" screen: the session's state, and — once the plans are read and the plan source has read them for the
 * screen (plans.view, from src/answers/plan/read.js) — their rows in groups.
 * @returns {{ session, status: 'none'|'checking'|'reading'|'read'|'failed', source, readAt, groups, usedUp, count }}
 */
export function plansView(state) {
  const session = state.session || { kind: 'none' };
  const plans = state.plans;
  const view = plans && plans.status === 'read' && plans.view && plans.view.today === state.env.today ? plans.view : null;
  const status = plans ? (plans.status === 'read' && !view ? 'reading' : plans.status) : session.kind === 'none' ? 'none' : 'checking';
  return { session, status, source: plans ? plans.source : null, readAt: plans ? plans.readAt : null, groups: view ? view.rows : [], usedUp: !!(plans && plans.usedUp), count: plans ? plans.list.length : 0 };
}

/**
 * The plan menu on "Your plans" (research/v7/road-to-7.md step 11): the box or confirm open on a row, the action under way,
 * the last problem (with its detail in words), the toast (no Undo), "Open a downloaded copy" open or closed, the visitor's
 * meter. The rows' example and main flags come with the rows (read.js planRows). Nothing worked out here.
 */
export function plansMenuView(state) {
  const ui = state.ui || {};
  const saving = ui.saving && ['rename', 'copy', 'main', 'delete', 'open', 'example', 'bringIn', 'close', 'deleteSeveral'].includes(ui.saving.kind) ? ui.saving : null;
  return {
    action: ui.action || null,
    saving,
    problem: ui.saveProblem ? { planId: ui.saveProblem.planId, problem: ui.saveProblem.problem, detail: ui.saveProblem.detail || null } : null,
    toast: ui.toast && ui.toast.kind === 'done' ? ui.toast : null,
    openCopy: Array.isArray(ui.open) && ui.open.includes('openCopy'),
    guest: ui.guest || { minutes: 0, usedUp: false, nag: null },
    several: severalView(state)
  };
}

/**
 * "Delete several" (6.59.0): whether the ticks are out, what is ticked (each plan here, by its row: its name and whether it is
 * locked, for the one confirm that names each), whether that confirm is open, whether the deletes are under way, and what the
 * last one did — the names deleted and each plan refused with why.
 */
function severalView(state) {
  const ui = state.ui || {};
  const sv = ui.several || null;
  const rows = rowsRead(state) || [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const row = (id) => ({ id, name: byId.get(id).name, locked: !!byId.get(id).locked, lockedOn: byId.get(id).lockedOn || null, example: !!byId.get(id).example });
  const ticked = sv ? sv.ticked.filter((id) => byId.has(id)).map(row) : [];
  // what the confirm names and counts: only the plans that can go; with every plan ticked, the one that stays named apart
  const plan = severalPlan(state);
  const going = plan.going.filter((id) => byId.has(id)).map(row);
  const stays = plan.stays && byId.has(plan.stays) ? row(plan.stays) : null;
  return { open: !!sv, ticked, ids: ticked.map((t) => t.id), going, stays, locked: going.filter((t) => t.locked),
    confirm: !!(sv && sv.confirm), step: sv && sv.confirm && sv.step === 2 ? 2 : 1, working: !!(ui.saving && ui.saving.kind === 'deleteSeveral'), done: ui.severalDone || null };
}

/**
 * What "Delete several" deletes, with the ticks as they are (the reducer's plans/deleteSeveral and the confirm read the same):
 *   going   the ids ticked, in the list's order — but for, when every plan here is ticked, the one that stays (the last plan
 *           is never deleted: the main plan when it is ticked and not the example, else the first of the person's own), so
 *           the confirm counts and names only the plans that can go
 *   stays   that plan's id, or null
 *   locked  the ids of the locked plans going: they need the second confirm, as a single delete of one does
 */
export function severalPlan(state) {
  const sv = state.ui && state.ui.several;
  const list = state.plans && Array.isArray(state.plans.list) ? state.plans.list.map((e) => e && e.plan).filter((p) => p && p.id != null) : [];
  const ticked = sv && Array.isArray(sv.ticked) ? list.filter((p) => sv.ticked.includes(String(p.id))) : [];
  const own = (p) => p.example !== true;
  const stays = ticked.length && ticked.length === list.length ? (ticked.find((p) => p.isActive === true && own(p)) || ticked.find(own) || ticked[0]) : null;
  const going = ticked.filter((p) => p !== stays);
  const locked = (p) => !!(p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
  return { going: going.map((p) => String(p.id)), stays: stays ? String(stays.id) : null, locked: going.filter(locked).map((p) => String(p.id)) };
}

/**
 * The account page (road-to-7.md step 11): who is signed in, the form shown, what is under way, the problem, the note, the
 * confirm, the deletion; and (7.11.0) the view the site opens in, once the account's settings are read: the one pressed
 * (7.11.1: 'full' when none was chosen, ViewChoice.openingView; none while the settings could not be read, `unread`).
 */
export function accountView(state) {
  const session = state.session || { kind: 'none' };
  const acc = (state.ui && state.ui.account) || { mode: 'signIn', busy: null, problem: null, note: null, confirm: null, deleted: null };
  const p = state.ui && state.ui.profile;
  const view = p ? { pressed: p.unread ? null : openingView(p), unread: p.unread === true } : null;
  return { session, email: session.email || null, mode: acc.mode, busy: acc.busy, problem: acc.problem, note: acc.note, confirm: acc.confirm, deleted: acc.deleted, view };
}


/**
 * The pages where the visitor's meter is about plans kept in this window (7.5.0): "Your plans" and a plan's own pages. The
 * questions — the front door, every question's steps, its Keep step, What's new, the assumptions — have no limit and no
 * reminder: the meter counts, reminds and stops only here (effects/guestMeter.js counting reads the same list).
 */
export const METERED_SCREENS = Object.freeze(['plans', 'plan']);
export const metered = (state) => !!state.route && METERED_SCREENS.includes(state.route.screen);

/**
 * The visitor's state for the shell (road-to-7.md step 11): the reminder due and the stop (used up, nobody signed in) — both
 * on the plan pages only since 7.5.0, never on a question (METERED_SCREENS) — and the hand-over offer, anywhere.
 */
export function guestView(state) {
  const g = (state.ui && state.ui.guest) || { minutes: 0, usedUp: false, nag: null };
  const session = state.session || { kind: 'none' };
  const here = metered(state);
  return { minutes: g.minutes, usedUp: g.usedUp, nag: here ? g.nag : null, stop: here && g.usedUp && session.kind === 'nobody', bringIn: (state.ui && state.ui.bringIn) || null };
}

/** What's new (road-to-7.md step 11): the pop-up's entries, the page's data, the version this page is. */
export function newsView(state) {
  const n = (state.ui && state.ui.news) || { popup: null, page: null, seen: null };
  return { popup: n.popup, page: n.page, current: state.env.appVersion };
}
/** "Assumptions and data" (road-to-7.md step 11b): the figures the effect loaded (ui.assumptions), or that they are opening or could not be read. */
export function assumptionsView(state) {
  const a = state.ui && state.ui.assumptions;
  return { facts: a && a.facts ? a.facts : null, failed: !!(a && a.failed), opening: !a };
}

/** The "Your plan" screen for the route's plan and step: the source's reading of it, or { found: false } until it is there. */
/**
 * "About you and when" (research/v7/editing-in-v7.md 2): the plan source's reading of the step for the route's plan, with
 * what was typed laid over it (the reading already carries the typed text: planSource.js hands the draft to aboutOf), and
 * which problems to show — a box's once it has been left, every box's once Save has been pressed. Nothing worked out here.
 */
export function aboutView(state) {
  const v = editView(state, 'about');
  return v;
}
/** "Money that comes in anyway" (editing-in-v7.md 7): the same reading for the second step (page.income). */
export function incomeView(state) {
  return editView(state, 'income');
}
/** "What you spend" on a saved plan (editing-in-v7.md 8): the same reading for the third step (page.spend). */
export function planSpendView(state) {
  return editView(state, 'spend');
}
/** "Your pots and tax" (editing-in-v7.md 9): the same reading for the fourth step (page.pots). */
export function planPotsView(state) {
  return editView(state, 'pots');
}
/**
 * "Does it last?" (editing-in-v7.md 10): the same reading for the fifth step (page.lasts) — the dials — with the run: its
 * status for THIS plan's key (state.lasts: working, done, failed; the progress and the slow flag), and the words of the
 * result the plan source read from it (page.lasts.verdict, worked out there, never here); `fresh` says the result is for
 * the plan as it is now, else it is an older run's, shown greyed while the new one is under way.
 */
export function planLastsView(state) {
  const v = editView(state, 'lasts');
  if (!v.found) return v;
  const L = state.lasts || { key: null, status: 'idle', reason: null, result: null, progress: null, slow: false };
  const mine = L.key === v.runKey;
  const open = Array.isArray(state.ui && state.ui.open) ? state.ui.open : [];
  // Try a change (way-and-mix.md 4): the boxes' problems show once left or once "Try it" has been pressed, as the dials' do
  const tryFields = v.try ? v.try.fields.map((f) => ({ ...f, error: v.draft.touched.includes(f.path) || v.draft.asked || (L.tried && mine) ? f.error : null })) : [];
  return { ...v, run: { status: mine ? L.status : 'idle', reason: mine ? L.reason || null : null, progress: mine ? L.progress : null, slow: mine ? L.slow : false, fresh: mine && L.status === 'done' && !!v.verdict },
    try: v.try ? { ...v.try, fields: tryFields, open: open.includes('tryOpen') || !!(L.tried && mine), confirm: open.includes('tryConfirm') } : null,
    // the year-by-year tables (road-to-7.md step 11b): closed until opened
    scheduleOpen: open.includes('lastsSchedule'), glidepathOpen: open.includes('lastsGlidepath') };
}
/**
 * "The mix" (way-and-mix.md 3.2): the plan source's reading of the step (page.mix: the boxes, the funds, the paste, the tries
 * and the comparison in words, worked out there from state.mix and state.lasts) with the open blocks (ui.open: the paste box,
 * the example list), the write's state (ui.saving kind 'save' or 'mix'), the problem and the toast.
 */
export function planMixView(state) {
  const v = editView(state, 'mix');
  if (!v.found) return v;
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  // the funds cards' boxes are marked as the fields are: once left, or once Save is pressed
  const show = (path) => v.draft.asked || v.draft.touched.includes(path);
  const funds = v.lists && v.lists.funds ? { ...v.lists.funds, cards: v.lists.funds.cards.map((c) => ({ ...c, fields: c.fields.map((f) => ({ ...f, error: show(f.path) ? f.error : null })) })) } : null;
  return { ...v, lists: { funds }, pasteOpen: open.includes('mixPaste') || !!(v.paste && v.paste.text), exampleOpen: open.includes('mixExample') };
}
/**
 * "How the money is taken" (way-and-mix.md 2.2): the plan source's reading of the step (page.way: the reading and the cards from
 * state.ways, worked out there) with the nine-way run's status for THIS plan's key (state.ways: working, done, failed; the
 * progress and the slow flag), the write's state (ui.saving kind 'way'), the open confirm and "More columns" (ui.open).
 */
export function planWayView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  const way = page && page.way && r && r.screen === 'plan' && r.step === 'way' && page.forId === r.planId ? page.way : null;
  if (!way || !way.found) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  const W = state.ways || { key: null, status: 'idle', reason: null, progress: null, slow: false };
  const mine = W.key === way.runKey;
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  return {
    ...way,
    run: { status: mine ? W.status : 'idle', reason: mine ? W.reason || null : null, progress: mine ? W.progress : null, slow: mine ? W.slow : false },
    more: open.includes('waysMore'), confirm: open.includes('wayConfirm'),
    saving: ui.saving && ui.saving.planId === way.id ? ui.saving : null,
    problem: ui.saveProblem && ui.saveProblem.planId === way.id ? ui.saveProblem.problem : null,
    toast: ui.toast && ui.toast.planId === way.id ? ui.toast : null
  };
}
/**
 * The budget on a saved plan (research/v7/road-to-7.md step 11b): the plan source's reading of the step (page.budget: the lines
 * with their boxes, hints and nudges, the one-offs, the phases, the totals, the spreadsheet opened, from answers/plan/budget.js
 * with what was typed) with the open confirm (ui.open: budgetReset), the write's state, the problem and the toast. Nothing
 * worked out here.
 */
export function planBudgetView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  const b = page && page.budget && r && r.screen === 'plan' && r.step === 'budget' && page.forId === r.planId ? page.budget : null;
  if (!b || !b.found) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  const pd = state.draft && state.draft.plan && state.draft.plan.id === b.id ? state.draft.plan : null;
  return {
    ...b,
    touched: pd && Array.isArray(pd.touched) ? pd.touched : [],
    resetOpen: open.includes('budgetReset'),
    saving: ui.saving && ui.saving.planId === b.id ? ui.saving : null,
    problem: ui.saveProblem && ui.saveProblem.planId === b.id ? ui.saveProblem.problem : null,
    toast: ui.toast && ui.toast.planId === b.id ? ui.toast : null
  };
}
/**
 * The home's "Are you paying in enough?" (7.12.0): the verdict the plan source read for the home (page.saver, the same key as
 * What you pay in's) and the run held for it — null for a plan not saving.
 */
export function homeSaverView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && r && r.screen === 'plan' && !r.step && plans.view.page.forId === r.planId ? plans.view.page : null;
  const v = page ? page.saver : null;
  if (!v) return null;
  if (!v.ok) return { verdict: v, run: null, block: saverBlockOf(v, null) };
  const S = state.saver;
  const run = S && S.key === v.key ? { status: S.status === 'idle' ? 'working' : S.status, result: S.result, reason: S.reason } : { status: 'working', result: null, reason: null };
  // the block's lines, the same reader as the full view's Saving tab (answers/plan/saverBlock.js)
  return { verdict: v, run, block: saverBlockOf(v, run) };
}
/** "What you pay in" (road-to-7.md step 11b): the same reading as an editing step's (page.saving), plus the record's write under way. */
export function planSavingView(state) {
  const V0 = editView(state, 'saving');
  if (!V0.found) return V0;
  // "What you want" (7.12.0): its boxes' problems shown as every box's are, once left or once Save is pressed
  const show = (path) => V0.draft.asked || V0.draft.touched.includes(path);
  const V = V0.want ? { ...V0, want: { ...V0.want, fields: V0.want.fields.map((f) => ({ ...f, error: show(f.path) ? f.error : null })) } } : V0;
  // the plan's verdict (research/saving-enough-and-check-in.md 4.4): the run held for THIS plan's figures, by its key; while
  // the runner has not started it yet, it is due ('working' with no result)
  const v = V.verdict;
  const S = state.saver;
  const run = !v || !v.ok ? null
    : S && S.key === v.key ? { status: S.status === 'idle' ? 'working' : S.status, result: S.result, reason: S.reason }
      : { status: 'working', result: null, reason: null };
  // (ruling Z4) the pay-in as a share of pay, the one reading the home and the full view's block draw
  // (7.26.1) middleNoBuy: the home's line when the way bought cannot be bought by the middle case's pots at the stop
  return { ...V, run, shares: payInSharesOf(v, run && run.result), middleNoBuy: middleNoBuyLineOf(run && run.result) };
}
/**
 * "Check in" (research/saving-enough-and-check-in.md 5.4–5.7; release step R3): the plan source's reading of the step
 * (page.checkin: the boxes with what was typed, how often, the last check-in read, the history, answers/plan/checkIn.js),
 * on #/plan/<id>/checkin and on the pot step's old address, with which problems to show (once a box is left, every box's
 * once "Check in" is pressed), the answer of the check-in just written when it is the last one (`live`: B's own sentences
 * are drawn from it), the write under way, the problem and the toast. Nothing worked out here.
 */
export function planCheckInView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  // (and on the review's address in Saving: a saver's review is the check-in, 7.10.0)
  const v = page && page.checkin && r && r.screen === 'plan' && (r.step === 'checkin' || r.step === 'pot' || r.step === 'review') && page.forId === r.planId ? page.checkin : null;
  if (!v || !v.found) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  const pd = state.draft.plan && state.draft.plan.id === v.id ? state.draft.plan : { id: v.id, values: {}, touched: [], asked: false };
  const show = (path) => pd.asked || pd.touched.includes(path);
  const fields = v.fields.map((f) => ({ ...f, error: show(f.path) ? f.error : null }));
  const ci = state.checkIn;
  const live = ci && ci.planId === v.id && v.latest && ci.date === v.latest.date ? ci.result : null;
  const ui = state.ui || {};
  return {
    ...v, fields, draft: pd, live,
    saving: ui.saving && ui.saving.planId === v.id ? ui.saving : null,
    problem: ui.saveProblem && ui.saveProblem.planId === v.id ? ui.saveProblem.problem : null,
    toast: ui.toast && ui.toast.planId === v.id ? ui.toast : null
  };
}
/**
 * "Your review" (7.10.0; answers/plan/review.js): the plan source's reading on #/plan/<id>/review (page.review: the phase,
 * the choices, the Moving and Living-on-it readings, the boxes), with which problems to show (a box once it is left, every box
 * once "Save this review" is pressed), the write under way, the problem, the toast and the choices open. Nothing worked out here.
 */
export function planReviewView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  const v = page && page.review && r && r.screen === 'plan' && r.step === 'review' && page.forId === r.planId ? page.review : null;
  if (!v || !v.found) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  const pd = state.draft.plan && state.draft.plan.id === v.id ? state.draft.plan : { id: v.id, values: {}, touched: [], asked: false };
  const show = (path) => pd.asked || pd.touched.includes(path);
  const living = v.living ? { ...v.living, fields: v.living.fields.map((f) => ({ ...f, error: show(f.path) ? f.error : null })) } : null;
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  return {
    ...v, living, draft: pd,
    changing: { rule: open.includes('reviewChange.rule'), every: open.includes('reviewChange.every'), moveWindow: open.includes('reviewChange.window'), level: open.includes('reviewChange.level') },
    saving: ui.saving && ui.saving.planId === v.id ? ui.saving : null,
    problem: ui.saveProblem && ui.saveProblem.planId === v.id ? ui.saveProblem.problem : null,
    toast: ui.toast && ui.toast.planId === v.id ? ui.toast : null
  };
}
/**
 * Month by month (research/v7/months-in-v7.md, 7.2.0): the plan source's reading of the step (page.month: the month, its tax
 * year's set-up, the pots as typed, what to draw, the fill offer; answers/plan/month.js) on #/plan/<id>/month, with which
 * problems to show (a box once it is left, every box once Record or Set up is pressed), the write under way, the problem and
 * the toast. Nothing worked out here.
 */
export function planMonthView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  // on #/plan/<id>/month, and on #/plan/<id> when the plan opens on it (a drawing plan's first step)
  const here = r && r.screen === 'plan' && (r.step === 'month' || (!r.step && page && page.current === 'month'));
  const v = page && page.month && here && page.forId === r.planId ? page.month : null;
  if (!v || !v.found) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  const pd = state.draft.plan && state.draft.plan.id === v.id ? state.draft.plan : { id: v.id, values: {}, touched: [], asked: false };
  const show = (path) => pd.asked || pd.touched.includes(path);
  const shownErrors = Object.fromEntries(Object.entries(v.errors || {}).filter(([path]) => show(path)));
  const setUpErrors = v.setUp ? Object.fromEntries(Object.entries(v.setUp.errors || {}).filter(([path]) => show(path))) : {};
  const ui = state.ui || {};
  return {
    ...v, draft: pd, shownErrors, setUpErrors,
    saving: ui.saving && ui.saving.planId === v.id ? ui.saving : null,
    problem: ui.saveProblem && ui.saveProblem.planId === v.id ? ui.saveProblem.problem : null,
    toast: ui.toast && ui.toast.planId === v.id ? ui.toast : null
  };
}
function editView(state, step) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  const about = page && page[step] && r && r.screen === 'plan' && r.step === step && page.forId === r.planId ? page[step] : null;
  if (!about || !about.found) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  const pd = state.draft.plan && state.draft.plan.id === about.id ? state.draft.plan : { id: about.id, values: {}, touched: [], asked: false };
  const draftKey = JSON.stringify(pd.values);
  const show = (path) => pd.asked || pd.touched.includes(path);
  const fields = about.fields.map((f) => ({ ...f, error: show(f.path) ? f.error : null }));
  // the second step's cards (editing-in-v7.md 7.2): a card's box is marked the same way, once left or once Save is pressed
  const lists = about.lists ? Object.fromEntries(Object.entries(about.lists).map(([L, l]) => [L, { ...l, cards: l.cards.map((c) => ({ ...c, fields: c.fields.map((f) => ({ ...f, error: show(f.path) ? f.error : null })) })) }])) : undefined;
  const ui = state.ui || {};
  return {
    ...about, fields, ...(lists ? { lists } : {}), draft: pd, draftKey, fresh: about.draftKey === draftKey,
    saving: ui.saving && ui.saving.planId === about.id ? ui.saving : null,
    problem: ui.saveProblem && ui.saveProblem.planId === about.id ? ui.saveProblem.problem : null,
    toast: ui.toast && ui.toast.planId === about.id ? ui.toast : null
  };
}
export function planView(state) {
  const plans = state.plans;
  const r = state.route;
  const page = plans && plans.status === 'read' && plans.view && plans.view.page && plans.view.today === state.env.today ? plans.view.page : null;
  if (!r || r.screen !== 'plan' || !page || page.forId !== r.planId || (page.forStep || null) !== (r.step || null)) return { found: false, id: r && r.planId ? r.planId : '', status: plans ? plans.status : 'checking' };
  return { ...page, status: 'read' };
}

/**
 * "Test what you keep against your plan" and "I accept this risk" (7.7.0): the plan source's reading (page.keepTest:
 * answers/plan/keepTest.js keepTestOf, with the re-test held in state.keepTest for this plan as it is now), the confirm open
 * (ui.open: amendConfirm), a write under way for this plan (ui.saving kind 'amend'). Null on a plan that keeps nothing.
 */
export function planKeepTestView(state) {
  const v = planView(state);
  if (!v.found || !v.keepTest) return null;
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  const saving = ui.saving && ui.saving.planId === v.keepTest.planId && ui.saving.kind === 'amend' ? ui.saving : null;
  return { ...v.keepTest, readonly: !!(v.readonly), confirmOpen: open.includes('amendConfirm'), saving };
}

/**
 * "Try the bad years" under C's and D's answers (7.9.0): the amount the answer stands behind, a month after tax — C's take when
 * one is named, else its level's amount; D's spend. Null when the answer has none.
 */
export function stripAmountOf(q, result) {
  if (!result || result.status !== 'ok') return null;
  const v = q === 'c' ? (result.take && typeof result.take.perMonth === 'number' ? result.take.perMonth : result.levels && result.levels[result.level] ? result.levels[result.level].monthly : null)
    : q === 'd' ? (result.spend ? result.spend.perMonth : null) : null;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * The strip under C's or D's answer: shown only on a final answer with a figure (the button runs only on a press), its rows
 * only while they are for the answer on screen (its inputsKey). Null when there is nothing to try.
 */
export function stressStripView(state, q) {
  if (state.env && state.env.stressStrip === false) return null;   // switched off (rules.js STRESS.strip, told by its effect)
  const answer = state.answers && state.answers[q];
  if (!answer || answer.status !== 'final' || !answer.result || answer.result.status !== 'ok') return null;
  const perMonth = stripAmountOf(q, answer.result);
  if (perMonth === null) return null;
  const St = state.stressStrip;
  const mine = St && St.q === q && St.key === answer.inputsKey ? St : null;
  return { q, inputsKey: answer.inputsKey, perMonth, status: mine ? mine.status : 'idle', reason: mine ? mine.reason : null, result: mine && mine.status === 'done' ? mine.result : null };
}

/**
 * "Try the bad years" (7.9.0): the plan source's reading on "Does it last?" (page.lasts.stressPanel: answers/plan/stressPanel.js
 * stressPanelView, with the rows held in state.stressPanel for this plan as it is now), whether the plan can be changed here
 * (not closed, not shown as saved), each row's confirm open (ui.open: stressConfirm.<row>), a write under way for this plan
 * (ui.saving kind 'amend' with a row), its problem, and the toast of an accept or a withdraw on a row. Null off that page.
 */
export function planStressView(state) {
  const L = editView(state, 'lasts');
  if (!L.found || !L.stressPanel) return null;
  const v = L.stressPanel;
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  const saving = ui.saving && ui.saving.planId === v.planId && ui.saving.kind === 'amend' && ui.saving.amend ? ui.saving : null;
  const problem = ui.saveProblem && ui.saveProblem.planId === v.planId && !ui.saving ? ui.saveProblem.problem : null;
  const toast = ui.toast && ui.toast.planId === v.planId && ui.toast.op === 'amend' && ui.toast.line && /^stress/.test(ui.toast.line.id || '') ? ui.toast : null;
  const readonly = !!(L.readonly || v.closed);
  // the page above the panel has its answer ("Does it last?" done for this plan as it is, failed, or nothing to run): only
  // then does the panel name itself as the place an address can send the keyboard — drawn earlier, the answer arriving
  // above it pushes it screens down the page
  const run = planLastsView(state).run || { status: 'idle' };
  const settled = !L.runKey || run.status === 'failed' || (run.status === 'done' && run.fresh !== false);
  return { ...v, readonly, settled, confirmOpen: open.filter((x) => x.startsWith('stressConfirm.')).map((x) => x.slice('stressConfirm.'.length)), saving, problem, toast,
    // hidden when the plan's own test says this way of drawing cannot be bought
    hidden: !!(L.verdict && L.verdict.ok === false && L.verdict.id === 'lasts.unaffordable') };
}

/**
 * The lock, the unlock and a new version of the document (research/v7/road-to-7.md step 6): what the route's plan page
 * draws beside its reading — a write under way for THIS plan (ui.saving: lock | unlock | document, or an editing step's save),
 * the problem of the last one, the toast with Undo, and which confirm step is open (ui.open: lockConfirm, unlockConfirm,
 * documentConfirm). Nothing worked out here.
 */
export function planActionsView(state) {
  const r = state.route;
  const id = r && r.screen === 'plan' && r.planId ? r.planId : null;
  const ui = state.ui || {};
  const open = Array.isArray(ui.open) ? ui.open : [];
  return {
    id,
    saving: id && ui.saving && ui.saving.planId === id ? ui.saving : null,
    problem: id && ui.saveProblem && ui.saveProblem.planId === id ? ui.saveProblem.problem : null,
    // 7.12.0: what a refusal carries for its words (the lock's fit)
    problemDetail: id && ui.saveProblem && ui.saveProblem.planId === id && ui.saveProblem.detail ? ui.saveProblem.detail : null,
    toast: id && ui.toast && ui.toast.planId === id ? ui.toast : null,
    confirm: open.includes('lockConfirm') ? 'lock' : open.includes('unlockConfirm') ? 'unlock' : open.includes('documentConfirm') ? 'document' : null
  };
}

/** "Lock the plan" (road-to-7.md step 6): the plan page's reading of the lock step (read.js lockStep), with the actions above. */
export function planLockView(state) {
  const v = planView(state);
  if (!v.found) return v;
  const step = v.steps.find((s) => s.id === 'lock') || null;
  return { ...v, lock: step, ...planActionsView(state) };
}

/**
 * The header's "Show everything" on a plan page (7.3.2; its words from 7.11.0): the full view opens on THE PLAN ON SCREEN,
 * at the page matching the step, through the same hand-over as "Change this" (plan/change). Before 7.3.2 it was a plain
 * address, so the full view opened the account's usual plan on its own last tab — another plan than the one viewed,
 * where a change would have gone to the wrong plan. A step with a page of its own opens that page (each value a services/OpenPlace.js
 * PLACES key; tests/v7/shell/previousLink.test.js holds them to it). The plan's home opens the full view's home of that
 * plan (7.11.0, the `home` place): the tab it opens that plan on anyway (LifeStage.openingTab), with
 * its banner on top — the one home both views read (answers/plan/home.js homeOf). So does the review: the full view has no
 * review page of its own (its banner sends a review to the simple view), and a plan not locked has no plan document.
 */
export const FULL_PLACE = Object.freeze({
  month: 'month', where: 'document', pot: 'potRecord', checkin: 'onCourse', saving: 'saving', budget: 'budget',
  lock: 'lock', hold: 'hold', move: 'move', household: 'household', review: 'home',
  about: 'about', income: 'income', spend: 'spend', pots: 'pots', lasts: 'test', way: 'way', mix: 'allocation'
});

/** { planId, place, back } for the plan on screen, or null (not a plan page, or the plan is not among those read). */
export function fullLinkView(state) {
  const r = state.route;
  if (!r || r.screen !== 'plan' || typeof r.planId !== 'string' || !r.planId) return null;
  const rows = rowsRead(state);
  const row = rows ? rows.find((x) => x && String(x.id) === r.planId) : null;
  if (!row) return null;
  // "Try the bad years" named in the address (7.9.0: #/plan/<id>/lasts?focus=stress): the planner's Scenarios page
  const place = r.step === 'lasts' && r.focus === 'stress' ? 'badYears' : (r.step && FULL_PLACE[r.step]) || 'home';
  return { planId: r.planId, place, back: `#/plan/${r.planId}` + (r.step ? `/${r.step}` : '') };
}

/**
 * "Bring your plans up to date" (7.25.0): what the page draws, or null when it is not shown. Shown to a signed-in person whose
 * account holds a plan below a step that asks (plans.upToDate, read by the plan source), whatever the address — and, after
 * the press, until "Carry on" (ui.upToDate.result), even once the plans read again ask nothing.
 */
export function upToDateView(state) {
  if (!state || !state.session || state.session.kind !== 'in') return null;
  const plans = state.plans;
  const ui = state.ui && state.ui.upToDate ? state.ui.upToDate : {};
  const reading = plans && plans.source === 'account' && plans.upToDate ? plans.upToDate : null;
  if (!reading && !ui.result) return null;
  return { plans: reading ? reading.plans : [], ui };
}
