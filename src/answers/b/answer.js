/**
 * Question B — "Am I saving enough, and what would be enough to pay in?" (step 4 brief 4.8, with section 10's J9).
 *
 * ONE TEST EVERYWHERE. A life is one future from today through the saving years and the drawing years (lives.js); the
 * money "works" when it lasts to the end age in that whole life, and "careful" is 9 lives in 10. C, A and B are three
 * slices of one function of (stop age, pay-in, spend):
 *   - the pay-in that gets there (the answer) is the least whole £10 a month into the pension at which the WHOLE life
 *     lasts in 9 lives out of 10 — A's "yes" at the stop age — paying in until the stop, then spending the target;
 *   - on course is that test at today's pay-in (= A's verdict at the stop age; `chance` and `wholeLife` are that count);
 *   - stop later is the first later age at which today's pay-in passes it (= A's earliest age that works, above the stop);
 *   - spend less is the careful amount at the stop age with today's pay-in (= A's careful there, = C's careful from that
 *     age with that pay-in);
 *   - more risk while saving is B again one level up; every lever, applied and asked again, gives its own figures.
 * The number stays as a guide: the pot that, if you had exactly that at the stop in every future, pays the spend in 9
 * futures out of 10. It is not the test.
 *
 * Said straight (research/saving-enough-and-check-in.md 2–3, release step R1): the verdict's band (legacyVerdictOf on the same
 * count), what you could spend from the stop paying in as now and the gap to the aim (`verdict`, `income`, `gap`, from
 * figures already worked out), and what would be enough (`enough`, enough.js) — the same test at the share of pay, or the
 * pounds, that is on course and that lasts in 3 futures out of 4, each count asked again at the figure said — with a
 * one-off sum now among the ways (`levers.oneOff`). "Pay in more" is what would be enough, in the person's own kind.
 *
 * Stopping before a pension opens: the savings and the pension are one life. The savings set aside for the closed years
 * (`outside.careful`) carry them in every future tried (CLOSED_YEARS_FAILS), so they never spend the 1-in-10 allowance on
 * their own; what goes into savings each month to get there is `payIn.outside`; the pension pay-in is then solved on the
 * whole life with that saving going in.
 *
 * Pure: the same inputs and env give the same result on every device. Reads no clock, storage, network or screen. Never
 * throws for a bad value: returns status 'invalid' with the problems. Nothing here is saved, and nothing under
 * src/storage or src/firebase is read.
 *
 * @param {object} inputs  checked inputs of SCHEMA_B (unchecked inputs are checked here again)
 * @param {import('../shared/contract.js').Env & { detail?: 'answer' | 'grid' }} env
 * @returns {import('../shared/contract.js').AnswerB}
 *
 * Couples who stop work in different years (research/v7/couples-different-years.md 5.3): the answer is about the person
 * still working — you, or your partner when you have already stopped (askedAbout) — and every stop age here is theirs;
 * the other's stop is fixed, or moves alongside ("when you do"). The number is the pensions of the people still saving,
 * each at their own stop; the pay-in that gets there is shared among them only (by today's ratio, or evenly when nobody
 * pays in now) and goes in until each one's own stop; the savings for the years before a pension opens are measured from
 * where the pay of the one still working stops covering. A couple who have both stopped have no saving question: 'invalid'
 * with partner-stop-after-now (the form shows the retired view). One stop for both: today's answer, figure for figure.
 */
import { SCHEMA_B } from './schema.js';
import { checkInputs, defaults, flatten } from '../shared/validate.js';
import { RULES, SAVING, CLOSED_YEARS_FAILS, accessRiseAffects, LEVEL_FAILS20, drawYearsCap, passes } from '../shared/rules.js';
import { weigherOf, failsBound, runToAgeOfInputs } from '../shared/weigh.js';
import { lifeFactsOf } from '../shared/lastsWords.js';
import { LEVEL_IDS, levelOfInputs, levelBasis, chanceBlock, horizonRuleOf } from '../shared/levels.js';
import { VERSION } from '../../constants.js';
import { validateHousehold, firstOpenAge } from '../shared/household.js';
import { historyEnd, historyStartYear } from '../shared/futures.js';
import { bandIndexes } from '../shared/band.js';
import { outOfTen } from '../shared/format.js';
import { ONE_NAME_SHARE, BANDS, potsShareOf, potsNeedByYear, amountInYear } from '../shared/toEngine.js';
import { livesList } from '../shared/lives.js';
import { savingRows } from '../shared/saving.js';
import { stopAtPlan, stopPlanAtPayIns, createStopRunner, verdictAt, bandAt, phasesAt, savingsNeeded, potNeededAt, potNeeded,
  lastsWithin, verdictAtPayIns, countsAtPayIns, leastPayIn, coverAt, lastsWithinWeighted, potNeededWeighted, verdictAtPot, leftAtStop,
  potRunners, leastPotsOf, weighingPlansOf, coversGapOf } from '../shared/stopAt.js';
import { shortfallOf, runsOutOf } from '../shared/shortfall.js';
import { gridToShow, spendLevelAMonth, handOverToC, askedAbout, stopYearsOf, payInParts } from '../shared/schemaParts.js';
import { apartOf, before2028, payKeepsPensions } from '../shared/apart.js';
import { shapeOfAnswer, markShapeMoves } from '../shared/shapeAnswer.js';
import { toHousehold, payInOf } from './toHousehold.js';
import { sentencesFor, assumedFor, warningsFor, finishTexts, weighWords } from './sentences.js';
import { enoughOf, oneOffSum, reachOf } from './enough.js';
import { spAgeWords } from '../../services/StatePensionStart.js';

const UNITS = { money: 'todays-prices', tax: 'after-tax', period: 'month', who: 'household' };
const RISKS = ['cautious', 'balanced', 'adventurous'];
const round2 = (x) => Math.round(x * 100) / 100;
const noNegZero = (x) => (Object.is(x, -0) ? 0 : x);

/**
 * The years between today and the check of the years before a pension opens: where the pay of the one still working
 * stops covering — the second stop under Half or All while the pay makes up a gap, else the first (A's checkYearOf).
 */
const checkYearOf = (plan) => (!plan.apart ? 0 : plan.apart.payCovers >= 1 || plan.apart.coversGap ? plan.apart.years : 0);

function envProblems(env) {
  const problems = [];
  if (!env || typeof env.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(env.today)) problems.push({ field: 'env.today', messageId: 'required' });
  if (!env || !Number.isInteger(env.futures) || env.futures < 1) problems.push({ field: 'env.futures', messageId: 'required' });
  return problems;
}

/** The fields whose value is the input list's default (decided by value, as C decides it). */
function defaultedFields(inputs, env) {
  const flat = flatten(inputs);
  const d = defaults(SCHEMA_B, flat, env);
  return Object.keys(d).filter((path) => path in flat && flat[path] === d[path]);
}

/** careful / middling / good of a list (the positions of bandIndexes), whole pounds. */
function spread(values) {
  const s = Array.from(values).sort((a, b) => a - b);
  const at = bandIndexes(s.length);
  return { careful: Math.round(s[at.careful]), middling: Math.round(s[at.middling]), good: Math.round(s[at.good]) };
}

/**
 * The household pension at the stop in each life with `payIns` (per person) going in. `only` (couples apart): the people
 * whose pensions count — those still saving, whose pensions the number is.
 */
function pensionsAt(sp, payIns, only = null) {
  const n = sp.n;
  const out = new Float64Array(n);
  sp.kernels.forEach((k, j) => { if (only && !only[j]) return; for (let i = 0; i < n; i++) out[i] += k.pension.A[i] + payIns[j].pension * k.pension.B[i]; });
  return out;
}

/**
 * The drawing years when the asked person stops at `stopAge`: S, their years until it; D, the drawing years; T, the years
 * of life used. Couples apart: each at their own stop (schemaParts.js stopYearsOf) — D runs from the first stop, and the
 * later stop must come before the end and under 45 years after the first (`fits`). One stop for both: as before.
 */
function lifeYearsAt(inputs, stopAge, env = null) {
  const couple = inputs.household === 'couple' && inputs.partner;
  const own = stopYearsOf(inputs, stopAge);
  const list = couple ? [own.you, own.partner] : [own.you];
  const first = Math.min(...list);
  const last = Math.max(...list);
  const S = askedAbout(inputs) === 'partner' ? own.partner : own.you;
  const younger = Math.min(inputs.you.age, couple ? inputs.partner.age : Infinity);
  const cap = drawYearsCap(env);
  // (7.8.0, weighing: on to the later of the end age and the weighting age from the first stop, weigh.js)
  const D = Math.min(cap, runToAgeOfInputs(inputs, first, env) - (younger + first));
  return { S, D, T: first + D, own, fits: D >= 1 && inputs.endAge > younger + last && last - first < cap };
}

/**
 * The years after the stop before any pension can be touched (every pension holder closed): what the savings must pay,
 * today's prices — the closed periods' need after the guaranteed income — and the age the first pension opens. null when
 * a pension is open at the stop.
 * Couples apart: from where the pay of the one still working stops covering (checkYearOf: the second stop under Half or
 * All, the first under "None of it"); a holder is anyone with a pension (the stopped person's as given too), and one still
 * working has nothing open before their own stop; the need is the pots' share of what is spent there.
 * `allOpen`: the month from which every holder's pension is open, on the household's clock — the closed years' tests (the
 * savings that carry them, the saving a month that reaches those) count a run-out before it only: until then a holder is
 * closed and their run has only the savings to pay it; after it, with a pension that cannot run out behind the savings, a
 * run-out is the pension's (stopAt.js savingsNeeded). One person: the month their pension opens.
 */
function outsideOf(plan, H, split, today, sp = null) {
  if (plan.apart) {
    const cy = checkYearOf(plan);
    const holders = plan.people.filter((p, j) => split[j] > 0 || (sp && sp.middling[j].pension > 0));
    if (!holders.length) return null;
    // closed by the earliest pension age at the holder's own stop: the years (from the household's start) until it opens;
    // open there, 0 — a worker who has simply not stopped yet is the pay line's business, not a closed pension
    const shut = holders.map((p) => { const own = p.ageAtStart - p.ageToday + p.join; const open = firstOpenAge(p.ageToday, today, own); return open > p.ageToday + own ? open - p.ageAtStart : 0; });
    if (!shut.every((w) => w > cy)) return null;
    const gap = Math.min(...shut) - cy;
    const amount = plan.shape && plan.shape.r ? closedNeed(plan, H, cy, cy + gap) : plan.periods.filter((per) => per.to > cy && per.from < cy + gap)
      .reduce((s, per) => s + Math.max(0, H * potsShareOf(per) - per.netTotal) * (Math.min(per.to, cy + gap) - Math.max(per.from, cy)), 0);
    return { amount: Math.round(amount), untilAge: plan.startAge + cy + gap, gap, allOpen: Math.max(...shut) * 12 };
  }
  const holders = plan.people.filter((p, j) => split[j] > 0);
  if (!holders.length) return null;
  const waits = holders.map((p) => firstOpenAge(p.ageToday, today, p.ageAtStart - p.ageToday) - p.ageAtStart);
  if (!waits.every((w) => w > 0)) return null;
  const gap = Math.min(...waits);
  const amount = plan.shape && plan.shape.r ? closedNeed(plan, H, 0, gap) : plan.periods.filter((per) => per.from < gap).reduce((s, per) => s + Math.max(0, H - per.netTotal) * (Math.min(per.to, gap) - per.from), 0);
  return { amount: Math.round(amount), untilAge: plan.startAge + gap, gap, allOpen: Math.max(...waits) * 12 };
}

/** What the pots pay in the years [from, to) at a year-0 amount of H, year by year (a shape: spending-shape.md 5.2). */
function closedNeed(plan, H, from, to) {
  const need = potsNeedByYear(plan, H);
  let sum = 0;
  for (let y = Math.max(0, from); y < Math.min(to, plan.years); y++) sum += need[y];
  return sum;
}

/**
 * One stop age as B reads it, built lazily and kept for the answer (the levers and the grid ask about the same ages):
 * the stop plan on the shared lives, today's runner, the closed years' floor and the guide number at a spend, and the
 * one test at any pay-in.
 */
function createAges(inputs, env, lives, ctx) {
  const n = lives.length;
  const cache = new Map();
  const partner = askedAbout(inputs) === 'partner';
  const asked = inputs[partner ? 'partner' : 'you'];
  return function at(stopAge, savingRisk = inputs.savingRisk) {
    const key = `${stopAge}:${savingRisk}`;
    if (cache.has(key)) return cache.get(key);
    const { D, own, fits } = lifeYearsAt(inputs, stopAge, env);
    let row = null;
    if (D >= 1 && fits && stopAge > asked.age && stopAge <= RULES.stopAgeMax) {
      // the asked person stops at `stopAge`: you (as before), or your partner when you have already stopped
      const asked = partner ? { ...inputs, savingRisk } : { ...inputs, savingRisk, stop: { age: stopAge } };
      const { household } = partner ? toHousehold(asked, env, stopAge) : toHousehold(asked, env);
      const sp0 = stopAtPlan(household, inputs.you.age + own.you, env, lives);
      // a couple (the lead's rulings 9 and P): the drawing years are the two plans' that keeping this stop would write, read
      // as one household on two clocks (keep/planPath.js coupleCaseOf; the stop runner draws on it, `sp.couple`, each life
      // from its own pots at each one's stop), the household's split at each amount this stop's phases, the words the
      // two kept plans' own, joined (planPath coupleWordsOf; a couple apart's the household plan's, cut at their years)
      const cc = coupleOnPlans(inputs, sp0, env)
        ? env.planPath.coupleCaseOf('b', asked, env, { lives: longerOf(lives, env), phasesAt: (H) => phasesAt(sp0, H), H0: 12 * spendMonthOf(inputs), saver: keptSaverOf(sp0, stopAge, asked, env), coversGap: coversGapOf(sp0.plan) })
        : null;
      // (B's pay-in searches: at each pay-in tried, the plans keeping the answer there would write — the household's split
      // follows the pots — read on the same lives: makeRunnerAtPayIns, stopPlanAtPayIns)
      const atPayIns = cc ? (payIns) => {
        const s = stopPlanAtPayIns(sp0, payIns);
        const fed = fedAtPayIns(asked, payIns, sp0);
        const c2 = env.planPath.coupleCaseOf('b', fed, env, { lives: longerOf(lives, env), phasesAt: (H) => phasesAt(s, H), H0: 12 * spendMonthOf(inputs), saver: keptSaverOf(s, stopAge, fed, env), coversGap: coversGapOf(s.plan) });
        return createStopRunner({ ...s, plan: env.planPath.coupleWordsOf(sp0.plan, c2), couple: c2 });
      } : null;
      // (`splitAt`, a couple apart: the household's split at an amount as this answer runs it, at the pots as now — what the
      // keep writes each one's part from, so the plans kept are the plans run. Their phases are shown at the pot that would be
      // enough, which splits the money another way; a couple from one tax year's phases are the joined words, whose parts are
      // this split whatever the pots, so the keep reads them as it always has)
      const sp = cc ? { ...sp0, plan: env.planPath.coupleWordsOf(sp0.plan, cc), couple: cc, atPayIns, ...(sp0.plan.apart ? { splitAt: (H) => phasesAt(sp0, H) } : {}) } : sp0;
      // one person whose pension is open at the stop: the drawing years are the plan's that keeping this stop would write
      // (keep/planPath.js; the stop runner draws on it), the saving years this stop plan's own
      // (a saved plan read as B, env.fromPlan: its drawing years are that plan's own at this stop, keep/planPath.js planAtStop)
      const planAt = env.fromPlan ? (H) => env.planPath.planAtStop(env.fromPlan, stopAge, H, env.today) : null;
      const pc = cc || (onPlanPath(inputs, household, sp, env) ? env.planPath.planCaseOf('b', asked, env, { lives, saver: keptSaverOf(sp, stopAge, asked, env), ...(planAt ? { planAt } : {}) }) : null);
      if (pc && !cc) sp.kept = pc;
      const runner = createStopRunner(sp);
      row = { stopAge, sp, runner, household, pc, numbers: new Map(), floors: new Map(), whole: null, band: null };
      // the level and the weights of this stop (7.8.0): the one test at a spend, and the band at the level (on the plan path
      // the kept plan's: its yearly weights from the stop, counted to its plan-to age)
      const weigher = pc ? pc.weigher : weigherOf(sp.plan, inputs, env);
      row.at = { weigher, level: ctx.level, toMonth: pc ? pc.toMonth : 12 * (sp.plan.endAge - sp.plan.startAge) };
      // the spend in this stop's first year: a step at or before a later stop is in force from it (spending-shape.md 6.4);
      // the stop asked about starts before every step, so its amount is the figure as typed
      const f = sp.plan.shape ? sp.plan.shape.a0 : 1;
      row.H = (H) => (f === 1 ? H : H * f);
      // what goes in a month, per person: into the pension at a household total `c` (split as now), into savings at a
      // household total `d` (split evenly, as savings are — couples apart: among those still saving); today's figures are
      // the stop plan's own
      row.payInsAt = (c, d = ctx.savingsInNow) => sp.saving.people.map((p, j) => ({
        pension: c === ctx.now ? p.payIn.total : c * ctx.shares[j],
        savings: d === ctx.savingsInNow ? p.payIn.savings : ctx.savers[j] ? d / ctx.saverCount : 0
      }));
      // the closed years at a spend: what they draw, and the savings at the stop that carry them in every future tried —
      // to the month every pension is open; a run-out after it is the pension's, not theirs (savingsNeeded)
      row.outsideAt = (H) => {
        if (!row.floors.has(H)) {
          const o = outsideOf(sp.plan, row.H(H), sp.split, env.today, sp);
          if (o) o.careful = savingsNeeded(sp, row.H(H), CLOSED_YEARS_FAILS, o.amount, o.allOpen);
          row.floors.set(H, o);
        }
        return row.floors.get(H);
      };
      row.optsAt = (H) => {
        const o = row.outsideAt(H);
        const floor = o ? (o.careful ?? o.amount) : 0;
        return o ? { savingsOf: (i, j) => Math.max(sp.pots[j].savings[i], floor * sp.split[j]) } : {};
      };
      // the guide number at a spend and a count of lives allowed to fail (`guess` brackets the search: a hint only)
      // (`before`, 7.8.0: only a run-out before that month counts — the grid's pots while weighing, to the plan-to age)
      row.number = (H, allowed, guess, guessSpread, before = Infinity) => {
        const k = `${H}:${allowed}:${before}`;
        if (!row.numbers.has(k)) row.numbers.set(k, potNeeded(sp, runner, row.H(H), allowed, { ...row.optsAt(H), ...(Number.isFinite(guess) ? { guess, guessSpread } : {}), ...(Number.isFinite(before) ? { before } : {}) }));
        return row.numbers.get(k);
      };
      // the household pension at the stop in a bad case (the worst 1 in 10) at today's pay-ins: a guess for the number
      row.carefulPot = () => spread(pensionsAt(sp, row.payInsAt(ctx.now))).careful;
      // the one test at pay-ins (c into the pension, d into savings, household totals)
      row.lasts = (H, c, d, allowed) => lastsWithin(sp, row.H(H), row.payInsAt(c, d), allowed);
      // the one test at the level (7.8.0): weighing, the weights of the lives that run out pass the level's twentieths;
      // not weighing, the count at floor(t·n/20) (ctx.allowed.level) — lastsWithin, as before
      row.lastsAtLevel = (H, c, d, first = null) => (row.at.weigher.weighted
        ? lastsWithinWeighted(sp, row.H(H), row.payInsAt(c, d), row.at.weigher, LEVEL_FAILS20[ctx.level], first ? { first } : {})
        : lastsWithin(sp, row.H(H), row.payInsAt(c, d), ctx.allowed.level));
      // the one test in full at pay-ins; weighing, at the level (the weighted chance, the count to the plan-to age, the
      // verdict at the level: verdictAt with `at`); not weighing, the count to the end of the run, as before 7.8.0
      row.countPayIns = (H, payIns, opts = {}) => verdictAtPayIns(sp, row.H(H), payIns, weigher.weighted ? { ...opts, at: row.at } : opts);
      row.count = (H, c, d) => row.countPayIns(H, row.payInsAt(c, d));
      // the test at the level on a full count (`holds`) and stopping once settled (`quick`): weighing, the weights of the
      // lives that run out pass the level's twentieths (rules.js passes); not weighing, at most ctx.allowed.level fail —
      // so every figure "what would be enough" says is the pay-in's own test, at the level (7.8.0)
      row.test = weigher.weighted
        ? { holds: (v) => passes(v.sumW, sp.n, LEVEL_FAILS20[ctx.level]), quick: (Hy, payIns, opts = {}) => lastsWithinWeighted(sp, Hy, payIns, weigher, LEVEL_FAILS20[ctx.level], opts) }
        : { holds: (v) => v.fails <= ctx.allowed.level, quick: (Hy, payIns, opts = {}) => lastsWithin(sp, Hy, payIns, ctx.allowed.level, opts) };
      row.wholeNow = (H) => (row.whole && row.whole.H === H ? row.whole.v : (row.whole = { H, v: verdictAt(sp, runner, row.H(H), row.at) }).v);
      row.bandNow = () => row.band || (row.band = bandAt(sp, runner, null, { weigher: row.at.weigher, levels: [ctx.level], toMonth: row.at.toMonth }));
    }
    cache.set(key, row);
    return row;
  };
}

/**
 * ONE PERSON IS ON THE PLAN PATH (7.12.0, one answer for the same household; lead4-engine.md P, ruling 8): the drawing
 * years of each stop are the plan's that keeping the answer at that stop would write (keep/planPath.js planCaseOf, handed in
 * as env.planPath — answers/index.js answerFor): its config at each amount, its yearly weights from the stop and its
 * plan-to age, each life drawing from its own pots at the stop on its own market from there, as the plan test of a plan
 * still saving runs it. The saving years (each life's pots at the stop, at any pay-in) stay B's own. Not (yet) on it: a
 * couple (the household run, ruling 9), your partner asked about, a spending shape, no pension at the stop or one still
 * closed there, and the test devices env.mix and env.householdRoute.
 */
function onPlanPath(inputs, household, sp, env) {
  // (a saved plan's own mix, env.mix beside env.fromPlan, is the plan's: its drawing years are the plan itself)
  if (!(env.planPath && typeof env.planPath.planCaseOf === 'function') || (env.mix && !env.fromPlan) || env.householdRoute) return false;
  if (inputs.household === 'couple' || askedAbout(inputs) === 'partner' || household.shape) return false;
  // (a pension at the stop, in the middle of the lives: a kept plan with none draws its target untaxed from savings alone,
  // so it is no plan to put the pension the searches try into)
  const you = household.people[0];
  return firstOpenAge(you.age, env.today, sp.S) <= you.age + sp.S;
}

/**
 * A COUPLE IS ON THE PLAN PATH (the lead's rulings 9 and P, step P5): every stop of a couple runs on the two plans keeping
 * it would write, read as one household on two clocks (keep/planPath.js coupleCaseOf), as A's rows and C do, so B's
 * whole-life count is still A's row. Not on it: a spending shape, and the test devices env.mix and env.householdRoute.
 */
function coupleOnPlans(inputs, sp, env) {
  if (inputs.household !== 'couple' || !inputs.partner || !(env.planPath && typeof env.planPath.coupleCaseOf === 'function')) return false;
  if (env.mix || env.householdRoute || sp.household.shape) return false;
  return env.planPath.couplesOnPlans(sp.plan);
}

/**
 * The inputs as asked with these pay-ins (per person in plan order, { pension, savings } a month): each one still saving
 * paying `pension` in as a total, the household's savings pay-in their sum — the inputs A is asked with at that pay-in.
 */
function fedAtPayIns(inputs, payIns, sp) {
  const fed = { ...inputs };
  sp.saving.people.forEach((p, j) => {
    if (payIns[j].pension !== p.payIn.total) fed[p.who] = { ...fed[p.who], payIn: { kind: 'total', total: payIns[j].pension } };
  });
  const savingsIn = payIns.reduce((t, q) => t + (q.savings || 0), 0);
  if (savingsIn !== (inputs.savingsIn || 0)) fed.savingsIn = savingsIn;
  return fed;
}

/** The lives at least T years long: the answer's own, made longer when the kept plans run further (the same first years). */
const longerOf = (lives, env) => (T) => (T <= lives[0].years ? lives : livesList(lives.length, T, env));

/** The spend as typed, a month (a level's own figure for a level). */
const spendMonthOf = (inp) => (inp.spend.kind === 'level' ? spendLevelAMonth(inp.household, inp.spend.level) : inp.spend.amount);

/**
 * What planSeed reads of B's result at a stop (planPath resultAt 'b'): the stop, what goes in as now, the pots at the stop
 * (each person's, a couple's both), and who the answer is about.
 */
function keptSaverOf(sp, stopAge, inputs, env) {
  const people = inputs.household === 'couple' && inputs.partner ? ['you', 'partner'] : ['you'];
  return {
    S: sp.S, stopAge, ...(sp.saving.people.length === 1 && Number.isInteger(sp.saving.people[0].months) ? { months: sp.saving.people[0].months } : {}), pensionOpens: Object.fromEntries(people.map((who) => [who, firstOpenAge(inputs[who].age, env.today)])),
    ...(askedAbout(inputs) === 'partner' ? { askedAbout: 'partner' } : {}),
    saving: people.map((who, j) => {
      const p = payInOf(inputs[who]);
      return { who, yearsSaving: sp.stops[j].S, payIn: { total: p.total, own: p.own, employer: p.employer },
        potAtStop: { pension: spread(sp.pots[j].pension), savings: spread(sp.pots[j].savings) } };
    })
  };
}

/**
 * Where each life's own pay-in lies, from each life's own least pot (potNeededAt's onLeast, whole £1,000): the life
 * lasts once its household pension at the stop reaches that pot, so its pay-in is between (P − £1,000 − A_i) / B_i and
 * (P − A_i) / B_i (the kernel is linear in what goes in). The quantile of those at `allowed` failures brackets the
 * search; the search itself decides (a couple's pay-in is split as now, the pot by the middling pots: only a hint).
 */
function guessFrom(row, least, allowed, ctx) {
  if (!least) return null;
  const n = row.sp.n;
  const own = ownPayIns(row, least, ctx);
  const lo = Float64Array.from(own.lo).sort();
  const hi = Float64Array.from(own.hi).sort();
  const need = n - allowed;
  return need >= 1 ? { lo: lo[need - 1], hi: hi[need - 1] } : null;
}

/** The lives whose own figure is above c (the ones likely to run out at c), in order. */
function livesAbove(own, c) {
  const out = [];
  for (let i = 0; i < own.length; i++) if (own[i] > c) out.push(i);
  return out;
}

/** Each life's own pay-in, unsorted: between lo[i] and hi[i] it starts to last (guessFrom). */
function ownPayIns(row, least, ctx) {
  const sp = row.sp;
  const n = sp.n;
  const step = SAVING.potStep;
  const top = Math.round(SAVING.potMax / step);
  const lo = new Float64Array(n);
  const hi = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let A = 0, B = 0;
    // (couples apart: the pensions of those still saving — the number's — and no one else's)
    sp.kernels.forEach((k, j) => { if (!ctx.savers[j]) return; A += k.pension.A[i]; B += ctx.shares[j] * k.pension.B[i]; });
    if (least[i] > top) { lo[i] = Infinity; hi[i] = Infinity; continue; }
    const P = least[i] * step;
    hi[i] = A >= P ? 0 : B > 0 ? (P - A) / B : Infinity;
    lo[i] = A >= P - step ? 0 : B > 0 ? (P - step - A) / B : Infinity;
  }
  return { lo, hi };
}

/**
 * (7.12.0, P2.1) A try on B's answer: `try.payIn` (your part in pounds as you typed it, or one figure) or `try.payInPct`
 * (your share of pay) — the slider, "Pay in ±" and "Pay in more" write these, never the boxes you typed as now — and
 * `you.lump`, a one-off sum of your own put in now, which lands with the basic-rate tax added back (× 1.25). Returns the
 * inputs the answer is worked out at (the try in place of what was typed, the lump in the pot; the try's own keys gone)
 * and what was typed beside them, or `tried: null` when nothing differs from what was typed. With no try keys at all the
 * inputs come back as they were given, key for key.
 */
export function tryOf(inp) {
  const t = inp && inp.try;
  const you = inp && inp.you;
  const lump = you && typeof you.lump === 'number' && Number.isFinite(you.lump) && you.lump > 0 ? you.lump : 0;
  if (!t && !(you && 'lump' in you)) return { inputs: inp, tried: null };
  const { try: _gone, ...rest } = inp;
  void _gone;
  const { lump: _l, ...youRest } = you;
  void _l;
  const p = youRest.payIn;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  let payIn = p;
  if (p && t && p.kind === 'share' && num(t.payInPct) && t.payInPct !== p.ownPct) payIn = { ...p, ownPct: t.payInPct };
  // a share of a pay of £0 lands nothing: a try in pounds is your part in pounds (the employer's share of £0 is £0)
  else if (p && t && p.kind === 'share' && !(num(p.pay) && p.pay > 0) && num(t.payIn)) payIn = { kind: 'split', own: t.payIn, employer: 0 };
  else if (p && t && p.kind === 'split' && num(t.payIn) && t.payIn !== p.own) payIn = { ...p, own: t.payIn };
  else if (p && t && p.kind === 'total' && num(t.payIn) && t.payIn !== p.total) payIn = { ...p, total: t.payIn };
  const lands = Math.round(lump * 125) / 100;
  const inputs = { ...rest, you: { ...youRest, payIn, pot: (youRest.pot || 0) + lands } };
  if (payIn === p && !lump) return { inputs, tried: null };
  const was = payInParts(p);
  return {
    inputs,
    tried: {
      payIn: payIn !== p,
      // what was typed as now: in all, and (a share) the share in all
      now: was.total, nowPct: p && p.kind === 'share' && num(p.ownPct) && num(p.employerPct) ? Math.round((p.ownPct + p.employerPct) * 100) / 100 : null,
      // (7.12.0) whose parts of it: said beside the try ("8% goes in now: you 5%, your employer 3%")
      ...(p && p.kind === 'share' && num(p.ownPct) && num(p.employerPct) ? { nowOwnPct: p.ownPct, nowEmployerPct: p.employerPct } : {}),
      lump, lumpLands: lands
    }
  };
}

/**
 * (7.12.0) A part in pounds typed as what leaves take-home pay (payIn.js ownFrom 'takeHome'): the tax is added back at
 * source, so what leaves take-home pay is exact — the figure typed, and for any other figure × 0.8 — never "about".
 */
function typedScheme(inp) {
  const p = inp && inp.you && inp.you.payIn;
  return p && p.kind === 'split' && p.ownFrom === 'takeHome' ? { kind: 'ras', salary: 0 } : null;
}

/**
 * The pay-ins that get there at one stop age and saving risk: what goes into savings each month for the closed years
 * (when the pension is closed at the stop), and the least whole £10 into the pension at which the whole life lasts at the
 * level chosen (7.8.0: one solve; the "3 in 4" pass is gone) — at most `ctx.allowed.level` lives failing.
 * → { outside: number|null, savingsIn, needed: number|null }
 */
function payInsThatGetThere(row, H, ctx, least = null) {
  const o = row.outsideAt(H);
  let outsideIn = null;
  if (o) {
    // the savings a month (household, split evenly) that carry the closed years in every future tried with the pension
    // out of the way (a pension of SAVING.potMax behind them, and only a run-out before every pension is open counted: a
    // life that even that pension cannot carry is not the savings' to carry — savingsNeeded): no less than what goes in now
    const okSavings = (d) => lastsWithin(row.sp, row.H(H), row.payInsAt(ctx.now, d), CLOSED_YEARS_FAILS, { pensionAt: SAVING.potMax, before: o.allOpen });
    // a bracket: what reaches the closed years' draw in every life, and what reaches the savings set aside for them
    const sp = row.sp;
    const reachAll = (target) => {
      let most = 0;
      for (let i = 0; i < sp.n; i++) {
        let A = 0, B = 0;
        sp.kernels.forEach((k, j) => { A += k.savings.A[i]; if (ctx.savers[j]) B += k.savings.B[i] / ctx.saverCount; });
        const need = target <= A ? 0 : B > 0 ? (target - A) / B : Infinity;
        if (need > most) most = need;
      }
      return most;
    };
    const guess = { lo: reachAll(o.amount), hi: reachAll(o.careful ?? o.amount) };
    outsideIn = leastPayIn(okSavings, SAVING.payInCeiling * ctx.saverCount, ctx.savingsInNow, guess);
  }
  const savingsIn = outsideIn === null ? ctx.savingsInNow : Math.max(ctx.savingsInNow, outsideIn);
  // one solve, at the level (the count's figure at floor(t·n/20) brackets it: guessFrom; weighing, the count of lives that
  // fail at the weighted pot, ctx.guessFails — a hint either way: the search settles on the same £10). Weighing, each test
  // tries first the lives whose own pay-in is above the one tested: the same answer, settled sooner when it is no
  const own = row.at.weigher.weighted && least ? ownPayIns(row, least, ctx).hi : null;
  const ok = own ? (c) => row.lastsAtLevel(H, c, savingsIn, livesAbove(own, c)) : (c) => row.lastsAtLevel(H, c, savingsIn);
  const needed = leastPayIn(ok, ctx.ceiling, 0, guessFrom(row, least, ctx.guessFails ?? ctx.allowed.level, ctx));
  return { outside: o ? outsideIn : null, savingsIn, needed };
}

/**
 * A saved plan read as B (env.fromPlan, answers/plan/saverInputs.js; the lead's ruling 10): the charge the plan holds, to the
 * hundredth (B's box takes steps of 0.05; the saving years are worked out on the plan's own), and the amount in force at the
 * stop, flat — the plan's own steps after it are in the plan, whose drawing years the runs read (keep/planPath.js planAtStop).
 */
function fromPlanInputs(inp, env) {
  const f = env && env.fromPlan;
  // (only where the plan path runs it: one person, open at the stop — onPlanPath; elsewhere B's own inputs, as asked)
  if (!f || !(env.planPath && typeof env.planPath.planCaseOf === 'function') || inp.household === 'couple' || askedAbout(inp) === 'partner') return inp;
  if (firstOpenAge(inp.you.age, env.today, stopYearsOf(inp, inp.stop.age).you) > inp.you.age + stopYearsOf(inp, inp.stop.age).you) return inp;
  const charge = typeof f.charge === 'number' && Number.isFinite(f.charge) ? f.charge : inp.charge;
  return { ...inp, charge, spend: inp.spend.kind === 'amount' ? { kind: 'amount', amount: inp.spend.amount } : inp.spend };
}

export function answerB(inputs, env) {
  const problems = envProblems(env);
  if (problems.length) return { status: 'invalid', problems };
  const checked = checkInputs(SCHEMA_B, inputs, env);
  if (!checked.ok) return { status: 'invalid', problems: Object.entries(checked.errors).map(([field, messageId]) => ({ field, messageId })) };
  // a try (7.12.0, P2.1): the pay-in being tried and a one-off sum of your own put in now are worked out as the figures
  // tested; what was typed as now is kept beside them (result.tried), never written over
  const tryRead = tryOf(checked.inputs);
  const inp = fromPlanInputs(tryRead.inputs, env);
  // the person the answer is about: you, or — "I've already stopped" — your partner, who must still be working
  const partnerAsked = askedAbout(inp) === 'partner';
  if (partnerAsked && !(inp.partner.stop && inp.partner.stop.kind === 'age')) {
    // you have both stopped: no saving question (the form shows the retired view)
    return { status: 'invalid', problems: [{ field: 'partner.stop.kind', messageId: 'partner-stop-after-now' }] };
  }

  const stopAge = partnerAsked ? inp.partner.stop.age : inp.stop.age;
  const { household, fullStatePensionAYear } = toHousehold(inp, env);
  const hp = validateHousehold(household, env.today);
  if (hp.length) return { status: 'invalid', problems: hp.map((p) => ({ field: p.field, messageId: p.problem })) };

  const n = env.futures;
  const detail = env.detail === 'grid' ? 'grid' : 'answer';
  // the level chosen (7.8.0) and the lives each level lets fail (the count at floor(t·n/20) while not weighing)
  const level = levelOfInputs(inp);
  const failsAt = Object.fromEntries(LEVEL_IDS.map((id) => [id, failsBound(n, LEVEL_FAILS20[id])]));
  const allowed = { level: failsAt[level] };
  const couple = inp.household === 'couple' && Boolean(inp.partner);
  const whos = couple ? ['you', 'partner'] : ['you'];
  // each person's years until their own stop at the asked stop; who is still saving (one stop for both: everyone)
  const { D, S, own } = lifeYearsAt(inp, stopAge, env);
  const apartNow = couple && own.you !== own.partner;
  const savers = whos.map((w) => !apartNow || own[w] > 0);
  const saverCount = savers.filter(Boolean).length;
  // the most that can go in a month: each person's box holds up to SAVING.payInCeiling (brief 28) — each still saving
  const ceiling = SAVING.payInCeiling * saverCount;
  // what goes in now: nothing from someone who has stopped
  const payIns = whos.map((w, j) => (savers[j] ? payInOf(inp[w]) : { total: 0, own: null, employer: null }));
  const now = payIns.reduce((s, p) => s + p.total, 0);
  const shares = payIns.map((p, j) => (!savers[j] ? 0 : now > 0 ? p.total / now : 1 / saverCount));
  const savingsInNow = inp.savingsIn || 0;
  const spendMonth = inp.spend.kind === 'level' ? spendLevelAMonth(inp.household, inp.spend.level) : inp.spend.amount;
  const H = spendMonth * 12;
  // the most the household can pay in, split as now: no one's part above their box's £10,000 (a couple paying in
  // evenly: £20,000; with everything going into one name: £10,000)
  const solveCeiling = Math.floor(SAVING.payInCeiling / Math.max(...shares) / 10 + 1e-9) * 10;
  const ctx = { now, shares, savingsInNow, ceiling: solveCeiling, people: whos.length, savers, saverCount, allowed, level };

  // The lives: long enough for the stop and every later age the stop-later lever and the grid may try (to 75).
  const later = [];
  for (let a = stopAge + 1; a <= RULES.stopAgeMax; a++) { const x = lifeYearsAt(inp, a, env); if (x.D >= 1 && x.fits) later.push(a); }
  const T = Math.max(...[stopAge, ...later].map((a) => lifeYearsAt(inp, a, env)).filter((x) => x.D >= 1 && x.fits).map((x) => x.T));
  const lives = livesList(n, T, env);
  const ages = createAges(inp, env, lives, ctx);
  const base = ages(stopAge);
  const { sp, runner } = base;
  const plan = sp.plan;
  // 7.8.0, weighing: every chance below also says its weighted figure (`weighted`), and `lasted` is the count to the
  // plan-to age; not weighing, nothing is added and every figure is the one before
  const weighing = base.at.weigher.weighted;
  const W = (v) => (weighing && v && typeof v.weighted === 'number' ? { weighted: v.weighted } : {});
  const pensionOpens = Object.fromEntries(whos.map((w) => [w, firstOpenAge(inp[w].age, env.today)]));

  // ---- the guide number: the least whole £1,000 of household pension at the stop that pays the spend ------------------
  // (couples apart: the pensions of those still saving, each at their own stop; before the second stop the pots pay only
  // their share of what is spent)
  // (couples apart: before the check year the pay of the one still working makes up whatever the pots' share is short of,
  // so only the years from there need the State and final-salary pensions to cover it)
  // (a shape: year by year — spending-shape.md 5.2)
  const guaranteedCovers = plan.shape && plan.shape.r
    ? plan.periods.every((per) => { for (let y = per.from; y < per.to; y++) if (!((plan.apart && per.to <= checkYearOf(plan)) || per.netTotal >= amountInYear(plan, H, y) * potsShareOf(per) - 1e-9)) return false; return true; })
    : plan.apart
      ? plan.periods.every((per) => per.to <= checkYearOf(plan) || per.netTotal >= H * potsShareOf(per) - 1e-9)
      : plan.periods.every((per) => per.netTotal >= H - 1e-9);
  const opts = base.optsAt(H);
  let least = null;
  let potList, runnerAt = null;
  if (!base.at.weigher.weighted) {
    // the pot to aim for at each level (7.8.0: levels[k].pot; null where nothing up to SAVING.potMax gets there)
    potList = potNeededAt(sp, H, LEVEL_IDS.map((id) => failsAt[id]), { ...opts, onLeast: (l) => { least = l; } });
    LEVEL_IDS.forEach((id, i) => base.numbers.set(`${H}:${failsAt[id]}`, potList[i]));
  } else {
    // weighing (7.8.0): each level's pot from the weights (potNeededWeighted), on each life's own least pot — the count's
    // pots are not asked for — and on the same runners, so no pot is run twice (the check, the pot's own count below)
    runnerAt = potRunners(sp, opts);
    least = leastPotsOf(sp, H, runnerAt);
    const w = potNeededWeighted(sp, H, base.at.weigher, LEVEL_IDS, { ...opts, least, runnerAt });
    potList = LEVEL_IDS.map((id) => w[id].pot);
    // the lives that fail at the level's pot: the count that brackets the pay-in and the one-off sum (a hint only)
    const k = potList[LEVEL_IDS.indexOf(level)];
    if (k !== null) ctx.guessFails = least.reduce((f, x) => f + (x > k / SAVING.potStep ? 1 : 0), 0);
  }
  const potOf = Object.fromEntries(LEVEL_IDS.map((id, i) => [id, guaranteedCovers ? 0 : potList[i]]));
  /** The pot the answer stands behind: the level chosen's (null: out of reach). */
  const number = potOf[level];
  let byPerson = null;
  if (number !== null) {
    // each person's part by the split: the larger part rounded, the smaller the rest, so a half pound goes the same way
    // whichever of the two is "you" (M-B11)
    const big = sp.split.indexOf(Math.max(...sp.split));
    const pots = whos.map((who, p) => Math.round(number * sp.split[p]));
    if (whos.length === 2) pots[1 - big] = number - pots[big];
    byPerson = whos.map((who, p) => ({ who, pot: pots[p] }));
  }

  // ---- the years before a pension can be touched: what the savings must pay (brief conflict 38; J9) ----------------------
  const baseOutside = base.outsideAt(H);
  const anyPensionAtStop = sp.middling.some((q) => q.pension > 0) || (number !== null && number > 0);
  const floorUsed = Boolean(baseOutside) && sp.pots.some((q, j) => q.savings.some((v) => v < (baseOutside.careful ?? baseOutside.amount) * sp.split[j]));
  const outside = baseOutside && (anyPensionAtStop || floorUsed)
    ? { amount: baseOutside.amount, careful: baseOutside.careful ?? baseOutside.amount, untilAge: baseOutside.untilAge } : null;
  const gapYears = outside ? baseOutside.gap : 0;

  // ---- the one test at today's pay-ins: on course, the chance, the whole life ------------------------------------------
  const whole = base.wholeNow(H);
  const wholeRunOutAge = whole.runOutAge;
  const fails = whole.fails;
  const lasted = whole.lasted;
  // the band said straight: the verdict at the level (legacyVerdictOf's while not weighing) — on course is its yes
  const band = whole.verdict;
  const onCourse = band === 'yes';

  // ---- the pay-ins that get there: the whole life in 9 in 10 (and 3 in 4) ------------------------------------------------
  const solved = guaranteedCovers ? { outside: null, savingsIn: savingsInNow, needed: 0 } : payInsThatGetThere(base, H, ctx, least);
  const needed = solved.needed;
  // (someone who has stopped pays nothing in, and is left out of the split)
  const everySplit = payIns.every((p, j) => !savers[j] || p.own !== null);
  // (couples apart: the pensions of those still saving — what the number is of; one who has stopped keeps theirs as given)
  const only = plan.apart ? savers : null;
  const potNow = spread(pensionsAt(sp, base.payInsAt(now), only));
  const potNeededSpread = needed === null ? null : spread(pensionsAt(sp, base.payInsAt(needed, solved.savingsIn), only));
  const short = number === null ? null : Math.max(0, number - potNow.careful);
  // what you could spend from the stop with today's pay-in, at the level (A's amount at this stop age; C's from that age)
  const careNow = base.bandNow().levels[level];
  const monthlyIfShort = careNow.monthly;
  const payInOutside = outside ? solved.outside : null;
  // the whole life at the pay-in that gets there (the level's chance): today's count when that is what goes in now
  const neededChance = needed === null ? null : needed === now && solved.savingsIn === savingsInNow ? whole : base.count(H, needed, solved.savingsIn);

  // ---- the status ---------------------------------------------------------------------------------------------------
  const status = guaranteedCovers ? 'guaranteed-only' : number === null || needed === null ? 'out-of-reach' : 'ok';

  // ---- the verdict, said straight (research/saving-enough-and-check-in.md 2.1–2.3) --------------------------------------
  // V7's one set of bands (legacyVerdictOf: on course at 9 futures in 10, close from 3 in 4), by the count at today's pay-ins;
  // what you could spend from the stop paying in as now — the most a month that lasted in 9 and in 5 futures out of 10
  // (careNow, the same test) — and how far the bad case falls short of what you want, a month and a year. On course and a
  // gap of £0 agree to B's £10 step: the bad-case income is the most that lasts in 9 in 10.
  const verdict = { band, lasted, outOfTen: outOfTen(lasted), ...W(whole) };
  const income = { bad: monthlyIfShort };
  const gapMonth = round2(Math.max(0, spendMonth - income.bad));
  const gap = { month: gapMonth, year: round2(gapMonth * 12) };
  // what would be enough (3.1–3.3): the least share of pay (or pounds) on course and for 3 futures out of 4, each count
  // asked again at the figure said; none when the State Pension alone covers it
  const enough = status === 'guaranteed-only' ? null
    : enoughOf({ row: base, H, ctx, solved, inp, whos, savers, band, allowed, level, reachable: number !== null, only, closedYears: outside !== null, scheme: env.scheme || typedScheme(inp) });
  /** The figure that leads: what would be enough at the level chosen. */
  const enoughLead = enough ? enough.atLevel : null;

  // ---- the ways to make it fit: each applied and asked again gives its own figures --------------------------------------
  const levers = { stopLater: null, payMore: null, spendLess: null, oneOff: null, moreRisk: null, accept: { lasted, ...W(whole), short, monthlyIfShort } };
  let stopLaterSearched = null;
  if (!onCourse && status !== 'guaranteed-only') {
    // stop later: the first later age at which today's pay-ins pass the one test (A's earliest age that works, above the stop)
    stopLaterSearched = later.length ? later[later.length - 1] : null;
    for (const a of later) {
      const row = ages(a);
      if (!row) continue;
      if (!row.lastsAtLevel(H, now, savingsInNow)) continue;
      const v = row.wholeNow(H);
      levers.stopLater = { age: a, lasted: v.lasted, ...W(v) };
      break;
    }
    // pay more: the pay-in that gets there (and the savings a month the closed years need, when more than now)
    // (when it is savings that fall short, what goes into the pension stays as it is: never less than now)
    if (enough && !enough.savingsOnly) {
      // the lever is what would be enough (3.5): the same figure, in the person's own kind — a share of pay said and
      // tried as a share (3.6) — and its count is the one B asked again at exactly that figure
      if (enoughLead && (enoughLead.payIn > now || enoughLead.savingsIn !== null)) {
        levers.payMore = { payIn: enoughLead.payIn, savingsIn: enoughLead.savingsIn, lasted: enoughLead.lasted, ...W(enoughLead),
          ...(Number.isFinite(enoughLead.totalPct) ? { ownPct: enoughLead.ownPct, totalPct: enoughLead.totalPct } : {}) };
      }
    } else if (needed !== null && (needed > now || solved.savingsIn > savingsInNow)) {
      const payIn = Math.max(needed, now);
      const v = base.count(H, payIn, solved.savingsIn);
      levers.payMore = { payIn, savingsIn: solved.savingsIn > savingsInNow ? solved.savingsIn : null, lasted: v.lasted, ...W(v) };
    }
    // spend less: the careful amount with today's pay-ins (A's careful amount at this stop age)
    // (not when that amount is what comes in anyway, lifted to it because the pots would make it less: the lead's rulings D
    // and I — it is said as what comes in anyway with its own chance, never offered as a way that lasts)
    if (monthlyIfShort > 0 && monthlyIfShort < spendMonth && !careNow.anyway) {
      levers.spendLess = { spend: monthlyIfShort, lasted: careNow.chance.fixedAge, ...W(careNow.chance) };
    }
    // both together (7.12.0): neither a later stop alone (to the latest age tried) nor spending less from this stop lasts —
    // at the latest age tried, what could be spent a month paying in as now, at the level (the same test as spend less)
    // (not when no pot at all would pay what is wanted: nothing more is pointed to then)
    if (!levers.stopLater && !levers.spendLess && stopLaterSearched && number !== null) {
      const row = ages(stopLaterSearched);
      const lv = row && row.bandNow ? row.bandNow().levels[level] : null;
      if (lv && lv.monthly > 0 && lv.monthly < spendMonth && !lv.anyway) levers.both = { age: stopLaterSearched, spend: lv.monthly, lasted: lv.chance.fixedAge, ...W(lv.chance) };
    }
    // a one-off sum now (3.4): the least whole £1,000 into the pension (a couple's pensions, split as the number is),
    // paying in as now — the test at a pot today that much larger. Checked a person at a time, with a year of what goes in
    // now beside it, as both count in the same tax year: against the annual allowance (carrying forward is not modelled:
    // the words say so), and, for someone who gave their pay, against it — the tax is added back only on what a person
    // pays in up to their pay (or RULES.reliefFloor)
    if (number !== null) {
      const sum = oneOffSum({ row: base, H, ctx, least, fails: ctx.guessFails ?? allowed.level });
      if (sum) {
        const lumpOf = (w) => (sum.byPerson ? (sum.byPerson.find((x) => x.who === w) || { amount: 0 }).amount : sum.amount);
        const over = whos.filter((w, j) => lumpOf(w) > 0 && lumpOf(w) + payIns[j].total * 12 > RULES.annualAllowance);
        const overPay = whos.filter((w, j) => {
          const q = inp[w].payIn;
          return lumpOf(w) > 0 && q && q.kind === 'share' && q.pay > 0 && lumpOf(w) + (payIns[j].own || 0) * 12 > Math.max(q.pay, RULES.reliefFloor);
        });
        levers.oneOff = { amount: sum.amount, lasted: sum.lasted, ...W(sum), overAllowance: over.length > 0, over, overPay, byPerson: sum.byPerson };
      }
    }
    // more risk while saving: B again one level up — the same lives, the saving years in the riskier mix
    const up = RISKS[RISKS.indexOf(inp.savingRisk) + 1];
    if (up) {
      const riskier = ages(stopAge, up);
      const got = payInsThatGetThere(riskier, H, ctx, least);
      const payIn = got.needed;
      // it helps when it lowers a pay-in into the pension that has to rise (not one already covered by today's)
      // (weighing, 7.8.0: its chance and its count to the plan-to age are the ones at the pay-in it names, as every other
      // way's are; not weighing, paying in as now, as before)
      // (the count B asked again one level up gives at that pay-in: neededChance's rule)
      const v = weighing && payIn !== null && !(payIn === now && got.savingsIn === savingsInNow) ? riskier.count(H, payIn, got.savingsIn) : riskier.wholeNow(H);
      levers.moreRisk = { level: up, payIn, lasted: v.lasted, ...W(v), helps: payIn !== null && (needed === null || (needed > now && payIn < needed)) };
    }
  }

  // ---- one reach rule (7.12.0): what paying in can do, read by every card the same way ----------------------------------
  // (a pay-in, a lump or "more risk" past the reach is never offered: no card says a figure nobody could pay in)
  const reach = status === 'guaranteed-only' ? null : reachOf({ onCourse, enough, needed, levers, inp, whos, savers, now, salary: env.scheme && env.scheme.salary > 0 ? env.scheme.salary : null });
  if (reach && !reach.payIn) levers.payMore = null;
  if (reach && !reach.lump) levers.oneOff = null;
  if (reach && !reach.moreRisk) levers.moreRisk = null;

  // ---- the grid: stop age against pay-in, built around the answer (detail 'grid'; each cell the one test) ---------------
  let gridOut = null;
  if (detail === 'grid') {
    // a share of pay: the columns are shares, up to what would be enough (3.4, "The grid in shares")
    const enoughPct = enough && enough.how === 'share' && enoughLead && Number.isFinite(enoughLead.totalPct) ? enoughLead.totalPct : null;
    const g = gridToShow(inp, env, { stopLater: levers.stopLater ? levers.stopLater.age : null, needed, enoughPct });
    let lastNumber = number !== null && number > 0 ? number : null;
    gridOut = {
      ages: g.ages.map((a) => {
        const row = ages(a);
        // each row's guide number from its neighbour's (a hint: the search settles on the same £1,000 either way)
        const guess = lastNumber !== null ? lastNumber : row ? row.carefulPot() : null;
        // (7.8.0, weighing: one definition for every row, the stop asked about too — the pot that lasts to the plan-to age in
        // the level's twentieths of the futures, a count to one named age, said so beside the grid; a weighted pot for every
        // row costs too much to work out here)
        const num = row ? row.number(H, allowed.level, guess, lastNumber !== null ? 0.03 : 0.05, weighing ? row.at.toMonth : Infinity) : null;
        if (num !== null && num > 0) lastNumber = num;
        // (weighing: each cell at the level, on the weighted chance — the same test as the pay-in and what would be enough)
        const counts = row ? countsAtPayIns(row.sp, row.H(H), g.payIns.map((p) => row.payInsAt(p, savingsInNow)), weighing ? row.at : null) : null;
        const cells = g.payIns.map((p, j) => {
          const v = counts ? counts[j] : null;
          const l = v ? v.lasted : 0;
          return { payIn: p, lasted: l, ...(weighing ? { weighted: v ? v.weighted : 0 } : {}), outOfTen: outOfTen(l), verdict: v ? v.verdict : 'no' };
        });
        return { age: a, number: num, cells };
      }),
      payIns: g.payIns,
      shares: g.shares || null
    };
    gridOut.reaches = gridOut.ages.some((r) => r.cells.some((c) => c.verdict === 'yes'));
  }

  // ---- the phases: the drawing years at the spend, from the stop -----------------------------------------------------
  // at the number (careful), split as the number is; each person's savings at the middling life (no less than the
  // closed years draw). Out of reach: at the most the search tries, so the phases still show what the spend is made of.
  const phasePot = number !== null ? number : SAVING.potMax;
  // (no pension needed but savings set aside for the years before one opens: the savings pay, and the phases say so)
  // (couples apart: the number is the pensions of those still saving; one who has stopped keeps their middling money)
  const phasePension = (w, j) => (plan.apart && !savers[j] ? sp.middling[j].pension : phasePot * w);
  const phasePots = phasePot > 0 || outside ? sp.split.map((w, j) => ({ pension: phasePension(w, j), isa: Math.max(sp.middling[j].isa, outside ? outside.amount * w : 0) })) : null;
  const phases = phasePots ? phasesAt(sp, H, phasePots) : phasesAt(sp, H);
  // what is spent changing with age (spending-shape.md 6.4): the spend as typed and tested, the careful amount at the start
  // paying in as now (the "spend less" lever) with the later steps in proportion, and each year's figures
  const shaped = household.shape ? shapeOfAnswer({ household, plan, at: { [level]: monthlyIfShort }, level, asTyped: spendMonth, H0: H,
    yearly: phasePots ? phasesAt(sp, H, phasePots, { yearly: true }) : phasesAt(sp, H, null, { yearly: true }) }) : null;
  if (shaped) markShapeMoves(phases, shaped.byYear);

  // ---- the saving years, per person (couples apart: each to their own stop) ----------------------------------------------
  const saving = whos.map((who, p) => {
    const pension = Array.from(sp.pots[p].pension);
    const savingsAt = Array.from(sp.pots[p].savings);
    const mine = own[who];
    return {
      who, stopAge: inp[who].age + mine, yearsSaving: mine,
      potToday: { pension: inp[who].pot || 0, savings: household.people[p].pots.isa || 0 },
      payIn: { total: payIns[p].total, own: payIns[p].own, employer: payIns[p].employer, savings: plan.apart ? sp.saving.people[p].payIn.savings : savingsInNow / whos.length },
      potAtStop: { pension: spread(pension), savings: spread(savingsAt), total: spread(pension.map((v, i) => v + savingsAt[i])) },
      paidIn: { total: round2(payIns[p].total * 12 * mine) },
      mix: { saving: inp.savingRisk, drawing: inp.risk, slideYears: inp.savingRisk === inp.risk ? 0 : (sp.saving.slideWindow ?? SAVING.slideYears) },   // 7.17.0: the plan's "Start moving" when it chose one
      chargeAYear: inp.charge / 100                    // the one charge as a share a year (0.05% → 0.0005: no rounding to tenths)
    };
  });
  // the pension there is today against the number (couples apart: the pensions of those still saving)
  const potTodayTotal = whos.reduce((s, w, j) => s + (only && !only[j] ? 0 : (inp[w].pot || 0)), 0);
  const already = number !== null && potTodayTotal >= number;
  // couples apart at the stop asked about: each person's own stop, the pay line, and — in a bad case (the worst 1 in 10),
  // paying in as now — the age from which the pay of the one still working covers all of what is spent (the pensions
  // covering it from the check year on, too: before it, the pay may be what makes up the stopped person's part)
  const cover = plan.apart && plan.apart.coversGap ? coverAt(sp, runner, H) : null;
  const apart = apartOf(plan, inp, own, cover);
  const firstOwn = Math.min(...whos.map((w) => own[w]));

  const result = {
    status, inputs: inp, ...(tryRead.tried ? { tried: tryRead.tried } : {}), whose: plan.whose,
    ...(partnerAsked ? { askedAbout: 'partner' } : {}),
    ...(apart ? { apart } : {}),
    spend: { perMonth: spendMonth, perYear: spendMonth * 12, kind: inp.spend.kind, level: inp.spend.kind === 'level' ? inp.spend.level : null },
    ...(shaped || {}),
    stop: { age: stopAge, year: String(Number(env.today.slice(0, 4)) + S) },
    ages: Object.fromEntries(whos.map((w) => [w, inp[w].age + own[w]])),
    // (the drawing years to the plan-to age, the label: while weighing the run goes on past it, to plan.runToAge)
    years: { saving: S, drawing: base.pc ? base.pc.planToAge - plan.startAge : Number.isFinite(plan.runToAge) ? plan.endAge - plan.startAge : D },
    pensionOpens, gapYears,
    saving,
    level,
    levels: Object.fromEntries(LEVEL_IDS.map((id) => [id, id !== level ? { pot: potOf[id] }
      : { pot: number, payIn: needed, byPerson, weighted: neededChance ? (neededChance.weighted ?? neededChance.lasted) : null, fixedAge: neededChance ? neededChance.lasted : null,
        // weighing: the pot's own count to the plan-to age, with exactly that pot at the stop (the guide's fixed-age line)
        ...(weighing && number !== null && number > 0 ? { potFixedAge: verdictAtPot(sp, H, number, { ...opts, at: base.at, runnerAt }).lasted } : {}) }])),
    already,
    // the chance at today's pay-ins (the whole life: `wholeLife` says the same count)
    // (on the plan path the kept plan's plan-to age: its own years from the stop, at most the planner's longest plan)
    chance: chanceBlock({ weighted: whole.weighted ?? lasted, fixedAge: lasted, fails }, n, base.pc ? {
      planToAge: base.pc.planToAge, weightToAge: base.at.weigher.weighted ? base.at.weigher.weightToAge : base.pc.planToAge,
      horizonRule: horizonRuleOf({ defaulted: defaultedFields(inp, env).includes('endAge'), capped: Boolean(base.pc.capped) || base.pc.planToAge < inp.endAge })
    } : {
      planToAge: plan.endAge, weightToAge: base.at.weigher.weighted ? base.at.weigher.weightToAge : plan.endAge,
      horizonRule: horizonRuleOf({ defaulted: defaultedFields(inp, env).includes('endAge'), capped: inp.endAge - plan.startAge > drawYearsCap(env) || Boolean(plan.runCapped) })
    }),
    onCourse,
    // said straight (saving-enough-and-check-in.md 2.3): the band, the two incomes from the stop paying in as now (a
    // month, today's prices, after tax) and how far the bad case falls short of what you want; what would be enough (3)
    verdict, income, gap, enough,
    payIn: { now, own: everySplit ? payIns.reduce((s, p) => s + p.own, 0) : null, employer: everySplit ? payIns.reduce((s, p) => s + p.employer, 0) : null,
      needed, extra: needed === null ? 0 : Math.max(0, needed - now), outside: payInOutside, savingsNow: savingsInNow },
    potAtStop: { now: potNow, needed: potNeededSpread },
    short, monthlyIfShort,
    wholeLife: { lasted, outOfTen: outOfTen(lasted), runOutAge: wholeRunOutAge, ...W(whole) },
    outside,
    levers,
    reach,
    grid: gridOut,
    phases,
    // (a couple apart on the two kept plans: the household's split at the spend as the answer ran it, at the pots as now, for
    // the keep — planSeed takeHomeOf — so the two plans Keep writes are the two the answer's figures come from)
    ...(sp.splitAt ? { keptSplit: sp.splitAt(H) } : {}),
    // (on the plan path what comes in anyway is the kept plan's own, its words plan: as C and D say it)
    guaranteed: { monthlyAfterTax: round2((base.pc && !base.pc.household ? base.pc.wordsPlan.guaranteedAYear : plan.guaranteedAYear) / 12) },
    handOver: { c: handOverToC(inp, stopAge, env.today) },
    assumed: [], warnings: [], sentences: {},
    basis: {
      today: env.today, futures: n, seed: env.seed ?? 0, ...levelBasis(level, base.at.weigher, inp, base.pc ? base.pc.planToAge : plan.endAge),
      // (on the plan path the kept plan's plan-to age: at most RULES.maxYears from the stop, the cap keeping applies; ruling H)
      historyEnd: historyEnd(), engineVersion: VERSION, endAge: base.pc ? base.pc.planToAge : plan.endAge, ...(base.pc ? { planPath: true } : {}), detail,
      // (the lives' years: to the stop, then the drawing years the run goes on for: on the plan path the kept plan's, to its weighting age)
      // (a couple's household run counts its years from this tax year: planPath coupleCaseOf)
      lifeYears: base.pc && base.pc.household ? base.pc.years : firstOwn + (base.pc ? base.pc.years : D),
      bondDraws: 'life', cashRule: 'previous-year', grid: 'yearly', strategyId: 'pots-and-valves', cutsSwitchedOff: true,
      split: plan.people.map((p) => ({ who: p.who, share: Math.round(p.share * 1e6) / 1e6 })),   // reported to 6 places: the last binary digit differs between engines
      potStep: SAVING.potStep, potMax: SAVING.potMax, payInCeiling: ceiling, laterYears: SAVING.laterYears,
      laterTo: stopLaterSearched, closedYearsFails: CLOSED_YEARS_FAILS
    },
    units: UNITS
  };

  // ---- the facts the words need ---------------------------------------------------------------------------------------
  const used = defaultedFields(inp, env);
  // what goes in a month at the figure the words state (enough, in the person's own kind — a share can land up to a grid
  // step above B's £10, and a couple's part past its most moves to the other); nothing when they state none
  const perPersonNeeded = (p) => (enough
    ? (enoughLead && enoughLead.parts[p] ? enoughLead.parts[p].payIn : 0)
    : needed === null ? 0 : needed * shares[p]);
  const over = (limit, who) => {
    const idx = whos.map((w, p) => p).filter((p) => !who || who(p));
    if (idx.some((p) => payIns[p].total * 12 > limit)) return 'now';
    if (idx.some((p) => perPersonNeeded(p) * 12 > limit + 1e-6)) return 'needed';
    return null;
  };
  const pensions = plan.people.map((p) => p.pension);
  const totalPension = pensions.reduce((s, v) => s + v, 0);
  // the money at the stop, middling: how much of it is savings (the fixed-growth caveat)
  const midPension = sp.middling.reduce((s, q) => s + q.pension, 0);
  const midSavings = sp.middling.reduce((s, q) => s + q.isa, 0);
  // (couples apart: the first stretch once you have both stopped — before it, the one still working takes nothing)
  const bothStopped = plan.apart ? plan.periods.find((per) => per.from >= plan.apart.years) || plan.periods[0] : plan.periods[0];
  // who moves money into drawdown before 6 April 2028 at 55 or 56 (shared/apart.js: everyone it applies to — decided 2 Oct 2026)
  const drawdown2028 = before2028(plan.people.map((q) => ({ who: q.who, age: inp[q.who].age, S: own[q.who], pension: q.pension > 0 })), env.today);
  const facts = {
    couple,
    people: whos.map((who, p) => {
      const person = plan.people.find((x) => x.who === who);
      const fs = person.finalSalary.filter((f) => f.amount > 0);
      // each at their own stop (couples apart; one stop for both: the stop)
      const atStop = person.ageToday + own[who];
      const open = firstOpenAge(person.ageToday, env.today, own[who]);
      const holder = sp.split[p] > 0 || (plan.apart && sp.middling[p].pension > 0);
      const lock = holder && open > atStop ? { untilAge: open } : null;
      return {
        who, sp: person.statePension.amount > 0, spAge: person.statePension.startAge, spDefault: (inp[who].statePension || {}).kind === 'full',
        // (F1c) a saved plan's own State Pension age (env.statePensionAge): where it comes from, said in the words
        spWhy: who === 'you' && env && env.statePensionAge && ['law', 'typed', 'date'].includes(env.statePensionAge.from) ? env.statePensionAge.from : null,
        // (F1d) the plan's own age in years and months where it has months: the age Settings and the plan's test say, never
        // the whole year after it the engine's yearly grid counts from
        ...(who === 'you' && env && env.statePensionAge && typeof env.statePensionAge.words === 'string' && env.statePensionAge.words && person.statePension.amount > 0 ? { spAgeWords: env.statePensionAge.words }   // (7.36.0) a saved date: its age on the day
          // (7.36.0, one clock) the age in years and months as the run counted it (toEngine.js: StatePensionStart.spOnAgeGrid)
          : person.statePension.amount > 0 && person.statePension.startMonths > 0 ? { spAgeWords: spAgeWords(person.statePension.startAge, person.statePension.startMonths) } : {}),
        spPaidAtStop: person.statePension.amount > 0 && person.statePension.startAge * 12 + (person.statePension.startMonths || 0) <= atStop * 12,
        fs: fs.length > 0, fsAge: fs.length ? fs[0].startAge : null, fsPaidAtStop: fs.length > 0 && fs[0].startAge <= atStop,
        fsDefault: used.includes(who + '.finalSalary.has'), potDefault: used.includes(who + '.pot'),
        closedUntil: lock ? lock.untilAge : null,
        // open at the stop by its age, but the kept plan takes it from the first tax year that starts with you at or over
        // the access age (the lead's ruling G; planPath wordsPlan): said, with both facts
        // (a couple's: each one's own kept plan's, from their own words: planPath coupleWordsOf)
        opens: lock || !base.pc ? null : base.pc.household ? person.pensionOpens || null : who === 'you' ? base.pc.wordsPlan.pensionOpens || null : null,
        S: own[who], saves: savers[p], payIn: payIns[p].total, taxFreeTaken: inp[who].taxFreeTaken === true, pension: plan.people[p].pension > 0
      };
    }),
    usedDefault: used,
    fullStatePensionAYear,
    anyPension: totalPension > 0 || (number !== null && number > 0),
    anySavings: (inp.savings || 0) > 0 || savingsInNow > 0,
    savingsMostly: midSavings > midPension,
    madeUpFutures: typeof env.futureReturns === 'function',
    historyStartYear: historyStartYear(),
    // (on the plan path the kept plan's own limit, the cap keeping applies: ruling H)
    capped: base.pc ? base.pc.planToAge < inp.endAge : inp.endAge - plan.startAge > drawYearsCap(env), capYears: base.pc ? base.pc.planYears : drawYearsCap(env),
    oneName: couple && totalPension > 0 && plan.people.some((p, i) => p.pension / totalPension > ONE_NAME_SHARE && bothStopped.byPerson[1 - i].gross < BANDS.pa),
    accessRises: whos.some((w) => accessRiseAffects(inp[w].age, env.today, inp[w].age + own[w])),
    // a partner past their State Pension age, their stop not given: most likely stopped already (said so)
    // (the State Pension age is the household plan's fact, as one person's: a couple's words plan holds when their plan pays it)
    partnerRetired: couple && S > 0 && (plan.full || plan).people[1].statePension.startAge * 12 + ((plan.full || plan).people[1].statePension.startMonths || 0) <= inp.partner.age * 12 && !inp.partner.stop,
    asked: partnerAsked ? 'partner' : 'you',
    // couples apart (shared/apart.js): who pays in, a pension paid to the one still working, money into drawdown before
    // 6 April 2028
    apart: !apart ? null : {
      workerPaysIn: payIns[whos.indexOf(apart.first === 'you' ? 'partner' : 'you')].total > 0,
      keepsPensions: payKeepsPensions(plan),
      drawdown: drawdown2028
    },
    drawdown2028,
    haveLasted: already && status === 'ok' ? base.count(H, 0, savingsInNow).lasted : null,
    haveWeighted: weighing && already && status === 'ok' ? base.count(H, 0, savingsInNow).weighted : null,
    gridRow: gridOut ? gridOut.ages.findIndex((r) => r.age === stopAge) : null,
    overAllowance: over(RULES.annualAllowance),
    overMpaa: over(RULES.moneyPurchaseAllowance, (p) => Boolean(inp[whos[p]].alreadyDrawing)),
    // (couples apart: what goes into savings each month is split among those still saving)
    overIsa: savingsInNow / (plan.apart ? saverCount : whos.length) * 12 > RULES.isaAllowance,
    largePot: potNow.good > RULES.largePot || (number !== null && number > RULES.largePot),
    laterTo: stopLaterSearched
  };
  if (facts.gridRow === -1) facts.gridRow = null;
  // 7.8.0, weighing: the basis says so; the words say the level as a chance (sentences.js weighWords) and read the facts
  const weigher = base.at.weigher;
  if (weigher.weighted) {
    result.basis.weighted = true;
    // what happens if the money runs out, paying in as now (the verdict's figures: today's pay-ins, the whole of each future)
    // (on the plan path the kept plan's run and words plan, as C and D read them: shared/stopAt.js weighingPlansOf)
    const wp = weighingPlansOf(sp, runner, inp.endAge);
    facts.weighing = { lf: lifeFactsOf(result, weigher, wp.runPlan, inp),
      sf: status === 'ok' ? shortfallOf(wp.wordsPlan, whole.runOutMonths, base.H(H), { toMonth: base.at.toMonth, left: leftAtStop(sp, runner, base.H(H), whole.runOutMonths, base.at.toMonth) }) : null };
    // (7.16.0, the four numbers' "How long would it last?") when it runs out paying in as now: the words' own figures, only when asked (env.runsOut: every other answer stays byte for byte)
    if (env.runsOut === true) result.runsOut = runsOutOf(facts.weighing.sf);
  } else if (env.runsOut === true && status === 'ok' && Array.isArray(whole.runOutMonths)) {
    // (unweighted: a plan-to age the weighing does not move) the same reading, only when asked
    const wp = weighingPlansOf(sp, runner, inp.endAge);
    result.runsOut = runsOutOf(shortfallOf(wp.wordsPlan, whole.runOutMonths, base.H(H), { toMonth: base.at.toMonth }));
  }
  // (7.26.1) a saved plan on a way that buys its income, whose middle pot at the stop cannot buy it: how many futures' pots
  // do, said once beside the count (keep/planPath.js boughtAtStop); only then, so every other answer stays byte for byte
  const boughtAtStop = base.pc && typeof base.pc.boughtAtStop === 'function' && status === 'ok' ? base.pc.boughtAtStop(base.H(H), runner) : null;
  if (boughtAtStop) result.boughtAtStop = boughtAtStop;
  weighWords(weigher.weighted ? { level, couple: facts.couple } : null);
  try {
    result.sentences = sentencesFor(result, facts);
    result.assumed = assumedFor(result, facts);
    result.warnings = warningsFor(result, facts);
    finishTexts(result);
  } finally {
    weighWords(null);
  }

  if (env.trace) {
    // (couples apart: the pensions of those still saving — the number's)
    const pens = pensionsAt(sp, base.payInsAt(now), only);
    const order = Array.from(pens.keys()).sort((a, b) => pens[a] - pens[b] || a - b);
    const careful = order[bandIndexes(n).careful];
    const K = sp.kernels.map((k) => k.pension);
    const counts = (j) => !only || only[j];
    // (a couple on the two kept plans: the household's run counts its months from this tax year, planPath coupleCaseOf's
    // two clocks; the trace says each life's run-out month from the first stop, as for one person — the same month)
    const fromStop = base.pc && base.pc.household ? 12 * firstOwn : 0;
    const monthOf = (m) => (m === null || m === undefined ? null : m - fromStop);
    result.trace = {
      lives: lives.map((life, i) => ({
        id: life.id ?? i, pension: pens[i], savings: sp.pots.reduce((s, q) => s + q.savings[i], 0),
        zero: K.reduce((s, k, j) => s + (counts(j) ? k.A[i] : 0), 0), perPound: K.reduce((s, k, j) => s + shares[j] * k.B[i], 0), runOutMonth: monthOf(whole.runOutMonths[i])
      })),
      saving: { atCareful: { futureId: lives[careful].id ?? careful, rows: sp.saving.people.flatMap((person) => savingRows(sp.saving, person, lives[careful])) } }
    };
  }
  return JSON.parse(JSON.stringify(result, (key, v) => (typeof v === 'number' ? noNegZero(v) : v)));
}
