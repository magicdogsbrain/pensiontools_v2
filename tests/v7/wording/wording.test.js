/**
 * The words (language guide Part 3; build brief section 6, P4; step 4 brief 6, P5).
 *
 *  - the banned list over every string in src/v7/copy/ and over the sentence templates, by scope — A's and B's with
 *    the saver rules (no countdown, no "contribution", "on track" …) and the retired rules too;
 *  - the banned list over every drawn state of C, A and B (checkScreen's R11 does the work; here it is named on its own);
 *  - every field path has a label and every message a sentence;
 *  - ADVICE_SHORT under every headline and ADVICE_FULL on every answer step, letter for letter.
 *
 * A and B are drawn as the joined-up branch has them (rail/questions.js with all three open).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { renderScreen, SCHEMA_C } from '../c/_c.js';
import { bannedHits, scopesFor, visibleText } from '../render/checkScreen.js';
import { BANNED, SCOPES, QUESTION_EXEMPT } from '../../../src/v7/copy/banned.js';
import * as common from '../../../src/v7/copy/common.js';
import { C } from '../../../src/v7/copy/c.js';
import { A } from '../../../src/v7/copy/a.js';
import { B } from '../../../src/v7/copy/b.js';
import { D } from '../../../src/v7/copy/d.js';
import { PLAN } from '../../../src/v7/copy/plan.js';
import { ABOUT } from '../../../src/v7/copy/about.js';
import { INCOME } from '../../../src/v7/copy/income.js';
import { SPEND } from '../../../src/v7/copy/spend.js';
import { POTS } from '../../../src/v7/copy/pots.js';
import { LASTS } from '../../../src/v7/copy/lasts.js';
import { LOCK } from '../../../src/v7/copy/lock.js';
import { WAY } from '../../../src/v7/copy/way.js';
import { MIX } from '../../../src/v7/copy/mix.js';
import { HOUSEHOLD } from '../../../src/v7/copy/household.js';
import { HOLD } from '../../../src/v7/copy/hold.js';
import { MOVE } from '../../../src/v7/copy/move.js';
import { ACCOUNT } from '../../../src/v7/copy/account.js';
import { GUEST } from '../../../src/v7/copy/guest.js';
import { NEWS } from '../../../src/v7/copy/news.js';
import { ASSUMPTIONS } from '../../../src/v7/copy/assumptions.js';
import { CHECKIN } from '../../../src/v7/copy/checkin.js';
import { STRESS } from '../../../src/v7/copy/stressPanel.js';
import { REVIEW } from '../../../src/v7/copy/review.js';
import { GUEST_RULE } from '../../../src/services/GuestMeter.js';
import { STRATEGY_NAMES } from '../../../src/strategies/stressTest.js';
import { listStrategies } from '../../../src/strategies/registry.js';
import { WAY_IDS, WAY_DIALS } from '../../../src/answers/plan/schema.js';
import { MESSAGE_IDS } from '../../../src/answers/shared/validate.js';

vi.mock('../../../src/v7/rail/questions.js', async () => {
  const real = await vi.importActual('../../../src/v7/rail/questions.js');
  const OPEN = Object.freeze(['a', 'b', 'c', 'd']);
  return { ...real, OPEN, QUESTIONS: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, built: OPEN.includes(id) })),
    BUILT: Object.fromEntries(OPEN.map((id) => [id, real.STEP_LISTS[id]])) };
});

const ROOT = process.cwd();
const { ADVICE_SHORT, ADVICE_FULL, FRONT } = common;

/** Every string in a piece of copy, with where it is: [['fields.you.pot.label', 'Your pension pot'], …]. */
function strings(obj, path = '', out = []) {
  if (typeof obj === 'string') out.push([path, obj]);
  else if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) strings(v, path ? `${path}.${k}` : k, out);
  return out;
}
/** A string as a person would see it: each {slot} filled with a figure of the right kind ({own} and {employer}: the two parts of a share of pay, 6.46.0, and {total} what they come to, 7.12.0; {ask}: a question's words). */
const filled = (s) => s.replace(/\{(amount|min|max|own|employer|total|lump|lands)\}/g, '£25,000').replace(/\{(age|n|of|earliest)\}/g, '57')
  .replace(/\{level\}/g, 'Moderate').replace(/\{who\}/g, 'one person').replace(/\{name\}/g, 'Stop later').replace(/\{words\}/g, 'in 9 futures out of 10')
  .replace(/\{version\}/g, '6.44.0').replace(/\{share\}/g, '31%').replace(/\{ask\}/g, 'When can I afford to stop work?');

describe('the banned list itself', () => {
  it('is the language guide\'s list: every entry has an id, a pattern, a known scope, and words to use instead', () => {
    expect(BANNED.length).toBeGreaterThanOrEqual(70);
    const ids = new Set();
    for (const e of BANNED) {
      expect(e.re, e.id).toBeInstanceOf(RegExp);
      expect(e.re.global, `${e.id} must not be a /g pattern (it would remember where it stopped)`).toBe(false);
      expect(Object.keys(SCOPES), e.id).toContain(e.scope);
      if (e.kind === 'explain') expect(e.needs, e.id).toBeInstanceOf(RegExp);
      else expect(typeof e.say, e.id).toBe('string');
      expect(ids.has(e.id), `two entries called ${e.id}`).toBe(false);
      ids.add(e.id);
    }
    for (const id of QUESTION_EXEMPT) expect(ids.has(id)).toBe(true);
  });

  it('catches what it is there to catch, and lets through what the guide allows', () => {
    const all = ['all', 'first', 'front', 'retired', 'planner', 'result'];
    const bad = [
      'Open the Stress Tester', 'your decumulation plan', 'in plan year 3', 'the bridge years', 'a 90% success rate',
      'the median outcome', 'in the worst case', '£250k', '£1,050 per month', '7 months to go', 'when you retire',
      'your plan starts in April', 'we recommend this', 'you should take less', 'this is safe', 'it will last',
      'about £1,000, or around £1,100', '£1,050 - £1,650', 'undefined a month', 'in 1 futures out of 10', 'net income',
      'a bad case', 'an annuity', 'Monte Carlo', 'your SIPP', 'a scenario', 'this tab', 'guest mode', '£ a month',
      // 7.11.0: the two views are views of one plan, never versions or levels of the site
      'This is the new version.', 'Use the previous version.', 'Use the previous one', 'the classic planner', 'on the classic page',
      'expert mode'
    ];
    for (const text of bad) expect(bannedHits(text, all), text).not.toEqual([]);
    const good = [
      'In a bad case (the worst 1 in 10), £1,380 a month only just lasts to 95.',
      'buying a guaranteed income for life (an annuity)',
      'An illustration from your figures, not financial advice.',
      'That amount lasted in 9 futures out of 10.',
      'about £1,050 a month after tax, going up each year with prices',
      'You could take: careful £1,380, middling £1,590, good £1,860 a month.',
      'Your pension pot £ [ ]',
      // a plan document's own versions, the header's two lines and a person's own earlier plans
      'A new version of the plan document is written; the previous one is kept (2 kept).', 'Write the new version',
      'You are in the simple view. Show everything.', 'This is the full view. Back to the simple view.', 'your previous plans'
    ];
    for (const text of good) expect(bannedHits(text, ['all', 'first', 'planner', 'retired', 'result']), text).toEqual([]);
  });

  it('has the saver entries of screens-A-B.md 9.3 (22) and the countdown anywhere in A or B, scope saver', () => {
    const ids = new Set(BANNED.map((e) => e.id));
    for (const id of ['contribution', 'employer-contrib', 'tax-relief', 'retirement-age', 'target', 'projection', 'forecast-pot', 'on-track', 'confidence',
      'shortfall', 'withdrawal-rate', 'sustainable', 'coast', 'fire', 'semi-retire', 'feasible', 'pass-fail', 'soften-harden', 'compound', 'growth-rate',
      'years-from-now', 'a-year-longer']) expect(ids.has(id), id).toBe(true);
    expect(BANNED.find((e) => e.id === 'countdown-any').scope).toBe('saver');
    expect(SCOPES.saver).toBeTruthy();
    const saver = ['all', 'first', 'planner', 'saver', 'result'];
    const bad = ['your monthly contribution', 'your employer contribution', 'your retirement age', 'a target pot', 'the projected pot', 'you are on track',
      'a shortfall of £70,000', 'a safe withdrawal rate', 'a sustainable income', 'coasting from 50', 'FIRE at 45', 'semi-retirement', 'that is feasible',
      'it failed', 'you could comfortably retire', 'compound growth', 'at 5% growth', 'in 15 years', 'one year longer', '15 years to go',
      '7 years until you stop', '3 months before the date', 'tax relief'];
    for (const text of bad) expect(bannedHits(text, saver, { context: text }), text).not.toEqual([]);
    const good = ['what you pay in each month', 'your employer’s part', 'the age you have in mind', 'what the pot could be by 60', 'on course for 60',
      '£70,000 short', 'part-time work for 3 years after you stop', 'working until 61 instead of 60', 'from your State Pension forecast',
      'tax relief — the tax the government adds back', 'Yes — you could stop at 60', 'it lasted in 9 futures out of 10'];
    for (const text of good) expect(bannedHits(text, saver), text).toEqual([]);
  });

  it('only the front door bans tool names; "PensionTools" is let through', () => {
    expect(bannedHits('Open the planner', ['front'])).not.toEqual([]);
    expect(bannedHits('PensionTools works things out from the figures you give it.', ['all', 'first', 'front'])).toEqual([]);
  });
});

describe('the words in src/v7/copy/', () => {
  const Q_SCOPES = ['all', 'first', 'planner', 'retired'];
  it('the saved plans (plan.js): every string passes in every scope a plan page is shown in — records, retired and saver alike', () => {
    // A plan page is a record screen (banned.js SCOPES.record); a retired person's and a saver's stages are both drawn from it.
    const scopes = ['all', 'record', 'retired', 'saver', 'planner'];
    const slot = (s) => s.replace(/\{(month|nextMonth|stop)\}/g, 'April 2027').replace(/\{(date|asOf)\}/g, '1 July 2026').replace(/\{(year|savedYear)\}/g, '2027/28')
      .replace(/\{monthName\}/g, 'October').replace(/\{time\}/g, '14:03').replace(/\{changed\}/g, '17 October 2026').replace(/\{n\}/g, '2').replace(/\{of\}/g, '3').replace(/\{name\}/g, 'Ladder plan').replace(/\{step\}/g, 'This month').replace(/\{gapYear\}/g, '2027/28').replace(/\{gap\}/g, '£9,000')
      .replace(/\{strategy\}/g, 'Full gilt ladder').replace(/\{dial\}/g, 'Years held in cash').replace(/\{mode\}/g, 'by risk level').replace(/\{from\}/g, '9 November 2036')
      .replace(/\{label\}/g, 'Rental flat').replace(/\{(to|age)\}/g, '74').replace(/\{what\}/g, 'a cash lump sum').replace(/\{level\}/g, 'balanced').replace(/\{years\}/g, '15')
      // the plan menu (road-to-7.md step 11): the lock's date, a plural, a file's problem in words
      .replace(/\{lockedOn\}/g, '1 July 2026').replace(/\{s\}/g, 's').replace(/\{problem\}/g, 'a number that is not a number').replace(/\{short\}/g, '£60,000')
      // Move to a new plan (6.56.0): the pots in pounds, the plans' names, the month a plan closed
      .replace(/\{(pension|isa)\}/g, '£250,000').replace(/\{gia\}/g, ', ordinary investment account £40,000').replace(/\{(partner|old|next)\}/g, 'Shares and cash').replace(/\{closed\}/g, 'March 2029')
      // a saver's check-in (release step R3): how often, the last check-in's month and the next's
      .replace(/\{often\}/g, 'yearly').replace(/\{(last|nextCheck|nextReview)\}/g, 'November 2026')
      // 7.10.0: how often the review falls, and the months left in the move window
      .replace(/\{reviewOften\}/g, 'once a tax year').replace(/\{windowLeft\}/g, '24 months').replace(/\{toBuy\}/g, '£102,400')
      // Delete several (6.59.0): the names deleted, said as a list, and why one was not
      .replace(/\{names\}/g, '‘Ladder plan’ and ‘Shares and cash’').replace(/\{why\}/g, 'This plan is locked.')
      // a plan stored with its start later than it should be (7.3.3): the month it is set to start, and the month work stopped
      .replace(/\{start\}/g, 'April 2027').replace(/\{stopped\}/g, 'May 2026').replace(/\{records\}/g, 'July 2026').replace(/\{moveTo\}/g, '2026/27');
    const hits = [];
    const all = strings(PLAN).map(([, s]) => slot(s)).join('\n');
    // the strategies' names are shown one at a time beside a label; the one with an ampersand is spelt as the planner spells it
    const skipOn = (where) => (where.startsWith('strategies.') ? ['bridge'] : []);
    for (const [where, s] of strings(PLAN)) for (const h of bannedHits(slot(s), scopes, { context: all, skip: skipOn(where) })) hits.push(`plan.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(PLAN)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
  });
  it('"About you and when" (about.js): every string passes in every scope a plan page is shown in; no field without words', () => {
    // the editing step is a plan page (editing-in-v7.md 2): a retired person's and a saver's plan are both edited from it
    const scopes = ['all', 'record', 'retired', 'saver', 'planner'];
    const slot = (s) => s.replace(/\{(month|from)\}/g, 'April 2027').replace(/\{date\}/g, '1 July 2026').replace(/\{(year|yearNow|yearApril|yearSaved|yearStop|yearStart)\}/g, '2027/28')
      .replace(/\{(age|ageNow|endAge|minAge|value)\}/g, '57').replace(/\{(years|min|y)\}/g, '32').replace(/\{who\}/g, 'women').replace(/\{name\}/g, 'Sam')
      // the move's confirm (6.55.0): the first step's amount, a count (never one: those lines have their own words), the months, the tax years
      .replace(/\{amount\}/g, '£30,000').replace(/\{(n|after|before)\}/g, '2').replace(/\{(first|last)\}/g, 'July 2026').replace(/\{(runYear|spYear)\}/g, '2028/29')
      // the State Pension's date asked with the move (7.4.0): the date's tax year, and the one the plan paid it from
      .replace(/\{(dateTaxYear|paidFrom)\}/g, '2030/31').replace(/\{start\}/g, 'April 2027').replace(/\{records\}/g, 'July 2026')
      // a new stop age's toast (7.12.0): the stop ages, and the pension then before and after
      .replace(/\{(stopAge|stopBefore)\}/g, '60').replace(/\{(potAfter|potBefore)\}/g, '£52,000');
    const hits = [];
    const all = strings(ABOUT).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(ABOUT)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`about.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(ABOUT)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    for (const [where, s] of strings(ABOUT)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
  });
  it('"Money that comes in anyway" (income.js): every string passes in every scope a plan page is shown in; no slot left unfilled', () => {
    // the second editing step is a plan page too (editing-in-v7.md 7): a retired person's and a saver's plan are both edited from it
    const scopes = ['all', 'record', 'retired', 'saver', 'planner'];
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{year\}/g, '2027/28').replace(/\{(yearly|amount)\}/g, '£11,973').replace(/\{full\}/g, '£12,548')
      .replace(/\{(age|ageNow|ageToday|endAge|from|to|n|value)\}/g, '67').replace(/\{years\}/g, '15 years').replace(/\{(fs|streams|lumps)\}/g, '2').replace(/\{day\}/g, '5 April 2028')
      .replace(/\{label\}/g, 'Rental flat').replace(/\{name\}/g, 'Sam').replace(/\{rises\}/g, 'going up with prices').replace(/\{what\}/g, 'a cash lump sum').replace(/\{sp\}/g, 'none')
      // (F1c) where the State Pension's age comes from, and the age the plan's count of the person's age reaches on its day
      .replace(/\{why\}/g, 'the State Pension age for your age as the law stands').replace(/\{reach\}/g, '67')
      // where a lump sum lands (road-to-7.md step 11b): the parts in pounds, the taxable mix in words
      .replace(/\{(isa|pension|taxable)\}/g, '£20,000').replace(/\{mix\}/g, 'shares');
    const hits = [];
    const all = strings(INCOME).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(INCOME)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`income.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(INCOME)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    for (const [where, s] of strings(INCOME)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
  });
  it('"What you spend" (spend.js): every string passes in every scope a plan page is shown in; no slot left unfilled', () => {
    // the third editing step is a plan page too (editing-in-v7.md 8): a retired person's and a saver's plan are both edited from it
    const scopes = ['all', 'record', 'retired', 'saver', 'planner'];
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{year\}/g, '2027/28').replace(/\{(monthly|yearly|gross|net|total|essentials|amount|endMonthly|toMonthly|perYear)\}/g, '£2,300')
      .replace(/\{(age|ageNow|ageToday|endAge|startAge|age75|age85|endAge|toAge|n|value)\}/g, '67').replace(/\{(years|steps|costs)\}/g, '2').replace(/\{(pct|budgetPct)\}/g, '85')
      .replace(/\{label\}/g, 'New roof').replace(/\{name\}/g, 'Sam').replace(/\{prices\}/g, 'going up with prices').replace(/\{floor\}/g, '');
    const hits = [];
    const all = strings(SPEND).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(SPEND)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`spend.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(SPEND)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    for (const [where, s] of strings(SPEND)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
  });
  it('"Does it last?" (lasts.js): every string passes in every scope a plan page is shown in; no slot left unfilled', () => {
    // the fifth editing step is a plan page too (editing-in-v7.md 10): a retired person's and a saver's plan are both shown it
    const scopes = ['all', 'record', 'retired', 'saver', 'planner', 'result'];
    // the levers' slots (road-to-7.md step 7): money, a chance, the cost in runs, a plural
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{words\}/g, 'in 9 futures out of 10').replace(/\{buys\}/g, '390')   // 7.26.1: how many futures' pots at the stop buy the way
      // 7.12.0: where a locked plan's try starts from (try.from)
      .replace(/\{pension\}/g, '£512,500').replace(/\{(pensionFrom|isaFrom)\}/g, 'December 2026')
      // 7.8.0: Bold's consequence, said in the headline block at Bold (OneAnswer.boldConsequenceOf)
      .replace(/\{bold\}/g, ' About 6 times in 20 the money runs out while you are alive, and you would spend less from then on.')
      .replace(/\{(perMonth|potBefore|potAfter|yearly)\}/g, '£25,000').replace(/\{(chance|baseChance|docChance)\}/g, '92.7').replace(/\{runs\}/g, '7').replace(/\{s\}/g, 's')
      .replace(/\{(typical|bad|good|perYear|total|worst|lowest|left|amount|buffer|leanest)\}/g, '£25,000')
      .replace(/\{(pct|half|full)\}/g, '20').replace(/\{(futures|of|n|histories|ranOut)\}/g, '1,000').replace(/\{(years|months|first|age|toAge|secured|year|lastStart|fired)\}/g, '12')
      .replace(/\{level\}/g, 'Balanced').replace(/\{s\}/g, 's').replace(/\{name\}/g, 'Sam').replace(/\{value\}/g, '3').replace(/\{reserve\}/g, 'no reserve').replace(/\{strategy\}/g, 'Pots and valves')
      // Try a change (way-and-mix.md 4): the way, the pots, the policy, the income, the old figure, on or off, "instead of your steps"
      .replace(/\{way\}/g, 'Floor to an age, then decide').replace(/\{(pot|isa|income)\}/g, '£500,000').replace(/\{old\}/g, '35').replace(/\{policy\}/g, 'held back, never drawn for income').replace(/\{on\}/g, 'on').replace(/\{steps\}/g, ' instead of your steps')
      // the named stresses and the years one by one (road-to-7.md step 11b): the prices assumed, what a decade did, the hardest start
      .replace(/\{prices\}/g, '2.5').replace(/\{(firstDir|decadeDir|pricesDir)\}/g, 'down').replace(/\{(firstPct|decadePct|pricesPct)\}/g, '45').replace(/\{decade\}/g, 'shares down 45% in the first three years').replace(/\{when\}/g, 'September 1929')
      // a contract plan's inflation figures (the gilt ladder's table): the cash at two ages, what it still buys
      .replace(/\{(firstAge|tenthAge)\}/g, '67').replace(/\{(tenth|worth)\}/g, '£44,000')
      // what a bought way was priced on (src/reading/marketPlain.js marketLabel)
      .replace(/\{label\}/g, 'Gilts priced at the prices of 12 November 2026 (the day’s file).');
    const hits = [];
    const all = strings(LASTS).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(LASTS)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`lasts.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(LASTS)) expect(s, where).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|Monte Carlo|percentile|FAILED)\b/);
    for (const [where, s] of strings(LASTS)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    // the words every screen of the planner uses for the one answer (6.24.0), and the bad case said the one way
    expect(LASTS.verdict['lasts.headline']).toBe('Your plan lasts {words}.');
    expect(LASTS.rows.left).toContain('a bad case (the worst 1 in 10)');
    expect(strings(LASTS).some(([, s]) => /worst of 1,000|worst case/i.test(s))).toBe(false);
  });
  it('"Lock the plan" (lock.js): every string passes in every scope a plan page is shown in; no slot left unfilled; no jargon for the plan of record', () => {
    // the lock step, the unlock's confirm and the new version are plan pages (road-to-7.md step 6): a retired person's and a saver's plan alike
    const scopes = ['all', 'record', 'retired', 'saver', 'planner', 'result'];
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{versions\}/g, '10').replace(/\{strategy\}/g, 'Full gilt ladder').replace(/\{charges\}/g, '0.5')
      .replace(/\{which\}/g, 'fund and platform charges of 0.5% a year').replace(/\{month\}/g, 'February 2038')
      // 7.12.0: a way of drawing that cannot be paid for — the cost, the pots, how far short, the way's own reason
      .replace(/\{(cost|amount|short)\}/g, '£480,000').replace(/\{pots\}/g, 'pension and ISA').replace(/\{reason\}/g, 'it costs £540,000, £60,000 more than the pot');
    const hits = [];
    const all = strings(LOCK).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(LOCK)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`lock.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(LOCK)) expect(s, where).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|plan of record|yardstick|checksum|Firestore)\b/i);
    for (const [where, s] of strings(LOCK)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    for (const [where, s] of strings(LOCK.buttons)) expect(s, where).not.toMatch(/^run\b/i);
    // the lock is offered once, on its own step; the unlock once, on "Your plan as locked"; never a browser dialog's words
    expect(LOCK.buttons.lock).toBe('Lock this plan');
    expect(LOCK.unlock.button).toBe('Unlock this plan');
    expect(strings(LOCK).some(([, s]) => /\b(OK|Cancel)\b/.test(s))).toBe(false);
  });
  it('"Try the bad years" (stressPanel.js, 7.9.0): every string passes on a result and a plan page (and the strip under a retired person\'s answer); no slot left unfilled; no history, no advice', () => {
    // the panel is a plan page's result section; the strip sits under C's and D's answers, which a retired person reads too
    const slot = (s) => s.replace(/\{date\}/g, '4 March 2027').replace(/\{(age|typical|worst|paid|of|n|years|i)\}/g, '31').replace(/\{(tenths)\}/g, '9')
      .replace(/\{(amount|perYear|left)\}/g, '£2,310').replace(/\{list\}/g, 'Example Shares plc').replace(/\{taxYear\}/g, '2027/28').replace(/\{s\}/g, 's')
      .replace(/\{chance\}/g, '15 times in 20').replace(/\{fixed\}/g, 'in 12 of 20 futures we tried')
      .replace(/\{ref\}/g, 'as planned: 18').replace(/\{weightAge\}/g, '103').replace(/\{count\}/g, '211').replace(/\{(refCount|refTypical|refWorst|refPaid|refTenths)\}/g, 'as planned: 68').replace(/\{words\}/g, 'If you live to 97, the money lasts that long in 12 of 20 futures we tried')
      .replace(/\{figures\}/g, 'counting how long people your age live, the money lasts as long as you do 15 times in 20; if you live to 97, it lasts that long in 12 of 20 futures we tried')
      // the guardrail reading in "Where you are" (7.9.0): its pounds, its shares and the tax year the plan as locked began
      // a row in short (stressRowWords.js): its pieces, as the builder fills them
      .replace(/\{lasts\}/g, 'The money lasts as long as you do').replace(/\{as\}/g, 'as planned').replace(/\{(age1|age2)\}/g, '93')
      .replace(/\{verb\}/g, 'it lasts that long').replace(/\{keep\}/g, ' What you chose to keep is tried below.').replace(/\{after\}/g, '')
      .replace(/\{runsOut\}/g, 'the money runs out').replace(/\{from\}/g, 'from your State Pension').replace(/\{(assumed|between|survivor)\}/g, '')
      .replace(/\{(draw|less|more)\}/g, '£16,400').replace(/\{(pct|startPct|upperPct|lowerPct|lessPct|morePct)\}/g, '4.1%').replace(/\{startYear\}/g, '2027 to 2028');
    const hits = [];
    const all = strings(STRESS).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(STRESS)) {
      const scopes = ['all', 'result', 'record', ...(where.startsWith('strip.') || where === 'rows.spend.answer' || where === 'rows.asPlanned.answer' || where.startsWith('lines.howMuchAnswer') ? ['retired'] : [])];
      for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`stressPanel.js ${where} — ${h}`);
    }
    expect(hits).toEqual([]);
    for (const [where, s] of strings(STRESS)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    for (const [where, s] of strings(STRESS)) expect(s, where).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|Monte Carlo|percentile|FAILED|you should)\b/i);
    // the 1-in-10 is a reading on every row; the history is never a row's figure
    expect(strings(STRESS).some(([, s]) => /histor(y|ies) (ran|run)|real starts? ran out/i.test(s))).toBe(false);
    // the agreement is a record, never advice, and the second button never "Not now"
    expect(STRESS.agreement.confirm).toContain('It is not advice');
    expect(STRESS.agreement.no).toBe('Go back');
    expect(STRESS.title).toBe('Try the bad years');
  });
  it('"How the money is taken" (way.js): every string passes in every scope a plan page is shown in; the nine names are the planner\'s; every way has its promise, what can go wrong and words for each dial', () => {
    // the way step is a plan page (way-and-mix.md 2): a retired person's and a saver's plan alike; its cards state the answer
    const scopes = ['all', 'record', 'retired', 'saver', 'planner', 'result'];
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{(words|docWords)\}/g, 'in 9 futures out of 10').replace(/\{(name|old|docWay|way)\}/g, 'Floor to an age, then decide')
      .replace(/\{(typical|bad|cost|left|short|pot)\}/g, '£25,000').replace(/\{pct\}/g, '92.7').replace(/\{(futures|histories)\}/g, '1,000').replace(/\{(years|toAge|min|max|age)\}/g, '12').replace(/\{s\}/g, '4.6')
      .replace(/\{bought\}/g, 'bought when you stop, at today’s prices');   // src/reading/ways.js BOUGHT_WORDS (step F3)
    const hits = [];
    const all = strings(WAY).map(([, s]) => slot(s)).join('\n');
    // the names are shown one at a time beside a label; the one with an ampersand is spelt as the planner spells it
    const skipOn = (where) => (where.startsWith('names.') ? ['bridge'] : []);
    for (const [where, s] of strings(WAY)) for (const h of bannedHits(slot(s), scopes, { context: all, skip: skipOn(where) })) hits.push(`way.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(WAY)) expect(s, where).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|Monte Carlo|percentile|strategy|allocation|MC|p10|p50|p90|equit(y|ies)|FAILED)\b/);
    for (const [where, s] of strings(WAY)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    // the nine, as the planner names them (way-and-mix.md: "the nine ways keep the planner's names")
    expect(WAY.names).toEqual(STRATEGY_NAMES);
    expect(Object.keys(WAY.names)).toEqual(WAY_IDS);
    // every way has a promise and what can go wrong — the registry's, in V7's words — and words for each of its dials
    for (const st of listStrategies()) {
      expect(WAY.promise[st.id], st.id).toBeTypeOf('string');
      expect(WAY.wrong[st.id], st.id).toBeTypeOf('string');
      expect(st.promise.length).toBeGreaterThan(0); expect(st.failure.length).toBeGreaterThan(0);
    }
    for (const id of WAY_IDS) for (const d of WAY_DIALS[id]) {
      expect(WAY.dials.labels[d.key], `${id}.${d.key}`).toBeTypeOf('string');
      if (d.type === 'choice') for (const o of d.options) expect(WAY.dials.options[d.key] && WAY.dials.options[d.key][o], `${id}.${d.key}.${o}`).toBeTypeOf('string');
    }
    // the bad case is said the one way, and the score never decides the cards' order
    expect(WAY.card.left).toContain('a bad case (the worst 1 in 10)');
    expect(WAY.table.score).toContain('never decides the order of the cards');
  });
  it('"The mix" (mix.js): every string passes in every scope a plan page is shown in; no slot left unfilled; never the planner\'s words for the mix', () => {
    // the mix step is a plan page (way-and-mix.md 3): a retired person's and a saver's plan alike; its cells state the answer
    const scopes = ['all', 'record', 'retired', 'saver', 'planner', 'result'];
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{(words|triedWords|ownWords)\}/g, 'in 9 futures out of 10').replace(/\{name\}/g, 'Full index-linked gilt ladder')
      .replace(/\{(pot|isa|shares|bonds|cash|diversifiers|amount|typical|bad|withBad|withoutBad)\}/g, '£250,000').replace(/\{pct\}/g, '92').replace(/\{(years|runs|n|line)\}/g, '15').replace(/\{ms\}/g, '4.6').replace(/\{s\}/g, 's')
      .replace(/\{(div|list|text|why|category|ticker|held|row|level)\}/g, 'balanced').replace(/\{(on|tent)\}/g, 'on').replace(/\{value\}/g, '3')
      .replace(/\{(read|recognised|unrecognised|unknown)\}/g, '2').replace(/\{(total|recognisedTotal|unrecognisedTotal|unknownTotal)\}/g, '£53,600');
    const hits = [];
    const all = strings(MIX).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(MIX)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`mix.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(MIX)) expect(s, where).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|Monte Carlo|percentile|strategy|allocation|portfolio|sub-?asset|sleeves?|equit(y|ies)|MC|p10|p50|p90|FAILED)\b/i);
    for (const [where, s] of strings(MIX)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    // the bad case is said the one way; the cost of the runs is said where the figures are (way-and-mix.md 10)
    expect(MIX.tries.lines['sleeve.withTried']).toContain('a bad case (the worst 1 in 10)');
    expect(MIX.tries.ran.one).toBe('Tried in 1 run.');
    expect(MIX.compare.ranUntimed).toBe('Tried in 8 runs.');
  });
  it('"Your household" (household.js): every string passes in every scope a plan page is shown in — the household\'s own scope too (household-draw-split.md 9.1: never "own", "yours", "hers", "his" or "your pot"); no slot left unfilled; never the planner\'s words for the household', () => {
    // the household step is a plan page (road-to-7.md step 9): a retired person's and a saver's plan alike; its verdict states the answer
    const scopes = ['all', 'record', 'retired', 'saver', 'planner', 'result', 'household'];
    // (7.20.0) the need, the headline's sum and first year, the why's rate and clauses
    const slot = (s) => s.replace(/\{(need|budget|first|on|saving)\}/g, '£9,400').replace(/\{firstYear\}/g, '2027/28').replace(/\{rate\}/g, '40').replace(/\{unused\}/g, '')
      .replace(/\{list\}/g, '£2,000 of Alex’s plan’s tax-free allowance').replace(/\{date\}/g, '1 July 2026').replace(/\{(words|withWords|withoutWords|middling|bad|bothWith|bothWithout|alone|both)\}/g, 'in 9 futures out of 10')
      .replace(/\{(low|middle|high|taken)\}/g, '£180,000').replace(/\{(count|median|ok|months)\}/g, '12')
      .replace(/\{tested\}/g, ', tested until Alex’s plan is 95').replace(/\{(ageA|ageB|toAge)\}/g, '95')
      .replace(/\{(name|a|b|small|big|deceased|survivor|names|wayA|wayB|way|store|where|value|line|from|to|reason|badReason|short|payer)\}/g, 'Alex’s plan')
      .replace(/\{(year|until|whole|over|allowance|band|together|own|amount|cost|total|totalGross|gross|net|inherit|heldIsa|written|pays|moved|more|stops)\}/g, '£12,800')
      .replace(/\{(potA|potB)\}/g, '£40,000').replace(/\{(whenA|whenB)\}/g, 'from the month work stops')
      .replace(/\{(untilAge|atAge|fromAge|from|earliest|ages|age|n|of|runs|years)\}/g, '67').replace(/\{pct\}/g, '92').replace(/\{ms\}/g, '4.6').replace(/\{s\}/g, 's')
      .replace(/\{(better|is|held|steps)\}/g, 'better off').replace(/\{(share|shared)\}/g, 'yes');
    const hits = [];
    const all = strings(HOUSEHOLD).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(HOUSEHOLD)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`household.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(HOUSEHOLD)) expect(s, where).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|Monte Carlo|percentile|strategy|allocation|portfolio|DB|survivor spends|years from now|today's money|MC|p10|p50|p90|FAILED)\b/);
    for (const [where, s] of strings(HOUSEHOLD)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    // the questions are asked in ages (2.10), the bad case said the one way, the cost of the runs where the figures are, never "about £" on a plan page
    expect(HOUSEHOLD.fields['survivor.atAge'].label).toBe('At what age');
    expect(HOUSEHOLD.fields['care.fromAge'].label).toBe('From what age');
    expect(HOUSEHOLD.survivor.inherit).toContain('(the worst 1 in 10)');   // (7.21.0) the survivor's bad case is what is inherited in a bad future
    expect(HOUSEHOLD.verdict.ranUntimed).toBe('Tried in {runs} run{s}.');
    for (const [where, s] of strings(HOUSEHOLD)) expect(s, where).not.toMatch(/about £/);
    // the words of 9.1, letter for letter: the two columns, the baseline, what the smaller pension's figure is made of, the fast split
    // (7.20.0) with a need set, the first column is each plan drawing for itself at it: the same spending both ways
    expect(HOUSEHOLD.split.columns).toEqual({ what: '', own: 'As the two plans are written', ownAt: 'Each plan drawing for itself, at {need}', together: 'Paid as a couple, tax first' });
    expect(HOUSEHOLD.split.baseline).toBe('Between you, after tax: {net} a year in {year}, both ways: what the two plans as written pay. The only question is which pension pays how much of it.');
    // the made-of line says both figures, each true: what moved in to the smaller pension, and what the larger one pays less (fewer pounds move in than out, as they are taxed less)
    expect(HOUSEHOLD.split.madeOf).toBe('{small}’s pension pays {pays} a year: the {own} its plan pays plus {moved} more.');
    expect(HOUSEHOLD.split.madeOfNone).toBe('{small}’s pension pays {pays} a year, none of it as its plan is written.');
    expect(HOUSEHOLD.split.madeOfStops).toBe('{big}’s pension pays {stops} a year less than its plan is written to.');
    expect(HOUSEHOLD.split.fast).toMatch(/^Draw \{small\}’s pension faster: saves another \{more\} a year in tax at first, \{until\} by the time \{small\} is \{untilAge\}; \{small\}’s pension gone at about \{age\}\.$/);
    expect(HOUSEHOLD.split.fastUntil).toEqual({ more: 'and {amount} more', less: 'but {amount} less', same: 'and the same' });
    expect(HOUSEHOLD.fields['limit.kind'].options).toEqual({ none: 'Keep it until the State Pension starts', fast: 'Draw it faster: no limit', untilAge: 'Keep it until an age', keepAtLeast: 'Keep at least a sum in it' });
    // (7.20.0) one figure for the two of you; left blank, where it starts from
    expect(HOUSEHOLD.fields['need.amount']).toEqual({ label: 'What the two of you need after tax, a year', help: 'At today’s prices. Left blank, it is the shared budget’s figure when the two plans share one, else what the two plans as written pay.' });
    expect(strings(HOUSEHOLD).some(([, s]) => /Each for their own|Drawing together$/.test(s))).toBe(false);
  });
  it('"Your household" (household.js) has none of the words the banned list keeps off that page: "own", "yours", "hers", "his", "your pot" (household-draw-split.md 9.6) — the entry itself catches them and lets a plan\'s "its own" through', () => {
    const entry = BANNED.find((e) => e.id === 'whose-pension');
    expect(entry.scope).toBe('household');
    expect(SCOPES.household).toBeTruthy();
    for (const text of ['Your own pot', 'each of you draws for your own plan', 'hers and his', 'yours', 'your pots do the work', 'his pension', 'Paying the tax keeps your money separate: own', 'her pot', 'her pension', 'their pensions', 'Each for their own', 'on its own and your own']) expect(bannedHits(text, ['household']), text).not.toEqual([]);
    // 7.12.0: no nudge toward one limit, no boast about other tools
    for (const text of ['Keep it until the State Pension starts (the usual)', 'The hard question most tools skip.']) expect(bannedHits(text, ['household']), text).not.toEqual([]);
    for (const text of ['Sam’s plan’s pension pays £41,781 a year', 'on its own', 'each plan keeps its own budget', 'its own side of who pays stays its own', 'This is your choice', 'the history of the plan']) expect(bannedHits(text, ['household']), text).toEqual([]);
    const hits = [];
    for (const [where, s] of strings(HOUSEHOLD)) for (const h of bannedHits(s.replace(/\{\w+\}/g, 'X'), ['household'])) hits.push(`household.js ${where} — ${h}`);
    expect(hits).toEqual([]);
  });
  it('"What you hold" (hold.js) and "Moving to your plan\'s mix" (move.js): every string passes in every scope a plan page is shown in (the record scope too); no slot left unfilled; never the planner\'s words; "Illustration, not advice" fixed', () => {
    // both are plan pages (road-to-7.md step 10): a retired person's and a saver's plan alike; the record is a record (no "about £"); the move's run states an answer
    const scopes = ['all', 'record', 'retired', 'saver', 'planner', 'result'];
    const slot = (s) => s.replace(/\{(date|lockedOn|asOf|athOn|when|matures)\}/g, '1 July 2026').replace(/\{year\}/g, '2029/30').replace(/\{(words|ownWords)\}/g, 'in 9 futures out of 10')
      .replace(/\{(pension|isa|gia|cash|total|recognisedTotal|unrecognisedTotal|unknownTotal|value|amount|monthly|annual|target|held|spare|short|buy|sell|cost|pays|income|proceeds|bad|typical|lump|summary|lots)\}/g, '£250,000')
      .replace(/\{(shares|bonds|diversifiers|charge|trigger|below|pct|held)\}/g, '35').replace(/\{(level|ath|fireLevel|nominal)\}/g, '5,000')
      .replace(/\{(lines|read|recognised|unrecognised|unknown|updated|added|n|months|rungs|bought|part|done|moves|years|year|from|to|cutAge|disarmAge|atAge|line|tranches|code|units)\}/g, '3')
      .replace(/\{(name|text|list|parts|wrapper|store|word|ticker|symbol|label|reason|why|years|action|on|s|have|newMoney|sedol|bucket)\}/g, 'Vanguard FTSE All-World').replace(/\{ms\}/g, '4.6')
      .replace(/\{opens\}/g, 'February 2035')   // 7.10.0: the month the plan's move window opens
      // 7.11.1: what is held, as information — the gilts maturing in the cash years, a rung's units more than it needs, the
      // month a gilt matures, the plan's own share of a bucket
      .replace(/\{gilts\}/g, '£250,000').replace(/\{excess\}/g, '3').replace(/\{month\}/g, 'March 2027').replace(/\{plan\}/g, '35')
      // 7.12.0: what pays for a ladder's buys, the pace, the cash a year needs beside what is kept, the gilts not bought in full
      .replace(/\{(need|available|toRaise|leftOver|perMonth|real|gap)\}/g, '£25,000').replace(/\{(total|first)\}/g, '3').replace(/\{isa\}/g, 'Your plan pays for the ladder from your pension.');
    const hits = [];
    for (const [file, words] of [['hold.js', HOLD], ['move.js', MOVE]]) {
      const all = strings(words).map(([, s]) => slot(s)).join('\n');
      for (const [where, s] of strings(words)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`${file} ${where} — ${h}`);
      for (const [where, s] of strings(words)) expect(slot(s), `${file} ${where}`).not.toMatch(/\b(error|invalid|submit|calculate|simulate|simulation|Monte Carlo|percentile|strategy|allocation|portfolio|transition|wrappers?|holdings|ledger|nominal|run-up|approx|MC|p10|p50|p90|FAILED)\b/i);
      for (const [where, s] of strings(words)) expect(slot(s), `${file} ${where}`).not.toMatch(/\{\w+\}/);
      for (const [where, s] of strings(words)) expect(s, `${file} ${where}`).not.toMatch(/about £|around £/i);
    }
    expect(hits).toEqual([]);
    expect(MOVE.footer).toBe('Illustration, not advice. Nothing here places an order.');
    expect(MOVE.lead).toBe('From what you hold to your plan as locked. Optional: your plan was tested on its own mix, and what you hold may differ.');   // retaken in 7.12.0: "optional" is said in the lead, once
    expect(MOVE.cost.ranUntimed).toBe('Tried in 1 run.');
    expect(HOLD.lead).toContain('nothing here is copied from the plan');
    expect(HOLD.line.removeConfirm).toContain('Nothing is sold; this only changes the record.');
  });
  it('"Check in" (checkin.js): every string passes in every scope a saver\'s plan page is shown in, and what a drawing plan is shown in the retired scope too; no slot left unfilled', () => {
    // a saver's check-in (research/saving-enough-and-check-in.md 5; release step R3): a record and a saver's screen; a plan that
    // has stopped work sees only why there is no check-in, and its check-ins from the saving years
    const slot = (s) => s.replace(/\{level\}/g, 'Balanced').replace(/\{atLevel\}/g, '£1,200').replace(/\{(month|since|last|from|to|words)\}/g, 'November 2026').replace(/\{(value|amount|now|plan|drawn|actual|expected|low|high|bad|middling|aim|gap|pension|isa|own|employer|total|perMonth|rest|yearly|pay|takeHome)\}/g, '£1,200')
      .replace(/\{pct\}/g, '12').replace(/\{band\}/g, 'Close').replace(/\{what\}/g, 'pot').replace(/\{months\}/g, '11').replace(/\{s\}/g, 's').replace(/\{runs\}/g, '£317 a month for 1 month')
      .replace(/\{sign\}/g, '+').replace(/\{why\}/g, 'the lock').replace(/\{(then)\}/g, 'in only 3 futures out of 10').replace(/\{(nowWords)\}/g, '')
      .replace(/\{way\}/g, 'full gilt ladder')   // 7.10.0: the way a plan draws, when the verdict is worked out as pots
      .replace(/\{(salary|above|claim)\}/g, '£4,730');   // 7.12.0: the relief to claim back, at the pay the plan uses
    const hits = [];
    const all = strings(CHECKIN).map(([, s]) => slot(s)).join('\n');
    const drawing = (where) => /^(notSaving|savingYears|noAge|aboutLink|history\.|buttons\.|title)/.test(where);
    for (const [where, s] of strings(CHECKIN)) for (const h of bannedHits(slot(s), ['all', 'record', 'saver', 'planner', ...(drawing(where) ? ['retired'] : [])], { context: all })) hits.push(`checkin.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(CHECKIN)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    for (const [where, s] of strings(CHECKIN)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
  });
  it('"Your review" (review.js, 7.10.0): every string passes for its audience — living on it with the retired, moving and saving with the saver, the rest with both; no slot left unfilled; never advice', () => {
    const slot = (s) => s.replace(/\{(old|now)\}/g, 'Pots and valves').replace(/\{clauses\}/g, 'the money lasts as long as you do 17 times in 20').replace(/\{(month|stop|from|to|on|date|new)\}/g, 'April 2027').replace(/\{(left)\}/g, '18 months').replace(/\{(a|b|line|n|held|plan|needed|c)\}/g, '17')
      .replace(/\{(pot|low|mid|high|took|planned|left)\}/g, '£250,000').replace(/\{(year)\}/g, '2026').replace(/\{name\}/g, 'Global Fund').replace(/\{years\}/g, '2027/28, 2028/29')
      .replace(/\{(level|every)\}/g, 'cautiously').replace(/\{(age)\}/g, '95')
      .replace(/\{(chance|ref)\}/g, '17 times in 20').replace(/\{(fixed|refFixed)\}/g, 'in 16 of 20 futures we tried').replace(/\{(refLeft)\}/g, '£250,000').replace(/\{on\}/g, 'on the pots you entered')
      .replace(/\{what\}/g, 'what you held as your plan');
    const scopesOf = (where) => (/^living\./.test(where) ? ['all', 'record', 'retired', 'planner'] : /^(moving|agreement|moveWindow|level)\./.test(where) ? ['all', 'record', 'saver', 'planner'] : ['all', 'record', 'retired', 'saver', 'planner']);
    const hits = [];
    const all = strings(REVIEW).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(REVIEW)) for (const h of bannedHits(slot(s), scopesOf(where), { context: all })) hits.push(`review.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(REVIEW)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate|you should|we recommend)\b/i);
    for (const [where, s] of strings(REVIEW)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
    // a review changes nothing unless the person says so, and says so
    expect(REVIEW.moving.lead).toContain('Nothing about your plan changes unless you say so.');
    expect(REVIEW.title).toBe('Your review');
  });
  it('"Your pots and tax" (pots.js): every string passes in every scope a plan page is shown in; no slot left unfilled', () => {
    // the fourth editing step is a plan page too (editing-in-v7.md 9): a retired person's and a saver's plan are both edited from it
    const scopes = ['all', 'record', 'retired', 'saver', 'planner'];
    const slot = (s) => s.replace(/\{date\}/g, '1 July 2026').replace(/\{(pension|isa|taxable|shares|bonds|cash|sipp|sippBad|isaBad|low|high|pa|brl|hrl)\}/g, '£250,000')
      .replace(/\{(pct|charges)\}/g, '0.5').replace(/\{years\}/g, ' for 10 years').replace(/\{(then|div)\}/g, '').replace(/\{mode\}/g, 'the thresholds rise with prices')
      .replace(/\{name\}/g, 'Sam').replace(/\{value\}/g, '67');
    const hits = [];
    const all = strings(POTS).map(([, s]) => slot(s)).join('\n');
    for (const [where, s] of strings(POTS)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`pots.js ${where} — ${h}`);
    expect(hits).toEqual([]);
    for (const [where, s] of strings(POTS)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    for (const [where, s] of strings(POTS)) expect(slot(s), where).not.toMatch(/\{\w+\}/);
  });
  it('question C: every string passes, in every scope question C is shown in — the "retired" rules included', () => {
    const hits = [];
    const whole = strings(C).map(([, s]) => filled(s)).join('\n');
    for (const [where, s] of strings(C)) for (const h of bannedHits(filled(s), Q_SCOPES, { context: whole })) hits.push(`c.js ${where} — ${h}`);
    expect(hits).toEqual([]);
  });

  it.each([['a', A], ['b', B]])('question %s: every string passes in every scope A and B are shown in — saver and retired included', (q, words) => {
    const scopes = ['all', 'first', 'planner', 'saver', 'retired'];
    const hits = [];
    const whole = strings(words).map(([, s]) => filled(s)).join('\n');
    for (const [where, s] of strings(words)) for (const h of bannedHits(filled(s), scopes, { context: whole })) hits.push(`${q}.js ${where} — ${h}`);
    expect(hits).toEqual([]);
  });

  it('question d: every string passes in every scope D is shown in — retired included (answer-D.md: never a countdown, never "when you retire")', () => {
    const scopes = ['all', 'first', 'planner', 'retired'];
    const hits = [];
    const whole = strings(D).map(([, s]) => filled(s)).join('\n');
    for (const [where, s] of strings(D)) for (const h of bannedHits(filled(s), scopes, { context: whole })) hits.push(`d.js ${where} — ${h}`);
    expect(hits).toEqual([]);
  });

  it.each([['a', A], ['b', B], ['d', D]])('question %s: no slot the screen does not fill; no "error", "failed" or "calculate"', (q, words) => {
    const slots = new Set();
    for (const [, s] of strings(words)) for (const m of s.matchAll(/\{([a-zA-Z]+)\}/g)) slots.add(m[1]);
    // (total: what your part and your employer's come to, under the two boxes — PersonBlock's SplitLands, 7.12.0)
    for (const slot of slots) expect(['age', 'amount', 'max', 'min', 'n', 'of', 'earliest', 'level', 'who', 'name', 'words', 'own', 'employer', 'share', 'total', 'lump', 'lands'], slot).toContain(slot);
    for (const [where, s] of strings(words)) expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    for (const [where, s] of strings(words.buttons)) expect(s, where).not.toMatch(/^run\b/i);
  });

  it('the shared words pass; the six questions are the visitor\'s own words and pass as such', () => {
    const hits = [];
    const whole = strings(common).map(([, s]) => s).join('\n');
    for (const [where, s] of strings({ ...common, FRONT: undefined })) {
      for (const h of bannedHits(filled(s), ['all', 'first'], { context: whole })) hits.push(`common.js ${where} — ${h}`);
    }
    for (const [where, s] of strings(FRONT)) {
      const question = /^questions\.\d+\.(ask|then)$/.test(where);
      for (const h of bannedHits(filled(s), ['all', 'first', 'front', 'result'], { context: whole, question, skip: question ? [] : ['safe'] })) hits.push(`common.js FRONT.${where} — ${h}`);
    }
    expect(hits).toEqual([]);
  });

  it('no string is left with a slot the screen does not know how to fill', () => {
    const slots = new Set();
    for (const [, s] of [...strings(C), ...strings(common)]) for (const m of s.matchAll(/\{([a-zA-Z]+)\}/g)) slots.add(m[1]);
    // own and employer: the line under a share of pay's boxes (6.46.0), filled by PersonBlock's ShareLands; ask: a
    // question's words on E's page (Soon.jsx), for each of several answers that can be kept (7.0)
    expect([...slots].sort()).toEqual(['age', 'amount', 'ask', 'employer', 'max', 'min', 'n', 'of', 'own', 'version']);
  });

  it('the account page (account.js), the visitor (guest.js) and What\'s new (news.js): every string passes in every scope (road-to-7.md step 11); never "guest", never a service\'s name; the one rule for visitors letter for letter', () => {
    // the account page and the shell's boxes are shown on every page: every scope but the front door's own; the record scope too (the plans page)
    const scopes = ['all', 'first', 'planner', 'retired', 'saver', 'record', 'result'];
    const slot = (s) => s.replace(/\{email\}/g, 'someone@example.com').replace(/\{file\}/g, 'drawdown-planner-everything-2026-10-27.json').replace(/\{(version|from|to)\}/g, '6.44.0')
      .replace(/\{used\}/g, '12 min').replace(/\{left\}/g, '2.2 hours').replace(/\{n\}/g, '2').replace(/\{tools\}/g, 'What you spend, Your household');
    const hits = [];
    for (const [file, words] of [['account.js', ACCOUNT], ['guest.js', GUEST], ['news.js', NEWS]]) {
      const all = strings(words).map(([, s]) => slot(s)).join('\n');
      for (const [where, s] of strings(words)) for (const h of bannedHits(slot(s), scopes, { context: all })) hits.push(`${file} ${where} — ${h}`);
      for (const [where, s] of strings(words)) expect(slot(s), `${file} ${where}`).not.toMatch(/\{\w+\}/);
      for (const [where, s] of strings(words)) expect(s, `${file} ${where}`).not.toMatch(/\bguest\b|\bFirebase\b|\bFirestore\b|\bGoogle Cloud\b|\bscenario/i);
      for (const [where, s] of strings(words)) expect(s, `${file} ${where}`).not.toMatch(/\b(error|invalid|submit|calculate|simulate)\b/i);
    }
    expect(hits).toEqual([]);
    // "Assumptions and data" (road-to-7.md step 11b): a page everyone may open, so every scope but the front door's own; the figures are slots
    const slotA = (s) => s.replace(/\{(app|engine)\}/g, '6.45.0').replace(/\{(from|to|worstYear|bestYear)\}/g, '1928').replace(/\{(years|runs|blockYears|months|curvePoints|dealFee|pa|brl|hrl|taper|level)\}/g, '97')
      .replace(/\{(adjustment|nominal|real|worst|best|mean|monthByMonth|charges|mult|spreadShort|spreadMid|spreadLong)\}/g, '2.5').replace(/\{buffer\}/g, '£15,000')
      .replace(/\{(generated|asOf|curveAsOf|date)\}/g, '2026-10-27').replace(/\{(source|repo)\}/g, 'the exchange').replace(/\{(curve|nominalCurve)\}/g, '1y 0.20% · 2y 0.40%').replace(/\{symbol\}/g, 'S&P 500')
      // 7.8.0: how long the money has to last (the life tables' edition and the two ages, the levels in twentieths)
      .replace(/\{region\}/g, 'England and Wales').replace(/\{edition\}/g, '2024-based').replace(/\{published\}/g, '15 May 2026')
      .replace(/\{planTo\}/g, '10').replace(/\{weight\}/g, '50').replace(/\{(careful|balanced|bold)\}/g, '18')
      // 7.15.0: the ladder's two yields and the last year an index-linked gilt was in issue on the yield's date
      .replace(/\{cash\}/g, '4.0%').replace(/\{last\}/g, '2073');
    const hitsA = [];
    const allA = strings(ASSUMPTIONS).map(([, s]) => slotA(s)).join('\n');
    for (const [where, s] of strings(ASSUMPTIONS)) for (const h of bannedHits(slotA(s), scopes, { context: allA })) hitsA.push(`assumptions.js ${where} — ${h}`);
    expect(hitsA).toEqual([]);
    for (const [where, s] of strings(ASSUMPTIONS)) expect(slotA(s), `assumptions.js ${where}`).not.toMatch(/\{\w+\}/);
    for (const [where, s] of strings(ASSUMPTIONS)) expect(s, `assumptions.js ${where}`).not.toMatch(/\b(error|invalid|submit|calculate|simulate)\b/i);
    // the one rule for visitors (v6-usability-audit.md 2.1), the planner's sentence letter for letter, and in the banner
    expect(GUEST.rule).toBe(GUEST_RULE);
    expect(GUEST.banner).toContain(GUEST_RULE.charAt(0).toLowerCase() + GUEST_RULE.slice(1));
    expect(GUEST.reminders[1]).toContain(GUEST_RULE);
    // the stop names the three hours, as the brief says it
    expect(GUEST.stop.title).toBe('Your 3 free hours are used up — sign in to keep going');
    // the deletion names what goes, as the privacy policy says it: every plan, every record, the budget, the sign-in; and that it cannot be undone
    expect(ACCOUNT.remove.ask1).toMatch(/every plan/); expect(ACCOUNT.remove.ask1).toMatch(/record/); expect(ACCOUNT.remove.ask1).toMatch(/budget/); expect(ACCOUNT.remove.ask1).toMatch(/sign-in/);
    expect(ACCOUNT.remove.ask1).toContain('This cannot be undone.');
    // the password: the reset email, never a password box on the page
    expect(ACCOUNT.password.note).toContain('There is no password box here.');
    // every reason of the planner's AuthScreen.getAuthErrorMessage has its words here, in plain English
    for (const code of ['auth/invalid-email', 'auth/user-disabled', 'auth/user-not-found', 'auth/wrong-password', 'auth/email-already-in-use', 'auth/weak-password', 'auth/operation-not-allowed', 'auth/popup-closed-by-user', 'auth/popup-blocked', 'auth/too-many-requests', 'auth/invalid-credential', 'auth/requires-recent-login', 'auth/network-request-failed']) expect(ACCOUNT.problems[code], code).toBeTypeOf('string');
    // What's new names the planner's parts in V7's names, every one of src/releases.js TOOL_IDS
    expect(Object.keys(NEWS.tools).sort()).toEqual(['accumulation', 'budget', 'decision', 'household', 'strategies', 'stress']);
  });

  it('nothing in copy/ says "error", "failed", "invalid", "submit", "calculate" or "run" on a button (language guide 3.6)', () => {
    for (const [where, s] of [...strings(C), ...strings(common)]) {
      expect(s, where).not.toMatch(/\b(error|failed|invalid|submit|calculate|simulate)\b/i);
    }
    for (const [where, s] of strings(C.buttons)) expect(s, where).not.toMatch(/^run\b/i);
  });

  it('copy files are data: they import nothing but where each app lives (common.js\'s links, src/appLayout.js: data too)', () => {
    for (const f of readdirSync(join(ROOT, 'src/v7/copy'))) {
      const text = readFileSync(join(ROOT, 'src/v7/copy', f), 'utf8');
      const imports = text.match(/^[ \t]*import\s.*$/gm) || [];
      expect(imports, f).toEqual(f === 'common.js' ? ["import { LAYOUT } from '../../appLayout.js';"] : []);
    }
    expect(readFileSync(join(ROOT, 'src/appLayout.js'), 'utf8')).not.toMatch(/^\s*import\s/m);
  });
});

describe.each([
  ['c', ['all', 'first', 'planner', 'retired', 'result']],
  ['a', ['all', 'first', 'planner', 'retired', 'result', 'saver']],
  ['b', ['all', 'first', 'planner', 'retired', 'result', 'saver']],
  ['d', ['all', 'first', 'planner', 'retired', 'result']]
])('the sentence templates (src/answers/%s/sentences.js), read as text', (q, scopes) => {
  const file = join(ROOT, `src/answers/${q}/sentences.js`);
  const source = existsSync(file) ? readFileSync(file, 'utf8') : '';
  /** The string literals of a source file — the words, without the code around them. */
  const literals = (src) => [...src.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)]
    .map((m) => (m[1] ?? m[2] ?? m[3]).replace(/\\(['"`])/g, '$1'));

  it('hold no banned word (the checks for broken output are left to the drawn states, where the slots are filled)', () => {
    const hits = [];
    const words = literals(source).filter((s) => /[a-z] [a-z]/i.test(s));          // sentences and pieces of them, not ids
    // An explanation may be built from pieces in the code — 'the worst ', F('1'), ' in ', F('10') — so for the
    // entries that need one, the pieces are joined up first.
    const whole = source.replace(/\bF\('([^']*)'\)/g, '$1').replace(/\{\s*fixed:\s*'([^']*)'\s*\}/g, '$1').replace(/'\s*,\s*'|'\s*,\s*|,\s*'/g, '');
    for (const s of words) {
      const text = s.replace(/\$\{[^}]*\}/g, '57');
      for (const h of bannedHits(text, scopes, { context: whole, skip: ['junk', 'empty-money', 'one-plural', 'double-about'] })) hits.push(h);
    }
    expect(hits).toEqual([]);
  });
});

describe('couples who stop work in different years: one set of words in all three questions (couples-different-years.md 2)', () => {
  const straight = (v) => JSON.parse(JSON.stringify(v).replace(/’/g, "'"));
  it('the pay line, its three settings and the tax-free questions read the same in C, A and B', () => {
    for (const path of ['untilBothStop', 'you.taxFreeTaken', 'partner.taxFreeTaken']) {
      expect(straight(A.fields[path]), path).toEqual(straight(C.fields[path]));
      expect(straight(B.fields[path]), path).toEqual(straight(C.fields[path]));
    }
  });
  it('"When does your partner stop work?" is the same question in all three; only C says "when you start taking money"', () => {
    for (const words of [A, B, C]) expect(words.fields['partner.stop.kind'].label).toBe('When does your partner stop work?');
    expect(C.fields['partner.stop.kind'].options.same).toBe('When you start taking money');
    expect(A.fields['partner.stop.kind'].options.same).toBe('When you do');
    expect(B.fields['partner.stop.kind'].options.same).toBe('When you do');
  });
  it('every new error sentence names what to do, in the guide\'s words, and none is a slot the screen cannot fill', () => {
    const ids = ['partner-stop-not-before-now', 'partner-stop-fits', 'partner-ages-one-at-a-time', 'partner-stop-ages-past-75', 'partner-stop-after-now',
      'already-needs-partner', 'end-after-stop-apart', 'end-after-start-apart'];
    const found = [];
    for (const words of [A, B, C]) {
      for (const [where, s] of strings(words.fields)) if (ids.some((id) => where.endsWith(`errors.${id}`))) found.push([where, s]);
    }
    expect(found.length).toBe(13);                      // A 6, B 5, C 2
    for (const [where, s] of found) {
      expect(s, where).toMatch(/\b(choose|type|give|ask|if you have stopped)\b/i);
      expect(s, where).not.toMatch(/\{/);
    }
  });
});

describe('every drawn state', () => {
  const names = ['c', 'a', 'b', 'd'].flatMap((q) => readdirSync(join(ROOT, 'tests/v7/states', q)).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => `${q}/${f.slice(0, -5)}`));
  const load = (name) => JSON.parse(readFileSync(join(ROOT, 'tests/v7/states', `${name}.json`), 'utf8'));

  it.each(names)('%s holds no banned word, by its scope', (name) => {
    const state = load(name);
    const root = renderScreen(state);
    const text = visibleText(root);
    expect(bannedHits(text, scopesFor(state))).toEqual([]);
    for (const region of root.querySelectorAll('[data-region="answer"]')) expect(bannedHits(visibleText(region), ['result'], { context: text })).toEqual([]);
  });

  it.each(names)('%s carries the advice lines, letter for letter', (name) => {
    const state = load(name);
    const root = renderScreen(state);
    const heads = [...root.querySelectorAll('[data-headline]')];
    for (const h of heads) expect(h.textContent).toContain(ADVICE_SHORT);
    if (state.route.step === 'answer' && root.querySelector('main').getAttribute('data-view') !== 'retired') expect(root.textContent).toContain(ADVICE_FULL);
    expect(root.querySelector('[data-region="footer"]').textContent).toContain(ADVICE_SHORT);
    // Neither can be closed, collapsed or dismissed.
    for (const el of root.querySelectorAll('[hidden], details:not([open])')) {
      expect(el.textContent).not.toContain(ADVICE_SHORT);
      expect(el.textContent).not.toContain(ADVICE_FULL);
    }
  });

  it('a person who has already stopped work is never given a stop-work word or a length of time to wait', () => {
    const retired = /when you retire|until you retire|when you stop work|years to go|months to go|plan starts|countdown|to retirement|\bin \d+ (years|months)\b/i;
    // C and D are for people who have stopped: every state of theirs
    for (const name of names.filter((n) => ['c', 'd'].includes(load(n).route.q))) expect(visibleText(renderScreen(load(name))), name).not.toMatch(retired);
    // A and B: the retired view, and stopping now (the stop at today's age), are drawn under the same rules
    for (const name of ['a/answer-retired', 'a/answer-stop-now', 'b/answer-retired']) {
      const state = load(name);
      expect(scopesFor(state), name).toContain('retired');
      expect(visibleText(renderScreen(state)), name).not.toMatch(retired);
    }
  });

  it('no length of time to wait anywhere in A or B, working or not', () => {
    const wait = /\b\d+ (more )?(years?|months?) (to go|until|till|before|from now)\b|\bin \d{1,2} years\b/i;
    for (const name of names.filter((n) => n.startsWith('a/') || n.startsWith('b/'))) {
      expect(scopesFor(load(name)), name).toContain('saver');
      expect(visibleText(renderScreen(load(name))), name).not.toMatch(wait);
    }
  });

  it('the words the test plan bans everywhere appear nowhere', () => {
    const everywhere = /decumulation|plan year|bridge|stress test|accumulation|glidepath|monte carlo|percentile|simulation|sequence risk|wrapper|crystallis|UFPLS|PCLS|nominal|real terms|\btbc\b|\btodo\b|\bgross\b|\bnet\b|\bDB\b|\bDC\b|\bSIPP\b/i;
    for (const name of names) expect(visibleText(renderScreen(load(name))), name).not.toMatch(everywhere);
  });
});

describe('the words and the input list agree', () => {
  it('every field path has a label; every choice has words for each option', () => {
    for (const f of SCHEMA_C.fields) {
      expect(C.fields[f.path]?.label, f.path).toBeTruthy();
      for (const o of f.options || []) expect(C.fields[f.path].options[o], `${f.path}: ${o}`).toBeTruthy();
    }
    expect(Object.keys(C.fields).sort()).toEqual(SCHEMA_C.fields.map((f) => f.path).sort());
  });

  it('every message a field can get has a sentence — its own, or the one for its kind', () => {
    for (const f of SCHEMA_C.fields.filter((x) => x.type === 'money' || x.type === 'age')) {
      for (const id of MESSAGE_IDS.filter((m) => m !== 'notAnOption')) {
        expect(C.fields[f.path].errors?.[id] || C.errors[f.type][id], `${f.path} ${id}`).toBeTruthy();
      }
    }
    for (const rule of SCHEMA_C.rules) expect(C.fields[rule.fields[0]].errors[rule.id], rule.id).toBeTruthy();
    expect(C.errors.other).toBeTruthy();
  });

  it('every step and every next sentence of the rail has its words', async () => {
    const { QUESTION_C, NEXT_C } = await import('../../../src/v7/rail/c.js');
    for (const s of QUESTION_C.steps) { expect(C.steps[s.id].label).toBeTruthy(); expect(C.steps[s.id].short).toBeTruthy(); }
    for (const id of NEXT_C) expect(C.next[id], id).toBeTruthy();
    expect(FRONT.questions.map((q) => q.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('the advice lines are as agreed, letter for letter', () => {
    expect(ADVICE_SHORT).toBe('An illustration from your figures, not financial advice.');
    expect(ADVICE_FULL).toBe('This is an illustration worked out from the figures you entered. It is not financial advice and it does not tell you what to do. Pension Wise, from MoneyHelper, gives free guidance to anyone aged 50 or over.');
  });
});
