/**
 * 7.27.0, without an account, on the PUBLISHED build, at the corpus's clock (30 September 2026). A made-up plan kept in this
 * window: Jo stopped work, draws, and is on the gilt ladder with rotation; the plan is locked from the Stress settings.
 *
 *   - Month by month: the platform view asks the shares too (empty by default); cash and shares over the total are refused
 *     beside the boxes and nothing is saved; with shares typed, the gilts are the rest, the month pays the plan's sum, and when
 *     the cash is less than the plan sets aside both figures are said
 *   - History, the Review and Moving read the same figures: the Review shows what Jo holds beside what the plan holds today
 *     and says its figures are worked out on what the plan holds; Moving says the mix today is what Jo holds
 *   - unlocked and locked again on Pots & Valves: the lock starts from the figures recorded, from that record
 *   - with shares left empty: none of it shows
 * No sideways scroll. Firebase is never reached (`outside: 'block'`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, V7_PATH, CLASSIC_PATH, plannerDrawn, CI_FACTOR } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const ID = 'JoLadder727';
const read = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));

/** Jo: stopped, drawing, on the gilt ladder with rotation; not locked yet, nothing recorded, 2026/27 set up. */
function jo() {
  const p = read('13-stopped-drawing-since');
  p.id = ID;
  p.name = 'Jo';
  p.planDetails.name = 'Jo’s plan';
  p.isActive = true;
  p.stressTool.settings.strategyId = 'gilt-rotation';
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy;
  delete p.decisionTool.planOfRecord; delete p.planDocument; delete p.journey; delete p.strategy;
  p.decisionTool.history = [];
  delete p.holdings; delete p.heldNow;
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  return p;
}
const storedPlan = (page) => page.evaluate(([k, id]) => JSON.parse(sessionStorage.getItem(k)).find((p) => p.id === id), [GUEST_KEY, ID]);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };

async function openPlanner(page, place) {
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  const request = makeRequest({ planId: ID, place, back: '#/plans', at: FIXED_NOW });
  expect(request).not.toBeNull();
  await page.evaluate(([rk, req]) => { sessionStorage.setItem(rk, req); }, [OPEN_PLACE_KEY, request]);
  await page.goto(PROD + CLASSIC_PATH);
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await plannerDrawn(page);
}
async function plantAndLock(page) {
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.goto(PROD + V7_PATH + '#/');
  await expect(page.locator('#app [data-screen]')).toBeVisible();
  await page.evaluate(([k, text]) => { sessionStorage.setItem(k, text); }, [GUEST_KEY, JSON.stringify([jo()])]);
  await openPlanner(page, 'about');
  await expect(page.locator('#ssLockBtn')).toBeVisible({ timeout: 45_000 });
  await page.locator('#ssLockBtn').click();
  await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
  await expect(page.locator('.pd-where')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
  expect((await storedPlan(page)).decisionTool.settings.locked).toBe(true);
}
async function toEntry(page) {
  await page.evaluate(() => document.querySelector('.sub-tab[data-decisiontab="entry"]').click());
  await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#entryMonth')).toHaveValue('2026-09');
}
async function calculateAndSave(page) {
  await page.locator('#decisionForm button[type="submit"]').click();
  await expect(page.locator('#saveBtn')).toBeEnabled({ timeout: 60_000 * CI_FACTOR });
  await page.locator('#saveBtn').click();
  await expect(page.locator('#saveStateNote')).toContainText('September 2026 saved', { timeout: 60_000 * CI_FACTOR });
}
const toReview = async (page) => {
  const wide = page.viewportSize().width >= 900;
  await (wide ? page.locator('nav.tabs .tab[data-tab="review"]') : page.locator('#mobileTabBar [data-mtab="review"]')).click();
};
const HELD_HEAD = 'What you hold differs from what your plan holds today';
const PLAN_SENTENCE = 'The chance and the figures on this page are worked out on what your plan holds, not on what you hold.';
// (7.32.0) a gilt ladder plan with a dated record by kind is tested on what is held, and the page says so
const HELD_SENTENCE = 'The rest of this page is worked out on what you hold.';
const MOVING_LINE = 'The mix today above is what you hold, which differs from what your plan holds today';

test.describe('7.27.0: a gilt ladder plan can say what it holds, without an account', () => {
  test('Jo records shares: History, the Review, Moving and a lock on Pots & Valves read the same figures', async ({ page }) => {
    test.setTimeout(480_000);
    await plantAndLock(page);

    await test.step('Month by month: the shares box, the refusal beside the boxes, then the month with shares', async () => {
      await toEntry(page);
      await expect(page.locator('#entryPlatShares')).toBeVisible();
      await expect(page.locator('#entryPlatShares')).toHaveValue('');
      await expect(page.locator('#entryPlatOther')).toBeVisible();
      await expect(page.locator('#entryPlatOther')).toHaveValue('');
      await expect(page.locator('#entryPlatform')).toContainText('The gilts are the rest');
      await page.locator('#entryPlatTotal').fill('430000');
      await page.locator('#entryPlatCash').fill('300000');
      await page.locator('#entryPlatShares').fill('150000');
      await page.locator('#entryIsa').fill('15000');
      await page.locator('#decisionForm button[type="submit"]').click();
      await expect(page.locator('#entryPlatProblem')).toHaveText('Your cash, shares and other holdings come to more than the pension total. Nothing is worked out or saved until the figures add up: check them.');
      expect((await storedPlan(page)).decisionTool.history).toEqual([]);
      await page.locator('#entryPlatCash').fill('20000');
      await calculateAndSave(page);
      await expect(page.locator('#entryPlatProblem')).toHaveText('');
      const rec = (await storedPlan(page)).decisionTool.history.find((h) => h.date === '2026-09');
      expect({ equity: rec.equity, bond: rec.bond, cash: rec.cash, total: rec.total }).toEqual({ equity: 150000, bond: 260000, cash: 20000, total: 430000 });
      expect(rec.byClass).toMatchObject({ shares: 150000, bonds: 260000, cash: 20000, other: 0 });
      expect(rec.strategyNote).toMatch(/Your plan pays the next (\d+ months|month) from cash it sets aside: £[\d,]+\. You hold £20,000 in cash and £150,000 in shares\./);
      expect(rec.strategyNote).not.toMatch(/should/i);
      await noSideways(page);
    });

    await test.step('History: the saved month holds the same figures', async () => {
      await page.evaluate(() => document.querySelector('.sub-tab[data-decisiontab="history"]').click());
      const detail = page.locator('#historyDetail');
      await expect(detail).toContainText('£150,000', { timeout: 45_000 });
      await expect(detail).toContainText('£260,000');
      await expect(detail).toContainText('£20,000');
      await noSideways(page);
    });

    await test.step('the Review: what Jo holds beside what the plan holds today, and the sentence under it', async () => {
      await toReview(page);
      const body = page.locator('#reviewBody');
      await expect(body).toContainText(HELD_HEAD, { timeout: 60_000 * CI_FACTOR });
      await expect(body).toContainText('from your record for September 2026');
      await expect(body).toContainText(HELD_SENTENCE);
      await expect(body).not.toContainText(PLAN_SENTENCE);
      const block = body.locator('[data-rv="held"]');
      await expect(block).toContainText('£150,000');
      await expect(block).toContainText('£260,000');
      await expect(block).toContainText('£20,000');
      expect(await body.innerText()).not.toMatch(/you should|run-up|undefined|NaN/i);
      await noSideways(page);
    });

    await test.step('Moving: the mix today is what Jo holds', async () => {
      await openPlanner(page, 'move');
      const tp = page.locator('#transitionPage');
      await expect(tp).toContainText(MOVING_LINE, { timeout: 120_000 * CI_FACTOR });
      await expect(tp).toContainText('150,000');
      await noSideways(page);
    });

    await test.step('unlocked, then locked again on Pots & Valves: the lock starts from the recorded figures', async () => {
      await page.goto(PROD + V7_PATH + '#/plan/' + ID + '/plan');
      await page.getByTestId('plan.plan.unlock').click();
      await page.getByTestId('plan.plan.unlockConfirm.yes').click();
      await expect(page.getByTestId('plan.plan.toast')).toContainText('Unlocked.', { timeout: 30_000 });
      // the way of drawing changed in the stored plan, as the way's own page saves it on an unlocked plan
      await page.evaluate(([k, id]) => {
        const all = JSON.parse(sessionStorage.getItem(k));
        const p = all.find((x) => x.id === id);
        p.stressTool.settings.strategyId = 'pots-and-valves';
        if (p.strategy) p.strategy = { ...p.strategy, id: 'pots-and-valves' };
        sessionStorage.setItem(k, JSON.stringify(all));
      }, [GUEST_KEY, ID]);
      await openPlanner(page, 'about');
      await page.locator('#ssLockBtn').click();
      await page.getByRole('button', { name: 'Lock the plan', exact: true }).click();
      await expect(page.locator('.pd-where')).toBeVisible({ timeout: 120_000 * CI_FACTOR });
      const s = await storedPlan(page);
      expect(s.decisionTool.settings.locked).toBe(true);
      expect({ e: s.stressTool.settings.equityMin, b: s.stressTool.settings.bondMin, c: s.stressTool.settings.cashTarget }).toEqual({ e: 150000, b: 260000, c: 20000 });
      await openPlanner(page, 'test');
      // (7.29.0) a plan drawing is tested from today: the same figures, from the September record, said once in the shared words
      await expect(page.locator('#mcStartSummary')).toContainText('Tested from today’s figures: the pension from your record for September 2026', { timeout: 45_000 * CI_FACTOR });
      await expect(page.locator('#mcStartSummary')).toContainText('Starting balances are from your record for September 2026, split as your Settings are: Equity £150,000 · Bond £260,000 · Cash £20,000.');
      await noSideways(page);
    });
  });

  test('shares left empty: the month as before, and nothing of it shows', async ({ page }) => {
    test.setTimeout(360_000);
    await plantAndLock(page);
    await toEntry(page);
    await page.locator('#entryPlatTotal').fill('430000');
    await page.locator('#entryPlatCash').fill('60000');
    await page.locator('#entryIsa').fill('15000');
    await calculateAndSave(page);
    const rec = (await storedPlan(page)).decisionTool.history.find((h) => h.date === '2026-09');
    expect({ equity: rec.equity, bond: rec.bond, cash: rec.cash }).toEqual({ equity: 0, bond: 370000, cash: 60000 });
    expect(rec.strategyNote || '').not.toContain('You hold');
    await toReview(page);
    const body = page.locator('#reviewBody');
    await expect(body).toContainText('Where you are now', { timeout: 60_000 * CI_FACTOR });
    await expect(body).not.toContainText(HELD_HEAD);
    await expect(body).not.toContainText(PLAN_SENTENCE);
    await expect(body).not.toContainText(HELD_SENTENCE);
    await openPlanner(page, 'move');
    const tp = page.locator('#transitionPage');
    await expect(tp).toContainText('Your plan pays from a ladder', { timeout: 120_000 * CI_FACTOR });
    await expect(tp).not.toContainText(MOVING_LINE);
    await noSideways(page);
  });

  // Selecting a number box's figure when the cursor enters it must not take the cursor back from a box entered since: it did,
  // so two boxes entered before the page had dealt with the first passed the cursor between them without end, and a figure
  // typed next could land in the wrong box.
  test('the cursor stays in the number box entered last, however quickly two are entered', async ({ page }) => {
    test.setTimeout(240_000);
    await plantAndLock(page);
    await toEntry(page);
    await expect(page.locator('#entryPlatCash')).toBeVisible();
    // watched over the page's next frames (no wait for a length of time): it stops at once if the cursor moves a third time
    const seen = await page.evaluate(() => new Promise((done) => {
      let moves = 0, frames = 0; const count = () => { moves++; };
      const a = document.getElementById('entryPlatTotal'), b = document.getElementById('entryPlatCash');
      a.addEventListener('focus', count); b.addEventListener('focus', count);
      a.focus(); b.focus();   // both in one step, before the page has done anything about the first
      const look = () => {
        if (++frames < 20 && moves <= 2) { requestAnimationFrame(look); return; }
        a.removeEventListener('focus', count); b.removeEventListener('focus', count);
        done({ moves, cursorIn: document.activeElement.id });
      };
      requestAnimationFrame(look);
    }));
    expect(seen).toEqual({ moves: 2, cursorIn: 'entryPlatCash' });
  });
});
