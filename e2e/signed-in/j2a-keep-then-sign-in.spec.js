/**
 * J2a: an answer kept without an account, then an account — the plan is in the account and the planner opens on it. On the
 * planner's own pages: its front page's quick question "How much should I be paying in?", "Open my plan", and then
 *   - "Carry on without an account" → the plan kept in this window → the guest banner's "Create a free account and keep
 *     this work" → a NEW account (email confirmed) → "Yes, bring it in" → the plan in the account, none left in the window;
 *   - the same, with "I have an account — sign in and keep it" to an EXISTING account;
 *   - "Sign in or make an account" before keeping → signed in → "Save as a new plan" → the plan in the account.
 * (Until 7.32.0 these walked the retired question pages' keep panel and "Your account".) Run against the local emulators,
 * at desktop-1440 and phone-390; the accounts and figures are fictional.
 */
import { test, expect, PROD, CLASSIC_PATH } from '../helpers/app.js';
import { clearEmulators, confirmEmail, makeAccount, putSettings, plansOf, uidOf, ALEX, SAM } from './emulator.js';
import { VERSION } from '../../src/constants.js';

test.beforeEach(async () => { await clearEmulators(); });

/** What Sam types into the quick question (made up): 40, £50,000, stop at 65, £2,000 a month, £500 a month going in. */
const TYPED = { age: '40', pot: '50000', stopAge: '65', spend: '2000', payIn: '500' };
const NAME = 'Sam’s saving plan';
const GUEST_KEY = 'pt_guest_scenarios';

/** The front page's quick question answered, "Open my plan" pressed: the page reloads on #new-plan and asks. */
async function openMyPlan(page) {
  await page.goto(PROD + CLASSIC_PATH);
  await page.locator('#landingPage [data-quick="payIn"]').click();
  const box = page.locator('#quickQuestionOverlay');
  await expect(box).toBeVisible({ timeout: 30_000 });
  for (const [id, v] of Object.entries(TYPED)) await box.locator('#qq-' + id).fill(v);
  await box.getByTestId('qq-work').click();
  await expect(box.locator('#qqOpen')).toBeVisible({ timeout: 120_000 });
  await box.locator('#qqOpen').click();
  await expect(page.getByRole('button', { name: 'Carry on without an account' })).toBeVisible({ timeout: 60_000 });
}

/** The confirm step: the plan's name typed, "Save as a new plan"; the planner opens. */
async function saveAsNewPlan(page) {
  const save = page.getByRole('button', { name: 'Save as a new plan' });
  await expect(save).toBeVisible({ timeout: 30_000 });
  await page.locator('input[type="text"]').filter({ visible: true }).last().fill(NAME);
  await save.click();
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#scenarioActiveName')).toHaveText(NAME, { timeout: 45_000 });
}

/** Kept in this window without an account: the plan in the window's own store, the guest banner showing. */
async function keptAsGuest(page) {
  await openMyPlan(page);
  await page.getByRole('button', { name: 'Carry on without an account' }).click();
  await saveAsNewPlan(page);
  await expect(page.locator('#guestBanner')).toBeVisible();
  const kept = await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) || '[]'), GUEST_KEY);
  expect(kept.map((p) => p.planDetails && p.planDetails.name)).toContain(NAME);
}

/** After the sign-in: "Bring in what you built as a guest?" answered yes; the plan in the account, none left in the window. */
async function broughtIn(page, uid) {
  await page.getByRole('button', { name: 'Yes, bring it in' }).click();
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await expect.poll(async () => (await plansOf(uid)).map((p) => p.planDetails.name), { timeout: 30_000 }).toContain(NAME + ' (from guest)');
  await expect(page.locator('#scenarioActiveName')).toHaveText(NAME + ' (from guest)', { timeout: 45_000 });
  await expect(page.locator('#userEmail')).toHaveText(/@/);   // signed in (the header line, hidden on a phone's width)
  expect(await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) || '[]'), GUEST_KEY)).toEqual([]);
}

test('kept without an account, then a new account: the plan brought into the account, the planner on it', async ({ page }) => {
  test.setTimeout(240_000);
  await keptAsGuest(page);
  await page.locator('#guestBanner').getByRole('button', { name: 'Create a free account and keep this work' }).click();
  await expect(page.locator('#signupForm')).toBeVisible({ timeout: 30_000 });
  await page.locator('#signupName').fill('Alex');
  await page.locator('#signupEmail').fill(ALEX.email);
  await page.locator('#signupPassword').fill(ALEX.password);
  await page.locator('#signupForm button[type="submit"]').click();
  // the planner's own email check: the link (the emulator's), then "I've verified — continue"
  await expect(page.locator('#verifiedContinueBtn')).toBeVisible({ timeout: 30_000 });
  // the page shows this step as soon as the account exists; its email is sent a moment after, so ask until it is there
  await expect.poll(async () => { try { await confirmEmail(ALEX.email); return true; } catch { return false; } }, { timeout: 20_000 }).toBe(true);
  await page.locator('#verifiedContinueBtn').click();
  await broughtIn(page, await uidOf(ALEX.email));
});

test('kept without an account, then signing in to an existing account: the plan brought in', async ({ page }) => {
  test.setTimeout(240_000);
  const { uid } = await makeAccount(SAM);
  await putSettings(uid, { lastSeenVersion: VERSION });
  await keptAsGuest(page);
  await page.locator('#guestBanner').getByRole('button', { name: 'I have an account — sign in and keep it' }).click();
  await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
  await page.locator('#signinEmail').fill(SAM.email);
  await page.locator('#signinPassword').fill(SAM.password);
  await page.locator('#signinForm button[type="submit"]').click();
  await broughtIn(page, uid);
});

test('"Sign in or make an account" before keeping: signed in, "Save as a new plan" keeps it in the account', async ({ page }) => {
  test.setTimeout(240_000);
  const { uid } = await makeAccount(SAM);
  await putSettings(uid, { lastSeenVersion: VERSION });
  await openMyPlan(page);
  await page.getByRole('button', { name: 'Sign in or make an account' }).click();
  await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
  await page.locator('#signinEmail').fill(SAM.email);
  await page.locator('#signinPassword').fill(SAM.password);
  await page.locator('#signinForm button[type="submit"]').click();
  await saveAsNewPlan(page);
  await expect.poll(async () => (await plansOf(uid)).map((p) => p.planDetails.name), { timeout: 30_000 }).toEqual([NAME]);
  await expect(page.locator('#guestBanner')).toBeHidden();
});
