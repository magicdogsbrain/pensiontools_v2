/**
 * s12 · Kim, 66 and Sam, 61 · X8 · two plans in one account, typed into the planner · COUPLE, VIEWS
 *
 * One account, two plans made in the planner's wizard: Kim's (already retired: £280,000 in a pension, £40,000 in an ISA)
 * and Sam's (still saving: £150,000, £300 a month from take-home pay and £200 from the employer, stopping at 63). What
 * each types stays after a reload; Will it last?'s Try a strategy starts from each one's own figures; the household check
 * from Sam's plan, with Kim's, runs on both plans: Kim's pots 280,000 + 40,000 = £320,000 on the page.
 * (Until 7.32.0 a first test made both plans from the retired question pages and asked C1, C4 and C5 there: whether
 * together they have enough, and what Sam stopping a year earlier changes. Those questions wait for the planner.)
 */
import { test, expect } from '@playwright/test';
import { ask } from './ask.js';
import { accountFor, made, plansOf } from './account.js';
import { at, signIn, fullPage, fullWizard, typeBox, savedLine } from './routes.js';
import { visibleText, moneyAll } from './read.js';
import { KIM66, SAM61 } from './people.js';
import { readFileSync } from 'node:fs';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
// ---- 7.12.0 (the second walk, Kim and Sam in the planner): what is typed stays, and every answer uses it ---------------
const ROUTE_FULL = { path: 'the full view\'s wizard: Kim > See if I can afford to retire > Settings: type, Tab, reload; Sam > I\'m still saving > Accumulation, Settings; Sam\'s Household: check with Kim', view: 'full', who: 'signed in', asked: 'whether the figures each typed into the full view are kept and used' };

test('s12 · Kim and Sam in the full view: what each types stays, and Will it last?, Try a strategy and the household check use it', async ({ page }) => {
  test.setTimeout(420_000);
  const me = await made(accountFor({ name: 'Kim and Sam' }, 'full'), { lastSeenVersion: VERSION });
  await ask({ name: 'Kim, 66 and Sam, 61' }, 'X8', ROUTE_FULL, async (q) => {
    await at(page);
    await q.step('sign in', () => signIn(page, me));
    await q.step('Kim\'s plan: the full view\'s wizard > See if I can afford to retire', () => fullWizard(page, { age: KIM66.age, retired: true, retireAge: KIM66.age, start: 'start-stress' }));
    await q.step('Stress tester > Settings', () => fullPage(page, 'stress settings'));
    // the second walk (walker 9): a press on the chip in the plan button ("✏️ draft · …") opened six paragraphs on locking,
    // never the list of plans; a press anywhere on the button opens the list
    if (await page.locator('#planLockChip').isVisible()) {
      await q.step('press the chip in the plan button', () => page.locator('#planLockChip').click());
      const listOpen = await page.locator('#scenarioDropdown.open').isVisible().catch(() => false);
      const explainer = await page.locator('#planLockExplainer').isVisible().catch(() => false);
      q.reach('the list of plans, from a press on the chip', listOpen && !explainer, { did: explainer ? '"Plans — and why they lock"' : 'nothing opened', owner: 'VIEWS' });
      await page.keyboard.press('Escape'); await page.locator('#stress-stresssettings h2').first().click().catch(() => {});
    }
    // decision 11: the first screen asks what everyone has; the tax-free cash rules wait under "More detail"
    const first = await visibleText(page, '#stress-stresssettings');
    q.never('Settings, as it opens', ['UFPLS', 'Money Purchase Annual Allowance', 'bed-and-ISA'].filter((w) => first.includes(w)), { must: 'no tax-free-cash rules before a pot and an income', owner: 'VIEWS' });
    q.reach('the income step empty, never a figure Kim did not give', (await page.locator('#incomeStepsEditor input[data-step-amount]').first().inputValue()) === '', { did: 'a figure in the first step', owner: 'VIEWS' });
    // Kim types: the pension, the ISA, the first step, and the State Pension date as a platform shows it
    await q.step('type the pension, the ISA and what Kim wants a year', async () => {
      await typeBox(page, '#ssPot', KIM66.pot); await typeBox(page, '#ssIsaBalance', KIM66.isa);
      await typeBox(page, '#incomeStepsEditor input[data-step-amount]', 2076);   // (step F2) a month after tax: £28,000 a year before tax
    });
    await q.step('type the State Pension date as 2026-08', async () => {
      await typeBox(page, '#ssSpStartDate', '2026-08');
      await page.locator('#ssSpStartDate + [data-testid="field.problem"]').waitFor({ timeout: 15_000 }).catch(() => {});   // said a moment after the box is left
    });
    const said = await visibleText(page, '#ssSpStartDate + [data-testid="field.problem"]');
    q.reach('the date box saying it could not read "2026-08", with the format to type', /could not read “2026-08”/.test(said) && /6 August 2040/.test(said), { did: said || 'nothing beside the box', owner: 'VIEWS' });
    const line = await visibleText(page, 'settings.saveState');
    q.reach('the heading naming the State Pension start date box as not saved yet', /Not saved yet/.test(line) && /State Pension start date/.test(line), { did: line || 'nothing by the heading', owner: 'VIEWS' });
    await q.step('type the date in full', () => typeBox(page, '#ssSpStartDate', '6 August 2026'));
    q.reach('"Saved" by the heading', await savedLine(page, 'settings.saveState'), { did: await visibleText(page, 'settings.saveState'), owner: 'VIEWS' });
    // a reload: the boxes are what was typed (by hand: the figures Kim typed)
    await q.step('reload, Stress tester > Settings', async () => { await page.reload(); await fullPage(page, 'stress settings'); });
    q.exact('Kim\'s pension pot box after a reload', Number(await page.locator('#ssPot').inputValue()), KIM66.pot, { byHand: 'typed', owner: 'VIEWS' });
    q.exact('Kim\'s ISA box after a reload', Number(await page.locator('#ssIsaBalance').inputValue()), KIM66.isa, { byHand: 'typed', owner: 'VIEWS' });
    q.exact('Kim\'s first income step after a reload', Number(await page.locator('#incomeStepsEditor input[data-step-amount]').first().inputValue()), 2076, { byHand: 'typed', owner: 'VIEWS' });
    // Will it last?: the what-if starts from Kim's own figures
    await q.step('Will it last?', () => fullPage(page, 'will it last'));
    q.exact('Try a strategy\'s pension pot, Kim\'s', Number(await page.locator('#tryPot').inputValue()), KIM66.pot, { byHand: 'Kim\'s pension as typed', owner: 'VIEWS' });
    q.exact('Try a strategy\'s ISA, Kim\'s', Number(await page.locator('#tryIsa').inputValue()), KIM66.isa, { byHand: 'Kim\'s ISA as typed', owner: 'VIEWS' });

    // Sam: a saver's plan from the same wizard, filled in on the Saving tab
    await q.step('Sam\'s plan: the wizard > I\'m still saving', () => fullWizard(page, { age: SAM61.age, retired: false, retireAge: SAM61.stopAge, start: 'start-accumulation' }));
    await q.step('the Saving tab: pay, pot, what goes in', async () => {
      await fullPage(page, 'accumulation');
      await typeBox(page, '#acSalary', SAM61.pay); await typeBox(page, '#acPotNow', SAM61.pot);
      await typeBox(page, '#acNetMonthly', SAM61.fromTakeHome); await typeBox(page, '#acEmployerMonthly', SAM61.employer);
    });
    q.reach('"Saved" by the Accumulation heading', await savedLine(page, 'accumulation.saveState'), { did: await visibleText(page, 'accumulation.saveState'), owner: 'VIEWS' });
    // what Sam wants: £1,300 a month after tax, typed as the year before tax on Settings
    await q.step('Settings: what Sam wants a year', async () => { await fullPage(page, 'stress settings'); await typeBox(page, '#incomeStepsEditor input[data-step-amount]', 1300); });
    q.reach('"Saved" by the Settings heading', await savedLine(page, 'settings.saveState'), { did: await visibleText(page, 'settings.saveState'), byHand: '(16,358 − 12,570) × 20% = 757.60 tax; 16,358 − 757.60 = 15,600.40 a year = £1,300 a month', owner: 'VIEWS' });
    await q.step('Will it last?', () => fullPage(page, 'will it last'));
    q.exact('Try a strategy\'s pension pot on Sam\'s plan: Sam\'s, never Kim\'s or a default', Number(await page.locator('#tryPot').inputValue()), SAM61.pot, { byHand: 'Sam\'s pension today, as typed on the Saving tab', owner: 'VIEWS' });
    // the second walk (walker 8, high 5): the box said "SIPP / pension pot" under a line giving the pension when work stops,
    // so one page showed two pots for Sam with nothing to say which; it is the pension today, and says so, with the other
    const tryLabel = await visibleText(page, '#tryPotLabel');
    const tryHint = await visibleText(page, '#tryPotHint');
    const atStop = (/\(pension £([\d,]+)\)/.exec(await visibleText(page, '#mcStartSummary')) || [])[1] || '';
    q.reach('Try a strategy\'s pension box named as Sam\'s pension today', tryLabel === 'Your pension today (£)', { did: tryLabel || 'no label', owner: 'VIEWS' });
    q.reach('the pension when work stops beside the box, the figure the line above gives', !!atStop && tryHint.includes('£' + atStop + ' by ' + SAM61.stopAge), { did: tryHint || 'nothing under the box', byHand: `the line above: £${atStop || '?'} at ${SAM61.stopAge}`, owner: 'VIEWS' });

    // the household check from Sam's plan, with Kim's: run, never "no figures saved"
    const plans = await plansOf(me.uid);
    const kim = plans.find((p) => p.stressTool && p.stressTool.settings && +p.stressTool.settings.currentAge === KIM66.age);
    await q.step('Household: Kim\'s plan chosen, run the check', async () => {
      await fullPage(page, 'household');
      if (kim) await page.locator('#hhPartnerSelect').selectOption(kim.id);
      await page.getByRole('button', { name: 'Run the household check' }).click();
      await expect(page.locator('#hhResults')).not.toContainText('Running both plans', { timeout: 180_000 });
    });
    const hh = await visibleText(page, '#hhResults');
    q.reach('the household check run on both plans', !/no figures saved yet|no income set yet|no pot yet/.test(hh) && /in 10|in 20|%/.test(hh), { did: hh.split('\n').slice(0, 2).join(' / ') || 'nothing', owner: 'COUPLE' });
    q.reach('Kim\'s pots as typed, £320,000, in the household check', moneyAll(hh).includes(KIM66.pot + KIM66.isa), { did: `sums on the page: ${moneyAll(hh).slice(0, 8).map((v) => `£${v.toLocaleString('en-GB')}`).join(', ')}`, byHand: '280,000 + 40,000 = 320,000', owner: 'COUPLE' });
  });
});
