/**
 * A platform's export pasted on Moving, without an account, on the PUBLISHED build, on 17 December 2026. Kim (made up from
 * scratch: tests/helpers/kimHeld.js) has a locked plan on the gilt ladder with rotation and no list yet. The export
 * (tests/helpers/kimCsv.js) writes each gilt's SEDOL inside its name and each share's exchange ticker beside it:
 *
 *   - every gilt is read as that gilt: nothing is asked about it, and its nominal and value are the export's
 *   - each share and the tracker are asked "What is this?", with one company's shares offered first
 *   - saved, the list holds each gilt as a gilt and each share counted as said; the plan stays locked, its list on Moving
 *     says a share is a share, and its total says what prices its gilts are at
 * No sideways scroll. Firebase is never reached (`outside: 'block'`).
 *
 * "What you can try" on From here: Kim with her list (a year her own money cannot pay is paid from money held for later years) sees
 * the table under the answer, each row the same test with one thing changed and a count, "As it is" the page's own count; Lee (made
 * up: tests/fixtures/one-answer/lee-ladder-with-shares.json, a full ladder whose every year is paid from its own money) does not.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, CLASSIC_PATH, plannerDrawn, plant, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';
import { kimCsvOf, KIM_SHARES, KIM_TRACKER } from '../tests/helpers/kimCsv.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-17T12:00:00.000Z';
const stored = () => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'held-list', 'kim.json'), 'utf8'));
const KIM = stored();
const ID = KIM.id;
/** The pension's lines of Kim's list, as the export lists them. */
const LINES = KIM.holdings.lines.filter((l) => String(l.wrapper || 'SIPP').toUpperCase() === 'SIPP');
const GILTS = LINES.filter((l) => l.kind === 'gilt');
const SHARES = [...KIM_SHARES, KIM_TRACKER];

/** Kim with no list yet: the list and the statement written with it taken off. */
function kimWithoutList() {
  const p = stored();
  delete p.holdings; delete p.heldNow;
  return p;
}
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, ID]);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };

test.describe('A platform’s export pasted on Moving, on a locked plan', () => {
  test('each gilt read by its SEDOL, each share asked as one company’s shares first; saved as said', async ({ page }) => {
    test.setTimeout(600_000);
    await page.clock.setFixedTime(new Date(NOW));
    const request = makeRequest({ planId: ID, place: 'move', back: '#/plans', at: NOW });
    await plant(page, { session: { [GUEST_KEY]: JSON.stringify([kimWithoutList()]), [OPEN_PLACE_KEY]: request } });
    await page.goto(PROD + CLASSIC_PATH);
    await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
    await plannerDrawn(page);
    await page.evaluate(() => switchToTab('transition'));
    const list = page.locator('#mvHeldList');
    await expect(list).toBeVisible({ timeout: 240_000 * CI_FACTOR });
    await expect(list.locator('[data-held-list-none]')).toBeVisible();

    // the paste, from the list's own editor
    await list.locator('[data-held-list-edit] summary').click();
    await list.getByRole('button', { name: 'Paste from my platform' }).click();
    await expect(page.locator('#pasteHoldingsOverlay')).toBeVisible();
    await page.locator('#pasteWrapper').selectOption('SIPP');
    await page.locator('#pasteText').fill(kimCsvOf(LINES));
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const preview = page.locator('#pastePreview');
    await expect(preview.locator('tbody tr')).toHaveCount(LINES.length);

    // nothing is asked about a gilt: "What is this?" only on the shares and the tracker, one company's shares first
    const asked = preview.locator('select[title="What is this?"]');
    await expect(asked).toHaveCount(SHARES.length);
    for (let i = 0; i < SHARES.length; i++) await expect(asked.nth(i).locator('option').nth(1)).toHaveText('One company’s shares');
    await expect(preview.locator('tbody tr', { hasText: 'gilt rung (sedol)' })).toHaveCount(GILTS.length);
    await noSideways(page);

    for (const s of SHARES) {
      const row = preview.locator('tbody tr', { hasText: s.name });
      await row.locator('select').selectOption(s === KIM_TRACKER ? 'veryVolatile' : 'singleCompany');
      await expect(preview.locator('tbody tr', { hasText: s.name })).toContainText('(your answer)');
    }
    await page.getByRole('button', { name: 'Apply to what I hold' }).click();
    await expect(page.locator('#pasteHoldingsOverlay')).toHaveCount(0);

    // saved: each gilt a gilt at the export's nominal and value; each share counted as said; the plan still locked
    await expect.poll(async () => ((await storedPlan(page)).holdings || { lines: [] }).lines.length, { timeout: 30_000 }).toBe(LINES.length);
    const p = await storedPlan(page);
    expect(p.decisionTool.settings.locked).toBe(true);
    for (const g of GILTS) {
      const l = p.holdings.lines.find((x) => x.sedol === g.sedol);
      expect(l, g.name).toBeTruthy();
      expect(l.kind).toBe('gilt');
      expect(l.units).toBe(g.units);
      expect(l.value).toBe(g.value);
    }
    for (const s of SHARES) {
      const l = p.holdings.lines.find((x) => x.ticker === s.ticker);
      expect(l, s.name).toBeTruthy();
      expect(l.countAs).toBe(s === KIM_TRACKER ? 'veryVolatile' : 'singleCompany');
    }

    // the list on Moving: a share is a share; the total says the prices its gilts are at; the plan is locked, the list is not it
    const pension = page.locator('#mvHeldList table[data-held-list-account="Pension"]');
    await expect(pension).toBeVisible({ timeout: 240_000 * CI_FACTOR });
    await expect(pension.locator('tr', { hasText: KIM_SHARES[0].name }).locator('td').nth(1)).toHaveText('Share');
    await expect(pension.locator('tr', { hasText: KIM_TRACKER.name }).locator('td').nth(1)).toHaveText('Fund');
    await expect(page.locator('#mvHeldList')).toContainText('its gilts at the gilt prices we hold');
    await expect(page.locator('#mvHeldList')).toContainText('Your plan is locked. This list is what you hold, not the plan');
    // (the note list) the fixed-interest gilt ending before the first rung year: counted with the cash at what it is worth today
    // (it was counted at all it pays), the rest of what it pays coming into the cash in the year it is paid
    const years = page.locator('[data-held-years="1"]').first();
    await expect(years).toContainText(/counted with your cash for these years at what it is worth today, £[\d,]+, in the cash above, and pays £[\d,]+ in all with its interest, the rest coming into your cash in the year it is paid/, { timeout: 240_000 * CI_FACTOR });
    await expect(years).toContainText(/£[\d,]+ of what [^,]+ pays this year, its interest and what it repays above what it is worth today, comes into your cash this year\./);
    // (the money held for later years) the years Kim's own money cannot pay are paid from the ladder years held for later: their
    // column, the years named, and what that leaves for the later years; nothing said "not paid" in the years before her first gilt
    await expect(years.locator('th', { hasText: 'From money held for later years' })).toBeVisible();
    await expect(years).toContainText(/\d+ years \([\d/, ]+\) are paid in part from money held for later years, taken early\./);
    await expect(years).toContainText('That leaves less for the later years, and they are still paid in full.');
    await expect(years).not.toContainText(/of it is not paid/);
    await noSideways(page);
  });
});

const LEE = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'one-answer', 'lee-ladder-with-shares.json'), 'utf8'));
const LONG = 240_000 * CI_FACTOR;
/** From here on the plan planted (opened on its test place), run as it opens: the page's own count sentence. */
async function fromHereOn(page, plan, now) {
  await page.clock.setFixedTime(new Date(now));
  const request = makeRequest({ planId: plan.id, place: 'test', back: '#/plans', at: now });
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify([{ ...plan, isActive: true }]), [OPEN_PLACE_KEY]: request } });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
  await page.evaluate(() => switchToTab('stress'));
  await page.evaluate(() => document.querySelector('.sub-tab[data-stresstab="fromhere"]').click());
  await expect(page.locator('#fhStartNote')).toContainText('on what you hold', { timeout: 45_000 });
  await page.locator('#stress-content button[data-on-click="runFromHereUI()"]').click();
  const count = page.locator('#fromHereResults [data-fh-count]');
  await expect(count).toBeVisible({ timeout: LONG });
  // the five amounts are run first, as before
  await expect(page.locator('#fromHereLadder [data-fh-row]')).toHaveCount(5);
  await expect(page.locator('#fromHereLadder [data-fh-working]')).toHaveCount(0, { timeout: LONG });
  return (await count.innerText()).trim();
}

test.describe('What you can try, on From here', () => {
  test('Kim: the heading, the line, a row for each thing tried with a count in each, "As it is" the page\'s own count; nothing saved', async ({ page }) => {
    test.setTimeout(900_000);
    const sentence = await fromHereOn(page, KIM, '2026-12-17T12:00:00.000Z');
    const before = await page.evaluate((k) => sessionStorage.getItem(k), GUEST_KEY);
    const table = page.locator('#fromHereResults [data-fh-try-table]');
    await expect(table).toBeVisible({ timeout: LONG });
    await expect(table.locator('[data-fh-try-working]')).toHaveCount(0, { timeout: LONG });
    await expect(table.locator('.section-title')).toHaveText('What you can try');
    await expect(table.locator('[data-fh-try-line]')).toHaveText('The same test with one thing changed in each row. Nothing here is a recommendation and nothing is saved: each row shows what that change would do on these figures.');
    await expect(table.locator('th')).toHaveText(['What is tried', 'Pays every year', 'First falls short', 'Left at the end (middle)', 'What it costs']);
    // the table sits above "Other amounts, the same test"
    const order = await page.locator('#fromHereResults').innerText();
    expect(order.indexOf('What you can try')).toBeLessThan(order.indexOf('Other amounts, the same test'));
    // Kim is on the ladder with rotation and keeps an ISA aside: the rows, in order
    const rows = table.locator('tbody tr');
    const labels = (await rows.locator('td:first-child').allInnerTexts()).map((t) => t.trim());
    expect(labels.slice(0, 5)).toEqual(['As it is', 'Take up to 5% less in a year whose own money runs short', 'Take up to 10% less in a year whose own money runs short', 'Take up to 15% less in a year whose own money runs short', 'Keep every gilt: no sale after a fall']);
    expect(labels.length).toBe(6);
    expect(labels[5]).toMatch(/^Count the ISA your plan keeps aside \(£[\d,]+\)$/);
    // a count in each row; "As it is" is the page's own count
    const pays = (await rows.locator('td:nth-child(2)').allInnerTexts()).map((t) => t.trim());
    for (const p of pays) expect(p).toMatch(/^[\d,]+ of [\d,]+ futures$/);
    const m = /^.*?Of ([\d,]+) futures, ([\d,]+) pay/.exec(sentence);
    expect(m, sentence).not.toBeNull();
    expect(pays[0]).toBe(m[2] + ' of ' + m[1] + ' futures');
    await expect(rows.first()).toHaveCSS('font-weight', '700');
    // what each costs, in words
    const costs = (await rows.locator('td:nth-child(5)').allInnerTexts()).map((t) => t.trim());
    expect(costs[0]).toBe('—');
    for (const c of costs.slice(1, 4)) expect(c).toMatch(/^(In the middle future that uses it, [\d,]+ years? at a lower amount: £[\d,]+ less in all\.|No year needed it\.)$/);
    expect(costs[4]).toBe('No shares are bought after a fall, so nothing can grow back that way.');
    expect(costs[5]).toBe('Nothing is kept aside: the ISA is spent with the rest.');
    expect(await table.innerText()).not.toMatch(/you should|consider|we suggest|bridge|run-up|advance|borrow|overdraft|undefined|NaN/i);
    await noSideways(page);
    // nothing is saved
    expect(await page.evaluate((k) => sessionStorage.getItem(k), GUEST_KEY)).toBe(before);
  });

  test('Lee: every year is paid from its own money, so the page is as it was: no heading, no table', async ({ page }) => {
    test.setTimeout(600_000);
    await fromHereOn(page, LEE, '2026-12-11T12:00:00.000Z');
    await expect(page.locator('#fromHereResults [data-fh-try-table]')).toHaveCount(0);
    await expect(page.locator('#fromHereTry')).toHaveCount(0);
    expect(await page.locator('#fromHereResults').innerText()).not.toContain('What you can try');
  });
});
