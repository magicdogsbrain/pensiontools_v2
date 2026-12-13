/**
 * Living on it (7.18.0), without an account: This period on Monthly Entry, the month card's notes put away, and Over the years
 * on History. The PUBLISHED build at /, opened straight onto Monthly Entry through the preview's own hand-over request
 * (src/services/OpenPlace.js), on a made-up plan kept in this window: Sam, locked on Pots & Valves, drawing, with June to
 * November 2026 on record after shares fell, so the plan's slump cut is on and an ISA sits idle beside it.
 *
 *   - This period draws when the page opens, works through its runs with words on screen, and saves nothing (the stored plan is
 *     byte for byte what was planted once it has finished)
 *   - at Calculate, the ISA note on the month card has "Hide for now" and "Don't show again": each is stored on the plan as one
 *     put-away to-do (until next month, or for good), the card redrawn without it and saying so, and "Show it again" brings it
 *     back on the page without writing anything
 *   - History: Over the years, with a row per tax year
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-12T10:00:00.000Z';
const plan = () => ({ ...JSON.parse(readFileSync(join(REPO, 'e2e', 'fixtures', 'this-period', 'sam-drawing.json'), 'utf8')), isActive: true });
const PLAN_ID = plan().id;
const storedText = (page) => page.evaluate(([k, id]) => JSON.stringify(JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id)), [GUEST_KEY, PLAN_ID]);
const storedPlan = async (page) => JSON.parse(await storedText(page));

test.describe('Living on it, without an account', () => {
  test('This period reads and saves nothing; a note on the month card is put away and stored; Over the years on History', async ({ page }) => {
    test.setTimeout(300_000);
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto(PROD + V7_PATH + '#/');
    await expect(page.locator('#app [data-screen]')).toBeVisible();
    const request = makeRequest({ planId: PLAN_ID, place: 'month', back: '#/plans', at: NOW });
    expect(request).not.toBeNull();
    await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify([plan()]), OPEN_PLACE_KEY, request]);
    await page.goto(PROD + CLASSIC_PATH);
    await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
    await plannerDrawn(page);
    const planted = await storedText(page);

    // This period: drawn at once, then its runs, with words while they work
    const tp = page.locator('#thisPeriod');
    await expect(tp).toBeVisible({ timeout: 45_000 * CI_FACTOR });
    await expect(tp.locator('h2')).toHaveText('This period');
    await expect(tp.locator('[data-tp="changed"]')).toContainText('Between your records for October 2026 and November 2026');
    await expect(tp.locator('[data-tp-lasts]')).toContainText(/^From today's figures, to age \d+: of 1,000 futures, [\d,]+ pay in full/, { timeout: 90_000 * CI_FACTOR });
    await expect(tp.locator('.rv-working')).toHaveCount(0, { timeout: 180_000 * CI_FACTOR });
    for (const id of ['plan', 'took', 'norise', 'less', 'cut', 'level-careful', 'level-balanced', 'level-bold']) await expect(tp.locator('[data-tp-row="' + id + '"] td').nth(3)).toHaveText(/^\d+(\.\d)?%$/);
    await expect(tp.locator('a', { hasText: 'The whole picture, on the Review' })).toBeVisible();
    expect(await storedText(page)).toBe(planted);   // reading saved nothing

    // Calculate: the ISA note, with its two buttons
    await page.locator('#decisionForm button[type="submit"]').click();
    await expect(page.locator('#saveBtn')).toBeEnabled({ timeout: 45_000 * CI_FACTOR });
    const note = page.locator('#decisionOutput [data-alert="alert.isaBridge"]');
    await expect(note).toBeVisible();
    await expect(note).toContainText('Your ISA');

    // "Hide for now": stored until next month, the card redrawn without it
    await note.locator('button', { hasText: 'Hide for now' }).click();
    await expect(note).toHaveCount(0);
    await expect(page.locator('#decisionOutput [data-alerts-away="1"]')).toHaveText(/^One note for this month is put away\. Show it again$/);
    let s = await storedPlan(page);
    expect(s.tasks.dismissed['alert.isaBridge']).toMatchObject({ until: '2027-01' });
    expect(s.decisionTool.history).toEqual(JSON.parse(planted).decisionTool.history);   // the records are untouched

    // "Show it again": on the page only
    const before = await storedText(page);
    await page.locator('#decisionOutput [data-alerts-away] a').click();
    await expect(note).toBeVisible();
    expect(await storedText(page)).toBe(before);

    // "Don't show again": stored for good
    await note.locator('button', { hasText: 'Don\'t show again' }).click();
    await expect(note).toHaveCount(0);
    s = await storedPlan(page);
    expect(s.tasks.dismissed['alert.isaBridge'].until).toBeNull();

    // History: Over the years, a row per tax year, read from the records
    await page.evaluate(() => { const t = document.querySelector('.sub-tab[data-decisiontab="history"]'); if (t) t.click(); });
    const oty = page.locator('#overTheYears');
    await expect(oty).toContainText('Over the years', { timeout: 30_000 * CI_FACTOR });
    await expect(oty.locator('[data-oty-lead]')).toContainText('From your first record (June 2026) to your latest (November 2026)');
    await expect(oty.locator('[data-oty-row="2026/27"]')).toContainText('From June 2026 to November 2026, the months recorded');
  });
});
