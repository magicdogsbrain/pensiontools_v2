/**
 * The routes people take in the planner, as presses and typing on the page. Nothing here reads the app's code: the
 * addresses come from e2e/helpers/paths.js and every step is a click or a key, by the page's own test ids.
 *
 * (The brief asks this file to wrap e2e/signed-in/journeys.js. It does its own steps instead: journeys.js loads the
 * browser tests' helper, which loads the engine in Node, and nothing under e2e/scenarios/ may reach the engine.)
 */
import { expect } from '@playwright/test';
import { CLASSIC_PATH, atClassic } from '../helpers/paths.js';
import { PAGES } from './facts.js';

export const PROD = `http://127.0.0.1:${Number(process.env.E2E_PORT_PROD || 4173)}`;
/** The default "today" of a scenario: 16 November 2026, mid-morning in London. */
export const TODAY = '2026-11-16T10:00:00.000Z';

/** The clock fixed at `when` (timers keep running), before anything is opened. */
export async function at(page, when = TODAY) { await page.clock.setFixedTime(new Date(when)); }

// ---- the full view --------------------------------------------------------------------------------------------------

/** Opens the full view and waits for its tabs. */
export async function openFull(page) {
  await page.goto(PROD + CLASSIC_PATH);
  await expect.poll(async () => (await page.locator('.tab[data-tab="stress"]').isVisible()) || (await page.locator('#mobileTabBar [data-mtab="stress"]').isVisible()), { timeout: 45_000 }).toBe(true);
}

/**
 * The once-only "What's new" pop-up, closed as a person closes it ("Got it"). It opens for a new account on its next
 * visit; until it is closed nothing under it can be pressed.
 */
export async function closeNews(page) {
  const news = page.locator('[role="dialog"][aria-label="What\'s new"]');
  if (await news.isVisible().catch(() => false)) await news.getByRole('button', { name: 'Got it' }).click();
}

/**
 * A page of the full view: its tab, then its sub-tab. Opens the full view first when it is not open. Returns false when
 * the full view does not show that tab for this plan (a stage's tabs only), true when the page is open.
 */
export async function fullPage(page, pageName) {
  const p = PAGES.full[pageName];
  if (!p) throw new Error(`routes.fullPage: no full-view page "${pageName}"`);
  const bar = page.locator('#mobileTabBar');
  if (!atClassic(page.url()) || !(await page.locator('.tab[data-tab="stress"]').isVisible() || await bar.isVisible())) await openFull(page);
  await closeNews(page);
  if (!p.tab) return true;
  const tab = page.locator(`.tab[data-tab="${p.tab}"]`);
  if (await tab.isVisible()) await tab.click();
  else if (await bar.isVisible()) {
    // a phone: the bottom bar, or its "More" sheet; a tab the stage hides is not offered there either
    if (!(await tab.evaluate((b) => b.style.display !== 'none').catch(() => false))) return false;
    const direct = bar.locator(`[data-mtab="${p.tab}"]`);
    if (await direct.isVisible()) await direct.click();
    else {
      await bar.locator('[data-mtab="more"]').click();
      const item = page.locator(`#mobileSheetBody button[data-on-click*="mobileGo('${p.tab}')"]`);
      if (!(await item.isVisible().catch(() => false))) return false;
      await item.click();
    }
  } else return false;
  if (p.sub) {
    const sub = page.locator(`.sub-tab[data-${p.tab}tab="${p.sub}"]`);
    // the tab's panel is drawn a moment after the press; once in a while it is not, and a second press draws it
    const shows = () => expect(sub).toBeVisible({ timeout: 5_000 }).then(() => true, () => false);
    if (!(await shows())) {
      if (await tab.isVisible()) await tab.click();
      if (!(await shows())) return false;
    }
    await sub.click();
  }
  return true;
}

/**
 * A new plan from the full view's own wizard (7.12.0): the ages typed, "Already retired" ticked or not, Next, then one of the
 * first stops (`start`: 'start-stress', 'start-accumulation', …). Opens the full view first; for an account with plans,
 * the plan menu's "+ New Plan" (the menu opened as its button does).
 */
export async function fullWizard(page, { age, retired = false, retireAge, start }) {
  // (7.13.0) the planner is at the site's root, so every address starts with its path: the page itself is asked
  if (!atClassic(page.url())) await page.goto(PROD + CLASSIC_PATH);
  await closeNews(page);
  const wiz = page.locator('#setupWizard');
  // a new account opens on the wizard; one with plans opens on its plan
  await expect.poll(async () => (await wiz.locator('#wizCurrentAge').isVisible().catch(() => false)) || (await page.locator('#mainApp:not(.hidden)').isVisible().catch(() => false)), { timeout: 45_000 }).toBe(true);
  if (!(await wiz.locator('#wizCurrentAge').isVisible().catch(() => false))) {
    await page.locator('#scenarioDropdown').evaluate((d) => d.classList.add('open'));
    await page.locator('#scenarioNewBtn').click();
  }
  await expect(wiz.locator('#wizCurrentAge')).toBeVisible({ timeout: 45_000 });
  await wiz.locator('#wizCurrentAge').fill(String(age));
  if (retired) await wiz.locator('#wizRetired').check();
  await wiz.locator('#wizRetireAge').fill(String(retireAge));
  await wiz.getByRole('button', { name: 'Next' }).click();
  await wiz.locator(`[data-action="${start}"]`).click();
  await expect(page.locator('#mainApp:not(.hidden)')).toBeVisible({ timeout: 45_000 });
  await closeNews(page);
}

/** Types into a box of the full view as a person does, and leaves it with Tab. */
export async function typeBox(page, selector, text) {
  const box = page.locator(selector).first();
  await box.click();
  await box.fill(String(text));
  await page.keyboard.press('Tab');
}

/** The line by a form's heading reads "Saved" (the full view saves a box as it changes, 7.12.0). */
export async function savedLine(page, testid) {
  return expect(page.getByTestId(testid)).toHaveText('Saved', { timeout: 30_000 }).then(() => true, () => false);
}

// ---- the account ----------------------------------------------------------------------------------------------------

/**
 * The planner's front page > "Sign In", signed in with email and password; done when the planner shows what comes after a
 * sign-in: its main app, its setup wizard (an account with no plans) or the page that brings plans up to date.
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
 * Coming back later: a new browser context (nothing kept from the last visit but the account), the same screen size,
 * its clock at `when`. Returns its page; the caller signs in again.
 */
export async function comeBack(browser, page, when) {
  const ctx = await browser.newContext({
    viewport: page.viewportSize(), locale: 'en-GB', timezoneId: 'Europe/London', colorScheme: 'dark', serviceWorkers: 'block',
    hasTouch: page.viewportSize().width < 500, isMobile: page.viewportSize().width < 500, reducedMotion: 'reduce'
  });
  const later = await ctx.newPage();
  await at(later, when);
  return later;
}
