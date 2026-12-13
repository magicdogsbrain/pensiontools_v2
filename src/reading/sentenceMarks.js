/**
 * Marks inside a sentence an answer wrote (lead4.md G1), the same way in both views. A sentence is { parts }: strings,
 * { fixed } counts and { key, kind } figures (answers/shared/format.js partText). The marks are found once here and drawn
 * by each view: the simple view's Sentence (src/v7/components/Sentence.jsx) and the full view's HTML (sentenceHtml).
 *
 *   groupParts(parts, source, { keys, finds })   [{ fact | null, items: [{ part, text }] }]: the parts in order, with the
 *                                                figures of the register gathered under their fact. `keys` is
 *                                                { partKey: factId }; `finds` is [[RegExp with one group, factId], …] over
 *                                                the sentence's text (a chance said in words and counts). A find whose
 *                                                edge falls inside a figure is left unmarked.
 *   sentenceHtml(s, source, marks, esc)          the sentence as HTML, each mark a span (src/reading/mark.js)
 *
 * The saver's block (SAVER_MARKS): which figure of the answer's sentences is which fact, by the block's line id.
 */
import { partText } from '../answers/shared/format.js';
import { markFact, FIXED_CHANCE_WORDS } from './mark.js';
import { FACT, BUCKETS, factId } from './facts.js';

export function groupParts(parts, source, { keys = {}, finds = [] } = {}) {
  // each part with its text; strings may be split at a find's edges
  let items = (parts || []).map((part) => ({ part, text: partText(part, source) }));
  const ranges = [];
  const textOf = () => items.map((x) => x.text).join('');
  const splitAt = (pos) => {
    let at = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const end = at + it.text.length;
      if (pos === at || pos === end) return true;
      if (pos > at && pos < end) {
        if (typeof it.part !== 'string') return false;
        const a = it.text.slice(0, pos - at);
        const b = it.text.slice(pos - at);
        items = [...items.slice(0, i), { part: a, text: a }, { part: b, text: b }, ...items.slice(i + 1)];
        return true;
      }
      at = end;
    }
    return pos === at;
  };
  for (const [re, id] of finds) {
    const t = textOf();
    const m = new RegExp(re.source, re.flags.replace('g', '')).exec(t);
    if (!m || m[1] == null || m[1] === '') continue;
    const start = m.index + m[0].indexOf(m[1]);
    const end = start + m[1].length;
    if (ranges.some((r) => start < r.end && end > r.start)) continue;
    // both edges must fall between parts (a string may be cut; a figure may not)
    const before = items.slice();
    if (!splitAt(start) || !splitAt(end)) { items = before; continue; }
    ranges.push({ start, end, fact: id });
  }
  // a keyed figure: its own range, unless a find already holds it
  let at = 0;
  for (const it of items) {
    const end = at + it.text.length;
    const id = it.part && typeof it.part === 'object' && 'key' in it.part ? keys[it.part.key] : null;
    if (id && it.text !== '' && !ranges.some((r) => at < r.end && end > r.start)) ranges.push({ start: at, end, fact: id });
    at = end;
  }
  ranges.sort((a, b) => a.start - b.start);
  const groups = [];
  let pos = 0;
  for (const it of items) {
    const end = pos + it.text.length;
    const r = ranges.find((x) => pos >= x.start && end <= x.end && it.text !== '');
    const last = groups[groups.length - 1];
    if (r && last && last.range === r) last.items.push(it);
    else groups.push({ fact: r ? r.fact : null, range: r || null, items: [it] });
    pos = end;
  }
  return groups.map(({ fact, items: xs }) => ({ fact, items: xs }));
}

export function sentenceHtml(s, source, marks, esc) {
  if (!s || !Array.isArray(s.parts)) return esc(s && s.text ? s.text : '');
  return groupParts(s.parts, source, marks || {}).map((g) => {
    const html = g.items.map((x) => esc(x.text)).join('');
    return g.fact ? markFact(g.fact, html) : html;
  }).join('');
}

/** The chance said in words ("as long as you do 18 times in 20", "about 17 times in 20", "less than once in 20"). */
const CHANCE = /((?:more than |less than |about )?(?:\d+ times|once) in 20)/;

/** "3 of 22" in "3 of 22 gilts bought" / "… gilts held" / "3 of 22 of your plan’s gilts are held": the gilts held, said the
 * same in both views (moveWords.moveStatusOf; answers/plan/held.js heldLadderView: the one count, src/reading/holdings.js). */
export const GILTS_HELD_FIND = /(?:^|: )(\d+ of \d+)(?: of your plan’s)? gilts? (?:bought|held|are held)/;

const LEAD = 'enough.atLevel';
/** The figures of the saver's block (state/saverBlock.js lines), by line id: the same in both views. */
export const SAVER_MARKS = Object.freeze({
  head: { keys: { 'spend.perMonth': FACT.WANT_INCOME } },
  line: { keys: {}, finds: [[CHANCE, FACT.SAVER_CHANCE]] },
  lineEnough: { keys: { [`${LEAD}.payIn`]: FACT.SAVER_ENOUGH, [`${LEAD}.totalPct`]: FACT.SAVER_ENOUGH_PCT } },
  income: { keys: { 'income.bad': FACT.SAVER_INCOME_AT_STOP } },
  enoughHead: { keys: { [`${LEAD}.payIn`]: FACT.SAVER_ENOUGH, [`${LEAD}.totalPct`]: FACT.SAVER_ENOUGH_PCT } },
  enoughLine: { keys: {} }
});

/** The block's own filled lines (not the answer's sentences): which slot holds which fact. */
export const SAVER_SLOTS = Object.freeze({
  want: { amount: FACT.WANT_INCOME, age: FACT.WANT_STOP_AGE },
  nowShare: { pct: FACT.PAY_IN_PCT, ownPct: FACT.PAY_IN_OWN_PCT },
  enoughShare: { pct: FACT.SAVER_ENOUGH_PCT, ownPct: FACT.SAVER_ENOUGH_OWN_PCT },
  now: { takeHome: FACT.PAY_IN_TAKE_HOME, employer: FACT.PAY_IN_EMPLOYER, total: FACT.PAY_IN_TOTAL, ownPct: FACT.PAY_IN_PCT }
});
/** The slots' facts for a block line id ('now.share' → the pay-in's). */
export const saverSlotsOf = (lineId) => (String(lineId).startsWith('now.') ? SAVER_SLOTS.now : SAVER_SLOTS[lineId] || {});

/** The guardrail reading's words (STRESS.guardrail, both views): this year's draw as a share of what the pots hold. */
export const GUARDRAIL_FACTS = Object.freeze({ pct: FACT.WITHDRAWAL_RATE });

/** What was taken this tax year (services/YearPlan.js takenSentence, both views): its figure's key. */
export const TAKEN_FACTS = Object.freeze({ drawn: FACT.TAKEN_YEAR });

/** This tax year's lines (src/reading/thisYear.js thisYearSentences, both views): the plan's figure and the year as set up. */
export const THIS_YEAR_FACTS = Object.freeze({ planYear: FACT.YEAR_PLAN_SAYS, setUpYear: FACT.YEAR_SET_UP, yearMonthly: FACT.YEAR_PER_MONTH, yearTotal: FACT.YEAR_TOTAL });
/** The month a part year was set up from, in the same sentence ("… a month before tax, from September 2026: 7 payments"). */
export const THIS_YEAR_FROM_FIND = /, from ((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}): /;
/** This tax year's sentence marks, keys and finds together (both views). */
/** The day the year was set up, in either sentence ("This tax year was set up on 3 November 2026"): a dated record (R4). */
export const THIS_YEAR_ON_FIND = / set up on (\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4})\b/;
export const THIS_YEAR_MARKS = Object.freeze({ keys: THIS_YEAR_FACTS, finds: [[THIS_YEAR_FROM_FIND, FACT.YEAR_FROM], [THIS_YEAR_ON_FIND, FACT.YEAR_SET_UP_ON]] });

/**
 * Where a pension today is from, dated (src/reading/money.js pensionFromWords, both views; lead4.md R4): the record's month.
 * The move's money sentences (MOVE.status.unlisted*, MOVE.paying.planHas*) also name the pension today and the ISA today.
 */
export const POT_FROM_FIND = /from (?:your last record|your check-in|What you hold), ((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4})\b/;
export const MOVE_MONEY_FINDS = Object.freeze([
  [/Your plan has (£[\d,]+) in your pension/, FACT.POT_TODAY],
  [/in your pension and (£[\d,]+) in your ISA/, FACT.ISA_TODAY],
  [POT_FROM_FIND, FACT.POT_TODAY_AS_OF]
]);

/** The month an income step's figures are priced in ("… a year before tax at April 2026 prices"; src/reading/where.js), both views. */
export const PRICES_FIND = / at ((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}) prices\b/;
export const STEP_FINDS = Object.freeze([[PRICES_FIND, FACT.PRICES_FROM]]);

/**
 * The plan document's own chance and fixed-age count, as it was locked (src/reading/document.js lockedLastsOf, both views):
 * a record beside the live run's lasts.chance and lasts.fixedChance, so marked as its own facts.
 */
export const DOC_LASTS_FINDS = Object.freeze([
  [/counting how long people your age live, [a-z ]+? ((?:more than |less than |about )?(?:\d+ times|once) in 20|in every future we tried|in none of the futures we tried)\./, FACT.DOC_CHANCE],
  [FIXED_CHANCE_WORDS, FACT.DOC_FIXED_CHANCE],
  [/If you live to (\d+),/, FACT.DOC_FIXED_AGE]
]);

/** The household's headline (HOUSEHOLD.verdict.headline, both views): its chance in words. */
export const HOUSEHOLD_CHANCE = Object.freeze({ words: FACT.HOUSEHOLD_CHANCE });

/**
 * The mix by bucket, as a share of the whole in whole percent: the mark holds the number, the "%" is the words' (the simple
 * view's copy writes "Shares {shares}%", so its slot is the number). The held mix (Holdings.proportions, both views) and the
 * plan's own mix (the plan document's first year, both views).
 */
const bucketMarks = (pattern) => Object.freeze(Object.fromEntries(BUCKETS.map((b) => [b, factId(pattern, b)])));
export const HELD_MIX_SLOTS = bucketMarks(FACT.MIX_HELD);
export const PLAN_MIX_SLOTS = bucketMarks(FACT.MIX_PLAN);
export const HELD_PENSION_MIX_SLOTS = bucketMarks(FACT.MIX_HELD_PENSION);
/**
 * A bucket's line, what the pension holds against the plan's mix (src/reading/holdings.js mixAgainstPlanOf: the home, the
 * review, the move page held as it is, in both views): `held` is the pension's held mix, `plan` (the home's `mix`) the plan's
 * own mix. The plan's mix has no gold and trend of its own, so that bucket's plan figure is not a fact.
 */
export const BUCKET_LINE_MARKS = Object.freeze(Object.fromEntries(BUCKETS.map((b) => {
  const plan = b === 'diversifiers' ? null : factId(FACT.MIX_PLAN, b);
  return [b, Object.freeze({ held: factId(FACT.MIX_HELD_PENSION, b), ...(plan ? { plan, mix: plan } : {}) })];
})));
/** The full view's one line of the held mix (Holdings.describeMix: "78% shares · 17% bonds · 5% cash; cost …"). */
export const HELD_MIX_FINDS = Object.freeze(BUCKETS.map((b) => [new RegExp('(\\d+)% ' + b + '\\b'), HELD_MIX_SLOTS[b]]));

/**
 * The words under "Does it last?" / "Will it last?" (OneAnswer's weighted words: w.floor, w.left, w.assumed), the same
 * sentences in both views: which figure in them is which fact. Drawn by the simple view's LastsScreen (markIn) and the full
 * view's verdict block (markWithin).
 */
export const LASTS_FINDS = Object.freeze({
  floor: Object.freeze([[/ran out at (\d+)/, FACT.RUN_OUT_AGE], [/still have (£[\d,]+) a year after tax/, FACT.FLOOR_INCOME]]),
  left: Object.freeze([[/typically (?:left then is )?(£[\d,]+)/, FACT.LEFT], [/best 1 in 10 futures it is (£[\d,]+)/, FACT.LEFT_GOOD]]),
  assumed: Object.freeze([[/About (\d+ in \d+)[^.]*live longer/, FACT.LIVE_LONGER], [/follow each future on to (\d+)/, FACT.FOLLOW_TO]]),
  fixed: Object.freeze([[FIXED_CHANCE_WORDS, FACT.LASTS_FIXED], [/live to (\d+)/, FACT.END_AGE]])
});

/** "Try the bad years" (step F3): the ids of a row's marks, and the figure in its "what it changes" lines and in the floor line. */
export const stressMarksOf = (rowId) => Object.freeze({
  chance: 'stress.' + rowId + '.chance',
  fixed: 'stress.' + rowId + '.fixedChance',
  runsOut: 'stress.' + rowId + '.runsOut',
  verdict: 'stress.' + rowId + '.verdict',
  what: Object.freeze([[/(\d+(?:\.\d+)?%)/, 'stress.' + rowId + '.change']])
});
export const STRESS_FLOOR_FINDS = Object.freeze([[/still have (£[\d,]+)/, FACT.STRESS_FLOOR]]);

// ---- the household check (step F6): both views mark its sentences from these ----------------------------------------

/**
 * The marks of the household's sentences (lead4.md G1; step F6), for both views: a slot that names this plan is its name
 * (plan.name), and `figures` maps the other slots to their facts. `keys` are the slots that may hold a name.
 */
export function householdMarksOf(slots, ownName, keys = [], figures = {}) {
  const marks = { ...figures };
  for (const k of keys) if (slots && ownName && slots[k] === ownName) marks[k] = FACT.PLAN_NAME;
  return marks;
}
/** Each kind of sentence's name slots and figure slots. */
export const HOUSEHOLD_SLOT_MARKS = Object.freeze({
  tested: { names: ['a', 'b'], figures: {} },
  covered: { names: ['short', 'payer'], figures: {} },
  row: { names: ['name'], figures: {} },
  column: { names: ['name'], figures: {} },
  ways: { names: ['a', 'b'], figures: {} },
  starts: { names: ['a', 'b'], figures: { total: FACT.HOUSEHOLD_START_TOTAL, potA: factId(FACT.HOUSEHOLD_START, 'a'), potB: factId(FACT.HOUSEHOLD_START, 'b') } }
});
/** The marks for one sentence of a kind (HOUSEHOLD_SLOT_MARKS), with `extra` figure marks (a row's chance). */
export const householdSlotMarks = (kind, slots, ownName, extra = {}) => householdMarksOf(slots, ownName, HOUSEHOLD_SLOT_MARKS[kind].names, { ...HOUSEHOLD_SLOT_MARKS[kind].figures, ...extra });
/** A row of the verdict's table: its chance's fact (a plan alone, both alone), none for the household's own row (household.chance is the headline's). */
export const householdRowFact = (id) => (id === 'household' ? null : factId(FACT.HOUSEHOLD_ALONE, id));

/**
 * The survivor and care questions' opening words (src/v7/copy/household.js survivor.lead, care.lead): the share of the joint
 * spending the one who is left is taken to need (CHECK_DEFAULTS.spendPct, tested equal) and what nursing care often costs a
 * year, marked where the words already say them, in both views.
 */
export const HOUSEHOLD_LEAD_FINDS = Object.freeze({
  survivor: Object.freeze([[/about (\d+%) of the joint/, FACT.HOUSEHOLD_SURVIVOR_SPEND]]),
  care: Object.freeze([[/costs (£[\d,]+) to/, factId(FACT.HOUSEHOLD_CARE_COST, 'low')], [/to (£[\d,]+) a year/, factId(FACT.HOUSEHOLD_CARE_COST, 'high')]])
});

/**
 * (7.20.0) The sentence explaining a household's tax saving, both views: the words (HOUSEHOLD.split) filled from the answer's
 * `why` (household.js splitView), a clause with nothing in it left out.
 */
export function householdWhyWords(why, W) {
  if (!why) return '';
  const f = (t, x) => String(t).replace(/\{(\w+)\}/g, (m, k) => (x[k] != null ? String(x[k]) : m));
  if (why.plain) return f(W.whyPlain, why);
  const list = why.unused.map((k) => f(k === 'allowance' ? W.whyAllowance : W.whyBand, why)).join(W.whyAnd);
  return f(W.why, { ...why, unused: list ? f(W.whyUnused, { list }) : '' });
}
