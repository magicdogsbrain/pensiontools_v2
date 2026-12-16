/**
 * Facts put right under the lock, without an account, on the PUBLISHED build. The clock: 14 December 2026. Three made-up locked
 * plans kept in this window, one after another (tests/fixtures/plans/facts-*.json):
 *
 *   - Jo, a gilt ladder with rotation: the Review's notice says her months count other income her plan says has not started;
 *     its quiet link opens the card on Stress tester → Settings with the final-salary boxes open; Cancel writes nothing;
 *     "It is already being paid", Save: one write (the fact and one entry), the line saying what was put right; the Review
 *     says the pension is being paid, no notice, nothing about it starting; the plan document lists it; every record and the
 *     Decision settings byte for byte as planted
 *   - Sam: the State Pension forecast put right; the card's line and the plan document's list say the new figure
 *   - Pat: the lump sum moved a year; the card's line says the new year
 * Each page's text is saved to FACTS_TEXT_DIR when it is set, to be read by a person. No sideways scroll. Firebase is never
 * reached (`outside: 'block'`).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-14T09:00:00.000Z';
const OUT = process.env.FACTS_TEXT_DIR || null;
const read = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
const planOf = (name, id) => ({ ...read(name), id, isActive: true });
const stored = async (page, id) => (await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), GUEST_KEY)).find((p) => p.id === id);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };
const wide = (page) => page.viewportSize().width >= 900;

async function save(page, name, locator) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  const text = await (locator || page.locator('body')).innerText();
  writeFileSync(join(OUT, name + '-' + page.viewportSize().width + '.txt'), text);
}

async function plant(page, plan, place) {
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: plan.id, place, back: '#/plans', at: NOW });
  expect(request).not.toBeNull();
  await page.evaluate(([k, text, rk, req]) => { sessionStorage.setItem(k, text); sessionStorage.setItem(rk, req); }, [GUEST_KEY, JSON.stringify([plan]), OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
const toReview = async (page) => {
  await (wide(page) ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
  await expect(page.locator('#reviewBody [data-rv="where"]')).toBeVisible({ timeout: 60_000 * CI_FACTOR });
};
const toDocument = async (page) => {
  await page.evaluate(() => { window.switchToTab('decision'); document.querySelector('.sub-tab[data-decisiontab="plandoc"]').click(); });
  await expect(page.locator('.pd-where')).toBeVisible({ timeout: 60_000 * CI_FACTOR });
};
const kept = (p) => JSON.stringify({ h: p.decisionTool.history, t: p.decisionTool.taxYears, d: p.decisionTool.settings, r: p.decisionTool.planOfRecord, doc: p.planDocument, s: p.strategy });

test.describe('Facts put right on a locked plan, without unlocking', () => {
  test('Jo, then Sam, then Pat: each fact one logged write, the records untouched', async ({ page }) => {
    test.setTimeout(480_000);
    await page.clock.setFixedTime(new Date(NOW));

    await test.step('Jo: the Review\'s notice and its link', async () => {
      await plant(page, planOf('facts-jo-final-salary', 'FactsJo01'), 'settings');
      const card = page.locator('#ssFactCard');
      await expect(card).toBeVisible({ timeout: 45_000 * CI_FACTOR });
      await expect(card).toContainText('Facts you can put right without unlocking');
      await expect(card.locator('[data-fact-line="finalSalary"]')).toHaveText('£4,080 a year before tax, starting at 64 (2027/28), rising with prices up to 5%');
      await save(page, 'jo-settings-before');
      await noSideways(page);
      await toReview(page);
      const where = page.locator('#reviewBody [data-rv-fact-notice]');
      await expect(where).toContainText('Your records count £340 a month of other income, but your plan says none starts until April 2027. If a pension is already being paid, you can put that right.');
      await save(page, 'jo-review-before', page.locator('#reviewBody'));
      await noSideways(page);
      await where.locator('[data-fact-link]').click();
      await expect(card.locator('[data-fact-form="finalSalary"]')).toBeVisible();
    });

    const planted = await stored(page, 'FactsJo01');
    await test.step('Jo: Cancel writes nothing; "It is already being paid", Save: one write', async () => {
      const card = page.locator('#ssFactCard');
      await card.getByRole('button', { name: 'Cancel' }).click();
      await expect(card.locator('[data-fact-form]')).toHaveCount(0);
      expect(JSON.stringify(await stored(page, 'FactsJo01'))).toBe(JSON.stringify(planted));
      await card.locator('[data-fact-row="finalSalary"]').getByRole('button', { name: 'Put this right' }).click();
      await save(page, 'jo-form', card);
      await card.getByLabel('It is already being paid').check();
      await card.getByRole('button', { name: 'Save' }).click();
      await expect(card.locator('[data-fact-saved]')).toHaveText('Put right on 14 December 2026: Final-salary pension: was £4,080 a year before tax, starting at 64 (2027/28), rising with prices up to 5%; now £4,080 a year before tax, being paid, rising with prices up to 5%.', { timeout: 30_000 * CI_FACTOR });
      await expect(card.locator('[data-fact-line="finalSalary"]')).toHaveText('£4,080 a year before tax, being paid, rising with prices up to 5%');
      const s = await stored(page, 'FactsJo01');
      expect(s.factLog).toHaveLength(1);
      expect(s.factLog[0].kind).toBe('finalSalary');
      expect(s.stressTool.settings.dbInPayment).toBe(true);
      expect(kept(s)).toBe(kept(planted));
      await save(page, 'jo-settings-after');
    });

    await test.step('Jo: the Review says it is being paid; the plan document lists it', async () => {
      await toReview(page);
      const body = page.locator('#reviewBody');
      await expect(body.locator('[data-rv-fs-paid]')).toContainText('Your final-salary pension is being paid: £4,080 a year before tax, as entered.');
      await expect(body.locator('[data-rv-fact-notice]')).toHaveCount(0);
      expect(await body.innerText()).not.toMatch(/final-salary pension (starts|starting)/i);
      await save(page, 'jo-review-after', body);
      await toDocument(page);
      await expect(page.locator('[data-fact-list]')).toContainText('Put right since this was written');
      await expect(page.locator('[data-fact-list]')).toContainText('14 December 2026');
      await save(page, 'jo-document-after');
      await noSideways(page);
    });

    await test.step('Sam: the State Pension forecast', async () => {
      await plant(page, planOf('facts-sam-state-pension', 'FactsSam02'), 'settings');
      const before = await stored(page, 'FactsSam02');
      const card = page.locator('#ssFactCard');
      await expect(card.locator('[data-fact-line="statePension"]')).toHaveText('£10,686 a year from 9 October 2030', { timeout: 45_000 * CI_FACTOR });
      await card.locator('[data-fact-row="statePension"]').getByRole('button', { name: 'Put this right' }).click();
      await save(page, 'sam-form', card);
      await card.locator('#fcSpWeekly').fill('221.80');
      await card.getByRole('button', { name: 'Save' }).click();
      await expect(card.locator('[data-fact-saved]')).toHaveText('Put right on 14 December 2026: State Pension: was £10,686 a year from 9 October 2030; now £11,534 a year from 9 October 2030.', { timeout: 30_000 * CI_FACTOR });
      const s = await stored(page, 'FactsSam02');
      expect(s.factLog).toHaveLength(1);
      expect(s.stressTool.settings.spWeeklyAmount).toBe(221.8);
      expect(kept(s)).toBe(kept(before));
      await save(page, 'sam-settings-after');
      await toReview(page);
      await save(page, 'sam-review-after', page.locator('#reviewBody'));
      await toDocument(page);
      await expect(page.locator('[data-fact-list]')).toContainText('now £11,534 a year from 9 October 2030');
      await save(page, 'sam-document-after');
      await noSideways(page);
    });

    await test.step('Pat: the lump sum a year later', async () => {
      await plant(page, planOf('facts-pat-lump-sum', 'FactsPat03'), 'settings');
      const before = await stored(page, 'FactsPat03');
      const card = page.locator('#ssFactCard');
      await expect(card.locator('[data-fact-line="lumpSums"]')).toHaveText('£36,000 (Inheritance) in 2027/28, into ISAs and savings', { timeout: 45_000 * CI_FACTOR });
      await toReview(page);
      await save(page, 'pat-review-before', page.locator('#reviewBody'));
      await page.locator('#reviewBody [data-fact-link="lumpSums"]').first().click();
      await expect(card.locator('[data-fact-form="lumpSums"]')).toBeVisible();
      await save(page, 'pat-form', card);
      await card.locator('#fcLumpYear0').selectOption('2');
      await card.getByRole('button', { name: 'Save' }).click();
      await expect(card.locator('[data-fact-saved]')).toHaveText('Put right on 14 December 2026: Money expected later: was £36,000 (Inheritance) in 2027/28, into ISAs and savings; now £36,000 (Inheritance) in 2028/29, into ISAs and savings.', { timeout: 30_000 * CI_FACTOR });
      const s = await stored(page, 'FactsPat03');
      expect(s.factLog).toHaveLength(1);
      expect(s.stressTool.settings.windfalls[0].year).toBe(2);
      expect(kept(s)).toBe(kept(before));
      await save(page, 'pat-settings-after');
      await toReview(page);
      await save(page, 'pat-review-after', page.locator('#reviewBody'));
      await noSideways(page);
    });
  });
});
