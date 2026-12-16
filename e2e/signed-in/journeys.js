/**
 * The steps the signed-in journeys share, as a person takes them on the planner's own pages: its front page's "Sign In"
 * (sign-up and the email check are walked in j2a, on the way the guest's plan is kept).
 */
import { expect, PROD, CLASSIC_PATH } from '../helpers/app.js';

/**
 * The planner's front page > "Sign In", the form filled and sent; done when the planner shows what comes after a sign-in:
 * its main app, its setup wizard (an account with no plans) or the page that brings plans up to date.
 */
export async function signIn(page, who) {
  await page.goto(PROD + CLASSIC_PATH);
  await page.locator('#landingSignIn').click();
  await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
  await page.locator('#signinEmail').fill(who.email);
  await page.locator('#signinPassword').fill(who.password);
  await page.locator('#signinForm button[type="submit"]').click();
  await expect(page.locator('#mainApp:not(.hidden), #wizCurrentAge, #upToDateTitle').filter({ visible: true }).first()).toBeVisible({ timeout: 45_000 });
}

/**
 * Waits until the page has stopped changing: nothing busy and the same text for three polls in a row (a copy of the
 * parity gate's own wait, kept here now that the gate has gone). True when it settled, false at the timeout.
 */
export async function waitQuiet(page, { timeout = 90_000, quietPolls = 3 } = {}) {
  await page.evaluate(() => { window.__quietLen = -1; window.__quietCount = 0; }).catch(() => {});
  return page.waitForFunction((need) => {
    const w = window;
    let busy = document.documentElement.hasAttribute('data-busy');
    if (!busy) busy = [...document.querySelectorAll('.spinner, [aria-busy="true"]')].some((el) => !!(el.offsetWidth || el.offsetHeight));
    const len = document.body ? document.body.innerText.length : 0;
    if (busy || len !== w.__quietLen) { w.__quietLen = len; w.__quietCount = 0; return false; }
    w.__quietCount = (w.__quietCount || 0) + 1;
    return w.__quietCount >= need;
  }, quietPolls, { timeout, polling: 250 }).then(() => true, () => false);
}
