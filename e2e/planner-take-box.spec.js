/**
 * The box for what you take, and the card's two sentences, on This period: without an account, on the published build, on
 * 17 December 2026. Kim (made up from scratch: tests/helpers/kimHeld.js) has a locked plan on the gilt ladder with rotation and
 * records to January 2027, so This period opens on February 2027.
 *
 *   - the card leads with what is taken this tax year, then "Your plan sets out £X a month from your pension"; the box
 *     "From your pension this period, before tax" is filled with the card's figure, and no choice is offered
 *   - another sum offers the two choices, "From now on" and "This period only" (this one chosen)
 *   - Calculate with that sum: "What you can do" gains a row at it ("What you typed: £X a month from your pension"), its count
 *     on what is held with that draw
 *   - "This period only": saved, the record says the sum typed; nothing is kept as what is taken
 *   - "From now on": saved, the sum is kept as what is taken; the card then says "You take £X a month from your pension" and the
 *     box is filled with it
 *   - (Robin, Pots & Valves) nothing said or set up, the year set up, a sum said and kept: the box is filled only with a sum
 *     said; a set-up is said beside the empty box, as the way works out each period's sum by its own rule
 *   - (Kim's plan on other ways) "From now on" is offered only where the way's test counts a sum kept (the two gilt ladders): on
 *     Ladder & Ratchet and the scheduled floor a typed sum is this period's record only, said in one line, and nothing is kept;
 *     the row at the typed sum is asked for only where the test can run on it (Alex on Pots & Valves, tested on what is held: the
 *     row and its chance)
 * Firebase is never reached (`outside: 'block'`). No sideways scroll.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, CLASSIC_PATH, plannerDrawn, plant, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-17T12:00:00.000Z';
const KIM = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'held-list', 'kim.json'), 'utf8'));
const ID = KIM.id;
// (7.45.0) Robin (made up from scratch: tests/sharesYear.test.js) on Pots & Valves, locked, nothing set up for 2026/27: a final-salary
// pension pays more than the plan's step, so the plan needs nothing from the pension this year
const ROBIN = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'take-box', 'robin-final-salary-pots.json'), 'utf8'));
const ALEX = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'one-answer', 'alex-pots-with-shares.json'), 'utf8'));
const SIPP = KIM.holdings.lines.filter((l) => String(l.wrapper || 'SIPP').toUpperCase() === 'SIPP');
const TOTAL = Math.round(SIPP.reduce((t, l) => t + (+l.value || 0), 0));
const CASH = Math.round(SIPP.filter((l) => /cash/i.test(String(l.kind || l.assetClass || l.name || ''))).reduce((t, l) => t + (+l.value || 0), 0));
// Kim's plan on another way (the way as stored in the plan's Stress settings; everything else as it is)
const kimOn = (way) => ({ ...KIM, stressTool: { ...KIM.stressTool, settings: { ...KIM.stressTool.settings, strategyId: way } } });
const errorsOf = (page) => { const out = []; page.on('pageerror', (e) => out.push(String(e && e.message))); page.on('console', (m) => { if (m.type() === 'error') out.push(m.text()); }); return out; };
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, ID]);
const pounds = (s) => +String(s).replace(/[^0-9]/g, '');
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };

async function openThisPeriod(page, plan = KIM) {
  await page.clock.setFixedTime(new Date(NOW));
  const request = makeRequest({ planId: plan.id, place: 'month', back: '#/plans', at: NOW });
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify([plan]), [OPEN_PLACE_KEY]: request } });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
  if (plan.id === ID) await expect(page.locator('#entryMonth')).toHaveValue('2027-02');
  await expect(page.locator('#entryTakeRow')).toBeVisible({ timeout: 60_000 * CI_FACTOR });
}
async function calculateAndSave(page, typed = null) {
  await page.locator('#entryPlatTotal').fill(String(TOTAL));
  await page.locator('#entryPlatCash').fill(String(CASH));
  await page.locator('#decisionForm button[type="submit"]').click();
  const saveBtn = page.locator('#saveBtn');
  await expect(saveBtn).toBeEnabled({ timeout: 120_000 * CI_FACTOR });
  // Calculate with another sum: This period's rows gain one at it, the test on what is held with that draw
  if (typed != null) {
    const row = page.locator('[data-tp-row="typed"]');
    await expect(row).toContainText('What you typed: £' + typed.toLocaleString('en-GB') + ' a month from your pension', { timeout: 120_000 * CI_FACTOR });
    await expect(row.locator('td').last()).not.toHaveText('…', { timeout: 120_000 * CI_FACTOR });
  }
  await saveBtn.click();
  await expect.poll(async () => ((await storedPlan(page)).decisionTool.history || []).some((h) => String(h.date).slice(0, 7) === '2027-02'), { timeout: 60_000 }).toBe(true);
}

test.describe('The box for what you take, and the card', () => {
  test('filled from the card; another sum for this period only is the record, and nothing is kept', async ({ page }) => {
    test.setTimeout(600_000);
    await openThisPeriod(page);
    // the card: what is taken said first, then the plan's own figure
    const lead = page.locator('#ladTake');
    await expect(lead).toBeVisible({ timeout: 60_000 * CI_FACTOR });
    await expect(lead).toContainText(/Your plan sets out £[\d,]+ a month from your pension/);
    const headline = pounds(await page.locator('#ladTakeMonthly').textContent());
    expect(headline).toBeGreaterThan(0);
    // the box: filled with the card's figure, no choice offered
    await expect(page.locator('#entryTake')).toHaveValue(String(headline));
    await expect(page.locator('#entryTakeHint')).toContainText('Filled in with');
    await expect(page.locator('#entryTakeChoice')).toBeHidden();
    // another sum: the two choices; "This period only" is chosen
    const typed = headline + 125;
    await page.locator('#entryTake').fill(String(typed));
    await expect(page.locator('#entryTakeChoice')).toBeVisible();
    await expect(page.locator('#entryTakeNowWords')).toContainText('From now on: £' + typed.toLocaleString('en-GB') + ' a month becomes what you take from your pension');
    await expect(page.locator('#entryTakeOnceWords')).toContainText('This period only: the record says £' + typed.toLocaleString('en-GB'));
    await expect(page.locator('input[name="entryTakeKeep"][value="once"]')).toBeChecked();
    await noSideways(page);
    await calculateAndSave(page, typed);
    const p = await storedPlan(page);
    const rec = p.decisionTool.history.find((h) => String(h.date).slice(0, 7) === '2027-02');
    expect(Math.round(+rec.sipp)).toBe(typed);
    expect(p.takingNow == null, 'nothing kept as what is taken').toBe(true);
  });

  test('another sum from now on: kept as what is taken, and the card and the box then say it', async ({ page }) => {
    test.setTimeout(600_000);
    await openThisPeriod(page);
    const headline = pounds(await page.locator('#ladTakeMonthly').textContent());
    const typed = headline + 200;
    await page.locator('#entryTake').fill(String(typed));
    await expect(page.locator('#entryTakeChoice')).toBeVisible();
    await page.locator('input[name="entryTakeKeep"][value="now"]').check();
    await calculateAndSave(page);
    await expect.poll(async () => ((await storedPlan(page)).takingNow || {}).monthly, { timeout: 60_000 }).toBe(typed);
    const p = await storedPlan(page);
    const rec = p.decisionTool.history.find((h) => String(h.date).slice(0, 7) === '2027-02');
    expect(Math.round(+rec.sipp)).toBe(typed);
    // open This period again on the plan as stored: the card says what is taken first; the box is filled with it
    await page.goto('about:blank');
    await openThisPeriod(page, { ...p, decisionTool: { ...p.decisionTool, history: p.decisionTool.history.filter((h) => String(h.date).slice(0, 7) !== '2027-02') } });
    await expect(page.locator('#ladTake')).toContainText('You take £' + typed.toLocaleString('en-GB') + ' a month from your pension. Your plan sets out £');
    await expect(page.locator('#ladTakeMonthly')).toContainText('£' + typed.toLocaleString('en-GB') + ' / month');
    await expect(page.locator('#entryTake')).toHaveValue(String(typed));
    await expect(page.locator('#entryTakeHint')).toContainText('Filled in with what you take, as you said it');
  });

  test('Pots & Valves with nothing said or set up: the box empty, the plan’s income line and how the way takes it beside it', async ({ page }) => {
    test.setTimeout(300_000);
    await openThisPeriod(page, ROBIN);
    await expect(page.locator('#entryTake')).toHaveValue('');
    await expect(page.locator('#entryTakeHint')).toHaveText('Your plan’s income for 2026/27 is £9,000 a year before tax, £750 a month after tax (with £9,000 of other income). Pots & Valves takes nothing from your pension this year.');
    await expect(page.locator('#entryTakeChoice')).toBeHidden();
    await page.locator('#entryTake').fill('400');
    await expect(page.locator('#entryTakeChoice')).toBeVisible();
    await expect(page.locator('#entryTakeOnceWords')).toContainText('This period only: the record says £400');
    await noSideways(page);
  });

  // (the box, the same on every way) a pot way works out each period's sum by its own rule, so a tax year's set-up is said beside
  // the box, never put in it (src/ui/takeBox.js takeBoxOf; tests/takeBoxOneRule.test.js)
  test('Pots & Valves with this tax year set up: the box left empty for a sum said, the set-up said beside it', async ({ page }) => {
    test.setTimeout(300_000);
    const cfg = { yearSetupComplete: true, startMonth: 4, remainingMonths: 12, setUpOn: '2026-12-01', pa: 12570, brl: 50270, hrl: 125140, expectedMonthly: { sipp: { gross: 300 } } };
    await openThisPeriod(page, { ...ROBIN, decisionTool: { ...ROBIN.decisionTool, taxYears: { '26/27': cfg } } });
    await expect(page.locator('#entryTake')).toHaveValue('');
    await expect(page.locator('#entryTakeHint')).toHaveText(/^This tax year is set up to take £300 a month from your pension\. Your plan’s income for 2026\/27 is .* The box is left for a sum you say you take\.$/);
    await expect(page.locator('#entryTakeChoice')).toBeHidden();
    await page.locator('#entryTake').fill('300');
    await expect(page.locator('#entryTakeChoice')).toBeVisible();
    await expect(page.locator('#entryTakeOnceWords')).toContainText('This period only: the record says £300');
    await noSideways(page);
  });

  // (the box after a person uses it) a way whose test does not count a sum kept: the one line, nothing kept, no row left waiting
  test('Ladder & Ratchet: a typed sum is this period’s record only, in one line; nothing kept; no row without a chance', async ({ page }) => {
    test.setTimeout(600_000);
    const errors = errorsOf(page);
    await openThisPeriod(page, kimOn('ladder-and-ratchet'));
    await expect(page.locator('#entryTake')).toHaveValue('');
    await page.locator('#entryTake').fill('1234');
    await expect(page.locator('#entryTakeChoice')).toBeVisible();
    await expect(page.locator('#entryTakeOnceWords')).toHaveText('This period only: the record says £1,234. The tests on Ladder & Ratchet count your plan’s income, so a sum is not kept from here on.');
    await expect(page.locator('input[name="entryTakeKeep"][value="now"]')).toBeHidden();
    await expect(page.locator('input[name="entryTakeKeep"][value="once"]')).toBeChecked();
    await noSideways(page);
    await calculateAndSave(page);
    const p = await storedPlan(page);
    const rec = p.decisionTool.history.find((h) => String(h.date).slice(0, 7) === '2027-02');
    expect(Math.round(+rec.sipp)).toBe(1234);
    expect(p.takingNow == null, 'nothing kept as what is taken').toBe(true);
    // no row at the typed sum (the test cannot run on it), so none is left without its chance
    await expect(page.locator('[data-tp-row="typed"]')).toHaveCount(0);
    expect(errors.filter((e) => /cannot run as held|This period/.test(e)), 'nothing errors').toEqual([]);
    // open This period again on the plan as stored: the box is empty again
    await page.goto('about:blank');
    await openThisPeriod(page, { ...p, decisionTool: { ...p.decisionTool, history: p.decisionTool.history.filter((h) => String(h.date).slice(0, 7) !== '2027-02') } });
    await expect(page.locator('#entryTake')).toHaveValue('');
    await expect(page.locator('#entryTakeHint')).not.toContainText('Filled in with');
  });

  test('the scheduled floor: a sum other than the one filled in gives the one line only', async ({ page }) => {
    test.setTimeout(300_000);
    await openThisPeriod(page, kimOn('floor-the-schedule'));
    // the box is filled once the one reader has the year (the row can show before its figure is in)
    await expect.poll(async () => +(await page.locator('#entryTake').inputValue()), { timeout: 60_000 * CI_FACTOR }).toBeGreaterThan(0);
    const filled = +(await page.locator('#entryTake').inputValue());
    await expect(page.locator('#entryTakeChoice')).toBeHidden();
    await page.locator('#entryTake').fill(String(filled + 150));
    await expect(page.locator('#entryTakeChoice')).toBeVisible();
    await expect(page.locator('#entryTakeOnceWords')).toHaveText('This period only: the record says £' + (filled + 150).toLocaleString('en-GB') + '. The tests on Floor the schedule count your plan’s income, so a sum is not kept from here on.');
    await expect(page.locator('input[name="entryTakeKeep"][value="now"]')).toBeHidden();
    await expect(page.locator('input[name="entryTakeKeep"][value="once"]')).toBeChecked();
  });

  // the row is shown only where there is a box: marked hidden (before it is first filled, and where the reader has no year), it
  // is not on the screen (its class's own display would show it), so nothing can be typed in a box that is not ready
  test('the box’s row marked hidden is not shown', async ({ page }) => {
    await openThisPeriod(page);
    await expect(page.locator('#entryTakeRow')).toBeVisible();
    const shown = await page.evaluate(() => { const r = document.getElementById('entryTakeRow'); const was = r.hidden; r.hidden = true; const d = getComputedStyle(r).display; r.hidden = was; return d; });
    expect(shown).toBe('none');
  });

  // Alex (made up from scratch: tests/fixtures/one-answer/alex-pots-with-shares.json, tests/helpers/alexPots.js) on Pots & Valves,
  // tested on what is held (November recorded with far more in shares than the plan's pots): the test can run on a typed sum
  test('Pots & Valves: a typed sum gives the one line, and the row at it gets its chance', async ({ page }) => {
    test.setTimeout(600_000);
    const errors = errorsOf(page);
    await openThisPeriod(page, ALEX);
    await page.locator('#entryTake').fill('1234');
    await expect(page.locator('#entryTakeOnceWords')).toHaveText('This period only: the record says £1,234. The tests on Pots & Valves count your plan’s income, so a sum is not kept from here on.');
    await expect(page.locator('input[name="entryTakeKeep"][value="now"]')).toBeHidden();
    await page.locator('#decisionForm button[type="submit"]').click();
    await expect(page.locator('#saveBtn')).toBeEnabled({ timeout: 120_000 * CI_FACTOR });
    const row = page.locator('[data-tp-row="typed"]');
    await expect(row).toContainText('What you typed: £1,234 a month from your pension', { timeout: 120_000 * CI_FACTOR });
    await expect(row.locator('td').last()).toHaveText(/\d/, { timeout: 120_000 * CI_FACTOR });
    await noSideways(page);
    expect(errors.filter((e) => /cannot run as held|This period/.test(e)), 'nothing errors').toEqual([]);
  });

  test('Pots & Valves with a sum said and kept: the box is filled with it, never hidden', async ({ page }) => {
    test.setTimeout(300_000);
    await openThisPeriod(page, { ...ROBIN, takingNow: { monthly: 400, rises: 'prices', untilTaxYear: 2026, saidOn: '2026-12-01', writtenAt: '2026-12-01T12:00:00.000Z' } });
    await expect(page.locator('#entryTake')).toHaveValue('400');
    await expect(page.locator('#entryTakeHint')).toContainText('Filled in with what you take, as you said it: £400 a month. The tests on Pots & Valves count your plan’s income, not this sum.');
    await expect(page.locator('#entryTakeChoice')).toBeHidden();
    await noSideways(page);
  });
});
