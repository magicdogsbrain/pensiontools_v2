/**
 * J2c: signed in, the planner at the site's root arrives SIGNED IN, on the plan the account was last on, and signing out
 * and in again works on its own pages. Since 7.13.0 the planner is the site's root; after 7.32.0 the question pages it once
 * handed over to are retired, and so are the tests of their links into the planner ("Open them in the classic planner",
 * "Change this", "Show everything"), of the choice of view and of the notes the two kept in this browser. What is left
 * (T1, T4, T5, T7) walks the planner alone. Run against the local emulators (e2e/signed-in/emulator.js), at desktop-1440
 * and phone-390.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, CLASSIC_PATH, CLASSIC_TITLE, atClassic } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, settingsOf, plansOf, ALEX } from './emulator.js';
import { VERSION } from '../../src/constants.js';
import { SCHEMA_VERSION } from '../../src/storage/schema.js';

const DRAW_ID = 'AlexDrawPlan1';
const FRESH_ID = 'AlexFreshPlan1';

const fixture = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', name), 'utf8'));

/** A drawing plan with records to the end of June (corpus 04, Buckets, running), as Alex's: July is the month to record. */
function drawingPlan({ yearSetUp = true } = {}) {
  const p = fixture('04-buckets-running.json');
  p.id = DRAW_ID;
  p.planDetails.name = 'Alex’s plan';
  p.isActive = true;
  delete p.household;
  p.decisionTool.history = p.decisionTool.history.filter((h) => h.date < '2026-07');
  if (!yearSetUp) delete p.decisionTool.taxYears['26/27'];
  return p;
}
/** An unlocked plan with nothing recorded (corpus 01), as Alex's second plan. */
function freshPlan() {
  const p = fixture('01-fresh-default.json');
  p.id = FRESH_ID;
  p.planDetails.name = 'Alex’s other plan';
  p.isActive = false;
  return p;
}

/** The classic planner, opened and signed in: its main app, never its landing page or sign-in screen. */
async function classicSignedIn(page) {
  await page.waitForURL((u) => atClassic(u.href));
  await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#landingPage')).toBeHidden();
  await expect(page.locator('#authScreen')).toBeHidden();
  await expect(page.locator('#userEmail')).toHaveText(ALEX.email);
}

test.beforeEach(async ({ watch }) => {
  await clearEmulators();
});

// ---- the planner at the site's root ----------------------------------------------------------------------------------

/** The plan's keys whose values differ between two reads. */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changed = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter((k) => !same(a[k], b[k])).sort();

test.describe('the planner at the site\'s root', () => {
  test('T1: the site\'s root opens the planner signed in, on the plan the account was last on, writing nothing', async ({ page }) => {
    // plans saved in today's format, so the planner's own bringing of an older plan up to date is not what is counted
    const current = (p) => ({ ...p, schemaVersion: SCHEMA_VERSION });
    const uid = await plannerSignedIn(page, [current({ ...drawingPlan(), isActive: false }), current({ ...freshPlan(), isActive: true })], { lastLocation: { planId: DRAW_ID, step: null } });
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s plan', { timeout: 45_000 });
    await expect(page.locator('#nextStepBanner')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => page.evaluate(() => !!window._nextStepDismiss), { timeout: 30_000 }).toBe(true);
    const s0 = await settingsOf(uid);
    const p0 = await plansOf(uid);

    await page.goto(PROD + CLASSIC_PATH);
    await classicSignedIn(page);
    await expect(page).toHaveTitle(CLASSIC_TITLE);
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s plan', { timeout: 45_000 });
    await expect(page.locator('#nextStepBanner')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => page.evaluate(() => !!window._nextStepDismiss), { timeout: 30_000 }).toBe(true);
    // nothing written by opening the root again: the planner's own stage record, and nothing else
    expect(await settingsOf(uid)).toEqual(s0);
    const p1 = await plansOf(uid);
    expect(p1.map((p) => p.id).sort()).toEqual(p0.map((p) => p.id).sort());
    for (const before of p0) {
      const after = p1.find((p) => p.id === before.id);
      expect(changed(before, after).filter((k) => k !== 'journey'), before.id).toEqual([]);
    }
  });

  test('T4: signing out in the planner shows its sign-in screen; then the root opens the planner\'s landing page', async ({ page }) => {
    await plannerSignedIn(page, [drawingPlan()]);
    // the header's Sign Out (on a phone it is behind the menu, whose "Sign out" presses this same button)
    await page.evaluate(() => document.getElementById('logoutBtn').click());
    await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#mainApp')).toBeHidden();

    // signed out, the root is the planner's landing page, never its main app
    await page.goto(PROD + CLASSIC_PATH);
    await expect(page.getByRole('button', { name: /Create Free Account/ }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#mainApp')).toBeHidden();
  });

  test('T5: the planner opens the plan this window last opened; its plan menu switches, and deleting the open plan opens the other', async ({ page }) => {
    const uid = await plannerSignedIn(page, [drawingPlan(), freshPlan()]);
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s plan', { timeout: 45_000 });
    // the plan menu (on a phone, "Switch plan" in the menu presses the same button)
    await page.evaluate(() => document.getElementById('scenarioActiveBtn').click());
    await page.locator(`.scenario-dropdown-item[data-scenario-id="${FRESH_ID}"] .scenario-item-name`).dispatchEvent('click');
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s other plan', { timeout: 45_000 });

    await page.goto(PROD + CLASSIC_PATH);
    await classicSignedIn(page);
    await expect(page.locator('#openPlaceNote')).toHaveCount(0);
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s other plan', { timeout: 45_000 });

    await page.evaluate(() => document.getElementById('scenarioActiveBtn').click());
    await page.locator(`.scenario-dropdown-item[data-scenario-id="${DRAW_ID}"] .scenario-item-name`).dispatchEvent('click');
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s plan', { timeout: 45_000 });

    // deleting the open plan from the same menu opens the other, with no reload
    await page.evaluate(() => document.getElementById('scenarioActiveBtn').click());
    await page.locator(`.scenario-delete-btn[data-id="${DRAW_ID}"]`).dispatchEvent('click');
    await page.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(page.locator('#scenarioActiveName')).toHaveText('Alex’s other plan', { timeout: 45_000 });
    await expect.poll(async () => (await plansOf(uid)).map((p) => p.id), { timeout: 15_000 }).toEqual([FRESH_ID]);
  });

  test('T7: signing out and in again in the planner opens it signed in at the site\'s root', async ({ page }) => {
    await plannerSignedIn(page, [drawingPlan()]);
    // the header's Sign Out (as the hour-idle sign-out does): the planner asks for a sign-in
    await page.evaluate(() => document.getElementById('logoutBtn').click());
    await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
    await classicSignIn(page);
    await page.goto(PROD + CLASSIC_PATH);
    await classicSignedIn(page);
    await expect(page.locator('#openPlaceNote')).toHaveCount(0);
  });
});

/**
 * (7.13.0) Alex's account, with the plans and settings given, signed in on the planner's own sign-in screen at the site's
 * root (`?signin=1`): on to its main app.
 */
async function plannerSignedIn(page, plans, settings = {}) {
  const { uid } = await makeAccount(ALEX);
  for (const p of plans) await putPlan(uid, p, { now: FIXED_NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, ...settings });
  await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.goto(PROD + CLASSIC_PATH + '?signin=1');
  await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
  await classicSignIn(page);
  return uid;
}

/** The full view's own sign-in screen, as Alex: on to its main app. */
async function classicSignIn(page) {
  await page.locator('#signinEmail').fill(ALEX.email);
  await page.locator('#signinPassword').fill(ALEX.password);
  await page.locator('#signinForm button[type="submit"]').click();
  await classicSignedIn(page);
}
