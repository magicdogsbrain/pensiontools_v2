/**
 * The register: every fact a person reads in more than one place, and where each place states it in the planner. (Until
 * 7.32.0 the register listed the retired question pages too, as the simple view.)
 *
 * A place is a page and a way to find the fact on it:
 *   - `[data-fact="<id>"]` when the markup has one (read first, always: its visible text, never an attribute);
 *   - otherwise a region (a data-testid, a CSS selector, or the whole page) and a pattern whose first group is the value.
 * A box a person typed into counts as visible text: `input` names it, and its value is what the person sees.
 *
 * Wording belongs to the area that owns the screen, so a pattern holds only the nouns and the figure; a reword that keeps
 * the nouns keeps the place. The value is parsed by the fact's `kind` (read.js).
 *
 * When the planner does not state a fact on a page of its own it says so: `none: 'why'` instead of a list of places.
 *
 * The first twelve facts (brief 2.4) come from the walkers' readings of 7.11.1 (W10's question 1 and the pages named in
 * the scenarios). Owners: FACTS, SAVER, MONTH, MEASURE (the areas of the brief).
 */

/** The planner's pages (`full`, its name since the scenarios began), and how routes.js opens them: a tab and its sub-tab. */
export const PAGES = Object.freeze({
  full: {
    top: { tab: null },
    'stress settings': { tab: 'stress', sub: 'stresssettings' },
    'will it last': { tab: 'stress', sub: 'montecarlo' },
    strategies: { tab: 'strategies' },
    'monthly entry': { tab: 'decision', sub: 'entry' },
    history: { tab: 'decision', sub: 'history' },
    'plan document': { tab: 'decision', sub: 'plandoc' },
    'tax years': { tab: 'decision', sub: 'taxyears' },
    accumulation: { tab: 'accumulation' },
    transition: { tab: 'transition' },
    household: { tab: 'household' },
    review: { tab: 'review' }
  }
});

/** The words the planner uses for the three stages, mapped to one value. */
export const STAGE_WORDS = Object.freeze([
  [/^saving\b|still saving|committed/i, 'saving'],
  [/^moving\b|transition/i, 'moving'],
  [/^living on it\b|running the plan|drawing/i, 'living']
]);

const M = '£([\\d,]+(?:\\.\\d{2})?)';           // a sum of money, its figure the group
const MONTH = '((?:January|February|March|April|May|June|July|August|September|October|November|December) \\d{4})';

/**
 * The register. Each place: { page, region?, input?, find? }. `find` is a RegExp source whose first group is the value;
 * a place with `input` reads the box's value. The `kind` says how the value is read: money, age, month, years, stage,
 * chance (N in 20), text.
 */
export const FACTS = Object.freeze({
  stage: {
    label: 'the stage', owner: 'FACTS', kind: 'stage',
    full: [
      { page: 'top', region: '#scenarioSelector', find: '(?:locked|not locked|unlocked)?\\s*·\\s*([^·\\n]+?)(?:\\s*·|\\n|$)' }
    ]
  },
  'stop.month': {
    label: 'the month work stops', owner: 'FACTS', kind: 'month',
    full: [
      { page: 'stress settings', find: `(?:retire|stop work|stopped work) in ${MONTH}` },
      { page: 'top', region: '#nextStepBanner', find: `stop work in ${MONTH}` }
    ]
  },
  yearsToGo: {
    owner: 'FACTS', kind: 'years',
    full: [
      { page: 'top', region: '#scenarioSelector', find: '(\\d+ years?(?: \\d+ months?)?) to go' },
      { page: 'stress settings', find: 'at \\d+, (\\d+ years?(?: \\d+ months?)?) away' },
      { page: 'accumulation', find: '(\\d+ years?(?: \\d+ months?)?) to go' },
      // the second walk (walkers 9, 4 and 10): the plan document counted to 6 April of the first tax year, a year short of the chip
      { page: 'plan document', find: '(\\d+ years?(?: \\d+ months?)?) to go' }
    ]
  },
  'plan.endAge': {
    label: 'the age the plan runs to', owner: 'FACTS', kind: 'age',
    full: [
      { page: 'stress settings', find: 'Plan runs to age (\\d+)' },
      { page: 'plan document', find: 'Plan runs to age (\\d+)' }
    ]
  },
  'pot.today': {
    label: 'the pot today', owner: 'FACTS', kind: 'money',
    full: [
      { page: 'accumulation', find: `Pension pot ${M} \\(recorded` },
      { page: 'plan document', find: `Pension pot ${M} \\(recorded` }
    ]
  },
  'pot.againstPlan': {
    label: 'the pot set against the plan', owner: 'FACTS', kind: 'money',
    full: { none: 'the full view says it inside the Where you are sentence, beside the pension today; no page states it alone' }
  },
  'pot.atStop': {
    label: 'the pot when work stops', owner: 'SAVER', kind: 'money',
    full: [
      { page: 'stress settings', find: `Pots at retirement in today's money, middle band[^:]*: SIPP ${M}` }
    ]
  },
  'payIn.fromTakeHome': {
    label: 'what leaves take-home pay', owner: 'SAVER', kind: 'money',
    full: [
      { page: 'accumulation', input: '#acNetMonthly' }
    ]
  },
  'payIn.employer': {
    label: "the employer's part", owner: 'SAVER', kind: 'money',
    full: [
      { page: 'accumulation', input: '#acEmployerMonthly' }
    ]
  },
  'payIn.total': {
    label: 'what goes in, in all', owner: 'SAVER', kind: 'money',
    full: [
      { page: 'accumulation', find: `= ${M}/mo` }
    ]
  },
  // This tax year's income, as the year was set up (in this year's prices). Not the plan's income step, which is in the
  // plan's own prices (the lock's, or today's on a draft) and differs from it by the price rise since: that is said on the
  // income page's rail, the Stress settings' "First step … gross, today's money" and the plan document's "Income step N of
  // M: … at <month> prices", and was read here as this year's until 7.12.0 (a pots plan locked at £30,000 and set up for
  // 2026/27 at £31,200 read as two values of one fact). The income page's own pattern also caught the State Pension line.
  'income.thisYear.beforeTax': {
    label: "this year's income before tax", owner: 'MONTH', kind: 'money',
    full: [
      { page: 'tax years', find: `${M}[^\\n]*(?:a year|/yr)` }
    ]
  },
  'income.perMonth.afterTax': {
    label: 'the income a month after tax', owner: 'MONTH', kind: 'money',
    full: [
      { page: 'stress settings', find: `≈ ${M}/mo take-home` }
    ]
  },
  'taken.againstPlan': {
    label: 'what was taken against the plan', owner: 'MONTH', kind: 'money',
    full: [
      { page: 'plan document', find: `Income this tax year before tax: ${M}` }   // (7.32.0) the figure under its one label
    ]
  },
  'statePension.amount': {
    label: 'the State Pension', owner: 'FACTS', kind: 'money',
    full: [
      { page: 'stress settings', input: '#ssSpAnnualAmount' }
    ]
  },
  'statePension.age': {
    label: 'the State Pension age', owner: 'FACTS', kind: 'age',
    full: [
      { page: 'plan document', find: 'State Pension[^\\n]*?from age (\\d+)' }
    ]
  },
  'lasts.chance': {
    label: 'the chance the money lasts', owner: 'MEASURE', kind: 'chance',
    full: [
      // the verdict block's own figure (7.12.0): the page's first "N times in 20" is the "How careful?" list, not the answer
      { page: 'will it last', region: '[data-chance-block] .verdict-heroes', find: '((?:more than |less than |about )?\\d+ times in 20)' }
    ]
  },
  'left.typically': {
    label: 'what is typically left', owner: 'MEASURE', kind: 'money',
    full: [
      { page: 'strategies', find: `typically ${M}` }
    ]
  },
  'due.next': {
    label: 'what is due next', owner: 'FACTS', kind: 'text',
    full: [
      { page: 'top', region: '#nextStepText', find: '((?:record|check in for|review)[^\\n.]*?\\d{4})' }
    ]
  }
});

/** Every fact the brief gates (2.4): the first twelve, some in parts. */
export const GATED = Object.freeze(Object.keys(FACTS));
