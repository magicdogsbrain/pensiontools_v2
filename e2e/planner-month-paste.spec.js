/**
 * One entry a month: a platform's export pasted on This period, without an account, on the published build, on 17 December
 * 2026. Kim (made up from scratch: tests/helpers/kimHeld.js) has a locked plan on the gilt ladder with rotation, a saved list,
 * and records to January 2027 (that one made with "this month's payment has already been made"):
 *
 *   - This period opens on February 2027, the first month with no record; the ISA kept aside is one line, the taxable
 *     account a link until it is asked for
 *   - the paste of the pension's lines asks nothing: every share was answered on the saved list already
 *   - "This paste is everything in this account" is offered, off, naming the line the paste leaves out
 *   - Fill this month puts the list's totals in the boxes; Calculate, Save to History: the record keeps the list, the plan's
 *     list is the same list, and the record's pension is the list's pension total
 * Firebase is never reached (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, CLASSIC_PATH, plannerDrawn, plant, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';
import { kimCsvOf, KIM_TRACKER } from '../tests/helpers/kimCsv.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-17T12:00:00.000Z';
const KIM = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'held-list', 'kim.json'), 'utf8'));
const ID = KIM.id;
const SIPP = KIM.holdings.lines.filter((l) => String(l.wrapper || 'SIPP').toUpperCase() === 'SIPP');
const PASTED = SIPP.filter((l) => l.name !== KIM_TRACKER.name);   // the tracker sold: not in the paste
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, ID]);

test.describe('One entry a month: a paste on This period is the month', () => {
  test('pasted, filled, saved: the list and the record agree', async ({ page }) => {
    test.setTimeout(600_000);
    await page.clock.setFixedTime(new Date(NOW));
    const request = makeRequest({ planId: ID, place: 'month', back: '#/plans', at: NOW });
    await plant(page, { session: { [GUEST_KEY]: JSON.stringify([KIM]), [OPEN_PLACE_KEY]: request } });
    await page.goto(PROD + CLASSIC_PATH);
    await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
    await plannerDrawn(page);
    await expect(page.locator('#entryMonth')).toHaveValue('2027-02');
    // the form is "This period"; Kim keeps the ISA aside (one line, no box) and holds no taxable account (a link, no box)
    await expect(page.locator('.sub-tab[data-decisiontab="entry"]')).toHaveText('This period');
    await expect(page.locator('#entryIsaAside')).toBeVisible();
    await expect(page.locator('#entryIsaAside')).toContainText('Your ISA is kept aside and not drawn');
    await expect(page.locator('#entryIsaGroup')).toBeHidden();
    await expect(page.locator('#entryGiaGroup')).toBeHidden();
    await expect(page.locator('#entryGiaBasisGroup')).toBeHidden();
    await page.getByRole('link', { name: 'I hold investments outside a pension or ISA' }).click();
    await expect(page.locator('#entryGiaGroup')).toBeVisible();
    await expect(page.locator('#entryGiaBasisGroup')).toBeVisible();

    await page.locator('#entryPasteBtn').click();
    await expect(page.locator('#pasteHoldingsOverlay')).toBeVisible();
    await page.locator('#pasteWrapper').selectOption('SIPP');
    await page.locator('#pasteText').fill(kimCsvOf(PASTED));
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const preview = page.locator('#pastePreview');
    await expect(preview.locator('tbody tr')).toHaveCount(PASTED.length);
    // nothing asked: each share answered on the saved list already
    await expect(preview.locator('tbody tr', { hasText: 'not recognised' })).toHaveCount(0);
    // the choice: off, naming the line not pasted
    const all = preview.locator('#pasteEverything');
    await expect(all).not.toBeChecked();
    await expect(preview).toContainText('This paste is everything in this account: lines not in it are taken off my list (' + KIM_TRACKER.name + ').');
    await all.check();
    await expect(preview.locator('#pasteEverything')).toBeChecked();
    await page.getByRole('button', { name: 'Fill this month' }).click();
    await expect(page.locator('#pasteHoldingsOverlay')).toHaveCount(0);

    const total = Math.round(PASTED.reduce((t, l) => t + l.value, 0));
    await expect(page.locator('#entryPlatTotal')).toHaveValue(String(total));
    await expect(page.locator('#entryPasteNote')).toContainText('Filled from your paste');

    await page.locator('#decisionForm button[type="submit"]').click();
    const saveBtn = page.locator('#saveBtn');
    await expect(saveBtn).toBeEnabled({ timeout: 120_000 * CI_FACTOR });
    await saveBtn.click();
    await expect.poll(async () => ((await storedPlan(page)).decisionTool.history || []).some((h) => String(h.date).slice(0, 7) === '2027-02'), { timeout: 60_000 }).toBe(true);

    const p = await storedPlan(page);
    const rec = p.decisionTool.history.find((h) => String(h.date).slice(0, 7) === '2027-02');
    expect(rec.list, 'the record keeps the list').toBeTruthy();
    const pension = (lines) => Math.round(lines.filter((l) => String(l.wrapper || 'SIPP').toUpperCase() === 'SIPP').reduce((t, l) => t + (+l.value || 0), 0));
    expect(pension(rec.list.lines)).toBe(total);
    expect(rec.list.lines.some((l) => l.name === KIM_TRACKER.name), 'the line not pasted is taken off').toBe(false);
    await expect.poll(async () => pension(((await storedPlan(page)).holdings || { lines: [] }).lines), { timeout: 30_000 }).toBe(total);
    const saved = (await storedPlan(page)).holdings.lines.map((l) => [l.name, l.value]).sort();
    expect(saved).toEqual(rec.list.lines.map((l) => [l.name, l.value]).sort());
    expect(Math.round((+rec.equity || 0) + (+rec.bond || 0) + (+rec.cash || 0) + (+rec.diversifier || 0))).toBe(total);
  });
});
