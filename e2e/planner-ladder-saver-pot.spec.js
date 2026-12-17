/**
 * 7.26.2, without an account, on the PUBLISHED build, at a fixed clock (10 December 2057). A made-up plan kept in this window
 * (e2e/fixtures/ladder-saver/jo.json): Jo, 55, still saving, stops at 58, not locked; typed small pots once when young and has
 * kept a Saving record every month since (£684,526 in December 2057); chose the gilt ladder + rotation that day, which saved
 * the pension today with the way.
 *
 *   - Settings: the pots when work stops, £798,000 in the middling case, from the pension today
 *   - Moving: the test buys out of that pot (£798,110), and what is left is that pot less the ladder and its cash years
 *   - the Stress tester: its starting words say the same pot; its run gives one count
 *   - the Review: the drawing years on their own give the same count, and the futures whose pots cannot buy the way are said
 *     apart from those that fell short later
 *   - Saving: "Are you paying in enough?" answers (it said "could not be worked out"), in the same futures out of 10
 * Before 7.26.2 the way was bought from £70,206,356. No sideways scroll. Firebase is never reached (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2057-12-10T10:00:00.000Z';
const jo = () => ({ ...JSON.parse(readFileSync(join(REPO, 'e2e', 'fixtures', 'ladder-saver', 'jo.json'), 'utf8')), isActive: true });
const ID = jo().id;
const num = (s) => +String(s).replace(/,/g, '');
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win); };

async function openPlanner(page, place) {
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: ID, place, back: '#/plans', at: NOW });
  expect(request).not.toBeNull();
  await page.evaluate(([rk, req]) => { sessionStorage.setItem(rk, req); }, [OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}

test.describe('7.26.2: a gilt ladder chosen while still saving, without an account', () => {
  test('Settings, Moving and the Stress tester buy it from the one pot at the stop; the Stress tester, the Review and Saving give one count', async ({ page }) => {
    test.setTimeout(480_000);
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto(PROD + V7_PATH + '#/');
    await expect(page.locator('#app [data-screen]')).toBeVisible();
    await page.evaluate(([k, text]) => { sessionStorage.setItem(k, text); }, [GUEST_KEY, JSON.stringify([jo()])]);

    await test.step('Settings: the pots when work stops, from the pension today', async () => {
      await openPlanner(page, 'way');
      await expect(page.locator('#mainApp')).toContainText('Pots when you stop, in today\'s money: pension £798,000 in a middling case', { timeout: 60_000 * CI_FACTOR });
      await expect(page.locator('#mainApp')).toContainText('Buys with £684,526.');
      await noSideways(page);
    });

    await test.step('Moving: bought out of £798,110; what is left is that pot less the ladder and its cash years', async () => {
      await openPlanner(page, 'move');
      const line = page.locator('#transitionPage').getByText(/^At the stop the test buys, out of the £[\d,]+ pot your plan projects/);
      await expect(line).toBeVisible({ timeout: 180_000 * CI_FACTOR });
      const m = /out of the £([\d,]+) pot your plan projects \(the middle one\): the ladder or floor at its cost at your plan’s yield, £([\d,]+) \(bonds\); its cash years, £([\d,]+) \(cash\); the £([\d,]+) left kept/.exec(await line.innerText());
      expect(m, 'the line names the pot, the ladder, its cash years and what is left').not.toBeNull();
      const [pot, ladder, cash, left] = m.slice(1).map(num);
      expect(pot).toBe(798110);
      expect(Math.abs(left - (pot - ladder - cash))).toBeLessThanOrEqual(1);
      await noSideways(page);
    });

    let chance = null;
    await test.step('the Stress tester: the same pot in its words; its run gives the count', async () => {
      await openPlanner(page, 'test');
      await expect(page.locator('#mcStartSummary')).toContainText('every run buys the ladder when you stop, from £798,000 — your pension, £798,000 in the middling case', { timeout: 45_000 * CI_FACTOR });
      await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
      const card = page.locator('#stress-content .card').filter({ has: page.locator('[data-result-heroes]') }).first();
      await expect(card).toBeVisible({ timeout: 180_000 * CI_FACTOR });
      const m = /^(\d+(?:\.\d)?)%$/m.exec(await card.innerText());
      expect(m, 'the headline chance').not.toBeNull();
      chance = +m[1];
      expect(chance).toBeGreaterThan(0);
      expect(chance).toBeLessThan(100);   // bought from a pot about 86 times too big, every future lasted
      await expect(card).toContainText('the pots when work stops are not enough to buy this way of drawing, so they count as short from the start');
      expect(await card.innerText()).not.toMatch(/undefined|NaN/);
      await noSideways(page);
    });

    await test.step('the Review: the drawing years on their own, the same count; the futures that cannot buy it said apart', async () => {
      const wide = page.viewportSize().width >= 900;
      await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
      const body = page.locator('#reviewBody');
      await expect(body).toContainText('That is ' + chance.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + '% of the futures', { timeout: 180_000 * CI_FACTOR });
      await expect(body).toContainText(`pays in full to 95 in ${Math.round(chance * 10)} of 1,000 futures`);
      await expect(body).toContainText('the pots when work stops are not enough to buy this way of drawing, so nothing is bought and they count as short from the start, at 58.');
      await expect(body).not.toContainText('the test above is');
      await expect(body).not.toContainText('lasted 0 years on average');
      await noSideways(page);
    });

    await test.step('Saving: "Are you paying in enough?" answers, in the same futures out of 10', async () => {
      await page.goto(PROD + V7_PATH + '#/plan/' + ID + '/saving');
      await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', 'plan.saving', { timeout: 45_000 });
      const app = page.locator('#app');
      await expect(app).toContainText(/your money lasted until you are 95 in (only )?\d+ futures out of 10\./, { timeout: 240_000 * CI_FACTOR });
      const m = /Paying in £[\d,]+ a month as now[^.]*?, your money lasted until you are 95 in (?:only )?(\d+) futures out of 10\./.exec(await app.innerText());
      expect(m, 'the answer as you pay in now').not.toBeNull();
      expect(+m[1]).toBe(Math.round(chance / 10));
      await expect(app).not.toContainText('could not be worked out');
      await noSideways(page);
    });
  });
});
