/**
 * A lock priced from the day it is made, and what you hold said on a locked plan (7.32.0), without an account, on the PUBLISHED
 * build. The clock: 14 December 2026. Kim is made up (tests/helpers/kimLock.js; tests/fixtures/plans/lock-kim-december*.json):
 * the full index-linked gilt ladder, £24,000 a year, her first tax year 2026/27 under way, April to November recorded, what her
 * pension holds said that morning, not locked.
 *
 *   - Kim locks from Stress tester → Settings: not refused; the plan document says what it tested, on what she said she holds
 *     ("Tested on 14 December 2026 for the 4 payments left in 2026/27 and the 27 years after.") and its table says the first row
 *     is part of 2026/27, with what her records show was taken before
 *   - the card "What you hold today" on Settings: what it reads and from where; she says what she holds; one write of the
 *     statement alone, every record, the Decision settings and the plan document byte for byte as before
 *   - the Review's block reads the statement with its day; its link opens the card
 *   - December recorded: the month says the plan pays £2,000 a month, 4 payments in 2026/27, the cash years to 2028/29 — as the
 *     document does
 *   - the same plan with less in the pension, which she says is all in gilts: her plan's ladder costs more than her pension at
 *     her plan's yield, but what she holds is all of it at the day's prices, so the lock is not refused (the lock on what is
 *     held); the document leads with the count on what she held, then the count if she held what her plan holds
 * Each page's text is saved to LOCK_TEXT_DIR when it is set, to be read by a person. No sideways scroll. Firebase is never
 * reached (`outside: 'block'`).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, CLASSIC_PATH, plannerDrawn, CI_FACTOR, plant } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';
import { lockCannotWords } from '../src/ui/lockFromStressUi.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-14T12:00:00.000Z';
const OUT = process.env.LOCK_TEXT_DIR || null;
const read = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
const stored = async (page, id) => (await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), GUEST_KEY)).find((p) => p.id === id);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };
const wide = (page) => page.viewportSize().width >= 900;
const kept = (p) => JSON.stringify({ h: p.decisionTool.history, t: p.decisionTool.taxYears, d: p.decisionTool.settings, r: p.decisionTool.planOfRecord, doc: p.planDocument, a: p.planDocumentArchive, s: p.stressTool, l: p.strategyLog || null, f: p.factLog || null });

async function save(page, name, locator) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  const text = await (locator || page.locator('body')).innerText();
  writeFileSync(join(OUT, name + '-' + page.viewportSize().width + '.txt'), text);
}
async function open(page, id, place) {
  const request = makeRequest({ planId: id, place, back: '#/plans', at: NOW });
  expect(request).not.toBeNull();
  await plant(page, { session: { [OPEN_PLACE_KEY]: request } });
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
async function plantPlan(page, plan, place) {
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify([plan]) } });
  await open(page, plan.id, place);
}
const toReview = async (page) => {
  await (wide(page) ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
  await expect(page.locator('#reviewBody [data-rv="where"]')).toBeVisible({ timeout: 60_000 * CI_FACTOR });
};

const PRICED = 'Tested on 14 December 2026 for the 4 payments left in 2026/27 and the 27 years after.';
const PART_YEAR = 'The first row is part of 2026/27: the 4 months from December 2026 to March 2027. Before then, your records show £16,000 taken from your pension before tax in 2026/27, in the 8 months recorded.';

test.describe('A lock priced from the day it is made; what you hold said on a locked plan', () => {
  test('Kim locks in December; says what she holds; the Review reads it; December recorded agrees with the document', async ({ page }) => {
    test.setTimeout(600_000);
    await page.clock.setFixedTime(new Date(NOW));
    const kim = { ...read('lock-kim-december'), isActive: true };

    await test.step('the lock from Settings: not refused; the document says what it tested', async () => {
      await plantPlan(page, kim, 'about');
      await expect(page.locator('#ssLockBtn')).toBeVisible({ timeout: 45_000 });
      await page.locator('#ssLockBtn').click();
      await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
      await expect(page.locator('.pd-where')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
      await expect(page.locator('[data-priced-day]')).toHaveText(PRICED);
      const body = await page.locator('body').innerText();
      expect(body).toContain(PART_YEAR);
      expect(body).not.toMatch(/cost .* more than its pots/);
      // (the lock on what is held) the card says the plan's ladder as what the plan holds; the document lists that ladder, not an order
      const docText = await page.locator('.card.pd').first().textContent();   // (its sections are folded: their text, not what shows)
      expect(docText).toContain('If you held what your plan holds, every year of your income would be paid by its ladder');
      expect(docText).not.toContain('is bought today');
      expect(docText).not.toContain('every year bought today');
      // its ladder's costs are said on the day they were worked out, at the one yield its schedule uses
      expect(docText).toContain('Cost on 14 December 2026');
      expect(docText).not.toContain('Cost today');
      expect(docText).toContain('Ladder rungs are costed at one yield for every year');
      expect(docText).not.toContain('real spot yield curve');
      await expect(page.locator('[data-held-at-lock-ladder]')).toContainText('Nothing was bought by locking the plan.');
      await save(page, 'kim-document');
      await noSideways(page);
      const s = await stored(page, kim.id);
      expect(s.decisionTool.settings.locked).toBe(true);
      expect(s.planDocument.priced).toEqual({ on: '2026-12-14', taxYear: 2026, from: '2026-12', months: 4, yearsAfter: 27, cadence: 'monthly', taken: { months: 8, amount: 16000 } });
    });

    await test.step('the card on Settings: what it reads, from where; she says what she holds; one write', async () => {
      await open(page, kim.id, 'settings');
      const card = page.locator('#ssHeldCard');
      await expect(card).toBeVisible({ timeout: 45_000 * CI_FACTOR });
      await expect(card).toContainText('What you hold today');
      await expect(card).toContainText('Your pension holds £540,000: cash £22,000, gilts and bonds £518,000, shares £0, other £0.');
      await expect(card).toContainText('From what you said you hold on 14 December 2026.');
      await save(page, 'kim-settings-card', card);
      const before = await stored(page, kim.id);
      await card.locator('[data-testid="heldSay.open"]').click();
      await card.locator('#hsBox_cash').fill('40000');
      await card.locator('#hsBox_bonds').fill('200000');
      await card.locator('#hsBox_shares').fill('300000');
      await card.locator('#hsBox_other').fill('');
      await card.locator('#hsBox_isa').fill('15000');
      await save(page, 'kim-settings-form', card);
      await card.locator('[data-testid="heldSay.save"]').click();
      await expect(card).toContainText('Kept: what you hold on 14 December 2026.', { timeout: 30_000 * CI_FACTOR });
      await expect(card).toContainText('Your pension holds £540,000: cash £40,000, gilts and bonds £200,000, shares £300,000, other £0. ISAs and savings £15,000.');
      const after = await stored(page, kim.id);
      expect(kept(after)).toBe(kept(before));
      const moved = Object.keys({ ...before, ...after }).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).sort();
      expect(moved.filter((k) => k !== 'lastModified')).toEqual(['heldNow']);
      expect(after.heldNow).toMatchObject({ from: 'typed', asOf: '2026-12-14', pension: { shares: 300000, bonds: 200000, cash: 40000, other: 0 }, lastRecord: '2026-11' });
      await expect(card).toContainText('Kept: what you hold on 14 December 2026.');   // still on Settings once every tab is drawn again
      await save(page, 'kim-settings-after', card);
      await noSideways(page);
    });

    await test.step('the Review reads the statement with its day; its link opens the card', async () => {
      await toReview(page);
      const block = page.locator('#reviewBody [data-rv="held"]');
      await expect(block).toContainText('(what you hold is from what you said you hold on 14 December 2026)', { timeout: 120_000 * CI_FACTOR });
      await expect(block.locator('[data-held-link]')).toHaveText('Not right? You can say what you hold.');
      await save(page, 'kim-review', page.locator('#reviewBody'));
      await noSideways(page);
      await block.locator('[data-held-link]').click();
      await expect(page.locator('#ssHeldCard')).toBeVisible({ timeout: 30_000 * CI_FACTOR });
    });

    await test.step('December recorded: what the plan pays agrees with the document', async () => {
      await page.evaluate(() => { window.switchToTab('decision'); document.querySelector('.sub-tab[data-decisiontab="entry"]').click(); });
      await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
      await expect(page.locator('#entryMonth')).toHaveValue('2026-12');
      await page.locator('#entryPlatTotal').fill('540000');
      await page.locator('#entryPlatCash').fill('40000');
      await page.locator('#entryPlatShares').fill('300000');
      await page.locator('#entryPlatOther').fill('');
      await page.locator('#entryIsa').fill('15000');
      await page.locator('#decisionForm button[type="submit"]').click();
      await expect(page.locator('#saveBtn')).toBeEnabled({ timeout: 60_000 * CI_FACTOR });
      const out = page.locator('#decisionOutput');
      await expect(out).toContainText('The plan pays £2,000 a month before tax from your pension (£24,000 a year), £1,810 after tax.');
      await expect(out).toContainText('In 2026/27 that is 4 payments, December 2026 to March 2027: £8,000.');
      await expect(out).toContainText('The plan\'s cash years pay until the ladder\'s first gilt, from 2028/29.');
      await save(page, 'kim-december', out);
      await page.locator('#saveBtn').click();
      await expect(page.locator('#saveStateNote')).toContainText('December 2026 saved', { timeout: 60_000 * CI_FACTOR });
      const s = await stored(page, kim.id);
      const dec = s.decisionTool.history.find((h) => h.date.startsWith('2026-12'));
      expect(dec.sipp).toBe(2000);
      expect(s.planDocument.timeline[0]).toMatchObject({ taxYear: '2026/27', gross: 8000, cashYear: true });
      await noSideways(page);
    });
  });

  test('the same plan with less in the pension, all of it said held in gilts: locked; the document leads with what she held', async ({ page }) => {
    test.setTimeout(300_000);
    await page.clock.setFixedTime(new Date(NOW));
    const short = { ...read('lock-kim-december-short'), isActive: true };
    await plantPlan(page, short, 'about');
    await expect(page.locator('#ssLockBtn')).toBeVisible({ timeout: 45_000 });
    await page.locator('#ssLockBtn').click();
    await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
    await expect(page.locator('.pd-where')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
    // (the lock on what is held) not refused: the refusal's words are not said; the document says what she held, both counts
    await expect(page.getByText('Your plan was not locked.' + ' ' + lockCannotWords({ reason: 'it costs £534,602 — £14,602 more than the pot' }))).toHaveCount(0);
    await expect(page.locator('[data-held-at-lock-count]')).toHaveText('Tested on what you held on 14 December 2026, the plan pays in full for all 28 years, to age 93.');   // (7.44.0) the age worked out from Kim's: 65 in the plan's first tax year
    // the Review's row "If you held what your plan holds": her plan's holdings as it sets them out, with what its ladder costs
    await expect(page.locator('[data-held-at-lock-plan]')).toHaveText('If you held what your plan holds, the plan would pay in full for all 28 years, to age 93; at your plan’s yield its ladder costs £534,602, £14,602 more than the £520,000 it was tested on; you held all of it, at the day’s gilt prices.');
    await expect(page.locator('[data-held-share]')).toHaveText('That is all of your plan’s ladder.');
    await expect(page.locator('[data-priced-day]')).toHaveText(PRICED);
    const body = await page.locator('body').innerText();
    expect(body).not.toMatch(/cost .* more than its pots/);
    await save(page, 'kim-short-locked');
    await noSideways(page);
    const s = await stored(page, short.id);
    expect(s.decisionTool.settings.locked).toBe(true);
    expect(s.planDocument.heldAtLock).toMatchObject({ on: '2026-12-14', byKind: { bonds: 500000, cash: 20000, shares: 0, other: 0 }, ladder: { share: 1, toHoldAll: 0 } });
  });
});
