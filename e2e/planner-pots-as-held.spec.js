/**
 * Pots & Valves and Buckets in order tested on what is held, without an account, on the PUBLISHED build. Alex
 * (tests/fixtures/one-answer/alex-pots-with-shares.json and alex-buckets-with-shares.json, made up from scratch:
 * tests/helpers/alexPots.js) is locked on each way; October was recorded much as the plan holds, November with far more in
 * shares and in gold and trend than the plan's pots. The window's clock is 11 December 2026.
 *
 *   - the Review's block: the plan's pots and what Alex holds by class, in pounds; the two rows; how what is held was counted,
 *     in this way's words; nothing of a ladder; the choice for other holdings runs the row again and saves nothing
 *   - the Review's "Will it last?", the Stress tester's, From here as it opens and the plan document's "Where you are" say the
 *     same count, read off the screen; the Stress tester's opening paragraph starts the pots as held
 *   - reading and running every page saves nothing: the stored plan is byte for byte the same
 * No sideways scroll. Firebase is never reached (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, CLASSIC_PATH, plannerDrawn, CI_FACTOR, plant } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-11T12:00:00.000Z';
const fixture = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'one-answer', name + '.json'), 'utf8'));
const HELD_WORDS = 'Tested on what you hold, from your record for November 2026: your pension’s shares, bonds, cash and other holdings as you hold them';
const LONG = 180_000 * CI_FACTOR;

const stored = (page) => page.evaluate((k) => sessionStorage.getItem(k), GUEST_KEY);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };
async function openPlanner(page, place, planId) {
  const request = makeRequest({ planId, place, back: '#/plans', at: NOW });
  expect(request).not.toBeNull();
  await plant(page, { session: { [OPEN_PLACE_KEY]: request } });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
const toTab = async (page, tab) => {
  const wide = page.viewportSize().width >= 900;
  if (wide) await page.locator('nav.tabs .tab[data-tab="' + tab + '"]').click();
  else await page.evaluate((t) => window.switchToTab(t), tab);
};
const subTab = (page, attr, which) => page.evaluate(([a, w]) => document.querySelector('.sub-tab[' + a + '="' + w + '"]').click(), [attr, which]);
const countOf = (t) => { const m = /of ([\d,]+) futures, (every one|([\d,]+))/i.exec(t); return m ? m[1] + ':' + (m[3] || m[2]) : null; };

async function walk(page, plan, firstLine) {
  const plans = [{ ...plan, isActive: true }];
  await page.clock.setFixedTime(new Date(NOW));
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify(plans) } });
  const before = JSON.stringify(plans);
  await openPlanner(page, 'test', plan.id);

  let sentence = '';
  await test.step('the Review: what Alex holds beside the plan\'s pots, the two rows, how it was counted', async () => {
    await toTab(page, 'review');
    const body = page.locator('#reviewBody');
    await expect(body.locator('[data-rv-lasts="1"]')).toBeVisible({ timeout: LONG });
    sentence = (await body.locator('[data-rv-lasts="1"]').innerText()).trim();
    expect(sentence).toMatch(/^On what you hold today, to age 92: of /);
    const block = body.locator('[data-rv="held"]');
    await expect(block.locator('[data-rv-held-test="1"]')).toBeVisible({ timeout: LONG });
    await expect(block.locator('[data-rv-held-row="shares"]')).toContainText('£150,400');
    await expect(block.locator('[data-rv-held-row="other"]')).toContainText('£21,000');
    await expect(block).toContainText('Today your plan holds your pension as its own test reads it');
    await expect(block.locator('[data-rv-held-test-row="held"]')).toContainText('As you hold it');
    await expect(block.locator('[data-rv-held-test-row="plan"]')).toContainText('If you held what your plan holds');
    expect(countOf(sentence)).not.toBeNull();
    const heldRow = await block.locator('[data-rv-held-test-row="held"]').innerText();
    const n = /([\d,]+) of ([\d,]+) \(/.exec(heldRow);
    expect(sentence).toContain('of ' + n[2] + ' futures, ' + n[1] + (n[1] === '1' ? ' pays' : ' pay') + ' in full');
    await expect(block.locator('[data-rv-counted="potsAsHeld"]')).toHaveText(firstLine);
    await expect(block.locator('[data-rv-counted="otherAs"]')).toHaveText('Other holdings are counted as diversifiers (gold and trend funds), in a pot of their own.');
    await expect(block.locator('[data-rv-otheras="gold"]')).toHaveText('as diversifiers');
    await expect(block.locator('[data-rv-otheras="gold"]')).toHaveAttribute('aria-pressed', 'true');
    const text = await body.innerText();
    expect(text).not.toMatch(/rung|gilts pay|bought again|you should|run-up|bridge|undefined|NaN/i);
    await noSideways(page);
  });

  await test.step('the choice for other holdings runs the row again and saves nothing', async () => {
    const block = page.locator('#reviewBody [data-rv="held"]');
    await block.locator('[data-rv-otheras="singleCompany"]').click();
    await expect(block.locator('[data-rv-otheras="singleCompany"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 * CI_FACTOR });
    await expect(block.locator('[data-rv-counted="otherAs"]')).toHaveText('Other holdings are counted like one company’s shares. They sit in your shares pot and are drawn and moved with it.');
    await block.locator('[data-rv-otheras="gold"]').click();
    await expect(block.locator('[data-rv-otheras="gold"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 * CI_FACTOR });
    expect(await stored(page)).toBe(before);
  });

  await test.step('the Stress tester, Will it last?: the same sentence; the pots start as held', async () => {
    await toTab(page, 'stress');
    await subTab(page, 'data-stresstab', 'montecarlo');
    await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
    const head = page.locator('#strategyRunResults [data-test-today="1"]');
    await expect(head).toBeVisible({ timeout: LONG });
    expect((await head.locator('[data-test-today-count]').innerText()).trim()).toBe(sentence);
    await expect(page.locator('#mcStartSummary')).toContainText(HELD_WORDS);
    await expect(page.locator('#mcStartSummary')).toContainText('Starting balances are what you hold, from your record for November 2026, not your Settings split: Equity £150,400');
    await noSideways(page);
  });

  await test.step('From here as it opens: the same count', async () => {
    await subTab(page, 'data-stresstab', 'fromhere');
    await expect(page.locator('#fhStartNote')).toContainText('your pension’s pots start as you hold them', { timeout: 45_000 });
    await page.locator('#stress-content button[data-on-click="runFromHereUI()"]').click();
    const res = page.locator('#fromHereResults [data-fh-count]');
    await expect(res).toBeVisible({ timeout: LONG });
    expect(countOf(await res.innerText())).toBe(countOf(sentence));
  });

  await test.step('the plan document: "Where you are" starts with the same sentence', async () => {
    await openPlanner(page, 'document', plan.id);
    const lead = page.locator('#pdTestToday [data-test-today-count]');
    await expect(lead).toBeVisible({ timeout: LONG });
    expect((await lead.innerText()).trim()).toBe(sentence);
    await noSideways(page);
  });
  expect(await stored(page)).toBe(before);
}

test.describe('Pots & Valves and Buckets in order, tested on what is held', () => {
  test('Alex on Pots & Valves: the Review, the Stress tester, From here and the plan document give one count; nothing is saved', async ({ page }) => {
    test.setTimeout(900_000);
    await walk(page, fixture('alex-pots-with-shares'), 'Your pension’s pots start as you hold them. Your plan’s own floors and cash target stay as it sets them, and its rules move money between the pots from there.');
  });
  test('Alex on Buckets in order: the same, in its own order', async ({ page }) => {
    test.setTimeout(900_000);
    await walk(page, fixture('alex-buckets-with-shares'), 'Your pension’s pots start as you hold them and are drawn in your plan’s order, cash first and shares last. Shares that grow well above where they start refill bonds, and bonds refill cash, as your plan sets out.');
  });
});
