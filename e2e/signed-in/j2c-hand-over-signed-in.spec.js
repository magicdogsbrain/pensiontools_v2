/**
 * J2c (research/v7/after-7.md §2): signed in, every way from the new app to the classic planner arrives SIGNED IN — never
 * on its landing page or its sign-in screen:
 *   - Month by month's "Open them in the classic planner" (what is still only there until 7.3.0: the months against the plan,
 *     the spreadsheets): the classic planner on that plan's records by tax year. Since 7.2.0 "Record {month}" and
 *     "Set up {year}" stay in the new app (Month by month is its own; e2e/signed-in/j3-month-by-month.spec.js), and the
 *     second test here says so;
 *   - "Change this" on an unlocked plan: its settings, on that plan;
 *   - the header's "Show everything": the full view, signed in; on a plan page, THAT plan (7.3.2).
 * Before 7.1.0 the new app kept its sign-in under a Firebase app of its own name, which the classic planner never reads:
 * every one of these opened the classic planner as if nobody were signed in (the first test here failed so on 7.0.0).
 * 7.13.0: the planner is the site's root and there are no views to choose between; T1, T4, T5 and T7 now walk the planner
 * alone (signed in on its own sign-in screen), T2 and T7b went with the choice of view. Before that, (7.11.0) the full view as the usual view: chosen on Your account, the site's root opens it before anything is
 * drawn, "Back to the simple view" stays, a sign-out in either view leaves the root on the front door, and signing in again
 * in the full view brings the choice back (T1–T7 below). Since 7.11.1 the full view is the usual view for anyone signed in
 * who has not chosen the simple view, with nothing written to the account (T2, T7b); the strip that asked is retired.
 * Run against the local emulators (e2e/signed-in/emulator.js), at desktop-1440 and phone-390.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, FIXED_NOW, V7_PATH, CLASSIC_PATH, CLASSIC_TITLE, atClassic } from '../helpers/app.js';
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

/**
 * Alex's account, with the plans given, having read What's new (and any other settings given): signed in on the new
 * app's account page — or, with a place last left in the settings, taken on to it (effects/place.js). `fixedClock: false`
 * leaves the page's clock real.
 */
async function signedInWith(page, plans, settings = {}, { fixedClock = true } = {}) {
  const { uid } = await makeAccount(ALEX);
  for (const p of plans) await putPlan(uid, p, { now: FIXED_NOW });
  await putSettings(uid, { lastSeenVersion: VERSION, ...settings });
  if (fixedClock) await page.clock.setFixedTime(new Date(FIXED_NOW));
  await page.goto(PROD + V7_PATH + '#/account');
  await expect(page.getByTestId('account.signIn')).toBeVisible();
  await page.getByTestId('account.email').fill(ALEX.email);
  await page.getByTestId('account.password').fill(ALEX.password);
  await page.getByTestId('account.signIn.submit').click();
  await expect(page.getByTestId('account.signedIn').or(page.locator('#app main[data-screen^="plan"]'))).toBeVisible();
  return uid;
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

test('Month by month\'s "Open them in the classic planner" opens the classic planner signed in, on the plan\'s records by tax year', async ({ page }) => {
  await signedInWith(page, [drawingPlan()]);
  await page.goto(PROD + V7_PATH + `#/plan/${DRAW_ID}/month`);
  // 7.12.0: the page opens on the month to record, July, the first missed; September chosen, July and August are named
  await expect(page.getByTestId('plan.month.submit')).toHaveText('Record July 2026');
  await page.getByTestId('plan.month.mo.month').selectOption('2026-09');
  await expect(page.getByTestId('plan.month.submit')).toHaveText('Record September 2026');
  await expect(page.getByTestId('plan.month.gap')).toContainText('July 2026 and August 2026');
  await page.getByTestId('plan.month.classic').click();
  await classicSignedIn(page);
  await expect(page.locator('#openPlaceNote')).toContainText('‘Alex’s plan’');
  await expect(page.locator('#decision-history')).toBeVisible({ timeout: 45_000 });
});

test('"Record {month}" and "Set up {year}" stay in the new app (7.2.0): Month by month, on the plan', async ({ page }) => {
  await signedInWith(page, [drawingPlan({ yearSetUp: false })]);
  await page.goto(PROD + V7_PATH + `#/plan/${DRAW_ID}/where`);
  const setUp = page.locator(`a[href="#/plan/${DRAW_ID}/month"]`).filter({ hasText: 'Set up 2026/27' }).first();
  await expect(setUp).toHaveCount(1);
  await page.goto(PROD + V7_PATH + `#/plan/${DRAW_ID}/month`);
  await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', 'plan.month');
  await expect(page.getByTestId('plan.month.setUp')).toHaveAttribute('data-year', '26/27');
  expect(atClassic(page.url())).toBe(false);
});

test('"Change this" on an unlocked plan opens the classic planner signed in, on that plan\'s settings', async ({ page }) => {
  await signedInWith(page, [drawingPlan(), freshPlan()]);
  await page.goto(PROD + V7_PATH + `#/plan/${FRESH_ID}/plan`);
  await page.getByTestId('plan.plan.change.else').click();
  await classicSignedIn(page);
  await expect(page.locator('#openPlaceNote')).toContainText('‘Alex’s other plan’');
  await expect(page.locator('.sub-tab[data-stresstab="stresssettings"]')).toHaveClass(/active/, { timeout: 45_000 });
});

test('the header\'s "Show everything" opens the full view signed in', async ({ page }) => {
  await signedInWith(page, [drawingPlan()]);
  await page.goto(PROD + V7_PATH + '#/plans');
  const link = page.getByTestId('nav.everything').or(page.getByTestId('nav.everythingShort')).filter({ visible: true });
  await link.click();
  await classicSignedIn(page);
});

test('7.3.2: on a plan page, "Show everything" opens THAT plan, not the account\'s usual one', async ({ page }) => {
  // the account's usual plan is the other one (isActive): before 7.3.2 the plain link opened it, on its own last tab
  const viewed = drawingPlan(); viewed.isActive = false;
  const usual = freshPlan(); usual.isActive = true;
  await signedInWith(page, [viewed, usual]);
  await page.goto(PROD + V7_PATH + `#/plan/${DRAW_ID}`);
  await expect(page.locator('#app [data-screen]')).toHaveAttribute('data-screen', /^plan/);
  const link = page.getByTestId('nav.everything').or(page.getByTestId('nav.everythingShort')).filter({ visible: true });
  await link.click();
  await classicSignedIn(page);
  await expect(page.locator('#openPlaceNote')).toContainText('‘Alex’s plan’');
  await expect(page.locator('.sub-tab[data-decisiontab="entry"]')).toHaveClass(/active/, { timeout: 45_000 });
});

// ---- the full view as the usual view (7.11.0; research/v7/replan-nov-2026.md §8) ---------------------------------------
//
// Alex's main plan (isActive) is the drawing plan; the account was last on the other plan. The choice is made on Your
// account (7.11.1: with none made, the full view); the site's root then opens the full view before anything is drawn, from
// this browser's copy; "Back to the simple view" changes only the place; signing out in either view takes the copy and the
// notes away.

const screen = (page) => page.locator('#app [data-screen]');
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
/** The page stays out of the full view for three seconds (no bounce): waiting for it to get there, and it does not. */
async function staysInSimple(page) {
  const went = await page.waitForURL((u) => atClassic(u.href), { timeout: 3_000 }).then(() => true, () => false);
  expect(went, 'the page went on to the full view').toBe(false);
}
/** The plan's keys whose values differ between two reads (as j12 compares them). */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changed = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter((k) => !same(a[k], b[k])).sort();
/** Choose a view on Your account, and wait until the account and this browser's copy both say so. */
async function choose(page, uid, view) {
  await page.goto(PROD + V7_PATH + '#/account');
  const button = page.getByTestId('account.view.' + view);
  await expect(button).toBeVisible({ timeout: 30_000 });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => ((await settingsOf(uid)) || {}).view, { timeout: 15_000 }).toBe(view);
  await expect.poll(() => stored(page, 'pt_view')).toBe(view === 'full' ? 'full' : null);
}
/** The plan's home in the simple view, drawn from the account's plans (so "Show everything" hands this plan over). */
async function simpleHome(page, id) {
  await expect(page).toHaveURL(new RegExp(`${V7_PATH.replace(/\//g, '\\/')}#/plan/${id}$`));
  await expect(screen(page)).toHaveAttribute('data-screen', /^plan/, { timeout: 30_000 });
  await expect(page.getByTestId('plan.home')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#app')).toHaveAttribute('data-ready', '1', { timeout: 30_000 });
}
/** From a plan's home, "Show everything" to the full view and its note's way back. */
async function roundTrip(page, id) {
  await page.getByTestId('nav.everything').or(page.getByTestId('nav.everythingShort')).filter({ visible: true }).click();
  await classicSignedIn(page);
  await expect(page.locator('#openPlaceNote')).toContainText('Opened from the simple view.', { timeout: 45_000 });
  await page.locator('#openPlaceNote a').click();
  await simpleHome(page, id);
}

test.describe('the full view as the usual view', () => {
  // 7.12.0 (the lead's landing decision): both views open on the plan last open in either, the main plan only when none is
  // known — here Alex's plan, the one the account was last on, while Alex's other plan is the main one; and the link at the
  // top of the page is a choice in both directions, so "Back to the simple view" chooses the simple view
  // 7.13.0: one planner at the site's root, no views to choose between: what is left of T1 is the planner opening, signed
  // in, on the plan the account was last on, and writing nothing for opening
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

  test('T3: signing out in the simple view takes this browser\'s copy and the signed-in note away; the root is the front door', async ({ page }) => {
    const uid = await signedInWith(page, [drawingPlan()]);
    await choose(page, uid, 'full');
    await page.getByTestId('account.signOut').click();
    await expect(page.getByTestId('account.signIn')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => stored(page, 'pt_view')).toBe(null);
    await expect.poll(() => stored(page, 'pt_v7_signed_in')).toBe(null);
    await page.goto(PROD + V7_PATH);
    await expect(screen(page)).toHaveAttribute('data-screen', 'front', { timeout: 30_000 });
    await staysInSimple(page);
  });

  test('T4: signing out in the planner takes this window\'s notes away; and when a session ends elsewhere, the root opens the planner\'s landing page', async ({ page }) => {
    await plannerSignedIn(page, [drawingPlan()]);
    await page.evaluate(() => { localStorage.setItem('pt_view_asked', '1'); localStorage.setItem('pt_view', 'full'); });
    // the header's Sign Out (on a phone it is behind the menu, whose "Sign out" presses this same button)
    await page.evaluate(() => document.getElementById('logoutBtn').click());
    await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#mainApp')).toBeHidden();
    for (const key of ['pt_v7_signed_in', 'pt_view', 'pt_view_asked']) await expect.poll(() => stored(page, key), { message: key }).toBe(null);

    // a session that ended elsewhere (a password changed on another device) leaves the notes as they were: the root is the
    // planner's landing page, signed out, never its main app
    await page.evaluate(() => { localStorage.setItem('pt_v7_signed_in', '1'); localStorage.setItem('pt_view', 'full'); });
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

  test('T6: a browser with no signed-in note opens the simple view\'s front door until a plan page there reads the account; then the root follows the choice', async ({ page }) => {
    const uid = await signedInWith(page, [drawingPlan()]);
    await choose(page, uid, 'full');
    // as in a browser where Alex signed in before choosing the full view on another device, and has not opened either
    // view here since (each reads the account when it opens: the full view at its sign-in, T7)
    await page.evaluate(() => { localStorage.removeItem('pt_v7_signed_in'); localStorage.removeItem('pt_view'); });
    await page.goto(PROD + V7_PATH);
    await expect(screen(page)).toHaveAttribute('data-screen', 'front', { timeout: 30_000 });
    await staysInSimple(page);
    await page.goto(PROD + V7_PATH + `#/plan/${DRAW_ID}`);
    await expect.poll(() => stored(page, 'pt_v7_signed_in'), { timeout: 30_000 }).toBe('1');
    await expect.poll(() => stored(page, 'pt_view'), { timeout: 30_000 }).toBe('full');
    await page.goto(PROD + V7_PATH);
    await page.waitForURL((u) => atClassic(u.href));
    await classicSignedIn(page);
  });

  test('T7: signing out and in again in the planner opens it signed in at the site\'s root', async ({ page }) => {
    await plannerSignedIn(page, [drawingPlan()]);
    // the header's Sign Out (as the hour-idle sign-out does): the notes go, and the planner asks for a sign-in
    await page.evaluate(() => document.getElementById('logoutBtn').click());
    await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => stored(page, 'pt_v7_signed_in')).toBe(null);
    await classicSignIn(page);
    await page.goto(PROD + CLASSIC_PATH);
    await classicSignedIn(page);
    await expect(page.locator('#openPlaceNote')).toHaveCount(0);
  });

  test('T7c: someone who chose the simple view: signing in in the full view sets no note, and the root is the simple view\'s front door', async ({ page }) => {
    const uid = await signedInWith(page, [drawingPlan()], { view: 'simple' });
    await page.goto(PROD + CLASSIC_PATH);
    await classicSignedIn(page);
    await page.evaluate(() => document.getElementById('logoutBtn').click());
    await expect(page.locator('#signinForm')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => stored(page, 'pt_v7_signed_in')).toBe(null);
    // the settings read at the sign-in also brings the release notes read up to this browser: the sign that it has run
    await page.evaluate(() => localStorage.removeItem('pt_lastSeenVersion'));
    await classicSignIn(page);
    await expect.poll(() => stored(page, 'pt_lastSeenVersion'), { timeout: 30_000 }).toBe(VERSION);
    expect(await stored(page, 'pt_v7_signed_in')).toBe(null);
    expect(await stored(page, 'pt_view')).toBe(null);
    expect(((await settingsOf(uid)) || {}).view).toBe('simple');
    await page.goto(PROD + V7_PATH);
    await expect(screen(page)).toHaveAttribute('data-screen', 'front', { timeout: 30_000 });
    await staysInSimple(page);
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
