/**
 * s09 · Alex, 57 · M4, M5, M6 · totals only · HOLD, SAVER, FACTS
 *
 * Alex, 57, signed in from the start, makes the plan in the full view's set-up: stop at 60, a pension of £410,000 and an
 * ISA of £40,000 as totals, no funds listed. Saves, locks from Stress settings, then reads the planner's pages.
 * Worked by hand: the pension is £410,000 wherever the plan states it; the years to go are worked from the stop month the
 * planner states. (7.13.0: the question pages are retired, so the simple view's half of this walk, its pages, the State
 * Pension age it stated and the comparison of the two views, went with them.)
 */
import { test } from '@playwright/test';
import { ask } from './ask.js';
import { accountFor, made } from './account.js';
import { at, signIn, fullPage } from './routes.js';
import { neverOnAnyPage, figuresOn, fact } from './read.js';
import { fullViewWizard, stressTotals, lockFromStressSettings } from './made.js';
import { knownUnanswered } from './known.js';
import { ALEX57 } from './people.js';
import { monthsBetween } from './hand/dates.js';
import { readFileSync } from 'node:fs';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const ROUTE = { path: 'the full view\'s set-up > Stress settings: pension £410,000, ISA £40,000, stop 60 > Save > lock > the planner\'s pages', who: 'signed in', view: 'full', asked: 'whether totals are enough, without the funds' };
const NEVER_HERE = ['without a pension pot on record', 'Record what you hold', '0% of the plan’s mix held', "0% of the plan's mix held", 'Short by', 'No pension pot today', 'runs out at 61'];

test('s09 · Alex, 57, plans with totals only: £410,000 and £40,000', async ({ page }) => {
  knownUnanswered('s09');
  test.setTimeout(300_000);
  const me = await made(accountFor(ALEX57), { lastSeenVersion: VERSION });
  await ask(ALEX57, 'M4', ROUTE, async (q) => {
    await at(page);
    await q.step('sign in', () => signIn(page, me));
    await q.step('the full view\'s set-up: Alex at 60', () => fullViewWizard(page, { name: 'Alex at 60', age: ALEX57.age, stopAge: ALEX57.stopAge }));
    await q.step('Stress settings: £410,000 and £40,000, Save', () => stressTotals(page, { pension: ALEX57.pot, isa: ALEX57.isa }));
    await q.step('lock from Stress settings', () => lockFromStressSettings(page));

    // the full view: the pension on Accumulation, the stage and the stop on the chip and the plan document
    await q.step('the full view, Accumulation', () => fullPage(page, 'accumulation'));
    const acc = await figuresOn(page);
    q.reach('£410,000 as the pension on Accumulation', acc.some((v) => v === ALEX57.pot), { did: `no £410,000 on Accumulation (${acc.slice(0, 6).map((v) => `£${v.toLocaleString('en-GB')}`).join(', ')})`, owner: 'SAVER' });
    const fullNever = [];
    for (const name of ['accumulation', 'plan document', 'stress settings', 'transition']) {
      if (!(await q.step(`the full view, ${name}`, () => fullPage(page, name)))) continue;
      const t = await page.locator('body').innerText();
      for (const w of NEVER_HERE) if (t.includes(w)) fullNever.push({ where: `full view ${name}`, found: [w] });
      fullNever.push({ where: `full view ${name}`, found: await neverOnAnyPage(page, { view: 'full' }) });
    }
    const chip = (await fact(page, 'stage', { view: 'full', page: 'top', timeout: 5_000 }))?.value ?? null;
    q.neverAcross(fullNever, { owner: 'HOLD' });
    // (7.13.0) the question pages are retired: what Alex reads is the planner's alone. The stage is the chip's; the month
    // work stops and the years to go are read where the planner says them, and agree with each other and with the hand.
    q.reach('the stage on the plan chip', chip !== null, { did: 'no stage on the plan chip', owner: 'FACTS' });
    await q.step('the full view, stress settings, again', () => fullPage(page, 'stress settings'));
    const stopSettings = (await fact(page, 'stop.month', { view: 'full', page: 'stress settings', timeout: 5_000 }))?.value ?? null;
    const stopBanner = (await fact(page, 'stop.month', { view: 'full', page: 'top', timeout: 5_000 }))?.value ?? null;
    q.same('the month work stops', [{ where: 'Stress settings', value: stopSettings }, ...(stopBanner ? [{ where: 'the banner', value: stopBanner }] : [])], { owner: 'FACTS' });
    const stop = stopSettings || stopBanner;
    if (stop) {
      // the register reads a month as 'YYYY-MM' and a time as months (read.js)
      const toGo = monthsBetween('2026-11', String(stop));
      await q.step('the full view, accumulation, again', () => fullPage(page, 'accumulation'));
      const said = (await fact(page, 'yearsToGo', { view: 'full', page: 'accumulation', timeout: 5_000 }))?.value ?? null;
      q.exact('the whole years to go, from the stop month the planner states', said === null ? null : Math.floor(said / 12), Math.floor(toGo / 12), { byHand: `November 2026 to ${stop}: ${toGo} months`, owner: 'FACTS' });
    }
  });
});
