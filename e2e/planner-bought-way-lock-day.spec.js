/**
 * 7.26.1, without an account, on the PUBLISHED build. Two made-up plans kept in this window:
 *
 *  1. Sam, 45, still saving, on a gilt ladder (e2e/fixtures/bought-way-saver/sam.json, kept from a quick answer and moved to
 *     the full index-linked gilt ladder). In the middle case Sam's pots when work stops cannot buy the ladder, though in many
 *     futures they can. "Does it last?" gives a count, and says once that in the middle case the pots at the stop do not buy
 *     this way and in how many futures they do; the Stress tester's result says the same count and the same line.
 *  2. Alex, stopped, drawing, a record for November (e2e/fixtures/starts-from-held/alex.json), locked on 12 December, part-way
 *     through the tax year. The same day: the plan document has no "earlier test" note and its first step is the Review's;
 *     the Review gives one income step before tax before the lock and after; (7.29.0) Alex is in the drawing years, so the
 *     plan document's "Where you are" starts with the answer from today's figures, and the Stress tester's starting balances
 *     are today's, from the November record, never "Edit them". (The guardrail line is shown only
 *     once a month is recorded: tests/lockedPartYear.test.js reads it on the day.)
 * No sideways scroll. Firebase is never reached: every request outside the site is stopped (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const fixture = (...p) => ({ ...JSON.parse(readFileSync(join(REPO, 'e2e', 'fixtures', ...p), 'utf8')), isActive: true });
const storedPlan = (page, id) => page.evaluate(([k, i]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === i), [GUEST_KEY, id]);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win); };
const MIDDLE = /^In the middle case your pots when work stops are not enough to buy this way of drawing; in ([\d,]+) of ([\d,]+) futures they are\.$/;

async function plant(page, now, plan) {
  await page.clock.setFixedTime(new Date(now));
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  await page.evaluate(([k, text]) => { sessionStorage.setItem(k, text); }, [GUEST_KEY, JSON.stringify([plan])]);
}
async function openPlanner(page, id, place, now) {
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: id, place, back: '#/plans', at: now });
  expect(request).not.toBeNull();
  await page.evaluate(([rk, req]) => { sessionStorage.setItem(rk, req); }, [OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
const toReview = async (page) => {
  const wide = page.viewportSize().width >= 900;
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
};

test.describe('7.26.1, without an account', () => {
  test('a saver on a gilt ladder whose middle pot cannot buy it: "Does it last?" and the Stress tester give one count and say it once', async ({ page }) => {
    test.setTimeout(300_000);
    const NOW = '2026-09-30T10:00:00.000Z';
    const sam = fixture('bought-way-saver', 'sam.json');
    await plant(page, NOW, sam);

    let count = null;
    await test.step('"Does it last?": a count, and the line once', async () => {
      await page.goto(PROD + V7_PATH + '#/plan/' + sam.id + '/lasts');
      await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', 'plan.lasts', { timeout: 45_000 });
      await expect(page.locator('[data-region="plan-lasts-answer"]')).toHaveAttribute('data-status', 'done', { timeout: 120_000 * CI_FACTOR });
      const band = page.getByTestId('plan.lasts.result');
      await expect(band).toHaveAttribute('data-ok', '1');
      const line = page.locator('[data-line="lasts.middleNoBuy"]');
      await expect(line).toHaveCount(1);
      const m = MIDDLE.exec((await line.innerText()).trim());
      expect(m, 'the line says how many futures buy it').not.toBeNull();
      count = { buys: +m[1].replace(/,/g, ''), n: +m[2].replace(/,/g, '') };
      expect(count.buys).toBeGreaterThan(0);
      expect(count.buys).toBeLessThan(count.n);
      expect(await page.locator('#app').innerText()).not.toMatch(/you should|run-up/i);
      await noSideways(page);
    });

    await test.step('"Are you paying in enough?", on the home and the Saving page: the same line once', async () => {
      for (const [hash, region] of [['', 'plan'], ['/saving', 'plan.saving']]) {
        await page.goto(PROD + V7_PATH + '#/plan/' + sam.id + hash);
        await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', region, { timeout: 45_000 });
        const line = page.locator('[data-line="middleNoBuy"]');
        await expect(line).toHaveCount(1, { timeout: 180_000 * CI_FACTOR });
        await expect(line).toHaveText(`In the middle case your pots when work stops are not enough to buy this way of drawing; in ${count.buys.toLocaleString('en-GB')} of ${count.n.toLocaleString('en-GB')} futures they are.`);
        await noSideways(page);
      }
    });

    await test.step('the Stress tester: the same count, and the same line once', async () => {
      await openPlanner(page, sam.id, 'test', NOW);
      await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
      const card = page.locator('#stress-content .card').filter({ has: page.locator('[data-result-heroes]') }).first();
      await expect(card).toBeVisible({ timeout: 120_000 * CI_FACTOR });
      await expect(card.locator('[data-line="middleNoBuy"]')).toHaveCount(1);
      await expect(card.locator('[data-line="middleNoBuy"]')).toHaveText(MIDDLE);
      const m = MIDDLE.exec((await card.locator('[data-line="middleNoBuy"]').innerText()).trim());
      expect(+m[1].replace(/,/g, '')).toBe(count.buys);
      expect(+m[2].replace(/,/g, '')).toBe(count.n);
      expect(await card.innerText()).not.toMatch(/undefined|NaN/);
      await noSideways(page);
    });
  });

  test('a plan locked part-way through a tax year reads true the same day: the document, the Review, the Stress tester', async ({ page }) => {
    test.setTimeout(300_000);
    const NOW = '2026-12-12T10:00:00.000Z';
    const alex = fixture('starts-from-held', 'alex.json');
    await plant(page, NOW, alex);

    let stepBefore = null;
    await test.step('the Review before the lock: the income step before tax', async () => {
      await openPlanner(page, alex.id, 'test', NOW);
      await toReview(page);
      const body = page.locator('#reviewBody');
      await expect(body).toContainText('This year\'s income step is', { timeout: 60_000 * CI_FACTOR });
      stepBefore = /This year's income step is (£[\d,]+) a year before tax, (£[\d,]+) a month after tax/.exec(await body.innerText());
      expect(stepBefore).not.toBeNull();
    });

    await test.step('the lock', async () => {
      await page.goto(PROD + V7_PATH + '#/plan/' + alex.id + '/lock');
      await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', 'plan.lock', { timeout: 45_000 });
      await page.getByTestId('plan.lock.lock').click();
      await page.getByTestId('plan.lock.confirm').click();
      await page.waitForURL((u) => new URL(u).hash === '#/plan/' + alex.id + '/plan', { timeout: 120_000 * CI_FACTOR });
      const s = await storedPlan(page, alex.id);
      expect(s.decisionTool.settings.locked).toBe(true);
      expect(s.stressTool.settings.accessMethod).toBe('ufpls');   // how the tax-free part is taken, as the plan was tested
    });

    await test.step('the plan document: no "earlier test" note; its first step is the Review\'s', async () => {
      await openPlanner(page, alex.id, 'document', NOW);
      const doc = page.locator('#decision-plandoc');
      await expect(doc).toContainText('from your record for November 2026', { timeout: 45_000 * CI_FACTOR });
      await expect(doc).toContainText(`Income step 1 of 1: ${stepBefore[1]} a year before tax`);
      // (7.29.0) a plan drawing: "Where you are" starts with the answer from today's figures, and no "earlier test" note
      await expect(page.locator('#pdTestToday [data-test-today-count]')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
      await expect(page.locator('#pdTestToday')).toContainText('From today\'s figures, to age');
      // nothing recorded since the lock: the pension is the plan's own figure, the November record it was locked on
      await expect(page.locator('#pdTestToday')).toContainText('Tested from today’s figures: the pension from the plan\'s own figures');
      await expect(page.locator('#pdEarlierTest')).toHaveText('');
      expect(await doc.innerText()).not.toMatch(/worked out under the earlier test/);
      await noSideways(page);
    });

    await test.step('the Review of the locked plan: the same income step', async () => {
      await toReview(page);
      const body = page.locator('#reviewBody');
      await expect(body).toContainText('This year\'s income step is', { timeout: 60_000 * CI_FACTOR });
      await expect(body).toContainText(`This year's income step is ${stepBefore[1]} a year before tax, ${stepBefore[2]} a month after tax`);
      await noSideways(page);
    });

    await test.step('the Stress tester: today\'s figures, where from; never "Edit them"', async () => {
      await openPlanner(page, alex.id, 'test', NOW);
      const summary = page.locator('#mcStartSummary');
      // (7.29.0) a plan drawing is tested from today: the record for November, the years left
      await expect(summary).toContainText('Tested from today’s figures: the pension from the plan\'s own figures', { timeout: 45_000 * CI_FACTOR });
      await expect(summary).toContainText('Starting balances are the pots your plan was locked with, from your record for November 2026, split as your Settings are: Equity £288,400 · Bond £82,400 · Cash £41,200.');
      await expect(summary).not.toContainText('Edit them');
      await expect(summary).not.toContainText('Fund Minimums');
      await noSideways(page);
    });
  });
});
