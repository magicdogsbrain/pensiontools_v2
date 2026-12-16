/**
 * J28 (7.25.0): "Bring your plans up to date", signed in, against the local emulators with the real firestore.rules. An
 * account holds plans saved in the older shape (tests/fixtures/stored/v3, made up: Sam, Jo, Alex and Sam), written raw: an
 * open plan, a locked plan with recorded months, two linked plans, a closed plan and the plan that followed it, and one plan
 * built so it cannot be brought up to date (its State Pension date stored as a number).
 *
 * Signed in, the planner shows the page before anything else; it names each plan, what will be written into it and the
 * plan it cannot bring up to date; "Download these plans as they are" saves one file with each plan exactly as stored, and
 * nothing is written; a second tab presses too, harmlessly; the press writes each plan whole, exactly as the chain makes it
 * on that day, its settings and recorded months byte for byte, and leaves the odd plan exactly as stored; "Carry on" opens
 * the planner; signed in again, no page. (Until 7.32.0 a second test showed the same page in the retired question pages.)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, REPO, PROD, CLASSIC_PATH, CI_FACTOR } from '../helpers/app.js';
import { clearEmulators, makeAccount, putPlan, putSettings, plansOf, toValue, fromValue, ALEX } from './emulator.js';
import { signIn } from './journeys.js';
import { VERSION } from '../../src/constants.js';
import { upToDateWhole } from '../../src/storage/upToDate.js';
import { UP_TO_DATE } from '../../src/v7/copy/upToDate.js';

const NOW = '2026-12-15T09:00:00.000Z';
const read = (name) => JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'stored', 'v3', name + '.json'), 'utf8'));
const ODD = 'StoredOddKim0011';
const OPEN = 'StoredOpenSam0002';
function plans() {
  const list = ['open-pots-and-valves', 'locked-with-months', 'linked-a', 'linked-b', 'closed', 'successor'].map(read);
  const odd = read('saved-list');
  odd.id = ODD; odd.planDetails = { ...odd.planDetails, name: 'Kim — an odd one' };
  odd.stressTool.settings.spStartDate = 20280406;   // a date kept as a number: no step can read it
  return [...list, odd].map((p) => ({ ...p, isActive: p.id === OPEN }));
}
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = canon(v[k]); return o; }, {}) : v);
/** A plan as the account holds it once written (Firestore's own values, read back). */
const asStored = ({ id, ...fields }) => canon({ id, ...fromValue(toValue(fields)) });
const storedById = async (uid) => Object.fromEntries((await plansOf(uid)).map((p) => [p.id, canon(p)]));

async function seed() {
  const put = plans();
  const { uid } = await makeAccount(ALEX);
  for (const p of put) await putPlan(uid, p, { asStored: true });
  await putSettings(uid, { lastSeenVersion: VERSION });
  const before = await storedById(uid);
  for (const p of put) expect(before[p.id], `${p.id} is stored as given`).toEqual(asStored(p));
  return { uid, put, before };
}

/** After the press: each plan as the chain makes it at the moment stamped in it; the odd one as it was. */
async function expectBroughtUpToDate(uid, put, before) {
  const after = await storedById(uid);
  expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
  expect(after[ODD], 'the plan that cannot be brought up to date is left exactly as stored').toEqual(before[ODD]);
  for (const p of put.filter((x) => x.id !== ODD)) {
    const a = after[p.id];
    expect(a.schemaVersion, p.id).toBe(4);
    expect(a.stated && a.stated.at, p.id).toBeTruthy();
    const w = upToDateWhole(p, { now: new Date(a.stated.at) });
    expect(w.ok && !w.skip, p.id).toBe(true);
    expect(a, `${p.id}: written whole, exactly as the chain makes it`).toEqual(asStored({ id: p.id, ...w.whole }));
    // nothing a record is tied to moved
    expect(a.stressTool.settings, `${p.id}: Stress settings`).toEqual(before[p.id].stressTool.settings);
    const dt = (x) => (x.decisionTool ? { settings: x.decisionTool.settings, history: x.decisionTool.history, planOfRecord: x.decisionTool.planOfRecord } : null);
    expect(dt(a), `${p.id}: Decision settings, recorded months, plan of record`).toEqual(dt(before[p.id]));
    expect(a.planDocument, `${p.id}: plan document`).toEqual(before[p.id].planDocument);
    expect(a.lastModified, `${p.id}: its saved moment as it was`).toEqual(before[p.id].lastModified);
  }
  return after;
}

test.beforeEach(async () => { await clearEmulators(); });

test('the page before anything else, one file downloaded, the press writes each plan whole, the odd one is left; signed in again, no page', async ({ page, browser }) => {
  test.setTimeout(300_000 * CI_FACTOR);
  const { uid, put, before } = await seed();
  await page.clock.setFixedTime(new Date(NOW));
  await signIn(page, ALEX);

  const box = page.locator('#upToDatePage');
  await test.step('the planner opens on the page; its tabs are hidden', async () => {
    await page.goto(PROD + CLASSIC_PATH);
    await expect(box).toBeVisible({ timeout: 60_000 * CI_FACTOR });
    await expect(page.locator('#mainApp')).toBeHidden();
    await expect(box.locator('h1')).toHaveText(UP_TO_DATE.title);
    await expect(box).toContainText(UP_TO_DATE.lead(6));
    await expect(box).toContainText(UP_TO_DATE.noMove);
    for (const p of put.filter((x) => x.id !== ODD)) await expect(box).toContainText(UP_TO_DATE.writesFor(p.planDetails.name));
    await expect(box.locator('[data-up-to-date="failed"]')).toHaveText(UP_TO_DATE.cannot('Kim — an odd one', UP_TO_DATE.whyRead));
    await expect(box).toContainText(UP_TO_DATE.until);
  });

  await test.step('"Download these plans as they are": one file, each plan exactly as stored; nothing written', async () => {
    const download = page.waitForEvent('download');
    await box.getByRole('button', { name: UP_TO_DATE.download }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('pensiontools-plans-as-saved-2026-12-15.json');
    const got = JSON.parse(readFileSync(await file.path(), 'utf8'));
    expect(got.plans.map((p) => p.planDetails.name).sort()).toEqual(put.map((p) => p.planDetails.name).sort());
    for (const p of got.plans) {
      const s = put.find((x) => x.planDetails.name === p.planDetails.name);
      expect(p.schemaVersion, s.id).toBe(3);
      expect(canon(p.stressTool), s.id).toEqual(canon(s.stressTool));
    }
    await expect(box.getByRole('status')).toHaveText(UP_TO_DATE.downloaded('pensiontools-plans-as-saved-2026-12-15.json'));
    expect(await storedById(uid), 'downloading writes nothing').toEqual(before);
  });

  // a second tab on the same page: pressed after the first, it finds the plans up to date and writes nothing more
  const other = await page.context().newPage();
  await other.clock.setFixedTime(new Date(NOW));
  await other.goto(PROD + CLASSIC_PATH);
  await expect(other.locator('#upToDatePage')).toBeVisible({ timeout: 60_000 * CI_FACTOR });

  let after;
  await test.step('"Bring my plans up to date": each plan written whole, the odd one named and left; "Carry on" opens the planner', async () => {
    await box.getByRole('button', { name: UP_TO_DATE.press }).click();
    await expect(box.locator('[data-up-to-date="done"]')).toHaveText(UP_TO_DATE.partDone, { timeout: 60_000 * CI_FACTOR });
    await expect(box.locator('[data-up-to-date="failed"]')).toHaveText(UP_TO_DATE.cannot('Kim — an odd one', UP_TO_DATE.whyRead));
    after = await expectBroughtUpToDate(uid, put, before);
    await box.getByRole('button', { name: UP_TO_DATE.carryOn }).click();
    await expect(box).toBeHidden();
    await expect.poll(async () => (await page.locator('.tab[data-tab="stress"]').isVisible()) || (await page.locator('#mobileTabBar [data-mtab="stress"]').isVisible()), { timeout: 60_000 * CI_FACTOR }).toBe(true);
  });

  await test.step('the second tab presses too: nothing more is written', async () => {
    await other.locator('#upToDatePage').getByRole('button', { name: UP_TO_DATE.press }).click();
    await expect(other.locator('#upToDatePage [data-up-to-date="done"]')).toBeVisible({ timeout: 60_000 * CI_FACTOR });
    expect(await storedById(uid), 'a second press writes nothing').toEqual(after);
    await other.close();
  });

  await test.step('signed in again in a new window: the planner opens, no page', async () => {
    const ctx = await browser.newContext();
    const again = await ctx.newPage();
    await again.clock.setFixedTime(new Date(NOW));
    await signIn(again, ALEX);
    await again.goto(PROD + CLASSIC_PATH);
    await expect.poll(async () => (await again.locator('.tab[data-tab="stress"]').isVisible()) || (await again.locator('#mobileTabBar [data-mtab="stress"]').isVisible()), { timeout: 60_000 * CI_FACTOR }).toBe(true);
    await expect(again.locator('#upToDatePage')).toBeHidden();
    expect(await storedById(uid), 'opening writes nothing').toEqual(after);
    await ctx.close();
  });
});
