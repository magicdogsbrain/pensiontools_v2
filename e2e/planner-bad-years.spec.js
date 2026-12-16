/**
 * "Try the bad years" on the planner's Scenarios page (7.9.0; the build spec's §2.1, §2.3, §9), without an account, on the
 * PUBLISHED build. Kept from the question pages' bad-years spec when those pages were retired: the planner's own half.
 *
 * An unlocked pots-and-valves plan ("Alex's plan", the corpus's fixture 02, fictional) is planted in the window with a
 * hand-over request for its Scenarios page. The panel opens idle; its one press streams the rows in order, As planned
 * first; each row in short (its lines, the rest closed under its "More about this line"), what still comes in once above
 * the rows, and the named stresses below with no figure of their own. Opening writes nothing; no sideways scroll.
 *
 * Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, REPO, FIXED_NOW, openPlannerWith } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const PNV_ID = 'BadYears79';
const ROWS = ['asPlanned', 'fall', 'lower', 'spend', 'prices'];
function pnvPlan() {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '02-pnv-draft.json'), 'utf8'));
  p.id = PNV_ID; p.planDetails.name = 'Alex’s plan'; p.isActive = true; delete p.household;
  return p;
}
const stored = (page) => page.evaluate((k) => sessionStorage.getItem(k), GUEST_KEY);
/** Each row's lines, as the screen says them (the panel's own `.stress-line`s), by row id. */
const rowLines = (page, root) => page.locator(root).evaluate((el) => Object.fromEntries([...el.querySelectorAll('li.stress-row[data-row]')].map((li) => [li.getAttribute('data-row'), [...li.querySelectorAll('.stress-line')].map((x) => x.textContent.trim())])));
const shots = (name, info) => { const dir = process.env.SHOTS_DIR; if (!dir) return null; mkdirSync(dir, { recursive: true }); return join(dir, name + '-' + info.project.name + '.png'); };
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win); };

test.describe('"Try the bad years" in the planner, without an account', () => {
  test('the Scenarios page: idle until pressed, the rows in order with their lines, what still comes in, the named stresses below with no figure of their own', async ({ page, watch }, info) => {
    test.setTimeout(300_000);
    await page.clock.setFixedTime(new Date(FIXED_NOW));
    const planted = JSON.stringify([pnvPlan()]);
    const request = makeRequest({ planId: PNV_ID, place: 'badYears', back: '#/plan/' + PNV_ID + '/lasts', at: FIXED_NOW });
    await openPlannerWith(page, { session: { [GUEST_KEY]: planted, [OPEN_PLACE_KEY]: request } });
    await expect(page.locator('#stress-scenarios')).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('#stressPanelTitle')).toHaveText('Try the bad years');
    await expect(page.locator('#stressPanel')).toHaveAttribute('data-status', 'idle', { timeout: 30_000 });
    expect(await stored(page), 'opening writes nothing').toBe(planted);
    await page.locator('#stressPanelRun').click();
    await expect(page.locator('#stressPanel')).toHaveAttribute('data-status', 'done', { timeout: 180_000 });
    const rows = await rowLines(page, '#stressRows');
    expect(Object.keys(rows)).toEqual(ROWS);
    for (const id of ROWS) {
      expect(rows[id].length, id).toBeGreaterThan(0);
      for (const line of rows[id]) expect(line, id).not.toMatch(/undefined|NaN|\[object/);
    }
    // in short: what still comes in once, above the rows; the rest of a row closed until opened
    await expect(page.locator('#stressFloor')).toBeVisible();
    expect(await page.locator('#stressRow-fall-more').evaluate((d) => d.open)).toBe(false);
    await page.locator('#stressRow-fall-more summary').click();
    await expect(page.locator('#stressRow-fall-more [data-line^="lines.when"]')).toBeVisible();
    await page.locator('#stressRow-fall-more summary').click();
    await expect(page.locator('#scenResults [data-stress-hint]')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#scenResults [data-stress-hint]')).toContainText('real starts since 1871 that the one test counts beside its futures');
    await expect(page.locator('#scenResults')).not.toContainText('behind your figure of');
    await expect(page.locator('#scenResults')).not.toContainText('figure above');
    await noSideways(page);
    const shot = shots('classic-scenarios', info);
    if (shot) await page.locator('#stress-scenarios').screenshot({ path: shot });
  });
});
