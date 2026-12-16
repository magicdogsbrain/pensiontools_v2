/**
 * s06 · the checker · T1, T2, M6, R4 · three saved plans, every page of the planner (seeded: true).
 *
 * Three plans saved before today's screens (the corpus: a locked saver, a pots plan six months in, a locked gilt ladder),
 * one account each, written into the store. On 16 November 2026 the checker opens every page of the planner the register
 * names and holds each fact to one value. Then the sums a person can do:
 *   - the saver stops in February 2038: from November 2026 that is 12 × 12 − 9 = 135 months, 11 years 3 months, by one
 *     rule on every page; the pension when work stops that every run uses is the one the plan was locked with.
 * (Until 7.32.0 the checker also read the retired question pages: what was taken against the plan on their home, their
 * "Does it last?", "How the money is taken" and Month by month. Those readings went with the pages.)
 */
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { ask } from './ask.js';
import { FACTS } from './facts.js';
import { accountFor, made, putPlan } from './account.js';
import { at, signIn, fullPage } from './routes.js';
import { sweep, sameYears } from './sweep.js';
import { chance } from './read.js';
import { knownUnanswered } from './known.js';
import { CHECKER } from './people.js';
import { monthsBetween, yearsAndMonths } from './hand/dates.js';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const corpus = (file) => JSON.parse(readFileSync(new URL(`../../tests/fixtures/plans/${file}`, import.meta.url), 'utf8'));
const ROUTE = { path: 'sign in > every page of the plan in the register', who: 'signed in', view: 'full' };
const SEEDED = { seeded: true };
const ONE_VALUE = ['stage', 'stop.month', 'yearsToGo', 'plan.endAge', 'pot.today', 'pot.againstPlan', 'pot.atStop', 'statePension.amount', 'statePension.age', 'lasts.chance', 'left.typically', 'income.thisYear.beforeTax'];

/** One account holding one corpus plan (the household link dropped: the checker reads one plan at a time). */
async function seeded(page, key) {
  const { file } = CHECKER.plans.find((p) => p.key === key);
  const plan = corpus(file);
  delete plan.household;
  const id = `Checker${key}`;
  const me = await made(accountFor({ name: `checker ${key}` }), { lastSeenVersion: VERSION });
  await putPlan(me.uid, { ...plan, id, isActive: true });
  await at(page);
  await signIn(page, me);
  return id;
}

/** Every fact the plan states, one value each across the pages that state it. */
function oneValueEach(q, readings, skip = []) {
  for (const id of ONE_VALUE) {
    if (!readings[id].length || skip.includes(id)) continue;
    q.same(FACTS[id].label, readings[id], { eq: id === 'yearsToGo' ? sameYears : undefined, owner: FACTS[id].owner });
  }
  // what is due next: the same thing, the same month, wherever it is said
  // ("next review is September 2027" and "review is September 2027" say the same thing: one reading of each)
  const due = readings['due.next'].map((r) => ({ ...r, value: String(r.value).toLowerCase().replace(/^(?:next )?review is /, 'review ') }));
  if (due.length) q.same('what is due next', due);
}

test.describe('s06 · the checker', () => {
  test.beforeEach(() => { knownUnanswered('s06'); test.setTimeout(240_000); });

  test('the pots plan: one value per fact', async ({ page }) => {
    await ask(CHECKER, 'T1', { ...ROUTE, asked: 'whether every page of a pots plan six months in gives the same value for the same fact' }, async (q) => {
      const id = await q.step('sign in to the pots plan', () => seeded(page, 'pots'));
      const { readings, never } = await q.step('every page', () => sweep(page, id));
      oneValueEach(q, readings);
      q.neverAcross(never);
    }, SEEDED);
  });

  test('the ladder: one value per fact', async ({ page }) => {
    await ask(CHECKER, 'T1', { ...ROUTE, asked: 'whether every page of a locked gilt ladder gives the same value for the same fact' }, async (q) => {
      const id = await q.step('sign in to the ladder plan', () => seeded(page, 'ladder'));
      const { readings, never } = await q.step('every page', () => sweep(page, id));
      oneValueEach(q, readings);
      q.neverAcross(never);
    }, SEEDED);
  });

  test('the saver: stops February 2038, 11 years 3 months to go by one rule; due next with its month; the pension when work stops as locked', async ({ page }) => {
    await ask(CHECKER, 'M6', { ...ROUTE, asked: 'which stage a locked saver is in, when work stops, and what is due next, the same on every page' }, async (q) => {
      const id = await q.step('sign in to the saver plan', () => seeded(page, 'saver'));
      const { readings, never } = await q.step('every page', () => sweep(page, id));
      oneValueEach(q, readings, ['stop.month', 'yearsToGo', 'stage']);
      q.neverAcross(never);
      const stop = '2038-02';
      const toGo = monthsBetween('2026-11', stop);    // 12 × 12 − 9 = 135
      const { years, months: m } = yearsAndMonths(toGo);
      q.same('the month work stops', readings['stop.month'], { want: stop, everywhere: true, byHand: 'the plan\'s stop month, February 2038', owner: 'FACTS' });
      q.same(`the time to go (${years} years ${m} months)`, readings.yearsToGo, { want: toGo, eq: (a, b) => a === b || (a % 12 === 0 && Math.floor(a / 12) === Math.floor(b / 12)), byHand: 'November 2026 to February 2038: 12 × 12 − 9 = 135 months = 11 years 3 months', owner: 'FACTS' });
      q.same('the stage', readings.stage, { want: 'saving', owner: 'FACTS' });
      // the planner names the month of the next review
      const due = readings['due.next'];
      q.reach('the month of the next review', due.some((r) => /\d{4}/.test(String(r.value))), { did: due.map((r) => `${r.where}: ${r.value}`).join('; ') || 'no next step read', owner: 'FACTS' });
      // the full view's "Will it last?", run, says a chance
      await q.step('the full view, Will it last? > Run the test', async () => {
        await fullPage(page, 'will it last');
        await page.getByRole('button', { name: 'Run the test', exact: true }).first().click();
        await page.locator('[data-chance-block] [data-weighted] .hero').first().waitFor({ timeout: 120_000 });
      });
      const fullChance = chance(await page.locator('[data-chance-block] [data-weighted] .hero').first().innerText().catch(() => ''));
      q.reach('the chance the money lasts as long as you do, on Will it last?', fullChance !== null, { did: 'no chance said on Will it last?', owner: 'MEASURE' });
      // the pots when work stops on a locked saver: the ones it was locked with, which every run uses
      const lockedWith = corpus('05-saver-committed.json').planDocument.pots.potAtRetirement;
      await q.step('the full view, Stress settings', () => fullPage(page, 'stress settings'));
      const settings = await page.locator('body').innerText();
      const said = /locked with £([\d,]+) in your pension/.exec(settings);
      // a pot when work stops is said to the nearest £1,000 on every page (src/reading/format.js, step F1)
      q.exact('the pension when work stops that every run uses, on Stress settings', said ? Number(said[1].replace(/,/g, '')) : null, Math.round(lockedWith.sipp / 1000) * 1000, { byHand: 'the plan document\'s pots when work stops, as locked: £603,941, said to the nearest £1,000: £604,000', owner: 'SAVER' });
      q.never('full view Stress settings', /Every strategy is priced on these; type your own/.test(settings) ? ['a figure worked out today called "priced on"'] : [], { must: 'only the pots the plan was locked with are "priced on"', owner: 'SAVER' });
    }, SEEDED);
  });
});
