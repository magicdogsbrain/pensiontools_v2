/**
 * 7.29.0, without an account, on the PUBLISHED build. Jo (tests/fixtures/one-answer/jo-locked-part-year.json, made up from scratch:
 * tests/helpers/joOneAnswer.js) is on the gilt ladder with rotation, her first tax year begun the April before, locked part-way
 * through it on that day's pots, with October and November recorded since, a final-salary pension in payment and a lump sum
 * expected. The window's clock is 11 December 2026.
 *
 *   - the Review's "From today's figures", the Stress tester's "Will it last?", From here as it opens and the plan document's
 *     "Where you are" say the same count, percentage, years and age, read off the screen; History's count of real stretches is
 *     the Review's; Strategies' figure for the plan's own way is the same test's
 *   - no page says "not affordable", or tells Jo to unlock and lower the income, while another gives a count
 *   - Jo linked to a partner's plan: nothing outside the Household tab mentions the partner; Household shows both
 *   - reading and running every page saves nothing: the stored plans are byte for byte the same
 * 7.32.0: Jo's November record and Lee's (tests/fixtures/one-answer/lee-ladder-with-shares.json, made up: a locked full ladder whose
 * record holds gilts, cash and shares) are read by kind, so every page tests what each holds and says so; the same walk runs
 * for both.
 * A plan past its last tax year (Pat, made up in this file): the Review, the Stress tester and From here say once that it has no
 * years left, with no count and no chart, and run nothing.
 * With WALK_DIR set, every page's text is written there, at desktop width and at 390px. No sideways scroll. Firebase is never
 * reached (`outside: 'block'`).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, PROD, REPO, CLASSIC_PATH, plannerDrawn, CI_FACTOR, plant } from './helpers/app.js';
import { OPEN_PLACE_KEY, makeRequest } from '../src/services/OpenPlace.js';

test.use({ outside: 'block' });

const GUEST_KEY = 'pt_guest_scenarios';
const NOW = '2026-12-11T12:00:00.000Z';
const JO = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'one-answer', 'jo-locked-part-year.json'), 'utf8'));
const LEE = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'one-answer', 'lee-ladder-with-shares.json'), 'utf8'));
const HELD_WORDS = 'Tested on what you hold, from your record for November 2026';
// (7.39.0) Alex from the stop (tests/helpers/alexFromStop.js, made up): 52, his pension closed until 57, his ISA short of the years before
const ALEX_STOP = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'one-answer', 'alex-from-stop.json'), 'utf8'));
const SAM = (() => {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '10-couple-b.json'), 'utf8'));
  return { ...p, id: 'SamOneAnswer729', name: 'Sam', isActive: false, planDetails: { ...(p.planDetails || {}), name: 'Sam’s plan' }, household: { partnerScenarioId: JO.id } };
})();
// Pat (made up): stopped work in March 2000 and drew from 2000/01 (64 that May, by her age and State Pension date: 7.44.0 counts the
// age worked out from them) for 26 years, to age 90; on 11 December 2026 (2026/27) the
// plan's last tax year, 2025/26, is behind: no years are left (PlanFromToday.yearsLeftOf), and every page says so once
const PAT_ENDED = (() => {
  const p = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '13-stopped-drawing-since.json'), 'utf8'));
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const s = {
    ...p.stressTool.settings, currentAge: 89, currentAgeAsOf: '2026-04-01', shapeAgeNow: 64, retired: true, retireAge: null, firstTaxYear: 2000, stoppedWork: '2000-03',
    duration: 26, equityMin: 200000, bondMin: 150000, cashTarget: 50000, diversifierStart: 0, isaBalance: 0, taxableStart: 0, accessMethod: 'drawdown',
    spStartDate: '10 May 2003', spWeeklyAmount: 230, statePension: 0, dbAmount: 0, windfalls: [], extraIncomes: [], extraWithdrawals: [],
    strategyId: 'pots-and-valves', strategyParams: {}, baseSalary: 20000, incomeShape: 'phases', incomeSteps: [{ fromAge: 64, amount: 20000 }], targetSchedule: Array(26).fill(20000)
  };
  delete s.legacyFirstTaxYear;
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2000, accessMethod: 'drawdown' };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = []; p.decisionTool.taxYears = {};
  return { ...p, id: 'PatEndedPlan', name: 'Pat', isActive: true, planDetails: { ...(p.planDetails || {}), name: 'Pat’s plan' } };
})();
const PAT_ENDED_WORDS = 'Your plan runs to age 90, and its last tax year, 2025/26, is behind you: it has no years left, so there is nothing left to test.';
const WALK = process.env.WALK_DIR || '';
const LONG = 180_000 * CI_FACTOR;

const stored = (page) => page.evaluate((k) => sessionStorage.getItem(k), GUEST_KEY);
const noSideways = async (page) => { const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth })); expect(w.doc, 'no sideways scroll').toBeLessThanOrEqual(w.win + 1); };
async function plantPlan(page, plans) {
  await page.clock.setFixedTime(new Date(NOW));
  await plant(page, { session: { [GUEST_KEY]: JSON.stringify(plans) } });
}
async function openPlanner(page, place, planId = JO.id) {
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
let WHO = '';   // the walk's person, in the saved file names
const save = async (page, name, sel) => {
  if (!WALK) return;
  mkdirSync(WALK, { recursive: true });
  const w = page.viewportSize().width;
  writeFileSync(join(WALK, w + '-' + WHO + name + '.txt'), await page.locator(sel).innerText());
};

/** "From today's figures, to age 92: of 1,000 futures, 948 …" and "That is 94.8% of the futures, from age 63 to 92" → the figures. */
function figuresOf(sentence, hint) {
  const age = /to age (\d+)/.exec(sentence);
  const count = /of ([\d,]+) futures, (every one|([\d,]+))/.exec(sentence);
  const pct = /That is ([^ ]+) of the futures, from age (\d+) to (\d+)/.exec(hint);
  return { age: age && age[1], futures: count && count[1], full: count && (count[3] || count[2]), pct: pct && pct[1], from: pct && pct[2], to: pct && pct[3] };
}

async function readReview(page) {
  await toTab(page, 'review');
  const body = page.locator('#reviewBody');
  await expect(body.locator('[data-rv-lasts="1"]')).toBeVisible({ timeout: LONG });
  const sentence = (await body.locator('[data-rv-lasts="1"]').innerText()).trim();
  const all = await body.innerText();
  const hint = (/That is [^\n]*/.exec(all) || [''])[0];
  const hist = /of the ([\d,]+) real (\d+)-year stretches since \d+, (none fell short|([\d,]+) fell short)/.exec(all);
  return { sentence, hint, all, hist };
}

/** The walk of every page for one plan: the same count, percentage, years and age on each, on what is held. */
async function walkPages(page, plan, way) {
    WHO = (plan === LEE ? 'lee' : 'jo') + '-';
    const plans = [{ ...plan, isActive: true }];
    await plantPlan(page, plans);
    const before = JSON.stringify(plans);   // what is planted in the window, before any page has opened
    await openPlanner(page, 'test', plan.id);

    const R = await readReview(page);
    const F0 = figuresOf(R.sentence, R.hint);
    expect(F0.age, R.sentence).not.toBeNull();
    expect(F0.futures).not.toBeNull();
    expect(F0.pct).not.toBeNull();
    expect(R.all).not.toMatch(/not affordable|lower the income|you should|run-up|undefined|NaN/i);
    await save(page, 'review', '#reviewBody');

    await test.step('the Stress tester, Will it last?: the same sentence, the same figures', async () => {
      await toTab(page, 'stress');
      await subTab(page, 'data-stresstab', 'montecarlo');
      await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
      const head = page.locator('#strategyRunResults [data-test-today="1"]');
      await expect(head).toBeVisible({ timeout: LONG });
      const sentence = (await head.locator('[data-test-today-count]').innerText()).trim();
      expect(sentence).toBe(R.sentence);
      expect(figuresOf(sentence, await head.innerText())).toEqual(F0);
      await expect(page.locator('#mcStartSummary')).toContainText(HELD_WORDS);
      expect(sentence).toMatch(/^On what you hold today, to age /);
      const all = await page.locator('#stress-content').innerText();
      expect(all).not.toMatch(/not re-priced|This is your locked plan's ladder|Not affordable/);
      await noSideways(page);
      await save(page, 'stress-will-it-last', '#stress-content');
    });

    await test.step('History: its own count of real stretches is the Review\'s', async () => {
      await subTab(page, 'data-stresstab', 'historical');
      await page.locator('#stress-content button[data-on-click="runHistoricalUI()"]').click();
      const box = page.locator('#histResults');
      await expect(box.locator('[data-test-today-count]')).toBeVisible({ timeout: LONG });
      expect((await box.locator('[data-test-today-count]').innerText()).trim()).toBe(R.sentence);
      const t = await box.innerText();
      // a way that cuts says "the plan was cut in"; the full ladder "the money ran out in" (7.32.0: Lee)
      const m = /every real (\d+)-year stretch of markets since 1871 — ([\d,]+) starts?, a month apart, and (?:the plan was cut|the money ran out) in ([\d,]+) of them/.exec(t);
      expect(m, t.slice(0, 600)).not.toBeNull();
      expect(R.hist, 'the Review says its count in real history').not.toBeNull();
      expect([m[1], m[2], m[3]]).toEqual([R.hist[2], R.hist[1], R.hist[4] || '0']);
      await save(page, 'stress-history', '#stress-content');
    });

    await test.step('Scenarios and the year-by-year pages: the same answer', async () => {
      await subTab(page, 'data-stresstab', 'scenarios');
      await expect(page.locator('#stress-content')).toBeVisible();
      await save(page, 'stress-scenarios', '#stress-content');
      await subTab(page, 'data-stresstab', 'drawdown');
      await page.locator('#stress-content button[data-on-click="showDrawdownScheduleUI()"]').click();
      await expect(page.locator('#drawdownResults')).not.toBeEmpty({ timeout: LONG });
      await save(page, 'stress-year-by-year', '#stress-content');
    });

    await test.step('From here as it opens: the same figures', async () => {
      await subTab(page, 'data-stresstab', 'fromhere');
      await expect(page.locator('#fhStartNote')).not.toBeEmpty({ timeout: 45_000 });
      await expect(page.locator('#fhIncomeMode')).toHaveValue('steps');
      await page.locator('#stress-content button[data-on-click="runFromHereUI()"]').click();
      const res = page.locator('#fromHereResults [data-fh-count]');
      await expect(res).toBeVisible({ timeout: LONG });
      const t = await page.locator('#fromHereResults').innerText();
      const count = /Of ([\d,]+) futures, (every one|([\d,]+))/.exec((await res.innerText()).trim());
      const pct = /That is ([^ ]+) of the futures, from age (\d+) to (\d+)/.exec(t);
      expect({ futures: count[1], full: count[3] || count[2], pct: pct[1], from: pct[2], to: pct[3], age: pct[3] }).toEqual({ futures: F0.futures, full: F0.full, pct: F0.pct, from: F0.from, to: F0.to, age: F0.age });
      // the plan's own answer never says it cannot be bought; a row of "Other amounts" for a higher income may (in words, never 0%)
      expect(t.split('Other amounts')[0]).not.toMatch(/cannot be bought|not affordable/i);
      expect(t).not.toMatch(/not affordable/i);
      await expect(page.locator('#fhStartNote')).toContainText('on what you hold');
      await noSideways(page);
      await save(page, 'stress-from-here', '#stress-content');
    });

    await test.step('the plan document: "Where you are" starts with the same sentence; no advice to unlock', async () => {
      await openPlanner(page, 'document', plan.id);
      const lead = page.locator('#pdTestToday [data-test-today-count]');
      await expect(lead).toBeVisible({ timeout: LONG });
      expect((await lead.innerText()).trim()).toBe(R.sentence);
      const doc = await page.locator('#decision-plandoc').innerText();
      expect(doc).toContain('As written when the plan was locked');
      expect(doc).not.toMatch(/unlock it, lower the income|not affordable|worked out under the earlier test/i);
      // a gilt ladder plan with a lump sum expected later: how the plan counts it, said once under the table that lists it
      const ss = plan.stressTool.settings;
      if ((ss.windfalls || []).some((w) => w && +w.amount > 0) && ['full-il-gilt', 'gilt-rotation'].includes(ss.strategyId)) {
        expect(doc.split('Your plan counts a lump sum you expect as cash that keeps pace with prices from the year it arrives, whatever account it arrives in').length - 1).toBe(1);
      }
      await noSideways(page);
      await save(page, 'plan-document', '#decision-plandoc');
    });

    await test.step('Strategies: the plan\'s own way, ranked on the same test', async () => {
      await toTab(page, 'strategies');
      const row = page.locator('.cmp-matrix tbody tr').filter({ hasText: way }).first();
      await expect(row).toBeVisible({ timeout: LONG });
      const t = await row.innerText();
      // "What can go wrong": the share of futures cut, to one place; the rest is the share that pays in full
      const m = /([\d.]+)%\s+chance of (?:a cut|falling short)/.exec(t);
      expect(m, t).not.toBeNull();
      expect(Math.round((100 - parseFloat(m[1])) * 10) / 10).toBe(parseFloat(F0.pct));
      // the ranking above it says the same share in the same words as the Review (7.35.0: a chance is said one way on every page)
      const esc = way.replace(/[+]/g, '\\+');
      const ranked = new RegExp(esc + ' read →\\s+lasts in [^(]*\\((\\d+(?:\\.\\d)?%)(?:, else cut)?\\)').exec(await page.locator('#stratPage').innerText());
      expect(ranked).not.toBeNull();
      expect(ranked[1]).toBe(F0.pct);
      expect(await page.locator('#stratPage').innerText()).toContain(HELD_WORDS);
      await save(page, 'strategies', '#stratPage');
    });

    await test.step('Moving and the Decision tool read; nothing was saved', async () => {
      await openPlanner(page, 'move', plan.id);
      await expect(page.locator('#transitionPage')).not.toBeEmpty({ timeout: LONG });
      await save(page, 'moving', '#transitionPage');
      await openPlanner(page, 'month', plan.id);
      await expect(page.locator('#decision-entry')).toBeVisible({ timeout: 45_000 });
      await save(page, 'decision-month', '#decision-entry');
      expect(await stored(page)).toBe(before);
    });
    WHO = '';
}

test.describe('7.29.0: one answer from today\'s figures, on every page', () => {
  test('Jo: the Review, the Stress tester, From here and the plan document agree; History and Strategies read the same test; nothing is saved', async ({ page }) => {
    test.setTimeout(900_000);
    await walkPages(page, JO, 'Gilt ladder + rotation');
  });
  test('Lee (7.32.0, a full ladder whose record holds shares): every page tests what Lee holds and gives the same answer; nothing is saved', async ({ page }) => {
    test.setTimeout(900_000);
    await walkPages(page, LEE, 'Full index-linked gilt ladder');
  });

  test('Alex (7.39.0, years before his pension opens that his ISA cannot pay): the Review, the Stress tester and From here say none of the futures pays in full, and why, once', async ({ page }) => {
    test.setTimeout(600_000);
    const plans = [{ ...ALEX_STOP, isActive: true }];
    await plantPlan(page, plans);
    const before = JSON.stringify(plans);
    await openPlanner(page, 'test', ALEX_STOP.id);
    const why = /^Before 57 your plan can’t take money from your pension, and your other savings run short: the tax years 2028\/29 to 2031\/32 are not paid in full, by £[\d,]+ a month on average\. Your plan first takes from your pension in September 2031\.$/;   // (7.39.0) the month
    const R = await readReview(page);
    expect(R.all).toMatch(/your plan pays in full to 96 in none of [\d,]+ futures, as none pays the years before your pension opens in full\./);
    expect(R.all).not.toMatch(/your money lasts|This year the plan pays £[\d,]+ a month after tax\.\s*Before 57/);
    expect(R.sentence).toMatch(/^From today's figures, to age 96: of ([\d,]+) futures, none pays in full for all 44 years, as none pays the years before your pension opens in full\. Leaving those years aside, /);
    const n = /of ([\d,]+) futures/.exec(R.sentence)[1];
    await save(page, 'review', '#reviewBody');

    await toTab(page, 'stress');
    await subTab(page, 'data-stresstab', 'montecarlo');
    await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
    const head = page.locator('#strategyRunResults [data-test-today="1"]');
    await expect(head).toBeVisible({ timeout: LONG });
    expect((await head.locator('[data-test-today-count]').innerText()).trim()).toBe(R.sentence);
    await expect(head).toContainText('That is 0% of the futures');
    const st = await page.locator('#stress-content').innerText();
    expect(st.split('your other savings run short: the tax years 2028/29 to 2031/32').length - 1, 'the reason is said once on the Stress tester').toBe(1);
    expect(st, 'the money did not run out: no card says it did').not.toMatch(/ran out of money/i);
    // (7.44.0) the card's row of the chance and of when in the one count's words, never the engine's label
    expect(st).not.toMatch(/Chance the plan is cut|When it was cut|were cut/);
    await expect(page.locator('#strategyRunResults tr').filter({ hasText: 'Chance of falling short' }).first()).toContainText('as none pays the years before your pension opens in full');

    // (7.44.0) the year table pays the years before the pension opens as the count does, and says so once over the table:
    // 2028/29 gets what is left of the ISA held at its value (£14,754.67 in today's money, at two years' prices: £15,502)
    await subTab(page, 'data-stresstab', 'drawdown');
    await page.locator('#stress-content button[data-on-click="showDrawdownScheduleUI()"]').click();
    const dd = page.locator('#drawdownResults');
    await expect(dd).toContainText('Until your pension opens in September 2031, each year here is paid as the test counts it: from your money outside the pension (your ISA, and any other savings), kept at its value in today’s money, with no growth beyond prices and no charges taken, so a year it cannot pay in full shows less to spend.', { timeout: LONG });
    await expect(dd.locator('td[data-row="2"][data-col="isa"]')).toHaveText('£15,502');
    await expect(dd.locator('td[data-row="2"][data-col="spendable"]')).toHaveText('£15,502');

    await subTab(page, 'data-stresstab', 'fromhere');
    await expect(page.locator('#fhStartNote')).not.toBeEmpty({ timeout: 45_000 });
    await page.locator('#stress-content button[data-on-click="runFromHereUI()"]').click();
    const res = page.locator('#fromHereResults [data-fh-count]');
    await expect(res).toBeVisible({ timeout: LONG });
    expect((await res.innerText()).trim()).toMatch(new RegExp('^Of ' + n + ' futures, none pays in full for all 44 years, as none pays the years before your pension opens in full\\.'));
    const fh = await page.locator('#fromHereResults').innerText();
    expect(fh.split('\n').filter((x) => why.test(x.trim())).length, 'the reason, once').toBe(1);
    expect(fh).toContain('first falls short at age 54');
    await noSideways(page);

    // the compare table's "What can go wrong" says the one count's word, and why
    await toTab(page, 'strategies');
    const row = page.locator('.cmp-matrix tbody tr').filter({ hasText: 'Pots & Valves' }).first();
    await expect(row).toBeVisible({ timeout: LONG });
    await expect(row).toContainText('chance of falling short, as none pays the years before your pension opens in full');
    expect(await row.innerText()).not.toMatch(/running out/);
    // (7.44.0) the page of the way that buys every year to an age and draws the rest from what is invested: the one count's words
    await page.evaluate(() => window.showStrategyPage('bridge-and-engine'));
    const verdict = page.locator('#stratPage').filter({ hasText: 'Drawing the rest from the engine: Of' });
    await expect(verdict).toContainText('none pays in full for all 44 years, as none pays the years before your pension opens in full', { timeout: LONG });
    expect(await page.locator('#stratPage').innerText()).not.toMatch(/ran out before the horizon|Nothing can go wrong before/);
    // (7.45.0) Ladder & Ratchet's page leads with the one count's words too: the sleeve did not run out, the years before the
    // pension opens were not paid in full
    await page.evaluate(() => window.showStrategyPage('ladder-and-ratchet'));
    const lr = page.locator('#stratPage').filter({ hasText: 'The ratchet then locked a median' });
    await expect(lr).toContainText('none pays in full for all 44 years, as none pays the years before your pension opens in full', { timeout: LONG });
    expect(await page.locator('#stratPage').innerText()).not.toMatch(/sleeve ran out before the horizon/);
    expect(await stored(page)).toBe(before);
  });

  test('Pat (a plan past its last tax year): the Review, the Stress tester and From here say once that nothing is left, with no count and no chart', async ({ page }) => {
    test.setTimeout(600_000);
    const plans = [PAT_ENDED];
    await plantPlan(page, plans);
    const before = JSON.stringify(plans);
    await openPlanner(page, 'test', PAT_ENDED.id);
    const count = (t) => t.split(PAT_ENDED_WORDS).length - 1;
    await toTab(page, 'review');
    const body = page.locator('#reviewBody');
    await expect(body.locator('[data-rv="ended"]')).toBeVisible({ timeout: LONG });
    const rv = await body.innerText();
    expect(count(rv), 'said once in the Review').toBe(1);
    expect(rv).not.toMatch(/futures|lasts to|tested to|to age (?!90\b)\d+/);
    await expect(body.locator('svg')).toHaveCount(0);

    await toTab(page, 'stress');
    await subTab(page, 'data-stresstab', 'montecarlo');
    await page.locator('#stress-content button[data-on-click="runMonteCarloUI()"]').click();
    await expect(page.locator('#strategyRunResults [data-test-today="ended"]')).toBeVisible({ timeout: LONG });
    const res = await page.locator('#strategyRunResults').innerText();
    expect(count(res), 'said once in the answer').toBe(1);
    expect(res).not.toMatch(/futures|to age (?!90\b)\d+/);
    await expect(page.locator('#strategyRunResults canvas, #strategyRunResults svg')).toHaveCount(0);
    expect(await page.locator('#mcStartSummary').innerText()).toBe('');

    // (the note list) Try a strategy: its years box holds none (it held 0), and pressing it says the one sentence once, running nothing
    await expect(page.locator('#tryEnded')).toHaveText(PAT_ENDED_WORDS, { timeout: 45_000 });
    expect(await page.locator('#tryYears').inputValue()).toBe('');
    await page.locator('#tryStrategyCard button[data-on-click="runTryStrategyUI()"]').click();
    await expect(page.locator('#tryResults .alert')).toHaveText(PAT_ENDED_WORDS);
    expect(count(await page.locator('#tryResults').innerText())).toBe(1);

    await subTab(page, 'data-stresstab', 'fromhere');
    await expect(page.locator('#fhStartNote')).toHaveText(PAT_ENDED_WORDS, { timeout: 45_000 });
    expect(await page.locator('#fromHereResults').innerText()).toBe('');
    // a typed 0 runs nothing (it ran one year)
    await page.locator('#fhYears').fill('0');
    await page.locator('#stress-content button[data-on-click="runFromHereUI()"]').click();
    expect(await page.locator('#fromHereResults').innerText()).toBe('');

    // Try the bad years: no Run button is offered; the one sentence stands in its place, once, with no rows
    await subTab(page, 'data-stresstab', 'scenarios');
    await expect(page.locator('#stressEnded')).toHaveText(PAT_ENDED_WORDS, { timeout: LONG });
    await expect(page.locator('#stressPanelRun')).toBeHidden();
    await expect(page.locator('#stressRows .stress-row')).toHaveCount(0);
    expect(count(await page.locator('#stressPanelRows').innerText())).toBe(1);
    await noSideways(page);
    expect(await stored(page)).toBe(before);
  });

  test('Jo linked to a partner\'s plan: nothing outside the Household tab mentions the partner; Household shows both', async ({ page }) => {
    test.setTimeout(600_000);
    const jo = { ...JO, isActive: true, household: { partnerScenarioId: SAM.id } };
    await plantPlan(page, [jo, SAM]);
    const before = JSON.stringify([jo, SAM]);   // what is planted in the window, before any page has opened
    await openPlanner(page, 'test');
    const R = await readReview(page);
    expect(R.all).not.toMatch(/\bSam\b|partner/);
    await save(page, 'linked-review', '#reviewBody');
    for (const [place, sel, name] of [['test', '#stress-content', 'linked-stress'], ['document', '#decision-plandoc', 'linked-plan-document'], ['move', '#transitionPage', 'linked-moving'], ['month', '#decision-entry', 'linked-decision'], ['saving', '#accumulation-content, #tab-accumulation, main', 'linked-saving']]) {
      await openPlanner(page, place);
      const el = page.locator(sel).first();
      await expect(el).toBeVisible({ timeout: 45_000 });
      await expect(el).not.toBeEmpty({ timeout: LONG });
      expect(await el.innerText(), place).not.toMatch(/\bSam\b|Sam’s plan/);
      await save(page, name, sel.split(',')[0]);
    }
    await toTab(page, 'household');
    await expect(page.locator('#household-content, #tab-household').first()).toContainText('Sam', { timeout: LONG });
    expect(await stored(page)).toBe(before);
  });
});
